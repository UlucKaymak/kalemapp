import type {
  BacklinkEntry,
  DatabaseConfig,
  NoteDocument,
  NoteFrontmatter,
  NoteSummary,
  TagCount,
  TerracotaAPI,
  VaultIndex,
  VaultTreeNode,
} from '@shared/types';
import {
  countWords,
  extractExcerpt,
  extractHeadings,
  extractTags,
  extractWikilinks,
  findBacklinkContext,
  parseFrontmatter,
  serializeFrontmatter,
} from '@shared/frontmatter';
import { DEFAULT_PROJECTS_DB, getStarterVaultFiles } from '../../electron/starterVault';

const STORAGE_KEY = 'terracota_browser_vault_v1';

interface MemoryStore {
  files: Record<string, { raw: string; updatedAt: number; createdAt: number }>;
  folders: string[];
}

function loadMemoryStore(): MemoryStore {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      return JSON.parse(saved) as MemoryStore;
    }
  } catch {
    // ignore
  }

  const now = Date.now();
  const files: MemoryStore['files'] = {};
  const folderSet = new Set<string>();
  for (const file of getStarterVaultFiles()) {
    files[file.relativePath] = { raw: file.content, updatedAt: now, createdAt: now };
    const parts = file.relativePath.split('/');
    for (let i = 1; i < parts.length; i++) {
      folderSet.add(parts.slice(0, i).join('/'));
    }
  }
  const initial: MemoryStore = { files, folders: Array.from(folderSet) };
  saveMemoryStore(initial);
  return initial;
}

function saveMemoryStore(store: MemoryStore) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota errors
  }
}

function sanitizeName(title: string): string {
  return (
    title
      .trim()
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
      .replace(/\s+/g, ' ') || 'Adsız Not'
  );
}

function parseDoc(id: string, entry: { raw: string; updatedAt: number; createdAt: number }): NoteDocument {
  const { frontmatter, content } = parseFrontmatter(entry.raw);
  const parts = id.split('/');
  const fileName = parts[parts.length - 1];
  const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
  const name = fileName.replace(/\.md$/i, '');
  const title =
    typeof frontmatter.title === 'string' && frontmatter.title.trim()
      ? frontmatter.title.trim()
      : name;

  return {
    id,
    path: id,
    folder,
    name,
    title,
    icon: typeof frontmatter.icon === 'string' ? frontmatter.icon : undefined,
    cover: typeof frontmatter.cover === 'string' ? frontmatter.cover : undefined,
    frontmatter,
    tags: extractTags(content, frontmatter),
    outgoingLinks: extractWikilinks(content),
    headings: extractHeadings(content),
    excerpt: extractExcerpt(content),
    wordCount: countWords(content),
    updatedAt: entry.updatedAt,
    createdAt: entry.createdAt,
    content,
    raw: entry.raw,
  };
}

function createBrowserFallbackAPI(): TerracotaAPI {
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((cb) => cb());

  const scan = (): VaultIndex => {
    const store = loadMemoryStore();
    const notes: NoteSummary[] = [];
    const bodies = new Map<string, string>();
    const databases: DatabaseConfig[] = [];
    const dbByFolder = new Map<string, DatabaseConfig>();

    for (const [filePath, entry] of Object.entries(store.files)) {
      if (filePath.endsWith('/.terracota-db.json')) {
        const folder = filePath.replace(/\/\.terracota-db\.json$/, '');
        try {
          const parsed = JSON.parse(entry.raw) as Partial<DatabaseConfig>;
          const cfg: DatabaseConfig = {
            ...DEFAULT_PROJECTS_DB,
            ...parsed,
            id: folder,
            name: parsed.name || folder.split('/').pop() || folder,
            icon: parsed.icon || '🗂️',
          };
          databases.push(cfg);
          dbByFolder.set(folder, cfg);
        } catch {
          // ignore
        }
      } else if (filePath.toLowerCase().endsWith('.md')) {
        const doc = parseDoc(filePath, entry);
        bodies.set(doc.id, doc.content);
        const { content: _c, raw: _r, ...summary } = doc;
        notes.push(summary);
      }
    }

    // Build tree
    const folderMap = new Map<string, VaultTreeNode>();
    const roots: VaultTreeNode[] = [];

    const ensureFolderNode = (folderPath: string): VaultTreeNode => {
      const existing = folderMap.get(folderPath);
      if (existing) return existing;
      const parts = folderPath.split('/');
      const dbCfg = dbByFolder.get(folderPath);
      const node: VaultTreeNode = {
        id: folderPath,
        name: dbCfg ? dbCfg.name : parts[parts.length - 1],
        path: folderPath,
        type: 'folder',
        icon: dbCfg?.icon,
        isDatabase: Boolean(dbCfg),
        children: [],
      };
      folderMap.set(folderPath, node);
      if (parts.length > 1) {
        const parent = ensureFolderNode(parts.slice(0, -1).join('/'));
        parent.children!.push(node);
      } else {
        roots.push(node);
      }
      return node;
    };

    for (const folder of store.folders) {
      if (folder) ensureFolderNode(folder);
    }

    for (const note of notes) {
      const node: VaultTreeNode = {
        id: note.id,
        name: note.title,
        path: note.path,
        type: 'note',
        icon: note.icon,
      };
      if (note.folder) {
        const parent = ensureFolderNode(note.folder);
        parent.children!.push(node);
      } else {
        roots.push(node);
      }
    }

    const sortNodes = (list: VaultTreeNode[]) => {
      list.sort((a, b) => {
        if (a.type === 'folder' && b.type !== 'folder') return -1;
        if (a.type !== 'folder' && b.type === 'folder') return 1;
        return a.name.localeCompare(b.name, 'tr');
      });
      for (const n of list) {
        if (n.children) sortNodes(n.children);
      }
    };
    sortNodes(roots);

    // Backlinks
    const lookup = new Map<string, NoteSummary>();
    for (const n of notes) {
      lookup.set(n.name.toLowerCase(), n);
      lookup.set(n.title.toLowerCase(), n);
      lookup.set(n.id.replace(/\.md$/i, '').toLowerCase(), n);
    }

    const backlinks: Record<string, BacklinkEntry[]> = {};
    for (const src of notes) {
      const body = bodies.get(src.id) || '';
      for (const target of src.outgoingLinks) {
        const dest = lookup.get(target.toLowerCase());
        if (!dest || dest.id === src.id) continue;
        if (!backlinks[dest.id]) backlinks[dest.id] = [];
        if (!backlinks[dest.id].some((b) => b.sourceId === src.id)) {
          backlinks[dest.id].push({
            sourceId: src.id,
            sourceTitle: src.title,
            sourceIcon: src.icon,
            context: findBacklinkContext(body, target),
          });
        }
      }
    }

    const tagMap = new Map<string, number>();
    for (const n of notes) {
      for (const t of n.tags) {
        tagMap.set(t, (tagMap.get(t) || 0) + 1);
      }
    }
    const allTags: TagCount[] = Array.from(tagMap.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'tr'));

    return {
      vaultPath: 'Tarayıcı Önizleme Vault',
      vaultName: 'Terracota Vault',
      tree: roots,
      notes,
      databases,
      backlinks,
      allTags,
    };
  };

  return {
    getVaultInfo: async () => ({
      vaultPath: 'Tarayıcı Önizleme Vault',
      vaultName: 'Terracota Vault',
    }),
    selectVaultFolder: async () => null,
    scanVault: async () => scan(),
    readNote: async (noteId) => {
      const store = loadMemoryStore();
      const entry = store.files[noteId];
      return entry ? parseDoc(noteId, entry) : null;
    },
    writeNote: async (noteId, payload) => {
      const store = loadMemoryStore();
      const raw = serializeFrontmatter(payload.frontmatter, payload.content);
      const prev = store.files[noteId];
      const now = Date.now();
      store.files[noteId] = { raw, updatedAt: now, createdAt: prev?.createdAt ?? now };
      saveMemoryStore(store);
      return parseDoc(noteId, store.files[noteId]);
    },
    writeNoteRaw: async (noteId, raw) => {
      const store = loadMemoryStore();
      const prev = store.files[noteId];
      const now = Date.now();
      store.files[noteId] = { raw, updatedAt: now, createdAt: prev?.createdAt ?? now };
      saveMemoryStore(store);
      return parseDoc(noteId, store.files[noteId]);
    },
    createNote: async (options) => {
      const store = loadMemoryStore();
      const base = sanitizeName(options.title);
      const folder = options.folder?.replace(/^\/+|\/+$/g, '') || '';
      if (folder && !store.folders.includes(folder)) {
        store.folders.push(folder);
      }
      let name = base;
      let i = 1;
      while (store.files[folder ? `${folder}/${name}.md` : `${name}.md`]) {
        i += 1;
        name = `${base} ${i}`;
      }
      const id = folder ? `${folder}/${name}.md` : `${name}.md`;
      const fm: NoteFrontmatter = {
        title: options.title.trim() || name,
        created: new Date().toISOString().slice(0, 10),
        ...options.frontmatter,
      };
      const raw = serializeFrontmatter(fm, options.content ?? '');
      const now = Date.now();
      store.files[id] = { raw, updatedAt: now, createdAt: now };
      saveMemoryStore(store);
      notify();
      return parseDoc(id, store.files[id]);
    },
    renameNote: async (noteId, newTitle) => {
      const store = loadMemoryStore();
      const entry = store.files[noteId];
      if (!entry) return null;
      const doc = parseDoc(noteId, entry);
      const clean = newTitle.trim() || doc.name;
      const safe = sanitizeName(clean);
      let newId = doc.folder ? `${doc.folder}/${safe}.md` : `${safe}.md`;
      if (newId !== noteId && store.files[newId]) {
        newId = doc.folder ? `${doc.folder}/${safe} ${Date.now().toString().slice(-3)}.md` : `${safe} ${Date.now().toString().slice(-3)}.md`;
      }
      const raw = serializeFrontmatter({ ...doc.frontmatter, title: clean }, doc.content);
      delete store.files[noteId];
      store.files[newId] = { raw, updatedAt: Date.now(), createdAt: entry.createdAt };
      saveMemoryStore(store);
      notify();
      return parseDoc(newId, store.files[newId]);
    },
    deleteNote: async (noteId) => {
      const store = loadMemoryStore();
      if (!store.files[noteId]) return false;
      delete store.files[noteId];
      saveMemoryStore(store);
      notify();
      return true;
    },
    createFolder: async (parentFolder, name) => {
      const store = loadMemoryStore();
      const safe = sanitizeName(name);
      const rel = parentFolder ? `${parentFolder}/${safe}` : safe;
      if (!store.folders.includes(rel)) store.folders.push(rel);
      saveMemoryStore(store);
      notify();
      return rel;
    },
    deleteFolder: async (folderPath) => {
      const store = loadMemoryStore();
      store.folders = store.folders.filter(
        (f) => f !== folderPath && !f.startsWith(`${folderPath}/`)
      );
      for (const key of Object.keys(store.files)) {
        if (key.startsWith(`${folderPath}/`)) {
          delete store.files[key];
        }
      }
      saveMemoryStore(store);
      notify();
      return true;
    },
    createDatabase: async (options) => {
      const store = loadMemoryStore();
      const safe = sanitizeName(options.name);
      const rel = options.parentFolder ? `${options.parentFolder}/${safe}` : safe;
      if (!store.folders.includes(rel)) store.folders.push(rel);
      const cfg: DatabaseConfig = {
        ...DEFAULT_PROJECTS_DB,
        id: rel,
        name: options.name.trim() || safe,
        icon: options.icon || '🗂️',
        description:
          options.description ||
          'Bu klasördeki her .md dosyası veritabanında bir kayıt olarak görünür.',
        defaultView: 'table',
      };
      const now = Date.now();
      store.files[`${rel}/.terracota-db.json`] = {
        raw: JSON.stringify(cfg, null, 2),
        updatedAt: now,
        createdAt: now,
      };
      const firstRaw = serializeFrontmatter(
        {
          title: 'İlk Kayıt',
          icon: '✨',
          status: 'Planlandı',
          priority: 'Orta',
          dueDate: new Date().toISOString().slice(0, 10),
          done: false,
          tags: ['yeni'],
        },
        'Bu kayıt yeni oluşturulan veritabanının ilk öğesidir.'
      );
      store.files[`${rel}/İlk Kayıt.md`] = { raw: firstRaw, updatedAt: now, createdAt: now };
      saveMemoryStore(store);
      notify();
      return cfg;
    },
    updateDatabaseConfig: async (config) => {
      const store = loadMemoryStore();
      const now = Date.now();
      store.files[`${config.id}/.terracota-db.json`] = {
        raw: JSON.stringify(config, null, 2),
        updatedAt: now,
        createdAt: now,
      };
      saveMemoryStore(store);
      notify();
      return config;
    },
    onVaultChanged: (callback) => {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
  };
}

let cachedClient: TerracotaAPI | null = null;

export function getVaultClient(): TerracotaAPI {
  if (typeof window !== 'undefined' && window.terracota) {
    return window.terracota;
  }
  if (!cachedClient) {
    cachedClient = createBrowserFallbackAPI();
  }
  return cachedClient;
}

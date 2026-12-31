import { deriveUserDiscriminator } from '@shared/teamspace';
import type {
  AppBuildInfo,
  AuthProfileUpdatePayload,
  AuthState,
  AuthUser,
  BacklinkEntry,
  BaseConfig,
  CanvasData,
  CanvasDocument,
  CanvasStroke,
  CanvasSummary,
  CloudVaultInvite,
  InkDocument,
  KalemAPI,
  LocaleSetting,
  LocalUserProfile,
  MemberProfile,
  MentionEntry,
  MissingAssetEntry,
  NoteDocument,
  NoteFrontmatter,
  NoteSummary,
  ResolvedLocale,
  SaveUserProfilePayload,
  TagCount,
  TeamConfig,
  UpdateChannel,
  UpdateCheckResult,
  UnresolvedBaseRecord,
  VaultIndex,
  VaultKind,
  VaultTaskEntry,
  VaultTreeNode,
} from '@shared/types';
import {
  countWords,
  extractExcerpt,
  extractHeadings,
  extractLocalAssets,
  extractTags,
  extractTasks,
  extractUserMentions,
  extractWikilinks,
  findBacklinkContext,
  findUnlinkedMentions,
  getNoteMatchKeys,
  normalizeNoteMatchKey,
  stripInlineLinksToPlainText,
  parseFrontmatter,
  serializeFrontmatter,
  slugifyHandle,
} from '@shared/frontmatter';
import {
  findMatchingBaseForUnresolvedRecord,
  isBaseFilePath,
  isUnresolvedBaseRecordId,
  normalizeBaseConfig,
  parseBaseFileContent,
  pruneDeletedRecordIdsFromBase,
  remapRecordIdInBase,
  serializeBaseFileContent,
  UNRESOLVED_BASE_RECORD_PREFIX,
  unresolvedRecordToNoteSummary,
} from '@shared/baseEngine';
import {
  createDefaultMembersBaseConfig,
  deriveNameFromEmail,
  isValidEmail,
  MEMBERS_BASE_ID,
  MEMBERS_BASE_SOURCE_FOLDER,
} from '@shared/membersBase';
import {
  getDefaultBaseProperties,
  getStarterVaultFiles,
} from '../../electron/starterVault';
import { resolveLocale } from './i18n';

const STORAGE_KEY = 'kalem_browser_vault_v1';
const LEGACY_STORAGE_KEY = 'terracota_browser_vault_v3';
const ASSETS_STORAGE_KEY = 'kalem_browser_assets_v1';
const LEGACY_ASSETS_STORAGE_KEY = 'terracota_browser_assets_v1';
const INK_STORAGE_KEY = 'kalem_browser_ink_v1';

function loadBrowserInkStore(): Record<string, InkDocument> {
  try {
    return JSON.parse(localStorage.getItem(INK_STORAGE_KEY) || '{}') as Record<
      string,
      InkDocument
    >;
  } catch {
    return {};
  }
}

function saveBrowserInkStore(store: Record<string, InkDocument>) {
  try {
    localStorage.setItem(INK_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota
  }
}

function loadBrowserAssets(): Record<string, string> {
  try {
    const raw =
      localStorage.getItem(ASSETS_STORAGE_KEY) ||
      localStorage.getItem(LEGACY_ASSETS_STORAGE_KEY);
    return JSON.parse(raw || '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

function saveBrowserAsset(relPath: string, dataUrl: string) {
  const all = loadBrowserAssets();
  all[relPath] = dataUrl;
  try {
    localStorage.setItem(ASSETS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore quota
  }
}

interface MemoryStore {
  files: Record<string, { raw: string; updatedAt: number; createdAt: number }>;
  folders: string[];
}

function getBrowserLocale(): ResolvedLocale {
  let localeSetting: LocaleSetting = 'auto';
  try {
    const savedLocale = localStorage.getItem('terracota_locale');
    if (savedLocale === 'tr' || savedLocale === 'en' || savedLocale === 'auto') {
      localeSetting = savedLocale;
    }
  } catch {
    // ignore
  }
  return resolveLocale(localeSetting);
}

function getBrowserVaultPath(locale: ResolvedLocale): string {
  return locale === 'tr' ? 'Tarayıcı Önizleme Vault' : 'Browser Preview Vault';
}

function loadMemoryStore(): MemoryStore {
  try {
    const saved =
      localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (saved) {
      return JSON.parse(saved) as MemoryStore;
    }
  } catch {
    // ignore
  }

  const now = Date.now();
  const files: MemoryStore['files'] = {};
  const folderSet = new Set<string>();
  const resolvedLocale = getBrowserLocale();
  for (const file of getStarterVaultFiles(resolvedLocale)) {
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

function sanitizeName(
  title: string,
  locale: ResolvedLocale = getBrowserLocale()
): string {
  const plain = stripInlineLinksToPlainText(title);
  return (
    plain
      .trim()
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
      .replace(/\s+/g, ' ') || 'New Page'
  );
}

function parseDoc(
  id: string,
  entry: { raw: string; updatedAt: number; createdAt: number }
): NoteDocument {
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
    outgoingLinks: extractWikilinks(content, frontmatter),
    headings: extractHeadings(content),
    excerpt: extractExcerpt(content),
    wordCount: countWords(content),
    updatedAt: entry.updatedAt,
    createdAt: entry.createdAt,
    content,
    raw: entry.raw,
  };
}

function createBrowserFallbackAPI(): KalemAPI {
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((cb) => cb());

  const scan = (): VaultIndex => {
    const store = loadMemoryStore();
    const browserLocale = getBrowserLocale();
    const defaultBaseProps = getDefaultBaseProperties(browserLocale);
    const notes: NoteSummary[] = [];
    const bodies = new Map<string, string>();
    const canvases: CanvasSummary[] = [];
    const bases: BaseConfig[] = [];
    const baseByFolder = new Map<string, BaseConfig>();
    const standaloneBaseFiles: BaseConfig[] = [];

    for (const [filePath, entry] of Object.entries(store.files)) {
      if (filePath.toLowerCase().endsWith('.base')) {
        try {
          const parsed = parseBaseFileContent(entry.raw);
          const parts = filePath.split('/');
          const parentDir = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
          const fallbackName = parts[parts.length - 1].replace(/\.base$/i, '');
          const cfg = normalizeBaseConfig(
            parsed,
            filePath,
            fallbackName,
            defaultBaseProps,
            { filePath, defaultSourceFolder: parentDir, locale: browserLocale }
          );
          standaloneBaseFiles.push(cfg);
        } catch {
          // ignore
        }
      } else if (
        filePath.endsWith('/.kalem-base.json') ||
        filePath.endsWith('/.terracota-base.json') ||
        filePath.endsWith('/.terracota-db.json')
      ) {
        const folder = filePath.replace(/\/\.(?:kalem-base|terracota-(?:base|db))\.json$/, '');
        if (baseByFolder.has(folder) && !filePath.endsWith('/.kalem-base.json')) {
          continue;
        }
        try {
          const parsed = JSON.parse(entry.raw) as Partial<BaseConfig>;
          const cfg = normalizeBaseConfig(
            parsed,
            folder,
            folder.split('/').pop() || folder,
            defaultBaseProps,
            { defaultSourceFolder: folder, locale: browserLocale }
          );
          baseByFolder.set(folder, cfg);
        } catch {
          // ignore
        }
      } else if (filePath.toLowerCase().endsWith('.canvas')) {
        try {
          const parsed = JSON.parse(entry.raw) as Partial<CanvasData>;
          const parts = filePath.split('/');
          const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
          const name = parts[parts.length - 1].replace(/\.canvas$/i, '');
          const searchText = Array.isArray(parsed.nodes)
            ? parsed.nodes
                .map((n) => [n.text, n.label, n.file, n.url].filter(Boolean).join(' '))
                .filter(Boolean)
                .join(' ')
                .slice(0, 8000)
            : undefined;
          canvases.push({
            id: filePath,
            path: filePath,
            folder,
            name,
            nodeCount: Array.isArray(parsed.nodes) ? parsed.nodes.length : 0,
            edgeCount: Array.isArray(parsed.edges) ? parsed.edges.length : 0,
            updatedAt: entry.updatedAt,
            ...(searchText ? { searchText } : {}),
          });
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

    for (const cfg of standaloneBaseFiles) {
      bases.push(cfg);
    }
    for (const cfg of baseByFolder.values()) {
      bases.push(cfg);
    }

    // Collect unresolved Base records from .base files and migrate legacy .kalem/base-records.json
    const dirtyBaseIds = new Set<string>();
    let legacyUnresolved: UnresolvedBaseRecord[] = [];
    const baseRecordsEntry = store.files['.kalem/base-records.json'];
    if (baseRecordsEntry) {
      try {
        const parsed = JSON.parse(baseRecordsEntry.raw) as { records?: unknown[] } | unknown[];
        const list = Array.isArray(parsed)
          ? parsed
          : parsed && Array.isArray(parsed.records)
            ? parsed.records
            : [];
        legacyUnresolved = list.filter(
          (r): r is UnresolvedBaseRecord =>
            Boolean(r && typeof r === 'object' && typeof (r as UnresolvedBaseRecord).id === 'string')
        );
      } catch {
        legacyUnresolved = [];
      }
    }
    if (legacyUnresolved.length > 0) {
      const remaining: UnresolvedBaseRecord[] = [];
      for (const rec of legacyUnresolved) {
        const targetBase = findMatchingBaseForUnresolvedRecord(bases, rec.folder, rec.baseId);
        if (targetBase && targetBase.filePath) {
          const nextList = targetBase.unresolvedRecords ? [...targetBase.unresolvedRecords] : [];
          if (!nextList.some((r) => r.id === rec.id)) {
            nextList.push({ ...rec, baseId: targetBase.id });
            targetBase.unresolvedRecords = nextList;
            dirtyBaseIds.add(targetBase.id);
          }
        } else {
          remaining.push(rec);
        }
      }
      if (remaining.length !== legacyUnresolved.length) {
        store.files['.kalem/base-records.json'] = {
          raw: JSON.stringify({ version: 1, updatedAt: Date.now(), records: remaining }, null, 2),
          updatedAt: Date.now(),
          createdAt: baseRecordsEntry?.createdAt || Date.now(),
        };
        saveMemoryStore(store);
      }
      legacyUnresolved = remaining;
    }

    const seenUnresolvedIds = new Set<string>();
    const unresolvedRecords: UnresolvedBaseRecord[] = [];
    for (const b of bases) {
      if (b.systemKind === 'members' || !Array.isArray(b.unresolvedRecords)) continue;
      for (const rec of b.unresolvedRecords) {
        if (seenUnresolvedIds.has(rec.id)) continue;
        seenUnresolvedIds.add(rec.id);
        unresolvedRecords.push(rec);
      }
    }
    for (const rec of legacyUnresolved) {
      if (seenUnresolvedIds.has(rec.id)) continue;
      seenUnresolvedIds.add(rec.id);
      unresolvedRecords.push(rec);
    }
    const realNoteIds = new Set(notes.map((n) => n.id));
    for (const rec of unresolvedRecords) {
      notes.push(unresolvedRecordToNoteSummary(rec));
    }
    const validRecordIds = new Set<string>([
      ...realNoteIds,
      ...unresolvedRecords.map((r) => r.id),
    ]);
    for (let i = 0; i < bases.length; i++) {
      if (bases[i].systemKind === 'members') continue;
      const { base: pruned, changed } = pruneDeletedRecordIdsFromBase(bases[i], validRecordIds);
      if (changed || dirtyBaseIds.has(bases[i].id)) {
        bases[i] = pruned;
        if (bases[i].filePath && store.files[bases[i].filePath!]) {
          store.files[bases[i].filePath!] = {
            raw: serializeBaseFileContent(pruned),
            updatedAt: Date.now(),
            createdAt: store.files[bases[i].filePath!]?.createdAt || Date.now(),
          };
          saveMemoryStore(store);
        }
      }
    }

    const folderMap = new Map<string, VaultTreeNode>();
    const roots: VaultTreeNode[] = [];

    const ensureFolderNode = (folderPath: string): VaultTreeNode => {
      const existing = folderMap.get(folderPath);
      if (existing) return existing;
      const parts = folderPath.split('/');
      const baseCfg = baseByFolder.get(folderPath);
      const node: VaultTreeNode = {
        id: folderPath,
        name: baseCfg ? baseCfg.name : parts[parts.length - 1],
        path: folderPath,
        type: 'folder',
        icon: baseCfg?.icon,
        isBase: Boolean(baseCfg),
        isDatabase: Boolean(baseCfg),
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

    for (const b of standaloneBaseFiles) {
      const parts = b.id.split('/');
      const parentDir = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
      const node: VaultTreeNode = {
        id: b.id,
        name: b.name,
        path: b.id,
        type: 'base',
        icon: b.icon,
        isBase: true,
        isDatabase: true,
      };
      if (parentDir) {
        const parent = ensureFolderNode(parentDir);
        parent.children!.push(node);
      } else {
        roots.push(node);
      }
    }

    for (const c of canvases) {
      const node: VaultTreeNode = {
        id: c.id,
        name: c.name,
        path: c.path,
        type: 'canvas',
      };
      if (c.folder) {
        const parent = ensureFolderNode(c.folder);
        parent.children!.push(node);
      } else {
        roots.push(node);
      }
    }

    const sortNodes = (list: VaultTreeNode[]) => {
      list.sort((a, b) => {
        if (a.type === 'folder' && b.type !== 'folder') return -1;
        if (a.type !== 'folder' && b.type === 'folder') return 1;
        return a.name.localeCompare(b.name, browserLocale);
      });
      for (const n of list) {
        if (n.children) sortNodes(n.children);
      }
    };
    sortNodes(roots);

    const exactIdLookup = new Map<string, NoteSummary>();
    const lookup = new Map<string, NoteSummary>();
    for (const n of notes) {
      const idKey = normalizeNoteMatchKey(n.id);
      if (idKey && !exactIdLookup.has(idKey)) {
        exactIdLookup.set(idKey, n);
      }
      for (const key of getNoteMatchKeys(n)) {
        if (!lookup.has(key)) {
          lookup.set(key, n);
        }
      }
    }

    const backlinks: Record<string, BacklinkEntry[]> = {};
    for (const src of notes) {
      const body = bodies.get(src.id) || '';
      for (const target of src.outgoingLinks) {
        const linkKey = normalizeNoteMatchKey(target);
        const dest = exactIdLookup.get(linkKey) ?? lookup.get(linkKey);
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

    const defaultMembersFolder = browserLocale === 'tr' ? 'Üyeler' : 'Members';
    const loadBrowserTeamConfig = (): TeamConfig => {
      try {
        const raw = localStorage.getItem('kalem_browser_team_config');
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<TeamConfig>;
          return {
            version: 1,
            enabled: Boolean(parsed.enabled),
            teamName: typeof parsed.teamName === 'string' ? parsed.teamName : '',
            membersFolder:
              typeof parsed.membersFolder === 'string' && parsed.membersFolder.trim()
                ? parsed.membersFolder.trim()
                : defaultMembersFolder,
            autoAuthorMetadata:
              typeof parsed.autoAuthorMetadata === 'boolean'
                ? parsed.autoAuthorMetadata
                : true,
            updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
          };
        }
      } catch {
        // ignore
      }
      return {
        version: 1,
        enabled: false,
        teamName: '',
        membersFolder: defaultMembersFolder,
        autoAuthorMetadata: true,
        updatedAt: 0,
      };
    };

    const loadBrowserMembers = (): MemberProfile[] => {
      try {
        const raw = localStorage.getItem('kalem_browser_members');
        if (raw) {
          const parsed = JSON.parse(raw) as MemberProfile[];
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {
        // ignore
      }
      return [];
    };

    const teamConfig = loadBrowserTeamConfig();
    const members = loadBrowserMembers();
    const memberByHandle = new Map<string, MemberProfile>();
    for (const profile of members) {
      memberByHandle.set(profile.handle.toLowerCase(), profile);
    }

    const knownHandles = new Set(memberByHandle.keys());
    const mentions: Record<string, MentionEntry[]> = {};
    for (const src of notes) {
      const body = bodies.get(src.id) || '';
      for (const m of extractUserMentions(body, knownHandles)) {
        if (!mentions[m.handle]) mentions[m.handle] = [];
        mentions[m.handle].push({
          id: `${src.id}:${m.handle}:${m.lineIndex}`,
          handle: m.handle,
          sourceId: src.id,
          sourceTitle: src.title,
          sourceIcon: src.icon,
          context: m.context,
          updatedAt: src.updatedAt,
        });
        const memberProfile = memberByHandle.get(m.handle);
        const linkedNoteId = memberProfile?.noteId;
        if (linkedNoteId && linkedNoteId !== src.id) {
          if (!backlinks[linkedNoteId]) backlinks[linkedNoteId] = [];
          if (!backlinks[linkedNoteId].some((b) => b.sourceId === src.id)) {
            backlinks[linkedNoteId].push({
              sourceId: src.id,
              sourceTitle: src.title,
              sourceIcon: src.icon,
              context: m.context,
            });
          }
        }
      }
    }

    const tagMap = new Map<string, { tag: string; count: number }>();
    for (const n of notes) {
      for (const t of n.tags) {
        const key = t.toLowerCase();
        const existing = tagMap.get(key);
        if (existing) {
          existing.count += 1;
          if (existing.tag === existing.tag.toLowerCase() && t !== t.toLowerCase()) {
            existing.tag = t;
          }
        } else {
          tagMap.set(key, { tag: t, count: 1 });
        }
      }
    }
    const allTags: TagCount[] = Array.from(tagMap.values())
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, browserLocale));

    const loadBrowserMembersBase = (): BaseConfig | undefined => {
      if (!teamConfig.enabled) return undefined;
      try {
        const raw = localStorage.getItem('kalem_browser_members_base');
        if (raw) {
          const parsed = JSON.parse(raw) as BaseConfig;
          if (parsed && Array.isArray(parsed.properties) && Array.isArray(parsed.views)) {
            return {
              ...parsed,
              id: MEMBERS_BASE_ID,
              filePath: MEMBERS_BASE_ID,
              sourceFolder: MEMBERS_BASE_SOURCE_FOLDER,
              systemKind: 'members',
            };
          }
        }
      } catch {
        // ignore
      }
      return createDefaultMembersBaseConfig(browserLocale, teamConfig.teamName);
    };

    const membersBase = loadBrowserMembersBase();

    const tasks: VaultTaskEntry[] = [];
    const missingAssets: MissingAssetEntry[] = [];
    const assetStore = loadBrowserAssets();
    for (const n of notes) {
      const body = bodies.get(n.id) || '';
      for (const item of extractTasks(body)) {
        tasks.push({
          id: `${n.id}:${item.lineIndex}`,
          sourceId: n.id,
          sourceTitle: n.title,
          sourceIcon: n.icon,
          lineIndex: item.lineIndex,
          text: item.text,
          checked: item.checked,
          updatedAt: n.updatedAt,
        });
      }
      for (const asset of extractLocalAssets(body, n.frontmatter)) {
        if (!assetStore[asset.path]) {
          missingAssets.push({
            id: `missing-asset:${n.id}:${asset.path}`,
            sourceId: n.id,
            sourceTitle: n.title,
            assetPath: asset.path,
          });
        }
      }
    }
    tasks.sort((a, b) => Number(a.checked) - Number(b.checked) || b.updatedAt - a.updatedAt);
    const unlinkedMentions = findUnlinkedMentions(notes, bodies, backlinks);

    return {
      vaultPath: getBrowserVaultPath(browserLocale),
      vaultName: 'Kalemlique Vault',
      tree: roots,
      notes,
      canvases,
      bases,
      databases: bases,
      members,
      teamConfig,
      membersBase,
      mentions,
      backlinks,
      unlinkedMentions,
      tasks,
      missingAssets,
      allTags,
    };
  };

  const getBrowserTeamConfig = (): TeamConfig => {
    const defaultFolder = getBrowserLocale() === 'tr' ? 'Üyeler' : 'Members';
    try {
      const raw = localStorage.getItem('kalem_browser_team_config');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<TeamConfig>;
        return {
          version: 1,
          enabled: Boolean(parsed.enabled),
          teamName: typeof parsed.teamName === 'string' ? parsed.teamName : '',
          membersFolder:
            typeof parsed.membersFolder === 'string' && parsed.membersFolder.trim()
              ? parsed.membersFolder.trim()
              : defaultFolder,
          autoAuthorMetadata:
            typeof parsed.autoAuthorMetadata === 'boolean'
              ? parsed.autoAuthorMetadata
              : true,
          updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
        };
      }
    } catch {
      // ignore
    }
    return {
      version: 1,
      enabled: false,
      teamName: '',
      membersFolder: defaultFolder,
      autoAuthorMetadata: true,
      updatedAt: 0,
    };
  };

  const saveBrowserTeamConfig = (patch: Partial<TeamConfig>): TeamConfig => {
    const cur = getBrowserTeamConfig();
    const next: TeamConfig = {
      version: 1,
      enabled: typeof patch.enabled === 'boolean' ? patch.enabled : cur.enabled,
      teamName: typeof patch.teamName === 'string' ? patch.teamName.trim() : cur.teamName,
      membersFolder:
        typeof patch.membersFolder === 'string' && patch.membersFolder.trim()
          ? patch.membersFolder.trim()
          : cur.membersFolder,
      autoAuthorMetadata:
        typeof patch.autoAuthorMetadata === 'boolean'
          ? patch.autoAuthorMetadata
          : cur.autoAuthorMetadata,
      updatedAt: Date.now(),
    };
    try {
      localStorage.setItem('kalem_browser_team_config', JSON.stringify(next));
    } catch {
      // ignore
    }
    return next;
  };

  return {
    platform:
      typeof navigator !== 'undefined' && /win/i.test(navigator.platform)
        ? 'win32'
        : 'darwin',
    hasTitleBarOverlay: false,
    setTitleBarOverlay: async () => {},
    setAppIcon: async () => false,
    resetOsAppIcon: async () => false,
    runWindowMenuCommand: async () => false,
    getVaultInfo: async () => {
      const tc = getBrowserTeamConfig();
      const kind: VaultKind = tc.enabled ? 'team' : 'personal';
      return {
        vaultPath: getBrowserVaultPath(getBrowserLocale()),
        vaultName: 'Kalemlique Vault',
        vaultKind: kind,
      };
    },
    getVaultProfiles: async () => {
      const tc = getBrowserTeamConfig();
      const kind: VaultKind = tc.enabled ? 'team' : 'personal';
      let savedFavorites: string[] = [];
      if (typeof localStorage !== 'undefined') {
        try {
          const raw =
            localStorage.getItem('kalemlique_browser_favorite_notes') ||
            localStorage.getItem('kalemlique_browser_pinned_notes');
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              savedFavorites = parsed.filter((x): x is string => typeof x === 'string' && Boolean(x.trim()));
            }
          } else {
            const legacyHome = localStorage.getItem('kalemlique_browser_home_note');
            if (legacyHome) savedFavorites = [legacyHome];
          }
        } catch {
          savedFavorites = [];
        }
      }
      return [
        {
          id: `${kind}:browser`,
          name: 'Kalemlique Vault',
          kind,
          path: getBrowserVaultPath(getBrowserLocale()),
          ...(savedFavorites.length > 0 ? { favoriteNoteIds: savedFavorites } : {}),
          lastOpenedAt: Date.now(),
        },
      ];
    },
    openVaultProfile: async () => scan(),
    updateVaultProfile: async (payload) => {
      if (payload.kind) {
        saveBrowserTeamConfig({ enabled: payload.kind === 'team' });
      }
      let savedFavorites: string[] = [];
      if (typeof localStorage !== 'undefined') {
        if (payload.favoriteNoteIds !== undefined) {
          savedFavorites = Array.from(
            new Set(payload.favoriteNoteIds.map((x) => x.trim()).filter(Boolean))
          );
          if (savedFavorites.length > 0) {
            localStorage.setItem('kalemlique_browser_favorite_notes', JSON.stringify(savedFavorites));
          } else {
            localStorage.removeItem('kalemlique_browser_favorite_notes');
          }
          localStorage.removeItem('kalemlique_browser_pinned_notes');
          localStorage.removeItem('kalemlique_browser_home_note');
        } else {
          try {
            const raw =
              localStorage.getItem('kalemlique_browser_favorite_notes') ||
              localStorage.getItem('kalemlique_browser_pinned_notes');
            if (raw) {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed)) {
                savedFavorites = parsed.filter((x): x is string => typeof x === 'string' && Boolean(x.trim()));
              }
            }
          } catch {
            savedFavorites = [];
          }
        }
      }
      const tc = getBrowserTeamConfig();
      const kind: VaultKind = payload.kind ?? (tc.enabled ? 'team' : 'personal');
      return [
        {
          id: `${kind}:${payload.newPath || payload.path}`,
          name: payload.name || 'Kalemlique Vault',
          kind,
          path: payload.newPath || payload.path,
          ...(savedFavorites.length > 0 ? { favoriteNoteIds: savedFavorites } : {}),
          lastOpenedAt: Date.now(),
        },
      ];
    },
    removeVaultProfile: async () => [],
    pickFolderPath: async () => null,
    selectVaultFolder: async () => null,
    importDocuments: async () => ({
      canceled: true,
      createdNoteIds: [],
      createdBaseIds: [],
      errors: ['File import is available in the desktop app.'],
    }),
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
        newId = doc.folder
          ? `${doc.folder}/${safe} ${Date.now().toString().slice(-3)}.md`
          : `${safe} ${Date.now().toString().slice(-3)}.md`;
      }
      const raw = serializeFrontmatter({ ...doc.frontmatter, title: clean }, doc.content);
      delete store.files[noteId];
      store.files[newId] = { raw, updatedAt: Date.now(), createdAt: entry.createdAt };

      // Propagate relative-path wikilinks across browser demo store
      const oldRelNoExt = noteId.replace(/\.md$/i, '');
      const newRelNoExt = newId.replace(/\.md$/i, '');
      if (oldRelNoExt.toLowerCase() !== newRelNoExt.toLowerCase()) {
        const escapedOld = oldRelNoExt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const linkRe = new RegExp(`\\[\\[${escapedOld}(#[^\\]|]+)?(\\|[^\\]]+)?\\]\\]`, 'gi');
        for (const [fPath, fEntry] of Object.entries(store.files)) {
          if (fPath === newId || !fPath.toLowerCase().endsWith('.md')) continue;
          const updatedRaw = fEntry.raw.replace(linkRe, (_m, h = '', a = '') => `[[${newRelNoExt}${h}${a}]]`);
          if (updatedRaw !== fEntry.raw) {
            store.files[fPath] = { ...fEntry, raw: updatedRaw, updatedAt: Date.now() };
          }
        }
      }

      saveMemoryStore(store);
      notify();
      return parseDoc(newId, store.files[newId]);
    },
    moveNote: async (noteId, targetFolder) => {
      const store = loadMemoryStore();
      const entry = store.files[noteId];
      if (!entry) return null;
      const doc = parseDoc(noteId, entry);
      const cleanFolder = targetFolder.replace(/^\/+|\/+$/g, '');
      if (cleanFolder === doc.folder) return doc;
      if (cleanFolder && !store.folders.includes(cleanFolder)) {
        store.folders.push(cleanFolder);
      }
      let newId = cleanFolder ? `${cleanFolder}/${doc.name}.md` : `${doc.name}.md`;
      if (store.files[newId]) {
        newId = cleanFolder
          ? `${cleanFolder}/${doc.name} ${Date.now().toString().slice(-3)}.md`
          : `${doc.name} ${Date.now().toString().slice(-3)}.md`;
      }
      delete store.files[noteId];
      store.files[newId] = { ...entry, updatedAt: Date.now() };

      const oldRelNoExt = noteId.replace(/\.md$/i, '');
      const newRelNoExt = newId.replace(/\.md$/i, '');
      if (oldRelNoExt.toLowerCase() !== newRelNoExt.toLowerCase()) {
        const escapedOld = oldRelNoExt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const linkRe = new RegExp(`\\[\\[${escapedOld}(#[^\\]|]+)?(\\|[^\\]]+)?\\]\\]`, 'gi');
        for (const [fPath, fEntry] of Object.entries(store.files)) {
          if (fPath === newId || !fPath.toLowerCase().endsWith('.md')) continue;
          const updatedRaw = fEntry.raw.replace(linkRe, (_m, h = '', a = '') => `[[${newRelNoExt}${h}${a}]]`);
          if (updatedRaw !== fEntry.raw) {
            store.files[fPath] = { ...fEntry, raw: updatedRaw, updatedAt: Date.now() };
          }
        }
      }

      saveMemoryStore(store);
      notify();
      return parseDoc(newId, store.files[newId]);
    },
    deleteNote: async (noteId) => {
      const store = loadMemoryStore();
      if (isUnresolvedBaseRecordId(noteId)) {
        const now = Date.now();
        for (const [fPath, fEntry] of Object.entries(store.files)) {
          if (!fPath.toLowerCase().endsWith('.base')) continue;
          try {
            const parsed = parseBaseFileContent(fEntry.raw);
            const norm = normalizeBaseConfig(parsed, fPath, parsed.name || fPath, [], { filePath: fPath });
            if (Array.isArray(norm.unresolvedRecords)) {
              const nextList = norm.unresolvedRecords.filter((r) => r.id !== noteId);
              if (nextList.length !== norm.unresolvedRecords.length) {
                const updatedBase: BaseConfig = {
                  ...norm,
                  unresolvedRecords: nextList.length > 0 ? nextList : undefined,
                };
                store.files[fPath] = {
                  raw: serializeBaseFileContent(updatedBase),
                  updatedAt: now,
                  createdAt: fEntry.createdAt || now,
                };
                saveMemoryStore(store);
                notify();
                return true;
              }
            }
          } catch {
            // ignore
          }
        }
        const entry = store.files['.kalem/base-records.json'];
        if (!entry) return false;
        try {
          const parsed = JSON.parse(entry.raw) as { records?: UnresolvedBaseRecord[] };
          const list = Array.isArray(parsed.records) ? parsed.records : [];
          const next = list.filter((r) => r.id !== noteId);
          if (next.length === list.length) return false;
          store.files['.kalem/base-records.json'] = {
            raw: JSON.stringify({ version: 1, updatedAt: now, records: next }, null, 2),
            updatedAt: now,
            createdAt: entry.createdAt || now,
          };
          saveMemoryStore(store);
          notify();
          return true;
        } catch {
          return false;
        }
      }
      if (!store.files[noteId]) return false;
      delete store.files[noteId];
      saveMemoryStore(store);
      notify();
      return true;
    },
    createUnresolvedBaseRecord: async (payload) => {
      const store = loadMemoryStore();
      const now = Date.now();
      const cleanTitle = (payload.title || 'New Page').trim() || 'New Page';
      const cleanFolder = (payload.folder || '').replace(/^\/+|\/+$/g, '');
      const fm: NoteFrontmatter = { ...(payload.frontmatter || {}), title: cleanTitle };

      const fileBases: BaseConfig[] = [];
      for (const [fPath, fEntry] of Object.entries(store.files)) {
        if (!fPath.toLowerCase().endsWith('.base')) continue;
        try {
          const parsed = parseBaseFileContent(fEntry.raw);
          fileBases.push(normalizeBaseConfig(parsed, fPath, parsed.name || fPath, [], { filePath: fPath }));
        } catch {
          // ignore
        }
      }
      const targetBase = findMatchingBaseForUnresolvedRecord(fileBases, cleanFolder, payload.baseId);
      const resolvedBaseId = targetBase?.id || payload.baseId;

      const rec: UnresolvedBaseRecord = {
        id: `${UNRESOLVED_BASE_RECORD_PREFIX}${crypto.randomUUID()}`,
        ...(resolvedBaseId ? { baseId: resolvedBaseId } : {}),
        folder: cleanFolder,
        name: cleanTitle,
        title: cleanTitle,
        ...(payload.icon ? { icon: payload.icon } : {}),
        ...(payload.cover ? { cover: payload.cover } : {}),
        frontmatter: fm,
        createdAt: now,
        updatedAt: now,
      };

      if (targetBase && targetBase.filePath && store.files[targetBase.filePath]) {
        const nextList = [...(targetBase.unresolvedRecords || []), rec];
        store.files[targetBase.filePath] = {
          raw: serializeBaseFileContent({ ...targetBase, unresolvedRecords: nextList }),
          updatedAt: now,
          createdAt: store.files[targetBase.filePath].createdAt || now,
        };
        saveMemoryStore(store);
        notify();
        return unresolvedRecordToNoteSummary(rec);
      }

      let list: UnresolvedBaseRecord[] = [];
      const entry = store.files['.kalem/base-records.json'];
      if (entry) {
        try {
          const parsed = JSON.parse(entry.raw) as { records?: UnresolvedBaseRecord[] };
          if (Array.isArray(parsed.records)) list = parsed.records;
        } catch {
          list = [];
        }
      }
      list.push(rec);
      store.files['.kalem/base-records.json'] = {
        raw: JSON.stringify({ version: 1, updatedAt: now, records: list }, null, 2),
        updatedAt: now,
        createdAt: entry?.createdAt || now,
      };
      saveMemoryStore(store);
      notify();
      return unresolvedRecordToNoteSummary(rec);
    },
    updateUnresolvedBaseRecord: async (recordId, patch) => {
      const store = loadMemoryStore();
      const applyPatch = (prev: UnresolvedBaseRecord): UnresolvedBaseRecord => {
        const nextFm: NoteFrontmatter = patch.frontmatter
          ? patch.mergeFrontmatter
            ? { ...prev.frontmatter, ...patch.frontmatter }
            : { ...patch.frontmatter }
          : { ...prev.frontmatter };
        for (const [k, v] of Object.entries(nextFm)) {
          if (v === null || v === undefined) delete nextFm[k];
        }
        const nextTitle =
          (patch.title !== undefined ? patch.title.trim() : undefined) ||
          (typeof nextFm.title === 'string' ? nextFm.title.trim() : '') ||
          prev.title ||
          'New Page';
        nextFm.title = nextTitle;
        return {
          ...prev,
          folder: patch.folder !== undefined ? patch.folder.replace(/^\/+|\/+$/g, '') : prev.folder,
          name: nextTitle,
          title: nextTitle,
          icon: patch.icon !== undefined ? patch.icon || undefined : prev.icon,
          cover: patch.cover !== undefined ? patch.cover || undefined : prev.cover,
          frontmatter: nextFm,
          updatedAt: Date.now(),
        };
      };

      for (const [fPath, fEntry] of Object.entries(store.files)) {
        if (!fPath.toLowerCase().endsWith('.base')) continue;
        try {
          const parsed = parseBaseFileContent(fEntry.raw);
          const norm = normalizeBaseConfig(parsed, fPath, parsed.name || fPath, [], { filePath: fPath });
          if (Array.isArray(norm.unresolvedRecords)) {
            const idx = norm.unresolvedRecords.findIndex((r) => r.id === recordId);
            if (idx !== -1) {
              const updated = applyPatch(norm.unresolvedRecords[idx]);
              const nextList = [...norm.unresolvedRecords];
              nextList[idx] = updated;
              store.files[fPath] = {
                raw: serializeBaseFileContent({ ...norm, unresolvedRecords: nextList }),
                updatedAt: Date.now(),
                createdAt: fEntry.createdAt || Date.now(),
              };
              saveMemoryStore(store);
              notify();
              return unresolvedRecordToNoteSummary(updated);
            }
          }
        } catch {
          // ignore
        }
      }

      const entry = store.files['.kalem/base-records.json'];
      if (!entry) return null;
      let list: UnresolvedBaseRecord[] = [];
      try {
        const parsed = JSON.parse(entry.raw) as { records?: UnresolvedBaseRecord[] };
        if (Array.isArray(parsed.records)) list = parsed.records;
      } catch {
        return null;
      }
      const idx = list.findIndex((r) => r.id === recordId);
      if (idx === -1) return null;
      const updated = applyPatch(list[idx]);
      list[idx] = updated;
      store.files['.kalem/base-records.json'] = {
        raw: JSON.stringify({ version: 1, updatedAt: Date.now(), records: list }, null, 2),
        updatedAt: Date.now(),
        createdAt: entry.createdAt || Date.now(),
      };
      saveMemoryStore(store);
      notify();
      return unresolvedRecordToNoteSummary(updated);
    },
    deleteUnresolvedBaseRecord: async (recordId) => {
      const store = loadMemoryStore();
      const now = Date.now();
      for (const [fPath, fEntry] of Object.entries(store.files)) {
        if (!fPath.toLowerCase().endsWith('.base')) continue;
        try {
          const parsed = parseBaseFileContent(fEntry.raw);
          const norm = normalizeBaseConfig(parsed, fPath, parsed.name || fPath, [], { filePath: fPath });
          if (Array.isArray(norm.unresolvedRecords)) {
            const nextList = norm.unresolvedRecords.filter((r) => r.id !== recordId);
            if (nextList.length !== norm.unresolvedRecords.length) {
              store.files[fPath] = {
                raw: serializeBaseFileContent({
                  ...norm,
                  unresolvedRecords: nextList.length > 0 ? nextList : undefined,
                }),
                updatedAt: now,
                createdAt: fEntry.createdAt || now,
              };
              saveMemoryStore(store);
              notify();
              return true;
            }
          }
        } catch {
          // ignore
        }
      }
      const entry = store.files['.kalem/base-records.json'];
      if (!entry) return false;
      try {
        const parsed = JSON.parse(entry.raw) as { records?: UnresolvedBaseRecord[] };
        const list = Array.isArray(parsed.records) ? parsed.records : [];
        const next = list.filter((r) => r.id !== recordId);
        if (next.length === list.length) return false;
        store.files['.kalem/base-records.json'] = {
          raw: JSON.stringify({ version: 1, updatedAt: now, records: next }, null, 2),
          updatedAt: now,
          createdAt: entry.createdAt || now,
        };
        saveMemoryStore(store);
        notify();
        return true;
      } catch {
        return false;
      }
    },
    materializeBaseRecord: async (recordId) => {
      const store = loadMemoryStore();
      const now = Date.now();
      let rec: UnresolvedBaseRecord | null = null;
      for (const [fPath, fEntry] of Object.entries(store.files)) {
        if (!fPath.toLowerCase().endsWith('.base')) continue;
        try {
          const parsed = parseBaseFileContent(fEntry.raw);
          const norm = normalizeBaseConfig(parsed, fPath, parsed.name || fPath, [], { filePath: fPath });
          if (Array.isArray(norm.unresolvedRecords)) {
            const idx = norm.unresolvedRecords.findIndex((r) => r.id === recordId);
            if (idx !== -1) {
              rec = norm.unresolvedRecords[idx];
              const nextList = norm.unresolvedRecords.filter((r) => r.id !== recordId);
              store.files[fPath] = {
                raw: serializeBaseFileContent({
                  ...norm,
                  unresolvedRecords: nextList.length > 0 ? nextList : undefined,
                }),
                updatedAt: now,
                createdAt: fEntry.createdAt || now,
              };
              break;
            }
          }
        } catch {
          // ignore
        }
      }

      if (!rec) {
        const entry = store.files['.kalem/base-records.json'];
        if (!entry) return null;
        let list: UnresolvedBaseRecord[] = [];
        try {
          const parsed = JSON.parse(entry.raw) as { records?: UnresolvedBaseRecord[] };
          if (Array.isArray(parsed.records)) list = parsed.records;
        } catch {
          return null;
        }
        const idx = list.findIndex((r) => r.id === recordId);
        if (idx === -1) return null;
        rec = list[idx];
        list.splice(idx, 1);
        store.files['.kalem/base-records.json'] = {
          raw: JSON.stringify({ version: 1, updatedAt: now, records: list }, null, 2),
          updatedAt: now,
          createdAt: entry.createdAt || now,
        };
      }

      const cleanTitle = rec.title || rec.name || 'New Page';
      const fm: NoteFrontmatter = {
        ...(rec.frontmatter || {}),
        title: cleanTitle,
        ...(rec.icon ? { icon: rec.icon } : {}),
        ...(rec.cover ? { cover: rec.cover } : {}),
      };
      const cleanFolder = (rec.folder || '').replace(/^\/+|\/+$/g, '');
      const safe = sanitizeName(cleanTitle);
      let filePath = cleanFolder ? `${cleanFolder}/${safe}.md` : `${safe}.md`;
      let counter = 2;
      while (store.files[filePath]) {
        filePath = cleanFolder ? `${cleanFolder}/${safe} ${counter}.md` : `${safe} ${counter}.md`;
        counter += 1;
      }
      const raw = serializeFrontmatter(fm, '');
      store.files[filePath] = { raw, updatedAt: now, createdAt: now };
      for (const [fPath, fEntry] of Object.entries(store.files)) {
        if (!fPath.toLowerCase().endsWith('.base')) continue;
        try {
          const parsed = parseBaseFileContent(fEntry.raw);
          const norm = normalizeBaseConfig(parsed, fPath, parsed.name || fPath, [], { filePath: fPath });
          const { base: remapped, changed } = remapRecordIdInBase(norm, recordId, filePath);
          if (changed) {
            store.files[fPath] = {
              raw: serializeBaseFileContent(remapped),
              updatedAt: now,
              createdAt: fEntry.createdAt || now,
            };
          }
        } catch {
          // ignore
        }
      }
      saveMemoryStore(store);
      notify();
      return parseDoc(filePath, store.files[filePath]);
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
    renameFolder: async (folderPath, newName) => {
      const store = loadMemoryStore();
      const oldRel = folderPath.replace(/^\/+|\/+$/g, '');
      const clean = newName.trim();
      if (!oldRel || !clean) return null;
      const idx = oldRel.lastIndexOf('/');
      const parent = idx >= 0 ? oldRel.slice(0, idx) : '';
      const safe = sanitizeName(clean);
      let newRel = parent ? `${parent}/${safe}` : safe;
      if (newRel === oldRel) return { oldPath: oldRel, newPath: oldRel };
      if (newRel.toLowerCase() !== oldRel.toLowerCase()) {
        let counter = 2;
        while (store.folders.some((f) => f.toLowerCase() === newRel.toLowerCase())) {
          newRel = parent ? `${parent}/${safe} ${counter}` : `${safe} ${counter}`;
          counter += 1;
        }
      }

      const rewrite = (p: string): string =>
        p === oldRel
          ? newRel
          : p.startsWith(`${oldRel}/`)
            ? `${newRel}${p.slice(oldRel.length)}`
            : p;

      store.folders = store.folders.map(rewrite);
      const nextFiles: typeof store.files = {};
      for (const [k, entry] of Object.entries(store.files)) {
        const nextKey = rewrite(k);
        if (nextKey.toLowerCase().endsWith('.base')) {
          const parsed = parseBaseFileContent(entry.raw);
          let changed = false;
          if (typeof parsed.sourceFolder === 'string') {
            const nf = rewrite(parsed.sourceFolder);
            if (nf !== parsed.sourceFolder) {
              parsed.sourceFolder = nf;
              changed = true;
            }
          }
          if (changed) {
            const normalized = normalizeBaseConfig(
              parsed,
              nextKey,
              parsed.name || nextKey.split('/').pop()?.replace(/\.base$/i, '') || 'Base',
              [],
              { filePath: nextKey }
            );
            nextFiles[nextKey] = {
              ...entry,
              raw: serializeBaseFileContent(normalized),
              updatedAt: Date.now(),
            };
            continue;
          }
        }
        nextFiles[nextKey] = entry;
      }
      store.files = nextFiles;
      saveMemoryStore(store);
      notify();
      return { oldPath: oldRel, newPath: newRel };
    },
    moveFolder: async (folderPath, targetFolder) => {
      const store = loadMemoryStore();
      const oldRel = folderPath.replace(/^\/+|\/+$/g, '');
      const cleanTarget = targetFolder.replace(/^\/+|\/+$/g, '');
      if (!oldRel || cleanTarget === oldRel || cleanTarget.startsWith(`${oldRel}/`)) {
        return null;
      }
      const parts = oldRel.split('/');
      const currentParent = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
      if (cleanTarget === currentParent) return { oldPath: oldRel, newPath: oldRel };
      const folderName = parts[parts.length - 1];
      let newRel = cleanTarget ? `${cleanTarget}/${folderName}` : folderName;
      let counter = 2;
      while (store.folders.includes(newRel)) {
        newRel = cleanTarget
          ? `${cleanTarget}/${folderName} ${counter}`
          : `${folderName} ${counter}`;
        counter += 1;
      }
      const rewrite = (p: string): string =>
        p === oldRel
          ? newRel
          : p.startsWith(`${oldRel}/`)
            ? `${newRel}${p.slice(oldRel.length)}`
            : p;
      store.folders = store.folders.map(rewrite);
      const nextFiles: typeof store.files = {};
      for (const [k, entry] of Object.entries(store.files)) {
        const nextKey = rewrite(k);
        if (nextKey.toLowerCase().endsWith('.base')) {
          const parsed = parseBaseFileContent(entry.raw);
          if (typeof parsed.sourceFolder === 'string') {
            const nf = rewrite(parsed.sourceFolder);
            if (nf !== parsed.sourceFolder) {
              parsed.sourceFolder = nf;
              const normalized = normalizeBaseConfig(
                parsed,
                nextKey,
                parsed.name || nextKey.split('/').pop()?.replace(/\.base$/i, '') || 'Base',
                [],
                { filePath: nextKey }
              );
              nextFiles[nextKey] = {
                ...entry,
                raw: serializeBaseFileContent(normalized),
                updatedAt: Date.now(),
              };
              continue;
            }
          }
        }
        nextFiles[nextKey] = entry;
      }
      store.files = nextFiles;
      saveMemoryStore(store);
      notify();
      return { oldPath: oldRel, newPath: newRel };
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
    importExternalFiles: async (entries, targetFolder = '') => {
      const store = loadMemoryStore();
      const cleanTarget = targetFolder.replace(/^\/+|\/+$/g, '');
      const now = Date.now();
      const result: import('@shared/types').ExternalImportResult = {
        importedNotes: [],
        importedCanvases: [],
        importedBases: [],
        importedFolders: [],
        importedAssets: [],
        skippedCount: 0,
      };
      const seenFolders = new Set<string>();
      const ensureFolders = (dirRel: string) => {
        if (!dirRel) return;
        const parts = dirRel.split('/').filter(Boolean);
        let acc = '';
        for (const p of parts) {
          acc = acc ? `${acc}/${p}` : p;
          if (!store.folders.includes(acc)) {
            store.folders.push(acc);
          }
          if (!seenFolders.has(acc)) {
            seenFolders.add(acc);
            result.importedFolders.push(acc);
          }
        }
      };

      for (const entry of entries) {
        const cleanRel = entry.relativePath
          .replace(/\\/g, '/')
          .replace(/^\/+|\/+$/g, '');
        if (!cleanRel) {
          result.skippedCount += 1;
          continue;
        }
        const parts = cleanRel.split('/').filter(Boolean);
        const rawName = parts[parts.length - 1] || 'Imported';
        const subDir = parts.slice(0, -1).join('/');
        const destDir = [cleanTarget, subDir].filter(Boolean).join('/');
        ensureFolders(destDir);

        const dotIdx = rawName.lastIndexOf('.');
        const ext = dotIdx >= 0 ? rawName.slice(dotIdx).toLowerCase() : '';
        const stem = sanitizeName(dotIdx >= 0 ? rawName.slice(0, dotIdx) : rawName);

        const allocKey = (extOut: string) => {
          let key = destDir ? `${destDir}/${stem}${extOut}` : `${stem}${extOut}`;
          let c = 2;
          while (store.files[key]) {
            key = destDir
              ? `${destDir}/${stem} ${c}${extOut}`
              : `${stem} ${c}${extOut}`;
            c += 1;
          }
          return key;
        };

        if (['.md', '.markdown', '.mdown', '.mkd', '.txt'].includes(ext)) {
          const key = allocKey('.md');
          store.files[key] = {
            raw: entry.textContent ?? '',
            createdAt: now,
            updatedAt: now,
          };
          result.importedNotes.push(key);
        } else if (ext === '.canvas') {
          const key = allocKey('.canvas');
          store.files[key] = {
            raw: entry.textContent ?? '{"nodes":[],"edges":[],"strokes":[]}',
            createdAt: now,
            updatedAt: now,
          };
          result.importedCanvases.push(key);
        } else if (ext === '.base') {
          const key = allocKey('.base');
          store.files[key] = {
            raw: entry.textContent ?? '',
            createdAt: now,
            updatedAt: now,
          };
          result.importedBases.push(key);
        } else if (entry.base64Data) {
          const assetRel = `_assets/${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}-${rawName}`;
          const dataUrl = entry.base64Data.startsWith('data:')
            ? entry.base64Data
            : `data:application/octet-stream;base64,${entry.base64Data}`;
          saveBrowserAsset(assetRel, dataUrl);
          result.importedAssets.push(assetRel);
          const key = allocKey('.md');
          const isImg = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(rawName);
          const isPdf = /\.pdf$/i.test(rawName);
          const body = isImg
            ? `![${stem}](${assetRel})\n`
            : isPdf
              ? `[pdf: ${rawName}](${assetRel})\n`
              : `[file: ${rawName}](${assetRel})\n`;
          store.files[key] = { raw: body, createdAt: now, updatedAt: now };
          result.importedNotes.push(key);
        } else {
          result.skippedCount += 1;
        }
      }

      saveMemoryStore(store);
      notify();

      if (
        result.importedFolders.length === 0 &&
        result.importedNotes.length +
          result.importedCanvases.length +
          result.importedBases.length ===
          1
      ) {
        if (result.importedNotes.length === 1) {
          result.firstOpenedTarget = { kind: 'note', id: result.importedNotes[0] };
        } else if (result.importedCanvases.length === 1) {
          result.firstOpenedTarget = {
            kind: 'canvas',
            id: result.importedCanvases[0],
          };
        } else if (result.importedBases.length === 1) {
          result.firstOpenedTarget = { kind: 'base', id: result.importedBases[0] };
        }
      }

      return result;
    },
    revealInFileManager: async () => false,
    readTextFile: async () => null,
    writeTextFile: async () => false,
    renameVaultFile: async () => null,
    moveVaultFile: async () => null,
    deleteVaultFile: async () => false,
    createDatabase: async (options) => {
      const store = loadMemoryStore();
      const loc = getBrowserLocale();
      const displayName =
        options.name.trim() || (loc === 'tr' ? 'Yeni Base' : 'New Base');
      const safe = sanitizeName(displayName, loc);
      const parent = (options.parentFolder || '').replace(/^\/+|\/+$/g, '');
      let candidate = safe;
      let fileRel = parent ? `${parent}/${candidate}.base` : `${candidate}.base`;
      let counter = 2;
      while (store.files[fileRel]) {
        candidate = `${safe} ${counter}`;
        fileRel = parent ? `${parent}/${candidate}.base` : `${candidate}.base`;
        counter += 1;
      }
      const sourceFolder =
        typeof options.sourceFolder === 'string'
          ? options.sourceFolder
          : parent
            ? `${parent}/${candidate}`
            : candidate;
      if (sourceFolder && !store.folders.includes(sourceFolder)) {
        store.folders.push(sourceFolder);
      }
      const cfg = normalizeBaseConfig(
        {
          name: displayName,
          icon: options.icon || 'ms:database',
          description: options.description || '',
          sourceFolder,
          properties: options.properties ?? [],
        },
        fileRel,
        displayName,
        [],
        { filePath: fileRel, defaultSourceFolder: sourceFolder, locale: loc }
      );
      const now = Date.now();
      store.files[fileRel] = {
        raw: serializeBaseFileContent(cfg),
        updatedAt: now,
        createdAt: now,
      };
      saveMemoryStore(store);
      notify();
      return cfg;
    },
    updateDatabaseConfig: async (config) => {
      const store = loadMemoryStore();
      const now = Date.now();
      const targetFile = config.filePath || (isBaseFilePath(config.id) ? config.id : null);
      if (targetFile) {
        let nextConfig = config;
        if (nextConfig.unresolvedRecords === undefined && store.files[targetFile]) {
          try {
            const existingParsed = parseBaseFileContent(store.files[targetFile].raw);
            if (Array.isArray(existingParsed.unresolvedRecords) && existingParsed.unresolvedRecords.length > 0) {
              nextConfig = { ...nextConfig, unresolvedRecords: existingParsed.unresolvedRecords };
            }
          } catch {
            // ignore
          }
        }
        store.files[targetFile] = {
          raw: serializeBaseFileContent(nextConfig),
          updatedAt: now,
          createdAt: store.files[targetFile]?.createdAt || now,
        };
        saveMemoryStore(store);
        notify();
        return nextConfig;
      } else {
        store.files[`${config.id}/.kalem-base.json`] = {
          raw: JSON.stringify(config, null, 2),
          updatedAt: now,
          createdAt: now,
        };
        saveMemoryStore(store);
        notify();
        return config;
      }
    },
    renameDatabase: async (baseId, newName) => {
      const store = loadMemoryStore();
      const cleanName = newName.trim();
      if (!cleanName) return null;
      if (isBaseFilePath(baseId)) {
        const entry = store.files[baseId];
        if (!entry) return null;
        const parts = baseId.split('/');
        const parent = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
        const safe = sanitizeName(cleanName);
        let nextRel = parent ? `${parent}/${safe}.base` : `${safe}.base`;
        if (nextRel.toLowerCase() !== baseId.toLowerCase()) {
          let counter = 2;
          while (store.files[nextRel]) {
            nextRel = parent ? `${parent}/${safe} ${counter}.base` : `${safe} ${counter}.base`;
            counter += 1;
          }
        }
        const loc = getBrowserLocale();
        const parsed = parseBaseFileContent(entry.raw);
        const updated = normalizeBaseConfig(
          { ...parsed, name: cleanName },
          nextRel,
          cleanName,
          getDefaultBaseProperties(loc),
          { filePath: nextRel, defaultSourceFolder: parent, locale: loc }
        );
        delete store.files[baseId];
        store.files[nextRel] = {
          raw: serializeBaseFileContent(updated),
          updatedAt: Date.now(),
          createdAt: entry.createdAt,
        };
        saveMemoryStore(store);
        notify();
        return updated;
      }
      return null;
    },
    moveDatabase: async (baseId, targetFolder) => {
      if (!isBaseFilePath(baseId)) return null;
      const store = loadMemoryStore();
      const entry = store.files[baseId];
      if (!entry) return null;
      const parts = baseId.split('/');
      const currentParent = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
      const cleanTarget = targetFolder.replace(/^\/+|\/+$/g, '');
      const stem = (parts[parts.length - 1] || 'Base').replace(/\.base$/i, '');
      const loc = getBrowserLocale();
      const parsed = parseBaseFileContent(entry.raw);
      if (cleanTarget === currentParent) {
        return normalizeBaseConfig(
          parsed,
          baseId,
          parsed.name || stem,
          getDefaultBaseProperties(loc),
          { filePath: baseId, defaultSourceFolder: currentParent, locale: loc }
        );
      }
      if (cleanTarget && !store.folders.includes(cleanTarget)) {
        store.folders.push(cleanTarget);
      }
      let nextRel = cleanTarget ? `${cleanTarget}/${stem}.base` : `${stem}.base`;
      let counter = 2;
      while (store.files[nextRel]) {
        nextRel = cleanTarget
          ? `${cleanTarget}/${stem} ${counter}.base`
          : `${stem} ${counter}.base`;
        counter += 1;
      }
      const preservedSourceFolder =
        typeof parsed.sourceFolder === 'string' ? parsed.sourceFolder : currentParent;
      const moved = normalizeBaseConfig(
        { ...parsed, sourceFolder: preservedSourceFolder },
        nextRel,
        parsed.name || stem,
        getDefaultBaseProperties(loc),
        { filePath: nextRel, defaultSourceFolder: preservedSourceFolder, locale: loc }
      );
      delete store.files[baseId];
      store.files[nextRel] = {
        raw: serializeBaseFileContent(moved),
        updatedAt: Date.now(),
        createdAt: entry.createdAt,
      };
      saveMemoryStore(store);
      notify();
      return moved;
    },
    deleteDatabase: async (baseId) => {
      const store = loadMemoryStore();
      if (isBaseFilePath(baseId)) {
        delete store.files[baseId];
      } else {
        delete store.files[`${baseId}/.kalem-base.json`];
        delete store.files[`${baseId}/.terracota-base.json`];
        delete store.files[`${baseId}/.terracota-db.json`];
      }
      saveMemoryStore(store);
      notify();
      return true;
    },
    readCanvas: async (canvasId) => {
      const store = loadMemoryStore();
      const entry = store.files[canvasId];
      if (!entry) return null;
      const parsed = JSON.parse(entry.raw || '{}') as Partial<CanvasData>;
      const data: CanvasData = {
        nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
        edges: Array.isArray(parsed.edges) ? parsed.edges : [],
        strokes: Array.isArray(parsed.strokes) ? parsed.strokes : [],
      };
      const parts = canvasId.split('/');
      const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
      const name = parts[parts.length - 1].replace(/\.canvas$/i, '');
      return {
        id: canvasId,
        path: canvasId,
        folder,
        name,
        nodeCount: data.nodes.length,
        edgeCount: data.edges.length,
        updatedAt: entry.updatedAt,
        data,
      };
    },
    writeCanvas: async (canvasId, data) => {
      const store = loadMemoryStore();
      const now = Date.now();
      const prev = store.files[canvasId];
      store.files[canvasId] = {
        raw: JSON.stringify(data, null, 2),
        updatedAt: now,
        createdAt: prev?.createdAt ?? now,
      };
      saveMemoryStore(store);
      notify();
      const parts = canvasId.split('/');
      const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
      const name = parts[parts.length - 1].replace(/\.canvas$/i, '');
      return {
        id: canvasId,
        path: canvasId,
        folder,
        name,
        nodeCount: data.nodes.length,
        edgeCount: data.edges.length,
        updatedAt: now,
        data,
      };
    },
    createCanvas: async (options) => {
      const store = loadMemoryStore();
      const loc = getBrowserLocale();
      const base = sanitizeName(
        options.name || (loc === 'tr' ? 'Yeni Canvas' : 'New Canvas'),
        loc
      );
      const folder = options.folder?.replace(/^\/+|\/+$/g, '') || '';
      if (folder && !store.folders.includes(folder)) store.folders.push(folder);
      let name = base;
      let i = 1;
      while (store.files[folder ? `${folder}/${name}.canvas` : `${name}.canvas`]) {
        i += 1;
        name = `${base} ${i}`;
      }
      const id = folder ? `${folder}/${name}.canvas` : `${name}.canvas`;
      const now = Date.now();
      const data: CanvasData = options.initialData || { nodes: [], edges: [], strokes: [] };
      store.files[id] = { raw: JSON.stringify(data, null, 2), updatedAt: now, createdAt: now };
      saveMemoryStore(store);
      notify();
      const doc: CanvasDocument = {
        id,
        path: id,
        folder,
        name,
        nodeCount: data.nodes.length,
        edgeCount: data.edges.length,
        updatedAt: now,
        data,
      };
      return doc;
    },
    renameCanvas: async (canvasId, newName) => {
      const store = loadMemoryStore();
      const entry = store.files[canvasId];
      if (!entry) return null;
      const parts = canvasId.split('/');
      const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
      const safe = sanitizeName(newName);
      const newId = folder ? `${folder}/${safe}.canvas` : `${safe}.canvas`;
      if (newId !== canvasId) {
        store.files[newId] = { ...entry, updatedAt: Date.now() };
        delete store.files[canvasId];
        saveMemoryStore(store);
        notify();
      }
      const parsed = JSON.parse(store.files[newId].raw || '{}') as Partial<CanvasData>;
      const data: CanvasData = {
        nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
        edges: Array.isArray(parsed.edges) ? parsed.edges : [],
        strokes: Array.isArray(parsed.strokes) ? parsed.strokes : [],
      };
      return {
        id: newId,
        path: newId,
        folder,
        name: safe,
        nodeCount: data.nodes.length,
        edgeCount: data.edges.length,
        updatedAt: store.files[newId].updatedAt,
        data,
      };
    },
    moveCanvas: async (canvasId, targetFolder) => {
      const store = loadMemoryStore();
      const entry = store.files[canvasId];
      if (!entry) return null;
      const parts = canvasId.split('/');
      const currentFolder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
      const cleanTarget = targetFolder.replace(/^\/+|\/+$/g, '');
      const name = (parts[parts.length - 1] || 'Canvas').replace(/\.canvas$/i, '');
      let nextId = canvasId;
      if (cleanTarget !== currentFolder) {
        if (cleanTarget && !store.folders.includes(cleanTarget)) {
          store.folders.push(cleanTarget);
        }
        nextId = cleanTarget ? `${cleanTarget}/${name}.canvas` : `${name}.canvas`;
        let counter = 2;
        while (store.files[nextId]) {
          nextId = cleanTarget
            ? `${cleanTarget}/${name} ${counter}.canvas`
            : `${name} ${counter}.canvas`;
          counter += 1;
        }
        store.files[nextId] = { ...entry, updatedAt: Date.now() };
        delete store.files[canvasId];
        saveMemoryStore(store);
        notify();
      }
      const parsed = JSON.parse(store.files[nextId].raw || '{}') as Partial<CanvasData>;
      const data: CanvasData = {
        nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
        edges: Array.isArray(parsed.edges) ? parsed.edges : [],
        strokes: Array.isArray(parsed.strokes) ? parsed.strokes : [],
      };
      return {
        id: nextId,
        path: nextId,
        folder: cleanTarget,
        name: nextId.split('/').pop()?.replace(/\.canvas$/i, '') || name,
        nodeCount: data.nodes.length,
        edgeCount: data.edges.length,
        updatedAt: store.files[nextId].updatedAt,
        data,
      };
    },
    deleteCanvas: async (canvasId) => {
      const store = loadMemoryStore();
      delete store.files[canvasId];
      saveMemoryStore(store);
      notify();
      return true;
    },
    readInk: async (docKey) => {
      const all = loadBrowserInkStore();
      return all[docKey] || null;
    },
    writeInk: async (docKey, strokes: CanvasStroke[]) => {
      const all = loadBrowserInkStore();
      const updatedAt = Date.now();
      if (strokes.length === 0) {
        delete all[docKey];
        saveBrowserInkStore(all);
        return { version: 1, docKey, strokes: [], updatedAt };
      }
      const doc: InkDocument = { version: 1, docKey, strokes, updatedAt };
      all[docKey] = doc;
      saveBrowserInkStore(all);
      return doc;
    },
    readActionButtons: async () => {
      try {
        const raw = localStorage.getItem('kalem_browser_buttons_json_v1');
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    },
    writeActionButtons: async (buttons: unknown[]) => {
      try {
        localStorage.setItem(
          'kalem_browser_buttons_json_v1',
          JSON.stringify(Array.isArray(buttons) ? buttons : [])
        );
        return true;
      } catch {
        return false;
      }
    },
    saveAsset: async ({ fileName, base64Data }) => {
      const rel = `_assets/${Date.now().toString(36)}-${sanitizeName(fileName)}`;
      const dataUrl = base64Data.startsWith('data:')
        ? base64Data
        : `data:application/octet-stream;base64,${base64Data}`;
      saveBrowserAsset(rel, dataUrl);
      return { relativePath: rel, fileName, url: dataUrl };
    },
    cleanupUnusedAssets: async () => ({ deletedCount: 0, freedBytes: 0 }),
    pickAssetFile: async () => null,
    openAsset: async () => false,
    fetchLinkPreview: async (rawUrl: string) => {
      try {
        const parsed = new URL(rawUrl);
        return {
          url: parsed.toString(),
          title: parsed.hostname.replace(/^www\./, ''),
          siteName: parsed.hostname.replace(/^www\./, ''),
          favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=64`,
        };
      } catch {
        return { url: rawUrl, title: rawUrl };
      }
    },
    resolveAssetUrl: (relativePath) => {
      if (!relativePath) return '';
      if (/^(https?:|data:|blob:)/i.test(relativePath)) return relativePath;
      const assets = loadBrowserAssets();
      return assets[relativePath] || relativePath;
    },
    isSecretStorageAvailable: async () => false,
    setSecret: async () => false,
    getSecret: async () => null,
    deleteSecret: async () => false,
    getSystemAccentColor: async () => {
      if (typeof window === 'undefined') return null;
      // In Vite browser dev preview, ask the local dev server for the real macOS accent
      try {
        const res = await fetch('/__kalem/system-accent');
        if (res.ok) {
          const data = (await res.json()) as { hex?: string | null };
          if (data?.hex) return data.hex;
        }
      } catch {
        // ignore outside Vite dev server
      }
      if (typeof document === 'undefined') return null;
      try {
        const probe = document.createElement('span');
        probe.style.color = 'AccentColor';
        probe.style.display = 'none';
        document.body.appendChild(probe);
        const computed = getComputedStyle(probe).color;
        probe.remove();
        const match = computed.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (!match) return null;
        const toHex = (n: string) =>
          Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
        return `#${toHex(match[1])}${toHex(match[2])}${toHex(match[3])}`;
      } catch {
        return null;
      }
    },
    onSystemAccentColorChanged: () => () => {},
    showEmojiPanel: async () => false,
    setAppLocale: async () => {},
    getUserDataPath: async () => null,
    openUserDataFolder: async () => false,
    openFileDialog: async () => null,
    consumePendingOpenTargets: async () => [],
    onOpenTarget: () => () => {},
    getAppBuildInfo: async (): Promise<AppBuildInfo> => {
      const embedded =
        typeof __KALEM_BUILD_INFO__ !== 'undefined' ? __KALEM_BUILD_INFO__ : undefined;
      const version = embedded?.version || '0.1.0';
      const defaultChannel: UpdateChannel = /-/.test(version) ? 'beta' : 'stable';
      return {
        version,
        commitHash: embedded?.commitHash || 'unknown',
        shortHash: embedded?.shortHash || 'unknown',
        branch: embedded?.branch || 'main',
        commitDate: embedded?.commitDate || '',
        commitMessage: embedded?.commitMessage || '',
        dirty: embedded?.dirty || false,
        repoOwner: embedded?.repoOwner || 'UlucKaymak',
        repoName: embedded?.repoName || 'kalemapp',
        repoUrl: embedded?.repoUrl || 'https://github.com/UlucKaymak/kalemapp',
        buildTime: embedded?.buildTime || '',
        updateMode: 'release',
        canUseDevChannel: false,
        defaultChannel,
        isPackaged: false,
      };
    },
    checkForUpdates: async (requestedChannel?: UpdateChannel): Promise<UpdateCheckResult> => {
      const embedded =
        typeof __KALEM_BUILD_INFO__ !== 'undefined' ? __KALEM_BUILD_INFO__ : undefined;
      const version = embedded?.version || '0.1.0';
      const defaultChannel: UpdateChannel = /-/.test(version) ? 'beta' : 'stable';
      const channel: UpdateChannel =
        requestedChannel === 'beta' || requestedChannel === 'stable'
          ? requestedChannel
          : defaultChannel;
      const current: AppBuildInfo = {
        version,
        commitHash: embedded?.commitHash || 'unknown',
        shortHash: embedded?.shortHash || 'unknown',
        branch: embedded?.branch || 'main',
        commitDate: embedded?.commitDate || '',
        commitMessage: embedded?.commitMessage || '',
        dirty: embedded?.dirty || false,
        repoOwner: embedded?.repoOwner || 'UlucKaymak',
        repoName: embedded?.repoName || 'kalemapp',
        repoUrl: embedded?.repoUrl || 'https://github.com/UlucKaymak/kalemapp',
        buildTime: embedded?.buildTime || '',
        updateMode: 'release',
        canUseDevChannel: false,
        defaultChannel,
        isPackaged: false,
      };
      const checkedAt = Date.now();
      try {
        const apiBase = `https://api.github.com/repos/${current.repoOwner}/${current.repoName}`;
        const res = await fetch(`${apiBase}/releases?per_page=30`, {
          headers: { Accept: 'application/vnd.github+json' },
        });
        if (!res.ok) {
          throw new Error(`GitHub API HTTP ${res.status}`);
        }
        const list = (await res.json()) as Array<{
          tag_name: string;
          name?: string;
          draft?: boolean;
          prerelease?: boolean;
          published_at?: string;
          html_url: string;
          body?: string;
          assets?: Array<{ name: string; browser_download_url: string; size: number }>;
        }>;
        const eligible = list.filter((rel) => {
          if (!rel || rel.draft) return false;
          const isPre = Boolean(rel.prerelease) || /-/.test(rel.tag_name);
          if (channel === 'stable' && isPre) return false;
          return true;
        });
        const best = eligible[0];
        if (!best) {
          return {
            status: 'no-release',
            channel,
            mode: 'release',
            repoUrl: current.repoUrl,
            branch: 'main',
            current,
            latestCommit: null,
            latestRelease: null,
            behindBy: 0,
            aheadBy: 0,
            incomingCommits: [],
            checkedAt,
          };
        }
        const cleanTag = best.tag_name.replace(/^v/i, '');
        const isSame = cleanTag === version.replace(/^v/i, '');
        return {
          status: isSame ? 'up-to-date' : 'update-available',
          channel,
          mode: 'release',
          repoUrl: current.repoUrl,
          branch: 'main',
          current,
          latestCommit: null,
          latestRelease: {
            tagName: best.tag_name,
            name: best.name || best.tag_name,
            prerelease: Boolean(best.prerelease) || /-/.test(best.tag_name),
            publishedAt: best.published_at || '',
            htmlUrl: best.html_url,
            notes: best.body || '',
            assets: (best.assets || []).map((a) => ({
              name: a.name,
              downloadUrl: a.browser_download_url,
              size: a.size,
            })),
            recommendedAsset: null,
          },
          behindBy: isSame ? 0 : 1,
          aheadBy: 0,
          incomingCommits: [],
          checkedAt,
        };
      } catch (err) {
        return {
          status: 'error',
          channel,
          mode: 'release',
          repoUrl: current.repoUrl,
          branch: 'main',
          current,
          latestCommit: null,
          latestRelease: null,
          behindBy: 0,
          aheadBy: 0,
          incomingCommits: [],
          checkedAt,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
    applyUpdate: async () => ({
      ok: false,
      mode: 'release',
      error: 'Self-update is only available in the Kalemlique desktop app.',
      logs: [],
    }),
    relaunchApp: async () => {
      if (typeof window !== 'undefined') window.location.reload();
    },
    getUserProfile: async () => {
      try {
        const raw = localStorage.getItem('kalem_local_user_profile');
        if (raw) {
          const parsed = JSON.parse(raw) as LocalUserProfile;
          if (parsed?.userId && parsed?.displayName?.trim() && parsed?.username?.trim()) {
            return parsed;
          }
        }
      } catch {
        // ignore
      }
      return null;
    },
    saveUserProfile: async (payload: SaveUserProfilePayload) => {
      const raw = localStorage.getItem('kalem_local_user_profile');
      let cur: LocalUserProfile | null = null;
      try {
        if (raw) cur = JSON.parse(raw) as LocalUserProfile;
      } catch {
        cur = null;
      }
      const now = Date.now();
      const displayName = payload.displayName.trim() || cur?.displayName || 'Kalem Quill';
      const username =
        slugifyHandle(payload.username?.trim() || displayName) ||
        cur?.username ||
        'kalemquill';
      const next: LocalUserProfile = {
        userId:
          cur?.userId ||
          `usr_${Math.random().toString(36).slice(2, 10)}${now.toString(36).slice(-4)}`,
        username,
        displayName,
        email: payload.email !== undefined ? payload.email.trim() || undefined : cur?.email,
        title: payload.title !== undefined ? payload.title.trim() || undefined : cur?.title,
        color: payload.color?.trim() || cur?.color || 'terracotta',
        avatar: payload.avatar !== undefined ? payload.avatar.trim() || undefined : cur?.avatar,
        createdAt: cur?.createdAt || now,
        updatedAt: now,
      };
      localStorage.setItem('kalem_local_user_profile', JSON.stringify(next));
      return next;
    },
    pickUserAvatar: async () => null,
    getDeviceIdentity: async () => {
      const raw = localStorage.getItem('kalem_local_user_profile');
      let userId = 'usr_browser_preview';
      try {
        if (raw) {
          const parsed = JSON.parse(raw) as LocalUserProfile;
          if (parsed?.userId) userId = parsed.userId;
        }
      } catch {
        // ignore
      }
      return {
        userId,
        discriminator: deriveUserDiscriminator(userId),
        publicKey: 'browser_preview_key',
        defaultHomeserver:
          localStorage.getItem('kalem_auth_api_url') ||
          'https://kalemlique-auth-api.uluckaymak.workers.dev',
        keychainProtected: false,
        connectedHosts: [],
        recoveryWordCount: 12 as const,
      };
    },
    exportRecoveryKey: async () => null,
    importRecoveryKey: async () => ({
      ok: false,
      error: 'Recovery keys require the Kalemlique desktop app.',
    }),
    setDefaultHomeserver: async (url: string) => {
      const clean =
        url.trim().replace(/\/+$/, '') ||
        'https://kalemlique-auth-api.uluckaymak.workers.dev';
      localStorage.setItem('kalem_auth_api_url', clean);
      return { ok: true, url: clean };
    },
    publishTeamspace: async () => ({
      ok: false,
      error: 'Serverless Teamspace sync requires the Kalemlique desktop app.',
    }),
    joinTeamspaceById: async () => ({
      ok: false,
      error: 'Joining a Teamspace by ID requires the Kalemlique desktop app.',
    }),
    createTeamspaceInvite: async () => ({
      ok: false,
      error: 'Creating Teamspace invites requires the Kalemlique desktop app.',
    }),
    listTeamspaceInvites: async () => ({ ok: false, invites: [] }),
    revokeTeamspaceInvite: async () => ({ ok: false }),
    updateTeamspaceSettings: async () => ({ ok: false }),
    leaveTeamspace: async () => ({ ok: false }),
    listPendingTeamspaceInvites: async () => [],
    declineTeamspaceInvite: async () => ({ ok: false }),
    deleteTeamspace: async () => ({ ok: false, error: 'Deleting a Teamspace requires the desktop app.' }),
    addTeamspaceMemberById: async () => ({
      ok: false,
      error: 'Adding members by User ID requires the Kalemlique desktop app.',
    }),
    syncTeamspaceNow: async () => ({ connected: false, wsConnected: false, rev: 0, syncing: false, peers: [] }),
    getTeamspaceSyncStatus: async () => ({ connected: false, wsConnected: false, rev: 0, syncing: false, peers: [] }),
    setTeamspacePresence: async () => undefined,
    sendTeamspaceYjs: async () => false,
    onTeamspaceYjsEvent: () => () => {},
    onTeamspaceStatusChanged: () => () => {},
    getAuthState: async (): Promise<AuthState> => {
      const apiUrl =
        localStorage.getItem('kalem_auth_api_url') ||
        'https://kalemlique-auth-api.uluckaymak.workers.dev';
      const token = localStorage.getItem('kalem_browser_auth_token');
      if (!token) {
        return { authenticated: false, user: null, apiUrl, pendingInvites: [] };
      }
      try {
        const res = await fetch(`${apiUrl}/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          localStorage.removeItem('kalem_browser_auth_token');
          localStorage.removeItem('kalem_browser_auth_user');
          return { authenticated: false, user: null, apiUrl, pendingInvites: [] };
        }
        const data = (await res.json()) as {
          ok?: boolean;
          user?: AuthUser;
          pendingInvites?: CloudVaultInvite[];
        };
        if (res.ok && data.user) {
          localStorage.setItem('kalem_browser_auth_user', JSON.stringify(data.user));
          return {
            authenticated: true,
            user: data.user,
            apiUrl,
            pendingInvites: data.pendingInvites || [],
            offline: false,
          };
        }
      } catch {
        const cachedRaw = localStorage.getItem('kalem_browser_auth_user');
        if (cachedRaw) {
          try {
            return {
              authenticated: true,
              user: JSON.parse(cachedRaw) as AuthUser,
              apiUrl,
              pendingInvites: [],
              offline: true,
            };
          } catch {
            // ignore
          }
        }
      }
      return {
        authenticated: false,
        user: null,
        apiUrl,
        pendingInvites: [],
        offline: true,
      };
    },
    setAuthApiUrl: async (url: string) => {
      const clean =
        url.trim().replace(/\/+$/, '') ||
        'https://kalemlique-auth-api.uluckaymak.workers.dev';
      if (!/^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost|\[::1\])/i.test(clean)) {
        return {
          ok: false,
          apiUrl:
            localStorage.getItem('kalem_auth_api_url') ||
            'https://kalemlique-auth-api.uluckaymak.workers.dev',
          error: 'Auth API URL must use HTTPS or localhost.',
        };
      }
      localStorage.setItem('kalem_auth_api_url', clean);
      return { ok: true, apiUrl: clean };
    },
    requestAuthOtp: async (email: string, locale?: ResolvedLocale) => {
      const apiUrl =
        localStorage.getItem('kalem_auth_api_url') ||
        'https://kalemlique-auth-api.uluckaymak.workers.dev';
      try {
        const res = await fetch(`${apiUrl}/auth/request-otp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, locale: locale || getBrowserLocale() }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          expiresInSeconds?: number;
          delivery?: 'cloudflare-email' | 'resend' | 'dev-preview';
          devOtp?: string;
          error?: string;
        };
        if (!res.ok) return { ok: false, error: data.error || 'OTP request failed.' };
        return {
          ok: true,
          expiresInSeconds: data.expiresInSeconds,
          delivery: data.delivery,
          devOtp: data.devOtp,
        };
      } catch {
        return { ok: false, error: 'Could not reach Auth server.' };
      }
    },
    verifyAuthOtp: async (email: string, code: string) => {
      const apiUrl =
        localStorage.getItem('kalem_auth_api_url') ||
        'https://kalemlique-auth-api.uluckaymak.workers.dev';
      try {
        const res = await fetch(`${apiUrl}/auth/verify-otp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, code, deviceName: 'Browser Preview' }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          token?: string;
          user?: AuthUser;
          isNewUser?: boolean;
          pendingInvites?: CloudVaultInvite[];
          error?: string;
        };
        if (!res.ok || !data.token || !data.user) {
          return { ok: false, error: data.error || 'Verification failed.' };
        }
        localStorage.setItem('kalem_browser_auth_token', data.token);
        localStorage.setItem('kalem_browser_auth_user', JSON.stringify(data.user));
        localStorage.setItem(
          'kalem_local_user_profile',
          JSON.stringify({
            userId: data.user.userId,
            username: data.user.username,
            displayName: data.user.displayName,
            email: data.user.email,
            color: data.user.color,
            avatar: data.user.avatar,
            createdAt: data.user.createdAt,
            updatedAt: data.user.updatedAt,
          } satisfies LocalUserProfile)
        );
        return {
          ok: true,
          user: data.user,
          isNewUser: data.isNewUser,
          pendingInvites: data.pendingInvites || [],
        };
      } catch {
        return { ok: false, error: 'Could not reach Auth server.' };
      }
    },
    updateAuthProfile: async (payload: AuthProfileUpdatePayload) => {
      const apiUrl =
        localStorage.getItem('kalem_auth_api_url') ||
        'https://kalemlique-auth-api.uluckaymak.workers.dev';
      const token = localStorage.getItem('kalem_browser_auth_token');
      if (!token) return { ok: false, error: 'Not signed in.', code: 'UNAUTHORIZED' };
      try {
        const res = await fetch(`${apiUrl}/users/me`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          user?: AuthUser;
          error?: string;
          code?: string;
        };
        if (!res.ok || !data.user) {
          return { ok: false, error: data.error || 'Update failed.', code: data.code };
        }
        localStorage.setItem('kalem_browser_auth_user', JSON.stringify(data.user));
        return { ok: true, user: data.user };
      } catch {
        return { ok: false, error: 'Could not reach Auth server.' };
      }
    },
    checkAuthUsername: async (username: string) => {
      const apiUrl =
        localStorage.getItem('kalem_auth_api_url') ||
        'https://kalemlique-auth-api.uluckaymak.workers.dev';
      const token = localStorage.getItem('kalem_browser_auth_token');
      try {
        const res = await fetch(
          `${apiUrl}/users/check-username?username=${encodeURIComponent(username)}`,
          {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          }
        );
        const data = (await res.json()) as {
          ok?: boolean;
          available?: boolean;
          normalized?: string;
          reason?: string;
        };
        return {
          ok: res.ok,
          available: Boolean(data.available),
          normalized: data.normalized,
          reason: data.reason,
        };
      } catch {
        return { ok: false, available: false, error: 'Could not reach Auth server.' };
      }
    },
    logoutAuth: async () => {
      const apiUrl =
        localStorage.getItem('kalem_auth_api_url') ||
        'https://kalemlique-auth-api.uluckaymak.workers.dev';
      const token = localStorage.getItem('kalem_browser_auth_token');
      if (token) {
        try {
          await fetch(`${apiUrl}/auth/logout`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          });
        } catch {
          // ignore
        }
      }
      localStorage.removeItem('kalem_browser_auth_token');
      localStorage.removeItem('kalem_browser_auth_user');
      return true;
    },
    acceptCloudInvite: async (inviteToken: string) => {
      const apiUrl =
        localStorage.getItem('kalem_auth_api_url') ||
        'https://kalemlique-auth-api.uluckaymak.workers.dev';
      const token = localStorage.getItem('kalem_browser_auth_token');
      if (!token) return { ok: false, error: 'Not signed in.' };
      try {
        const res = await fetch(`${apiUrl}/invites/accept`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ token: inviteToken }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          invite?: CloudVaultInvite;
          error?: string;
        };
        if (!res.ok) return { ok: false, error: data.error || 'Could not accept invite.' };
        return { ok: true, invite: data.invite, member: null };
      } catch {
        return { ok: false, error: 'Could not reach Auth server.' };
      }
    },
    getTeamConfig: async () => getBrowserTeamConfig(),
    saveTeamConfig: async (patch) => {
      const saved = saveBrowserTeamConfig(patch);
      if (patch.enabled === true && scan().members.length === 0) {
        const raw = localStorage.getItem('kalem_local_user_profile');
        let prof: LocalUserProfile | null = null;
        try {
          if (raw) prof = JSON.parse(raw) as LocalUserProfile;
        } catch {
          prof = null;
        }
        if (prof) {
          const owner: MemberProfile = {
            id: `mem_${Math.random().toString(36).slice(2, 10)}`,
            userId: prof.userId,
            handle: prof.username,
            name: prof.displayName,
            permission: 'owner',
            role: prof.title,
            email: prof.email,
            color: prof.color,
            avatar: prof.avatar,
            status: 'active',
            joinedAt: Date.now(),
          };
          localStorage.setItem('kalem_browser_members', JSON.stringify([owner]));
        }
      }
      return saved;
    },
    requestJoinTeam: async () => {
      const raw = localStorage.getItem('kalem_local_user_profile');
      const now = Date.now();
      const prof: LocalUserProfile = raw
        ? (JSON.parse(raw) as LocalUserProfile)
        : {
            userId: `usr_${Math.random().toString(36).slice(2, 10)}`,
            username: 'kalemquill',
            displayName: 'Kalem Quill',
            color: 'terracotta',
            createdAt: now,
            updatedAt: now,
          };
      const list = [...scan().members];
      const existing = list.find((m) => m.userId === prof.userId);
      if (existing) return existing;
      const pending: MemberProfile = {
        id: `mem_${Math.random().toString(36).slice(2, 10)}`,
        userId: prof.userId,
        handle: prof.username,
        name: prof.displayName,
        permission: 'viewer',
        role: prof.title,
        email: prof.email,
        color: prof.color,
        avatar: prof.avatar,
        status: 'pending',
        joinedAt: now,
      };
      list.push(pending);
      localStorage.setItem('kalem_browser_members', JSON.stringify(list));
      return pending;
    },
    saveMembersBase: async (config) => {
      const normalized: BaseConfig = {
        ...config,
        id: MEMBERS_BASE_ID,
        filePath: MEMBERS_BASE_ID,
        sourceFolder: MEMBERS_BASE_SOURCE_FOLDER,
        systemKind: 'members',
      };
      localStorage.setItem('kalem_browser_members_base', JSON.stringify(normalized));
      return normalized;
    },
    listMembers: async () => scan().members,
    createMember: async (payload) => {
      const cleanName = payload.name.trim();
      if (!cleanName) throw new Error('Member name is required.');
      const list = [...scan().members];
      const existingHandles = new Set(list.map((m) => m.handle.toLowerCase()));
      const baseHandle = slugifyHandle(payload.handle?.trim() || cleanName) || 'member';
      let handle = baseHandle;
      let i = 2;
      while (existingHandles.has(handle)) {
        handle = `${baseHandle}${i}`;
        i += 1;
      }
      const colors = ['terracotta', 'sage', 'ochre', 'blue', 'plum', 'rose', 'slate'];
      const hasOwner = list.some((m) => m.permission === 'owner' && m.status !== 'archived');
      const created: MemberProfile = {
        id: `mem_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`,
        handle,
        name: cleanName,
        permission: payload.permission || (hasOwner ? 'editor' : 'owner'),
        role: payload.role?.trim() || undefined,
        email: payload.email?.trim() || undefined,
        color: payload.color?.trim() || colors[list.length % colors.length],
        avatar: payload.avatar?.trim() || undefined,
        status: payload.status || 'active',
        joinedAt: Date.now(),
        noteId: payload.noteId?.trim() || undefined,
        customFields: payload.customFields ? { ...payload.customFields } : undefined,
      };
      list.push(created);
      localStorage.setItem('kalem_browser_members', JSON.stringify(list));
      return created;
    },
    inviteMember: async (payload) => {
      const cleanEmail = payload.email.trim().toLowerCase();
      if (!isValidEmail(cleanEmail)) {
        throw new Error('Please enter a valid email address.');
      }
      const list = [...scan().members];
      const existingIdx = list.findIndex(
        (m) => m.email && m.email.trim().toLowerCase() === cleanEmail
      );
      const token = `inv_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
      const now = Date.now();
      if (existingIdx !== -1) {
        const cur = list[existingIdx];
        if (cur.status === 'active' || cur.status === 'invited') {
          throw new Error(`"${cleanEmail}" is already a member or has a pending invite.`);
        }
        const reinvited: MemberProfile = {
          ...cur,
          name: payload.name?.trim() || cur.name,
          permission: payload.permission || 'editor',
          status: 'invited',
          inviteToken: token,
          invitedAt: now,
        };
        list[existingIdx] = reinvited;
        localStorage.setItem('kalem_browser_members', JSON.stringify(list));
        return reinvited;
      }
      const existingHandles = new Set(list.map((m) => m.handle.toLowerCase()));
      const baseHandle =
        slugifyHandle(payload.name?.trim() || cleanEmail.split('@')[0] || 'member') ||
        'member';
      let handle = baseHandle;
      let i = 2;
      while (existingHandles.has(handle)) {
        handle = `${baseHandle}${i}`;
        i += 1;
      }
      const colors = ['terracotta', 'sage', 'ochre', 'blue', 'plum', 'rose', 'slate'];
      const invited: MemberProfile = {
        id: `mem_${Math.random().toString(36).slice(2, 10)}${now.toString(36).slice(-4)}`,
        handle,
        name: payload.name?.trim() || deriveNameFromEmail(cleanEmail),
        permission: payload.permission || 'editor',
        email: cleanEmail,
        color: colors[list.length % colors.length],
        status: 'invited',
        joinedAt: now,
        inviteToken: token,
        invitedAt: now,
      };
      list.push(invited);
      localStorage.setItem('kalem_browser_members', JSON.stringify(list));
      return invited;
    },
    acceptInvite: async (inviteToken) => {
      const rawProf = localStorage.getItem('kalem_local_user_profile');
      if (!rawProf) return null;
      const prof = JSON.parse(rawProf) as LocalUserProfile;
      const list = [...scan().members];
      const cleanToken = inviteToken?.trim();
      const cleanEmail = prof.email?.trim().toLowerCase();
      const idx = cleanToken
        ? list.findIndex((m) => m.status === 'invited' && m.inviteToken === cleanToken)
        : list.findIndex(
            (m) =>
              m.status === 'invited' &&
              ((m.userId && m.userId === prof.userId) ||
                (cleanEmail && m.email && m.email.trim().toLowerCase() === cleanEmail))
          );
      if (idx === -1) return null;
      const cur = list[idx];
      const activated: MemberProfile = {
        ...cur,
        userId: prof.userId,
        name: prof.displayName,
        email: prof.email || cur.email,
        color: prof.color || cur.color,
        status: 'active',
        joinedAt: Date.now(),
        inviteToken: undefined,
      };
      list[idx] = activated;
      localStorage.setItem('kalem_browser_members', JSON.stringify(list));
      return activated;
    },
    updateMember: async (payload) => {
      const list = [...scan().members];
      const idx = list.findIndex((m) => m.id === payload.id);
      if (idx === -1) return null;
      const cur = list[idx];
      const nextPermission = payload.permission ?? cur.permission;
      const nextStatus = payload.status ?? cur.status;
      if (
        cur.permission === 'owner' &&
        cur.status !== 'archived' &&
        (nextPermission !== 'owner' || nextStatus === 'archived')
      ) {
        const others = list.filter((m) => m.id !== cur.id && m.status !== 'archived');
        if (others.length > 0 && !others.some((m) => m.permission === 'owner')) {
          throw new Error('At least one active owner is required.');
        }
      }
      const nextName = payload.name !== undefined ? payload.name.trim() || cur.name : cur.name;
      const nextHandle =
        payload.handle !== undefined
          ? slugifyHandle(payload.handle.trim() || nextName) || cur.handle
          : cur.handle;
      const updated: MemberProfile = {
        ...cur,
        name: nextName,
        handle: nextHandle,
        permission: nextPermission,
        status: nextStatus,
        role: payload.role !== undefined ? payload.role.trim() || undefined : cur.role,
        email: payload.email !== undefined ? payload.email.trim() || undefined : cur.email,
        color: payload.color?.trim() || cur.color,
        avatar: payload.avatar !== undefined ? payload.avatar.trim() || undefined : cur.avatar,
        noteId: payload.noteId !== undefined ? payload.noteId.trim() || undefined : cur.noteId,
        customFields:
          payload.customFields !== undefined
            ? { ...payload.customFields }
            : cur.customFields,
      };
      list[idx] = updated;
      localStorage.setItem('kalem_browser_members', JSON.stringify(list));
      return updated;
    },
    deleteMember: async (memberId) => {
      const list = [...scan().members];
      const cur = list.find((m) => m.id === memberId);
      if (!cur) return false;
      if (cur.permission === 'owner' && cur.status !== 'archived') {
        const others = list.filter((m) => m.id !== memberId && m.status !== 'archived');
        if (others.length > 0 && !others.some((m) => m.permission === 'owner')) {
          throw new Error('At least one active owner is required.');
        }
      }
      const next = list.filter((m) => m.id !== memberId);
      localStorage.setItem('kalem_browser_members', JSON.stringify(next));
      return true;
    },
    openExternalUrl: async (url) => {
      if (typeof window !== 'undefined' && /^(https?:\/\/|mailto:)/i.test(url)) {
        window.open(url, '_blank', 'noopener,noreferrer');
        return true;
      }
      return false;
    },
    onUpdateProgress: () => () => {},
    onMenuAction: () => () => {},
    onVaultProfilesChanged: () => () => {},
    onVaultChanged: (callback) => {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
  };
}

let cachedClient: KalemAPI | null = null;

export function getVaultClient(): KalemAPI {
  if (typeof window !== 'undefined' && (window.kalem || window.terracota)) {
    return (window.kalem || window.terracota)!;
  }
  if (!cachedClient) {
    cachedClient = createBrowserFallbackAPI();
  }
  return cachedClient;
}

/**
 * Safely normalizes and opens a clicked editor link (`http://`, `https://`, `mailto:`,
 * bare domain like `example.com`, or local `_assets/...`) in the default system browser
 * (or OS file handler for local assets).
 */
export function openExternalHref(
  rawHref: string | null | undefined,
  openAsset?: (rel: string) => void
): boolean {
  const trimmed = (rawHref || '').trim();
  if (!trimmed || trimmed.startsWith('#')) return false;

  if (trimmed.startsWith('_assets/')) {
    if (openAsset) openAsset(trimmed);
    else void getVaultClient().openAsset(trimmed);
    return true;
  }

  let normalized = trimmed;
  if (normalized.startsWith('/') && !normalized.startsWith('//')) {
    normalized = `file://${encodeURI(normalized)}`;
  } else if (/^[a-zA-Z]:[\\/]/.test(normalized)) {
    normalized = `file:///${encodeURI(normalized.replace(/\\/g, '/'))}`;
  } else if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(normalized)) {
    // Bare web domain like "github.com/..." or "www.example.com"
    if (/^(?:www\.|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})(?:[/?#]|$)/.test(normalized)) {
      normalized = `https://${normalized}`;
    } else {
      return false;
    }
  }

  if (!/^(https?:\/\/|mailto:|file:\/\/)/i.test(normalized)) {
    return false;
  }

  const client = getVaultClient();
  if (client.openExternalUrl) {
    void client.openExternalUrl(normalized);
  } else if (typeof window !== 'undefined') {
    window.open(normalized, '_blank', 'noopener,noreferrer');
  }
  return true;
}

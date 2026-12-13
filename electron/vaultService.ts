import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  BacklinkEntry,
  BaseConfig,
  MemberProfile,
  MentionEntry,
  NoteDocument,
  NoteFrontmatter,
  NoteSummary,
  TagCount,
  VaultIndex,
  VaultTreeNode,
} from '../shared/types';
import {
  countWords,
  extractExcerpt,
  extractHeadings,
  extractTags,
  extractUserMentions,
  extractWikilinks,
  findBacklinkContext,
  parseFrontmatter,
  serializeFrontmatter,
  slugifyHandle,
} from '../shared/frontmatter';
import { normalizeBaseConfig } from '../shared/baseEngine';
import { DEFAULT_BASE_PROPERTIES, getStarterVaultFiles } from './starterVault';

const BASE_CONFIG_FILENAME = '.terracota-base.json';
const LEGACY_DB_CONFIG_FILENAME = '.terracota-db.json';

function toPosix(relPath: string): string {
  return relPath.split(path.sep).join('/');
}

function sanitizeFileName(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ');
  return cleaned || 'Adsız Not';
}

function ensureInsideVault(vaultPath: string, relativePath: string): string {
  const resolvedVault = path.resolve(vaultPath);
  const resolvedTarget = path.resolve(resolvedVault, relativePath);
  if (
    resolvedTarget !== resolvedVault &&
    !resolvedTarget.startsWith(`${resolvedVault}${path.sep}`)
  ) {
    throw new Error('Path escapes the active Vault directory.');
  }
  return resolvedTarget;
}

export async function ensureStarterVault(vaultPath: string): Promise<void> {
  await fs.mkdir(vaultPath, { recursive: true });
  const entries = await fs.readdir(vaultPath);
  const visibleEntries = entries.filter((name) => !name.startsWith('.'));
  if (visibleEntries.length > 0) return;

  for (const file of getStarterVaultFiles()) {
    const absPath = ensureInsideVault(vaultPath, file.relativePath);
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, file.content, 'utf8');
  }
}

async function parseNoteFile(
  vaultPath: string,
  relPosixPath: string
): Promise<NoteDocument> {
  const absPath = ensureInsideVault(vaultPath, relPosixPath);
  const [raw, stat] = await Promise.all([
    fs.readFile(absPath, 'utf8'),
    fs.stat(absPath),
  ]);

  const { frontmatter, content } = parseFrontmatter(raw);
  const folderRaw = path.posix.dirname(relPosixPath);
  const folder = folderRaw === '.' ? '' : folderRaw;
  const name = path.posix.basename(relPosixPath, '.md');
  const title =
    typeof frontmatter.title === 'string' && frontmatter.title.trim()
      ? frontmatter.title.trim()
      : name;

  return {
    id: relPosixPath,
    path: relPosixPath,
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
    updatedAt: stat.mtimeMs,
    createdAt: stat.birthtimeMs || stat.ctimeMs,
    content,
    raw,
  };
}

async function readBaseConfigInFolder(
  vaultPath: string,
  relPosix: string,
  folderName: string
): Promise<BaseConfig | null> {
  for (const candidate of [BASE_CONFIG_FILENAME, LEGACY_DB_CONFIG_FILENAME]) {
    const cfgPath = ensureInsideVault(vaultPath, `${relPosix}/${candidate}`);
    try {
      const raw = await fs.readFile(cfgPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<BaseConfig>;
      return normalizeBaseConfig(
        parsed,
        relPosix,
        folderName,
        DEFAULT_BASE_PROPERTIES
      );
    } catch {
      // try next
    }
  }
  return null;
}

export async function scanVault(vaultPath: string): Promise<VaultIndex> {
  await fs.mkdir(vaultPath, { recursive: true });

  const notes: NoteSummary[] = [];
  const noteContents = new Map<string, string>();
  const bases: BaseConfig[] = [];

  async function walk(relDir: string): Promise<VaultTreeNode[]> {
    const absDir = relDir ? ensureInsideVault(vaultPath, relDir) : vaultPath;
    const dirEntries = await fs.readdir(absDir, { withFileTypes: true });
    const nodes: VaultTreeNode[] = [];

    dirEntries.sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1;
      if (!a.isDirectory() && b.isDirectory()) return 1;
      return a.name.localeCompare(b.name, 'tr');
    });

    for (const entry of dirEntries) {
      if (
        entry.name.startsWith('.') ||
        entry.name === '_assets' ||
        entry.name === 'node_modules'
      ) {
        continue;
      }

      const relPosix = relDir ? `${relDir}/${entry.name}` : entry.name;

      if (entry.isDirectory()) {
        const baseConfig = await readBaseConfigInFolder(
          vaultPath,
          relPosix,
          entry.name
        );
        if (baseConfig) {
          bases.push(baseConfig);
        }

        const children = await walk(relPosix);
        nodes.push({
          id: relPosix,
          name: baseConfig ? baseConfig.name : entry.name,
          path: relPosix,
          type: 'folder',
          icon: baseConfig?.icon,
          isBase: Boolean(baseConfig),
          isDatabase: Boolean(baseConfig),
          children,
        });
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        try {
          const doc = await parseNoteFile(vaultPath, relPosix);
          noteContents.set(doc.id, doc.content);
          const { content: _c, raw: _r, ...summary } = doc;
          notes.push(summary);
          nodes.push({
            id: doc.id,
            name: doc.title,
            path: doc.path,
            type: 'note',
            icon: doc.icon,
          });
        } catch (err) {
          console.error('[terracota] Failed to parse note:', relPosix, err);
        }
      }
    }

    return nodes;
  }

  const tree = await walk('');

  const targetLookup = new Map<string, NoteSummary>();
  for (const note of notes) {
    targetLookup.set(note.name.toLowerCase(), note);
    targetLookup.set(note.title.toLowerCase(), note);
    targetLookup.set(note.id.replace(/\.md$/i, '').toLowerCase(), note);
  }

  const backlinks: Record<string, BacklinkEntry[]> = {};
  for (const source of notes) {
    const sourceBody = noteContents.get(source.id) || '';
    for (const linkTarget of source.outgoingLinks) {
      const targetNote = targetLookup.get(linkTarget.toLowerCase());
      if (!targetNote || targetNote.id === source.id) continue;
      if (!backlinks[targetNote.id]) backlinks[targetNote.id] = [];
      if (!backlinks[targetNote.id].some((b) => b.sourceId === source.id)) {
        backlinks[targetNote.id].push({
          sourceId: source.id,
          sourceTitle: source.title,
          sourceIcon: source.icon,
          context: findBacklinkContext(sourceBody, linkTarget),
        });
      }
    }
  }

  // Detect team members (notes with type: member or inside Members/Üyeler/Ekip folder)
  const MEMBER_COLORS = ['terracotta', 'sage', 'ochre', 'slate', 'plum'];
  const members: MemberProfile[] = [];
  const memberByHandle = new Map<string, MemberProfile>();
  for (const note of notes) {
    const folderLower = note.folder.toLowerCase();
    const isMember =
      String(note.frontmatter.type || '').toLowerCase() === 'member' ||
      folderLower === 'members' ||
      folderLower === 'üyeler' ||
      folderLower === 'ekip';
    if (!isMember) continue;

    const handle = slugifyHandle(
      String(note.frontmatter.handle || note.name || note.title)
    );
    const profile: MemberProfile = {
      id: note.id,
      handle,
      name: note.title,
      role: typeof note.frontmatter.role === 'string' ? note.frontmatter.role : undefined,
      icon: note.icon,
      color:
        typeof note.frontmatter.color === 'string'
          ? note.frontmatter.color
          : MEMBER_COLORS[members.length % MEMBER_COLORS.length],
    };
    members.push(profile);
    memberByHandle.set(handle, profile);
  }

  // Extract @mentions across all notes + wire member mentions into backlinks
  const knownHandles = new Set(memberByHandle.keys());
  const mentions: Record<string, MentionEntry[]> = {};
  for (const source of notes) {
    const sourceBody = noteContents.get(source.id) || '';
    const found = extractUserMentions(sourceBody, knownHandles);
    for (const m of found) {
      if (!mentions[m.handle]) mentions[m.handle] = [];
      mentions[m.handle].push({
        id: `${source.id}:${m.handle}:${m.lineIndex}`,
        handle: m.handle,
        sourceId: source.id,
        sourceTitle: source.title,
        sourceIcon: source.icon,
        context: m.context,
        updatedAt: source.updatedAt,
      });

      const memberProfile = memberByHandle.get(m.handle);
      if (memberProfile && memberProfile.id !== source.id) {
        if (!backlinks[memberProfile.id]) backlinks[memberProfile.id] = [];
        if (!backlinks[memberProfile.id].some((b) => b.sourceId === source.id)) {
          backlinks[memberProfile.id].push({
            sourceId: source.id,
            sourceTitle: source.title,
            sourceIcon: source.icon,
            context: m.context,
          });
        }
      }
    }
  }

  const tagMap = new Map<string, number>();
  for (const note of notes) {
    for (const tag of note.tags) {
      tagMap.set(tag, (tagMap.get(tag) || 0) + 1);
    }
  }
  const allTags: TagCount[] = Array.from(tagMap.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'tr'));

  return {
    vaultPath,
    vaultName: path.basename(vaultPath),
    tree,
    notes,
    bases,
    databases: bases,
    members,
    mentions,
    backlinks,
    allTags,
  };
}

export async function readNote(
  vaultPath: string,
  noteId: string
): Promise<NoteDocument | null> {
  try {
    return await parseNoteFile(vaultPath, noteId);
  } catch {
    return null;
  }
}

export async function writeNote(
  vaultPath: string,
  noteId: string,
  payload: { content: string; frontmatter: NoteFrontmatter }
): Promise<NoteDocument> {
  const absPath = ensureInsideVault(vaultPath, noteId);
  const raw = serializeFrontmatter(payload.frontmatter, payload.content);
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, raw, 'utf8');
  return parseNoteFile(vaultPath, noteId);
}

export async function writeNoteRaw(
  vaultPath: string,
  noteId: string,
  raw: string
): Promise<NoteDocument> {
  const absPath = ensureInsideVault(vaultPath, noteId);
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, raw, 'utf8');
  return parseNoteFile(vaultPath, noteId);
}

export async function createNote(
  vaultPath: string,
  options: {
    folder?: string;
    title: string;
    content?: string;
    frontmatter?: NoteFrontmatter;
  }
): Promise<NoteDocument> {
  const baseName = sanitizeFileName(options.title);
  const folder = options.folder ? toPosix(options.folder).replace(/^\/+|\/+$/g, '') : '';

  let candidateName = baseName;
  let counter = 1;
  while (true) {
    const relPath = folder ? `${folder}/${candidateName}.md` : `${candidateName}.md`;
    const absPath = ensureInsideVault(vaultPath, relPath);
    try {
      await fs.access(absPath);
      counter += 1;
      candidateName = `${baseName} ${counter}`;
    } catch {
      const today = new Date().toISOString().slice(0, 10);
      const frontmatter: NoteFrontmatter = {
        title: options.title.trim() || candidateName,
        created: today,
        ...options.frontmatter,
      };
      const raw = serializeFrontmatter(frontmatter, options.content ?? '');
      await fs.mkdir(path.dirname(absPath), { recursive: true });
      await fs.writeFile(absPath, raw, 'utf8');
      return parseNoteFile(vaultPath, relPath);
    }
  }
}

export async function renameNote(
  vaultPath: string,
  noteId: string,
  newTitle: string
): Promise<NoteDocument | null> {
  const existing = await readNote(vaultPath, noteId);
  if (!existing) return null;

  const cleanTitle = newTitle.trim() || existing.name;
  const safeBase = sanitizeFileName(cleanTitle);
  const newRelPath = existing.folder ? `${existing.folder}/${safeBase}.md` : `${safeBase}.md`;

  const updatedFrontmatter: NoteFrontmatter = {
    ...existing.frontmatter,
    title: cleanTitle,
  };

  if (newRelPath === noteId) {
    return writeNote(vaultPath, noteId, {
      content: existing.content,
      frontmatter: updatedFrontmatter,
    });
  }

  const oldAbs = ensureInsideVault(vaultPath, noteId);
  let targetRel = newRelPath;
  let targetAbs = ensureInsideVault(vaultPath, targetRel);
  try {
    await fs.access(targetAbs);
    const suffix = Date.now().toString().slice(-4);
    targetRel = existing.folder
      ? `${existing.folder}/${safeBase} ${suffix}.md`
      : `${safeBase} ${suffix}.md`;
    targetAbs = ensureInsideVault(vaultPath, targetRel);
  } catch {
    // available
  }

  const raw = serializeFrontmatter(updatedFrontmatter, existing.content);
  await fs.writeFile(targetAbs, raw, 'utf8');
  await fs.unlink(oldAbs);
  return parseNoteFile(vaultPath, targetRel);
}

export async function moveNote(
  vaultPath: string,
  noteId: string,
  targetFolder: string
): Promise<NoteDocument | null> {
  const existing = await readNote(vaultPath, noteId);
  if (!existing) return null;

  const cleanFolder = targetFolder.replace(/^\/+|\/+$/g, '');
  if (cleanFolder === existing.folder) return existing;

  const fileName = `${existing.name}.md`;
  let targetRel = cleanFolder ? `${cleanFolder}/${fileName}` : fileName;
  let targetAbs = ensureInsideVault(vaultPath, targetRel);
  const oldAbs = ensureInsideVault(vaultPath, noteId);

  try {
    await fs.access(targetAbs);
    const suffix = Date.now().toString().slice(-4);
    targetRel = cleanFolder
      ? `${cleanFolder}/${existing.name} ${suffix}.md`
      : `${existing.name} ${suffix}.md`;
    targetAbs = ensureInsideVault(vaultPath, targetRel);
  } catch {
    // available
  }

  await fs.mkdir(path.dirname(targetAbs), { recursive: true });
  await fs.rename(oldAbs, targetAbs);
  return parseNoteFile(vaultPath, targetRel);
}

export async function deleteNote(
  vaultPath: string,
  noteId: string
): Promise<boolean> {
  try {
    const absPath = ensureInsideVault(vaultPath, noteId);
    await fs.unlink(absPath);
    return true;
  } catch {
    return false;
  }
}

export async function createFolder(
  vaultPath: string,
  parentFolder: string,
  name: string
): Promise<string> {
  const safeName = sanitizeFileName(name);
  const cleanParent = parentFolder.replace(/^\/+|\/+$/g, '');
  const relPath = cleanParent ? `${cleanParent}/${safeName}` : safeName;
  const absPath = ensureInsideVault(vaultPath, relPath);
  await fs.mkdir(absPath, { recursive: true });
  return relPath;
}

export async function deleteFolder(
  vaultPath: string,
  folderPath: string
): Promise<boolean> {
  try {
    const absPath = ensureInsideVault(vaultPath, folderPath);
    await fs.rm(absPath, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

export async function createDatabase(
  vaultPath: string,
  options: {
    parentFolder?: string;
    name: string;
    icon?: string;
    description?: string;
  }
): Promise<BaseConfig> {
  const folderRel = await createFolder(
    vaultPath,
    options.parentFolder || '',
    options.name
  );

  const config = normalizeBaseConfig(
    {
      name: options.name.trim() || 'Yeni Base',
      icon: options.icon || '🗂️',
      description:
        options.description ||
        'Bu Base klasöründeki her .md notu canlı bir kayıt olarak görünür.',
    },
    folderRel,
    options.name.trim() || 'Yeni Base',
    DEFAULT_BASE_PROPERTIES
  );

  const configAbs = ensureInsideVault(
    vaultPath,
    `${folderRel}/${BASE_CONFIG_FILENAME}`
  );
  await fs.writeFile(configAbs, JSON.stringify(config, null, 2), 'utf8');

  await createNote(vaultPath, {
    folder: folderRel,
    title: 'İlk Kayıt',
    frontmatter: {
      icon: '✨',
      status: 'Planlandı',
      priority: 'Orta',
      dueDate: new Date().toISOString().slice(0, 10),
      done: false,
      tags: ['yeni'],
    },
    content: 'Bu kayıt yeni oluşturulan Base tabanının ilk notudur.',
  });

  return config;
}

export async function updateDatabaseConfig(
  vaultPath: string,
  config: BaseConfig
): Promise<BaseConfig> {
  const configAbs = ensureInsideVault(
    vaultPath,
    `${config.id}/${BASE_CONFIG_FILENAME}`
  );
  await fs.writeFile(configAbs, JSON.stringify(config, null, 2), 'utf8');
  return config;
}

export async function saveAssetBuffer(
  vaultPath: string,
  fileName: string,
  buffer: Buffer
): Promise<{ relativePath: string; fileName: string }> {
  const ext = path.extname(fileName);
  const base = sanitizeFileName(path.basename(fileName, ext)).slice(0, 60);
  const stamped = `${Date.now().toString(36)}-${base}${ext.toLowerCase()}`;
  const relativePath = `_assets/${stamped}`;
  const absPath = ensureInsideVault(vaultPath, relativePath);
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, buffer);
  return { relativePath, fileName: `${base}${ext}` };
}

export function resolveSafeAssetAbsPath(
  vaultPath: string,
  relativePath: string
): string {
  const clean = relativePath.replace(/^\/+/, '');
  return ensureInsideVault(vaultPath, clean);
}

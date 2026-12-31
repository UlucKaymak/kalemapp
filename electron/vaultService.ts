import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { generateHumanReadableId } from '../shared/teamspace';
import type {
  BacklinkEntry,
  BaseConfig,
  BasePropertyDef,
  CanvasData,
  CanvasDocument,
  CanvasStroke,
  CanvasSummary,
  CreateMemberPayload,
  ExternalImportResult,
  InkDocument,
  InviteMemberPayload,
  LocalUserProfile,
  MemberPermissionRole,
  MemberProfile,
  MembersFile,
  MemberStatus,
  MentionEntry,
  MissingAssetEntry,
  NoteDocument,
  NoteFrontmatter,
  NoteSummary,
  ResolvedLocale,
  TagCount,
  TeamConfig,
  UpdateMemberPayload,
  UnresolvedBaseRecord,
  VaultIndex,
  VaultTaskEntry,
  VaultTreeNode,
} from '../shared/types';
import {
  countWords,
  ensureLeadingH1,
  extractExcerpt,
  extractHeadings,
  extractLeadingH1,
  extractLocalAssets,
  extractTags,
  extractTasks,
  extractUserMentions,
  extractWikilinks,
  findBacklinkContext,
  findUnlinkedMentions,
  getNoteMatchKeys,
  normalizeNoteMatchKey,
  replaceLeadingH1,
  resolveMemberNote,
  stripInlineLinksToPlainText,
  parseFrontmatter,
  serializeFrontmatter,
  slugifyHandle,
} from '../shared/frontmatter';
import {
  classifyVaultFile,
  getFileExtension,
} from '../shared/fileKinds';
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
} from '../shared/baseEngine';
import {
  createDefaultMembersBaseConfig,
  deriveNameFromEmail,
  ensureMembersBaseSystemDefaults,
  isValidEmail,
  MEMBERS_BASE_ID,
  MEMBERS_BASE_SOURCE_FOLDER,
} from '../shared/membersBase';
import {
  getDefaultBaseProperties,
  getStarterVaultFiles,
} from './starterVault';

const BASE_CONFIG_FILENAME = '.kalem-base.json';
const LEGACY_BASE_CONFIG_FILENAMES = ['.terracota-base.json', '.terracota-db.json'];

interface CachedNoteEntry {
  mtimeMs: number;
  size: number;
  summary: NoteSummary;
  content: string;
}

/**
 * Per-vault incremental cache keyed by resolved vault path -> relative POSIX note path.
 * Avoids re-reading and re-parsing unchanged Markdown files on every chokidar event.
 */
const vaultNoteCache = new Map<string, Map<string, CachedNoteEntry>>();

export function clearVaultCache(vaultPath?: string): void {
  if (!vaultPath) {
    vaultNoteCache.clear();
    return;
  }
  vaultNoteCache.delete(path.resolve(vaultPath));
}

export function invalidateCachedNote(vaultPath: string, relPosixPath: string): void {
  const cache = vaultNoteCache.get(path.resolve(vaultPath));
  cache?.delete(relPosixPath);
}

/**
 * Atomic file write: writes to a sibling temporary file and atomically renames
 * over the target path so a crash or power cut can never corrupt a note/config.
 * Retries transient Windows EPERM/EBUSY/EACCES rename locks (e.g. Defender/OneDrive).
 */
export async function atomicWriteFile(
  absPath: string,
  data: string | Buffer
): Promise<void> {
  const dir = path.dirname(absPath);
  await fs.mkdir(dir, { recursive: true });
  const tmpName = `.${path.basename(absPath)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  const writeData = (target: string) =>
    typeof data === 'string' ? fs.writeFile(target, data, 'utf8') : fs.writeFile(target, data);

  try {
    await writeData(tmpPath);
    const retryDelays = [40, 80, 140];
    for (let attempt = 0; ; attempt++) {
      try {
        await fs.rename(tmpPath, absPath);
        return;
      } catch (renameErr) {
        const code = (renameErr as NodeJS.ErrnoException)?.code;
        const isTransientWinLock =
          code === 'EPERM' || code === 'EBUSY' || code === 'EACCES';
        if (!isTransientWinLock) {
          throw renameErr;
        }
        if (attempt < retryDelays.length) {
          await new Promise((r) => setTimeout(r, retryDelays[attempt]));
          continue;
        }
        if (process.platform === 'win32') {
          await writeData(absPath);
          return;
        }
        throw renameErr;
      }
    }
  } finally {
    try {
      await fs.unlink(tmpPath);
    } catch {
      // ignore cleanup error (already renamed or failed before creation)
    }
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Rewrites wikilinks targeting oldTarget -> newTarget while preserving aliases,
 * heading anchors, and skipping fenced/inline code blocks.
 */
export function rewriteWikilinksInMarkdown(
  markdown: string,
  oldTargets: string[],
  newTarget: string
): { content: string; changed: boolean } {
  const normalizedOld = Array.from(
    new Set(oldTargets.map((t) => t.trim()).filter((t) => t && t.toLowerCase() !== newTarget.toLowerCase()))
  );
  if (normalizedOld.length === 0) return { content: markdown, changed: false };

  const targetAlternation = normalizedOld
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join('|');
  const linkRe = new RegExp(
    `\\[\\[(${targetAlternation})(#[^\\]|]+)?(\\|[^\\]]+)?\\]\\]`,
    'gi'
  );

  // Split by fenced code blocks and inline code so code samples are never modified
  const segments = markdown.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  let changed = false;

  const updated = segments
    .map((seg, idx) => {
      // Odd indices are captured code segments
      if (idx % 2 === 1) return seg;
      return seg.replace(linkRe, (_match, _old, heading = '', alias = '') => {
        changed = true;
        return `[[${newTarget}${heading}${alias}]]`;
      });
    })
    .join('');

  return { content: updated, changed };
}

/**
 * Rewrites wikilinks whose vault-relative target starts with `oldFolder/`
 * to `newFolder/` while preserving subpaths, headings, aliases, and code blocks.
 */
export function rewriteWikilinksByFolderPrefix(
  markdown: string,
  oldFolder: string,
  newFolder: string
): { content: string; changed: boolean } {
  const cleanOld = oldFolder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const cleanNew = newFolder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!cleanOld || cleanOld.toLowerCase() === cleanNew.toLowerCase()) {
    return { content: markdown, changed: false };
  }

  const linkRe = new RegExp(
    `\\[\\[(${escapeRegExp(cleanOld)})\\/([^#\\]|]+)(#[^\\]|]+)?(\\|[^\\]]+)?\\]\\]`,
    'gi'
  );
  const segments = markdown.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  let changed = false;

  const updated = segments
    .map((seg, idx) => {
      if (idx % 2 === 1) return seg;
      return seg.replace(
        linkRe,
        (_match, _prefix, restPath: string, heading = '', alias = '') => {
          changed = true;
          const nextTarget = cleanNew ? `${cleanNew}/${restPath}` : restPath;
          return `[[${nextTarget}${heading}${alias}]]`;
        }
      );
    })
    .join('');

  return { content: updated, changed };
}

function toPosix(relPath: string): string {
  return relPath.split(path.sep).join('/');
}

function sanitizeFileName(
  title: string,
  locale: ResolvedLocale = detectSystemLocale()
): string {
  const plain = stripInlineLinksToPlainText(title);
  const cleaned = plain
    .normalize('NFC')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ');
  return cleaned || 'New Page';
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

function detectSystemLocale(): ResolvedLocale {
  try {
    const sys = Intl.DateTimeFormat().resolvedOptions().locale || '';
    return sys.toLowerCase().startsWith('tr') ? 'tr' : 'en';
  } catch {
    return 'en';
  }
}

export async function ensureStarterVault(
  vaultPath: string,
  locale: ResolvedLocale = detectSystemLocale()
): Promise<void> {
  await fs.mkdir(vaultPath, { recursive: true });
  const entries = await fs.readdir(vaultPath);
  const visibleEntries = entries.filter((name) => !name.startsWith('.'));
  if (visibleEntries.length > 0) return;

  for (const file of getStarterVaultFiles(locale)) {
    const absPath = ensureInsideVault(vaultPath, file.relativePath);
    await atomicWriteFile(absPath, file.content);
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
  const name = path.posix.basename(relPosixPath, '.md').normalize('NFC');
  const leadingH1Title = extractLeadingH1(content)?.title?.trim();
  const title =
    typeof frontmatter.title === 'string' && frontmatter.title.trim()
      ? frontmatter.title.trim().normalize('NFC')
      : leadingH1Title
        ? leadingH1Title.normalize('NFC')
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
    outgoingLinks: extractWikilinks(content, frontmatter),
    headings: extractHeadings(content),
    excerpt: extractExcerpt(content),
    wordCount: countWords(content),
    updatedAt: stat.mtimeMs,
    createdAt: stat.birthtimeMs || stat.ctimeMs,
    content,
    raw,
  };
}

async function readBaseFile(
  vaultPath: string,
  relPosix: string,
  parentRelDir: string,
  locale: ResolvedLocale = detectSystemLocale()
): Promise<BaseConfig | null> {
  try {
    const absPath = ensureInsideVault(vaultPath, relPosix);
    const raw = await fs.readFile(absPath, 'utf8');
    const parsed = parseBaseFileContent(raw);
    const baseName = path.posix.basename(relPosix).replace(/\.base$/i, '');
    return normalizeBaseConfig(
      parsed,
      relPosix,
      baseName,
      getDefaultBaseProperties(locale),
      {
        filePath: relPosix,
        defaultSourceFolder: parentRelDir,
        locale,
      }
    );
  } catch {
    return null;
  }
}

async function readBaseConfigInFolder(
  vaultPath: string,
  relPosix: string,
  folderName: string,
  locale: ResolvedLocale = detectSystemLocale()
): Promise<BaseConfig | null> {
  for (const candidate of [BASE_CONFIG_FILENAME, ...LEGACY_BASE_CONFIG_FILENAMES]) {
    const cfgPath = ensureInsideVault(vaultPath, `${relPosix}/${candidate}`);
    try {
      const raw = await fs.readFile(cfgPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<BaseConfig>;
      return normalizeBaseConfig(
        parsed,
        relPosix,
        folderName,
        getDefaultBaseProperties(locale),
        { defaultSourceFolder: relPosix, locale }
      );
    } catch {
      // try next
    }
  }
  return null;
}

export async function scanVault(
  vaultPath: string,
  locale: ResolvedLocale = detectSystemLocale(),
  options?: { showHiddenFolders?: boolean }
): Promise<VaultIndex> {
  const showHiddenFolders = Boolean(options?.showHiddenFolders);
  await fs.mkdir(vaultPath, { recursive: true });

  const resolvedVault = path.resolve(vaultPath);
  let cache = vaultNoteCache.get(resolvedVault);
  if (!cache) {
    cache = new Map<string, CachedNoteEntry>();
    vaultNoteCache.set(resolvedVault, cache);
  }

  const seenNoteIds = new Set<string>();
  const notes: NoteSummary[] = [];
  const canvases: CanvasSummary[] = [];
  const noteContents = new Map<string, string>();
  const bases: BaseConfig[] = [];

  async function walk(relDir: string): Promise<VaultTreeNode[]> {
    const absDir = relDir ? ensureInsideVault(vaultPath, relDir) : vaultPath;
    const dirEntries = await fs.readdir(absDir, { withFileTypes: true });
    const nodes: VaultTreeNode[] = [];

    dirEntries.sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1;
      if (!a.isDirectory() && b.isDirectory()) return 1;
      return a.name.localeCompare(b.name, locale);
    });

    for (const entry of dirEntries) {
      if (
        entry.name === 'node_modules' ||
        entry.name === '.git' ||
        entry.name === '.DS_Store' ||
        entry.name === 'Thumbs.db' ||
        (!showHiddenFolders &&
          (entry.name.startsWith('.') ||
            (entry.isDirectory() && entry.name.startsWith('_'))))
      ) {
        continue;
      }

      const entryName = entry.name.normalize('NFC');
      const relPosix = relDir ? `${relDir}/${entryName}` : entryName;

      if (entry.isDirectory()) {
        const baseConfig = await readBaseConfigInFolder(
          vaultPath,
          relPosix,
          entry.name,
          locale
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
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.base')) {
        try {
          const baseCfg = await readBaseFile(vaultPath, relPosix, relDir, locale);
          if (baseCfg) {
            bases.push(baseCfg);
            nodes.push({
              id: baseCfg.id,
              name: baseCfg.name,
              path: relPosix,
              type: 'base',
              icon: baseCfg.icon,
              isBase: true,
              isDatabase: true,
            });
          }
        } catch (err) {
          console.error('[kalem] Failed to parse .base file:', relPosix, err);
        }
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.canvas')) {
        try {
          const doc = await readCanvas(vaultPath, relPosix);
          if (doc) {
            const { data, ...summary } = doc;
            const searchText = Array.isArray(data?.nodes)
              ? data.nodes
                  .map((n) => [n.text, n.label, n.file, n.url].filter(Boolean).join(' '))
                  .filter(Boolean)
                  .join(' ')
                  .slice(0, 8000)
              : undefined;
            canvases.push(searchText ? { ...summary, searchText } : summary);
            nodes.push({
              id: summary.id,
              name: summary.name,
              path: summary.path,
              type: 'canvas',
            });
          }
        } catch (err) {
          console.error('[kalem] Failed to parse canvas:', relPosix, err);
        }
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        try {
          seenNoteIds.add(relPosix);
          const absPath = ensureInsideVault(vaultPath, relPosix);
          const stat = await fs.stat(absPath);
          const cached = cache!.get(relPosix);

          let summary: NoteSummary;
          let content: string;

          if (
            cached &&
            cached.mtimeMs === stat.mtimeMs &&
            cached.size === stat.size
          ) {
            summary = cached.summary;
            content = cached.content;
          } else {
            const doc = await parseNoteFile(vaultPath, relPosix);
            const { content: parsedContent, raw: _r, ...parsedSummary } = doc;
            summary = parsedSummary;
            content = parsedContent;
            cache!.set(relPosix, {
              mtimeMs: stat.mtimeMs,
              size: stat.size,
              summary,
              content,
            });
          }

          noteContents.set(summary.id, content);
          notes.push(summary);
          nodes.push({
            id: summary.id,
            name: summary.title,
            path: summary.path,
            type: 'note',
            icon: summary.icon,
          });
        } catch (err) {
          console.error('[kalem] Failed to parse note:', relPosix, err);
        }
      } else if (entry.isFile()) {
        try {
          const absPath = ensureInsideVault(vaultPath, relPosix);
          const stat = await fs.stat(absPath);
          const fileExt = getFileExtension(entryName);
          const fileKind = classifyVaultFile(entryName);
          nodes.push({
            id: relPosix,
            name: entryName,
            path: relPosix,
            type: 'file',
            fileExt,
            fileKind,
            fileSize: stat.size,
          });
        } catch (err) {
          console.error('[kalem] Failed to stat file:', relPosix, err);
        }
      }
    }

    return nodes;
  }

  const tree = await walk('');

  // Prune deleted or moved files from incremental cache
  for (const cachedKey of Array.from(cache.keys())) {
    if (!seenNoteIds.has(cachedKey)) {
      cache.delete(cachedKey);
    }
  }

  const exactIdLookup = new Map<string, NoteSummary>();
  const targetLookup = new Map<string, NoteSummary>();
  for (const note of notes) {
    const idKey = normalizeNoteMatchKey(note.id);
    if (idKey && !exactIdLookup.has(idKey)) {
      exactIdLookup.set(idKey, note);
    }
    for (const key of getNoteMatchKeys(note)) {
      if (!targetLookup.has(key)) {
        targetLookup.set(key, note);
      }
    }
  }

  const backlinks: Record<string, BacklinkEntry[]> = {};
  for (const source of notes) {
    const sourceBody = noteContents.get(source.id) || '';
    for (const linkTarget of source.outgoingLinks) {
      const linkKey = normalizeNoteMatchKey(linkTarget);
      const targetNote = exactIdLookup.get(linkKey) ?? targetLookup.get(linkKey);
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

  const teamConfig = await readTeamConfig(vaultPath, locale);
  const membersStore = await readMembersFile(vaultPath);

  // Authoritative per-vault .kalem/members.json; fall back to legacy member notes only if members.json does not exist yet
  let members: MemberProfile[];
  if (membersStore.exists) {
    members = membersStore.file.members;
  } else {
    members = extractLegacyNoteMembers(notes, teamConfig.membersFolder);
  }

  const memberByHandle = new Map<string, MemberProfile>();
  for (const profile of members) {
    memberByHandle.set(profile.handle.toLowerCase(), profile);
  }

  // Extract @mentions across all notes + wire member mentions into backlinks (when linked to a note)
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
      const linkedNoteId = memberProfile
        ? resolveMemberNote(notes, memberProfile)?.id || memberProfile.noteId
        : undefined;
      if (linkedNoteId && linkedNoteId !== source.id) {
        if (!backlinks[linkedNoteId]) backlinks[linkedNoteId] = [];
        if (!backlinks[linkedNoteId].some((b) => b.sourceId === source.id)) {
          backlinks[linkedNoteId].push({
            sourceId: source.id,
            sourceTitle: source.title,
            sourceIcon: source.icon,
            context: m.context,
          });
        }
      }
    }
  }

  const tagMap = new Map<string, { tag: string; count: number }>();
  for (const note of notes) {
    for (const tag of note.tags) {
      const key = tag.toLowerCase();
      const existing = tagMap.get(key);
      if (existing) {
        existing.count += 1;
        if (existing.tag === existing.tag.toLowerCase() && tag !== tag.toLowerCase()) {
          existing.tag = tag;
        }
      } else {
        tagMap.set(key, { tag, count: 1 });
      }
    }
  }
  const allTags: TagCount[] = Array.from(tagMap.values())
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, locale));

  const membersBase = teamConfig.enabled
    ? await readMembersBase(vaultPath, locale, teamConfig.teamName)
    : undefined;

  // Aggregate vault-wide checklist tasks
  const tasks: VaultTaskEntry[] = [];
  for (const note of notes) {
    const body = noteContents.get(note.id) || '';
    for (const item of extractTasks(body)) {
      tasks.push({
        id: `${note.id}:${item.lineIndex}`,
        sourceId: note.id,
        sourceTitle: note.title,
        sourceIcon: note.icon,
        lineIndex: item.lineIndex,
        text: item.text,
        checked: item.checked,
        updatedAt: note.updatedAt,
      });
    }
  }
  tasks.sort((a, b) => Number(a.checked) - Number(b.checked) || b.updatedAt - a.updatedAt);

  // Detect missing local `_assets/...` references (single readdir for O(1) lookups)
  const existingAssetPaths = new Set<string>();
  try {
    const assetsDir = ensureInsideVault(vaultPath, '_assets');
    const walkAssets = async (relSub: string) => {
      const dir = relSub ? path.join(assetsDir, relSub) : assetsDir;
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const e of entries) {
        const nextRel = relSub ? `${relSub}/${e.name}` : e.name;
        if (e.isDirectory()) {
          await walkAssets(nextRel);
        } else {
          existingAssetPaths.add(`_assets/${nextRel}`);
        }
      }
    };
    await walkAssets('');
  } catch {
    // _assets folder does not exist yet
  }

  const missingAssets: MissingAssetEntry[] = [];
  for (const note of notes) {
    const body = noteContents.get(note.id) || '';
    for (const asset of extractLocalAssets(body, note.frontmatter)) {
      if (!existingAssetPaths.has(asset.path)) {
        missingAssets.push({
          id: `missing-asset:${note.id}:${asset.path}`,
          sourceId: note.id,
          sourceTitle: note.title,
          assetPath: asset.path,
        });
      }
    }
  }

  // Compute unlinked mentions across notes (only real .md notes)
  const unlinkedMentions = findUnlinkedMentions(notes, noteContents, backlinks);

  // Collect unresolved Base records stored inside .base files and migrate any legacy records from .kalem/base-records.json
  const dirtyBaseIds = new Set<string>();
  const legacyUnresolved = await readUnresolvedBaseRecordsFile(vaultPath);
  if (legacyUnresolved.length > 0) {
    const remainingLegacy: UnresolvedBaseRecord[] = [];
    for (const rec of legacyUnresolved) {
      const targetBase = findMatchingBaseForUnresolvedRecord(bases, rec.folder, rec.baseId);
      if (targetBase && targetBase.filePath) {
        const list = targetBase.unresolvedRecords ? [...targetBase.unresolvedRecords] : [];
        if (!list.some((r) => r.id === rec.id)) {
          list.push({ ...rec, baseId: targetBase.id });
          targetBase.unresolvedRecords = list;
          dirtyBaseIds.add(targetBase.id);
        }
      } else {
        remainingLegacy.push(rec);
      }
    }
    if (remainingLegacy.length !== legacyUnresolved.length) {
      await writeUnresolvedBaseRecordsFile(vaultPath, remainingLegacy);
    }
  }

  const seenUnresolvedIds = new Set<string>();
  const allUnresolvedRecords: UnresolvedBaseRecord[] = [];
  for (const b of bases) {
    if (b.systemKind === 'members' || !Array.isArray(b.unresolvedRecords)) continue;
    for (const rec of b.unresolvedRecords) {
      if (seenUnresolvedIds.has(rec.id)) continue;
      seenUnresolvedIds.add(rec.id);
      allUnresolvedRecords.push(rec);
    }
  }
  const remainingLegacyAfter = await readUnresolvedBaseRecordsFile(vaultPath);
  for (const rec of remainingLegacyAfter) {
    if (seenUnresolvedIds.has(rec.id)) continue;
    seenUnresolvedIds.add(rec.id);
    allUnresolvedRecords.push(rec);
  }
  for (const rec of allUnresolvedRecords) {
    notes.push(unresolvedRecordToNoteSummary(rec));
  }

  // Prune deleted record IDs from all .base configs (boardCardOrder / tableRowOrder)
  const validRecordIds = new Set<string>([
    ...seenNoteIds,
    ...allUnresolvedRecords.map((r) => r.id),
  ]);
  for (let i = 0; i < bases.length; i++) {
    const b = bases[i];
    if (b.systemKind === 'members') continue;
    const { base: pruned, changed } = pruneDeletedRecordIdsFromBase(b, validRecordIds);
    if (changed || dirtyBaseIds.has(b.id)) {
      bases[i] = pruned;
      if (b.filePath) {
        try {
          const absBase = ensureInsideVault(vaultPath, b.filePath);
          await atomicWriteFile(absBase, serializeBaseFileContent(pruned));
        } catch {
          // non-fatal
        }
      }
    }
  }

  return {
    vaultPath,
    vaultName: path.basename(vaultPath),
    tree,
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
  await atomicWriteFile(absPath, raw);
  invalidateCachedNote(vaultPath, noteId);
  return parseNoteFile(vaultPath, noteId);
}

export async function writeNoteRaw(
  vaultPath: string,
  noteId: string,
  raw: string
): Promise<NoteDocument> {
  const absPath = ensureInsideVault(vaultPath, noteId);
  await atomicWriteFile(absPath, raw);
  invalidateCachedNote(vaultPath, noteId);
  return parseNoteFile(vaultPath, noteId);
}

export async function createNote(
  vaultPath: string,
  options: {
    folder?: string;
    title: string;
    content?: string;
    frontmatter?: NoteFrontmatter;
  },
  locale: ResolvedLocale = detectSystemLocale()
): Promise<NoteDocument> {
  const baseName = sanitizeFileName(options.title, locale);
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
      const noteTitle = options.title.trim() || candidateName;
      const frontmatter: NoteFrontmatter = {
        title: noteTitle,
        created: today,
        ...options.frontmatter,
      };
      const initialContent = ensureLeadingH1(options.content ?? '', noteTitle);
      const raw = serializeFrontmatter(frontmatter, initialContent);
      await atomicWriteFile(absPath, raw);
      return parseNoteFile(vaultPath, relPath);
    }
  }
}

async function listAllVaultFilesByExt(
  vaultPath: string,
  ext: string,
  relDir = ''
): Promise<string[]> {
  const absDir = relDir ? ensureInsideVault(vaultPath, relDir) : vaultPath;
  const entries = await fs.readdir(absDir, { withFileTypes: true });
  const results: string[] = [];

  for (const entry of entries) {
    if (
      entry.name.startsWith('.') ||
      (entry.isDirectory() && entry.name.startsWith('_')) ||
      entry.name === 'node_modules'
    ) {
      continue;
    }
    const entryName = entry.name.normalize('NFC');
    const relPosix = relDir ? `${relDir}/${entryName}` : entryName;
    if (entry.isDirectory()) {
      results.push(...(await listAllVaultFilesByExt(vaultPath, ext, relPosix)));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(ext)) {
      results.push(relPosix);
    }
  }
  return results;
}

async function listAllMarkdownRelPaths(
  vaultPath: string,
  relDir = ''
): Promise<string[]> {
  return listAllVaultFilesByExt(vaultPath, '.md', relDir);
}

/**
 * Checks whether any OTHER note in the vault shares the given bare name or title,
 * so rename/move propagation never hijacks ambiguous bare-name links belonging
 * to a same-named file in another folder.
 */
async function collectSafeOldTargetsForNote(
  vaultPath: string,
  oldNoteId: string,
  newNoteId: string,
  existingName: string,
  existingTitle: string
): Promise<string[]> {
  const oldRelNoExt = oldNoteId.replace(/\.md$/i, '');
  const targets = new Set<string>([oldRelNoExt, oldNoteId]);

  const nameKey = normalizeNoteMatchKey(existingName);
  const titleKey = normalizeNoteMatchKey(existingTitle);
  const excludeIds = new Set([
    oldNoteId.normalize('NFC').toLowerCase(),
    newNoteId.normalize('NFC').toLowerCase(),
  ]);

  let nameCollides = false;
  let titleCollides = false;

  const allPaths = await listAllMarkdownRelPaths(vaultPath);
  for (const relPath of allPaths) {
    if (excludeIds.has(relPath.normalize('NFC').toLowerCase())) continue;
    const baseName = path.posix.basename(relPath, '.md');
    const baseKey = normalizeNoteMatchKey(baseName);
    if (nameKey && baseKey === nameKey) {
      nameCollides = true;
    }
    if (titleKey && baseKey === titleKey) {
      titleCollides = true;
    }
    if (!titleCollides && titleKey) {
      try {
        const doc = await parseNoteFile(vaultPath, relPath);
        const docTitleKey = normalizeNoteMatchKey(doc.title);
        if (docTitleKey === titleKey) titleCollides = true;
        if (nameKey && docTitleKey === nameKey) nameCollides = true;
      } catch {
        // ignore unreadable note
      }
    }
    if (nameCollides && titleCollides) break;
  }

  if (!nameCollides && existingName.trim()) {
    targets.add(existingName.trim());
  }
  if (!titleCollides && existingTitle.trim()) {
    targets.add(existingTitle.trim());
  }

  return Array.from(targets);
}

/**
 * Propagates a note/file rename or move across the entire Vault:
 * - Updates [[OldPath]] (and unambiguous legacy [[OldName]]) wikilinks (preserving aliases & headings)
 * - Updates Base relation frontmatter fields referencing the renamed/moved note
 */
async function propagateNoteRename(
  vaultPath: string,
  excludeNoteId: string,
  oldTargets: string[],
  newTarget: string,
  oldNoteId?: string,
  newFrontmatterFileId?: string
): Promise<number> {
  const oldSet = new Set(
    oldTargets.map((t) => t.trim().toLowerCase()).filter((t) => t && t !== newTarget.toLowerCase())
  );
  if (oldSet.size === 0 && (!oldNoteId || oldNoteId === excludeNoteId)) return 0;

  const replacementForPlainRef = (rawVal: string): string => {
    if (newFrontmatterFileId && rawVal.trim().toLowerCase().endsWith('.md')) {
      return newFrontmatterFileId;
    }
    return newTarget;
  };

  const allPaths = await listAllMarkdownRelPaths(vaultPath);
  let updatedCount = 0;

  for (const relPath of allPaths) {
    if (relPath === excludeNoteId) continue;
    try {
      const doc = await parseNoteFile(vaultPath, relPath);
      const bodyResult = rewriteWikilinksInMarkdown(doc.content, oldTargets, newTarget);

      let fmChanged = false;
      const nextFm: NoteFrontmatter = { ...doc.frontmatter };
      for (const [key, val] of Object.entries(nextFm)) {
        if (
          key === 'icon' ||
          key === 'cover' ||
          key === 'created' ||
          key === 'updated' ||
          key === '_props' ||
          key === 'hideProperties'
        ) {
          continue;
        }
        if (key === 'title') {
          if (typeof val === 'string' && val.includes('[[')) {
            const titleRewrite = rewriteWikilinksInMarkdown(val, oldTargets, newTarget);
            if (titleRewrite.changed) {
              nextFm[key] = titleRewrite.content;
              fmChanged = true;
            }
          }
          continue;
        }
        if (typeof val === 'string') {
          if (oldSet.has(val.trim().toLowerCase())) {
            nextFm[key] = replacementForPlainRef(val);
            fmChanged = true;
          } else if (val.includes('[[')) {
            const valRewrite = rewriteWikilinksInMarkdown(val, oldTargets, newTarget);
            if (valRewrite.changed) {
              nextFm[key] = valRewrite.content;
              fmChanged = true;
            }
          }
        } else if (Array.isArray(val)) {
          let arrChanged = false;
          const mapped = val.map((item) => {
            const strItem = String(item);
            if (oldSet.has(strItem.trim().toLowerCase())) {
              arrChanged = true;
              return replacementForPlainRef(strItem);
            }
            if (strItem.includes('[[')) {
              const itemRewrite = rewriteWikilinksInMarkdown(strItem, oldTargets, newTarget);
              if (itemRewrite.changed) {
                arrChanged = true;
                return itemRewrite.content;
              }
            }
            return item;
          });
          if (arrChanged) {
            nextFm[key] = mapped;
            fmChanged = true;
          }
        }
      }

      if (bodyResult.changed || fmChanged) {
        const nextRaw = serializeFrontmatter(nextFm, bodyResult.content);
        const absPath = ensureInsideVault(vaultPath, relPath);
        await atomicWriteFile(absPath, nextRaw);
        invalidateCachedNote(vaultPath, relPath);
        updatedCount += 1;
      }
    } catch (err) {
      console.error('[kalem] Failed to propagate rename to:', relPath, err);
    }
  }

  const allCanvasPaths = await listAllVaultFilesByExt(vaultPath, '.canvas');
  for (const relPath of allCanvasPaths) {
    try {
      const absPath = ensureInsideVault(vaultPath, relPath);
      const raw = await fs.readFile(absPath, 'utf8');
      const parsed = JSON.parse(raw) as {
        nodes?: Array<Record<string, unknown>>;
        edges?: Array<Record<string, unknown>>;
      };
      let canvasChanged = false;
      if (Array.isArray(parsed.nodes)) {
        for (const node of parsed.nodes) {
          if (
            oldNoteId &&
            node.type === 'file' &&
            typeof node.file === 'string' &&
            node.file.normalize('NFC') === oldNoteId.normalize('NFC')
          ) {
            node.file = excludeNoteId;
            canvasChanged = true;
          }
          for (const field of ['text', 'label', 'content'] as const) {
            const val = node[field];
            if (typeof val === 'string' && val.includes('[[')) {
              const res = rewriteWikilinksInMarkdown(val, oldTargets, newTarget);
              if (res.changed) {
                node[field] = res.content;
                canvasChanged = true;
              }
            }
          }
        }
      }
      if (Array.isArray(parsed.edges)) {
        for (const edge of parsed.edges) {
          if (typeof edge.label === 'string' && edge.label.includes('[[')) {
            const res = rewriteWikilinksInMarkdown(edge.label, oldTargets, newTarget);
            if (res.changed) {
              edge.label = res.content;
              canvasChanged = true;
            }
          }
        }
      }
      if (canvasChanged) {
        await atomicWriteFile(absPath, JSON.stringify(parsed, null, 2));
        updatedCount += 1;
      }
    } catch (err) {
      console.error('[kalem] Failed to propagate rename to canvas:', relPath, err);
    }
  }

  const rewriteRecordFrontmatter = (fm: NoteFrontmatter): boolean => {
    let fmChanged = false;
    for (const [key, val] of Object.entries(fm)) {
      if (key === 'title' || key === 'icon' || key === 'cover' || key === 'created' || key === 'updated') {
        continue;
      }
      if (typeof val === 'string') {
        if (oldSet.has(val.trim().toLowerCase())) {
          fm[key] = replacementForPlainRef(val);
          fmChanged = true;
        } else if (val.includes('[[')) {
          const res = rewriteWikilinksInMarkdown(val, oldTargets, newTarget);
          if (res.changed) {
            fm[key] = res.content;
            fmChanged = true;
          }
        }
      } else if (Array.isArray(val)) {
        let arrChanged = false;
        const mapped = val.map((item) => {
          const s = String(item);
          if (oldSet.has(s.trim().toLowerCase())) {
            arrChanged = true;
            return replacementForPlainRef(s);
          }
          if (s.includes('[[')) {
            const res = rewriteWikilinksInMarkdown(s, oldTargets, newTarget);
            if (res.changed) {
              arrChanged = true;
              return res.content;
            }
          }
          return item;
        });
        if (arrChanged) {
          fm[key] = mapped;
          fmChanged = true;
        }
      }
    }
    return fmChanged;
  };

  // Propagate renamed target to unresolved records inside .base files
  await mutateAllBaseFiles(vaultPath, (base) => {
    if (!Array.isArray(base.unresolvedRecords) || base.unresolvedRecords.length === 0) {
      return { base, changed: false };
    }
    let changed = false;
    const nextRecords = base.unresolvedRecords.map((rec) => {
      if (!rec.frontmatter || typeof rec.frontmatter !== 'object') return rec;
      const clonedFm: NoteFrontmatter = { ...rec.frontmatter };
      if (!rewriteRecordFrontmatter(clonedFm)) return rec;
      changed = true;
      return { ...rec, frontmatter: clonedFm, updatedAt: Date.now() };
    });
    if (!changed) return { base, changed: false };
    updatedCount += 1;
    return { base: { ...base, unresolvedRecords: nextRecords }, changed: true };
  });

  // Propagate renamed target to legacy unresolved base records (.kalem/base-records.json)
  try {
    const baseRecordsAbs = ensureInsideVault(vaultPath, '.kalem/base-records.json');
    const rawRecords = await fs.readFile(baseRecordsAbs, 'utf8').catch(() => null);
    if (rawRecords) {
      const parsedRecords = JSON.parse(rawRecords) as {
        version?: number;
        updatedAt?: number;
        records?: Array<{ frontmatter?: NoteFrontmatter } & Record<string, unknown>>;
      };
      if (Array.isArray(parsedRecords.records)) {
        let recordsChanged = false;
        for (const rec of parsedRecords.records) {
          if (!rec.frontmatter || typeof rec.frontmatter !== 'object') continue;
          if (rewriteRecordFrontmatter(rec.frontmatter)) {
            recordsChanged = true;
          }
        }
        if (recordsChanged) {
          parsedRecords.updatedAt = Date.now();
          await atomicWriteFile(baseRecordsAbs, JSON.stringify(parsedRecords, null, 2));
          updatedCount += 1;
        }
      }
    }
  } catch (err) {
    console.error('[kalem] Failed to propagate rename to base-records.json:', err);
  }

  return updatedCount;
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
  const updatedContent = replaceLeadingH1(existing.content, cleanTitle);

  if (newRelPath.normalize('NFC') === noteId.normalize('NFC')) {
    const updated = await writeNote(vaultPath, noteId, {
      content: updatedContent,
      frontmatter: updatedFrontmatter,
    });
    if (normalizeNoteMatchKey(existing.title) !== normalizeNoteMatchKey(cleanTitle)) {
      const targetNoExt = noteId.replace(/\.md$/i, '');
      const oldTargets = await collectSafeOldTargetsForNote(
        vaultPath,
        noteId,
        noteId,
        '',
        existing.title
      );
      await propagateNoteRename(vaultPath, noteId, oldTargets, targetNoExt, noteId, noteId);
    }
    return updated;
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

  const raw = serializeFrontmatter(updatedFrontmatter, updatedContent);
  await atomicWriteFile(targetAbs, raw);
  await fs.unlink(oldAbs);
  invalidateCachedNote(vaultPath, noteId);
  invalidateCachedNote(vaultPath, targetRel);
  await moveInkSidecar(vaultPath, `note:${noteId}`, `note:${targetRel}`);

  const propagatedTarget = targetRel.replace(/\.md$/i, '');
  const oldTargets = await collectSafeOldTargetsForNote(
    vaultPath,
    noteId,
    targetRel,
    existing.name,
    existing.title
  );
  await propagateNoteRename(
    vaultPath,
    targetRel,
    oldTargets,
    propagatedTarget,
    noteId,
    targetRel
  );

  // Keep any MemberProfile.noteId pointing to the renamed page in sync
  try {
    const { exists, file } = await readMembersFile(vaultPath);
    if (exists && file.members.some((m) => m.noteId === noteId)) {
      const updatedMembers = file.members.map((m) =>
        m.noteId === noteId ? { ...m, noteId: targetRel } : m
      );
      await writeMembersFile(vaultPath, updatedMembers);
    }
  } catch {
    // non-fatal
  }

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
  invalidateCachedNote(vaultPath, noteId);
  invalidateCachedNote(vaultPath, targetRel);
  await moveInkSidecar(vaultPath, `note:${noteId}`, `note:${targetRel}`);

  const propagatedTarget = targetRel.replace(/\.md$/i, '');
  const oldTargets = await collectSafeOldTargetsForNote(
    vaultPath,
    noteId,
    targetRel,
    existing.name,
    existing.title
  );
  await propagateNoteRename(
    vaultPath,
    targetRel,
    oldTargets,
    propagatedTarget,
    noteId,
    targetRel
  );

  try {
    const { exists, file } = await readMembersFile(vaultPath);
    if (exists && file.members.some((m) => m.noteId === noteId)) {
      const updatedMembers = file.members.map((m) =>
        m.noteId === noteId ? { ...m, noteId: targetRel } : m
      );
      await writeMembersFile(vaultPath, updatedMembers);
    }
  } catch {
    // non-fatal
  }

  return parseNoteFile(vaultPath, targetRel);
}

export async function deleteNote(
  vaultPath: string,
  noteId: string
): Promise<boolean> {
  try {
    if (isUnresolvedBaseRecordId(noteId)) {
      return await deleteUnresolvedBaseRecord(vaultPath, noteId);
    }
    const absPath = ensureInsideVault(vaultPath, noteId);
    await fs.unlink(absPath);
    await deleteInkSidecar(vaultPath, `note:${noteId}`);
    invalidateCachedNote(vaultPath, noteId);
    await pruneRecordIdFromAllBases(vaultPath, noteId);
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

export async function renameFolder(
  vaultPath: string,
  folderPath: string,
  newName: string
): Promise<{ oldPath: string; newPath: string } | null> {
  const oldRel = toPosix(folderPath).replace(/^\/+|\/+$/g, '');
  if (!oldRel) return null;
  const cleanName = newName.trim();
  if (!cleanName) return null;

  const oldAbs = ensureInsideVault(vaultPath, oldRel);
  try {
    const stat = await fs.stat(oldAbs);
    if (!stat.isDirectory()) return null;
  } catch {
    return null;
  }

  const parent = path.posix.dirname(oldRel);
  const parentPrefix = parent === '.' ? '' : parent;
  const safeNew = sanitizeFileName(cleanName);
  let targetRel = parentPrefix ? `${parentPrefix}/${safeNew}` : safeNew;

  if (targetRel === oldRel) {
    return { oldPath: oldRel, newPath: oldRel };
  }

  // Only deduplicate if the target differs case-insensitively (allows case-only renames on macOS/Windows)
  if (targetRel.toLowerCase() !== oldRel.toLowerCase()) {
    let counter = 2;
    while (true) {
      try {
        await fs.access(ensureInsideVault(vaultPath, targetRel));
        targetRel = parentPrefix
          ? `${parentPrefix}/${safeNew} ${counter}`
          : `${safeNew} ${counter}`;
        counter += 1;
      } catch {
        break;
      }
    }
  }

  const newAbs = ensureInsideVault(vaultPath, targetRel);
  if (targetRel.toLowerCase() === oldRel.toLowerCase() && targetRel !== oldRel) {
    // Two-step rename for case-only changes on case-insensitive filesystems (APFS/NTFS)
    const tmpRel = `${targetRel}.__kalem_rename_${Date.now()}`;
    const tmpAbs = ensureInsideVault(vaultPath, tmpRel);
    await fs.rename(oldAbs, tmpAbs);
    await fs.rename(tmpAbs, newAbs);
  } else {
    await fs.rename(oldAbs, newAbs);
  }

  clearVaultCache(vaultPath);

  await rewriteBaseReferencesForPathMove(vaultPath, oldRel, targetRel);
  await propagateFolderPathMove(vaultPath, oldRel, targetRel);

  return { oldPath: oldRel, newPath: targetRel };
}

/**
 * Propagates a folder rename or move across all vault-relative wikilinks,
 * frontmatter relation paths, canvas file nodes, and member noteIds.
 */
async function propagateFolderPathMove(
  vaultPath: string,
  oldRel: string,
  targetRel: string
): Promise<void> {
  const cleanOld = toPosix(oldRel).replace(/^\/+|\/+$/g, '');
  const cleanNew = toPosix(targetRel).replace(/^\/+|\/+$/g, '');
  if (!cleanOld || cleanOld.toLowerCase() === cleanNew.toLowerCase()) return;

  const oldPrefixLower = `${cleanOld.toLowerCase()}/`;
  const rewriteRelPath = (val: string): string | null => {
    const norm = toPosix(val.trim()).replace(/^\.?\//, '');
    if (norm.toLowerCase().startsWith(oldPrefixLower)) {
      return `${cleanNew}${norm.slice(cleanOld.length)}`;
    }
    return null;
  };

  const rewriteFrontmatter = (fm: NoteFrontmatter): boolean => {
    let fmChanged = false;
    for (const [key, val] of Object.entries(fm)) {
      if (
        key === 'icon' ||
        key === 'cover' ||
        key === 'created' ||
        key === 'updated' ||
        key === '_props' ||
        key === 'hideProperties'
      ) {
        continue;
      }
      if (typeof val === 'string') {
        const direct = rewriteRelPath(val);
        if (direct) {
          fm[key] = direct;
          fmChanged = true;
        } else if (val.includes('[[')) {
          const res = rewriteWikilinksByFolderPrefix(val, cleanOld, cleanNew);
          if (res.changed) {
            fm[key] = res.content;
            fmChanged = true;
          }
        }
      } else if (Array.isArray(val)) {
        let arrChanged = false;
        const mapped = val.map((item) => {
          const s = String(item);
          const direct = rewriteRelPath(s);
          if (direct) {
            arrChanged = true;
            return direct;
          }
          if (s.includes('[[')) {
            const res = rewriteWikilinksByFolderPrefix(s, cleanOld, cleanNew);
            if (res.changed) {
              arrChanged = true;
              return res.content;
            }
          }
          return item;
        });
        if (arrChanged) {
          fm[key] = mapped;
          fmChanged = true;
        }
      }
    }
    return fmChanged;
  };

  const allPaths = await listAllMarkdownRelPaths(vaultPath);
  for (const relPath of allPaths) {
    try {
      const doc = await parseNoteFile(vaultPath, relPath);
      const bodyResult = rewriteWikilinksByFolderPrefix(doc.content, cleanOld, cleanNew);
      const nextFm: NoteFrontmatter = { ...doc.frontmatter };
      const fmChanged = rewriteFrontmatter(nextFm);
      if (bodyResult.changed || fmChanged) {
        const nextRaw = serializeFrontmatter(nextFm, bodyResult.content);
        await atomicWriteFile(ensureInsideVault(vaultPath, relPath), nextRaw);
        invalidateCachedNote(vaultPath, relPath);
      }
    } catch {
      // non-fatal
    }
  }

  const allCanvasPaths = await listAllVaultFilesByExt(vaultPath, '.canvas');
  for (const relPath of allCanvasPaths) {
    try {
      const absPath = ensureInsideVault(vaultPath, relPath);
      const raw = await fs.readFile(absPath, 'utf8');
      const parsed = JSON.parse(raw) as {
        nodes?: Array<Record<string, unknown>>;
        edges?: Array<Record<string, unknown>>;
      };
      let canvasChanged = false;
      if (Array.isArray(parsed.nodes)) {
        for (const node of parsed.nodes) {
          if (node.type === 'file' && typeof node.file === 'string') {
            const nextFile = rewriteRelPath(node.file);
            if (nextFile) {
              node.file = nextFile;
              canvasChanged = true;
            }
          }
          for (const field of ['text', 'label', 'content'] as const) {
            const val = node[field];
            if (typeof val === 'string' && val.includes('[[')) {
              const res = rewriteWikilinksByFolderPrefix(val, cleanOld, cleanNew);
              if (res.changed) {
                node[field] = res.content;
                canvasChanged = true;
              }
            }
          }
        }
      }
      if (Array.isArray(parsed.edges)) {
        for (const edge of parsed.edges) {
          if (typeof edge.label === 'string' && edge.label.includes('[[')) {
            const res = rewriteWikilinksByFolderPrefix(edge.label, cleanOld, cleanNew);
            if (res.changed) {
              edge.label = res.content;
              canvasChanged = true;
            }
          }
        }
      }
      if (canvasChanged) {
        await atomicWriteFile(absPath, JSON.stringify(parsed, null, 2));
      }
    } catch {
      // non-fatal
    }
  }

  await mutateAllBaseFiles(vaultPath, (base) => {
    if (!Array.isArray(base.unresolvedRecords) || base.unresolvedRecords.length === 0) {
      return { base, changed: false };
    }
    let changed = false;
    const nextRecords = base.unresolvedRecords.map((rec) => {
      if (!rec.frontmatter || typeof rec.frontmatter !== 'object') return rec;
      const clonedFm: NoteFrontmatter = { ...rec.frontmatter };
      if (!rewriteFrontmatter(clonedFm)) return rec;
      changed = true;
      return { ...rec, frontmatter: clonedFm, updatedAt: Date.now() };
    });
    return changed
      ? { base: { ...base, unresolvedRecords: nextRecords }, changed: true }
      : { base, changed: false };
  });

  try {
    const { exists, file } = await readMembersFile(vaultPath);
    if (exists) {
      let membersChanged = false;
      const updatedMembers = file.members.map((m) => {
        if (!m.noteId) return m;
        const nextId = rewriteRelPath(m.noteId);
        if (!nextId) return m;
        membersChanged = true;
        return { ...m, noteId: nextId };
      });
      if (membersChanged) {
        await writeMembersFile(vaultPath, updatedMembers);
      }
    }
  } catch {
    // non-fatal
  }
}

async function rewriteBaseReferencesForPathMove(
  vaultPath: string,
  oldRel: string,
  targetRel: string
): Promise<void> {
  const rewritePrefix = (value: string): string => {
    const norm = toPosix(value).replace(/^\/+|\/+$/g, '');
    if (norm === oldRel) return targetRel;
    if (norm.startsWith(`${oldRel}/`)) {
      return `${targetRel}${norm.slice(oldRel.length)}`;
    }
    return value;
  };

  async function updateBaseFilesRecursive(relDir: string): Promise<void> {
    const absDir = relDir ? ensureInsideVault(vaultPath, relDir) : vaultPath;
    let entries;
    try {
      entries = await fs.readdir(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (
        entry.name.startsWith('.') ||
        (entry.isDirectory() && entry.name.startsWith('_')) ||
        entry.name === 'node_modules'
      ) {
        continue;
      }
      const relPosix = relDir
        ? `${relDir}/${entry.name.normalize('NFC')}`
        : entry.name.normalize('NFC');
      if (entry.isDirectory()) {
        await updateBaseFilesRecursive(relPosix);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.base')) {
        try {
          const absFile = ensureInsideVault(vaultPath, relPosix);
          const raw = await fs.readFile(absFile, 'utf8');
          const parsed = parseBaseFileContent(raw);
          let changed = false;

          if (typeof parsed.sourceFolder === 'string') {
            const nextFolder = rewritePrefix(parsed.sourceFolder);
            if (nextFolder !== parsed.sourceFolder) {
              parsed.sourceFolder = nextFolder;
              changed = true;
            }
          }

          if (Array.isArray(parsed.properties)) {
            parsed.properties = parsed.properties.map((p) => {
              if (p.type === 'relation' && p.relationTarget) {
                const nextTarget = rewritePrefix(p.relationTarget);
                if (nextTarget !== p.relationTarget) {
                  changed = true;
                  return { ...p, relationTarget: nextTarget };
                }
              }
              return p;
            });
          }

          if (changed) {
            const normalized = normalizeBaseConfig(
              parsed,
              relPosix,
              parsed.name || path.posix.basename(relPosix, '.base'),
              [],
              { filePath: relPosix }
            );
            await atomicWriteFile(absFile, serializeBaseFileContent(normalized));
          }
        } catch {
          // ignore malformed .base files
        }
      }
    }
  }

  await updateBaseFilesRecursive('');
}

export async function moveFolder(
  vaultPath: string,
  folderPath: string,
  targetFolder: string
): Promise<{ oldPath: string; newPath: string } | null> {
  const oldRel = toPosix(folderPath).replace(/^\/+|\/+$/g, '');
  if (!oldRel) return null;

  const cleanTarget = toPosix(targetFolder).replace(/^\/+|\/+$/g, '');
  // Guard against moving a folder into itself or one of its own descendants
  if (cleanTarget === oldRel || cleanTarget.startsWith(`${oldRel}/`)) {
    return null;
  }

  const parentDir = path.posix.dirname(oldRel);
  const currentParent = parentDir === '.' ? '' : parentDir;
  if (cleanTarget === currentParent) {
    return { oldPath: oldRel, newPath: oldRel };
  }

  const oldAbs = ensureInsideVault(vaultPath, oldRel);
  try {
    const stat = await fs.stat(oldAbs);
    if (!stat.isDirectory()) return null;
  } catch {
    return null;
  }

  const folderName = path.posix.basename(oldRel);
  let targetRel = cleanTarget ? `${cleanTarget}/${folderName}` : folderName;
  let counter = 2;
  while (true) {
    try {
      await fs.access(ensureInsideVault(vaultPath, targetRel));
      targetRel = cleanTarget
        ? `${cleanTarget}/${folderName} ${counter}`
        : `${folderName} ${counter}`;
      counter += 1;
    } catch {
      break;
    }
  }

  const newAbs = ensureInsideVault(vaultPath, targetRel);
  await fs.mkdir(path.dirname(newAbs), { recursive: true });
  await fs.rename(oldAbs, newAbs);
  clearVaultCache(vaultPath);
  await rewriteBaseReferencesForPathMove(vaultPath, oldRel, targetRel);
  await propagateFolderPathMove(vaultPath, oldRel, targetRel);

  return { oldPath: oldRel, newPath: targetRel };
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
    sourceFolder?: string;
    properties?: BasePropertyDef[];
  },
  locale: ResolvedLocale = detectSystemLocale()
): Promise<BaseConfig> {
  const displayName =
    options.name.trim() || (locale === 'tr' ? 'Yeni Base' : 'New Base');
  const safeBase = sanitizeFileName(displayName, locale);
  const parent = (options.parentFolder || '').replace(/^\/+|\/+$/g, '');

  // Pick unique .base filename in parentFolder
  let candidateBase = safeBase;
  let counter = 2;
  let fileRel = parent ? `${parent}/${candidateBase}.base` : `${candidateBase}.base`;
  while (true) {
    try {
      await fs.access(ensureInsideVault(vaultPath, fileRel));
      candidateBase = `${safeBase} ${counter}`;
      fileRel = parent ? `${parent}/${candidateBase}.base` : `${candidateBase}.base`;
      counter += 1;
    } catch {
      break;
    }
  }

  // Companion folder for this Base's .md records (unless an explicit sourceFolder was passed)
  const sourceFolder =
    typeof options.sourceFolder === 'string'
      ? options.sourceFolder
      : await createFolder(vaultPath, parent, candidateBase);

  const config = normalizeBaseConfig(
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
    { filePath: fileRel, defaultSourceFolder: sourceFolder, locale }
  );

  const fileAbs = ensureInsideVault(vaultPath, fileRel);
  await atomicWriteFile(fileAbs, serializeBaseFileContent(config));

  return config;
}

export async function updateDatabaseConfig(
  vaultPath: string,
  config: BaseConfig
): Promise<BaseConfig> {
  const targetFile = config.filePath || (isBaseFilePath(config.id) ? config.id : null);
  if (targetFile) {
    const abs = ensureInsideVault(vaultPath, targetFile);
    let nextConfig = config;
    if (nextConfig.unresolvedRecords === undefined) {
      try {
        const existingRaw = await fs.readFile(abs, 'utf8');
        const existingParsed = parseBaseFileContent(existingRaw);
        if (Array.isArray(existingParsed.unresolvedRecords) && existingParsed.unresolvedRecords.length > 0) {
          nextConfig = { ...nextConfig, unresolvedRecords: existingParsed.unresolvedRecords };
        }
      } catch {
        // ignore if file doesn't exist yet
      }
    }
    await atomicWriteFile(abs, serializeBaseFileContent(nextConfig));
    return nextConfig;
  }
  const configAbs = ensureInsideVault(
    vaultPath,
    `${config.id}/${BASE_CONFIG_FILENAME}`
  );
  await atomicWriteFile(configAbs, JSON.stringify(config, null, 2));
  return config;
}

export async function renameDatabase(
  vaultPath: string,
  baseId: string,
  newName: string,
  locale: ResolvedLocale = detectSystemLocale()
): Promise<BaseConfig | null> {
  const cleanName = newName.trim();
  if (!cleanName) return null;

  if (isBaseFilePath(baseId)) {
    const oldAbs = ensureInsideVault(vaultPath, baseId);
    let raw = '';
    try {
      raw = await fs.readFile(oldAbs, 'utf8');
    } catch {
      return null;
    }
    const dir = path.posix.dirname(baseId);
    const parent = dir === '.' ? '' : dir;
    const safeNew = sanitizeFileName(cleanName);
    let targetRel = parent ? `${parent}/${safeNew}.base` : `${safeNew}.base`;

    if (targetRel.toLowerCase() !== baseId.toLowerCase()) {
      let counter = 2;
      while (true) {
        try {
          await fs.access(ensureInsideVault(vaultPath, targetRel));
          targetRel = parent
            ? `${parent}/${safeNew} ${counter}.base`
            : `${safeNew} ${counter}.base`;
          counter += 1;
        } catch {
          break;
        }
      }
    }

    const parsed = parseBaseFileContent(raw);
    const updated = normalizeBaseConfig(
      { ...parsed, name: cleanName },
      targetRel,
      cleanName,
      getDefaultBaseProperties(locale),
      { filePath: targetRel, defaultSourceFolder: parent, locale }
    );

    const newAbs = ensureInsideVault(vaultPath, targetRel);
    await atomicWriteFile(newAbs, serializeBaseFileContent(updated));
    if (path.resolve(oldAbs) !== path.resolve(newAbs)) {
      await fs.unlink(oldAbs).catch(() => {});
      await propagateNoteRename(vaultPath, targetRel, [baseId], targetRel, baseId);
    }
    return updated;
  }

  // Legacy folder-based Base: update its display name inside config
  const legacy = await readBaseConfigInFolder(vaultPath, baseId, baseId);
  if (!legacy) return null;
  const updated = { ...legacy, name: cleanName };
  return updateDatabaseConfig(vaultPath, updated);
}

export async function moveDatabase(
  vaultPath: string,
  baseId: string,
  targetFolder: string,
  locale: ResolvedLocale = detectSystemLocale()
): Promise<BaseConfig | null> {
  if (!isBaseFilePath(baseId)) return null;

  const oldRel = toPosix(baseId).replace(/^\/+|\/+$/g, '');
  const oldAbs = ensureInsideVault(vaultPath, oldRel);
  let raw = '';
  try {
    raw = await fs.readFile(oldAbs, 'utf8');
  } catch {
    return null;
  }

  const dir = path.posix.dirname(oldRel);
  const currentParent = dir === '.' ? '' : dir;
  const cleanTarget = toPosix(targetFolder).replace(/^\/+|\/+$/g, '');

  const parsed = parseBaseFileContent(raw);
  const fileName = path.posix.basename(oldRel);
  const stem = fileName.replace(/\.base$/i, '');

  if (cleanTarget === currentParent) {
    return normalizeBaseConfig(
      parsed,
      oldRel,
      parsed.name || stem,
      getDefaultBaseProperties(locale),
      { filePath: oldRel, defaultSourceFolder: currentParent, locale }
    );
  }

  let targetRel = cleanTarget ? `${cleanTarget}/${stem}.base` : `${stem}.base`;
  let counter = 2;
  while (true) {
    try {
      await fs.access(ensureInsideVault(vaultPath, targetRel));
      targetRel = cleanTarget
        ? `${cleanTarget}/${stem} ${counter}.base`
        : `${stem} ${counter}.base`;
      counter += 1;
    } catch {
      break;
    }
  }

  // Preserve original sourceFolder explicitly so moving the .base file never orphans its records
  const preservedSourceFolder =
    typeof parsed.sourceFolder === 'string' ? parsed.sourceFolder : currentParent;

  const moved = normalizeBaseConfig(
    { ...parsed, sourceFolder: preservedSourceFolder },
    targetRel,
    parsed.name || stem,
    getDefaultBaseProperties(locale),
    { filePath: targetRel, defaultSourceFolder: preservedSourceFolder, locale }
  );

  const newAbs = ensureInsideVault(vaultPath, targetRel);
  await fs.mkdir(path.dirname(newAbs), { recursive: true });
  await atomicWriteFile(newAbs, serializeBaseFileContent(moved));
  if (path.resolve(oldAbs) !== path.resolve(newAbs)) {
    await fs.unlink(oldAbs).catch(() => {});
  }

  for (const v of moved.views) {
    await moveInkSidecar(vaultPath, `base:${oldRel}:${v.id}`, `base:${targetRel}:${v.id}`);
  }

  clearVaultCache(vaultPath);
  await rewriteBaseReferencesForPathMove(vaultPath, oldRel, targetRel);
  await propagateNoteRename(vaultPath, targetRel, [oldRel], targetRel, oldRel);

  return moved;
}

export async function deleteDatabase(
  vaultPath: string,
  baseId: string
): Promise<boolean> {
  try {
    if (isBaseFilePath(baseId)) {
      const abs = ensureInsideVault(vaultPath, baseId);
      await fs.unlink(abs);
      return true;
    }
    // Legacy folder-base: remove config dotfile(s) while preserving user .md notes
    for (const candidate of [BASE_CONFIG_FILENAME, ...LEGACY_BASE_CONFIG_FILENAMES]) {
      const abs = ensureInsideVault(vaultPath, `${baseId}/${candidate}`);
      await fs.unlink(abs).catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

export function resolveProjectAssetsDir(contextPath?: string): string {
  const clean = (contextPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '');
  if (!clean) return '_assets';
  const parts = clean.split('/').filter(Boolean);
  // If path points to a file at vault root (e.g. "Home Page.md"), use root _assets
  if (parts.length <= 1) {
    return /\.[a-z0-9]+$/i.test(parts[0] || '') ? '_assets' : `${parts[0]}/_assets`;
  }
  // If inside a 2-level project/base folder (e.g. "01_Projects/Voidle/Spec.md" or "00_Bases/Base_TaskTracker/...")
  // group assets under that project/base root folder so they stay neatly separated by project
  if (parts.length >= 3 || !/\.[a-z0-9]+$/i.test(parts[1])) {
    return `${parts[0]}/${parts[1]}/_assets`;
  }
  return `${parts[0]}/_assets`;
}

export async function saveAssetBuffer(
  vaultPath: string,
  fileName: string,
  buffer: Buffer,
  contextPath?: string
): Promise<{ relativePath: string; fileName: string }> {
  const ext = path.extname(fileName);
  const base = sanitizeFileName(path.basename(fileName, ext)).slice(0, 60);
  const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 10);
  const hashed = `${hash}-${base}${ext.toLowerCase()}`;
  const assetsDir = resolveProjectAssetsDir(contextPath);
  const relativePath = `${assetsDir}/${hashed}`;
  const absPath = ensureInsideVault(vaultPath, relativePath);
  try {
    await fs.access(absPath);
    return { relativePath, fileName: `${base}${ext}` };
  } catch {
    await atomicWriteFile(absPath, buffer);
    return { relativePath, fileName: `${base}${ext}` };
  }
}

export async function cleanupUnusedAssets(
  vaultPath: string
): Promise<{ deletedCount: number; freedBytes: number }> {
  const assetFiles: string[] = [];
  const docFiles: string[] = [];

  const walkDir = async (dir: string, insideAssets: boolean) => {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walkDir(full, insideAssets || entry.name === '_assets');
      } else if (insideAssets) {
        assetFiles.push(full);
      } else if (/\.(md|canvas|base|json)$/i.test(entry.name)) {
        docFiles.push(full);
      }
    }
  };

  await walkDir(vaultPath, false);
  if (assetFiles.length === 0) return { deletedCount: 0, freedBytes: 0 };

  const corpusParts = await Promise.all(
    docFiles.map((f) => fs.readFile(f, 'utf8').catch(() => ''))
  );
  const corpus = corpusParts.join('\n');

  let deletedCount = 0;
  let freedBytes = 0;
  for (const abs of assetFiles) {
    const rel = path.relative(vaultPath, abs).split(path.sep).join('/');
    const base = path.basename(abs);
    if (
      corpus.includes(rel) ||
      corpus.includes(encodeURI(rel)) ||
      corpus.includes(base)
    ) {
      continue;
    }
    try {
      const stat = await fs.stat(abs);
      await fs.unlink(abs);
      deletedCount += 1;
      freedBytes += stat.size;
    } catch {
      // ignore individual unlink errors
    }
  }
  return { deletedCount, freedBytes };
}

export function resolveSafeAssetAbsPath(
  vaultPath: string,
  relativePath: string
): string {
  const clean = relativePath.replace(/^\/+/, '');
  return ensureInsideVault(vaultPath, clean);
}

// ============================================================================
// External File & Folder Drag-and-Drop Import
// ============================================================================

const IMPORT_SKIP_NAMES = new Set([
  '.ds_store',
  'thumbs.db',
  'desktop.ini',
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  '__macosx',
  '.trash',
]);

const IMPORT_PRESERVE_DOTFILES = new Set([
  BASE_CONFIG_FILENAME.toLowerCase(),
  ...LEGACY_BASE_CONFIG_FILENAMES.map((n) => n.toLowerCase()),
]);

const IMPORT_MARKDOWN_EXTS = new Set(['.md', '.markdown', '.mdown', '.mkd']);
const IMPORT_PLAINTEXT_EXTS = new Set(['.txt']);
const IMPORT_IMAGE_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.avif',
  '.bmp',
  '.ico',
]);
const IMPORT_VIDEO_EXTS = new Set([
  '.mp4',
  '.webm',
  '.mov',
  '.m4v',
  '.ogv',
  '.ogg',
]);
const IMPORT_AUDIO_EXTS = new Set([
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.flac',
  '.oga',
  '.opus',
]);
const IMPORT_MAX_DEPTH = 24;
const IMPORT_MAX_FILES = 2500;

function classifyImportAssetKind(
  fileName: string
): 'image' | 'video' | 'audio' | 'pdf' | 'file' {
  const ext = path.extname(fileName).toLowerCase();
  if (IMPORT_IMAGE_EXTS.has(ext)) return 'image';
  if (IMPORT_VIDEO_EXTS.has(ext)) return 'video';
  if (IMPORT_AUDIO_EXTS.has(ext)) return 'audio';
  if (ext === '.pdf') return 'pdf';
  return 'file';
}

function buildAttachmentEmbedMarkdown(
  assetRelPath: string,
  fileName: string
): string {
  const kind = classifyImportAssetKind(fileName);
  const safeLabel = fileName.replace(/[\[\]\r\n]/g, ' ').trim() || 'File';
  if (kind === 'image') {
    const alt = path.basename(safeLabel, path.extname(safeLabel)) || safeLabel;
    return `![${alt}](${assetRelPath})`;
  }
  if (kind === 'video') return `[video: ${safeLabel}](${assetRelPath})`;
  if (kind === 'audio') return `[audio: ${safeLabel}](${assetRelPath})`;
  if (kind === 'pdf') return `[pdf: ${safeLabel}](${assetRelPath})`;
  return `[file: ${safeLabel}](${assetRelPath})`;
}

async function allocateUniqueVaultRelPath(
  vaultPath: string,
  targetDirRel: string,
  baseName: string,
  ext: string,
  reserved: Set<string>
): Promise<string> {
  const cleanDir = toPosix(targetDirRel).replace(/^\/+|\/+$/g, '');
  const safeBase = sanitizeFileName(baseName).slice(0, 120) || 'Imported';
  let candidate = cleanDir
    ? `${cleanDir}/${safeBase}${ext}`
    : `${safeBase}${ext}`;
  let counter = 2;
  while (true) {
    const key = candidate.toLowerCase();
    let exists = reserved.has(key);
    if (!exists) {
      try {
        await fs.access(ensureInsideVault(vaultPath, candidate));
        exists = true;
      } catch {
        exists = false;
      }
    }
    if (!exists) {
      reserved.add(key);
      return candidate;
    }
    candidate = cleanDir
      ? `${cleanDir}/${safeBase} ${counter}${ext}`
      : `${safeBase} ${counter}${ext}`;
    counter += 1;
  }
}

async function saveImportedAssetBuffer(
  vaultPath: string,
  fileName: string,
  buffer: Buffer,
  reserved: Set<string>
): Promise<{ relativePath: string; fileName: string }> {
  const ext = path.extname(fileName);
  const base = sanitizeFileName(path.basename(fileName, ext)).slice(0, 60);
  let relativePath = '';
  for (let attempt = 0; attempt < 20; attempt++) {
    const rand = crypto.randomBytes(3).toString('hex');
    const stamped = `${Date.now().toString(36)}-${rand}-${base}${ext.toLowerCase()}`;
    const candidate = `_assets/${stamped}`;
    if (reserved.has(candidate.toLowerCase())) continue;
    try {
      await fs.access(ensureInsideVault(vaultPath, candidate));
    } catch {
      relativePath = candidate;
      reserved.add(candidate.toLowerCase());
      break;
    }
  }
  if (!relativePath) {
    return saveAssetBuffer(vaultPath, fileName, buffer);
  }
  const absPath = ensureInsideVault(vaultPath, relativePath);
  await atomicWriteFile(absPath, buffer);
  return { relativePath, fileName: `${base}${ext}` };
}

function safeDecodeUriTarget(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function isExternalOrHashTarget(target: string): boolean {
  const t = target.trim();
  if (!t || t.startsWith('#')) return true;
  return /^(?:https?:|mailto:|tel:|data:|blob:|kalem-asset:|terracota-asset:|file:)/i.test(
    t
  );
}

interface CollectedImportFile {
  absPath: string;
  relInFolder: string; // POSIX relative path inside imported root folder
  relDirInFolder: string; // '' or 'sub/dir'
  name: string;
}

/**
 * Imports one or more external files and/or folders from disk into `targetFolder`
 * inside the active vault.
 * - `.md` / `.markdown` / `.mdown` / `.mkd` / `.txt` -> imported as `.md` notes
 * - `.canvas` -> imported as Canvas boards
 * - `.base` -> imported as Bases (and `.kalem-base.json` preserved inside folders)
 * - Folders -> imported recursively with folder hierarchy preserved; local images/media/files
 *   referenced by Markdown notes inside the folder are copied to `_assets/` with links rewritten,
 *   while unreferenced non-markdown files get clean `.md` wrapper notes backed by `_assets/`.
 * - Standalone non-markdown files (PDF, images, media, docs, etc.) -> saved to `_assets/`
 *   and accompanied by a clean `.md` wrapper note so they appear immediately in the Explorer.
 */
export async function importExternalPaths(
  vaultPath: string,
  sourcePaths: string[],
  targetFolder = ''
): Promise<ExternalImportResult> {
  const result: ExternalImportResult = {
    importedNotes: [],
    importedCanvases: [],
    importedBases: [],
    importedFolders: [],
    importedAssets: [],
    skippedCount: 0,
  };

  if (!Array.isArray(sourcePaths) || sourcePaths.length === 0) {
    return result;
  }

  const cleanTarget = toPosix(targetFolder).replace(/^\/+|\/+$/g, '');
  const destRootAbs = cleanTarget
    ? ensureInsideVault(vaultPath, cleanTarget)
    : path.resolve(vaultPath);
  await fs.mkdir(destRootAbs, { recursive: true });

  const resolvedVault = path.resolve(vaultPath);
  const reserved = new Set<string>();
  let totalFilesProcessed = 0;

  // Normalize & deduplicate source paths; drop paths nested inside another selected folder
  const normalizedSources = Array.from(
    new Set(
      sourcePaths
        .map((p) => (typeof p === 'string' ? p.trim() : ''))
        .filter(Boolean)
        .map((p) => path.resolve(p))
    )
  ).sort((a, b) => a.length - b.length);

  const topSources: string[] = [];
  for (const candidate of normalizedSources) {
    const coveredByParent = topSources.some(
      (parent) =>
        candidate === parent || candidate.startsWith(`${parent}${path.sep}`)
    );
    if (!coveredByParent) topSources.push(candidate);
  }

  const importStandaloneFile = async (
    srcAbs: string,
    destRelDir: string
  ): Promise<void> => {
    if (totalFilesProcessed >= IMPORT_MAX_FILES) {
      result.skippedCount += 1;
      return;
    }
    const rawName = path.basename(srcAbs).normalize('NFC');
    const lowerName = rawName.toLowerCase();
    if (
      IMPORT_SKIP_NAMES.has(lowerName) ||
      (rawName.startsWith('.') && !IMPORT_PRESERVE_DOTFILES.has(lowerName))
    ) {
      result.skippedCount += 1;
      return;
    }

    const ext = path.extname(rawName).toLowerCase();
    const stem = path.basename(rawName, path.extname(rawName)) || rawName;
    totalFilesProcessed += 1;

    if (IMPORT_MARKDOWN_EXTS.has(ext) || IMPORT_PLAINTEXT_EXTS.has(ext)) {
      const text = await fs.readFile(srcAbs, 'utf8');
      const noteRel = await allocateUniqueVaultRelPath(
        vaultPath,
        destRelDir,
        stem,
        '.md',
        reserved
      );
      await atomicWriteFile(ensureInsideVault(vaultPath, noteRel), text);
      result.importedNotes.push(noteRel);
      return;
    }

    if (ext === '.canvas') {
      const raw = await fs.readFile(srcAbs, 'utf8');
      let output = raw;
      try {
        const parsed = normalizeCanvasData(JSON.parse(raw));
        output = JSON.stringify(parsed, null, 2);
      } catch {
        // Keep raw content if user imports a custom JSON canvas variant
      }
      const canvasRel = await allocateUniqueVaultRelPath(
        vaultPath,
        destRelDir,
        stem,
        '.canvas',
        reserved
      );
      await atomicWriteFile(ensureInsideVault(vaultPath, canvasRel), output);
      result.importedCanvases.push(canvasRel);
      return;
    }

    if (ext === '.base') {
      const raw = await fs.readFile(srcAbs, 'utf8');
      const baseRel = await allocateUniqueVaultRelPath(
        vaultPath,
        destRelDir,
        stem,
        '.base',
        reserved
      );
      await atomicWriteFile(ensureInsideVault(vaultPath, baseRel), raw);
      result.importedBases.push(baseRel);
      return;
    }

    if (ext === '.pdf') {
      const buffer = await fs.readFile(srcAbs);
      const pdfRel = await allocateUniqueVaultRelPath(
        vaultPath,
        destRelDir,
        stem,
        '.pdf',
        reserved
      );
      await atomicWriteFile(ensureInsideVault(vaultPath, pdfRel), buffer);
      result.importedAssets.push(pdfRel);
      return;
    }

    // Any other file (image, video, audio, document, archive, etc.)
    const buffer = await fs.readFile(srcAbs);
    const saved = await saveImportedAssetBuffer(
      vaultPath,
      rawName,
      buffer,
      reserved
    );
    result.importedAssets.push(saved.relativePath);
    const noteRel = await allocateUniqueVaultRelPath(
      vaultPath,
      destRelDir,
      stem,
      '.md',
      reserved
    );
    const mdBody = `${buildAttachmentEmbedMarkdown(saved.relativePath, rawName)}\n`;
    await atomicWriteFile(ensureInsideVault(vaultPath, noteRel), mdBody);
    result.importedNotes.push(noteRel);
  };

  const importFolder = async (
    srcFolderAbs: string,
    destParentRel: string
  ): Promise<void> => {
    // Prevent infinite recursion if user drops the vault itself or an ancestor of the vault/target
    if (
      srcFolderAbs === resolvedVault ||
      resolvedVault.startsWith(`${srcFolderAbs}${path.sep}`) ||
      destRootAbs === srcFolderAbs ||
      destRootAbs.startsWith(`${srcFolderAbs}${path.sep}`)
    ) {
      result.skippedCount += 1;
      return;
    }

    const folderBaseName = path.basename(srcFolderAbs).normalize('NFC') || 'Imported';
    const destFolderRel = await allocateUniqueVaultRelPath(
      vaultPath,
      destParentRel,
      folderBaseName,
      '',
      reserved
    );
    const destFolderAbs = ensureInsideVault(vaultPath, destFolderRel);
    await fs.mkdir(destFolderAbs, { recursive: true });
    result.importedFolders.push(destFolderRel);

    const mdFiles: CollectedImportFile[] = [];
    const canvasFiles: CollectedImportFile[] = [];
    const baseFiles: CollectedImportFile[] = [];
    const legacyBaseConfigs: CollectedImportFile[] = [];
    const otherFiles: CollectedImportFile[] = [];
    const emptySubDirs: string[] = [];

    const collectDir = async (
      absDir: string,
      relInFolder: string,
      depth: number
    ): Promise<boolean> => {
      if (depth > IMPORT_MAX_DEPTH) {
        result.skippedCount += 1;
        return false;
      }
      let entries;
      try {
        entries = await fs.readdir(absDir, { withFileTypes: true });
      } catch {
        result.skippedCount += 1;
        return false;
      }

      let hasAnyContent = false;
      for (const entry of entries) {
        const name = entry.name.normalize('NFC');
        const lower = name.toLowerCase();
        if (IMPORT_SKIP_NAMES.has(lower)) {
          result.skippedCount += 1;
          continue;
        }
        if (name.startsWith('.') && !IMPORT_PRESERVE_DOTFILES.has(lower)) {
          result.skippedCount += 1;
          continue;
        }
        if (entry.isSymbolicLink()) {
          result.skippedCount += 1;
          continue;
        }

        const childAbs = path.join(absDir, entry.name);
        const childRel = relInFolder ? `${relInFolder}/${name}` : name;

        if (entry.isDirectory()) {
          const childHasContent = await collectDir(childAbs, childRel, depth + 1);
          if (!childHasContent && lower !== '_assets') {
            emptySubDirs.push(childRel);
          }
          hasAnyContent = true;
          continue;
        }

        if (!entry.isFile()) continue;
        if (totalFilesProcessed >= IMPORT_MAX_FILES) {
          result.skippedCount += 1;
          continue;
        }
        totalFilesProcessed += 1;
        hasAnyContent = true;

        const fileInfo: CollectedImportFile = {
          absPath: childAbs,
          relInFolder: childRel,
          relDirInFolder: relInFolder,
          name,
        };

        if (IMPORT_PRESERVE_DOTFILES.has(lower)) {
          legacyBaseConfigs.push(fileInfo);
          continue;
        }

        const ext = path.extname(name).toLowerCase();
        if (IMPORT_MARKDOWN_EXTS.has(ext) || IMPORT_PLAINTEXT_EXTS.has(ext)) {
          mdFiles.push(fileInfo);
        } else if (ext === '.canvas') {
          canvasFiles.push(fileInfo);
        } else if (ext === '.base') {
          baseFiles.push(fileInfo);
        } else {
          otherFiles.push(fileInfo);
        }
      }

      return hasAnyContent;
    };

    await collectDir(srcFolderAbs, '', 0);

    // Map non-markdown files for smart Markdown reference resolution & link rewriting
    const otherByRel = new Map<string, CollectedImportFile>();
    const otherByBase = new Map<string, CollectedImportFile[]>();
    for (const f of otherFiles) {
      otherByRel.set(f.relInFolder.toLowerCase(), f);
      const baseKey = f.name.toLowerCase();
      const bucket = otherByBase.get(baseKey);
      if (bucket) bucket.push(f);
      else otherByBase.set(baseKey, [f]);
    }

    const referencedOtherRels = new Set<string>();
    const savedAssetCache = new Map<
      string,
      { relativePath: string; fileName: string }
    >();

    const ensureOtherAssetSaved = async (
      fileInfo: CollectedImportFile
    ): Promise<{ relativePath: string; fileName: string }> => {
      const key = fileInfo.relInFolder.toLowerCase();
      referencedOtherRels.add(key);
      const cached = savedAssetCache.get(key);
      if (cached) return cached;
      const buf = await fs.readFile(fileInfo.absPath);
      const saved = await saveImportedAssetBuffer(
        vaultPath,
        fileInfo.name,
        buf,
        reserved
      );
      savedAssetCache.set(key, saved);
      result.importedAssets.push(saved.relativePath);
      return saved;
    };

    const resolveOtherFileMatch = (
      rawTarget: string,
      mdDirInFolder: string
    ): CollectedImportFile | null => {
      const stripped = rawTarget
        .trim()
        .replace(/^<|>$/g, '')
        .split('#')[0]
        .split('?')[0]
        .trim();
      if (!stripped || isExternalOrHashTarget(stripped)) return null;
      const decoded = safeDecodeUriTarget(stripped).replace(/\\/g, '/');

      // 1. Relative to the markdown file's folder
      const joined = path.posix
        .normalize(mdDirInFolder ? `${mdDirInFolder}/${decoded}` : decoded)
        .replace(/^\/+/, '');
      if (joined && !joined.startsWith('..')) {
        const direct = otherByRel.get(joined.toLowerCase());
        if (direct) return direct;
      }

      // 2. Relative to imported folder root
      const rootNorm = path.posix
        .normalize(decoded.replace(/^\.?\//, ''))
        .replace(/^\/+/, '');
      if (rootNorm && !rootNorm.startsWith('..')) {
        const fromRoot = otherByRel.get(rootNorm.toLowerCase());
        if (fromRoot) return fromRoot;
      }

      // 3. Unique basename match (Vault shortest-path asset embed)
      const baseName = path.posix.basename(decoded).toLowerCase();
      const byBase = otherByBase.get(baseName);
      if (byBase && byBase.length === 1) {
        return byBase[0];
      }

      return null;
    };

    const mapTargetDir = (relDirInFolder: string): string => {
      if (!relDirInFolder) return destFolderRel;
      const safeSegments = relDirInFolder
        .split('/')
        .filter(Boolean)
        .map((seg) => sanitizeFileName(seg).slice(0, 120) || 'Folder');
      return `${destFolderRel}/${safeSegments.join('/')}`;
    };

    // 1. Import Markdown / plain text notes (with smart local asset link rewriting)
    for (const mdFile of mdFiles) {
      let content = await fs.readFile(mdFile.absPath, 'utf8');
      if (otherFiles.length > 0) {
        // Rewrite Vault asset embeds: ![[image.png]] or ![[sub/doc.pdf|alias]]
        const wikiEmbedRe = /!\[\[([^\]|#\r\n]+)(?:#[^\]|\r\n]*)?(?:\|([^\]\r\n]*))?\]\]/g;
        const wikiMatches = Array.from(content.matchAll(wikiEmbedRe));
        if (wikiMatches.length > 0) {
          const replacements = new Map<string, string>();
          for (const m of wikiMatches) {
            const full = m[0];
            if (replacements.has(full)) continue;
            const target = (m[1] || '').trim();
            const match = resolveOtherFileMatch(target, mdFile.relDirInFolder);
            if (!match) continue;
            const saved = await ensureOtherAssetSaved(match);
            replacements.set(
              full,
              buildAttachmentEmbedMarkdown(saved.relativePath, match.name)
            );
          }
          if (replacements.size > 0) {
            content = content.replace(
              wikiEmbedRe,
              (full) => replacements.get(full) ?? full
            );
          }
        }

        // Rewrite Markdown images & links: ![alt](path) and [label](path)
        const mdLinkRe = /(!?\[[^\]]*\]\()([^)\r\n]+)(\))/g;
        const mdMatches = Array.from(content.matchAll(mdLinkRe));
        if (mdMatches.length > 0) {
          const replacements = new Map<string, string>();
          for (const m of mdMatches) {
            const full = m[0];
            if (replacements.has(full)) continue;
            const prefix = m[1];
            const inner = m[2];
            const suffix = m[3];
            // Separate optional title: path "title"
            const titleMatch = inner.match(/^(\S+)(\s+["'].*["'])$/);
            const rawUrl = titleMatch ? titleMatch[1] : inner.trim();
            const titlePart = titleMatch ? titleMatch[2] : '';
            const match = resolveOtherFileMatch(rawUrl, mdFile.relDirInFolder);
            if (!match) continue;
            const saved = await ensureOtherAssetSaved(match);
            replacements.set(
              full,
              `${prefix}${saved.relativePath}${titlePart}${suffix}`
            );
          }
          if (replacements.size > 0) {
            content = content.replace(
              mdLinkRe,
              (full) => replacements.get(full) ?? full
            );
          }
        }
      }

      const stem =
        path.basename(mdFile.name, path.extname(mdFile.name)) || mdFile.name;
      const noteRel = await allocateUniqueVaultRelPath(
        vaultPath,
        mapTargetDir(mdFile.relDirInFolder),
        stem,
        '.md',
        reserved
      );
      await atomicWriteFile(ensureInsideVault(vaultPath, noteRel), content);
      result.importedNotes.push(noteRel);
    }

    // 2. Import Canvas files
    for (const cFile of canvasFiles) {
      const raw = await fs.readFile(cFile.absPath, 'utf8');
      let output = raw;
      try {
        output = JSON.stringify(normalizeCanvasData(JSON.parse(raw)), null, 2);
      } catch {
        // keep raw
      }
      const stem =
        path.basename(cFile.name, path.extname(cFile.name)) || cFile.name;
      const canvasRel = await allocateUniqueVaultRelPath(
        vaultPath,
        mapTargetDir(cFile.relDirInFolder),
        stem,
        '.canvas',
        reserved
      );
      await atomicWriteFile(ensureInsideVault(vaultPath, canvasRel), output);
      result.importedCanvases.push(canvasRel);
    }

    // 3. Import .base files
    for (const bFile of baseFiles) {
      const raw = await fs.readFile(bFile.absPath, 'utf8');
      const stem =
        path.basename(bFile.name, path.extname(bFile.name)) || bFile.name;
      const baseRel = await allocateUniqueVaultRelPath(
        vaultPath,
        mapTargetDir(bFile.relDirInFolder),
        stem,
        '.base',
        reserved
      );
      await atomicWriteFile(ensureInsideVault(vaultPath, baseRel), raw);
      result.importedBases.push(baseRel);
    }

    // 4. Preserve legacy folder-based Base configs (.kalem-base.json etc.)
    for (const cfgFile of legacyBaseConfigs) {
      const raw = await fs.readFile(cfgFile.absPath, 'utf8');
      const targetDir = mapTargetDir(cfgFile.relDirInFolder);
      const cfgRel = `${targetDir}/${cfgFile.name}`;
      await atomicWriteFile(ensureInsideVault(vaultPath, cfgRel), raw);
    }

    // 5. Import unreferenced non-markdown files (skipping raw files inside an imported _assets/ folder)
    for (const otherFile of otherFiles) {
      const key = otherFile.relInFolder.toLowerCase();
      if (referencedOtherRels.has(key)) continue;
      const firstSeg = otherFile.relInFolder.split('/')[0]?.toLowerCase() || '';
      if (firstSeg === '_assets') {
        // Copy orphan asset into vault _assets/ without creating noisy wrapper notes
        const buf = await fs.readFile(otherFile.absPath);
        const saved = await saveImportedAssetBuffer(
          vaultPath,
          otherFile.name,
          buf,
          reserved
        );
        result.importedAssets.push(saved.relativePath);
        continue;
      }
      const buf = await fs.readFile(otherFile.absPath);
      const saved = await saveImportedAssetBuffer(
        vaultPath,
        otherFile.name,
        buf,
        reserved
      );
      result.importedAssets.push(saved.relativePath);
      const stem =
        path.basename(otherFile.name, path.extname(otherFile.name)) ||
        otherFile.name;
      const noteRel = await allocateUniqueVaultRelPath(
        vaultPath,
        mapTargetDir(otherFile.relDirInFolder),
        stem,
        '.md',
        reserved
      );
      const mdBody = `${buildAttachmentEmbedMarkdown(saved.relativePath, otherFile.name)}\n`;
      await atomicWriteFile(ensureInsideVault(vaultPath, noteRel), mdBody);
      result.importedNotes.push(noteRel);
    }

    // 6. Create genuinely empty subdirectories so empty folders are preserved
    for (const emptyRel of emptySubDirs) {
      const targetDir = mapTargetDir(emptyRel);
      await fs.mkdir(ensureInsideVault(vaultPath, targetDir), { recursive: true });
    }
  };

  for (const srcAbs of topSources) {
    let stat;
    try {
      stat = await fs.lstat(srcAbs);
    } catch {
      result.skippedCount += 1;
      continue;
    }

    if (stat.isSymbolicLink()) {
      try {
        stat = await fs.stat(srcAbs);
      } catch {
        result.skippedCount += 1;
        continue;
      }
    }

    if (stat.isDirectory()) {
      await importFolder(srcAbs, cleanTarget);
    } else if (stat.isFile()) {
      await importStandaloneFile(srcAbs, cleanTarget);
    } else {
      result.skippedCount += 1;
    }
  }

  const totalImported =
    result.importedNotes.length +
    result.importedCanvases.length +
    result.importedBases.length +
    result.importedFolders.length +
    result.importedAssets.length;

  if (totalImported > 0) {
    clearVaultCache(vaultPath);
  }

  // Auto-open target when a single standalone file was imported
  if (result.importedFolders.length === 0) {
    const structuredCount =
      result.importedNotes.length +
      result.importedCanvases.length +
      result.importedBases.length;
    if (structuredCount === 1) {
      if (result.importedNotes.length === 1) {
        result.firstOpenedTarget = {
          kind: 'note',
          id: result.importedNotes[0],
        };
      } else if (result.importedCanvases.length === 1) {
        result.firstOpenedTarget = {
          kind: 'canvas',
          id: result.importedCanvases[0],
        };
      } else if (result.importedBases.length === 1) {
        result.firstOpenedTarget = {
          kind: 'base',
          id: result.importedBases[0],
        };
      }
    } else if (
      structuredCount === 0 &&
      result.importedAssets.length === 1 &&
      result.importedAssets[0].toLowerCase().endsWith('.pdf')
    ) {
      result.firstOpenedTarget = {
        kind: 'file',
        id: result.importedAssets[0],
      };
    }
  }

  return result;
}

// ============================================================================
// Vault JSON Canvas 1.0 + Canvas Whiteboard (.canvas) CRUD
// ============================================================================

function normalizeCanvasData(raw: unknown): CanvasData {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<CanvasData>) : {};
  return {
    nodes: Array.isArray(obj.nodes) ? obj.nodes : [],
    edges: Array.isArray(obj.edges) ? obj.edges : [],
    strokes: Array.isArray(obj.strokes) ? obj.strokes : [],
  };
}

export async function readCanvas(
  vaultPath: string,
  canvasId: string
): Promise<CanvasDocument | null> {
  try {
    const absPath = ensureInsideVault(vaultPath, canvasId);
    const [raw, stat] = await Promise.all([
      fs.readFile(absPath, 'utf8'),
      fs.stat(absPath),
    ]);
    const parsed = raw.trim() ? JSON.parse(raw) : {};
    const data = normalizeCanvasData(parsed);
    const parts = canvasId.split('/');
    const fileName = parts[parts.length - 1];
    const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
    const name = fileName.replace(/\.canvas$/i, '');

    return {
      id: canvasId,
      path: canvasId,
      folder,
      name,
      nodeCount: data.nodes.length,
      edgeCount: data.edges.length,
      updatedAt: stat.mtimeMs,
      data,
    };
  } catch {
    return null;
  }
}

export async function writeCanvas(
  vaultPath: string,
  canvasId: string,
  data: CanvasData
): Promise<CanvasDocument> {
  const absPath = ensureInsideVault(vaultPath, canvasId);
  const normalized = normalizeCanvasData(data);
  await atomicWriteFile(absPath, JSON.stringify(normalized, null, 2));
  const doc = await readCanvas(vaultPath, canvasId);
  if (!doc) throw new Error(`Failed to read written canvas: ${canvasId}`);
  return doc;
}

export async function createCanvas(
  vaultPath: string,
  options: { folder?: string; name: string; initialData?: CanvasData },
  locale: ResolvedLocale = detectSystemLocale()
): Promise<CanvasDocument> {
  const cleanFolder = (options.folder || '').replace(/^\/+|\/+$/g, '');
  const safeBase = sanitizeFileName(
    options.name || (locale === 'tr' ? 'Yeni Canvas' : 'New Canvas'),
    locale
  );
  let candidateName = safeBase;
  let counter = 1;

  while (true) {
    const rel = cleanFolder
      ? `${cleanFolder}/${candidateName}.canvas`
      : `${candidateName}.canvas`;
    const abs = ensureInsideVault(vaultPath, rel);
    try {
      await fs.access(abs);
      counter += 1;
      candidateName = `${safeBase} ${counter}`;
    } catch {
      const initial = normalizeCanvasData(
        options.initialData || { nodes: [], edges: [], strokes: [] }
      );
      return writeCanvas(vaultPath, rel, initial);
    }
  }
}

export async function renameCanvas(
  vaultPath: string,
  canvasId: string,
  newName: string
): Promise<CanvasDocument | null> {
  const existing = await readCanvas(vaultPath, canvasId);
  if (!existing) return null;
  const safe = sanitizeFileName(newName);
  const newId = existing.folder ? `${existing.folder}/${safe}.canvas` : `${safe}.canvas`;
  if (newId === canvasId) return existing;
  const oldAbs = ensureInsideVault(vaultPath, canvasId);
  const newAbs = ensureInsideVault(vaultPath, newId);
  await fs.rename(oldAbs, newAbs);
  await moveInkSidecar(vaultPath, `canvas:${canvasId}`, `canvas:${newId}`);
  const oldNoExt = canvasId.replace(/\.canvas$/i, '');
  await propagateNoteRename(vaultPath, newId, [canvasId, oldNoExt], newId, canvasId);
  return readCanvas(vaultPath, newId);
}

export async function moveCanvas(
  vaultPath: string,
  canvasId: string,
  targetFolder: string
): Promise<CanvasDocument | null> {
  const existing = await readCanvas(vaultPath, canvasId);
  if (!existing) return null;

  const cleanTarget = toPosix(targetFolder).replace(/^\/+|\/+$/g, '');
  if (cleanTarget === existing.folder) return existing;

  const oldAbs = ensureInsideVault(vaultPath, canvasId);
  let targetRel = cleanTarget
    ? `${cleanTarget}/${existing.name}.canvas`
    : `${existing.name}.canvas`;
  let counter = 2;
  while (true) {
    try {
      await fs.access(ensureInsideVault(vaultPath, targetRel));
      targetRel = cleanTarget
        ? `${cleanTarget}/${existing.name} ${counter}.canvas`
        : `${existing.name} ${counter}.canvas`;
      counter += 1;
    } catch {
      break;
    }
  }

  const newAbs = ensureInsideVault(vaultPath, targetRel);
  await fs.mkdir(path.dirname(newAbs), { recursive: true });
  await fs.rename(oldAbs, newAbs);
  await moveInkSidecar(vaultPath, `canvas:${canvasId}`, `canvas:${targetRel}`);
  const oldNoExt = canvasId.replace(/\.canvas$/i, '');
  await propagateNoteRename(vaultPath, targetRel, [canvasId, oldNoExt], targetRel, canvasId);
  return readCanvas(vaultPath, targetRel);
}

export async function deleteCanvas(
  vaultPath: string,
  canvasId: string
): Promise<boolean> {
  try {
    const absPath = ensureInsideVault(vaultPath, canvasId);
    await fs.unlink(absPath);
    return true;
  } catch {
    return false;
  }
}

// ============================================================================
// Document Ink Sidecar Storage (.kalem/ink/<hash>.json, legacy .terracota/ink)
// Keeps Markdown files clean & Vault-compatible while persisting freehand
// annotations for Notes, Bases, and Graph views.
// ============================================================================

function getInkHash(docKey: string): string {
  return crypto.createHash('sha256').update(docKey).digest('hex').slice(0, 32);
}

export function getInkSidecarRelPath(docKey: string): string {
  return `.kalem/ink/${getInkHash(docKey)}.json`;
}

function getLegacyInkSidecarRelPath(docKey: string): string {
  return `.terracota/ink/${getInkHash(docKey)}.json`;
}

function normalizeInkStrokes(raw: unknown): CanvasStroke[] {
  if (!Array.isArray(raw)) return [];
  const out: CanvasStroke[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const st = item as Partial<CanvasStroke>;
    if (typeof st.id !== 'string' || typeof st.color !== 'string') continue;
    if (!Array.isArray(st.points) || st.points.length === 0) continue;
    out.push({
      id: st.id,
      color: st.color,
      width: typeof st.width === 'number' && Number.isFinite(st.width) ? st.width : 2.5,
      points: st.points,
      ...(st.tool === 'highlighter' || st.tool === 'pen' ? { tool: st.tool } : {}),
      ...(typeof st.opacity === 'number' ? { opacity: st.opacity } : {}),
      ...(Array.isArray(st.pressures) ? { pressures: st.pressures } : {}),
    });
  }
  return out;
}

export async function readInk(
  vaultPath: string,
  docKey: string
): Promise<InkDocument | null> {
  if (!docKey.trim()) return null;
  for (const rel of [getInkSidecarRelPath(docKey), getLegacyInkSidecarRelPath(docKey)]) {
    try {
      const abs = ensureInsideVault(vaultPath, rel);
      const raw = await fs.readFile(abs, 'utf8');
      const parsed = JSON.parse(raw) as Partial<InkDocument>;
      const strokes = normalizeInkStrokes(parsed.strokes);
      return {
        version: 1,
        docKey,
        strokes,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
    } catch {
      // try next path
    }
  }
  return null;
}

export async function writeInk(
  vaultPath: string,
  docKey: string,
  strokes: CanvasStroke[]
): Promise<InkDocument> {
  const clean = normalizeInkStrokes(strokes);
  const rel = getInkSidecarRelPath(docKey);
  const abs = ensureInsideVault(vaultPath, rel);
  const legacyAbs = ensureInsideVault(vaultPath, getLegacyInkSidecarRelPath(docKey));
  const updatedAt = Date.now();

  if (clean.length === 0) {
    for (const target of [abs, legacyAbs]) {
      try {
        await fs.unlink(target);
      } catch {
        // already absent
      }
    }
    return { version: 1, docKey, strokes: [], updatedAt };
  }

  const doc: InkDocument = {
    version: 1,
    docKey,
    strokes: clean,
    updatedAt,
  };
  await atomicWriteFile(abs, JSON.stringify(doc));
  try {
    await fs.unlink(legacyAbs);
  } catch {
    // legacy file absent
  }
  return doc;
}

// ============================================================================
// Action Buttons Vault JSON Storage (.kalem/buttons.json)
// ============================================================================

export const ACTION_BUTTONS_REL_PATH = '.kalem/buttons.json';
export const UNRESOLVED_BASE_RECORDS_REL_PATH = '.kalem/base-records.json';

async function mutateAllBaseFiles(
  vaultPath: string,
  mutator: (base: BaseConfig) => { base: BaseConfig; changed: boolean }
): Promise<void> {
  async function walkBases(relDir: string): Promise<void> {
    const absDir = relDir ? ensureInsideVault(vaultPath, relDir) : vaultPath;
    let entries;
    try {
      entries = await fs.readdir(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (
        entry.name.startsWith('.') ||
        (entry.isDirectory() && entry.name.startsWith('_')) ||
        entry.name === 'node_modules'
      ) {
        continue;
      }
      const relPosix = relDir
        ? `${relDir}/${entry.name.normalize('NFC')}`
        : entry.name.normalize('NFC');
      if (entry.isDirectory()) {
        await walkBases(relPosix);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.base')) {
        try {
          const absFile = ensureInsideVault(vaultPath, relPosix);
          const raw = await fs.readFile(absFile, 'utf8');
          const parsed = parseBaseFileContent(raw);
          const normalized = normalizeBaseConfig(
            parsed,
            relPosix,
            parsed.name || path.posix.basename(relPosix, '.base'),
            [],
            { filePath: relPosix }
          );
          const { base: nextBase, changed } = mutator(normalized);
          if (changed) {
            await atomicWriteFile(absFile, serializeBaseFileContent(nextBase));
          }
        } catch {
          // ignore malformed .base files
        }
      }
    }
  }
  await walkBases('');
}

async function pruneRecordIdFromAllBases(
  vaultPath: string,
  deletedId: string
): Promise<void> {
  await mutateAllBaseFiles(vaultPath, (base) => {
    let changed = false;
    const nextViews = base.views.map((v) => {
      let vChanged = false;
      let nextV = v;
      if (v.boardCardOrder) {
        const nextOrder: Record<string, string[]> = {};
        for (const [k, ids] of Object.entries(v.boardCardOrder)) {
          if (!Array.isArray(ids)) continue;
          const filtered = ids.filter((id) => id !== deletedId);
          if (filtered.length !== ids.length) vChanged = true;
          if (filtered.length > 0) nextOrder[k] = filtered;
        }
        if (vChanged) {
          nextV = {
            ...nextV,
            boardCardOrder: Object.keys(nextOrder).length > 0 ? nextOrder : undefined,
          };
        }
      }
      if (Array.isArray(v.tableRowOrder) && v.tableRowOrder.includes(deletedId)) {
        vChanged = true;
        const filteredRows = v.tableRowOrder.filter((id) => id !== deletedId);
        nextV = {
          ...nextV,
          tableRowOrder: filteredRows.length > 0 ? filteredRows : undefined,
        };
      }
      if (vChanged) changed = true;
      return nextV;
    });
    return changed ? { base: { ...base, views: nextViews }, changed: true } : { base, changed: false };
  });
}

export async function readUnresolvedBaseRecordsFile(
  vaultPath: string
): Promise<UnresolvedBaseRecord[]> {
  try {
    const abs = ensureInsideVault(vaultPath, UNRESOLVED_BASE_RECORDS_REL_PATH);
    const raw = await fs.readFile(abs, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { records?: unknown[] }).records)
        ? (parsed as { records: unknown[] }).records
        : [];
    return list.filter(
      (r): r is UnresolvedBaseRecord =>
        Boolean(r && typeof r === 'object' && typeof (r as UnresolvedBaseRecord).id === 'string')
    );
  } catch {
    return [];
  }
}

export async function writeUnresolvedBaseRecordsFile(
  vaultPath: string,
  records: UnresolvedBaseRecord[]
): Promise<boolean> {
  const abs = ensureInsideVault(vaultPath, UNRESOLVED_BASE_RECORDS_REL_PATH);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  const payload = {
    version: 1,
    updatedAt: Date.now(),
    records,
  };
  await atomicWriteFile(abs, `${JSON.stringify(payload, null, 2)}\n`);
  return true;
}

async function readAllBaseFileConfigs(vaultPath: string): Promise<BaseConfig[]> {
  const result: BaseConfig[] = [];
  await mutateAllBaseFiles(vaultPath, (base) => {
    result.push(base);
    return { base, changed: false };
  });
  return result;
}

function applyUnresolvedRecordPatch(
  prev: UnresolvedBaseRecord,
  patch: {
    title?: string;
    folder?: string;
    icon?: string;
    cover?: string;
    frontmatter?: NoteFrontmatter;
    mergeFrontmatter?: boolean;
  }
): UnresolvedBaseRecord {
  const nextFm: NoteFrontmatter = patch.frontmatter
    ? patch.mergeFrontmatter
      ? { ...prev.frontmatter, ...patch.frontmatter }
      : { ...patch.frontmatter }
    : { ...prev.frontmatter };
  for (const [k, v] of Object.entries(nextFm)) {
    if (v === null || v === undefined) {
      delete nextFm[k];
    }
  }
  const nextTitle =
    (patch.title !== undefined ? patch.title.trim() : undefined) ||
    (typeof nextFm.title === 'string' ? nextFm.title.trim() : '') ||
    prev.title ||
    'New Page';
  nextFm.title = nextTitle;
  const nextIcon =
    patch.icon !== undefined
      ? patch.icon || undefined
      : typeof nextFm.icon === 'string'
        ? nextFm.icon
        : prev.icon;
  const nextCover =
    patch.cover !== undefined
      ? patch.cover || undefined
      : typeof nextFm.cover === 'string'
        ? nextFm.cover
        : prev.cover;
  return {
    ...prev,
    folder:
      patch.folder !== undefined
        ? toPosix(patch.folder).replace(/^\/+|\/+$/g, '')
        : prev.folder,
    name: nextTitle,
    title: nextTitle,
    ...(nextIcon ? { icon: nextIcon } : { icon: undefined }),
    ...(nextCover ? { cover: nextCover } : { cover: undefined }),
    frontmatter: nextFm,
    updatedAt: Date.now(),
  };
}

export async function createUnresolvedBaseRecord(
  vaultPath: string,
  payload: {
    folder: string;
    title: string;
    frontmatter?: NoteFrontmatter;
    baseId?: string;
    icon?: string;
    cover?: string;
  }
): Promise<NoteSummary> {
  const now = Date.now();
  const cleanTitle = (payload.title || 'New Page').trim() || 'New Page';
  const fm: NoteFrontmatter = {
    ...(payload.frontmatter || {}),
    title: cleanTitle,
  };
  const icon = payload.icon || (typeof fm.icon === 'string' ? fm.icon : undefined);
  const cover = payload.cover || (typeof fm.cover === 'string' ? fm.cover : undefined);
  const cleanFolder = toPosix(payload.folder || '').replace(/^\/+|\/+$/g, '');

  const allBases = await readAllBaseFileConfigs(vaultPath);
  const targetBase = findMatchingBaseForUnresolvedRecord(allBases, cleanFolder, payload.baseId);
  const resolvedBaseId = targetBase?.id || payload.baseId;

  const rec: UnresolvedBaseRecord = {
    id: `${UNRESOLVED_BASE_RECORD_PREFIX}${crypto.randomUUID()}`,
    ...(resolvedBaseId ? { baseId: resolvedBaseId } : {}),
    folder: cleanFolder,
    name: cleanTitle,
    title: cleanTitle,
    ...(icon ? { icon } : {}),
    ...(cover ? { cover } : {}),
    frontmatter: fm,
    createdAt: now,
    updatedAt: now,
  };

  if (targetBase && targetBase.filePath) {
    const absBase = ensureInsideVault(vaultPath, targetBase.filePath);
    const nextList = [...(targetBase.unresolvedRecords || []), rec];
    await atomicWriteFile(
      absBase,
      serializeBaseFileContent({ ...targetBase, unresolvedRecords: nextList })
    );
    return unresolvedRecordToNoteSummary(rec);
  }

  const records = await readUnresolvedBaseRecordsFile(vaultPath);
  records.push(rec);
  await writeUnresolvedBaseRecordsFile(vaultPath, records);
  return unresolvedRecordToNoteSummary(rec);
}

export async function updateUnresolvedBaseRecord(
  vaultPath: string,
  recordId: string,
  patch: {
    title?: string;
    folder?: string;
    icon?: string;
    cover?: string;
    frontmatter?: NoteFrontmatter;
    mergeFrontmatter?: boolean;
  }
): Promise<NoteSummary | null> {
  let updatedInBase: UnresolvedBaseRecord | null = null;
  await mutateAllBaseFiles(vaultPath, (base) => {
    if (updatedInBase || !Array.isArray(base.unresolvedRecords)) {
      return { base, changed: false };
    }
    const idx = base.unresolvedRecords.findIndex((r) => r.id === recordId);
    if (idx === -1) return { base, changed: false };
    const updated = applyUnresolvedRecordPatch(base.unresolvedRecords[idx], patch);
    updatedInBase = updated;
    const nextList = [...base.unresolvedRecords];
    nextList[idx] = updated;
    return { base: { ...base, unresolvedRecords: nextList }, changed: true };
  });
  if (updatedInBase) {
    return unresolvedRecordToNoteSummary(updatedInBase);
  }

  const records = await readUnresolvedBaseRecordsFile(vaultPath);
  const idx = records.findIndex((r) => r.id === recordId);
  if (idx === -1) return null;
  const updated = applyUnresolvedRecordPatch(records[idx], patch);
  records[idx] = updated;
  await writeUnresolvedBaseRecordsFile(vaultPath, records);
  return unresolvedRecordToNoteSummary(updated);
}

export async function deleteUnresolvedBaseRecord(
  vaultPath: string,
  recordId: string
): Promise<boolean> {
  let deletedFromBase = false;
  await mutateAllBaseFiles(vaultPath, (base) => {
    if (!Array.isArray(base.unresolvedRecords)) return { base, changed: false };
    const nextList = base.unresolvedRecords.filter((r) => r.id !== recordId);
    if (nextList.length === base.unresolvedRecords.length) return { base, changed: false };
    deletedFromBase = true;
    return {
      base: {
        ...base,
        unresolvedRecords: nextList.length > 0 ? nextList : undefined,
      },
      changed: true,
    };
  });
  if (deletedFromBase) {
    await pruneRecordIdFromAllBases(vaultPath, recordId);
    return true;
  }

  const records = await readUnresolvedBaseRecordsFile(vaultPath);
  const next = records.filter((r) => r.id !== recordId);
  if (next.length === records.length) return false;
  await writeUnresolvedBaseRecordsFile(vaultPath, next);
  await pruneRecordIdFromAllBases(vaultPath, recordId);
  return true;
}

export async function materializeBaseRecord(
  vaultPath: string,
  recordId: string
): Promise<NoteDocument | null> {
  let rec: UnresolvedBaseRecord | null = null;
  await mutateAllBaseFiles(vaultPath, (base) => {
    if (rec || !Array.isArray(base.unresolvedRecords)) return { base, changed: false };
    const idx = base.unresolvedRecords.findIndex((r) => r.id === recordId);
    if (idx === -1) return { base, changed: false };
    rec = base.unresolvedRecords[idx];
    const nextList = base.unresolvedRecords.filter((r) => r.id !== recordId);
    return {
      base: {
        ...base,
        unresolvedRecords: nextList.length > 0 ? nextList : undefined,
      },
      changed: true,
    };
  });

  if (rec) {
    const found: UnresolvedBaseRecord = rec;
    const fm: NoteFrontmatter = {
      ...(found.frontmatter || {}),
      title: found.title || found.name || 'New Page',
      ...(found.icon ? { icon: found.icon } : {}),
      ...(found.cover ? { cover: found.cover } : {}),
    };
    const created = await createNote(vaultPath, {
      folder: found.folder,
      title: found.title || found.name || 'New Page',
      frontmatter: fm,
      content: '',
    });
    await mutateAllBaseFiles(vaultPath, (base) => remapRecordIdInBase(base, recordId, created.id));
    return created;
  }

  const records = await readUnresolvedBaseRecordsFile(vaultPath);
  const idx = records.findIndex((r) => r.id === recordId);
  if (idx === -1) return null;
  const legacyRec = records[idx];
  const fm: NoteFrontmatter = {
    ...(legacyRec.frontmatter || {}),
    title: legacyRec.title || legacyRec.name || 'New Page',
    ...(legacyRec.icon ? { icon: legacyRec.icon } : {}),
    ...(legacyRec.cover ? { cover: legacyRec.cover } : {}),
  };
  const created = await createNote(vaultPath, {
    folder: legacyRec.folder,
    title: legacyRec.title || legacyRec.name || 'New Page',
    frontmatter: fm,
    content: '',
  });
  records.splice(idx, 1);
  await writeUnresolvedBaseRecordsFile(vaultPath, records);
  await mutateAllBaseFiles(vaultPath, (base) => remapRecordIdInBase(base, recordId, created.id));
  return created;
}

export async function readActionButtonsFile(
  vaultPath: string
): Promise<unknown[]> {
  try {
    const abs = ensureInsideVault(vaultPath, ACTION_BUTTONS_REL_PATH);
    const raw = await fs.readFile(abs, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) return parsed;
    if (
      parsed &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as { buttons?: unknown[] }).buttons)
    ) {
      return (parsed as { buttons: unknown[] }).buttons;
    }
    return [];
  } catch {
    return [];
  }
}

export async function writeActionButtonsFile(
  vaultPath: string,
  buttons: unknown[]
): Promise<boolean> {
  const abs = ensureInsideVault(vaultPath, ACTION_BUTTONS_REL_PATH);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  const payload = {
    version: 1,
    updatedAt: Date.now(),
    buttons: Array.isArray(buttons) ? buttons : [],
  };
  await atomicWriteFile(abs, `${JSON.stringify(payload, null, 2)}\n`);
  return true;
}

export async function moveInkSidecar(
  vaultPath: string,
  oldDocKey: string,
  newDocKey: string
): Promise<void> {
  if (oldDocKey === newDocKey) return;
  try {
    const existing = await readInk(vaultPath, oldDocKey);
    if (!existing || existing.strokes.length === 0) return;
    await writeInk(vaultPath, newDocKey, existing.strokes);
    await deleteInkSidecar(vaultPath, oldDocKey);
  } catch {
    // non-fatal
  }
}

export async function deleteInkSidecar(
  vaultPath: string,
  docKey: string
): Promise<void> {
  for (const rel of [getInkSidecarRelPath(docKey), getLegacyInkSidecarRelPath(docKey)]) {
    try {
      const abs = ensureInsideVault(vaultPath, rel);
      await fs.unlink(abs);
    } catch {
      // non-fatal
    }
  }
}

// ============================================================================
// Team Config (.kalem/team.json) & Per-Vault Member Store (.kalem/members.json)
// ============================================================================

const TEAM_CONFIG_REL_PATH = '.kalem/team.json';
const MEMBERS_FILE_REL_PATH = '.kalem/members.json';
const MEMBER_COLOR_PALETTE = [
  'terracotta',
  'sage',
  'ochre',
  'blue',
  'plum',
  'rose',
  'slate',
];
const VALID_PERMISSIONS = new Set<MemberPermissionRole>([
  'owner',
  'admin',
  'editor',
  'viewer',
]);
const VALID_STATUSES = new Set<MemberStatus>([
  'active',
  'invited',
  'pending',
  'archived',
]);

function normalizePermission(raw: unknown, fallback: MemberPermissionRole = 'editor'): MemberPermissionRole {
  if (typeof raw === 'string' && VALID_PERMISSIONS.has(raw as MemberPermissionRole)) {
    return raw as MemberPermissionRole;
  }
  return fallback;
}

function normalizeStatus(raw: unknown, fallback: MemberStatus = 'active'): MemberStatus {
  if (typeof raw === 'string' && VALID_STATUSES.has(raw as MemberStatus)) {
    return raw as MemberStatus;
  }
  return fallback;
}

function normalizeMemberEntry(raw: unknown, index: number): MemberProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<MemberProfile>;
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) return null;
  const handle =
    slugifyHandle(typeof obj.handle === 'string' && obj.handle.trim() ? obj.handle : name) ||
    `member${index + 1}`;
  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim()
      : `mem_${crypto.randomBytes(6).toString('hex')}`;
  return {
    id,
    userId: typeof obj.userId === 'string' && obj.userId.trim() ? obj.userId.trim() : undefined,
    handle,
    name,
    permission: normalizePermission(obj.permission, index === 0 ? 'owner' : 'editor'),
    role: typeof obj.role === 'string' && obj.role.trim() ? obj.role.trim() : undefined,
    email: typeof obj.email === 'string' && obj.email.trim() ? obj.email.trim() : undefined,
    color:
      typeof obj.color === 'string' && obj.color.trim()
        ? obj.color.trim()
        : MEMBER_COLOR_PALETTE[index % MEMBER_COLOR_PALETTE.length],
    avatar: typeof obj.avatar === 'string' && obj.avatar.trim() ? obj.avatar.trim() : undefined,
    icon: typeof obj.icon === 'string' && obj.icon.trim() ? obj.icon.trim() : undefined,
    status: normalizeStatus(obj.status, 'active'),
    joinedAt:
      typeof obj.joinedAt === 'number' && Number.isFinite(obj.joinedAt)
        ? obj.joinedAt
        : Date.now(),
    inviteToken:
      typeof obj.inviteToken === 'string' && obj.inviteToken.trim()
        ? obj.inviteToken.trim()
        : undefined,
    invitedBy:
      typeof obj.invitedBy === 'string' && obj.invitedBy.trim()
        ? obj.invitedBy.trim()
        : undefined,
    invitedAt:
      typeof obj.invitedAt === 'number' && Number.isFinite(obj.invitedAt)
        ? obj.invitedAt
        : undefined,
    noteId: typeof obj.noteId === 'string' && obj.noteId.trim() ? obj.noteId.trim() : undefined,
    customFields:
      obj.customFields &&
      typeof obj.customFields === 'object' &&
      !Array.isArray(obj.customFields)
        ? { ...obj.customFields }
        : undefined,
  };
}

function extractLegacyNoteMembers(
  notes: NoteSummary[],
  configuredFolder?: string
): MemberProfile[] {
  const configuredLower = configuredFolder
    ? toPosix(configuredFolder).replace(/^\/+|\/+$/g, '').toLowerCase()
    : '';
  const members: MemberProfile[] = [];
  const usedHandles = new Set<string>();

  for (const note of notes) {
    const folderLower = note.folder.toLowerCase();
    const isMember =
      String(note.frontmatter.type || '').toLowerCase() === 'member' ||
      folderLower === 'members' ||
      folderLower === 'üyeler' ||
      folderLower === 'ekip' ||
      (configuredLower !== '' && folderLower === configuredLower);
    if (!isMember) continue;

    const baseHandle =
      slugifyHandle(String(note.frontmatter.handle || note.name || note.title)) || 'member';
    let handle = baseHandle;
    let n = 2;
    while (usedHandles.has(handle)) {
      handle = `${baseHandle}${n}`;
      n += 1;
    }
    usedHandles.add(handle);

    members.push({
      id: `mem_${crypto.createHash('sha1').update(note.id).digest('hex').slice(0, 12)}`,
      handle,
      name: note.title,
      permission: normalizePermission(
        note.frontmatter.permission,
        members.length === 0 ? 'owner' : 'editor'
      ),
      role:
        typeof note.frontmatter.role === 'string' && note.frontmatter.role.trim()
          ? note.frontmatter.role.trim()
          : undefined,
      email:
        typeof note.frontmatter.email === 'string' && note.frontmatter.email.trim()
          ? note.frontmatter.email.trim()
          : undefined,
      color:
        typeof note.frontmatter.color === 'string' && note.frontmatter.color.trim()
          ? note.frontmatter.color.trim()
          : MEMBER_COLOR_PALETTE[members.length % MEMBER_COLOR_PALETTE.length],
      avatar:
        typeof note.frontmatter.avatar === 'string' && note.frontmatter.avatar.trim()
          ? note.frontmatter.avatar.trim()
          : undefined,
      icon: note.icon,
      status: normalizeStatus(note.frontmatter.status, 'active'),
      joinedAt: note.createdAt || Date.now(),
      noteId: note.id,
    });
  }
  return members;
}

export async function readMembersFile(
  vaultPath: string
): Promise<{ exists: boolean; file: MembersFile }> {
  try {
    const abs = ensureInsideVault(vaultPath, MEMBERS_FILE_REL_PATH);
    const raw = await fs.readFile(abs, 'utf8');
    const parsed = JSON.parse(raw) as Partial<MembersFile>;
    const rawList = Array.isArray(parsed.members) ? parsed.members : [];
    const normalized: MemberProfile[] = [];
    for (let i = 0; i < rawList.length; i++) {
      const m = normalizeMemberEntry(rawList[i], i);
      if (m) normalized.push(m);
    }
    return {
      exists: true,
      file: {
        version: 1,
        members: normalized,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      },
    };
  } catch {
    return {
      exists: false,
      file: {
        version: 1,
        members: [],
        updatedAt: 0,
      },
    };
  }
}

export async function writeMembersFile(
  vaultPath: string,
  members: MemberProfile[]
): Promise<MembersFile> {
  const file: MembersFile = {
    version: 1,
    members,
    updatedAt: Date.now(),
  };
  const abs = ensureInsideVault(vaultPath, MEMBERS_FILE_REL_PATH);
  await atomicWriteFile(abs, JSON.stringify(file, null, 2));
  return file;
}

async function loadMembersForMutation(vaultPath: string): Promise<MemberProfile[]> {
  const store = await readMembersFile(vaultPath);
  if (store.exists) return [...store.file.members];
  // If migrating on first mutation from a vault with legacy member .md notes, carry them over cleanly
  const index = await scanVault(vaultPath);
  return [...index.members];
}

function assertNotRemovingLastActiveOwner(
  members: MemberProfile[],
  targetId: string,
  nextPermission?: MemberPermissionRole,
  nextStatus?: MemberStatus,
  deleting = false
): void {
  const current = members.find((m) => m.id === targetId);
  if (!current) return;
  const wasActiveOwner = current.permission === 'owner' && current.status !== 'archived';
  if (!wasActiveOwner) return;

  const willStayActiveOwner =
    !deleting &&
    (nextPermission ?? current.permission) === 'owner' &&
    (nextStatus ?? current.status) !== 'archived';
  if (willStayActiveOwner) return;

  const otherActiveMembers = members.filter(
    (m) => m.id !== targetId && m.status !== 'archived'
  );
  if (otherActiveMembers.length === 0) return;

  const hasOtherActiveOwner = otherActiveMembers.some((m) => m.permission === 'owner');
  if (!hasOtherActiveOwner) {
    throw new Error('At least one active owner is required.');
  }
}

export function getDefaultTeamConfig(
  locale: ResolvedLocale = detectSystemLocale()
): TeamConfig {
  return {
    version: 1,
    enabled: false,
    teamName: '',
    membersFolder: locale === 'en' ? 'Members' : 'Üyeler',
    autoAuthorMetadata: true,
    updatedAt: 0,
  };
}

export async function readTeamConfig(
  vaultPath: string,
  locale: ResolvedLocale = detectSystemLocale()
): Promise<TeamConfig> {
  const defaults = getDefaultTeamConfig(locale);
  try {
    const abs = ensureInsideVault(vaultPath, TEAM_CONFIG_REL_PATH);
    const raw = await fs.readFile(abs, 'utf8');
    const parsed = JSON.parse(raw) as Partial<TeamConfig>;
    return {
      version: 1,
      enabled: Boolean(parsed.enabled),
      teamName: typeof parsed.teamName === 'string' ? parsed.teamName : '',
      membersFolder:
        typeof parsed.membersFolder === 'string' && parsed.membersFolder.trim()
          ? toPosix(parsed.membersFolder).replace(/^\/+|\/+$/g, '')
          : defaults.membersFolder,
      autoAuthorMetadata:
        typeof parsed.autoAuthorMetadata === 'boolean'
          ? parsed.autoAuthorMetadata
          : true,
      spaceId:
        typeof parsed.spaceId === 'string' && parsed.spaceId.trim()
          ? parsed.spaceId.trim()
          : undefined,
      homeserverUrl:
        typeof parsed.homeserverUrl === 'string' && parsed.homeserverUrl.trim()
          ? parsed.homeserverUrl.trim()
          : undefined,
      joinPolicy:
        parsed.joinPolicy === 'invite_only' || parsed.joinPolicy === 'request_approval'
          ? parsed.joinPolicy
          : undefined,
      customRoles: Array.isArray(parsed.customRoles)
        ? parsed.customRoles
        : undefined,
      closedAt:
        typeof parsed.closedAt === 'number' ? parsed.closedAt : null,
      lastSyncedRev:
        typeof parsed.lastSyncedRev === 'number' ? parsed.lastSyncedRev : undefined,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : undefined,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return defaults;
  }
}

export async function writeTeamConfig(
  vaultPath: string,
  patch: Partial<TeamConfig>,
  locale: ResolvedLocale = detectSystemLocale()
): Promise<TeamConfig> {
  const current = await readTeamConfig(vaultPath, locale);
  const nextMembersFolder =
    typeof patch.membersFolder === 'string' && patch.membersFolder.trim()
      ? toPosix(patch.membersFolder)
          .split('/')
          .map((seg) => sanitizeFileName(seg))
          .filter(Boolean)
          .join('/')
      : current.membersFolder;

  const next: TeamConfig = {
    version: 1,
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
    teamName:
      typeof patch.teamName === 'string' ? patch.teamName.trim() : current.teamName,
    membersFolder: nextMembersFolder || current.membersFolder,
    autoAuthorMetadata:
      typeof patch.autoAuthorMetadata === 'boolean'
        ? patch.autoAuthorMetadata
        : current.autoAuthorMetadata,
    spaceId:
      patch.spaceId !== undefined
        ? patch.spaceId?.trim() || undefined
        : current.spaceId,
    homeserverUrl:
      patch.homeserverUrl !== undefined
        ? patch.homeserverUrl?.trim() || undefined
        : current.homeserverUrl,
    joinPolicy: patch.joinPolicy !== undefined ? patch.joinPolicy : current.joinPolicy,
    customRoles:
      patch.customRoles !== undefined ? patch.customRoles : current.customRoles,
    closedAt: patch.closedAt !== undefined ? patch.closedAt : current.closedAt,
    lastSyncedRev:
      patch.lastSyncedRev !== undefined ? patch.lastSyncedRev : current.lastSyncedRev,
    lastSyncedAt:
      patch.lastSyncedAt !== undefined ? patch.lastSyncedAt : current.lastSyncedAt,
    updatedAt: Date.now(),
  };

  const abs = ensureInsideVault(vaultPath, TEAM_CONFIG_REL_PATH);
  await atomicWriteFile(abs, JSON.stringify(next, null, 2));

  // Ensure .kalem/members.json and .kalem/members.base exist when a Vault is enabled as a Team Vault
  if (next.enabled) {
    const existingStore = await readMembersFile(vaultPath);
    if (!existingStore.exists) {
      await writeMembersFile(vaultPath, []);
    }
    const membersBaseAbs = ensureInsideVault(vaultPath, MEMBERS_BASE_ID);
    try {
      await fs.access(membersBaseAbs);
    } catch {
      const defaultBase = createDefaultMembersBaseConfig(locale, next.teamName);
      await writeMembersBase(vaultPath, defaultBase, locale);
    }
  }

  return next;
}

export async function readMembersBase(
  vaultPath: string,
  locale: ResolvedLocale = detectSystemLocale(),
  teamName?: string
): Promise<BaseConfig> {
  const defaults = createDefaultMembersBaseConfig(locale, teamName);
  try {
    const abs = ensureInsideVault(vaultPath, MEMBERS_BASE_ID);
    const raw = await fs.readFile(abs, 'utf8');
    const parsed = parseBaseFileContent(raw);
    const normalized = normalizeBaseConfig(
      parsed,
      MEMBERS_BASE_ID,
      defaults.name,
      defaults.properties,
      {
        filePath: MEMBERS_BASE_ID,
        defaultSourceFolder: MEMBERS_BASE_SOURCE_FOLDER,
        locale,
      }
    );
    return ensureMembersBaseSystemDefaults(
      {
        ...normalized,
        id: MEMBERS_BASE_ID,
        filePath: MEMBERS_BASE_ID,
        sourceFolder: MEMBERS_BASE_SOURCE_FOLDER,
        systemKind: 'members',
      },
      locale,
      teamName
    );
  } catch {
    return defaults;
  }
}

export async function writeMembersBase(
  vaultPath: string,
  config: BaseConfig,
  locale: ResolvedLocale = detectSystemLocale()
): Promise<BaseConfig> {
  const defaults = createDefaultMembersBaseConfig(locale);
  const normalized = normalizeBaseConfig(
    {
      ...config,
      id: MEMBERS_BASE_ID,
      filePath: MEMBERS_BASE_ID,
      sourceFolder: MEMBERS_BASE_SOURCE_FOLDER,
      systemKind: 'members',
    },
    MEMBERS_BASE_ID,
    config.name || defaults.name,
    defaults.properties,
    {
      filePath: MEMBERS_BASE_ID,
      defaultSourceFolder: MEMBERS_BASE_SOURCE_FOLDER,
      locale,
    }
  );
  const persisted: BaseConfig = {
    ...normalized,
    id: MEMBERS_BASE_ID,
    filePath: MEMBERS_BASE_ID,
    sourceFolder: MEMBERS_BASE_SOURCE_FOLDER,
    systemKind: 'members',
  };
  const abs = ensureInsideVault(vaultPath, MEMBERS_BASE_ID);
  const yaml = serializeBaseFileContent(persisted);
  await atomicWriteFile(abs, yaml);
  return persisted;
}

export async function listMembers(vaultPath: string): Promise<MemberProfile[]> {
  const store = await readMembersFile(vaultPath);
  if (store.exists) return store.file.members;
  const index = await scanVault(vaultPath);
  return index.members;
}

export async function createMember(
  vaultPath: string,
  payload: CreateMemberPayload,
  _locale: ResolvedLocale = detectSystemLocale()
): Promise<MemberProfile> {
  const cleanName = payload.name.trim();
  if (!cleanName) {
    throw new Error('Member name is required.');
  }

  const members = await loadMembersForMutation(vaultPath);
  const existingHandles = new Set(members.map((m) => m.handle.toLowerCase()));
  const baseHandle = slugifyHandle(payload.handle?.trim() || cleanName) || 'member';
  let handle = baseHandle;
  let suffix = 2;
  while (existingHandles.has(handle)) {
    handle = `${baseHandle}${suffix}`;
    suffix += 1;
  }

  const hasActiveOwner = members.some(
    (m) => m.permission === 'owner' && m.status !== 'archived'
  );
  const permission: MemberPermissionRole = payload.permission
    ? normalizePermission(payload.permission)
    : hasActiveOwner
      ? 'editor'
      : 'owner';

  const status: MemberStatus = payload.status
    ? normalizeStatus(payload.status)
    : 'active';

  const color =
    payload.color?.trim() ||
    MEMBER_COLOR_PALETTE[members.length % MEMBER_COLOR_PALETTE.length];

  const created: MemberProfile = {
    id: `mem_${crypto.randomBytes(6).toString('hex')}`,
    userId: payload.userId?.trim() || undefined,
    handle,
    name: cleanName,
    permission,
    customRoleId: payload.customRoleId?.trim() || undefined,
    permissionOverrides:
      payload.permissionOverrides &&
      Object.keys(payload.permissionOverrides).length > 0
        ? { ...payload.permissionOverrides }
        : undefined,
    role: payload.role?.trim() || undefined,
    email: payload.email?.trim() || undefined,
    color,
    avatar: payload.avatar?.trim() || undefined,
    status,
    joinedAt: Date.now(),
    noteId: payload.noteId?.trim() || undefined,
    customFields: payload.customFields ? { ...payload.customFields } : undefined,
  };

  members.push(created);
  await writeMembersFile(vaultPath, members);
  return created;
}

export async function updateMember(
  vaultPath: string,
  payload: UpdateMemberPayload
): Promise<MemberProfile | null> {
  const members = await loadMembersForMutation(vaultPath);
  const idx = members.findIndex((m) => m.id === payload.id);
  if (idx === -1) return null;

  const existing = members[idx];
  const nextPermission =
    payload.permission !== undefined
      ? normalizePermission(payload.permission, existing.permission)
      : existing.permission;
  const nextStatus =
    payload.status !== undefined
      ? normalizeStatus(payload.status, existing.status)
      : existing.status;

  assertNotRemovingLastActiveOwner(members, existing.id, nextPermission, nextStatus, false);

  const nextName = payload.name !== undefined ? payload.name.trim() || existing.name : existing.name;

  let nextHandle = existing.handle;
  if (payload.handle !== undefined) {
    const candidate = slugifyHandle(payload.handle.trim() || nextName) || existing.handle;
    const collision = members.some(
      (m) => m.id !== existing.id && m.handle.toLowerCase() === candidate.toLowerCase()
    );
    if (collision) {
      throw new Error(`Handle "@${candidate}" is already in use.`);
    }
    nextHandle = candidate;
  }

  const updated: MemberProfile = {
    ...existing,
    userId:
      payload.userId !== undefined
        ? payload.userId.trim() || undefined
        : existing.userId,
    name: nextName,
    handle: nextHandle,
    permission: nextPermission,
    customRoleId:
      payload.customRoleId !== undefined
        ? payload.customRoleId.trim() || undefined
        : existing.customRoleId,
    permissionOverrides:
      payload.permissionOverrides !== undefined
        ? Object.keys(payload.permissionOverrides).length > 0
          ? { ...payload.permissionOverrides }
          : undefined
        : existing.permissionOverrides,
    status: nextStatus,
    role:
      payload.role !== undefined
        ? payload.role.trim() || undefined
        : existing.role,
    email:
      payload.email !== undefined
        ? payload.email.trim() || undefined
        : existing.email,
    color:
      payload.color !== undefined && payload.color.trim()
        ? payload.color.trim()
        : existing.color,
    avatar:
      payload.avatar !== undefined
        ? payload.avatar.trim() || undefined
        : existing.avatar,
    noteId:
      payload.noteId !== undefined
        ? payload.noteId.trim() || undefined
        : existing.noteId,
    customFields:
      payload.customFields !== undefined
        ? { ...payload.customFields }
        : existing.customFields,
  };

  members[idx] = updated;
  await writeMembersFile(vaultPath, members);
  return updated;
}

export async function deleteMember(
  vaultPath: string,
  memberId: string
): Promise<boolean> {
  const members = await loadMembersForMutation(vaultPath);
  const exists = members.some((m) => m.id === memberId);
  if (!exists) return false;

  assertNotRemovingLastActiveOwner(members, memberId, undefined, undefined, true);

  const next = members.filter((m) => m.id !== memberId);
  await writeMembersFile(vaultPath, next);
  return true;
}

export async function inviteMemberByEmail(
  vaultPath: string,
  payload: InviteMemberPayload,
  inviter?: LocalUserProfile | null
): Promise<MemberProfile> {
  const cleanEmail = payload.email.trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }

  const members = await loadMembersForMutation(vaultPath);
  const existingIdx = members.findIndex(
    (m) => m.email && m.email.trim().toLowerCase() === cleanEmail
  );

  const permission = normalizePermission(payload.permission, 'editor');
  const inviteToken = generateHumanReadableId('inv', 4);
  const invitedBy = inviter?.displayName || inviter?.username || undefined;
  const now = Date.now();

  if (existingIdx !== -1) {
    const existing = members[existingIdx];
    if (existing.status === 'active' || existing.status === 'invited') {
      throw new Error(`"${cleanEmail}" is already a member or has a pending invite.`);
    }
    const reinvited: MemberProfile = {
      ...existing,
      name: payload.name?.trim() || existing.name,
      email: cleanEmail,
      permission,
      status: 'invited',
      inviteToken,
      invitedBy,
      invitedAt: now,
    };
    members[existingIdx] = reinvited;
    await writeMembersFile(vaultPath, members);
    return reinvited;
  }

  const displayName = payload.name?.trim() || deriveNameFromEmail(cleanEmail);
  const existingHandles = new Set(members.map((m) => m.handle.toLowerCase()));
  const baseHandle =
    slugifyHandle(payload.name?.trim() || cleanEmail.split('@')[0] || 'member') ||
    'member';
  let handle = baseHandle;
  let suffix = 2;
  while (existingHandles.has(handle)) {
    handle = `${baseHandle}${suffix}`;
    suffix += 1;
  }

  const color =
    MEMBER_COLOR_PALETTE[members.length % MEMBER_COLOR_PALETTE.length];

  const invited: MemberProfile = {
    id: `mem_${crypto.randomBytes(6).toString('hex')}`,
    handle,
    name: displayName,
    permission,
    email: cleanEmail,
    color,
    status: 'invited',
    joinedAt: now,
    inviteToken,
    invitedBy,
    invitedAt: now,
  };

  members.push(invited);
  await writeMembersFile(vaultPath, members);
  return invited;
}

export async function acceptTeamInvite(
  vaultPath: string,
  user: LocalUserProfile,
  inviteToken?: string
): Promise<MemberProfile | null> {
  const members = await loadMembersForMutation(vaultPath);
  const cleanToken = inviteToken?.trim();
  const cleanEmail = user.email?.trim().toLowerCase();

  let idx = -1;
  if (cleanToken) {
    idx = members.findIndex(
      (m) => m.status === 'invited' && m.inviteToken === cleanToken
    );
  } else {
    idx = members.findIndex(
      (m) =>
        m.status === 'invited' &&
        ((m.userId && m.userId === user.userId) ||
          (cleanEmail && m.email && m.email.trim().toLowerCase() === cleanEmail))
    );
  }
  if (idx === -1) return null;

  const target = members[idx];
  const candidateHandle = slugifyHandle(user.username || user.displayName) || target.handle;
  const handleCollision = members.some(
    (m) => m.id !== target.id && m.handle.toLowerCase() === candidateHandle.toLowerCase()
  );

  const activated: MemberProfile = {
    ...target,
    userId: user.userId,
    name: user.displayName,
    handle: handleCollision ? target.handle : candidateHandle,
    email: user.email || target.email,
    color: user.color || target.color,
    avatar: user.avatar ?? target.avatar,
    status: 'active',
    joinedAt: Date.now(),
    inviteToken: undefined,
  };
  members[idx] = activated;
  await writeMembersFile(vaultPath, members);
  return activated;
}

export async function ensureBootstrapOwner(
  vaultPath: string,
  user: LocalUserProfile
): Promise<MemberProfile | null> {
  const members = await loadMembersForMutation(vaultPath);
  const hasActive = members.some(
    (m) => m.status === 'active' || m.status === 'invited'
  );
  if (hasActive) return null;

  return createMember(vaultPath, {
    name: user.displayName,
    userId: user.userId,
    handle: user.username,
    permission: 'owner',
    role: user.title,
    email: user.email,
    color: user.color,
    avatar: user.avatar,
    status: 'active',
  });
}

export async function requestJoinTeam(
  vaultPath: string,
  user: LocalUserProfile
): Promise<MemberProfile> {
  const members = await loadMembersForMutation(vaultPath);
  const existingIdx = members.findIndex(
    (m) =>
      (m.userId && m.userId === user.userId) ||
      (user.email &&
        m.email &&
        m.email.trim().toLowerCase() === user.email.trim().toLowerCase())
  );

  if (existingIdx !== -1) {
    const existing = members[existingIdx];
    if (existing.status === 'active' || existing.status === 'invited') {
      // Link userId if it wasn't linked yet
      if (!existing.userId) {
        const linked: MemberProfile = { ...existing, userId: user.userId };
        members[existingIdx] = linked;
        await writeMembersFile(vaultPath, members);
        return linked;
      }
      return existing;
    }
    if (existing.status === 'pending') {
      return existing;
    }
    // Re-requesting after archive -> set to pending
    const pendingAgain: MemberProfile = {
      ...existing,
      userId: user.userId,
      name: user.displayName,
      email: user.email ?? existing.email,
      status: 'pending',
    };
    members[existingIdx] = pendingAgain;
    await writeMembersFile(vaultPath, members);
    return pendingAgain;
  }

  return createMember(vaultPath, {
    name: user.displayName,
    userId: user.userId,
    handle: user.username,
    permission: 'viewer',
    role: user.title,
    email: user.email,
    color: user.color,
    avatar: user.avatar,
    status: 'pending',
  });
}

export async function syncUserProfileToVaultMembers(
  vaultPath: string,
  user: LocalUserProfile,
  previousUserId?: string
): Promise<boolean> {
  const store = await readMembersFile(vaultPath);
  if (!store.exists) return false;

  const members = [...store.file.members];
  const idx = members.findIndex(
    (m) =>
      (m.userId && m.userId === user.userId) ||
      (previousUserId && m.userId && m.userId === previousUserId) ||
      (user.email &&
        m.email &&
        m.email.trim().toLowerCase() === user.email.trim().toLowerCase()) ||
      (!m.userId && m.handle.toLowerCase() === user.username.toLowerCase())
  );
  if (idx === -1) return false;

  const cur = members[idx];
  const candidateHandle = slugifyHandle(user.username || user.displayName) || cur.handle;
  const handleCollision = members.some(
    (m) => m.id !== cur.id && m.handle.toLowerCase() === candidateHandle.toLowerCase()
  );

  members[idx] = {
    ...cur,
    userId: user.userId,
    name: user.displayName,
    handle: handleCollision ? cur.handle : candidateHandle,
    email: user.email,
    color: user.color,
    avatar: user.avatar ?? cur.avatar,
    role: user.title ?? cur.role,
  };
  await writeMembersFile(vaultPath, members);
  return true;
}

export async function readVaultTextFile(
  vaultPath: string,
  relativePath: string
): Promise<{ content: string; size: number; updatedAt: number } | null> {
  try {
    const absPath = ensureInsideVault(vaultPath, relativePath);
    const [stat, content] = await Promise.all([
      fs.stat(absPath),
      fs.readFile(absPath, 'utf8'),
    ]);
    if (!stat.isFile()) return null;
    return {
      content,
      size: stat.size,
      updatedAt: stat.mtimeMs,
    };
  } catch {
    return null;
  }
}

export async function writeVaultTextFile(
  vaultPath: string,
  relativePath: string,
  content: string
): Promise<boolean> {
  try {
    const absPath = ensureInsideVault(vaultPath, relativePath);
    await atomicWriteFile(absPath, content);
    return true;
  } catch {
    return false;
  }
}

export async function renameVaultFile(
  vaultPath: string,
  relativePath: string,
  newName: string
): Promise<{ oldPath: string; newPath: string } | null> {
  const clean = newName.trim().replace(/[/\\:*?"<>|]/g, '');
  if (!clean) return null;
  const oldAbs = ensureInsideVault(vaultPath, relativePath);
  const parts = relativePath.split('/');
  const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
  const newPath = folder ? `${folder}/${clean}` : clean;
  if (newPath === relativePath) return { oldPath: relativePath, newPath };
  const newAbs = ensureInsideVault(vaultPath, newPath);
  await fs.rename(oldAbs, newAbs);
  return { oldPath: relativePath, newPath };
}

export async function moveVaultFile(
  vaultPath: string,
  relativePath: string,
  targetFolder: string
): Promise<{ oldPath: string; newPath: string } | null> {
  const cleanTarget = toPosix(targetFolder).replace(/^\/+|\/+$/g, '');
  const parts = relativePath.split('/');
  const fileName = parts[parts.length - 1];
  const currentFolder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
  if (cleanTarget === currentFolder) return { oldPath: relativePath, newPath: relativePath };
  const newPath = cleanTarget ? `${cleanTarget}/${fileName}` : fileName;
  const oldAbs = ensureInsideVault(vaultPath, relativePath);
  const newAbs = ensureInsideVault(vaultPath, newPath);
  await fs.mkdir(path.dirname(newAbs), { recursive: true });
  await fs.rename(oldAbs, newAbs);
  return { oldPath: relativePath, newPath };
}

export async function deleteVaultFile(
  vaultPath: string,
  relativePath: string
): Promise<boolean> {
  try {
    const absPath = ensureInsideVault(vaultPath, relativePath);
    await fs.rm(absPath, { force: true });
    return true;
  } catch {
    return false;
  }
}

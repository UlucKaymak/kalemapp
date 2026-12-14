import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  CanvasData,
  CanvasDocument,
  NoteDocument,
  NoteFrontmatter,
} from '../shared/types';
import {
  countWords,
  extractExcerpt,
  extractHeadings,
  extractTags,
  extractWikilinks,
  parseFrontmatter,
  serializeFrontmatter,
} from '../shared/frontmatter';

export const EXTERNAL_FILE_PREFIX = 'ext::';

export const MARKDOWN_EXTENSIONS = new Set([
  '.md',
  '.markdown',
  '.mdown',
  '.mkd',
]);

export const SUPPORTED_OPEN_WITH_EXTENSIONS = new Set([
  ...MARKDOWN_EXTENSIONS,
  '.canvas',
  '.base',
]);

export function isExternalId(id: string): boolean {
  return id.startsWith(EXTERNAL_FILE_PREFIX);
}

export function toExternalId(absPath: string): string {
  return `${EXTERNAL_FILE_PREFIX}${path.resolve(absPath)}`;
}

export function fromExternalId(id: string): string | null {
  if (!isExternalId(id)) return null;
  const raw = id.slice(EXTERNAL_FILE_PREFIX.length);
  return raw ? path.resolve(raw) : null;
}

export function classifyOpenTargetPath(
  filePath: string
): 'note' | 'canvas' | 'base' | null {
  const ext = path.extname(filePath).toLowerCase();
  if (MARKDOWN_EXTENSIONS.has(ext)) return 'note';
  if (ext === '.canvas') return 'canvas';
  if (ext === '.base') return 'base';
  return null;
}

/**
 * Extract candidate file/folder paths passed on the command line (Windows/Linux
 * "Open With" or CLI launch like `kalem /path/to/note.md`).
 * Skips executable, dev entry script, flags (`--*`), and `.`/`..`.
 */
export function extractOpenPathsFromArgv(
  argv: string[],
  isPackaged: boolean
): string[] {
  const startIdx = isPackaged ? 1 : 2;
  const candidates: string[] = [];
  for (let i = startIdx; i < argv.length; i++) {
    const arg = (argv[i] || '').trim();
    if (!arg) continue;
    if (arg.startsWith('-')) continue;
    if (arg === '.' || arg === '..') continue;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(arg)) continue;
    candidates.push(path.resolve(arg));
  }
  return candidates;
}

/**
 * Extract `kalemlique://...` deep link URLs passed via CLI / Windows / Linux
 * protocol handler activation (`process.argv` or `second-instance` commandLine).
 */
export function extractDeepLinksFromArgv(
  argv: string[],
  isPackaged: boolean
): string[] {
  const startIdx = isPackaged ? 1 : 2;
  const links: string[] = [];
  for (let i = startIdx; i < argv.length; i++) {
    const arg = (argv[i] || '').trim();
    if (/^kalemlique:\/\//i.test(arg)) {
      links.push(arg);
    }
  }
  return links;
}

function isInsideDir(dirPath: string, targetPath: string): string | null {
  const resolvedDir = path.resolve(dirPath);
  const resolvedTarget = path.resolve(targetPath);
  const rel = path.relative(resolvedDir, resolvedTarget);
  if (!rel || rel === '.' || rel.startsWith('..') || path.isAbsolute(rel)) {
    return null;
  }
  return rel.split(path.sep).join('/');
}

/**
 * Check if `absPath` belongs to the active vault or any saved recent vault.
 * Prefers the active vault; otherwise chooses the deepest matching saved vault.
 */
export function resolveContainingVault(
  absPath: string,
  activeVaultPath: string,
  recentVaultPaths: string[]
): { vaultPath: string; relativePosix: string; isActive: boolean } | null {
  if (activeVaultPath) {
    const rel = isInsideDir(activeVaultPath, absPath);
    if (rel) {
      return {
        vaultPath: path.resolve(activeVaultPath),
        relativePosix: rel,
        isActive: true,
      };
    }
  }

  let best: { vaultPath: string; relativePosix: string } | null = null;
  for (const candidate of recentVaultPaths) {
    if (!candidate) continue;
    const rel = isInsideDir(candidate, absPath);
    if (!rel) continue;
    const resolved = path.resolve(candidate);
    if (!best || resolved.length > best.vaultPath.length) {
      best = { vaultPath: resolved, relativePosix: rel };
    }
  }

  if (best) {
    return { ...best, isActive: false };
  }
  return null;
}

async function atomicWriteFile(absPath: string, content: string): Promise<void> {
  const dir = path.dirname(absPath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = path.join(
    dir,
    `.${path.basename(absPath)}.kalem-tmp-${process.pid}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}`
  );
  await fs.writeFile(tmpPath, content, 'utf8');
  await fs.rename(tmpPath, absPath);
}

function stripMarkdownExt(fileName: string): string {
  return fileName.replace(/\.(md|markdown|mdown|mkd)$/i, '');
}

export async function readExternalNote(
  absPath: string
): Promise<NoteDocument | null> {
  const resolved = path.resolve(absPath);
  try {
    const [raw, stat] = await Promise.all([
      fs.readFile(resolved, 'utf8'),
      fs.stat(resolved),
    ]);
    const { frontmatter, content } = parseFrontmatter(raw);
    const fileName = path.basename(resolved);
    const name = stripMarkdownExt(fileName);
    const title =
      typeof frontmatter.title === 'string' && frontmatter.title.trim()
        ? frontmatter.title.trim()
        : name;
    const id = toExternalId(resolved);
    return {
      id,
      path: resolved,
      folder: path.dirname(resolved),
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
  } catch {
    return null;
  }
}

export async function writeExternalNote(
  absPath: string,
  content: string,
  frontmatter: NoteFrontmatter
): Promise<NoteDocument> {
  const resolved = path.resolve(absPath);
  const raw = serializeFrontmatter(frontmatter, content);
  await atomicWriteFile(resolved, raw);
  const doc = await readExternalNote(resolved);
  if (!doc) throw new Error(`Failed to reload external note: ${resolved}`);
  return doc;
}

export async function writeExternalNoteRaw(
  absPath: string,
  raw: string
): Promise<NoteDocument> {
  const resolved = path.resolve(absPath);
  await atomicWriteFile(resolved, raw);
  const doc = await readExternalNote(resolved);
  if (!doc) throw new Error(`Failed to reload external note: ${resolved}`);
  return doc;
}

export async function readExternalCanvas(
  absPath: string
): Promise<CanvasDocument | null> {
  const resolved = path.resolve(absPath);
  try {
    const [raw, stat] = await Promise.all([
      fs.readFile(resolved, 'utf8'),
      fs.stat(resolved),
    ]);
    const parsed = JSON.parse(raw || '{}') as Partial<CanvasData>;
    const data: CanvasData = {
      nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
      edges: Array.isArray(parsed.edges) ? parsed.edges : [],
      strokes: Array.isArray(parsed.strokes) ? parsed.strokes : [],
    };
    const name = path.basename(resolved).replace(/\.canvas$/i, '');
    return {
      id: toExternalId(resolved),
      path: resolved,
      folder: path.dirname(resolved),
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

export async function writeExternalCanvas(
  absPath: string,
  data: CanvasData
): Promise<CanvasDocument> {
  const resolved = path.resolve(absPath);
  await atomicWriteFile(resolved, JSON.stringify(data, null, 2));
  const doc = await readExternalCanvas(resolved);
  if (!doc) throw new Error(`Failed to reload external canvas: ${resolved}`);
  return doc;
}

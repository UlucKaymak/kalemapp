import { Document, isMap, isSeq, parse as parseYaml } from 'yaml';
import type {
  BacklinkEntry,
  BaseConfig,
  BasePropertyDef,
  FrontmatterValue,
  MemberProfile,
  NoteAssetRef,
  NoteFrontmatter,
  NoteHeading,
  NoteSummary,
  UnlinkedMentionEntry,
} from './types';

export function decodeHtmlEntities(str: string): string {
  if (!str || !str.includes('&')) return str;
  return str.replace(
    /&(?:amp|lt|gt|quot|apos|#39|#x27|#(\d+)|#x([0-9a-fA-F]+));/g,
    (entity, dec?: string, hex?: string) => {
      if (dec) {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : entity;
      }
      if (hex) {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : entity;
      }
      switch (entity) {
        case '&amp;':
          return '&';
        case '&lt;':
          return '<';
        case '&gt;':
          return '>';
        case '&quot;':
          return '"';
        case '&apos;':
        case '&#39;':
        case '&#x27;':
          return "'";
        default:
          return entity;
      }
    }
  );
}

export function parseWikilinkInner(rawInner: string): {
  target: string;
  heading: string;
  label: string;
} | null {
  const decoded = decodeHtmlEntities(rawInner);
  const pipeIdx = decoded.indexOf('|');
  const targetAndHeading = (pipeIdx >= 0 ? decoded.slice(0, pipeIdx) : decoded)
    .replace(/\\$/, '')
    .trim();
  const alias = pipeIdx >= 0 ? decoded.slice(pipeIdx + 1).trim() : '';
  const hashIdx = targetAndHeading.indexOf('#');
  const target = (hashIdx >= 0 ? targetAndHeading.slice(0, hashIdx) : targetAndHeading)
    .trim()
    .normalize('NFC');
  const heading = hashIdx >= 0 ? targetAndHeading.slice(hashIdx + 1).trim().normalize('NFC') : '';
  if (!target && !heading) return null;
  const label = (alias || target || heading).normalize('NFC');
  return { target, heading, label };
}

export function normalizeNoteMatchKey(value: string): string {
  return decodeHtmlEntities(value)
    .trim()
    .replace(/\\$/, '')
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .replace(/\.md$/i, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/\u0307/g, '')
    .trim();
}

export type InlineLinkSegment =
  | { type: 'text'; text: string }
  | { type: 'wikilink'; raw: string; target: string; heading: string; label: string }
  | { type: 'mention'; raw: string; kind: 'member' | 'date' | 'base'; id: string; label: string };

const INLINE_LINK_TOKEN_RE =
  /\[\[([^\]]+)\]\]|@\[([^\]]+)\]\((member|date|base):([^)]+)\)/g;

export function hasInlineLinks(text: string): boolean {
  if (!text || (!text.includes('[[') && !text.includes('@['))) return false;
  INLINE_LINK_TOKEN_RE.lastIndex = 0;
  return INLINE_LINK_TOKEN_RE.test(text);
}

export function parseInlineLinkSegments(text: string): InlineLinkSegment[] {
  if (!text) return [];
  if (!text.includes('[[') && !text.includes('@[')) {
    return [{ type: 'text', text }];
  }

  const segments: InlineLinkSegment[] = [];
  let lastIndex = 0;
  INLINE_LINK_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = INLINE_LINK_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', text: text.slice(lastIndex, match.index) });
    }
    if (match[1] !== undefined) {
      const parsed = parseWikilinkInner(match[1]);
      if (parsed) {
        segments.push({
          type: 'wikilink',
          raw: match[0],
          target: parsed.target,
          heading: parsed.heading,
          label: parsed.label,
        });
      } else {
        segments.push({ type: 'text', text: match[0] });
      }
    } else if (match[2] !== undefined && match[3] && match[4] !== undefined) {
      segments.push({
        type: 'mention',
        raw: match[0],
        kind: match[3] as 'member' | 'date' | 'base',
        id: decodeHtmlEntities(match[4]).trim(),
        label: decodeHtmlEntities(match[2]).trim(),
      });
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', text: text.slice(lastIndex) });
  }
  return segments;
}

export function stripInlineLinksToPlainText(text: string): string {
  if (!text || (!text.includes('[[') && !text.includes('@['))) return text;
  const segments = parseInlineLinkSegments(text);
  return segments
    .map((seg) => {
      if (seg.type === 'text') return seg.text;
      if (seg.type === 'wikilink') return seg.label || seg.target;
      return seg.kind === 'base' ? seg.label : `@${seg.label}`;
    })
    .join('');
}

export function getNoteLinkTarget(
  note: Pick<NoteSummary, 'id' | 'name'>
): string {
  const rel = (note.id || note.name || '')
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .replace(/\.md$/i, '')
    .trim();
  return rel || note.name;
}

export function getCanvasLinkTarget(
  canvas: { id: string; name: string }
): string {
  const rel = (canvas.id || canvas.name || '')
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .trim();
  if (!rel) return canvas.name;
  return rel.toLowerCase().endsWith('.canvas') ? rel : `${rel}.canvas`;
}

export function getNoteMatchKeys(
  note: Pick<NoteSummary, 'id' | 'name' | 'title'>
): string[] {
  const keys = new Set<string>();
  const add = (raw?: string) => {
    if (!raw) return;
    const key = normalizeNoteMatchKey(raw);
    if (key) keys.add(key);
  };
  add(note.name);
  add(note.title);
  if (note.title && hasInlineLinks(note.title)) {
    add(stripInlineLinksToPlainText(note.title));
  }
  add(note.id);
  const idBase = note.id.split('/').pop();
  if (idBase) add(idBase);
  return Array.from(keys);
}

export function resolveNoteByTarget<T extends Pick<NoteSummary, 'id' | 'name' | 'title'>>(
  notes: T[],
  target: string
): T | undefined {
  const tryMatch = (candidate: string): T | undefined => {
    const key = normalizeNoteMatchKey(candidate);
    if (!key) return undefined;
    const exactId = notes.find((n) => normalizeNoteMatchKey(n.id) === key);
    if (exactId) return exactId;
    return notes.find((n) => getNoteMatchKeys(n).includes(key));
  };

  const direct = tryMatch(target);
  if (direct) return direct;

  const decoded = decodeHtmlEntities(target);
  const hashIdx = decoded.indexOf('#');
  if (hashIdx > 0) {
    return tryMatch(decoded.slice(0, hashIdx));
  }
  return undefined;
}

/**
 * Resolves the canonical Vault page for a MemberProfile so `[[MemberName]]`,
 * `@Member`, Person cells, Backlinks, and Members table Open all point to
 * the exact same page without creating duplicates.
 */
export function resolveMemberNote<
  T extends Pick<NoteSummary, 'id' | 'name' | 'title' | 'folder'>,
>(
  notes: T[],
  member: Pick<MemberProfile, 'name' | 'handle' | 'noteId'>
): T | undefined {
  if (member.noteId) {
    const byId = notes.find((n) => n.id === member.noteId);
    if (byId) return byId;
  }

  const nameKey = normalizeNoteMatchKey(member.name);
  const handleKey = normalizeNoteMatchKey(member.handle);

  const inMembersFolder = notes.find(
    (n) =>
      n.folder.toLowerCase() === 'members' &&
      ((nameKey && getNoteMatchKeys(n).includes(nameKey)) ||
        (handleKey && getNoteMatchKeys(n).includes(handleKey)))
  );
  if (inMembersFolder) return inMembersFolder;

  if (member.name) {
    const byName = resolveNoteByTarget(notes, member.name);
    if (byName) return byName;
  }
  if (member.handle) {
    const byHandle = resolveNoteByTarget(notes, member.handle);
    if (byHandle) return byHandle;
  }
  return undefined;
}

/**
 * Reverse lookup: checks if a resolved Note (or raw wikilink target) belongs to a
 * Vault Member so wikilinks to Member pages render cleanly as `@MemberName` and
 * navigate identically to `@member` mentions.
 */
export function findMemberForNote<
  M extends Pick<MemberProfile, 'id' | 'name' | 'handle' | 'noteId'>,
  N extends Pick<NoteSummary, 'id' | 'name' | 'title' | 'folder'>,
>(
  members: M[],
  notes: N[],
  resolvedNote?: N,
  rawTarget?: string
): M | undefined {
  if (members.length === 0) return undefined;
  if (resolvedNote) {
    const direct = members.find((m) => m.noteId === resolvedNote.id);
    if (direct) return direct;
    const byResolved = members.find(
      (m) => resolveMemberNote(notes, m)?.id === resolvedNote.id
    );
    if (byResolved) return byResolved;
  }
  if (rawTarget) {
    const clean = rawTarget.trim().replace(/^@/, '');
    const key = normalizeNoteMatchKey(clean);
    if (key) {
      return members.find(
        (m) =>
          normalizeNoteMatchKey(m.name) === key ||
          m.handle.toLowerCase() === clean.toLowerCase()
      );
    }
  }
  return undefined;
}

export function getBaseMatchKeys(base: Pick<BaseConfig, 'id' | 'name'>): string[] {
  const keys = new Set<string>();
  const add = (raw?: string) => {
    if (!raw) return;
    const key = normalizeNoteMatchKey(raw);
    if (key) {
      keys.add(key);
      const noExt = key.replace(/\.base$/i, '');
      if (noExt) keys.add(noExt);
    }
  };
  add(base.id);
  add(base.name);
  const idBase = base.id.split('/').pop();
  if (idBase) add(idBase);
  return Array.from(keys);
}

export function resolveBaseByTarget<T extends Pick<BaseConfig, 'id' | 'name'>>(
  bases: T[],
  target: string
): T | undefined {
  const key = normalizeNoteMatchKey(target);
  if (!key) return undefined;
  const keyNoExt = key.replace(/\.base$/i, '');
  const exactId = bases.find((b) => {
    const idKey = normalizeNoteMatchKey(b.id);
    const idNoExt = idKey.replace(/\.base$/i, '');
    return idKey === key || (keyNoExt !== '' && idNoExt === keyNoExt);
  });
  if (exactId) return exactId;
  return bases.find((b) => {
    const keys = getBaseMatchKeys(b);
    return keys.includes(key) || (keyNoExt !== '' && keys.includes(keyNoExt));
  });
}

export function resolveCanvasByTarget<
  T extends { id: string; name: string; path?: string },
>(canvases: T[], target: string): T | undefined {
  const key = normalizeNoteMatchKey(target).replace(/^canvas:/i, '').trim();
  if (!key) return undefined;
  const keyNoExt = key.replace(/\.canvas$/i, '');
  const exactId = canvases.find((c) => {
    const idKey = normalizeNoteMatchKey(c.id);
    const idNoExt = idKey.replace(/\.canvas$/i, '');
    const pathKey = c.path ? normalizeNoteMatchKey(c.path) : '';
    const pathNoExt = pathKey.replace(/\.canvas$/i, '');
    return (
      idKey === key ||
      (keyNoExt !== '' && idNoExt === keyNoExt) ||
      (pathKey !== '' && pathKey === key) ||
      (keyNoExt !== '' && pathNoExt !== '' && pathNoExt === keyNoExt)
    );
  });
  if (exactId) return exactId;
  return canvases.find((c) => {
    const baseName = normalizeNoteMatchKey(c.name.replace(/\.canvas$/i, ''));
    const candidates = [
      normalizeNoteMatchKey(c.id),
      normalizeNoteMatchKey(c.id.replace(/\.canvas$/i, '')),
      normalizeNoteMatchKey(c.name),
      baseName,
      `${baseName} canvas`,
    ];
    if (c.path) {
      candidates.push(
        normalizeNoteMatchKey(c.path),
        normalizeNoteMatchKey(c.path.replace(/\.canvas$/i, ''))
      );
    }
    return (
      candidates.includes(key) ||
      (keyNoExt !== '' && candidates.includes(keyNoExt))
    );
  });
}

const FRONTMATTER_REGEX = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

function normalizeYamlValue(val: unknown): FrontmatterValue {
  if (val === null || val === undefined) return null;
  if (typeof val === 'boolean' || typeof val === 'number' || typeof val === 'string') {
    return val;
  }
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val.toISOString().slice(0, 10);
  }
  if (Array.isArray(val)) {
    return val
      .map((item) => {
        if (item === null || item === undefined) return '';
        if (item instanceof Date) return item.toISOString().slice(0, 10);
        if (typeof item === 'object') return JSON.stringify(item);
        return String(item).trim();
      })
      .filter(Boolean);
  }
  if (typeof val === 'object') {
    return JSON.stringify(val);
  }
  return String(val);
}

export function parseFrontmatter(raw: string): {
  frontmatter: NoteFrontmatter;
  content: string;
} {
  const match = raw.match(FRONTMATTER_REGEX);
  if (!match) {
    return { frontmatter: {}, content: raw };
  }

  const yamlBlock = match[1];
  const content = raw.slice(match[0].length);
  const frontmatter: NoteFrontmatter = {};

  try {
    const parsed = parseYaml(yamlBlock, { schema: 'core' });
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
        frontmatter[key] = normalizeYamlValue(val);
      }
      return { frontmatter, content };
    }
  } catch {
    // Graceful fallback when a user is mid-editing malformed YAML in Source mode
    for (const line of yamlBlock.split(/\r?\n/)) {
      const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.+)$/);
      if (kv) {
        frontmatter[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, '');
      }
    }
  }

  return { frontmatter, content };
}

export function serializeFrontmatter(
  frontmatter: NoteFrontmatter,
  content: string
): string {
  const cleanObj: Record<string, FrontmatterValue> = {};
  for (const [key, val] of Object.entries(frontmatter)) {
    if (val === undefined || val === null) continue;
    if (typeof val === 'string' && val.trim() === '') continue;
    if (Array.isArray(val)) {
      const items = val.map((v) => String(v).trim()).filter(Boolean);
      if (items.length === 0) continue;
      cleanObj[key] = items;
      continue;
    }
    cleanObj[key] = val;
  }

  if (Object.keys(cleanObj).length === 0) {
    return content;
  }

  const doc = new Document(cleanObj);
  if (isMap(doc.contents)) {
    for (const pair of doc.contents.items) {
      if (isSeq(pair.value)) {
        pair.value.flow = true;
      }
    }
  }

  const yamlText = doc.toString({ lineWidth: 0 }).trimEnd();
  const normalizedBody = content.replace(/^\r?\n/, '');
  return `---\n${yamlText}\n---\n\n${normalizedBody}`;
}

export function parsePageCustomProps(frontmatter: NoteFrontmatter): BasePropertyDef[] {
  const raw = frontmatter._props;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BasePropertyDef =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as BasePropertyDef).key === 'string' &&
        typeof (item as BasePropertyDef).label === 'string' &&
        typeof (item as BasePropertyDef).type === 'string'
    );
  } catch {
    return [];
  }
}

export function serializePageCustomProps(defs: BasePropertyDef[]): string | null {
  if (!defs || defs.length === 0) return null;
  return JSON.stringify(defs);
}

const SKIP_FRONTMATTER_LINK_KEYS = new Set([
  'icon',
  'cover',
  'coverPosition',
  'coverHeight',
  'created',
  'updated',
  '_props',
  'hideProperties',
]);

export function extractFrontmatterWikilinks(frontmatter?: NoteFrontmatter): string[] {
  if (!frontmatter) return [];
  const links = new Set<string>();
  const scanString = (raw: string) => {
    if (!raw || (!raw.includes('[[') && !raw.includes('@['))) return;
    for (const seg of parseInlineLinkSegments(raw)) {
      if (seg.type === 'wikilink' && seg.target) {
        links.add(seg.target);
      } else if (seg.type === 'mention' && seg.kind === 'base' && seg.id) {
        links.add(seg.id);
      }
    }
  };
  for (const [key, val] of Object.entries(frontmatter)) {
    if (SKIP_FRONTMATTER_LINK_KEYS.has(key)) continue;
    if (typeof val === 'string') {
      scanString(val);
    } else if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string') scanString(item);
      }
    }
  }
  return Array.from(links);
}

export function extractWikilinks(markdown: string, frontmatter?: NoteFrontmatter): string[] {
  const links = new Set<string>();
  // Strip fenced code blocks and inline code spans (including double-backtick spans) before scanning
  const stripped = markdown
    .replace(/```[\s\S]*?```/g, '')
    .replace(/``(?:(?!``)[\s\S])+``/g, '')
    .replace(/`[^`]+`/g, '');
  const regex = /\[\[([^\]]+)\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(stripped)) !== null) {
    const parsed = parseWikilinkInner(match[1]);
    if (parsed?.target) links.add(parsed.target);
  }
  if (frontmatter) {
    for (const target of extractFrontmatterWikilinks(frontmatter)) {
      links.add(target);
    }
  }
  return Array.from(links);
}

export function normalizeTagToken(raw: string): string {
  return raw.replace(/^#/, '').trim();
}

export function extractTags(markdown: string, frontmatter: NoteFrontmatter): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  const addTag = (rawTag: string) => {
    const cleaned = normalizeTagToken(rawTag);
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    tags.push(cleaned);
  };

  if (Array.isArray(frontmatter.tags)) {
    for (const t of frontmatter.tags) {
      addTag(String(t));
    }
  } else if (typeof frontmatter.tags === 'string') {
    for (const t of frontmatter.tags.split(',')) {
      addTag(t);
    }
  }

  const stripped = markdown
    .replace(/```[\s\S]*?```/g, '')
    .replace(/``(?:(?!``)[\s\S])+``/g, '')
    .replace(/`[^`]+`/g, '')
    .replace(/https?:\/\/\S+/g, '');

  const regex =
    /(?:^|[\s([{"'“‘])#([a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_][a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_/-]{0,40})(?=$|[\s.,;:!?)}\]'"”’])/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(stripped)) !== null) {
    const tag = match[1];
    if (
      tag.startsWith('/') ||
      tag.endsWith('/') ||
      !/[a-zA-ZğüşöçıİĞÜŞÖÇ]/.test(tag)
    ) {
      continue;
    }
    // Skip 6/8-digit hex color codes containing digits (e.g. #1f1c14, #fef08a)
    if (!(/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(tag) && /\d/.test(tag))) {
      addTag(tag);
    }
  }

  return tags;
}

export function extractHeadings(markdown: string): NoteHeading[] {
  const headings: NoteHeading[] = [];
  const lines = markdown.split(/\r?\n/);
  let inCodeFence = false;

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    const match = line.match(/^(#{1,4})\s+(.+?)\s*#*$/);
    if (match) {
      headings.push({
        level: match[1].length,
        text: match[2].replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, alias) => alias || target).trim(),
      });
    }
  }
  return headings;
}

const LEADING_H1_RE = /^(?:[ \t]*\r?\n)*#(?!#)(?:[ \t]+([^\r\n]*))?(?:\r?\n|$)/;

/**
 * Extracts a leading ATX H1 (`# Title`) from Markdown content if present.
 * Returns `null` if the document does not start with an H1 heading.
 */
export function extractLeadingH1(
  markdown: string
): { title: string; rawLine: string; rest: string } | null {
  const match = markdown.match(LEADING_H1_RE);
  if (!match) return null;
  const rawTitle = (match[1] ?? '').replace(/\s+#+\s*$/, '').trim();
  const rest = markdown.slice(match[0].length);
  return {
    title: rawTitle,
    rawLine: match[0],
    rest,
  };
}

/**
 * Ensures Markdown content starts with a leading ATX H1 (`# Title`).
 * If the content already starts with an H1, it is returned unchanged.
 * Otherwise `# fallbackTitle` is prepended (legacy note migration).
 */
export function ensureLeadingH1(markdown: string, fallbackTitle: string): string {
  if (extractLeadingH1(markdown)) return markdown;
  const cleanTitle = fallbackTitle.replace(/\r?\n/g, ' ').trim();
  const trimmedBody = markdown.replace(/^\s+/, '');
  const h1Line = cleanTitle ? `# ${cleanTitle}` : '#';
  if (!trimmedBody) return `${h1Line}\n`;
  return `${h1Line}\n\n${trimmedBody}`;
}

/**
 * Replaces the leading ATX H1 title in Markdown content, or prepends one if missing.
 */
export function replaceLeadingH1(markdown: string, newTitle: string): string {
  const cleanTitle = newTitle.replace(/\r?\n/g, ' ').trim();
  const h1Line = cleanTitle ? `# ${cleanTitle}` : '#';
  const existing = extractLeadingH1(markdown);
  if (existing) {
    const rest = existing.rest;
    if (!rest) return `${h1Line}\n`;
    return `${h1Line}\n${rest}`;
  }
  const trimmedBody = markdown.replace(/^\s+/, '');
  if (!trimmedBody) return `${h1Line}\n`;
  return `${h1Line}\n\n${trimmedBody}`;
}

export function extractExcerpt(markdown: string, maxLength = 150): string {
  const leading = extractLeadingH1(markdown);
  const source = leading && leading.rest.trim() ? leading.rest : markdown;
  const plain = source
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, alias) => alias || target)
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s*(\[![^\]]+\])?\s*/gm, '')
    .replace(/[*_~`]/g, '')
    .replace(/<\/?[^>]+(>|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength - 1).trim()}…`;
}

export function countWords(markdown: string): number {
  const cleaned = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_>`~\[\]|]/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function findBacklinkContext(markdown: string, targetName: string): string {
  const normalizedTarget = normalizeNoteMatchKey(targetName);
  const lines = markdown.split(/\r?\n/);
  for (const line of lines) {
    const normalizedLine = decodeHtmlEntities(line)
      .normalize('NFC')
      .toLowerCase()
      .replace(/\u0307/g, '');
    if (normalizedLine.includes(`[[${normalizedTarget}`)) {
      return line
        .replace(/^[-*>\s#]+/, '')
        .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, t, a) => a || t)
        .trim()
        .slice(0, 140);
    }
  }
  return extractExcerpt(markdown, 120);
}

/**
 * Sanitizes a username / @handle into space-free lowercase English ASCII (`a-z`, `0-9`, `_`, `-`).
 * Returns empty string while the input is empty so form fields can be cleared cleanly.
 */
export function sanitizeUsernameInput(raw: string): string {
  return raw
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '');
}

export function isValidUsername(raw: string): boolean {
  return /^[a-z0-9_-]+$/.test(raw);
}

export function slugifyHandle(name: string): string {
  return sanitizeUsernameInput(name) || 'uye';
}

export interface ExtractedMention {
  handle: string;
  context: string;
  lineIndex: number;
}

/**
 * Extracts user mentions from Markdown:
 * - Structured syntax: @[Display Name](member:handle)
 * - Plain handle syntax: @handle (outside emails and code blocks)
 */
export function extractUserMentions(
  markdown: string,
  knownHandles: Set<string>
): ExtractedMention[] {
  const results: ExtractedMention[] = [];
  const seenPerLine = new Set<string>();
  const lines = markdown.split(/\r?\n/);
  let inCode = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;

    const cleanLine = line.replace(/`[^`]+`/g, '');
    const context = cleanLine
      .replace(/^[-*>\s#]+/, '')
      .replace(/@\[([^\]]+)\]\(member:[^)]+\)/g, '@$1')
      .replace(/@\[([^\]]+)\]\(date:[^)]+\)/g, '@$1')
      .trim()
      .slice(0, 150);

    // 1. Structured @[Name](member:handle)
    const structuredRe = /@\[[^\]]+\]\(member:([a-zA-Z0-9_-]+)\)/g;
    let m: RegExpExecArray | null;
    while ((m = structuredRe.exec(cleanLine)) !== null) {
      const handle = m[1].toLowerCase();
      const key = `${i}:${handle}`;
      if (!seenPerLine.has(key)) {
        seenPerLine.add(key);
        results.push({ handle, context, lineIndex: i });
      }
    }

    // 2. Plain @handle (only match known team handles to avoid false positives)
    const plainRe = /(?:^|[\s(])@([a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_-]{2,32})/g;
    while ((m = plainRe.exec(cleanLine)) !== null) {
      const handle = slugifyHandle(m[1]);
      if (knownHandles.size > 0 && !knownHandles.has(handle)) continue;
      const key = `${i}:${handle}`;
      if (!seenPerLine.has(key)) {
        seenPerLine.add(key);
        results.push({ handle, context, lineIndex: i });
      }
    }
  }

  return results;
}

export interface ExtractedTask {
  lineIndex: number;
  text: string;
  checked: boolean;
}

const IMAGE_ASSET_EXT_RE = /\.(?:png|jpe?g|gif|webp|svg|avif|bmp|ico)$/i;

/**
 * Extracts Markdown task checklist items (`- [ ] ...` / `- [x] ...`) outside fenced code blocks.
 */
export function extractTasks(markdown: string): ExtractedTask[] {
  const tasks: ExtractedTask[] = [];
  const lines = markdown.split(/\r?\n/);
  let inCodeFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    const match = line.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.+?)\s*$/);
    if (!match) continue;
    const text = match[2]
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, alias) => alias || target)
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[*_~`]/g, '')
      .trim();
    if (!text) continue;
    tasks.push({
      lineIndex: i,
      text,
      checked: match[1].toLowerCase() === 'x',
    });
  }

  return tasks;
}

/**
 * Toggles a Markdown checklist item at the given 0-based line index (`[ ]` <-> `[x]`).
 */
export function toggleMarkdownTaskAtLine(markdown: string, lineIndex: number): string {
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n';
  const lines = markdown.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const line = lines[lineIndex];
  const updated = line.replace(
    /^(\s*[-*+]\s+\[)([ xX])(\]\s+)/,
    (_m, pre: string, state: string, post: string) =>
      `${pre}${state.toLowerCase() === 'x' ? ' ' : 'x'}${post}`
  );
  if (updated === line) return markdown;
  lines[lineIndex] = updated;
  return lines.join(eol);
}

/**
 * Extracts local vault `_assets/...` image & file references from a note's Markdown and frontmatter.
 */
export function extractLocalAssets(
  markdown: string,
  frontmatter: NoteFrontmatter
): NoteAssetRef[] {
  const seen = new Map<string, NoteAssetRef>();
  const addAsset = (rawPath: string, label?: string, forceImage = false) => {
    if (!rawPath) return;
    const cleaned = decodeHtmlEntities(rawPath)
      .trim()
      .replace(/^<|>$/g, '')
      .replace(/^terracota-asset:\/\/vault\//i, '')
      .replace(/^\.?\//, '');
    if (!cleaned.startsWith('_assets/')) return;
    if (seen.has(cleaned)) return;
    const fileName = cleaned.split('/').pop() || cleaned;
    const isImage = forceImage || IMAGE_ASSET_EXT_RE.test(cleaned);
    seen.set(cleaned, {
      path: cleaned,
      label: (label && label.trim()) || fileName,
      kind: isImage ? 'image' : 'file',
    });
  };

  if (typeof frontmatter.cover === 'string') {
    addAsset(frontmatter.cover, undefined, true);
  }
  if (typeof frontmatter.icon === 'string' && frontmatter.icon.startsWith('_assets/')) {
    addAsset(frontmatter.icon, undefined, true);
  }

  const stripped = markdown.replace(/```[\s\S]*?```/g, '');
  const mdLinkRe = /(!)?\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let m: RegExpExecArray | null;
  while ((m = mdLinkRe.exec(stripped)) !== null) {
    addAsset(m[3], m[2], Boolean(m[1]));
  }

  const htmlSrcRe = /(?:src|href)=["']([^"']*?_assets\/[^"']+)["']/gi;
  while ((m = htmlSrcRe.exec(stripped)) !== null) {
    addAsset(m[1]);
  }

  return Array.from(seen.values());
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Finds notes that mention another note's title in plain text without linking it via `[[...]]`.
 */
export function findUnlinkedMentions(
  notes: NoteSummary[],
  bodies: Map<string, string>,
  backlinks: Record<string, BacklinkEntry[]>,
  maxPerTarget = 12
): Record<string, UnlinkedMentionEntry[]> {
  const result: Record<string, UnlinkedMentionEntry[]> = {};
  if (notes.length < 2) return result;

  // Pre-strip code blocks & wikilinks once per source note for fast scanning
  const cleanBodies = new Map<string, { lower: string; lines: string[]; lowerLines: string[] }>();
  for (const n of notes) {
    const raw = bodies.get(n.id) || '';
    const stripped = raw
      .replace(/```[\s\S]*?```/g, '')
      .replace(/`[^`]+`/g, '')
      .replace(/\[\[[^\]]+\]\]/g, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    const lines = stripped.split(/\r?\n/);
    cleanBodies.set(n.id, {
      lower: stripped.toLowerCase(),
      lines,
      lowerLines: lines.map((l) => l.toLowerCase()),
    });
  }

  const boundaryChars = /[\s.,;:!?()[\]{}"'“”‘’/\\-]/;

  for (const target of notes) {
    const title = target.title.trim();
    if (title.length < 3) continue;
    const titleLower = title.toLowerCase();
    const linkedSourceIds = new Set(
      (backlinks[target.id] || []).map((b) => b.sourceId)
    );
    const hits: UnlinkedMentionEntry[] = [];

    for (const source of notes) {
      if (source.id === target.id || linkedSourceIds.has(source.id)) continue;
      const prepared = cleanBodies.get(source.id);
      if (!prepared || !prepared.lower.includes(titleLower)) continue;

      let matchedContext: string | null = null;
      for (let i = 0; i < prepared.lowerLines.length; i++) {
        const lLower = prepared.lowerLines[i];
        const idx = lLower.indexOf(titleLower);
        if (idx === -1) continue;
        const before = idx > 0 ? lLower[idx - 1] : ' ';
        const after =
          idx + titleLower.length < lLower.length
            ? lLower[idx + titleLower.length]
            : ' ';
        if (boundaryChars.test(before) && boundaryChars.test(after)) {
          matchedContext = prepared.lines[i]
            .replace(/^[-*>\s#]+/, '')
            .trim()
            .slice(0, 140);
          break;
        }
      }

      if (matchedContext) {
        hits.push({
          sourceId: source.id,
          sourceTitle: source.title,
          sourceIcon: source.icon,
          context: matchedContext,
        });
        if (hits.length >= maxPerTarget) break;
      }
    }

    if (hits.length > 0) {
      result[target.id] = hits;
    }
  }

  return result;
}

/**
 * Wraps the first unlinked plain-text mention of `targetTitle` in a wikilink.
 * When `linkTarget` (vault-relative path without `.md`) is provided and differs
 * from `targetTitle`, inserts `[[linkTarget]]` (if the basename matches) or
 * `[[linkTarget|targetTitle]]`.
 * Leaves code fences, inline code, existing wikilinks, and markdown URLs untouched.
 */
export function linkFirstUnlinkedMention(
  markdown: string,
  targetTitle: string,
  linkTarget?: string
): string {
  const title = targetTitle.trim();
  if (title.length < 2) return markdown;
  const resolvedTarget = (linkTarget || '').trim().replace(/\.md$/i, '') || title;
  const wikilinkMarkup =
    normalizeNoteMatchKey(resolvedTarget) === normalizeNoteMatchKey(title)
      ? `[[${resolvedTarget}]]`
      : `[[${resolvedTarget}|${title}]]`;
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n';
  const lines = markdown.split(/\r?\n/);
  const re = new RegExp(
    `(^|[\\s.,;:!?()\\[\\]{}"'“”‘’/\\\\-])(${escapeRegExp(title)})(?=$|[\\s.,;:!?()\\[\\]{}"'“”‘’/\\\\-])`,
    'i'
  );
  let inCodeFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    // Skip lines that already contain this wikilink
    const lowerLine = line.toLowerCase();
    if (
      lowerLine.includes(`[[${title.toLowerCase()}`) ||
      lowerLine.includes(`[[${resolvedTarget.toLowerCase()}`)
    ) {
      continue;
    }

    // Split by protected spans (inline code, wikilinks, markdown links)
    const parts = line.split(/(`[^`]+`|\[\[[^\]]+\]\]|!?\[[^\]]*\]\([^)]*\))/g);
    let replaced = false;
    for (let p = 0; p < parts.length; p++) {
      if (p % 2 === 1) continue; // protected token
      if (re.test(parts[p])) {
        parts[p] = parts[p].replace(re, `$1${wikilinkMarkup}`);
        replaced = true;
        break;
      }
    }
    if (replaced) {
      lines[i] = parts.join('');
      return lines.join(eol);
    }
  }

  return markdown;
}

import type { BasePropertyDef, FrontmatterValue, NoteFrontmatter, NoteHeading } from './types';

const FRONTMATTER_REGEX = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

function parseScalar(raw: string): FrontmatterValue {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === 'null' || trimmed === '~') return null;
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;

  // Inline array: [a, b, c]
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    return inner
      .split(',')
      .map((item) => item.trim().replace(/^["']|["']$/g, ''))
      .filter(Boolean);
  }

  // Quoted string
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\(["\\])/g, '$1');
  }

  // Number (but preserve ISO dates like 2026-12-13)
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }

  return trimmed;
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

  const lines = yamlBlock.split(/\r?\n/);
  let currentListKey: string | null = null;

  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;

    // Multi-line YAML list item
    const listMatch = line.match(/^\s+-\s+(.*)$/);
    if (listMatch && currentListKey) {
      const existing = frontmatter[currentListKey];
      const itemVal = String(parseScalar(listMatch[1]) ?? '');
      if (Array.isArray(existing)) {
        if (itemVal) existing.push(itemVal);
      } else {
        frontmatter[currentListKey] = itemVal ? [itemVal] : [];
      }
      continue;
    }

    const kvMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kvMatch) {
      currentListKey = null;
      continue;
    }

    const [, key, valueStr] = kvMatch;
    if (valueStr.trim() === '') {
      frontmatter[key] = [];
      currentListKey = key;
    } else {
      frontmatter[key] = parseScalar(valueStr);
      currentListKey = null;
    }
  }

  return { frontmatter, content };
}

function serializeScalar(value: FrontmatterValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean' || typeof value === 'number') {
    return String(value);
  }
  if (Array.isArray(value)) {
    const clean = value.map((v) => String(v).trim()).filter(Boolean);
    return `[${clean.map((v) => (/[,\[\]:#"']/.test(v) ? `"${v.replace(/"/g, '\\"')}"` : v)).join(', ')}]`;
  }
  const str = String(value);
  if (
    str === '' ||
    str === 'true' ||
    str === 'false' ||
    /^[\d.-]+$/.test(str) ||
    /[:#\[\]{}&*!|>'"%@`]/.test(str) ||
    str.startsWith(' ') ||
    str.endsWith(' ')
  ) {
    return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return str;
}

export function serializeFrontmatter(
  frontmatter: NoteFrontmatter,
  content: string
): string {
  const entries = Object.entries(frontmatter).filter(([, val]) => {
    if (val === undefined || val === null) return false;
    if (typeof val === 'string' && val.trim() === '') return false;
    if (Array.isArray(val) && val.length === 0) return false;
    return true;
  });

  if (entries.length === 0) {
    return content;
  }

  const lines = entries.map(([key, val]) => `${key}: ${serializeScalar(val)}`);
  const normalizedBody = content.replace(/^\r?\n/, '');
  return `---\n${lines.join('\n')}\n---\n\n${normalizedBody}`;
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

export function extractWikilinks(markdown: string): string[] {
  const links = new Set<string>();
  // Strip fenced code blocks before scanning
  const stripped = markdown.replace(/```[\s\S]*?```/g, '').replace(/`[^`]+`/g, '');
  const regex = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(stripped)) !== null) {
    const target = match[1].trim();
    if (target) links.add(target);
  }
  return Array.from(links);
}

export function extractTags(markdown: string, frontmatter: NoteFrontmatter): string[] {
  const tags = new Set<string>();

  if (Array.isArray(frontmatter.tags)) {
    for (const t of frontmatter.tags) {
      const cleaned = String(t).replace(/^#/, '').trim().toLowerCase();
      if (cleaned) tags.add(cleaned);
    }
  } else if (typeof frontmatter.tags === 'string') {
    for (const t of frontmatter.tags.split(',')) {
      const cleaned = t.replace(/^#/, '').trim().toLowerCase();
      if (cleaned) tags.add(cleaned);
    }
  }

  const stripped = markdown
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]+`/g, '')
    .replace(/https?:\/\/\S+/g, '');

  const regex =
    /(?:^|[\s([{"'“‘])#([a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_][a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_/-]{0,40})(?=$|[\s.,;:!?)}\]'"”’])/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(stripped)) !== null) {
    const tag = match[1].toLowerCase();
    if (
      tag.startsWith('/') ||
      tag.endsWith('/') ||
      !/[a-zA-ZğüşöçıİĞÜŞÖÇ]/.test(tag)
    ) {
      continue;
    }
    // Skip 6/8-digit hex color codes containing digits (e.g. #1f1c14, #fef08a)
    if (!(/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(tag) && /\d/.test(tag))) {
      tags.add(tag);
    }
  }

  return Array.from(tags);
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

export function extractExcerpt(markdown: string, maxLength = 150): string {
  const plain = markdown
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
  const lowerTarget = targetName.toLowerCase();
  const lines = markdown.split(/\r?\n/);
  for (const line of lines) {
    if (line.toLowerCase().includes(`[[${lowerTarget}`)) {
      return line
        .replace(/^[-*>\s#]+/, '')
        .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, t, a) => a || t)
        .trim()
        .slice(0, 140);
    }
  }
  return extractExcerpt(markdown, 120);
}

export function slugifyHandle(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9_-]+/g, '')
    || 'uye';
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

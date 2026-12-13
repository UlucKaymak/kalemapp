import { Document, isMap, isSeq, parse as parseYaml } from 'yaml';
import type { BasePropertyDef, FrontmatterValue, NoteFrontmatter, NoteHeading } from './types';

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

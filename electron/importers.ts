import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import type { BaseConfig, BasePropertyDef, BasePropertyType, NoteFrontmatter } from '../shared/types';
import { normalizeBaseConfig, serializeBaseFileContent } from '../shared/baseEngine';

export type ImportFileKind = 'csv' | 'pdf' | 'markdown' | 'html' | 'docx';

export interface ImportResult {
  canceled?: boolean;
  createdNoteIds: string[];
  createdBaseIds: string[];
  errors: string[];
}

function sanitizeFileName(raw: string): string {
  return (
    raw
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'Imported'
  );
}

async function ensureUniquePath(absPath: string): Promise<string> {
  const dir = path.dirname(absPath);
  const ext = path.extname(absPath);
  const base = path.basename(absPath, ext);
  let candidate = absPath;
  let idx = 2;
  while (true) {
    try {
      await fs.access(candidate);
      candidate = path.join(dir, `${base} ${idx}${ext}`);
      idx += 1;
    } catch {
      return candidate;
    }
  }
}

function toRelId(vaultPath: string, absPath: string): string {
  return path.relative(vaultPath, absPath).split(path.sep).join('/');
}

function serializeNoteWithFrontmatter(frontmatter: NoteFrontmatter, body: string): string {
  const entries = Object.entries(frontmatter).filter(
    ([, v]) => v !== undefined && v !== null && v !== ''
  );
  if (entries.length === 0) return body;
  const lines = ['---'];
  for (const [k, v] of entries) {
    if (Array.isArray(v)) {
      lines.push(`${k}:`);
      for (const item of v) {
        lines.push(`  - ${JSON.stringify(String(item))}`);
      }
    } else if (typeof v === 'boolean' || typeof v === 'number') {
      lines.push(`${k}: ${v}`);
    } else {
      lines.push(`${k}: ${JSON.stringify(String(v))}`);
    }
  }
  lines.push('---', '');
  return `${lines.join('\n')}${body}`;
}

// ---------------- 1. CSV IMPORTER ----------------
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const clean = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

function inferColumnType(values: string[]): BasePropertyType {
  const nonEmpty = values.map((v) => v.trim()).filter(Boolean);
  if (nonEmpty.length === 0) return 'text';
  if (nonEmpty.every((v) => /^(true|false|yes|no|evet|hayır)$/i.test(v))) return 'checkbox';
  if (nonEmpty.every((v) => !Number.isNaN(Number(v)) && /^-?\d+(\.\d+)?$/.test(v))) {
    return 'number';
  }
  if (nonEmpty.every((v) => /^\d{4}-\d{2}-\d{2}/.test(v))) return 'date';
  if (nonEmpty.every((v) => /^https?:\/\//i.test(v))) return 'url';
  const unique = new Set(nonEmpty);
  if (unique.size <= Math.min(8, Math.max(2, Math.floor(nonEmpty.length * 0.5)))) {
    return 'select';
  }
  return 'text';
}

function slugifyKey(label: string, idx: number): string {
  const base = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return base || `col_${idx + 1}`;
}

async function importCsvFile(vaultPath: string, filePath: string): Promise<ImportResult> {
  const raw = await fs.readFile(filePath, 'utf8');
  const rows = parseCsv(raw);
  if (rows.length === 0) {
    return { createdNoteIds: [], createdBaseIds: [], errors: [`Empty CSV: ${path.basename(filePath)}`] };
  }
  const headers = rows[0].map((h, i) => h.trim() || `Column ${i + 1}`);
  const dataRows = rows.slice(1);
  const baseName = sanitizeFileName(path.basename(filePath, path.extname(filePath)));
  const folderAbs = await ensureUniquePath(path.join(vaultPath, baseName));
  await fs.mkdir(folderAbs, { recursive: true });
  const folderRel = toRelId(vaultPath, folderAbs);

  const propDefs: BasePropertyDef[] = [];
  const usedKeys = new Set<string>();
  const propColumns = headers.slice(1);
  const colors = ['blue', 'sage', 'ochre', 'plum', 'terracotta', 'slate'];

  for (let c = 0; c < propColumns.length; c += 1) {
    const label = propColumns[c];
    let key = slugifyKey(label, c);
    while (usedKeys.has(key)) key = `${key}_${c + 1}`;
    usedKeys.add(key);
    const colVals = dataRows.map((r) => r[c + 1] || '');
    const type = inferColumnType(colVals);
    const def: BasePropertyDef = { key, label, type };
    if (type === 'select') {
      const uniq = Array.from(new Set(colVals.map((v) => v.trim()).filter(Boolean)));
      def.options = uniq.map((value, idx) => ({
        value,
        color: colors[idx % colors.length],
      }));
    }
    propDefs.push(def);
  }

  const baseFileAbs = await ensureUniquePath(path.join(vaultPath, `${baseName}.base`));
  const baseRel = toRelId(vaultPath, baseFileAbs);
  const normalized: BaseConfig = normalizeBaseConfig(
    {
      name: baseName,
      sourceFolder: folderRel,
      properties: propDefs,
      views: [
        {
          id: 'table',
          name: 'Table',
          type: 'table',
          filters: [],
          sorts: [],
          hiddenProperties: [],
          calculations: {},
        },
      ],
    },
    baseRel,
    baseName,
    propDefs,
    { filePath: baseRel, defaultSourceFolder: folderRel }
  );
  await fs.writeFile(baseFileAbs, serializeBaseFileContent(normalized), 'utf8');

  const createdNoteIds: string[] = [];
  for (let r = 0; r < dataRows.length; r += 1) {
    const row = dataRows[r];
    const title = sanitizeFileName(row[0] || `Record ${r + 1}`);
    const fm: NoteFrontmatter = { title };
    for (let c = 0; c < propDefs.length; c += 1) {
      const def = propDefs[c];
      const val = (row[c + 1] ?? '').trim();
      if (!val) continue;
      if (def.type === 'number') fm[def.key] = Number(val);
      else if (def.type === 'checkbox') fm[def.key] = /^(true|yes|evet)$/i.test(val);
      else fm[def.key] = val;
    }
    const noteAbs = await ensureUniquePath(path.join(folderAbs, `${title}.md`));
    await fs.writeFile(noteAbs, serializeNoteWithFrontmatter(fm, `# ${title}\n`), 'utf8');
    createdNoteIds.push(toRelId(vaultPath, noteAbs));
  }

  return { createdNoteIds, createdBaseIds: [baseRel], errors: [] };
}

// ---------------- 2. HTML IMPORTER ----------------
function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function htmlToMarkdown(html: string): { title: string; markdown: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const rawTitle = decodeHtmlEntities((titleMatch?.[1] || h1Match?.[1] || '').replace(/<[^>]+>/g, '').trim());

  let body = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<head[\s\S]*?<\/head>/gi, '');

  body = body
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl, inner) => `\n\n${'#'.repeat(Number(lvl))} ${inner.trim()}\n\n`)
    .replace(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/gi, (_, code) => `\n\n\`\`\`\n${code}\n\`\`\`\n\n`)
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => `\n\n> ${inner.trim()}\n\n`)
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `\n- ${inner.trim()}`)
    .replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner) => `**${inner}**`)
    .replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner) => `*${inner}*`)
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) => `\`${inner}\``)
    .replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, inner) => `[${inner.trim()}](${href})`)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|tr)>/gi, '\n\n')
    .replace(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi, (_, inner) => `| ${inner.trim()} `)
    .replace(/<[^>]+>/g, '');

  const markdown = decodeHtmlEntities(body)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { title: rawTitle, markdown };
}

// ---------------- 3. DOCX IMPORTER (Pure Node ZIP + XML) ----------------
function extractZipEntry(buf: Buffer, entryName: string): Buffer | null {
  // Locate End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return null;
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  let pos = cdOffset;
  for (let e = 0; e < totalEntries; e += 1) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) break;
    const compression = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;
    if (name !== entryName) continue;

    if (buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) return null;
    const lhNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const lhExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const compressed = buf.subarray(dataStart, dataStart + compSize);
    if (compression === 0) return compressed;
    if (compression === 8) return zlib.inflateRawSync(compressed);
    return null;
  }
  return null;
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function docxXmlToMarkdown(xml: string): string {
  const paragraphs = xml.match(/<w:p[\s>][\s\S]*?<\/w:p>/g) || [];
  const out: string[] = [];
  for (const p of paragraphs) {
    const styleMatch = p.match(/<w:pStyle\s+w:val="([^"]+)"/);
    const style = styleMatch?.[1] || '';
    const isList = /<w:numPr[\s>]/.test(p);
    const runs = p.match(/<w:r[\s>][\s\S]*?<\/w:r>/g) || [];
    let line = '';
    for (const r of runs) {
      const texts = Array.from(r.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)).map((m) =>
        decodeXmlEntities(m[1])
      );
      let chunk = texts.join('');
      if (!chunk) continue;
      const isBold = /<w:b(?:\s|\/|>)/.test(r) && !/<w:b\s+w:val="false"/.test(r);
      const isItalic = /<w:i(?:\s|\/|>)/.test(r) && !/<w:i\s+w:val="false"/.test(r);
      if (isBold && isItalic) chunk = `***${chunk}***`;
      else if (isBold) chunk = `**${chunk}**`;
      else if (isItalic) chunk = `*${chunk}*`;
      line += chunk;
    }
    line = line.trim();
    if (!line) continue;
    if (/^Heading1$/i.test(style)) out.push(`# ${line}`);
    else if (/^Heading2$/i.test(style)) out.push(`## ${line}`);
    else if (/^Heading3$/i.test(style)) out.push(`### ${line}`);
    else if (/^Title$/i.test(style)) out.push(`# ${line}`);
    else if (isList) out.push(`- ${line}`);
    else out.push(line);
  }
  return out.join('\n\n');
}

// ---------------- 4. PDF IMPORTER (Pure Node Stream Extractor) ----------------
function extractTextFromPdfBuffer(buf: Buffer): string {
  const chunks: string[] = [];
  const rawStr = buf.toString('latin1');
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;

  const extractTjFromContent = (content: string) => {
    const textBlocks = content.match(/BT[\s\S]*?ET/g) || [content];
    for (const block of textBlocks) {
      const lines: string[] = [];
      const tjMatches = block.matchAll(/\(([^()]*(?:\\.[^()]*)*)\)\s*Tj/g);
      for (const m of tjMatches) {
        lines.push(m[1].replace(/\\([()\\])/g, '$1').replace(/\\n/g, '\n'));
      }
      const tjArrMatches = block.matchAll(/\[([\s\S]*?)\]\s*TJ/g);
      for (const arr of tjArrMatches) {
        const inner = Array.from(arr[1].matchAll(/\(([^()]*(?:\\.[^()]*)*)\)/g))
          .map((m) => m[1].replace(/\\([()\\])/g, '$1'))
          .join('');
        if (inner) lines.push(inner);
      }
      const joined = lines.join(' ').replace(/\s+/g, ' ').trim();
      if (joined) chunks.push(joined);
    }
  };

  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(rawStr)) !== null) {
    const streamData = Buffer.from(match[1], 'latin1');
    try {
      const inflated = zlib.inflateSync(streamData).toString('latin1');
      extractTjFromContent(inflated);
    } catch {
      extractTjFromContent(match[1]);
    }
  }

  return chunks.join('\n\n').trim();
}

export async function importFilesIntoVault(
  vaultPath: string,
  kind: ImportFileKind,
  filePaths: string[]
): Promise<ImportResult> {
  const createdNoteIds: string[] = [];
  const createdBaseIds: string[] = [];
  const errors: string[] = [];

  for (const fp of filePaths) {
    try {
      if (kind === 'csv') {
        const res = await importCsvFile(vaultPath, fp);
        createdNoteIds.push(...res.createdNoteIds);
        createdBaseIds.push(...res.createdBaseIds);
        errors.push(...res.errors);
        continue;
      }

      const fileTitle = sanitizeFileName(path.basename(fp, path.extname(fp)));
      let markdown = '';
      let noteTitle = fileTitle;

      if (kind === 'markdown') {
        const raw = await fs.readFile(fp, 'utf8');
        const targetAbs = await ensureUniquePath(path.join(vaultPath, `${fileTitle}.md`));
        await fs.writeFile(targetAbs, raw, 'utf8');
        createdNoteIds.push(toRelId(vaultPath, targetAbs));
        continue;
      }

      if (kind === 'html') {
        const raw = await fs.readFile(fp, 'utf8');
        const parsed = htmlToMarkdown(raw);
        noteTitle = sanitizeFileName(parsed.title || fileTitle);
        markdown = parsed.markdown;
      } else if (kind === 'docx') {
        const buf = await fs.readFile(fp);
        const xmlBuf = extractZipEntry(buf, 'word/document.xml');
        if (!xmlBuf) {
          errors.push(`Could not read DOCX content: ${path.basename(fp)}`);
          continue;
        }
        markdown = docxXmlToMarkdown(xmlBuf.toString('utf8'));
      } else if (kind === 'pdf') {
        const buf = await fs.readFile(fp);
        markdown = extractTextFromPdfBuffer(buf);
        if (!markdown) {
          markdown = `> Imported PDF: \`${path.basename(fp)}\` (no extractable text layer found — scanned/image PDF).`;
        }
      }

      const targetAbs = await ensureUniquePath(path.join(vaultPath, `${noteTitle}.md`));
      const content = serializeNoteWithFrontmatter({ title: noteTitle }, markdown);
      await fs.writeFile(targetAbs, content, 'utf8');
      createdNoteIds.push(toRelId(vaultPath, targetAbs));
    } catch (err) {
      errors.push(
        `${path.basename(fp)}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  return { createdNoteIds, createdBaseIds, errors };
}

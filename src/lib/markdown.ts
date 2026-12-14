import { marked } from 'marked';
import type { Node as PMNode } from '@tiptap/pm/model';
import { decodeHtmlEntities, parseWikilinkInner } from '@shared/frontmatter';

marked.setOptions({
  gfm: true,
  breaks: false,
});

function escapeAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderWikilinkSpan(rawInner: string, fallback: string): string {
  const parsed = parseWikilinkInner(rawInner);
  if (!parsed) return fallback;
  const escapedTarget = escapeAttr(parsed.target);
  const escapedLabel = escapeAttr(parsed.label);
  return `<span data-type="wikilink" data-target="${escapedTarget}" data-label="${escapedLabel}">${escapedLabel}</span>`;
}

function replaceInlineTokensOutsideCode(line: string): string {
  // Preserve inline code spans (`...`) and existing HTML tags (<...>)
  const segments = line.split(/(`+[^`]*`+|<[^>]+>)/g);
  return segments
    .map((seg) => {
      if (!seg || seg.startsWith('`') || seg.startsWith('<')) return seg;
      let next = seg.replace(/\[\[([^\]]+)\]\]/g, (full, inner: string) =>
        renderWikilinkSpan(inner, full)
      );
      next = next.replace(
        /@\[([^\]]+)\]\((member|date|base):([^)]+)\)/g,
        (_m, label: string, kind: string, id: string) => {
          const cleanLabel = decodeHtmlEntities(label).trim();
          const cleanId = decodeHtmlEntities(id).trim();
          const display = kind === 'base' ? cleanLabel : `@${cleanLabel}`;
          return `<span data-type="mention" data-mention-kind="${escapeAttr(kind)}" data-mention-id="${escapeAttr(cleanId)}" data-mention-label="${escapeAttr(cleanLabel)}">${escapeAttr(display)}</span>`;
        }
      );
      return next;
    })
    .join('');
}

function preprocessObsidianSyntax(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const output: string[] = [];
  let i = 0;
  let inCodeFence = false;

  while (i < lines.length) {
    const line = lines[i];

    // Embedded Inline/Linked Base: ```kalem-base (or legacy ```terracota-base)\nsource: Projeler\nview: proj-gallery\n```
    if (/^```(?:kalem|terracota)-base\s*$/i.test(line.trim())) {
      const cfgLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        cfgLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing ```
      let source = '';
      let viewId = '';
      let filter = '';
      let viewsJson = '';
      for (const l of cfgLines) {
        const m = l.match(/^\s*(source|view|filter|views)\s*:\s*(.*)$/i);
        if (!m) continue;
        const k = m[1].toLowerCase();
        const v = m[2].trim();
        if (k === 'source') source = v;
        else if (k === 'view') viewId = v;
        else if (k === 'filter') filter = v;
        else if (k === 'views') viewsJson = v;
      }
      output.push(
        `<div data-type="inline-base" data-source="${escapeAttr(source)}" data-view-id="${escapeAttr(viewId)}" data-filter="${escapeAttr(filter)}" data-views="${escapeAttr(viewsJson)}"></div>`
      );
      continue;
    }

    // Standalone image line: ![alt](src) or ![alt](src "crop=x,y,w,h")
    const imgMatch = line
      .trim()
      .match(/^!\[([^\]]*)\]\(([^\s)]+)(?:\s+"crop=([^"]+)")?\)$/);
    if (imgMatch) {
      const cropAttr = imgMatch[3]
        ? ` data-crop="${escapeAttr(imgMatch[3].trim())}"`
        : '';
      output.push(
        `<div data-type="image-block" data-alt="${escapeAttr(imgMatch[1])}" data-src="${escapeAttr(imgMatch[2])}"${cropAttr}></div>`
      );
      i += 1;
      continue;
    }

    // Standalone file attachment line: [file: filename](_assets/...) or legacy clip-prefix
    const fileMatch = line
      .trim()
      .match(/^\[(?:file:|\u{1F4CE})\s*([^\]]+)\]\(([^)]+)\)$/u);
    if (fileMatch) {
      output.push(
        `<div data-type="file-attachment" data-name="${escapeAttr(fileMatch[1].trim())}" data-src="${escapeAttr(fileMatch[2].trim())}"></div>`
      );
      i += 1;
      continue;
    }

    if (line.trim().startsWith('```')) {
      inCodeFence = !inCodeFence;
      output.push(line);
      i += 1;
      continue;
    }

    if (inCodeFence) {
      output.push(line);
      i += 1;
      continue;
    }

    // Multi-column Notion block:
    // :::columns
    // :::column
    // ...
    // :::column
    // ...
    // :::
    if (/^:::columns\s*$/i.test(line.trim())) {
      i += 1;
      const colChunks: string[][] = [];
      let currentCol: string[] | null = null;
      while (i < lines.length && !/^:::\s*$/.test(lines[i].trim())) {
        if (/^:::column\s*$/i.test(lines[i].trim())) {
          currentCol = [];
          colChunks.push(currentCol);
        } else {
          if (!currentCol) {
            currentCol = [];
            colChunks.push(currentCol);
          }
          currentCol.push(lines[i]);
        }
        i += 1;
      }
      if (i < lines.length && /^:::\s*$/.test(lines[i].trim())) {
        i += 1; // skip closing :::
      }
      const colsHtml = (colChunks.length > 0 ? colChunks : [[''], ['']])
        .map((chunk) => {
          const colMd = chunk.join('\n').trim();
          const colPre = colMd ? preprocessObsidianSyntax(colMd) : '';
          const colHtml = colPre ? (marked.parse(colPre) as string) : '<p></p>';
          return `<div data-type="column">${colHtml}</div>`;
        })
        .join('');
      output.push(`<div data-type="columns">${colsHtml}</div>`);
      continue;
    }

    // Obsidian Callout: > [!tip] Optional Title  or  > [!note|icon=...] Optional Title
    const calloutMatch = line.match(
      /^>\s*\[!(note|info|tip|warning)(?:\|icon=([^\]\s]+))?\]\s*(.*)$/i
    );
    if (calloutMatch) {
      const calloutType = calloutMatch[1].toLowerCase();
      const calloutIcon = calloutMatch[2] || '';
      const title = calloutMatch[3].trim();
      const bodyLines: string[] = [];
      i += 1;
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        bodyLines.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      const innerHtml = marked.parse(
        bodyLines.map(replaceInlineTokensOutsideCode).join('\n') || ' '
      ) as string;
      const iconAttr = calloutIcon
        ? ` data-callout-icon="${escapeAttr(calloutIcon)}"`
        : '';
      output.push(
        `<div data-type="callout" data-callout-type="${escapeAttr(calloutType)}"${iconAttr} data-title="${escapeAttr(title)}">${innerHtml}</div>`
      );
      continue;
    }

    // Toggle block: <details><summary>Title</summary> ... </details>
    if (line.trim().toLowerCase().startsWith('<details')) {
      const blockLines: string[] = [line];
      i += 1;
      while (i < lines.length && !lines[i].trim().toLowerCase().includes('</details>')) {
        blockLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        blockLines.push(lines[i]);
        i += 1;
      }
      const joined = blockLines.join('\n');
      const summaryMatch = joined.match(/<summary>([\s\S]*?)<\/summary>/i);
      const summary = summaryMatch ? summaryMatch[1].trim() : 'Detaylar';
      const innerMd = joined
        .replace(/<details[^>]*>/i, '')
        .replace(/<\/details>/i, '')
        .replace(/<summary>[\s\S]*?<\/summary>/i, '')
        .trim();
      const innerHtml = marked.parse(
        innerMd
          .split(/\r?\n/)
          .map(replaceInlineTokensOutsideCode)
          .join('\n') || ' '
      ) as string;
      output.push(
        `<div data-type="toggle" data-summary="${escapeAttr(summary)}">${innerHtml}</div>`
      );
      continue;
    }

    output.push(replaceInlineTokensOutsideCode(line));
    i += 1;
  }

  return output.join('\n');
}

function transformInlineTokensInHtml(html: string): string {
  // Replace wikilinks and ==highlight== only outside HTML tags and <code>/<pre> blocks
  const parts = html.split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>|<[^>]+>)/gi);
  return parts
    .map((part) => {
      if (part.startsWith('<')) return part;
      let next = part.replace(/\[\[([^\]]+)\]\]/g, (full, inner: string) =>
        renderWikilinkSpan(inner, full)
      );
      // Structured user, date & base mentions: @[Label](member|date|base:id)
      next = next.replace(
        /@\[([^\]]+)\]\((member|date|base):([^)]+)\)/g,
        (_m, label: string, kind: string, id: string) => {
          const cleanLabel = decodeHtmlEntities(label).trim();
          const cleanId = decodeHtmlEntities(id).trim();
          const display = kind === 'base' ? cleanLabel : `@${cleanLabel}`;
          return `<span data-type="mention" data-mention-kind="${escapeAttr(kind)}" data-mention-id="${escapeAttr(cleanId)}" data-mention-label="${escapeAttr(cleanLabel)}">${escapeAttr(display)}</span>`;
        }
      );
      next = next.replace(/==([^=\n]+)==/g, '<mark>$1</mark>');
      return next;
    })
    .join('');
}

function convertMarkedTaskListsToTipTap(html: string): string {
  // Marked outputs: <ul><li><input checked="" disabled="" type="checkbox"> Text</li></ul>
  if (!html.includes('type="checkbox"')) return html;

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const checkboxes = doc.querySelectorAll('li > input[type="checkbox"], li > p > input[type="checkbox"]');
  checkboxes.forEach((input) => {
    const li = input.closest('li');
    const ul = li?.parentElement;
    if (!li || !ul || ul.tagName !== 'UL') return;

    ul.setAttribute('data-type', 'taskList');
    const isChecked = input.hasAttribute('checked');
    li.setAttribute('data-type', 'taskItem');
    li.setAttribute('data-checked', isChecked ? 'true' : 'false');
    input.remove();

    // Trim leading whitespace left after removing checkbox
    if (li.firstChild && li.firstChild.nodeType === Node.TEXT_NODE) {
      li.firstChild.textContent = (li.firstChild.textContent || '').replace(/^\s+/, '');
    } else if (
      li.firstElementChild?.tagName === 'P' &&
      li.firstElementChild.firstChild?.nodeType === Node.TEXT_NODE
    ) {
      li.firstElementChild.firstChild.textContent = (
        li.firstElementChild.firstChild.textContent || ''
      ).replace(/^\s+/, '');
    }
  });

  return doc.body.innerHTML;
}

function applyBlockStyleCommentsInHtml(html: string): string {
  if (!html.includes('block-style:')) return html;
  return html.replace(
    /(?:<p>\s*)?<!--\s*block-style:\s*([^>]+?)\s*-->(?:\s*<\/p>)?\s*<([a-zA-Z0-9-]+)([^>]*)>/g,
    (_match, spec: string, tag: string, attrs: string) => {
      const extra: string[] = [];
      const colorMatch = spec.match(/\bcolor=([a-z]+)\b/i);
      const bgMatch = spec.match(/\bbg=([a-z]+)\b/i);
      if (colorMatch) {
        extra.push(`data-block-color="${escapeAttr(colorMatch[1].toLowerCase())}"`);
      }
      if (bgMatch) {
        extra.push(`data-block-bg="${escapeAttr(bgMatch[1].toLowerCase())}"`);
      }
      if (extra.length === 0) return `<${tag}${attrs}>`;
      return `<${tag} ${extra.join(' ')}${attrs}>`;
    }
  );
}

export function markdownToHtml(markdown: string): string {
  if (!markdown || !markdown.trim()) return '<p></p>';
  const preprocessed = preprocessObsidianSyntax(markdown);
  const rawHtml = marked.parse(preprocessed) as string;
  const withInline = transformInlineTokensInHtml(rawHtml);
  const withTasks = convertMarkedTaskListsToTipTap(withInline);
  return applyBlockStyleCommentsInHtml(withTasks);
}

// ---------- ProseMirror Document -> Clean Markdown Serializer ----------

function serializeInlineContent(node: PMNode): string {
  let result = '';
  node.forEach((child) => {
    if (child.type.name === 'text') {
      let text = child.text || '';
      const marks = child.marks;

      // Apply code mark first (do not nest formatting inside inline code)
      const hasCode = marks.some((m) => m.type.name === 'code');
      if (hasCode) {
        result += `\`${text}\``;
        return;
      }

      for (const mark of marks) {
        switch (mark.type.name) {
          case 'bold':
            text = `**${text}**`;
            break;
          case 'italic':
            text = `*${text}*`;
            break;
          case 'strike':
            text = `~~${text}~~`;
            break;
          case 'highlight':
            text = `==${text}==`;
            break;
          case 'textColor':
            if (mark.attrs.color) {
              text = `<span data-text-color="${escapeAttr(String(mark.attrs.color))}">${text}</span>`;
            }
            break;
          case 'textBg':
            if (mark.attrs.bg) {
              text = `<span data-bg-color="${escapeAttr(String(mark.attrs.bg))}">${text}</span>`;
            }
            break;
          case 'link':
            text = `[${text}](${mark.attrs.href || ''})`;
            break;
          default:
            break;
        }
      }
      result += text;
    } else if (child.type.name === 'wikilink') {
      const target = String(child.attrs.target || '').trim();
      const label = String(child.attrs.label || '').trim();
      if (label && label !== target) {
        result += `[[${target}|${label}]]`;
      } else {
        result += `[[${target}]]`;
      }
    } else if (child.type.name === 'mention') {
      const kind = String(child.attrs.kind || 'member');
      const id = String(child.attrs.id || '').trim();
      const label = String(child.attrs.label || id).trim();
      result += `@[${label}](${kind}:${id})`;
    } else if (child.type.name === 'hardBreak') {
      result += '  \n';
    }
  });
  return result;
}

function formatBlockStylePrefix(node: PMNode, indent: string): string {
  const parts: string[] = [];
  if (node.attrs?.blockColor) parts.push(`color=${String(node.attrs.blockColor)}`);
  if (node.attrs?.blockBg) parts.push(`bg=${String(node.attrs.blockBg)}`);
  if (parts.length === 0) return '';
  return `${indent}<!-- block-style: ${parts.join(' ')} -->\n`;
}

function serializeBlocks(node: PMNode, indent = ''): string {
  const blocks: string[] = [];

  node.forEach((child) => {
    const stylePrefix = formatBlockStylePrefix(child, indent);
    const pushBlock = (body: string) => {
      blocks.push(stylePrefix ? `${stylePrefix}${body}` : body);
    };

    switch (child.type.name) {
      case 'paragraph': {
        const text = serializeInlineContent(child);
        pushBlock(indent + text);
        break;
      }
      case 'heading': {
        const level = Math.min(Math.max(Number(child.attrs.level) || 1, 1), 6);
        pushBlock(`${indent}${'#'.repeat(level)} ${serializeInlineContent(child)}`);
        break;
      }
      case 'bulletList': {
        const items: string[] = [];
        child.forEach((li) => {
          items.push(serializeListItem(li, `${indent}- `, `${indent}  `));
        });
        pushBlock(items.join('\n'));
        break;
      }
      case 'orderedList': {
        const items: string[] = [];
        let idx = Number(child.attrs.start) || 1;
        child.forEach((li) => {
          items.push(serializeListItem(li, `${indent}${idx}. `, `${indent}   `));
          idx += 1;
        });
        pushBlock(items.join('\n'));
        break;
      }
      case 'taskList': {
        const items: string[] = [];
        child.forEach((ti) => {
          const check = ti.attrs.checked ? 'x' : ' ';
          items.push(serializeListItem(ti, `${indent}- [${check}] `, `${indent}  `));
        });
        pushBlock(items.join('\n'));
        break;
      }
      case 'blockquote': {
        const inner = serializeBlocks(child, '');
        const quoted = inner
          .split('\n')
          .map((l) => `${indent}> ${l}`)
          .join('\n');
        pushBlock(quoted);
        break;
      }
      case 'callout': {
        const calloutType = String(child.attrs.calloutType || 'note');
        const calloutIcon = String(child.attrs.icon || '').trim();
        const title = String(child.attrs.title || '').trim();
        const inner = serializeBlocks(child, '');
        const bodyLines = inner
          .split('\n')
          .map((l) => `${indent}> ${l}`)
          .join('\n');
        const tag = calloutIcon ? `${calloutType}|icon=${calloutIcon}` : calloutType;
        const header = title
          ? `${indent}> [!${tag}] ${title}`
          : `${indent}> [!${tag}]`;
        pushBlock(`${header}\n${bodyLines}`);
        break;
      }
      case 'columns': {
        const colBlocks: string[] = [];
        child.forEach((col) => {
          if (col.type.name === 'column') {
            const inner = serializeBlocks(col, '');
            colBlocks.push(`:::column\n${inner}`);
          }
        });
        blocks.push(`:::columns\n${colBlocks.join('\n')}\n:::`);
        break;
      }
      case 'toggle': {
        const summary = String(child.attrs.summary || 'Detaylar');
        const inner = serializeBlocks(child, '');
        pushBlock(`${indent}<details>\n<summary>${summary}</summary>\n\n${inner}\n\n</details>`);
        break;
      }
      case 'codeBlock': {
        const lang = String(child.attrs.language || '');
        const code = child.textContent;
        blocks.push(`${indent}\`\`\`${lang}\n${code}\n${indent}\`\`\``);
        break;
      }
      case 'horizontalRule': {
        blocks.push(`${indent}---`);
        break;
      }
      case 'table': {
        blocks.push(serializeTable(child));
        break;
      }
      case 'inlineBase': {
        const lines: string[] = [];
        if (child.attrs.source) lines.push(`source: ${child.attrs.source}`);
        if (child.attrs.viewId) lines.push(`view: ${child.attrs.viewId}`);
        if (child.attrs.filter) lines.push(`filter: ${child.attrs.filter}`);
        if (child.attrs.viewsJson) lines.push(`views: ${child.attrs.viewsJson}`);
        blocks.push(`${indent}\`\`\`kalem-base\n${lines.join('\n')}\n${indent}\`\`\``);
        break;
      }
      case 'imageBlock': {
        const src = String(child.attrs.src || '');
        const alt = String(child.attrs.alt || '');
        const crop = String(child.attrs.crop || '').trim();
        blocks.push(
          crop ? `${indent}![${alt}](${src} "crop=${crop}")` : `${indent}![${alt}](${src})`
        );
        break;
      }
      case 'fileAttachment': {
        const src = String(child.attrs.src || '');
        const name = String(child.attrs.name || 'Dosya');
        blocks.push(`${indent}[file: ${name}](${src})`);
        break;
      }
      default: {
        const fallback = serializeInlineContent(child);
        if (fallback) blocks.push(indent + fallback);
        break;
      }
    }
  });

  return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

function serializeListItem(li: PMNode, prefix: string, nestedIndent: string): string {
  const parts: string[] = [];
  let isFirst = true;

  li.forEach((child) => {
    if (child.type.name === 'paragraph') {
      const text = serializeInlineContent(child);
      if (isFirst) {
        parts.push(`${prefix}${text}`);
        isFirst = false;
      } else {
        parts.push(`${nestedIndent}${text}`);
      }
    } else if (
      child.type.name === 'bulletList' ||
      child.type.name === 'orderedList' ||
      child.type.name === 'taskList'
    ) {
      const nested = serializeBlocks(
        // Wrap single list in pseudo-iteration
        {
          forEach: (cb: (n: PMNode) => void) => cb(child),
        } as unknown as PMNode,
        nestedIndent
      );
      parts.push(nested);
    } else {
      const other = serializeInlineContent(child);
      if (isFirst) {
        parts.push(`${prefix}${other}`);
        isFirst = false;
      } else {
        parts.push(`${nestedIndent}${other}`);
      }
    }
  });

  return parts.join('\n');
}

function splitGfmTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) {
    trimmed = trimmed.slice(0, -1);
  }
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i += 1;
      continue;
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

export type MarkdownTableAlign = 'left' | 'center' | 'right' | null;

function parseGfmSeparatorLine(line: string): MarkdownTableAlign[] | null {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.includes('|')) return null;
  const cells = splitGfmTableRow(trimmed);
  if (cells.length === 0) return null;
  const alignments: MarkdownTableAlign[] = [];
  for (const cell of cells) {
    if (!/^:?-{3,}:?$/.test(cell)) return null;
    const startsColon = cell.startsWith(':');
    const endsColon = cell.endsWith(':');
    if (startsColon && endsColon) alignments.push('center');
    else if (startsColon) alignments.push('left');
    else if (endsColon) alignments.push('right');
    else alignments.push(null);
  }
  return alignments;
}

export function parseMarkdownTableHeaderPair(
  headerLine: string,
  separatorLine: string
): { headers: string[]; alignments: MarkdownTableAlign[] } | null {
  if (!headerLine.includes('|') || !separatorLine.includes('|')) return null;
  const alignments = parseGfmSeparatorLine(separatorLine);
  if (!alignments) return null;
  const headers = splitGfmTableRow(headerLine);
  if (headers.length === 0 || headers.length !== alignments.length) return null;
  return { headers, alignments };
}

export function containsMarkdownTable(text: string): boolean {
  if (!text || !text.includes('|')) return false;
  const lines = text.split(/\r?\n/);
  let inCodeFence = false;
  for (let i = 0; i < lines.length - 1; i += 1) {
    if (lines[i].trim().startsWith('```')) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    if (lines[i + 1].trim().startsWith('```')) continue;
    if (parseMarkdownTableHeaderPair(lines[i], lines[i + 1])) {
      return true;
    }
  }
  return false;
}

function serializeTableCell(cell: PMNode): string {
  const raw = serializeBlocks(cell, '').trim();
  if (!raw) return '';
  return raw
    .replace(/ {2,}\n/g, '<br>')
    .replace(/\n{2,}/g, '<br>')
    .replace(/\n/g, '<br>')
    .replace(/\|/g, '\\|')
    .trim();
}

function serializeTable(table: PMNode): string {
  const rows: string[][] = [];
  const colAligns: MarkdownTableAlign[] = [];

  table.forEach((row) => {
    if (row.type.name !== 'tableRow') return;
    const cells: string[] = [];
    let colIdx = 0;
    row.forEach((cell) => {
      const colspan = Math.max(1, Number(cell.attrs?.colspan) || 1);
      const cellAlign = cell.attrs?.textAlign as MarkdownTableAlign | undefined;
      if (cellAlign && !colAligns[colIdx]) {
        colAligns[colIdx] = cellAlign;
      }
      cells.push(serializeTableCell(cell));
      for (let span = 1; span < colspan; span += 1) {
        cells.push('');
      }
      colIdx += colspan;
    });
    rows.push(cells);
  });

  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  if (colCount === 0) return '';

  const normalize = (row: string[]) => {
    const padded = [...row];
    while (padded.length < colCount) padded.push('');
    return `| ${padded.join(' | ')} |`;
  };

  const sepCells = Array.from({ length: colCount }, (_, idx) => {
    const align = colAligns[idx] || null;
    if (align === 'center') return ':---:';
    if (align === 'left') return ':---';
    if (align === 'right') return '---:';
    return '---';
  });

  const header = normalize(rows[0]);
  const separator = `| ${sepCells.join(' | ')} |`;
  const body = rows.slice(1).map(normalize);
  return [header, separator, ...body].join('\n');
}

export function tiptapDocToMarkdown(doc: PMNode): string {
  return serializeBlocks(doc);
}

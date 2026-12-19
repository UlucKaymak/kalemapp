import { marked } from 'marked';
import type { Node as PMNode } from '@tiptap/pm/model';
import { decodeHtmlEntities, parseWikilinkInner } from '@shared/frontmatter';
import { classifyHrefKind } from '@shared/linkKind';
import {
  clampListIndent,
  computeOrderedNumbersForSiblings,
  isKalemListBlockName,
} from '../components/editor/extensions/KalemListBlocks';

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
  const headingAttr = parsed.heading
    ? ` data-heading="${escapeAttr(parsed.heading)}"`
    : '';
  return `<span data-type="wikilink" data-target="${escapedTarget}"${headingAttr} data-label="${escapedLabel}">${escapedLabel}</span>`;
}

function replaceInlineTokensOutsideCode(line: string): string {
  // Preserve inline code spans (``...`` and `...`) and existing HTML tags (<...>)
  const segments = line.split(/(``(?:(?!``).)+``|`[^`]+`|<[^>]+>)/g);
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

export function parseKalemBaseContent(raw: string): {
  source: string;
  viewId: string;
  filter: string;
  viewsJson: string;
} {
  let source = '';
  let viewId = '';
  let filter = '';
  let viewsJson = '';
  for (const l of raw.split(/\r?\n/)) {
    const m = l.match(/^\s*(source|view|filter|views)\s*:\s*(.*)$/i);
    if (!m) continue;
    const k = m[1].toLowerCase();
    const v = m[2].trim();
    if (k === 'source') source = v;
    else if (k === 'view') viewId = v;
    else if (k === 'filter') filter = v;
    else if (k === 'views') viewsJson = v;
  }
  return { source, viewId, filter, viewsJson };
}

export function parseKalemBookmarkContent(raw: string): {
  url: string;
  title: string;
  description: string;
  image: string;
  favicon: string;
  siteName: string;
} {
  let url = '';
  let title = '';
  let description = '';
  let image = '';
  let favicon = '';
  let siteName = '';
  for (const l of raw.split(/\r?\n/)) {
    const m = l.match(
      /^\s*(url|title|description|image|favicon|site|siteName)\s*:\s*(.*)$/i
    );
    if (!m) continue;
    const k = m[1].toLowerCase();
    const v = m[2].trim();
    if (k === 'url') url = v;
    else if (k === 'title') title = v;
    else if (k === 'description') description = v;
    else if (k === 'image') image = v;
    else if (k === 'favicon') favicon = v;
    else if (k === 'site' || k === 'sitename') siteName = v;
  }
  return { url, title, description, image, favicon, siteName };
}

export function parseKalemEmbedContent(raw: string): {
  url: string;
  caption: string;
  height: number;
} {
  let url = '';
  let caption = '';
  let height = 0;
  for (const l of raw.split(/\r?\n/)) {
    const m = l.match(/^\s*(url|caption|height|h)\s*:\s*(.*)$/i);
    if (!m) continue;
    const k = m[1].toLowerCase();
    const v = m[2].trim();
    if (k === 'url') url = v;
    else if (k === 'caption') caption = v;
    else if (k === 'height' || k === 'h') {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) height = Math.round(n);
    }
  }
  return { url, caption, height };
}

function isClosingFenceLine(line: string, fenceChar: string, fenceLen: number): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith(fenceChar.repeat(fenceLen))) return false;
  return new RegExp(`^\\${fenceChar}{${fenceLen},}\\s*$`).test(trimmed);
}

function preprocessMarkdownSyntax(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const output: string[] = [];
  let i = 0;
  let inCodeFence = false;
  let activeFenceChar = '`';
  let activeFenceLen = 3;

  const pushBlockHtml = (html: string) => {
    if (output.length > 0 && output[output.length - 1] !== '') {
      output.push('');
    }
    output.push(html);
    output.push('');
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmedLine = line.trim();

    if (inCodeFence) {
      if (isClosingFenceLine(trimmedLine, activeFenceChar, activeFenceLen)) {
        inCodeFence = false;
      }
      output.push(line);
      i += 1;
      continue;
    }

    // Embedded Inline/Linked Base: ```kalem-base (or legacy ```terracota-base)
    const baseFenceMatch = trimmedLine.match(/^(`{3,}|~{3,})(?:kalem|terracota)-base\s*$/i);
    if (baseFenceMatch) {
      const fenceChar = baseFenceMatch[1][0];
      const fenceLen = baseFenceMatch[1].length;
      const cfgLines: string[] = [];
      i += 1;
      while (i < lines.length && !isClosingFenceLine(lines[i], fenceChar, fenceLen)) {
        cfgLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence
      const { source, viewId, filter, viewsJson } = parseKalemBaseContent(
        cfgLines.join('\n')
      );
      pushBlockHtml(
        `<div data-type="inline-base" data-source="${escapeAttr(source)}" data-view-id="${escapeAttr(viewId)}" data-filter="${escapeAttr(filter)}" data-views="${escapeAttr(viewsJson)}"></div>`
      );
      continue;
    }

    // Embedded Bookmark card: ```kalem-bookmark\nurl: ...\ntitle: ...\n```
    const bookmarkFenceMatch = trimmedLine.match(
      /^(`{3,}|~{3,})(?:kalem|terracota)-bookmark\s*$/i
    );
    if (bookmarkFenceMatch) {
      const fenceChar = bookmarkFenceMatch[1][0];
      const fenceLen = bookmarkFenceMatch[1].length;
      const cfgLines: string[] = [];
      i += 1;
      while (i < lines.length && !isClosingFenceLine(lines[i], fenceChar, fenceLen)) {
        cfgLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence
      const { url, title, description, image, favicon, siteName } =
        parseKalemBookmarkContent(cfgLines.join('\n'));
      pushBlockHtml(
        `<div data-type="bookmark-block" data-url="${escapeAttr(url)}" data-title="${escapeAttr(title)}" data-description="${escapeAttr(description)}" data-image="${escapeAttr(image)}" data-favicon="${escapeAttr(favicon)}" data-site-name="${escapeAttr(siteName)}"></div>`
      );
      continue;
    }

    // Embedded Fenced Embed block: ```kalem-embed\nurl: ...\ncaption: ...\nheight: 420\n```
    const embedFenceMatch = trimmedLine.match(
      /^(`{3,}|~{3,})(?:kalem|terracota)-embed\s*$/i
    );
    if (embedFenceMatch) {
      const fenceChar = embedFenceMatch[1][0];
      const fenceLen = embedFenceMatch[1].length;
      const cfgLines: string[] = [];
      i += 1;
      while (i < lines.length && !isClosingFenceLine(lines[i], fenceChar, fenceLen)) {
        cfgLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence
      const { url, caption, height } = parseKalemEmbedContent(cfgLines.join('\n'));
      const heightAttr = height > 0 ? ` data-height="${escapeAttr(String(height))}"` : '';
      pushBlockHtml(
        `<div data-type="embed-block" data-url="${escapeAttr(url)}" data-caption="${escapeAttr(caption)}"${heightAttr}></div>`
      );
      continue;
    }

      // Standalone image line: ![alt](src) or ![alt](src "crop=...;width=...") (supports spaces in src)
    const imgMatch = trimmedLine.match(/^!\[([^\]]*)\]\((.+)\)$/);
    if (imgMatch) {
      let imgSrc = imgMatch[2].trim();
      let cropVal = '';
      let widthVal = '';
      const metaSuffix = imgSrc.match(/^(.*?)\s+"([^"]+)"$/);
      if (metaSuffix && /(?:^|[;\s])(?:crop|width)=/.test(metaSuffix[2])) {
        imgSrc = metaSuffix[1].trim();
        for (const part of metaSuffix[2].split(';')) {
          const cleanPart = part.trim();
          if (cleanPart.startsWith('crop=')) cropVal = cleanPart.slice(5).trim();
          else if (cleanPart.startsWith('width=')) widthVal = cleanPart.slice(6).trim();
        }
      }
      if (imgSrc.startsWith('<') && imgSrc.endsWith('>')) {
        imgSrc = imgSrc.slice(1, -1).trim();
      }
      const cropAttr = cropVal ? ` data-crop="${escapeAttr(cropVal)}"` : '';
      const widthAttr = widthVal && Number(widthVal) > 0 ? ` data-width="${escapeAttr(widthVal)}"` : '';
      pushBlockHtml(
        `<div data-type="image-block" data-alt="${escapeAttr(imgMatch[1])}" data-src="${escapeAttr(imgSrc)}"${cropAttr}${widthAttr}></div>`
      );
      i += 1;
      continue;
    }

    // Standalone video/audio line: [video: Caption](src) or [audio: Caption](src)
    const mediaMatch = trimmedLine.match(/^\[(video|audio):\s*([^\]]*)\]\(([^)]+)\)$/i);
    if (mediaMatch) {
      const mType = mediaMatch[1].toLowerCase();
      const caption = mediaMatch[2].trim();
      const src = mediaMatch[3].trim();
      pushBlockHtml(
        `<div data-type="media-block" data-media-type="${escapeAttr(mType)}" data-caption="${escapeAttr(caption)}" data-src="${escapeAttr(src)}"></div>`
      );
      i += 1;
      continue;
    }

    // Standalone embed line: [embed: Caption](url) or [embed: Caption](url "h=480")
    const embedMatch = trimmedLine.match(
      /^\[embed:\s*([^\]]*)\]\(([^\s]+?)(?:\s+"h=(\d+)")?\)$/i
    );
    if (embedMatch) {
      const caption = embedMatch[1].trim();
      const url = embedMatch[2].trim();
      const heightAttr = embedMatch[3] ? ` data-height="${escapeAttr(embedMatch[3])}"` : '';
      pushBlockHtml(
        `<div data-type="embed-block" data-url="${escapeAttr(url)}" data-caption="${escapeAttr(caption)}"${heightAttr}></div>`
      );
      i += 1;
      continue;
    }

    // Standalone inline bookmark line: [bookmark: Title](url)
    const bookmarkMatch = trimmedLine.match(/^\[bookmark:\s*([^\]]*)\]\(([^\s]+?)\)$/i);
    if (bookmarkMatch) {
      const title = bookmarkMatch[1].trim();
      const url = bookmarkMatch[2].trim();
      pushBlockHtml(
        `<div data-type="bookmark-block" data-url="${escapeAttr(url)}" data-title="${escapeAttr(title)}"></div>`
      );
      i += 1;
      continue;
    }

    // Standalone file / pdf attachment line:
    // [file: filename](_assets/...) or [pdf: filename](_assets/...) with optional "card" / "embed" / "h=560"
    const fileMatch = trimmedLine.match(
      /^\[(file|pdf|\u{1F4CE}):?\s*([^\]]+)\]\((.+)\)$/iu
    );
    if (fileMatch) {
      const prefix = fileMatch[1].toLowerCase();
      const fileName = fileMatch[2].trim();
      let src = fileMatch[3].trim();
      let meta = '';
      const metaSuffix = src.match(/^(.*?)\s+"([^"]+)"$/);
      if (metaSuffix) {
        src = metaSuffix[1].trim();
        meta = metaSuffix[2].trim();
      }
      if (src.startsWith('<') && src.endsWith('>')) {
        src = src.slice(1, -1).trim();
      }
      let display = prefix === 'pdf' ? 'embed' : '';
      let heightAttr = '';
      if (meta) {
        if (/\bcard\b/i.test(meta)) display = 'card';
        else if (/\bembed\b/i.test(meta)) display = 'embed';
        const hMatch = meta.match(/\bh=(\d+)\b/i);
        if (hMatch) heightAttr = ` data-height="${escapeAttr(hMatch[1])}"`;
      }
      const displayAttr = display ? ` data-display="${escapeAttr(display)}"` : '';
      pushBlockHtml(
        `<div data-type="file-attachment" data-name="${escapeAttr(fileName)}" data-src="${escapeAttr(src)}"${displayAttr}${heightAttr}></div>`
      );
      i += 1;
      continue;
    }

    const codeFenceOpen = trimmedLine.match(/^(`{3,}|~{3,})/);
    if (codeFenceOpen) {
      inCodeFence = true;
      activeFenceChar = codeFenceOpen[1][0];
      activeFenceLen = codeFenceOpen[1].length;
      output.push(line);
      i += 1;
      continue;
    }

    // Multi-column Kalem block:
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
          const colPre = colMd ? preprocessMarkdownSyntax(colMd) : '';
          const colHtml = colPre ? (marked.parse(colPre) as string) : '<p></p>';
          return `<div data-type="column">${colHtml}</div>`;
        })
        .join('');
      output.push(`<div data-type="columns">${colsHtml}</div>`);
      continue;
    }

    // Markdown Callout: > [!tip] Optional Title  or  > [!note|icon=...] Optional Title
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
      const calloutInnerMd = bodyLines.join('\n').trim();
      const calloutPre = calloutInnerMd ? preprocessMarkdownSyntax(calloutInnerMd) : ' ';
      const innerHtml = marked.parse(calloutPre) as string;
      const iconAttr = calloutIcon
        ? ` data-callout-icon="${escapeAttr(calloutIcon)}"`
        : '';
      pushBlockHtml(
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
      const togglePre = innerMd ? preprocessMarkdownSyntax(innerMd) : ' ';
      const innerHtml = marked.parse(togglePre) as string;
      pushBlockHtml(
        `<div data-type="toggle" data-summary="${escapeAttr(summary)}">${innerHtml}</div>`
      );
      continue;
    }

    if (trimmedLine === '') {
      let j = i;
      while (j < lines.length && lines[j].trim() === '') {
        j += 1;
      }
      const emptyCount = j - i;
      if (emptyCount >= 2 && output.length > 0 && j < lines.length) {
        const extraBlankLines = Math.floor(emptyCount / 2);
        if (output[output.length - 1] !== '') output.push('');
        for (let b = 0; b < extraBlankLines; b += 1) {
          output.push('<p><br></p>');
          output.push('');
        }
        i = j;
        continue;
      }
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

function flattenListsWithDom(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const flattenListEl = (listEl: Element, indent: number, out: HTMLElement[]) => {
    const isOrdered = listEl.tagName === 'OL';
    const isTaskList = listEl.getAttribute('data-type') === 'taskList';
    const startAttr = isOrdered ? Number(listEl.getAttribute('start') || '1') : 1;
    const startVal = Number.isFinite(startAttr) && startAttr > 1 ? Math.floor(startAttr) : null;
    let isFirstLi = true;

    const outerColor = listEl.getAttribute('data-block-color');
    const outerBg = listEl.getAttribute('data-block-bg');

    for (const child of Array.from(listEl.children)) {
      if (child.tagName !== 'LI') continue;
      const li = child;

      let isTodo = isTaskList || li.getAttribute('data-type') === 'taskItem';
      let checked = li.getAttribute('data-checked') === 'true';

      const directCheckbox = li.querySelector(
        ':scope > input[type="checkbox"], :scope > p > input[type="checkbox"]'
      );
      if (directCheckbox) {
        isTodo = true;
        checked = directCheckbox.hasAttribute('checked');
        directCheckbox.remove();
      }

      const nestedLists: Element[] = [];
      const inlineFrag = doc.createDocumentFragment();
      let firstParagraphConsumed = false;

      for (const node of Array.from(li.childNodes)) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const el = node as Element;
          if (el.tagName === 'UL' || el.tagName === 'OL') {
            nestedLists.push(el);
            continue;
          }
          if (el.tagName === 'P') {
            if (firstParagraphConsumed) {
              inlineFrag.appendChild(doc.createElement('br'));
            }
            firstParagraphConsumed = true;
            while (el.firstChild) {
              inlineFrag.appendChild(el.firstChild);
            }
            continue;
          }
          if (el.tagName === 'LABEL' && isTodo && el.querySelector('input[type="checkbox"]')) {
            continue;
          }
          if (el.tagName === 'DIV' && isTodo && li.getAttribute('data-type') === 'taskItem') {
            for (const inner of Array.from(el.childNodes)) {
              if (
                inner.nodeType === Node.ELEMENT_NODE &&
                ((inner as Element).tagName === 'UL' || (inner as Element).tagName === 'OL')
              ) {
                nestedLists.push(inner as Element);
              } else if (inner.nodeType === Node.ELEMENT_NODE && (inner as Element).tagName === 'P') {
                if (firstParagraphConsumed) inlineFrag.appendChild(doc.createElement('br'));
                firstParagraphConsumed = true;
                while (inner.firstChild) inlineFrag.appendChild(inner.firstChild);
              } else {
                inlineFrag.appendChild(inner);
              }
            }
            continue;
          }
        }
        inlineFrag.appendChild(node);
      }

      // Extract optional leading <!-- block-style: color=... bg=... --> comment inside the list item
      let itemColor = li.getAttribute('data-block-color') || outerColor;
      let itemBg = li.getAttribute('data-block-bg') || outerBg;
      for (const n of Array.from(inlineFrag.childNodes)) {
        if (n.nodeType === Node.TEXT_NODE && !(n.textContent || '').trim()) {
          continue;
        }
        if (n.nodeType === Node.COMMENT_NODE) {
          const spec = (n.textContent || '').trim();
          const m = spec.match(/^block-style:\s*(.+)$/i);
          if (m) {
            const cMatch = m[1].match(/\bcolor=([a-z]+)\b/i);
            const bMatch = m[1].match(/\bbg=([a-z]+)\b/i);
            if (cMatch) itemColor = cMatch[1].toLowerCase();
            if (bMatch) itemBg = bMatch[1].toLowerCase();
            n.parentNode?.removeChild(n);
          }
        }
        break;
      }

      if (inlineFrag.firstChild && inlineFrag.firstChild.nodeType === Node.TEXT_NODE) {
        inlineFrag.firstChild.textContent = (inlineFrag.firstChild.textContent || '').replace(
          /^\s+/,
          ''
        );
      }
      if (inlineFrag.lastChild && inlineFrag.lastChild.nodeType === Node.TEXT_NODE) {
        inlineFrag.lastChild.textContent = (inlineFrag.lastChild.textContent || '').replace(
          /\n+$/,
          ''
        );
      }

      const clampedIndent = clampListIndent(indent);
      const itemDiv = doc.createElement('div');
      if (isTodo) {
        itemDiv.setAttribute('data-type', 'todo-item');
        itemDiv.setAttribute('data-checked', checked ? 'true' : 'false');
        itemDiv.setAttribute('data-indent', String(clampedIndent));
      } else if (isOrdered) {
        itemDiv.setAttribute('data-type', 'ordered-item');
        itemDiv.setAttribute('data-indent', String(clampedIndent));
        if (isFirstLi && startVal !== null) {
          itemDiv.setAttribute('data-start', String(startVal));
        }
      } else {
        itemDiv.setAttribute('data-type', 'bullet-item');
        itemDiv.setAttribute('data-indent', String(clampedIndent));
      }
      if (itemColor) itemDiv.setAttribute('data-block-color', itemColor);
      if (itemBg) itemDiv.setAttribute('data-block-bg', itemBg);
      itemDiv.appendChild(inlineFrag);
      out.push(itemDiv);

      isFirstLi = false;

      for (const nested of nestedLists) {
        flattenListEl(nested, clampedIndent + 1, out);
      }
    }
  };

  const walkContainer = (container: Element) => {
    for (const child of Array.from(container.children)) {
      if (child.tagName === 'PRE' || child.tagName === 'CODE') continue;
      if (child.tagName === 'UL' || child.tagName === 'OL') {
        const flatNodes: HTMLElement[] = [];
        flattenListEl(child, 0, flatNodes);
        const frag = doc.createDocumentFragment();
        for (const el of flatNodes) frag.appendChild(el);
        child.replaceWith(frag);
      } else {
        walkContainer(child);
      }
    }
  };

  walkContainer(doc.body);
  return doc.body.innerHTML;
}

/**
 * Pure string fallback for environments without DOMParser (e.g. Node unit tests).
 * Converts standard `<ul>`, `<ol>`, and `<li>` structures into flat Kalem list block divs.
 */
function flattenListsPure(html: string): string {
  const tokenRe = /(<\/?(?:ul|ol|li)\b[^>]*>)/gi;
  const parts = html.split(tokenRe);
  const stack: { kind: 'ul' | 'ol'; start: number | null; firstUsed: boolean }[] = [];
  let inLi = false;
  let liBuf = '';
  let liAttrs = '';
  let liIndent = 0;
  let liKind: 'ul' | 'ol' = 'ul';
  let liStart: number | null = null;
  let out = '';

  const flushLi = () => {
    if (!inLi) return;
    inLi = false;
    let body = liBuf.trim();
    // Unwrap single outer <p>...</p>
    body = body.replace(/^<p>([\s\S]*)<\/p>$/i, '$1');
    let isTodo = /data-type="taskItem"/i.test(liAttrs);
    let checked = /data-checked="true"/i.test(liAttrs);
    const cbMatch = body.match(/^<input\b([^>]*type="checkbox"[^>]*)>\s*/i);
    if (cbMatch) {
      isTodo = true;
      checked = /\bchecked\b/i.test(cbMatch[1]);
      body = body.slice(cbMatch[0].length);
    }
    let extraAttrs = '';
    const styleMatch = body.match(/^<!--\s*block-style:\s*([^>]+?)\s*-->\s*/i);
    if (styleMatch) {
      const cMatch = styleMatch[1].match(/\bcolor=([a-z]+)\b/i);
      const bMatch = styleMatch[1].match(/\bbg=([a-z]+)\b/i);
      if (cMatch) extraAttrs += ` data-block-color="${escapeAttr(cMatch[1].toLowerCase())}"`;
      if (bMatch) extraAttrs += ` data-block-bg="${escapeAttr(bMatch[1].toLowerCase())}"`;
      body = body.slice(styleMatch[0].length);
    }
    const clamped = clampListIndent(liIndent);
    if (isTodo) {
      out += `<div data-type="todo-item" data-checked="${checked ? 'true' : 'false'}" data-indent="${clamped}"${extraAttrs}>${body}</div>`;
    } else if (liKind === 'ol') {
      const startPart = liStart && liStart > 1 ? ` data-start="${liStart}"` : '';
      out += `<div data-type="ordered-item" data-indent="${clamped}"${startPart}${extraAttrs}>${body}</div>`;
    } else {
      out += `<div data-type="bullet-item" data-indent="${clamped}"${extraAttrs}>${body}</div>`;
    }
    liBuf = '';
    liAttrs = '';
  };

  for (const part of parts) {
    if (!part) continue;
    const openList = part.match(/^<(ul|ol)\b([^>]*)>$/i);
    if (openList) {
      flushLi();
      const kind = openList[1].toLowerCase() as 'ul' | 'ol';
      const startMatch = openList[2].match(/\bstart="(\d+)"/i);
      const start = startMatch ? Number(startMatch[1]) : null;
      stack.push({ kind, start, firstUsed: false });
      continue;
    }
    if (/^<\/(?:ul|ol)>$/i.test(part)) {
      flushLi();
      stack.pop();
      continue;
    }
    const openLi = part.match(/^<li\b([^>]*)>$/i);
    if (openLi) {
      flushLi();
      inLi = true;
      liBuf = '';
      liAttrs = openLi[1] || '';
      const top = stack[stack.length - 1];
      liIndent = Math.max(0, stack.length - 1);
      liKind = top?.kind || 'ul';
      liStart = top && !top.firstUsed ? top.start : null;
      if (top) top.firstUsed = true;
      continue;
    }
    if (/^<\/li>$/i.test(part)) {
      flushLi();
      continue;
    }
    if (inLi) {
      liBuf += part;
    } else {
      out += part;
    }
  }
  flushLi();
  return out;
}

/**
 * Flattens nested `<ul>`, `<ol>`, and task lists in HTML into independent Kalem-style
 * flat list block divs (`bullet-item`, `ordered-item`, `todo-item`) preserving nesting depth.
 */
export function flattenListsToBlocksHtml(html: string): string {
  if (!html || (!/<ul\b/i.test(html) && !/<ol\b/i.test(html))) {
    return html;
  }
  if (typeof DOMParser !== 'undefined') {
    return flattenListsWithDom(html);
  }
  return flattenListsPure(html);
}

function annotateLinkTypesInHtml(html: string): string {
  if (!html || !html.includes('<a ')) return html;
  return html.replace(
    /<a\b([^>]*?)\bhref=(["'])([^"']*)\2([^>]*)>/gi,
    (full, before: string, quote: string, href: string, after: string) => {
      if (/\bdata-link-type\s*=/i.test(before) || /\bdata-link-type\s*=/i.test(after)) {
        return full;
      }
      const kind = classifyHrefKind(decodeHtmlEntities(href));
      return `<a${before}href=${quote}${href}${quote}${after} data-link-type="${kind}">`;
    }
  );
}

export function markdownToHtml(
  markdown: string,
  options?: { flatLists?: boolean }
): string {
  if (!markdown || !markdown.trim()) return '<p></p>';
  const preprocessed = preprocessMarkdownSyntax(markdown);
  const rawHtml = marked.parse(preprocessed) as string;
  const withInline = annotateLinkTypesInHtml(transformInlineTokensInHtml(rawHtml));
  const withStyled = applyBlockStyleCommentsInHtml(
    options?.flatLists ? withInline : convertMarkedTaskListsToTipTap(withInline)
  );
  return options?.flatLists ? flattenListsToBlocksHtml(withStyled) : withStyled;
}

export function markdownToKalemHtml(markdown: string): string {
  return markdownToHtml(markdown, { flatLists: true });
}

const PASTED_KALEM_TOKEN_RE =
  /!?\[\[[^\]\r\n]+\]\]|@\[[^\]\r\n]+\]\((?:member|date|base):[^)\r\n]+\)/;
const PASTED_KALEM_BLOCK_RE =
  /^[\t ]*(?:(?:`{3,}|~{3,})(?:kalem|terracota)-(?:bookmark|base|embed)\s*$|\[(?:embed|bookmark|video|audio|file|pdf):\s*[^\]]*\]\([^\r\n)]+\))/im;
const STANDALONE_KALEM_LINK_LINE_RE =
  /^\s*(?:!?\[\[[^\]\r\n]+\]\]|@\[[^\]\r\n]+\]\((?:member|date|base):[^)\r\n]+\))\s*$/;

/**
 * Converts pasted plain text containing Kalemlique wikilinks (`[[Page]]`, `![[Base]]`),
 * mentions (`@[Name](member:handle)`), or Kalemlique custom blocks (`kalem-bookmark`,
 * `kalem-base`, `kalem-embed`, `[embed: ...]`, `[bookmark: ...]`, `[video/audio/file/pdf: ...]`)
 * into live TipTap HTML nodes.
 * Returns null if the pasted text contains no Kalemlique syntax.
 */
export function convertPastedKalemMarkdownToHtml(
  plainText: string,
  options?: { flatLists?: boolean }
): string | null {
  if (!plainText) return null;
  const hasKalemBlock = PASTED_KALEM_BLOCK_RE.test(plainText);
  const hasKalemToken = PASTED_KALEM_TOKEN_RE.test(plainText);
  if (!hasKalemBlock && !hasKalemToken) return null;
  const trimmed = plainText.trim();
  if (!trimmed) return null;

  // Single-line inline paste (not a block embed `![[...]]` or custom block) -> keep inline without wrapping in <p>
  if (!hasKalemBlock && !plainText.includes('\n') && !/^\s*!\[\[/.test(plainText)) {
    const escaped = plainText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return replaceInlineTokensOutsideCode(escaped);
  }

  // Multi-line paste: keep consecutive standalone `[[Page]]` / `@[Member](member:...)` lines
  // as separate paragraphs instead of collapsing single newlines into one paragraph.
  const rawLines = plainText.replace(/\r\n/g, '\n').split('\n');
  const normalizedLines: string[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    normalizedLines.push(line);
    const next = rawLines[i + 1];
    if (
      next !== undefined &&
      STANDALONE_KALEM_LINK_LINE_RE.test(line) &&
      STANDALONE_KALEM_LINK_LINE_RE.test(next)
    ) {
      normalizedLines.push('');
    }
  }
  return markdownToHtml(normalizedLines.join('\n'), {
    flatLists: options?.flatLists ?? true,
  });
}

const SEMANTIC_HTML_RE =
  /<(?:h[1-6]|b|strong|i|em|u|s|del|strike|mark|ul|ol|li|blockquote|pre|code|a\s|img\s|table|hr)\b|data-(?:type|text-color|bg-color)=/i;

const MARKDOWN_SYNTAX_RE = new RegExp(
  [
    /^[ \t]*#{1,6}[ \t]+\S/.source,
    /^[ \t]*>(?:[ \t]+\S|[ \t]*\[!)/.source,
    /^[ \t]*(?:[-*+]|\d+\.)[ \t]+\S/.source,
    /^[ \t]*(?:`{3,}|~{3,})/.source,
    /^[ \t]*(?:---+|\*\*\*+|___+)[ \t]*$/.source,
    /\*\*(?!\s)(?:[^\n]*?[^\s*]|\S)\*\*/.source,
    /__(?!\s)(?:[^\n]*?[^\s_]|\S)__/.source,
    /(?:^|[\s(])\*(?!\s)(?:[^*\n]*?[^\s*]|\S)\*(?=[\s).,;:!?]|$)/.source,
    /~~(?!\s)(?:[^\n]*?[^\s~]|\S)~~/.source,
    /==(?!\s)(?:[^\n]*?[^\s=]|\S)==/.source,
    /`[^`\n]+`/.source,
    /!?\[[^\]\n]+\]\([^\s)\n]+\)/.source,
    /<u>[\s\S]*?<\/u>/i.source,
  ].join('|'),
  'm'
);

/**
 * Converts pasted plain-text Markdown (headings, bold, italic, strikethrough, highlight,
 * inline code, code blocks, lists, tasks, blockquotes, callouts, links, images, dividers)
 * into live TipTap HTML when the clipboard does not already carry semantic rich HTML.
 * Returns null if the clipboard has semantic HTML or plainText contains no Markdown syntax.
 */
export function convertPastedMarkdownToHtml(
  plainText: string,
  htmlText?: string,
  options?: { flatLists?: boolean }
): string | null {
  if (!plainText || !plainText.trim()) return null;
  if (htmlText && SEMANTIC_HTML_RE.test(htmlText)) return null;
  if (!MARKDOWN_SYNTAX_RE.test(plainText)) return null;

  const html = markdownToHtml(plainText, {
    flatLists: options?.flatLists ?? true,
  }).trim();
  if (!html) return null;

  // Single-line inline paste (e.g. `**Kalemlique** is a local-first...`):
  // unwrap the outer <p>...</p> so pasting mid-paragraph does not split the block.
  if (!plainText.includes('\n')) {
    const singlePara = html.match(/^<p>([\s\S]*)<\/p>$/);
    if (
      singlePara &&
      !/<\/p>|<div\b|<h[1-6]\b|<ul\b|<ol\b|<blockquote\b|<pre\b|<table\b|<hr\b/i.test(
        singlePara[1]
      )
    ) {
      return singlePara[1];
    }
  }

  return html;
}

// ---------- ProseMirror Document -> Clean Markdown Serializer ----------

function serializeInlineContent(node: PMNode): string {
  let result = '';
  node.forEach((child) => {
    if (child.type.name === 'text') {
      let text = child.text || '';
      const marks = child.marks;

      // Apply code mark innermost (do not nest markdown syntax inside backticks),
      // while preserving outer formatting marks (bold, italic, link, etc.).
      const hasCode = marks.some((m) => m.type.name === 'code');
      if (hasCode) {
        text = `\`${text}\``;
      }

      for (const mark of marks) {
        if (mark.type.name === 'code') continue;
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
          case 'underline':
            text = `<u>${text}</u>`;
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
      const heading = String(child.attrs.heading || '').trim();
      const label = String(child.attrs.label || '').trim();
      const fullTarget = heading ? `${target}#${heading}` : target;
      const defaultLabel = target || heading;
      if (label && label !== defaultLabel && label !== fullTarget) {
        result += `[[${fullTarget}|${label}]]`;
      } else {
        result += `[[${fullTarget}]]`;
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

function formatInlineBlockStyleComment(node: PMNode): string {
  const parts: string[] = [];
  if (node.attrs?.blockColor) parts.push(`color=${String(node.attrs.blockColor)}`);
  if (node.attrs?.blockBg) parts.push(`bg=${String(node.attrs.blockBg)}`);
  if (parts.length === 0) return '';
  return `<!-- block-style: ${parts.join(' ')} --> `;
}

function serializeBlocks(node: PMNode, indent = ''): string {
  const children: PMNode[] = [];
  node.forEach((child) => children.push(child));

  const orderedNumbers = computeOrderedNumbersForSiblings(
    children.map((child) => ({
      typeName: child.type.name,
      indent: child.attrs?.indent,
      start: child.attrs?.start,
    }))
  );

  // Track exact CommonMark indentation prefixes per nesting level for flat list runs
  const listIndentPrefixes: string[] = [indent];
  const entries: { body: string; isFlatList: boolean }[] = [];

  children.forEach((child, idx) => {
    const stylePrefix = formatBlockStylePrefix(child, indent);
    const pushBlock = (body: string, isFlatList = false) => {
      entries.push({
        body: !isFlatList && stylePrefix ? `${stylePrefix}${body}` : body,
        isFlatList,
      });
    };

    if (!isKalemListBlockName(child.type.name)) {
      listIndentPrefixes.length = 1;
      listIndentPrefixes[0] = indent;
    }

    switch (child.type.name) {
      case 'bulletItem': {
        const level = clampListIndent(child.attrs?.indent);
        const itemIndent =
          listIndentPrefixes[level] ?? `${indent}${'  '.repeat(level)}`;
        listIndentPrefixes[level + 1] = `${itemIndent}  `;
        listIndentPrefixes.length = level + 2;
        const inlineStyle = formatInlineBlockStyleComment(child);
        const text = serializeInlineContent(child);
        pushBlock(`${itemIndent}- ${inlineStyle}${text}`, true);
        break;
      }
      case 'orderedItem': {
        const level = clampListIndent(child.attrs?.indent);
        const itemIndent =
          listIndentPrefixes[level] ?? `${indent}${'  '.repeat(level)}`;
        const num = orderedNumbers[idx] ?? 1;
        const marker = `${num}. `;
        listIndentPrefixes[level + 1] = `${itemIndent}${' '.repeat(marker.length)}`;
        listIndentPrefixes.length = level + 2;
        const inlineStyle = formatInlineBlockStyleComment(child);
        const text = serializeInlineContent(child);
        pushBlock(`${itemIndent}${marker}${inlineStyle}${text}`, true);
        break;
      }
      case 'todoItem': {
        const level = clampListIndent(child.attrs?.indent);
        const itemIndent =
          listIndentPrefixes[level] ?? `${indent}${'  '.repeat(level)}`;
        listIndentPrefixes[level + 1] = `${itemIndent}  `;
        listIndentPrefixes.length = level + 2;
        const check = child.attrs?.checked ? 'x' : ' ';
        const inlineStyle = formatInlineBlockStyleComment(child);
        const text = serializeInlineContent(child);
        pushBlock(`${itemIndent}- [${check}] ${inlineStyle}${text}`, true);
        break;
      }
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
        entries.push({ body: `:::columns\n${colBlocks.join('\n')}\n:::`, isFlatList: false });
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
        entries.push({ body: `${indent}\`\`\`${lang}\n${code}\n${indent}\`\`\``, isFlatList: false });
        break;
      }
      case 'horizontalRule': {
        entries.push({ body: `${indent}---`, isFlatList: false });
        break;
      }
      case 'table': {
        entries.push({ body: serializeTable(child), isFlatList: false });
        break;
      }
      case 'inlineBase': {
        const lines: string[] = [];
        if (child.attrs.source) lines.push(`source: ${child.attrs.source}`);
        if (child.attrs.viewId) lines.push(`view: ${child.attrs.viewId}`);
        if (child.attrs.filter) lines.push(`filter: ${child.attrs.filter}`);
        if (child.attrs.viewsJson) lines.push(`views: ${child.attrs.viewsJson}`);
        entries.push({
          body: `${indent}\`\`\`kalem-base\n${lines.join('\n')}\n${indent}\`\`\``,
          isFlatList: false,
        });
        break;
      }
      case 'imageBlock': {
        const src = String(child.attrs.src || '');
        const alt = String(child.attrs.alt || '');
        const crop = String(child.attrs.crop || '').trim();
        const widthNum = Number(child.attrs.width);
        const metaParts: string[] = [];
        if (crop) metaParts.push(`crop=${crop}`);
        if (Number.isFinite(widthNum) && widthNum > 0) {
          metaParts.push(`width=${Math.round(widthNum)}`);
        }
        entries.push({
          body:
            metaParts.length > 0
              ? `${indent}![${alt}](${src} "${metaParts.join(';')}")`
              : `${indent}![${alt}](${src})`,
          isFlatList: false,
        });
        break;
      }
      case 'fileAttachment': {
        const src = String(child.attrs.src || '');
        if (!src) break;
        const name = String(child.attrs.name || 'Dosya');
        const display = String(child.attrs.display || '');
        const height = Number(child.attrs.height) || 0;
        const metaParts: string[] = [];
        if (display === 'card') metaParts.push('card');
        if (height && height !== 560) metaParts.push(`h=${height}`);
        const metaSuffix = metaParts.length > 0 ? ` "${metaParts.join(' ')}"` : '';
        entries.push({
          body: `${indent}[file: ${name}](${src}${metaSuffix})`,
          isFlatList: false,
        });
        break;
      }
      case 'mediaBlock': {
        const src = String(child.attrs.src || '');
        if (!src) break;
        const mediaType = child.attrs.mediaType === 'audio' ? 'audio' : 'video';
        const caption = String(child.attrs.caption || '').trim();
        entries.push({
          body: `${indent}[${mediaType}: ${caption}](${src})`,
          isFlatList: false,
        });
        break;
      }
      case 'embedBlock': {
        const url = String(child.attrs.url || '');
        if (!url) break;
        const caption = String(child.attrs.caption || '').trim();
        const height = Number(child.attrs.height) || 0;
        const heightSuffix = height > 0 ? ` "h=${height}"` : '';
        entries.push({
          body: `${indent}[embed: ${caption}](${url}${heightSuffix})`,
          isFlatList: false,
        });
        break;
      }
      case 'bookmarkBlock': {
        const url = String(child.attrs.url || '');
        if (!url) break;
        const lines: string[] = [`url: ${url}`];
        const title = String(child.attrs.title || '').replace(/\r?\n/g, ' ').trim();
        const desc = String(child.attrs.description || '').replace(/\r?\n/g, ' ').trim();
        const image = String(child.attrs.image || '').trim();
        const favicon = String(child.attrs.favicon || '').trim();
        const site = String(child.attrs.siteName || '').replace(/\r?\n/g, ' ').trim();
        if (title) lines.push(`title: ${title}`);
        if (desc) lines.push(`description: ${desc}`);
        if (image) lines.push(`image: ${image}`);
        if (favicon) lines.push(`favicon: ${favicon}`);
        if (site) lines.push(`site: ${site}`);
        entries.push({
          body: `${indent}\`\`\`kalem-bookmark\n${lines.join('\n')}\n${indent}\`\`\``,
          isFlatList: false,
        });
        break;
      }
      default: {
        const fallback = serializeInlineContent(child);
        if (fallback) entries.push({ body: indent + fallback, isFlatList: false });
        break;
      }
    }
  });

  // Join consecutive flat list blocks tightly with `\n`, and separate other blocks with `\n\n`
  let out = '';
  for (let i = 0; i < entries.length; i += 1) {
    if (i > 0) {
      const sep = entries[i - 1].isFlatList && entries[i].isFlatList ? '\n' : '\n\n';
      out += sep;
    }
    out += entries[i].body;
  }

  return out.replace(/\n{3,}/g, '\n\n').trim();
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

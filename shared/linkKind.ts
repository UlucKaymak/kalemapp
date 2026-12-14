/**
 * Shared link type classification and heading-anchor matching helpers
 * used across TipTap editor links, wikilinks, URL property cells, and CSS.
 */

export type LinkKind = 'web' | 'page' | 'toc' | 'base' | 'mail' | 'file';

const FILE_EXT_RE =
  /\.(pdf|png|jpe?g|gif|webp|svg|bmp|ico|mp4|webm|mov|mp3|wav|ogg|m4a|zip|tar|gz|7z|rar|docx?|xlsx?|pptx?|csv|json|txt)$/i;

/**
 * Classifies a link href (Markdown `[label](href)` or URL property value)
 * into a semantic link kind so every link renders an unmistakable icon:
 * - `'web'`  : external browser links (`https://`, `http://`, `www.`, bare domains) -> World/Globe icon
 * - `'toc'`  : in-page heading / Table of Contents anchors (`#section`, `page.md#section`) -> TOC/ListTree icon
 * - `'page'` : internal vault Markdown pages (`page.md`, `./notes/page`, `note:...`) -> Page/FileText icon
 * - `'base'` : internal `.base` databases (`tasks.base`, `base:...`) -> Database icon
 * - `'mail'` : email addresses (`mailto:...`) -> Mail icon
 * - `'file'` : local attachments / non-markdown files (`_assets/...`, `file://...`, `.pdf`) -> Paperclip icon
 */
export function classifyHrefKind(rawHref: string | null | undefined): LinkKind {
  const trimmed = (rawHref || '').trim();
  if (!trimmed) return 'web';

  // Pure in-page anchor / Table of Contents jump: `#table-of-contents`, `#kurulum`
  if (trimmed.startsWith('#')) {
    return 'toc';
  }

  if (/^mailto:/i.test(trimmed)) {
    return 'mail';
  }

  if (/^file:\/\//i.test(trimmed) || trimmed.startsWith('_assets/') || trimmed.startsWith('./_assets/')) {
    return 'file';
  }

  if (/^base:/i.test(trimmed)) {
    return 'base';
  }

  if (/^(?:note:|kalemlique:\/\/|obsidian:\/\/)/i.test(trimmed)) {
    return trimmed.includes('#') ? 'toc' : 'page';
  }

  // Standard web URLs
  if (/^https?:\/\//i.test(trimmed)) {
    return 'web';
  }

  // Strip query/hash to inspect path/extension cleanly
  const hashIdx = trimmed.indexOf('#');
  const hasHash = hashIdx >= 0 && trimmed.slice(hashIdx + 1).trim().length > 0;
  const pathPart = (hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed).split('?')[0].trim();

  if (/\.base$/i.test(pathPart)) {
    return 'base';
  }

  if (/\.md$/i.test(pathPart)) {
    return hasHash ? 'toc' : 'page';
  }

  if (FILE_EXT_RE.test(pathPart)) {
    return 'file';
  }

  // Bare web domain like `www.example.com`, `sub.domain.co.uk`, or `github.com/org/repo`
  if (/^(?:www\.[a-zA-Z0-9.-]+|(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,})(?:[/?#]|$)/.test(trimmed)) {
    return 'web';
  }

  // Relative vault path like `./Roadmap` or `Projects/Spec` or `Spec#Overview`
  if (hasHash) {
    return 'toc';
  }
  if (/^(?:\.\.?\/|\/)/.test(pathPart) || !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return 'page';
  }

  return 'web';
}

/**
 * Normalizes a user-typed link URL from the Link input bubble.
 * Preserves `#section` TOC anchors, internal `.md`/`.base`/`_assets/` paths,
 * and explicit schemes (`https://`, `mailto:`, `tel:`, etc.); defaults bare domains to `https://`.
 */
export function normalizeLinkInputHref(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (
    /^(https?:\/\/|mailto:|tel:|file:\/\/|note:|base:|kalemlique:\/\/|\/|\.\.?\/|#|_assets\/)/i.test(
      trimmed
    )
  ) {
    return trimmed;
  }
  const pathPart = trimmed.split('#')[0].split('?')[0].trim();
  if (/\.(md|base)$/i.test(pathPart)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

/**
 * Normalizes a heading title or anchor fragment into a comparable slug
 * (handles Turkish characters, diacritics, punctuation, and whitespace).
 */
export function slugifyHeading(raw: string): string {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  return decoded
    .replace(/^#+/, '')
    .trim()
    .normalize('NFC')
    .toLowerCase()
    .replace(/\u0307/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function foldAsciiTurkish(str: string): string {
  return str
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Finds the best matching heading element (`h1`–`h6`) inside a document root
 * for an anchor fragment like `#table-of-contents`, `#Bölüm 1`, or `#bolum-1`.
 */
export function findMatchingHeadingElement(
  root: ParentNode,
  rawAnchor: string
): HTMLElement | null {
  let cleaned = rawAnchor.replace(/^#+/, '').trim();
  if (!cleaned) return null;
  try {
    cleaned = decodeURIComponent(cleaned).trim();
  } catch {
    // keep cleaned
  }

  const headings = Array.from(
    root.querySelectorAll('h1, h2, h3, h4, h5, h6')
  ) as HTMLElement[];
  if (headings.length === 0) return null;

  const lowerTarget = cleaned.normalize('NFC').toLowerCase().replace(/\u0307/g, '');
  const slugTarget = slugifyHeading(cleaned);
  const foldedTarget = foldAsciiTurkish(slugTarget);

  // 1. Exact text match
  const exact = headings.find(
    (el) =>
      (el.textContent || '')
        .trim()
        .normalize('NFC')
        .toLowerCase()
        .replace(/\u0307/g, '') === lowerTarget
  );
  if (exact) return exact;

  // 2. Exact Unicode slug match
  if (slugTarget) {
    const bySlug = headings.find(
      (el) => slugifyHeading(el.textContent || '') === slugTarget
    );
    if (bySlug) return bySlug;
  }

  // 3. ASCII/Turkish-folded slug match (e.g. `#bolum-1` -> `Bölüm 1`, `#icindekiler` -> `İçindekiler`)
  if (foldedTarget) {
    const byFolded = headings.find(
      (el) => foldAsciiTurkish(slugifyHeading(el.textContent || '')) === foldedTarget
    );
    if (byFolded) return byFolded;

    // 4. Common TOC aliases (`#toc` <-> `Table of Contents` / `İçindekiler`)
    if (foldedTarget === 'toc' || foldedTarget === 'table-of-contents' || foldedTarget === 'icindekiler') {
      const tocHeading = headings.find((el) => {
        const f = foldAsciiTurkish(slugifyHeading(el.textContent || ''));
        return f === 'toc' || f === 'table-of-contents' || f === 'icindekiler';
      });
      if (tocHeading) return tocHeading;
    }

    // 5. Partial prefix / substring fallback
    const byContains = headings.find((el) => {
      const f = foldAsciiTurkish(slugifyHeading(el.textContent || ''));
      return f.includes(foldedTarget) || foldedTarget.includes(f);
    });
    if (byContains) return byContains;
  }

  return null;
}

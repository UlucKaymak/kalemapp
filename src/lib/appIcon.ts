import type { KalemIconPalette } from './themeEngine';

/**
 * Generates the standalone 64x64 Kalemlique Clay Tablet SVG string
 * tinted to the active accent color palette.
 */
export function buildKalemIconSvg(palette: KalemIconPalette): string {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 64 64" fill="none">',
    '<defs>',
    '<linearGradient id="kalem-clay" x1="32" y1="2" x2="32" y2="62" gradientUnits="userSpaceOnUse">',
    `<stop offset="0%" stop-color="${palette.gradTop}"/>`,
    `<stop offset="55%" stop-color="${palette.gradMid}"/>`,
    `<stop offset="100%" stop-color="${palette.gradBottom}"/>`,
    '</linearGradient>',
    '<linearGradient id="kalem-bevel" x1="32" y1="2" x2="32" y2="62" gradientUnits="userSpaceOnUse">',
    `<stop offset="0%" stop-color="${palette.bevelTop}" stop-opacity="0.45"/>`,
    '<stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.06"/>',
    `<stop offset="100%" stop-color="${palette.bevelBottom}" stop-opacity="0.32"/>`,
    '</linearGradient>',
    '</defs>',
    '<rect x="2" y="2" width="60" height="60" rx="14.5" fill="url(#kalem-clay)"/>',
    '<rect x="2.75" y="2.75" width="58.5" height="58.5" rx="13.75" stroke="url(#kalem-bevel)" stroke-width="1.5"/>',
    `<path d="M16 14H21V27.6L33.8 14H40.4L21 34.4V34.8H16V14Z" fill="${palette.glyph}"/>`,
    `<path d="M16.4 36.8H20.6L23.1 42.1L18.5 51.5L13.9 42.1L16.4 36.8Z" fill="${palette.glyph}"/>`,
    `<circle cx="18.5" cy="42.1" r="1.35" fill="${palette.gradMid}"/>`,
    `<rect x="17.95" y="42.8" width="1.1" height="6.2" rx="0.5" fill="${palette.gradMid}"/>`,
    `<rect x="28.5" y="29.2" width="20.5" height="4.6" rx="1.1" fill="${palette.glyph}"/>`,
    `<rect x="28.5" y="37.2" width="20.5" height="4.6" rx="1.1" fill="${palette.glyph}"/>`,
    `<rect x="28.5" y="45.2" width="20.5" height="4.6" rx="1.1" fill="${palette.glyph}"/>`,
    '</svg>',
  ].join('');
}

/**
 * Updates the document's <link rel="icon"> favicon to the live accent-tinted SVG.
 */
export function syncDocumentFavicon(palette: KalemIconPalette): void {
  if (typeof document === 'undefined') return;
  const svg = buildKalemIconSvg(palette);
  const href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.type = 'image/svg+xml';
  link.href = href;
}

/**
 * Rasterizes the accent-tinted Kalemlique SVG to a high-DPI PNG data URL
 * suitable for Electron BrowserWindow.setIcon (Windows/Linux) and app.dock.setIcon (macOS).
 */
export function renderKalemIconPngDataUrl(
  palette: KalemIconPalette,
  options?: { size?: number; paddingRatio?: number }
): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }

  const size = options?.size ?? 256;
  const paddingRatio = options?.paddingRatio ?? 0.02;
  const svg = buildKalemIconSvg(palette);
  const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        const pad = Math.round(size * paddingRatio);
        const drawSize = size - pad * 2;
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, pad, pad, drawSize, drawSize);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = svgUrl;
  });
}

import type { AccentColorPreset, ColorThemeId, ThemeMode } from '@shared/types';

export interface ColorThemeDef {
  id: ColorThemeId;
  name: string;
  mode: ThemeMode;
  description: string;
  preview: {
    activity: string;
    sidebar: string;
    editor: string;
    border: string;
    text: string;
  };
}

export interface AccentPresetDef {
  id: Exclude<AccentColorPreset, 'custom'>;
  label: string;
  hex?: string; // undefined for 'system' and 'monochrome'
}

export interface DerivedAccentTokens {
  accent: string;
  accentHover: string;
  accentFg: string;
  accentSoft: string;
  accentBorder: string;
  selection: string;
}

export const COLOR_THEMES: ColorThemeDef[] = [
  {
    id: 'obsidian-dark',
    name: 'Kiln Monochrome',
    mode: 'dark',
    description: 'Saf nötr koyu siyah-beyaz çalışma alanı',
    preview: {
      activity: '#111111',
      sidebar: '#161616',
      editor: '#191919',
      border: '#262626',
      text: '#f2f2f2',
    },
  },
  {
    id: 'paper-light',
    name: 'Paper Monochrome',
    mode: 'light',
    description: 'Saf beyaz kağıt ve yüksek kontrastlı mürekkep',
    preview: {
      activity: '#f3f3f3',
      sidebar: '#f8f8f8',
      editor: '#ffffff',
      border: '#e5e5e5',
      text: '#141414',
    },
  },
  {
    id: 'vscode-dark-modern',
    name: 'VS Code Dark Modern',
    mode: 'dark',
    description: 'Klasik VS Code Modern geliştirici koyu teması',
    preview: {
      activity: '#181818',
      sidebar: '#181818',
      editor: '#1f1f1f',
      border: '#2b2b2b',
      text: '#cccccc',
    },
  },
  {
    id: 'terracotta-dark',
    name: 'Terracotta Kiln',
    mode: 'dark',
    description: 'Sıcak pişmiş toprak ve derin kil kahvesi tonları',
    preview: {
      activity: '#171311',
      sidebar: '#1d1815',
      editor: '#221c19',
      border: '#352b26',
      text: '#f5ece6',
    },
  },
  {
    id: 'parchment-light',
    name: 'Warm Parchment',
    mode: 'light',
    description: 'Göz yormayan sıcak krem parşömen kağıdı',
    preview: {
      activity: '#efe9df',
      sidebar: '#f4efe6',
      editor: '#fbf8f3',
      border: '#e2d9cb',
      text: '#241e19',
    },
  },
  {
    id: 'nord-dark',
    name: 'Nord Polar',
    mode: 'dark',
    description: 'Kuzey mavisi-gri kutup paleti',
    preview: {
      activity: '#242933',
      sidebar: '#292e39',
      editor: '#2e3440',
      border: '#3b4252',
      text: '#eceff4',
    },
  },
  {
    id: 'catppuccin-mocha',
    name: 'Catppuccin Mocha',
    mode: 'dark',
    description: 'Yumuşak pastel gece teması',
    preview: {
      activity: '#11111b',
      sidebar: '#181825',
      editor: '#1e1e2e',
      border: '#313244',
      text: '#cdd6f4',
    },
  },
  {
    id: 'solarized-light',
    name: 'Solarized Warm',
    mode: 'light',
    description: 'Uzun yazım seansları için dengeli sıcak açık tema',
    preview: {
      activity: '#e6dfc9',
      sidebar: '#eee8d5',
      editor: '#fdf6e3',
      border: '#dcd3bb',
      text: '#073642',
    },
  },
];

export const ACCENT_PRESETS: AccentPresetDef[] = [
  { id: 'system', label: 'Cihaz Rengi (Otomatik)' },
  { id: 'monochrome', label: 'Monochrome' },
  { id: 'terracotta', label: 'Terracotta', hex: '#d96b43' },
  { id: 'blue', label: 'Cobalt', hex: '#3b82f6' },
  { id: 'emerald', label: 'Emerald', hex: '#10b981' },
  { id: 'violet', label: 'Amethyst', hex: '#8b5cf6' },
  { id: 'amber', label: 'Amber', hex: '#f59e0b' },
  { id: 'rose', label: 'Rose', hex: '#f43f5e' },
];

export function getColorTheme(id: string | null | undefined): ColorThemeDef {
  return COLOR_THEMES.find((t) => t.id === id) || COLOR_THEMES[0];
}

export function normalizeHex(input: string | null | undefined): string | null {
  if (!input) return null;
  const clean = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean
      .split('')
      .map((c) => c + c)
      .join('')
      .toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6,8}$/.test(clean)) {
    return `#${clean.slice(0, 6).toLowerCase()}`;
  }
  return null;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const norm = normalizeHex(hex);
  if (!norm) return null;
  return {
    r: parseInt(norm.slice(1, 3), 16),
    g: parseInt(norm.slice(3, 5), 16),
    b: parseInt(norm.slice(5, 7), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function mixRgb(
  base: { r: number; g: number; b: number },
  target: { r: number; g: number; b: number },
  amount: number
): string {
  return rgbToHex(
    base.r + (target.r - base.r) * amount,
    base.g + (target.g - base.g) * amount,
    base.b + (target.b - base.b) * amount
  );
}

/**
 * WCAG 2.1 relative luminance for automatic readable foreground contrast.
 */
export function getRelativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * toLinear(rgb.r) +
    0.7152 * toLinear(rgb.g) +
    0.0722 * toLinear(rgb.b)
  );
}

export function computeAccentTokens(
  hex: string,
  mode: ThemeMode
): DerivedAccentTokens {
  const norm = normalizeHex(hex) || (mode === 'dark' ? '#f0f0f0' : '#141414');
  const rgb = hexToRgb(norm) || { r: 59, g: 130, b: 246 };
  const lum = getRelativeLuminance(norm);

  const accentFg = lum > 0.42 ? '#111111' : '#ffffff';
  const accentHover =
    mode === 'dark'
      ? mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.14)
      : mixRgb(rgb, { r: 0, g: 0, b: 0 }, 0.14);

  return {
    accent: norm,
    accentHover,
    accentFg,
    accentSoft: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${mode === 'dark' ? 0.15 : 0.11})`,
    accentBorder: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${mode === 'dark' ? 0.36 : 0.3})`,
    selection: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${mode === 'dark' ? 0.28 : 0.2})`,
  };
}

export function resolveAccentHex(
  preset: AccentColorPreset,
  systemAccentHex: string | null,
  customAccentHex: string,
  mode: ThemeMode
): string {
  if (preset === 'system') {
    return (
      normalizeHex(systemAccentHex) ||
      (mode === 'dark' ? '#3b82f6' : '#007aff')
    );
  }
  if (preset === 'monochrome') {
    return mode === 'dark' ? '#f0f0f0' : '#141414';
  }
  if (preset === 'custom') {
    return normalizeHex(customAccentHex) || '#d96b43';
  }
  const found = ACCENT_PRESETS.find((p) => p.id === preset);
  return found?.hex || '#d96b43';
}

export function applyThemeAndAccentToDom(
  themeId: ColorThemeId,
  accentPreset: AccentColorPreset,
  systemAccentHex: string | null,
  customAccentHex: string
): { themeDef: ColorThemeDef; resolvedAccentHex: string } {
  const themeDef = getColorTheme(themeId);
  const resolvedAccentHex = resolveAccentHex(
    accentPreset,
    systemAccentHex,
    customAccentHex,
    themeDef.mode
  );
  const tokens = computeAccentTokens(resolvedAccentHex, themeDef.mode);

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', themeDef.mode);
    root.setAttribute('data-color-theme', themeDef.id);
    root.style.setProperty('--accent', tokens.accent);
    root.style.setProperty('--accent-hover', tokens.accentHover);
    root.style.setProperty('--accent-fg', tokens.accentFg);
    root.style.setProperty('--accent-soft', tokens.accentSoft);
    root.style.setProperty('--accent-border', tokens.accentBorder);
    root.style.setProperty('--notion-selection', tokens.selection);
  }

  return { themeDef, resolvedAccentHex };
}

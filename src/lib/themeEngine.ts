import type {
  AccentColorPreset,
  AppearanceMode,
  ResolvedLocale,
  ThemeMode,
  ThemeStyleId,
} from '@shared/types';

export interface ThemeStylePreview {
  activity: string;
  sidebar: string;
  editor: string;
  border: string;
  text: string;
}

export interface ThemeStyleDef {
  id: ThemeStyleId;
  name: Record<ResolvedLocale, string>;
  description: Record<ResolvedLocale, string>;
  preview: Record<ThemeMode, ThemeStylePreview>;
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

export const THEME_STYLES: ThemeStyleDef[] = [
  {
    id: 'monochrome',
    name: { tr: 'Monochrome', en: 'Monochrome' },
    description: {
      tr: 'Saf nötr siyah-beyaz ve dengeli gri yüzeyler',
      en: 'Pure neutral black, white, and balanced grays',
    },
    preview: {
      dark: {
        activity: '#111111',
        sidebar: '#161616',
        editor: '#191919',
        border: '#262626',
        text: '#f2f2f2',
      },
      light: {
        activity: '#f3f3f3',
        sidebar: '#f8f8f8',
        editor: '#ffffff',
        border: '#e5e5e5',
        text: '#141414',
      },
    },
  },
  {
    id: 'contrast',
    name: { tr: 'Contrast', en: 'Contrast' },
    description: {
      tr: 'Maksimum okunabilirlik için keskin kenarlıklar ve derin kontrast',
      en: 'Crisp borders and maximum foreground/background contrast',
    },
    preview: {
      dark: {
        activity: '#000000',
        sidebar: '#060606',
        editor: '#000000',
        border: '#5a5a5a',
        text: '#ffffff',
      },
      light: {
        activity: '#ffffff',
        sidebar: '#fafafa',
        editor: '#ffffff',
        border: '#404040',
        text: '#000000',
      },
    },
  },
  {
    id: 'solarized',
    name: { tr: 'Solarized', en: 'Solarized' },
    description: {
      tr: 'Uzun okuma ve yazım için göz yormayan klasik Solarized paleti',
      en: 'Eye-friendly classic Solarized palette for long writing sessions',
    },
    preview: {
      dark: {
        activity: '#00212b',
        sidebar: '#073642',
        editor: '#002b36',
        border: '#194b58',
        text: '#eee8d5',
      },
      light: {
        activity: '#e6dfc9',
        sidebar: '#eee8d5',
        editor: '#fdf6e3',
        border: '#d6ccb2',
        text: '#073642',
      },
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

export function getThemeStyle(id: string | null | undefined): ThemeStyleDef {
  return THEME_STYLES.find((t) => t.id === id) || THEME_STYLES[0];
}

export function resolveAppearanceMode(
  appearance: AppearanceMode,
  systemPrefersDark?: boolean
): ThemeMode {
  if (appearance === 'dark' || appearance === 'light') return appearance;
  if (typeof systemPrefersDark === 'boolean') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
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
  themeStyle: ThemeStyleId,
  resolvedMode: ThemeMode,
  accentPreset: AccentColorPreset,
  systemAccentHex: string | null,
  customAccentHex: string
): { resolvedAccentHex: string } {
  const resolvedAccentHex = resolveAccentHex(
    accentPreset,
    systemAccentHex,
    customAccentHex,
    resolvedMode
  );
  const tokens = computeAccentTokens(resolvedAccentHex, resolvedMode);

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', resolvedMode);
    root.setAttribute('data-theme-style', themeStyle);
    root.removeAttribute('data-color-theme');
    root.style.setProperty('--accent', tokens.accent);
    root.style.setProperty('--accent-hover', tokens.accentHover);
    root.style.setProperty('--accent-fg', tokens.accentFg);
    root.style.setProperty('--accent-soft', tokens.accentSoft);
    root.style.setProperty('--accent-border', tokens.accentBorder);
    root.style.setProperty('--notion-selection', tokens.selection);
  }

  return { resolvedAccentHex };
}

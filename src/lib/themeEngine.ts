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

export interface KalemIconPalette {
  gradTop: string;
  gradMid: string;
  gradBottom: string;
  bevelTop: string;
  bevelBottom: string;
  glyph: string;
}

export interface DimSurfaceTokens {
  activity: string;
  sidebar: string;
  editor: string;
  elevated: string;
  subtle: string;
  border: string;
  borderStrong: string;
  callout: string;
  code: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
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
    id: 'dim',
    name: { tr: 'Dim', en: 'Dim' },
    description: {
      tr: 'Seçili vurgu renginden hafif ton alan, gözü yormayan loş yüzeyler',
      en: 'Soft dimmed surfaces subtly tinted with your selected accent color',
    },
    preview: {
      dark: {
        activity: '#181a1f',
        sidebar: '#1c1f25',
        editor: '#21242b',
        border: '#313640',
        text: '#e6e8ec',
      },
      light: {
        activity: '#e8eaee',
        sidebar: '#eef0f3',
        editor: '#f4f5f7',
        border: '#d6dae0',
        text: '#1e2228',
      },
    },
  },
  {
    id: 'catppuccin',
    name: { tr: 'Catppuccin', en: 'Catppuccin' },
    description: {
      tr: 'Koyuda Mocha, açıkta Latte — yumuşak pastel palet',
      en: 'Mocha in Dark, Latte in Light — soothing pastel palette',
    },
    preview: {
      dark: {
        activity: '#11111b',
        sidebar: '#181825',
        editor: '#1e1e2e',
        border: '#313244',
        text: '#cdd6f4',
      },
      light: {
        activity: '#dce0e8',
        sidebar: '#e6e9ef',
        editor: '#eff1f5',
        border: '#ccd0da',
        text: '#4c4f69',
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

/**
 * Computes soft Dim surfaces subtly tinted with the active accent color.
 * Keeps neutral monochrome accents softly slate-dimmed without harsh glare.
 */
export function computeDimSurfaceTokens(
  accentHex: string,
  mode: ThemeMode
): DimSurfaceTokens {
  const norm = normalizeHex(accentHex) || (mode === 'dark' ? '#3b82f6' : '#007aff');
  const accentRgb = hexToRgb(norm) || { r: 59, g: 130, b: 246 };
  const channelSpread =
    Math.max(accentRgb.r, accentRgb.g, accentRgb.b) -
    Math.min(accentRgb.r, accentRgb.g, accentRgb.b);
  // Neutral/monochrome accents apply minimal tint so dim stays calm and balanced
  const tintScale = channelSpread < 16 ? 0.18 : 1;

  const mixHex = (baseHex: string, amount: number) => {
    const baseRgb = hexToRgb(baseHex)!;
    return mixRgb(baseRgb, accentRgb, amount * tintScale);
  };

  if (mode === 'dark') {
    return {
      activity: mixHex('#17191d', 0.095),
      sidebar: mixHex('#1b1e23', 0.08),
      editor: mixHex('#202329', 0.065),
      elevated: mixHex('#272b32', 0.085),
      subtle: mixHex('#30353e', 0.105),
      border: mixHex('#2f343d', 0.15),
      borderStrong: mixHex('#424854', 0.19),
      callout: mixHex('#252930', 0.09),
      code: mixHex('#1c1f25', 0.08),
      textPrimary: mixHex('#e7e9ed', 0.04),
      textSecondary: mixHex('#a5abb6', 0.09),
      textMuted: mixHex('#757c88', 0.11),
    };
  }

  return {
    activity: mixHex('#e8eaee', 0.085),
    sidebar: mixHex('#eef0f3', 0.068),
    editor: mixHex('#f4f5f7', 0.048),
    elevated: mixHex('#f8f9fa', 0.038),
    subtle: mixHex('#e1e4e9', 0.095),
    border: mixHex('#d6dae0', 0.145),
    borderStrong: mixHex('#bcc2cb', 0.185),
    callout: mixHex('#ebedf1', 0.075),
    code: mixHex('#e7eaee', 0.075),
    textPrimary: mixHex('#1e2228', 0.06),
    textSecondary: mixHex('#515864', 0.09),
    textMuted: mixHex('#7d8592', 0.11),
  };
}

export function getThemeStylePreview(
  styleDef: ThemeStyleDef,
  mode: ThemeMode,
  activeAccentHex?: string
): ThemeStylePreview {
  if (styleDef.id === 'dim' && activeAccentHex) {
    const dim = computeDimSurfaceTokens(activeAccentHex, mode);
    return {
      activity: dim.activity,
      sidebar: dim.sidebar,
      editor: dim.editor,
      border: dim.border,
      text: dim.textPrimary,
    };
  }
  return styleDef.preview[mode];
}

export function getTitleBarOverlayColors(
  themeStyle: ThemeStyleId,
  resolvedMode: ThemeMode,
  resolvedAccentHex?: string
): { color: string; symbolColor: string } {
  if (themeStyle === 'dim') {
    const dim = computeDimSurfaceTokens(
      resolvedAccentHex || (resolvedMode === 'dark' ? '#3b82f6' : '#007aff'),
      resolvedMode
    );
    return { color: dim.activity, symbolColor: dim.textSecondary };
  }
  if (themeStyle === 'catppuccin') {
    return resolvedMode === 'dark'
      ? { color: '#11111b', symbolColor: '#cdd6f4' }
      : { color: '#dce0e8', symbolColor: '#4c4f69' };
  }
  return resolvedMode === 'dark'
    ? { color: '#111111', symbolColor: '#cccccc' }
    : { color: '#f3f3f3', symbolColor: '#333333' };
}

export function computeIconPalette(
  hex: string,
  mode: ThemeMode
): KalemIconPalette {
  const norm = normalizeHex(hex) || (mode === 'dark' ? '#f0f0f0' : '#141414');
  const rgb = hexToRgb(norm) || { r: 200, g: 96, b: 60 };
  const lum = getRelativeLuminance(norm);

  let gradTop: string;
  let gradMid: string;
  let gradBottom: string;

  if (lum > 0.72) {
    // Very bright accents (e.g. Monochrome Dark #f0f0f0)
    gradTop = mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.65);
    gradMid = norm;
    gradBottom = mixRgb(rgb, { r: 0, g: 0, b: 0 }, 0.14);
  } else if (lum < 0.04) {
    // Very dark accents (e.g. Monochrome Light #141414)
    gradTop = mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.16);
    gradMid = mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.04);
    gradBottom = mixRgb(rgb, { r: 0, g: 0, b: 0 }, 0.35);
  } else {
    // Saturated / mid-tone accents (Terracotta, Cobalt, Emerald, System color, Custom, etc.)
    gradTop = mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.16);
    gradMid = norm;
    gradBottom = mixRgb(rgb, { r: 0, g: 0, b: 0 }, 0.2);
  }

  const bevelTop = mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.5);
  const bevelBottom = mixRgb(rgb, { r: 0, g: 0, b: 0 }, 0.72);
  const glyph =
    lum > 0.245
      ? mixRgb(rgb, { r: 14, g: 12, b: 12 }, 0.88)
      : mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.92);

  return {
    gradTop,
    gradMid,
    gradBottom,
    bevelTop,
    bevelBottom,
    glyph,
  };
}

export function applyThemeAndAccentToDom(
  themeStyle: ThemeStyleId,
  resolvedMode: ThemeMode,
  accentPreset: AccentColorPreset,
  systemAccentHex: string | null,
  customAccentHex: string
): { resolvedAccentHex: string; iconPalette: KalemIconPalette } {
  const resolvedAccentHex = resolveAccentHex(
    accentPreset,
    systemAccentHex,
    customAccentHex,
    resolvedMode
  );
  const tokens = computeAccentTokens(resolvedAccentHex, resolvedMode);
  const iconPalette = computeIconPalette(resolvedAccentHex, resolvedMode);
  const dimTokens = computeDimSurfaceTokens(resolvedAccentHex, resolvedMode);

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
    root.style.setProperty('--kalem-icon-top', iconPalette.gradTop);
    root.style.setProperty('--kalem-icon-mid', iconPalette.gradMid);
    root.style.setProperty('--kalem-icon-bottom', iconPalette.gradBottom);
    root.style.setProperty('--kalem-icon-bevel-top', iconPalette.bevelTop);
    root.style.setProperty('--kalem-icon-bevel-bottom', iconPalette.bevelBottom);
    root.style.setProperty('--kalem-icon-glyph', iconPalette.glyph);
    root.style.setProperty('--dim-activity-bg', dimTokens.activity);
    root.style.setProperty('--dim-sidebar-bg', dimTokens.sidebar);
    root.style.setProperty('--dim-editor-bg', dimTokens.editor);
    root.style.setProperty('--dim-elevated', dimTokens.elevated);
    root.style.setProperty('--dim-subtle', dimTokens.subtle);
    root.style.setProperty('--dim-border', dimTokens.border);
    root.style.setProperty('--dim-border-strong', dimTokens.borderStrong);
    root.style.setProperty('--dim-callout-bg', dimTokens.callout);
    root.style.setProperty('--dim-code-bg', dimTokens.code);
    root.style.setProperty('--dim-text-primary', dimTokens.textPrimary);
    root.style.setProperty('--dim-text-secondary', dimTokens.textSecondary);
    root.style.setProperty('--dim-text-muted', dimTokens.textMuted);
  }

  return { resolvedAccentHex, iconPalette };
}

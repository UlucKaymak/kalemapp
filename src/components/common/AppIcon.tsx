import React from 'react';
import { useWorkspace } from '@/context/WorkspaceContext';
import {
  KALEM_COLORS,
  type KalemColorId,
} from '@/components/editor/extensions/ColorSystem';

export type AppIconName =
  | 'file-text'
  | 'file-empty'
  | 'database'
  | 'table-2'
  | 'kanban'
  | 'folder'
  | 'layers'
  | 'sparkles'
  | 'alert-triangle'
  | 'info'
  | 'book-open'
  | 'bookmark'
  | 'brain'
  | 'briefcase'
  | 'calculator'
  | 'calendar'
  | 'check-circle'
  | 'code'
  | 'coins'
  | 'compass'
  | 'cpu'
  | 'flame'
  | 'flask'
  | 'gamepad'
  | 'globe'
  | 'heart'
  | 'leaf'
  | 'lightbulb'
  | 'list-todo'
  | 'network'
  | 'palette'
  | 'pen-line'
  | 'pin'
  | 'rocket'
  | 'star'
  | 'sun'
  | 'tag'
  | 'target'
  | 'terminal'
  | 'user'
  | 'users'
  | 'wrench'
  | 'zap';

/**
 * Maps all internal AppIconName keys to verified Material Symbols Rounded glyph names.
 */
export const APP_ICON_TO_MATERIAL: Record<AppIconName, string> = {
  'file-text': 'description',
  'file-empty': 'draft',
  database: 'database',
  'table-2': 'table_chart',
  kanban: 'view_kanban',
  folder: 'folder',
  layers: 'layers',
  sparkles: 'stars',
  'alert-triangle': 'warning',
  info: 'info',
  'book-open': 'menu_book',
  bookmark: 'bookmark',
  brain: 'psychology',
  briefcase: 'work',
  calculator: 'calculate',
  calendar: 'calendar_month',
  'check-circle': 'check_circle',
  code: 'code',
  coins: 'paid',
  compass: 'explore',
  cpu: 'memory',
  flame: 'local_fire_department',
  flask: 'science',
  gamepad: 'sports_esports',
  globe: 'public',
  heart: 'favorite',
  leaf: 'eco',
  lightbulb: 'lightbulb',
  'list-todo': 'checklist',
  network: 'hub',
  palette: 'palette',
  'pen-line': 'edit',
  pin: 'keep',
  rocket: 'rocket_launch',
  star: 'star',
  sun: 'wb_sunny',
  tag: 'label',
  target: 'target',
  terminal: 'terminal',
  user: 'person',
  users: 'group',
  wrench: 'build',
  zap: 'bolt',
};

/** Compact Material Symbols presets for quick-pick bars (e.g. New Base modal) */
export const MODAL_BASE_ICON_PRESETS: string[] = [
  'ms:database',
  'ms:layers',
  'ms:rocket_launch',
  'ms:menu_book',
  'ms:check_circle',
  'ms:target',
  'ms:lightbulb',
  'ms:calendar_month',
];

const COLOR_MAP = new Map(KALEM_COLORS.map((c) => [c.id, c.textVar]));

export function formatMaterialIconValue(
  symbol: string,
  colorId?: KalemColorId
): string {
  const clean = symbol.trim().toLowerCase().replace(/\s+/g, '_');
  if (colorId && colorId !== 'default' && COLOR_MAP.has(colorId)) {
    return `ms:${clean}:${colorId}`;
  }
  return `ms:${clean}`;
}

export function parseMaterialIconValue(
  icon?: string | null
): { symbol: string; colorVar?: string; colorId: KalemColorId } | null {
  if (!icon) return null;
  const trimmed = icon.trim();
  if (!trimmed.startsWith('ms:')) return null;
  const parts = trimmed.slice(3).split(':');
  const symbol = (parts[0] || '').trim();
  if (!symbol || !/^[a-z0-9_]+$/.test(symbol)) return null;
  const rawColor = (parts[1] || 'default') as KalemColorId;
  const colorVar =
    rawColor !== 'default' && COLOR_MAP.has(rawColor)
      ? COLOR_MAP.get(rawColor)
      : undefined;
  return {
    symbol,
    colorVar,
    colorId: colorVar ? rawColor : 'default',
  };
}

export function isImageIconPath(icon?: string | null): boolean {
  if (!icon) return false;
  return (
    icon.startsWith('_assets/') ||
    icon.startsWith('http://') ||
    icon.startsWith('https://') ||
    icon.startsWith('data:') ||
    icon.startsWith('kalem-asset:') ||
    icon.startsWith('terracota-asset:')
  );
}

const EMOJI_TEST_RE = /\p{Extended_Pictographic}/u;

export function isUserEmojiIcon(icon?: string | null): boolean {
  if (!icon) return false;
  const trimmed = icon.trim();
  if (
    !trimmed ||
    trimmed.startsWith('ms:') ||
    trimmed in APP_ICON_TO_MATERIAL ||
    isImageIconPath(trimmed)
  ) {
    return false;
  }
  return EMOJI_TEST_RE.test(trimmed);
}

/**
 * Extracts the first complete Unicode grapheme cluster (preserves ZWJ & skin-tone emojis).
 */
export function extractFirstGrapheme(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    for (const part of seg.segment(trimmed)) {
      if (part.segment.trim()) return part.segment;
    }
  }
  return Array.from(trimmed)[0] || '';
}

function resolveMaterialSymbol(
  icon?: string | null,
  fallback: AppIconName = 'file-text'
): { symbol: string; colorVar?: string } {
  if (!icon) {
    return { symbol: APP_ICON_TO_MATERIAL[fallback] };
  }
  const trimmed = icon.trim();
  const parsed = parseMaterialIconValue(trimmed);
  if (parsed) {
    return { symbol: parsed.symbol, colorVar: parsed.colorVar };
  }
  if (trimmed in APP_ICON_TO_MATERIAL) {
    return { symbol: APP_ICON_TO_MATERIAL[trimmed as AppIconName] };
  }
  // Support bare snake_case Material Symbol names (e.g. "rocket_launch")
  if (/^[a-z][a-z0-9_]{1,40}$/.test(trimmed)) {
    return { symbol: trimmed };
  }
  return { symbol: APP_ICON_TO_MATERIAL[fallback] };
}

export function isNoteEmpty(
  note?: {
    content?: string | null;
    excerpt?: string | null;
    wordCount?: number;
    headings?: unknown[];
    outgoingLinks?: string[];
  } | null
): boolean {
  if (!note) return false;
  if (typeof note.content === 'string') {
    return note.content.trim().length === 0;
  }
  return (
    (!note.excerpt || note.excerpt.trim().length === 0) &&
    (note.wordCount || 0) === 0 &&
    (!note.headings || note.headings.length === 0) &&
    (!note.outgoingLinks || note.outgoingLinks.length === 0)
  );
}

export function getNoteFallbackIcon(
  note?: Parameters<typeof isNoteEmpty>[0]
): AppIconName {
  return isNoteEmpty(note) ? 'file-empty' : 'file-text';
}

interface AppIconProps {
  icon?: string | null;
  fallback?: AppIconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

/**
 * Unified icon renderer:
 * 1. Custom uploaded image / URL (`_assets/...`, `https://...`, `data:...`)
 * 2. User-chosen native OS emoji
 * 3. Material Symbols Rounded (`ms:<symbol>[:color]`, legacy AppIconName, or bare symbol)
 */
export const AppIcon: React.FC<AppIconProps> = ({
  icon,
  fallback = 'file-text',
  size = 14,
  strokeWidth,
  className = 'shrink-0',
}) => {
  const { resolveAssetUrl } = useWorkspace();

  if (isImageIconPath(icon)) {
    const src = resolveAssetUrl(icon!);
    const isHero = size >= 48;
    return (
      <img
        src={src}
        alt=""
        style={{ width: size, height: size }}
        className={`${isHero ? 'object-contain rounded-lg' : 'rounded-sm object-cover'} shrink-0 ${className}`}
      />
    );
  }

  if (isUserEmojiIcon(icon)) {
    const isHero = size >= 48;
    return (
      <span
        aria-hidden="true"
        style={{
          fontSize: isHero ? Math.round(size * 0.86) : size,
          width: isHero ? size : undefined,
          height: isHero ? size : undefined,
          lineHeight: 1,
        }}
        className={`inline-flex items-center justify-center shrink-0 select-none ${className}`}
      >
        {icon!.trim()}
      </span>
    );
  }

  const { symbol, colorVar } = resolveMaterialSymbol(icon, fallback);
  // Material Symbols render optically slightly tighter than Lucide's 24px viewBox with padding
  const glyphSize = Math.round(size * 1.12);
  const weight = strokeWidth && strokeWidth >= 2 ? 500 : 400;
  const fill = symbol === 'draft' ? 0 : 1;

  return (
    <span
      aria-hidden="true"
      className={`material-symbols-rounded terracota-ms-icon shrink-0 ${className}`}
      style={{
        fontSize: glyphSize,
        width: size,
        height: size,
        color: colorVar,
        fontVariationSettings: `'FILL' ${fill}, 'wght' ${weight}, 'GRAD' 0, 'opsz' ${Math.min(48, Math.max(20, glyphSize))}`,
      }}
    >
      {symbol}
    </span>
  );
};

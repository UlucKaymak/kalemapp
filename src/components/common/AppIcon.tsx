import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bookmark,
  Brain,
  Briefcase,
  Calculator,
  Calendar,
  CheckCircle2,
  Code2,
  Coins,
  Compass,
  Cpu,
  Database,
  FileText,
  Flame,
  FlaskConical,
  Folder,
  Gamepad2,
  Globe,
  Heart,
  Info,
  Kanban,
  Layers,
  Leaf,
  Lightbulb,
  ListTodo,
  Network,
  Palette,
  PenLine,
  Pin,
  Rocket,
  Sparkles,
  Star,
  Sun,
  Table2,
  Tag,
  Target,
  Terminal,
  User,
  Users,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';

export type AppIconName =
  | 'file-text'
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

const ICON_MAP: Record<AppIconName, LucideIcon> = {
  'file-text': FileText,
  database: Database,
  'table-2': Table2,
  kanban: Kanban,
  folder: Folder,
  layers: Layers,
  sparkles: Sparkles,
  'alert-triangle': AlertTriangle,
  info: Info,
  'book-open': BookOpen,
  bookmark: Bookmark,
  brain: Brain,
  briefcase: Briefcase,
  calculator: Calculator,
  calendar: Calendar,
  'check-circle': CheckCircle2,
  code: Code2,
  coins: Coins,
  compass: Compass,
  cpu: Cpu,
  flame: Flame,
  flask: FlaskConical,
  gamepad: Gamepad2,
  globe: Globe,
  heart: Heart,
  leaf: Leaf,
  lightbulb: Lightbulb,
  'list-todo': ListTodo,
  network: Network,
  palette: Palette,
  'pen-line': PenLine,
  pin: Pin,
  rocket: Rocket,
  star: Star,
  sun: Sun,
  tag: Tag,
  target: Target,
  terminal: Terminal,
  user: User,
  users: Users,
  wrench: Wrench,
  zap: Zap,
};

/** Clean Lucide vector icon presets for Notes (Pages) */
export const NOTE_ICON_PRESETS: AppIconName[] = [
  'file-text',
  'layers',
  'sparkles',
  'leaf',
  'flame',
  'book-open',
  'brain',
  'sun',
  'palette',
  'database',
  'zap',
  'compass',
  'network',
  'code',
  'target',
  'pin',
  'lightbulb',
  'rocket',
  'list-todo',
  'bookmark',
  'flask',
  'globe',
  'star',
  'briefcase',
];

/** Clean Lucide vector icon presets for Bases (Databases) */
export const BASE_ICON_PRESETS: AppIconName[] = [
  'database',
  'table-2',
  'kanban',
  'list-todo',
  'check-circle',
  'target',
  'rocket',
  'brain',
  'users',
  'book-open',
  'lightbulb',
  'calendar',
  'wrench',
  'palette',
  'flask',
  'pin',
];

/** Clean Lucide vector icon presets for Callout blocks */
export const CALLOUT_ICON_PRESETS: { name: AppIconName; label: string }[] = [
  { name: 'lightbulb', label: 'Fikir / Not' },
  { name: 'info', label: 'Bilgi' },
  { name: 'alert-triangle', label: 'Uyarı' },
  { name: 'leaf', label: 'İpucu' },
  { name: 'flame', label: 'Önemli' },
  { name: 'sparkles', label: 'Öne Çıkan' },
  { name: 'pin', label: 'Sabit' },
  { name: 'bookmark', label: 'Yer İmi' },
  { name: 'check-circle', label: 'Tamamlandı' },
  { name: 'target', label: 'Hedef' },
  { name: 'rocket', label: 'Lansman' },
  { name: 'zap', label: 'Hızlı' },
  { name: 'book-open', label: 'Doküman' },
  { name: 'brain', label: 'Düşünce' },
  { name: 'calendar', label: 'Tarih' },
  { name: 'code', label: 'Kod' },
  { name: 'terminal', label: 'Terminal' },
  { name: 'wrench', label: 'Araç / Ayar' },
  { name: 'flask', label: 'Deney' },
  { name: 'compass', label: 'Rehber' },
  { name: 'star', label: 'Favori' },
  { name: 'heart', label: 'Beğeni' },
  { name: 'users', label: 'Ekip' },
  { name: 'globe', label: 'Web' },
];

/** Compact 8-icon presets for New Base modal */
export const MODAL_BASE_ICON_PRESETS: AppIconName[] = [
  'database',
  'layers',
  'rocket',
  'book-open',
  'check-circle',
  'target',
  'lightbulb',
  'calendar',
];

/**
 * Maps any legacy Unicode emoji stored in older Markdown YAML frontmatter
 * to a clean Lucide vector icon so no emoji glyph is ever rendered in the UI.
 */
const LEGACY_CODEPOINT_MAP: Record<number, AppIconName> = {
  0x1f5c2: 'database',
  0x1f4c4: 'file-text',
  0x1f4dd: 'file-text',
  0x1f4cb: 'list-todo',
  0x1f3fa: 'layers',
  0x1f680: 'rocket',
  0x1f4da: 'book-open',
  0x2705: 'check-circle',
  0x1f3af: 'target',
  0x1f4a1: 'lightbulb',
  0x1f4c5: 'calendar',
  0x1f9e0: 'brain',
  0x1f3ae: 'gamepad',
  0x1f465: 'users',
  0x1f464: 'user',
  0x2728: 'sparkles',
  0x1f33f: 'leaf',
  0x1f331: 'leaf',
  0x1f525: 'flame',
  0x2600: 'sun',
  0x1f3a8: 'palette',
  0x26a1: 'zap',
  0x1f9ed: 'compass',
  0x1f578: 'network',
  0x1f4cc: 'pin',
  0x1f516: 'bookmark',
  0x1f9ea: 'flask',
  0x1f6e0: 'wrench',
  0x1f4b0: 'coins',
  0x2665: 'heart',
  0x2764: 'heart',
  0x270d: 'pen-line',
  0x1f9ee: 'calculator',
  0x1f3f7: 'tag',
  0x270c: 'user',
};

export function isImageIconPath(icon?: string | null): boolean {
  if (!icon) return false;
  return (
    icon.startsWith('_assets/') ||
    icon.startsWith('http://') ||
    icon.startsWith('https://') ||
    icon.startsWith('data:') ||
    icon.startsWith('terracota-asset:')
  );
}

const EMOJI_TEST_RE = /\p{Extended_Pictographic}/u;

export function isUserEmojiIcon(icon?: string | null): boolean {
  if (!icon) return false;
  const trimmed = icon.trim();
  if (!trimmed || trimmed in ICON_MAP || isImageIconPath(trimmed)) return false;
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

export function resolveLucideIcon(
  icon?: string | null,
  fallback: AppIconName = 'file-text'
): LucideIcon {
  if (!icon) return ICON_MAP[fallback];
  const trimmed = icon.trim();
  if (trimmed in ICON_MAP) {
    return ICON_MAP[trimmed as AppIconName];
  }
  const cp = trimmed.codePointAt(0);
  if (cp !== undefined && cp in LEGACY_CODEPOINT_MAP) {
    return ICON_MAP[LEGACY_CODEPOINT_MAP[cp]];
  }
  return ICON_MAP[fallback];
}

interface AppIconProps {
  icon?: string | null;
  fallback?: AppIconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

/**
 * Renders a custom uploaded image icon, a user-chosen native OS emoji,
 * or a crisp monochrome Lucide vector icon (zero hardcoded default emojis).
 */
export const AppIcon: React.FC<AppIconProps> = ({
  icon,
  fallback = 'file-text',
  size = 14,
  strokeWidth = 1.75,
  className = 'shrink-0',
}) => {
  const { resolveAssetUrl } = useWorkspace();

  if (isImageIconPath(icon)) {
    const src = resolveAssetUrl(icon!);
    return (
      <img
        src={src}
        alt=""
        style={{ width: size, height: size }}
        className={`rounded-sm object-cover shrink-0 ${className}`}
      />
    );
  }

  if (isUserEmojiIcon(icon)) {
    return (
      <span
        aria-hidden="true"
        style={{ fontSize: size, lineHeight: 1 }}
        className={`inline-flex items-center justify-center shrink-0 select-none ${className}`}
      >
        {icon!.trim()}
      </span>
    );
  }

  const IconComp = resolveLucideIcon(icon, fallback);
  return <IconComp size={size} strokeWidth={strokeWidth} className={className} />;
};

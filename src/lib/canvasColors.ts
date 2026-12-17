import type { CanvasColorCode } from '@shared/types';

export interface CanvasColorMeta {
  code: CanvasColorCode;
  label: string;
  labelEn: string;
  swatch: string;
  bg: string;
  flatBg: string;
  flatFg: string;
  border: string;
  stroke: string;
}

export const CANVAS_COLORS: CanvasColorMeta[] = [
  {
    code: 'default',
    label: 'Varsayılan',
    labelEn: 'Default',
    swatch: 'var(--vsc-border-strong)',
    bg: 'var(--vsc-elevated)',
    flatBg: 'var(--vsc-subtle)',
    flatFg: 'var(--text-primary)',
    border: 'var(--vsc-border-strong)',
    stroke: 'var(--text-secondary)',
  },
  {
    code: '1',
    label: 'Kırmızı',
    labelEn: 'Red',
    swatch: 'var(--kalem-fg-red)',
    bg: 'var(--kalem-bg-red)',
    flatBg: 'var(--pill-red-bg)',
    flatFg: 'var(--pill-red-fg)',
    border: 'var(--kalem-fg-red)',
    stroke: 'var(--kalem-fg-red)',
  },
  {
    code: '2',
    label: 'Turuncu',
    labelEn: 'Orange',
    swatch: 'var(--kalem-fg-orange)',
    bg: 'var(--kalem-bg-orange)',
    flatBg: 'var(--pill-orange-bg)',
    flatFg: 'var(--pill-orange-fg)',
    border: 'var(--kalem-fg-orange)',
    stroke: 'var(--kalem-fg-orange)',
  },
  {
    code: '3',
    label: 'Sarı',
    labelEn: 'Yellow',
    swatch: 'var(--kalem-fg-yellow)',
    bg: 'var(--kalem-bg-yellow)',
    flatBg: 'var(--pill-yellow-bg)',
    flatFg: 'var(--pill-yellow-fg)',
    border: 'var(--kalem-fg-yellow)',
    stroke: 'var(--kalem-fg-yellow)',
  },
  {
    code: '4',
    label: 'Yeşil',
    labelEn: 'Green',
    swatch: 'var(--kalem-fg-green)',
    bg: 'var(--kalem-bg-green)',
    flatBg: 'var(--pill-green-bg)',
    flatFg: 'var(--pill-green-fg)',
    border: 'var(--kalem-fg-green)',
    stroke: 'var(--kalem-fg-green)',
  },
  {
    code: '5',
    label: 'Mavi',
    labelEn: 'Blue',
    swatch: 'var(--kalem-fg-blue)',
    bg: 'var(--kalem-bg-blue)',
    flatBg: 'var(--pill-blue-bg)',
    flatFg: 'var(--pill-blue-fg)',
    border: 'var(--kalem-fg-blue)',
    stroke: 'var(--kalem-fg-blue)',
  },
  {
    code: '6',
    label: 'Mor',
    labelEn: 'Purple',
    swatch: 'var(--kalem-fg-purple)',
    bg: 'var(--kalem-bg-purple)',
    flatBg: 'var(--pill-purple-bg)',
    flatFg: 'var(--pill-purple-fg)',
    border: 'var(--kalem-fg-purple)',
    stroke: 'var(--kalem-fg-purple)',
  },
];

export const STICKY_PAPER_COLORS: Record<string, string> = {
  default: '#fef08a',
  '1': '#fecdd3',
  '2': '#fed7aa',
  '3': '#fef08a',
  '4': '#bbf7d0',
  '5': '#bfdbfe',
  '6': '#ddd6fe',
};

export function getCanvasColorMeta(code?: string): CanvasColorMeta {
  return CANVAS_COLORS.find((c) => c.code === code) || CANVAS_COLORS[0];
}

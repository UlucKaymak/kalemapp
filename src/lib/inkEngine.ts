import type { CanvasStroke, InkToolKind } from '@shared/types';

export interface InkColorOption {
  code: string;
  labelTr: string;
  labelEn: string;
  swatch: string;
  stroke: string;
  highlighter: string;
}

export const INK_COLORS: InkColorOption[] = [
  {
    code: 'default',
    labelTr: 'Mürekkep',
    labelEn: 'Ink',
    swatch: 'var(--text-primary)',
    stroke: 'var(--text-primary)',
    highlighter: 'var(--accent)',
  },
  {
    code: '1',
    labelTr: 'Kırmızı',
    labelEn: 'Red',
    swatch: 'var(--notion-fg-red)',
    stroke: 'var(--notion-fg-red)',
    highlighter: 'var(--notion-fg-red)',
  },
  {
    code: '2',
    labelTr: 'Turuncu',
    labelEn: 'Orange',
    swatch: 'var(--notion-fg-orange)',
    stroke: 'var(--notion-fg-orange)',
    highlighter: 'var(--notion-fg-orange)',
  },
  {
    code: '3',
    labelTr: 'Sarı',
    labelEn: 'Yellow',
    swatch: 'var(--notion-fg-yellow)',
    stroke: 'var(--notion-fg-yellow)',
    highlighter: '#facc15',
  },
  {
    code: '4',
    labelTr: 'Yeşil',
    labelEn: 'Green',
    swatch: 'var(--notion-fg-green)',
    stroke: 'var(--notion-fg-green)',
    highlighter: 'var(--notion-fg-green)',
  },
  {
    code: '5',
    labelTr: 'Mavi',
    labelEn: 'Blue',
    swatch: 'var(--notion-fg-blue)',
    stroke: 'var(--notion-fg-blue)',
    highlighter: 'var(--notion-fg-blue)',
  },
  {
    code: '6',
    labelTr: 'Mor',
    labelEn: 'Purple',
    swatch: 'var(--notion-fg-purple)',
    stroke: 'var(--notion-fg-purple)',
    highlighter: 'var(--notion-fg-purple)',
  },
];

export const PEN_WIDTH_PRESETS = [
  { id: 's', labelTr: 'İnce', labelEn: 'Thin', width: 2 },
  { id: 'm', labelTr: 'Orta', labelEn: 'Medium', width: 3.5 },
  { id: 'l', labelTr: 'Kalın', labelEn: 'Thick', width: 6.5 },
] as const;

export const HIGHLIGHTER_WIDTH_PRESETS = [
  { id: 's', labelTr: 'İnce', labelEn: 'Thin', width: 14 },
  { id: 'm', labelTr: 'Orta', labelEn: 'Medium', width: 22 },
  { id: 'l', labelTr: 'Kalın', labelEn: 'Thick', width: 32 },
] as const;

export const HIGHLIGHTER_OPACITY = 0.34;

export interface InkToolSettings {
  tool: InkToolKind;
  lastDrawTool: 'pen' | 'highlighter';
  colorCode: string;
  penWidth: number;
  highlighterWidth: number;
  visible: boolean;
}

const SETTINGS_STORAGE_KEY = 'kalem_ink_settings_v1';
const LEGACY_SETTINGS_STORAGE_KEY = 'terracota_ink_settings_v1';

export const DEFAULT_INK_SETTINGS: InkToolSettings = {
  tool: 'pen',
  lastDrawTool: 'pen',
  colorCode: 'default',
  penWidth: 3.5,
  highlighterWidth: 22,
  visible: true,
};

export function loadInkSettings(): InkToolSettings {
  try {
    const raw =
      localStorage.getItem(SETTINGS_STORAGE_KEY) ||
      localStorage.getItem(LEGACY_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_INK_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<InkToolSettings>;
    const tool: InkToolKind =
      parsed.tool === 'pen' || parsed.tool === 'highlighter' || parsed.tool === 'eraser'
        ? parsed.tool
        : 'pen';
    const lastDrawTool: 'pen' | 'highlighter' =
      parsed.lastDrawTool === 'highlighter' ? 'highlighter' : 'pen';
    const colorCode = INK_COLORS.some((c) => c.code === parsed.colorCode)
      ? (parsed.colorCode as string)
      : 'default';
    const penWidth =
      typeof parsed.penWidth === 'number' && parsed.penWidth >= 1 && parsed.penWidth <= 20
        ? parsed.penWidth
        : DEFAULT_INK_SETTINGS.penWidth;
    const highlighterWidth =
      typeof parsed.highlighterWidth === 'number' &&
      parsed.highlighterWidth >= 8 &&
      parsed.highlighterWidth <= 48
        ? parsed.highlighterWidth
        : DEFAULT_INK_SETTINGS.highlighterWidth;
    const visible = typeof parsed.visible === 'boolean' ? parsed.visible : true;
    return { tool, lastDrawTool, colorCode, penWidth, highlighterWidth, visible };
  } catch {
    return DEFAULT_INK_SETTINGS;
  }
}

export function saveInkSettings(settings: InkToolSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota
  }
}

export function getInkColorOption(code?: string): InkColorOption {
  return INK_COLORS.find((c) => c.code === code) || INK_COLORS[0];
}

export function resolveStrokeColor(
  colorCode: string,
  tool: 'pen' | 'highlighter'
): string {
  const meta = getInkColorOption(colorCode);
  return tool === 'highlighter' ? meta.highlighter : meta.stroke;
}

export function genStrokeId(): string {
  return `stroke-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Smooth quadratic Bézier SVG center-line path for uniform strokes.
 */
export function strokeToSvgPath(points: [number, number][]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const [x, y] = points[0];
    return `M ${x} ${y} L ${x + 0.5} ${y + 0.5}`;
  }
  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const mx = (points[i][0] + points[i + 1][0]) / 2;
    const my = (points[i][1] + points[i + 1][1]) / 2;
    d += ` Q ${points[i][0]} ${points[i][1]}, ${mx} ${my}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last[0]} ${last[1]}`;
  return d;
}

/**
 * Detects whether a stroke carries real stylus pressure variation (Apple Pencil, Wacom, etc.)
 * rather than flat mouse/trackpad pressure (0 or 0.5).
 */
export function hasPressureVariation(pressures?: number[]): boolean {
  if (!pressures || pressures.length < 3) return false;
  let min = 1;
  let max = 0;
  for (const p of pressures) {
    if (p < min) min = p;
    if (p > max) max = p;
  }
  return max - min > 0.06;
}

/**
 * Builds a filled variable-width ribbon SVG path from points + per-point stylus pressures.
 */
export function strokeToPressureOutlinePath(
  points: [number, number][],
  baseWidth: number,
  pressures: number[]
): string {
  const n = points.length;
  if (n < 2) return '';

  // Lightly smooth pressures to avoid jitter
  const smoothP: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const prev = pressures[Math.max(0, i - 1)] ?? 0.5;
    const curr = pressures[i] ?? 0.5;
    const next = pressures[Math.min(n - 1, i + 1)] ?? 0.5;
    smoothP[i] = prev * 0.25 + curr * 0.5 + next * 0.25;
  }

  const left: [number, number][] = [];
  const right: [number, number][] = [];

  for (let i = 0; i < n; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;

    // Perpendicular unit normal
    const nx = -dy;
    const ny = dx;

    // Subtle taper on first & last point + pressure modulation
    const p = Math.max(0.1, Math.min(1, smoothP[i]));
    const radius = Math.max(0.6, (baseWidth * (0.35 + 1.15 * p)) / 2);

    left.push([points[i][0] + nx * radius, points[i][1] + ny * radius]);
    right.push([points[i][0] - nx * radius, points[i][1] - ny * radius]);
  }

  const fmt = (pt: [number, number]) =>
    `${Math.round(pt[0] * 10) / 10} ${Math.round(pt[1] * 10) / 10}`;

  let d = `M ${fmt(left[0])}`;
  for (let i = 1; i < left.length - 1; i++) {
    const mx = (left[i][0] + left[i + 1][0]) / 2;
    const my = (left[i][1] + left[i + 1][1]) / 2;
    d += ` Q ${fmt(left[i])}, ${fmt([mx, my])}`;
  }
  d += ` L ${fmt(left[left.length - 1])}`;

  // Round tip at the end
  const lastPt = points[n - 1];
  const prevPt = points[n - 2];
  const endLen = Math.hypot(lastPt[0] - prevPt[0], lastPt[1] - prevPt[1]) || 1;
  const endR = Math.max(0.6, (baseWidth * (0.35 + 1.15 * smoothP[n - 1])) / 2);
  const endCap: [number, number] = [
    lastPt[0] + ((lastPt[0] - prevPt[0]) / endLen) * endR,
    lastPt[1] + ((lastPt[1] - prevPt[1]) / endLen) * endR,
  ];
  d += ` Q ${fmt(endCap)}, ${fmt(right[right.length - 1])}`;

  for (let i = right.length - 2; i > 0; i--) {
    const mx = (right[i][0] + right[i - 1][0]) / 2;
    const my = (right[i][1] + right[i - 1][1]) / 2;
    d += ` Q ${fmt(right[i])}, ${fmt([mx, my])}`;
  }
  d += ` L ${fmt(right[0])}`;

  // Round cap at the start
  const firstPt = points[0];
  const secondPt = points[1];
  const startLen = Math.hypot(secondPt[0] - firstPt[0], secondPt[1] - firstPt[1]) || 1;
  const startR = Math.max(0.6, (baseWidth * (0.35 + 1.15 * smoothP[0])) / 2);
  const startCap: [number, number] = [
    firstPt[0] - ((secondPt[0] - firstPt[0]) / startLen) * startR,
    firstPt[1] - ((secondPt[1] - firstPt[1]) / startLen) * startR,
  ];
  d += ` Q ${fmt(startCap)}, ${fmt(left[0])} Z`;

  return d;
}

/**
 * Shortest distance squared from point P to segment AB.
 */
function distToSegmentSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq === 0) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  const projX = ax + t * vx;
  const projY = ay + t * vy;
  return (px - projX) * (px - projX) + (py - projY) * (py - projY);
}

/**
 * Object-eraser hit test: returns true if point (x, y) touches the stroke within eraserRadius.
 */
export function hitTestStroke(
  stroke: CanvasStroke,
  x: number,
  y: number,
  eraserRadius = 12
): boolean {
  const pts = stroke.points;
  if (pts.length === 0) return false;
  const threshold = Math.max(10, stroke.width * 0.55) + eraserRadius;
  const thresholdSq = threshold * threshold;

  if (pts.length === 1) {
    const dx = x - pts[0][0];
    const dy = y - pts[0][1];
    return dx * dx + dy * dy <= thresholdSq;
  }

  // Fast bounding-box reject
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const px = pts[i][0];
    const py = pts[i][1];
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  if (
    x < minX - threshold ||
    x > maxX + threshold ||
    y < minY - threshold ||
    y > maxY + threshold
  ) {
    return false;
  }

  for (let i = 0; i < pts.length - 1; i++) {
    if (
      distToSegmentSq(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <=
      thresholdSq
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Lightweight in-memory pub/sub so simultaneous views of the same docKey
 * (e.g. Split Editor or Side Peek + Main Tab) stay in live sync.
 */
type InkSyncListener = (
  docKey: string,
  strokes: CanvasStroke[],
  sourceInstanceId: string
) => void;

const inkSyncListeners = new Set<InkSyncListener>();

export function subscribeInkSync(listener: InkSyncListener): () => void {
  inkSyncListeners.add(listener);
  return () => {
    inkSyncListeners.delete(listener);
  };
}

export function broadcastInkSync(
  docKey: string,
  strokes: CanvasStroke[],
  sourceInstanceId: string
): void {
  for (const listener of inkSyncListeners) {
    listener(docKey, strokes, sourceInstanceId);
  }
}

/**
 * Focus stack for simultaneously active InkLayer instances (e.g. Split View / Side Peek)
 * so global shortcuts (Esc, ⌘Z, P/H/E) only apply to the most recently active/interacted layer.
 */
const activeInkLayerStack: string[] = [];

export function registerActiveInkLayer(instanceId: string): void {
  const idx = activeInkLayerStack.indexOf(instanceId);
  if (idx !== -1) activeInkLayerStack.splice(idx, 1);
  activeInkLayerStack.push(instanceId);
}

export function unregisterActiveInkLayer(instanceId: string): void {
  const idx = activeInkLayerStack.indexOf(instanceId);
  if (idx !== -1) activeInkLayerStack.splice(idx, 1);
}

export function isTopActiveInkLayer(instanceId: string): boolean {
  return (
    activeInkLayerStack.length === 0 ||
    activeInkLayerStack[activeInkLayerStack.length - 1] === instanceId
  );
}

import { getStroke } from 'perfect-freehand';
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
 * Detects whether a stroke carries real hardware pressure data (Apple Pencil, Wacom,
 * or MacBook Force Touch trackpad) rather than flat mouse sentinels (0, 0.5, or 1).
 */
export function hasPressureVariation(pressures?: number[]): boolean {
  if (!pressures || pressures.length < 2) return false;
  let min = 1;
  let max = 0;
  let sum = 0;
  for (const p of pressures) {
    if (p < min) min = p;
    if (p > max) max = p;
    sum += p;
  }
  if (max - min > 0.04) return true;
  // Also honor intentional steady light or firm hardware strokes (not flat 0 / 0.5 / 1 sentinels)
  const avg = sum / pressures.length;
  return avg >= 0.05 && avg <= 0.95 && Math.abs(avg - 0.5) > 0.08;
}

/**
 * Converts a perfect-freehand polygon outline into a smooth closed SVG path string.
 */
function outlinePointsToSvgPath(outline: number[][]): string {
  if (outline.length === 0) return '';
  const fmt = (n: number) => Math.round(n * 10) / 10;
  const d: string[] = [
    'M',
    `${fmt(outline[0][0])}`,
    `${fmt(outline[0][1])}`,
    'Q',
  ];
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % outline.length];
    d.push(`${fmt(x0)}`, `${fmt(y0)}`, `${fmt((x0 + x1) / 2)}`, `${fmt((y0 + y1) / 2)}`);
  }
  d.push('Z');
  return d.join(' ');
}

/**
 * Builds a filled variable-width calligraphic ink path using perfect-freehand.
 * Uses real hardware pressure when stylus variation is present, or velocity-based
 * simulated pressure for mouse/trackpad strokes.
 */
export function strokeToFreehandPath(
  points: [number, number][],
  baseWidth: number,
  pressures?: number[]
): string {
  if (points.length === 0) return '';

  const useRealPressure = Boolean(
    pressures &&
      pressures.length === points.length &&
      hasPressureVariation(pressures)
  );

  const inputPoints = useRealPressure
    ? points.map(([x, y], i) => [x, y, pressures![i] ?? 0.5])
    : points;

  const outline = getStroke(inputPoints, {
    size: Math.max(1.5, baseWidth * 1.45),
    thinning: useRealPressure ? 0.65 : 0.45,
    smoothing: 0.55,
    streamline: 0.45,
    easing: (t) => t,
    simulatePressure: !useRealPressure,
    start: { taper: 0, cap: true },
    end: { taper: 0, cap: true },
  });

  return outlinePointsToSvgPath(outline);
}

/**
 * Backwards-compatible alias for pressure-sensitive outline path generation.
 */
export function strokeToPressureOutlinePath(
  points: [number, number][],
  baseWidth: number,
  pressures: number[]
): string {
  if (points.length < 2) return '';
  return strokeToFreehandPath(points, baseWidth, pressures);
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

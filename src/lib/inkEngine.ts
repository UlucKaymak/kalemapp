import { getStroke } from 'perfect-freehand';
import type { CanvasStroke, InkStrokeAnchor, InkToolKind } from '@shared/types';
import { getMemberColorStyle } from './memberUtils';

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
    code: 'accent',
    labelTr: 'Vurgu',
    labelEn: 'Accent',
    swatch: 'var(--accent)',
    stroke: 'var(--accent)',
    highlighter: 'var(--accent)',
  },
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
    swatch: 'var(--kalem-fg-red)',
    stroke: 'var(--kalem-fg-red)',
    highlighter: 'var(--kalem-fg-red)',
  },
  {
    code: '2',
    labelTr: 'Turuncu',
    labelEn: 'Orange',
    swatch: 'var(--kalem-fg-orange)',
    stroke: 'var(--kalem-fg-orange)',
    highlighter: 'var(--kalem-fg-orange)',
  },
  {
    code: '3',
    labelTr: 'Sarı',
    labelEn: 'Yellow',
    swatch: 'var(--kalem-fg-yellow)',
    stroke: 'var(--kalem-fg-yellow)',
    highlighter: '#facc15',
  },
  {
    code: '4',
    labelTr: 'Yeşil',
    labelEn: 'Green',
    swatch: 'var(--kalem-fg-green)',
    stroke: 'var(--kalem-fg-green)',
    highlighter: 'var(--kalem-fg-green)',
  },
  {
    code: '5',
    labelTr: 'Mavi',
    labelEn: 'Blue',
    swatch: 'var(--kalem-fg-blue)',
    stroke: 'var(--kalem-fg-blue)',
    highlighter: 'var(--kalem-fg-blue)',
  },
  {
    code: '6',
    labelTr: 'Mor',
    labelEn: 'Purple',
    swatch: 'var(--kalem-fg-purple)',
    stroke: 'var(--kalem-fg-purple)',
    highlighter: 'var(--kalem-fg-purple)',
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

export const ERASER_RADIUS_PRESETS = [
  { id: 's', labelTr: 'İnce Silgi', labelEn: 'Fine Eraser', width: 8 },
  { id: 'm', labelTr: 'Orta Silgi', labelEn: 'Medium Eraser', width: 16 },
  { id: 'l', labelTr: 'Geniş Silgi', labelEn: 'Wide Eraser', width: 28 },
] as const;

export function adjustInkToolSize(
  settings: InkToolSettings,
  deltaSteps: number
): Partial<InkToolSettings> {
  if (deltaSteps === 0) return {};
  if (settings.tool === 'highlighter') {
    const next = Math.min(
      64,
      Math.max(6, Math.round((settings.highlighterWidth + deltaSteps * 2) * 10) / 10)
    );
    return { highlighterWidth: next };
  }
  if (settings.tool === 'eraser') {
    const next = Math.min(
      64,
      Math.max(4, Math.round((settings.eraserRadius + deltaSteps * 2) * 10) / 10)
    );
    return { eraserRadius: next };
  }
  const next = Math.min(
    24,
    Math.max(1, Math.round((settings.penWidth + deltaSteps * 0.5) * 10) / 10)
  );
  return { penWidth: next };
}

export const HIGHLIGHTER_OPACITY = 0.34;

export interface InkToolSettings {
  tool: InkToolKind;
  lastDrawTool: 'pen' | 'highlighter';
  /** Legacy / active color mirror kept synced with active draw tool */
  colorCode: string;
  penColorCode: string;
  highlighterColorCode: string;
  penWidth: number;
  highlighterWidth: number;
  eraserRadius: number;
  visible: boolean;
}

const SETTINGS_STORAGE_KEY = 'kalem_ink_settings_v1';
const LEGACY_SETTINGS_STORAGE_KEY = 'terracota_ink_settings_v1';

export const DEFAULT_INK_SETTINGS: InkToolSettings = {
  tool: 'pen',
  lastDrawTool: 'pen',
  colorCode: 'accent',
  penColorCode: 'accent',
  highlighterColorCode: 'accent',
  penWidth: 3.5,
  highlighterWidth: 22,
  eraserRadius: 16,
  visible: true,
};

export function getActiveInkColorCode(
  settings: InkToolSettings,
  forTool?: 'pen' | 'highlighter'
): string {
  const effectiveTool =
    forTool ??
    (settings.tool === 'eraser' ? settings.lastDrawTool : settings.tool);
  if (effectiveTool === 'highlighter') {
    return settings.highlighterColorCode || settings.colorCode || 'accent';
  }
  return settings.penColorCode || settings.colorCode || 'accent';
}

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
    const penColorCode = 'accent';
    const highlighterColorCode = 'accent';
    const colorCode = 'accent';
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
    const eraserRadius =
      typeof parsed.eraserRadius === 'number' &&
      parsed.eraserRadius >= 6 &&
      parsed.eraserRadius <= 48
        ? parsed.eraserRadius
        : DEFAULT_INK_SETTINGS.eraserRadius;
    const visible = typeof parsed.visible === 'boolean' ? parsed.visible : true;
    return {
      tool,
      lastDrawTool,
      colorCode,
      penColorCode,
      highlighterColorCode,
      penWidth,
      highlighterWidth,
      eraserRadius,
      visible,
    };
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

export function getCursorInkColorCode(cursorColorId?: string): string {
  const key = (cursorColorId || '').trim().toLowerCase();
  if (!key || key === 'accent') return 'accent';
  const style = getMemberColorStyle(key);
  if (style.dot === 'var(--accent)') return 'accent';
  return style.dot;
}

export function getInkColorOption(code?: string): InkColorOption {
  const found = INK_COLORS.find((c) => c.code === code);
  if (found) return found;
  if (code && /^(#|rgb|hsl|var\()/i.test(code.trim())) {
    return {
      code,
      labelTr: 'İmleç Rengi',
      labelEn: 'Cursor Color',
      swatch: code,
      stroke: code,
      highlighter: code,
    };
  }
  return INK_COLORS[0];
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
 * Snaps a straight line endpoint to the nearest 15° angle increment (0°, 15°, 30°, 45°, ...)
 * when Shift is held during Pen or Highlighter drawing.
 */
export function snapStraightLineEndpoint(
  start: [number, number],
  current: [number, number]
): [number, number] {
  const dx = current[0] - start[0];
  const dy = current[1] - start[1];
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return [start[0], start[1]];
  const angle = Math.atan2(dy, dx);
  const step = Math.PI / 12; // 15°
  const snappedAngle = Math.round(angle / step) * step;
  return [
    Math.round((start[0] + Math.cos(snappedAngle) * dist) * 10) / 10,
    Math.round((start[1] + Math.sin(snappedAngle) * dist) * 10) / 10,
  ];
}

/**
 * Builds evenly spaced straight-line stroke points so both perfect-freehand and
 * SVG center-line renderers produce crisp, even-width underlines and highlights.
 */
export function buildStraightLinePoints(
  start: [number, number],
  end: [number, number]
): [number, number][] {
  const dist = Math.hypot(end[0] - start[0], end[1] - start[1]);
  if (dist < 1) return [[start[0], start[1]]];
  const steps = Math.max(2, Math.min(40, Math.ceil(dist / 16)));
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push([
      Math.round((start[0] + (end[0] - start[0]) * t) * 10) / 10,
      Math.round((start[1] + (end[1] - start[1]) * t) * 10) / 10,
    ]);
  }
  return pts;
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
  return max - min > 0.03;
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
 * Builds a filled calligraphic ink path using perfect-freehand.
 * Uses real hardware pressure (high-sensitivity variable width) only when a Digital Pen
 * provides pressure variation; mouse/trackpad strokes keep a uniform width controlled
 * solely by tool size / gestures.
 */
export function strokeToFreehandPath(
  points: [number, number][],
  baseWidth: number,
  pressures?: number[],
  straight?: boolean
): string {
  if (points.length === 0) return '';

  if (straight) {
    const outline = getStroke(points, {
      size: Math.max(2, baseWidth * 1.2),
      thinning: 0,
      smoothing: 0.5,
      streamline: 0,
      simulatePressure: false,
      start: { taper: 0, cap: true },
      end: { taper: 0, cap: true },
    });
    return outlinePointsToSvgPath(outline);
  }

  const useRealPressure = Boolean(
    pressures &&
      pressures.length === points.length &&
      hasPressureVariation(pressures)
  );

  if (!useRealPressure) {
    // Mouse / trackpad: uniform stroke width (no velocity-based pressure simulation)
    const outline = getStroke(points, {
      size: Math.max(2.5, baseWidth * 1.65),
      thinning: 0,
      smoothing: 0.5,
      streamline: 0.35,
      simulatePressure: false,
      start: { taper: 0, cap: true },
      end: { taper: 0, cap: true },
    });
    return outlinePointsToSvgPath(outline);
  }

  const inputPoints = points.map(([x, y], i) => [x, y, pressures![i] ?? 0.5]);

  const outline = getStroke(inputPoints, {
    size: Math.max(2, baseWidth * 1.85),
    thinning: 0.88,
    smoothing: 0.55,
    streamline: 0.42,
    easing: (t) => Math.pow(t, 1.35),
    simulatePressure: false,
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
 * so global shortcuts (Esc, ⌘Z, B/H/E) only apply to the most recently active/interacted layer.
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

/* ============================================================================
 * RESOLUTION-INDEPENDENT & REFLOW-RESILIENT BLOCK ANCHORING ENGINE
 * ============================================================================ */

export interface MeasuredInkAnchor {
  key: string;
  textPrefix?: string;
  index?: number;
  strictPresence?: boolean;
  /** Bounding box in stored host-origin coordinate space */
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ResolvedStrokeOffset {
  dx: number;
  dy: number;
  hidden?: boolean;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * Produces a compact normalized fingerprint (`tag:leading text`) for a DOM block
 * so strokes follow paragraphs even if new blocks are inserted above or minor edits happen.
 */
export function normalizeAnchorText(
  tag: string,
  rawText: string | null | undefined
): string {
  const cleaned = (rawText || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!cleaned) return '';
  return `${tag.toLowerCase()}:${cleaned.slice(0, 40)}`;
}

/**
 * Measures all stable ink anchors inside a scrollable host container in a single pass.
 * - Explicit `[data-ink-anchor]` blocks (e.g. `note:header`, `note:properties`)
 * - Top-level ProseMirror blocks (`.ProseMirror > *`) for Notes
 * - Base record cards/rows (`[data-inline-base-record-id]`) for Base views
 */
export function collectHostInkAnchors(
  host: HTMLElement,
  originOffset: { x: number; y: number }
): MeasuredInkAnchor[] {
  const hostRect = host.getBoundingClientRect();
  const scrollLeft = host.scrollLeft;
  const scrollTop = host.scrollTop;
  const anchors: MeasuredInkAnchor[] = [];
  const seenKeys = new Set<string>();

  const measureBox = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    return {
      left: round1(r.left - hostRect.left + scrollLeft - originOffset.x),
      top: round1(r.top - hostRect.top + scrollTop - originOffset.y),
      width: round1(r.width),
      height: round1(r.height),
    };
  };

  // 1. Explicit named anchors (Note header, properties panel, etc.)
  const explicitEls = host.querySelectorAll('[data-ink-anchor]');
  explicitEls.forEach((el) => {
    if (el.closest('[data-ink-overlay="true"]')) return;
    const key = el.getAttribute('data-ink-anchor');
    if (!key || seenKeys.has(key)) return;
    const box = measureBox(el);
    if (!box) return;
    seenKeys.add(key);
    anchors.push({ key, ...box });
  });

  // 2. Note ProseMirror top-level blocks
  const prose = host.querySelector('.ProseMirror');
  if (prose) {
    const children = prose.children;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (!(child instanceof HTMLElement)) continue;
      const box = measureBox(child);
      if (!box) continue;
      const key = `pm:${i}`;
      const textPrefix = normalizeAnchorText(child.tagName, child.textContent);
      anchors.push({
        key,
        index: i,
        ...(textPrefix ? { textPrefix } : {}),
        ...box,
      });
    }
    return anchors;
  }

  // 3. Base record cards / rows / list items (strictPresence hides strokes when filtered out)
  const recordEls = host.querySelectorAll('[data-inline-base-record-id]');
  recordEls.forEach((el) => {
    if (el.closest('[data-ink-overlay="true"]')) return;
    const recId = el.getAttribute('data-inline-base-record-id');
    if (!recId) return;
    const key = `base:item:${recId}`;
    if (seenKeys.has(key)) return;
    const box = measureBox(el);
    if (!box) return;
    seenKeys.add(key);
    anchors.push({
      key,
      strictPresence: true,
      ...box,
    });
  });

  return anchors;
}

function getStrokeCenter(points: [number, number][]): { cx: number; cy: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

/**
 * Finds the best DOM block anchor for a newly drawn stroke (supporting both direct
 * overlays and ±80px margin annotations next to paragraphs/cards).
 */
export function findBestAnchorForStroke(
  points: [number, number][],
  anchors: MeasuredInkAnchor[]
): InkStrokeAnchor | undefined {
  if (points.length === 0 || anchors.length === 0) return undefined;
  const { cx, cy } = getStrokeCenter(points);

  // Pass 1: direct vertical band + horizontal margin containment
  let best: MeasuredInkAnchor | null = null;
  let bestScore = Infinity;
  for (const a of anchors) {
    if (
      cy >= a.top - 10 &&
      cy <= a.top + a.height + 10 &&
      cx >= a.left - 80 &&
      cx <= a.left + a.width + 80
    ) {
      const verticalCenterDist = Math.abs(cy - (a.top + a.height / 2));
      const areaPenalty = (a.width * a.height) * 0.00001;
      const score = verticalCenterDist + areaPenalty;
      if (score < bestScore) {
        bestScore = score;
        best = a;
      }
    }
  }

  // Pass 2: nearest block within a short distance (e.g. underline slightly below a heading)
  if (!best) {
    let bestDist = Infinity;
    for (const a of anchors) {
      const dx =
        cx < a.left ? a.left - cx : cx > a.left + a.width ? cx - (a.left + a.width) : 0;
      const dy =
        cy < a.top ? a.top - cy : cy > a.top + a.height ? cy - (a.top + a.height) : 0;
      if (dy <= 48 && dx <= 120) {
        const dist = Math.hypot(dx, dy);
        if (dist < bestDist) {
          bestDist = dist;
          best = a;
        }
      }
    }
  }

  if (!best) return undefined;
  return {
    kind: 'block',
    key: best.key,
    ...(best.textPrefix ? { textPrefix: best.textPrefix } : {}),
    ...(typeof best.index === 'number' ? { index: best.index } : {}),
    ...(best.strictPresence ? { strictPresence: true } : {}),
    origLeft: round1(best.left),
    origTop: round1(best.top),
    refWidth: Math.max(1, round1(best.width)),
    refHeight: Math.max(1, round1(best.height)),
  };
}

/**
 * Resolves the live render translation `(dx, dy)` for a stroke relative to its DOM anchor.
 * Guarantees pixel-accurate alignment across screen resolutions, Standard/Full Width toggles,
 * Side Peek / Split View narrow panes, Base card reflows, and edits inserted above the block.
 */
export function resolveStrokeAnchorOffset(
  stroke: CanvasStroke,
  anchors: MeasuredInkAnchor[]
): ResolvedStrokeOffset {
  const anchor = stroke.anchor;
  if (!anchor || anchor.kind !== 'block' || stroke.points.length === 0) {
    return { dx: 0, dy: 0 };
  }

  let live: MeasuredInkAnchor | undefined;

  if (!anchor.key.startsWith('pm:')) {
    live = anchors.find((a) => a.key === anchor.key);
    if (!live) {
      if (anchor.strictPresence && anchors.length > 0) {
        return { dx: 0, dy: 0, hidden: true };
      }
      return { dx: 0, dy: 0 };
    }
  } else {
    const pmAnchors = anchors.filter((a) => a.key.startsWith('pm:'));
    if (pmAnchors.length === 0) return { dx: 0, dy: 0 };

    const targetIdx = anchor.index ?? 0;
    const pickClosest = (candidates: MeasuredInkAnchor[]) => {
      let best = candidates[0];
      let bestGap = Math.abs((best.index ?? 0) - targetIdx);
      for (let i = 1; i < candidates.length; i++) {
        const gap = Math.abs((candidates[i].index ?? 0) - targetIdx);
        if (gap < bestGap) {
          bestGap = gap;
          best = candidates[i];
        }
      }
      return best;
    };

    if (anchor.textPrefix) {
      // 1. Exact normalized tag + leading text match
      const exactMatches = pmAnchors.filter((a) => a.textPrefix === anchor.textPrefix);
      if (exactMatches.length > 0) {
        live = pickClosest(exactMatches);
      } else {
        // 2. Fuzzy leading-prefix match (resilient to edits at the end of the paragraph)
        const colonIdx = anchor.textPrefix.indexOf(':');
        const tagPart = colonIdx >= 0 ? anchor.textPrefix.slice(0, colonIdx + 1) : '';
        const textPart = colonIdx >= 0 ? anchor.textPrefix.slice(colonIdx + 1) : anchor.textPrefix;
        if (textPart.length >= 10) {
          const shortKey = `${tagPart}${textPart.slice(0, 14)}`;
          const fuzzyMatches = pmAnchors.filter(
            (a) =>
              a.textPrefix &&
              (a.textPrefix.startsWith(shortKey) ||
                (a.textPrefix.length >= tagPart.length + 10 &&
                  anchor.textPrefix!.startsWith(a.textPrefix)))
          );
          if (fuzzyMatches.length > 0) {
            live = pickClosest(fuzzyMatches);
          }
        }
      }
    }

    // 3. Fallback to original block index
    if (!live && typeof anchor.index === 'number') {
      live = pmAnchors.find((a) => a.index === anchor.index);
    }

    if (!live) return { dx: 0, dy: 0 };
  }

  const { cx, cy } = getStrokeCenter(stroke.points);
  const localCenterX = cx - anchor.origLeft;
  const localCenterY = cy - anchor.origTop;

  // Horizontal: pin left-aligned body/headings/left-margin to block.left;
  // pin right-margin annotations (>85% across block) to block.right.
  const dx =
    localCenterX > anchor.refWidth * 0.85
      ? live.left + live.width - (anchor.origLeft + anchor.refWidth)
      : live.left - anchor.origLeft;

  // Vertical: pixel-exact block.top shift; proportionally adjust lower-line strokes
  // only when a multi-line paragraph actually wrapped taller/shorter on a narrower screen.
  const heightRatio = live.height / Math.max(1, anchor.refHeight);
  const dy =
    anchor.refHeight > 24 &&
    Math.abs(heightRatio - 1) > 0.08 &&
    localCenterY > 24 &&
    localCenterY <= anchor.refHeight + 16
      ? live.top + localCenterY * heightRatio - cy
      : live.top - anchor.origTop;

  return { dx: round1(dx), dy: round1(dy) };
}

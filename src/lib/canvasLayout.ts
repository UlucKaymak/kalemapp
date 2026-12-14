import type { CanvasEdge, CanvasEdgeSide, CanvasNode } from '@shared/types';

export type CanvasAlignment =
  | 'left'
  | 'center'
  | 'right'
  | 'top'
  | 'middle'
  | 'bottom';

export type CanvasDistributeAxis = 'horizontal' | 'vertical';

export type CanvasSizeMatchDimension = 'width' | 'height' | 'both';

export interface SmartGuide {
  orientation: 'vertical' | 'horizontal';
  pos: number;
  from: number;
  to: number;
}

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export interface ArrayDuplicateOptions {
  rows: number;
  cols: number;
  gapX: number;
  gapY: number;
}

export function getNodesBoundingBox(nodes: CanvasNode[]): BoundingBox | null {
  if (nodes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.width);
    maxY = Math.max(maxY, n.y + n.height);
  }
  const width = maxX - minX;
  const height = maxY - minY;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    centerX: minX + width / 2,
    centerY: minY + height / 2,
  };
}

export function alignNodes(
  nodes: CanvasNode[],
  selectedIds: string[],
  alignment: CanvasAlignment
): CanvasNode[] {
  const selSet = new Set(selectedIds);
  const selected = nodes.filter((n) => selSet.has(n.id));
  if (selected.length < 2) return nodes;

  const box = getNodesBoundingBox(selected);
  if (!box) return nodes;

  return nodes.map((n) => {
    if (!selSet.has(n.id)) return n;
    switch (alignment) {
      case 'left':
        return { ...n, x: Math.round(box.minX) };
      case 'center':
        return { ...n, x: Math.round(box.centerX - n.width / 2) };
      case 'right':
        return { ...n, x: Math.round(box.maxX - n.width) };
      case 'top':
        return { ...n, y: Math.round(box.minY) };
      case 'middle':
        return { ...n, y: Math.round(box.centerY - n.height / 2) };
      case 'bottom':
        return { ...n, y: Math.round(box.maxY - n.height) };
    }
  });
}

export function distributeNodes(
  nodes: CanvasNode[],
  selectedIds: string[],
  axis: CanvasDistributeAxis
): CanvasNode[] {
  const selSet = new Set(selectedIds);
  const selected = nodes.filter((n) => selSet.has(n.id));
  if (selected.length < 3) return nodes;

  const sorted = [...selected].sort((a, b) => {
    if (axis === 'horizontal') {
      return a.x - b.x || a.y - b.y || a.id.localeCompare(b.id);
    }
    return a.y - b.y || a.x - b.x || a.id.localeCompare(b.id);
  });

  const positions = new Map<string, number>();

  if (axis === 'horizontal') {
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const totalSpan = last.x + last.width - first.x;
    const totalWidths = sorted.reduce((acc, n) => acc + n.width, 0);
    const gap = (totalSpan - totalWidths) / (sorted.length - 1);

    let cursor = first.x;
    for (let i = 0; i < sorted.length; i++) {
      const n = sorted[i];
      if (i === 0) {
        positions.set(n.id, n.x);
      } else if (i === sorted.length - 1) {
        positions.set(n.id, last.x);
      } else {
        positions.set(n.id, Math.round(cursor));
      }
      cursor += n.width + gap;
    }

    return nodes.map((n) => {
      const nextX = positions.get(n.id);
      return nextX !== undefined ? { ...n, x: nextX } : n;
    });
  } else {
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const totalSpan = last.y + last.height - first.y;
    const totalHeights = sorted.reduce((acc, n) => acc + n.height, 0);
    const gap = (totalSpan - totalHeights) / (sorted.length - 1);

    let cursor = first.y;
    for (let i = 0; i < sorted.length; i++) {
      const n = sorted[i];
      if (i === 0) {
        positions.set(n.id, n.y);
      } else if (i === sorted.length - 1) {
        positions.set(n.id, last.y);
      } else {
        positions.set(n.id, Math.round(cursor));
      }
      cursor += n.height + gap;
    }

    return nodes.map((n) => {
      const nextY = positions.get(n.id);
      return nextY !== undefined ? { ...n, y: nextY } : n;
    });
  }
}

export function tidyUpNodes(
  nodes: CanvasNode[],
  selectedIds: string[],
  gap = 24,
  forcedCols?: number
): CanvasNode[] {
  const selSet = new Set(selectedIds);
  const selected = nodes.filter((n) => selSet.has(n.id));
  if (selected.length < 2) return nodes;

  const box = getNodesBoundingBox(selected);
  if (!box) return nodes;

  // Determine a natural column count based on current spatial layout unless explicitly specified
  let cols = forcedCols;
  if (!cols || cols < 1) {
    const aspect = box.width / Math.max(1, box.height);
    if (selected.length <= 6 && aspect > 2.2) {
      cols = selected.length; // Clearly a horizontal row
    } else if (selected.length <= 6 && aspect < 0.45) {
      cols = 1; // Clearly a vertical column
    } else {
      cols = Math.ceil(Math.sqrt(selected.length));
    }
  }
  cols = Math.max(1, Math.min(selected.length, Math.floor(cols)));

  // Sort in visual reading order (top-to-bottom banded by median height, then left-to-right)
  const heights = selected.map((n) => n.height).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 120;
  const rowTolerance = Math.max(24, medianH * 0.45);

  const byY = [...selected].sort((a, b) => a.y - b.y || a.x - b.x);
  const ordered: CanvasNode[] = [];
  let rowBand: CanvasNode[] = [];
  let bandAnchorY = byY[0].y;

  for (const n of byY) {
    if (rowBand.length === 0 || Math.abs(n.y - bandAnchorY) <= rowTolerance) {
      rowBand.push(n);
    } else {
      rowBand.sort((a, b) => a.x - b.x || a.y - b.y);
      ordered.push(...rowBand);
      rowBand = [n];
      bandAnchorY = n.y;
    }
  }
  if (rowBand.length > 0) {
    rowBand.sort((a, b) => a.x - b.x || a.y - b.y);
    ordered.push(...rowBand);
  }

  const rowCount = Math.ceil(ordered.length / cols);
  const colWidths = new Array<number>(cols).fill(0);
  const rowHeights = new Array<number>(rowCount).fill(0);

  for (let i = 0; i < ordered.length; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    colWidths[c] = Math.max(colWidths[c], ordered[i].width);
    rowHeights[r] = Math.max(rowHeights[r], ordered[i].height);
  }

  const colOffsets = new Array<number>(cols).fill(0);
  for (let c = 1; c < cols; c++) {
    colOffsets[c] = colOffsets[c - 1] + colWidths[c - 1] + gap;
  }

  const rowOffsets = new Array<number>(rowCount).fill(0);
  for (let r = 1; r < rowCount; r++) {
    rowOffsets[r] = rowOffsets[r - 1] + rowHeights[r - 1] + gap;
  }

  const nextPos = new Map<string, { x: number; y: number }>();
  for (let i = 0; i < ordered.length; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    nextPos.set(ordered[i].id, {
      x: Math.round(box.minX + colOffsets[c]),
      y: Math.round(box.minY + rowOffsets[r]),
    });
  }

  return nodes.map((n) => {
    const pos = nextPos.get(n.id);
    return pos ? { ...n, x: pos.x, y: pos.y } : n;
  });
}

export function matchNodeSizes(
  nodes: CanvasNode[],
  selectedIds: string[],
  dimension: CanvasSizeMatchDimension
): CanvasNode[] {
  const selSet = new Set(selectedIds);
  const selected = nodes.filter((n) => selSet.has(n.id));
  if (selected.length < 2) return nodes;

  const maxW = Math.max(...selected.map((n) => n.width));
  const maxH = Math.max(...selected.map((n) => n.height));

  return nodes.map((n) => {
    if (!selSet.has(n.id)) return n;
    return {
      ...n,
      width: dimension === 'width' || dimension === 'both' ? Math.round(maxW) : n.width,
      height: dimension === 'height' || dimension === 'both' ? Math.round(maxH) : n.height,
    };
  });
}

export function wrapSelectionInGroup(
  nodes: CanvasNode[],
  selectedIds: string[],
  genId: (prefix: string) => string,
  label = 'Çerçeve'
): { nodes: CanvasNode[]; groupNode: CanvasNode } | null {
  const selSet = new Set(selectedIds);
  const selected = nodes.filter((n) => selSet.has(n.id));
  const box = getNodesBoundingBox(selected);
  if (!box) return null;

  const padLeft = 32;
  const padRight = 32;
  const padTop = 44;
  const padBottom = 32;

  const groupNode: CanvasNode = {
    id: genId('group'),
    type: 'group',
    x: Math.round(box.minX - padLeft),
    y: Math.round(box.minY - padTop),
    width: Math.round(box.width + padLeft + padRight),
    height: Math.round(box.height + padTop + padBottom),
    color: 'default',
    label,
  };

  return {
    nodes: [groupNode, ...nodes],
    groupNode,
  };
}

export function createArrayDuplicates(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  selectedIds: string[],
  options: ArrayDuplicateOptions,
  genId: (prefix: string) => string
): {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  createdNodeIds: string[];
} {
  const rows = Math.max(1, Math.min(12, Math.floor(options.rows)));
  const cols = Math.max(1, Math.min(12, Math.floor(options.cols)));
  const gapX = Math.max(0, Math.min(400, Math.round(options.gapX)));
  const gapY = Math.max(0, Math.min(400, Math.round(options.gapY)));

  if (rows === 1 && cols === 1) {
    return { nodes, edges, createdNodeIds: [] };
  }

  const selSet = new Set(selectedIds);
  const selected = nodes.filter((n) => selSet.has(n.id));
  const box = getNodesBoundingBox(selected);
  if (!box) {
    return { nodes, edges, createdNodeIds: [] };
  }

  const internalEdges = edges.filter(
    (e) => selSet.has(e.fromNode) && selSet.has(e.toNode)
  );

  const newNodes: CanvasNode[] = [];
  const newEdges: CanvasEdge[] = [];
  const createdNodeIds: string[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === 0 && c === 0) continue; // Keep original selection at (0, 0)
      const offsetX = Math.round(c * (box.width + gapX));
      const offsetY = Math.round(r * (box.height + gapY));
      const idMap = new Map<string, string>();

      for (const n of selected) {
        const nextId = genId(n.type);
        idMap.set(n.id, nextId);
        createdNodeIds.push(nextId);
        newNodes.push({
          ...n,
          crop: n.crop ? { ...n.crop } : undefined,
          id: nextId,
          x: Math.round(n.x + offsetX),
          y: Math.round(n.y + offsetY),
        });
      }

      for (const e of internalEdges) {
        const mappedFrom = idMap.get(e.fromNode);
        const mappedTo = idMap.get(e.toNode);
        if (!mappedFrom || !mappedTo) continue;
        newEdges.push({
          ...e,
          id: genId('edge'),
          fromNode: mappedFrom,
          toNode: mappedTo,
        });
      }
    }
  }

  return {
    nodes: [...nodes, ...newNodes],
    edges: [...edges, ...newEdges],
    createdNodeIds,
  };
}

export function computeSmartGuides(
  allNodes: CanvasNode[],
  movingIds: Set<string>,
  rawDx: number,
  rawDy: number,
  initialPositions: Map<string, { x: number; y: number }>,
  zoom: number
): { dx: number; dy: number; guides: SmartGuide[] } {
  const movingNodes = allNodes.filter((n) => movingIds.has(n.id));
  if (movingNodes.length === 0) {
    return { dx: rawDx, dy: rawDy, guides: [] };
  }

  // Candidate bounding box of the moving selection at (rawDx, rawDy)
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of movingNodes) {
    const orig = initialPositions.get(n.id);
    if (!orig) continue;
    const x = orig.x + rawDx;
    const y = orig.y + rawDy;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + n.width);
    maxY = Math.max(maxY, y + n.height);
  }

  if (!Number.isFinite(minX)) {
    return { dx: rawDx, dy: rawDy, guides: [] };
  }

  const movLeft = minX;
  const movRight = maxX;
  const movCenterX = (minX + maxX) / 2;
  const movTop = minY;
  const movBottom = maxY;
  const movCenterY = (minY + maxY) / 2;

  const threshold = Math.max(4, Math.min(12, 6 / Math.max(0.2, zoom)));
  const targets = allNodes.filter((n) => !movingIds.has(n.id));

  let bestSnapX: number | null = null;
  let bestDistX = threshold + 0.001;
  let bestSnapY: number | null = null;
  let bestDistY = threshold + 0.001;

  const movingXs = [movLeft, movCenterX, movRight];
  const movingYs = [movTop, movCenterY, movBottom];

  for (const t of targets) {
    const tXs = [t.x, t.x + t.width / 2, t.x + t.width];
    for (const mx of movingXs) {
      for (const tx of tXs) {
        const diff = tx - mx;
        const abs = Math.abs(diff);
        if (abs < bestDistX) {
          bestDistX = abs;
          bestSnapX = diff;
        }
      }
    }

    const tYs = [t.y, t.y + t.height / 2, t.y + t.height];
    for (const my of movingYs) {
      for (const ty of tYs) {
        const diff = ty - my;
        const abs = Math.abs(diff);
        if (abs < bestDistY) {
          bestDistY = abs;
          bestSnapY = diff;
        }
      }
    }
  }

  const finalDx = bestSnapX !== null ? rawDx + bestSnapX : rawDx;
  const finalDy = bestSnapY !== null ? rawDy + bestSnapY : rawDy;

  const snappedLeft = movLeft + (bestSnapX ?? 0);
  const snappedRight = movRight + (bestSnapX ?? 0);
  const snappedCenterX = movCenterX + (bestSnapX ?? 0);
  const snappedTop = movTop + (bestSnapY ?? 0);
  const snappedBottom = movBottom + (bestSnapY ?? 0);
  const snappedCenterY = movCenterY + (bestSnapY ?? 0);

  const guides: SmartGuide[] = [];
  const EPS = 0.75;
  const TAIL = 18;

  if (bestSnapX !== null) {
    const snappedXs = [snappedLeft, snappedCenterX, snappedRight];
    const guideMap = new Map<number, { from: number; to: number }>();

    for (const sx of snappedXs) {
      const key = Math.round(sx * 2) / 2;
      for (const t of targets) {
        const tXs = [t.x, t.x + t.width / 2, t.x + t.width];
        if (tXs.some((tx) => Math.abs(tx - sx) <= EPS)) {
          const from = Math.min(snappedTop, t.y) - TAIL;
          const to = Math.max(snappedBottom, t.y + t.height) + TAIL;
          const existing = guideMap.get(key);
          if (existing) {
            existing.from = Math.min(existing.from, from);
            existing.to = Math.max(existing.to, to);
          } else {
            guideMap.set(key, { from, to });
          }
        }
      }
    }

    for (const [pos, span] of guideMap.entries()) {
      guides.push({
        orientation: 'vertical',
        pos,
        from: span.from,
        to: span.to,
      });
    }
  }

  if (bestSnapY !== null) {
    const snappedYs = [snappedTop, snappedCenterY, snappedBottom];
    const guideMap = new Map<number, { from: number; to: number }>();

    for (const sy of snappedYs) {
      const key = Math.round(sy * 2) / 2;
      for (const t of targets) {
        const tYs = [t.y, t.y + t.height / 2, t.y + t.height];
        if (tYs.some((ty) => Math.abs(ty - sy) <= EPS)) {
          const from = Math.min(snappedLeft, t.x) - TAIL;
          const to = Math.max(snappedRight, t.x + t.width) + TAIL;
          const existing = guideMap.get(key);
          if (existing) {
            existing.from = Math.min(existing.from, from);
            existing.to = Math.max(existing.to, to);
          } else {
            guideMap.set(key, { from, to });
          }
        }
      }
    }

    for (const [pos, span] of guideMap.entries()) {
      guides.push({
        orientation: 'horizontal',
        pos,
        from: span.from,
        to: span.to,
      });
    }
  }

  return { dx: finalDx, dy: finalDy, guides };
}

export type CanvasZOrderAction = 'front' | 'back' | 'forward' | 'backward';

/**
 * Reorders selected nodes in z-order while keeping groups ordered among groups
 * and regular cards ordered among regular cards (since groups always render behind).
 */
export function reorderNodesZOrder(
  nodes: CanvasNode[],
  selectedIds: string[],
  action: CanvasZOrderAction
): CanvasNode[] {
  if (selectedIds.length === 0 || nodes.length < 2) return nodes;
  const selSet = new Set(selectedIds);

  const reorderBucket = (bucket: CanvasNode[]): CanvasNode[] => {
    const hasSelected = bucket.some((n) => selSet.has(n.id));
    if (!hasSelected || bucket.length < 2) return bucket;

    if (action === 'front') {
      const rest = bucket.filter((n) => !selSet.has(n.id));
      const picked = bucket.filter((n) => selSet.has(n.id));
      return [...rest, ...picked];
    }
    if (action === 'back') {
      const picked = bucket.filter((n) => selSet.has(n.id));
      const rest = bucket.filter((n) => !selSet.has(n.id));
      return [...picked, ...rest];
    }
    if (action === 'forward') {
      const next = [...bucket];
      for (let i = next.length - 2; i >= 0; i--) {
        if (selSet.has(next[i].id) && !selSet.has(next[i + 1].id)) {
          const tmp = next[i];
          next[i] = next[i + 1];
          next[i + 1] = tmp;
        }
      }
      return next;
    }
    // backward
    const next = [...bucket];
    for (let i = 1; i < next.length; i++) {
      if (selSet.has(next[i].id) && !selSet.has(next[i - 1].id)) {
        const tmp = next[i];
        next[i] = next[i - 1];
        next[i - 1] = tmp;
      }
    }
    return next;
  };

  const groups = reorderBucket(nodes.filter((n) => n.type === 'group'));
  const regular = reorderBucket(nodes.filter((n) => n.type !== 'group'));
  return [...groups, ...regular];
}

export interface ArrayPreviewBox {
  x: number;
  y: number;
  width: number;
  height: number;
  isGroup: boolean;
}

/**
 * Computes live ghost preview rectangles for Figma-style Array Duplicate
 * before the user commits the operation.
 */
export function computeArrayPreviewBoxes(
  nodes: CanvasNode[],
  selectedIds: string[],
  options: ArrayDuplicateOptions
): ArrayPreviewBox[] {
  const rows = Math.max(1, Math.min(12, Math.floor(options.rows || 1)));
  const cols = Math.max(1, Math.min(12, Math.floor(options.cols || 1)));
  const gapX = Math.max(0, Math.min(400, Math.round(options.gapX || 0)));
  const gapY = Math.max(0, Math.min(400, Math.round(options.gapY || 0)));
  if (rows === 1 && cols === 1) return [];

  const selSet = new Set(selectedIds);
  const selected = nodes.filter((n) => selSet.has(n.id));
  const box = getNodesBoundingBox(selected);
  if (!box) return [];

  const previews: ArrayPreviewBox[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === 0 && c === 0) continue;
      const offsetX = Math.round(c * (box.width + gapX));
      const offsetY = Math.round(r * (box.height + gapY));
      for (const n of selected) {
        previews.push({
          x: Math.round(n.x + offsetX),
          y: Math.round(n.y + offsetY),
          width: n.width,
          height: n.height,
          isGroup: n.type === 'group',
        });
      }
    }
  }
  return previews;
}

/**
 * Clones selected nodes (plus any internal edges between them) shifted by (offsetX, offsetY).
 * Used by Smart Duplicate (Cmd+D), Clipboard Paste (Cmd+V), and prototyping workflows.
 */
export function cloneSelectionWithOffset(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  selectedIds: string[],
  offsetX: number,
  offsetY: number,
  genId: (prefix: string) => string
): {
  clonedNodes: CanvasNode[];
  clonedEdges: CanvasEdge[];
  idMap: Map<string, string>;
} {
  const selSet = new Set(selectedIds);
  const selected = nodes.filter((n) => selSet.has(n.id));
  if (selected.length === 0) {
    return { clonedNodes: [], clonedEdges: [], idMap: new Map() };
  }

  const idMap = new Map<string, string>();
  const clonedNodes: CanvasNode[] = [];

  for (const n of selected) {
    const nextId = genId(n.type);
    idMap.set(n.id, nextId);
    clonedNodes.push({
      ...n,
      crop: n.crop ? { ...n.crop } : undefined,
      id: nextId,
      x: Math.round(n.x + offsetX),
      y: Math.round(n.y + offsetY),
    });
  }

  const clonedEdges: CanvasEdge[] = [];
  for (const e of edges) {
    const mappedFrom = idMap.get(e.fromNode);
    const mappedTo = idMap.get(e.toNode);
    if (!mappedFrom || !mappedTo) continue;
    clonedEdges.push({
      ...e,
      id: genId('edge'),
      fromNode: mappedFrom,
      toNode: mappedTo,
    });
  }

  return { clonedNodes, clonedEdges, idMap };
}

/**
 * Picks the closest of the 4 cardinal anchor ports (top/right/bottom/left)
 * on a target node to a given world point.
 */
export function findNearestAnchorSide(
  node: CanvasNode,
  point: { x: number; y: number }
): CanvasEdgeSide {
  const candidates: { side: CanvasEdgeSide; x: number; y: number }[] = [
    { side: 'top', x: node.x + node.width / 2, y: node.y },
    { side: 'right', x: node.x + node.width, y: node.y + node.height / 2 },
    { side: 'bottom', x: node.x + node.width / 2, y: node.y + node.height },
    { side: 'left', x: node.x, y: node.y + node.height / 2 },
  ];
  let best: CanvasEdgeSide = 'left';
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = Math.hypot(point.x - c.x, point.y - c.y);
    if (d < bestDist) {
      bestDist = d;
      best = c.side;
    }
  }
  return best;
}

/**
 * Nudges selected nodes (plus any nodes visually contained inside selected groups)
 * by (dx, dy) pixels.
 */
export function nudgeNodes(
  nodes: CanvasNode[],
  selectedIds: string[],
  dx: number,
  dy: number
): CanvasNode[] {
  if (selectedIds.length === 0 || (dx === 0 && dy === 0)) return nodes;
  const carryIds = new Set(selectedIds);
  for (const id of selectedIds) {
    const grp = nodes.find((n) => n.id === id && n.type === 'group');
    if (!grp) continue;
    for (const c of nodes) {
      if (c.id === grp.id) continue;
      const cx = c.x + c.width / 2;
      const cy = c.y + c.height / 2;
      if (
        cx >= grp.x &&
        cx <= grp.x + grp.width &&
        cy >= grp.y &&
        cy <= grp.y + grp.height
      ) {
        carryIds.add(c.id);
      }
    }
  }
  return nodes.map((n) =>
    carryIds.has(n.id) ? { ...n, x: Math.round(n.x + dx), y: Math.round(n.y + dy) } : n
  );
}

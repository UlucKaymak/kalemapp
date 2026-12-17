import type {
  CanvasEdge,
  CanvasEdgeSide,
  CanvasFlexJustify,
  CanvasLayoutMode,
  CanvasNode,
  CanvasStroke,
} from '@shared/types';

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

export type CanvasAutoLayoutDirection = 'vertical' | 'horizontal';

export type CanvasAutoLayoutAlign = 'start' | 'center' | 'end' | 'stretch';

export interface AutoLayoutOptions {
  mode?: CanvasLayoutMode;
  direction: CanvasAutoLayoutDirection;
  gap: number;
  align?: CanvasAutoLayoutAlign;
  justify?: CanvasFlexJustify;
  wrap?: boolean;
  columns?: number;
  columnGap?: number;
  rowGap?: number;
  padding?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  fitFrame?: boolean;
  autoSizeItems?: boolean;
  reverse?: boolean;
  reverseOnce?: boolean;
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

  const padLeft = 28;
  const padRight = 28;
  const padTop = 28;
  const padBottom = 28;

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

/**
 * Finds the immediate (smallest-area) parent Group/Frame containing `node`'s center.
 */
export function isNodeInsideGroup(
  node: Pick<CanvasNode, 'id' | 'type' | 'x' | 'y' | 'width' | 'height'>,
  group: Pick<CanvasNode, 'id' | 'type' | 'x' | 'y' | 'width' | 'height'>
): boolean {
  if (group.type !== 'group' || group.id === node.id) return false;
  const nodeArea = Math.max(1, node.width * node.height);
  const groupArea = group.width * group.height;
  if (node.type === 'group' && groupArea <= nodeArea) return false;

  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  if (
    cx >= group.x &&
    cx <= group.x + group.width &&
    cy >= group.y &&
    cy <= group.y + group.height
  ) {
    return true;
  }

  const overlapW = Math.min(node.x + node.width, group.x + group.width) - Math.max(node.x, group.x);
  const overlapH = Math.min(node.y + node.height, group.y + group.height) - Math.max(node.y, group.y);
  if (overlapW <= 0 || overlapH <= 0) return false;
  const overlapArea = overlapW * overlapH;
  return overlapArea / nodeArea >= 0.25;
}

export function findImmediateParentGroup(
  nodes: CanvasNode[],
  node: CanvasNode
): CanvasNode | null {
  let best: CanvasNode | null = null;
  let bestArea = Infinity;
  for (const cand of nodes) {
    if (!isNodeInsideGroup(node, cand)) continue;
    const candArea = cand.width * cand.height;
    if (candArea < bestArea) {
      best = cand;
      bestArea = candArea;
    }
  }
  return best;
}

/**
 * Returns all direct child nodes whose immediate parent Group/Frame is `group`.
 */
export function getDirectGroupChildren(
  nodes: CanvasNode[],
  group: CanvasNode
): CanvasNode[] {
  return nodes.filter((n) => findImmediateParentGroup(nodes, n)?.id === group.id);
}

/**
 * Returns all descendant nodes (direct children + nested sub-group descendants) of `group`.
 */
export function getAllGroupDescendants(
  nodes: CanvasNode[],
  group: CanvasNode
): CanvasNode[] {
  const result: CanvasNode[] = [];
  const visited = new Set<string>([group.id]);
  const walk = (parent: CanvasNode) => {
    for (const child of getDirectGroupChildren(nodes, parent)) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      result.push(child);
      if (child.type === 'group') {
        walk(child);
      }
    }
  };
  walk(group);
  return result;
}

/**
 * Returns all non-group child nodes whose visual center lies inside the given Group/Frame.
 */
export function getGroupChildren(
  nodes: CanvasNode[],
  group: CanvasNode
): CanvasNode[] {
  return nodes.filter((n) => isNodeInsideGroup(n, group));
}

export interface CanvasLayerTree {
  rootNodes: CanvasNode[];
  childrenByGroupId: Map<string, CanvasNode[]>;
}

/**
 * Builds a Figma-style hierarchical layer tree (topmost z-order first).
 */
export function buildCanvasLayerTree(nodes: CanvasNode[]): CanvasLayerTree {
  const childrenByGroupId = new Map<string, CanvasNode[]>();
  const rootNodes: CanvasNode[] = [];

  // Iterate in reverse z-order so topmost layers appear first
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i];
    const parent = findImmediateParentGroup(nodes, node);
    if (parent) {
      const list = childrenByGroupId.get(parent.id) || [];
      list.push(node);
      childrenByGroupId.set(parent.id, list);
    } else {
      rootNodes.push(node);
    }
  }

  return { rootNodes, childrenByGroupId };
}

/**
 * Wraps the selected nodes in a new Group/Frame and immediately arranges them
 * in a vertical or horizontal Auto Layout stack while preserving individual box sizes.
 */
export function reflowFramesWithLayout(
  nodes: CanvasNode[],
  targetFrameIds?: Set<string>
): CanvasNode[] {
  // Reflow smallest (innermost) frames first so nested frames settle before outer frames
  const layoutFrames = nodes
    .filter(
      (f) =>
        f.type === 'group' &&
        Boolean(f.layout) &&
        (!targetFrameIds || targetFrameIds.has(f.id))
    )
    .sort((a, b) => a.width * a.height - b.width * b.height);

  let nextNodes = nodes;
  for (const frame of layoutFrames) {
    const live = nextNodes.find((n) => n.id === frame.id);
    if (!live || !live.layout) continue;
    nextNodes = applyAutoLayout(nextNodes, [live.id], {
      ...live.layout,
      autoSizeItems: Boolean(live.layout.autoSizeItems),
    });
  }
  return nextNodes;
}

export function groupAndAutoLayout(
  nodes: CanvasNode[],
  selectedIds: string[],
  genId: (prefix: string) => string,
  options: AutoLayoutOptions,
  label = 'Çerçeve'
): { nodes: CanvasNode[]; groupNode: CanvasNode } | null {
  const wrapped = wrapSelectionInGroup(nodes, selectedIds, genId, label);
  if (!wrapped) return null;
  const arranged = applyAutoLayout(
    wrapped.nodes,
    [wrapped.groupNode.id],
    {
      ...options,
      autoSizeItems: false,
      fitFrame: options.fitFrame ?? true,
    }
  );
  const updatedGroup =
    arranged.find((n) => n.id === wrapped.groupNode.id) || wrapped.groupNode;
  return { nodes: arranged, groupNode: updatedGroup };
}

/**
 * Figma-style Auto Layout (Vertical / Horizontal Array Stack):
 * - When a single Group/Frame is selected, arranges all items inside that Frame
 *   into a clean vertical or horizontal stack with configurable gap, cross-axis
 *   alignment (start/center/end/stretch), padding, and optional frame auto-fit.
 * - When 2+ nodes are selected directly, arranges those selected nodes into a
 *   vertical or horizontal stack anchored at the selection's top-left corner.
 */
export function applyAutoLayout(
  nodes: CanvasNode[],
  selectedIds: string[],
  options: AutoLayoutOptions
): CanvasNode[] {
  if (selectedIds.length === 0) return nodes;
  const mode: CanvasLayoutMode = options.mode ?? 'flex';
  const gap = Math.max(0, Math.min(400, Math.round(options.gap ?? 16)));
  const align: CanvasAutoLayoutAlign = options.align ?? 'start';
  const justify: CanvasFlexJustify = options.justify ?? 'start';
  const wrap = Boolean(options.wrap);
  const columns = Math.max(1, Math.min(12, Math.round(options.columns ?? 3)));
  const columnGap = Math.max(0, Math.min(400, Math.round(options.columnGap ?? gap)));
  const rowGap = Math.max(0, Math.min(400, Math.round(options.rowGap ?? gap)));
  const padding = Math.max(0, Math.min(160, Math.round(options.padding ?? 24)));
  const padTopVal = Math.max(0, Math.min(160, Math.round(options.paddingTop ?? padding)));
  const padRightVal = Math.max(0, Math.min(160, Math.round(options.paddingRight ?? padding)));
  const padBottomVal = Math.max(0, Math.min(160, Math.round(options.paddingBottom ?? padding)));
  const padLeftVal = Math.max(0, Math.min(160, Math.round(options.paddingLeft ?? padding)));
  const autoSizeItems = Boolean(options.autoSizeItems);
  const fitFrame = autoSizeItems ? false : (options.fitFrame ?? true);
  const direction = options.direction;
  const reverse = Boolean(options.reverse);

  const selSet = new Set(selectedIds);
  const selected = nodes.filter((n) => selSet.has(n.id));
  if (selected.length === 0) return nodes;

  const isSingleGroup = selected.length === 1 && selected[0].type === 'group';
  const hostGroup = isSingleGroup ? selected[0] : null;
  const rawItems = hostGroup ? getDirectGroupChildren(nodes, hostGroup) : selected;
  const items = hostGroup
    ? rawItems.filter((n) => n.layoutPosition !== 'absolute')
    : rawItems;
  if (items.length === 0) {
    if (hostGroup) {
      return nodes.map((n) =>
        n.id === hostGroup.id
          ? {
              ...n,
              layout: {
                mode,
                direction,
                gap,
                padding,
                ...(options.paddingTop !== undefined ? { paddingTop: padTopVal } : {}),
                ...(options.paddingRight !== undefined ? { paddingRight: padRightVal } : {}),
                ...(options.paddingBottom !== undefined ? { paddingBottom: padBottomVal } : {}),
                ...(options.paddingLeft !== undefined ? { paddingLeft: padLeftVal } : {}),
                align,
                justify,
                wrap,
                reverse,
                columns,
                columnGap,
                rowGap,
                fitFrame,
                autoSizeItems,
              },
            }
          : n
      );
    }
    return nodes;
  }

  // Sort items deterministically along natural reading/layout order with row/col tolerance
  const ordered = [...items].sort((a, b) => {
    if (mode === 'grid' || (wrap && direction === 'horizontal')) {
      const rowTol = Math.min(a.height, b.height) * 0.4;
      if (Math.abs(a.y - b.y) > rowTol) return a.y - b.y;
      return a.x - b.x || a.id.localeCompare(b.id);
    }
    if (wrap && direction === 'vertical') {
      const colTol = Math.min(a.width, b.width) * 0.4;
      if (Math.abs(a.x - b.x) > colTol) return a.x - b.x;
      return a.y - b.y || a.id.localeCompare(b.id);
    }
    if (direction === 'vertical') {
      return reverse
        ? b.y - a.y || a.x - b.x || a.id.localeCompare(b.id)
        : a.y - b.y || a.x - b.x || a.id.localeCompare(b.id);
    }
    return reverse
      ? b.x - a.x || a.y - b.y || a.id.localeCompare(b.id)
      : a.x - b.x || a.y - b.y || a.id.localeCompare(b.id);
  });

  if (options.reverseOnce) {
    ordered.reverse();
  }

  const maxW = Math.max(...ordered.map((n) => n.width));
  const maxH = Math.max(...ordered.map((n) => n.height));

  const padTop = hostGroup ? padTopVal : 0;
  const padRight = hostGroup ? padRightVal : 0;
  const padBottom = hostGroup ? padBottomVal : 0;
  const padLeft = hostGroup ? padLeftVal : 0;

  let originX: number;
  let originY: number;
  if (hostGroup) {
    originX = hostGroup.x + padLeft;
    originY = hostGroup.y + padTop;
  } else {
    const box = getNodesBoundingBox(ordered);
    if (!box) return nodes;
    originX = box.minX;
    originY = box.minY;
  }

  const frameInnerW = hostGroup ? Math.max(40, hostGroup.width - padLeft - padRight) : maxW;
  const frameInnerH = hostGroup
    ? Math.max(28, hostGroup.height - padTop - padBottom)
    : maxH;

  const updates = new Map<
    string,
    { x: number; y: number; width: number; height: number }
  >();

  let groupUpdate: { width: number; height: number } | null = null;

  if (mode === 'grid') {
    const numCols = Math.min(columns, ordered.length);
    const numRows = Math.ceil(ordered.length / numCols);
    const colWidths = new Array<number>(numCols).fill(0);
    const rowHeights = new Array<number>(numRows).fill(0);

    for (let idx = 0; idx < ordered.length; idx++) {
      const r = Math.floor(idx / numCols);
      const c = idx % numCols;
      colWidths[c] = Math.max(colWidths[c], ordered[idx].width);
      rowHeights[r] = Math.max(rowHeights[r], ordered[idx].height);
    }

    if (hostGroup && !fitFrame) {
      const totalColGap = columnGap * Math.max(0, numCols - 1);
      const totalRowGap = rowGap * Math.max(0, numRows - 1);
      const availW = Math.max(numCols * 24, frameInnerW - totalColGap);
      const availH = Math.max(numRows * 20, frameInnerH - totalRowGap);
      const sumColW = colWidths.reduce((a, b) => a + b, 0);
      const sumRowH = rowHeights.reduce((a, b) => a + b, 0);
      if (autoSizeItems || align === 'stretch') {
        const evenW = Math.max(24, Math.floor(availW / numCols));
        for (let c = 0; c < numCols; c++) colWidths[c] = evenW;
      } else if (sumColW > availW && sumColW > 0) {
        const scaleW = availW / sumColW;
        for (let c = 0; c < numCols; c++) {
          colWidths[c] = Math.max(24, Math.floor(colWidths[c] * scaleW));
        }
      }
      if (autoSizeItems) {
        const evenH = Math.max(20, Math.floor(availH / numRows));
        for (let r = 0; r < numRows; r++) rowHeights[r] = evenH;
      } else if (sumRowH > availH && sumRowH > 0) {
        const scaleH = availH / sumRowH;
        for (let r = 0; r < numRows; r++) {
          rowHeights[r] = Math.max(20, Math.floor(rowHeights[r] * scaleH));
        }
      }
    }

    const colOffsets = new Array<number>(numCols).fill(originX);
    for (let c = 1; c < numCols; c++) {
      colOffsets[c] = colOffsets[c - 1] + colWidths[c - 1] + columnGap;
    }
    const rowOffsets = new Array<number>(numRows).fill(originY);
    for (let r = 1; r < numRows; r++) {
      rowOffsets[r] = rowOffsets[r - 1] + rowHeights[r - 1] + rowGap;
    }

    for (let idx = 0; idx < ordered.length; idx++) {
      const n = ordered[idx];
      const r = Math.floor(idx / numCols);
      const c = idx % numCols;
      const cellW = colWidths[c];
      const cellH = rowHeights[r];
      const effAlign = n.layoutAlignSelf && n.layoutAlignSelf !== 'auto' ? n.layoutAlignSelf : align;
      const nextW =
        autoSizeItems || effAlign === 'stretch' || n.layoutWidth === 'fill'
          ? cellW
          : Math.min(n.width, cellW);
      const nextH =
        autoSizeItems || effAlign === 'stretch' || n.layoutHeight === 'fill'
          ? cellH
          : Math.min(n.height, cellH);
      let nextX = colOffsets[c];
      let nextY = rowOffsets[r];
      if (effAlign === 'center') {
        nextX += Math.round((cellW - nextW) / 2);
        nextY += Math.round((cellH - nextH) / 2);
      } else if (effAlign === 'end') {
        nextX += Math.round(cellW - nextW);
        nextY += Math.round(cellH - nextH);
      }
      updates.set(n.id, {
        x: Math.round(nextX),
        y: Math.round(nextY),
        width: Math.round(nextW),
        height: Math.round(nextH),
      });
    }

    const totalGridW =
      colWidths.reduce((a, b) => a + b, 0) + columnGap * Math.max(0, numCols - 1);
    const totalGridH =
      rowHeights.reduce((a, b) => a + b, 0) + rowGap * Math.max(0, numRows - 1);

    if (hostGroup && fitFrame) {
      groupUpdate = {
        width: Math.max(80, Math.round(totalGridW + padLeft + padRight)),
        height: Math.max(48, Math.round(totalGridH + padTop + padBottom)),
      };
    }
  } else if (wrap && hostGroup && !autoSizeItems) {
    // Flex Wrap: partition items into lines within frame bounds, applying justify + align per line
    const isHoriz = direction === 'horizontal';
    const maxMainSpan = isHoriz ? frameInnerW : frameInnerH;
    const mainGap = isHoriz ? columnGap : rowGap;
    const crossGap = isHoriz ? rowGap : columnGap;

    const lines: CanvasNode[][] = [];
    let currentLine: CanvasNode[] = [];
    let currentMain = 0;

    for (const n of ordered) {
      const itemMain = isHoriz ? n.width : n.height;
      const nextMain =
        currentLine.length === 0 ? itemMain : currentMain + mainGap + itemMain;
      if (currentLine.length > 0 && nextMain > maxMainSpan + 1) {
        lines.push(currentLine);
        currentLine = [n];
        currentMain = itemMain;
      } else {
        currentLine.push(n);
        currentMain = nextMain;
      }
    }
    if (currentLine.length > 0) lines.push(currentLine);

    let crossCursor = isHoriz ? originY : originX;
    let totalCrossSpan = 0;
    let maxLineMainSpan = 0;

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const lineCross = Math.max(
        ...line.map((n) => (isHoriz ? n.height : n.width))
      );
      const lineItemsMain = line.reduce(
        (acc, n) => acc + (isHoriz ? n.width : n.height),
        0
      );
      const lineMinSpan = lineItemsMain + mainGap * Math.max(0, line.length - 1);
      maxLineMainSpan = Math.max(maxLineMainSpan, lineMinSpan);

      const freeMain = Math.max(0, maxMainSpan - lineMinSpan);
      let effGap = mainGap;
      let startOffset = 0;
      if (freeMain > 0) {
        if (justify === 'center') {
          startOffset = freeMain / 2;
        } else if (justify === 'end') {
          startOffset = freeMain;
        } else if (justify === 'space-between' && line.length > 1) {
          effGap = (maxMainSpan - lineItemsMain) / (line.length - 1);
        } else if (justify === 'space-around' && line.length > 0) {
          const slot = (maxMainSpan - lineItemsMain) / line.length;
          startOffset = slot / 2;
          effGap = slot;
        } else if (justify === 'space-evenly' && line.length > 0) {
          const slot = (maxMainSpan - lineItemsMain) / (line.length + 1);
          startOffset = slot;
          effGap = slot;
        }
      }

      let mainCursor = (isHoriz ? originX : originY) + startOffset;
      for (const n of line) {
        const effAlign = n.layoutAlignSelf && n.layoutAlignSelf !== 'auto' ? n.layoutAlignSelf : align;
        const fillCross = isHoriz ? n.layoutHeight === 'fill' : n.layoutWidth === 'fill';
        const itemCross =
          effAlign === 'stretch' || fillCross
            ? lineCross
            : isHoriz
              ? n.height
              : n.width;
        let crossPos = crossCursor;
        if (effAlign === 'center') {
          crossPos += (lineCross - itemCross) / 2;
        } else if (effAlign === 'end') {
          crossPos += lineCross - itemCross;
        }
        if (isHoriz) {
          const itemMain = Math.min(n.width, maxMainSpan);
          updates.set(n.id, {
            x: Math.round(mainCursor),
            y: Math.round(crossPos),
            width: Math.round(itemMain),
            height: Math.round(itemCross),
          });
          mainCursor += itemMain + effGap;
        } else {
          const itemMain = Math.min(n.height, maxMainSpan);
          updates.set(n.id, {
            x: Math.round(crossPos),
            y: Math.round(mainCursor),
            width: Math.round(itemCross),
            height: Math.round(itemMain),
          });
          mainCursor += itemMain + effGap;
        }
      }

      crossCursor += lineCross + crossGap;
      totalCrossSpan += lineCross + (li > 0 ? crossGap : 0);
    }

    if (fitFrame) {
      groupUpdate = isHoriz
        ? {
            width: Math.max(hostGroup.width, Math.round(maxLineMainSpan + padLeft + padRight)),
            height: Math.max(48, Math.round(totalCrossSpan + padTop + padBottom)),
          }
        : {
            width: Math.max(80, Math.round(totalCrossSpan + padLeft + padRight)),
            height: Math.max(hostGroup.height, Math.round(maxLineMainSpan + padTop + padBottom)),
          };
    }
  } else {
    // Standard Flex (no-wrap) with justify-content & align-items
    const containerCross =
      hostGroup && !fitFrame
        ? direction === 'vertical'
          ? frameInnerW
          : frameInnerH
        : direction === 'vertical'
          ? maxW
          : maxH;

    const mainGap = direction === 'vertical' ? rowGap : columnGap;
    const totalGapSpan = mainGap * Math.max(0, ordered.length - 1);
    const evenMainTotal =
      direction === 'vertical'
        ? Math.max(28 * ordered.length, frameInnerH - totalGapSpan)
        : Math.max(40 * ordered.length, frameInnerW - totalGapSpan);
    const baseMainSize = Math.floor(evenMainTotal / ordered.length);
    const mainRemainder = evenMainTotal - baseMainSize * ordered.length;

    const getMainMargin = (n: CanvasNode) => {
      const m = n.layoutMargin;
      if (!m) return { before: 0, after: 0 };
      return direction === 'vertical'
        ? { before: Math.max(0, m.top ?? 0), after: Math.max(0, m.bottom ?? 0) }
        : { before: Math.max(0, m.left ?? 0), after: Math.max(0, m.right ?? 0) };
    };
    const getCrossMargin = (n: CanvasNode) => {
      const m = n.layoutMargin;
      if (!m) return { before: 0, after: 0 };
      return direction === 'vertical'
        ? { before: Math.max(0, m.left ?? 0), after: Math.max(0, m.right ?? 0) }
        : { before: Math.max(0, m.top ?? 0), after: Math.max(0, m.bottom ?? 0) };
    };

    const isFillMain = (n: CanvasNode) =>
      direction === 'vertical' ? n.layoutHeight === 'fill' : n.layoutWidth === 'fill';

    const fillMainCount =
      hostGroup && !fitFrame && !autoSizeItems
        ? ordered.filter(isFillMain).length
        : 0;

    const itemsMainSum = ordered.reduce((acc, n) => {
      const mm = getMainMargin(n);
      const base = isFillMain(n) && fillMainCount > 0 ? 0 : direction === 'vertical' ? n.height : n.width;
      return acc + base + mm.before + mm.after;
    }, 0);
    const containerMain = direction === 'vertical' ? frameInnerH : frameInnerW;
    const availMainForItems = Math.max(ordered.length * 20, containerMain - totalGapSpan);
    const mainShrinkScale =
      hostGroup && !fitFrame && !autoSizeItems && fillMainCount === 0 && itemsMainSum > availMainForItems && itemsMainSum > 0
        ? availMainForItems / itemsMainSum
        : 1;
    const freeSpace =
      hostGroup && !fitFrame && !autoSizeItems
        ? Math.max(0, containerMain - itemsMainSum - totalGapSpan)
        : 0;

    const fillMainSize =
      fillMainCount > 0 ? Math.max(24, Math.floor(freeSpace / fillMainCount)) : 0;
    const remainingFreeSpace = fillMainCount > 0 ? 0 : freeSpace;

    let effectiveGap = mainGap;
    let startOffset = 0;
    if (remainingFreeSpace > 0) {
      if (justify === 'center') {
        startOffset = remainingFreeSpace / 2;
      } else if (justify === 'end') {
        startOffset = remainingFreeSpace;
      } else if (justify === 'space-between' && ordered.length > 1) {
        effectiveGap = (containerMain - itemsMainSum) / (ordered.length - 1);
      } else if (justify === 'space-around' && ordered.length > 0) {
        const slot = (containerMain - itemsMainSum) / ordered.length;
        startOffset = slot / 2;
        effectiveGap = slot;
      } else if (justify === 'space-evenly' && ordered.length > 0) {
        const slot = (containerMain - itemsMainSum) / (ordered.length + 1);
        startOffset = slot;
        effectiveGap = slot;
      }
    }

    let cursorX = originX + (direction === 'horizontal' ? startOffset : 0);
    let cursorY = originY + (direction === 'vertical' ? startOffset : 0);
    let totalMain = 0;

    for (let i = 0; i < ordered.length; i++) {
      const n = ordered[i];
      const isLast = i === ordered.length - 1;
      const effAlign = n.layoutAlignSelf && n.layoutAlignSelf !== 'auto' ? n.layoutAlignSelf : align;
      const mm = getMainMargin(n);
      const cm = getCrossMargin(n);
      const availCross = Math.max(20, containerCross - cm.before - cm.after);

      if (direction === 'vertical') {
        const fillCross = n.layoutWidth === 'fill';
        const nextW =
          (hostGroup && autoSizeItems) || effAlign === 'stretch' || fillCross
            ? Math.round(availCross)
            : hostGroup && !fitFrame
              ? Math.min(n.width, Math.round(availCross))
              : n.width;
        const nextH =
          hostGroup && autoSizeItems
            ? Math.max(28, baseMainSize + (isLast ? mainRemainder : 0))
            : isFillMain(n) && fillMainCount > 0
              ? fillMainSize
              : mainShrinkScale < 1
                ? Math.max(20, Math.floor(n.height * mainShrinkScale))
                : n.height;
        let nextX = originX + cm.before;
        if (!(hostGroup && autoSizeItems)) {
          if (effAlign === 'center') {
            nextX = Math.round(originX + cm.before + (availCross - nextW) / 2);
          } else if (effAlign === 'end') {
            nextX = Math.round(originX + cm.before + (availCross - nextW));
          }
        }
        updates.set(n.id, {
          x: Math.round(nextX),
          y: Math.round(cursorY + mm.before),
          width: nextW,
          height: nextH,
        });
        cursorY += mm.before + nextH + mm.after + effectiveGap;
        totalMain += mm.before + nextH + mm.after + (i > 0 ? mainGap : 0);
      } else {
        const fillCross = n.layoutHeight === 'fill';
        const nextW =
          hostGroup && autoSizeItems
            ? Math.max(40, baseMainSize + (isLast ? mainRemainder : 0))
            : isFillMain(n) && fillMainCount > 0
              ? fillMainSize
              : mainShrinkScale < 1
                ? Math.max(24, Math.floor(n.width * mainShrinkScale))
                : n.width;
        const nextH =
          (hostGroup && autoSizeItems) || effAlign === 'stretch' || fillCross
            ? Math.round(availCross)
            : hostGroup && !fitFrame
              ? Math.min(n.height, Math.round(availCross))
              : n.height;
        let nextY = originY + cm.before;
        if (!(hostGroup && autoSizeItems)) {
          if (effAlign === 'center') {
            nextY = Math.round(originY + cm.before + (availCross - nextH) / 2);
          } else if (effAlign === 'end') {
            nextY = Math.round(originY + cm.before + (availCross - nextH));
          }
        }
        updates.set(n.id, {
          x: Math.round(cursorX + mm.before),
          y: Math.round(nextY),
          width: nextW,
          height: nextH,
        });
        cursorX += mm.before + nextW + mm.after + effectiveGap;
        totalMain += mm.before + nextW + mm.after + (i > 0 ? mainGap : 0);
      }
    }

    if (hostGroup && fitFrame) {
      if (direction === 'vertical') {
        groupUpdate = {
          width: Math.max(80, Math.round(containerCross + padLeft + padRight)),
          height: Math.max(48, Math.round(totalMain + padTop + padBottom)),
        };
      } else {
        groupUpdate = {
          width: Math.max(80, Math.round(totalMain + padLeft + padRight)),
          height: Math.max(48, Math.round(containerCross + padTop + padBottom)),
        };
      }
    }
  }

  // If any moved item is a nested Group/Frame, shift its descendants by the same delta
  const descendantDeltas = new Map<string, { dx: number; dy: number }>();
  for (const item of ordered) {
    if (item.type !== 'group') continue;
    const u = updates.get(item.id);
    if (!u) continue;
    const dx = u.x - item.x;
    const dy = u.y - item.y;
    if (dx === 0 && dy === 0) continue;
    for (const desc of getAllGroupDescendants(nodes, item)) {
      if (!updates.has(desc.id)) {
        descendantDeltas.set(desc.id, { dx, dy });
      }
    }
  }

  const resizedNestedFrames: CanvasNode[] = [];
  for (const item of ordered) {
    if (item.type !== 'group') continue;
    const u = updates.get(item.id);
    if (u && item.layout && (u.width !== item.width || u.height !== item.height)) {
      resizedNestedFrames.push(item);
    }
  }

  let result = nodes.map((n) => {
    if (hostGroup && n.id === hostGroup.id) {
      return {
        ...n,
        ...(groupUpdate ? { width: groupUpdate.width, height: groupUpdate.height } : {}),
        layout: {
          mode,
          direction,
          gap,
          padding,
          ...(options.paddingTop !== undefined ? { paddingTop: padTopVal } : {}),
          ...(options.paddingRight !== undefined ? { paddingRight: padRightVal } : {}),
          ...(options.paddingBottom !== undefined ? { paddingBottom: padBottomVal } : {}),
          ...(options.paddingLeft !== undefined ? { paddingLeft: padLeftVal } : {}),
          align,
          justify,
          wrap,
          reverse,
          columns,
          columnGap,
          rowGap,
          fitFrame,
          autoSizeItems,
        },
      };
    }
    const u = updates.get(n.id);
    if (u) return { ...n, x: u.x, y: u.y, width: u.width, height: u.height };
    const dd = descendantDeltas.get(n.id);
    if (dd) return { ...n, x: n.x + dd.dx, y: n.y + dd.dy };
    return n;
  });

  // If any nested Frame with its own layout was resized by this parent layout, reflow its children
  for (const nested of resizedNestedFrames) {
    const liveNested = result.find((n) => n.id === nested.id);
    if (liveNested?.layout) {
      result = applyAutoLayout(result, [liveNested.id], {
        ...liveNested.layout,
        autoSizeItems: Boolean(liveNested.layout.autoSizeItems),
      });
    }
  }

  return result;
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
      if (isNodeInsideGroup(c, grp)) {
        carryIds.add(c.id);
      }
    }
  }
  return nodes.map((n) =>
    carryIds.has(n.id) ? { ...n, x: Math.round(n.x + dx), y: Math.round(n.y + dy) } : n
  );
}

/**
 * Returns IDs of ink strokes whose bounding-box center lies inside any
 * of the specified group/frame nodes.
 */
export function getStrokeIdsInsideGroups(
  nodes: CanvasNode[],
  strokes: CanvasStroke[],
  groupIds: string[]
): string[] {
  if (groupIds.length === 0 || strokes.length === 0) return [];
  const groups = nodes.filter(
    (n) => n.type === 'group' && groupIds.includes(n.id)
  );
  if (groups.length === 0) return [];

  const result: string[] = [];
  for (const st of strokes) {
    if (!st.points || st.points.length === 0) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [px, py] of st.points) {
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const inside = groups.some(
      (grp) =>
        cx >= grp.x &&
        cx <= grp.x + grp.width &&
        cy >= grp.y &&
        cy <= grp.y + grp.height
    );
    if (inside) result.push(st.id);
  }
  return result;
}

import { describe, expect, it } from 'vitest';
import type { CanvasEdge, CanvasNode } from '../shared/types';
import {
  alignNodes,
  cloneSelectionWithOffset,
  computeArrayPreviewBoxes,
  computeSmartGuides,
  createArrayDuplicates,
  distributeNodes,
  findNearestAnchorSide,
  matchNodeSizes,
  nudgeNodes,
  reorderNodesZOrder,
  tidyUpNodes,
  wrapSelectionInGroup,
} from '../src/lib/canvasLayout';

function makeNode(
  id: string,
  x: number,
  y: number,
  width = 200,
  height = 100
): CanvasNode {
  return { id, type: 'text', x, y, width, height, text: id };
}

describe('Canvas Layout Engine (Align, Distribute, Tidy Up, Array, Smart Guides)', () => {
  it('aligns selected nodes in all 6 directions without touching unselected nodes', () => {
    const nodes: CanvasNode[] = [
      makeNode('a', 100, 50, 100, 60), // right: 200, bottom: 110
      makeNode('b', 300, 200, 200, 120), // right: 500, bottom: 320
      makeNode('u', 999, 888, 150, 80), // unselected
    ];
    const sel = ['a', 'b'];

    const left = alignNodes(nodes, sel, 'left');
    expect(left.map((n) => n.x)).toEqual([100, 100, 999]);

    const right = alignNodes(nodes, sel, 'right');
    expect(right.map((n) => n.x)).toEqual([400, 300, 999]);

    // Selection bounds X: [100, 500] -> centerX = 300
    const center = alignNodes(nodes, sel, 'center');
    expect(center.map((n) => n.x)).toEqual([250, 200, 999]);

    const top = alignNodes(nodes, sel, 'top');
    expect(top.map((n) => n.y)).toEqual([50, 50, 888]);

    const bottom = alignNodes(nodes, sel, 'bottom');
    expect(bottom.map((n) => n.y)).toEqual([260, 200, 888]);

    // Selection bounds Y: [50, 320] -> centerY = 185
    const middle = alignNodes(nodes, sel, 'middle');
    expect(middle.map((n) => n.y)).toEqual([155, 125, 888]);
  });

  it('distributes 3+ nodes evenly along horizontal and vertical axes', () => {
    const nodes: CanvasNode[] = [
      makeNode('a', 0, 0, 100, 80),
      makeNode('b', 120, 40, 100, 80),
      makeNode('c', 500, 400, 100, 80),
    ];

    // Horizontal: span 0..600 (600px), total widths 300px, remaining 300px / 2 gaps = 150px gap
    // Expected x: 0, 250, 500
    const horiz = distributeNodes(nodes, ['a', 'b', 'c'], 'horizontal');
    expect(horiz.map((n) => n.x)).toEqual([0, 250, 500]);

    // Vertical: span 0..480 (480px), total heights 240px, remaining 240px / 2 gaps = 120px gap
    // Expected y: 0, 200, 400
    const vert = distributeNodes(nodes, ['a', 'b', 'c'], 'vertical');
    expect(vert.map((n) => n.y)).toEqual([0, 200, 400]);

    // Fewer than 3 selected nodes -> no-op
    const noop = distributeNodes(nodes, ['a', 'b'], 'horizontal');
    expect(noop).toBe(nodes);
  });

  it('tidies up scattered nodes into an aligned grid preserving reading order', () => {
    const nodes: CanvasNode[] = [
      makeNode('n4', 340, 260, 160, 100),
      makeNode('n1', 50, 40, 160, 100),
      makeNode('n3', 60, 250, 160, 100),
      makeNode('n2', 310, 55, 160, 100),
    ];

    const tidied = tidyUpNodes(nodes, ['n1', 'n2', 'n3', 'n4'], 24);
    const byId = new Map(tidied.map((n) => [n.id, n]));

    // Origin anchored at minX=50, minY=40; 2x2 grid with 24px gap
    expect(byId.get('n1')).toMatchObject({ x: 50, y: 40 });
    expect(byId.get('n2')).toMatchObject({ x: 50 + 160 + 24, y: 40 });
    expect(byId.get('n3')).toMatchObject({ x: 50, y: 40 + 100 + 24 });
    expect(byId.get('n4')).toMatchObject({
      x: 50 + 160 + 24,
      y: 40 + 100 + 24,
    });
  });

  it('matches selected nodes width and height to the largest selected node', () => {
    const nodes: CanvasNode[] = [
      makeNode('a', 0, 0, 140, 90),
      makeNode('b', 200, 0, 260, 180),
      makeNode('c', 500, 0, 100, 50),
    ];

    const matchedW = matchNodeSizes(nodes, ['a', 'b'], 'width');
    expect(matchedW.map((n) => n.width)).toEqual([260, 260, 100]);
    expect(matchedW.map((n) => n.height)).toEqual([90, 180, 50]);

    const matchedH = matchNodeSizes(nodes, ['a', 'b'], 'height');
    expect(matchedH.map((n) => n.height)).toEqual([180, 180, 50]);
  });

  it('wraps selected nodes in a padded group node inserted behind them', () => {
    let seq = 0;
    const genId = (prefix: string) => `${prefix}-${++seq}`;
    const nodes: CanvasNode[] = [
      makeNode('a', 100, 100, 200, 100),
      makeNode('b', 340, 160, 160, 140),
    ];

    const wrapped = wrapSelectionInGroup(nodes, ['a', 'b'], genId, 'Akış');
    expect(wrapped).not.toBeNull();
    expect(wrapped!.nodes).toHaveLength(3);
    expect(wrapped!.nodes[0].id).toBe('group-1');
    expect(wrapped!.groupNode).toMatchObject({
      type: 'group',
      label: 'Akış',
      x: 100 - 32,
      y: 100 - 44,
      width: 400 + 64,
      height: 200 + 76,
    });
  });

  it('creates an array/matrix of duplicates and remaps internal edges', () => {
    let seq = 0;
    const genId = (prefix: string) => `${prefix}-${++seq}`;
    const nodes: CanvasNode[] = [
      makeNode('a', 0, 0, 100, 80),
      makeNode('b', 140, 0, 100, 80),
    ];
    const edges: CanvasEdge[] = [
      { id: 'e1', fromNode: 'a', toNode: 'b', toEnd: 'arrow' },
    ];

    // Bounding box of [a, b]: width = 240, height = 80
    // 2 rows x 2 cols -> 3 duplicated tiles (6 new nodes, 3 new edges)
    const res = createArrayDuplicates(
      nodes,
      edges,
      ['a', 'b'],
      { rows: 2, cols: 2, gapX: 20, gapY: 30 },
      genId
    );

    expect(res.createdNodeIds).toHaveLength(6);
    expect(res.nodes).toHaveLength(8);
    expect(res.edges).toHaveLength(4);

    // Tile (r=0, c=1) shifted by x = 240 + 20 = 260, y = 0
    expect(res.nodes[2]).toMatchObject({ x: 260, y: 0 });
    expect(res.nodes[3]).toMatchObject({ x: 400, y: 0 });
    // Tile (r=1, c=0) shifted by x = 0, y = 80 + 30 = 110
    expect(res.nodes[4]).toMatchObject({ x: 0, y: 110 });
    // Tile (r=1, c=1) shifted by x = 260, y = 110
    expect(res.nodes[6]).toMatchObject({ x: 260, y: 110 });

    // Every cloned edge points to cloned nodes, never the original IDs
    for (const clonedEdge of res.edges.slice(1)) {
      expect(res.createdNodeIds).toContain(clonedEdge.fromNode);
      expect(res.createdNodeIds).toContain(clonedEdge.toNode);
    }
  });

  it('computes smart alignment guides and snaps dragged node edges/centers within threshold', () => {
    const nodes: CanvasNode[] = [
      makeNode('target', 100, 100, 200, 100), // x: 100..300 (center 200), y: 100..200 (center 150)
      makeNode('moving', 400, 300, 160, 100),
    ];
    const movingIds = new Set(['moving']);
    const initial = new Map([['moving', { x: 400, y: 300 }]]);

    // Move 'moving' close to target.left (x=103 -> diff = -3, within 6px threshold) and target.top (y=98 -> diff = +2)
    const snapped = computeSmartGuides(nodes, movingIds, -297, -202, initial, 1);
    expect(snapped.dx).toBe(-300);
    expect(snapped.dy).toBe(-200);
    expect(snapped.guides.some((g) => g.orientation === 'vertical' && g.pos === 100)).toBe(true);
    expect(snapped.guides.some((g) => g.orientation === 'horizontal' && g.pos === 100)).toBe(true);

    // Far away -> no snapping, no guides
    const far = computeSmartGuides(nodes, movingIds, 50, 50, initial, 1);
    expect(far.dx).toBe(50);
    expect(far.dy).toBe(50);
    expect(far.guides).toHaveLength(0);
  });

  it('reorders z-order (front, back, forward, backward) while keeping groups behind regular nodes', () => {
    const g1: CanvasNode = { id: 'g1', type: 'group', x: 0, y: 0, width: 300, height: 300 };
    const g2: CanvasNode = { id: 'g2', type: 'group', x: 50, y: 50, width: 300, height: 300 };
    const a = makeNode('a', 0, 0);
    const b = makeNode('b', 10, 10);
    const c = makeNode('c', 20, 20);
    const nodes = [g1, g2, a, b, c];

    expect(reorderNodesZOrder(nodes, ['a'], 'front').map((n) => n.id)).toEqual([
      'g1',
      'g2',
      'b',
      'c',
      'a',
    ]);
    expect(reorderNodesZOrder(nodes, ['c'], 'back').map((n) => n.id)).toEqual([
      'g1',
      'g2',
      'c',
      'a',
      'b',
    ]);
    expect(reorderNodesZOrder(nodes, ['a'], 'forward').map((n) => n.id)).toEqual([
      'g1',
      'g2',
      'b',
      'a',
      'c',
    ]);
    expect(reorderNodesZOrder(nodes, ['c'], 'backward').map((n) => n.id)).toEqual([
      'g1',
      'g2',
      'a',
      'c',
      'b',
    ]);
    expect(reorderNodesZOrder(nodes, ['g1'], 'front').map((n) => n.id)).toEqual([
      'g2',
      'g1',
      'a',
      'b',
      'c',
    ]);
  });

  it('computes live Figma array preview boxes with independent gapX and gapY', () => {
    const nodes: CanvasNode[] = [makeNode('card', 10, 20, 100, 50)];
    const boxes = computeArrayPreviewBoxes(nodes, ['card'], {
      rows: 2,
      cols: 3,
      gapX: 20,
      gapY: 40,
    });
    // 2x3 - 1 original = 5 preview boxes
    expect(boxes).toHaveLength(5);
    expect(boxes[0]).toMatchObject({ x: 130, y: 20, width: 100, height: 50 });
    expect(boxes[1]).toMatchObject({ x: 250, y: 20, width: 100, height: 50 });
    expect(boxes[2]).toMatchObject({ x: 10, y: 110, width: 100, height: 50 });
  });

  it('clones selection with offset and remaps internal edges for Smart Duplicate & Clipboard', () => {
    let seq = 0;
    const genId = (p: string) => `${p}-${++seq}`;
    const nodes: CanvasNode[] = [makeNode('a', 0, 0, 100, 60), makeNode('b', 150, 0, 100, 60)];
    const edges: CanvasEdge[] = [
      { id: 'e1', fromNode: 'a', toNode: 'b', toEnd: 'arrow' },
    ];
    const res = cloneSelectionWithOffset(nodes, edges, ['a', 'b'], 280, 40, genId);
    expect(res.clonedNodes).toHaveLength(2);
    expect(res.clonedNodes[0]).toMatchObject({ x: 280, y: 40 });
    expect(res.clonedNodes[1]).toMatchObject({ x: 430, y: 40 });
    expect(res.clonedEdges).toHaveLength(1);
    expect(res.clonedEdges[0].fromNode).toBe(res.clonedNodes[0].id);
    expect(res.clonedEdges[0].toNode).toBe(res.clonedNodes[1].id);
  });

  it('snaps connector to nearest anchor port and nudges groups with contained children', () => {
    const target = makeNode('t', 100, 100, 200, 100);
    expect(findNearestAnchorSide(target, { x: 95, y: 150 })).toBe('left');
    expect(findNearestAnchorSide(target, { x: 305, y: 150 })).toBe('right');
    expect(findNearestAnchorSide(target, { x: 200, y: 92 })).toBe('top');
    expect(findNearestAnchorSide(target, { x: 200, y: 210 })).toBe('bottom');

    const grp: CanvasNode = { id: 'grp', type: 'group', x: 0, y: 0, width: 300, height: 200 };
    const inside = makeNode('in', 40, 40, 100, 80);
    const outside = makeNode('out', 500, 500, 100, 80);
    const nudged = nudgeNodes([grp, inside, outside], ['grp'], 10, -10);
    expect(nudged.find((n) => n.id === 'grp')).toMatchObject({ x: 10, y: -10 });
    expect(nudged.find((n) => n.id === 'in')).toMatchObject({ x: 50, y: 30 });
    expect(nudged.find((n) => n.id === 'out')).toMatchObject({ x: 500, y: 500 });
  });
});

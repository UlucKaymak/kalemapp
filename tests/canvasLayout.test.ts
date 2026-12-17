import { describe, expect, it } from 'vitest';
import type { CanvasEdge, CanvasNode, CanvasStroke } from '../shared/types';
import {
  alignNodes,
  applyAutoLayout,
  cloneSelectionWithOffset,
  computeSmartGuides,
  distributeNodes,
  findNearestAnchorSide,
  getStrokeIdsInsideGroups,
  matchNodeSizes,
  nudgeNodes,
  reflowFramesWithLayout,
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
      x: 100 - 28,
      y: 100 - 28,
      width: 400 + 56,
      height: 200 + 56,
    });
  });

  it('arranges items inside a Frame into a vertical or horizontal Auto Layout stack and auto-fits the frame', () => {
    const frame: CanvasNode = {
      id: 'frm',
      type: 'group',
      label: 'Card Stack',
      x: 100,
      y: 100,
      width: 500,
      height: 500,
    };
    const b = makeNode('b', 140, 260, 200, 80);
    const a = makeNode('a', 180, 150, 140, 60);
    const outside = makeNode('out', 900, 900, 120, 60);

    // Vertical stack inside Frame with gap=16, padding=24, align='stretch', fitFrame=true
    const vert = applyAutoLayout([frame, b, a, outside], ['frm'], {
      direction: 'vertical',
      gap: 16,
      padding: 24,
      align: 'stretch',
      fitFrame: true,
    });
    const vById = new Map(vert.map((n) => [n.id, n]));
    // Symmetric padding = 24 on all 4 sides -> originX = 124, originY = 124
    expect(vById.get('a')).toMatchObject({ x: 124, y: 124, width: 200, height: 60 });
    expect(vById.get('b')).toMatchObject({ x: 124, y: 200, width: 200, height: 80 });
    expect(vById.get('frm')).toMatchObject({
      width: 200 + 48,
      height: 60 + 16 + 80 + 48,
    });
    expect(vById.get('out')).toMatchObject({ x: 900, y: 900 });

    // Horizontal stack inside Frame with gap=20, padding=24, align='center', fitFrame=true
    const horiz = applyAutoLayout([frame, b, a, outside], ['frm'], {
      direction: 'horizontal',
      gap: 20,
      padding: 24,
      align: 'center',
      fitFrame: true,
    });
    const hById = new Map(horiz.map((n) => [n.id, n]));
    // Sorted by x: b (x=140, w=200, h=80), then a (x=180, w=140, h=60)
    expect(hById.get('b')).toMatchObject({ x: 124, y: 124, width: 200, height: 80 });
    expect(hById.get('a')).toMatchObject({ x: 344, y: 134, width: 140, height: 60 });
    expect(hById.get('frm')).toMatchObject({
      width: 200 + 20 + 140 + 48,
      height: 80 + 48,
    });
  });

  it('arranges 2+ directly selected nodes into a vertical or horizontal Auto Layout stack', () => {
    const n1 = makeNode('n1', 300, 50, 120, 60);
    const n2 = makeNode('n2', 50, 200, 180, 90);
    const horiz = applyAutoLayout([n1, n2], ['n1', 'n2'], {
      direction: 'horizontal',
      gap: 24,
      align: 'end',
    });
    const byId = new Map(horiz.map((n) => [n.id, n]));
    // Bounding box origin: minX=50, minY=50; sorted by x -> n2 (180x90), n1 (120x60)
    expect(byId.get('n2')).toMatchObject({ x: 50, y: 50 });
    expect(byId.get('n1')).toMatchObject({ x: 50 + 180 + 24, y: 50 + (90 - 60) });
  });

  it('auto-sizes items inside a Frame to fill its interior evenly when autoSizeItems is enabled', () => {
    const frame: CanvasNode = {
      id: 'frm',
      type: 'group',
      x: 0,
      y: 0,
      width: 600,
      height: 300,
    };
    const c1 = makeNode('c1', 40, 60, 100, 60);
    const c2 = makeNode('c2', 180, 60, 120, 80);
    const c3 = makeNode('c3', 320, 60, 90, 50);

    // Horizontal auto-size: innerW = 600 - 48 = 552, gaps = 32 -> 520 / 3 = 173, 173, 174; innerH = 300 - 48 = 252
    const horiz = applyAutoLayout([frame, c1, c2, c3], ['frm'], {
      direction: 'horizontal',
      gap: 16,
      padding: 24,
      autoSizeItems: true,
    });
    const hMap = new Map(horiz.map((n) => [n.id, n]));
    expect(hMap.get('frm')).toMatchObject({ width: 600, height: 300 });
    expect(hMap.get('c1')).toMatchObject({ x: 24, y: 24, width: 173, height: 252 });
    expect(hMap.get('c2')).toMatchObject({ x: 24 + 173 + 16, y: 24, width: 173, height: 252 });
    expect(hMap.get('c3')).toMatchObject({ x: 24 + 173 + 16 + 173 + 16, y: 24, width: 174, height: 252 });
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

  it('detects ink strokes whose bounding-box center lies inside selected frames', () => {
    const grp: CanvasNode = { id: 'grp', type: 'group', x: 100, y: 100, width: 300, height: 200 };
    const nonGrp = makeNode('card', 100, 100, 300, 200);
    const strokes: CanvasStroke[] = [
      { id: 's-in', color: '#000', width: 3, points: [[150, 150], [250, 220]] },
      { id: 's-out', color: '#000', width: 3, points: [[500, 500], [560, 540]] },
      { id: 's-empty', color: '#000', width: 3, points: [] },
    ];
    expect(getStrokeIdsInsideGroups([grp, nonGrp], strokes, ['grp'])).toEqual(['s-in']);
    expect(getStrokeIdsInsideGroups([grp, nonGrp], strokes, ['card'])).toEqual([]);
  });

  it('centers and end-aligns items relative to fixed Frame bounds when fitFrame is false', () => {
    const frame: CanvasNode = {
      id: 'frm',
      type: 'group',
      x: 0,
      y: 0,
      width: 500,
      height: 400,
    };
    const c1 = makeNode('c1', 40, 40, 100, 60);
    const c2 = makeNode('c2', 40, 120, 140, 60);

    // innerW = 500 - 40 = 460; c1 centered at x = 20 + (460 - 100) / 2 = 200
    const centered = applyAutoLayout([frame, c1, c2], ['frm'], {
      direction: 'vertical',
      gap: 16,
      padding: 20,
      align: 'center',
      fitFrame: false,
    });
    const map = new Map(centered.map((n) => [n.id, n]));
    expect(map.get('c1')).toMatchObject({ x: 200, y: 20 });
    expect(map.get('c2')).toMatchObject({ x: 180, y: 96 });
    expect(map.get('frm')).toMatchObject({ width: 500, height: 400 });
  });

  it('wraps flex items across lines and hugs frame height when wrap + fitFrame are enabled', () => {
    const frame: CanvasNode = {
      id: 'frm',
      type: 'group',
      x: 0,
      y: 0,
      width: 300,
      height: 400,
    };
    const c1 = makeNode('c1', 20, 20, 120, 50);
    const c2 = makeNode('c2', 160, 20, 120, 70);
    const c3 = makeNode('c3', 20, 110, 120, 60);

    // innerW = 300 - 40 = 260; row 1 fits c1+10+c2 = 250 <= 260 (lineCross=70); row 2 has c3 (lineCross=60)
    // totalHeight = 70 + 10 + 60 + 40 = 180
    const wrapped = applyAutoLayout([frame, c1, c2, c3], ['frm'], {
      direction: 'horizontal',
      wrap: true,
      gap: 10,
      columnGap: 10,
      rowGap: 10,
      padding: 20,
      align: 'center',
      fitFrame: true,
    });
    const map = new Map(wrapped.map((n) => [n.id, n]));
    expect(map.get('c1')).toMatchObject({ x: 20, y: 30 }); // centered vertically in 70px line
    expect(map.get('c2')).toMatchObject({ x: 150, y: 20 });
    expect(map.get('c3')).toMatchObject({ x: 20, y: 100 });
    expect(map.get('frm')).toMatchObject({ width: 300, height: 180 });
  });

  it('keeps fixed Frame size constant and resizes overflowing items inside when switching Row to Column', () => {
    const frame: CanvasNode = {
      id: 'frm',
      type: 'group',
      x: 0,
      y: 0,
      width: 500,
      height: 150,
    };
    const c1 = makeNode('c1', 20, 20, 120, 80);
    const c2 = makeNode('c2', 160, 20, 120, 80);
    const c3 = makeNode('c3', 300, 20, 120, 80);

    // Fixed frame innerH = 150 - 40 = 110; gaps = 32; availMain = 78 -> 3 items shrink to 26px height each
    const vertical = applyAutoLayout([frame, c1, c2, c3], ['frm'], {
      direction: 'vertical',
      gap: 16,
      padding: 20,
      fitFrame: false,
    });
    const map = new Map(vertical.map((n) => [n.id, n]));
    expect(map.get('frm')).toMatchObject({ width: 500, height: 150 });
    expect(map.get('c1')!.height).toBeLessThan(80);
    expect(map.get('c3')!.y + map.get('c3')!.height).toBeLessThanOrEqual(
      map.get('frm')!.height - 20
    );
  });

  it('reverses the order of items inside a Frame when reverse is true', () => {
    const frame: CanvasNode = {
      id: 'frm',
      type: 'group',
      x: 0,
      y: 0,
      width: 500,
      height: 200,
    };
    const c1 = makeNode('c1', 20, 20, 100, 60);
    const c2 = makeNode('c2', 140, 20, 100, 60);
    const c3 = makeNode('c3', 260, 20, 100, 60);

    const reversed = applyAutoLayout([frame, c1, c2, c3], ['frm'], {
      direction: 'horizontal',
      gap: 20,
      padding: 20,
      fitFrame: true,
      reverse: true,
    });
    const map = new Map(reversed.map((n) => [n.id, n]));
    expect(map.get('c3')!.x).toBe(20);
    expect(map.get('c2')!.x).toBe(140);
    expect(map.get('c1')!.x).toBe(260);
  });

  it('treats wide items with >=25% overlap inside a Frame as Frame children even if center is outside', () => {
    const frame: CanvasNode = {
      id: 'frm',
      type: 'group',
      x: 0,
      y: 0,
      width: 400,
      height: 300,
    };
    // Wide bar from x=200..700 (width 500, center x=450 > 400): 200px (40%) is inside frame
    const wideBar = makeNode('bar', 200, 100, 500, 40);
    // Barely touching item from x=390..590 (width 200): only 10px (5%) inside -> NOT a child
    const barelyTouching = makeNode('edge', 390, 200, 200, 40);

    const arranged = applyAutoLayout([frame, wideBar, barelyTouching], ['frm'], {
      direction: 'vertical',
      gap: 16,
      padding: 20,
      fitFrame: false,
    });
    const map = new Map(arranged.map((n) => [n.id, n]));
    // wideBar was recognized as inside and snapped into frame padding (x=20, y=20)
    expect(map.get('bar')).toMatchObject({ x: 20, y: 20 });
    // barelyTouching was left untouched
    expect(map.get('edge')).toMatchObject({ x: 390, y: 200 });
  });

  it('supports Penpot Flex Element controls: absolute positioning, fill width/height, align-self, and space-evenly', () => {
    const frame: CanvasNode = {
      id: 'frm',
      type: 'group',
      x: 0,
      y: 0,
      width: 340,
      height: 200,
    };
    const c1: CanvasNode = {
      ...makeNode('c1', 10, 10, 60, 40),
      layoutWidth: 'fill',
      layoutAlignSelf: 'center',
    };
    const c2: CanvasNode = {
      ...makeNode('c2', 100, 10, 80, 40),
      layoutHeight: 'fill',
    };
    const abs: CanvasNode = {
      ...makeNode('abs', 250, 120, 40, 40),
      layoutPosition: 'absolute',
    };

    const arranged = applyAutoLayout([frame, c1, c2, abs], ['frm'], {
      direction: 'horizontal',
      gap: 10,
      padding: 20,
      paddingTop: 10,
      paddingBottom: 10,
      align: 'start',
      fitFrame: false,
    });
    const map = new Map(arranged.map((n) => [n.id, n]));
    // Inner width = 340 - 40 = 300; c2 takes 80 + gap 10 => c1 fills 210px!
    expect(map.get('c1')!.width).toBe(210);
    // c1 has alignSelf: 'center' inside innerHeight=180 (200 - 10 - 10) => y = 10 + (180 - 40)/2 = 80
    expect(map.get('c1')!.y).toBe(80);
    // c2 has layoutHeight: 'fill' => height = 180
    expect(map.get('c2')!.height).toBe(180);
    // abs is layoutPosition: 'absolute' => untouched
    expect(map.get('abs')).toMatchObject({ x: 250, y: 120 });

    // space-evenly with fixed-size children
    const f1 = makeNode('f1', 10, 10, 60, 40);
    const f2 = makeNode('f2', 100, 10, 60, 40);
    const evenly = applyAutoLayout([frame, f1, f2], ['frm'], {
      direction: 'horizontal',
      gap: 0,
      padding: 20,
      justify: 'space-evenly',
      fitFrame: false,
    });
    const emap = new Map(evenly.map((n) => [n.id, n]));
    // Inner width = 300, items = 120, free = 180 => 3 equal slots of 60px!
    expect(emap.get('f1')!.x).toBe(20 + 60);
    expect(emap.get('f2')!.x).toBe(20 + 60 + 60 + 60);
  });

  it('includes nested Frames in parent Layout sorting and reflows inner Frame children when parent resizes it', () => {
    const outer: CanvasNode = {
      id: 'outer',
      type: 'group',
      x: 0,
      y: 0,
      width: 400,
      height: 300,
      layout: {
        mode: 'flex',
        direction: 'vertical',
        gap: 12,
        padding: 20,
        align: 'start',
        fitFrame: false,
      },
    };
    const innerA: CanvasNode = {
      id: 'innerA',
      type: 'group',
      x: 50,
      y: 160,
      width: 140,
      height: 80,
      layoutWidth: 'fill',
      layout: {
        mode: 'flex',
        direction: 'horizontal',
        gap: 8,
        padding: 10,
        align: 'start',
        fitFrame: false,
      },
    };
    const innerAChild = { ...makeNode('childA', 60, 170, 50, 40), layoutWidth: 'fill' as const };
    const innerB: CanvasNode = {
      id: 'innerB',
      type: 'group',
      x: 50,
      y: 30,
      width: 140,
      height: 80,
    };

    const result = reflowFramesWithLayout([outer, innerA, innerAChild, innerB]);
    const map = new Map(result.map((n) => [n.id, n]));
    // innerB was higher (y=30) so it comes first at y=20; innerA comes second at y=20+80+12=112
    expect(map.get('innerB')).toMatchObject({ x: 20, y: 20 });
    expect(map.get('innerA')).toMatchObject({ x: 20, y: 112, width: 360 });
    // innerAChild was inside innerA (width stretched to 360, padding 10 -> innerWidth 340)
    expect(map.get('childA')).toMatchObject({ x: 30, y: 122, width: 340 });
  });
});

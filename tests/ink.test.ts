import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { CanvasStroke } from '../shared/types';
import {
  DEFAULT_INK_SETTINGS,
  buildStraightLinePoints,
  getActiveInkColorCode,
  hasPressureVariation,
  hitTestStroke,
  snapStraightLineEndpoint,
  strokeToFreehandPath,
  strokeToPressureOutlinePath,
  strokeToSvgPath,
} from '../src/lib/inkEngine';
import {
  clearVaultCache,
  createNote,
  deleteNote,
  moveNote,
  readInk,
  renameNote,
  scanVault,
  writeInk,
} from '../electron/vaultService';

describe('Ink Engine (Smoothing, Stylus Pressure & Object Eraser)', () => {
  it('generates smooth quadratic SVG paths for single and multi-point strokes', () => {
    expect(strokeToSvgPath([])).toBe('');
    expect(strokeToSvgPath([[10, 20]])).toContain('M 10 20');
    const pathD = strokeToSvgPath([
      [0, 0],
      [10, 10],
      [20, 0],
      [30, 10],
    ]);
    expect(pathD.startsWith('M 0 0')).toBe(true);
    expect(pathD).toContain('Q ');
    expect(pathD.endsWith('L 30 10')).toBe(true);
  });

  it('detects stylus pressure variation and builds a closed ribbon outline path', () => {
    expect(hasPressureVariation([0.5, 0.5, 0.5, 0.5])).toBe(false);
    expect(hasPressureVariation([0.2, 0.45, 0.8, 0.3])).toBe(true);

    const outline = strokeToPressureOutlinePath(
      [
        [0, 0],
        [20, 0],
        [40, 10],
        [60, 10],
      ],
      4,
      [0.2, 0.6, 0.9, 0.3]
    );
    expect(outline.startsWith('M ')).toBe(true);
    expect(outline.endsWith('Z')).toBe(true);

    // Mouse / trackpad strokes also get smooth velocity-thinned perfect-freehand outlines
    const mouseOutline = strokeToFreehandPath(
      [
        [0, 0],
        [15, 5],
        [35, 12],
      ],
      3.5
    );
    expect(mouseOutline.startsWith('M ')).toBe(true);
    expect(mouseOutline.endsWith('Z')).toBe(true);
  });

  it('hit-tests strokes accurately for the object eraser', () => {
    const stroke: CanvasStroke = {
      id: 'st-1',
      color: 'var(--text-primary)',
      width: 3.5,
      points: [
        [0, 0],
        [100, 0],
        [100, 100],
      ],
    };

    expect(hitTestStroke(stroke, 50, 5, 12)).toBe(true);
    expect(hitTestStroke(stroke, 104, 60, 12)).toBe(true);
    expect(hitTestStroke(stroke, 50, 60, 12)).toBe(false);
    expect(hitTestStroke(stroke, -50, -50, 12)).toBe(false);
  });

  it('snaps Shift straight-line endpoints to 15° increments and generates evenly spaced points', () => {
    // Almost horizontal (within 7.5°) -> snaps strictly to 0° (dy = 0)
    const horiz = snapStraightLineEndpoint([10, 50], [110, 56]);
    expect(horiz[1]).toBe(50);
    expect(horiz[0]).toBeGreaterThan(100);

    // Near 15° (~17°) -> snaps to exact 15°
    const deg15 = snapStraightLineEndpoint([0, 0], [100, 30]);
    const angle15 = (Math.atan2(deg15[1], deg15[0]) * 180) / Math.PI;
    expect(Math.abs(angle15 - 15)).toBeLessThan(0.2);

    // Near 30° (~28°) -> snaps to exact 30°
    const deg30 = snapStraightLineEndpoint([0, 0], [100, 53]);
    const angle30 = (Math.atan2(deg30[1], deg30[0]) * 180) / Math.PI;
    expect(Math.abs(angle30 - 30)).toBeLessThan(0.2);

    // Almost vertical (within 7.5°) -> snaps strictly to 90° (dx = 0)
    const vert = snapStraightLineEndpoint([20, 20], [26, 120]);
    expect(vert[0]).toBe(20);
    expect(vert[1]).toBeGreaterThan(110);

    // Near 45° diagonal (~42.6°) -> |dx| == |dy|
    const diag = snapStraightLineEndpoint([0, 0], [100, 92]);
    expect(Math.abs(diag[0] - diag[1])).toBeLessThan(0.5);

    const pts = buildStraightLinePoints([0, 0], [100, 0]);
    expect(pts.length).toBeGreaterThanOrEqual(4);
    expect(pts[0]).toEqual([0, 0]);
    expect(pts[pts.length - 1]).toEqual([100, 0]);
    expect(pts.every((p) => p[1] === 0)).toBe(true);
  });

  it('maintains independent remembered colors for Pen and Highlighter tools', () => {
    const settings = {
      ...DEFAULT_INK_SETTINGS,
      penColorCode: 'default',
      highlighterColorCode: '3',
    };
    expect(getActiveInkColorCode({ ...settings, tool: 'pen' })).toBe('default');
    expect(getActiveInkColorCode({ ...settings, tool: 'highlighter' })).toBe('3');
    expect(
      getActiveInkColorCode({ ...settings, tool: 'eraser', lastDrawTool: 'highlighter' })
    ).toBe('3');
    expect(
      getActiveInkColorCode({ ...settings, tool: 'eraser', lastDrawTool: 'pen' })
    ).toBe('default');
  });
});

describe('Vault Ink Sidecar Storage (.kalem/ink + legacy .terracota/ink)', () => {
  let tmpVault = '';

  beforeEach(async () => {
    tmpVault = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-ink-test-'));
  });

  afterEach(async () => {
    clearVaultCache(tmpVault);
    await fs.rm(tmpVault, { recursive: true, force: true });
  });

  it('persists strokes in hidden sidecar files without polluting Markdown or scanVault', async () => {
    const note = await createNote(tmpVault, { title: 'Taslak Not', content: 'Merhaba' });
    const sampleStrokes: CanvasStroke[] = [
      {
        id: 's1',
        color: 'var(--notion-fg-red)',
        width: 3.5,
        tool: 'pen',
        points: [
          [-20, 120],
          [40, 125],
          [90, 120],
        ],
        pressures: [0.3, 0.7, 0.4],
      },
      {
        id: 's2',
        color: '#facc15',
        width: 22,
        tool: 'highlighter',
        opacity: 0.34,
        points: [
          [0, 200],
          [180, 200],
        ],
      },
    ];

    const written = await writeInk(tmpVault, `note:${note.id}`, sampleStrokes);
    expect(written.strokes).toHaveLength(2);

    const loaded = await readInk(tmpVault, `note:${note.id}`);
    expect(loaded?.strokes).toHaveLength(2);
    expect(loaded?.strokes[0].pressures).toEqual([0.3, 0.7, 0.4]);
    expect(loaded?.strokes[1].tool).toBe('highlighter');

    // Vault scan should ignore .kalem/ink completely
    const index = await scanVault(tmpVault);
    expect(index.notes).toHaveLength(1);
    expect(index.canvases).toHaveLength(0);

    // Renaming note migrates its ink sidecar seamlessly
    const renamed = await renameNote(tmpVault, note.id, 'Yeniden Adlandırılmış');
    expect(renamed).not.toBeNull();
    expect(await readInk(tmpVault, `note:${note.id}`)).toBeNull();
    const afterRename = await readInk(tmpVault, `note:${renamed!.id}`);
    expect(afterRename?.strokes).toHaveLength(2);

    // Moving note to a subfolder migrates its ink sidecar too
    const moved = await moveNote(tmpVault, renamed!.id, 'Arşiv');
    expect(moved).not.toBeNull();
    expect(await readInk(tmpVault, `note:${renamed!.id}`)).toBeNull();
    const afterMove = await readInk(tmpVault, `note:${moved!.id}`);
    expect(afterMove?.strokes).toHaveLength(2);

    // Deleting note cleans up its ink sidecar
    await deleteNote(tmpVault, moved!.id);
    expect(await readInk(tmpVault, `note:${moved!.id}`)).toBeNull();
  });

  it('removes the sidecar file when clearing all strokes', async () => {
    const key = 'base:Görevler:view-board';
    await writeInk(tmpVault, key, [
      { id: 's1', color: 'var(--accent)', width: 3.5, points: [[0, 0], [10, 10]] },
    ]);
    expect((await readInk(tmpVault, key))?.strokes).toHaveLength(1);

    await writeInk(tmpVault, key, []);
    expect(await readInk(tmpVault, key)).toBeNull();
  });

  it('transparently reads legacy .terracota/ink sidecars and migrates them on write', async () => {
    const key = 'note:Eski.md';
    const crypto = await import('node:crypto');
    const hash = crypto.createHash('sha256').update(key).digest('hex').slice(0, 32);
    const legacyDir = path.join(tmpVault, '.terracota', 'ink');
    await fs.mkdir(legacyDir, { recursive: true });
    await fs.writeFile(
      path.join(legacyDir, `${hash}.json`),
      JSON.stringify({
        version: 1,
        docKey: key,
        strokes: [{ id: 'old-1', color: 'var(--accent)', width: 3, points: [[1, 2], [9, 8]] }],
        updatedAt: 12345,
      }),
      'utf8'
    );

    const readLegacy = await readInk(tmpVault, key);
    expect(readLegacy?.strokes).toHaveLength(1);
    expect(readLegacy?.strokes[0].id).toBe('old-1');

    await writeInk(tmpVault, key, [
      { id: 'new-1', color: 'var(--accent)', width: 3, points: [[3, 4], [12, 14]] },
    ]);
    const migrated = await readInk(tmpVault, key);
    expect(migrated?.strokes[0].id).toBe('new-1');
    await expect(fs.access(path.join(legacyDir, `${hash}.json`))).rejects.toThrow();
  });
});

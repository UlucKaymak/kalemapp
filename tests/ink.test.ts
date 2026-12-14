import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { CanvasStroke } from '../shared/types';
import {
  hasPressureVariation,
  hitTestStroke,
  strokeToFreehandPath,
  strokeToPressureOutlinePath,
  strokeToSvgPath,
} from '../src/lib/inkEngine';
import {
  createStrokePressureSampler,
  ingestNativeTrackpadPressure,
  normalizeTrackpadPressure,
  normalizeWebkitForce,
  resetTrackpadPressureStateForTests,
} from '../src/lib/trackpadPressure';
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

  it('normalizes macOS Force Touch trackpad pressure identically to stylus pressure', () => {
    resetTrackpadPressureStateForTests();

    // Stage 0 = released -> 0
    expect(normalizeTrackpadPressure(0.5, 0)).toBe(0);

    // Stage 1 (NSPressureBehaviorPrimaryGeneric) scales smoothly across [0.08, 1.0]
    const light = normalizeTrackpadPressure(0.05, 1);
    const medium = normalizeTrackpadPressure(0.5, 1);
    const firm = normalizeTrackpadPressure(0.95, 1);
    expect(light).toBeGreaterThanOrEqual(0.08);
    expect(light).toBeLessThan(medium);
    expect(medium).toBeLessThan(firm);
    expect(firm).toBeLessThanOrEqual(1);

    // Stage 2 (deep-click fallback) continues smoothly at the upper end without dropping
    const deep = normalizeTrackpadPressure(0.6, 2);
    expect(deep).toBeGreaterThanOrEqual(0.78);
    expect(deep).toBeLessThanOrEqual(1);

    // WebKit webkitForce fallback normalizes click (1.0) -> deep press (2.5) smoothly
    const wkLight = normalizeWebkitForce(1.05);
    const wkHeavy = normalizeWebkitForce(2.4);
    expect(wkLight).not.toBeNull();
    expect(wkHeavy).not.toBeNull();
    expect(wkHeavy!).toBeGreaterThan(wkLight!);

    // Steady delicate / firm hardware pressure is honored while flat mouse sentinels are rejected
    expect(hasPressureVariation([0, 0, 0, 0])).toBe(false);
    expect(hasPressureVariation([0.5, 0.5, 0.5, 0.5])).toBe(false);
    expect(hasPressureVariation([1, 1, 1, 1])).toBe(false);
    expect(hasPressureVariation([0.18, 0.19, 0.18])).toBe(true);
    expect(hasPressureVariation([0.84, 0.85, 0.83])).toBe(true);
  });

  it('samples MacBook Force Touch trackpad strokes like Apple Pencil while keeping plain mouse strokes clean', () => {
    resetTrackpadPressureStateForTests();

    // 1. Plain external mouse without Force Touch: produces undefined pressures (uses velocity simulation)
    const mouseSampler = createStrokePressureSampler({ pointerType: 'mouse', pressure: 0.5 });
    mouseSampler.sampleMove({ pointerType: 'mouse', pressure: 0.5 });
    mouseSampler.sampleMove({ pointerType: 'mouse', pressure: 0.5 });
    expect(mouseSampler.hasHardwarePressure()).toBe(false);
    expect(mouseSampler.finalize(3)).toBeUndefined();

    // 2. MacBook Force Touch trackpad: native IPC pressure arriving right after pointerdown backfills & tracks smoothly
    const trackpadSampler = createStrokePressureSampler({ pointerType: 'mouse', pressure: 0.5 });
    const now = Date.now();
    ingestNativeTrackpadPressure({
      pressure: 0.12,
      stage: 1,
      stageTransition: 0,
      phase: 'change',
      timestamp: now,
    });
    expect(
      trackpadSampler.applyLiveTrackpadPressure(normalizeTrackpadPressure(0.12, 1))
    ).toBe(true);

    ingestNativeTrackpadPressure({
      pressure: 0.55,
      stage: 1,
      stageTransition: 0,
      phase: 'change',
      timestamp: now + 16,
    });
    trackpadSampler.sampleMove({ pointerType: 'mouse', pressure: 0.5 }, now + 16);

    ingestNativeTrackpadPressure({
      pressure: 0.95,
      stage: 1,
      stageTransition: 0,
      phase: 'change',
      timestamp: now + 32,
    });
    trackpadSampler.sampleMove({ pointerType: 'mouse', pressure: 0.5 }, now + 32);

    const trackpadPressures = trackpadSampler.finalize(3);
    expect(trackpadPressures).toBeDefined();
    expect(trackpadPressures).toHaveLength(3);
    expect(trackpadPressures![2]).toBeGreaterThan(trackpadPressures![0]);
    expect(hasPressureVariation(trackpadPressures)).toBe(true);

    // Releasing trackpad clears active live state so subsequent mouse strokes aren't polluted
    ingestNativeTrackpadPressure({
      pressure: 0,
      stage: 0,
      stageTransition: 0,
      phase: 'end',
      timestamp: now + 48,
    });
    const nextMouseSampler = createStrokePressureSampler(
      { pointerType: 'mouse', pressure: 0.5 },
      now + 60
    );
    nextMouseSampler.sampleMove({ pointerType: 'mouse', pressure: 0.5 }, now + 76);
    expect(nextMouseSampler.finalize(2)).toBeUndefined();

    // 3. Dedicated Apple Pencil / Wacom stylus continues to capture native PointerEvent.pressure
    const stylusSampler = createStrokePressureSampler({ pointerType: 'pen', pressure: 0.25 });
    stylusSampler.sampleMove({ pointerType: 'pen', pressure: 0.85 });
    const stylusPressures = stylusSampler.finalize(2);
    expect(stylusPressures).toBeDefined();
    expect(stylusPressures![1]).toBeGreaterThan(stylusPressures![0]);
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

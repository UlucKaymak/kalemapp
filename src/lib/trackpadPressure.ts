import type { TrackpadPressureEvent } from '@shared/types';
import { getVaultClient } from './vaultClient';

const MIN_HARDWARE_PRESSURE = 0.08;
const MAX_PRESSURE_AGE_MS = 320;
const PRESSURE_SMOOTH_ALPHA = 0.45;

export interface PointerPressureLike {
  pointerType?: string;
  pressure?: number;
  webkitForce?: number;
}

export interface LiveTrackpadPressureState {
  active: boolean;
  pressure: number;
  stage: number;
  timestamp: number;
}

type LivePressureListener = (state: LiveTrackpadPressureState) => void;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function roundPressure(value: number): number {
  return Math.round(clamp(value, MIN_HARDWARE_PRESSURE, 1) * 100) / 100;
}

/**
 * Normalizes macOS Force Touch AppKit pressure `(pressure, stage, stageTransition)`
 * into a continuous Apple Pencil / stylus-equivalent `[0.08, 1.0]` curve.
 *
 * - Under `NSPressureBehaviorPrimaryGeneric` (active in Ink Mode), `stage === 1`
 *   provides a single wide dynamic range `pressure ∈ [0, 1]` with no Stage 2 Look Up click.
 * - If a 2-stage default config ever fires (`stage === 2`), we continue smoothly
 *   from `0.78` up to `1.0` so stroke width never drops on firm presses.
 */
export function normalizeTrackpadPressure(
  pressure: number,
  stage: number,
  stageTransition = 0
): number {
  if (!Number.isFinite(stage) || stage <= 0) return 0;

  const p = clamp(pressure, 0, 1);
  if (stage >= 2) {
    return roundPressure(0.78 + 0.22 * p);
  }

  // If stageTransition > 0 (fallback 2-stage behavior), blend smoothly into upper stage-1 range
  const transition = clamp(stageTransition, 0, 1);
  const raw =
    transition > 0 ? clamp(p * 0.72 + transition * 0.13, 0, 0.85) : p;

  // Gentle perceptual curve: delicate light strokes, natural swell on medium-to-firm press
  const curved = MIN_HARDWARE_PRESSURE + (1 - MIN_HARDWARE_PRESSURE) * Math.pow(raw, 0.88);
  return roundPressure(curved);
}

/**
 * Fallback normalizer for Safari / WebKit `MouseEvent.webkitForce`.
 * `webkitForce` starts at 1.0 (click), crosses 2.0 at Force Click, and peaks around 3.0.
 */
export function normalizeWebkitForce(
  webkitForce: number,
  forceAtMouseDown = 1,
  forceAtForceDown = 2
): number | null {
  if (!Number.isFinite(webkitForce) || webkitForce <= 0) return null;
  const span = Math.max(0.5, (forceAtForceDown - forceAtMouseDown) * 1.5);
  const raw = clamp((webkitForce - forceAtMouseDown) / span, 0, 1);
  return roundPressure(
    MIN_HARDWARE_PRESSURE + (1 - MIN_HARDWARE_PRESSURE) * Math.pow(raw, 0.9)
  );
}

/**
 * Exponential moving average smoothing to keep calligraphic ribbons silky-smooth
 * without introducing noticeable latency.
 */
export function smoothPressureSample(
  previous: number | null,
  next: number,
  alpha = PRESSURE_SMOOTH_ALPHA
): number {
  const clampedNext = clamp(next, MIN_HARDWARE_PRESSURE, 1);
  if (previous === null || !Number.isFinite(previous)) {
    return roundPressure(clampedNext);
  }
  return roundPressure(previous + (clampedNext - previous) * clamp(alpha, 0.05, 1));
}

// ---- Singleton Ref-Counted macOS Force Touch / WebKit Pressure Monitor ----

let activeSessionCount = 0;
let unsubscribeNative: (() => void) | null = null;
let removeWebkitListeners: (() => void) | null = null;

let liveState: LiveTrackpadPressureState = {
  active: false,
  pressure: 0,
  stage: 0,
  timestamp: 0,
};

const liveListeners = new Set<LivePressureListener>();

function emitLiveState(next: LiveTrackpadPressureState): void {
  liveState = next;
  for (const listener of liveListeners) {
    listener(next);
  }
}

export function ingestNativeTrackpadPressure(event: TrackpadPressureEvent): void {
  const now = Date.now();
  if (event.phase === 'end' || event.stage <= 0) {
    if (liveState.active) {
      emitLiveState({ active: false, pressure: 0, stage: 0, timestamp: now });
    }
    return;
  }

  const normalized = normalizeTrackpadPressure(
    event.pressure,
    event.stage,
    event.stageTransition
  );
  if (normalized <= 0) return;

  emitLiveState({
    active: true,
    pressure: normalized,
    stage: event.stage,
    timestamp: now,
  });
}

export function getFreshTrackpadPressure(now = Date.now()): number | null {
  if (!liveState.active || liveState.pressure <= 0) return null;
  if (now - liveState.timestamp > MAX_PRESSURE_AGE_MS) return null;
  return liveState.pressure;
}

export function subscribeLiveTrackpadPressure(
  listener: LivePressureListener
): () => void {
  liveListeners.add(listener);
  return () => {
    liveListeners.delete(listener);
  };
}

/**
 * Enables native macOS Force Touch drawing mode (`NSPressureBehaviorPrimaryGeneric`)
 * while at least one Ink Mode surface (Note, Base, Graph, or Canvas) is active.
 * Ref-counted so Split View / Side Peek never disable pressure prematurely.
 */
export function acquireTrackpadPressureSession(): () => void {
  activeSessionCount += 1;

  if (activeSessionCount === 1) {
    const client = getVaultClient();
    if (typeof client.onTrackpadPressure === 'function') {
      unsubscribeNative = client.onTrackpadPressure(ingestNativeTrackpadPressure);
    }
    if (typeof client.setInkPressureMode === 'function') {
      void client.setInkPressureMode(true).catch(() => {
        // Non-macOS or unsupported runtime — gracefully ignored
      });
    }

    // Also listen to Safari/WebKit Force Touch events if running in a WebKit browser preview
    if (typeof window !== 'undefined') {
      const onWebkitForceChanged = (ev: Event) => {
        const force = (ev as MouseEvent & { webkitForce?: number }).webkitForce;
        if (typeof force !== 'number') return;
        const normalized = normalizeWebkitForce(force);
        if (normalized !== null) {
          emitLiveState({
            active: true,
            pressure: normalized,
            stage: force >= 2 ? 2 : 1,
            timestamp: Date.now(),
          });
        }
      };
      const onWebkitForceUp = () => {
        if (liveState.active) {
          emitLiveState({ active: false, pressure: 0, stage: 0, timestamp: Date.now() });
        }
      };
      window.addEventListener('webkitmouseforcechanged', onWebkitForceChanged);
      window.addEventListener('webkitmouseforceup', onWebkitForceUp);
      removeWebkitListeners = () => {
        window.removeEventListener('webkitmouseforcechanged', onWebkitForceChanged);
        window.removeEventListener('webkitmouseforceup', onWebkitForceUp);
      };
    }
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeSessionCount = Math.max(0, activeSessionCount - 1);
    if (activeSessionCount === 0) {
      unsubscribeNative?.();
      unsubscribeNative = null;
      removeWebkitListeners?.();
      removeWebkitListeners = null;
      if (liveState.active) {
        emitLiveState({ active: false, pressure: 0, stage: 0, timestamp: Date.now() });
      }
      const client = getVaultClient();
      if (typeof client.setInkPressureMode === 'function') {
        void client.setInkPressureMode(false).catch(() => {
          // ignore
        });
      }
    }
  };
}

/**
 * Resolves hardware pressure from any supported input source:
 * 1. Stylus / Apple Pencil / Wacom (`pointerType === 'pen'`)
 * 2. Native macOS Force Touch trackpad (`NSEventTypePressure` bridge)
 * 3. WebKit `MouseEvent.webkitForce`
 * 4. Non-flat `PointerEvent.pressure` on `mouse` or `touch`
 */
export function resolvePointerPressure(
  event: PointerPressureLike,
  now = Date.now()
): { pressure: number; isHardware: boolean } {
  // 1. Dedicated stylus / Apple Pencil / Wacom tablet
  if (event.pointerType === 'pen') {
    const p =
      typeof event.pressure === 'number' && event.pressure > 0
        ? roundPressure(event.pressure)
        : 0.5;
    return { pressure: p, isHardware: true };
  }

  // 2. Native macOS Force Touch trackpad live stream
  const trackpadPressure = getFreshTrackpadPressure(now);
  if (trackpadPressure !== null) {
    return { pressure: trackpadPressure, isHardware: true };
  }

  // 3. WebKit webkitForce property if present
  if (typeof event.webkitForce === 'number' && event.webkitForce > 0) {
    const webkitP = normalizeWebkitForce(event.webkitForce);
    if (webkitP !== null) {
      return { pressure: webkitP, isHardware: true };
    }
  }

  // 4. Non-flat PointerEvent.pressure from Precision Touchpads / touchscreens
  if (
    typeof event.pressure === 'number' &&
    event.pressure > 0 &&
    event.pressure < 0.999 &&
    Math.abs(event.pressure - 0.5) > 0.015
  ) {
    return { pressure: roundPressure(event.pressure), isHardware: true };
  }

  return { pressure: 0.5, isHardware: false };
}

export interface StrokePressureSampler {
  /** Whether real hardware pressure (stylus or Force Touch trackpad) has been detected for this stroke */
  hasHardwarePressure: () => boolean;
  /** Samples pressure for a newly added move point */
  sampleMove: (event: PointerPressureLike, now?: number) => number;
  /**
   * Handles a live Force Touch IPC packet arriving mid-stroke (including a millisecond
   * after pointerdown). Returns `true` if the active stroke pressures changed.
   */
  applyLiveTrackpadPressure: (pressure: number) => boolean;
  /** Returns pressures array for live rendering if hardware pressure is active, else undefined */
  getLivePressures: () => number[] | undefined;
  /** Returns final pressures array to persist on the committed stroke, or undefined for plain mice */
  finalize: (pointCount: number) => number[] | undefined;
}

/**
 * Per-stroke pressure tracker shared across InkLayer (Notes/Bases/Graph) and CanvasView.
 * Treats MacBook Force Touch trackpads identically to Apple Pencil / Wacom styluses while
 * preserving smooth velocity-simulated strokes for standard non-pressure mice.
 */
export function createStrokePressureSampler(
  downEvent: PointerPressureLike,
  now = Date.now()
): StrokePressureSampler {
  const isStylus = downEvent.pointerType === 'pen';
  const initial = resolvePointerPressure(downEvent, now);
  let sawHardware = isStylus || initial.isHardware;
  let lastSmoothed: number | null = initial.isHardware ? initial.pressure : null;
  let pressures: number[] = [initial.pressure];

  return {
    hasHardwarePressure: () => sawHardware,

    sampleMove: (event: PointerPressureLike, moveNow = Date.now()) => {
      const sample = resolvePointerPressure(event, moveNow);
      if (sample.isHardware) {
        sawHardware = true;
        // Backfill the initial fallback 0.5 if Force Touch IPC arrived right after pointerdown
        if (pressures.length === 1 && lastSmoothed === null) {
          pressures[0] = sample.pressure;
        }
        const smoothed = smoothPressureSample(lastSmoothed, sample.pressure);
        lastSmoothed = smoothed;
        pressures = [...pressures, smoothed];
        return smoothed;
      }

      const fallback = lastSmoothed ?? 0.5;
      pressures = [...pressures, fallback];
      return fallback;
    },

    applyLiveTrackpadPressure: (pressure: number) => {
      if (isStylus || pressure <= 0) return false;
      const smoothed = smoothPressureSample(lastSmoothed, pressure);
      const wasHardware = sawHardware;
      sawHardware = true;

      if (pressures.length === 1 && lastSmoothed === null) {
        lastSmoothed = smoothed;
        pressures = [smoothed];
        return true;
      }

      lastSmoothed = smoothed;
      const lastIdx = pressures.length - 1;
      if (lastIdx >= 0 && (!wasHardware || Math.abs(pressures[lastIdx] - smoothed) >= 0.02)) {
        const next = pressures.slice();
        next[lastIdx] = smoothed;
        pressures = next;
        return true;
      }
      return false;
    },

    getLivePressures: () => (sawHardware ? pressures : undefined),

    finalize: (pointCount: number) => {
      if (!sawHardware || pressures.length !== pointCount) return undefined;
      return pressures;
    },
  };
}

/** Internal test helper to reset singleton trackpad pressure state between unit tests. */
export function resetTrackpadPressureStateForTests(): void {
  liveState = { active: false, pressure: 0, stage: 0, timestamp: 0 };
}

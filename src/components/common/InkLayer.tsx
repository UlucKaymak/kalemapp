import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CanvasStroke } from '@shared/types';
import { getVaultClient } from '@/lib/vaultClient';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import {
  HIGHLIGHTER_OPACITY,
  adjustInkToolSize,
  broadcastInkSync,
  buildStraightLinePoints,
  collectHostInkAnchors,
  findBestAnchorForStroke,
  genStrokeId,
  getActiveInkColorCode,
  hitTestStroke,
  isTopActiveInkLayer,
  registerActiveInkLayer,
  resolveStrokeAnchorOffset,
  resolveStrokeColor,
  snapStraightLineEndpoint,
  subscribeInkSync,
  unregisterActiveInkLayer,
  type InkToolSettings,
  type MeasuredInkAnchor,
  type ResolvedStrokeOffset,
} from '@/lib/inkEngine';
import { InkStrokePath, InkToolbar } from './InkToolbar';
import { INK_OVERLAY_ENABLED } from '@/lib/featureFlags';

export type InkCoordOrigin = 'center-x' | 'top-left' | 'center';

export interface InkCameraTransform {
  x: number;
  y: number;
  zoom: number;
}

interface InkLayerProps {
  /** Unique persistent key, e.g. "note:Görevler/Blok.md", "base:Görevler", "graph:main" */
  docKey: string;
  /** Whether drawing input is currently enabled */
  active: boolean;
  /** Shared pen/highlighter/eraser tool settings */
  settings: InkToolSettings;
  onUpdateSettings: (patch: Partial<InkToolSettings>) => void;
  /** Called when user presses Esc or Close button */
  onDeactivate: () => void;
  /** Called automatically when a real stylus (pointerType === 'pen') touches the host */
  onAutoActivate?: () => void;
  /** Anchor coordinate system for scroll/resize stability */
  coordOrigin?: InkCoordOrigin;
  /** Scrollable host container to cover completely (scrollWidth x scrollHeight) */
  hostRef: React.RefObject<HTMLElement | null>;
  /** Notify parent whenever this document's stroke count changes */
  onStrokeCountChange?: (docKey: string, count: number) => void;
  /** Additional top offset for the floating toolbar (e.g. inside GraphView) */
  toolbarTopClass?: string;
  /**
   * Optional world-space camera ref (e.g. GraphView pan/zoom).
   * When set, strokes are stored & rendered in world coordinates synced 1:1 with the camera.
   */
  cameraTransformRef?: React.RefObject<InkCameraTransform>;
  /**
   * Optional ref populated with a zero-render DOM transform sync callback so a canvas
   * rAF loop (e.g. GraphView) can update the SVG camera transform in lockstep at 60fps.
   */
  cameraSyncRef?: React.MutableRefObject<(() => void) | null>;
  /** Disable DOM block anchoring (e.g. raw source textarea or world-camera views) */
  disableBlockAnchors?: boolean;
}

export const InkLayer: React.FC<InkLayerProps> = ({
  docKey,
  active,
  settings,
  onUpdateSettings,
  onDeactivate,
  onAutoActivate,
  coordOrigin = 'center-x',
  hostRef,
  onStrokeCountChange,
  toolbarTopClass = 'top-3',
  cameraTransformRef,
  cameraSyncRef,
  disableBlockAnchors = false,
}) => {
  const { readOnly = false, vaultIdentity, inkOverlayEnabled = INK_OVERLAY_ENABLED } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const client = useMemo(() => getVaultClient(), []);
  const instanceId = useId();

  // Strictly enforce drawing permission (`ink.draw` / `canDrawInk`): show existing drawings, never allow editing without permission
  const canDrawInk = vaultIdentity ? vaultIdentity.canDrawInk : !readOnly;
  const effectiveActive = active && canDrawInk;

  useEffect(() => {
    if (!canDrawInk && active) {
      onDeactivate();
    }
  }, [canDrawInk, active, onDeactivate]);

  const [strokes, setStrokes] = useState<CanvasStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<CanvasStroke | null>(null);
  const [erasingIds, setErasingIds] = useState<Set<string>>(() => new Set());
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [spacePassthrough, setSpacePassthrough] = useState(false);
  const [surfaceSize, setSurfaceSize] = useState<{
    width: number;
    height: number;
    clientWidth: number;
    clientHeight: number;
  }>({ width: 800, height: 600, clientWidth: 800, clientHeight: 600 });

  // Palm rejection: once a real stylus touches the layer, ignore accidental touch draws
  const seenStylusRef = useRef(false);

  // Undo/Redo stacks per document
  const historyRef = useRef<{ past: CanvasStroke[][]; future: CanvasStroke[][] }>({
    past: [],
    future: [],
  });
  const [historyVersion, setHistoryVersion] = useState(0);

  const strokesRef = useRef<CanvasStroke[]>(strokes);
  strokesRef.current = strokes;
  const effectiveActiveRef = useRef(effectiveActive);
  effectiveActiveRef.current = effectiveActive;
  const surfaceSizeRef = useRef(surfaceSize);
  surfaceSizeRef.current = surfaceSize;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const worldGroupRef = useRef<SVGGElement | null>(null);
  const lastCameraTransformStrRef = useRef<string>('');
  const measuredAnchorsRef = useRef<MeasuredInkAnchor[]>([]);
  const [anchorsVersion, setAnchorsVersion] = useState(0);
  const scheduleMeasureRef = useRef<(() => void) | null>(null);
  const docKeyRef = useRef(docKey);
  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<{ docKey: string; strokes: CanvasStroke[] } | null>(
    null
  );

  const flushSave = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    if (pending) {
      pendingSaveRef.current = null;
      void client.writeInk(pending.docKey, pending.strokes);
    }
  }, [client]);

  const scheduleSave = useCallback(
    (targetDocKey: string, nextStrokes: CanvasStroke[]) => {
      pendingSaveRef.current = { docKey: targetDocKey, strokes: nextStrokes };
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        flushSave();
      }, 350);
    },
    [flushSave]
  );

  // Flush unsaved strokes when unmounting
  useEffect(() => {
    return () => {
      flushSave();
    };
  }, [flushSave]);

  // Load ink document whenever docKey changes
  useEffect(() => {
    let cancelled = false;
    if (docKeyRef.current !== docKey) {
      flushSave();
      docKeyRef.current = docKey;
    }
    historyRef.current = { past: [], future: [] };
    setHistoryVersion((v) => v + 1);
    setActiveStroke(null);
    setErasingIds(new Set());

    void client.readInk(docKey).then((doc) => {
      if (cancelled) return;
      const loaded = doc?.strokes || [];
      setStrokes(loaded);
      onStrokeCountChange?.(docKey, loaded.length);
    });

    return () => {
      cancelled = true;
    };
  }, [docKey, client, flushSave, onStrokeCountChange]);

  // Live sync across split editor / side peek viewing the same docKey
  useEffect(() => {
    return subscribeInkSync((changedKey, nextStrokes, srcId) => {
      if (changedKey === docKey && srcId !== instanceId) {
        setStrokes(nextStrokes);
        onStrokeCountChange?.(docKey, nextStrokes.length);
      }
    });
  }, [docKey, instanceId, onStrokeCountChange]);

  // Live reload when a remote Teamspace peer updates `.kalem/ink/*.json`
  useEffect(() => {
    let cancelled = false;
    return client.onVaultChanged((changedPaths) => {
      if (cancelled || pendingSaveRef.current) return;
      if (
        changedPaths &&
        changedPaths.length > 0 &&
        !changedPaths.some((p) => p.startsWith('.kalem/ink/'))
      ) {
        return;
      }
      void client.readInk(docKey).then((doc) => {
        if (cancelled || pendingSaveRef.current) return;
        const loaded = doc?.strokes || [];
        setStrokes(loaded);
        onStrokeCountChange?.(docKey, loaded.length);
      });
    });
  }, [client, docKey, onStrokeCountChange]);

  // Track host container's full scrollable dimensions + live DOM block anchors
  // (rAF-throttled to prevent reflow lag while typing; zero anchor work when no ink exists)
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let rafId: number | null = null;
    const useBlockAnchors = !cameraTransformRef && !disableBlockAnchors;

    const anchorsChanged = (prev: MeasuredInkAnchor[], next: MeasuredInkAnchor[]) => {
      if (prev.length !== next.length) return true;
      for (let i = 0; i < prev.length; i++) {
        const a = prev[i];
        const b = next[i];
        if (
          a.key !== b.key ||
          a.left !== b.left ||
          a.top !== b.top ||
          a.width !== b.width ||
          a.height !== b.height ||
          a.textPrefix !== b.textPrefix
        ) {
          return true;
        }
      }
      return false;
    };

    const measureNow = () => {
      rafId = null;
      // Collapse the ink SVG overlay briefly while measuring so an older wider/taller
      // surface never inflates host.scrollWidth / host.scrollHeight when shrinking into Sideview.
      const svg = svgRef.current;
      const prevSvgW = svg?.style.width;
      const prevSvgH = svg?.style.height;
      if (svg) {
        svg.style.width = '0px';
        svg.style.height = '0px';
      }
      const nextW = Math.max(host.scrollWidth, host.clientWidth, 1);
      const nextH = Math.max(host.scrollHeight, host.clientHeight, 1);
      const cw = Math.max(host.clientWidth, 1);
      const ch = Math.max(host.clientHeight, 1);
      if (svg) {
        svg.style.width = prevSvgW || `${surfaceSizeRef.current.width}px`;
        svg.style.height = prevSvgH || `${surfaceSizeRef.current.height}px`;
      }
      setSurfaceSize((prev) =>
        prev.width === nextW &&
        prev.height === nextH &&
        prev.clientWidth === cw &&
        prev.clientHeight === ch
          ? prev
          : { width: nextW, height: nextH, clientWidth: cw, clientHeight: ch }
      );

      if (useBlockAnchors && (strokesRef.current.length > 0 || effectiveActiveRef.current)) {
        const freshOrigin =
          coordOrigin === 'center-x'
            ? { x: nextW / 2, y: 0 }
            : coordOrigin === 'center'
              ? { x: nextW / 2, y: nextH / 2 }
              : { x: 0, y: 0 };
        const nextAnchors = collectHostInkAnchors(host, freshOrigin);
        if (anchorsChanged(measuredAnchorsRef.current, nextAnchors)) {
          measuredAnchorsRef.current = nextAnchors;
          setAnchorsVersion((v) => v + 1);
        }
      }
    };

    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(measureNow);
    };
    scheduleMeasureRef.current = scheduleMeasure;

    measureNow();
    const ro = new ResizeObserver(scheduleMeasure);
    ro.observe(host);
    Array.from(host.children).forEach((child) => {
      if (child instanceof HTMLElement && !child.dataset.inkOverlay) {
        ro.observe(child);
      }
    });

    const mo = new MutationObserver(scheduleMeasure);
    mo.observe(host, { childList: true, subtree: true });

    return () => {
      scheduleMeasureRef.current = null;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      mo.disconnect();
    };
  }, [hostRef, docKey, coordOrigin, cameraTransformRef, disableBlockAnchors]);

  // Trigger an anchor measurement whenever strokes finish loading or Pen Mode activates
  useEffect(() => {
    if (!cameraTransformRef && !disableBlockAnchors && (strokes.length > 0 || effectiveActive)) {
      scheduleMeasureRef.current?.();
    }
  }, [strokes.length, effectiveActive, cameraTransformRef, disableBlockAnchors]);

  // Register lockstep 60fps world-space camera sync for canvas-backed views (e.g. GraphView)
  useEffect(() => {
    if (!cameraTransformRef || !cameraSyncRef) return;
    const sync = () => {
      const g = worldGroupRef.current;
      const cam = cameraTransformRef.current;
      if (!g || !cam) return;
      const w = surfaceSizeRef.current.width;
      const h = surfaceSizeRef.current.height;
      const zoom = cam.zoom || 1;
      const tx = w / 2 + cam.x * zoom;
      const ty = h / 2 + cam.y * zoom;
      const nextTransform = `translate(${tx}, ${ty}) scale(${zoom})`;
      if (lastCameraTransformStrRef.current !== nextTransform) {
        lastCameraTransformStrRef.current = nextTransform;
        g.setAttribute('transform', nextTransform);
      }
    };
    cameraSyncRef.current = sync;
    sync();
    return () => {
      if (cameraSyncRef.current === sync) {
        cameraSyncRef.current = null;
      }
    };
  }, [cameraTransformRef, cameraSyncRef, surfaceSize.width, surfaceSize.height, strokes.length, effectiveActive]);

  // Stylus auto-activation: touching a Note/Base/Graph with an Apple Pencil / Wacom pen
  // automatically enters Pen Mode without interfering with mouse/trackpad clicks.
  useEffect(() => {
    const host = hostRef.current;
    if (!host || effectiveActive || !canDrawInk || !onAutoActivate) return;
    const onPointerDownCapture = (e: PointerEvent) => {
      if (e.pointerType === 'pen') {
        seenStylusRef.current = true;
        onAutoActivate();
      }
    };
    host.addEventListener('pointerdown', onPointerDownCapture, { capture: true });
    return () => {
      host.removeEventListener('pointerdown', onPointerDownCapture, { capture: true });
    };
  }, [hostRef, effectiveActive, canDrawInk, onAutoActivate]);

  const commitStrokes = useCallback(
    (updater: (prev: CanvasStroke[]) => CanvasStroke[]) => {
      if (readOnly) return;
      const prev = strokesRef.current;
      const next = updater(prev);
      if (next === prev) return;
      historyRef.current.past = [...historyRef.current.past.slice(-49), prev];
      historyRef.current.future = [];
      setHistoryVersion((v) => v + 1);
      setStrokes(next);
      onStrokeCountChange?.(docKey, next.length);
      broadcastInkSync(docKey, next, instanceId);
      scheduleSave(docKey, next);
    },
    [readOnly, docKey, instanceId, onStrokeCountChange, scheduleSave]
  );

  const handleUndo = useCallback(() => {
    if (readOnly) return;
    const { past, future } = historyRef.current;
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    historyRef.current = {
      past: past.slice(0, -1),
      future: [strokesRef.current, ...future.slice(0, 49)],
    };
    setHistoryVersion((v) => v + 1);
    setStrokes(prev);
    onStrokeCountChange?.(docKey, prev.length);
    broadcastInkSync(docKey, prev, instanceId);
    scheduleSave(docKey, prev);
  }, [readOnly, docKey, instanceId, onStrokeCountChange, scheduleSave]);

  const handleRedo = useCallback(() => {
    if (readOnly) return;
    const { past, future } = historyRef.current;
    if (future.length === 0) return;
    const next = future[0];
    historyRef.current = {
      past: [...past, strokesRef.current],
      future: future.slice(1),
    };
    setHistoryVersion((v) => v + 1);
    setStrokes(next);
    onStrokeCountChange?.(docKey, next.length);
    broadcastInkSync(docKey, next, instanceId);
    scheduleSave(docKey, next);
  }, [readOnly, docKey, instanceId, onStrokeCountChange, scheduleSave]);

  const handleClearAll = useCallback(() => {
    if (readOnly || strokesRef.current.length === 0) return;
    commitStrokes(() => []);
  }, [readOnly, commitStrokes]);

  // Track focus order across Split View / Side Peek so shortcuts only target the top active layer
  useEffect(() => {
    if (!effectiveActive) {
      setSpacePassthrough(false);
      return;
    }
    registerActiveInkLayer(instanceId);
    return () => {
      unregisterActiveInkLayer(instanceId);
    };
  }, [effectiveActive, instanceId]);

  // Keyboard shortcuts while Pen Mode is active (Esc, Cmd+Z/Y, B/H/E, Space pass-through)
  useEffect(() => {
    if (!effectiveActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTopActiveInkLayer(instanceId)) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePassthrough(true);
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onDeactivate();
        return;
      }

      const meta = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (meta && k === 'z') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (meta && k === 'y') {
        e.preventDefault();
        e.stopPropagation();
        handleRedo();
        return;
      }
      if (!meta && !e.altKey) {
        if (k === 'b' || k === '1') {
          e.preventDefault();
          onUpdateSettings({
            tool: 'pen',
            lastDrawTool: 'pen',
            colorCode: settings.penColorCode || 'default',
            visible: true,
          });
        } else if (k === 'h' || k === '2') {
          e.preventDefault();
          onUpdateSettings({
            tool: 'highlighter',
            lastDrawTool: 'highlighter',
            colorCode: settings.highlighterColorCode || '3',
            visible: true,
          });
        } else if (k === 'e' || k === '3') {
          e.preventDefault();
          onUpdateSettings({ tool: 'eraser', visible: true });
        } else if (e.key === '[') {
          e.preventDefault();
          onUpdateSettings(adjustInkToolSize(settings, -1));
        } else if (e.key === ']') {
          e.preventDefault();
          onUpdateSettings(adjustInkToolSize(settings, 1));
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePassthrough(false);
      }
    };

    const onWindowBlur = () => {
      setSpacePassthrough(false);
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [
    effectiveActive,
    instanceId,
    onDeactivate,
    handleUndo,
    handleRedo,
    onUpdateSettings,
    settings,
  ]);

  // Coordinate origin transform (anchor to content center-x, top-left, or viewport center)
  const originOffset = useMemo(() => {
    if (coordOrigin === 'center-x') {
      return { x: surfaceSize.width / 2, y: 0 };
    }
    if (coordOrigin === 'center') {
      return { x: surfaceSize.width / 2, y: surfaceSize.height / 2 };
    }
    return { x: 0, y: 0 };
  }, [coordOrigin, surfaceSize.width, surfaceSize.height]);

  // Live block-anchor translation offsets for all strokes (recomputed only when strokes or DOM anchors change)
  const strokeOffsets = useMemo(() => {
    const map = new Map<string, ResolvedStrokeOffset>();
    if (cameraTransformRef || disableBlockAnchors) return map;
    const anchors = measuredAnchorsRef.current;
    if (anchors.length === 0) return map;
    for (const st of strokes) {
      if (st.anchor) {
        map.set(st.id, resolveStrokeAnchorOffset(st, anchors));
      }
    }
    return map;
  }, [strokes, anchorsVersion, cameraTransformRef, disableBlockAnchors]);

  const strokeOffsetsRef = useRef(strokeOffsets);
  strokeOffsetsRef.current = strokeOffsets;

  const clientToStoredPoint = useCallback(
    (clientX: number, clientY: number): { sx: number; sy: number; lx: number; ly: number } => {
      const host = hostRef.current;
      if (!host) return { sx: 0, sy: 0, lx: 0, ly: 0 };
      const rect = host.getBoundingClientRect();
      const lx = clientX - rect.left + host.scrollLeft;
      const ly = clientY - rect.top + host.scrollTop;
      const cam = cameraTransformRef?.current;
      if (cam) {
        const zoom = cam.zoom || 1;
        return {
          sx: Math.round(((lx - surfaceSizeRef.current.width / 2) / zoom - cam.x) * 10) / 10,
          sy: Math.round(((ly - surfaceSizeRef.current.height / 2) / zoom - cam.y) * 10) / 10,
          lx,
          ly,
        };
      }
      return {
        sx: Math.round((lx - originOffset.x) * 10) / 10,
        sy: Math.round((ly - originOffset.y) * 10) / 10,
        lx,
        ly,
      };
    },
    [hostRef, originOffset.x, originOffset.y, cameraTransformRef]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!effectiveActive || spacePassthrough || e.button !== 0) return;

      // Palm rejection: ignore finger/palm touches once a stylus has been used
      if (e.pointerType === 'pen') {
        seenStylusRef.current = true;
      } else if (e.pointerType === 'touch' && seenStylusRef.current) {
        return;
      }

      registerActiveInkLayer(instanceId);
      e.preventDefault();
      e.stopPropagation();

      const target = e.currentTarget;
      try {
        target.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic events
      }

      const start = clientToStoredPoint(e.clientX, e.clientY);
      setCursorPos({ x: start.lx, y: start.ly });

      // Ensure drawings are visible as soon as the user starts drawing
      if (!settings.visible) {
        onUpdateSettings({ visible: true });
      }

      // ---- OBJECT ERASER (configurable radius, zoom- & anchor-aware) ----
      if (settings.tool === 'eraser') {
        const camZoom = cameraTransformRef?.current?.zoom || 1;
        const eraserR = (settings.eraserRadius || 16) / camZoom;
        const hitSet = new Set<string>();
        const checkErase = (sx: number, sy: number) => {
          let changed = false;
          const offsets = strokeOffsetsRef.current;
          for (const st of strokesRef.current) {
            const off = offsets.get(st.id);
            if (off?.hidden) continue;
            const testX = sx - (off?.dx || 0);
            const testY = sy - (off?.dy || 0);
            if (!hitSet.has(st.id) && hitTestStroke(st, testX, testY, eraserR)) {
              hitSet.add(st.id);
              changed = true;
            }
          }
          if (changed) {
            setErasingIds(new Set(hitSet));
          }
        };

        checkErase(start.sx, start.sy);

        const onMove = (ev: PointerEvent) => {
          const pt = clientToStoredPoint(ev.clientX, ev.clientY);
          setCursorPos({ x: pt.lx, y: pt.ly });
          checkErase(pt.sx, pt.sy);
        };

        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          setErasingIds(new Set());
          if (hitSet.size > 0) {
            commitStrokes((prev) => prev.filter((st) => !hitSet.has(st.id)));
          }
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
        return;
      }

      // ---- PEN OR HIGHLIGHTER (Stylus Pressure + Shift Straight Line) ----
      const drawTool: 'pen' | 'highlighter' =
        settings.tool === 'highlighter' ? 'highlighter' : 'pen';
      const activeColorCode = getActiveInkColorCode(settings, drawTool);
      const strokeColor = resolveStrokeColor(activeColorCode, drawTool);
      const strokeWidth =
        drawTool === 'highlighter' ? settings.highlighterWidth : settings.penWidth;
      const isStylus = e.pointerType === 'pen';
      const initialPressure = isStylus && e.pressure > 0 ? e.pressure : 0.5;
      const startPt: [number, number] = [start.sx, start.sy];

      let points: [number, number][] = [startPt];
      let pressures: number[] | undefined = isStylus ? [initialPressure] : undefined;
      let isStraight = false;

      const strokeBase: CanvasStroke = {
        id: genStrokeId(),
        color: strokeColor,
        width: strokeWidth,
        tool: drawTool,
        ...(drawTool === 'highlighter' ? { opacity: HIGHLIGHTER_OPACITY } : {}),
        points,
        ...(pressures ? { pressures } : {}),
      };
      setActiveStroke(strokeBase);

      const onMove = (ev: PointerEvent) => {
        const pt = clientToStoredPoint(ev.clientX, ev.clientY);
        setCursorPos({ x: pt.lx, y: pt.ly });

        // Hold Shift for razor-sharp 15°-snapped straight underlines & highlights
        if (ev.shiftKey) {
          const snappedEnd = snapStraightLineEndpoint(startPt, [pt.sx, pt.sy]);
          points = buildStraightLinePoints(startPt, snappedEnd);
          pressures = undefined;
          isStraight = true;
          setActiveStroke({
            ...strokeBase,
            points,
            pressures: undefined,
            straight: true,
          });
          return;
        }
        isStraight = false;

        const last = points[points.length - 1];
        if (Math.hypot(pt.sx - last[0], pt.sy - last[1]) < 2.2) return;
        points = [...points, [pt.sx, pt.sy]];
        if (pressures) {
          const p = ev.pressure > 0 ? ev.pressure : 0.5;
          pressures = [...pressures, Math.round(p * 100) / 100];
        }
        setActiveStroke({
          ...strokeBase,
          points,
          ...(pressures ? { pressures } : {}),
        });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setActiveStroke(null);
        if (points.length >= 1) {
          let anchor: CanvasStroke['anchor'];
          if (!cameraTransformRef && !disableBlockAnchors) {
            const host = hostRef.current;
            const liveAnchors =
              measuredAnchorsRef.current.length > 0
                ? measuredAnchorsRef.current
                : host
                  ? collectHostInkAnchors(host, originOffset)
                  : [];
            if (liveAnchors.length > 0 && measuredAnchorsRef.current.length === 0) {
              measuredAnchorsRef.current = liveAnchors;
            }
            anchor = findBestAnchorForStroke(points, liveAnchors);
          }
          const finalStroke: CanvasStroke = {
            ...strokeBase,
            points,
            ...(pressures ? { pressures } : {}),
            ...(isStraight ? { straight: true } : {}),
            ...(anchor ? { anchor } : {}),
          };
          commitStrokes((prev) => [...prev, finalStroke]);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [
      effectiveActive,
      spacePassthrough,
      instanceId,
      clientToStoredPoint,
      settings,
      onUpdateSettings,
      commitStrokes,
      cameraTransformRef,
      disableBlockAnchors,
      hostRef,
      originOffset,
    ]
  );

  const handlePointerMoveHover = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!effectiveActive || spacePassthrough) return;
      const pt = clientToStoredPoint(e.clientX, e.clientY);
      setCursorPos({ x: pt.lx, y: pt.ly });
    },
    [effectiveActive, spacePassthrough, clientToStoredPoint]
  );

  const canUndo = historyVersion >= 0 && historyRef.current.past.length > 0;
  const canRedo = historyVersion >= 0 && historyRef.current.future.length > 0;

  const shouldRenderStrokes = settings.visible && (strokes.length > 0 || activeStroke !== null);
  const activeColorCode = getActiveInkColorCode(settings);
  const liveCameraZoom = cameraTransformRef?.current?.zoom || 1;
  const cursorRadius =
    settings.tool === 'eraser'
      ? settings.eraserRadius || 16
      : Math.max(
          3,
          ((settings.tool === 'highlighter'
            ? settings.highlighterWidth
            : settings.penWidth) /
            2) *
            liveCameraZoom
        );

  const initialWorldTransform = cameraTransformRef?.current
    ? `translate(${surfaceSize.width / 2 + cameraTransformRef.current.x * (cameraTransformRef.current.zoom || 1)}, ${surfaceSize.height / 2 + cameraTransformRef.current.y * (cameraTransformRef.current.zoom || 1)}) scale(${cameraTransformRef.current.zoom || 1})`
    : `translate(${originOffset.x}, ${originOffset.y})`;

  const renderAnchoredStroke = (st: CanvasStroke) => {
    const off = strokeOffsets.get(st.id);
    if (off?.hidden) return null;
    const node = (
      <InkStrokePath key={st.id} stroke={st} dimmed={erasingIds.has(st.id)} />
    );
    if (!off || (off.dx === 0 && off.dy === 0)) {
      return node;
    }
    return (
      <g key={st.id} transform={`translate(${off.dx}, ${off.dy})`}>
        <InkStrokePath stroke={st} dimmed={erasingIds.has(st.id)} />
      </g>
    );
  };

  const isCapturingInput = effectiveActive && !spacePassthrough;

  if (!inkOverlayEnabled) return null;

  return (
    <>
      {/* Subtle Active Pen Mode Viewport Border Indicator (prevents accidental clicks when pen mode is on) */}
      {effectiveActive && (
        <div
          data-ink-overlay="true"
          className="sticky top-0 left-0 right-0 z-30 h-0 pointer-events-none"
        >
          <div
            style={{
              height: surfaceSize.clientHeight,
            }}
            className={`w-full pointer-events-none transition-colors ${
              spacePassthrough
                ? 'ring-2 ring-inset ring-amber-400/50'
                : 'ring-2 ring-inset ring-[var(--accent)]/40'
            }`}
          />
        </div>
      )}

      {/* Sticky Floating Ink Toolbar (responsive & stays visible while scrolling long notes/bases) */}
      {effectiveActive && (
        <div
          data-ink-overlay="true"
          className={`sticky ${toolbarTopClass} left-0 right-0 z-40 h-0 flex flex-col items-center pointer-events-none px-3`}
        >
          <div
            className="pointer-events-auto max-w-full"
            onPointerDownCapture={() => registerActiveInkLayer(instanceId)}
          >
            <InkToolbar
              settings={settings}
              onUpdateSettings={onUpdateSettings}
              strokeCount={strokes.length}
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onClearAll={handleClearAll}
              onClose={onDeactivate}
            />
          </div>
          {spacePassthrough && (
            <div className="mt-1.5 px-2 py-0.5 rounded bg-[var(--vsc-elevated)] border border-amber-400/60 text-[10.5px] font-medium text-[var(--text-primary)] shadow-sm">
              {isEn
                ? 'Space held — scroll / interact underneath'
                : 'Space basılı — altta kaydır / seç'}
            </div>
          )}
        </div>
      )}

      {/* Full-Document SVG Ink Overlay */}
      {(effectiveActive || shouldRenderStrokes) && (
        <svg
          ref={svgRef}
          data-ink-overlay="true"
          width={surfaceSize.width}
          height={surfaceSize.height}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMoveHover}
          onPointerLeave={() => setCursorPos(null)}
          onWheel={(e) => {
            if (!isCapturingInput || !e.altKey) return;
            e.preventDefault();
            e.stopPropagation();
            const direction = e.deltaY < 0 ? 1 : e.deltaY > 0 ? -1 : 0;
            if (direction !== 0) {
              onUpdateSettings(adjustInkToolSize(settings, direction));
            }
          }}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: surfaceSize.width,
            height: surfaceSize.height,
            pointerEvents: isCapturingInput ? 'auto' : 'none',
            touchAction: isCapturingInput ? 'none' : 'auto',
            cursor: isCapturingInput ? 'none' : 'default',
            zIndex: isCapturingInput ? 30 : 15,
            overflow: 'visible',
          }}
        >
          {settings.visible && (
            <g ref={worldGroupRef} transform={initialWorldTransform}>
              {/* Render highlighters underneath pen strokes for clean ink legibility */}
              {strokes
                .filter((st) => st.tool === 'highlighter')
                .map(renderAnchoredStroke)}
              {strokes
                .filter((st) => st.tool !== 'highlighter')
                .map(renderAnchoredStroke)}
              {activeStroke && <InkStrokePath stroke={activeStroke} />}
            </g>
          )}

          {/* Crisp Live Brush / Highlighter / Eraser Cursor Footprint */}
          {isCapturingInput && cursorPos && (
            <g pointerEvents="none">
              <circle
                cx={cursorPos.x}
                cy={cursorPos.y}
                r={cursorRadius}
                fill={
                  settings.tool === 'eraser'
                    ? 'rgba(239, 68, 68, 0.12)'
                    : resolveStrokeColor(
                        activeColorCode,
                        settings.tool === 'highlighter' ? 'highlighter' : 'pen'
                      )
                }
                fillOpacity={settings.tool === 'eraser' ? 1 : 0.25}
                stroke={
                  settings.tool === 'eraser'
                    ? 'var(--crimson)'
                    : resolveStrokeColor(
                        activeColorCode,
                        settings.tool === 'highlighter' ? 'highlighter' : 'pen'
                      )
                }
                strokeWidth={1.25}
                strokeDasharray={settings.tool === 'eraser' ? '3 2' : undefined}
              />
              {settings.tool !== 'eraser' && (
                <circle
                  cx={cursorPos.x}
                  cy={cursorPos.y}
                  r={1.4}
                  fill="var(--text-primary)"
                />
              )}
            </g>
          )}
        </svg>
      )}
    </>
  );
};

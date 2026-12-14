import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CanvasStroke } from '@shared/types';
import { getVaultClient } from '@/lib/vaultClient';
import {
  HIGHLIGHTER_OPACITY,
  broadcastInkSync,
  genStrokeId,
  hitTestStroke,
  isTopActiveInkLayer,
  registerActiveInkLayer,
  resolveStrokeColor,
  subscribeInkSync,
  unregisterActiveInkLayer,
  type InkToolSettings,
} from '@/lib/inkEngine';
import {
  acquireTrackpadPressureSession,
  createStrokePressureSampler,
  subscribeLiveTrackpadPressure,
} from '@/lib/trackpadPressure';
import { InkStrokePath, InkToolbar } from './InkToolbar';

export type InkCoordOrigin = 'center-x' | 'top-left' | 'center';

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
}) => {
  const client = useMemo(() => getVaultClient(), []);
  const instanceId = useId();

  const [strokes, setStrokes] = useState<CanvasStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<CanvasStroke | null>(null);
  const [erasingIds, setErasingIds] = useState<Set<string>>(() => new Set());
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [liveCursorPressure, setLiveCursorPressure] = useState<number | null>(null);
  const [surfaceSize, setSurfaceSize] = useState<{
    width: number;
    height: number;
    clientWidth: number;
    clientHeight: number;
  }>({ width: 800, height: 600, clientWidth: 800, clientHeight: 600 });

  // Undo/Redo stacks per document
  const historyRef = useRef<{ past: CanvasStroke[][]; future: CanvasStroke[][] }>({
    past: [],
    future: [],
  });
  const [historyVersion, setHistoryVersion] = useState(0);

  const strokesRef = useRef<CanvasStroke[]>(strokes);
  strokesRef.current = strokes;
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

  // Track host container's full scrollable dimensions (adapts as note grows/resizes)
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const measure = () => {
      const nextW = Math.max(host.scrollWidth, host.clientWidth, 1);
      const nextH = Math.max(host.scrollHeight, host.clientHeight, 1);
      const cw = Math.max(host.clientWidth, 1);
      const ch = Math.max(host.clientHeight, 1);
      setSurfaceSize((prev) =>
        prev.width === nextW &&
        prev.height === nextH &&
        prev.clientWidth === cw &&
        prev.clientHeight === ch
          ? prev
          : { width: nextW, height: nextH, clientWidth: cw, clientHeight: ch }
      );
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    // Also observe direct children so typing new lines expands scrollHeight immediately
    Array.from(host.children).forEach((child) => {
      if (child instanceof HTMLElement && !child.dataset.inkOverlay) {
        ro.observe(child);
      }
    });

    const mo = new MutationObserver(() => {
      measure();
    });
    mo.observe(host, { childList: true, subtree: true });

    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [hostRef, docKey]);

  // Stylus auto-activation: touching a Note/Base/Graph with an Apple Pencil / Wacom pen
  // automatically enters Pen Mode without interfering with mouse/trackpad clicks.
  useEffect(() => {
    const host = hostRef.current;
    if (!host || active || !onAutoActivate) return;
    const onPointerDownCapture = (e: PointerEvent) => {
      if (e.pointerType === 'pen') {
        onAutoActivate();
      }
    };
    host.addEventListener('pointerdown', onPointerDownCapture, { capture: true });
    return () => {
      host.removeEventListener('pointerdown', onPointerDownCapture, { capture: true });
    };
  }, [hostRef, active, onAutoActivate]);

  const commitStrokes = useCallback(
    (updater: (prev: CanvasStroke[]) => CanvasStroke[]) => {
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
    [docKey, instanceId, onStrokeCountChange, scheduleSave]
  );

  const handleUndo = useCallback(() => {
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
  }, [docKey, instanceId, onStrokeCountChange, scheduleSave]);

  const handleRedo = useCallback(() => {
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
  }, [docKey, instanceId, onStrokeCountChange, scheduleSave]);

  const handleClearAll = useCallback(() => {
    if (strokesRef.current.length === 0) return;
    commitStrokes(() => []);
  }, [commitStrokes]);

  // Track focus order across Split View / Side Peek so shortcuts only target the top active layer
  // and enable native macOS Force Touch trackpad pressure while Ink Mode is active.
  useEffect(() => {
    if (!active) return;
    registerActiveInkLayer(instanceId);
    const releasePressure = acquireTrackpadPressureSession();
    return () => {
      releasePressure();
      unregisterActiveInkLayer(instanceId);
    };
  }, [active, instanceId]);

  // Keyboard shortcuts while Pen Mode is active
  useEffect(() => {
    if (!active) return;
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
        if (k === 'p' || k === '1') {
          e.preventDefault();
          onUpdateSettings({ tool: 'pen', lastDrawTool: 'pen', visible: true });
        } else if (k === 'h' || k === '2') {
          e.preventDefault();
          onUpdateSettings({
            tool: 'highlighter',
            lastDrawTool: 'highlighter',
            visible: true,
          });
        } else if (k === 'e' || k === '3') {
          e.preventDefault();
          onUpdateSettings({ tool: 'eraser', visible: true });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [active, instanceId, onDeactivate, handleUndo, handleRedo, onUpdateSettings]);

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

  const clientToStoredPoint = useCallback(
    (clientX: number, clientY: number): { sx: number; sy: number; lx: number; ly: number } => {
      const host = hostRef.current;
      if (!host) return { sx: 0, sy: 0, lx: 0, ly: 0 };
      const rect = host.getBoundingClientRect();
      const lx = clientX - rect.left + host.scrollLeft;
      const ly = clientY - rect.top + host.scrollTop;
      return {
        sx: Math.round((lx - originOffset.x) * 10) / 10,
        sy: Math.round((ly - originOffset.y) * 10) / 10,
        lx,
        ly,
      };
    },
    [hostRef, originOffset.x, originOffset.y]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!active || e.button !== 0) return;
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

      // ---- OBJECT ERASER ----
      if (settings.tool === 'eraser') {
        const hitSet = new Set<string>();
        const checkErase = (sx: number, sy: number) => {
          let changed = false;
          for (const st of strokesRef.current) {
            if (!hitSet.has(st.id) && hitTestStroke(st, sx, sy, 14)) {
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

      // ---- PEN OR HIGHLIGHTER ----
      const drawTool: 'pen' | 'highlighter' =
        settings.tool === 'highlighter' ? 'highlighter' : 'pen';
      const strokeColor = resolveStrokeColor(settings.colorCode, drawTool);
      const strokeWidth =
        drawTool === 'highlighter' ? settings.highlighterWidth : settings.penWidth;
      const pressureSampler = createStrokePressureSampler(e.nativeEvent);
      const initialPressures = pressureSampler.getLivePressures();
      if (drawTool === 'pen' && initialPressures && initialPressures.length > 0) {
        setLiveCursorPressure(initialPressures[0]);
      }

      let points: [number, number][] = [[start.sx, start.sy]];

      const strokeBase: CanvasStroke = {
        id: genStrokeId(),
        color: strokeColor,
        width: strokeWidth,
        tool: drawTool,
        ...(drawTool === 'highlighter' ? { opacity: HIGHLIGHTER_OPACITY } : {}),
        points,
        ...(initialPressures ? { pressures: initialPressures } : {}),
      };
      setActiveStroke(strokeBase);

      const unsubscribeLivePressure = subscribeLiveTrackpadPressure((state) => {
        if (!state.active || state.pressure <= 0) return;
        const changed = pressureSampler.applyLiveTrackpadPressure(state.pressure);
        if (drawTool === 'pen') {
          setLiveCursorPressure(state.pressure);
        }
        if (changed) {
          const livePressures = pressureSampler.getLivePressures();
          setActiveStroke({
            ...strokeBase,
            points,
            ...(livePressures ? { pressures: livePressures } : {}),
          });
        }
      });

      const onMove = (ev: PointerEvent) => {
        const pt = clientToStoredPoint(ev.clientX, ev.clientY);
        setCursorPos({ x: pt.lx, y: pt.ly });
        const last = points[points.length - 1];
        if (Math.hypot(pt.sx - last[0], pt.sy - last[1]) < 2.2) return;
        points = [...points, [pt.sx, pt.sy]];
        const sampledP = pressureSampler.sampleMove(ev);
        const livePressures = pressureSampler.getLivePressures();
        if (drawTool === 'pen' && livePressures) {
          setLiveCursorPressure(sampledP);
        }
        setActiveStroke({
          ...strokeBase,
          points,
          ...(livePressures ? { pressures: livePressures } : {}),
        });
      };

      const onUp = () => {
        unsubscribeLivePressure();
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setActiveStroke(null);
        setLiveCursorPressure(null);
        if (points.length >= 1) {
          const finalPressures = pressureSampler.finalize(points.length);
          const finalStroke: CanvasStroke = {
            ...strokeBase,
            points,
            ...(finalPressures ? { pressures: finalPressures } : {}),
          };
          commitStrokes((prev) => [...prev, finalStroke]);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [
      active,
      instanceId,
      clientToStoredPoint,
      settings,
      onUpdateSettings,
      commitStrokes,
    ]
  );

  const handlePointerMoveHover = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!active) return;
      const pt = clientToStoredPoint(e.clientX, e.clientY);
      setCursorPos({ x: pt.lx, y: pt.ly });
    },
    [active, clientToStoredPoint]
  );

  const canUndo = historyVersion >= 0 && historyRef.current.past.length > 0;
  const canRedo = historyVersion >= 0 && historyRef.current.future.length > 0;

  const shouldRenderStrokes = settings.visible && (strokes.length > 0 || activeStroke !== null);
  const baseCursorRadius =
    settings.tool === 'eraser'
      ? 14
      : Math.max(
          3,
          (settings.tool === 'highlighter'
            ? settings.highlighterWidth
            : settings.penWidth) / 2
        );
  const cursorRadius =
    settings.tool === 'pen' && liveCursorPressure !== null
      ? Math.max(2, baseCursorRadius * (0.55 + 1.15 * liveCursorPressure))
      : baseCursorRadius;

  return (
    <>
      {/* Sticky Floating Ink Toolbar (stays visible while scrolling long notes/bases) */}
      {active && (
        <div
          data-ink-overlay="true"
          className={`sticky ${toolbarTopClass} left-0 right-0 z-40 h-0 flex justify-center pointer-events-none px-4`}
        >
          <div
            className="pointer-events-auto"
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
        </div>
      )}

      {/* Full-Document SVG Ink Overlay */}
      {(active || shouldRenderStrokes) && (
        <svg
          data-ink-overlay="true"
          width={surfaceSize.width}
          height={surfaceSize.height}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMoveHover}
          onPointerLeave={() => setCursorPos(null)}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: surfaceSize.width,
            height: surfaceSize.height,
            pointerEvents: active ? 'auto' : 'none',
            touchAction: active ? 'none' : 'auto',
            cursor: active ? 'none' : 'default',
            zIndex: active ? 30 : 15,
            overflow: 'visible',
          }}
        >
          {settings.visible && (
            <g transform={`translate(${originOffset.x}, ${originOffset.y})`}>
              {/* Render highlighters underneath pen strokes for clean ink legibility */}
              {strokes
                .filter((st) => st.tool === 'highlighter')
                .map((st) => (
                  <InkStrokePath
                    key={st.id}
                    stroke={st}
                    dimmed={erasingIds.has(st.id)}
                  />
                ))}
              {strokes
                .filter((st) => st.tool !== 'highlighter')
                .map((st) => (
                  <InkStrokePath
                    key={st.id}
                    stroke={st}
                    dimmed={erasingIds.has(st.id)}
                  />
                ))}
              {activeStroke && <InkStrokePath stroke={activeStroke} />}
            </g>
          )}

          {/* Crisp Live Brush / Eraser Cursor Footprint */}
          {active && cursorPos && (
            <g pointerEvents="none">
              <circle
                cx={cursorPos.x}
                cy={cursorPos.y}
                r={cursorRadius}
                fill={
                  settings.tool === 'eraser'
                    ? 'rgba(239, 68, 68, 0.12)'
                    : resolveStrokeColor(
                        settings.colorCode,
                        settings.tool === 'highlighter' ? 'highlighter' : 'pen'
                      )
                }
                fillOpacity={settings.tool === 'eraser' ? 1 : 0.25}
                stroke={
                  settings.tool === 'eraser'
                    ? 'var(--crimson)'
                    : resolveStrokeColor(
                        settings.colorCode,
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

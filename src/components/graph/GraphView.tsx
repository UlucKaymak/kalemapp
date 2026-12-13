import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { NoteSummary, ThemeMode } from '@shared/types';
import { AppIcon } from '@/components/common/AppIcon';
import {
  Crosshair,
  ExternalLink,
  Hash,
  Search,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';

interface GraphViewProps {
  notes: NoteSummary[];
  activeNoteId: string | null;
  initialLocalMode?: boolean;
  theme: ThemeMode;
  onOpenNote: (noteId: string) => void;
  onSelectTagFilter: (tag: string) => void;
}

interface SimNode {
  id: string;
  label: string;
  kind: 'note' | 'tag' | 'unresolved';
  note?: NoteSummary;
  x: number;
  y: number;
  vx: number;
  vy: number;
  degree: number;
}

interface SimEdge {
  source: string;
  target: string;
  kind: 'wikilink' | 'tag';
}

export const GraphView: React.FC<GraphViewProps> = ({
  notes,
  activeNoteId,
  initialLocalMode = false,
  theme,
  onOpenNote,
  onSelectTagFilter,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [localOnly, setLocalOnly] = useState(initialLocalMode);
  const [showTags, setShowTags] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(activeNoteId);

  const simNodesRef = useRef<SimNode[]>([]);
  const simEdgesRef = useRef<SimEdge[]>([]);
  const cameraRef = useRef({ x: 0, y: 0, zoom: 1 });
  const hoveredIdRef = useRef<string | null>(null);
  const draggingNodeRef = useRef<SimNode | null>(null);
  const isPanningRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0 });
  const dragMovedRef = useRef(false);

  // Sync initialLocalMode prop changes
  useEffect(() => {
    setLocalOnly(initialLocalMode);
  }, [initialLocalMode]);

  // Build graph model from vault notes
  const { graphNodes, graphEdges } = useMemo(() => {
    const noteByKey = new Map<string, NoteSummary>();
    for (const n of notes) {
      noteByKey.set(n.name.toLowerCase(), n);
      noteByKey.set(n.title.toLowerCase(), n);
      noteByKey.set(n.id.replace(/\.md$/i, '').toLowerCase(), n);
    }

    const nodeMap = new Map<string, SimNode>();
    const edges: SimEdge[] = [];
    const edgeKeys = new Set<string>();

    const addEdge = (a: string, b: string, kind: 'wikilink' | 'tag') => {
      if (a === b) return;
      const key = a < b ? `${a}|${b}|${kind}` : `${b}|${a}|${kind}`;
      if (edgeKeys.has(key)) return;
      edgeKeys.add(key);
      edges.push({ source: a, target: b, kind });
    };

    notes.forEach((n, idx) => {
      const angle = (idx / Math.max(notes.length, 1)) * Math.PI * 2;
      const radius = 140 + (idx % 3) * 55;
      nodeMap.set(n.id, {
        id: n.id,
        label: n.title,
        kind: 'note',
        note: n,
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
        degree: 0,
      });
    });

    for (const n of notes) {
      for (const link of n.outgoingLinks) {
        const resolved = noteByKey.get(link.toLowerCase());
        if (resolved) {
          addEdge(n.id, resolved.id, 'wikilink');
        } else {
          const ghostId = `unresolved:${link.toLowerCase()}`;
          if (!nodeMap.has(ghostId)) {
            nodeMap.set(ghostId, {
              id: ghostId,
              label: link,
              kind: 'unresolved',
              x: (Math.random() - 0.5) * 300,
              y: (Math.random() - 0.5) * 300,
              vx: 0,
              vy: 0,
              degree: 0,
            });
          }
          addEdge(n.id, ghostId, 'wikilink');
        }
      }

      if (showTags) {
        for (const tag of n.tags) {
          const tagId = `tag:${tag}`;
          if (!nodeMap.has(tagId)) {
            nodeMap.set(tagId, {
              id: tagId,
              label: `#${tag}`,
              kind: 'tag',
              x: (Math.random() - 0.5) * 360,
              y: (Math.random() - 0.5) * 360,
              vx: 0,
              vy: 0,
              degree: 0,
            });
          }
          addEdge(n.id, tagId, 'tag');
        }
      }
    }

    // Filter to 1-hop neighborhood if localOnly and activeNoteId is set
    let finalNodes = Array.from(nodeMap.values());
    let finalEdges = edges;

    if (localOnly && activeNoteId && nodeMap.has(activeNoteId)) {
      const keep = new Set<string>([activeNoteId]);
      for (const e of edges) {
        if (e.source === activeNoteId) keep.add(e.target);
        if (e.target === activeNoteId) keep.add(e.source);
      }
      finalNodes = finalNodes.filter((n) => keep.has(n.id));
      finalEdges = edges.filter((e) => keep.has(e.source) && keep.has(e.target));
    }

    const degreeCount = new Map<string, number>();
    for (const e of finalEdges) {
      degreeCount.set(e.source, (degreeCount.get(e.source) || 0) + 1);
      degreeCount.set(e.target, (degreeCount.get(e.target) || 0) + 1);
    }
    for (const n of finalNodes) {
      n.degree = degreeCount.get(n.id) || 0;
    }

    return { graphNodes: finalNodes, graphEdges: finalEdges };
  }, [notes, showTags, localOnly, activeNoteId]);

  useEffect(() => {
    // Preserve previous positions when toggling options
    const prevPos = new Map(simNodesRef.current.map((n) => [n.id, { x: n.x, y: n.y }]));
    simNodesRef.current = graphNodes.map((n) => {
      const prev = prevPos.get(n.id);
      return prev ? { ...n, x: prev.x, y: prev.y } : { ...n };
    });
    simEdgesRef.current = graphEdges;
  }, [graphNodes, graphEdges]);

  // Physics + 60fps Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const isDark = theme === 'dark';
    const colors = {
      note: isDark ? '#E5E5E5' : '#1A1A1A',
      noteActive: isDark ? '#FFFFFF' : '#000000',
      tag: isDark ? '#8C8C8C' : '#666666',
      unresolved: isDark ? '#525252' : '#A3A3A3',
      edgeLink: isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(0, 0, 0, 0.2)',
      edgeTag: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.12)',
      edgeHighlight: isDark ? '#FFFFFF' : '#000000',
      label: isDark ? '#EAEAEA' : '#1A1A1A',
      labelMuted: isDark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(0, 0, 0, 0.28)',
      bgGrid: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.05)',
    };

    const q = searchQuery.trim().toLowerCase();

    const stepAndDraw = () => {
      const simNodes = simNodesRef.current;
      const simEdges = simEdgesRef.current;
      const nodeById = new Map(simNodes.map((n) => [n.id, n]));

      // Force simulation step
      const repulsion = 3400;
      const springLen = 115;
      const springK = 0.014;
      const gravity = 0.008;
      const damping = 0.84;

      for (let i = 0; i < simNodes.length; i++) {
        const a = simNodes[i];
        if (draggingNodeRef.current?.id === a.id) continue;

        // Center gravity
        a.vx += -a.x * gravity;
        a.vy += -a.y * gravity;

        for (let j = i + 1; j < simNodes.length; j++) {
          const b = simNodes[j];
          let dx = a.x - b.x;
          let dy = a.y - b.y;
          let distSq = dx * dx + dy * dy;
          if (distSq < 1) {
            dx = (Math.random() - 0.5) * 2;
            dy = (Math.random() - 0.5) * 2;
            distSq = 4;
          }
          const dist = Math.sqrt(distSq);
          const force = Math.min(repulsion / distSq, 14);
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          if (draggingNodeRef.current?.id !== a.id) {
            a.vx += fx;
            a.vy += fy;
          }
          if (draggingNodeRef.current?.id !== b.id) {
            b.vx -= fx;
            b.vy -= fy;
          }
        }
      }

      for (const edge of simEdges) {
        const a = nodeById.get(edge.source);
        const b = nodeById.get(edge.target);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const targetLen = edge.kind === 'tag' ? springLen * 1.15 : springLen;
        const disp = dist - targetLen;
        const force = disp * springK;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        if (draggingNodeRef.current?.id !== a.id) {
          a.vx += fx;
          a.vy += fy;
        }
        if (draggingNodeRef.current?.id !== b.id) {
          b.vx -= fx;
          b.vy -= fy;
        }
      }

      for (const n of simNodes) {
        if (draggingNodeRef.current?.id === n.id) {
          n.vx = 0;
          n.vy = 0;
          continue;
        }
        n.vx *= damping;
        n.vy *= damping;
        n.x += n.vx;
        n.y += n.vy;
      }

      // Draw frame
      const rect = container.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const cam = cameraRef.current;

      ctx.clearRect(0, 0, w, h);

      // Subtle dot grid background
      const gridSpacing = 36 * cam.zoom;
      if (gridSpacing >= 12) {
        ctx.fillStyle = colors.bgGrid;
        const offsetX = ((w / 2 + cam.x * cam.zoom) % gridSpacing + gridSpacing) % gridSpacing;
        const offsetY = ((h / 2 + cam.y * cam.zoom) % gridSpacing + gridSpacing) % gridSpacing;
        for (let gx = offsetX; gx < w; gx += gridSpacing) {
          for (let gy = offsetY; gy < h; gy += gridSpacing) {
            ctx.beginPath();
            ctx.arc(gx, gy, 1.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      const focusId = hoveredIdRef.current || selectedNodeId;
      const connectedToFocus = new Set<string>();
      if (focusId) {
        connectedToFocus.add(focusId);
        for (const e of simEdges) {
          if (e.source === focusId) connectedToFocus.add(e.target);
          if (e.target === focusId) connectedToFocus.add(e.source);
        }
      }

      ctx.save();
      ctx.translate(w / 2 + cam.x * cam.zoom, h / 2 + cam.y * cam.zoom);
      ctx.scale(cam.zoom, cam.zoom);

      // Draw edges
      for (const e of simEdges) {
        const a = nodeById.get(e.source);
        const b = nodeById.get(e.target);
        if (!a || !b) continue;

        const isHighlighted =
          focusId && (e.source === focusId || e.target === focusId);

        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineWidth = isHighlighted ? 2 / cam.zoom : 1.1 / cam.zoom;
        ctx.strokeStyle = isHighlighted
          ? colors.edgeHighlight
          : focusId
            ? isDark
              ? 'rgba(255,255,255,0.06)'
              : 'rgba(50,30,15,0.06)'
            : e.kind === 'tag'
              ? colors.edgeTag
              : colors.edgeLink;
        ctx.stroke();
      }

      // Draw nodes
      for (const n of simNodes) {
        const radius =
          n.kind === 'tag'
            ? 5.5 + Math.min(n.degree, 6) * 0.7
            : n.kind === 'unresolved'
              ? 5.5
              : 7.5 + Math.min(n.degree, 10) * 1.15;

        const matchesSearch = !q || n.label.toLowerCase().includes(q);
        const isDimmed =
          (focusId && !connectedToFocus.has(n.id)) || (q && !matchesSearch);
        const isFocus = n.id === focusId || n.id === activeNoteId;

        ctx.save();
        ctx.globalAlpha = isDimmed ? 0.2 : 1;

        // Soft terracotta halo for active / hovered / search match
        if (isFocus || (q && matchesSearch)) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, radius + 6, 0, Math.PI * 2);
          ctx.fillStyle = isDark
            ? 'rgba(255, 255, 255, 0.14)'
            : 'rgba(0, 0, 0, 0.12)';
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
        ctx.fillStyle =
          n.kind === 'tag'
            ? colors.tag
            : n.kind === 'unresolved'
              ? colors.unresolved
              : n.id === activeNoteId
                ? colors.noteActive
                : colors.note;
        ctx.fill();

        if (n.id === selectedNodeId) {
          ctx.lineWidth = 2.2 / cam.zoom;
          ctx.strokeStyle = isDark ? '#FFF7EE' : '#241C17';
          ctx.stroke();
        }

        // Label
        if (cam.zoom > 0.55 || isFocus || (q && matchesSearch)) {
          ctx.font = `${isFocus ? 600 : 500} ${12 / Math.max(cam.zoom, 0.7)}px "Plus Jakarta Sans", Inter, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = isDimmed ? colors.labelMuted : colors.label;
          ctx.fillText(n.label, n.x, n.y + radius + 5);
        }

        ctx.restore();
      }

      ctx.restore();
      animId = requestAnimationFrame(stepAndDraw);
    };

    animId = requestAnimationFrame(stepAndDraw);
    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
    };
  }, [theme, searchQuery, selectedNodeId, activeNoteId]);

  // Coordinate helpers
  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const cam = cameraRef.current;
    return {
      x: (sx - rect.width / 2) / cam.zoom - cam.x,
      y: (sy - rect.height / 2) / cam.zoom - cam.y,
    };
  };

  const findNodeAt = (wx: number, wy: number): SimNode | null => {
    const nodesList = simNodesRef.current;
    for (let i = nodesList.length - 1; i >= 0; i--) {
      const n = nodesList[i];
      const hitRadius = 15 / cameraRef.current.zoom + Math.min(n.degree, 8);
      const dx = n.x - wx;
      const dy = n.y - wy;
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        return n;
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const world = screenToWorld(e.clientX, e.clientY);
    const hit = findNodeAt(world.x, world.y);
    dragMovedRef.current = false;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };

    if (hit) {
      draggingNodeRef.current = hit;
    } else {
      isPanningRef.current = true;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const dx = e.clientX - lastPointerRef.current.x;
    const dy = e.clientY - lastPointerRef.current.y;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dragMovedRef.current = true;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };

    if (draggingNodeRef.current) {
      const world = screenToWorld(e.clientX, e.clientY);
      draggingNodeRef.current.x = world.x;
      draggingNodeRef.current.y = world.y;
      return;
    }

    if (isPanningRef.current) {
      cameraRef.current.x += dx / cameraRef.current.zoom;
      cameraRef.current.y += dy / cameraRef.current.zoom;
      return;
    }

    const world = screenToWorld(e.clientX, e.clientY);
    const hit = findNodeAt(world.x, world.y);
    hoveredIdRef.current = hit?.id ?? null;
    if (canvasRef.current) {
      canvasRef.current.style.cursor = hit ? 'pointer' : 'grab';
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const hit = draggingNodeRef.current;
    draggingNodeRef.current = null;
    isPanningRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (!dragMovedRef.current) {
      if (hit) {
        setSelectedNodeId(hit.id);
      } else {
        setSelectedNodeId(null);
      }
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const world = screenToWorld(e.clientX, e.clientY);
    const hit = findNodeAt(world.x, world.y);
    if (!hit) return;
    if (hit.kind === 'note' && hit.note) {
      onOpenNote(hit.note.id);
    } else if (hit.kind === 'tag') {
      onSelectTagFilter(hit.label.replace(/^#/, ''));
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    cameraRef.current.zoom = Math.min(Math.max(cameraRef.current.zoom * factor, 0.35), 2.8);
  };

  const selectedNode = useMemo(
    () => graphNodes.find((n) => n.id === selectedNodeId) || null,
    [graphNodes, selectedNodeId]
  );

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--bg-canvas)] relative">
      {/* Graph Header Controls */}
      <div className="flex items-center justify-between flex-wrap gap-3 px-5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 z-10 shrink-0">
        <div className="flex items-center gap-2.5">
          <h2 className="font-serif-display text-2xl leading-none text-[var(--text-primary)]">
            Bilgi Ağı (Graph View)
          </h2>
          <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
            {graphNodes.length} düğüm · {graphEdges.length} bağ
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search
              size={13}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Düğüm vurgula..."
              className="pl-8 pr-3 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] w-44"
            />
          </div>

          <button
            type="button"
            onClick={() => setLocalOnly((v) => !v)}
            disabled={!activeNoteId}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition cursor-pointer disabled:opacity-40 ${
              localOnly
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-transparent'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--accent)]'
            }`}
          >
            <Crosshair size={12} />
            {localOnly ? 'Yerel Ağ' : 'Tüm Vault'}
          </button>

          <button
            type="button"
            onClick={() => setShowTags((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs border transition cursor-pointer ${
              showTags
                ? 'bg-[var(--sage-soft)] text-[var(--sage)] border-[var(--sage)]/40'
                : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)]'
            }`}
          >
            <Hash size={12} />
            Etiketler
          </button>

          <div className="flex items-center gap-0.5 bg-[var(--bg-sidebar)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                cameraRef.current.zoom = Math.min(cameraRef.current.zoom * 1.2, 2.8);
              }}
              className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
              title="Yakınlaştır"
            >
              <ZoomIn size={13} />
            </button>
            <button
              type="button"
              onClick={() => {
                cameraRef.current.zoom = Math.max(cameraRef.current.zoom * 0.82, 0.35);
              }}
              className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
              title="Uzaklaştır"
            >
              <ZoomOut size={13} />
            </button>
            <button
              type="button"
              onClick={() => {
                cameraRef.current = { x: 0, y: 0, zoom: 1 };
              }}
              className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
              title="Merkezle"
            >
              <RotateCcw size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Canvas */}
      <div ref={containerRef} className="flex-1 relative overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onDoubleClick={handleDoubleClick}
          onWheel={handleWheel}
          className="block w-full h-full touch-none"
        />

        {/* Legend Pill */}
        <div className="absolute bottom-4 left-4 flex items-center gap-3 px-3 py-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/90 backdrop-blur-sm text-[11px] text-[var(--text-secondary)]">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]" />
            Not
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--sage)]" />
            Etiket
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--text-muted)]" />
            Bekleyen Bağlantı
          </span>
          <span className="text-[var(--text-muted)] hidden sm:inline">
            · Açmak için çift tıkla
          </span>
        </div>

        {/* Selected Node Floating Card */}
        {selectedNode && (
          <div
            className="absolute top-4 right-4 w-72 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/95 backdrop-blur-md p-4"
            style={{ boxShadow: 'var(--shadow-md)' }}
          >
            <div className="flex items-start justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="leading-none flex items-center text-[var(--text-secondary)]">
                  <AppIcon
                    icon={selectedNode.note?.icon}
                    fallback={selectedNode.kind === 'tag' ? 'tag' : 'file-text'}
                    size={16}
                  />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                    {selectedNode.label}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {selectedNode.kind === 'note'
                      ? `${selectedNode.note?.folder || 'Kök Vault'} · ${selectedNode.degree} bağ`
                      : selectedNode.kind === 'tag'
                        ? `Etiket · ${selectedNode.degree} not`
                        : 'Henüz oluşturulmamış not'}
                  </div>
                </div>
              </div>
            </div>

            {selectedNode.note?.excerpt && (
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed mb-3 line-clamp-3">
                {selectedNode.note.excerpt}
              </p>
            )}

            {selectedNode.kind === 'note' && selectedNode.note && (
              <button
                type="button"
                onClick={() => onOpenNote(selectedNode.note!.id)}
                className="w-full py-1.5 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <ExternalLink size={12} />
                Notu Aç
              </button>
            )}

            {selectedNode.kind === 'tag' && (
              <button
                type="button"
                onClick={() => onSelectTagFilter(selectedNode.label.replace(/^#/, ''))}
                className="w-full py-1.5 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Hash size={12} />
                Bu Etiketle Filtrele
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

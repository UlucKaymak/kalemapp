import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import type { NoteSummary, ThemeMode } from '@shared/types';
import { getNoteMatchKeys, normalizeNoteMatchKey } from '@shared/frontmatter';
import { AppIcon } from '@/components/common/AppIcon';
import { InkLayer } from '@/components/common/InkLayer';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import {
  ArrowUpRight,
  Crosshair,
  ExternalLink,
  Hash,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';

interface GraphViewProps {
  notes: NoteSummary[];
  activeNoteId: string | null;
  initialLocalMode?: boolean;
  theme: ThemeMode;
  inkActive?: boolean;
  onSetInkActive?: (active: boolean) => void;
  onOpenNote: (noteId: string) => void;
  onSelectTagFilter: (tag: string) => void;
}

interface SimNode extends SimulationNodeDatum {
  id: string;
  label: string;
  kind: 'note' | 'tag' | 'unresolved';
  note?: NoteSummary;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx?: number | null;
  fy?: number | null;
  degree: number;
}

interface SimEdge {
  source: string;
  target: string;
  kind: 'wikilink' | 'tag';
}

interface D3SimLink extends SimulationLinkDatum<SimNode> {
  source: string | SimNode;
  target: string | SimNode;
  kind: 'wikilink' | 'tag';
}

interface GraphPalette {
  bg: string;
  accent: string;
  accentSoft: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  borderStrong: string;
  tagColor: string;
  isDark: boolean;
}

function readGraphPalette(fallbackTheme: ThemeMode): GraphPalette {
  const root = document.documentElement;
  const cs = getComputedStyle(root);
  const get = (v: string, fb: string) => cs.getPropertyValue(v).trim() || fb;
  const isDark =
    (root.getAttribute('data-theme') || fallbackTheme) === 'dark';

  return {
    bg: get('--vsc-editor-bg', isDark ? '#141414' : '#ffffff'),
    accent: get('--accent', isDark ? '#f0f0f0' : '#141414'),
    accentSoft: get(
      '--accent-soft',
      isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)'
    ),
    textPrimary: get('--text-primary', isDark ? '#e6e6e6' : '#1a1a1a'),
    textSecondary: get('--text-secondary', isDark ? '#a0a0a0' : '#555555'),
    textMuted: get('--text-muted', isDark ? '#666666' : '#8a8a8a'),
    borderStrong: get(
      '--vsc-border-strong',
      isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.16)'
    ),
    tagColor: get('--sage', isDark ? '#70c492' : '#2d7a4f'),
    isDark,
  };
}

export const GraphView: React.FC<GraphViewProps> = ({
  notes,
  activeNoteId,
  initialLocalMode = false,
  theme,
  inkActive = false,
  onSetInkActive,
  onOpenNote,
  onSelectTagFilter,
}) => {
  const { inkSettings, updateInkSettings, reportInkStrokeCount } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Filters & Display controls (Obsidian-style)
  const [localOnly, setLocalOnly] = useState(initialLocalMode);
  const [showTags, setShowTags] = useState(false);
  const [showUnresolved, setShowUnresolved] = useState(true);
  const [showOrphans, setShowOrphans] = useState(true);
  const [showArrows, setShowArrows] = useState(false);
  const [nodeScale, setNodeScale] = useState(1);
  const [labelFadeZoom, setLabelFadeZoom] = useState(0.65);

  // Force simulation controls
  const [repulsion, setRepulsion] = useState(3200);
  const [linkDistance, setLinkDistance] = useState(110);
  const [centerGravity, setCenterGravity] = useState(0.01);

  // UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [zoomPercent, setZoomPercent] = useState(100);

  const simNodesRef = useRef<SimNode[]>([]);
  const simEdgesRef = useRef<SimEdge[]>([]);
  const simulationRef = useRef<Simulation<SimNode, D3SimLink> | null>(null);
  const cameraRef = useRef({ x: 0, y: 0, zoom: 1 });
  const hoveredIdRef = useRef<string | null>(null);
  const draggingNodeRef = useRef<SimNode | null>(null);
  const isPanningRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0 });
  const dragMovedRef = useRef(false);
  const paletteRef = useRef<GraphPalette>(readGraphPalette(theme));

  // Keep live theme/accent palette synced whenever CSS vars or theme attributes change
  useEffect(() => {
    const syncPalette = () => {
      paletteRef.current = readGraphPalette(theme);
    };
    syncPalette();
    const obs = new MutationObserver(syncPalette);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-theme', 'data-theme-style'],
    });
    return () => obs.disconnect();
  }, [theme]);

  useEffect(() => {
    setLocalOnly(initialLocalMode);
  }, [initialLocalMode]);

  // Build graph nodes & edges from vault notes
  const { graphNodes, graphEdges, adjacency } = useMemo(() => {
    const noteByKey = new Map<string, NoteSummary>();
    for (const n of notes) {
      for (const key of getNoteMatchKeys(n)) {
        noteByKey.set(key, n);
      }
    }

    const nodeMap = new Map<string, SimNode>();
    const edges: SimEdge[] = [];
    const edgeKeys = new Set<string>();

    const addEdge = (a: string, b: string, kind: 'wikilink' | 'tag') => {
      if (a === b) return;
      const key = `${a}->${b}|${kind}`;
      if (edgeKeys.has(key)) return;
      edgeKeys.add(key);
      edges.push({ source: a, target: b, kind });
    };

    notes.forEach((n, idx) => {
      const goldenAngle = idx * 2.399963229728653;
      const radius = 38 * Math.sqrt(idx + 1);
      nodeMap.set(n.id, {
        id: n.id,
        label: n.title,
        kind: 'note',
        note: n,
        x: Math.cos(goldenAngle) * radius,
        y: Math.sin(goldenAngle) * radius,
        vx: 0,
        vy: 0,
        degree: 0,
      });
    });

    for (const n of notes) {
      for (const link of n.outgoingLinks) {
        const linkKey = normalizeNoteMatchKey(link);
        const resolved = noteByKey.get(linkKey);
        if (resolved) {
          addEdge(n.id, resolved.id, 'wikilink');
        } else if (showUnresolved) {
          const ghostId = `unresolved:${linkKey}`;
          if (!nodeMap.has(ghostId)) {
            const parent = nodeMap.get(n.id);
            nodeMap.set(ghostId, {
              id: ghostId,
              label: link,
              kind: 'unresolved',
              x: (parent?.x ?? 0) + (Math.random() - 0.5) * 80,
              y: (parent?.y ?? 0) + (Math.random() - 0.5) * 80,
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
            const parent = nodeMap.get(n.id);
            nodeMap.set(tagId, {
              id: tagId,
              label: `#${tag}`,
              kind: 'tag',
              x: (parent?.x ?? 0) + (Math.random() - 0.5) * 90,
              y: (parent?.y ?? 0) + (Math.random() - 0.5) * 90,
              vx: 0,
              vy: 0,
              degree: 0,
            });
          }
          addEdge(n.id, tagId, 'tag');
        }
      }
    }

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
    const adj = new Map<string, Set<string>>();
    for (const e of finalEdges) {
      degreeCount.set(e.source, (degreeCount.get(e.source) || 0) + 1);
      degreeCount.set(e.target, (degreeCount.get(e.target) || 0) + 1);
      if (!adj.has(e.source)) adj.set(e.source, new Set());
      if (!adj.has(e.target)) adj.set(e.target, new Set());
      adj.get(e.source)!.add(e.target);
      adj.get(e.target)!.add(e.source);
    }

    for (const n of finalNodes) {
      n.degree = degreeCount.get(n.id) || 0;
    }

    if (!showOrphans) {
      const keepNonOrphans = new Set(
        finalNodes
          .filter((n) => n.degree > 0 || n.id === activeNoteId)
          .map((n) => n.id)
      );
      finalNodes = finalNodes.filter((n) => keepNonOrphans.has(n.id));
      finalEdges = finalEdges.filter(
        (e) => keepNonOrphans.has(e.source) && keepNonOrphans.has(e.target)
      );
    }

    return { graphNodes: finalNodes, graphEdges: finalEdges, adjacency: adj };
  }, [notes, showTags, showUnresolved, showOrphans, localOnly, activeNoteId]);

  useEffect(() => {
    const prevPos = new Map(simNodesRef.current.map((n) => [n.id, { x: n.x, y: n.y }]));
    const nextNodes: SimNode[] = graphNodes.map((n) => {
      const prev = prevPos.get(n.id);
      return prev ? { ...n, x: prev.x, y: prev.y } : { ...n };
    });
    simNodesRef.current = nextNodes;
    simEdgesRef.current = graphEdges;

    const d3Links: D3SimLink[] = graphEdges.map((e) => ({
      source: e.source,
      target: e.target,
      kind: e.kind,
    }));

    const sim = forceSimulation<SimNode, D3SimLink>(nextNodes)
      .stop()
      .velocityDecay(0.32)
      .alphaDecay(0.025)
      .force(
        'charge',
        forceManyBody<SimNode>()
          .strength(-repulsion * 0.085)
          .theta(0.9)
          .distanceMax(650)
      )
      .force(
        'link',
        forceLink<SimNode, D3SimLink>(d3Links)
          .id((d) => d.id)
          .distance((l) => (l.kind === 'tag' ? linkDistance * 1.15 : linkDistance))
          .strength(0.45)
      )
      .force('x', forceX<SimNode>(0).strength(Math.min(0.35, centerGravity * 6)))
      .force('y', forceY<SimNode>(0).strength(Math.min(0.35, centerGravity * 6)))
      .force(
        'collide',
        forceCollide<SimNode>().radius((n) => (10 + Math.min(n.degree, 10) * 1.2) * nodeScale)
      );

    sim.alpha(0.85);
    simulationRef.current = sim;
  }, [graphNodes, graphEdges, repulsion, linkDistance, centerGravity, nodeScale]);

  // Fit all nodes cleanly into viewport
  const fitToView = useCallback(() => {
    const container = containerRef.current;
    const simNodes = simNodesRef.current;
    if (!container || simNodes.length === 0) {
      cameraRef.current = { x: 0, y: 0, zoom: 1 };
      setZoomPercent(100);
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of simNodes) {
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }
    const rect = container.getBoundingClientRect();
    const spanX = Math.max(120, maxX - minX + 120);
    const spanY = Math.max(120, maxY - minY + 120);
    const targetZoom = Math.min(
      1.6,
      Math.max(0.35, Math.min(rect.width / spanX, rect.height / spanY) * 0.86)
    );
    cameraRef.current = {
      x: -(minX + maxX) / 2,
      y: -(minY + maxY) / 2,
      zoom: targetZoom,
    };
    setZoomPercent(Math.round(targetZoom * 100));
  }, []);

  const resetForcesAndDisplay = () => {
    setShowTags(false);
    setShowUnresolved(true);
    setShowOrphans(true);
    setShowArrows(false);
    setNodeScale(1);
    setLabelFadeZoom(0.65);
    setRepulsion(3200);
    setLinkDistance(110);
    setCenterGravity(0.01);
  };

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

    const q = searchQuery.trim().toLowerCase();

    const stepAndDraw = () => {
      const pal = paletteRef.current;
      const simNodes = simNodesRef.current;
      const simEdges = simEdgesRef.current;
      const sim = simulationRef.current;

      // Advance Barnes-Hut O(N log N) d3-force physics only while active or dragging
      if (sim && (sim.alpha() > sim.alphaMin() || draggingNodeRef.current)) {
        if (draggingNodeRef.current && sim.alpha() < 0.25) {
          sim.alpha(0.25);
        }
        sim.tick();
      }

      const nodeById = new Map(simNodes.map((n) => [n.id, n]));

      const rect = container.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const cam = cameraRef.current;

      ctx.clearRect(0, 0, w, h);

      // Subtle architectural dot grid synced with active theme
      const gridSpacing = 32 * cam.zoom;
      if (gridSpacing >= 14) {
        ctx.fillStyle = pal.isDark
          ? 'rgba(255, 255, 255, 0.035)'
          : 'rgba(0, 0, 0, 0.045)';
        const offsetX =
          (((w / 2 + cam.x * cam.zoom) % gridSpacing) + gridSpacing) % gridSpacing;
        const offsetY =
          (((h / 2 + cam.y * cam.zoom) % gridSpacing) + gridSpacing) % gridSpacing;
        for (let gx = offsetX; gx < w; gx += gridSpacing) {
          for (let gy = offsetY; gy < h; gy += gridSpacing) {
            ctx.fillRect(gx - 0.6, gy - 0.6, 1.2, 1.2);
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

      const getNodeRadius = (n: SimNode) => {
        const base =
          n.kind === 'tag'
            ? 4.2 + Math.min(n.degree, 8) * 0.55
            : n.kind === 'unresolved'
              ? 4.2
              : 5.2 + Math.min(n.degree, 12) * 0.95;
        return base * nodeScale;
      };

      ctx.save();
      ctx.translate(w / 2 + cam.x * cam.zoom, h / 2 + cam.y * cam.zoom);
      ctx.scale(cam.zoom, cam.zoom);

      // Draw edges
      for (const e of simEdges) {
        const a = nodeById.get(e.source);
        const b = nodeById.get(e.target);
        if (!a || !b) continue;

        const isHighlighted =
          Boolean(focusId) && (e.source === focusId || e.target === focusId);

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineWidth = isHighlighted ? 1.6 / cam.zoom : 0.95 / cam.zoom;

        if (isHighlighted) {
          ctx.strokeStyle = pal.accent;
          ctx.globalAlpha = 0.85;
        } else if (focusId) {
          ctx.strokeStyle = pal.textMuted;
          ctx.globalAlpha = 0.1;
        } else if (e.kind === 'tag') {
          ctx.strokeStyle = pal.tagColor;
          ctx.globalAlpha = 0.22;
        } else {
          ctx.strokeStyle = pal.textMuted;
          ctx.globalAlpha = pal.isDark ? 0.28 : 0.24;
        }
        ctx.stroke();

        // Optional Obsidian-style directional arrowheads
        if (showArrows && e.kind === 'wikilink' && (!focusId || isHighlighted)) {
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const targetR = getNodeRadius(b) + 3;
          if (dist > targetR + 8) {
            const angle = Math.atan2(dy, dx);
            const tipX = b.x - Math.cos(angle) * targetR;
            const tipY = b.y - Math.sin(angle) * targetR;
            const headLen = 5.5 / Math.max(cam.zoom, 0.75);
            ctx.beginPath();
            ctx.moveTo(tipX, tipY);
            ctx.lineTo(
              tipX - headLen * Math.cos(angle - Math.PI / 6),
              tipY - headLen * Math.sin(angle - Math.PI / 6)
            );
            ctx.lineTo(
              tipX - headLen * Math.cos(angle + Math.PI / 6),
              tipY - headLen * Math.sin(angle + Math.PI / 6)
            );
            ctx.closePath();
            ctx.fillStyle = isHighlighted ? pal.accent : pal.textMuted;
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Draw nodes
      for (const n of simNodes) {
        const radius = getNodeRadius(n);
        const matchesSearch = !q || n.label.toLowerCase().includes(q);
        const isDimmed =
          (Boolean(focusId) && !connectedToFocus.has(n.id)) ||
          (Boolean(q) && !matchesSearch);
        const isFocused = n.id === focusId;
        const isActive = n.id === activeNoteId;
        const isSearchHit = Boolean(q) && matchesSearch;

        ctx.save();
        ctx.globalAlpha = isDimmed ? 0.16 : 1;

        // Subtle focus/search halo using live --accent
        if (isFocused || isSearchHit || isActive) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, radius + (isFocused ? 5.5 : 4), 0, Math.PI * 2);
          ctx.fillStyle = pal.accentSoft;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);

        if (n.kind === 'unresolved') {
          ctx.fillStyle = pal.bg;
          ctx.fill();
          ctx.setLineDash([2.5 / cam.zoom, 2 / cam.zoom]);
          ctx.lineWidth = 1.35 / cam.zoom;
          ctx.strokeStyle = isFocused ? pal.accent : pal.textMuted;
          ctx.stroke();
        } else {
          ctx.fillStyle =
            isFocused || isActive || isSearchHit
              ? pal.accent
              : n.kind === 'tag'
                ? pal.tagColor
                : pal.textSecondary;
          ctx.fill();

          if (n.id === selectedNodeId) {
            ctx.lineWidth = 1.8 / cam.zoom;
            ctx.strokeStyle = pal.textPrimary;
            ctx.stroke();
          }
        }

        // Crisp zoom-faded Obsidian-style node label
        const showLabel =
          isFocused ||
          isActive ||
          isSearchHit ||
          cam.zoom >= labelFadeZoom;

        if (showLabel) {
          const labelAlpha =
            isFocused || isActive || isSearchHit
              ? 1
              : Math.min(1, (cam.zoom - labelFadeZoom + 0.25) / 0.35);
          const fontSize = 11.5 / Math.max(cam.zoom, 0.72);
          ctx.font = `${isFocused || isActive ? 600 : 400} ${fontSize}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.globalAlpha = isDimmed ? 0.12 : labelAlpha;
          ctx.fillStyle = isFocused || isActive ? pal.textPrimary : pal.textSecondary;
          ctx.fillText(n.label, n.x, n.y + radius + 4.5 / Math.max(cam.zoom, 0.75));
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
  }, [
    theme,
    searchQuery,
    selectedNodeId,
    activeNoteId,
    repulsion,
    linkDistance,
    centerGravity,
    nodeScale,
    labelFadeZoom,
    showArrows,
  ]);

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
      const hitRadius = (13 / cameraRef.current.zoom + Math.min(n.degree, 8)) * nodeScale;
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
      hit.fx = hit.x;
      hit.fy = hit.y;
      if (simulationRef.current) {
        simulationRef.current.alpha(Math.max(simulationRef.current.alpha(), 0.35));
      }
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
      draggingNodeRef.current.fx = world.x;
      draggingNodeRef.current.fy = world.y;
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
    if (hit) {
      hit.fx = null;
      hit.fy = null;
    }
    draggingNodeRef.current = null;
    isPanningRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (!dragMovedRef.current) {
      setSelectedNodeId(hit ? hit.id : null);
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

  // Smooth zoom-to-cursor
  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left - rect.width / 2;
    const sy = e.clientY - rect.top - rect.height / 2;

    const cam = cameraRef.current;
    const prevZoom = cam.zoom;
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    const nextZoom = Math.min(Math.max(prevZoom * factor, 0.25), 3);

    // Keep world point under cursor anchored
    cam.x += sx / nextZoom - sx / prevZoom;
    cam.y += sy / nextZoom - sy / prevZoom;
    cam.zoom = nextZoom;
    setZoomPercent(Math.round(nextZoom * 100));
  };

  const applyZoomStep = (factor: number) => {
    const next = Math.min(Math.max(cameraRef.current.zoom * factor, 0.25), 3);
    cameraRef.current.zoom = next;
    setZoomPercent(Math.round(next * 100));
  };

  const selectedNode = useMemo(
    () => graphNodes.find((n) => n.id === selectedNodeId) || null,
    [graphNodes, selectedNodeId]
  );

  const selectedNeighbors = useMemo(() => {
    if (!selectedNode) return [];
    const ids = adjacency.get(selectedNode.id);
    if (!ids) return [];
    const map = new Map(graphNodes.map((n) => [n.id, n]));
    return Array.from(ids)
      .map((id) => map.get(id))
      .filter((n): n is SimNode => Boolean(n))
      .slice(0, 8);
  }, [selectedNode, adjacency, graphNodes]);

  return (
    <div className="flex-1 flex flex-col h-full w-full overflow-hidden bg-[var(--vsc-editor-bg)] relative select-none">
      {/* Full-bleed Interactive Canvas */}
      <div ref={containerRef} className="flex-1 relative overflow-hidden">
        <InkLayer
          docKey={localOnly && activeNoteId ? `graph:local:${activeNoteId}` : 'graph:main'}
          active={inkActive}
          settings={inkSettings}
          onUpdateSettings={updateInkSettings}
          onDeactivate={() => onSetInkActive?.(false)}
          onAutoActivate={() => onSetInkActive?.(true)}
          coordOrigin="center"
          hostRef={containerRef}
          onStrokeCountChange={reportInkStrokeCount}
          toolbarTopClass="top-14"
        />

        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onDoubleClick={handleDoubleClick}
          onWheel={handleWheel}
          className="block w-full h-full touch-none"
        />

        {/* Top-Left Minimal Floating Toolbar (Search + Scope) + Stacked Live Stats Below */}
        <div className="absolute top-3.5 left-3.5 z-20 flex flex-col items-start gap-1.5 pointer-events-none">
          <div
            style={{ boxShadow: 'var(--shadow-sm)' }}
            className="pointer-events-auto flex items-center gap-1.5 p-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]"
          >
            <div className="relative flex items-center">
              <Search
                size={12}
                className="absolute left-2.5 text-[var(--text-muted)] pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isEn ? 'Search nodes...' : 'Düğüm ara...'}
                className="w-40 pl-7 pr-6 py-1 rounded-md bg-[var(--vsc-sidebar-bg)]/80 border border-transparent focus:border-[var(--accent)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1.5 p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                >
                  <X size={11} />
                </button>
              )}
            </div>

            <span className="w-px h-4 bg-[var(--vsc-border)]" />

            {/* Segmented Scope Toggle: Global vs Local */}
            <div className="flex items-center rounded-md bg-[var(--vsc-sidebar-bg)] p-0.5 border border-[var(--vsc-border)]">
              <button
                type="button"
                onClick={() => setLocalOnly(false)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition cursor-pointer outline-none ${
                  !localOnly
                    ? 'bg-[var(--vsc-elevated)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                {isEn ? 'All Vault' : 'Tüm Vault'}
              </button>
              <button
                type="button"
                disabled={!activeNoteId}
                onClick={() => setLocalOnly(true)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition cursor-pointer outline-none disabled:opacity-35 disabled:cursor-not-allowed ${
                  localOnly
                    ? 'bg-[var(--vsc-elevated)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
                title={
                  activeNoteId
                    ? isEn
                      ? '1st-degree neighbors of active note'
                      : 'Aktif notun 1. derece komşuları'
                    : isEn
                      ? 'Open a note first'
                      : 'Önce bir not açın'
                }
              >
                <Crosshair size={10} />
                <span>{isEn ? 'Local' : 'Yerel'}</span>
              </button>
            </div>
          </div>

          <div className="px-1 flex flex-col gap-0.5 text-[11px] font-mono-code leading-tight text-[var(--text-muted)]">
            <div>
              {graphNodes.length}{' '}
              {isEn ? (graphNodes.length === 1 ? 'node' : 'nodes') : 'düğüm'}
            </div>
            <div>
              {graphEdges.length}{' '}
              {isEn ? (graphEdges.length === 1 ? 'link' : 'links') : 'bağ'}
            </div>
          </div>
        </div>

        {/* Top-Right Obsidian-style Graph Settings Trigger & Collapsible Panel */}
        <div className="absolute top-3.5 right-3.5 z-20 flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            style={{ boxShadow: 'var(--shadow-sm)' }}
            className={`w-8 h-8 rounded-md border flex items-center justify-center transition cursor-pointer outline-none ${
              settingsOpen
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]/92 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
            }`}
            title={isEn ? 'Graph Settings' : 'Grafik Ayarları'}
          >
            <SlidersHorizontal size={14} />
          </button>

          {settingsOpen && (
            <div
              style={{ boxShadow: 'var(--shadow-lg)' }}
              className="w-64 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-3 text-xs space-y-3.5 max-h-[calc(100vh-140px)] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-[var(--vsc-border)] pb-2">
                <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">
                  {isEn ? 'Graph Settings' : 'Grafik Ayarları'}
                </span>
                <button
                  type="button"
                  onClick={resetForcesAndDisplay}
                  className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                  title={isEn ? 'Reset to defaults' : 'Varsayılanlara dön'}
                >
                  <RotateCcw size={10} />
                  <span>{isEn ? 'Reset' : 'Sıfırla'}</span>
                </button>
              </div>

              {/* Section 1: Filters */}
              <div className="space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {isEn ? 'Filters' : 'Filtreler'}
                </div>
                <GraphToggleRow
                  label={isEn ? 'Tags (#tag)' : 'Etiketler (#tag)'}
                  checked={showTags}
                  onChange={() => setShowTags((v) => !v)}
                />
                <GraphToggleRow
                  label={isEn ? 'Unresolved links' : 'Bekleyen bağlantılar'}
                  checked={showUnresolved}
                  onChange={() => setShowUnresolved((v) => !v)}
                />
                <GraphToggleRow
                  label={isEn ? 'Orphan notes' : 'Bağlantısız notlar'}
                  checked={showOrphans}
                  onChange={() => setShowOrphans((v) => !v)}
                />
              </div>

              {/* Section 2: Display */}
              <div className="space-y-2.5 pt-2 border-t border-[var(--vsc-border)]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {isEn ? 'Display' : 'Görünüm'}
                </div>
                <GraphToggleRow
                  label={isEn ? 'Arrows' : 'Yön okları'}
                  checked={showArrows}
                  onChange={() => setShowArrows((v) => !v)}
                />
                <GraphSliderRow
                  label={isEn ? 'Node size' : 'Düğüm boyutu'}
                  value={nodeScale}
                  min={0.6}
                  max={1.8}
                  step={0.1}
                  display={`${Math.round(nodeScale * 100)}%`}
                  onChange={setNodeScale}
                />
                <GraphSliderRow
                  label={isEn ? 'Label fade threshold' : 'Etiket eşiği'}
                  value={labelFadeZoom}
                  min={0.3}
                  max={1.4}
                  step={0.05}
                  display={`${Math.round(labelFadeZoom * 100)}%`}
                  onChange={setLabelFadeZoom}
                />
              </div>

              {/* Section 3: Forces */}
              <div className="space-y-2.5 pt-2 border-t border-[var(--vsc-border)]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {isEn ? 'Forces' : 'Fizik Kuvvetleri'}
                </div>
                <GraphSliderRow
                  label={isEn ? 'Repel force' : 'İtme kuvveti'}
                  value={repulsion}
                  min={1000}
                  max={7000}
                  step={200}
                  display={`${Math.round(repulsion / 100)}`}
                  onChange={setRepulsion}
                />
                <GraphSliderRow
                  label={isEn ? 'Link distance' : 'Bağ uzunluğu'}
                  value={linkDistance}
                  min={55}
                  max={220}
                  step={5}
                  display={`${linkDistance}px`}
                  onChange={setLinkDistance}
                />
                <GraphSliderRow
                  label={isEn ? 'Center force' : 'Merkez çekimi'}
                  value={centerGravity}
                  min={0.002}
                  max={0.03}
                  step={0.002}
                  display={`${Math.round(centerGravity * 1000)}`}
                  onChange={setCenterGravity}
                />
              </div>
            </div>
          )}
        </div>

        {/* Selected Node Floating Inspector Card (bottom-left above legend) */}
        {selectedNode && (
          <div
            style={{ boxShadow: 'var(--shadow-lg)' }}
            className="absolute bottom-14 left-3.5 z-20 w-72 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-3.5 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] flex items-center justify-center text-[var(--text-secondary)] shrink-0">
                  <AppIcon
                    icon={selectedNode.note?.icon}
                    fallback={selectedNode.kind === 'tag' ? 'tag' : 'file-text'}
                    size={14}
                  />
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                    {selectedNode.label}
                  </div>
                  <div className="text-[10.5px] font-mono-code text-[var(--text-muted)] truncate">
                    {selectedNode.kind === 'note'
                      ? `${selectedNode.note?.folder || (isEn ? 'Root Vault' : 'Kök Vault')} · ${selectedNode.degree} ${isEn ? (selectedNode.degree === 1 ? 'link' : 'links') : 'bağ'}`
                      : selectedNode.kind === 'tag'
                        ? `${isEn ? 'Tag' : 'Etiket'} · ${selectedNode.degree} ${isEn ? (selectedNode.degree === 1 ? 'note' : 'notes') : 'not'}`
                        : `${isEn ? 'Unresolved link' : 'Bekleyen bağlantı'} · ${selectedNode.degree} ${isEn ? (selectedNode.degree === 1 ? 'ref' : 'refs') : 'referans'}`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNodeId(null)}
                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none shrink-0"
              >
                <X size={12} />
              </button>
            </div>

            {selectedNode.note?.excerpt && (
              <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                {selectedNode.note.excerpt}
              </p>
            )}

            {selectedNeighbors.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {isEn ? 'Connected Nodes' : 'Bağlı Düğümler'}
                </div>
                <div className="flex flex-wrap gap-1">
                  {selectedNeighbors.map((nb) => (
                    <button
                      key={nb.id}
                      type="button"
                      onClick={() => setSelectedNodeId(nb.id)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] border border-[var(--vsc-border)] text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] max-w-[125px] cursor-pointer transition outline-none"
                    >
                      <ArrowUpRight size={9} className="opacity-60 shrink-0" />
                      <span className="truncate">{nb.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedNode.kind === 'note' && selectedNode.note && (
              <button
                type="button"
                onClick={() => onOpenNote(selectedNode.note!.id)}
                className="w-full py-1.5 px-3 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium transition cursor-pointer flex items-center justify-center gap-1.5 outline-none"
              >
                <ExternalLink size={12} />
                <span>{isEn ? 'Open Note' : 'Notu Aç'}</span>
              </button>
            )}

            {selectedNode.kind === 'tag' && (
              <button
                type="button"
                onClick={() => onSelectTagFilter(selectedNode.label.replace(/^#/, ''))}
                className="w-full py-1.5 px-3 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium transition cursor-pointer flex items-center justify-center gap-1.5 outline-none"
              >
                <Hash size={12} />
                <span>{isEn ? 'Filter by This Tag' : 'Bu Etiketle Filtrele'}</span>
              </button>
            )}
          </div>
        )}

        {/* Bottom-Left Ultra-Clean Legend */}
        <div className="absolute bottom-3.5 left-3.5 z-10 flex items-center gap-3 px-2.5 py-1 rounded-[4px] border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] text-[11px] text-[var(--text-muted)]">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
            <span>{isEn ? 'Active' : 'Aktif'}</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[var(--text-secondary)]" />
            <span>{isEn ? 'Note' : 'Not'}</span>
          </span>
          {showTags && (
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[var(--sage)]" />
              <span>{isEn ? 'Tag' : 'Etiket'}</span>
            </span>
          )}
          {showUnresolved && (
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full border border-dashed border-[var(--text-muted)]" />
              <span>{isEn ? 'Unresolved' : 'Bekleyen'}</span>
            </span>
          )}
          <span className="hidden md:inline opacity-70">
            {isEn ? '· Double-click to open' : '· Çift tıkla aç'}
          </span>
        </div>

        {/* Bottom-Right Compact Zoom & Fit Controls */}
        <div
          style={{ boxShadow: 'var(--shadow-sm)' }}
          className="absolute bottom-3.5 right-3.5 z-10 flex items-center gap-0.5 p-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]"
        >
          <button
            type="button"
            onClick={() => applyZoomStep(0.84)}
            className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
            title={isEn ? 'Zoom out' : 'Uzaklaştır'}
          >
            <Minus size={12} />
          </button>
          <span className="px-1.5 text-[10.5px] font-mono-code text-[var(--text-muted)] min-w-[40px] text-center">
            {zoomPercent}%
          </span>
          <button
            type="button"
            onClick={() => applyZoomStep(1.18)}
            className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
            title={isEn ? 'Zoom in' : 'Yakınlaştır'}
          >
            <Plus size={12} />
          </button>
          <span className="w-px h-3.5 bg-[var(--vsc-border)] mx-0.5" />
          <button
            type="button"
            onClick={fitToView}
            className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
            title={isEn ? 'Fit all to screen' : 'Tümünü Ekrana Sığdır'}
          >
            <Maximize2 size={11} />
          </button>
        </div>
      </div>
    </div>
  );
};

const GraphToggleRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: () => void;
}> = ({ label, checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={onChange}
    className="w-full flex items-center justify-between gap-2 text-left cursor-pointer outline-none group"
  >
    <span className="text-[12px] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition">
      {label}
    </span>
    <span
      className={`relative w-7 h-4 rounded-full transition-colors shrink-0 ${
        checked
          ? 'bg-[var(--accent)]'
          : 'bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)]'
      }`}
    >
      <span
        className={`absolute top-[2px] left-[2px] w-2.5 h-2.5 rounded-full transition-transform ${
          checked
            ? 'translate-x-3 bg-[var(--accent-fg)]'
            : 'translate-x-0 bg-[var(--text-muted)]'
        }`}
      />
    </span>
  </button>
);

const GraphSliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (next: number) => void;
}> = ({ label, value, min, max, step, display, onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11.5px]">
      <span className="text-[var(--text-secondary)]">{label}</span>
      <span className="font-mono-code text-[10.5px] text-[var(--text-muted)]">
        {display}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full h-1 accent-[var(--accent)] cursor-pointer"
    />
  </div>
);

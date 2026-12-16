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
import { noteMatchesBase } from '@shared/baseEngine';
import {
  buildGraphBaseAugmentation,
  getColorableBaseProps,
  getConnectableBaseProps,
  getDefaultRuleForBase,
  type GraphBaseColorMode,
  type GraphBaseConnectMode,
  type GraphBaseRulesMap,
  type GraphSemanticColorKey,
} from '@/lib/graphBaseEngine';
import { AppIcon } from '@/components/common/AppIcon';
import { InkLayer } from '@/components/common/InkLayer';
import { BaseDropdownSelect } from '@/components/database/BaseDropdownSelect';
import { PropertyTypeIcon } from '@/components/database/BasePropertyCell';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Database,
  Hash,
  Link2,
  Maximize2,
  Minus,
  Palette,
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
  kind: 'note' | 'tag' | 'unresolved' | 'base_hub' | 'prop_hub';
  note?: NoteSummary;
  baseId?: string;
  baseName?: string;
  baseIcon?: string;
  propLabel?: string;
  colorKey?: GraphSemanticColorKey;
  colorLabel?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx?: number | null;
  fy?: number | null;
  degree: number;
}

type SimEdgeKind = 'wikilink' | 'tag' | 'relation' | 'base_group';

interface SimEdge {
  source: string;
  target: string;
  kind: SimEdgeKind;
}

interface D3SimLink extends SimulationLinkDatum<SimNode> {
  source: string | SimNode;
  target: string | SimNode;
  kind: SimEdgeKind;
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
  semanticColors: Record<GraphSemanticColorKey, string>;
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
    semanticColors: {
      slate: get('--pill-gray-dot', isDark ? '#9b9a97' : '#787774'),
      brown: get('--pill-brown-dot', isDark ? '#ba856f' : '#9f6b53'),
      terracotta: get('--pill-orange-dot', isDark ? '#d9730d' : '#d9730d'),
      ochre: get('--pill-yellow-dot', isDark ? '#dfab01' : '#cb912f'),
      sage: get('--pill-green-dot', isDark ? '#4dab9a' : '#448361'),
      blue: get('--pill-blue-dot', isDark ? '#529cca' : '#337ea9'),
      plum: get('--pill-purple-dot', isDark ? '#9a6dd7' : '#9065b0'),
      pink: get('--pill-pink-dot', isDark ? '#e255a1' : '#c14c8a'),
      crimson: get('--pill-red-dot', isDark ? '#ff7369' : '#d44c47'),
    },
    isDark,
  };
}

const GRAPH_BASE_RULES_STORAGE_KEY = 'kalem_graph_base_rules_v1';
const GRAPH_NODE_SCALE = 1.2;
const GRAPH_LABEL_FADE_ZOOM = 0.45;

function loadStoredGraphBaseRules(): GraphBaseRulesMap {
  try {
    const raw = localStorage.getItem(GRAPH_BASE_RULES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as GraphBaseRulesMap;
    }
  } catch {
    // ignore storage errors
  }
  return {};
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
  const {
    bases,
    onOpenBase,
    onPeekNote,
    inkSettings,
    updateInkSettings,
    reportInkStrokeCount,
  } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Filters (Graph-style)
  const [localOnly, setLocalOnly] = useState(initialLocalMode);
  const [showTags, setShowTags] = useState(false);
  const [showUnresolved, setShowUnresolved] = useState(true);
  const [showOrphans, setShowOrphans] = useState(true);

  // Per-Base graph connection & coloring rules
  const [baseRules, setBaseRules] = useState<GraphBaseRulesMap>(() =>
    loadStoredGraphBaseRules()
  );

  const updateBaseRule = useCallback(
    (
      baseId: string,
      patch: Partial<{
        connectBy: GraphBaseConnectMode;
        colorBy: GraphBaseColorMode;
      }>
    ) => {
      setBaseRules((prev) => {
        const targetBase = bases.find((b) => b.id === baseId);
        const current =
          prev[baseId] ??
          (targetBase ? getDefaultRuleForBase(targetBase) : { connectBy: 'none', colorBy: 'none' });
        const next: GraphBaseRulesMap = {
          ...prev,
          [baseId]: { ...current, ...patch },
        };
        try {
          localStorage.setItem(GRAPH_BASE_RULES_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [bases]
  );

  // Visual Display controls (persisted)
  const [textFadeThreshold, setTextFadeThreshold] = useState<number>(() => {
    const saved = Number(localStorage.getItem('terracota_graph_text_fade'));
    return Number.isFinite(saved) && saved >= 0.2 && saved <= 1.5
      ? saved
      : GRAPH_LABEL_FADE_ZOOM;
  });
  const [nodeSizeScale, setNodeSizeScale] = useState<number>(() => {
    const saved = Number(localStorage.getItem('terracota_graph_node_scale'));
    return Number.isFinite(saved) && saved >= 0.6 && saved <= 1.8 ? saved : 1.0;
  });
  const [linkThickness, setLinkThickness] = useState<number>(() => {
    const saved = Number(localStorage.getItem('terracota_graph_link_thickness'));
    return Number.isFinite(saved) && saved >= 0.5 && saved <= 2.5 ? saved : 1.0;
  });
  const displayPrefsRef = useRef({
    textFadeThreshold,
    nodeSizeScale,
    linkThickness,
  });
  displayPrefsRef.current = {
    textFadeThreshold,
    nodeSizeScale,
    linkThickness,
  };
  useEffect(() => {
    localStorage.setItem('terracota_graph_text_fade', String(textFadeThreshold));
  }, [textFadeThreshold]);
  useEffect(() => {
    localStorage.setItem('terracota_graph_node_scale', String(nodeSizeScale));
  }, [nodeSizeScale]);
  useEffect(() => {
    localStorage.setItem('terracota_graph_link_thickness', String(linkThickness));
  }, [linkThickness]);

  // Force simulation controls
  const [repulsion, setRepulsion] = useState(3200);
  const [linkDistance, setLinkDistance] = useState(110);
  const [centerGravity, setCenterGravity] = useState(0.01);

  // UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [openSections, setOpenSections] = useState<{
    filters: boolean;
    bases: boolean;
    display: boolean;
    forces: boolean;
  }>({
    filters: false,
    bases: false,
    display: false,
    forces: false,
  });
  const [openBaseCards, setOpenBaseCards] = useState<Record<string, boolean>>({});
  const [zoomPercent, setZoomPercent] = useState(100);

  const simNodesRef = useRef<SimNode[]>([]);
  const simEdgesRef = useRef<SimEdge[]>([]);
  const simulationRef = useRef<Simulation<SimNode, D3SimLink> | null>(null);
  const cameraRef = useRef({ x: 0, y: 0, zoom: 1 });
  const inkCameraSyncRef = useRef<(() => void) | null>(null);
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

  // Build graph nodes & edges from vault notes + Base connection/coloring rules
  const { graphNodes, graphEdges, adjacency, activeColorLegend } = useMemo(() => {
    const noteByKey = new Map<string, NoteSummary>();
    for (const n of notes) {
      for (const key of getNoteMatchKeys(n)) {
        noteByKey.set(key, n);
      }
    }

    const nodeMap = new Map<string, SimNode>();
    const edges: SimEdge[] = [];
    const edgeKeys = new Set<string>();

    const addEdge = (a: string, b: string, kind: SimEdgeKind) => {
      if (a === b) return;
      const key = `${a}->${b}|${kind}`;
      if (edgeKeys.has(key)) return;
      edgeKeys.add(key);
      edges.push({ source: a, target: b, kind });
    };

    const baseAug = buildGraphBaseAugmentation(notes, bases, baseRules, isEn);

    notes.forEach((n, idx) => {
      const goldenAngle = idx * 2.399963229728653;
      const radius = 38 * Math.sqrt(idx + 1);
      const colorMeta = baseAug.nodeColors.get(n.id);
      nodeMap.set(n.id, {
        id: n.id,
        label: n.title,
        kind: 'note',
        note: n,
        baseId: colorMeta?.baseId,
        colorKey: colorMeta?.colorKey,
        colorLabel: colorMeta?.legendLabel,
        x: Math.cos(goldenAngle) * radius,
        y: Math.sin(goldenAngle) * radius,
        vx: 0,
        vy: 0,
        degree: 0,
      });
    });

    // Inject Base hub & property group hub nodes
    for (const hub of baseAug.hubNodes) {
      if (nodeMap.has(hub.id)) continue;
      const anchor = hub.anchorNoteId ? nodeMap.get(hub.anchorNoteId) : undefined;
      nodeMap.set(hub.id, {
        id: hub.id,
        label: hub.label,
        kind: hub.kind,
        baseId: hub.baseId,
        baseName: hub.baseName,
        baseIcon: hub.baseIcon,
        propLabel: hub.propLabel,
        colorKey: hub.colorKey,
        colorLabel: hub.propLabel ? `${hub.propLabel}: ${hub.label}` : hub.baseName,
        x: (anchor?.x ?? 0) + (Math.random() - 0.5) * 60,
        y: (anchor?.y ?? 0) + (Math.random() - 0.5) * 60,
        vx: 0,
        vy: 0,
        degree: 0,
      });
    }

    // Inject Base relation & group edges
    for (const be of baseAug.edges) {
      if (nodeMap.has(be.source) && nodeMap.has(be.target)) {
        addEdge(be.source, be.target, be.kind);
      }
    }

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

    return {
      graphNodes: finalNodes,
      graphEdges: finalEdges,
      adjacency: adj,
      activeColorLegend: baseAug.legendItems,
    };
  }, [notes, bases, baseRules, isEn, showTags, showUnresolved, showOrphans, localOnly, activeNoteId]);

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
          .distance((l) =>
            l.kind === 'tag'
              ? linkDistance * 1.15
              : l.kind === 'base_group'
                ? linkDistance * 0.92
                : linkDistance
          )
          .strength((l) => (l.kind === 'base_group' ? 0.52 : 0.45))
      )
      .force('x', forceX<SimNode>(0).strength(Math.min(0.35, centerGravity * 6)))
      .force('y', forceY<SimNode>(0).strength(Math.min(0.35, centerGravity * 6)))
      .force(
        'collide',
        forceCollide<SimNode>().radius((n) => (10 + Math.min(n.degree, 10) * 1.2) * GRAPH_NODE_SCALE)
      );

    sim.alpha(0.85);
    simulationRef.current = sim;
  }, [graphNodes, graphEdges, repulsion, linkDistance, centerGravity]);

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
    setRepulsion(3200);
    setLinkDistance(110);
    setCenterGravity(0.01);
    setBaseRules({});
    try {
      localStorage.removeItem(GRAPH_BASE_RULES_STORAGE_KEY);
    } catch {
      // ignore
    }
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
          n.kind === 'base_hub'
            ? 8.5 + Math.min(n.degree, 10) * 0.6
            : n.kind === 'prop_hub'
              ? 6.8 + Math.min(n.degree, 10) * 0.55
              : n.kind === 'tag'
                ? 4.2 + Math.min(n.degree, 8) * 0.55
                : n.kind === 'unresolved'
                  ? 4.2
                  : 5.2 + Math.min(n.degree, 12) * 0.95;
        return base * GRAPH_NODE_SCALE;
      };

      ctx.save();
      ctx.translate(w / 2 + cam.x * cam.zoom, h / 2 + cam.y * cam.zoom);
      ctx.scale(cam.zoom, cam.zoom);
      inkCameraSyncRef.current?.();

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
        ctx.lineWidth =
          ((isHighlighted ? 1.6 : 0.95) * displayPrefsRef.current.linkThickness) /
          cam.zoom;

        if (isHighlighted) {
          ctx.strokeStyle = pal.accent;
          ctx.globalAlpha = 0.85;
        } else if (focusId) {
          ctx.strokeStyle = pal.textMuted;
          ctx.globalAlpha = 0.1;
        } else if (e.kind === 'tag') {
          ctx.strokeStyle = pal.tagColor;
          ctx.globalAlpha = 0.22;
        } else if (e.kind === 'base_group') {
          const hubNode =
            a.kind === 'base_hub' || a.kind === 'prop_hub'
              ? a
              : b.kind === 'base_hub' || b.kind === 'prop_hub'
                ? b
                : null;
          ctx.strokeStyle =
            hubNode?.colorKey ? pal.semanticColors[hubNode.colorKey] : pal.textMuted;
          ctx.globalAlpha = pal.isDark ? 0.24 : 0.22;
        } else if (e.kind === 'relation') {
          ctx.strokeStyle =
            a.colorKey ? pal.semanticColors[a.colorKey] : pal.textSecondary;
          ctx.globalAlpha = pal.isDark ? 0.34 : 0.3;
        } else {
          ctx.strokeStyle = pal.textMuted;
          ctx.globalAlpha = pal.isDark ? 0.28 : 0.24;
        }
        ctx.stroke();
        ctx.restore();
      }

      // Draw nodes
      for (const n of simNodes) {
        const radius = getNodeRadius(n) * displayPrefsRef.current.nodeSizeScale;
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

        const nodeSemanticColor = n.colorKey
          ? pal.semanticColors[n.colorKey]
          : null;

        if (n.kind === 'unresolved') {
          ctx.beginPath();
          ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
          ctx.fillStyle = pal.bg;
          ctx.fill();
          ctx.setLineDash([2.5 / cam.zoom, 2 / cam.zoom]);
          ctx.lineWidth = 1.35 / cam.zoom;
          ctx.strokeStyle = isFocused ? pal.accent : pal.textMuted;
          ctx.stroke();
        } else if (n.kind === 'base_hub') {
          // Rounded square hub node for Bases
          const size = radius * 1.85;
          const r = Math.min(4.5, size * 0.26);
          const x0 = n.x - size / 2;
          const y0 = n.y - size / 2;
          ctx.beginPath();
          ctx.moveTo(x0 + r, y0);
          ctx.lineTo(x0 + size - r, y0);
          ctx.quadraticCurveTo(x0 + size, y0, x0 + size, y0 + r);
          ctx.lineTo(x0 + size, y0 + size - r);
          ctx.quadraticCurveTo(x0 + size, y0 + size, x0 + size - r, y0 + size);
          ctx.lineTo(x0 + r, y0 + size);
          ctx.quadraticCurveTo(x0, y0 + size, x0, y0 + size - r);
          ctx.lineTo(x0, y0 + r);
          ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
          ctx.closePath();
          ctx.fillStyle =
            isFocused || isSearchHit
              ? pal.accent
              : nodeSemanticColor || pal.accent;
          ctx.fill();
          ctx.lineWidth = (n.id === selectedNodeId ? 2.1 : 1.3) / cam.zoom;
          ctx.strokeStyle =
            n.id === selectedNodeId ? pal.textPrimary : pal.bg;
          ctx.stroke();
        } else if (n.kind === 'prop_hub') {
          // Ringed semantic hub node for Base property values (Status, Priority, Person, etc.)
          ctx.beginPath();
          ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
          ctx.fillStyle = pal.bg;
          ctx.fill();
          ctx.lineWidth = 2.1 / cam.zoom;
          ctx.strokeStyle =
            isFocused || isSearchHit
              ? pal.accent
              : nodeSemanticColor || pal.textSecondary;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(n.x, n.y, radius * 0.48, 0, Math.PI * 2);
          ctx.fillStyle =
            isFocused || isSearchHit
              ? pal.accent
              : nodeSemanticColor || pal.textSecondary;
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
          ctx.fillStyle =
            isFocused || isActive || isSearchHit
              ? pal.accent
              : n.kind === 'tag'
                ? pal.tagColor
                : nodeSemanticColor || pal.textSecondary;
          ctx.fill();

          if (n.id === selectedNodeId) {
            ctx.lineWidth = 1.8 / cam.zoom;
            ctx.strokeStyle = pal.textPrimary;
            ctx.stroke();
          }
        }

        // Crisp zoom-faded Graph-style node label
        const fadeThresh = displayPrefsRef.current.textFadeThreshold;
        const showLabel =
          isFocused ||
          isActive ||
          isSearchHit ||
          n.kind === 'base_hub' ||
          n.kind === 'prop_hub' ||
          cam.zoom >= fadeThresh - 0.15;

        if (showLabel) {
          const labelAlpha =
            isFocused || isActive || isSearchHit
              ? 1
              : Math.max(0.08, Math.min(1, (cam.zoom - (fadeThresh - 0.15)) / 0.25));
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
      const hitRadius = (13 / cameraRef.current.zoom + Math.min(n.degree, 8)) * GRAPH_NODE_SCALE;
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
      if (hit?.kind === 'note' && hit.note) {
        setSelectedNodeId(hit.id);
        if (e.metaKey || e.ctrlKey) {
          onOpenNote(hit.note.id);
        } else {
          onPeekNote(hit.note.id);
        }
      } else {
        setSelectedNodeId(hit ? hit.id : null);
      }
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const world = screenToWorld(e.clientX, e.clientY);
    const hit = findNodeAt(world.x, world.y);
    if (!hit) return;
    if (hit.kind === 'note' && hit.note) {
      onOpenNote(hit.note.id);
    } else if (hit.kind === 'base_hub' && hit.baseId) {
      onOpenBase(hit.baseId);
    } else if (hit.kind === 'tag') {
      onSelectTagFilter(hit.label.replace(/^#/, ''));
    }
  };

  // Natural trackpad navigation: pinch (ctrl/meta+wheel) zooms smoothly to cursor; two-finger swipe pans in 2D
  const handleWheel = (e: React.WheelEvent<HTMLElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cam = cameraRef.current;

    if (e.ctrlKey || e.metaKey) {
      const sx = e.clientX - rect.left - rect.width / 2;
      const sy = e.clientY - rect.top - rect.height / 2;
      const prevZoom = cam.zoom;
      const clampedDelta = Math.max(-80, Math.min(80, e.deltaY));
      const factor = Math.exp(-clampedDelta * 0.0085);
      const nextZoom = Math.min(Math.max(prevZoom * factor, 0.25), 3);

      cam.x += sx / nextZoom - sx / prevZoom;
      cam.y += sy / nextZoom - sy / prevZoom;
      cam.zoom = nextZoom;
      setZoomPercent(Math.round(nextZoom * 100));
    } else {
      cam.x -= e.deltaX / cam.zoom;
      cam.y -= e.deltaY / cam.zoom;
    }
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
      <div
        ref={containerRef}
        onWheel={handleWheel}
        className="flex-1 relative overflow-hidden"
      >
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
          cameraTransformRef={cameraRef}
          cameraSyncRef={inkCameraSyncRef}
        />

        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onDoubleClick={handleDoubleClick}
          className="block w-full h-full touch-none cursor-grab active:cursor-grabbing"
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
                aria-label={isEn ? 'Search nodes' : 'Düğüm ara'}
                className="w-40 pl-7 pr-6 py-1 rounded-md bg-[var(--vsc-sidebar-bg)]/80 border border-transparent focus:border-[var(--accent)] text-xs text-[var(--text-primary)] outline-none transition"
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

        {/* Top-Right Graph-style Graph Settings Trigger & Collapsible Panel */}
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
              className="w-72 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-2.5 text-xs space-y-1.5 max-h-[calc(100vh-140px)] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-[var(--vsc-border)] px-1 pb-2 mb-1">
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
              <GraphSettingsSection
                title={isEn ? 'Filters' : 'Filtreler'}
                meta={`${[showTags, showUnresolved, showOrphans].filter(Boolean).length}/3`}
                open={openSections.filters}
                onToggle={() =>
                  setOpenSections((prev) => ({ ...prev, filters: !prev.filters }))
                }
              >
                <div className="space-y-2 pt-1.5 pb-1 px-1">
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
              </GraphSettingsSection>

              {/* Section 2: Bases — Connect & Color by Base Property */}
              {bases.length > 0 && (
                <GraphSettingsSection
                  title={isEn ? 'Bases (Links & Colors)' : 'Base Bağlantı & Renk'}
                  meta={`${bases.length}`}
                  open={openSections.bases}
                  onToggle={() =>
                    setOpenSections((prev) => ({ ...prev, bases: !prev.bases }))
                  }
                  divider
                >
                  <div className="space-y-1.5 pt-1.5 pb-1">
                    {bases.map((b) => {
                      const rule = baseRules[b.id] ?? getDefaultRuleForBase(b);
                      const recCount = notes.filter((n) => noteMatchesBase(n, b)).length;
                      const connectableProps = getConnectableBaseProps(b);
                      const colorableProps = getColorableBaseProps(b);
                      const hasRelations = b.properties.some((p) => p.type === 'relation');
                      const isCardOpen = Boolean(openBaseCards[b.id]);

                      const connectOptions = [
                        {
                          value: 'none',
                          label: isEn ? 'None' : 'Bağlama',
                        },
                        {
                          value: 'base_hub',
                          label: isEn ? 'Base hub' : 'Base merkezi',
                          icon: <Database size={11} />,
                        },
                        ...(hasRelations
                          ? [
                              {
                                value: 'relations',
                                label: isEn ? 'All relations' : 'Tüm ilişkiler',
                                icon: <Link2 size={11} />,
                              },
                            ]
                          : []),
                        ...connectableProps.map((p) => ({
                          value: `prop:${p.key}`,
                          label: p.label,
                          icon: <PropertyTypeIcon type={p.type} size={11} />,
                        })),
                      ];

                      const colorOptions = [
                        {
                          value: 'none',
                          label: isEn ? 'Default' : 'Varsayılan',
                        },
                        {
                          value: 'base',
                          label: isEn ? 'Base color' : 'Base rengi',
                          icon: <Database size={11} />,
                        },
                        ...colorableProps.map((p) => ({
                          value: `prop:${p.key}`,
                          label: p.label,
                          icon: <PropertyTypeIcon type={p.type} size={11} />,
                        })),
                      ];

                      return (
                        <div
                          key={b.id}
                          className="rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setOpenBaseCards((prev) => ({
                                ...prev,
                                [b.id]: !prev[b.id],
                              }))
                            }
                            aria-expanded={isCardOpen}
                            className="w-full flex items-center justify-between gap-1.5 px-2 py-1.5 text-left hover:bg-[var(--vsc-hover)]/60 transition cursor-pointer outline-none"
                          >
                            <span className="inline-flex items-center gap-1.5 min-w-0 font-medium text-[11.5px] text-[var(--text-primary)]">
                              {isCardOpen ? (
                                <ChevronDown size={11} className="text-[var(--text-muted)] shrink-0" />
                              ) : (
                                <ChevronRight size={11} className="text-[var(--text-muted)] shrink-0" />
                              )}
                              <AppIcon
                                icon={b.icon}
                                fallback="database"
                                size={12}
                                className="text-[var(--text-secondary)] shrink-0"
                              />
                              <span className="truncate">{b.name}</span>
                            </span>
                            <span className="text-[10px] font-mono-code text-[var(--text-muted)] shrink-0">
                              {recCount}
                            </span>
                          </button>

                          {isCardOpen && (
                            <div className="px-2 pb-2 pt-1.5 space-y-1.5 border-t border-[var(--vsc-border)]/70">
                              <div className="grid grid-cols-[54px_1fr] items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)]">
                                  <Link2 size={10} />
                                  <span>{isEn ? 'Link' : 'Bağla'}</span>
                                </span>
                                <BaseDropdownSelect
                                  value={rule.connectBy}
                                  options={connectOptions}
                                  align="right"
                                  menuWidth={186}
                                  active={rule.connectBy !== 'none'}
                                  onChange={(val) =>
                                    updateBaseRule(b.id, {
                                      connectBy: val as GraphBaseConnectMode,
                                    })
                                  }
                                  triggerClassName="w-full justify-between px-1.5 py-0.5 border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[11px]"
                                />
                              </div>

                              <div className="grid grid-cols-[54px_1fr] items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)]">
                                  <Palette size={10} />
                                  <span>{isEn ? 'Color' : 'Renk'}</span>
                                </span>
                                <BaseDropdownSelect
                                  value={rule.colorBy}
                                  options={colorOptions}
                                  align="right"
                                  menuWidth={186}
                                  active={rule.colorBy !== 'none'}
                                  onChange={(val) =>
                                    updateBaseRule(b.id, {
                                      colorBy: val as GraphBaseColorMode,
                                    })
                                  }
                                  triggerClassName="w-full justify-between px-1.5 py-0.5 border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[11px]"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </GraphSettingsSection>
              )}

              {/* Section 3: Visual Display */}
              <GraphSettingsSection
                title={isEn ? 'Display' : 'Görünüm'}
                open={openSections.display}
                onToggle={() =>
                  setOpenSections((prev) => ({ ...prev, display: !prev.display }))
                }
                divider
              >
                <div className="space-y-2.5 pt-1.5 pb-1 px-1">
                  <GraphSliderRow
                    label={isEn ? 'Text fade threshold' : 'Yazı solma eşiği'}
                    value={textFadeThreshold}
                    min={0.2}
                    max={1.5}
                    step={0.05}
                    display={`${Math.round(textFadeThreshold * 100)}%`}
                    onChange={setTextFadeThreshold}
                  />
                  <GraphSliderRow
                    label={isEn ? 'Node size' : 'Düğüm boyutu'}
                    value={nodeSizeScale}
                    min={0.6}
                    max={1.8}
                    step={0.1}
                    display={`${Math.round(nodeSizeScale * 100)}%`}
                    onChange={setNodeSizeScale}
                  />
                  <GraphSliderRow
                    label={isEn ? 'Link thickness' : 'Bağ kalınlığı'}
                    value={linkThickness}
                    min={0.5}
                    max={2.5}
                    step={0.1}
                    display={`${linkThickness.toFixed(1)}x`}
                    onChange={setLinkThickness}
                  />
                </div>
              </GraphSettingsSection>

              {/* Section 4: Forces */}
              <GraphSettingsSection
                title={isEn ? 'Forces' : 'Fizik Kuvvetleri'}
                open={openSections.forces}
                onToggle={() =>
                  setOpenSections((prev) => ({ ...prev, forces: !prev.forces }))
                }
                divider
              >
                <div className="space-y-2.5 pt-1.5 pb-1 px-1">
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
              </GraphSettingsSection>
            </div>
          )}
        </div>

        {/* Selected Hub Inspector Card (non-note nodes only — pages open directly in Side Peek) */}
        {selectedNode && selectedNode.kind !== 'note' && (
          <div
            style={{ boxShadow: 'var(--shadow-lg)' }}
            className="absolute bottom-14 left-3.5 z-20 w-72 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-3.5 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] flex items-center justify-center text-[var(--text-secondary)] shrink-0">
                  <AppIcon
                    icon={selectedNode.note?.icon || selectedNode.baseIcon}
                    fallback={
                      selectedNode.kind === 'tag'
                        ? 'tag'
                        : selectedNode.kind === 'base_hub'
                          ? 'database'
                          : selectedNode.kind === 'prop_hub'
                            ? 'layers'
                            : 'file-text'
                    }
                    size={14}
                  />
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                    {selectedNode.label}
                  </div>
                  <div className="text-[10.5px] font-mono-code text-[var(--text-muted)] truncate">
                    {selectedNode.kind === 'base_hub'
                      ? `Base · ${selectedNode.degree} ${isEn ? (selectedNode.degree === 1 ? 'record' : 'records') : 'kayıt'}`
                      : selectedNode.kind === 'prop_hub'
                        ? `${selectedNode.baseName || 'Base'} · ${selectedNode.propLabel || ''} (${selectedNode.degree})`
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
                      onClick={() => {
                        if (nb.kind === 'note' && nb.note) {
                          setSelectedNodeId(nb.id);
                          onPeekNote(nb.note.id);
                        } else {
                          setSelectedNodeId(nb.id);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] border border-[var(--vsc-border)] text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] max-w-[125px] cursor-pointer transition outline-none"
                    >
                      <ArrowUpRight size={9} className="opacity-60 shrink-0" />
                      <span className="truncate">{nb.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(selectedNode.kind === 'base_hub' || selectedNode.kind === 'prop_hub') &&
              selectedNode.baseId && (
                <button
                  type="button"
                  onClick={() => onOpenBase(selectedNode.baseId!)}
                  className="w-full py-1.5 px-3 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium transition cursor-pointer flex items-center justify-center gap-1.5 outline-none"
                >
                  <Database size={12} />
                  <span>{isEn ? 'Open Base' : "Base'i Aç"}</span>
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

        {/* Bottom-Left Ultra-Clean Legend (includes active Base color swatches) */}
        <div className="absolute bottom-3.5 left-3.5 z-10 flex items-center gap-3 flex-wrap max-w-[calc(100%-220px)] px-2.5 py-1 rounded-[4px] border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] text-[11px] text-[var(--text-muted)]">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
            <span>{isEn ? 'Active' : 'Aktif'}</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[var(--text-secondary)]" />
            <span>{isEn ? 'Note' : 'Not'}</span>
          </span>
          {activeColorLegend.slice(0, 6).map((item) => (
            <span key={item.label} className="flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor: paletteRef.current.semanticColors[item.colorKey],
                }}
              />
              <span className="truncate max-w-[100px]">{item.label}</span>
            </span>
          ))}
          {activeColorLegend.length > 6 && (
            <span className="text-[10px] font-mono-code opacity-75">
              +{activeColorLegend.length - 6}
            </span>
          )}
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

const GraphSettingsSection: React.FC<{
  title: string;
  meta?: string;
  open: boolean;
  divider?: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ title, meta, open, divider = false, onToggle, children }) => (
  <div className={divider ? 'pt-1.5 border-t border-[var(--vsc-border)]' : ''}>
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="w-full flex items-center justify-between gap-2 px-1 py-1 rounded hover:bg-[var(--vsc-hover)]/70 transition cursor-pointer outline-none group"
    >
      <span className="inline-flex items-center gap-1.5 min-w-0">
        {open ? (
          <ChevronDown
            size={12}
            className="text-[var(--text-muted)] group-hover:text-[var(--text-primary)] shrink-0"
          />
        ) : (
          <ChevronRight
            size={12}
            className="text-[var(--text-muted)] group-hover:text-[var(--text-primary)] shrink-0"
          />
        )}
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] group-hover:text-[var(--text-primary)] truncate transition">
          {title}
        </span>
      </span>
      {meta && (
        <span className="text-[10px] font-mono-code text-[var(--text-muted)] shrink-0">
          {meta}
        </span>
      )}
    </button>
    {open && children}
  </div>
);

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
}> = ({ label, value, min, max, step, display, onChange }) => {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11.5px]">
        <span className="text-[var(--text-secondary)]">{label}</span>
        <span className="font-mono-code text-[10.5px] text-[var(--text-muted)]">
          {display}
        </span>
      </div>
      <div className="relative h-4 flex items-center select-none group">
        <div className="w-full h-1 rounded-full bg-[var(--vsc-subtle)] border border-[var(--vsc-border)]/70 overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--accent)]"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div
          className="absolute w-3 h-3 rounded-full bg-[var(--accent)] border border-[var(--vsc-elevated)] shadow-xs pointer-events-none transition-transform group-hover:scale-110"
          style={{ left: `calc(${pct}% - 6px)` }}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
      </div>
    </div>
  );
};

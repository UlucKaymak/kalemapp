import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CanvasColorCode,
  CanvasData,
  CanvasDocument,
  CanvasEdge,
  CanvasEdgeSide,
  CanvasNode,
  CanvasShapeKind,
  CanvasStroke,
  NoteSummary,
} from '@shared/types';
import { isPrivateVaultPath } from '@shared/teamspace';
import { AppIcon } from '@/components/common/AppIcon';
import {
  CroppedImage,
  ImageCropModal,
  isCropped,
} from '@/components/common/ImageCropModal';
import { InkStrokePath, InkToolbar } from '@/components/common/InkToolbar';
import {
  RawSourceEditor,
  type SourceFormatOption,
} from '@/components/common/RawSourceEditor';
import {
  parseCanvasSource,
  serializeCanvasSource,
} from '@shared/canvasSource';
import {
  HIGHLIGHTER_OPACITY,
  hitTestStroke,
  resolveStrokeColor,
} from '@/lib/inkEngine';
import { CanvasRichText } from './CanvasRichTextEditor';
import {
  CanvasPresenceProvider,
  type CanvasRemotePeer,
} from '@/lib/canvasPresenceProvider';
import { getVaultClient } from '@/lib/vaultClient';
import {
  alignNodes,
  cloneSelectionWithOffset,
  computeArrayPreviewBoxes,
  computeSmartGuides,
  createArrayDuplicates,
  distributeNodes,
  findNearestAnchorSide,
  getNodesBoundingBox,
  matchNodeSizes,
  nudgeNodes,
  reorderNodesZOrder,
  tidyUpNodes,
  wrapSelectionInGroup,
  type CanvasAlignment,
  type CanvasDistributeAxis,
  type CanvasSizeMatchDimension,
  type CanvasZOrderAction,
  type SmartGuide,
} from '@/lib/canvasLayout';
import { ViewportPopover } from '@/components/database/BaseDropdownSelect';
import {
  CanvasContextMenu,
  type CanvasContextMenuItem,
} from './CanvasContextMenu';
import { useWorkspace } from '@/context/WorkspaceContext';
import { extractClipboardFiles } from '@/lib/clipboardImage';
import { useI18n } from '@/lib/i18n';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowUpToLine,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Crop,
  Diamond,
  ExternalLink,
  Eye,
  FileText,
  Frame,
  Grid2x2Plus,
  Group,
  Hand,
  ImagePlus,
  LayoutGrid,
  Link2,
  Map as MapIcon,
  Maximize2,
  Minus,
  MousePointer2,
  MoveHorizontal,
  MoveVertical,
  Pencil,
  PenTool,
  Plus,
  Redo2,
  Scissors,
  Search,
  Spline,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';

type CanvasTool =
  | 'select'
  | 'pan'
  | 'text'
  | 'sticky'
  | 'shape'
  | 'group'
  | 'note'
  | 'link'
  | 'connect'
  | 'draw';

type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

// Shared cross-tab in-app Canvas clipboard (nodes + internal edges)
let sharedCanvasClipboard: {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
} | null = null;

interface CanvasViewProps {
  canvas: CanvasDocument;
  allNotes: NoteSummary[];
  mode?: 'rich' | 'source';
  inkActive?: boolean;
  onSetInkActive?: (active: boolean) => void;
  onSave: (canvasId: string, data: CanvasData) => Promise<void>;
  onRename: (canvasId: string, newName: string) => Promise<void>;
  onOpenNote: (noteId: string) => void;
  onTurnIntoPage?: (title: string) => void;
}

const CANVAS_COLORS: {
  code: CanvasColorCode;
  label: string;
  labelEn: string;
  swatch: string;
  bg: string;
  border: string;
  stroke: string;
}[] = [
  {
    code: 'default',
    label: 'Varsayılan',
    labelEn: 'Default',
    swatch: 'var(--vsc-border-strong)',
    bg: 'var(--vsc-elevated)',
    border: 'var(--vsc-border-strong)',
    stroke: 'var(--text-secondary)',
  },
  {
    code: '1',
    label: 'Kırmızı',
    labelEn: 'Red',
    swatch: 'var(--notion-fg-red)',
    bg: 'var(--notion-bg-red)',
    border: 'var(--notion-fg-red)',
    stroke: 'var(--notion-fg-red)',
  },
  {
    code: '2',
    label: 'Turuncu',
    labelEn: 'Orange',
    swatch: 'var(--notion-fg-orange)',
    bg: 'var(--notion-bg-orange)',
    border: 'var(--notion-fg-orange)',
    stroke: 'var(--notion-fg-orange)',
  },
  {
    code: '3',
    label: 'Sarı',
    labelEn: 'Yellow',
    swatch: 'var(--notion-fg-yellow)',
    bg: 'var(--notion-bg-yellow)',
    border: 'var(--notion-fg-yellow)',
    stroke: 'var(--notion-fg-yellow)',
  },
  {
    code: '4',
    label: 'Yeşil',
    labelEn: 'Green',
    swatch: 'var(--notion-fg-green)',
    bg: 'var(--notion-bg-green)',
    border: 'var(--notion-fg-green)',
    stroke: 'var(--notion-fg-green)',
  },
  {
    code: '5',
    label: 'Mavi',
    labelEn: 'Blue',
    swatch: 'var(--notion-fg-blue)',
    bg: 'var(--notion-bg-blue)',
    border: 'var(--notion-fg-blue)',
    stroke: 'var(--notion-fg-blue)',
  },
  {
    code: '6',
    label: 'Mor',
    labelEn: 'Purple',
    swatch: 'var(--notion-fg-purple)',
    bg: 'var(--notion-bg-purple)',
    border: 'var(--notion-fg-purple)',
    stroke: 'var(--notion-fg-purple)',
  },
];

const STICKY_PAPER_COLORS: Record<string, string> = {
  default: '#fef08a', // Classic Post-it Yellow
  '1': '#fecdd3', // Rose Pink
  '2': '#fed7aa', // Warm Apricot Orange
  '3': '#fef08a', // Classic Post-it Yellow
  '4': '#bbf7d0', // Mint Green
  '5': '#bfdbfe', // Sky Blue
  '6': '#ddd6fe', // Soft Lavender
};

function getColorMeta(code?: string) {
  return CANVAS_COLORS.find((c) => c.code === code) || CANVAS_COLORS[0];
}

function genId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function getAnchorPoint(node: CanvasNode, side: CanvasEdgeSide): { x: number; y: number } {
  switch (side) {
    case 'top':
      return { x: node.x + node.width / 2, y: node.y };
    case 'right':
      return { x: node.x + node.width, y: node.y + node.height / 2 };
    case 'bottom':
      return { x: node.x + node.width / 2, y: node.y + node.height };
    case 'left':
      return { x: node.x, y: node.y + node.height / 2 };
  }
}

function pickBestSides(
  from: CanvasNode,
  to: CanvasNode
): { fromSide: CanvasEdgeSide; toSide: CanvasEdgeSide } {
  const fcx = from.x + from.width / 2;
  const fcy = from.y + from.height / 2;
  const tcx = to.x + to.width / 2;
  const tcy = to.y + to.height / 2;
  const dx = tcx - fcx;
  const dy = tcy - fcy;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { fromSide: 'right', toSide: 'left' }
      : { fromSide: 'left', toSide: 'right' };
  }
  return dy >= 0
    ? { fromSide: 'bottom', toSide: 'top' }
    : { fromSide: 'top', toSide: 'bottom' };
}

function buildBezierEdgePath(
  p1: { x: number; y: number },
  s1: CanvasEdgeSide,
  p2: { x: number; y: number },
  s2: CanvasEdgeSide
): { path: string; midX: number; midY: number } {
  const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const offset = Math.min(160, Math.max(44, dist * 0.38));
  const dir = (s: CanvasEdgeSide) =>
    s === 'right'
      ? { x: offset, y: 0 }
      : s === 'left'
        ? { x: -offset, y: 0 }
        : s === 'bottom'
          ? { x: 0, y: offset }
          : { x: 0, y: -offset };
  const c1 = { x: p1.x + dir(s1).x, y: p1.y + dir(s1).y };
  const c2 = { x: p2.x + dir(s2).x, y: p2.y + dir(s2).y };
  const path = `M ${p1.x} ${p1.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p2.x} ${p2.y}`;
  // Cubic Bézier midpoint at t = 0.5
  const midX = 0.125 * p1.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * p2.x;
  const midY = 0.125 * p1.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * p2.y;
  return { path, midX, midY };
}

const SHAPE_OPTIONS: { id: CanvasShapeKind; label: string; labelEn: string }[] = [
  { id: 'rounded', label: 'Kart', labelEn: 'Card' },
  { id: 'rect', label: 'Kare', labelEn: 'Square' },
  { id: 'diamond', label: 'Karar', labelEn: 'Decision' },
  { id: 'pill', label: 'Kapsül', labelEn: 'Pill' },
  { id: 'circle', label: 'Daire', labelEn: 'Circle' },
];

export const CanvasView: React.FC<CanvasViewProps> = ({
  canvas,
  allNotes,
  mode = 'rich',
  inkActive,
  onSetInkActive,
  onSave,
  onOpenNote,
  onTurnIntoPage,
}) => {
  const {
    saveAsset,
    pickAssetFile,
    resolveAssetUrl,
    onPeekNote,
    inkSettings,
    updateInkSettings,
    reportInkStrokeCount,
    readOnly = false,
    teamspaceCollab = null,
  } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const lastCursorWorldRef = useRef<{ x: number; y: number } | null>(null);

  const [data, setData] = useState<CanvasData>(canvas.data);
  const [sourceFormat, setSourceFormat] = useState<SourceFormatOption>('yaml');
  const [rawSource, setRawSource] = useState<string>(() =>
    serializeCanvasSource(canvas.data, 'yaml')
  );
  const [sourceError, setSourceError] = useState<string | null>(null);
  const sourceSaveTimerRef = useRef<number | null>(null);
  const pendingSourceSaveRef = useRef<(() => void) | null>(null);
  const lastLocalSourceEditRef = useRef<number>(0);
  const [tool, setTool] = useState<CanvasTool>(() => (inkActive ? 'draw' : 'select'));
  const [spacePressed, setSpacePressed] = useState(false);

  // Camera state (world -> screen: screen = world * zoom + pan)
  const [camera, setCamera] = useState({ x: 320, y: 200, zoom: 1 });
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  // Selection & editing
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null);
  const [notePickerPos, setNotePickerPos] = useState<{ x: number; y: number } | null>(null);
  const [notePickerQuery, setNotePickerQuery] = useState('');

  // Canvas search (Cmd+F) & mini-map visibility
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatchIdx, setSearchMatchIdx] = useState(0);
  const [miniMapOpen, setMiniMapOpen] = useState(true);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Context menu state
  const [contextMenu, setContextMenu] = useState<{
    screen: { x: number; y: number };
    world: { x: number; y: number };
    kind: 'canvas' | 'node' | 'edge';
    targetId?: string;
  } | null>(null);

  // Transient interactive visuals
  const [marquee, setMarquee] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [connecting, setConnecting] = useState<{
    fromNodeId: string;
    fromSide: CanvasEdgeSide;
    cursorX: number;
    cursorY: number;
    hoveredTargetId?: string;
    hoveredTargetSide?: CanvasEdgeSide;
  } | null>(null);
  const [resizingDim, setResizingDim] = useState<{
    nodeId: string;
    width: number;
    height: number;
  } | null>(null);
  const [activeStroke, setActiveStroke] = useState<CanvasStroke | null>(null);
  const [erasingStrokeIds, setErasingStrokeIds] = useState<Set<string>>(() => new Set());
  const [croppingImageNodeId, setCroppingImageNodeId] = useState<string | null>(null);
  const [smartGuides, setSmartGuides] = useState<SmartGuide[]>([]);
  const [toolbarPopover, setToolbarPopover] = useState<'align' | 'array' | null>(null);
  const [arrayConfig, setArrayConfig] = useState({
    rows: 2,
    cols: 3,
    gapX: 24,
    gapY: 24,
    linkedGap: true,
  });
  const alignBtnRef = useRef<HTMLButtonElement | null>(null);
  const arrayBtnRef = useRef<HTMLButtonElement | null>(null);
  const [remotePeers, setRemotePeers] = useState<CanvasRemotePeer[]>([]);
  const presenceRef = useRef<CanvasPresenceProvider | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  // Figma Smart Duplicate (Cmd+D repeat transform delta memory)
  const smartDupRef = useRef<{
    lastClonedIds: string[];
    originX: number;
    originY: number;
    deltaX: number;
    deltaY: number;
  } | null>(null);

  // Inline edit Undo history snapshot (captures state before editing a card or edge label)
  const editSnapshotRef = useRef<CanvasData | null>(null);

  // Live multiuser cursors & card selection presence for Teamspace canvases (local Private/ canvases stay 100% local)
  const canvasCollabKey =
    teamspaceCollab && !canvas.id.startsWith('ext:') && !isPrivateVaultPath(canvas.id)
      ? `${teamspaceCollab.spaceId}:${canvas.id}`
      : null;

  useEffect(() => {
    if (!canvasCollabKey || !teamspaceCollab) {
      presenceRef.current?.destroy();
      presenceRef.current = null;
      setRemotePeers([]);
      return;
    }
    const client = getVaultClient();
    if (!client.sendTeamspaceYjs || !client.onTeamspaceYjsEvent) {
      setRemotePeers([]);
      return;
    }

    const provider = new CanvasPresenceProvider({
      client,
      canvasPath: canvas.id,
      user: {
        userId: teamspaceCollab.userId,
        name: teamspaceCollab.displayName,
        color: teamspaceCollab.color,
      },
      onPeersChange: (peers) => {
        setRemotePeers(peers);
      },
    });
    presenceRef.current = provider;

    return () => {
      provider.destroy();
      if (presenceRef.current === provider) {
        presenceRef.current = null;
      }
      setRemotePeers([]);
    };
  }, [
    canvasCollabKey,
    canvas.id,
    teamspaceCollab?.spaceId,
    teamspaceCollab?.userId,
    teamspaceCollab?.displayName,
    teamspaceCollab?.color,
  ]);

  useEffect(() => {
    presenceRef.current?.setSelection(selectedNodeIds, tool);
  }, [selectedNodeIds, tool]);

  // Close contextual toolbar popovers whenever selection clears or draw mode activates
  useEffect(() => {
    if (selectedNodeIds.length === 0 || tool === 'draw') {
      setToolbarPopover(null);
    } else if (selectedNodeIds.length < 2 && toolbarPopover === 'align') {
      setToolbarPopover(null);
    }
  }, [selectedNodeIds.length, tool, toolbarPopover]);

  // Keep Canvas draw tool synced with TabBar/global Pen Mode toggle
  const prevToolRef = useRef<CanvasTool>(tool);

  useEffect(() => {
    if (inkActive === undefined) return;
    if (inkActive) {
      setTool('draw');
    } else {
      setTool((curr) => (curr === 'draw' ? 'select' : curr));
    }
  }, [inkActive]);

  useEffect(() => {
    if (prevToolRef.current === tool) return;
    prevToolRef.current = tool;
    if (inkActive !== undefined && (tool === 'draw') === inkActive) return;
    onSetInkActive?.(tool === 'draw');
  }, [tool, inkActive, onSetInkActive]);

  useEffect(() => {
    reportInkStrokeCount(`canvas:${canvas.id}`, (data.strokes || []).length);
  }, [canvas.id, data.strokes, reportInkStrokeCount]);

  // Undo / Redo history stacks
  const historyRef = useRef<{ past: CanvasData[]; future: CanvasData[] }>({
    past: [],
    future: [],
  });
  const [historyVersion, setHistoryVersion] = useState(0);

  // Sync when switching to another .canvas document OR receiving live remote updates
  const canvasIdRef = useRef(canvas.id);
  const saveTimerRef = useRef<number | null>(null);
  const lastLocalSaveAtRef = useRef<number>(0);

  useEffect(() => {
    if (canvasIdRef.current !== canvas.id) {
      canvasIdRef.current = canvas.id;
      setData(canvas.data);
      setSelectedNodeIds([]);
      setSelectedEdgeId(null);
      setEditingNodeId(null);
      historyRef.current = { past: [], future: [] };
      setHistoryVersion((v) => v + 1);
      return;
    }
    // Live realtime sync from remote Teamspace peers (skip while local save/edit is active)
    if (saveTimerRef.current) return;
    if (Date.now() - lastLocalSaveAtRef.current < 650) return;
    setData((prev) => {
      try {
        if (JSON.stringify(prev) === JSON.stringify(canvas.data)) return prev;
      } catch {
        // fall through
      }
      return canvas.data;
    });
  }, [canvas.id, canvas.updatedAt, canvas.data]);

  // Debounced auto-save to disk (.canvas)
  const scheduleSave = useCallback(
    (nextData: CanvasData) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const targetId = canvasIdRef.current;
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        lastLocalSaveAtRef.current = Date.now();
        void onSave(targetId, nextData);
      }, 260);
    },
    [onSave]
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const commitData = useCallback(
    (updater: (prev: CanvasData) => CanvasData, recordHistory = true) => {
      if (readOnly) return;
      setData((prev) => {
        const next = updater(prev);
        if (recordHistory) {
          historyRef.current.past = [...historyRef.current.past.slice(-49), prev];
          historyRef.current.future = [];
          setHistoryVersion((v) => v + 1);
        }
        scheduleSave(next);
        return next;
      });
    },
    [scheduleSave, readOnly]
  );

  useEffect(() => {
    if (readOnly) {
      setEditingNodeId(null);
      setTool('pan');
    }
  }, [readOnly]);

  // Capture a snapshot before inline text/label/URL/edge-label editing so Cmd+Z undoes edits cleanly
  const beginInlineEdit = useCallback(
    (kind: 'node' | 'edge', id: string) => {
      if (readOnly) return;
      if (!editSnapshotRef.current) {
        editSnapshotRef.current = dataRef.current;
      }
      if (kind === 'node') {
        setEditingNodeId(id);
        setEditingEdgeId(null);
      } else {
        setEditingEdgeId(id);
        setEditingNodeId(null);
      }
    },
    [readOnly]
  );

  const commitInlineEditHistory = useCallback(() => {
    const snap = editSnapshotRef.current;
    editSnapshotRef.current = null;
    if (!snap) return;
    try {
      if (JSON.stringify(snap) === JSON.stringify(dataRef.current)) return;
    } catch {
      // fall through and record
    }
    historyRef.current.past = [...historyRef.current.past.slice(-49), snap];
    historyRef.current.future = [];
    setHistoryVersion((v) => v + 1);
  }, []);

  const exitInlineEdit = useCallback(() => {
    commitInlineEditHistory();
    setEditingNodeId(null);
    setEditingEdgeId(null);
  }, [commitInlineEditHistory]);

  const handleUndo = useCallback(() => {
    const past = historyRef.current.past;
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    historyRef.current.past = past.slice(0, -1);
    historyRef.current.future = [data, ...historyRef.current.future.slice(0, 49)];
    setData(prev);
    scheduleSave(prev);
    setHistoryVersion((v) => v + 1);
  }, [data, scheduleSave]);

  const handleRedo = useCallback(() => {
    const future = historyRef.current.future;
    if (future.length === 0) return;
    const next = future[0];
    historyRef.current.future = future.slice(1);
    historyRef.current.past = [...historyRef.current.past.slice(-49), data];
    setData(next);
    scheduleSave(next);
    setHistoryVersion((v) => v + 1);
  }, [data, scheduleSave]);

  // Coordinate conversions
  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const cam = cameraRef.current;
    return {
      x: (clientX - rect.left - cam.x) / cam.zoom,
      y: (clientY - rect.top - cam.y) / cam.zoom,
    };
  }, []);

  // Zoom anchored cleanly at the center of the viewport (for +/- buttons, Cmd+/-, Cmd+0)
  const zoomAroundViewportCenter = useCallback(
    (value: number, mode: 'multiply' | 'exact' = 'multiply') => {
      const rect = viewportRef.current?.getBoundingClientRect();
      const cx = rect ? rect.width / 2 : 400;
      const cy = rect ? rect.height / 2 : 300;
      setCamera((prev) => {
        const raw = mode === 'exact' ? value : prev.zoom * value;
        const nextZoom = Math.min(Math.max(raw, 0.2), 3);
        const wx = (cx - prev.x) / prev.zoom;
        const wy = (cy - prev.y) / prev.zoom;
        return {
          x: cx - wx * nextZoom,
          y: cy - wy * nextZoom,
          zoom: nextZoom,
        };
      });
    },
    []
  );

  const fitNodesToView = useCallback((targetNodes: CanvasNode[]) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (targetNodes.length === 0) {
      setCamera({ x: rect.width / 2, y: rect.height / 2, zoom: 1 });
      return;
    }
    const box = getNodesBoundingBox(targetNodes);
    if (!box) return;
    const pad = 80;
    const spanW = Math.max(200, box.width + pad * 2);
    const spanH = Math.max(200, box.height + pad * 2);
    const zoom = Math.min(
      1.4,
      Math.max(0.25, Math.min(rect.width / spanW, rect.height / spanH))
    );
    setCamera({
      x: rect.width / 2 - box.centerX * zoom,
      y: rect.height / 2 - box.centerY * zoom,
      zoom,
    });
  }, []);

  const fitAllToView = useCallback(() => {
    fitNodesToView(data.nodes);
  }, [data.nodes, fitNodesToView]);

  const fitSelectionToView = useCallback(() => {
    if (selectedNodeIds.length === 0) {
      fitAllToView();
      return;
    }
    const selSet = new Set(selectedNodeIds);
    const picked = data.nodes.filter((n) => selSet.has(n.id));
    fitNodesToView(picked.length > 0 ? picked : data.nodes);
  }, [selectedNodeIds, data.nodes, fitNodesToView, fitAllToView]);

  // Expand selection to include any nodes visually contained inside selected Group/Frames
  const expandIdsWithGroupChildren = useCallback(
    (nodes: CanvasNode[], ids: string[]): string[] => {
      const carry = new Set(ids);
      for (const id of ids) {
        const grp = nodes.find((n) => n.id === id && n.type === 'group');
        if (!grp) continue;
        for (const candidate of nodes) {
          if (candidate.id === grp.id) continue;
          const cx = candidate.x + candidate.width / 2;
          const cy = candidate.y + candidate.height / 2;
          if (
            cx >= grp.x &&
            cx <= grp.x + grp.width &&
            cy >= grp.y &&
            cy <= grp.y + grp.height
          ) {
            carry.add(candidate.id);
          }
        }
      }
      return Array.from(carry);
    },
    []
  );

  // Center on initial mount
  useEffect(() => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (data.nodes.length > 0) {
      fitAllToView();
    } else {
      setCamera({ x: rect.width / 2, y: rect.height / 2, zoom: 1 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvas.id]);

  // Clear Smart Duplicate memory whenever user switches selection away from last clones
  useEffect(() => {
    const mem = smartDupRef.current;
    if (!mem) return;
    if (
      selectedNodeIds.length !== mem.lastClonedIds.length ||
      !mem.lastClonedIds.every((id) => selectedNodeIds.includes(id))
    ) {
      smartDupRef.current = null;
    }
  }, [selectedNodeIds]);

  // Focus & select a specific node when triggered from Right Inspector Canvas Layers
  useEffect(() => {
    const onFocusNode = (ev: Event) => {
      const detail = (ev as CustomEvent<{ canvasId: string; nodeId: string }>).detail;
      if (!detail || detail.canvasId !== canvas.id) return;
      const target = data.nodes.find((n) => n.id === detail.nodeId);
      if (!target) return;
      setSelectedNodeIds([target.id]);
      setSelectedEdgeId(null);
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return;
      const zoom = Math.max(0.65, Math.min(1.2, cameraRef.current.zoom));
      const cx = target.x + target.width / 2;
      const cy = target.y + target.height / 2;
      setCamera({
        x: rect.width / 2 - cx * zoom,
        y: rect.height / 2 - cy * zoom,
        zoom,
      });
    };
    window.addEventListener('kalem:canvas-focus-node', onFocusNode);
    return () => window.removeEventListener('kalem:canvas-focus-node', onFocusNode);
  }, [canvas.id, data.nodes]);

  // Delete, Smart Duplicate (Figma Cmd+D repeat delta), Copy/Cut/Paste, Z-Order, Nudge
  const deleteSelection = useCallback(() => {
    if (readOnly) return;
    if (selectedNodeIds.length > 0) {
      const dropSet = new Set(selectedNodeIds);
      commitData((prev) => ({
        ...prev,
        nodes: prev.nodes.filter((n) => !dropSet.has(n.id)),
        edges: prev.edges.filter(
          (e) => !dropSet.has(e.fromNode) && !dropSet.has(e.toNode)
        ),
      }));
      setSelectedNodeIds([]);
      setEditingNodeId(null);
      smartDupRef.current = null;
    } else if (selectedEdgeId) {
      commitData((prev) => ({
        ...prev,
        edges: prev.edges.filter((e) => e.id !== selectedEdgeId),
      }));
      setSelectedEdgeId(null);
      setEditingEdgeId(null);
    }
  }, [readOnly, selectedNodeIds, selectedEdgeId, commitData]);

  const duplicateSelection = useCallback(() => {
    if (readOnly || selectedNodeIds.length === 0) return;
    const current = dataRef.current;
    const expandedIds = expandIdsWithGroupChildren(current.nodes, selectedNodeIds);
    const expandedNodes = current.nodes.filter((n) => expandedIds.includes(n.id));
    const box = getNodesBoundingBox(expandedNodes);
    if (!box) return;

    // Figma-style Smart Duplicate: reuse exact repeat delta if user duplicated & moved
    const mem = smartDupRef.current;
    const matchesMem =
      mem &&
      mem.lastClonedIds.length === selectedNodeIds.length &&
      mem.lastClonedIds.every((id) => selectedNodeIds.includes(id));

    const offsetX = matchesMem ? mem.deltaX : Math.round(box.width + 24);
    const offsetY = matchesMem ? mem.deltaY : 0;

    const { clonedNodes, clonedEdges, idMap } = cloneSelectionWithOffset(
      current.nodes,
      current.edges,
      expandedIds,
      offsetX,
      offsetY,
      genId
    );
    if (clonedNodes.length === 0) return;

    commitData((prev) => ({
      ...prev,
      nodes: [...prev.nodes, ...clonedNodes],
      edges: [...prev.edges, ...clonedEdges],
    }));

    const nextSelectedIds = selectedNodeIds
      .map((id) => idMap.get(id))
      .filter((id): id is string => Boolean(id));
    const nextBox = getNodesBoundingBox(clonedNodes);
    smartDupRef.current = {
      lastClonedIds: nextSelectedIds,
      originX: nextBox ? nextBox.minX : box.minX + offsetX,
      originY: nextBox ? nextBox.minY : box.minY + offsetY,
      deltaX: offsetX,
      deltaY: offsetY,
    };
    setSelectedNodeIds(nextSelectedIds);
    setSelectedEdgeId(null);
  }, [readOnly, selectedNodeIds, expandIdsWithGroupChildren, commitData]);

  const copySelectionToClipboard = useCallback(() => {
    if (selectedNodeIds.length === 0) return false;
    const current = dataRef.current;
    const expandedIds = expandIdsWithGroupChildren(current.nodes, selectedNodeIds);
    const idSet = new Set(expandedIds);
    const pickedNodes = current.nodes
      .filter((n) => idSet.has(n.id))
      .map((n) => ({ ...n, crop: n.crop ? { ...n.crop } : undefined }));
    if (pickedNodes.length === 0) return false;
    const pickedEdges = current.edges
      .filter((e) => idSet.has(e.fromNode) && idSet.has(e.toNode))
      .map((e) => ({ ...e }));
    sharedCanvasClipboard = { nodes: pickedNodes, edges: pickedEdges };
    return true;
  }, [selectedNodeIds, expandIdsWithGroupChildren]);

  const pasteFromCanvasClipboard = useCallback(
    (targetWorld?: { x: number; y: number }) => {
      if (readOnly || !sharedCanvasClipboard || sharedCanvasClipboard.nodes.length === 0) {
        return false;
      }
      const clip = sharedCanvasClipboard;
      const box = getNodesBoundingBox(clip.nodes);
      if (!box) return false;

      let offsetX = 28;
      let offsetY = 28;
      if (targetWorld) {
        offsetX = Math.round(targetWorld.x - box.centerX);
        offsetY = Math.round(targetWorld.y - box.centerY);
      } else if (lastCursorWorldRef.current) {
        offsetX = Math.round(lastCursorWorldRef.current.x - box.centerX);
        offsetY = Math.round(lastCursorWorldRef.current.y - box.centerY);
      }

      const { clonedNodes, clonedEdges } = cloneSelectionWithOffset(
        clip.nodes,
        clip.edges,
        clip.nodes.map((n) => n.id),
        offsetX,
        offsetY,
        genId
      );
      if (clonedNodes.length === 0) return false;

      commitData((prev) => ({
        ...prev,
        nodes: [...prev.nodes, ...clonedNodes],
        edges: [...prev.edges, ...clonedEdges],
      }));
      setSelectedNodeIds(clonedNodes.map((n) => n.id));
      setSelectedEdgeId(null);
      return true;
    },
    [readOnly, commitData]
  );

  const handleReorderZOrder = useCallback(
    (action: CanvasZOrderAction) => {
      if (readOnly || selectedNodeIds.length === 0) return;
      commitData((prev) => ({
        ...prev,
        nodes: reorderNodesZOrder(prev.nodes, selectedNodeIds, action),
      }));
    },
    [readOnly, selectedNodeIds, commitData]
  );

  const handleNudgeSelection = useCallback(
    (dx: number, dy: number) => {
      if (readOnly || selectedNodeIds.length === 0) return;
      commitData((prev) => ({
        ...prev,
        nodes: nudgeNodes(prev.nodes, selectedNodeIds, dx, dy),
      }));
    },
    [readOnly, selectedNodeIds, commitData]
  );

  // Figma / Miro-style layout actions (Align, Distribute, Tidy Up, Match Size, Wrap in Group, Array Duplicate)
  const handleAlignSelection = useCallback(
    (alignment: CanvasAlignment) => {
      if (readOnly || selectedNodeIds.length < 2) return;
      commitData((prev) => ({
        ...prev,
        nodes: alignNodes(prev.nodes, selectedNodeIds, alignment),
      }));
    },
    [readOnly, selectedNodeIds, commitData]
  );

  const handleDistributeSelection = useCallback(
    (axis: CanvasDistributeAxis) => {
      if (readOnly || selectedNodeIds.length < 3) return;
      commitData((prev) => ({
        ...prev,
        nodes: distributeNodes(prev.nodes, selectedNodeIds, axis),
      }));
    },
    [readOnly, selectedNodeIds, commitData]
  );

  const handleTidyUpSelection = useCallback(() => {
    if (readOnly || selectedNodeIds.length < 2) return;
    commitData((prev) => ({
      ...prev,
      nodes: tidyUpNodes(prev.nodes, selectedNodeIds, 24),
    }));
    setToolbarPopover(null);
  }, [readOnly, selectedNodeIds, commitData]);

  const handleMatchSizeSelection = useCallback(
    (dimension: CanvasSizeMatchDimension) => {
      if (readOnly || selectedNodeIds.length < 2) return;
      commitData((prev) => ({
        ...prev,
        nodes: matchNodeSizes(prev.nodes, selectedNodeIds, dimension),
      }));
    },
    [readOnly, selectedNodeIds, commitData]
  );

  const handleWrapSelectionInGroup = useCallback(() => {
    if (readOnly || selectedNodeIds.length === 0) return;
    const wrapped = wrapSelectionInGroup(
      dataRef.current.nodes,
      selectedNodeIds,
      genId,
      isEn ? 'Frame' : 'Çerçeve'
    );
    if (!wrapped) return;
    commitData((prev) => ({
      ...prev,
      nodes: [wrapped.groupNode, ...prev.nodes],
    }));
    setSelectedNodeIds([wrapped.groupNode.id]);
    beginInlineEdit('node', wrapped.groupNode.id);
    setToolbarPopover(null);
  }, [readOnly, selectedNodeIds, commitData, isEn, beginInlineEdit]);

  const handleApplyArrayDuplicate = useCallback(
    (override?: { rows: number; cols: number; gapX: number; gapY: number }) => {
      if (readOnly || selectedNodeIds.length === 0) return;
      const cfg = override || arrayConfig;
      const rows = Math.max(1, Math.min(12, Math.floor(cfg.rows || 1)));
      const cols = Math.max(1, Math.min(12, Math.floor(cfg.cols || 1)));
      const gapX = Math.max(0, Math.min(400, Math.round(cfg.gapX || 0)));
      const gapY = Math.max(0, Math.min(400, Math.round(cfg.gapY || 0)));
      if (rows === 1 && cols === 1) {
        setToolbarPopover(null);
        return;
      }

      const current = dataRef.current;
      const expandedIds = expandIdsWithGroupChildren(current.nodes, selectedNodeIds);
      const res = createArrayDuplicates(
        current.nodes,
        current.edges,
        expandedIds,
        { rows, cols, gapX, gapY },
        genId
      );
      if (res.createdNodeIds.length === 0) {
        setToolbarPopover(null);
        return;
      }

      const addedNodes = res.nodes.slice(current.nodes.length);
      const addedEdges = res.edges.slice(current.edges.length);
      commitData((prev) => ({
        ...prev,
        nodes: [...prev.nodes, ...addedNodes],
        edges: [...prev.edges, ...addedEdges],
      }));
      setSelectedNodeIds([...selectedNodeIds, ...res.createdNodeIds]);
      setToolbarPopover(null);
    },
    [readOnly, selectedNodeIds, arrayConfig, expandIdsWithGroupChildren, commitData]
  );

  // Pick image file from Finder via toolbar or context menu
  const handlePickImageForCanvas = useCallback(
    async (targetWorld?: { x: number; y: number }) => {
      if (readOnly) return;
      const picked = await pickAssetFile({ kind: 'image' });
      if (!picked) return;
      const imgUrl = resolveAssetUrl(picked.relativePath);
      const placeWithDims = (natW: number, natH: number) => {
        const maxW = 380;
        const maxH = 340;
        const scale = Math.min(1, maxW / Math.max(1, natW), maxH / Math.max(1, natH));
        const w = Math.max(140, Math.round(natW * scale));
        const h = Math.max(100, Math.round(natH * scale));
        let cx = targetWorld?.x;
        let cy = targetWorld?.y;
        if (cx === undefined || cy === undefined) {
          const rect = viewportRef.current?.getBoundingClientRect();
          const cam = cameraRef.current;
          cx = rect ? (rect.width / 2 - cam.x) / cam.zoom : 0;
          cy = rect ? (rect.height / 2 - cam.y) / cam.zoom : 0;
        }
        const node: CanvasNode = {
          id: genId('image'),
          type: 'image',
          src: picked.relativePath,
          label: picked.fileName,
          x: Math.round(cx - w / 2),
          y: Math.round(cy - h / 2),
          width: w,
          height: h,
          color: 'default',
        };
        commitData((prev) => ({
          ...prev,
          nodes: [...prev.nodes, node],
        }));
        setSelectedNodeIds([node.id]);
        setSelectedEdgeId(null);
        setTool('select');
      };
      const probe = new Image();
      probe.onload = () =>
        placeWithDims(probe.naturalWidth || 320, probe.naturalHeight || 220);
      probe.onerror = () => placeWithDims(320, 220);
      probe.src = imgUrl;
    },
    [readOnly, pickAssetFile, resolveAssetUrl, commitData]
  );

  // Global keyboard shortcuts inside Canvas
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (mode === 'source') return;
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.code === 'Space' && !inInput) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      const keyLow = e.key.toLowerCase();

      // Canvas Search (Cmd/Ctrl+F)
      if (mod && !e.shiftKey && keyLow === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 20);
        return;
      }

      if (mod && keyLow === 'z' && !inInput) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (mod && !e.shiftKey && keyLow === 'd' && !inInput) {
        if (selectedNodeIds.length > 0 && !readOnly) {
          e.preventDefault();
          duplicateSelection();
        }
        return;
      }

      if (mod && !e.shiftKey && keyLow === 'a' && !inInput) {
        e.preventDefault();
        setSelectedNodeIds(dataRef.current.nodes.map((n) => n.id));
        setSelectedEdgeId(null);
        return;
      }

      if (mod && !e.shiftKey && keyLow === 'c' && !inInput) {
        if (selectedNodeIds.length > 0) {
          e.preventDefault();
          copySelectionToClipboard();
        }
        return;
      }

      if (mod && !e.shiftKey && keyLow === 'x' && !inInput) {
        if (selectedNodeIds.length > 0 && !readOnly) {
          e.preventDefault();
          if (copySelectionToClipboard()) {
            deleteSelection();
          }
        }
        return;
      }

      if (mod && !e.shiftKey && keyLow === 'g' && !inInput) {
        if (selectedNodeIds.length > 0 && !readOnly) {
          e.preventDefault();
          handleWrapSelectionInGroup();
        }
        return;
      }

      // Zoom shortcuts: Cmd+0 (100%), Cmd+= / Cmd++ (Zoom in), Cmd+- (Zoom out)
      if (mod && !inInput) {
        if (e.key === '0') {
          e.preventDefault();
          zoomAroundViewportCenter(1, 'exact');
          return;
        }
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          zoomAroundViewportCenter(1.18, 'multiply');
          return;
        }
        if (e.key === '-') {
          e.preventDefault();
          zoomAroundViewportCenter(0.85, 'multiply');
          return;
        }
      }

      if (inInput) return;

      // Arrow keys nudge (1px, or 10px with Shift)
      if (
        selectedNodeIds.length > 0 &&
        !readOnly &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight')
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        handleNudgeSelection(dx, dy);
        return;
      }

      // Z-order shortcuts: ] (forward), [ (backward), Shift+] (front), Shift+[ (back)
      if (selectedNodeIds.length > 0 && !readOnly && (e.key === ']' || e.key === '}' || e.key === '[' || e.key === '{')) {
        e.preventDefault();
        if (e.key === '}') handleReorderZOrder('front');
        else if (e.key === ']') handleReorderZOrder('forward');
        else if (e.key === '{') handleReorderZOrder('back');
        else handleReorderZOrder('backward');
        return;
      }

      // Enter on single selected node -> edit (or Side Peek for file node)
      if (e.key === 'Enter' && selectedNodeIds.length === 1) {
        const node = dataRef.current.nodes.find((n) => n.id === selectedNodeIds[0]);
        if (node) {
          e.preventDefault();
          if (node.type === 'file' && node.file) {
            onPeekNote(node.file);
          } else if (!readOnly) {
            beginInlineEdit('node', node.id);
          }
        }
        return;
      }

      if (e.key === 'Backspace' || e.key === 'Delete') {
        if ((selectedNodeIds.length > 0 || selectedEdgeId) && !readOnly) {
          e.preventDefault();
          deleteSelection();
        }
      } else if (e.key === 'Escape') {
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (toolbarPopover) {
          setToolbarPopover(null);
          return;
        }
        if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery('');
          return;
        }
        exitInlineEdit();
        setSelectedNodeIds([]);
        setSelectedEdgeId(null);
        setNotePickerPos(null);
        setTool(readOnly ? 'pan' : 'select');
      } else if (e.shiftKey && (e.key === '!' || e.code === 'Digit1')) {
        e.preventDefault();
        fitAllToView();
      } else if (e.shiftKey && (e.key === '@' || e.code === 'Digit2')) {
        e.preventDefault();
        fitSelectionToView();
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (tool === 'draw' && !readOnly) {
          if (k === 'p' || k === '1') {
            e.preventDefault();
            updateInkSettings({ tool: 'pen', lastDrawTool: 'pen', visible: true });
            return;
          }
          if (k === 'h' || k === '2') {
            e.preventDefault();
            updateInkSettings({ tool: 'highlighter', lastDrawTool: 'highlighter', visible: true });
            return;
          }
          if (k === 'e' || k === '3') {
            e.preventDefault();
            updateInkSettings({ tool: 'eraser', visible: true });
            return;
          }
        }
        if (k === 'v') setTool('select');
        else if (k === 'h') setTool('pan');
        else if (!readOnly) {
          if (k === 't') setTool('text');
          else if (k === 's') setTool('sticky');
          else if (k === 'r') setTool('shape');
          else if (k === 'g') setTool('group');
          else if (k === 'n') setTool('note');
          else if (k === 'l') setTool('link');
          else if (k === 'c') setTool('connect');
          else if (k === 'p') setTool('draw');
          else if (k === 'i') void handlePickImageForCanvas(lastCursorWorldRef.current || undefined);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    const onEditHistory = (event: Event) => {
      const custom = event as CustomEvent<{
        direction: 'undo' | 'redo';
        activeTabType?: string;
      }>;
      if (custom.defaultPrevented) return;
      const activeEl = document.activeElement as HTMLElement | null;
      const inEditable =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.isContentEditable);
      if (inEditable) return;
      const isCanvasActive =
        (activeEl && viewportRef.current?.contains(activeEl)) ||
        custom.detail?.activeTabType === 'canvas';
      if (!isCanvasActive) return;
      const dir = custom.detail?.direction;
      if (dir === 'undo' && historyRef.current.past.length > 0) {
        custom.preventDefault();
        handleUndo();
      } else if (dir === 'redo' && historyRef.current.future.length > 0) {
        custom.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('kalemlique:edit-history', onEditHistory);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('kalemlique:edit-history', onEditHistory);
    };
  }, [
    mode,
    tool,
    readOnly,
    updateInkSettings,
    handleUndo,
    handleRedo,
    deleteSelection,
    duplicateSelection,
    copySelectionToClipboard,
    handleWrapSelectionInGroup,
    handleNudgeSelection,
    handleReorderZOrder,
    handlePickImageForCanvas,
    zoomAroundViewportCenter,
    beginInlineEdit,
    exitInlineEdit,
    onPeekNote,
    selectedNodeIds,
    selectedEdgeId,
    toolbarPopover,
    contextMenu,
    searchOpen,
    fitAllToView,
    fitSelectionToView,
  ]);

  // Create node at world coordinates
  const createNodeAt = useCallback(
    (
      kind: 'text' | 'sticky' | 'shape' | 'group' | 'link',
      wx: number,
      wy: number
    ) => {
      if (readOnly) return;
      let node: CanvasNode;
      if (kind === 'sticky') {
        node = {
          id: genId('sticky'),
          type: 'text',
          sticky: true,
          x: Math.round(wx - 95),
          y: Math.round(wy - 95),
          width: 190,
          height: 190,
          color: '3',
          text: '',
        };
      } else if (kind === 'shape') {
        node = {
          id: genId('shape'),
          type: 'shape',
          shape: 'rounded',
          x: Math.round(wx - 90),
          y: Math.round(wy - 48),
          width: 180,
          height: 96,
          color: '5',
          text: isEn ? 'Step' : 'Adım',
        };
      } else if (kind === 'group') {
        node = {
          id: genId('group'),
          type: 'group',
          x: Math.round(wx - 200),
          y: Math.round(wy - 140),
          width: 420,
          height: 290,
          color: 'default',
          label: isEn ? 'Frame' : 'Çerçeve',
        };
      } else if (kind === 'link') {
        node = {
          id: genId('link'),
          type: 'link',
          x: Math.round(wx - 125),
          y: Math.round(wy - 48),
          width: 250,
          height: 96,
          color: 'default',
          url: 'https://',
          label: isEn ? 'Web Link' : 'Web Bağlantısı',
        };
      } else {
        node = {
          id: genId('text'),
          type: 'text',
          x: Math.round(wx - 120),
          y: Math.round(wy - 65),
          width: 240,
          height: 130,
          color: 'default',
          text: '',
        };
      }

      commitData((prev) => ({
        ...prev,
        nodes: [...prev.nodes, node],
      }));
      setSelectedNodeIds([node.id]);
      setSelectedEdgeId(null);
      beginInlineEdit('node', node.id);
      setTool('select');
    },
    [readOnly, commitData, isEn, beginInlineEdit]
  );

  const addVaultNoteCard = useCallback(
    (note: NoteSummary, wx: number, wy: number) => {
      if (readOnly) return;
      const node: CanvasNode = {
        id: genId('file'),
        type: 'file',
        file: note.id,
        x: Math.round(wx - 135),
        y: Math.round(wy - 80),
        width: 270,
        height: 165,
        color: 'default',
      };
      commitData((prev) => ({
        ...prev,
        nodes: [...prev.nodes, node],
      }));
      setSelectedNodeIds([node.id]);
      setSelectedEdgeId(null);
      setNotePickerPos(null);
      setNotePickerQuery('');
      setTool('select');
    },
    [readOnly, commitData]
  );

  // Figma/Miro-standard Trackpad Pan + Pinch / Cmd+Wheel Zoom to Cursor
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;

    if (e.ctrlKey || e.metaKey) {
      // Smooth continuous pinch zoom (macOS trackpad sends small deltaY with ctrlKey)
      const clampedDelta = Math.max(-80, Math.min(80, e.deltaY));
      const factor = Math.exp(-clampedDelta * 0.0085);
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      setCamera((prev) => {
        const nextZoom = Math.min(Math.max(prev.zoom * factor, 0.2), 3);
        const wx = (sx - prev.x) / prev.zoom;
        const wy = (sy - prev.y) / prev.zoom;
        return {
          x: sx - wx * nextZoom,
          y: sy - wy * nextZoom,
          zoom: nextZoom,
        };
      });
    } else {
      // Two-finger trackpad swipe or plain mouse wheel -> smooth 2D pan
      setCamera((prev) => ({
        ...prev,
        x: prev.x - e.deltaX,
        y: prev.y - e.deltaY,
      }));
    }
  };

  const addImageFileToCanvas = useCallback(
    (file: File, targetWorld?: { x: number; y: number }) => {
      const reader = new FileReader();
      reader.onload = async () => {
        if (typeof reader.result !== 'string') return;
        const saved = await saveAsset({
          fileName: file.name || `canvas-${Date.now()}.png`,
          base64Data: reader.result,
        });
        const imgUrl = resolveAssetUrl(saved.relativePath);
        const placeWithDims = (natW: number, natH: number) => {
          const maxW = 380;
          const maxH = 340;
          const scale = Math.min(1, maxW / Math.max(1, natW), maxH / Math.max(1, natH));
          const w = Math.max(140, Math.round(natW * scale));
          const h = Math.max(100, Math.round(natH * scale));
          let cx = targetWorld?.x;
          let cy = targetWorld?.y;
          if (cx === undefined || cy === undefined) {
            if (lastCursorWorldRef.current) {
              cx = lastCursorWorldRef.current.x;
              cy = lastCursorWorldRef.current.y;
            } else {
              const rect = viewportRef.current?.getBoundingClientRect();
              const cam = cameraRef.current;
              cx = rect ? (rect.width / 2 - cam.x) / cam.zoom : 0;
              cy = rect ? (rect.height / 2 - cam.y) / cam.zoom : 0;
            }
          }
          const node: CanvasNode = {
            id: genId('image'),
            type: 'image',
            src: saved.relativePath,
            label: saved.fileName,
            x: Math.round(cx - w / 2),
            y: Math.round(cy - h / 2),
            width: w,
            height: h,
            color: 'default',
          };
          commitData((prev) => ({
            ...prev,
            nodes: [...prev.nodes, node],
          }));
          setSelectedNodeIds([node.id]);
          setSelectedEdgeId(null);
          setTool('select');
        };

        const probe = new Image();
        probe.onload = () =>
          placeWithDims(probe.naturalWidth || 320, probe.naturalHeight || 220);
        probe.onerror = () => placeWithDims(320, 220);
        probe.src = imgUrl;
      };
      reader.readAsDataURL(file);
    },
    [saveAsset, resolveAssetUrl, commitData]
  );

  // Cmd+V / Ctrl+V image paste directly onto the Canvas!
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (editingNodeId) return; // let active TipTap card handle its own paste
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      const imageFiles = extractClipboardFiles(e.clipboardData, { imagesOnly: true });
      if (imageFiles.length === 0) return;
      e.preventDefault();
      imageFiles.forEach((file, idx) => {
        const basePt = lastCursorWorldRef.current;
        addImageFileToCanvas(
          file,
          basePt ? { x: basePt.x + idx * 28, y: basePt.y + idx * 28 } : undefined
        );
      });
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [editingNodeId, addImageFileToCanvas]);

  // Drag-and-drop notes from SideBar OR image files from Finder onto Canvas!
  const handleCanvasDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('application/x-terracota-tab')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('application/x-terracota-tab')) return;
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      const imgs = Array.from(files).filter((f) => f.type.startsWith('image/'));
      if (imgs.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        const pt = screenToWorld(e.clientX, e.clientY);
        imgs.forEach((f, idx) =>
          addImageFileToCanvas(f, { x: pt.x + idx * 28, y: pt.y + idx * 28 })
        );
        return;
      }
      // Let non-image external files/folders bubble up to the Vault importer
      return;
    }
    e.preventDefault();
    const pt = screenToWorld(e.clientX, e.clientY);
    const noteId = e.dataTransfer.getData('text/plain');
    if (!noteId) return;
    const found = allNotes.find((n) => n.id === noteId);
    if (!found) return;
    addVaultNoteCard(found, pt.x, pt.y);
  };

  // Canvas Background PointerDown (Pan, Marquee Select, Draw Stroke, or Drop New Tool Node)
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setToolbarPopover(null);
    if (e.button === 1 || tool === 'pan' || spacePressed) {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const startCamX = cameraRef.current.x;
      const startCamY = cameraRef.current.y;
      const onMove = (ev: PointerEvent) => {
        setCamera((prev) => ({
          ...prev,
          x: startCamX + (ev.clientX - startX),
          y: startCamY + (ev.clientY - startY),
        }));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    if (e.button !== 0) return;
    setNotePickerPos(null);

    const world = screenToWorld(e.clientX, e.clientY);

    if (tool === 'text' || tool === 'sticky' || tool === 'shape' || tool === 'group' || tool === 'link') {
      createNodeAt(tool, world.x, world.y);
      return;
    }

    if (tool === 'note') {
      setNotePickerPos({ x: world.x, y: world.y });
      setNotePickerQuery('');
      return;
    }

    if (tool === 'draw') {
      e.preventDefault();
      if (!inkSettings.visible) {
        updateInkSettings({ visible: true });
      }

      // Object Eraser in world space
      if (inkSettings.tool === 'eraser') {
        const hitSet = new Set<string>();
        const checkErase = (wx: number, wy: number) => {
          const radiusWorld = 14 / Math.max(0.25, cameraRef.current.zoom);
          let changed = false;
          for (const st of dataRef.current.strokes || []) {
            if (!hitSet.has(st.id) && hitTestStroke(st, wx, wy, radiusWorld)) {
              hitSet.add(st.id);
              changed = true;
            }
          }
          if (changed) {
            setErasingStrokeIds(new Set(hitSet));
          }
        };

        checkErase(world.x, world.y);

        const onMove = (ev: PointerEvent) => {
          const pt = screenToWorld(ev.clientX, ev.clientY);
          checkErase(pt.x, pt.y);
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          setErasingStrokeIds(new Set());
          if (hitSet.size > 0) {
            commitData((prev) => ({
              ...prev,
              strokes: (prev.strokes || []).filter((st) => !hitSet.has(st.id)),
            }));
          }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        return;
      }

      // Pen or Highlighter with Stylus Pressure Support
      const drawTool: 'pen' | 'highlighter' =
        inkSettings.tool === 'highlighter' ? 'highlighter' : 'pen';
      const strokeId = genId('stroke');
      const isStylus = e.pointerType === 'pen';
      let points: [number, number][] = [
        [Math.round(world.x * 10) / 10, Math.round(world.y * 10) / 10],
      ];
      let pressures: number[] | undefined = isStylus
        ? [e.pressure > 0 ? Math.round(e.pressure * 100) / 100 : 0.5]
        : undefined;

      const strokeObj: CanvasStroke = {
        id: strokeId,
        color: resolveStrokeColor(inkSettings.colorCode, drawTool),
        width:
          drawTool === 'highlighter'
            ? inkSettings.highlighterWidth
            : inkSettings.penWidth,
        tool: drawTool,
        ...(drawTool === 'highlighter' ? { opacity: HIGHLIGHTER_OPACITY } : {}),
        points,
        ...(pressures ? { pressures } : {}),
      };
      setActiveStroke(strokeObj);

      const onMove = (ev: PointerEvent) => {
        const pt = screenToWorld(ev.clientX, ev.clientY);
        const last = points[points.length - 1];
        if (Math.hypot(pt.x - last[0], pt.y - last[1]) < 2.5) return;
        points = [
          ...points,
          [Math.round(pt.x * 10) / 10, Math.round(pt.y * 10) / 10],
        ];
        if (pressures) {
          const p = ev.pressure > 0 ? ev.pressure : 0.5;
          pressures = [...pressures, Math.round(p * 100) / 100];
        }
        setActiveStroke({
          ...strokeObj,
          points,
          ...(pressures ? { pressures } : {}),
        });
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        setActiveStroke(null);
        if (points.length >= 1) {
          commitData((prev) => ({
            ...prev,
            strokes: [
              ...(prev.strokes || []),
              {
                ...strokeObj,
                points,
                ...(pressures ? { pressures } : {}),
              },
            ],
          }));
        }
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // Default Select tool: click clears selection, drag draws Marquee Box
    setEditingNodeId(null);
    setSelectedEdgeId(null);

    const startWorld = world;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const cur = screenToWorld(ev.clientX, ev.clientY);
      if (!moved && Math.hypot(cur.x - startWorld.x, cur.y - startWorld.y) < 4) {
        return;
      }
      moved = true;
      const x = Math.min(startWorld.x, cur.x);
      const y = Math.min(startWorld.y, cur.y);
      const w = Math.abs(cur.x - startWorld.x);
      const h = Math.abs(cur.y - startWorld.y);
      setMarquee({ x, y, w, h });

      const hitIds = data.nodes
        .filter(
          (n) =>
            n.x + n.width >= x &&
            n.x <= x + w &&
            n.y + n.height >= y &&
            n.y <= y + h
        )
        .map((n) => n.id);
      setSelectedNodeIds(hitIds);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setMarquee(null);
      if (!moved) {
        setSelectedNodeIds([]);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Dragging a node (or group + all contained nodes, or multi-selected nodes!)
  const handleNodePointerDown = (
    e: React.PointerEvent,
    node: CanvasNode
  ) => {
    if (tool === 'pan' || spacePressed || tool === 'draw') return;
    e.stopPropagation();

    if (tool === 'connect') {
      startEdgeDrag(e, node, 'right');
      return;
    }

    if (editingNodeId === node.id) return;

    setToolbarPopover(null);
    setSelectedEdgeId(null);
    let activeIds: string[];
    if (e.shiftKey) {
      activeIds = selectedNodeIds.includes(node.id)
        ? selectedNodeIds.filter((id) => id !== node.id)
        : [...selectedNodeIds, node.id];
      setSelectedNodeIds(activeIds);
    } else if (selectedNodeIds.includes(node.id)) {
      activeIds = selectedNodeIds;
    } else {
      activeIds = [node.id];
      setSelectedNodeIds(activeIds);
    }

    if (readOnly) return;

    // If dragging a Group/Frame, automatically carry all nodes inside its bounds!
    const carryIds = new Set(activeIds);
    for (const id of activeIds) {
      const grp = data.nodes.find((n) => n.id === id && n.type === 'group');
      if (!grp) continue;
      for (const candidate of data.nodes) {
        if (candidate.id === grp.id) continue;
        const cx = candidate.x + candidate.width / 2;
        const cy = candidate.y + candidate.height / 2;
        if (
          cx >= grp.x &&
          cx <= grp.x + grp.width &&
          cy >= grp.y &&
          cy <= grp.y + grp.height
        ) {
          carryIds.add(candidate.id);
        }
      }
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const altDuplicate = e.altKey;
    let duplicated = false;
    let activeMovingIds = new Set(carryIds);
    let workingNodes = data.nodes;
    let initialPositions = new Map(
      data.nodes
        .filter((n) => carryIds.has(n.id))
        .map((n) => [n.id, { x: n.x, y: n.y }])
    );
    let moved = false;
    const snapshotBefore = data;

    const onMove = (ev: PointerEvent) => {
      const worldPt = screenToWorld(ev.clientX, ev.clientY);
      lastCursorWorldRef.current = worldPt;
      presenceRef.current?.setCursor(worldPt);
      const rawDx = (ev.clientX - startX) / cameraRef.current.zoom;
      const rawDy = (ev.clientY - startY) / cameraRef.current.zoom;
      if (!moved && Math.hypot(rawDx, rawDy) < 3) return;
      moved = true;

      // Alt/Option + Drag: clone selection in place once drag threshold is crossed
      if (altDuplicate && !duplicated) {
        duplicated = true;
        const idMap = new Map<string, string>();
        const clonedNodes: CanvasNode[] = [];
        for (const origNode of snapshotBefore.nodes) {
          if (!carryIds.has(origNode.id)) continue;
          const nextId = genId(origNode.type);
          idMap.set(origNode.id, nextId);
          clonedNodes.push({
            ...origNode,
            crop: origNode.crop ? { ...origNode.crop } : undefined,
            id: nextId,
          });
        }
        const clonedEdges: CanvasEdge[] = [];
        for (const ed of snapshotBefore.edges) {
          const nf = idMap.get(ed.fromNode);
          const nt = idMap.get(ed.toNode);
          if (nf && nt) {
            clonedEdges.push({
              ...ed,
              id: genId('edge'),
              fromNode: nf,
              toNode: nt,
            });
          }
        }
        activeMovingIds = new Set(clonedNodes.map((n) => n.id));
        initialPositions = new Map(
          clonedNodes.map((n) => [n.id, { x: n.x, y: n.y }])
        );
        workingNodes = [...snapshotBefore.nodes, ...clonedNodes];
        const clonedActiveIds = activeIds
          .map((id) => idMap.get(id))
          .filter((id): id is string => Boolean(id));
        setSelectedNodeIds(clonedActiveIds);
        setData((prev) => ({
          ...prev,
          nodes: [...prev.nodes, ...clonedNodes],
          edges: [...prev.edges, ...clonedEdges],
        }));
      }

      // Compute Smart Alignment Guides (hold Cmd/Ctrl to temporarily bypass snapping)
      const disableSnap = ev.metaKey || ev.ctrlKey;
      const { dx, dy, guides } = disableSnap
        ? { dx: rawDx, dy: rawDy, guides: [] as SmartGuide[] }
        : computeSmartGuides(
            workingNodes,
            activeMovingIds,
            rawDx,
            rawDy,
            initialPositions,
            cameraRef.current.zoom
          );

      setSmartGuides(guides);

      setData((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => {
          const orig = initialPositions.get(n.id);
          if (!orig) return n;
          return {
            ...n,
            x: Math.round(orig.x + dx),
            y: Math.round(orig.y + dy),
          };
        }),
      }));
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setSmartGuides([]);
      if (moved) {
        historyRef.current.past = [...historyRef.current.past.slice(-49), snapshotBefore];
        historyRef.current.future = [];
        setHistoryVersion((v) => v + 1);
        setData((latest) => {
          scheduleSave(latest);
          return latest;
        });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Resizing a node from bottom-right corner handle
  const handleResizePointerDown = (
    e: React.PointerEvent,
    node: CanvasNode
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = node.width;
    const startH = node.height;
    const snapshotBefore = data;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / cameraRef.current.zoom;
      const dy = (ev.clientY - startY) / cameraRef.current.zoom;
      if (!moved && Math.hypot(dx, dy) < 2) return;
      moved = true;
      const nextW = Math.max(110, Math.round(startW + dx));
      const nextH = Math.max(64, Math.round(startH + dy));
      setData((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === node.id ? { ...n, width: nextW, height: nextH } : n
        ),
      }));
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) {
        historyRef.current.past = [...historyRef.current.past.slice(-49), snapshotBefore];
        historyRef.current.future = [];
        setHistoryVersion((v) => v + 1);
        setData((latest) => {
          scheduleSave(latest);
          return latest;
        });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Dragging a connector arrow from any node anchor handle to another node
  const startEdgeDrag = (
    e: React.PointerEvent,
    fromNode: CanvasNode,
    fromSide: CanvasEdgeSide
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const anchor = getAnchorPoint(fromNode, fromSide);
    setConnecting({
      fromNodeId: fromNode.id,
      fromSide,
      cursorX: anchor.x,
      cursorY: anchor.y,
    });

    const onMove = (ev: PointerEvent) => {
      const pt = screenToWorld(ev.clientX, ev.clientY);
      setConnecting({
        fromNodeId: fromNode.id,
        fromSide,
        cursorX: pt.x,
        cursorY: pt.y,
      });
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const pt = screenToWorld(ev.clientX, ev.clientY);
      setConnecting(null);

      // Find topmost target node under cursor (excluding self)
      const candidates = [...data.nodes]
        .reverse()
        .filter(
          (n) =>
            n.id !== fromNode.id &&
            pt.x >= n.x - 14 &&
            pt.x <= n.x + n.width + 14 &&
            pt.y >= n.y - 14 &&
            pt.y <= n.y + n.height + 14
        );
      const target = candidates.find((n) => n.type !== 'group') || candidates[0];
      if (!target) return;

      const { toSide } = pickBestSides(fromNode, target);
      const newEdge: CanvasEdge = {
        id: genId('edge'),
        fromNode: fromNode.id,
        fromSide,
        toNode: target.id,
        toSide,
        toEnd: 'arrow',
        fromEnd: 'none',
      };
      commitData((prev) => ({
        ...prev,
        edges: [...prev.edges, newEdge],
      }));
      setSelectedEdgeId(newEdge.id);
      setSelectedNodeIds([]);
      if (tool === 'connect') setTool('select');
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Ordered nodes: Groups always render behind regular nodes
  const sortedNodes = useMemo(() => {
    const groups = data.nodes.filter((n) => n.type === 'group');
    const others = data.nodes.filter((n) => n.type !== 'group');
    return [...groups, ...others];
  }, [data.nodes]);

  const nodeMap = useMemo(
    () => new Map(data.nodes.map((n) => [n.id, n])),
    [data.nodes]
  );

  const noteLookup = useMemo(
    () => new Map(allNotes.map((n) => [n.id, n])),
    [allNotes]
  );

  const selectedNodes = useMemo(
    () => data.nodes.filter((n) => selectedNodeIds.includes(n.id)),
    [data.nodes, selectedNodeIds]
  );

  const selectedEdge = useMemo(
    () => data.edges.find((e) => e.id === selectedEdgeId) || null,
    [data.edges, selectedEdgeId]
  );

  const remoteSelectionByNodeId = useMemo(() => {
    const map = new Map<string, CanvasRemotePeer[]>();
    for (const peer of remotePeers) {
      for (const nid of peer.selectedNodeIds) {
        const list = map.get(nid);
        if (list) list.push(peer);
        else map.set(nid, [peer]);
      }
    }
    return map;
  }, [remotePeers]);

  const jumpToPeer = useCallback(
    (peer: CanvasRemotePeer) => {
      const vp = viewportRef.current?.getBoundingClientRect();
      if (!vp) return;
      let target: { x: number; y: number } | null = peer.cursor;
      if (!target && peer.selectedNodeIds.length > 0) {
        const n = nodeMap.get(peer.selectedNodeIds[0]);
        if (n) {
          target = { x: n.x + n.width / 2, y: n.y + n.height / 2 };
        }
      }
      if (!target) return;
      setCamera((prev) => ({
        ...prev,
        x: vp.width / 2 - target!.x * prev.zoom,
        y: vp.height / 2 - target!.y * prev.zoom,
      }));
    },
    [nodeMap]
  );

  const filteredNotesForPicker = useMemo(() => {
    const q = notePickerQuery.trim().toLowerCase();
    if (!q) return allNotes.slice(0, 12);
    return allNotes
      .filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.folder.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
      )
      .slice(0, 12);
  }, [allNotes, notePickerQuery]);

  // Mini-map bounds
  const miniMapMetrics = useMemo(() => {
    const mapW = 148;
    const mapH = 92;
    if (data.nodes.length === 0) {
      return { mapW, mapH, minX: -400, minY: -300, scale: 0.14 };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of data.nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    const pad = 160;
    minX -= pad;
    minY -= pad;
    maxX += pad;
    maxY += pad;
    const scale = Math.min(mapW / Math.max(1, maxX - minX), mapH / Math.max(1, maxY - minY));
    return { mapW, mapH, minX, minY, scale };
  }, [data.nodes]);

  const gridSize = 24 * camera.zoom;
  const cursorClass =
    spacePressed || tool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : tool === 'draw' || tool === 'connect' || tool !== 'select'
        ? 'cursor-crosshair'
        : 'cursor-default';

  const toolItems: {
    id: CanvasTool;
    label: string;
    shortcut: string;
    Icon: React.FC<{ size?: number }>;
  }[] = [
    { id: 'select', label: isEn ? 'Select / Move' : 'Seç / Taşı', shortcut: 'V', Icon: MousePointer2 },
    { id: 'pan', label: isEn ? 'Pan (Hand)' : 'Kaydır (El)', shortcut: 'H', Icon: Hand },
    { id: 'text', label: isEn ? 'Text Card' : 'Metin Kartı', shortcut: 'T', Icon: Type },
    { id: 'sticky', label: isEn ? 'Sticky Note' : 'Yapışkan Not', shortcut: 'S', Icon: StickyNote },
    { id: 'shape', label: isEn ? 'Diagram Shape' : 'Diyagram Şekli', shortcut: 'R', Icon: Square },
    { id: 'group', label: isEn ? 'Frame / Group' : 'Çerçeve / Grup', shortcut: 'G', Icon: Frame },
    { id: 'note', label: isEn ? 'Embed Vault Note' : 'Vault Notu Göm', shortcut: 'N', Icon: FileText },
    { id: 'link', label: isEn ? 'Web Link' : 'Web Bağlantısı', shortcut: 'L', Icon: Link2 },
    { id: 'connect', label: isEn ? 'Connector Arrow' : 'Bağlantı Oku', shortcut: 'C', Icon: Spline },
    { id: 'draw', label: isEn ? 'Freehand Draw' : 'Serbest Çizim', shortcut: 'P', Icon: PenTool },
  ];

  const flushPendingSourceSave = useCallback(() => {
    if (sourceSaveTimerRef.current) {
      window.clearTimeout(sourceSaveTimerRef.current);
      sourceSaveTimerRef.current = null;
    }
    const pending = pendingSourceSaveRef.current;
    pendingSourceSaveRef.current = null;
    if (pending) {
      pending();
    }
  }, []);

  useEffect(() => {
    if (Date.now() - lastLocalSourceEditRef.current < 650 && pendingSourceSaveRef.current) {
      return;
    }
    const serialized = serializeCanvasSource(data, sourceFormat);
    setRawSource((prev) => (prev === serialized ? prev : serialized));
    setSourceError(null);
  }, [data, sourceFormat]);

  useEffect(() => {
    if (mode !== 'source') {
      flushPendingSourceSave();
    }
  }, [mode, flushPendingSourceSave]);

  useEffect(() => {
    return () => {
      flushPendingSourceSave();
    };
  }, [flushPendingSourceSave]);

  const handleSourceChange = useCallback(
    (nextRaw: string) => {
      if (readOnly) return;
      setRawSource(nextRaw);
      lastLocalSourceEditRef.current = Date.now();
      const parsed = parseCanvasSource(nextRaw, sourceFormat);
      if (!parsed.ok) {
        setSourceError(parsed.error);
        if (sourceSaveTimerRef.current) {
          window.clearTimeout(sourceSaveTimerRef.current);
          sourceSaveTimerRef.current = null;
        }
        pendingSourceSaveRef.current = null;
        return;
      }
      setSourceError(null);
      if (sourceSaveTimerRef.current) {
        window.clearTimeout(sourceSaveTimerRef.current);
      }
      const nextData = parsed.data;
      const run = () => {
        pendingSourceSaveRef.current = null;
        commitData(() => nextData);
      };
      pendingSourceSaveRef.current = run;
      sourceSaveTimerRef.current = window.setTimeout(() => {
        sourceSaveTimerRef.current = null;
        run();
      }, 400);
    },
    [readOnly, sourceFormat, commitData]
  );

  const handleSourceFormatChange = useCallback(
    (nextFormat: SourceFormatOption) => {
      if (nextFormat === sourceFormat) return;
      flushPendingSourceSave();
      const parsed = parseCanvasSource(rawSource, sourceFormat);
      const sourceData = parsed.ok ? parsed.data : data;
      setSourceFormat(nextFormat);
      setRawSource(serializeCanvasSource(sourceData, nextFormat));
      setSourceError(null);
    },
    [sourceFormat, rawSource, data, flushPendingSourceSave]
  );

  // Keep lint happy on historyVersion used to track Undo/Redo stack updates
  void historyVersion;

  if (mode === 'source') {
    return (
      <RawSourceEditor
        label={
          sourceFormat === 'yaml'
            ? isEn
              ? 'Canvas YAML Source'
              : 'Canvas YAML Kaynağı'
            : isEn
              ? 'Canvas JSON Source'
              : 'Canvas JSON Kaynağı'
        }
        pathLabel={canvas.path}
        value={rawSource}
        readOnly={readOnly}
        error={sourceError}
        formatToggle={{
          format: sourceFormat,
          onChangeFormat: handleSourceFormatChange,
        }}
        onChange={handleSourceChange}
      />
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full w-full overflow-hidden bg-[var(--vsc-editor-bg)] relative select-none notion-font-sans">
      {/* Infinite Canvas Viewport */}
      <div
        ref={viewportRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={(e) => {
          const pt = screenToWorld(e.clientX, e.clientY);
          lastCursorWorldRef.current = pt;
          presenceRef.current?.setCursor(pt);
        }}
        onPointerLeave={() => {
          presenceRef.current?.setCursor(null);
        }}
        onWheel={handleWheel}
        data-canvas-viewport="true"
        onDragOver={handleCanvasDragOver}
        onDrop={handleCanvasDrop}
        className={`flex-1 relative overflow-hidden ${cursorClass}`}
        style={{
          backgroundImage:
            gridSize >= 10
              ? 'radial-gradient(circle, var(--vsc-border-strong) 1px, transparent 1px)'
              : undefined,
          backgroundSize: `${gridSize}px ${gridSize}px`,
          backgroundPosition: `${camera.x}px ${camera.y}px`,
        }}
      >
        {/* World Transform Layer */}
        <div
          style={{
            transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`,
            transformOrigin: '0 0',
          }}
          className="absolute inset-0 pointer-events-none"
        >
          {/* SVG Layer: Edges + Live Connecting Line + Freehand Miro Strokes */}
          <svg
            className="overflow-visible absolute top-0 left-0 w-1 h-1"
            style={{ pointerEvents: 'none' }}
          >
            <defs>
              {CANVAS_COLORS.map((c) => (
                <marker
                  key={c.code}
                  id={`canvas-arrow-${c.code}`}
                  markerWidth="8"
                  markerHeight="8"
                  refX="7"
                  refY="4"
                  orient="auto"
                >
                  <path d="M 0 1 L 7 4 L 0 7 z" fill={c.stroke} />
                </marker>
              ))}
              <marker
                id="canvas-arrow-accent"
                markerWidth="8"
                markerHeight="8"
                refX="7"
                refY="4"
                orient="auto"
              >
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--accent)" />
              </marker>
            </defs>

            {/* Saved Freehand Strokes (Highlighters first, then Pen strokes) */}
            {inkSettings.visible && (
              <>
                {(data.strokes || [])
                  .filter((st) => st.tool === 'highlighter')
                  .map((st) => (
                    <InkStrokePath
                      key={st.id}
                      stroke={st}
                      dimmed={erasingStrokeIds.has(st.id)}
                    />
                  ))}
                {(data.strokes || [])
                  .filter((st) => st.tool !== 'highlighter')
                  .map((st) => (
                    <InkStrokePath
                      key={st.id}
                      stroke={st}
                      dimmed={erasingStrokeIds.has(st.id)}
                    />
                  ))}
                {activeStroke && <InkStrokePath stroke={activeStroke} />}
              </>
            )}

            {/* Connectors (Edges) */}
            {data.edges.map((edge) => {
              const fromNode = nodeMap.get(edge.fromNode);
              const toNode = nodeMap.get(edge.toNode);
              if (!fromNode || !toNode) return null;
              const auto = pickBestSides(fromNode, toNode);
              const fSide = edge.fromSide || auto.fromSide;
              const tSide = edge.toSide || auto.toSide;
              const p1 = getAnchorPoint(fromNode, fSide);
              const p2 = getAnchorPoint(toNode, tSide);
              const { path, midX, midY } = buildBezierEdgePath(p1, fSide, p2, tSide);
              const isSelected = selectedEdgeId === edge.id;
              const colorMeta = getColorMeta(edge.color);
              const markerKey = isSelected ? 'accent' : colorMeta.code;

              return (
                <g key={edge.id} style={{ pointerEvents: 'auto' }}>
                  {/* Wide invisible hit target for easy clicking */}
                  <path
                    d={path}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    className="cursor-pointer"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedEdgeId(edge.id);
                      setSelectedNodeIds([]);
                      setEditingNodeId(null);
                    }}
                  />
                  <path
                    d={path}
                    fill="none"
                    stroke={isSelected ? 'var(--accent)' : colorMeta.stroke}
                    strokeWidth={isSelected ? 2.4 : 1.7}
                    strokeDasharray={edge.dashed ? '6 5' : undefined}
                    markerEnd={
                      edge.toEnd !== 'none' ? `url(#canvas-arrow-${markerKey})` : undefined
                    }
                    markerStart={
                      edge.fromEnd === 'arrow' ? `url(#canvas-arrow-${markerKey})` : undefined
                    }
                    className="pointer-events-none"
                  />
                  {edge.label && (
                    <g
                      transform={`translate(${midX}, ${midY})`}
                      className="cursor-pointer"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedEdgeId(edge.id);
                        setSelectedNodeIds([]);
                      }}
                    >
                      <rect
                        x={-(edge.label.length * 3.8 + 10)}
                        y={-11}
                        width={edge.label.length * 7.6 + 20}
                        height={22}
                        rx={6}
                        fill="var(--vsc-elevated)"
                        stroke={isSelected ? 'var(--accent)' : 'var(--vsc-border-strong)'}
                        strokeWidth={1}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="var(--text-primary)"
                        fontSize={11}
                        fontWeight={500}
                      >
                        {edge.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Smart Alignment Guides while dragging nodes */}
            {smartGuides.length > 0 &&
              smartGuides.map((g, idx) => {
                const sw = 1.25 / Math.max(0.25, camera.zoom);
                const dash = `${4 / Math.max(0.25, camera.zoom)} ${3 / Math.max(0.25, camera.zoom)}`;
                return g.orientation === 'vertical' ? (
                  <line
                    key={`sg-v-${idx}`}
                    x1={g.pos}
                    y1={g.from}
                    x2={g.pos}
                    y2={g.to}
                    stroke="var(--accent)"
                    strokeWidth={sw}
                    strokeDasharray={dash}
                    opacity={0.85}
                  />
                ) : (
                  <line
                    key={`sg-h-${idx}`}
                    x1={g.from}
                    y1={g.pos}
                    x2={g.to}
                    y2={g.pos}
                    stroke="var(--accent)"
                    strokeWidth={sw}
                    strokeDasharray={dash}
                    opacity={0.85}
                  />
                );
              })}

            {/* Live Rubber-Band Connector Preview */}
            {connecting && (() => {
              const fromNode = nodeMap.get(connecting.fromNodeId);
              if (!fromNode) return null;
              const p1 = getAnchorPoint(fromNode, connecting.fromSide);
              const p2 = { x: connecting.cursorX, y: connecting.cursorY };
              const { path } = buildBezierEdgePath(
                p1,
                connecting.fromSide,
                p2,
                connecting.fromSide === 'right'
                  ? 'left'
                  : connecting.fromSide === 'left'
                    ? 'right'
                    : connecting.fromSide === 'bottom'
                      ? 'top'
                      : 'bottom'
              );
              return (
                <path
                  d={path}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  markerEnd="url(#canvas-arrow-accent)"
                />
              );
            })()}
          </svg>

          {/* Nodes Layer */}
          {sortedNodes.map((node) => {
            const isSelected = selectedNodeIds.includes(node.id);
            const isEditing = editingNodeId === node.id;
            const colorMeta = getColorMeta(node.color);
            const isGroup = node.type === 'group';
            const isShape = node.type === 'shape';
            const isFile = node.type === 'file';
            const isLink = node.type === 'link';
            const isImage = node.type === 'image';
            const isSticky = Boolean(node.sticky);
            const linkedNote = isFile && node.file ? noteLookup.get(node.file) : undefined;
            const remoteSelectors = remoteSelectionByNodeId.get(node.id);
            const remoteColor = remoteSelectors?.[0]?.color;

            const shapeRadius =
              isShape && node.shape === 'circle'
                ? '9999px'
                : isShape && node.shape === 'pill'
                  ? '9999px'
                  : isShape && node.shape === 'rect'
                    ? '4px'
                    : isSticky
                      ? '2px'
                      : '12px';

            const stickyBg =
              STICKY_PAPER_COLORS[node.color || '3'] || STICKY_PAPER_COLORS['3'];

            return (
              <div
                key={node.id}
                onPointerDown={(e) => handleNodePointerDown(e, node)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (isFile && linkedNote) {
                    onOpenNote(linkedNote.id);
                  } else if (!isImage) {
                    setEditingNodeId(node.id);
                    setSelectedNodeIds([node.id]);
                  }
                }}
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.width,
                  height: node.height,
                  borderRadius: isShape && node.shape === 'diamond' ? '10px' : shapeRadius,
                  backgroundColor: isSticky
                    ? stickyBg
                    : isImage
                      ? 'var(--vsc-elevated)'
                      : isGroup
                        ? node.color && node.color !== 'default'
                          ? colorMeta.bg
                          : 'var(--vsc-sidebar-bg)'
                        : colorMeta.bg,
                  borderColor: isSelected
                    ? 'var(--accent)'
                    : remoteColor || colorMeta.border,
                  boxShadow: isSticky
                    ? remoteColor && !isSelected
                      ? `0 0 0 2px ${remoteColor}`
                      : undefined
                    : isSelected
                      ? '0 0 0 1px var(--accent)'
                      : remoteColor
                        ? `0 0 0 2px ${remoteColor}`
                        : 'var(--shadow-sm)',
                }}
                className={`group/node absolute pointer-events-auto border transition-shadow ${
                  isSticky ? 'terracota-sticky-note' : ''
                } ${isGroup ? 'border-dashed opacity-90' : 'border-solid'} ${
                  isSelected ? 'ring-2 ring-[var(--accent)]/45' : ''
                }`}
              >
                {/* Remote Collaborator Selection Badge */}
                {remoteSelectors && remoteSelectors.length > 0 && (
                  <div
                    style={{
                      transform: `scale(${1 / Math.max(0.45, Math.min(1.2, camera.zoom))})`,
                      transformOrigin: 'bottom right',
                    }}
                    className="absolute -top-6 right-0 z-30 flex items-center gap-1 pointer-events-none select-none"
                  >
                    {remoteSelectors.map((peer) => (
                      <span
                        key={`sel-${peer.clientId}`}
                        style={{ backgroundColor: peer.color }}
                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-white whitespace-nowrap shadow-sm"
                      >
                        {peer.name}
                      </span>
                    ))}
                  </div>
                )}
                {/* GROUP / MIRO FRAME */}
                {isGroup && (
                  <div className="absolute -top-7 left-0 flex items-center gap-1.5">
                    {isEditing ? (
                      <input
                        autoFocus
                        type="text"
                        value={node.label || ''}
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          commitData(
                            (prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) =>
                                n.id === node.id ? { ...n, label: e.target.value } : n
                              ),
                            }),
                            false
                          )
                        }
                        onBlur={() => setEditingNodeId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') setEditingNodeId(null);
                        }}
                        className="px-2 py-0.5 rounded bg-[var(--vsc-elevated)] border border-[var(--accent)] text-xs font-semibold text-[var(--text-primary)] outline-none"
                      />
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-[var(--vsc-elevated)]/90 border border-[var(--vsc-border)] text-[11.5px] font-semibold text-[var(--text-secondary)]">
                        {node.label || (isEn ? 'Frame' : 'Çerçeve')}
                      </span>
                    )}
                  </div>
                )}

                {/* EMBEDDED VAULT NOTE CARD (Obsidian JSON Canvas file node) */}
                {isFile && (
                  <div className="w-full h-full flex flex-col overflow-hidden rounded-[11px]">
                    <div className="px-3 py-2 border-b border-[var(--vsc-border)] flex items-center justify-between gap-2 bg-[var(--vsc-sidebar-bg)]/60 shrink-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <AppIcon
                          icon={linkedNote?.icon}
                          fallback="file-text"
                          size={13}
                          className="text-[var(--text-secondary)]"
                        />
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {linkedNote?.title || node.file?.replace(/\.md$/i, '') || (isEn ? 'Note' : 'Not')}
                        </span>
                      </div>
                      {linkedNote && (
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenNote(linkedNote.id);
                          }}
                          className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer outline-none shrink-0"
                          title={isEn ? 'Open note' : 'Notu aç'}
                        >
                          <ExternalLink size={11} />
                        </button>
                      )}
                    </div>
                    <div className="flex-1 p-3 overflow-hidden flex flex-col justify-between gap-2">
                      <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed line-clamp-4">
                        {linkedNote?.excerpt ||
                          (isEn
                            ? 'Note content is empty or not found.'
                            : 'Not içeriği boş veya bulunamadı.')}
                      </p>
                      <div className="flex items-center justify-between text-[10px] font-mono-code text-[var(--text-muted)]">
                        <span className="truncate">
                          {linkedNote?.folder || (isEn ? 'Root Vault' : 'Kök Vault')}
                        </span>
                        {linkedNote && (
                          <span>
                            {linkedNote.wordCount}{' '}
                            {isEn
                              ? linkedNote.wordCount === 1
                                ? 'word'
                                : 'words'
                              : 'kelime'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* PASTED / DROPPED IMAGE CARD (with Non-Destructive Crop & Editable Caption) */}
                {isImage && node.src && (
                  <div className="w-full h-full flex flex-col rounded-[11px] overflow-hidden bg-[var(--vsc-sidebar-bg)]">
                    <div className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">
                      <CroppedImage
                        src={resolveAssetUrl(node.src)}
                        alt={node.caption || node.label || (isEn ? 'Canvas image' : 'Canvas görseli')}
                        crop={node.crop}
                        fillContainer
                        className="pointer-events-none"
                      />
                    </div>
                    {(isEditing || node.caption) && (
                      <div
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => e.stopPropagation()}
                        className="shrink-0 px-2.5 py-1.5 border-t border-[var(--vsc-border)] bg-[var(--vsc-elevated)]/90"
                      >
                        {isEditing ? (
                          <input
                            autoFocus
                            type="text"
                            value={node.caption || ''}
                            onChange={(e) =>
                              commitData(
                                (prev) => ({
                                  ...prev,
                                  nodes: prev.nodes.map((n) =>
                                    n.id === node.id
                                      ? { ...n, caption: e.target.value }
                                      : n
                                  ),
                                }),
                                false
                              )
                            }
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key === 'Enter' || e.key === 'Escape') {
                                setEditingNodeId(null);
                              }
                            }}
                            onBlur={() => setEditingNodeId(null)}
                            placeholder={isEn ? 'Write a caption...' : 'Alt metin yaz...'}
                            className="w-full bg-transparent text-center text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                          />
                        ) : (
                          <div
                            onClick={() => setEditingNodeId(node.id)}
                            className="text-center text-[11.5px] text-[var(--text-secondary)] truncate cursor-text hover:text-[var(--text-primary)]"
                            title={isEn ? 'Click to edit caption' : 'Alt metni düzenlemek için tıkla'}
                          >
                            {node.caption}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* WEB LINK CARD */}
                {isLink && (
                  <div className="w-full h-full p-3 flex flex-col justify-between gap-1.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] truncate">
                        <Link2 size={12} className="text-[var(--accent)] shrink-0" />
                        <span className="truncate">{node.label || (isEn ? 'Link' : 'Bağlantı')}</span>
                      </span>
                      {node.url && /^https?:\/\//i.test(node.url) && (
                        <a
                          href={node.url}
                          target="_blank"
                          rel="noreferrer"
                          onPointerDown={(e) => e.stopPropagation()}
                          className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--accent)]"
                          title={isEn ? 'Open in browser' : 'Tarayıcıda aç'}
                        >
                          <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                    {isEditing ? (
                      <input
                        autoFocus
                        type="url"
                        value={node.url || ''}
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          commitData(
                            (prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) =>
                                n.id === node.id
                                  ? {
                                      ...n,
                                      url: e.target.value,
                                      label:
                                        e.target.value
                                          .replace(/^https?:\/\//i, '')
                                          .split('/')[0] || (isEn ? 'Link' : 'Bağlantı'),
                                    }
                                  : n
                              ),
                            }),
                            false
                          )
                        }
                        onBlur={() => setEditingNodeId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') setEditingNodeId(null);
                        }}
                        placeholder="https://..."
                        className="w-full px-2 py-1 rounded bg-[var(--vsc-bg)]/60 border border-[var(--accent)] text-xs text-[var(--text-primary)] outline-none"
                      />
                    ) : (
                      <div className="text-[11px] font-mono-code text-[var(--text-muted)] truncate">
                        {node.url || (isEn ? 'Double-click to edit URL' : 'URL düzenlemek için çift tıkla')}
                      </div>
                    )}
                  </div>
                )}

                {/* TEXT CARD / MIRO STICKY NOTE / MIRO DIAGRAM SHAPE (Rich TipTap + Selection Bubble) */}
                {(node.type === 'text' || isShape) && (
                  <div
                    className={`w-full h-full flex ${
                      isSticky ? 'px-3.5 pt-5 pb-4' : 'p-3'
                    } ${
                      isShape
                        ? 'items-center justify-center text-center'
                        : 'flex-col items-stretch'
                    } overflow-hidden`}
                  >
                    {isShape && node.shape === 'diamond' && (
                      <Diamond
                        size={14}
                        className="absolute top-2 left-2 text-[var(--text-muted)] opacity-50 pointer-events-none"
                      />
                    )}
                    <CanvasRichText
                      value={node.text || ''}
                      isEditing={isEditing}
                      centered={isShape}
                      placeholder={
                        node.sticky
                          ? isEn
                            ? 'Double-click to write…'
                            : 'Çift tıkla yaz…'
                          : isEn
                            ? 'Double-click to write text…'
                            : 'Metin yazmak için çift tıkla…'
                      }
                      onChange={(nextMd) =>
                        commitData(
                          (prev) => ({
                            ...prev,
                            nodes: prev.nodes.map((n) =>
                              n.id === node.id ? { ...n, text: nextMd } : n
                            ),
                          }),
                          false
                        )
                      }
                      onExitEdit={() => setEditingNodeId(null)}
                      onTurnIntoPage={onTurnIntoPage}
                    />
                  </div>
                )}

                {/* 4 Connection Anchor Handles (Miro & Obsidian style) */}
                {!isGroup && (
                  <>
                    {(
                      [
                        { side: 'top' as const, cls: '-top-1.5 left-1/2 -translate-x-1/2' },
                        { side: 'right' as const, cls: 'top-1/2 -right-1.5 -translate-y-1/2' },
                        { side: 'bottom' as const, cls: '-bottom-1.5 left-1/2 -translate-x-1/2' },
                        { side: 'left' as const, cls: 'top-1/2 -left-1.5 -translate-y-1/2' },
                      ] as const
                    ).map(({ side, cls }) => (
                      <button
                        key={side}
                        type="button"
                        onPointerDown={(e) => startEdgeDrag(e, node, side)}
                        title={isEn ? 'Drag to connect' : 'Bağlantı çek'}
                        className={`absolute ${cls} w-3 h-3 rounded-full bg-[var(--vsc-elevated)] border-2 border-[var(--accent)] opacity-0 group-hover/node:opacity-100 ${
                          isSelected ? '!opacity-100' : ''
                        } hover:scale-125 transition cursor-crosshair z-20 outline-none`}
                      />
                    ))}
                  </>
                )}

                {/* Bottom-Right Resize Handle */}
                <div
                  onPointerDown={(e) => handleResizePointerDown(e, node)}
                  title={isEn ? 'Resize' : 'Boyutlandır'}
                  className={`absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-[var(--vsc-elevated)] border-[1.5px] border-[var(--accent)] cursor-nwse-resize z-20 transition-opacity ${
                    isSelected ? 'opacity-100' : 'opacity-0 group-hover/node:opacity-70'
                  }`}
                />
              </div>
            );
          })}

          {/* World-Space Marquee Selection Box */}
          {marquee && (
            <div
              style={{
                left: marquee.x,
                top: marquee.y,
                width: marquee.w,
                height: marquee.h,
                backgroundColor: 'var(--accent-soft)',
              }}
              className="absolute border border-[var(--accent)] rounded-[3px] pointer-events-none"
            />
          )}

          {/* Live Multiuser Remote Cursors (World-Space, Zoom-Invariant Figma/Miro Style) */}
          {remotePeers.map((peer) => {
            if (!peer.cursor) return null;
            return (
              <div
                key={`remote-cursor-${peer.clientId}`}
                style={{
                  transform: `translate3d(${peer.cursor.x}px, ${peer.cursor.y}px, 0) scale(${1 / Math.max(0.2, camera.zoom)})`,
                  transformOrigin: '0 0',
                  transition: 'transform 65ms linear',
                }}
                className="absolute top-0 left-0 z-40 pointer-events-none select-none will-change-transform"
              >
                <svg
                  width="18"
                  height="20"
                  viewBox="0 0 18 20"
                  fill="none"
                  className="drop-shadow-[0_1px_3px_rgba(0,0,0,0.35)]"
                >
                  <path
                    d="M1.5 1.5L15.5 9.2L9.2 11.1L6.6 17.5L1.5 1.5Z"
                    fill={peer.color}
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                </svg>
                <div
                  style={{ backgroundColor: peer.color }}
                  className="ml-3.5 -mt-1.5 inline-flex items-center px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold text-white whitespace-nowrap shadow-sm"
                >
                  {peer.name}
                </div>
              </div>
            );
          })}
        </div>

        {/* Top-Right Active Canvas Collaborators Pill (click to jump to peer cursor) */}
        {remotePeers.length > 0 && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{ boxShadow: 'var(--shadow-sm)' }}
            className="absolute top-3.5 right-3.5 z-30 flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-[11px]"
          >
            {remotePeers.map((peer) => {
              const canJump = Boolean(peer.cursor || peer.selectedNodeIds.length > 0);
              return (
                <button
                  key={`peer-pill-${peer.clientId}`}
                  type="button"
                  disabled={!canJump}
                  onClick={() => jumpToPeer(peer)}
                  title={
                    canJump
                      ? isEn
                        ? `Focus on ${peer.name}'s location`
                        : `${peer.name} konumuna odaklan`
                      : isEn
                        ? `${peer.name} is online on this canvas`
                        : `${peer.name} bu canvas'ta çevrimiçi`
                  }
                  className={`inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-lg transition outline-none ${
                    canJump
                      ? 'hover:bg-[var(--vsc-hover)] cursor-pointer text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] cursor-default'
                  }`}
                >
                  <span
                    style={{ backgroundColor: peer.color }}
                    className="w-2 h-2 rounded-full shrink-0"
                  />
                  <span className="max-w-[96px] truncate font-medium">{peer.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Miro-Style Left Vertical Floating Tool Dock */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{ boxShadow: 'var(--shadow-md)' }}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 z-30 flex flex-col gap-0.5 p-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]"
        >
          {toolItems.map((item) => {
            const active = tool === item.id;
            const Icon = item.Icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTool(item.id);
                  if (item.id === 'note') {
                    const rect = viewportRef.current?.getBoundingClientRect();
                    if (rect) {
                      const center = screenToWorld(
                        rect.left + rect.width / 2,
                        rect.top + rect.height / 2
                      );
                      setNotePickerPos(center);
                      setNotePickerQuery('');
                    }
                  } else {
                    setNotePickerPos(null);
                  }
                }}
                title={`${item.label} (${item.shortcut})`}
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer outline-none ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                }`}
              >
                <Icon size={15} />
              </button>
            );
          })}
        </div>

        {/* Unified Floating Ink Toolbar when Draw Tool is Active */}
        {tool === 'draw' && (
          <div className="absolute top-3.5 left-1/2 -translate-x-1/2 z-30">
            <InkToolbar
              settings={inkSettings}
              onUpdateSettings={updateInkSettings}
              strokeCount={(data.strokes || []).length}
              canUndo={historyVersion >= 0 && historyRef.current.past.length > 0}
              canRedo={historyVersion >= 0 && historyRef.current.future.length > 0}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onClearAll={() =>
                commitData((prev) => ({ ...prev, strokes: [] }))
              }
              onClose={() => setTool('select')}
            />
          </div>
        )}

        {/* Contextual Selection Toolbar (Nodes OR Edge) */}
        {tool !== 'draw' && (selectedNodes.length > 0 || selectedEdge) && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{ boxShadow: 'var(--shadow-lg)' }}
            className="absolute top-3.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-xs"
          >
            {selectedNodes.length > 0 ? (
              <>
                {selectedNodes.length >= 2 && (
                  <>
                    <span className="px-1.5 py-0.5 rounded-md bg-[var(--vsc-sidebar-bg)] text-[10.5px] font-mono-code text-[var(--text-secondary)] whitespace-nowrap">
                      {selectedNodes.length} {isEn ? 'items' : 'öğe'}
                    </span>
                    <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />
                  </>
                )}

                {/* Color Swatches */}
                <div className="flex items-center gap-1">
                  {CANVAS_COLORS.map((c) => {
                    const current = selectedNodes[0]?.color || 'default';
                    return (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() =>
                          commitData((prev) => ({
                            ...prev,
                            nodes: prev.nodes.map((n) =>
                              selectedNodeIds.includes(n.id)
                                ? { ...n, color: c.code }
                                : n
                            ),
                          }))
                        }
                        title={isEn ? c.labelEn : c.label}
                        style={{ backgroundColor: c.swatch }}
                        className={`w-4 h-4 rounded-full cursor-pointer transition ${
                          current === c.code
                            ? 'ring-2 ring-offset-1 ring-offset-[var(--vsc-elevated)] ring-[var(--accent)] scale-110'
                            : 'opacity-80 hover:opacity-100'
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Shape Switcher if a Shape Node is Selected */}
                {selectedNodes.length === 1 && selectedNodes[0].type === 'shape' && (
                  <>
                    <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />
                    <div className="flex items-center gap-0.5">
                      {SHAPE_OPTIONS.map((sh) => (
                        <button
                          key={sh.id}
                          type="button"
                          onClick={() =>
                            commitData((prev) => ({
                              ...prev,
                              nodes: prev.nodes.map((n) =>
                                n.id === selectedNodes[0].id
                                  ? { ...n, shape: sh.id }
                                  : n
                              ),
                            }))
                          }
                          className={`px-1.5 py-0.5 rounded text-[11px] cursor-pointer transition outline-none ${
                            selectedNodes[0].shape === sh.id
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                          }`}
                        >
                          {isEn ? sh.labelEn : sh.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {/* Image Controls (Crop & Caption) when an Image Node is Selected */}
                {selectedNodes.length === 1 && selectedNodes[0].type === 'image' && (
                  <>
                    <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />
                    <button
                      type="button"
                      onClick={() => setCroppingImageNodeId(selectedNodes[0].id)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] cursor-pointer transition outline-none ${
                        isCropped(selectedNodes[0].crop)
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                      }`}
                      title={isEn ? 'Crop image' : 'Görseli kırp'}
                    >
                      <Crop size={12} />
                      <span>{isEn ? 'Crop' : 'Kırp'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingNodeId(selectedNodes[0].id)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer transition outline-none"
                      title={isEn ? 'Edit image caption' : 'Görsel altı metnini düzenle'}
                    >
                      <Type size={12} />
                      <span>{isEn ? 'Caption' : 'Alt metin'}</span>
                    </button>
                  </>
                )}

                {/* Multi-Select Arrange Tools: Align, Distribute, Tidy Up */}
                {selectedNodes.length >= 2 && (
                  <>
                    <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />

                    {/* Align & Match Size Popover Trigger */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() =>
                          setToolbarPopover((curr) => (curr === 'align' ? null : 'align'))
                        }
                        className={`inline-flex items-center gap-0.5 px-1.5 py-1 rounded transition cursor-pointer outline-none ${
                          toolbarPopover === 'align'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                        }`}
                        title={isEn ? 'Align & Match Size' : 'Hizala & Boyut Eşitle'}
                      >
                        <AlignStartVertical size={13} />
                        <ChevronDown size={10} />
                      </button>

                      {toolbarPopover === 'align' && (
                        <div
                          onPointerDown={(e) => e.stopPropagation()}
                          style={{ boxShadow: 'var(--shadow-lg)' }}
                          className="absolute left-0 top-full mt-1.5 z-40 w-56 p-2 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] space-y-2"
                        >
                          <div>
                            <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)] px-1 mb-1">
                              {isEn ? 'Align' : 'Hizala'}
                            </div>
                            <div className="grid grid-cols-6 gap-0.5">
                              {(
                                [
                                  { id: 'left' as const, label: isEn ? 'Align left' : 'Sola hizala', Icon: AlignStartVertical },
                                  { id: 'center' as const, label: isEn ? 'Align horizontal centers' : 'Yatay ortala', Icon: AlignCenterVertical },
                                  { id: 'right' as const, label: isEn ? 'Align right' : 'Sağa hizala', Icon: AlignEndVertical },
                                  { id: 'top' as const, label: isEn ? 'Align top' : 'Üste hizala', Icon: AlignStartHorizontal },
                                  { id: 'middle' as const, label: isEn ? 'Align vertical centers' : 'Dikey ortala', Icon: AlignCenterHorizontal },
                                  { id: 'bottom' as const, label: isEn ? 'Align bottom' : 'Alta hizala', Icon: AlignEndHorizontal },
                                ] as const
                              ).map(({ id, label, Icon }) => (
                                <button
                                  key={id}
                                  type="button"
                                  onClick={() => handleAlignSelection(id)}
                                  title={label}
                                  className="h-7 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
                                >
                                  <Icon size={14} />
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="border-t border-[var(--vsc-border)] pt-2">
                            <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)] px-1 mb-1">
                              {isEn ? 'Match Size' : 'Boyut Eşitle'}
                            </div>
                            <div className="grid grid-cols-2 gap-1">
                              <button
                                type="button"
                                onClick={() => handleMatchSizeSelection('width')}
                                className="inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded-md text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
                                title={
                                  isEn
                                    ? 'Match all selected cards to widest'
                                    : 'Tüm seçili kartları en geniş karta eşitle'
                                }
                              >
                                <MoveHorizontal size={12} />
                                <span>{isEn ? 'Width' : 'Genişlik'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMatchSizeSelection('height')}
                                className="inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded-md text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
                                title={
                                  isEn
                                    ? 'Match all selected cards to tallest'
                                    : 'Tüm seçili kartları en yüksek karta eşitle'
                                }
                              >
                                <MoveVertical size={12} />
                                <span>{isEn ? 'Height' : 'Yükseklik'}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Distribute Horizontal & Vertical (3+ nodes) */}
                    <button
                      type="button"
                      disabled={selectedNodes.length < 3}
                      onClick={() => handleDistributeSelection('horizontal')}
                      className={`p-1 rounded transition outline-none ${
                        selectedNodes.length >= 3
                          ? 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer'
                          : 'text-[var(--text-muted)] opacity-40 cursor-not-allowed'
                      }`}
                      title={
                        selectedNodes.length >= 3
                          ? isEn
                            ? 'Distribute horizontally'
                            : 'Yatay eşit dağıt'
                          : isEn
                            ? 'Distribute horizontally (select at least 3 items)'
                            : 'Yatay eşit dağıt (en az 3 öğe seçin)'
                      }
                    >
                      <AlignHorizontalSpaceAround size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={selectedNodes.length < 3}
                      onClick={() => handleDistributeSelection('vertical')}
                      className={`p-1 rounded transition outline-none ${
                        selectedNodes.length >= 3
                          ? 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer'
                          : 'text-[var(--text-muted)] opacity-40 cursor-not-allowed'
                      }`}
                      title={
                        selectedNodes.length >= 3
                          ? isEn
                            ? 'Distribute vertically'
                            : 'Dikey eşit dağıt'
                          : isEn
                            ? 'Distribute vertically (select at least 3 items)'
                            : 'Dikey eşit dağıt (en az 3 öğe seçin)'
                      }
                    >
                      <AlignVerticalSpaceAround size={13} />
                    </button>

                    {/* Tidy Up / Arrange in Grid */}
                    <button
                      type="button"
                      onClick={handleTidyUpSelection}
                      className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
                      title={isEn ? 'Tidy up into grid' : 'Izgaraya diz (Tidy Up)'}
                    >
                      <LayoutGrid size={13} />
                    </button>
                  </>
                )}

                <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />

                {/* Array / Matrix Duplicate Popover */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() =>
                      setToolbarPopover((curr) => (curr === 'array' ? null : 'array'))
                    }
                    className={`p-1 rounded transition cursor-pointer outline-none ${
                      toolbarPopover === 'array'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                    }`}
                    title={isEn ? 'Array duplicate (Grid)' : 'Dizi halinde çoğalt (Array / Izgara)'}
                  >
                    <Grid2x2Plus size={13} />
                  </button>

                  {toolbarPopover === 'array' && (() => {
                    const totalTiles = Math.max(
                      1,
                      Math.min(12, Math.floor(arrayConfig.rows || 1))
                    ) *
                      Math.max(1, Math.min(12, Math.floor(arrayConfig.cols || 1)));
                    const extraCount = (totalTiles - 1) * selectedNodes.length;
                    return (
                      <div
                        onPointerDown={(e) => e.stopPropagation()}
                        style={{ boxShadow: 'var(--shadow-lg)' }}
                        className="absolute right-0 top-full mt-1.5 z-40 w-60 p-2.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            {isEn ? 'Array Duplicate' : 'Dizi Çoğalt (Array)'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setToolbarPopover(null)}
                            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                          >
                            <X size={12} />
                          </button>
                        </div>

                        {/* Quick Presets */}
                        <div className="flex items-center gap-1">
                          {(
                            [
                              { label: '1×3', rows: 1, cols: 3 },
                              { label: '3×1', rows: 3, cols: 1 },
                              { label: '2×2', rows: 2, cols: 2 },
                              { label: '2×3', rows: 2, cols: 3 },
                              { label: '3×3', rows: 3, cols: 3 },
                            ] as const
                          ).map((preset) => {
                            const active =
                              arrayConfig.rows === preset.rows &&
                              arrayConfig.cols === preset.cols;
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() =>
                                  setArrayConfig((prev) => ({
                                    ...prev,
                                    rows: preset.rows,
                                    cols: preset.cols,
                                  }))
                                }
                                className={`flex-1 py-1 rounded text-[10.5px] font-mono-code transition cursor-pointer outline-none ${
                                  active
                                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                                    : 'bg-[var(--vsc-sidebar-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>

                        {/* Rows / Cols / Gap Numeric Controls */}
                        <div className="grid grid-cols-3 gap-1.5">
                          <label className="flex flex-col gap-0.5 text-[10px] text-[var(--text-muted)]">
                            <span>{isEn ? 'Rows' : 'Satır'}</span>
                            <input
                              type="number"
                              min={1}
                              max={12}
                              value={arrayConfig.rows}
                              onChange={(e) =>
                                setArrayConfig((prev) => ({
                                  ...prev,
                                  rows: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleApplyArrayDuplicate();
                              }}
                              className="w-full px-1.5 py-1 rounded bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] focus:border-[var(--accent)] text-xs font-mono-code text-[var(--text-primary)] outline-none"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5 text-[10px] text-[var(--text-muted)]">
                            <span>{isEn ? 'Cols' : 'Sütun'}</span>
                            <input
                              type="number"
                              min={1}
                              max={12}
                              value={arrayConfig.cols}
                              onChange={(e) =>
                                setArrayConfig((prev) => ({
                                  ...prev,
                                  cols: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleApplyArrayDuplicate();
                              }}
                              className="w-full px-1.5 py-1 rounded bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] focus:border-[var(--accent)] text-xs font-mono-code text-[var(--text-primary)] outline-none"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5 text-[10px] text-[var(--text-muted)]">
                            <span>{isEn ? 'Gap' : 'Boşluk'}</span>
                            <input
                              type="number"
                              min={0}
                              max={400}
                              step={4}
                              value={arrayConfig.gap}
                              onChange={(e) =>
                                setArrayConfig((prev) => ({
                                  ...prev,
                                  gap: Math.max(0, Math.min(400, Number(e.target.value) || 0)),
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleApplyArrayDuplicate();
                              }}
                              className="w-full px-1.5 py-1 rounded bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] focus:border-[var(--accent)] text-xs font-mono-code text-[var(--text-primary)] outline-none"
                            />
                          </label>
                        </div>

                        <button
                          type="button"
                          disabled={extraCount <= 0}
                          onClick={() => handleApplyArrayDuplicate()}
                          className={`w-full py-1.5 rounded-lg text-xs font-medium transition outline-none ${
                            extraCount > 0
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-95 cursor-pointer'
                              : 'bg-[var(--vsc-sidebar-bg)] text-[var(--text-muted)] cursor-not-allowed'
                          }`}
                        >
                          {extraCount > 0
                            ? isEn
                              ? `Create +${extraCount} ${extraCount === 1 ? 'copy' : 'copies'}`
                              : `+${extraCount} kopya oluştur`
                            : isEn
                              ? 'Select at least 2 cells'
                              : 'En az 2 hücre seçin'}
                        </button>
                      </div>
                    );
                  })()}
                </div>

                {/* Wrap Selection in Group / Frame */}
                {(selectedNodes.length >= 2 || selectedNodes[0]?.type !== 'group') && (
                  <button
                    type="button"
                    onClick={handleWrapSelectionInGroup}
                    className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
                    title={isEn ? 'Wrap selection in frame (Group)' : 'Seçimi çerçeveye al (Grup)'}
                  >
                    <Group size={13} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={duplicateSelection}
                  className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                  title={isEn ? 'Duplicate (⌘D / Alt+Drag)' : 'Çoğalt (⌘D / Alt+Sürükle)'}
                >
                  <Copy size={13} />
                </button>
                <button
                  type="button"
                  onClick={deleteSelection}
                  className="p-1 rounded text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer outline-none"
                  title={isEn ? 'Delete (Backspace)' : 'Sil (Backspace)'}
                >
                  <Trash2 size={13} />
                </button>
              </>
            ) : selectedEdge ? (
              <>
                <input
                  type="text"
                  value={selectedEdge.label || ''}
                  onChange={(e) =>
                    commitData(
                      (prev) => ({
                        ...prev,
                        edges: prev.edges.map((ed) =>
                          ed.id === selectedEdge.id
                            ? { ...ed, label: e.target.value }
                            : ed
                        ),
                      }),
                      false
                    )
                  }
                  placeholder={isEn ? 'Edge label...' : 'Bağ etiketi...'}
                  className="w-28 px-2 py-0.5 rounded bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] focus:border-[var(--accent)] text-xs text-[var(--text-primary)] outline-none"
                />
                <span className="w-px h-4 bg-[var(--vsc-border)]" />
                {CANVAS_COLORS.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() =>
                      commitData((prev) => ({
                        ...prev,
                        edges: prev.edges.map((ed) =>
                          ed.id === selectedEdge.id ? { ...ed, color: c.code } : ed
                        ),
                      }))
                    }
                    title={isEn ? c.labelEn : c.label}
                    style={{ backgroundColor: c.swatch }}
                    className={`w-3.5 h-3.5 rounded-full cursor-pointer transition ${
                      (selectedEdge.color || 'default') === c.code
                        ? 'ring-2 ring-offset-1 ring-offset-[var(--vsc-elevated)] ring-[var(--accent)]'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                  />
                ))}
                <span className="w-px h-4 bg-[var(--vsc-border)]" />
                <button
                  type="button"
                  onClick={() =>
                    commitData((prev) => ({
                      ...prev,
                      edges: prev.edges.map((ed) =>
                        ed.id === selectedEdge.id ? { ...ed, dashed: !ed.dashed } : ed
                      ),
                    }))
                  }
                  className={`px-1.5 py-0.5 rounded text-[11px] cursor-pointer outline-none ${
                    selectedEdge.dashed
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                  }`}
                  title={isEn ? 'Dashed line' : 'Kesikli çizgi'}
                >
                  {isEn ? 'Dashed' : 'Kesikli'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commitData((prev) => ({
                      ...prev,
                      edges: prev.edges.map((ed) =>
                        ed.id === selectedEdge.id
                          ? {
                              ...ed,
                              toEnd: ed.toEnd === 'none' ? 'arrow' : 'none',
                            }
                          : ed
                      ),
                    }))
                  }
                  className={`p-1 rounded cursor-pointer outline-none ${
                    selectedEdge.toEnd !== 'none'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                  }`}
                  title={isEn ? 'Arrowhead' : 'Ok ucu'}
                >
                  <ArrowRight size={12} />
                </button>
                <button
                  type="button"
                  onClick={deleteSelection}
                  className="p-1 rounded text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer outline-none"
                  title={isEn ? 'Delete connection' : 'Bağlantıyı sil'}
                >
                  <Trash2 size={13} />
                </button>
              </>
            ) : null}
          </div>
        )}

        {/* Vault Note Embed Picker Popover (when N tool is triggered) */}
        {notePickerPos && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{ boxShadow: 'var(--shadow-lg)' }}
            className="absolute left-16 top-1/2 -translate-y-1/2 z-40 w-72 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] overflow-hidden text-xs"
          >
            <div className="px-2.5 py-2 border-b border-[var(--vsc-border)] flex items-center gap-2">
              <Search size={12} className="text-[var(--text-muted)] shrink-0" />
              <input
                autoFocus
                type="text"
                value={notePickerQuery}
                onChange={(e) => setNotePickerQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setNotePickerPos(null);
                    setTool('select');
                  } else if (e.key === 'Enter' && filteredNotesForPicker[0]) {
                    addVaultNoteCard(
                      filteredNotesForPicker[0],
                      notePickerPos.x,
                      notePickerPos.y
                    );
                  }
                }}
                placeholder={
                  isEn ? 'Search note to embed in canvas...' : "Canvas'a gömülecek notu ara..."
                }
                className="flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setNotePickerPos(null);
                  setTool('select');
                }}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={12} />
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto p-1 space-y-0.5">
              {filteredNotesForPicker.length === 0 ? (
                <div className="py-5 text-center text-[var(--text-muted)]">
                  {isEn ? 'No matching notes found.' : 'Eşleşen not bulunamadı.'}
                </div>
              ) : (
                filteredNotesForPicker.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => addVaultNoteCard(n, notePickerPos.x, notePickerPos.y)}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-left transition cursor-pointer outline-none"
                  >
                    <AppIcon
                      icon={n.icon}
                      fallback="file-text"
                      size={13}
                      className="text-[var(--text-muted)]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {n.title}
                      </div>
                      <div className="text-[10px] font-mono-code text-[var(--text-muted)] truncate">
                        {n.folder || (isEn ? 'Root Vault' : 'Kök Vault')}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {/* Bottom-Right Miro Interactive Mini-Map + Zoom Pill */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-3.5 right-3.5 z-30 flex flex-col items-end gap-2"
        >
          {/* Mini-Map */}
          {data.nodes.length > 0 && (
            <div
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const vp = viewportRef.current?.getBoundingClientRect();
                if (!vp) return;
                const mx = e.clientX - rect.left;
                const my = e.clientY - rect.top;
                const wx = miniMapMetrics.minX + mx / miniMapMetrics.scale;
                const wy = miniMapMetrics.minY + my / miniMapMetrics.scale;
                setCamera((prev) => ({
                  ...prev,
                  x: vp.width / 2 - wx * prev.zoom,
                  y: vp.height / 2 - wy * prev.zoom,
                }));
              }}
              style={{
                width: miniMapMetrics.mapW,
                height: miniMapMetrics.mapH,
                boxShadow: 'var(--shadow-sm)',
              }}
              className="relative rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] overflow-hidden cursor-pointer"
              title={isEn ? 'Click minimap to navigate' : 'Mini haritaya tıklayarak gezin'}
            >
              {data.nodes.map((n) => {
                const c = getColorMeta(n.color);
                return (
                  <div
                    key={n.id}
                    style={{
                      left: (n.x - miniMapMetrics.minX) * miniMapMetrics.scale,
                      top: (n.y - miniMapMetrics.minY) * miniMapMetrics.scale,
                      width: Math.max(4, n.width * miniMapMetrics.scale),
                      height: Math.max(3, n.height * miniMapMetrics.scale),
                      backgroundColor:
                        n.type === 'group'
                          ? 'transparent'
                          : selectedNodeIds.includes(n.id)
                            ? 'var(--accent)'
                            : c.swatch,
                      borderColor: c.swatch,
                    }}
                    className={`absolute rounded-[1.5px] ${
                      n.type === 'group' ? 'border border-dashed opacity-50' : 'opacity-80'
                    }`}
                  />
                );
              })}
            </div>
          )}

          {/* Compact Zoom Controls */}
          <div
            style={{ boxShadow: 'var(--shadow-sm)' }}
            className="flex items-center gap-0.5 p-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]"
          >
            <button
              type="button"
              onClick={() =>
                setCamera((p) => ({ ...p, zoom: Math.max(0.2, p.zoom * 0.85) }))
              }
              className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
              title={isEn ? 'Zoom out' : 'Uzaklaştır'}
            >
              <Minus size={12} />
            </button>
            <span className="px-1.5 text-[10.5px] font-mono-code text-[var(--text-muted)] min-w-[40px] text-center">
              {Math.round(camera.zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() =>
                setCamera((p) => ({ ...p, zoom: Math.min(3, p.zoom * 1.18) }))
              }
              className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
              title={isEn ? 'Zoom in' : 'Yakınlaştır'}
            >
              <Plus size={12} />
            </button>
            <span className="w-px h-3.5 bg-[var(--vsc-border)] mx-0.5" />
            <button
              type="button"
              onClick={fitAllToView}
              className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
              title={isEn ? 'Fit all to screen (Shift+1)' : 'Tümünü Ekrana Sığdır (Shift+1)'}
            >
              <Maximize2 size={11} />
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Crop Modal for Canvas Image Nodes */}
      {croppingImageNodeId && (() => {
        const target = data.nodes.find((n) => n.id === croppingImageNodeId);
        if (!target || target.type !== 'image' || !target.src) return null;
        return (
          <ImageCropModal
            src={resolveAssetUrl(target.src)}
            initialCrop={target.crop}
            onApply={(nextCrop, naturalAspect) => {
              commitData((prev) => ({
                ...prev,
                nodes: prev.nodes.map((n) => {
                  if (n.id !== target.id) return n;
                  let nextHeight = n.height;
                  if (naturalAspect && naturalAspect > 0) {
                    const effectiveRatio = nextCrop
                      ? (naturalAspect * nextCrop.w) / nextCrop.h
                      : naturalAspect;
                    const captionExtra = n.caption ? 30 : 0;
                    nextHeight = Math.max(
                      90,
                      Math.round(n.width / Math.max(0.25, effectiveRatio)) + captionExtra
                    );
                  }
                  return {
                    ...n,
                    crop: nextCrop || undefined,
                    height: nextHeight,
                  };
                }),
              }));
              setCroppingImageNodeId(null);
            }}
            onClose={() => setCroppingImageNodeId(null)}
          />
        );
      })()}
    </div>
  );
};

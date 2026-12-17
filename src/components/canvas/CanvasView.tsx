import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BaseConfig,
  CanvasColorCode,
  CanvasData,
  CanvasDocument,
  CanvasEdge,
  CanvasEdgeSide,
  CanvasNode,
  CanvasShapeKind,
  CanvasStroke,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import { BaseView } from '@/components/database/BaseView';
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
  buildStraightLinePoints,
  getActiveInkColorCode,
  hitTestStroke,
  resolveStrokeColor,
  snapStraightLineEndpoint,
} from '@/lib/inkEngine';
import { CanvasRichText } from './CanvasRichTextEditor';
import { CanvasPrototypePlayer } from './CanvasPrototypePlayer';
import {
  CanvasPresenceProvider,
  type CanvasRemotePeer,
} from '@/lib/canvasPresenceProvider';
import { getVaultClient } from '@/lib/vaultClient';
import {
  alignNodes,
  applyAutoLayout,
  cloneSelectionWithOffset,
  computeSmartGuides,
  distributeNodes,
  findNearestAnchorSide,
  getDirectGroupChildren,
  getGroupChildren,
  getNodesBoundingBox,
  getStrokeIdsInsideGroups,
  groupAndAutoLayout,
  matchNodeSizes,
  nudgeNodes,
  reorderNodesZOrder,
  tidyUpNodes,
  wrapSelectionInGroup,
  type AutoLayoutOptions,
  type CanvasAlignment,
  type CanvasAutoLayoutAlign,
  type CanvasAutoLayoutDirection,
  type CanvasDistributeAxis,
  type CanvasSizeMatchDimension,
  type CanvasZOrderAction,
  type SmartGuide,
} from '@/lib/canvasLayout';
import { AppCheckbox } from '@/components/common/AppFormControls';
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
  Ban,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Columns3,
  Copy,
  Crop,
  ExternalLink,
  Eye,
  FileText,
  Frame,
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
  Play,
  Plus,
  Redo2,
  Rows3,
  Scissors,
  Search,
  Spline,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
} from 'lucide-react';

type CanvasTool =
  | 'select'
  | 'pan'
  | 'zoom'
  | 'text'
  | 'sticky'
  | 'shape'
  | 'group'
  | 'note'
  | 'link'
  | 'draw';

type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 'e' | 's' | 'w';

// Shared cross-tab in-app Canvas clipboard (nodes + internal edges)
let sharedCanvasClipboard: {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
} | null = null;

interface CanvasViewProps {
  canvas: CanvasDocument;
  allNotes: NoteSummary[];
  allBases?: BaseConfig[];
  mode?: 'rich' | 'source';
  inkActive?: boolean;
  onSetInkActive?: (active: boolean) => void;
  onSave: (canvasId: string, data: CanvasData) => Promise<void>;
  onRename: (canvasId: string, newName: string) => Promise<void>;
  onOpenNote: (noteId: string) => void;
  onOpenBase?: (baseId: string) => void;
  onTurnIntoPage?: (title: string) => void;
  onUpdateNoteFrontmatter?: (
    noteId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  onCreateDatabaseRecord?: (
    folder: string,
    title: string,
    frontmatter: NoteFrontmatter,
    options?: { openPeek?: boolean }
  ) => Promise<NoteSummary | void>;
  onUpdateBaseConfig?: (config: BaseConfig) => Promise<void>;
}

const CANVAS_COLORS: {
  code: CanvasColorCode;
  label: string;
  labelEn: string;
  swatch: string;
  bg: string;
  flatBg: string;
  flatFg: string;
  border: string;
  stroke: string;
}[] = [
  {
    code: 'default',
    label: 'Varsayılan',
    labelEn: 'Default',
    swatch: 'var(--vsc-border-strong)',
    bg: 'var(--vsc-elevated)',
    flatBg: 'var(--vsc-subtle)',
    flatFg: 'var(--text-primary)',
    border: 'var(--vsc-border-strong)',
    stroke: 'var(--text-secondary)',
  },
  {
    code: '1',
    label: 'Kırmızı',
    labelEn: 'Red',
    swatch: 'var(--kalem-fg-red)',
    bg: 'var(--kalem-bg-red)',
    flatBg: 'var(--pill-red-bg)',
    flatFg: 'var(--pill-red-fg)',
    border: 'var(--kalem-fg-red)',
    stroke: 'var(--kalem-fg-red)',
  },
  {
    code: '2',
    label: 'Turuncu',
    labelEn: 'Orange',
    swatch: 'var(--kalem-fg-orange)',
    bg: 'var(--kalem-bg-orange)',
    flatBg: 'var(--pill-orange-bg)',
    flatFg: 'var(--pill-orange-fg)',
    border: 'var(--kalem-fg-orange)',
    stroke: 'var(--kalem-fg-orange)',
  },
  {
    code: '3',
    label: 'Sarı',
    labelEn: 'Yellow',
    swatch: 'var(--kalem-fg-yellow)',
    bg: 'var(--kalem-bg-yellow)',
    flatBg: 'var(--pill-yellow-bg)',
    flatFg: 'var(--pill-yellow-fg)',
    border: 'var(--kalem-fg-yellow)',
    stroke: 'var(--kalem-fg-yellow)',
  },
  {
    code: '4',
    label: 'Yeşil',
    labelEn: 'Green',
    swatch: 'var(--kalem-fg-green)',
    bg: 'var(--kalem-bg-green)',
    flatBg: 'var(--pill-green-bg)',
    flatFg: 'var(--pill-green-fg)',
    border: 'var(--kalem-fg-green)',
    stroke: 'var(--kalem-fg-green)',
  },
  {
    code: '5',
    label: 'Mavi',
    labelEn: 'Blue',
    swatch: 'var(--kalem-fg-blue)',
    bg: 'var(--kalem-bg-blue)',
    flatBg: 'var(--pill-blue-bg)',
    flatFg: 'var(--pill-blue-fg)',
    border: 'var(--kalem-fg-blue)',
    stroke: 'var(--kalem-fg-blue)',
  },
  {
    code: '6',
    label: 'Mor',
    labelEn: 'Purple',
    swatch: 'var(--kalem-fg-purple)',
    bg: 'var(--kalem-bg-purple)',
    flatBg: 'var(--pill-purple-bg)',
    flatFg: 'var(--pill-purple-fg)',
    border: 'var(--kalem-fg-purple)',
    stroke: 'var(--kalem-fg-purple)',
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
];

export const CanvasView: React.FC<CanvasViewProps> = ({
  canvas,
  allNotes,
  allBases = [],
  mode = 'rich',
  inkActive,
  onSetInkActive,
  onSave,
  onOpenNote,
  onOpenBase,
  onTurnIntoPage,
  onUpdateNoteFrontmatter,
  onCreateDatabaseRecord,
  onUpdateBaseConfig,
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
  const editingNodeIdRef = useRef<string | null>(null);
  editingNodeIdRef.current = editingNodeId;
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null);
  const [notePickerPos, setNotePickerPos] = useState<{ x: number; y: number } | null>(null);
  const [notePickerQuery, setNotePickerQuery] = useState('');

  // Canvas search (Cmd+F) & mini-map visibility
  const [searchOpen, setSearchOpen] = useState(false);
  const [prototypeOpen, setPrototypeOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatchIdx, setSearchMatchIdx] = useState(0);
  const [miniMapOpen, setMiniMapOpen] = useState(true);
  const [viewportWidth, setViewportWidth] = useState(1200);
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => setViewportWidth(el.clientWidth);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [showConnectionDots, setShowConnectionDots] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('kalemlique-canvas-connection-dots');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const toggleConnectionDots = useCallback(() => {
    setShowConnectionDots((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('kalemlique-canvas-connection-dots', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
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
  const [drawingBox, setDrawingBox] = useState<{
    kind: 'shape' | 'group';
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [zoomBox, setZoomBox] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [activeStroke, setActiveStroke] = useState<CanvasStroke | null>(null);
  const [erasingStrokeIds, setErasingStrokeIds] = useState<Set<string>>(() => new Set());
  const [drawCursorWorld, setDrawCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const seenStylusRef = useRef(false);
  const [croppingImageNodeId, setCroppingImageNodeId] = useState<string | null>(null);
  const [smartGuides, setSmartGuides] = useState<SmartGuide[]>([]);
  const [toolbarPopover, setToolbarPopover] = useState<'align' | 'autolayout' | null>(null);
  const [autoLayoutConfig, setAutoLayoutConfig] = useState<{
    direction: CanvasAutoLayoutDirection;
    gap: number;
    align: CanvasAutoLayoutAlign;
    padding: number;
    fitFrame: boolean;
    autoSizeItems: boolean;
  }>({
    direction: 'vertical',
    gap: 16,
    align: 'start',
    padding: 24,
    fitFrame: true,
    autoSizeItems: false,
  });
  const alignBtnRef = useRef<HTMLButtonElement | null>(null);
  const autoLayoutBtnRef = useRef<HTMLButtonElement | null>(null);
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
    const activeId = editingNodeIdRef.current;
    if (activeId) {
      const activeNode = dataRef.current.nodes.find((n) => n.id === activeId);
      if (
        activeNode &&
        activeNode.type === 'text' &&
        !activeNode.sticky &&
        !(activeNode.text || '').trim()
      ) {
        commitData(
          (prev) => ({
            ...prev,
            nodes: prev.nodes.filter((n) => n.id !== activeId),
            edges: prev.edges.filter(
              (e) => e.fromNode !== activeId && e.toNode !== activeId
            ),
          }),
          false
        );
        setSelectedNodeIds((prev) => prev.filter((id) => id !== activeId));
        editSnapshotRef.current = null;
        setEditingNodeId(null);
        setEditingEdgeId(null);
        return;
      }
    }
    commitInlineEditHistory();
    setEditingNodeId(null);
    setEditingEdgeId(null);
  }, [commitData, commitInlineEditHistory]);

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

  // Broadcast selection changes to InspectorPanel Layer System & listen for layer selection
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('kalem:canvas-selection-change', {
        detail: { canvasId: canvas.id, selectedNodeIds },
      })
    );
  }, [canvas.id, selectedNodeIds]);

  useEffect(() => {
    const onSelectNodes = (e: Event) => {
      const detail = (e as CustomEvent<{
        canvasId?: string;
        nodeIds?: string[];
        focus?: boolean;
      }>).detail;
      if (!detail || detail.canvasId !== canvas.id || !Array.isArray(detail.nodeIds)) {
        return;
      }
      setSelectedNodeIds(detail.nodeIds);
      setSelectedEdgeId(null);
      if (detail.focus && detail.nodeIds.length === 1) {
        const target = dataRef.current.nodes.find((n) => n.id === detail.nodeIds![0]);
        if (target) {
          const rect = viewportRef.current?.getBoundingClientRect();
          if (rect) {
            const zoom = Math.max(0.55, Math.min(1.15, cameraRef.current.zoom));
            const cx = target.x + target.width / 2;
            const cy = target.y + target.height / 2;
            setCamera({
              x: rect.width / 2 - cx * zoom,
              y: rect.height / 2 - cy * zoom,
              zoom,
            });
          }
        }
      }
    };
    window.addEventListener('kalem:canvas-select-nodes', onSelectNodes);
    return () => window.removeEventListener('kalem:canvas-select-nodes', onSelectNodes);
  }, [canvas.id]);

  useEffect(() => {
    const onOpenProto = (e: Event) => {
      const detail = (e as CustomEvent<{ canvasId?: string }>).detail;
      if (!detail || detail.canvasId !== canvas.id) return;
      setPrototypeOpen(true);
    };
    window.addEventListener('kalem:canvas-open-prototype', onOpenProto);
    return () =>
      window.removeEventListener('kalem:canvas-open-prototype', onOpenProto);
  }, [canvas.id]);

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

  const convertNodeKind = useCallback(
    (nodeId: string, targetKind: 'text' | 'shape') => {
      if (readOnly) return;
      commitData((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => {
          if (n.id !== nodeId) return n;
          if (targetKind === 'shape') {
            return {
              ...n,
              type: 'shape',
              shape: n.shape || 'rounded',
              color: n.color && n.color !== 'default' ? n.color : '5',
              width: Math.max(120, n.width),
              height: Math.max(56, n.height),
            };
          }
          const { shape: _removedShape, ...rest } = n;
          return {
            ...rest,
            type: 'text',
            sticky: false,
            color: 'default',
          };
        }),
      }));
    },
    [readOnly, commitData]
  );

  const handleNudgeSelection = useCallback(
    (dx: number, dy: number) => {
      if (readOnly || selectedNodeIds.length === 0) return;
      commitData((prev) => {
        const strokeIds = new Set(
          getStrokeIdsInsideGroups(prev.nodes, prev.strokes || [], selectedNodeIds)
        );
        return {
          ...prev,
          nodes: nudgeNodes(prev.nodes, selectedNodeIds, dx, dy),
          strokes:
            strokeIds.size > 0
              ? (prev.strokes || []).map((st) =>
                  strokeIds.has(st.id)
                    ? {
                        ...st,
                        points: st.points.map(([px, py]) => [
                          Math.round((px + dx) * 10) / 10,
                          Math.round((py + dy) * 10) / 10,
                        ]),
                      }
                    : st
                )
              : prev.strokes,
        };
      });
    },
    [readOnly, selectedNodeIds, commitData]
  );

  // Figma / Canvas-style layout actions (Align, Distribute, Tidy Up, Match Size, Wrap in Group, Array Duplicate)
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

  const handleGroupAndAutoLayout = useCallback(
    (direction: 'vertical' | 'horizontal') => {
      if (readOnly || selectedNodeIds.length === 0) return;
      const result = groupAndAutoLayout(
        dataRef.current.nodes,
        selectedNodeIds,
        genId,
        {
          direction,
          gap: autoLayoutConfig.gap,
          align: autoLayoutConfig.align,
          padding: autoLayoutConfig.padding,
          fitFrame: true,
          autoSizeItems: false,
        },
        isEn ? 'Frame' : 'Çerçeve'
      );
      if (!result) return;
      setAutoLayoutConfig((prev) => ({
        ...prev,
        direction,
        autoSizeItems: false,
        fitFrame: true,
      }));
      commitData(() => ({
        ...dataRef.current,
        nodes: result.nodes,
      }));
      setSelectedNodeIds([result.groupNode.id]);
      setToolbarPopover(null);
    },
    [readOnly, selectedNodeIds, autoLayoutConfig, isEn, commitData]
  );

  // Figma Auto Layout: arrange children inside a selected Frame (or 2+ selected nodes) into a vertical or horizontal stack
  const handleApplyAutoLayout = useCallback(
    (patch?: Partial<AutoLayoutOptions>) => {
      if (readOnly || selectedNodeIds.length === 0) return;
      const nextAutoSize =
        patch?.autoSizeItems !== undefined
          ? patch.autoSizeItems
          : patch?.fitFrame === true
            ? false
            : autoLayoutConfig.autoSizeItems;
      const nextFitFrame =
        patch?.fitFrame !== undefined
          ? patch.fitFrame
          : patch?.autoSizeItems === true
            ? false
            : autoLayoutConfig.fitFrame;
      const nextCfg: AutoLayoutOptions = {
        direction: patch?.direction ?? autoLayoutConfig.direction,
        gap: patch?.gap ?? autoLayoutConfig.gap,
        align: patch?.align ?? autoLayoutConfig.align,
        padding: patch?.padding ?? autoLayoutConfig.padding,
        fitFrame: nextFitFrame,
        autoSizeItems: nextAutoSize,
      };
      setAutoLayoutConfig({
        direction: nextCfg.direction,
        gap: nextCfg.gap,
        align: nextCfg.align ?? 'start',
        padding: nextCfg.padding ?? 24,
        fitFrame: nextCfg.fitFrame ?? true,
        autoSizeItems: Boolean(nextCfg.autoSizeItems),
      });
      commitData((prev) => ({
        ...prev,
        nodes: applyAutoLayout(prev.nodes, selectedNodeIds, nextCfg),
      }));
    },
    [readOnly, selectedNodeIds, autoLayoutConfig, commitData]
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

      // Penpot Layout Shortcuts: Shift+A (Flex Layout) & Cmd/Ctrl+Shift+A (Grid Layout)
      if (
        !readOnly &&
        selectedNodeIds.length > 0 &&
        e.shiftKey &&
        e.key.toLowerCase() === 'a'
      ) {
        e.preventDefault();
        if (e.metaKey || e.ctrlKey) {
          handleApplyAutoLayout({ mode: 'grid', columns: 3, fitFrame: true });
        } else if (
          selectedNodeIds.length === 1 &&
          dataRef.current.nodes.find((n) => n.id === selectedNodeIds[0])?.type === 'group'
        ) {
          handleApplyAutoLayout({ mode: 'flex', direction: 'horizontal', fitFrame: true });
        } else {
          handleGroupAndAutoLayout('horizontal');
        }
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
          if (k === 'b' || k === '1') {
            e.preventDefault();
            updateInkSettings({
              tool: 'pen',
              lastDrawTool: 'pen',
              colorCode: inkSettings.penColorCode || 'default',
              visible: true,
            });
            return;
          }
          if (k === 'h' || k === '2') {
            e.preventDefault();
            updateInkSettings({
              tool: 'highlighter',
              lastDrawTool: 'highlighter',
              colorCode: inkSettings.highlighterColorCode || '3',
              visible: true,
            });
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
        else if (k === 'z') setTool('zoom');
        else if (k === 'c') toggleConnectionDots();
        else if (!readOnly) {
          if (k === 't') setTool('text');
          else if (k === 's') setTool('sticky');
          else if (k === 'r') setTool('shape');
          else if (k === 'g') setTool('group');
          else if (k === 'n') setTool('note');
          else if (k === 'l') setTool('link');
          else if (k === 'b') setTool('draw');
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
    toggleConnectionDots,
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
          text: '',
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
          x: Math.round(wx - 130),
          y: Math.round(wy - 26),
          width: 260,
          height: 52,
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

  // Figma/Canvas-standard Trackpad Pan + Pinch / Cmd+Wheel Zoom to Cursor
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

  // Cmd+V / Ctrl+V: Paste OS image files OR copied Canvas nodes/edges
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (readOnly || editingNodeId || editingEdgeId) return; // let active editor handle its own paste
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
      if (imageFiles.length > 0) {
        e.preventDefault();
        imageFiles.forEach((file, idx) => {
          const basePt = lastCursorWorldRef.current;
          addImageFileToCanvas(
            file,
            basePt ? { x: basePt.x + idx * 28, y: basePt.y + idx * 28 } : undefined
          );
        });
        return;
      }
      if (sharedCanvasClipboard && sharedCanvasClipboard.nodes.length > 0) {
        e.preventDefault();
        pasteFromCanvasClipboard();
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [readOnly, editingNodeId, editingEdgeId, addImageFileToCanvas, pasteFromCanvasClipboard]);

  // Drag-and-drop notes from SideBar OR image files from Finder onto Canvas!
  const handleCanvasDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (readOnly || e.dataTransfer.types.includes('application/x-terracota-tab')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (readOnly || e.dataTransfer.types.includes('application/x-terracota-tab')) return;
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
    setContextMenu(null);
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

    if (tool === 'zoom') {
      e.preventDefault();
      exitInlineEdit();
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const startWorld = screenToWorld(startClientX, startClientY);
      let dragged = false;
      let latestBox: { x: number; y: number; w: number; h: number } | null = null;

      const onMove = (ev: PointerEvent) => {
        if (!dragged && Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) < 6) {
          return;
        }
        dragged = true;
        const cur = screenToWorld(ev.clientX, ev.clientY);
        latestBox = {
          x: Math.min(startWorld.x, cur.x),
          y: Math.min(startWorld.y, cur.y),
          w: Math.abs(cur.x - startWorld.x),
          h: Math.abs(cur.y - startWorld.y),
        };
        setZoomBox(latestBox);
      };

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        setZoomBox(null);
        const rect = viewportRef.current?.getBoundingClientRect();
        if (!rect) return;

        if (dragged && latestBox && latestBox.w >= 12 && latestBox.h >= 12) {
          const nextZoom = Math.min(
            3,
            Math.max(
              0.2,
              Math.min(
                (rect.width - 48) / latestBox.w,
                (rect.height - 48) / latestBox.h
              )
            )
          );
          const cx = latestBox.x + latestBox.w / 2;
          const cy = latestBox.y + latestBox.h / 2;
          setCamera({
            x: rect.width / 2 - cx * nextZoom,
            y: rect.height / 2 - cy * nextZoom,
            zoom: nextZoom,
          });
          return;
        }

        const factor = ev.altKey ? 1 / 1.4 : 1.4;
        const sx = startClientX - rect.left;
        const sy = startClientY - rect.top;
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
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    const world = screenToWorld(e.clientX, e.clientY);

    // Click-and-drag creation for Shape (Rectangle) & Frame/Group (Figma/Canvas style)
    if (!readOnly && (tool === 'shape' || tool === 'group')) {
      e.preventDefault();
      exitInlineEdit();
      const activeKind: 'shape' | 'group' = tool;
      const startPt = world;
      let dragged = false;
      let latestRect = {
        x: Math.round(startPt.x),
        y: Math.round(startPt.y),
        width: 0,
        height: 0,
      };

      const computeRect = (ev: PointerEvent) => {
        const cur = screenToWorld(ev.clientX, ev.clientY);
        let dx = cur.x - startPt.x;
        let dy = cur.y - startPt.y;
        if (ev.shiftKey) {
          const side = Math.max(Math.abs(dx), Math.abs(dy));
          dx = Math.sign(dx || 1) * side;
          dy = Math.sign(dy || 1) * side;
        }
        if (ev.altKey) {
          const w = Math.round(Math.abs(dx) * 2);
          const h = Math.round(Math.abs(dy) * 2);
          return {
            x: Math.round(startPt.x - w / 2),
            y: Math.round(startPt.y - h / 2),
            width: w,
            height: h,
          };
        }
        return {
          x: Math.round(Math.min(startPt.x, startPt.x + dx)),
          y: Math.round(Math.min(startPt.y, startPt.y + dy)),
          width: Math.round(Math.abs(dx)),
          height: Math.round(Math.abs(dy)),
        };
      };

      const onMove = (ev: PointerEvent) => {
        const next = computeRect(ev);
        if (!dragged && Math.max(next.width, next.height) < 8) return;
        dragged = true;
        latestRect = next;
        setDrawingBox({ kind: activeKind, ...next });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        setDrawingBox(null);

        if (!dragged) {
          createNodeAt(activeKind, startPt.x, startPt.y);
          return;
        }

        const minW = activeKind === 'group' ? 120 : 40;
        const minH = activeKind === 'group' ? 90 : 28;
        const finalW = Math.max(minW, latestRect.width);
        const finalH = Math.max(minH, latestRect.height);

        const newNode: CanvasNode =
          activeKind === 'group'
            ? {
                id: genId('group'),
                type: 'group',
                x: latestRect.x,
                y: latestRect.y,
                width: finalW,
                height: finalH,
                color: 'default',
                label: isEn ? 'Frame' : 'Çerçeve',
              }
            : {
                id: genId('shape'),
                type: 'shape',
                shape: 'rounded',
                x: latestRect.x,
                y: latestRect.y,
                width: finalW,
                height: finalH,
                color: '5',
                text: '',
              };

        commitData((prev) => ({
          ...prev,
          nodes:
            activeKind === 'group'
              ? [newNode, ...prev.nodes]
              : [...prev.nodes, newNode],
        }));
        setSelectedNodeIds([newNode.id]);
        setSelectedEdgeId(null);
        setTool('select');
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    if (!readOnly && (tool === 'text' || tool === 'sticky' || tool === 'link')) {
      createNodeAt(tool, world.x, world.y);
      return;
    }

    if (!readOnly && tool === 'note') {
      setNotePickerPos({ x: world.x, y: world.y });
      setNotePickerQuery('');
      return;
    }

    if (!readOnly && tool === 'draw') {
      // Palm rejection: ignore finger/palm touch draws once a stylus is detected
      if (e.pointerType === 'pen') {
        seenStylusRef.current = true;
      } else if (e.pointerType === 'touch' && seenStylusRef.current) {
        return;
      }

      e.preventDefault();
      if (!inkSettings.visible) {
        updateInkSettings({ visible: true });
      }

      // Object Eraser in world space (uses configurable eraserRadius)
      if (inkSettings.tool === 'eraser') {
        const hitSet = new Set<string>();
        const checkErase = (wx: number, wy: number) => {
          const radiusWorld =
            (inkSettings.eraserRadius || 16) / Math.max(0.25, cameraRef.current.zoom);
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
          setDrawCursorWorld(pt);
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

      // Pen or Highlighter with Stylus Pressure & Shift Straight Line Support
      const drawTool: 'pen' | 'highlighter' =
        inkSettings.tool === 'highlighter' ? 'highlighter' : 'pen';
      const activeColorCode = getActiveInkColorCode(inkSettings, drawTool);
      const strokeId = genId('stroke');
      const isStylus = e.pointerType === 'pen';
      const startPt: [number, number] = [
        Math.round(world.x * 10) / 10,
        Math.round(world.y * 10) / 10,
      ];
      let points: [number, number][] = [startPt];
      let pressures: number[] | undefined = isStylus
        ? [e.pressure > 0 ? Math.round(e.pressure * 100) / 100 : 0.5]
        : undefined;
      let isStraight = false;

      const strokeObj: CanvasStroke = {
        id: strokeId,
        color: resolveStrokeColor(activeColorCode, drawTool),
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
        setDrawCursorWorld(pt);

        if (ev.shiftKey) {
          const snappedEnd = snapStraightLineEndpoint(startPt, [pt.x, pt.y]);
          points = buildStraightLinePoints(startPt, snappedEnd);
          pressures = undefined;
          isStraight = true;
          setActiveStroke({
            ...strokeObj,
            points,
            pressures: undefined,
            straight: true,
          });
          return;
        }
        isStraight = false;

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
                ...(isStraight ? { straight: true } : {}),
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
    exitInlineEdit();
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
    // Let pan, draw, and creation tools (shape/frame/text/sticky/note/link) pass through to canvas so you can draw inside Frames!
    if (spacePressed || tool !== 'select') return;
    if (e.button !== 0) return;
    e.stopPropagation();
    setContextMenu(null);

    if (editingNodeId === node.id) return;
    exitInlineEdit();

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

    if (readOnly || node.locked) return;

    // If dragging a Group/Frame, automatically carry all nodes & ink strokes inside its bounds!
    const carryIds = new Set(expandIdsWithGroupChildren(data.nodes, activeIds));
    const carryStrokeIds = new Set(
      getStrokeIdsInsideGroups(data.nodes, data.strokes || [], Array.from(carryIds))
    );

    const startX = e.clientX;
    const startY = e.clientY;
    const altDuplicate = e.altKey;
    let duplicated = false;
    let clonedActiveIds: string[] = activeIds;
    let activeMovingIds = new Set(carryIds);
    let workingNodes = data.nodes;
    let initialPositions = new Map(
      data.nodes
        .filter((n) => carryIds.has(n.id))
        .map((n) => [n.id, { x: n.x, y: n.y }])
    );
    let initialStrokePoints = new Map<string, [number, number][]>(
      (data.strokes || [])
        .filter((st) => carryStrokeIds.has(st.id))
        .map((st) => [st.id, st.points.map(([px, py]) => [px, py] as [number, number])])
    );
    let moved = false;
    let lastDx = 0;
    let lastDy = 0;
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
        const { clonedNodes, clonedEdges, idMap } = cloneSelectionWithOffset(
          snapshotBefore.nodes,
          snapshotBefore.edges,
          Array.from(carryIds),
          0,
          0,
          genId
        );
        activeMovingIds = new Set(clonedNodes.map((n) => n.id));
        initialPositions = new Map(
          clonedNodes.map((n) => [n.id, { x: n.x, y: n.y }])
        );
        const clonedStrokes: CanvasStroke[] = (snapshotBefore.strokes || [])
          .filter((st) => carryStrokeIds.has(st.id))
          .map((st) => ({
            ...st,
            id: genId('stroke'),
            points: st.points.map(([px, py]) => [px, py] as [number, number]),
          }));
        initialStrokePoints = new Map(
          clonedStrokes.map((st) => [
            st.id,
            st.points.map(([px, py]) => [px, py] as [number, number]),
          ])
        );
        workingNodes = [...snapshotBefore.nodes, ...clonedNodes];
        clonedActiveIds = activeIds
          .map((id) => idMap.get(id))
          .filter((id): id is string => Boolean(id));
        setSelectedNodeIds(clonedActiveIds);
        setData((prev) => ({
          ...prev,
          nodes: [...prev.nodes, ...clonedNodes],
          edges: [...prev.edges, ...clonedEdges],
          strokes:
            clonedStrokes.length > 0
              ? [...(prev.strokes || []), ...clonedStrokes]
              : prev.strokes,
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

      lastDx = Math.round(dx);
      lastDy = Math.round(dy);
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
        strokes:
          initialStrokePoints.size > 0
            ? (prev.strokes || []).map((st) => {
                const origPts = initialStrokePoints.get(st.id);
                if (!origPts) return st;
                return {
                  ...st,
                  points: origPts.map(([px, py]) => [
                    Math.round((px + dx) * 10) / 10,
                    Math.round((py + dy) * 10) / 10,
                  ]),
                };
              })
            : prev.strokes,
      }));
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setSmartGuides([]);
      if (moved) {
        // Teach Figma Smart Duplicate (Cmd+D) the exact delta!
        if (duplicated && (lastDx !== 0 || lastDy !== 0)) {
          const movedNodes = dataRef.current.nodes.filter((n) =>
            activeMovingIds.has(n.id)
          );
          const box = getNodesBoundingBox(movedNodes);
          smartDupRef.current = {
            lastClonedIds: clonedActiveIds,
            originX: box ? box.minX : 0,
            originY: box ? box.minY : 0,
            deltaX: lastDx,
            deltaY: lastDy,
          };
        } else if (
          smartDupRef.current &&
          smartDupRef.current.lastClonedIds.length === activeIds.length &&
          smartDupRef.current.lastClonedIds.every((id) => activeIds.includes(id))
        ) {
          smartDupRef.current = {
            ...smartDupRef.current,
            originX: smartDupRef.current.originX + lastDx,
            originY: smartDupRef.current.originY + lastDy,
            deltaX: smartDupRef.current.deltaX + lastDx,
            deltaY: smartDupRef.current.deltaY + lastDy,
          };
        }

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

  // Resizing a node from any of the 4 corners or 4 edges (Photoshop-style 8-point transform)
  const handleResizePointerDown = (
    e: React.PointerEvent,
    node: CanvasNode,
    handle: ResizeHandle = 'se'
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (readOnly) return;

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startX = node.x;
    const startY = node.y;
    const startW = node.width;
    const startH = node.height;
    const aspect = startW / Math.max(1, startH);
    const isImageNode = node.type === 'image';
    const minW = node.type === 'shape' ? 40 : 110;
    const minH = node.type === 'shape' ? 28 : 64;
    const snapshotBefore = data;
    let moved = false;

    const signX =
      handle === 'ne' || handle === 'se' || handle === 'e'
        ? 1
        : handle === 'nw' || handle === 'sw' || handle === 'w'
          ? -1
          : 0;
    const signY =
      handle === 'sw' || handle === 'se' || handle === 's'
        ? 1
        : handle === 'nw' || handle === 'ne' || handle === 'n'
          ? -1
          : 0;
    const isCorner = signX !== 0 && signY !== 0;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startClientX) / cameraRef.current.zoom;
      const dy = (ev.clientY - startClientY) / cameraRef.current.zoom;
      if (!moved && Math.hypot(dx, dy) < 2) return;
      moved = true;

      let nextW =
        signX === 0 ? startW : Math.max(minW, Math.round(startW + signX * dx));
      let nextH =
        signY === 0 ? startH : Math.max(minH, Math.round(startH + signY * dy));

      // Corner handles: Image cards lock aspect ratio by default (Shift frees); other cards lock with Shift
      // Edge handles: free 1-axis transform by default (Shift locks aspect ratio)
      const lockAspect = isCorner
        ? isImageNode
          ? !ev.shiftKey
          : ev.shiftKey
        : ev.shiftKey;
      if (lockAspect) {
        if (signX !== 0 && (signY === 0 || Math.abs(dx) >= Math.abs(dy))) {
          nextH = Math.max(minH, Math.round(nextW / aspect));
          nextW = Math.max(minW, Math.round(nextH * aspect));
        } else {
          nextW = Math.max(minW, Math.round(nextH * aspect));
          nextH = Math.max(minH, Math.round(nextW / aspect));
        }
      }

      const nextX =
        handle === 'nw' || handle === 'sw' || handle === 'w'
          ? Math.round(startX + (startW - nextW))
          : signX === 0 && lockAspect
            ? Math.round(startX + (startW - nextW) / 2)
            : startX;
      const nextY =
        handle === 'nw' || handle === 'ne' || handle === 'n'
          ? Math.round(startY + (startH - nextH))
          : signY === 0 && lockAspect
            ? Math.round(startY + (startH - nextH) / 2)
            : startY;

      setResizingDim({ nodeId: node.id, width: nextW, height: nextH });
      setData((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === node.id
            ? { ...n, x: nextX, y: nextY, width: nextW, height: nextH }
            : n
        ),
      }));
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setResizingDim(null);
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

  // Dragging a connector arrow from any node port to another node OR empty space (auto-spawns connected card!)
  const startEdgeDrag = (
    e: React.PointerEvent,
    fromNode: CanvasNode,
    fromSide: CanvasEdgeSide
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (readOnly) return;

    const anchor = getAnchorPoint(fromNode, fromSide);

    const findTargetUnderPoint = (pt: { x: number; y: number }) => {
      const candidates = [...dataRef.current.nodes]
        .reverse()
        .filter(
          (n) =>
            n.id !== fromNode.id &&
            pt.x >= n.x - 16 &&
            pt.x <= n.x + n.width + 16 &&
            pt.y >= n.y - 16 &&
            pt.y <= n.y + n.height + 16
        );
      return candidates.find((n) => n.type !== 'group') || candidates[0] || null;
    };

    setConnecting({
      fromNodeId: fromNode.id,
      fromSide,
      cursorX: anchor.x,
      cursorY: anchor.y,
    });

    const onMove = (ev: PointerEvent) => {
      const pt = screenToWorld(ev.clientX, ev.clientY);
      const hovered = findTargetUnderPoint(pt);
      const hoveredSide = hovered ? findNearestAnchorSide(hovered, pt) : undefined;
      setConnecting({
        fromNodeId: fromNode.id,
        fromSide,
        cursorX: pt.x,
        cursorY: pt.y,
        hoveredTargetId: hovered?.id,
        hoveredTargetSide: hoveredSide,
      });
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const pt = screenToWorld(ev.clientX, ev.clientY);
      setConnecting(null);

      const target = findTargetUnderPoint(pt);
      if (target) {
        const toSide = findNearestAnchorSide(target, pt);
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
        return;
      }

      // Dropped on empty canvas (> 40px from port) -> auto-create connected card (Figma/Canvas flow!)
      if (Math.hypot(pt.x - anchor.x, pt.y - anchor.y) < 40) return;

      const isStickySource = Boolean(fromNode.sticky);
      const isShapeSource = fromNode.type === 'shape';
      const w = isStickySource ? 190 : isShapeSource ? Math.max(160, fromNode.width) : 240;
      const h = isStickySource ? 190 : isShapeSource ? Math.max(88, fromNode.height) : 130;
      const spawnedNode: CanvasNode = isShapeSource
        ? {
            id: genId('shape'),
            type: 'shape',
            shape: fromNode.shape || 'rounded',
            x: Math.round(pt.x - w / 2),
            y: Math.round(pt.y - h / 2),
            width: w,
            height: h,
            color: fromNode.color || '5',
            text: '',
          }
        : isStickySource
          ? {
              id: genId('sticky'),
              type: 'text',
              sticky: true,
              x: Math.round(pt.x - w / 2),
              y: Math.round(pt.y - h / 2),
              width: w,
              height: h,
              color: fromNode.color || '3',
              text: '',
            }
          : {
              id: genId('text'),
              type: 'text',
              x: Math.round(pt.x - w / 2),
              y: Math.round(pt.y - h / 2),
              width: w,
              height: h,
              color: fromNode.color || 'default',
              text: '',
            };

      const { toSide } = pickBestSides(fromNode, spawnedNode);
      const newEdge: CanvasEdge = {
        id: genId('edge'),
        fromNode: fromNode.id,
        fromSide,
        toNode: spawnedNode.id,
        toSide,
        toEnd: 'arrow',
        fromEnd: 'none',
      };
      commitData((prev) => ({
        ...prev,
        nodes: [...prev.nodes, spawnedNode],
        edges: [...prev.edges, newEdge],
      }));
      setSelectedNodeIds([spawnedNode.id]);
      setSelectedEdgeId(null);
      beginInlineEdit('node', spawnedNode.id);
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

  const baseLookup = useMemo(() => {
    const map = new Map<string, BaseConfig>();
    for (const b of allBases) {
      map.set(b.id, b);
      if (b.filePath) {
        map.set(b.filePath, b);
        const baseName = b.filePath.split('/').pop();
        if (baseName && !map.has(baseName)) {
          map.set(baseName, b);
        }
      }
    }
    return map;
  }, [allBases]);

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

  // Canvas search matches (Cmd+F)
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [] as CanvasNode[];
    return data.nodes.filter((n) => {
      if (n.text && n.text.toLowerCase().includes(q)) return true;
      if (n.label && n.label.toLowerCase().includes(q)) return true;
      if (n.url && n.url.toLowerCase().includes(q)) return true;
      if (n.caption && n.caption.toLowerCase().includes(q)) return true;
      if (n.type === 'file' && n.file) {
        const linked = noteLookup.get(n.file);
        if (linked && linked.title.toLowerCase().includes(q)) return true;
        if (n.file.toLowerCase().includes(q)) return true;
      }
      return false;
    });
  }, [data.nodes, searchQuery, noteLookup]);

  const searchMatchIdSet = useMemo(
    () => new Set(searchMatches.map((n) => n.id)),
    [searchMatches]
  );

  const focusNodeInViewport = useCallback((target: CanvasNode) => {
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
    setSelectedNodeIds([target.id]);
    setSelectedEdgeId(null);
  }, []);

  const stepSearchMatch = useCallback(
    (delta: 1 | -1) => {
      if (searchMatches.length === 0) return;
      const nextIdx = (searchMatchIdx + delta + searchMatches.length) % searchMatches.length;
      setSearchMatchIdx(nextIdx);
      focusNodeInViewport(searchMatches[nextIdx]);
    },
    [searchMatches, searchMatchIdx, focusNodeInViewport]
  );

  const searchMatchesRef = useRef(searchMatches);
  searchMatchesRef.current = searchMatches;

  useEffect(() => {
    setSearchMatchIdx(0);
    if (searchOpen && searchMatchesRef.current.length > 0) {
      focusNodeInViewport(searchMatchesRef.current[0]);
    }
  }, [searchQuery, searchOpen, focusNodeInViewport]);

  // Whether current selection supports Auto Layout (a Frame/Group with items OR 2+ selected nodes)
  const autoLayoutMeta = useMemo(() => {
    if (selectedNodes.length === 1 && selectedNodes[0].type === 'group') {
      const childCount = getDirectGroupChildren(data.nodes, selectedNodes[0]).length;
      return { enabled: childCount > 0, isFrame: true, itemCount: childCount };
    }
    if (selectedNodes.length >= 2) {
      return { enabled: true, isFrame: false, itemCount: selectedNodes.length };
    }
    return { enabled: false, isFrame: false, itemCount: 0 };
  }, [selectedNodes, data.nodes]);

  // Sync Auto Layout UI config when selecting a Frame/Group that has saved layout settings
  const selectedSingleGroupLayout =
    selectedNodes.length === 1 && selectedNodes[0].type === 'group'
      ? selectedNodes[0].layout
      : undefined;
  useEffect(() => {
    if (!selectedSingleGroupLayout) return;
    setAutoLayoutConfig((prev) => ({
      ...prev,
      direction: selectedSingleGroupLayout.direction,
      gap: selectedSingleGroupLayout.gap,
      padding: selectedSingleGroupLayout.padding,
      align: selectedSingleGroupLayout.align,
      fitFrame: selectedSingleGroupLayout.fitFrame ?? true,
    }));
  }, [selectedSingleGroupLayout]);

  // Edge geometry lookup (used for both SVG paths and auto-sized HTML label pills / inline editing)
  const edgeGeometries = useMemo(() => {
    return data.edges
      .map((edge) => {
        const fromNode = nodeMap.get(edge.fromNode);
        const toNode = nodeMap.get(edge.toNode);
        if (!fromNode || !toNode) return null;
        const auto = pickBestSides(fromNode, toNode);
        const fSide = edge.fromSide || auto.fromSide;
        const tSide = edge.toSide || auto.toSide;
        const p1 = getAnchorPoint(fromNode, fSide);
        const p2 = getAnchorPoint(toNode, tSide);
        const { path, midX, midY } = buildBezierEdgePath(p1, fSide, p2, tSide);
        return { edge, path, midX, midY };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [data.edges, nodeMap]);

  // Mini-map bounds
  const miniMapMetrics = useMemo(() => {
    const mapW = 156;
    const mapH = 98;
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

  const handleScale = 1 / Math.max(0.35, Math.min(1.15, camera.zoom));

  const gridSize = 24 * camera.zoom;
  const cursorClass =
    spacePressed || tool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : tool === 'zoom'
        ? 'cursor-zoom-in'
        : tool === 'draw' && !readOnly
          ? 'cursor-none'
          : tool !== 'select'
            ? 'cursor-crosshair'
            : 'cursor-default';

  const toolGroups: {
    id: string;
    items: {
      id: CanvasTool | 'image';
      label: string;
      shortcut: string;
      Icon: React.FC<{ size?: number }>;
      readOnlyAllowed?: boolean;
    }[];
  }[] = [
    {
      id: 'nav',
      items: [
        { id: 'select', label: isEn ? 'Select / Move' : 'Seç / Taşı', shortcut: 'V', Icon: MousePointer2, readOnlyAllowed: true },
        { id: 'pan', label: isEn ? 'Pan (Hand)' : 'Kaydır (El)', shortcut: 'H', Icon: Hand, readOnlyAllowed: true },
        { id: 'zoom', label: isEn ? 'Zoom (Click / Drag box, Alt+Click out)' : 'Yakınlaştır (Tıkla / Alan seç, Alt+Tıkla uzaklaştır)', shortcut: 'Z', Icon: ZoomIn, readOnlyAllowed: true },
      ],
    },
    {
      id: 'create',
      items: [
        { id: 'text', label: isEn ? 'Text Card' : 'Metin Kartı', shortcut: 'T', Icon: Type },
        { id: 'sticky', label: isEn ? 'Sticky Note' : 'Yapışkan Not', shortcut: 'S', Icon: StickyNote },
        { id: 'shape', label: isEn ? 'Diagram Shape' : 'Diyagram Şekli', shortcut: 'R', Icon: Square },
        { id: 'group', label: isEn ? 'Frame / Group' : 'Çerçeve / Grup', shortcut: 'G', Icon: Frame },
      ],
    },
    {
      id: 'media',
      items: [
        { id: 'note', label: isEn ? 'Embed Vault Note' : 'Vault Notu Göm', shortcut: 'N', Icon: FileText },
        { id: 'image', label: isEn ? 'Insert Image' : 'Görsel Ekle', shortcut: 'I', Icon: ImagePlus },
        { id: 'link', label: isEn ? 'Web Link' : 'Web Bağlantısı', shortcut: 'L', Icon: Link2 },
      ],
    },
    {
      id: 'flow',
      items: [
        { id: 'draw', label: isEn ? 'Freehand Draw' : 'Serbest Çizim', shortcut: 'B', Icon: PenTool },
      ],
    },
  ];

  // Build contextual right-click menu items (Empty Canvas, Node(s), or Edge)
  const contextMenuItems = useMemo<CanvasContextMenuItem[]>(() => {
    if (!contextMenu) return [];

    if (contextMenu.kind === 'edge' && contextMenu.targetId) {
      const targetEdge = data.edges.find((ed) => ed.id === contextMenu.targetId);
      if (!targetEdge) return [];
      const isBidir = targetEdge.fromEnd === 'arrow' && targetEdge.toEnd !== 'none';
      return [
        {
          id: 'edge-label',
          label: isEn ? 'Edit label' : 'Etiketi düzenle',
          icon: <Pencil size={12} />,
          disabled: readOnly,
          onClick: () => beginInlineEdit('edge', targetEdge.id),
        },
        {
          id: 'edge-swap',
          label: isEn ? 'Swap direction' : 'Yönü ters çevir',
          icon: <ArrowLeftRight size={12} />,
          disabled: readOnly,
          onClick: () =>
            commitData((prev) => ({
              ...prev,
              edges: prev.edges.map((ed) =>
                ed.id === targetEdge.id
                  ? {
                      ...ed,
                      fromNode: ed.toNode,
                      toNode: ed.fromNode,
                      fromSide: ed.toSide,
                      toSide: ed.fromSide,
                    }
                  : ed
              ),
            })),
        },
        {
          id: 'edge-bidir',
          label: isBidir
            ? isEn
              ? 'Single arrow'
              : 'Tek yönlü ok'
            : isEn
              ? 'Bidirectional arrow'
              : 'Çift yönlü ok',
          icon: <ArrowRight size={12} />,
          disabled: readOnly,
          onClick: () =>
            commitData((prev) => ({
              ...prev,
              edges: prev.edges.map((ed) =>
                ed.id === targetEdge.id
                  ? isBidir
                    ? { ...ed, fromEnd: 'none', toEnd: 'arrow' }
                    : { ...ed, fromEnd: 'arrow', toEnd: 'arrow' }
                  : ed
              ),
            })),
        },
        {
          id: 'edge-dashed',
          label: targetEdge.dashed
            ? isEn
              ? 'Solid line'
              : 'Düz çizgi'
            : isEn
              ? 'Dashed line'
              : 'Kesikli çizgi',
          icon: <Spline size={12} />,
          disabled: readOnly,
          onClick: () =>
            commitData((prev) => ({
              ...prev,
              edges: prev.edges.map((ed) =>
                ed.id === targetEdge.id ? { ...ed, dashed: !ed.dashed } : ed
              ),
            })),
        },
        { kind: 'divider', id: 'edge-div' },
        {
          id: 'edge-del',
          label: isEn ? 'Delete connection' : 'Bağlantıyı sil',
          shortcut: '⌫',
          icon: <Trash2 size={12} />,
          danger: true,
          disabled: readOnly,
          onClick: () => {
            commitData((prev) => ({
              ...prev,
              edges: prev.edges.filter((ed) => ed.id !== targetEdge.id),
            }));
            setSelectedEdgeId(null);
          },
        },
      ];
    }

    if (contextMenu.kind === 'node') {
      const single = selectedNodes.length === 1 ? selectedNodes[0] : null;
      const singleLinkedNote =
        single && single.type === 'file' && single.file
          ? noteLookup.get(single.file)
          : undefined;
      const items: CanvasContextMenuItem[] = [];

      if (single && single.type === 'file' && singleLinkedNote) {
        items.push(
          {
            id: 'node-peek',
            label: isEn ? 'Open in Side Peek' : 'Yan Panelde Aç',
            shortcut: '↵',
            icon: <Eye size={12} />,
            onClick: () => onPeekNote(singleLinkedNote.id),
          },
          {
            id: 'node-open',
            label: isEn ? 'Open Full Page' : 'Tam Sayfa Aç',
            icon: <ExternalLink size={12} />,
            onClick: () => onOpenNote(singleLinkedNote.id),
          },
          { kind: 'divider', id: 'div-file' }
        );
      } else if (single && single.type === 'image') {
        items.push(
          {
            id: 'node-crop',
            label: isEn ? 'Crop image' : 'Görseli kırp',
            icon: <Crop size={12} />,
            disabled: readOnly,
            onClick: () => setCroppingImageNodeId(single.id),
          },
          {
            id: 'node-caption',
            label: isEn ? 'Edit caption' : 'Alt metni düzenle',
            icon: <Type size={12} />,
            disabled: readOnly,
            onClick: () => beginInlineEdit('node', single.id),
          },
          { kind: 'divider', id: 'div-img' }
        );
      } else if (single) {
        items.push({
          id: 'node-edit',
          label: isEn ? 'Edit content' : 'İçeriği düzenle',
          shortcut: '↵',
          icon: <Pencil size={12} />,
          disabled: readOnly,
          onClick: () => beginInlineEdit('node', single.id),
        });
        if (single.type === 'text' && !single.sticky) {
          items.push({
            id: 'node-to-shape',
            label: isEn ? 'Convert to Shape' : 'Şekle dönüştür',
            icon: <Square size={12} />,
            disabled: readOnly,
            onClick: () => convertNodeKind(single.id, 'shape'),
          });
        } else if (single.type === 'shape') {
          items.push({
            id: 'node-to-text',
            label: isEn ? 'Convert to Text' : 'Metne dönüştür',
            icon: <Type size={12} />,
            disabled: readOnly,
            onClick: () => convertNodeKind(single.id, 'text'),
          });
        }
        items.push({ kind: 'divider', id: 'div-edit' });
      }

      items.push(
        {
          id: 'node-copy',
          label: isEn ? 'Copy' : 'Kopyala',
          shortcut: '⌘C',
          icon: <Copy size={12} />,
          onClick: () => {
            copySelectionToClipboard();
          },
        },
        {
          id: 'node-cut',
          label: isEn ? 'Cut' : 'Kes',
          shortcut: '⌘X',
          icon: <Scissors size={12} />,
          disabled: readOnly,
          onClick: () => {
            if (copySelectionToClipboard()) deleteSelection();
          },
        },
        {
          id: 'node-dup',
          label: isEn ? 'Duplicate' : 'Çoğalt',
          shortcut: '⌘D',
          icon: <Copy size={12} />,
          disabled: readOnly,
          onClick: duplicateSelection,
        },
        ...(autoLayoutMeta.enabled
          ? [
              {
                id: 'node-al-vert',
                label: autoLayoutMeta.isFrame
                  ? isEn
                    ? 'Auto Layout: Vertical Stack'
                    : 'Dikey Diziye Diz (Auto Layout)'
                  : isEn
                    ? 'Stack Vertically'
                    : 'Dikey Dizi Yap',
                icon: <Rows3 size={12} />,
                disabled: readOnly,
                onClick: () => handleApplyAutoLayout({ direction: 'vertical' }),
              },
              {
                id: 'node-al-horiz',
                label: autoLayoutMeta.isFrame
                  ? isEn
                    ? 'Auto Layout: Horizontal Row'
                    : 'Yatay Diziye Diz (Auto Layout)'
                  : isEn
                    ? 'Stack Horizontally'
                    : 'Yatay Dizi Yap',
                icon: <Columns3 size={12} />,
                disabled: readOnly,
                onClick: () => handleApplyAutoLayout({ direction: 'horizontal' }),
              },
            ]
          : []),
        {
          id: 'node-wrap',
          label: isEn ? 'Wrap in Frame' : 'Çerçeveye Al',
          shortcut: '⌘G',
          icon: <Group size={12} />,
          disabled: readOnly,
          onClick: handleWrapSelectionInGroup,
        },
        { kind: 'divider', id: 'div-z' },
        {
          id: 'z-front',
          label: isEn ? 'Bring to Front' : 'En Öne Getir',
          shortcut: '⇧]',
          icon: <ArrowUpToLine size={12} />,
          disabled: readOnly,
          onClick: () => handleReorderZOrder('front'),
        },
        {
          id: 'z-forward',
          label: isEn ? 'Bring Forward' : 'Bir Öne Al',
          shortcut: ']',
          icon: <ArrowUp size={12} />,
          disabled: readOnly,
          onClick: () => handleReorderZOrder('forward'),
        },
        {
          id: 'z-backward',
          label: isEn ? 'Send Backward' : 'Bir Arkaya Al',
          shortcut: '[',
          icon: <ArrowDown size={12} />,
          disabled: readOnly,
          onClick: () => handleReorderZOrder('backward'),
        },
        {
          id: 'z-back',
          label: isEn ? 'Send to Back' : 'En Arkaya Gönder',
          shortcut: '⇧[',
          icon: <ArrowDownToLine size={12} />,
          disabled: readOnly,
          onClick: () => handleReorderZOrder('back'),
        },
        { kind: 'divider', id: 'div-del' },
        {
          id: 'node-del',
          label:
            selectedNodes.length > 1
              ? isEn
                ? `Delete ${selectedNodes.length} items`
                : `${selectedNodes.length} öğeyi sil`
              : isEn
                ? 'Delete'
                : 'Sil',
          shortcut: '⌫',
          icon: <Trash2 size={12} />,
          danger: true,
          disabled: readOnly,
          onClick: deleteSelection,
        }
      );

      return items;
    }

    // Empty Canvas right-click menu
    const { x, y } = contextMenu.world;
    const hasClip = Boolean(sharedCanvasClipboard && sharedCanvasClipboard.nodes.length > 0);
    return [
      {
        id: 'add-text',
        label: isEn ? 'Add Text Card' : 'Metin Kartı Ekle',
        shortcut: 'T',
        icon: <Type size={12} />,
        disabled: readOnly,
        onClick: () => createNodeAt('text', x, y),
      },
      {
        id: 'add-sticky',
        label: isEn ? 'Add Sticky Note' : 'Yapışkan Not Ekle',
        shortcut: 'S',
        icon: <StickyNote size={12} />,
        disabled: readOnly,
        onClick: () => createNodeAt('sticky', x, y),
      },
      {
        id: 'add-shape',
        label: isEn ? 'Add Shape' : 'Şekil Ekle',
        shortcut: 'R',
        icon: <Square size={12} />,
        disabled: readOnly,
        onClick: () => createNodeAt('shape', x, y),
      },
      {
        id: 'add-group',
        label: isEn ? 'Add Frame / Group' : 'Çerçeve / Grup Ekle',
        shortcut: 'G',
        icon: <Frame size={12} />,
        disabled: readOnly,
        onClick: () => createNodeAt('group', x, y),
      },
      { kind: 'divider', id: 'div-add-media' },
      {
        id: 'add-note',
        label: isEn ? 'Embed Vault Note…' : 'Vault Notu Göm…',
        shortcut: 'N',
        icon: <FileText size={12} />,
        disabled: readOnly,
        onClick: () => {
          setNotePickerPos({ x, y });
          setNotePickerQuery('');
        },
      },
      {
        id: 'add-image',
        label: isEn ? 'Insert Image…' : 'Görsel Ekle…',
        shortcut: 'I',
        icon: <ImagePlus size={12} />,
        disabled: readOnly,
        onClick: () => void handlePickImageForCanvas({ x, y }),
      },
      {
        id: 'add-link',
        label: isEn ? 'Add Web Link' : 'Web Bağlantısı Ekle',
        shortcut: 'L',
        icon: <Link2 size={12} />,
        disabled: readOnly,
        onClick: () => createNodeAt('link', x, y),
      },
      ...(hasClip
        ? [
            { kind: 'divider' as const, id: 'div-paste' },
            {
              id: 'paste-here',
              label: isEn ? 'Paste here' : 'Buraya yapıştır',
              shortcut: '⌘V',
              icon: <ClipboardPaste size={12} />,
              disabled: readOnly,
              onClick: () => {
                pasteFromCanvasClipboard({ x, y });
              },
            },
          ]
        : []),
      { kind: 'divider', id: 'div-view' },
      {
        id: 'view-fit',
        label: isEn ? 'Fit all to screen' : 'Tümünü ekrana sığdır',
        shortcut: '⇧1',
        icon: <Maximize2 size={12} />,
        onClick: fitAllToView,
      },
      {
        id: 'view-reset',
        label: isEn ? 'Reset zoom (100%)' : 'Yakınlaştırmayı sıfırla (%100)',
        shortcut: '⌘0',
        icon: <Search size={12} />,
        onClick: () => zoomAroundViewportCenter(1, 'exact'),
      },
    ];
  }, [
    contextMenu,
    data.edges,
    selectedNodes,
    noteLookup,
    isEn,
    readOnly,
    beginInlineEdit,
    commitData,
    onPeekNote,
    onOpenNote,
    copySelectionToClipboard,
    deleteSelection,
    duplicateSelection,
    autoLayoutMeta,
    handleApplyAutoLayout,
    handleWrapSelectionInGroup,
    handleReorderZOrder,
    createNodeAt,
    handlePickImageForCanvas,
    pasteFromCanvasClipboard,
    fitAllToView,
    zoomAroundViewportCenter,
  ]);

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
    <div className="flex-1 flex flex-col h-full w-full overflow-hidden bg-[var(--vsc-editor-bg)] relative select-none kalem-font-sans">
      {/* Infinite Canvas Viewport */}
      <div
        ref={viewportRef}
        onPointerDown={handleCanvasPointerDown}
        onDoubleClick={(e) => {
          if (readOnly || tool !== 'select' || spacePressed) return;
          if (e.target !== viewportRef.current) return;
          const world = screenToWorld(e.clientX, e.clientY);
          createNodeAt('text', world.x, world.y);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          setToolbarPopover(null);
          const world = screenToWorld(e.clientX, e.clientY);
          setContextMenu({
            screen: { x: e.clientX, y: e.clientY },
            world,
            kind: 'canvas',
          });
        }}
        onPointerMove={(e) => {
          const pt = screenToWorld(e.clientX, e.clientY);
          lastCursorWorldRef.current = pt;
          if (tool === 'draw' && !readOnly && !spacePressed) {
            setDrawCursorWorld(pt);
          } else if (drawCursorWorld) {
            setDrawCursorWorld(null);
          }
          presenceRef.current?.setCursor(pt);
        }}
        onPointerLeave={() => {
          setDrawCursorWorld(null);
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
          {/* Nodes Layer */}
          {sortedNodes.map((node) => {
            if (node.hidden) return null;
            const isSelected = selectedNodeIds.includes(node.id);
            const isEditing = editingNodeId === node.id;
            const isConnectTarget = connecting?.hoveredTargetId === node.id;
            const isSearchHit = Boolean(searchQuery.trim()) && searchMatchIdSet.has(node.id);
            const isResizingThis = resizingDim?.nodeId === node.id;
            const colorMeta = getColorMeta(node.color);
            const isGroup = node.type === 'group';
            const isShape = node.type === 'shape';
            const isFile = node.type === 'file';
            const isLink = node.type === 'link';
            const isImage = node.type === 'image';
            const isSticky = Boolean(node.sticky);
            const isPlainText = node.type === 'text' && !isSticky;
            const isWritingPlainText = isPlainText && isEditing;
            const isPlainTextBlock = isPlainText && !isEditing;
            const isTransparentText =
              isPlainText && (!node.color || node.color === 'default');
            const isTintedText =
              isPlainText && Boolean(node.color && node.color !== 'default');
            const isDiamondShape = isShape && node.shape === 'diamond';
            const isFlatFilled = isShape || isTintedText;
            const linkedNote = isFile && node.file ? noteLookup.get(node.file) : undefined;
            const linkedBase = isFile && node.file ? baseLookup.get(node.file) : undefined;
            const remoteSelectors = remoteSelectionByNodeId.get(node.id);
            const remoteColor = remoteSelectors?.[0]?.color;

            const shapeRadius =
              isShape && node.shape === 'circle'
                ? '9999px'
                : isShape && node.shape === 'pill'
                  ? '9999px'
                  : '2px';

            const stickyBg =
              STICKY_PAPER_COLORS[node.color || '3'] || STICKY_PAPER_COLORS['3'];

            const nodeBg =
              isSticky || isDiamondShape || isTransparentText
                ? 'transparent'
                : isShape || isTintedText
                  ? colorMeta.flatBg
                  : isImage
                    ? 'var(--vsc-elevated)'
                    : isGroup
                      ? node.color && node.color !== 'default'
                        ? colorMeta.bg
                        : 'var(--vsc-sidebar-bg)'
                      : colorMeta.bg;

            const hasSurfaceBorder =
              isGroup ||
              isFile ||
              isLink ||
              isImage ||
              (isPlainTextBlock && isTintedText);
            const showHighlightRing =
              isSelected || isConnectTarget || isSearchHit || Boolean(remoteColor);

            return (
              <div
                key={node.id}
                onPointerDown={(e) => handleNodePointerDown(e, node)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setToolbarPopover(null);
                  setSelectedEdgeId(null);
                  if (!selectedNodeIds.includes(node.id)) {
                    setSelectedNodeIds([node.id]);
                  }
                  setContextMenu({
                    screen: { x: e.clientX, y: e.clientY },
                    world: screenToWorld(e.clientX, e.clientY),
                    kind: 'node',
                    targetId: node.id,
                  });
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (isFile && linkedNote) {
                    if (e.metaKey || e.ctrlKey) {
                      onOpenNote(linkedNote.id);
                    } else {
                      onPeekNote(linkedNote.id);
                    }
                  } else if (isFile && linkedBase) {
                    onOpenBase?.(linkedBase.id);
                  } else if (!isImage && !readOnly && !node.locked) {
                    beginInlineEdit('node', node.id);
                    setSelectedNodeIds([node.id]);
                  }
                }}
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.width,
                  height: node.height,
                  borderRadius: isPlainTextBlock && isTintedText
                    ? '8px'
                    : isWritingPlainText
                      ? '6px'
                      : isDiamondShape
                        ? '4px'
                        : shapeRadius,
                  backgroundColor: nodeBg,
                  color: isFlatFilled ? colorMeta.flatFg : undefined,
                  borderColor: hasSurfaceBorder
                    ? isSelected || isConnectTarget
                      ? 'var(--accent)'
                      : remoteColor ||
                        (isPlainTextBlock && isTintedText
                          ? colorMeta.border
                          : 'var(--vsc-border)')
                    : 'transparent',
                  boxShadow: isSticky
                    ? remoteColor && !isSelected
                      ? `0 0 0 2px ${remoteColor}`
                      : undefined
                    : remoteColor && !isSelected
                      ? `0 0 0 2px ${remoteColor}`
                      : isPlainTextBlock && isTintedText
                        ? '0 1px 3px rgba(0, 0, 0, 0.08)'
                        : undefined,
                }}
                className={`group/node absolute pointer-events-auto transition-shadow ${
                  hasSurfaceBorder ? 'border border-solid' : 'border-0'
                } ${isSticky ? 'terracota-sticky-note' : ''} ${
                  isFlatFilled ? 'terracota-flat-fill' : ''
                } ${isGroup ? 'opacity-95' : ''} ${
                  isWritingPlainText
                    ? ''
                    : isSelected
                      ? 'ring-2 ring-[var(--accent)]'
                      : isConnectTarget
                        ? 'ring-2 ring-[var(--accent)]/80'
                        : isSearchHit
                          ? 'ring-2 ring-amber-400/80'
                          : ''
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
                {/* GROUP / CANVAS FRAME */}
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
                        onBlur={exitInlineEdit}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') exitInlineEdit();
                        }}
                        className="px-2 py-0.5 rounded bg-[var(--vsc-elevated)] border border-[var(--accent)] text-xs font-semibold text-[var(--text-primary)] outline-none"
                      />
                    ) : (
                      <div className="inline-flex items-center gap-1.5">
                        {node.isFlowStart && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 text-[9.5px] font-semibold text-sky-400">
                            <Play size={8.5} className="fill-current" />
                            <span>Flow</span>
                          </span>
                        )}
                        <span className="px-1 py-0.5 text-[11.5px] font-semibold text-[var(--text-secondary)]">
                          {node.label || (isEn ? 'Frame' : 'Çerçeve')}
                        </span>
                        {node.layout && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (readOnly) return;
                              commitData((prev) => ({
                                ...prev,
                                nodes: applyAutoLayout(prev.nodes, [node.id], {
                                  ...node.layout!,
                                  autoSizeItems: false,
                                }),
                              }));
                            }}
                            title={
                              isEn
                                ? 'Re-apply Auto Layout'
                                : 'Otomatik Dizilimi Yenile'
                            }
                            className="px-1.5 py-0.5 rounded bg-[var(--vsc-elevated)]/90 border border-[var(--vsc-border)] text-[9.5px] font-mono-code text-[var(--text-muted)] hover:text-[var(--accent)] hover:border-[var(--accent)] transition cursor-pointer"
                          >
                            {node.layout.direction === 'horizontal' ? '↔' : '↕'}{' '}
                            {node.layout.gap}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* EMBEDDED VAULT NOTE OR BASE CARD (Vault JSON Canvas file node) */}
                {isFile && linkedBase && (
                  <div
                    className="w-full h-full flex flex-col overflow-hidden rounded-lg bg-[var(--vsc-editor-bg)]"
                    onPointerDown={(e) => e.stopPropagation()}
                    onWheel={(e) => e.stopPropagation()}
                  >
                    <div className="px-3 py-1.5 border-b border-[var(--vsc-border)] flex items-center justify-between gap-2 bg-[var(--vsc-sidebar-bg)] shrink-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <AppIcon
                          icon={linkedBase.icon}
                          fallback="database"
                          size={13}
                          className="text-[var(--text-secondary)]"
                        />
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {linkedBase.name}
                        </span>
                      </div>
                      {onOpenBase && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenBase(linkedBase.id);
                          }}
                          className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer outline-none"
                          title={isEn ? 'Open Base full page' : 'Base sayfasını tam aç'}
                        >
                          <ExternalLink size={11} />
                        </button>
                      )}
                    </div>
                    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                      <BaseView
                        embedded
                        base={linkedBase}
                        allBases={allBases}
                        allNotes={allNotes}
                        readOnlyOverride={readOnly}
                        onOpenNote={(id) => onOpenNote(id)}
                        onUpdateNoteFrontmatter={
                          onUpdateNoteFrontmatter || (async () => {})
                        }
                        onCreateRecord={
                          onCreateDatabaseRecord || (async () => {})
                        }
                        onUpdateBaseConfig={
                          onUpdateBaseConfig || (async () => {})
                        }
                      />
                    </div>
                  </div>
                )}

                {isFile && !linkedBase && (
                  <div className="w-full h-full flex flex-col overflow-hidden rounded-lg">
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
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onPeekNote(linkedNote.id);
                            }}
                            className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer outline-none"
                            title={isEn ? 'Open in Side Peek' : 'Yan panelde aç'}
                          >
                            <Eye size={11} />
                          </button>
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenNote(linkedNote.id);
                            }}
                            className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer outline-none"
                            title={isEn ? 'Open full page' : 'Tam sayfa aç'}
                          >
                            <ExternalLink size={11} />
                          </button>
                        </div>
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
                  <div className="w-full h-full flex flex-col rounded-lg overflow-hidden bg-[var(--vsc-sidebar-bg)]">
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
                                exitInlineEdit();
                              }
                            }}
                            onBlur={exitInlineEdit}
                            placeholder={isEn ? 'Write a caption...' : 'Alt metin yaz...'}
                            className="w-full bg-transparent text-center text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                          />
                        ) : (
                          <div
                            onClick={() => {
                              if (!readOnly) beginInlineEdit('node', node.id);
                            }}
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
                        onBlur={exitInlineEdit}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') exitInlineEdit();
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

                {/* TEXT / CANVAS STICKY NOTE / CANVAS FLAT DIAGRAM SHAPE */}
                {(node.type === 'text' || isShape) && (
                  <>
                    {isSticky && (
                      <div className="terracota-sticky-paper absolute inset-0 pointer-events-none">
                        <div
                          className="terracota-sticky-sheet absolute inset-0"
                          style={{ backgroundColor: stickyBg }}
                        />
                        <div
                          className="terracota-sticky-fold absolute bottom-0 right-0 w-[20px] h-[20px]"
                          style={{
                            backgroundColor: stickyBg,
                            backgroundImage:
                              'linear-gradient(135deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.18) 100%)',
                          }}
                        />
                      </div>
                    )}
                    {isDiamondShape && (
                      <svg
                        viewBox="0 0 100 100"
                        preserveAspectRatio="none"
                        className="absolute inset-0 w-full h-full pointer-events-none"
                      >
                        <path
                          d="M 45 5 Q 50 0 55 5 L 95 45 Q 100 50 95 55 L 55 95 Q 50 100 45 95 L 5 55 Q 0 50 5 45 Z"
                          fill={colorMeta.flatBg}
                        />
                      </svg>
                    )}
                    <div
                      className={`relative z-10 w-full h-full flex ${
                        isSticky
                          ? 'px-3.5 pt-5 pb-4'
                          : isDiamondShape
                            ? 'px-7 py-5'
                            : 'p-3'
                      } ${
                        isShape
                          ? 'items-center justify-center text-center'
                          : 'flex-col items-stretch'
                      } overflow-hidden`}
                    >
                      <CanvasRichText
                        value={node.text || ''}
                        isEditing={isEditing}
                        centered={isShape}
                        autoGrow={isEditing && isPlainText}
                        placeholder={
                          node.sticky
                            ? isEn
                              ? 'Double-click to write…'
                              : 'Çift tıkla yaz…'
                            : isEn
                              ? 'Double-click to type…'
                              : 'Yazmak için çift tıkla…'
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
                        onContentHeightChange={
                          isEditing && isPlainText
                            ? (contentH) => {
                                const nextH = Math.ceil(contentH + 24);
                                if (nextH > node.height + 2) {
                                  commitData(
                                    (prev) => ({
                                      ...prev,
                                      nodes: prev.nodes.map((n) =>
                                        n.id === node.id ? { ...n, height: nextH } : n
                                      ),
                                    }),
                                    false
                                  );
                                }
                              }
                            : undefined
                        }
                        onExitEdit={exitInlineEdit}
                        onTurnIntoPage={onTurnIntoPage}
                      />
                    </div>
                  </>
                )}

                {/* 4 Connection Anchor Handles (when enabled) */}
                {showConnectionDots && !isGroup && !readOnly && !node.locked && !isWritingPlainText && (
                  <>
                    {(
                      [
                        { side: 'top' as const, cls: '-top-1.5 left-1/2 -translate-x-1/2' },
                        { side: 'right' as const, cls: 'top-1/2 -right-1.5 -translate-y-1/2' },
                        { side: 'bottom' as const, cls: '-bottom-1.5 left-1/2 -translate-x-1/2' },
                        { side: 'left' as const, cls: 'top-1/2 -left-1.5 -translate-y-1/2' },
                      ] as const
                    ).map(({ side, cls }) => {
                      const isSnappedPort =
                        isConnectTarget && connecting?.hoveredTargetSide === side;
                      return (
                        <button
                          key={side}
                          type="button"
                          onPointerDown={(e) => startEdgeDrag(e, node, side)}
                          title={isEn ? 'Drag to connect (drop on empty space to spawn card)' : 'Bağlantı çek (boş alana bırakınca yeni kart oluşur)'}
                          style={{
                            transform: `scale(${isSnappedPort ? handleScale * 1.35 : handleScale})`,
                          }}
                          className={`absolute ${cls} w-3 h-3 rounded-full border-2 border-[var(--accent)] transition cursor-crosshair z-20 outline-none ${
                            isSnappedPort
                              ? 'bg-[var(--accent)] opacity-100 ring-4 ring-[var(--accent)]/35'
                              : `bg-[var(--vsc-elevated)] opacity-0 group-hover/node:opacity-100 ${
                                  isSelected || isConnectTarget ? '!opacity-100' : ''
                                } hover:bg-[var(--accent)]`
                          }`}
                        />
                      );
                    })}
                  </>
                )}

                {/* Photoshop-style Transform Handles (4 corners always; + 4 edge midpoints when Connection Dots are off) */}
                {!readOnly && !node.locked && !isWritingPlainText && (
                  <>
                    {(
                      [
                        { handle: 'nw' as const, cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                        { handle: 'ne' as const, cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                        { handle: 'sw' as const, cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                        { handle: 'se' as const, cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                        ...(!showConnectionDots
                          ? ([
                              { handle: 'n' as const, cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                              { handle: 'e' as const, cls: 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize' },
                              { handle: 's' as const, cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                              { handle: 'w' as const, cls: 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize' },
                            ] as const)
                          : []),
                      ] as const
                    ).map(({ handle, cls }) => (
                      <div
                        key={handle}
                        onPointerDown={(e) => handleResizePointerDown(e, node, handle)}
                        title={
                          isImage
                            ? isEn
                              ? 'Resize (aspect locked — hold Shift to free resize)'
                              : 'Boyutlandır (orantılı — serbest için Shift basılı tut)'
                            : isEn
                              ? 'Transform / Resize (hold Shift to lock aspect ratio)'
                              : 'Boyutlandır (orantılı için Shift basılı tut)'
                        }
                        style={{ transform: `scale(${handleScale})` }}
                        className={`absolute ${cls} w-2.5 h-2.5 rounded-[2px] bg-[var(--vsc-elevated)] border-[1.5px] border-[var(--accent)] z-20 transition-opacity ${
                          isSelected
                            ? 'opacity-100'
                            : handle === 'se'
                              ? 'opacity-0 group-hover/node:opacity-75'
                              : 'opacity-0'
                        }`}
                      />
                    ))}
                  </>
                )}

                {/* Live Figma Dimension Pill while resizing */}
                {isResizingThis && resizingDim && (
                  <div
                    style={{
                      transform: `translateX(-50%) scale(${handleScale})`,
                      transformOrigin: 'top center',
                    }}
                    className="absolute -bottom-7 left-1/2 z-30 px-1.5 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-[10px] font-mono-code font-semibold whitespace-nowrap pointer-events-none shadow-sm"
                  >
                    {resizingDim.width} × {resizingDim.height}
                  </div>
                )}
              </div>
            );
          })}

          {/* Ink Layer (above Canvas objects, below connectors & live cursor) */}
          <svg
            className="overflow-visible absolute top-0 left-0 w-1 h-1 z-10"
            style={{ pointerEvents: 'none' }}
          >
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
          </svg>

          {/* Top SVG Layer: Connectors (Arrows) + Smart Guides + Live Connecting Line (always above nodes!) */}
          <svg
            className="overflow-visible absolute top-0 left-0 w-1 h-1 z-20"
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

            {/* Connectors (Edges) */}
            {edgeGeometries.map(({ edge, path }) => {
              const isSelected = selectedEdgeId === edge.id;
              const colorMeta = getColorMeta(edge.color);
              const markerKey = isSelected ? 'accent' : colorMeta.code;

              return (
                <g key={edge.id} style={{ pointerEvents: 'auto' }}>
                  {/* Wide invisible hit target for easy clicking & double-click label editing */}
                  <path
                    d={path}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={16}
                    className="cursor-pointer"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setContextMenu(null);
                      setToolbarPopover(null);
                      exitInlineEdit();
                      setSelectedEdgeId(edge.id);
                      setSelectedNodeIds([]);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (readOnly) return;
                      setSelectedEdgeId(edge.id);
                      setSelectedNodeIds([]);
                      beginInlineEdit('edge', edge.id);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedEdgeId(edge.id);
                      setSelectedNodeIds([]);
                      setToolbarPopover(null);
                      setContextMenu({
                        screen: { x: e.clientX, y: e.clientY },
                        world: screenToWorld(e.clientX, e.clientY),
                        kind: 'edge',
                        targetId: edge.id,
                      });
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
                </g>
              );
            })}

            {/* Penpot Prototype Flow Noodles for selected nodes with interactions */}
            {data.nodes
              .filter(
                (n) =>
                  !n.hidden &&
                  n.interactions &&
                  n.interactions.length > 0 &&
                  selectedNodeIds.includes(n.id)
              )
              .flatMap((srcNode) =>
                (srcNode.interactions || []).map((inter) => {
                  if (!inter.targetNodeId) return null;
                  const targetNode = data.nodes.find(
                    (t) => t.id === inter.targetNodeId && !t.hidden
                  );
                  if (!targetNode) return null;
                  const x1 = srcNode.x + srcNode.width;
                  const y1 = srcNode.y + srcNode.height / 2;
                  const x2 = targetNode.x;
                  const y2 = targetNode.y + targetNode.height / 2;
                  const dx = Math.max(40, Math.abs(x2 - x1) * 0.45);
                  const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                  return (
                    <g key={`proto-${srcNode.id}-${inter.id}`} className="pointer-events-none">
                      <path
                        d={d}
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth={2}
                        strokeDasharray="6 4"
                      />
                      <circle cx={x1} cy={y1} r={4} fill="#38bdf8" />
                      <circle cx={x2} cy={y2} r={4.5} fill="#38bdf8" />
                    </g>
                  );
                })
              )}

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

            {/* Live Rubber-Band Connector Preview (snaps cleanly to hovered target port!) */}
            {connecting && (() => {
              const fromNode = nodeMap.get(connecting.fromNodeId);
              if (!fromNode) return null;
              const p1 = getAnchorPoint(fromNode, connecting.fromSide);
              const hoveredTarget = connecting.hoveredTargetId
                ? nodeMap.get(connecting.hoveredTargetId)
                : undefined;
              const targetSide =
                hoveredTarget && connecting.hoveredTargetSide
                  ? connecting.hoveredTargetSide
                  : connecting.fromSide === 'right'
                    ? 'left'
                    : connecting.fromSide === 'left'
                      ? 'right'
                      : connecting.fromSide === 'bottom'
                        ? 'top'
                        : 'bottom';
              const p2 =
                hoveredTarget && connecting.hoveredTargetSide
                  ? getAnchorPoint(hoveredTarget, connecting.hoveredTargetSide)
                  : { x: connecting.cursorX, y: connecting.cursorY };
              const { path } = buildBezierEdgePath(
                p1,
                connecting.fromSide,
                p2,
                targetSide
              );
              return (
                <path
                  d={path}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={2}
                  strokeDasharray={hoveredTarget ? undefined : '5 4'}
                  markerEnd="url(#canvas-arrow-accent)"
                />
              );
            })()}
            {/* Live Brush / Highlighter / Eraser Cursor Footprint in Canvas Draw Mode */}
            {tool === 'draw' && !readOnly && !spacePressed && drawCursorWorld && (() => {
              const isEraser = inkSettings.tool === 'eraser';
              const drawTool: 'pen' | 'highlighter' =
                inkSettings.tool === 'highlighter' ? 'highlighter' : 'pen';
              const activeColor = resolveStrokeColor(
                getActiveInkColorCode(inkSettings, drawTool),
                drawTool
              );
              const rWorld = isEraser
                ? (inkSettings.eraserRadius || 16) / Math.max(0.25, camera.zoom)
                : Math.max(
                    2.5 / Math.max(0.25, camera.zoom),
                    (drawTool === 'highlighter'
                      ? inkSettings.highlighterWidth
                      : inkSettings.penWidth) / 2
                  );
              const sw = 1.25 / Math.max(0.25, camera.zoom);
              return (
                <g pointerEvents="none">
                  <circle
                    cx={drawCursorWorld.x}
                    cy={drawCursorWorld.y}
                    r={rWorld}
                    fill={isEraser ? 'rgba(239, 68, 68, 0.12)' : activeColor}
                    fillOpacity={isEraser ? 1 : 0.25}
                    stroke={isEraser ? 'var(--crimson)' : activeColor}
                    strokeWidth={sw}
                    strokeDasharray={
                      isEraser
                        ? `${3 / Math.max(0.25, camera.zoom)} ${2 / Math.max(0.25, camera.zoom)}`
                        : undefined
                    }
                  />
                  {!isEraser && (
                    <circle
                      cx={drawCursorWorld.x}
                      cy={drawCursorWorld.y}
                      r={1.4 / Math.max(0.25, camera.zoom)}
                      fill="var(--text-primary)"
                    />
                  )}
                </g>
              );
            })()}
          </svg>
          {edgeGeometries.map(({ edge, midX, midY }) => {
            const isEditingThisEdge = editingEdgeId === edge.id;
            if (!edge.label && !isEditingThisEdge) return null;
            const isSelected = selectedEdgeId === edge.id;
            return (
              <div
                key={`edge-lbl-${edge.id}`}
                style={{
                  left: midX,
                  top: midY,
                  transform: 'translate(-50%, -50%)',
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setContextMenu(null);
                  setSelectedEdgeId(edge.id);
                  setSelectedNodeIds([]);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (readOnly) return;
                  setSelectedEdgeId(edge.id);
                  setSelectedNodeIds([]);
                  beginInlineEdit('edge', edge.id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSelectedEdgeId(edge.id);
                  setSelectedNodeIds([]);
                  setContextMenu({
                    screen: { x: e.clientX, y: e.clientY },
                    world: screenToWorld(e.clientX, e.clientY),
                    kind: 'edge',
                    targetId: edge.id,
                  });
                }}
                className="absolute pointer-events-auto z-30"
              >
                {isEditingThisEdge ? (
                  <input
                    autoFocus
                    type="text"
                    value={edge.label || ''}
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      commitData(
                        (prev) => ({
                          ...prev,
                          edges: prev.edges.map((ed) =>
                            ed.id === edge.id ? { ...ed, label: e.target.value } : ed
                          ),
                        }),
                        false
                      )
                    }
                    onBlur={exitInlineEdit}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter' || e.key === 'Escape') {
                        exitInlineEdit();
                      }
                    }}
                    placeholder={isEn ? 'Label…' : 'Etiket…'}
                    className="min-w-[84px] max-w-[200px] px-2 py-0.5 rounded-md bg-[var(--vsc-elevated)] border border-[var(--accent)] text-[11px] font-medium text-center text-[var(--text-primary)] outline-none shadow-sm"
                  />
                ) : (
                  <span
                    className={`inline-block max-w-[220px] truncate px-2 py-0.5 rounded-md border text-[11px] font-medium cursor-pointer shadow-xs transition ${
                      isSelected
                        ? 'bg-[var(--vsc-elevated)] border-[var(--accent)] text-[var(--text-primary)]'
                        : 'bg-[var(--vsc-elevated)]/95 border-[var(--vsc-border-strong)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    {edge.label}
                  </span>
                )}
              </div>
            );
          })}

          {/* Live Click-and-Drag Creation Preview (Rectangle / Shape / Frame) */}
          {drawingBox && (
            <div
              style={{
                left: drawingBox.x,
                top: drawingBox.y,
                width: Math.max(4, drawingBox.width),
                height: Math.max(4, drawingBox.height),
                backgroundColor:
                  drawingBox.kind === 'shape'
                    ? getColorMeta('5').flatBg
                    : 'var(--vsc-sidebar-bg)',
              }}
              className={`absolute pointer-events-none z-30 rounded-lg ring-2 ring-[var(--accent)] ${
                drawingBox.kind === 'group'
                  ? 'border border-[var(--vsc-border-strong)] opacity-75'
                  : 'opacity-85'
              }`}
            >
              <div
                style={{
                  transform: `translateX(-50%) scale(${handleScale})`,
                  transformOrigin: 'top center',
                }}
                className="absolute -bottom-7 left-1/2 px-1.5 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-[10px] font-mono-code font-semibold whitespace-nowrap shadow-sm"
              >
                {drawingBox.width} × {drawingBox.height}
              </div>
            </div>
          )}

          {/* World-Space Marquee Selection Box */}
          {marquee && (
            <div
              style={{
                left: marquee.x,
                top: marquee.y,
                width: marquee.w,
                height: marquee.h,
                backgroundColor: 'color-mix(in srgb, var(--accent) 12%, transparent)',
                borderStyle: 'solid',
                borderColor: 'color-mix(in srgb, var(--accent) 80%, transparent)',
                borderWidth: `${1.25 / Math.max(0.2, camera.zoom)}px`,
                borderRadius: `${4 / Math.max(0.2, camera.zoom)}px`,
              }}
              className="absolute z-40 pointer-events-none"
            />
          )}

          {/* World-Space Zoom-to-Box Preview */}
          {zoomBox && (
            <div
              style={{
                left: zoomBox.x,
                top: zoomBox.y,
                width: zoomBox.w,
                height: zoomBox.h,
                backgroundColor: 'color-mix(in srgb, var(--accent) 10%, transparent)',
                borderStyle: 'dashed',
                borderColor: 'var(--accent)',
                borderWidth: `${1.5 / Math.max(0.2, camera.zoom)}px`,
                borderRadius: `${4 / Math.max(0.2, camera.zoom)}px`,
              }}
              className="absolute z-40 pointer-events-none"
            />
          )}

          {/* Live Multiuser Remote Cursors (World-Space, Zoom-Invariant Figma/Canvas Style) */}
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

        {/* Bottom-Left Utility Pill: Undo / Redo + Canvas Search (Cmd+F) */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{ boxShadow: 'var(--shadow-sm)' }}
          className="absolute bottom-3.5 left-3.5 z-30 flex items-center gap-0.5 p-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]"
        >
          {!readOnly && (
            <>
              <button
                type="button"
                disabled={historyRef.current.past.length === 0}
                onClick={handleUndo}
                className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer outline-none"
                title={isEn ? 'Undo (⌘Z)' : 'Geri al (⌘Z)'}
              >
                <Undo2 size={12.5} />
              </button>
              <button
                type="button"
                disabled={historyRef.current.future.length === 0}
                onClick={handleRedo}
                className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer outline-none"
                title={isEn ? 'Redo (⌘⇧Z)' : 'Yinele (⌘⇧Z)'}
              >
                <Redo2 size={12.5} />
              </button>
              <span className="w-px h-3.5 bg-[var(--vsc-border)] mx-0.5" />
            </>
          )}

          {searchOpen ? (
            <div className="flex items-center gap-1 pl-1.5 pr-0.5">
              <Search size={11.5} className="text-[var(--text-muted)] shrink-0" />
              <input
                ref={searchInputRef}
                autoFocus
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setSearchOpen(false);
                    setSearchQuery('');
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    stepSearchMatch(e.shiftKey ? -1 : 1);
                  }
                }}
                placeholder={isEn ? 'Find on canvas…' : 'Kanvasta ara…'}
                className="w-36 bg-transparent text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              {searchQuery.trim() && (
                <span className="text-[10px] font-mono-code text-[var(--text-muted)] px-1 shrink-0">
                  {searchMatches.length > 0
                    ? `${Math.min(searchMatchIdx + 1, searchMatches.length)}/${searchMatches.length}`
                    : '0/0'}
                </span>
              )}
              {searchMatches.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => stepSearchMatch(-1)}
                    className="w-5 h-5 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                    title={isEn ? 'Previous match' : 'Önceki eşleşme'}
                  >
                    <ChevronUp size={11} />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepSearchMatch(1)}
                    className="w-5 h-5 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                    title={isEn ? 'Next match' : 'Sonraki eşleşme'}
                  >
                    <ChevronDown size={11} />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setSearchQuery('');
                }}
                className="w-5 h-5 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                title={isEn ? 'Close search' : 'Aramayı kapat'}
              >
                <X size={11} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSearchOpen(true);
                window.setTimeout(() => searchInputRef.current?.focus(), 20);
              }}
              className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
              title={isEn ? 'Find on canvas (⌘F)' : 'Kanvasta ara (⌘F)'}
            >
              <Search size={12.5} />
            </button>
          )}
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

        {/* Canvas/Figma-Style Grouped Left Vertical Floating Tool Dock */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{ boxShadow: 'var(--shadow-md)' }}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 z-30 flex flex-col gap-0.5 p-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]"
        >
          {toolGroups
            .map((grp) => ({
              ...grp,
              items: grp.items.filter((it) => !readOnly || it.readOnlyAllowed),
            }))
            .filter((grp) => grp.items.length > 0)
            .map((grp, gIdx) => (
              <React.Fragment key={grp.id}>
                {gIdx > 0 && <div className="h-px bg-[var(--vsc-border)] my-0.5 mx-1" />}
                {grp.items.map((item) => {
                  const active = item.id !== 'image' && tool === item.id;
                  const Icon = item.Icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.id === 'image') {
                          setNotePickerPos(null);
                          void handlePickImageForCanvas();
                          return;
                        }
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
              </React.Fragment>
            ))}
        </div>

        {/* Unified Floating Ink Toolbar when Draw Tool is Active */}
        {tool === 'draw' && !readOnly && (() => {
          const verticalInkBar = viewportWidth < 980;
          return (
            <div
              className={`absolute z-30 ${
                verticalInkBar
                  ? 'top-1/2 -translate-y-1/2 right-3.5'
                  : 'top-3.5 left-1/2 -translate-x-1/2'
              }`}
            >
              <InkToolbar
                orientation={verticalInkBar ? 'vertical' : 'horizontal'}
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
          );
        })()}

        {/* Contextual Selection Toolbar (Nodes OR Edge) */}
        {!readOnly && tool !== 'draw' && (selectedNodes.length > 0 || selectedEdge) && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{ boxShadow: 'var(--shadow-lg)' }}
            className="absolute top-3.5 left-1/2 -translate-x-1/2 z-30 inline-flex flex-nowrap items-center gap-1.5 whitespace-nowrap max-w-[calc(100%-24px)] overflow-x-auto px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-xs select-none"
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

                {/* Color Swatches (for plain Text, 'default' = transparent / no background) */}
                <div className="flex items-center gap-1">
                  {CANVAS_COLORS.map((c) => {
                    const current = selectedNodes[0]?.color || 'default';
                    const isNoBgSwatch =
                      c.code === 'default' &&
                      selectedNodes.every((n) => n.type === 'text' && !n.sticky);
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
                        title={
                          isNoBgSwatch
                            ? isEn
                              ? 'No background (transparent)'
                              : 'Arka plansız (şeffaf)'
                            : isEn
                              ? c.labelEn
                              : c.label
                        }
                        style={{
                          backgroundColor: isNoBgSwatch ? 'transparent' : c.swatch,
                        }}
                        className={`w-4 h-4 rounded-full cursor-pointer transition flex items-center justify-center ${
                          isNoBgSwatch
                            ? 'border border-[var(--vsc-border-strong)] text-[var(--text-muted)]'
                            : ''
                        } ${
                          current === c.code
                            ? 'ring-2 ring-offset-1 ring-offset-[var(--vsc-elevated)] ring-[var(--accent)] scale-110'
                            : 'opacity-80 hover:opacity-100'
                        }`}
                      >
                        {isNoBgSwatch && <Ban size={10} />}
                      </button>
                    );
                  })}
                </div>

                {/* Text <-> Shape Switcher when a Text or Shape Node is Selected */}
                {selectedNodes.length === 1 &&
                  selectedNodes[0].type === 'text' &&
                  !selectedNodes[0].sticky && (
                    <>
                      <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />
                      <button
                        type="button"
                        onClick={() => convertNodeKind(selectedNodes[0].id, 'shape')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer transition outline-none"
                        title={isEn ? 'Convert to Shape' : 'Şekle dönüştür'}
                      >
                        <Square size={11} />
                        <span>{isEn ? 'Shape' : 'Şekil'}</span>
                      </button>
                    </>
                  )}
                {selectedNodes.length === 1 && selectedNodes[0].type === 'shape' && (
                  <>
                    <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />
                    <div className="flex items-center gap-0.5 rounded-[4px] bg-[var(--vsc-sidebar-bg)] p-0.5 border border-[var(--vsc-border)]">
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
                          className={`px-2 py-0.5 rounded-[3px] text-[11px] cursor-pointer transition outline-none ${
                            selectedNodes[0].shape === sh.id
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                          }`}
                        >
                          {isEn ? sh.labelEn : sh.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => convertNodeKind(selectedNodes[0].id, 'text')}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer transition outline-none"
                      title={isEn ? 'Convert to Freeform Text' : 'Serbest metne dönüştür'}
                    >
                      <Type size={11} />
                      <span>{isEn ? 'Text' : 'Metin'}</span>
                    </button>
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
                      onClick={() => beginInlineEdit('node', selectedNodes[0].id)}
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

                    {/* Align & Match Size ViewportPopover Trigger */}
                    <button
                      ref={alignBtnRef}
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
                      <ViewportPopover
                        anchorEl={alignBtnRef.current}
                        width={228}
                        zIndex={260}
                        onClose={() => setToolbarPopover(null)}
                        className="p-2 space-y-2"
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
                      </ViewportPopover>
                    )}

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

                {/* Figma Auto Layout (Vertical / Horizontal Stack for Frame children or multi-selection) */}
                {autoLayoutMeta.enabled && (
                  <>
                    <button
                      ref={autoLayoutBtnRef}
                      type="button"
                      onClick={() =>
                        setToolbarPopover((curr) =>
                          curr === 'autolayout' ? null : 'autolayout'
                        )
                      }
                      className={`inline-flex items-center gap-1 px-1.5 py-1 rounded transition cursor-pointer outline-none ${
                        toolbarPopover === 'autolayout'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                      }`}
                      title={
                        autoLayoutMeta.isFrame
                          ? isEn
                            ? 'Auto Layout: arrange items inside frame vertically or horizontally'
                            : 'Auto Layout: çerçeve içindeki öğeleri dikey/yatay dizi yap'
                          : isEn
                            ? 'Auto Layout: arrange selected items vertically or horizontally'
                            : 'Auto Layout: seçili öğeleri dikey/yatay dizi yap'
                      }
                    >
                      {autoLayoutConfig.direction === 'horizontal' ? (
                        <Columns3 size={13} />
                      ) : (
                        <Rows3 size={13} />
                      )}
                      <span className="text-[11px] hidden sm:inline">
                        {isEn ? 'Stack' : 'Dizi'}
                      </span>
                      <ChevronDown size={10} />
                    </button>

                    {toolbarPopover === 'autolayout' && (
                      <ViewportPopover
                        anchorEl={autoLayoutBtnRef.current}
                        width={252}
                        align="right"
                        zIndex={260}
                        onClose={() => setToolbarPopover(null)}
                        className="p-2.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            {autoLayoutMeta.isFrame
                              ? isEn
                                ? `Frame Stack (${autoLayoutMeta.itemCount})`
                                : `Çerçeve Dizisi (${autoLayoutMeta.itemCount})`
                              : isEn
                                ? `Auto Layout (${autoLayoutMeta.itemCount})`
                                : `Otomatik Dizi (${autoLayoutMeta.itemCount})`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setToolbarPopover(null)}
                            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                          >
                            <X size={12} />
                          </button>
                        </div>

                        {/* Direction: Vertical vs Horizontal (applies immediately) */}
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleApplyAutoLayout({ direction: 'vertical' })
                            }
                            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md border text-[11px] font-medium transition cursor-pointer outline-none ${
                              autoLayoutConfig.direction === 'vertical'
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                            }`}
                          >
                            <Rows3 size={12.5} />
                            <span>{isEn ? 'Vertical' : 'Dikey'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleApplyAutoLayout({ direction: 'horizontal' })
                            }
                            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md border text-[11px] font-medium transition cursor-pointer outline-none ${
                              autoLayoutConfig.direction === 'horizontal'
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                            }`}
                          >
                            <Columns3 size={12.5} />
                            <span>{isEn ? 'Horizontal' : 'Yatay'}</span>
                          </button>
                        </div>

                        {/* Cross-Axis Alignment */}
                        <div className="space-y-1">
                          <div className="text-[10px] text-[var(--text-muted)]">
                            {isEn ? 'Cross-axis align' : 'Hizalama'}
                          </div>
                          <div className="grid grid-cols-4 gap-1">
                            {(
                              [
                                { id: 'start' as const, label: isEn ? 'Start' : 'Baş' },
                                { id: 'center' as const, label: isEn ? 'Center' : 'Orta' },
                                { id: 'end' as const, label: isEn ? 'End' : 'Son' },
                                { id: 'stretch' as const, label: isEn ? 'Fill' : 'Eşitle' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  handleApplyAutoLayout({ align: opt.id })
                                }
                                className={`py-1 rounded text-[10.5px] transition cursor-pointer outline-none ${
                                  autoLayoutConfig.align === opt.id
                                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                                    : 'bg-[var(--vsc-sidebar-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Gap Presets & Custom Gap Input */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                            <span>{isEn ? 'Gap (px)' : 'Aralık (px)'}</span>
                            <div className="flex items-center gap-1">
                              {[8, 16, 24, 32].map((g) => (
                                <button
                                  key={g}
                                  type="button"
                                  onClick={() => handleApplyAutoLayout({ gap: g })}
                                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono-code transition cursor-pointer outline-none ${
                                    autoLayoutConfig.gap === g
                                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                                      : 'bg-[var(--vsc-sidebar-bg)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  {g}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div
                            className={`grid gap-1.5 ${
                              autoLayoutMeta.isFrame ? 'grid-cols-2' : 'grid-cols-1'
                            }`}
                          >
                            <label className="flex flex-col gap-0.5 text-[10px] text-[var(--text-muted)]">
                              <span>{isEn ? 'Gap' : 'Aralık'}</span>
                              <input
                                type="number"
                                min={0}
                                max={240}
                                step={4}
                                value={autoLayoutConfig.gap}
                                onChange={(e) => {
                                  const nextGap = Math.max(
                                    0,
                                    Math.min(240, Number(e.target.value) || 0)
                                  );
                                  handleApplyAutoLayout({ gap: nextGap });
                                }}
                                className="w-full px-2 py-1 rounded bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] focus:border-[var(--accent)] text-xs font-mono-code text-[var(--text-primary)] outline-none"
                              />
                            </label>
                            {autoLayoutMeta.isFrame && (
                              <label className="flex flex-col gap-0.5 text-[10px] text-[var(--text-muted)]">
                                <span>{isEn ? 'Padding' : 'İç boşluk'}</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={120}
                                  step={4}
                                  value={autoLayoutConfig.padding}
                                  onChange={(e) => {
                                    const nextPad = Math.max(
                                      0,
                                      Math.min(120, Number(e.target.value) || 0)
                                    );
                                    handleApplyAutoLayout({ padding: nextPad });
                                  }}
                                  className="w-full px-2 py-1 rounded bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] focus:border-[var(--accent)] text-xs font-mono-code text-[var(--text-primary)] outline-none"
                                />
                              </label>
                            )}
                          </div>
                        </div>

                        {/* Frame Sizing Toggles: Auto-size items vs Hug contents */}
                        {autoLayoutMeta.isFrame && (
                          <div className="pt-1.5 border-t border-[var(--vsc-border)] space-y-2">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={autoLayoutConfig.autoSizeItems}
                              onClick={() =>
                                handleApplyAutoLayout({
                                  autoSizeItems: !autoLayoutConfig.autoSizeItems,
                                })
                              }
                              className="w-full flex items-center justify-between gap-2 text-left cursor-pointer outline-none group"
                            >
                              <span className="text-[11px] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition">
                                {isEn
                                  ? 'Auto-size items to fill frame'
                                  : 'Öğeleri çerçeveye otomatik sığdır'}
                              </span>
                              <span
                                className={`relative w-7 h-4 rounded-full transition-colors shrink-0 ${
                                  autoLayoutConfig.autoSizeItems
                                    ? 'bg-[var(--accent)]'
                                    : 'bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)]'
                                }`}
                              >
                                <span
                                  className={`absolute top-[2px] left-[2px] w-2.5 h-2.5 rounded-full transition-transform ${
                                    autoLayoutConfig.autoSizeItems
                                      ? 'translate-x-3 bg-[var(--accent-fg)]'
                                      : 'translate-x-0 bg-[var(--text-muted)]'
                                  }`}
                                />
                              </span>
                            </button>

                            <AppCheckbox
                              checked={autoLayoutConfig.fitFrame}
                              onChange={(checked) =>
                                handleApplyAutoLayout({ fitFrame: checked })
                              }
                              className="text-[11px] text-[var(--text-secondary)] items-center"
                            >
                              <span>
                                {isEn
                                  ? 'Hug contents (auto-fit frame)'
                                  : 'İçeriğe sar (çerçeveyi sığdır)'}
                              </span>
                            </AppCheckbox>
                          </div>
                        )}

                        {!autoLayoutMeta.isFrame && (
                          <div className="pt-1.5 border-t border-[var(--vsc-border)] space-y-1">
                            <div className="text-[10px] text-[var(--text-muted)]">
                              {isEn
                                ? 'Group & Stack (keeps item sizes)'
                                : 'Grupla ve Diz (boyutları korur)'}
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleGroupAndAutoLayout('horizontal')}
                                className="inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] hover:border-[var(--accent)] hover:text-[var(--accent)] text-[10.5px] font-medium text-[var(--text-secondary)] transition cursor-pointer outline-none"
                              >
                                <Columns3 size={11.5} />
                                <span>{isEn ? 'Row Group' : 'Yan Yana'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleGroupAndAutoLayout('vertical')}
                                className="inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] hover:border-[var(--accent)] hover:text-[var(--accent)] text-[10.5px] font-medium text-[var(--text-secondary)] transition cursor-pointer outline-none"
                              >
                                <Rows3 size={11.5} />
                                <span>{isEn ? 'Col Group' : 'Üst Üste'}</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </ViewportPopover>
                    )}
                  </>
                )}

                {/* Z-Order Quick Buttons (Bring to Front / Send to Back) */}
                <button
                  type="button"
                  onClick={() => handleReorderZOrder('front')}
                  className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
                  title={isEn ? 'Bring to front (⇧])' : 'En öne getir (⇧])'}
                >
                  <ArrowUpToLine size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => handleReorderZOrder('back')}
                  className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
                  title={isEn ? 'Send to back (⇧[)' : 'En arkaya gönder (⇧[)'}
                >
                  <ArrowDownToLine size={13} />
                </button>

                {/* Wrap Selection in Group / Frame */}
                {(selectedNodes.length >= 2 || selectedNodes[0]?.type !== 'group') && (
                  <button
                    type="button"
                    onClick={handleWrapSelectionInGroup}
                    className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
                    title={isEn ? 'Wrap selection in frame (⌘G)' : 'Seçimi çerçeveye al (⌘G)'}
                  >
                    <Group size={13} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={duplicateSelection}
                  className="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                  title={isEn ? 'Smart Duplicate (⌘D / Alt+Drag)' : 'Akıllı Çoğalt (⌘D / Alt+Sürükle)'}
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
                  onFocus={() => {
                    if (!editSnapshotRef.current) {
                      editSnapshotRef.current = dataRef.current;
                    }
                  }}
                  onBlur={commitInlineEditHistory}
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
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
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
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                  }`}
                  title={isEn ? 'Dashed line' : 'Kesikli çizgi'}
                >
                  {isEn ? 'Dashed' : 'Kesikli'}
                </button>
                {/* Arrowhead Mode: Forward / Bidirectional / Line */}
                <div className="flex items-center rounded bg-[var(--vsc-sidebar-bg)] p-0.5 border border-[var(--vsc-border)]">
                  <button
                    type="button"
                    onClick={() =>
                      commitData((prev) => ({
                        ...prev,
                        edges: prev.edges.map((ed) =>
                          ed.id === selectedEdge.id
                            ? { ...ed, fromEnd: 'none', toEnd: 'arrow' }
                            : ed
                        ),
                      }))
                    }
                    className={`p-0.5 rounded cursor-pointer outline-none transition ${
                      selectedEdge.fromEnd !== 'arrow' && selectedEdge.toEnd !== 'none'
                        ? 'bg-[var(--vsc-elevated)] text-[var(--accent)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                    title={isEn ? 'Single arrow' : 'Tek yönlü ok'}
                  >
                    <ArrowRight size={11.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commitData((prev) => ({
                        ...prev,
                        edges: prev.edges.map((ed) =>
                          ed.id === selectedEdge.id
                            ? { ...ed, fromEnd: 'arrow', toEnd: 'arrow' }
                            : ed
                        ),
                      }))
                    }
                    className={`p-0.5 rounded cursor-pointer outline-none transition ${
                      selectedEdge.fromEnd === 'arrow' && selectedEdge.toEnd !== 'none'
                        ? 'bg-[var(--vsc-elevated)] text-[var(--accent)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                    title={isEn ? 'Bidirectional arrow' : 'Çift yönlü ok'}
                  >
                    <ArrowLeftRight size={11.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commitData((prev) => ({
                        ...prev,
                        edges: prev.edges.map((ed) =>
                          ed.id === selectedEdge.id
                            ? { ...ed, fromEnd: 'none', toEnd: 'none' }
                            : ed
                        ),
                      }))
                    }
                    className={`p-0.5 rounded cursor-pointer outline-none transition ${
                      selectedEdge.fromEnd !== 'arrow' && selectedEdge.toEnd === 'none'
                        ? 'bg-[var(--vsc-elevated)] text-[var(--accent)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                    title={isEn ? 'Line (no arrows)' : 'Oksız düz çizgi'}
                  >
                    <Minus size={11.5} />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    commitData((prev) => ({
                      ...prev,
                      edges: prev.edges.map((ed) =>
                        ed.id === selectedEdge.id
                          ? {
                              ...ed,
                              fromNode: ed.toNode,
                              toNode: ed.fromNode,
                              fromSide: ed.toSide,
                              toSide: ed.fromSide,
                            }
                          : ed
                      ),
                    }))
                  }
                  className="px-1.5 py-0.5 rounded text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                  title={isEn ? 'Swap edge direction' : 'Ok yönünü ters çevir'}
                >
                  {isEn ? 'Swap' : 'Çevir'}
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

        {/* Bottom-Right Draggable Mini-Map (with Live Viewport Rect) + Centered Zoom Pill */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-3.5 right-3.5 z-30 flex flex-col items-end gap-2"
        >
          {/* Draggable Mini-Map with Live Viewport Frame */}
          {data.nodes.length > 0 && miniMapOpen && (() => {
            const vp = viewportRef.current?.getBoundingClientRect();
            const vpWorldX = -camera.x / camera.zoom;
            const vpWorldY = -camera.y / camera.zoom;
            const vpWorldW = (vp?.width || 900) / camera.zoom;
            const vpWorldH = (vp?.height || 600) / camera.zoom;
            const viewLeft = (vpWorldX - miniMapMetrics.minX) * miniMapMetrics.scale;
            const viewTop = (vpWorldY - miniMapMetrics.minY) * miniMapMetrics.scale;
            const viewW = vpWorldW * miniMapMetrics.scale;
            const viewH = vpWorldH * miniMapMetrics.scale;

            const navigateMiniMap = (clientX: number, clientY: number, el: HTMLDivElement) => {
              const rect = el.getBoundingClientRect();
              const viewportRect = viewportRef.current?.getBoundingClientRect();
              if (!viewportRect) return;
              const mx = clientX - rect.left;
              const my = clientY - rect.top;
              const wx = miniMapMetrics.minX + mx / miniMapMetrics.scale;
              const wy = miniMapMetrics.minY + my / miniMapMetrics.scale;
              setCamera((prev) => ({
                ...prev,
                x: viewportRect.width / 2 - wx * prev.zoom,
                y: viewportRect.height / 2 - wy * prev.zoom,
              }));
            };

            return (
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const el = e.currentTarget;
                  el.setPointerCapture(e.pointerId);
                  navigateMiniMap(e.clientX, e.clientY, el);
                }}
                onPointerMove={(e) => {
                  if (e.buttons !== 1) return;
                  navigateMiniMap(e.clientX, e.clientY, e.currentTarget);
                }}
                style={{
                  width: miniMapMetrics.mapW,
                  height: miniMapMetrics.mapH,
                  boxShadow: 'var(--shadow-sm)',
                }}
                className="relative rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] overflow-hidden cursor-grab active:cursor-grabbing touch-none"
                title={isEn ? 'Click or drag minimap to pan' : 'Gezinmek için mini haritaya tıkla veya sürükle'}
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
                      className={`absolute rounded-[1.5px] pointer-events-none ${
                        n.type === 'group' ? 'border border-dashed opacity-50' : 'opacity-80'
                      }`}
                    />
                  );
                })}
                {/* Live Viewport Rect */}
                <div
                  style={{
                    left: viewLeft,
                    top: viewTop,
                    width: Math.max(10, viewW),
                    height: Math.max(8, viewH),
                    backgroundColor: 'var(--accent-soft)',
                  }}
                  className="absolute border border-[var(--accent)] rounded-[2px] pointer-events-none"
                />
              </div>
            );
          })()}

          {/* Compact Viewport-Centered Zoom Controls */}
          <div
            style={{ boxShadow: 'var(--shadow-sm)' }}
            className="flex items-center gap-0.5 p-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]"
          >
            <button
              type="button"
              onClick={toggleConnectionDots}
              aria-pressed={showConnectionDots}
              className={`w-6 h-6 rounded flex items-center justify-center transition cursor-pointer outline-none ${
                showConnectionDots
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
              }`}
              title={
                showConnectionDots
                  ? isEn
                    ? 'Connection dots ON (C — click to switch to 8-point transform)'
                    : 'Bağlantı noktaları AÇIK (C — 8 noktalı transform için kapat)'
                  : isEn
                    ? 'Connection dots OFF — 8-point transform active (C)'
                    : 'Bağlantı noktaları KAPALI — 8 noktalı transform aktif (C)'
              }
            >
              <Spline size={11.5} />
            </button>
            <span className="w-px h-3.5 bg-[var(--vsc-border)] mx-0.5" />
            <button
              type="button"
              onClick={() => zoomAroundViewportCenter(0.85, 'multiply')}
              className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
              title={isEn ? 'Zoom out (⌘-)' : 'Uzaklaştır (⌘-)'}
            >
              <Minus size={12} />
            </button>
            <button
              type="button"
              onClick={() => zoomAroundViewportCenter(1, 'exact')}
              className="px-1.5 h-6 rounded text-[10.5px] font-mono-code text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] min-w-[42px] text-center transition cursor-pointer outline-none"
              title={isEn ? 'Reset zoom to 100% (⌘0)' : 'Yakınlaştırmayı %100 yap (⌘0)'}
            >
              {Math.round(camera.zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => zoomAroundViewportCenter(1.18, 'multiply')}
              className="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
              title={isEn ? 'Zoom in (⌘+)' : 'Yakınlaştır (⌘+)'}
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
            {data.nodes.length > 0 && (
              <button
                type="button"
                onClick={() => setMiniMapOpen((v) => !v)}
                className={`w-6 h-6 rounded flex items-center justify-center transition cursor-pointer outline-none ${
                  miniMapOpen
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                }`}
                title={isEn ? 'Toggle mini-map' : 'Mini haritayı göster/gizle'}
              >
                <MapIcon size={11.5} />
              </button>
            )}
            {data.nodes.some((n) => n.type === 'group') && (
              <>
                <span className="w-px h-3.5 bg-[var(--vsc-border)] mx-0.5" />
                <button
                  type="button"
                  onClick={() => setPrototypeOpen(true)}
                  className="inline-flex items-center gap-1 px-2 h-6 rounded text-[11px] font-medium bg-[var(--accent-soft)] text-[var(--accent)] hover:brightness-110 transition cursor-pointer outline-none"
                  title={isEn ? 'Play Interactive Prototype' : 'Etkileşimli Prototipi Oynat'}
                >
                  <Play size={10.5} className="fill-current" />
                  <span>{isEn ? 'Play' : 'Önizle'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Penpot-style Interactive Prototype Player */}
      {prototypeOpen && (
        <CanvasPrototypePlayer
          nodes={data.nodes}
          initialFrameId={
            selectedNodes.length === 1 && selectedNodes[0].type === 'group'
              ? selectedNodes[0].id
              : null
          }
          resolveAssetUrl={resolveAssetUrl}
          onClose={() => setPrototypeOpen(false)}
        />
      )}

      {/* Right-Click Context Menu (Canvas / Node / Edge) */}
      <CanvasContextMenu
        position={contextMenu ? contextMenu.screen : null}
        items={contextMenuItems}
        onClose={() => setContextMenu(null)}
      />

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

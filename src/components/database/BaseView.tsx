import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDismissable } from '@/hooks/useDismissable';
import type {
  BaseConfig,
  BaseOption,
  BaseViewConfig,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import {
  FOLDER_GROUP_KEY,
  applyBaseFiltersAndSorts,
  buildNewRecordFromFilters,
  getBaseSourceFolder,
  normalizeBaseConfig,
  noteMatchesBase,
  parseBaseYamlStrict,
  serializeBaseFileContent,
} from '@shared/baseEngine';
import {
  FilterSortPillBar,
  FilterSortTriggers,
  type FilterSortBarRequest,
} from './BaseFilterSortBar';
import { BaseViewsBar } from './BaseViewsBar';
import { BasePropertiesTrigger } from './BasePropertiesMenu';
import { BaseSubItemsTrigger } from './BaseSubItemsMenu';
import { BaseTableView } from './BaseTableView';
import { BaseListView } from './BaseListView';
import { BaseBoardView } from './BaseBoardView';
import { BaseGalleryView } from './BaseGalleryView';
import { BaseCalendarView } from './BaseCalendarView';
import { BaseDropdownSelect, ViewportPopover } from './BaseDropdownSelect';
import { Z_INDEX } from '@/lib/zIndex';
import { PropertyTypeIcon } from './BasePropertyCell';
import { AppIcon } from '@/components/common/AppIcon';
import { IconPickerPopover } from '@/components/common/IconPickerPopover';
import { InkLayer } from '@/components/common/InkLayer';
import { RawSourceEditor } from '@/components/common/RawSourceEditor';
import { CoverPickerPopover } from '@/components/editor/CoverPickerPopover';
import {
  findMetCoverByUrl,
  getFallbackCoverUrl,
  resolveHdCoverUrl,
} from '@/components/editor/metMuseumCovers';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useContextMenu, type ContextMenuItem } from '@/context/ContextMenuContext';
import { useI18n } from '@/lib/i18n';
import { INK_OVERLAY_ENABLED } from '@/lib/featureFlags';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Folder,
  GripVertical,
  Image as ImageIcon,
  LayoutGrid,
  MoveVertical,
  Plus,
  Search,
  Settings,
  Smile,
  Trash2,
} from 'lucide-react';

interface BaseViewProps {
  base: BaseConfig;
  allBases: BaseConfig[];
  allNotes: NoteSummary[];
  mode?: 'rich' | 'source';
  embedded?: boolean;
  inkActive?: boolean;
  readOnlyOverride?: boolean;
  onQuickAddOverride?: () => void;
  onSetInkActive?: (active: boolean) => void;
  onOpenNote: (noteId: string, e?: React.MouseEvent) => void;
  onRenameNote?: (noteId: string, newTitle: string) => Promise<void>;
  onUpdateNoteFrontmatter: (
    noteId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  onCreateRecord: (
    folder: string,
    title: string,
    frontmatter: NoteFrontmatter,
    options?: { openPeek?: boolean }
  ) => Promise<NoteSummary | void>;
  onUpdateBaseConfig: (config: BaseConfig) => Promise<void>;
}

export const BaseView: React.FC<BaseViewProps> = ({
  base,
  allBases,
  allNotes,
  mode = 'rich',
  embedded = false,
  inkActive = false,
  readOnlyOverride,
  onQuickAddOverride,
  onSetInkActive,
  onOpenNote,
  onRenameNote,
  onUpdateNoteFrontmatter,
  onCreateRecord,
  onUpdateBaseConfig,
}) => {
  const {
    inkSettings,
    updateInkSettings,
    reportInkStrokeCount,
    resolveAssetUrl,
    folders: workspaceFolders,
    onOpenNote: workspaceOpenNote,
    onRenameNote: workspaceRenameNote,
    readOnly: workspaceReadOnly = false,
    inkOverlayEnabled = INK_OVERLAY_ENABLED,
  } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const { openContextMenu } = useContextMenu();
  const readOnly = readOnlyOverride ?? workspaceReadOnly;
  const effectiveRenameNote = onRenameNote || workspaceRenameNote;
  const canRenameRecord =
    !readOnly && base.systemKind !== 'members' && Boolean(effectiveRenameNote);
  const pageScrollerRef = useRef<HTMLDivElement | null>(null);
  const heroSentinelRef = useRef<HTMLDivElement | null>(null);
  const stickyBarRef = useRef<HTMLDivElement | null>(null);
  const contentScrollerRef = useRef<HTMLDivElement | null>(null);
  const sourceContainerRef = useRef<HTMLDivElement | null>(null);
  const [rawYaml, setRawYaml] = useState<string>(() => serializeBaseFileContent(base));
  const [sourceError, setSourceError] = useState<string | null>(null);
  const sourceSaveTimerRef = useRef<number | null>(null);
  const pendingSourceSaveRef = useRef<(() => Promise<void>) | null>(null);
  const lastLocalSourceEditRef = useRef<number>(0);
  const baseRef = useRef(base);
  baseRef.current = base;

  const flushPendingSourceSave = useCallback(async () => {
    if (sourceSaveTimerRef.current) {
      window.clearTimeout(sourceSaveTimerRef.current);
      sourceSaveTimerRef.current = null;
    }
    const pending = pendingSourceSaveRef.current;
    pendingSourceSaveRef.current = null;
    if (pending) {
      await pending();
    }
  }, []);

  useEffect(() => {
    if (Date.now() - lastLocalSourceEditRef.current < 650 && pendingSourceSaveRef.current) {
      return;
    }
    const serialized = serializeBaseFileContent(base);
    setRawYaml((prev) => (prev === serialized ? prev : serialized));
    setSourceError(null);
  }, [base]);

  useEffect(() => {
    if (mode !== 'source') {
      void flushPendingSourceSave();
    }
  }, [mode, flushPendingSourceSave]);

  useEffect(() => {
    return () => {
      void flushPendingSourceSave();
    };
  }, [flushPendingSourceSave]);

  const handleSourceChange = useCallback(
    (nextRaw: string) => {
      if (readOnly) return;
      setRawYaml(nextRaw);
      lastLocalSourceEditRef.current = Date.now();
      const parsed = parseBaseYamlStrict(nextRaw);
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
      const run = async () => {
        pendingSourceSaveRef.current = null;
        const current = baseRef.current;
        const normalized = normalizeBaseConfig(
          parsed.value,
          current.id,
          current.name,
          current.properties,
          {
            filePath: current.filePath,
            defaultSourceFolder: current.sourceFolder,
            locale,
          }
        );
        const finalConfig: BaseConfig = {
          ...normalized,
          id: current.id,
          filePath: current.filePath,
          ...(current.systemKind ? { systemKind: current.systemKind } : {}),
        };
        await onUpdateBaseConfig(finalConfig);
      };
      pendingSourceSaveRef.current = run;
      sourceSaveTimerRef.current = window.setTimeout(() => {
        sourceSaveTimerRef.current = null;
        void run();
      }, 400);
    },
    [readOnly, locale, onUpdateBaseConfig]
  );

  const [activeViewId, setActiveViewId] = useState<string>(
    base.activeViewId || base.views[0]?.id || 'view-table'
  );
  const prevBaseSyncRef = useRef<{ id: string; activeViewId?: string }>({
    id: base.id,
    activeViewId: base.activeViewId,
  });
  useEffect(() => {
    const prev = prevBaseSyncRef.current;
    if (
      prev.id !== base.id ||
      (base.activeViewId && base.activeViewId !== prev.activeViewId)
    ) {
      if (base.activeViewId && base.views.some((v) => v.id === base.activeViewId)) {
        setActiveViewId(base.activeViewId);
      } else if (base.views[0]?.id) {
        setActiveViewId(base.views[0].id);
      }
    } else if (!base.views.some((v) => v.id === activeViewId)) {
      setActiveViewId(base.activeViewId || base.views[0]?.id || 'view-table');
    }
    prevBaseSyncRef.current = { id: base.id, activeViewId: base.activeViewId };
  }, [base.id, base.activeViewId, base.views, activeViewId]);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);

  const openRecordFullPage = useCallback(
    (noteId: string) => {
      if (base.systemKind === 'members') {
        onOpenNote(noteId, { metaKey: true } as React.MouseEvent);
        return;
      }
      workspaceOpenNote(noteId);
    },
    [base.systemKind, onOpenNote, workspaceOpenNote]
  );

  const openRecordSidePeek = useCallback(
    (noteId: string) => {
      onOpenNote(noteId);
    },
    [onOpenNote]
  );

  const openRecord = useCallback(
    (noteId: string, e?: React.MouseEvent) => {
      if (e?.altKey) {
        openRecordSidePeek(noteId);
        return;
      }
      openRecordFullPage(noteId);
    },
    [openRecordFullPage, openRecordSidePeek]
  );
  const [search, setSearch] = useState('');
  const [nameDraft, setNameDraft] = useState(base.name);
  const [descDraft, setDescDraft] = useState(base.description || '');
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [showCoverPicker, setShowCoverPicker] = useState(false);
  const [baseSettingsOpen, setBaseSettingsOpen] = useState(false);
  const [repositioningCover, setRepositioningCover] = useState(false);
  const [coverPosDraft, setCoverPosDraft] = useState<number>(50);
  const [coverHeightDraft, setCoverHeightDraft] = useState<number | null>(null);
  const iconPickerRef = useRef<HTMLDivElement | null>(null);
  const coverPickerRef = useRef<HTMLDivElement | null>(null);
  const baseSettingsRef = useRef<HTMLDivElement | null>(null);
  const baseSettingsBtnRef = useRef<HTMLButtonElement | null>(null);
  const coverBtnRef = useRef<HTMLButtonElement | null>(null);
  const baseTitleRef = useRef<HTMLTextAreaElement | null>(null);
  const closeIconPicker = useCallback(() => setIconPickerOpen(false), []);
  const closeCoverPicker = useCallback(() => setShowCoverPicker(false), []);
  const closeBaseSettings = useCallback(() => setBaseSettingsOpen(false), []);

  useEffect(() => {
    setRepositioningCover(false);
    setCoverHeightDraft(null);
    setShowCoverPicker(false);
    setEditingRecordId(null);
    if (stickyBarRef.current) {
      stickyBarRef.current.dataset.scrolled = 'false';
    }
    pageScrollerRef.current?.scrollTo({ top: 0 });
    setCoverPosDraft(
      typeof base.coverPosition === 'number'
        ? Math.min(100, Math.max(0, base.coverPosition))
        : 50
    );
  }, [base.id]);

  useEffect(() => {
    if (mode === 'source') return;
    const root = pageScrollerRef.current;
    const sentinel = heroSentinelRef.current;
    if (!root || !sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry || !stickyBarRef.current) return;
        const next = entry.isIntersecting ? 'false' : 'true';
        if (stickyBarRef.current.dataset.scrolled !== next) {
          stickyBarRef.current.dataset.scrolled = next;
        }
      },
      { root, threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [base.id, mode]);

  const syncBaseTitleHeight = useCallback(() => {
    const el = baseTitleRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, []);

  useLayoutEffect(() => {
    syncBaseTitleHeight();
  }, [nameDraft, syncBaseTitleHeight]);

  useEffect(() => {
    const el = baseTitleRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => syncBaseTitleHeight());
    ro.observe(el);
    return () => ro.disconnect();
  }, [syncBaseTitleHeight]);

  useEffect(() => {
    setNameDraft(base.name);
    setDescDraft(base.description || '');
  }, [base.id, base.name, base.description]);

  useEffect(() => {
    if (!baseSettingsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        baseSettingsRef.current &&
        !baseSettingsRef.current.contains(e.target as Node)
      ) {
        setBaseSettingsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBaseSettingsOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [baseSettingsOpen]);

  const commitName = () => {
    if (readOnly) return;
    const clean = nameDraft.trim() || base.name;
    setNameDraft(clean);
    if (clean !== base.name) {
      onUpdateBaseConfig({ ...base, name: clean });
    }
  };

  const commitDescription = () => {
    if (readOnly) return;
    const clean = descDraft.trim();
    setDescDraft(clean);
    if (clean !== (base.description || '')) {
      onUpdateBaseConfig({ ...base, description: clean });
    }
  };

  const [toolsCollapsed, setToolsCollapsed] = useState<boolean>(
    () => localStorage.getItem('terracota_base_tools_collapsed') === 'true'
  );

  // Calendar month state
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());
  const [filterBarHidden, setFilterBarHidden] = useState<boolean>(true);
  const [filterBarRequest, setFilterBarRequest] = useState<FilterSortBarRequest | null>(null);

  const activeView: BaseViewConfig = useMemo(() => {
    return (
      base.views.find((v) => v.id === activeViewId) ||
      base.views[0] || {
        id: 'default',
        name: isEn ? 'Table' : 'Tablo',
        type: 'table',
        filters: [],
        sorts: [],
        hiddenProperties: [],
        calculations: {},
      }
    );
  }, [base.views, activeViewId, isEn]);

  const availableFolders = useMemo(() => {
    const set = new Set<string>(workspaceFolders || []);
    for (const n of allNotes) {
      if (n.folder && !n.folder.startsWith('.')) {
        set.add(n.folder);
      }
    }
    if (base.sourceFolder && !base.sourceFolder.startsWith('.')) {
      set.add(base.sourceFolder);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, locale));
  }, [workspaceFolders, allNotes, base.sourceFolder, locale]);

  const baseNotes = useMemo(
    () => allNotes.filter((n) => noteMatchesBase(n, base)),
    [allNotes, base]
  );

  const visibleRecords = useMemo(
    () =>
      applyBaseFiltersAndSorts(
        baseNotes,
        base.properties,
        activeView.filters,
        activeView.sorts,
        search,
        activeView.advancedFilters
      ),
    [
      baseNotes,
      base.properties,
      activeView.filters,
      activeView.sorts,
      search,
      activeView.advancedFilters,
    ]
  );

  const visibleProps = useMemo(
    () =>
      base.properties.filter((p) => !activeView.hiddenProperties.includes(p.key)),
    [base.properties, activeView.hiddenProperties]
  );

  // Update active view helper
  const patchActiveView = (patch: Partial<BaseViewConfig>) => {
    const nextViews = base.views.map((v) =>
      v.id === activeView.id ? { ...v, ...patch } : v
    );
    onUpdateBaseConfig({ ...base, views: nextViews });
  };

  const handleSelectView = (viewId: string) => {
    setActiveViewId(viewId);
    onUpdateBaseConfig({ ...base, activeViewId: viewId });
  };

  const handleAddOptionToProperty = (propKey: string, option: BaseOption) => {
    const nextProps = base.properties.map((p) => {
      if (p.key !== propKey) return p;
      const existing = p.options || [];
      if (existing.some((o) => o.value === option.value)) return p;
      return { ...p, options: [...existing, option] };
    });
    onUpdateBaseConfig({ ...base, properties: nextProps });
  };

  const handleQuickAdd = async (
    overrides: Partial<NoteFrontmatter> = {},
    customTitle?: string
  ) => {
    if (readOnly) return;
    if (onQuickAddOverride && Object.keys(overrides).length === 0 && !customTitle) {
      onQuickAddOverride();
      return;
    }

    const effectiveOverrides: Partial<NoteFrontmatter> = { ...overrides };
    if (
      activeView.type === 'calendar' &&
      activeDateKey &&
      !(activeDateKey in effectiveOverrides) &&
      !activeView.filters.some((f) => f.property === activeDateKey)
    ) {
      const todayDate = new Date();
      const inViewedMonth =
        todayDate.getFullYear() === calYear && todayDate.getMonth() === calMonth;
      effectiveOverrides[activeDateKey] = inViewedMonth
        ? todayStr
        : `${calYear}-${String(calMonth + 1).padStart(2, '0')}-01`;
    }

    const { title: cleanTitle, frontmatter } = buildNewRecordFromFilters(
      base.properties,
      activeView.filters,
      effectiveOverrides,
      customTitle,
      'New Page',
      activeView.advancedFilters
    );

    const created = await onCreateRecord(
      getBaseSourceFolder(base),
      cleanTitle,
      frontmatter,
      { openPeek: false }
    );
    if (created && !customTitle && canRenameRecord) {
      setEditingRecordId(created.id);
    }
  };

  // Grouping properties for Table / List / Board toolbar dropdown
  const groupableProps = useMemo(
    () =>
      base.properties.filter((p) =>
        ['status', 'select', 'priority', 'person', 'relation', 'multi_select', 'tags'].includes(
          p.type
        )
      ),
    [base.properties]
  );

  const activeGroupProp = useMemo(() => {
    return (
      base.properties.find((p) => p.key === activeView.groupBy) ||
      groupableProps[0] ||
      null
    );
  }, [base.properties, activeView.groupBy, groupableProps]);

  const dateProps = useMemo(
    () => base.properties.filter((p) => p.type === 'date' || p.type === 'created_time'),
    [base.properties]
  );
  const activeDateKey =
    activeView.dateProperty || dateProps[0]?.key || 'dueDate';

  const todayStr = new Date().toISOString().slice(0, 10);

  // Stable callback proxies so memoized views (e.g. BaseTableView) never re-render when header popovers open/close
  const viewHandlersRef = useRef({
    patchActiveView,
    handleQuickAdd,
    handleAddOptionToProperty,
    onUpdateBaseConfig,
  });
  viewHandlersRef.current = {
    patchActiveView,
    handleQuickAdd,
    handleAddOptionToProperty,
    onUpdateBaseConfig,
  };

  const stablePatchActiveView = useCallback(
    (patch: Partial<BaseViewConfig>) => viewHandlersRef.current.patchActiveView(patch),
    []
  );
  const stableCreateRecord = useCallback(
    (overrides?: Partial<NoteFrontmatter>, customTitle?: string) =>
      viewHandlersRef.current.handleQuickAdd(overrides, customTitle),
    []
  );
  const stableAddOption = useCallback(
    (propKey: string, option: BaseOption) =>
      viewHandlersRef.current.handleAddOptionToProperty(propKey, option),
    []
  );
  const stableUpdateBase = useCallback(
    (nextBase: BaseConfig) => void viewHandlersRef.current.onUpdateBaseConfig(nextBase),
    []
  );
  const stableFilterActivated = useCallback((ruleId: string) => {
    setFilterBarHidden(false);
    setFilterBarRequest({ type: 'rule', ruleId, nonce: Date.now() });
  }, []);

  if (mode === 'source') {
    return (
      <RawSourceEditor
        containerRef={sourceContainerRef}
        label={isEn ? 'Base JSON Source' : 'Base JSON Kaynağı'}
        pathLabel={base.filePath || base.id}
        value={rawYaml}
        readOnly={readOnly}
        error={sourceError}
        onChange={handleSourceChange}
      />
    );
  }

  return (
    <div
      ref={pageScrollerRef}
      className="flex-1 flex flex-col h-full overflow-y-auto overflow-x-hidden bg-[var(--vsc-editor-bg)] kalem-font-sans"
    >
      {/* Full-bleed Kalem-style Base Cover Hero (Gradients, The Met Top 100, Upload, URL, Reposition, Resize) */}
      {base.cover && (() => {
        const coverVal = String(base.cover);
        const isImgCover =
          coverVal.includes('/') ||
          coverVal.startsWith('http') ||
          coverVal.startsWith('data:');
        const metArtwork = isImgCover ? findMetCoverByUrl(coverVal) : undefined;
        const savedPos =
          typeof base.coverPosition === 'number'
            ? Math.min(100, Math.max(0, base.coverPosition))
            : 50;
        const displayPos = repositioningCover ? coverPosDraft : savedPos;
        const savedHeight =
          typeof base.coverHeight === 'number' && Number.isFinite(base.coverHeight)
            ? Math.min(480, Math.max(110, Math.round(base.coverHeight)))
            : null;
        const resolvedHeightStyle: React.CSSProperties =
          coverHeightDraft !== null
            ? { height: `${coverHeightDraft}px` }
            : savedHeight !== null
              ? { height: `${savedHeight}px` }
              : { height: 'clamp(140px, 20vh, 210px)' };

        return (
          <div
            data-cover-hero="true"
            style={resolvedHeightStyle}
            onPointerDown={(e) => {
              if (!repositioningCover || !isImgCover || readOnly) return;
              e.preventDefault();
              const startY = e.clientY;
              const startPos = coverPosDraft;
              const boxH = Math.max(120, e.currentTarget.clientHeight || 200);
              const onMove = (ev: PointerEvent) => {
                const deltaPct = ((startY - ev.clientY) / boxH) * 100;
                setCoverPosDraft(Math.round(Math.min(100, Math.max(0, startPos + deltaPct))));
              };
              const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
              };
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
            }}
            className={`group/cover w-full relative overflow-hidden shrink-0 ${
              isImgCover ? 'bg-[var(--vsc-sidebar-bg)]' : `cover-${coverVal}`
            } ${repositioningCover ? 'cursor-ns-resize select-none' : ''}`}
          >
            {isImgCover && (
              <img
                src={resolveHdCoverUrl(resolveAssetUrl(coverVal))}
                onError={(e) => {
                  const fallback = getFallbackCoverUrl(e.currentTarget.src);
                  if (fallback && e.currentTarget.src !== fallback) {
                    e.currentTarget.src = fallback;
                  }
                }}
                alt={
                  metArtwork
                    ? `${metArtwork.title} — ${metArtwork.artist}`
                    : isEn
                      ? 'Base cover'
                      : 'Base kapağı'
                }
                draggable={false}
                style={{ objectPosition: `center ${displayPos}%` }}
                className="w-full h-full object-cover"
              />
            )}

            {isImgCover && (
              <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/28 to-transparent pointer-events-none" />
            )}

            {repositioningCover && (
              <div className="absolute inset-0 bg-black/20 flex items-center justify-center pointer-events-none">
                <span
                  style={{ boxShadow: 'var(--shadow-md)' }}
                  className="px-3 py-1 rounded-[4px] border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]/95 text-[var(--text-primary)] text-xs"
                >
                  {isEn
                    ? 'Drag up or down to reposition cover'
                    : 'Kapağı konumlandırmak için yukarı / aşağı sürükle'}
                </span>
              </div>
            )}

            {!readOnly && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                className={`absolute bottom-2.5 right-6 flex flex-col items-end gap-1 max-w-[min(85%,520px)] transition ${
                  repositioningCover || coverHeightDraft !== null
                    ? 'opacity-100'
                    : 'opacity-0 group-hover/cover:opacity-100'
                }`}
              >
                {metArtwork && !repositioningCover && (() => {
                  const artworkDate = isEn
                    ? metArtwork.dateEn || metArtwork.date
                    : metArtwork.date;
                  return (
                    <div
                      style={{
                        textShadow:
                          '0 1px 3px rgba(0, 0, 0, 0.9), 0 2px 10px rgba(0, 0, 0, 0.65)',
                      }}
                      className="max-w-full px-1 text-[11px] leading-snug text-right pointer-events-none space-y-0.5 select-none"
                    >
                      {artworkDate && (
                        <div className="text-[10.5px] font-mono-code text-white/80 truncate">
                          {artworkDate}
                        </div>
                      )}
                      {metArtwork.artist && (
                        <div className="text-white/90 truncate">{metArtwork.artist}</div>
                      )}
                      <div className="font-medium text-white truncate">
                        {metArtwork.title}
                      </div>
                    </div>
                  );
                })()}

                <div
                  style={{ boxShadow: 'var(--shadow-md)' }}
                  className="inline-flex items-center gap-0 p-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]/95 text-[var(--text-secondary)]"
                >
                  {repositioningCover ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          void onUpdateBaseConfig({
                            ...base,
                            coverPosition: coverPosDraft,
                          });
                          setRepositioningCover(false);
                        }}
                        className="px-2 py-0.5 rounded-[3px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer transition"
                      >
                        {isEn ? 'Save' : 'Kaydet'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCoverPosDraft(savedPos);
                          setRepositioningCover(false);
                        }}
                        className="px-1.5 py-0.5 rounded-[3px] hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[11px] cursor-pointer transition"
                      >
                        {isEn ? 'Cancel' : 'İptal'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        role="separator"
                        aria-orientation="horizontal"
                        title={
                          isEn
                            ? 'Drag up or down to resize cover height (double-click to reset)'
                            : 'Kapak yüksekliğini ayarlamak için yukarı/aşağı sürükle (çift tıkla sıfırla)'
                        }
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const coverEl = e.currentTarget.closest(
                            '[data-cover-hero="true"]'
                          ) as HTMLElement | null;
                          const startY = e.clientY;
                          const startH = coverEl
                            ? coverEl.getBoundingClientRect().height
                            : 180;
                          let latestH = Math.round(startH);
                          setCoverHeightDraft(latestH);

                          const onMove = (ev: PointerEvent) => {
                            latestH = Math.round(
                              Math.min(480, Math.max(110, startH + (ev.clientY - startY)))
                            );
                            setCoverHeightDraft(latestH);
                          };
                          const onUp = () => {
                            window.removeEventListener('pointermove', onMove);
                            window.removeEventListener('pointerup', onUp);
                            setCoverHeightDraft(null);
                            void onUpdateBaseConfig({
                              ...base,
                              coverHeight: latestH,
                            });
                          };
                          window.addEventListener('pointermove', onMove);
                          window.addEventListener('pointerup', onUp);
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          const next = { ...base };
                          delete next.coverHeight;
                          void onUpdateBaseConfig(next);
                          setCoverHeightDraft(null);
                        }}
                        className={`inline-flex items-center gap-1 px-1 py-0.5 rounded-[3px] text-[11px] cursor-ns-resize transition select-none ${
                          coverHeightDraft !== null
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <GripVertical size={12} />
                        {coverHeightDraft !== null && (
                          <span className="font-mono-code text-[10px] tabular-nums">
                            {coverHeightDraft}px
                          </span>
                        )}
                      </button>
                      <span className="w-px h-3 bg-[var(--vsc-border)] mx-0.5 shrink-0" />
                      {isImgCover && (
                        <button
                          type="button"
                          onClick={() => {
                            setCoverPosDraft(savedPos);
                            setRepositioningCover(true);
                            setShowCoverPicker(false);
                          }}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] text-[11px] cursor-pointer transition"
                        >
                          <MoveVertical size={10.5} />
                          <span>{isEn ? 'Reposition' : 'Konumlandır'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setShowCoverPicker((v) => !v);
                          setIconPickerOpen(false);
                        }}
                        className="px-1.5 py-0.5 rounded-[3px] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] text-[11px] cursor-pointer transition"
                      >
                        {isEn ? 'Change' : 'Değiştir'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...base };
                          delete next.cover;
                          delete next.coverPosition;
                          delete next.coverHeight;
                          void onUpdateBaseConfig(next);
                          setRepositioningCover(false);
                          setCoverHeightDraft(null);
                        }}
                        className="px-1.5 py-0.5 rounded-[3px] text-[var(--text-muted)] hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] text-[11px] cursor-pointer transition"
                      >
                        {isEn ? 'Remove' : 'Kaldır'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Kalem-style Base Hero Header (scrolls naturally with the page) */}
      <div
        className={`group/header relative px-8 pb-0 shrink-0 ${
          base.cover ? 'pt-0' : 'pt-6'
        }`}
      >
        {(() => {
          const iconStr = base.icon ? String(base.icon) : '';
          const isImageIcon =
            iconStr.startsWith('_assets/') ||
            iconStr.startsWith('http://') ||
            iconStr.startsWith('https://') ||
            iconStr.startsWith('data:') ||
            iconStr.startsWith('kalem-asset:') ||
            iconStr.startsWith('terracota-asset:');
          const isEmojiIcon =
            Boolean(iconStr) &&
            !isImageIcon &&
            !iconStr.startsWith('ms:') &&
            /\p{Extended_Pictographic}/u.test(iconStr);

          const hoverControls = !readOnly && (
            <div className="flex items-center gap-0.5 h-6 text-[11.5px] leading-none text-[var(--text-muted)] opacity-0 group-hover/header:opacity-100 focus-within:opacity-100 transition-opacity">
              <button
                type="button"
                onClick={() => {
                  setIconPickerOpen((v) => !v);
                  setShowCoverPicker(false);
                }}
                className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md hover:bg-[var(--kalem-hover)] hover:text-[var(--text-primary)] cursor-pointer transition outline-none"
              >
                <Smile size={12} />
                <span>{isEn ? 'Change icon' : 'İkonu değiştir'}</span>
              </button>
              <button
                ref={coverBtnRef}
                type="button"
                onClick={() => {
                  setShowCoverPicker((v) => !v);
                  setIconPickerOpen(false);
                }}
                className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md hover:bg-[var(--kalem-hover)] hover:text-[var(--text-primary)] cursor-pointer transition outline-none"
              >
                <ImageIcon size={12} />
                <span>
                  {base.cover
                    ? isEn
                      ? 'Change cover'
                      : 'Kapağı değiştir'
                    : isEn
                      ? 'Add cover'
                      : 'Kapak ekle'}
                </span>
              </button>
            </div>
          );

          const heroBoxSize = 88;
          const heroGlyphSize = isImageIcon ? 88 : isEmojiIcon ? 78 : 68;

          return (
            <>
              {/* Hero overlapping Icon when Base has a Cover */}
              {base.cover ? (
                <div className="relative z-[var(--z-table-frozen)] -mt-[44px]">
                  <div ref={iconPickerRef} className="relative inline-block">
                    <button
                      type="button"
                      onClick={() => {
                        setIconPickerOpen((v) => !v);
                        setShowCoverPicker(false);
                      }}
                      style={{ width: heroBoxSize, height: heroBoxSize }}
                      className="rounded-lg bg-transparent hover:bg-[var(--kalem-hover)]/45 transition cursor-pointer select-none outline-none inline-flex items-center justify-center text-[var(--text-primary)] overflow-hidden"
                      title={isEn ? 'Change base icon' : 'Base ikonunu değiştir'}
                    >
                      <AppIcon
                        icon={base.icon}
                        fallback="database"
                        size={heroGlyphSize}
                        strokeWidth={1.5}
                        className={isImageIcon ? 'drop-shadow-sm' : ''}
                      />
                    </button>
                  </div>
                  <div className="mt-1.5 mb-1">{hoverControls}</div>
                </div>
              ) : (
                <div className="mb-1.5">{hoverControls}</div>
              )}

              {/* Portaled Icon Picker Popover (never trapped by hero/sticky stacking contexts) */}
              {iconPickerOpen && iconPickerRef.current && (
                <ViewportPopover
                  anchorEl={iconPickerRef.current}
                  zIndex={Z_INDEX.POPOVER}
                  onClose={closeIconPicker}
                  className="!border-0 !bg-transparent !p-0 !shadow-none !overflow-visible"
                >
                  <IconPickerPopover
                    currentIcon={base.icon}
                    onSelect={(iconValue) => {
                      onUpdateBaseConfig({ ...base, icon: iconValue });
                      setIconPickerOpen(false);
                    }}
                    onClear={() => {
                      onUpdateBaseConfig({ ...base, icon: 'ms:database' });
                      setIconPickerOpen(false);
                    }}
                    clearLabel={isEn ? 'Reset' : 'Sıfırla'}
                  />
                </ViewportPopover>
              )}

              {/* Portaled Cover Picker Popover */}
              {showCoverPicker && !readOnly && (coverBtnRef.current || iconPickerRef.current) && (
                <ViewportPopover
                  anchorEl={coverBtnRef.current || iconPickerRef.current}
                  zIndex={Z_INDEX.POPOVER}
                  onClose={closeCoverPicker}
                  className="!border-0 !bg-transparent !p-0 !shadow-none !overflow-visible"
                >
                  <div ref={coverPickerRef}>
                    <CoverPickerPopover
                      currentCover={base.cover || null}
                      onSelect={(coverValue) => {
                        void onUpdateBaseConfig({
                          ...base,
                          cover: coverValue,
                          coverPosition: 50,
                        });
                        setShowCoverPicker(false);
                      }}
                      onClear={() => {
                        const next = { ...base };
                        delete next.cover;
                        delete next.coverPosition;
                        delete next.coverHeight;
                        void onUpdateBaseConfig(next);
                        setShowCoverPicker(false);
                      }}
                    />
                  </div>
                </ViewportPopover>
              )}

              <div className="mb-1.5">
                <span className="inline-block text-[10px] font-mono-code uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-semibold">
                  Base
                </span>
              </div>

              <div className="flex items-start justify-between gap-4 flex-wrap mb-4">
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  {!base.cover && (
                    <div ref={iconPickerRef} className="relative shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setIconPickerOpen((v) => !v);
                          setShowCoverPicker(false);
                        }}
                        className="mt-1 p-1 -m-1 rounded-lg hover:bg-[var(--kalem-hover)] text-[var(--text-primary)] transition cursor-pointer outline-none flex items-center justify-center"
                        title={isEn ? 'Change base icon' : 'Base ikonunu değiştir'}
                      >
                        <AppIcon icon={base.icon} fallback="database" size={34} strokeWidth={1.6} />
                      </button>
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <textarea
                      ref={baseTitleRef}
                      rows={1}
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value.replace(/\r?\n/g, ' '))}
                      onBlur={commitName}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                        if (e.key === 'Escape') {
                          setNameDraft(base.name);
                          e.currentTarget.blur();
                        }
                      }}
                      placeholder={isEn ? 'Base name...' : 'Base adı...'}
                      className="terracota-display-title block w-full bg-transparent border-none outline-none resize-none overflow-hidden whitespace-pre-wrap break-words text-[40px] sm:text-[48px] font-extrabold tracking-[-0.045em] leading-[0.98] pt-[0.04em] pb-[0.12em] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                    />
                    <input
                      type="text"
                      value={descDraft}
                      onChange={(e) => setDescDraft(e.target.value)}
                      onBlur={commitDescription}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') {
                          setDescDraft(base.description || '');
                          e.currentTarget.blur();
                        }
                      }}
                      placeholder={isEn ? 'Add a description...' : 'Açıklama ekle...'}
                      className="w-full max-w-3xl bg-transparent border-none outline-none text-[14.5px] text-[var(--text-secondary)] focus:text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/50 mt-1.5 transition-colors"
                    />
                  </div>
                </div>

                {!readOnly && (
                  <div className="relative flex items-center gap-1.5 shrink-0" ref={baseSettingsRef}>
                    <button
                      ref={baseSettingsBtnRef}
                      type="button"
                      onClick={() => setBaseSettingsOpen((v) => !v)}
                      title={isEn ? 'Base settings' : 'Base ayarları'}
                      className={`inline-flex items-center justify-center p-1.5 rounded-md border transition cursor-pointer outline-none ${
                        baseSettingsOpen
                          ? 'bg-[var(--vsc-active)] border-[var(--accent-border)] text-[var(--text-primary)]'
                          : 'border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                      }`}
                    >
                      <Settings size={14} />
                    </button>

                    {baseSettingsOpen && baseSettingsBtnRef.current && (
                      <ViewportPopover
                        anchorEl={baseSettingsBtnRef.current}
                        width={288}
                        align="right"
                        zIndex={Z_INDEX.POPOVER}
                        onClose={closeBaseSettings}
                        className="p-3.5 space-y-3 text-xs"
                      >
                        <div className="flex items-center justify-between border-b border-[var(--vsc-border)] pb-2">
                          <span className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                            <Settings size={13} className="text-[var(--accent)]" />
                            <span>{isEn ? 'Base Settings' : 'Base Ayarları'}</span>
                          </span>
                          {base.filePath && (
                            <span className="text-[10px] font-mono-code text-[var(--text-muted)] truncate max-w-[130px]">
                              {base.filePath}
                            </span>
                          )}
                        </div>

                        {base.systemKind !== 'members' && (
                          <div className="space-y-1">
                            <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                              {isEn ? 'Source Folder' : 'Kaynak Klasör'}
                            </label>
                            <select
                              value={base.sourceFolder || ''}
                              onChange={(e) => {
                                const nextFolder = e.target.value;
                                if (nextFolder === (base.sourceFolder || '')) return;
                                if (nextFolder) {
                                  const existingList = base.views.find(
                                    (v) => v.type === 'list'
                                  );
                                  if (existingList) {
                                    setActiveViewId(existingList.id);
                                    onUpdateBaseConfig({
                                      ...base,
                                      sourceFolder: nextFolder,
                                      activeViewId: existingList.id,
                                    });
                                  } else {
                                    const newListView: BaseViewConfig = {
                                      id: `view-list-${Date.now()}`,
                                      name: isEn ? 'List' : 'Liste',
                                      type: 'list',
                                      filters: [],
                                      sorts: [],
                                      hiddenProperties: [],
                                      calculations: {},
                                      showPageIcon: false,
                                    };
                                    setActiveViewId(newListView.id);
                                    onUpdateBaseConfig({
                                      ...base,
                                      sourceFolder: nextFolder,
                                      activeViewId: newListView.id,
                                      views: [...base.views, newListView],
                                    });
                                  }
                                } else {
                                  onUpdateBaseConfig({
                                    ...base,
                                    sourceFolder: '',
                                  });
                                }
                              }}
                              className="w-full px-2.5 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                            >
                              <option value="">
                                {isEn ? 'Entire Vault' : 'Tüm Vault'}
                              </option>
                              {availableFolders.map((folderPath) => (
                                <option key={folderPath} value={folderPath}>
                                  {folderPath}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                            {isEn ? 'Group By' : 'Gruplama'}
                          </label>
                          <select
                            value={
                              activeView.type === 'board'
                                ? activeGroupProp?.key || ''
                                : activeView.tableGroupBy || ''
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              if (activeView.type === 'board') {
                                if (val) patchActiveView({ groupBy: val });
                              } else {
                                patchActiveView({ tableGroupBy: val || undefined });
                              }
                            }}
                            className="w-full px-2.5 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                          >
                            {activeView.type !== 'board' && (
                              <>
                                <option value="">
                                  {isEn ? 'No grouping' : 'Gruplama yok'}
                                </option>
                                <option value={FOLDER_GROUP_KEY}>
                                  {isEn ? 'Subfolder' : 'Alt Klasör'}
                                </option>
                              </>
                            )}
                            {groupableProps.map((p) => (
                              <option key={p.key} value={p.key}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {base.systemKind !== 'members' && (
                          <div className="space-y-1">
                            <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                              {isEn
                                ? 'Main View (Folder Sync)'
                                : 'Ana Görünüm (Klasör Eşitleme)'}
                            </label>
                            <select
                              value={base.mainViewId || ''}
                              onChange={(e) =>
                                onUpdateBaseConfig({
                                  ...base,
                                  mainViewId: e.target.value || undefined,
                                })
                              }
                              className="w-full px-2.5 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                            >
                              <option value="">
                                {isEn ? 'None' : 'Yok'}
                              </option>
                              {base.views.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        {base.systemKind !== 'members' && Boolean(base.sourceFolder) && (
                          <div className="pt-2 border-t border-[var(--vsc-border)]">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={Boolean(base.folderPerRecord)}
                              onClick={() =>
                                onUpdateBaseConfig({
                                  ...base,
                                  folderPerRecord: !base.folderPerRecord || undefined,
                                })
                              }
                              title={
                                isEn
                                  ? `Stores each note inside ${base.sourceFolder}/<Name>/<Name>.md`
                                  : `Her kaydı ${base.sourceFolder}/<Ad>/<Ad>.md içine yerleştirir`
                              }
                              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none text-left"
                            >
                              <span className="text-[11px] font-medium text-[var(--text-primary)] truncate">
                                {isEn
                                  ? 'Create folder per record'
                                  : 'Her kayıt için klasör aç'}
                              </span>
                              <span
                                className={`inline-flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                                  base.folderPerRecord
                                    ? 'bg-[var(--accent)]'
                                    : 'bg-[var(--vsc-border-strong)]'
                                }`}
                              >
                                <span
                                  className={`h-3 w-3 rounded-full bg-white shadow-xs transition-transform ${
                                    base.folderPerRecord ? 'translate-x-3' : 'translate-x-0'
                                  }`}
                                />
                              </span>
                            </button>
                          </div>
                        )}
                      </ViewportPopover>
                    )}

                    <button
                      type="button"
                      onClick={() => handleQuickAdd()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold transition cursor-pointer outline-none"
                    >
                      <Plus size={14} />
                      {isEn ? 'New Note' : 'Yeni Not'}
                    </button>
                  </div>
                )}
              </div>
            </>
          );
        })()}

        {/* Sentinel marking bottom of scrolling Hero */}
        <div ref={heroSentinelRef} className="h-px w-full pointer-events-none" />
      </div>

      {/* Sticky Compact Title + Saved Views Tabs + Database Toolbar */}
      <div
        ref={stickyBarRef}
        data-scrolled="false"
        className="kalem-sticky-bar sticky top-0 z-[var(--z-sticky-bar)] px-8 pt-1.5 border-b border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] shrink-0"
      >
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center min-w-0 flex-1">
            <div className="kalem-sticky-title flex items-center shrink-0">
              <button
                type="button"
                onClick={() =>
                  pageScrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
                }
                title={isEn ? 'Scroll to top' : 'Yukarı dön'}
                className="inline-flex items-center gap-1.5 px-1.5 py-1 rounded-[5px] text-[13.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] transition-colors duration-150 cursor-pointer outline-none shrink-0 max-w-[220px] whitespace-nowrap"
              >
                <AppIcon
                  icon={base.icon}
                  fallback="database"
                  size={15}
                  className="text-[var(--text-secondary)] shrink-0"
                />
                <span className="truncate">{base.name}</span>
              </button>
              <span className="w-px h-4 bg-[var(--vsc-border-strong)] ml-2 shrink-0" />
            </div>

            <BaseViewsBar
              base={base}
              activeViewId={activeView.id}
              variant="full"
              readOnly={readOnly}
              onSelectView={handleSelectView}
              onUpdateBase={(nextBase) => {
                if (nextBase.activeViewId) setActiveViewId(nextBase.activeViewId);
                onUpdateBaseConfig(nextBase);
              }}
            />
          </div>

          {/* Right Toolbar: Filter | Sort | Group | Properties | Search + Collapse (> / <) */}
          <div className="flex items-center gap-1 pb-1.5 relative">
            <div
              aria-hidden={toolsCollapsed}
              data-open={!toolsCollapsed}
              data-side="right"
              style={{ maxWidth: toolsCollapsed ? 0 : 360 }}
              className="kalem-tween-x flex items-center gap-1"
            >
              <FilterSortTriggers
                  base={base}
                  view={activeView}
                  iconOnly
                  barOpen={!filterBarHidden}
                  onToggleBar={() => setFilterBarHidden((v) => !v)}
                  onOpenBarForRule={(ruleId) => {
                    setFilterBarHidden(false);
                    setFilterBarRequest({ type: 'rule', ruleId, nonce: Date.now() });
                  }}
                  onOpenBarForAdvanced={() => {
                    setFilterBarHidden(false);
                    setFilterBarRequest({ type: 'advanced', nonce: Date.now() });
                  }}
                  onOpenBarForSort={() => {
                    setFilterBarHidden(false);
                    setFilterBarRequest({ type: 'sort', nonce: Date.now() });
                  }}
                  onChangeView={patchActiveView}
                />

                {/* Group By selector for Table & List view (custom Kalem popover) */}
                {(activeView.type === 'table' || activeView.type === 'list') && (
                  <BaseDropdownSelect
                    value={activeView.tableGroupBy || ''}
                    placeholder={isEn ? 'Group' : 'Grupla'}
                    icon={<LayoutGrid size={12} />}
                    active={Boolean(activeView.tableGroupBy)}
                    align="right"
                    title={isEn ? 'Group rows' : 'Satırları grupla'}
                    options={[
                      { value: '', label: isEn ? 'No grouping' : 'Gruplama yok' },
                      {
                        value: FOLDER_GROUP_KEY,
                        label: isEn ? 'Subfolder' : 'Alt Klasör',
                        icon: <Folder size={11} />,
                      },
                      ...groupableProps.map((p) => ({
                        value: p.key,
                        label: p.label,
                        icon: <PropertyTypeIcon type={p.type} size={11} />,
                      })),
                    ]}
                    onChange={(val) =>
                      patchActiveView({ tableGroupBy: val || undefined })
                    }
                    iconOnly
                    triggerClassName="max-w-[132px]"
                  />
                )}

                {/* Group By selector for Board view (custom Kalem popover) */}
                {activeView.type === 'board' && groupableProps.length > 0 && (
                  <BaseDropdownSelect
                    value={activeGroupProp?.key || ''}
                    prefix={isEn ? 'Group' : 'Grup'}
                    icon={<LayoutGrid size={12} />}
                    align="right"
                    title={isEn ? 'Group by property' : 'Gruplama özelliği'}
                    options={groupableProps.map((p) => ({
                      value: p.key,
                      label: p.label,
                      icon: <PropertyTypeIcon type={p.type} size={11} />,
                    }))}
                    onChange={(val) => patchActiveView({ groupBy: val })}
                    iconOnly
                    triggerClassName="max-w-[152px]"
                  />
                )}

                {/* Sub-items hierarchy configuration for Table, List & Board views */}
                {(activeView.type === 'table' ||
                  activeView.type === 'list' ||
                  activeView.type === 'board') && (
                  <BaseSubItemsTrigger
                    base={base}
                    allBases={allBases}
                    view={activeView}
                    iconOnly
                    readOnly={readOnly}
                    onUpdateBase={(nextBase) => onUpdateBaseConfig(nextBase)}
                    onChangeView={patchActiveView}
                  />
                )}

                {/* Properties Visibility, Drag Reorder & Schema Popover */}
                <BasePropertiesTrigger
                  base={base}
                  allBases={allBases}
                  view={activeView}
                  iconOnly
                  readOnly={readOnly}
                  onUpdateBase={(nextBase) => onUpdateBaseConfig(nextBase)}
                  onChangeView={patchActiveView}
                />
            </div>

            {/* Quick Search (always visible) */}
            <div className="relative ml-1">
              <Search
                size={12}
                className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isEn ? 'Search...' : 'Ara...'}
                className="pl-6 pr-2 py-1 rounded bg-transparent hover:bg-[var(--kalem-hover)] focus:bg-[var(--vsc-sidebar-bg)] border border-transparent focus:border-[var(--vsc-border-strong)] text-xs text-[var(--text-primary)] outline-none w-28 focus:w-44 transition-all"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                setToolsCollapsed((prev) => {
                  const next = !prev;
                  localStorage.setItem('terracota_base_tools_collapsed', String(next));
                  return next;
                })
              }
              title={
                toolsCollapsed
                  ? isEn
                    ? 'Show tools'
                    : 'Araçları aç'
                  : isEn
                    ? 'Hide tools'
                    : 'Araçları gizle'
              }
              className="relative p-1 rounded-md hover:bg-[var(--kalem-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
            >
              {toolsCollapsed ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
              {toolsCollapsed &&
                (activeView.filters.length > 0 ||
                  Boolean(activeView.advancedFilters?.rules.length) ||
                  activeView.sorts.length > 0 ||
                  Boolean(activeView.tableGroupBy) ||
                  Boolean(search.trim())) && (
                  <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                )}
            </button>

            {!readOnly && (
              <div className="kalem-sticky-new shrink-0">
                <button
                  type="button"
                  onClick={() => handleQuickAdd()}
                  className="inline-flex items-center gap-1 h-[24px] px-2.5 rounded-[4px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11.5px] font-medium transition-colors duration-150 cursor-pointer outline-none whitespace-nowrap"
                >
                  <Plus size={12} />
                  <span>{isEn ? 'New' : 'Yeni'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Kalem-Style Inline Filter & Sort Pill Bar */}
        <FilterSortPillBar
          base={base}
          view={activeView}
          visible={!filterBarHidden}
          openRequest={filterBarRequest}
          onChangeView={patchActiveView}
          onHideBar={() => setFilterBarHidden(false)}
          onCollapseBar={() => setFilterBarHidden(true)}
        />
      </div>

      {/* ================= ACTIVE BASE VIEW CONTENT ================= */}
      <div
        ref={contentScrollerRef}
        onContextMenu={(e) => {
          if (e.defaultPrevented) return;
          const items: ContextMenuItem[] = [];
          if (!readOnly) {
            items.push({
              id: 'new-record',
              label: isEn ? 'New record' : 'Yeni kayıt',
              icon: <Plus size={13} />,
              onClick: () => void handleQuickAdd(),
            });
          }
          items.push({
            id: 'toggle-filter-bar',
            label: filterBarHidden
              ? isEn
                ? 'Show filter & sort bar'
                : 'Filtre ve sıralama çubuğunu göster'
              : isEn
                ? 'Hide filter & sort bar'
                : 'Filtre ve sıralama çubuğunu gizle',
            icon: <Search size={13} />,
            onClick: () => setFilterBarHidden((v) => !v),
          });
          if (!readOnly) {
            items.push({
              id: 'add-filter',
              label: isEn ? 'Add filter' : 'Filtre ekle',
              icon: <LayoutGrid size={13} />,
              onClick: () => {
                setFilterBarHidden(false);
                setFilterBarRequest({ type: 'advanced', nonce: Date.now() });
              },
            });
            items.push({
              id: 'add-sort',
              label: isEn ? 'Add sort' : 'Sıralama ekle',
              icon: <MoveVertical size={13} />,
              onClick: () => {
                setFilterBarHidden(false);
                setFilterBarRequest({ type: 'sort', nonce: Date.now() });
              },
            });
          }
          if (inkOverlayEnabled && onSetInkActive && !readOnly) {
            items.push({ id: 'div-ink', divider: true });
            items.push({
              id: 'toggle-ink',
              label: inkActive
                ? isEn
                  ? 'Exit Pen Mode'
                  : 'Kalem Modundan Çık'
                : isEn
                  ? 'Draw on this view'
                  : 'Bu görünümde çiz',
              onClick: () => onSetInkActive(!inkActive),
            });
          }
          openContextMenu(e, items, `${base.name} · ${activeView.name}`);
        }}
        className="flex-1 px-8 py-6 relative"
      >
        <InkLayer
          docKey={`base:${base.id}:${activeView.id}`}
          active={inkActive}
          settings={inkSettings}
          onUpdateSettings={updateInkSettings}
          onDeactivate={() => onSetInkActive?.(false)}
          onAutoActivate={() => onSetInkActive?.(true)}
          coordOrigin="top-left"
          hostRef={contentScrollerRef}
          onStrokeCountChange={reportInkStrokeCount}
        />

        {/* ---------- 1. TABLE VIEW ---------- */}
        {activeView.type === 'table' && (
          <BaseTableView
            base={base}
            allBases={allBases}
            allNotes={allNotes}
            baseNotes={baseNotes}
            searchQuery={search}
            view={activeView}
            records={visibleRecords}
            visibleProps={visibleProps}
            readOnly={readOnly}
            onFilterActivated={stableFilterActivated}
            onOpenRecord={openRecord}
            onOpenRecordFull={openRecordFullPage}
            onOpenRecordSidePeek={openRecordSidePeek}
            onRenameRecord={canRenameRecord ? effectiveRenameNote : undefined}
            editingRecordId={editingRecordId}
            onEditingRecordChange={setEditingRecordId}
            onUpdateNoteFrontmatter={onUpdateNoteFrontmatter}
            onCreateRecord={stableCreateRecord}
            onAddOption={stableAddOption}
            onUpdateBase={stableUpdateBase}
            onChangeView={stablePatchActiveView}
          />
        )}

        {/* ---------- 2. BOARD (KANBAN) VIEW ---------- */}
        {activeView.type === 'board' && (
          <BaseBoardView
            base={base}
            allBases={allBases}
            allNotes={allNotes}
            baseNotes={baseNotes}
            view={activeView}
            records={visibleRecords}
            visibleProps={visibleProps}
            readOnly={readOnly}
            canRenameRecord={canRenameRecord}
            editingRecordId={editingRecordId}
            onEditingRecordChange={setEditingRecordId}
            onOpenRecord={openRecord}
            onOpenRecordFull={openRecordFullPage}
            onOpenRecordSidePeek={openRecordSidePeek}
            onRenameRecord={canRenameRecord ? effectiveRenameNote : undefined}
            onUpdateNoteFrontmatter={onUpdateNoteFrontmatter}
            onCreateRecord={(overrides, customTitle) =>
              handleQuickAdd(overrides, customTitle)
            }
            onAddOption={handleAddOptionToProperty}
            onUpdateBase={(nextBase) => onUpdateBaseConfig(nextBase)}
            onChangeView={patchActiveView}
          />
        )}

        {/* ---------- 3. GALLERY VIEW ---------- */}
        {activeView.type === 'gallery' && (
          <BaseGalleryView
            base={base}
            allBases={allBases}
            allNotes={allNotes}
            records={visibleRecords}
            visibleProps={visibleProps}
            readOnly={readOnly}
            canRenameRecord={canRenameRecord}
            editingRecordId={editingRecordId}
            onEditingRecordChange={setEditingRecordId}
            onOpenRecord={openRecord}
            onOpenRecordFull={openRecordFullPage}
            onOpenRecordSidePeek={openRecordSidePeek}
            onRenameRecord={canRenameRecord ? effectiveRenameNote : undefined}
            onUpdateNoteFrontmatter={onUpdateNoteFrontmatter}
            onCreateRecord={(overrides, customTitle) =>
              handleQuickAdd(overrides, customTitle)
            }
            onAddOption={handleAddOptionToProperty}
            onUpdateBase={(nextBase) => onUpdateBaseConfig(nextBase)}
          />
        )}

        {/* ---------- 4. LIST VIEW ---------- */}
        {activeView.type === 'list' && (
          <BaseListView
            base={base}
            allBases={allBases}
            allNotes={allNotes}
            baseNotes={baseNotes}
            searchQuery={search}
            view={activeView}
            records={visibleRecords}
            visibleProps={visibleProps}
            readOnly={readOnly}
            onOpenRecord={openRecord}
            onOpenRecordFull={openRecordFullPage}
            onOpenRecordSidePeek={openRecordSidePeek}
            onRenameRecord={canRenameRecord ? effectiveRenameNote : undefined}
            editingRecordId={editingRecordId}
            onEditingRecordChange={setEditingRecordId}
            onUpdateNoteFrontmatter={onUpdateNoteFrontmatter}
            onCreateRecord={(overrides, customTitle) =>
              handleQuickAdd(overrides, customTitle)
            }
            onAddOption={handleAddOptionToProperty}
            onUpdateBase={(nextBase) => onUpdateBaseConfig(nextBase)}
            onChangeView={patchActiveView}
          />
        )}

        {/* ---------- 5. CALENDAR VIEW ---------- */}
        {activeView.type === 'calendar' && (
          <BaseCalendarView
            base={base}
            view={activeView}
            allNotes={allNotes}
            records={visibleRecords}
            visibleProps={visibleProps}
            calYear={calYear}
            calMonth={calMonth}
            onChangeMonth={(y, m) => {
              setCalYear(y);
              setCalMonth(m);
            }}
            readOnly={readOnly}
            canRenameRecord={canRenameRecord}
            editingRecordId={editingRecordId}
            onEditingRecordChange={setEditingRecordId}
            onOpenRecord={openRecord}
            onOpenRecordFull={openRecordFullPage}
            onOpenRecordSidePeek={openRecordSidePeek}
            onRenameRecord={canRenameRecord ? effectiveRenameNote : undefined}
            onUpdateNoteFrontmatter={onUpdateNoteFrontmatter}
            onCreateRecord={(overrides, customTitle) =>
              handleQuickAdd(overrides, customTitle)
            }
            onAddOption={handleAddOptionToProperty}
            onChangeView={patchActiveView}
            onUpdateBaseConfig={onUpdateBaseConfig}
          />
        )}
      </div>
    </div>
  );
};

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
  applyBaseFiltersAndSorts,
  buildBaseHierarchy,
  buildNewRecordFromFilters,
  computeSubItemProgress,
  getBaseSourceFolder,
  noteMatchesBase,
  resolveSubItemConfig,
  toStringList,
} from '@shared/baseEngine';
import {
  BADGE_STYLES,
  BasePropertyCell,
  getOptionColors,
} from './BasePropertyCell';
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
import { BaseInlineTitleEditor } from './BaseInlineTitleEditor';
import {
  BaseRecordContextMenu,
  type BaseRecordContextMenuTarget,
} from './BaseRecordContextMenu';
import { AppIcon } from '@/components/common/AppIcon';
import { IconPickerPopover } from '@/components/common/IconPickerPopover';
import { InlineLinkedText } from '@/components/common/InlineLinkedText';
import { InkLayer } from '@/components/common/InkLayer';
import { CoverPickerPopover } from '@/components/editor/CoverPickerPopover';
import {
  findMetCoverByUrl,
  getFallbackCoverUrl,
  MET_MUSEUM_TOP_100,
  resolveHdCoverUrl,
} from '@/components/editor/metMuseumCovers';
import { stripInlineLinksToPlainText } from '@shared/frontmatter';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import {
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  GripVertical,
  Image as ImageIcon,
  ListTree,
  MoveVertical,
  Pencil,
  Plus,
  Search,
  Shuffle,
  Smile,
} from 'lucide-react';

interface BaseViewProps {
  base: BaseConfig;
  allBases: BaseConfig[];
  allNotes: NoteSummary[];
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

const TR_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const TR_WEEKDAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const EN_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const UNASSIGNED_COL_KEY = '__unassigned__';

export const BaseView: React.FC<BaseViewProps> = ({
  base,
  allBases,
  allNotes,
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
    onOpenNote: workspaceOpenNote,
    onRenameNote: workspaceRenameNote,
    readOnly: workspaceReadOnly = false,
  } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const months = isEn ? EN_MONTHS : TR_MONTHS;
  const weekdays = isEn ? EN_WEEKDAYS : TR_WEEKDAYS;
  const unassignedLabel = isEn ? 'Unassigned' : 'Atanmamış';
  const readOnly = readOnlyOverride ?? workspaceReadOnly;
  const effectiveRenameNote = onRenameNote || workspaceRenameNote;
  const canRenameRecord =
    !readOnly && base.systemKind !== 'members' && Boolean(effectiveRenameNote);
  const contentScrollerRef = useRef<HTMLDivElement | null>(null);
  const [activeViewId, setActiveViewId] = useState<string>(
    base.activeViewId || base.views[0]?.id || 'view-table'
  );
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [recordMenuTarget, setRecordMenuTarget] =
    useState<BaseRecordContextMenuTarget | null>(null);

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
  const [search, setSearch] = useState('');
  const [nameDraft, setNameDraft] = useState(base.name);
  const [descDraft, setDescDraft] = useState(base.description || '');
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [showCoverPicker, setShowCoverPicker] = useState(false);
  const [repositioningCover, setRepositioningCover] = useState(false);
  const [coverPosDraft, setCoverPosDraft] = useState<number>(50);
  const [coverHeightDraft, setCoverHeightDraft] = useState<number | null>(null);
  const iconPickerRef = useRef<HTMLDivElement | null>(null);
  const coverPickerRef = useRef<HTMLDivElement | null>(null);
  const baseTitleRef = useRef<HTMLTextAreaElement | null>(null);
  const closeIconPicker = useCallback(() => setIconPickerOpen(false), []);
  const closeCoverPicker = useCallback(() => setShowCoverPicker(false), []);
  useDismissable(iconPickerOpen, closeIconPicker, iconPickerRef);
  useDismissable(showCoverPicker, closeCoverPicker, coverPickerRef);

  useEffect(() => {
    setRepositioningCover(false);
    setCoverHeightDraft(null);
    setShowCoverPicker(false);
    setEditingRecordId(null);
    setRecordMenuTarget(null);
    setCoverPosDraft(
      typeof base.coverPosition === 'number'
        ? Math.min(100, Math.max(0, base.coverPosition))
        : 50
    );
  }, [base.id]);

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

  // Kanban drag & card sub-item expand state
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [expandedBoardCards, setExpandedBoardCards] = useState<Record<string, boolean>>({});

  // Calendar month state
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());
  const [filterBarHidden, setFilterBarHidden] = useState(false);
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

  // Sub-item hierarchy summary for Board card badges & expandable subtask lists
  const activeSubConfig = useMemo(
    () => resolveSubItemConfig(base, activeView, allBases),
    [base, activeView, allBases]
  );

  const boardHierarchy = useMemo(
    () => buildBaseHierarchy(baseNotes, baseNotes, activeSubConfig),
    [baseNotes, activeSubConfig]
  );

  const noteByIdMap = useMemo(() => {
    const m = new Map<string, NoteSummary>();
    for (const n of baseNotes) m.set(n.id, n);
    return m;
  }, [baseNotes]);

  // Grouping logic for Board View
  const groupableProps = useMemo(
    () =>
      base.properties.filter((p) =>
        ['status', 'select', 'priority', 'person', 'relation', 'multi_select'].includes(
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

  const boardColumns = useMemo(() => {
    if (!activeGroupProp) return [];
    const seen = new Map<string, { value: string; color: string }>();

    for (const opt of activeGroupProp.options || []) {
      seen.set(opt.value, opt);
    }

    for (const rec of visibleRecords) {
      const raw = rec.frontmatter[activeGroupProp.key];
      const vals = Array.isArray(raw)
        ? toStringList(raw)
        : raw
          ? [String(raw)]
          : [UNASSIGNED_COL_KEY];
      for (const v of vals) {
        if (!seen.has(v)) {
          seen.set(v, { value: v, color: v === UNASSIGNED_COL_KEY ? 'slate' : 'terracotta' });
        }
      }
    }

    if (seen.size === 0) {
      seen.set(UNASSIGNED_COL_KEY, { value: UNASSIGNED_COL_KEY, color: 'slate' });
    }
    return Array.from(seen.values());
  }, [activeGroupProp, visibleRecords]);

  // Calendar grid computation
  const dateProps = useMemo(
    () => base.properties.filter((p) => p.type === 'date' || p.type === 'created_time'),
    [base.properties]
  );
  const activeDateKey =
    activeView.dateProperty || dateProps[0]?.key || 'dueDate';

  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(calYear, calMonth, 1);
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
    const cells: { dateStr: string; dayNum: number; inCurrentMonth: boolean }[] = [];

    const prevMonthDays = new Date(calYear, calMonth, 0).getDate();
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(calYear, calMonth - 1, prevMonthDays - i);
      cells.push({
        dateStr: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
        dayNum: d.getDate(),
        inCurrentMonth: false,
      });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({
        dateStr: `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        dayNum: day,
        inCurrentMonth: true,
      });
    }
    const totalNeeded = cells.length <= 35 ? 35 : 42;
    let nextDay = 1;
    while (cells.length < totalNeeded) {
      const d = new Date(calYear, calMonth + 1, nextDay);
      cells.push({
        dateStr: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
        dayNum: d.getDate(),
        inCurrentMonth: false,
      });
      nextDay += 1;
    }
    return cells;
  }, [calYear, calMonth]);

  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--vsc-editor-bg)] notion-font-sans">
      {/* Full-bleed Notion-style Base Cover Hero (Gradients, The Met Top 100, Upload, URL, Reposition, Resize) */}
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
                      <button
                        type="button"
                        onClick={() => {
                          const pool = MET_MUSEUM_TOP_100.filter((a) => a.imageUrl !== coverVal);
                          const nextArt = pool[Math.floor(Math.random() * pool.length)];
                          if (nextArt) {
                            void onUpdateBaseConfig({
                              ...base,
                              cover: nextArt.imageUrl,
                              coverPosition: 50,
                            });
                          }
                        }}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] text-[11px] cursor-pointer transition"
                        title={
                          isEn
                            ? 'Random cover from The Met Top 100'
                            : 'The Met Top 100 koleksiyonundan rastgele kapak'
                        }
                      >
                        <Shuffle size={10.5} />
                        <span>{isEn ? 'Random' : 'Rastgele'}</span>
                      </button>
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

      {/* Notion-style Base Header */}
      <div
        className={`group/header relative px-8 pb-0 border-b border-[var(--vsc-border)] shrink-0 ${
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
                className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md hover:bg-[var(--notion-hover)] hover:text-[var(--text-primary)] cursor-pointer transition outline-none"
              >
                <Smile size={12} />
                <span>{isEn ? 'Change icon' : 'İkonu değiştir'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCoverPicker((v) => !v);
                  setIconPickerOpen(false);
                }}
                className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md hover:bg-[var(--notion-hover)] hover:text-[var(--text-primary)] cursor-pointer transition outline-none"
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
                <div className="relative z-10 -mt-[44px]">
                  <div ref={iconPickerRef} className="relative inline-block">
                    <button
                      type="button"
                      onClick={() => {
                        setIconPickerOpen((v) => !v);
                        setShowCoverPicker(false);
                      }}
                      style={{ width: heroBoxSize, height: heroBoxSize }}
                      className="rounded-xl bg-transparent hover:bg-[var(--notion-hover)]/45 transition cursor-pointer select-none outline-none inline-flex items-center justify-center text-[var(--text-primary)] overflow-hidden"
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
                    {iconPickerOpen && (
                      <div className="absolute left-0 top-full mt-1 z-50">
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
                      </div>
                    )}
                  </div>
                  <div className="mt-1.5 mb-1">{hoverControls}</div>
                </div>
              ) : (
                <div className="mb-1.5">{hoverControls}</div>
              )}

              {/* Cover Picker Popover */}
              {showCoverPicker && !readOnly && (
                <div ref={coverPickerRef} className="absolute left-8 top-14 z-50">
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
              )}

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
                        className="mt-0.5 p-1 -m-1 rounded-xl hover:bg-[var(--notion-hover)] text-[var(--text-primary)] transition cursor-pointer outline-none flex items-center justify-center"
                        title={isEn ? 'Change base icon' : 'Base ikonunu değiştir'}
                      >
                        <AppIcon icon={base.icon} fallback="database" size={34} strokeWidth={1.6} />
                      </button>
                      {iconPickerOpen && (
                        <div className="absolute left-0 top-12 z-50">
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
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start gap-2">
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
                        className="block flex-1 min-w-0 bg-transparent border-none outline-none resize-none overflow-hidden whitespace-pre-wrap break-words text-[36px] font-bold tracking-[-0.03em] leading-[1.18] pt-[0.04em] pb-[0.12em] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                      />
                      <span className="mt-2.5 text-[10px] font-mono-code uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-semibold shrink-0">
                        Base
                      </span>
                    </div>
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
                      className="w-full max-w-3xl bg-transparent border-none outline-none text-xs text-[var(--text-muted)] focus:text-[var(--text-secondary)] placeholder:text-[var(--text-muted)]/50 mt-1 transition-colors"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleQuickAdd()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold transition cursor-pointer"
                >
                  <Plus size={14} />
                  {isEn ? 'New Note' : 'Yeni Not'}
                </button>
              </div>
            </>
          );
        })()}

        {/* Saved Views Tabs + Database Toolbar */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <BaseViewsBar
            base={base}
            activeViewId={activeView.id}
            variant="full"
            onSelectView={handleSelectView}
            onUpdateBase={(nextBase) => {
              if (nextBase.activeViewId) setActiveViewId(nextBase.activeViewId);
              onUpdateBaseConfig(nextBase);
            }}
          />

          {/* Right Toolbar: Filter | Sort | Group | Properties | Search + Collapse (> / <) */}
          <div className="flex items-center gap-1 pb-1.5 relative">
            {!toolsCollapsed && (
              <>
                <FilterSortTriggers
                  base={base}
                  view={activeView}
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

                {/* Group By selector for Table & List view (collapsible groups) */}
                {(activeView.type === 'table' || activeView.type === 'list') &&
                  groupableProps.length > 0 && (
                  <select
                    value={activeView.tableGroupBy || ''}
                    onChange={(e) =>
                      patchActiveView({ tableGroupBy: e.target.value || undefined })
                    }
                    title={isEn ? 'Group table rows' : 'Tablo satırlarını grupla'}
                    className={`rounded-md px-2 py-1 text-xs outline-none cursor-pointer transition max-w-[120px] ${
                      activeView.tableGroupBy
                        ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
                        : 'bg-transparent hover:bg-[var(--notion-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <option value="">{isEn ? 'Group' : 'Grupla'}</option>
                    {groupableProps.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                )}

                {/* Group By selector for Board view */}
                {activeView.type === 'board' && groupableProps.length > 0 && (
                  <select
                    value={activeGroupProp?.key || ''}
                    onChange={(e) => patchActiveView({ groupBy: e.target.value })}
                    title={isEn ? 'Group by property' : 'Gruplama özelliği'}
                    className="bg-transparent hover:bg-[var(--notion-hover)] rounded px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] outline-none cursor-pointer max-w-[120px]"
                  >
                    {groupableProps.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                )}

                {/* Sub-items hierarchy configuration for Table, List & Board views */}
                {(activeView.type === 'table' ||
                  activeView.type === 'list' ||
                  activeView.type === 'board') && (
                  <BaseSubItemsTrigger
                    base={base}
                    allBases={allBases}
                    view={activeView}
                    onUpdateBase={(nextBase) => onUpdateBaseConfig(nextBase)}
                    onChangeView={patchActiveView}
                  />
                )}

                {/* Properties Visibility, Drag Reorder & Schema Popover */}
                <BasePropertiesTrigger
                  base={base}
                  allBases={allBases}
                  view={activeView}
                  onUpdateBase={(nextBase) => onUpdateBaseConfig(nextBase)}
                  onChangeView={patchActiveView}
                />

                {/* Quick Search */}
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
                    className="pl-6 pr-2 py-1 rounded bg-transparent hover:bg-[var(--notion-hover)] focus:bg-[var(--vsc-sidebar-bg)] border border-transparent focus:border-[var(--vsc-border-strong)] text-xs text-[var(--text-primary)] outline-none w-28 focus:w-44 transition-all"
                  />
                </div>
              </>
            )}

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
              className="relative p-1 rounded-md hover:bg-[var(--notion-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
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
          </div>
        </div>

        {/* Notion-Style Inline Filter & Sort Pill Bar */}
        <FilterSortPillBar
          base={base}
          view={activeView}
          visible={!filterBarHidden}
          openRequest={filterBarRequest}
          onChangeView={patchActiveView}
          onHideBar={() => setFilterBarHidden(false)}
        />
      </div>

      {/* ================= ACTIVE BASE VIEW CONTENT ================= */}
      <div
        ref={contentScrollerRef}
        className="flex-1 overflow-auto px-8 py-6 relative"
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
            onFilterActivated={(ruleId) => {
              setFilterBarHidden(false);
              setFilterBarRequest({ type: 'rule', ruleId, nonce: Date.now() });
            }}
            onOpenRecord={(id, e) => onOpenNote(id, e)}
            onOpenRecordFull={openRecordFullPage}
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

        {/* ---------- 2. BOARD (KANBAN) VIEW ---------- */}
        {activeView.type === 'board' && !activeGroupProp && (
          <div className="py-12 px-6 text-center rounded-md border border-dashed border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)]/40 space-y-3">
            <p className="text-xs text-[var(--text-muted)]">
              {isEn
                ? 'Add a Status, Select, Priority, Person, or Relation property to group cards on a board.'
                : 'Kartları panoda gruplamak için önce bir Durum, Seçim, Öncelik, Kişi veya İlişki özelliği ekleyin.'}
            </p>
            {!readOnly && (
              <button
                type="button"
                onClick={() => {
                  const statusProp = {
                    key: 'status',
                    label: isEn ? 'Status' : 'Durum',
                    type: 'status' as const,
                    options: isEn
                      ? [
                          { value: 'Not started', color: 'slate', group: 'not_started' as const },
                          { value: 'In progress', color: 'blue', group: 'in_progress' as const },
                          { value: 'Finished', color: 'sage', group: 'finished' as const },
                        ]
                      : [
                          { value: 'Başlamadı', color: 'slate', group: 'not_started' as const },
                          { value: 'Devam Ediyor', color: 'blue', group: 'in_progress' as const },
                          { value: 'Tamamlandı', color: 'sage', group: 'finished' as const },
                        ],
                  };
                  onUpdateBaseConfig({
                    ...base,
                    groupBy: 'status',
                    properties: [...base.properties, statusProp],
                    views: base.views.map((v) =>
                      v.id === activeView.id ? { ...v, groupBy: 'status' } : v
                    ),
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition"
              >
                <Plus size={12} />
                <span>{isEn ? 'Add Status property' : 'Durum özelliği ekle'}</span>
              </button>
            )}
          </div>
        )}
        {activeView.type === 'board' && activeGroupProp && (
          <div className="flex gap-4 items-start overflow-x-auto pb-4 min-h-full">
            {boardColumns.map((col) => {
              const isUnassigned = col.value === UNASSIGNED_COL_KEY;
              const colCards = visibleRecords.filter((r) => {
                const raw = r.frontmatter[activeGroupProp.key];
                if (Array.isArray(raw)) {
                  const list = toStringList(raw);
                  return list.length === 0
                    ? isUnassigned
                    : list.includes(col.value);
                }
                const val = raw ? String(raw) : UNASSIGNED_COL_KEY;
                return val === col.value;
              });
              const colColors = getOptionColors(activeGroupProp.options, col.value);
              const isDropTarget = dragOverCol === col.value;

              return (
                <div
                  key={col.value}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverCol(col.value);
                  }}
                  onDragLeave={() => {
                    if (dragOverCol === col.value) setDragOverCol(null);
                  }}
                  onDrop={async (e) => {
                    e.preventDefault();
                    setDragOverCol(null);
                    const noteId = e.dataTransfer.getData('text/plain') || draggedNoteId;
                    setDraggedNoteId(null);
                    if (!noteId) return;
                    const patchValue =
                      isUnassigned
                        ? null
                        : activeGroupProp.type === 'multi_select'
                          ? [col.value]
                          : col.value;
                    await onUpdateNoteFrontmatter(noteId, {
                      [activeGroupProp.key]: patchValue,
                      ...(activeGroupProp.type === 'status'
                        ? {
                            done:
                              col.value === 'Tamamlandı' ||
                              col.value === 'Finished' ||
                              col.value === 'Done',
                          }
                        : {}),
                    });
                  }}
                  className={`w-[276px] shrink-0 rounded-md p-2.5 transition border ${
                    isDropTarget
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55'
                  }`}
                >
                  <div className="flex items-center justify-between px-1 mb-2.5">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[var(--text-primary)] text-xs font-medium">
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: colColors.dot }}
                      />
                      {isUnassigned ? unassignedLabel : col.value}
                    </span>
                    <span className="text-xs font-mono-code text-[var(--text-muted)]">
                      {colCards.length}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {colCards.map((card) => {
                      const cardChildren = activeSubConfig.enabled
                        ? boardHierarchy.childrenByParent.get(card.id) || []
                        : [];
                      const cardParentId = activeSubConfig.enabled
                        ? boardHierarchy.parentByChildId.get(card.id)
                        : undefined;
                      const cardParent = cardParentId
                        ? noteByIdMap.get(cardParentId)
                        : undefined;
                      const cardProgress =
                        cardChildren.length > 0
                          ? computeSubItemProgress(cardChildren, base)
                          : null;
                      const isCardSubExpanded = Boolean(expandedBoardCards[card.id]);
                      const isEditingCard = canRenameRecord && editingRecordId === card.id;

                      return (
                      <div
                        key={card.id}
                        draggable={!isEditingCard}
                        onDragStart={(e) => {
                          if (isEditingCard) return;
                          setDraggedNoteId(card.id);
                          e.dataTransfer.setData('text/plain', card.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDraggedNoteId(null);
                          setDragOverCol(null);
                        }}
                        onClick={() => {
                          if (isEditingCard) return;
                          onOpenNote(card.id);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setRecordMenuTarget({
                            record: card,
                            x: e.clientX,
                            y: e.clientY,
                          });
                        }}
                        className={`rounded-lg border bg-[var(--vsc-elevated)] p-3 hover:border-[var(--accent)] transition cursor-pointer group ${
                          recordMenuTarget?.record.id === card.id
                            ? 'border-[var(--accent)]'
                            : 'border-[var(--vsc-border)]'
                        }`}
                        style={{ boxShadow: 'var(--shadow-sm)' }}
                      >
                        {cardParent && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenNote(cardParent.id);
                            }}
                            className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)] hover:text-[var(--accent)] mb-1 max-w-full cursor-pointer outline-none"
                            title={stripInlineLinksToPlainText(cardParent.title)}
                          >
                            <CornerDownRight size={10} className="shrink-0" />
                            <span className="truncate">
                              {stripInlineLinksToPlainText(cardParent.title)}
                            </span>
                          </button>
                        )}
                        <div className="flex items-start gap-2 mb-2">
                          <AppIcon
                            icon={card.icon}
                            fallback="file-text"
                            size={14}
                            className="text-[var(--text-muted)] mt-0.5 shrink-0"
                          />
                          {isEditingCard ? (
                            <div className="flex-1 min-w-0">
                              <BaseInlineTitleEditor
                                initialTitle={card.title}
                                placeholder={isEn ? 'Page title...' : 'Sayfa başlığı...'}
                                className="w-full min-w-0 px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--accent)] text-[13px] font-semibold text-[var(--text-primary)] outline-none"
                                onCommit={async (nextTitle) => {
                                  setEditingRecordId(null);
                                  await effectiveRenameNote?.(card.id, nextTitle);
                                }}
                                onCancel={() => setEditingRecordId(null)}
                              />
                            </div>
                          ) : (
                            <>
                              <div className="flex-1 min-w-0 text-[13.5px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] leading-snug">
                                <InlineLinkedText text={card.title} iconSize={13} />
                              </div>
                              {canRenameRecord && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingRecordId(card.id);
                                  }}
                                  className="opacity-0 group-hover:opacity-100 p-1 -m-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition shrink-0"
                                  title={isEn ? 'Rename' : 'Adını düzenle'}
                                >
                                  <Pencil size={11} />
                                </button>
                              )}
                            </>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {visibleProps
                            .filter((p) => p.key !== activeGroupProp.key)
                            .slice(0, 4)
                            .map((prop) => (
                              <BasePropertyCell
                                key={prop.key}
                                note={card}
                                prop={prop}
                                allNotes={allNotes}
                                compact
                                onUpdate={(patch) =>
                                  onUpdateNoteFrontmatter(card.id, patch)
                                }
                              />
                            ))}
                        </div>

                        {cardChildren.length > 0 && cardProgress && (
                          <div
                            className="mt-2 pt-2 border-t border-[var(--vsc-border)]/60"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedBoardCards((prev) => ({
                                  ...prev,
                                  [card.id]: !prev[card.id],
                                }))
                              }
                              className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                            >
                              <ChevronRight
                                size={11}
                                className="transition-transform"
                                style={{
                                  transform: isCardSubExpanded
                                    ? 'rotate(90deg)'
                                    : 'rotate(0deg)',
                                }}
                              />
                              <ListTree size={11} />
                              <span className="font-mono-code">
                                {cardProgress.hasCompletionProp
                                  ? `${cardProgress.done}/${cardProgress.total}`
                                  : cardChildren.length}
                              </span>
                              <span>
                                {isEn
                                  ? cardChildren.length === 1
                                    ? 'sub-item'
                                    : 'sub-items'
                                  : 'alt öğe'}
                              </span>
                            </button>

                            {isCardSubExpanded && (
                              <div className="mt-1.5 space-y-1 pl-1">
                                {cardChildren.map((sub) => {
                                  const statusProp = base.properties.find(
                                    (p) => p.type === 'status'
                                  );
                                  const subStatus = statusProp
                                    ? String(sub.frontmatter[statusProp.key] || '')
                                    : '';
                                  return (
                                    <button
                                      key={sub.id}
                                      type="button"
                                      onClick={() => onOpenNote(sub.id)}
                                      className="w-full flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-[var(--notion-hover)] text-left text-[11.5px] text-[var(--text-primary)] cursor-pointer outline-none"
                                    >
                                      <span className="flex items-center gap-1.5 min-w-0">
                                        <AppIcon
                                          icon={sub.icon}
                                          fallback="file-text"
                                          size={11}
                                          className="text-[var(--text-muted)]"
                                        />
                                        <span className="truncate">
                                          <InlineLinkedText text={sub.title} iconSize={11} />
                                        </span>
                                      </span>
                                      {subStatus && statusProp && (
                                        <span
                                          className="w-2 h-2 rounded-full shrink-0"
                                          style={{
                                            backgroundColor: getOptionColors(
                                              statusProp.options,
                                              subStatus
                                            ).dot,
                                          }}
                                          title={subStatus}
                                        />
                                      )}
                                    </button>
                                  );
                                })}
                                {activeSubConfig.parentKey && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const parentProp = base.properties.find(
                                        (p) => p.key === activeSubConfig.parentKey
                                      );
                                      void handleQuickAdd({
                                        [activeSubConfig.parentKey!]:
                                          parentProp?.multiRelation
                                            ? [card.name]
                                            : card.name,
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                                  >
                                    <Plus size={10} />
                                    <span>{isEn ? 'New sub-item' : 'Yeni alt öğe'}</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      handleQuickAdd({
                        [activeGroupProp.key]:
                          isUnassigned
                            ? null
                            : activeGroupProp.type === 'multi_select'
                              ? [col.value]
                              : col.value,
                      })
                    }
                    className="mt-2 w-full py-1.5 px-2 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)] transition cursor-pointer flex items-center gap-1"
                  >
                    <Plus size={13} /> {isEn ? 'New' : 'Yeni'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* ---------- 3. GALLERY VIEW ---------- */}
        {activeView.type === 'gallery' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {visibleRecords.map((card) => {
              const coverVal = String(card.cover || card.frontmatter.cover || '').trim();
              const isImgCover =
                Boolean(coverVal) &&
                (coverVal.includes('/') ||
                  coverVal.startsWith('http') ||
                  coverVal.startsWith('data:'));
              const coverPos =
                typeof card.frontmatter.coverPosition === 'number'
                  ? Math.min(100, Math.max(0, card.frontmatter.coverPosition))
                  : 50;

              const isEditingCard = canRenameRecord && editingRecordId === card.id;

              return (
              <div
                key={card.id}
                onClick={() => {
                  if (isEditingCard) return;
                  onOpenNote(card.id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setRecordMenuTarget({
                    record: card,
                    x: e.clientX,
                    y: e.clientY,
                  });
                }}
                className={`rounded-md border bg-[var(--vsc-elevated)] overflow-hidden hover:border-[var(--accent)] transition cursor-pointer group flex flex-col ${
                  recordMenuTarget?.record.id === card.id
                    ? 'border-[var(--accent)]'
                    : 'border-[var(--vsc-border)]'
                }`}
                style={{ boxShadow: 'var(--shadow-sm)' }}
              >
                {/* Cover Preview Strip (16:9) */}
                <div
                  className={`aspect-video w-full relative overflow-hidden flex items-center justify-center ${
                    coverVal && !isImgCover
                      ? `cover-${coverVal}`
                      : 'bg-[var(--vsc-sidebar-bg)]'
                  }`}
                >
                  {isImgCover ? (
                    <img
                      src={resolveAssetUrl(coverVal)}
                      alt={stripInlineLinksToPlainText(card.title)}
                      draggable={false}
                      style={{ objectPosition: `center ${coverPos}%` }}
                      className="w-full h-full object-cover"
                    />
                  ) : !coverVal ? (
                    <AppIcon
                      icon={card.icon}
                      fallback="file-text"
                      size={32}
                      strokeWidth={1.5}
                      className="text-[var(--text-muted)] opacity-75"
                    />
                  ) : null}
                </div>

                <div className="p-3.5 flex-1 flex flex-col">
                  <div className="flex items-center gap-1.5 mb-2">
                    <AppIcon
                      icon={card.icon}
                      fallback="file-text"
                      size={14}
                      className="text-[var(--text-muted)] shrink-0"
                    />
                    {isEditingCard ? (
                      <div className="flex-1 min-w-0">
                        <BaseInlineTitleEditor
                          initialTitle={card.title}
                          placeholder={isEn ? 'Page title...' : 'Sayfa başlığı...'}
                          className="w-full min-w-0 px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--accent)] text-sm font-semibold text-[var(--text-primary)] outline-none"
                          onCommit={async (nextTitle) => {
                            setEditingRecordId(null);
                            await effectiveRenameNote?.(card.id, nextTitle);
                          }}
                          onCancel={() => setEditingRecordId(null)}
                        />
                      </div>
                    ) : (
                      <>
                        <div className="flex-1 min-w-0 text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] truncate">
                          <InlineLinkedText text={card.title} iconSize={13} />
                        </div>
                        {canRenameRecord && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingRecordId(card.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 p-1 -m-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition shrink-0"
                            title={isEn ? 'Rename' : 'Adını düzenle'}
                          >
                            <Pencil size={11} />
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  <div className="space-y-1.5 mt-auto">
                    {visibleProps.slice(0, 4).map((prop) => {
                      const cell = (
                        <BasePropertyCell
                          note={card}
                          prop={prop}
                          allNotes={allNotes}
                          compact
                          onUpdate={(patch) =>
                            onUpdateNoteFrontmatter(card.id, patch)
                          }
                        />
                      );
                      return (
                        <div key={prop.key} className="flex items-center gap-2">
                          {cell}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
              );
            })}

            <button
              type="button"
              onClick={() => handleQuickAdd()}
              className="min-h-[190px] rounded-md border border-dashed border-[var(--vsc-border-strong)] hover:border-[var(--accent)] hover:bg-[var(--notion-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex flex-col items-center justify-center gap-1.5 text-xs transition cursor-pointer"
            >
              <Plus size={18} />
              {isEn ? 'New Card' : 'Yeni Kart'}
            </button>
          </div>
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
            onOpenRecord={(id, e) => onOpenNote(id, e)}
            onOpenRecordFull={openRecordFullPage}
            onRenameRecord={canRenameRecord ? effectiveRenameNote : undefined}
            editingRecordId={editingRecordId}
            onEditingRecordChange={setEditingRecordId}
            onUpdateNoteFrontmatter={onUpdateNoteFrontmatter}
            onCreateRecord={(overrides, customTitle) =>
              handleQuickAdd(overrides, customTitle)
            }
            onAddOption={handleAddOptionToProperty}
            onUpdateBase={(nextBase) => onUpdateBaseConfig(nextBase)}
          />
        )}

        {/* ---------- 5. CALENDAR VIEW ---------- */}
        {activeView.type === 'calendar' && (
          <div className="rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60">
              <div className="flex items-center gap-3">
                <h3 className="text-lg font-bold text-[var(--text-primary)]">
                  {months[calMonth]} {calYear}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    const t = new Date();
                    setCalYear(t.getFullYear());
                    setCalMonth(t.getMonth());
                  }}
                  className="text-xs px-2 py-0.5 rounded border border-[var(--vsc-border)] hover:border-[var(--accent)] text-[var(--text-secondary)] cursor-pointer"
                >
                  {isEn ? 'Today' : 'Bugün'}
                </button>
                {dateProps.length > 1 && (
                  <select
                    value={activeDateKey}
                    onChange={(e) =>
                      patchActiveView({ dateProperty: e.target.value })
                    }
                    className="bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded px-2 py-0.5 text-xs text-[var(--text-secondary)] outline-none"
                  >
                    {dateProps.map((dp) => (
                      <option key={dp.key} value={dp.key}>
                        {isEn ? `Date: ${dp.label}` : `Tarih: ${dp.label}`}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 0) {
                      setCalMonth(11);
                      setCalYear((y) => y - 1);
                    } else setCalMonth((m) => m - 1);
                  }}
                  className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 11) {
                      setCalMonth(0);
                      setCalYear((y) => y + 1);
                    } else setCalMonth((m) => m + 1);
                  }}
                  className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] cursor-pointer"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/35">
              {weekdays.map((day) => (
                <div
                  key={day}
                  className="py-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] text-center"
                >
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7">
              {calendarDays.map((cell) => {
                const dayItems = visibleRecords.filter(
                  (r) => String(r.frontmatter[activeDateKey] || '') === cell.dateStr
                );
                const isToday = cell.dateStr === todayStr;

                return (
                  <div
                    key={cell.dateStr}
                    className={`min-h-[108px] p-2 border-b border-r border-[var(--vsc-border)]/70 flex flex-col group ${
                      cell.inCurrentMonth
                        ? 'bg-[var(--vsc-elevated)]'
                        : 'bg-[var(--vsc-sidebar-bg)]/40 opacity-55'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span
                        className={`text-xs font-medium w-6 h-6 rounded-full flex items-center justify-center ${
                          isToday
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-bold'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickAdd({ [activeDateKey]: cell.dateStr })
                        }
                        className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
                      >
                        <Plus size={12} />
                      </button>
                    </div>

                    <div className="space-y-1 flex-1">
                      {dayItems.map((item) => {
                        const c = BADGE_STYLES.terracotta;
                        if (canRenameRecord && editingRecordId === item.id) {
                          return (
                            <div key={item.id} className="w-full">
                              <BaseInlineTitleEditor
                                initialTitle={item.title}
                                placeholder={isEn ? 'Page title...' : 'Sayfa başlığı...'}
                                className="w-full min-w-0 px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--accent)] text-[11px] font-medium text-[var(--text-primary)] outline-none"
                                onCommit={async (nextTitle) => {
                                  setEditingRecordId(null);
                                  await effectiveRenameNote?.(item.id, nextTitle);
                                }}
                                onCancel={() => setEditingRecordId(null)}
                              />
                            </div>
                          );
                        }
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onOpenNote(item.id)}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setRecordMenuTarget({
                                record: item,
                                x: e.clientX,
                                y: e.clientY,
                              });
                            }}
                            style={{ backgroundColor: c.bg, color: c.fg }}
                            className="w-full text-left px-1.5 py-0.5 rounded text-[11px] font-medium truncate hover:brightness-95 transition cursor-pointer flex items-center gap-1"
                          >
                            <AppIcon
                              icon={item.icon}
                              fallback="file-text"
                              size={11}
                              className="opacity-75"
                            />
                            <span className="truncate">
                              {stripInlineLinksToPlainText(item.title)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
      <BaseRecordContextMenu
        target={recordMenuTarget}
        isMembersBase={base.systemKind === 'members'}
        readOnly={readOnly}
        onClose={() => setRecordMenuTarget(null)}
        onOpenSidePeek={(id) => onOpenNote(id)}
        onOpenFullPage={openRecordFullPage}
        onRename={canRenameRecord ? (id) => setEditingRecordId(id) : undefined}
      />
    </div>
  );
};

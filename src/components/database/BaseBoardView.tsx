import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconPickerPopover } from '@/components/common/IconPickerPopover';
import type {
  BaseConfig,
  BaseOption,
  BasePropertyDef,
  BaseViewConfig,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import {
  buildBaseHierarchy,
  computeOptionRenameNotePatches,
  computeSubItemProgress,
  getNoteRelationRef,
  isStatusOptionFinished,
  noteMatchesBase,
  renameOptionInBaseConfig,
  resolveSubItemConfig,
  toStringList,
} from '@shared/baseEngine';
import { stripInlineLinksToPlainText } from '@shared/frontmatter';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import { AppIcon } from '@/components/common/AppIcon';
import { InlineLinkedText } from '@/components/common/InlineLinkedText';
import { BaseInlineTitleEditor } from './BaseInlineTitleEditor';
import { BasePropertyCell, getOptionColors } from './BasePropertyCell';
import {
  BaseRecordContextMenu,
  type BaseRecordContextMenuTarget,
} from './BaseRecordContextMenu';
import { PropertyEditPopover } from './PropertyEditPopover';
import { slugifyPropertyKey } from './AddPropertyPopover';
import {
  ChevronRight,
  CornerDownRight,
  Eye,
  EyeOff,
  Image as ImageIcon,
  ListTree,
  Pencil,
  Plus,
} from 'lucide-react';
import { resolveHdCoverUrl } from '@/components/editor/metMuseumCovers';

const UNASSIGNED_COL_KEY = '__unassigned__';
const GROUP_COLORS = ['blue', 'sage', 'ochre', 'plum', 'terracotta', 'crimson'];

function hasDisplayValue(rec: NoteSummary, prop: BasePropertyDef): boolean {
  if (prop.type === 'checkbox') return true;
  if (prop.type === 'tags') return rec.tags.length > 0;
  if (prop.type === 'created_time' || prop.type === 'last_edited_time' || prop.type === 'id') {
    return true;
  }
  if (prop.type === 'formula' || prop.type === 'rollup' || prop.type === 'button') {
    return true;
  }
  const raw = rec.frontmatter[prop.key];
  if (raw === undefined || raw === null || raw === '') return false;
  if (Array.isArray(raw)) return raw.length > 0;
  return true;
}

export interface BaseBoardViewProps {
  base: BaseConfig;
  allBases: BaseConfig[];
  allNotes: NoteSummary[];
  baseNotes: NoteSummary[];
  view: BaseViewConfig;
  records: NoteSummary[];
  visibleProps: BasePropertyDef[];
  inline?: boolean;
  readOnly?: boolean;
  canRenameRecord?: boolean;
  editingRecordId?: string | null;
  onEditingRecordChange?: (noteId: string | null) => void;
  onOpenRecord: (noteId: string, e?: React.MouseEvent) => void;
  onOpenRecordFull?: (noteId: string) => void;
  onRenameRecord?: (noteId: string, newTitle: string) => Promise<void>;
  onUpdateNoteFrontmatter: (
    noteId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  onCreateRecord: (
    overrides?: Partial<NoteFrontmatter>,
    customTitle?: string
  ) => Promise<void>;
  onAddOption: (propKey: string, option: BaseOption) => void;
  onUpdateBase: (nextBase: BaseConfig) => void;
  onChangeView: (patch: Partial<BaseViewConfig>) => void;
}

export const BaseBoardView: React.FC<BaseBoardViewProps> = ({
  base,
  allBases,
  allNotes,
  baseNotes,
  view,
  records,
  visibleProps,
  inline = false,
  readOnly = false,
  canRenameRecord = false,
  editingRecordId,
  onEditingRecordChange,
  onOpenRecord,
  onOpenRecordFull,
  onRenameRecord,
  onUpdateNoteFrontmatter,
  onCreateRecord,
  onAddOption,
  onUpdateBase,
  onChangeView,
}) => {
  const { onOpenNote: workspaceOpenNote, resolveAssetUrl } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const unassignedLabel = isEn ? 'Unassigned' : 'Atanmamış';

  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [dragOverCardId, setDragOverCardId] = useState<string | null>(null);
  const [draggedColValue, setDraggedColValue] = useState<string | null>(null);
  const [colDropSide, setColDropSide] = useState<'left' | 'right'>('left');
  const [focusedCardId, setFocusedCardId] = useState<string | null>(null);
  const [iconPickerTarget, setIconPickerTarget] = useState<{
    noteId: string;
    currentIcon?: string;
    rect: DOMRect;
  } | null>(null);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [addingColumn, setAddingColumn] = useState(false);
  const [newColumnName, setNewColumnName] = useState('');
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const [recordMenuTarget, setRecordMenuTarget] =
    useState<BaseRecordContextMenuTarget | null>(null);
  const [editingPropAnchor, setEditingPropAnchor] = useState<{
    key: string;
    anchorEl: HTMLElement | null;
  } | null>(null);

  const [internalEditingId, setInternalEditingId] = useState<string | null>(null);
  const activeEditingId =
    editingRecordId !== undefined ? editingRecordId : internalEditingId;
  const setEditingId = (nextId: string | null) => {
    if (onEditingRecordChange) onEditingRecordChange(nextId);
    else setInternalEditingId(nextId);
  };

  const activeSubConfig = useMemo(
    () => resolveSubItemConfig(base, view, allBases),
    [base, view, allBases]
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

  const groupableProps = useMemo(
    () =>
      base.properties.filter((p) =>
        ['status', 'select', 'priority', 'person', 'relation', 'multi_select'].includes(
          p.type
        )
      ),
    [base.properties]
  );

  const activeGroupProp = useMemo(
    () =>
      base.properties.find((p) => p.key === view.groupBy) ||
      groupableProps[0] ||
      null,
    [base.properties, view.groupBy, groupableProps]
  );

  const allColumns = useMemo(() => {
    if (!activeGroupProp) return [];
    const seen = new Map<string, { value: string; color: string }>();

    for (const opt of activeGroupProp.options || []) {
      seen.set(opt.value, opt);
    }

    for (const rec of records) {
      const raw = rec.frontmatter[activeGroupProp.key];
      const vals = Array.isArray(raw)
        ? toStringList(raw)
        : raw
          ? [String(raw)]
          : [UNASSIGNED_COL_KEY];
      for (const v of vals) {
        if (!seen.has(v)) {
          seen.set(v, {
            value: v,
            color: v === UNASSIGNED_COL_KEY ? 'slate' : 'terracotta',
          });
        }
      }
    }

    if (seen.size === 0) {
      seen.set(UNASSIGNED_COL_KEY, { value: UNASSIGNED_COL_KEY, color: 'slate' });
    }
    return Array.from(seen.values());
  }, [activeGroupProp, records]);

  const columnsWithCards = useMemo(() => {
    if (!activeGroupProp) return [];
    const orderMap = view.boardCardOrder || {};
    return allColumns.map((col) => {
      const isUnassigned = col.value === UNASSIGNED_COL_KEY;
      const rawCards = records.filter((r) => {
        const raw = r.frontmatter[activeGroupProp.key];
        if (Array.isArray(raw)) {
          const list = toStringList(raw);
          return list.length === 0 ? isUnassigned : list.includes(col.value);
        }
        const val = raw ? String(raw) : UNASSIGNED_COL_KEY;
        return val === col.value;
      });
      const colOrder = orderMap[col.value];
      const cards =
        colOrder && colOrder.length > 0
          ? [...rawCards].sort((a, b) => {
              const ia = colOrder.indexOf(a.id);
              const ib = colOrder.indexOf(b.id);
              if (ia === -1 && ib === -1) return 0;
              if (ia === -1) return 1;
              if (ib === -1) return -1;
              return ia - ib;
            })
          : rawCards;
      return { col, isUnassigned, cards };
    });
  }, [activeGroupProp, allColumns, records, view.boardCardOrder]);

  const hiddenEmptyCount = useMemo(
    () => columnsWithCards.filter((c) => c.cards.length === 0).length,
    [columnsWithCards]
  );

  const hiddenGroupSet = useMemo(
    () => new Set(view.hiddenGroups || []),
    [view.hiddenGroups]
  );

  const hiddenGroupCount = useMemo(
    () => columnsWithCards.filter((c) => hiddenGroupSet.has(c.col.value)).length,
    [columnsWithCards, hiddenGroupSet]
  );

  const displayedColumns = columnsWithCards.filter((c) => {
    if (hiddenGroupSet.has(c.col.value)) return false;
    if (view.hideEmptyGroups && c.cards.length === 0) return false;
    return true;
  });

  const toggleGroupVisibility = (colValue: string) => {
    const curr = view.hiddenGroups || [];
    const next = curr.includes(colValue)
      ? curr.filter((g) => g !== colValue)
      : [...curr, colValue];
    onChangeView({ hiddenGroups: next });
  };

  const persistCardOrderInCol = (
    colValue: string,
    draggedId: string,
    targetCardId: string | null,
    currentCardIds: string[]
  ) => {
    const baseIds = currentCardIds.filter((id) => id !== draggedId);
    if (targetCardId && baseIds.includes(targetCardId)) {
      const idx = baseIds.indexOf(targetCardId);
      baseIds.splice(idx, 0, draggedId);
    } else {
      baseIds.push(draggedId);
    }
    onChangeView({
      boardCardOrder: {
        ...(view.boardCardOrder || {}),
        [colValue]: baseIds,
      },
    });
  };

  const moveCardToColumn = async (
    noteId: string,
    targetColValue: string,
    isUnassigned: boolean
  ) => {
    if (!activeGroupProp || readOnly) return;
    const patchValue = isUnassigned
      ? null
      : activeGroupProp.type === 'multi_select'
        ? [targetColValue]
        : targetColValue;
    await onUpdateNoteFrontmatter(noteId, {
      [activeGroupProp.key]: patchValue,
      ...(activeGroupProp.type === 'status'
        ? {
            done: isUnassigned
              ? false
              : isStatusOptionFinished(activeGroupProp.options, targetColValue),
          }
        : {}),
    });
  };

  const handleReorderBoardColumn = (
    sourceVal: string,
    targetVal: string,
    side: 'left' | 'right' = 'left'
  ) => {
    if (!activeGroupProp || readOnly || sourceVal === targetVal) return;
    if (sourceVal === UNASSIGNED_COL_KEY || targetVal === UNASSIGNED_COL_KEY) return;
    const opts = [...(activeGroupProp.options || [])];
    const fromIdx = opts.findIndex((o) => o.value === sourceVal);
    if (fromIdx === -1) return;
    const [moved] = opts.splice(fromIdx, 1);
    const toIdx = opts.findIndex((o) => o.value === targetVal);
    if (toIdx === -1) return;
    opts.splice(side === 'left' ? toIdx : toIdx + 1, 0, moved);
    handleUpdateOptions(activeGroupProp.key, opts);
  };

  const canAddGroupColumn =
    !readOnly &&
    Boolean(activeGroupProp) &&
    ['status', 'select', 'multi_select', 'priority'].includes(activeGroupProp!.type);

  const handleUpdateOptions = (propKey: string, nextOptions: BaseOption[]) => {
    onUpdateBase({
      ...base,
      properties: base.properties.map((p) =>
        p.key === propKey ? { ...p, options: nextOptions } : p
      ),
    });
  };

  const handleRenameOption = (
    propKey: string,
    oldValue: string,
    newValue: string,
    nextOptions: BaseOption[]
  ) => {
    const targetProp = base.properties.find((p) => p.key === propKey);
    onUpdateBase(
      renameOptionInBaseConfig(base, propKey, nextOptions, oldValue, newValue)
    );
    if (!targetProp) return;
    const scoped = allNotes.filter((n) => noteMatchesBase(n, base));
    const patches = computeOptionRenameNotePatches(
      scoped,
      propKey,
      targetProp.type,
      oldValue,
      newValue
    );
    for (const { noteId, patch } of patches) {
      void onUpdateNoteFrontmatter(noteId, patch);
    }
  };

  const addSubItemForRecord = (parentRec: NoteSummary) => {
    if (!activeSubConfig.parentKey || readOnly) return;
    const parentProp = base.properties.find((p) => p.key === activeSubConfig.parentKey);
    const parentRef = getNoteRelationRef(parentRec, allNotes);
    setExpandedCards((prev) => ({ ...prev, [parentRec.id]: true }));
    void onCreateRecord({
      [activeSubConfig.parentKey]: parentProp?.multiRelation
        ? [parentRef]
        : parentRef,
    });
  };

  if (!activeGroupProp) {
    return (
      <div className="py-10 px-6 text-center rounded-md border border-dashed border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)]/40 space-y-3">
        <p className="text-xs text-[var(--text-muted)]">
          {isEn
            ? 'Add a Status, Select, Priority, Person, or Relation property to group cards on a board.'
            : 'Kartları panoda gruplamak için önce bir Durum, Seçim, Öncelik, Kişi veya İlişki özelliği ekleyin.'}
        </p>
        {!readOnly && (
          <button
            type="button"
            onClick={() => {
              const statusProp: BasePropertyDef = {
                key: 'status',
                label: isEn ? 'Status' : 'Durum',
                type: 'status',
                options: isEn
                  ? [
                      { value: 'Not started', color: 'slate', group: 'not_started' },
                      { value: 'In progress', color: 'blue', group: 'in_progress' },
                      { value: 'Finished', color: 'sage', group: 'finished' },
                    ]
                  : [
                      { value: 'Başlamadı', color: 'slate', group: 'not_started' },
                      { value: 'Devam Ediyor', color: 'blue', group: 'in_progress' },
                      { value: 'Tamamlandı', color: 'sage', group: 'finished' },
                    ],
              };
              onUpdateBase({
                ...base,
                groupBy: 'status',
                properties: [...base.properties, statusProp],
                views: base.views.map((v) =>
                  v.id === view.id ? { ...v, groupBy: 'status' } : v
                ),
              });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer transition outline-none"
          >
            <Plus size={12} />
            <span>{isEn ? 'Add Status property' : 'Durum özelliği ekle'}</span>
          </button>
        )}
      </div>
    );
  }

  const cardProps = visibleProps.filter((p) => p.key !== activeGroupProp.key);
  const activeEditProp = editingPropAnchor
    ? base.properties.find((p) => p.key === editingPropAnchor.key) || null
    : null;

  const handleBoardKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (activeEditingId) return;
    const target = e.target as HTMLElement;
    if (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.isContentEditable
    ) {
      return;
    }
    if (displayedColumns.length === 0) return;

    const findCardPos = () => {
      if (!focusedCardId) return null;
      for (let ci = 0; ci < displayedColumns.length; ci += 1) {
        const ri = displayedColumns[ci].cards.findIndex((c) => c.id === focusedCardId);
        if (ri !== -1) return { ci, ri };
      }
      return null;
    };

    const pos = findCardPos();

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!pos) {
        const firstNonEmpty = displayedColumns.find((c) => c.cards.length > 0);
        if (firstNonEmpty) setFocusedCardId(firstNonEmpty.cards[0].id);
        return;
      }
      const colCards = displayedColumns[pos.ci].cards;
      const nextRi =
        e.key === 'ArrowDown'
          ? Math.min(colCards.length - 1, pos.ri + 1)
          : Math.max(0, pos.ri - 1);
      setFocusedCardId(colCards[nextRi].id);
      return;
    }

    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      if (!pos) {
        const firstNonEmpty = displayedColumns.find((c) => c.cards.length > 0);
        if (firstNonEmpty) setFocusedCardId(firstNonEmpty.cards[0].id);
        return;
      }
      const step = e.key === 'ArrowRight' ? 1 : -1;
      for (let c = pos.ci + step; c >= 0 && c < displayedColumns.length; c += step) {
        if (displayedColumns[c].cards.length > 0) {
          const nextRi = Math.min(pos.ri, displayedColumns[c].cards.length - 1);
          setFocusedCardId(displayedColumns[c].cards[nextRi].id);
          return;
        }
      }
      return;
    }

    if (!pos) return;
    const focusedCard = displayedColumns[pos.ci].cards[pos.ri];
    if (!focusedCard) return;

    if (e.key === 'Enter') {
      e.preventDefault();
      onOpenRecord(focusedCard.id);
      return;
    }

    if ((e.key === 'e' || e.key === 'E') && canRenameRecord && onRenameRecord) {
      e.preventDefault();
      setEditingId(focusedCard.id);
      return;
    }

    if ((e.key === ',' || e.key === '.') && !readOnly) {
      e.preventDefault();
      const targetCi = e.key === '.' ? pos.ci + 1 : pos.ci - 1;
      if (targetCi >= 0 && targetCi < displayedColumns.length) {
        const targetCol = displayedColumns[targetCi];
        void moveCardToColumn(
          focusedCard.id,
          targetCol.col.value,
          targetCol.isUnassigned
        );
      }
    }
  };

  return (
    <div
      className="space-y-2 outline-none"
      tabIndex={0}
      onKeyDown={handleBoardKeyDown}
    >
      <div
        className={`flex ${inline ? 'gap-2.5 pb-1' : 'gap-4 pb-4 min-h-full'} items-start overflow-x-auto`}
      >
        {displayedColumns.map(({ col, isUnassigned, cards }) => {
          const colColors = getOptionColors(activeGroupProp.options, col.value);
          const isCardDropTarget = Boolean(draggedNoteId && dragOverCol === col.value);
          const isColDropTarget = Boolean(
            draggedColValue &&
              draggedColValue !== col.value &&
              !isUnassigned &&
              dragOverCol === col.value
          );

          return (
            <div
              key={col.value}
              onDragOver={(e) => {
                if (readOnly || (!draggedNoteId && !draggedColValue)) return;
                if (draggedColValue && isUnassigned) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (draggedColValue) {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const nextSide: 'left' | 'right' =
                    e.clientX - rect.left < rect.width / 2 ? 'left' : 'right';
                  if (colDropSide !== nextSide) setColDropSide(nextSide);
                }
                if (dragOverCol !== col.value) setDragOverCol(col.value);
              }}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                if (dragOverCol === col.value) setDragOverCol(null);
              }}
              onDrop={async (e) => {
                if (readOnly) return;
                e.preventDefault();
                setDragOverCol(null);
                setDragOverCardId(null);

                if (draggedColValue) {
                  handleReorderBoardColumn(draggedColValue, col.value, colDropSide);
                  setDraggedColValue(null);
                  return;
                }

                const noteId =
                  draggedNoteId ||
                  e.dataTransfer.getData('text/kalem-board-card') ||
                  e.dataTransfer.getData('text/plain');
                setDraggedNoteId(null);
                if (!noteId) return;

                persistCardOrderInCol(
                  col.value,
                  noteId,
                  dragOverCardId,
                  cards.map((c) => c.id)
                );

                const alreadyInCol = cards.some((c) => c.id === noteId);
                if (!alreadyInCol) {
                  await moveCardToColumn(noteId, col.value, isUnassigned);
                }
              }}
              className={`group/col relative ${
                inline ? 'w-[238px] p-2 rounded-lg' : 'w-[276px] p-2.5 rounded-md'
              } shrink-0 transition border ${
                isCardDropTarget
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]/70'
                  : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55'
              } ${draggedColValue === col.value ? 'opacity-50' : ''}`}
            >
              {isColDropTarget && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-0 bottom-0 w-0.5 rounded-full bg-[var(--accent)] z-20 ${
                    colDropSide === 'left'
                      ? inline
                        ? '-left-[6px]'
                        : '-left-[9px]'
                      : inline
                        ? '-right-[6px]'
                        : '-right-[9px]'
                  }`}
                />
              )}
              <div
                draggable={canAddGroupColumn && !isUnassigned}
                onDragStart={(e) => {
                  if (!canAddGroupColumn || isUnassigned) return;
                  e.stopPropagation();
                  setDraggedColValue(col.value);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragEnd={() => {
                  setDraggedColValue(null);
                  setDragOverCol(null);
                }}
                className={`flex items-center justify-between px-1 mb-2 ${
                  canAddGroupColumn && !isUnassigned ? 'cursor-grab active:cursor-grabbing' : ''
                }`}
              >
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[var(--text-primary)] font-medium ${
                    inline ? 'text-[11px]' : 'text-xs'
                  }`}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: colColors.dot }}
                  />
                  <span className="truncate max-w-[175px]">
                    {isUnassigned ? unassignedLabel : col.value}
                  </span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => toggleGroupVisibility(col.value)}
                    title={isEn ? 'Hide column' : 'Sütunu gizle'}
                    className="opacity-0 group-hover/col:opacity-100 p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
                  >
                    <EyeOff size={11.5} />
                  </button>
                  <span className="text-[11px] font-mono-code text-[var(--text-muted)]">
                    {cards.length}
                  </span>
                </div>
              </div>

              <div className={inline ? 'space-y-1.5' : 'space-y-2'}>
                {cards.map((card) => {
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
                  const isCardSubExpanded = Boolean(expandedCards[card.id]);
                  const isEditingCard = canRenameRecord && activeEditingId === card.id;
                  const displayProps = cardProps.filter((p) => hasDisplayValue(card, p));
                  const coverVal =
                    view.cardPreview === 'cover'
                      ? String(card.cover || card.frontmatter.cover || '').trim()
                      : '';
                  const isImgCover =
                    Boolean(coverVal) &&
                    (coverVal.includes('/') ||
                      coverVal.startsWith('http') ||
                      coverVal.startsWith('data:'));

                  return (
                    <div
                      key={card.id}
                      data-inline-base-record-id={card.id}
                      data-inline-base-record-kind="card"
                      draggable={!readOnly && !isEditingCard}
                      onDragStart={(e) => {
                        if (readOnly || isEditingCard) return;
                        e.stopPropagation();
                        setDraggedNoteId(card.id);
                        e.dataTransfer.setData('text/kalem-board-card', card.id);
                        e.dataTransfer.setData('text/plain', card.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragOver={(e) => {
                        if (readOnly || !draggedNoteId || draggedNoteId === card.id) return;
                        e.preventDefault();
                        setDragOverCardId(card.id);
                      }}
                      onDragEnd={() => {
                        setDraggedNoteId(null);
                        setDragOverCol(null);
                        setDragOverCardId(null);
                      }}
                      onClick={(e) => {
                        if (isEditingCard) return;
                        setFocusedCardId(card.id);
                        onOpenRecord(card.id, e);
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
                      className={`rounded-lg border bg-[var(--vsc-elevated)] ${
                        inline ? 'p-2.5' : 'p-3'
                      } hover:border-[var(--accent)] transition cursor-pointer group/card ${
                        recordMenuTarget?.record.id === card.id || focusedCardId === card.id
                          ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/40'
                          : 'border-[var(--vsc-border)]'
                      } ${
                        dragOverCardId === card.id && draggedNoteId !== card.id
                          ? 'border-t-2 border-t-[var(--accent)]'
                          : ''
                      } ${draggedNoteId === card.id ? 'opacity-45' : ''}`}
                      style={{ boxShadow: 'var(--shadow-sm)' }}
                    >
                      {coverVal && (
                        <div
                          className={`-mx-2.5 -mt-2.5 mb-2 h-24 overflow-hidden rounded-t-lg border-b border-[var(--vsc-border)] ${
                            !isImgCover ? `cover-${coverVal}` : 'bg-[var(--vsc-sidebar-bg)]'
                          }`}
                        >
                          {isImgCover && (
                            <img
                              src={resolveHdCoverUrl(resolveAssetUrl(coverVal))}
                              alt=""
                              draggable={false}
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>
                      )}
                      {cardParent && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenRecord(cardParent.id, e);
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

                      <div className="flex items-start gap-1.5 mb-1.5">
                        <span
                          role={!readOnly ? 'button' : undefined}
                          onClick={(e) => {
                            if (readOnly) return;
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            setIconPickerTarget((curr) =>
                              curr?.noteId === card.id
                                ? null
                                : { noteId: card.id, currentIcon: card.icon, rect }
                            );
                          }}
                          title={!readOnly ? (isEn ? 'Change icon' : 'İkonu değiştir') : undefined}
                          className={`inline-flex items-center justify-center rounded p-0.5 mt-0.5 shrink-0 ${
                            !readOnly ? 'hover:bg-[var(--vsc-hover)] cursor-pointer' : ''
                          }`}
                        >
                          <AppIcon
                            icon={card.icon}
                            fallback="file-text"
                            size={inline ? 13 : 14}
                            className="text-[var(--text-muted)]"
                          />
                        </span>
                        {isEditingCard ? (
                          <div
                            className="flex-1 min-w-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <BaseInlineTitleEditor
                              initialTitle={card.title}
                              placeholder={isEn ? 'Page title...' : 'Sayfa başlığı...'}
                              className={`w-full min-w-0 px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--accent)] ${
                                inline ? 'text-xs' : 'text-[13px]'
                              } font-semibold text-[var(--text-primary)] outline-none`}
                              onCommit={async (nextTitle) => {
                                setEditingId(null);
                                await onRenameRecord?.(card.id, nextTitle);
                              }}
                              onCancel={() => setEditingId(null)}
                            />
                          </div>
                        ) : (
                          <>
                            <div
                              onDoubleClick={(e) => {
                                if (!canRenameRecord) return;
                                e.stopPropagation();
                                setEditingId(card.id);
                              }}
                              className={`flex-1 min-w-0 ${
                                inline ? 'text-xs' : 'text-[13.5px]'
                              } font-semibold text-[var(--text-primary)] group-hover/card:text-[var(--accent)] leading-snug break-words`}
                            >
                              <InlineLinkedText text={card.title} iconSize={12} />
                            </div>
                            {canRenameRecord && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingId(card.id);
                                }}
                                className="opacity-0 group-hover/card:opacity-100 p-1 -m-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition shrink-0 outline-none"
                                title={isEn ? 'Rename' : 'Adını düzenle'}
                              >
                                <Pencil size={10.5} />
                              </button>
                            )}
                          </>
                        )}
                      </div>

                      {displayProps.length > 0 && (
                        <div
                          className="flex flex-wrap items-center gap-1.5 mt-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {displayProps.map((prop) => {
                            const isQuickEditable =
                              !readOnly &&
                              (prop.type === 'checkbox' ||
                                prop.type === 'status' ||
                                prop.type === 'select' ||
                                prop.type === 'priority' ||
                                prop.type === 'date');
                            return (
                              <div
                                key={prop.key}
                                className="max-w-full"
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setRecordMenuTarget({
                                    record: card,
                                    x: e.clientX,
                                    y: e.clientY,
                                    cellProp: { prop, anchorEl: e.currentTarget },
                                  });
                                }}
                              >
                                <BasePropertyCell
                                  note={card}
                                  prop={prop}
                                  allNotes={allNotes}
                                  compact={!isQuickEditable}
                                  suppressContextMenu
                                  hideInlineEditButton
                                  onUpdate={(patch) =>
                                    onUpdateNoteFrontmatter(card.id, patch)
                                  }
                                  onAddOption={onAddOption}
                                  onUpdateOptions={handleUpdateOptions}
                                  onRenameOption={handleRenameOption}
                                  onOpenNote={(id) => onOpenRecord(id)}
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {cardChildren.length > 0 && cardProgress && (
                        <div
                          className="mt-2 pt-2 border-t border-[var(--vsc-border)]/60"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCards((prev) => ({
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
                                    onClick={(e) => onOpenRecord(sub.id, e)}
                                    className="w-full flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-[var(--kalem-hover)] text-left text-[11.5px] text-[var(--text-primary)] cursor-pointer outline-none"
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
                              {!readOnly && activeSubConfig.parentKey && (
                                <button
                                  type="button"
                                  onClick={() => addSubItemForRecord(card)}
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

              {!readOnly && (
                <button
                  type="button"
                  onClick={() =>
                    void onCreateRecord({
                      [activeGroupProp.key]: isUnassigned
                        ? null
                        : activeGroupProp.type === 'multi_select'
                          ? [col.value]
                          : col.value,
                    })
                  }
                  className="mt-2 w-full py-1.5 px-2 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] transition cursor-pointer flex items-center gap-1 outline-none"
                >
                  <Plus size={12} /> {isEn ? 'New' : 'Yeni'}
                </button>
              )}
            </div>
          );
        })}

        {/* Right Side Column Controls: + Add Group & Hide/Show Empty Columns */}
        <div className="shrink-0 flex flex-col gap-2 w-48">
          {canAddGroupColumn && (
            addingColumn ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = newColumnName.trim();
                  if (clean && activeGroupProp) {
                    const color =
                      GROUP_COLORS[
                        (activeGroupProp.options?.length || 0) % GROUP_COLORS.length
                      ];
                    onAddOption(activeGroupProp.key, {
                      value: clean,
                      color,
                      ...(activeGroupProp.type === 'status'
                        ? { group: 'in_progress' as const }
                        : {}),
                    });
                    if (view.hideEmptyGroups) {
                      onChangeView({ hideEmptyGroups: false });
                    }
                  }
                  setNewColumnName('');
                  setAddingColumn(false);
                }}
                className="rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-2 space-y-1.5"
              >
                <input
                  autoFocus
                  type="text"
                  value={newColumnName}
                  onChange={(e) => setNewColumnName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setNewColumnName('');
                      setAddingColumn(false);
                    }
                  }}
                  placeholder={isEn ? 'New group name...' : 'Yeni sütun adı...'}
                  className="w-full px-2 py-1 rounded border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none"
                />
                <div className="flex justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setNewColumnName('');
                      setAddingColumn(false);
                    }}
                    className="px-2 py-0.5 rounded text-[11px] text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                  >
                    {isEn ? 'Cancel' : 'İptal'}
                  </button>
                  <button
                    type="submit"
                    className="px-2.5 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer outline-none"
                  >
                    {isEn ? 'Add' : 'Ekle'}
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setAddingColumn(true)}
                className="w-full py-2 px-3 rounded-md border border-dashed border-[var(--vsc-border-strong)] hover:border-[var(--accent)] hover:bg-[var(--kalem-hover)] text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center gap-1.5 transition cursor-pointer outline-none"
              >
                <Plus size={13} />
                <span>{isEn ? 'Add group' : 'Grup ekle'}</span>
              </button>
            )
          )}

          {hiddenEmptyCount > 0 && (
            <button
              type="button"
              onClick={() => onChangeView({ hideEmptyGroups: !view.hideEmptyGroups })}
              className="w-full py-1.5 px-2.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/45 hover:bg-[var(--kalem-hover)] text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center gap-1.5 transition cursor-pointer outline-none"
            >
              {view.hideEmptyGroups ? <Eye size={12} /> : <EyeOff size={12} />}
              <span className="truncate">
                {view.hideEmptyGroups
                  ? isEn
                    ? `Show ${hiddenEmptyCount} hidden`
                    : `${hiddenEmptyCount} boş grubu göster`
                  : isEn
                    ? `Hide empty (${hiddenEmptyCount})`
                    : `Boşları gizle (${hiddenEmptyCount})`}
              </span>
            </button>
          )}

          {columnsWithCards.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onChangeView({
                  cardPreview: view.cardPreview === 'cover' ? 'none' : 'cover',
                })
              }
              className={`w-full py-1.5 px-2.5 rounded-md border text-[11px] flex items-center gap-1.5 transition cursor-pointer outline-none ${
                view.cardPreview === 'cover'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/45 hover:bg-[var(--kalem-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ImageIcon size={12} />
              <span className="truncate">
                {isEn ? 'Card cover' : 'Kart kapağı'}
              </span>
            </button>
          )}

          {columnsWithCards.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowColumnMenu((v) => !v)}
                className="w-full py-1.5 px-2.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/45 hover:bg-[var(--kalem-hover)] text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-between gap-1.5 transition cursor-pointer outline-none"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  {hiddenGroupCount > 0 ? <Eye size={12} /> : <EyeOff size={12} />}
                  <span className="truncate">
                    {isEn ? 'Columns' : 'Sütunlar'}
                  </span>
                </span>
                {hiddenGroupCount > 0 && (
                  <span className="text-[10px] font-mono-code px-1 rounded bg-[var(--accent-soft)] text-[var(--accent)]">
                    -{hiddenGroupCount}
                  </span>
                )}
              </button>

              {showColumnMenu && (
                <div
                  style={{ boxShadow: 'var(--shadow-lg)' }}
                  className="mt-1.5 p-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-xs space-y-0.5 max-h-64 overflow-y-auto"
                >
                  <div className="flex items-center justify-between px-1.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    <span>{isEn ? 'Visible Columns' : 'Görünür Sütunlar'}</span>
                    {hiddenGroupCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onChangeView({ hiddenGroups: [] })}
                        className="text-[10px] font-medium normal-case tracking-normal text-[var(--accent)] hover:underline cursor-pointer outline-none"
                      >
                        {isEn ? 'Show all' : 'Tümünü göster'}
                      </button>
                    )}
                  </div>
                  {columnsWithCards.map(({ col, isUnassigned, cards }) => {
                    const isHidden = hiddenGroupSet.has(col.value);
                    const cColors = getOptionColors(activeGroupProp.options, col.value);
                    return (
                      <button
                        key={col.value}
                        type="button"
                        onClick={() => toggleGroupVisibility(col.value)}
                        className="w-full flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: cColors.dot }}
                          />
                          <span
                            className={`truncate ${
                              isHidden ? 'text-[var(--text-muted)] line-through' : ''
                            }`}
                          >
                            {isUnassigned ? unassignedLabel : col.value}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 shrink-0 text-[var(--text-muted)]">
                          <span className="text-[10px] font-mono-code">
                            {cards.length}
                          </span>
                          {isHidden ? (
                            <EyeOff size={11.5} />
                          ) : (
                            <Eye size={11.5} className="text-[var(--accent)]" />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {editingPropAnchor && activeEditProp && (
        <PropertyEditPopover
          prop={activeEditProp}
          anchorEl={editingPropAnchor.anchorEl}
          bases={allBases}
          ownerBase={base}
          isBaseProperty
          onUpdate={(updated) => {
            onUpdateBase({
              ...base,
              properties: base.properties.map((p) =>
                p.key === updated.key ? updated : p
              ),
            });
          }}
          onRenameOption={(oldVal, newVal, nextOptions) => {
            handleRenameOption(activeEditProp.key, oldVal, newVal, nextOptions);
          }}
          onDuplicate={() => {
            const newLabel = isEn
              ? `${activeEditProp.label} copy`
              : `${activeEditProp.label} kopyası`;
            const newKey = slugifyPropertyKey(
              newLabel,
              base.properties.map((p) => p.key)
            );
            const idx = base.properties.findIndex((p) => p.key === activeEditProp.key);
            const nextProps = [...base.properties];
            nextProps.splice(idx + 1, 0, {
              ...activeEditProp,
              key: newKey,
              label: newLabel,
            });
            onUpdateBase({ ...base, properties: nextProps });
          }}
          onDelete={() => {
            onUpdateBase({
              ...base,
              properties: base.properties.filter((p) => p.key !== activeEditProp.key),
            });
          }}
          onClose={() => setEditingPropAnchor(null)}
        />
      )}

      <BaseRecordContextMenu
        target={recordMenuTarget}
        isMembersBase={base.systemKind === 'members'}
        readOnly={readOnly}
        onClose={() => setRecordMenuTarget(null)}
        onOpenSidePeek={(id) => onOpenRecord(id)}
        onOpenFullPage={(id) =>
          onOpenRecordFull ? onOpenRecordFull(id) : workspaceOpenNote(id)
        }
        onRename={canRenameRecord ? (id) => setEditingId(id) : undefined}
        onAddSubItem={
          !readOnly && activeSubConfig.enabled ? addSubItemForRecord : undefined
        }
        onEditCellProperty={
          !readOnly
            ? (p, anchorEl) => setEditingPropAnchor({ key: p.key, anchorEl })
            : undefined
        }
      />
      {iconPickerTarget &&
        createPortal(
          <div
            className="fixed inset-0 z-[120]"
            onMouseDown={() => setIconPickerTarget(null)}
          >
            <div
              style={{
                position: 'fixed',
                top: Math.min(iconPickerTarget.rect.bottom + 4, window.innerHeight - 360),
                left: Math.min(iconPickerTarget.rect.left, window.innerWidth - 340),
              }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <IconPickerPopover
                currentIcon={iconPickerTarget.currentIcon}
                onSelect={(iconVal) => {
                  const targetId = iconPickerTarget.noteId;
                  setIconPickerTarget(null);
                  void onUpdateNoteFrontmatter(targetId, { icon: iconVal });
                }}
                onClear={() => {
                  const targetId = iconPickerTarget.noteId;
                  setIconPickerTarget(null);
                  void onUpdateNoteFrontmatter(targetId, { icon: undefined });
                }}
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

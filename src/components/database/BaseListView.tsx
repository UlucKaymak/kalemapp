import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  BaseConfig,
  BaseOption,
  BasePropertyDef,
  BaseViewConfig,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import {
  FOLDER_GROUP_KEY,
  buildBaseHierarchy,
  computeOptionRenameNotePatches,
  computeSubItemProgress,
  getNoteRelationRef,
  getRecordSubfolderLabel,
  isStatusOptionFinished,
  noteMatchesBase,
  renameOptionInBaseConfig,
  resolveSubItemConfig,
  resolveTableColumnOrder,
  toStringList,
} from '@shared/baseEngine';
import { buildCellTextGrid, copyGridToClipboard } from '@shared/tableClipboard';
import {
  BasePropertyCell,
  TagPill,
  getOptionColors,
} from './BasePropertyCell';
import { PropertyEditPopover } from './PropertyEditPopover';
import { BaseInlineTitleEditor } from './BaseInlineTitleEditor';
import {
  BaseRecordContextMenu,
  type BaseRecordContextMenuTarget,
} from './BaseRecordContextMenu';
import { useWorkspace } from '@/context/WorkspaceContext';
import { slugifyPropertyKey } from './AddPropertyPopover';
import { AppIcon, getNoteFallbackIcon } from '@/components/common/AppIcon';
import { InlineLinkedText } from '@/components/common/InlineLinkedText';
import { useI18n } from '@/lib/i18n';
import { Check, ChevronRight, ClipboardCopy, GripVertical, PanelRightOpen, Pencil, Plus } from 'lucide-react';

const EMPTY_GROUP_KEY = '__empty__';

interface BaseListViewProps {
  base: BaseConfig;
  allBases?: BaseConfig[];
  allNotes: NoteSummary[];
  baseNotes?: NoteSummary[];
  searchQuery?: string;
  view: BaseViewConfig;
  records: NoteSummary[];
  visibleProps: BasePropertyDef[];
  readOnly?: boolean;
  onOpenRecord: (noteId: string, e?: React.MouseEvent) => void;
  onOpenRecordFull?: (noteId: string) => void;
  onOpenRecordSidePeek?: (noteId: string) => void;
  onRenameRecord?: (noteId: string, newTitle: string) => Promise<void>;
  editingRecordId?: string | null;
  onEditingRecordChange?: (noteId: string | null) => void;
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
  onChangeView?: (patch: Partial<BaseViewConfig>) => void;
}

export const BaseListView: React.FC<BaseListViewProps> = ({
  base,
  allBases = [],
  allNotes,
  baseNotes,
  searchQuery = '',
  view,
  records,
  visibleProps,
  readOnly = false,
  onOpenRecord,
  onOpenRecordFull,
  onOpenRecordSidePeek,
  onRenameRecord,
  editingRecordId,
  onEditingRecordChange,
  onUpdateNoteFrontmatter,
  onCreateRecord,
  onAddOption,
  onUpdateBase,
  onChangeView,
}) => {
  const { onOpenNote: workspaceOpenNote } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const altKeyLabel =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
      ? 'Option'
      : 'Alt';
  const emptyGroupLabel = isEn ? 'Empty' : 'Boş';
  const [recordMenuTarget, setRecordMenuTarget] =
    useState<BaseRecordContextMenuTarget | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});
  const [addingSubForId, setAddingSubForId] = useState<string | null>(null);
  const [subItemDraft, setSubItemDraft] = useState('');
  const [internalEditingId, setInternalEditingId] = useState<string | null>(null);
  const activeEditingId =
    editingRecordId !== undefined ? editingRecordId : internalEditingId;
  const setEditingRecordId = (nextId: string | null) => {
    if (onEditingRecordChange) {
      onEditingRecordChange(nextId);
    } else {
      setInternalEditingId(nextId);
    }
  };
  const [editingPropAnchor, setEditingPropAnchor] = useState<{
    key: string;
    anchorEl: HTMLElement | null;
  } | null>(null);
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null);
  const [dragRowId, setDragRowId] = useState<string | null>(null);
  const [dropTargetRowId, setDropTargetRowId] = useState<string | null>(null);
  const [dropTargetPos, setDropTargetPos] = useState<'above' | 'below'>('below');
  const [dropTargetGroupVal, setDropTargetGroupVal] = useState<string | null>(null);
  const [quickAddKey, setQuickAddKey] = useState<string | null>(null);
  const [quickAddDraft, setQuickAddDraft] = useState('');
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const copyFeedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyFeedbackTimerRef.current) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
    };
  }, []);

  const showCopyToast = useCallback((msg: string) => {
    setCopyFeedback(msg);
    if (copyFeedbackTimerRef.current) {
      window.clearTimeout(copyFeedbackTimerRef.current);
    }
    copyFeedbackTimerRef.current = window.setTimeout(() => {
      setCopyFeedback(null);
      copyFeedbackTimerRef.current = null;
    }, 1800);
  }, []);

  const subConfig = useMemo(
    () => resolveSubItemConfig(base, view, allBases),
    [base, view, allBases]
  );

  const {
    rootRecords: rawRootRecords,
    childrenByParent: rawChildrenByParent,
    dimmedIds,
  } = useMemo(
    () => buildBaseHierarchy(records, baseNotes, subConfig),
    [records, baseNotes, subConfig]
  );

  const { rootRecords, childrenByParent } = useMemo(() => {
    const order = view.tableRowOrder;
    if (!order || order.length === 0 || view.sorts.length > 0) {
      return { rootRecords: rawRootRecords, childrenByParent: rawChildrenByParent };
    }
    const orderIdx = new Map<string, number>();
    order.forEach((id, i) => orderIdx.set(id, i));
    const sortByManual = (list: NoteSummary[]) =>
      [...list].sort((a, b) => {
        const ia = orderIdx.get(a.id);
        const ib = orderIdx.get(b.id);
        if (ia === undefined && ib === undefined) return 0;
        if (ia === undefined) return 1;
        if (ib === undefined) return -1;
        return ia - ib;
      });
    const nextChildren = new Map<string, NoteSummary[]>();
    for (const [k, v] of rawChildrenByParent.entries()) {
      nextChildren.set(k, sortByManual(v));
    }
    return {
      rootRecords: sortByManual(rawRootRecords),
      childrenByParent: nextChildren,
    };
  }, [rawRootRecords, rawChildrenByParent, view.tableRowOrder, view.sorts.length]);

  const orderedColumns = useMemo(
    () =>
      resolveTableColumnOrder(
        base.properties,
        view.hiddenProperties,
        view.columnOrder
      ),
    [base.properties, view.hiddenProperties, view.columnOrder]
  );

  const copySingleRow = useCallback(
    async (note: NoteSummary) => {
      const grid = buildCellTextGrid([note], orderedColumns, base, allBases, allNotes);
      await copyGridToClipboard(grid);
      showCopyToast(isEn ? 'Copied row' : 'Satır kopyalandı');
    },
    [orderedColumns, base, allBases, allNotes, isEn, showCopyToast]
  );

  const handleReorderRow = (
    sourceId: string,
    targetId: string,
    position: 'above' | 'below'
  ) => {
    if (readOnly || !onChangeView || sourceId === targetId) return;
    const baseIds =
      view.tableRowOrder && view.tableRowOrder.length > 0
        ? [
            ...view.tableRowOrder.filter((id) => records.some((r) => r.id === id)),
            ...records.map((r) => r.id).filter((id) => !view.tableRowOrder!.includes(id)),
          ]
        : records.map((r) => r.id);
    const withoutSource = baseIds.filter((id) => id !== sourceId);
    const targetIdx = withoutSource.indexOf(targetId);
    if (targetIdx === -1) withoutSource.push(sourceId);
    else withoutSource.splice(position === 'above' ? targetIdx : targetIdx + 1, 0, sourceId);
    onChangeView({
      tableRowOrder: withoutSource,
      ...(view.sorts.length > 0 ? { sorts: [] } : {}),
    });
  };

  const commitQuickAdd = async (
    overrides: Partial<NoteFrontmatter> = {},
    keepOpen = true
  ) => {
    const trimmed = quickAddDraft.trim();
    if (!trimmed) {
      setQuickAddKey(null);
      setQuickAddDraft('');
      return;
    }
    setQuickAddDraft('');
    if (!keepOpen) setQuickAddKey(null);
    await onCreateRecord(overrides, trimmed);
  };

  const isSearching = Boolean(searchQuery.trim());

  const isFolderGrouped = view.tableGroupBy === FOLDER_GROUP_KEY;

  const groupProp = useMemo(() => {
    if (!view.tableGroupBy || view.tableGroupBy === FOLDER_GROUP_KEY) return null;
    return base.properties.find((p) => p.key === view.tableGroupBy) || null;
  }, [base.properties, view.tableGroupBy]);

  const groupedSections = useMemo(() => {
    if (isFolderGrouped) {
      const order: { value: string; color: string }[] = [];
      const buckets = new Map<string, NoteSummary[]>();
      for (const rec of rootRecords) {
        const subLabel = getRecordSubfolderLabel(rec, base) || EMPTY_GROUP_KEY;
        if (!buckets.has(subLabel)) {
          order.push({ value: subLabel, color: 'slate' });
          buckets.set(subLabel, []);
        }
        buckets.get(subLabel)!.push(rec);
      }
      order.sort((a, b) => {
        if (a.value === EMPTY_GROUP_KEY) return -1;
        if (b.value === EMPTY_GROUP_KEY) return 1;
        return a.value.localeCompare(b.value);
      });
      return order.map((b) => ({ ...b, items: buckets.get(b.value) || [] }));
    }

    if (!groupProp) return null;
    const order: { value: string; color: string }[] = [];
    const buckets = new Map<string, NoteSummary[]>();

    for (const opt of groupProp.options || []) {
      order.push(opt);
      buckets.set(opt.value, []);
    }

    const isMulti =
      groupProp.type === 'multi_select' ||
      groupProp.type === 'person' ||
      groupProp.type === 'relation' ||
      groupProp.type === 'tags';

    for (const rec of rootRecords) {
      const raw =
        groupProp.type === 'tags'
          ? rec.tags
          : rec.frontmatter[groupProp.key];
      const extracted = isMulti
        ? toStringList(raw)
        : Array.isArray(raw)
          ? toStringList(raw)
          : raw !== undefined && raw !== null && String(raw).trim() !== ''
            ? [String(raw)]
            : [];
      const keys = extracted.length > 0 ? extracted : [EMPTY_GROUP_KEY];
      for (const k of keys) {
        if (!buckets.has(k)) {
          order.push({ value: k, color: 'slate' });
          buckets.set(k, []);
        }
        buckets.get(k)!.push(rec);
      }
    }

    return order
      .map((b) => ({ ...b, items: buckets.get(b.value) || [] }))
      .filter((g) => g.items.length > 0);
  }, [isFolderGrouped, groupProp, rootRecords, base]);

  useEffect(() => {
    if (!activeEditingId || !groupedSections) return;
    const ownerGroup = groupedSections.find((g) =>
      g.items.some((item) => item.id === activeEditingId)
    );
    if (ownerGroup && collapsedGroups[ownerGroup.value]) {
      setCollapsedGroups((prev) => ({ ...prev, [ownerGroup.value]: false }));
    }
  }, [activeEditingId, groupedSections, collapsedGroups]);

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
    const baseNotes = allNotes.filter((n) => noteMatchesBase(n, base));
    const patches = computeOptionRenameNotePatches(
      baseNotes,
      propKey,
      targetProp.type,
      oldValue,
      newValue
    );
    for (const { noteId, patch } of patches) {
      onUpdateNoteFrontmatter(noteId, patch);
    }
  };

  // Only render properties that actually have a value on this row (clean Kalem List look)
  const hasValue = (rec: NoteSummary, prop: BasePropertyDef) => {
    if (prop.type === 'tags') return rec.tags.length > 0;
    if (prop.type === 'created_time' || prop.type === 'formula' || prop.type === 'rollup') {
      return true;
    }
    const raw = rec.frontmatter[prop.key];
    if (raw === undefined || raw === null || raw === '') return false;
    if (Array.isArray(raw)) return raw.length > 0;
    return true;
  };

  const startInlineSubItem = (parentRec: NoteSummary) => {
    setExpandedParents((prev) => ({ ...prev, [parentRec.id]: true }));
    setAddingSubForId(parentRec.id);
    setSubItemDraft('');
  };

  const commitInlineSubItem = async (
    parentRec: NoteSummary,
    keepAdding = false
  ) => {
    const trimmed = subItemDraft.trim();
    const overrides: Partial<NoteFrontmatter> = {};
    if (subConfig.parentKey) {
      const pProp = base.properties.find((p) => p.key === subConfig.parentKey);
      const parentRef = getNoteRelationRef(parentRec, allNotes);
      overrides[subConfig.parentKey] = pProp?.multiRelation
        ? [parentRef]
        : parentRef;
    }
    if (groupProp && parentRec.frontmatter[groupProp.key] !== undefined) {
      overrides[groupProp.key] = parentRec.frontmatter[groupProp.key];
    }
    if (parentRec.frontmatter._collection !== undefined) {
      overrides._collection = parentRec.frontmatter._collection;
    }
    setSubItemDraft('');
    if (!keepAdding) setAddingSubForId(null);
    await onCreateRecord(overrides, trimmed || 'New Page');
  };

  const handleDropRowIntoGroup = async (noteId: string, groupValue: string) => {
    if (readOnly || !groupProp) return;
    const isEmpty = groupValue === EMPTY_GROUP_KEY;
    const targetKey = groupProp.type === 'tags' ? 'tags' : groupProp.key;
    const nextVal = isEmpty
      ? null
      : groupProp.type === 'multi_select' || groupProp.type === 'tags'
        ? [groupValue]
        : groupValue;
    await onUpdateNoteFrontmatter(noteId, {
      [targetKey]: nextVal,
      ...(groupProp.type === 'status'
        ? {
            done: isEmpty
              ? false
              : isStatusOptionFinished(groupProp.options, groupValue),
          }
        : {}),
    });
  };

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    const tag = targetEl?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || targetEl?.isContentEditable) {
      if (e.key === 'Escape') {
        targetEl?.blur();
        e.currentTarget.focus();
      }
      return;
    }
    if (activeEditingId) return;

    const isMod = e.metaKey || e.ctrlKey;
    if (isMod && e.key.toLowerCase() === 'c' && focusedRowId) {
      const nativeSelection = window.getSelection()?.toString() || '';
      if (nativeSelection.trim().length > 0) return;
      const rec = records.find((r) => r.id === focusedRowId);
      if (rec) {
        e.preventDefault();
        void copySingleRow(rec);
      }
      return;
    }

    if (e.key === 'Escape') {
      if (focusedRowId) {
        e.preventDefault();
        setFocusedRowId(null);
      }
      return;
    }

    if (records.length === 0) return;

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const idx = focusedRowId ? records.findIndex((r) => r.id === focusedRowId) : -1;
      const nextIdx =
        e.key === 'ArrowDown'
          ? idx < records.length - 1
            ? idx + 1
            : 0
          : idx > 0
            ? idx - 1
            : records.length - 1;
      setFocusedRowId(records[nextIdx].id);
    } else if (e.key === 'Enter' && focusedRowId) {
      e.preventDefault();
      onOpenRecord(focusedRowId);
    } else if (e.key === 'F2' && focusedRowId && !readOnly && onRenameRecord) {
      e.preventDefault();
      setEditingRecordId(focusedRowId);
    }
  };

  const renderRow = (
    rec: NoteSummary,
    depth = 0,
    ancestors?: Set<string>
  ): React.ReactNode => {
    if (ancestors?.has(rec.id)) return null;
    const children = childrenByParent.get(rec.id) || [];
    const hasChildren = children.length > 0;
    const progress = hasChildren ? computeSubItemProgress(children, base) : null;
    const isExpanded = isSearching
      ? hasChildren
      : (expandedParents[rec.id] ?? false);
    const isAddingSubHere = addingSubForId === rec.id;
    const isDimmed = dimmedIds.has(rec.id);
    const nextAncestors = new Set(ancestors || []);
    nextAncestors.add(rec.id);
    const canDragListRow = !readOnly && Boolean(onChangeView || groupProp);
    const isDropAbove = dropTargetRowId === rec.id && dropTargetPos === 'above' && dragRowId !== rec.id;
    const isDropBelow = dropTargetRowId === rec.id && dropTargetPos === 'below' && dragRowId !== rec.id;

    const propsToShow = visibleProps.filter(
      (p) => p.key !== groupProp?.key && hasValue(rec, p)
    );

    return (
      <React.Fragment key={rec.id}>
        <div
          data-inline-base-record-id={rec.id}
          data-inline-base-record-kind="row"
          draggable={canDragListRow && activeEditingId !== rec.id}
          onDragStart={(e) => {
            if (!canDragListRow || activeEditingId === rec.id) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
              e.preventDefault();
              return;
            }
            setDragRowId(rec.id);
            e.dataTransfer.setData('text/kalem-list-row', rec.id);
            e.dataTransfer.setData('text/plain', rec.id);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragEnd={() => {
            setDragRowId(null);
            setDropTargetRowId(null);
            setDropTargetGroupVal(null);
          }}
          onDragOver={(e) => {
            if (!canDragListRow || !dragRowId || dragRowId === rec.id) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            const rect = e.currentTarget.getBoundingClientRect();
            const pos: 'above' | 'below' =
              e.clientY < rect.top + rect.height / 2 ? 'above' : 'below';
            if (dropTargetRowId !== rec.id) setDropTargetRowId(rec.id);
            if (dropTargetPos !== pos) setDropTargetPos(pos);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
            if (dropTargetRowId === rec.id) setDropTargetRowId(null);
          }}
          onDrop={(e) => {
            if (!canDragListRow || !dragRowId || dragRowId === rec.id) return;
            e.preventDefault();
            const src = dragRowId;
            const pos = dropTargetPos;
            setDragRowId(null);
            setDropTargetRowId(null);
            handleReorderRow(src, rec.id, pos);
          }}
          onClick={(e) => {
            setFocusedRowId(rec.id);
            if (onRenameRecord && activeEditingId === rec.id) return;
            onOpenRecord(rec.id, e);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setFocusedRowId(rec.id);
            setRecordMenuTarget({
              record: rec,
              x: e.clientX,
              y: e.clientY,
            });
          }}
          style={{ paddingLeft: `${10 + depth * 20}px` }}
          className={`group/row w-full flex items-center justify-between gap-4 pr-2.5 py-1.5 rounded-md transition cursor-pointer border-b border-[var(--vsc-border)]/35 last:border-b-0 ${
            isDropAbove ? 'border-t-2 border-t-[var(--accent)]' : ''
          } ${isDropBelow ? 'border-b-2 border-b-[var(--accent)]' : ''} ${
            recordMenuTarget?.record.id === rec.id || focusedRowId === rec.id
              ? 'bg-[var(--kalem-hover)] ring-1 ring-inset ring-[var(--accent)]/35'
              : 'hover:bg-[var(--kalem-hover)]'
          } ${dragRowId === rec.id ? 'opacity-45' : ''} ${isDimmed ? 'opacity-55 hover:opacity-90' : ''}`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {canDragListRow && (
              <span
                className="opacity-0 group-hover/row:opacity-65 hover:!opacity-100 w-3.5 h-4 flex items-center justify-center text-[var(--text-muted)] cursor-grab active:cursor-grabbing shrink-0 -ml-1"
                title={isEn ? 'Drag to reorder' : 'Sıralamak için sürükle'}
              >
                <GripVertical size={11} />
              </span>
            )}
            {subConfig.enabled && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (hasChildren) {
                    setExpandedParents((prev) => ({
                      ...prev,
                      [rec.id]: !prev[rec.id],
                    }));
                  }
                }}
                className={`w-4 h-4 flex items-center justify-center rounded text-[var(--text-muted)] shrink-0 outline-none ${
                  hasChildren
                    ? 'hover:bg-[var(--vsc-subtle)] hover:text-[var(--text-primary)] cursor-pointer'
                    : 'opacity-0 pointer-events-none'
                }`}
              >
                <ChevronRight
                  size={12}
                  className="transition-transform"
                  style={{ transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)' }}
                />
              </button>
            )}
            <AppIcon
              icon={rec.icon}
              fallback={getNoteFallbackIcon(rec)}
              size={14}
              className="text-[var(--text-muted)] shrink-0"
            />
            {onRenameRecord && activeEditingId === rec.id ? (
              <div
                className="min-w-0 flex-1 max-w-md"
                onClick={(e) => e.stopPropagation()}
              >
                <BaseInlineTitleEditor
                  initialTitle={rec.title}
                  placeholder={isEn ? 'Page title...' : 'Sayfa başlığı...'}
                  onCommit={async (nextTitle) => {
                    setEditingRecordId(null);
                    await onRenameRecord(rec.id, nextTitle);
                  }}
                  onCancel={() => setEditingRecordId(null)}
                />
              </div>
            ) : (
              <>
                <span
                  onDoubleClick={(e) => {
                    if (!readOnly && onRenameRecord) {
                      e.stopPropagation();
                      setEditingRecordId(rec.id);
                    }
                  }}
                  title={
                    rec.isUnresolved
                      ? isEn
                        ? `Unresolved — click to create .md & open full page · ${altKeyLabel}+Click: side view`
                        : `Çözümlenmemiş — açıldığında .md oluşturulur · ${altKeyLabel}+Tık: yan görünüm`
                      : !readOnly && onRenameRecord
                        ? isEn
                          ? `Click to open full page · ${altKeyLabel}+Click: side view · Double-click to rename`
                          : `Tam sayfa açmak için tıkla · ${altKeyLabel}+Tık: yan görünüm · Yeniden adlandırmak için çift tıkla`
                        : undefined
                  }
                  className={`text-[13px] font-medium truncate border-b leading-snug transition-colors ${
                    rec.isUnresolved
                      ? 'text-[var(--text-secondary)] border-dashed border-[var(--text-muted)]/60'
                      : 'text-[var(--text-primary)] border-transparent group-hover/row:border-[var(--vsc-border-strong)]'
                  }`}
                >
                  <InlineLinkedText text={rec.title} iconSize={12} />
                </span>
                {hasChildren && progress && (
                  <span
                    className={`text-[10px] font-mono-code px-1 py-0.2 rounded shrink-0 ${
                      progress.hasCompletionProp &&
                      progress.done === progress.total &&
                      progress.total > 0
                        ? 'bg-[var(--pill-green-bg)] text-[var(--pill-green-fg)]'
                        : 'bg-[var(--vsc-subtle)] text-[var(--text-muted)]'
                    }`}
                  >
                    {progress.hasCompletionProp
                      ? `${progress.done}/${progress.total}`
                      : children.length}
                  </span>
                )}
                {!readOnly && onRenameRecord && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingRecordId(rec.id);
                    }}
                    className="opacity-0 group-hover/row:opacity-100 p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none shrink-0 transition-opacity"
                    title={isEn ? 'Rename' : 'Adını düzenle'}
                  >
                    <Pencil size={10.5} />
                  </button>
                )}
                {!readOnly && subConfig.enabled && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      startInlineSubItem(rec);
                    }}
                    className="opacity-0 group-hover/row:opacity-100 ml-0.5 px-1.5 py-0.5 rounded border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none shrink-0 transition-opacity"
                    title={isEn ? 'Add sub-item' : 'Alt öğe ekle'}
                  >
                    {isEn ? '+ Sub' : '+ Alt'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void copySingleRow(rec);
                  }}
                  className="opacity-0 group-hover/row:opacity-100 p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none shrink-0 transition-opacity"
                  title={isEn ? 'Copy row (⌘C)' : 'Satırı kopyala (⌘C)'}
                >
                  <ClipboardCopy size={10.5} />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenRecord(rec.id, e);
                  }}
                  className="opacity-0 group-hover/row:opacity-100 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[var(--vsc-border-strong)]/90 bg-[var(--vsc-elevated)] text-[10px] font-medium uppercase tracking-wide text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer outline-none shrink-0 transition-opacity"
                  title={
                    isEn
                      ? 'Open in side peek (⌘+Click: full page)'
                      : 'Yan panelde aç (⌘+Tık: tam sayfa)'
                  }
                >
                  <PanelRightOpen size={10} />
                  <span>{isEn ? 'Open' : 'Aç'}</span>
                </button>
              </>
            )}
          </div>

          <div
            className="flex items-center gap-2 shrink-0 justify-end"
            onClick={(e) => e.stopPropagation()}
          >
            {propsToShow.map((prop) => (
              <div
                key={prop.key}
                className="shrink-0"
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setRecordMenuTarget({
                    record: rec,
                    x: e.clientX,
                    y: e.clientY,
                    cellProp: { prop, anchorEl: e.currentTarget },
                  });
                }}
              >
                <BasePropertyCell
                  note={rec}
                  prop={prop}
                  allNotes={allNotes}
                  suppressContextMenu
                  onUpdate={(patch) => onUpdateNoteFrontmatter(rec.id, patch)}
                  onAddOption={onAddOption}
                  onUpdateOptions={handleUpdateOptions}
                  onRenameOption={handleRenameOption}
                  onEditProperty={(p, anchorEl) => {
                    setEditingPropAnchor({ key: p.key, anchorEl });
                  }}
                  onOpenNote={(id, e) => onOpenRecord(id, e)}
                />
              </div>
            ))}
          </div>
        </div>

        {((isExpanded && hasChildren) || isAddingSubHere) && (
          <>
            {isExpanded && children.map((ch) => renderRow(ch, depth + 1, nextAncestors))}
            <div
              style={{ paddingLeft: `${30 + (depth + 1) * 20}px` }}
              className="py-1 pr-2.5 border-b border-[var(--vsc-border)]/25"
            >
              {isAddingSubHere ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void commitInlineSubItem(rec, true);
                  }}
                >
                  <input
                    autoFocus
                    type="text"
                    value={subItemDraft}
                    onChange={(e) => setSubItemDraft(e.target.value)}
                    onBlur={() => {
                      if (subItemDraft.trim()) {
                        void commitInlineSubItem(rec, false);
                      } else {
                        setAddingSubForId(null);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setAddingSubForId(null);
                        setSubItemDraft('');
                      }
                    }}
                    placeholder={
                      isEn
                        ? 'Sub-item title (Enter to add)...'
                        : 'Alt öğe başlığı (eklemek için Enter)...'
                    }
                    className="w-full max-w-sm px-1.5 py-0.5 rounded bg-[var(--vsc-elevated)] border border-[var(--accent)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => startInlineSubItem(rec)}
                  className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                >
                  <Plus size={11} />
                  <span>{isEn ? 'New sub-item' : 'Yeni alt öğe'}</span>
                </button>
              )}
            </div>
          </>
        )}
      </React.Fragment>
    );
  };

  const activeEditProp = editingPropAnchor
    ? base.properties.find((p) => p.key === editingPropAnchor.key) || null
    : null;

  const propertyEditPopoverEl =
    editingPropAnchor && activeEditProp ? (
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
          const copyDef: BasePropertyDef = {
            ...activeEditProp,
            key: newKey,
            label: newLabel,
          };
          const idx = base.properties.findIndex(
            (p) => p.key === activeEditProp.key
          );
          const nextProps = [...base.properties];
          nextProps.splice(idx + 1, 0, copyDef);
          onUpdateBase({ ...base, properties: nextProps });
        }}
        onDelete={() => {
          onUpdateBase({
            ...base,
            properties: base.properties.filter(
              (p) => p.key !== activeEditProp.key
            ),
          });
        }}
        onClose={() => setEditingPropAnchor(null)}
      />
    ) : null;

  const copyToastEl = copyFeedback
    ? createPortal(
        <div
          style={{ boxShadow: 'var(--shadow-lg)' }}
          className="fixed bottom-6 right-6 z-[210] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--accent)]/40 bg-[var(--vsc-elevated)] text-xs font-medium text-[var(--text-primary)] pointer-events-none"
        >
          <Check size={13} className="text-[var(--accent)]" />
          <span>{copyFeedback}</span>
        </div>,
        document.body
      )
    : null;

  if (groupProp && groupedSections) {
    return (
      <div
        tabIndex={-1}
        onKeyDown={handleListKeyDown}
        className="w-full space-y-4 outline-none"
      >
        {groupedSections.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--text-muted)]">
            {isEn ? 'No matching records found.' : 'Eşleşen kayıt bulunamadı.'}
          </div>
        ) : (
          groupedSections.map((grp) => {
            const isCollapsed = collapsedGroups[grp.value] ?? false;
            const isEmpty = grp.value === EMPTY_GROUP_KEY;
            const colors = getOptionColors(groupProp.options, grp.value);
            const isGroupDrop = dropTargetGroupVal === grp.value && Boolean(dragRowId);
            return (
              <div
                key={grp.value}
                onDragOver={(e) => {
                  if (readOnly || !dragRowId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropTargetGroupVal !== grp.value) setDropTargetGroupVal(grp.value);
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                  if (dropTargetGroupVal === grp.value) setDropTargetGroupVal(null);
                }}
                onDrop={(e) => {
                  if (readOnly || !dragRowId) return;
                  e.preventDefault();
                  const src = dragRowId;
                  setDragRowId(null);
                  setDropTargetRowId(null);
                  setDropTargetGroupVal(null);
                  void handleDropRowIntoGroup(src, grp.value);
                }}
                className={`space-y-1 rounded-md transition ${
                  isGroupDrop
                    ? 'ring-1 ring-[var(--accent)] bg-[var(--accent-soft)]/30 p-1.5 -m-1.5'
                    : ''
                }`}
              >
                <div className="flex items-center gap-2 py-0.5 select-none">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedGroups((prev) => ({
                        ...prev,
                        [grp.value]: !prev[grp.value],
                      }))
                    }
                    className="p-0.5 rounded hover:bg-[var(--kalem-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                  >
                    <ChevronRight
                      size={13}
                      className="transition-transform"
                      style={{ transform: isCollapsed ? 'rotate(0deg)' : 'rotate(90deg)' }}
                    />
                  </button>
                  <TagPill
                    label={isEmpty ? emptyGroupLabel : grp.value}
                    colors={isEmpty ? null : colors}
                    pill={groupProp.type === 'status'}
                  />
                  <span className="text-[11.5px] font-mono-code text-[var(--text-muted)]">
                    {grp.items.length}
                  </span>
                </div>

                {!isCollapsed && (
                  <div className="w-full border-t border-[var(--vsc-border)]/60 pt-0.5">
                    {grp.items.map((rec) => renderRow(rec, 0))}
                    {!readOnly && (
                      quickAddKey === grp.value ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void commitQuickAdd(
                              isEmpty
                                ? {}
                                : {
                                    [groupProp.type === 'tags'
                                      ? 'tags'
                                      : groupProp.key]:
                                      groupProp.type === 'multi_select' ||
                                      groupProp.type === 'tags'
                                        ? [grp.value]
                                        : grp.value,
                                  },
                              true
                            );
                          }}
                          className="px-2.5 py-1.5"
                        >
                          <input
                            autoFocus
                            type="text"
                            value={quickAddDraft}
                            onChange={(e) => setQuickAddDraft(e.target.value)}
                            onBlur={() => {
                              if (quickAddDraft.trim()) {
                                void commitQuickAdd(
                                  isEmpty
                                    ? {}
                                    : {
                                        [groupProp.type === 'tags'
                                          ? 'tags'
                                          : groupProp.key]:
                                          groupProp.type === 'multi_select' ||
                                          groupProp.type === 'tags'
                                            ? [grp.value]
                                            : grp.value,
                                      },
                                  false
                                );
                              } else {
                                setQuickAddKey(null);
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                setQuickAddKey(null);
                                setQuickAddDraft('');
                              }
                            }}
                            placeholder={
                              isEn
                                ? 'Type a title and press Enter…'
                                : 'Başlık yazıp Enter’a basın…'
                            }
                            className="w-full max-w-md px-2 py-1 rounded bg-[var(--vsc-elevated)] border border-[var(--accent)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                          />
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setQuickAddKey(grp.value);
                            setQuickAddDraft('');
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] flex items-center gap-1.5 cursor-pointer outline-none"
                        >
                          <Plus size={12} /> {isEn ? 'New record' : 'Yeni kayıt'}
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        {propertyEditPopoverEl}
        <BaseRecordContextMenu
          target={recordMenuTarget}
          isMembersBase={base.systemKind === 'members'}
          readOnly={readOnly}
          onClose={() => setRecordMenuTarget(null)}
          onOpenSidePeek={(id) =>
          onOpenRecordSidePeek
            ? onOpenRecordSidePeek(id)
            : onOpenRecord(id, { altKey: true } as React.MouseEvent)
        }
          onOpenFullPage={(id) =>
            onOpenRecordFull ? onOpenRecordFull(id) : workspaceOpenNote(id)
          }
          onRename={!readOnly && onRenameRecord ? (id) => setEditingRecordId(id) : undefined}
          onAddSubItem={!readOnly && subConfig.enabled ? startInlineSubItem : undefined}
          onEditCellProperty={
            !readOnly
              ? (p, anchorEl) => {
                  setEditingPropAnchor({ key: p.key, anchorEl });
                }
              : undefined
          }
          onCopyRow={(rec) => void copySingleRow(rec)}
        />
        {copyToastEl}
      </div>
    );
  }

  return (
    <div
      tabIndex={-1}
      onKeyDown={handleListKeyDown}
      className="w-full outline-none"
    >
      {rootRecords.length === 0 ? (
        <div className="py-8 text-center text-xs text-[var(--text-muted)]">
          {isEn ? 'No records in this view.' : 'Bu görünümde kayıt yok.'}
        </div>
      ) : (
        <div className="w-full">{rootRecords.map((rec) => renderRow(rec, 0))}</div>
      )}

      {!readOnly && (
        quickAddKey === '__flat__' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void commitQuickAdd({}, true);
            }}
            className="px-2.5 py-1.5 mt-0.5"
          >
            <input
              autoFocus
              type="text"
              value={quickAddDraft}
              onChange={(e) => setQuickAddDraft(e.target.value)}
              onBlur={() => {
                if (quickAddDraft.trim()) {
                  void commitQuickAdd({}, false);
                } else {
                  setQuickAddKey(null);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setQuickAddKey(null);
                  setQuickAddDraft('');
                }
              }}
              placeholder={
                isEn
                  ? 'Type a title and press Enter…'
                  : 'Başlık yazıp Enter’a basın…'
              }
              className="w-full max-w-md px-2 py-1 rounded bg-[var(--vsc-elevated)] border border-[var(--accent)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setQuickAddKey('__flat__');
              setQuickAddDraft('');
            }}
            className="w-full text-left px-2.5 py-1.5 mt-0.5 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] flex items-center gap-1.5 cursor-pointer outline-none"
          >
            <Plus size={12} /> {isEn ? 'New' : 'Yeni'}
          </button>
        )
      )}
      {propertyEditPopoverEl}
      <BaseRecordContextMenu
        target={recordMenuTarget}
        isMembersBase={base.systemKind === 'members'}
        readOnly={readOnly}
        onClose={() => setRecordMenuTarget(null)}
        onOpenSidePeek={(id) =>
          onOpenRecordSidePeek
            ? onOpenRecordSidePeek(id)
            : onOpenRecord(id, { altKey: true } as React.MouseEvent)
        }
        onOpenFullPage={(id) =>
          onOpenRecordFull ? onOpenRecordFull(id) : workspaceOpenNote(id)
        }
        onRename={!readOnly && onRenameRecord ? (id) => setEditingRecordId(id) : undefined}
        onAddSubItem={!readOnly && subConfig.enabled ? startInlineSubItem : undefined}
        onEditCellProperty={
          !readOnly
            ? (p, anchorEl) => {
                setEditingPropAnchor({ key: p.key, anchorEl });
              }
            : undefined
        }
        onCopyRow={(rec) => void copySingleRow(rec)}
      />
      {copyToastEl}
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconPickerPopover } from '@/components/common/IconPickerPopover';
import type {
  BaseCalculationType,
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
  canReparentRecord,
  collectSubtreeRecords,
  computeColumnCalculation,
  computeOptionRenameNotePatches,
  computeSubItemProgress,
  getNoteRelationRef,
  getRecordSubfolderLabel,
  isStatusOptionFinished,
  noteMatchesBase,
  renameOptionInBaseConfig,
  reorderTableColumnOrder,
  resolveSubItemConfig,
  resolveTableColumnOrder,
  toStringList,
} from '@shared/baseEngine';
import {
  buildCellTextGrid,
  buildClearCellPatch,
  copyGridToClipboard,
  formatCellValueForCopy,
  getCellRangeBounds,
  isCellInRangeBounds,
  parsePastedValueToPatch,
  parseTsvClipboard,
  type TableCellCoord,
} from '@shared/tableClipboard';
import {
  BasePropertyCell,
  PropertyTypeIcon,
  TagPill,
  getOptionColors,
} from './BasePropertyCell';
import { AddPropertyPopover, slugifyPropertyKey } from './AddPropertyPopover';
import { PropertyEditPopover } from './PropertyEditPopover';
import { BaseInlineTitleEditor } from './BaseInlineTitleEditor';
import { BaseDropdownSelect } from './BaseDropdownSelect';
import {
  BaseRecordContextMenu,
  type BaseRecordContextMenuTarget,
} from './BaseRecordContextMenu';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useContextMenu } from '@/context/ContextMenuContext';
import { AppIcon, getNoteFallbackIcon } from '@/components/common/AppIcon';
import { InlineLinkedText } from '@/components/common/InlineLinkedText';
import { InlineLinkInput } from '@/components/common/InlineLinkAutocomplete';
import { normalizeTagToken, stripInlineLinksToPlainText } from '@shared/frontmatter';
import { useI18n } from '@/lib/i18n';
import {
  BaseCalcPopoverButton,
  BaseColumnHeaderMenu,
  type ColumnMenuTarget,
} from './BaseColumnHeaderMenu';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardCopy,
  Copy,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  CornerLeftUp,
  Eye,
  EyeOff,
  GripVertical,
  PanelRightOpen,
  Pencil,
  Pin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';

const EMPTY_GROUP_KEY = '__empty__';

function defaultColumnWidth(prop: BasePropertyDef): number {
  if (prop.width && prop.width >= 90) return prop.width;
  switch (prop.type) {
    case 'multi_select':
    case 'relation':
    case 'tags':
      return 200;
    case 'text':
    case 'url':
    case 'email':
    case 'phone':
    case 'place':
    case 'files':
      return 185;
    case 'person':
    case 'created_by':
    case 'last_edited_by':
      return 155;
    case 'status':
      return 145;
    case 'date':
    case 'created_time':
    case 'last_edited_time':
      return 125;
    case 'priority':
    case 'select':
    case 'button':
    case 'rollup':
      return 125;
    case 'checkbox':
    case 'id':
      return 96;
    case 'number':
    case 'formula':
      return 115;
  }
}

interface BaseTableViewProps {
  base: BaseConfig;
  allBases: BaseConfig[];
  allNotes: NoteSummary[];
  /** All notes belonging to this Base prior to view filters (used to preserve filtered bridge ancestors) */
  baseNotes?: NoteSummary[];
  /** Active search text — when non-empty, matching parent rows auto-expand */
  searchQuery?: string;
  view: BaseViewConfig;
  records: NoteSummary[];
  visibleProps: BasePropertyDef[];
  inline?: boolean;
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
  onChangeView: (patch: Partial<BaseViewConfig>) => void;
  onFilterActivated?: (ruleId: string) => void;
}

export const BaseTableView: React.FC<BaseTableViewProps> = ({
  base,
  allBases,
  allNotes,
  baseNotes,
  searchQuery = '',
  view,
  records,
  visibleProps,
  inline = false,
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
  onFilterActivated,
}) => {
  const {
    onOpenNote: workspaceOpenNote,
    onDeleteNote,
    onDuplicateNote,
    members,
  } = useWorkspace();
  const { openContextMenu } = useContextMenu();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const altKeyLabel =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
      ? 'Option'
      : 'Alt';
  const emptyGroupLabel = isEn ? 'Empty' : 'Boş';
  const [recordMenuTarget, setRecordMenuTarget] =
    useState<BaseRecordContextMenuTarget | null>(null);
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [dragColKey, setDragColKey] = useState<string | null>(null);
  const [overColTarget, setOverColTarget] = useState<{
    key: string;
    placeAfter: boolean;
  } | null>(null);
  const [dragRowId, setDragRowId] = useState<string | null>(null);
  const dragRowIdRef = useRef<string | null>(null);
  const [dropTargetRowId, setDropTargetRowId] = useState<string | null>(null);
  const [dropTargetMode, setDropTargetMode] = useState<'above' | 'below' | 'nest'>('nest');
  const [dropTargetGroupVal, setDropTargetGroupVal] = useState<string | null>(null);
  const [dropOnRootActive, setDropOnRootActive] = useState(false);
  const [addingSubForId, setAddingSubForId] = useState<string | null>(null);
  const [subItemDraft, setSubItemDraft] = useState('');
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(() => new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkPropKey, setBulkPropKey] = useState<string>('');
  const [bulkValueDraft, setBulkValueDraft] = useState<string>('');
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null);
  const [activeCell, setActiveCell] = useState<TableCellCoord | null>(null);
  const [selectionAnchor, setSelectionAnchor] = useState<TableCellCoord | null>(null);
  const [isDraggingSelection, setIsDraggingSelection] = useState(false);
  const dragSelectStartRef = useRef<TableCellCoord | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const copyFeedbackTimerRef = useRef<number | null>(null);
  const [quickAddKey, setQuickAddKey] = useState<string | null>(null);
  const [quickAddDraft, setQuickAddDraft] = useState('');
  const [iconPickerTarget, setIconPickerTarget] = useState<{
    noteId: string;
    currentIcon?: string;
    rect: DOMRect;
  } | null>(null);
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
  const [titleWidth, setTitleWidth] = useState<number>(
    view.titleWidth ?? (inline ? 280 : 310)
  );
  useEffect(() => {
    if (typeof view.titleWidth === 'number' && view.titleWidth >= 140) {
      setTitleWidth(view.titleWidth);
    }
  }, [view.titleWidth]);
  const [liveColWidths, setLiveColWidths] = useState<Record<string, number>>({});
  const [colMenuTarget, setColMenuTarget] = useState<ColumnMenuTarget | null>(null);
  const [editingPropAnchor, setEditingPropAnchor] = useState<{
    key: string;
    anchorEl: HTMLElement | null;
  } | null>(null);
  const resizingRef = useRef(false);

  const canBulkMutate = !readOnly && base.systemKind !== 'members';

  const editableBulkProps = useMemo(
    () =>
      base.properties.filter(
        (p) =>
          p.type !== 'formula' &&
          p.type !== 'rollup' &&
          p.type !== 'button' &&
          p.type !== 'created_time' &&
          p.type !== 'created_by' &&
          p.type !== 'last_edited_time' &&
          p.type !== 'last_edited_by' &&
          p.type !== 'id'
      ),
    [base.properties]
  );

  const bulkSelectedProp = useMemo(
    () => editableBulkProps.find((p) => p.key === bulkPropKey) || null,
    [editableBulkProps, bulkPropKey]
  );

  const applyBulkPatch = (patch: Partial<NoteFrontmatter>) => {
    const ids = Array.from(selectedRowIds);
    for (const id of ids) {
      void onUpdateNoteFrontmatter(id, patch);
    }
  };

  const openBulkRowContextMenu = (e: React.MouseEvent) => {
    const count = selectedRowIds.size;
    const ids = Array.from(selectedRowIds);
    const items = [
      ...(bulkStatusProp && (bulkStatusProp.options?.length || 0) > 0
        ? (bulkStatusProp.options || []).slice(0, 6).map((opt) => ({
            id: `bulk-status-${opt.value}`,
            label: `${bulkStatusProp.label}: ${opt.value}`,
            onClick: () =>
              applyBulkPatch({
                [bulkStatusProp.key]: opt.value,
                ...(bulkStatusProp.type === 'status'
                  ? { done: isStatusOptionFinished(bulkStatusProp.options, opt.value) }
                  : {}),
              }),
          }))
        : []),
      ...(bulkStatusProp && (bulkStatusProp.options?.length || 0) > 0
        ? [{ id: 'bulk-div-1', divider: true }]
        : []),
      {
        id: 'bulk-copy-rows',
        label: isEn ? `Copy rows (${count})` : `Satırları kopyala (${count})`,
        icon: <ClipboardCopy size={13} />,
        onClick: () => {
          void copyCheckedRows();
        },
      },
      ...(onDuplicateNote
        ? [
            {
              id: 'bulk-duplicate',
              label: isEn ? `Duplicate (${count})` : `Çoğalt (${count})`,
              icon: <Copy size={13} />,
              onClick: () => {
                for (const id of ids) void onDuplicateNote(id);
              },
            },
          ]
        : []),
      {
        id: 'bulk-clear',
        label: isEn ? 'Clear selection' : 'Seçimi temizle',
        icon: <X size={13} />,
        onClick: () => {
          setSelectedRowIds(new Set());
          setConfirmBulkDelete(false);
        },
      },
      ...(onDeleteNote
        ? [
            { id: 'bulk-div-2', divider: true },
            {
              id: 'bulk-delete',
              label: isEn ? `Delete (${count})` : `Sil (${count})`,
              icon: <Trash2 size={13} />,
              danger: true,
              onClick: () => {
                setSelectedRowIds(new Set());
                setConfirmBulkDelete(false);
                for (const id of ids) void onDeleteNote(id);
              },
            },
          ]
        : []),
    ];
    openContextMenu(
      e,
      items,
      isEn ? `${count} items selected` : `${count} öğe seçili`
    );
  };

  // Prune stale selected row IDs when records change
  useEffect(() => {
    setSelectedRowIds((prev) => {
      if (prev.size === 0) return prev;
      const validIds = new Set(records.map((r) => r.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      }
      if (next.size === 0) setConfirmBulkDelete(false);
      return changed ? next : prev;
    });
  }, [records]);

  const toggleRowSelection = (noteId: string) => {
    setConfirmBulkDelete(false);
    setSelectedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(noteId)) next.delete(noteId);
      else next.add(noteId);
      return next;
    });
  };

  const toggleSelectAllRows = () => {
    setConfirmBulkDelete(false);
    if (selectedRowIds.size >= records.length && records.length > 0) {
      setSelectedRowIds(new Set());
    } else {
      setSelectedRowIds(new Set(records.map((r) => r.id)));
    }
  };

  const bulkStatusProp = useMemo(
    () =>
      base.properties.find((p) => p.type === 'status') ||
      base.properties.find((p) => p.type === 'select') ||
      base.properties.find((p) => p.type === 'priority') ||
      null,
    [base.properties]
  );

  const openColumnMenu = (
    e: React.MouseEvent,
    isTitle: boolean,
    propKey: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const isRightClick = e.type === 'contextmenu';
    if (isRightClick) {
      setColMenuTarget({ isTitle, propKey, x: e.clientX, y: e.clientY });
    } else {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      setColMenuTarget({ isTitle, propKey, x: rect.left, y: rect.bottom + 4 });
    }
  };

  // Sub-item hierarchy computation (multi-level, bidirectional, bridge-preserving)
  const subConfig = useMemo(
    () => resolveSubItemConfig(base, view, allBases),
    [base, view, allBases]
  );

  const {
    rootRecords: rawRootRecords,
    childrenByParent: rawChildrenByParent,
    descendantCountById,
    parentByChildId,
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

  const isSearching = Boolean(searchQuery.trim());
  const canDragReparent = !readOnly;
  const canDragRow = !readOnly;
  const isDraggingNestedRow = Boolean(dragRowId && parentByChildId.has(dragRowId));

  const hasAnyHierarchy = subConfig.enabled && childrenByParent.size > 0;
  const allParentsExpanded = useMemo(() => {
    if (!hasAnyHierarchy) return false;
    for (const parentId of childrenByParent.keys()) {
      if (!expandedParents[parentId]) return false;
    }
    return true;
  }, [hasAnyHierarchy, childrenByParent, expandedParents]);

  const toggleAllParents = () => {
    if (!hasAnyHierarchy) return;
    if (allParentsExpanded) {
      setExpandedParents({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const parentId of childrenByParent.keys()) {
      next[parentId] = true;
    }
    setExpandedParents(next);
  };

  // Optional Table Grouping (e.g. Group by Status, Priority, Project)
  const isFolderGrouped = view.tableGroupBy === FOLDER_GROUP_KEY;

  const tableGroupProp = useMemo(() => {
    if (!view.tableGroupBy || view.tableGroupBy === FOLDER_GROUP_KEY) return null;
    return base.properties.find((p) => p.key === view.tableGroupBy) || null;
  }, [base.properties, view.tableGroupBy]);

  const allGroupedSections = useMemo(() => {
    if (isFolderGrouped) {
      const bucketOrder: { value: string; color: string }[] = [];
      const buckets = new Map<string, NoteSummary[]>();
      for (const rec of rootRecords) {
        const subLabel = getRecordSubfolderLabel(rec, base) || EMPTY_GROUP_KEY;
        if (!buckets.has(subLabel)) {
          bucketOrder.push({ value: subLabel, color: 'slate' });
          buckets.set(subLabel, []);
        }
        buckets.get(subLabel)!.push(rec);
      }
      bucketOrder.sort((a, b) => {
        if (a.value === EMPTY_GROUP_KEY) return -1;
        if (b.value === EMPTY_GROUP_KEY) return 1;
        return a.value.localeCompare(b.value);
      });
      return bucketOrder.map((b) => ({
        ...b,
        items: buckets.get(b.value) || [],
      }));
    }

    if (!tableGroupProp) return null;

    const bucketOrder: { value: string; color: string }[] = [];
    const buckets = new Map<string, NoteSummary[]>();

    for (const opt of tableGroupProp.options || []) {
      bucketOrder.push(opt);
      buckets.set(opt.value, []);
    }

    const isMultiValuedGroup =
      tableGroupProp.type === 'multi_select' ||
      tableGroupProp.type === 'person' ||
      tableGroupProp.type === 'relation' ||
      tableGroupProp.type === 'tags';

    for (const rec of rootRecords) {
      const raw =
        tableGroupProp.type === 'tags'
          ? rec.tags
          : rec.frontmatter[tableGroupProp.key];
      const extracted = isMultiValuedGroup
        ? toStringList(raw)
        : Array.isArray(raw)
          ? toStringList(raw)
          : raw !== undefined && raw !== null && String(raw).trim() !== ''
            ? [String(raw)]
            : [];
      const groupKeys = extracted.length > 0 ? extracted : [EMPTY_GROUP_KEY];
      for (const gk of groupKeys) {
        if (!buckets.has(gk)) {
          bucketOrder.push({ value: gk, color: 'slate' });
          buckets.set(gk, []);
        }
        buckets.get(gk)!.push(rec);
      }
    }

    return bucketOrder.map((b) => ({
      ...b,
      items: buckets.get(b.value) || [],
    }));
  }, [isFolderGrouped, tableGroupProp, rootRecords, base]);

  const emptyGroupSectionCount = useMemo(
    () => (allGroupedSections ? allGroupedSections.filter((g) => g.items.length === 0).length : 0),
    [allGroupedSections]
  );

  const groupedSections = useMemo(() => {
    if (!allGroupedSections) return null;
    if (view.hideEmptyGroups) {
      return allGroupedSections.filter((g) => g.items.length > 0);
    }
    return allGroupedSections;
  }, [allGroupedSections, view.hideEmptyGroups]);

  const handleDropRowIntoGroup = async (noteId: string, groupValue: string) => {
    if (readOnly || !tableGroupProp) return;
    const isEmpty = groupValue === EMPTY_GROUP_KEY;
    const targetKey =
      tableGroupProp.type === 'tags' ? 'tags' : tableGroupProp.key;
    const nextVal = isEmpty
      ? null
      : tableGroupProp.type === 'multi_select' ||
          tableGroupProp.type === 'tags'
        ? [groupValue]
        : groupValue;
    await onUpdateNoteFrontmatter(noteId, {
      [targetKey]: nextVal,
      ...(tableGroupProp.type === 'status'
        ? {
            done: isEmpty
              ? false
              : isStatusOptionFinished(tableGroupProp.options, groupValue),
          }
        : {}),
    });
  };

  // If a newly created record enters inline edit inside a collapsed group, auto-expand that group
  useEffect(() => {
    if (!activeEditingId || !groupedSections) return;
    const ownerGroup = groupedSections.find((g) =>
      g.items.some((item) => item.id === activeEditingId)
    );
    if (ownerGroup && collapsedGroups[ownerGroup.value]) {
      setCollapsedGroups((prev) => ({ ...prev, [ownerGroup.value]: false }));
    }
  }, [activeEditingId, groupedSections, collapsedGroups]);

  // Column resize handler (persists width into base.properties)
  const startColumnResize = (
    e: React.MouseEvent,
    propKey: string | '__title__',
    currentWidth: number
  ) => {
    e.preventDefault();
    e.stopPropagation();
    resizingRef.current = true;
    const startX = e.clientX;
    let latestWidth = currentWidth;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: MouseEvent) => {
      if (!resizingRef.current) return;
      const minW = propKey === '__title__' ? 140 : 72;
      latestWidth = Math.max(currentWidth + (ev.clientX - startX), minW);
      if (propKey === '__title__') {
        setTitleWidth(latestWidth);
      } else {
        setLiveColWidths((prev) => ({ ...prev, [propKey]: latestWidth }));
      }
    };

    const onUp = () => {
      resizingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);

      if (propKey === '__title__' && latestWidth !== currentWidth) {
        onChangeView({ titleWidth: Math.round(latestWidth) });
      } else if (propKey !== '__title__' && latestWidth !== currentWidth) {
        onUpdateBase({
          ...base,
          properties: base.properties.map((p) =>
            p.key === propKey ? { ...p, width: Math.round(latestWidth) } : p
          ),
        });
        setLiveColWidths((prev) => {
          const next = { ...prev };
          delete next[propKey];
          return next;
        });
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const getColWidth = (prop: BasePropertyDef) =>
    liveColWidths[prop.key] ?? defaultColumnWidth(prop);

  // Unified ordered visible columns (Title + visible properties — supports properties left of Title!)
  const orderedColumns = useMemo(
    () =>
      resolveTableColumnOrder(
        base.properties,
        view.hiddenProperties,
        view.columnOrder
      ),
    [base.properties, view.hiddenProperties, view.columnOrder]
  );

  const titleColumnIndex = useMemo(() => {
    const idx = orderedColumns.findIndex((c) => c.kind === 'title');
    return idx >= 0 ? idx : 0;
  }, [orderedColumns]);

  // Flat ordered list of currently visible rows for spreadsheet range selection & copy/paste
  const flatVisibleRecords = useMemo(() => {
    const out: NoteSummary[] = [];
    const seen = new Set<string>();
    const visit = (rec: NoteSummary) => {
      if (seen.has(rec.id)) return;
      seen.add(rec.id);
      out.push(rec);
      const children = childrenByParent.get(rec.id) || [];
      const isExpanded = isSearching
        ? children.length > 0
        : (expandedParents[rec.id] ?? false);
      if (isExpanded) {
        for (const ch of children) visit(ch);
      }
    };
    if (tableGroupProp && groupedSections) {
      for (const grp of groupedSections) {
        if (collapsedGroups[grp.value]) continue;
        for (const rec of grp.items) visit(rec);
      }
    } else {
      for (const rec of rootRecords) visit(rec);
    }
    return out;
  }, [
    tableGroupProp,
    groupedSections,
    collapsedGroups,
    rootRecords,
    childrenByParent,
    expandedParents,
    isSearching,
  ]);

  const flatVisibleRowIds = useMemo(
    () => flatVisibleRecords.map((r) => r.id),
    [flatVisibleRecords]
  );

  const rowIndexById = useMemo(() => {
    const map = new Map<string, number>();
    flatVisibleRowIds.forEach((id, i) => map.set(id, i));
    return map;
  }, [flatVisibleRowIds]);

  const orderedColKeys = useMemo(
    () => orderedColumns.map((c) => c.key),
    [orderedColumns]
  );

  const colIndexByKey = useMemo(() => {
    const map = new Map<string, number>();
    orderedColKeys.forEach((k, i) => map.set(k, i));
    return map;
  }, [orderedColKeys]);

  const cellRangeBounds = useMemo(
    () =>
      getCellRangeBounds(
        selectionAnchor,
        activeCell,
        flatVisibleRowIds,
        orderedColKeys
      ),
    [selectionAnchor, activeCell, flatVisibleRowIds, orderedColKeys]
  );

  // Release drag-selection cleanly on pointer up anywhere in window
  useEffect(() => {
    const onMouseUp = () => {
      dragSelectStartRef.current = null;
      setIsDraggingSelection(false);
    };
    window.addEventListener('mouseup', onMouseUp);
    return () => window.removeEventListener('mouseup', onMouseUp);
  }, []);

  useEffect(() => {
    return () => {
      if (copyFeedbackTimerRef.current) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
    };
  }, []);

  const showCopyToast = useCallback((message: string) => {
    setCopyFeedback(message);
    if (copyFeedbackTimerRef.current) {
      window.clearTimeout(copyFeedbackTimerRef.current);
    }
    copyFeedbackTimerRef.current = window.setTimeout(() => {
      setCopyFeedback(null);
      copyFeedbackTimerRef.current = null;
    }, 1800);
  }, []);

  const copySingleCell = useCallback(
    async (note: NoteSummary, prop?: BasePropertyDef) => {
      const col = prop
        ? ({ kind: 'prop', key: prop.key, prop } as const)
        : ({ kind: 'title', key: 'title' } as const);
      const val = formatCellValueForCopy(note, col, base, allBases, allNotes);
      await copyGridToClipboard([[val]]);
      showCopyToast(
        isEn ? 'Copied cell' : 'Hücre kopyalandı'
      );
    },
    [base, allBases, allNotes, isEn, showCopyToast]
  );

  const copySingleRow = useCallback(
    async (note: NoteSummary) => {
      const grid = buildCellTextGrid([note], orderedColumns, base, allBases, allNotes);
      await copyGridToClipboard(grid);
      showCopyToast(isEn ? 'Copied row' : 'Satır kopyalandı');
    },
    [orderedColumns, base, allBases, allNotes, isEn, showCopyToast]
  );

  const copyCheckedRows = useCallback(async () => {
    const chosen = flatVisibleRecords.filter((r) => selectedRowIds.has(r.id));
    if (chosen.length === 0) return;
    const grid = buildCellTextGrid(chosen, orderedColumns, base, allBases, allNotes);
    await copyGridToClipboard(grid);
    showCopyToast(
      isEn
        ? `Copied ${chosen.length} row${chosen.length === 1 ? '' : 's'}`
        : `${chosen.length} satır kopyalandı`
    );
  }, [flatVisibleRecords, selectedRowIds, orderedColumns, base, allBases, allNotes, isEn, showCopyToast]);

  const copySelectedCells = useCallback(async () => {
    if (cellRangeBounds) {
      const targetRows = flatVisibleRecords.slice(
        cellRangeBounds.rowStart,
        cellRangeBounds.rowEnd + 1
      );
      const targetCols = orderedColumns.slice(
        cellRangeBounds.colStart,
        cellRangeBounds.colEnd + 1
      );
      const grid = buildCellTextGrid(targetRows, targetCols, base, allBases, allNotes);
      await copyGridToClipboard(grid);
      showCopyToast(
        cellRangeBounds.cellCount === 1
          ? isEn
            ? 'Copied cell'
            : 'Hücre kopyalandı'
          : isEn
            ? `Copied ${cellRangeBounds.cellCount} cells`
            : `${cellRangeBounds.cellCount} hücre kopyalandı`
      );
      return;
    }
    if (selectedRowIds.size > 0) {
      await copyCheckedRows();
    }
  }, [
    cellRangeBounds,
    flatVisibleRecords,
    orderedColumns,
    base,
    allBases,
    allNotes,
    isEn,
    showCopyToast,
    selectedRowIds.size,
    copyCheckedRows,
  ]);

  const pasteIntoActiveCell = useCallback(
    async (rawText: string) => {
      if (readOnly || base.systemKind === 'members') return;
      const parsed = parseTsvClipboard(rawText);
      if (parsed.length === 0) return;

      const startRow = cellRangeBounds
        ? cellRangeBounds.rowStart
        : activeCell
          ? rowIndexById.get(activeCell.rowId) ?? -1
          : -1;
      const startCol = cellRangeBounds
        ? cellRangeBounds.colStart
        : activeCell
          ? colIndexByKey.get(activeCell.colKey) ?? -1
          : -1;
      if (startRow < 0 || startCol < 0) return;

      const isSingleValue = parsed.length === 1 && parsed[0].length === 1;
      const fillRange = Boolean(
        isSingleValue && cellRangeBounds && cellRangeBounds.cellCount > 1
      );
      const rowSpan = fillRange ? cellRangeBounds!.rowCount : parsed.length;
      const colSpan = fillRange
        ? cellRangeBounds!.colCount
        : Math.max(...parsed.map((r) => r.length));

      const patchesByRecord = new Map<string, Partial<NoteFrontmatter>>();
      const renames: { noteId: string; title: string }[] = [];
      let updatedCells = 0;

      for (let r = 0; r < rowSpan; r++) {
        const rec = flatVisibleRecords[startRow + r];
        if (!rec) break;
        for (let c = 0; c < colSpan; c++) {
          const col = orderedColumns[startCol + c];
          if (!col) break;
          const val = fillRange
            ? parsed[0][0]
            : (parsed[r]?.[c] ?? '');
          if (col.kind === 'title') {
            const cleanTitle = val.trim();
            if (cleanTitle && onRenameRecord && cleanTitle !== rec.title) {
              renames.push({ noteId: rec.id, title: cleanTitle });
              updatedCells += 1;
            }
          } else {
            const patch = parsePastedValueToPatch(val, col.prop);
            if (patch) {
              patchesByRecord.set(rec.id, {
                ...(patchesByRecord.get(rec.id) || {}),
                ...patch,
              });
              updatedCells += 1;
            }
          }
        }
      }

      for (const [noteId, patch] of patchesByRecord.entries()) {
        await onUpdateNoteFrontmatter(noteId, patch);
      }
      for (const { noteId, title } of renames) {
        await onRenameRecord?.(noteId, title);
      }
      if (updatedCells > 0) {
        showCopyToast(
          isEn
            ? `Pasted ${updatedCells} cell${updatedCells === 1 ? '' : 's'}`
            : `${updatedCells} hücre yapıştırıldı`
        );
      }
    },
    [
      readOnly,
      base.systemKind,
      cellRangeBounds,
      activeCell,
      rowIndexById,
      colIndexByKey,
      flatVisibleRecords,
      orderedColumns,
      onRenameRecord,
      onUpdateNoteFrontmatter,
      isEn,
      showCopyToast,
    ]
  );

  const clearSelectedCells = useCallback(async () => {
    if (readOnly || base.systemKind === 'members' || !cellRangeBounds) return;
    const patchesByRecord = new Map<string, Partial<NoteFrontmatter>>();
    for (let r = cellRangeBounds.rowStart; r <= cellRangeBounds.rowEnd; r++) {
      const rec = flatVisibleRecords[r];
      if (!rec) continue;
      for (let c = cellRangeBounds.colStart; c <= cellRangeBounds.colEnd; c++) {
        const col = orderedColumns[c];
        if (!col || col.kind === 'title') continue;
        const patch = buildClearCellPatch(col.prop);
        if (patch) {
          patchesByRecord.set(rec.id, {
            ...(patchesByRecord.get(rec.id) || {}),
            ...patch,
          });
        }
      }
    }
    for (const [noteId, patch] of patchesByRecord.entries()) {
      await onUpdateNoteFrontmatter(noteId, patch);
    }
  }, [
    readOnly,
    base.systemKind,
    cellRangeBounds,
    flatVisibleRecords,
    orderedColumns,
    onUpdateNoteFrontmatter,
  ]);

  const handleCellMouseDown = (
    e: React.MouseEvent<HTMLTableCellElement>,
    rowId: string,
    colKey: string
  ) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'input, textarea, select, [contenteditable="true"], [data-cell-copy-btn="true"], [data-row-drag-handle="true"]'
      )
    ) {
      return;
    }
    if (e.shiftKey && (selectionAnchor || activeCell)) {
      e.preventDefault();
      if (!selectionAnchor && activeCell) setSelectionAnchor(activeCell);
      setActiveCell({ rowId, colKey });
      setFocusedRowId(rowId);
      return;
    }
    const coord: TableCellCoord = { rowId, colKey };
    setSelectionAnchor(coord);
    setActiveCell(coord);
    setFocusedRowId(rowId);
    dragSelectStartRef.current = coord;
  };

  const handleCellMouseEnter = (rowId: string, colKey: string) => {
    const start = dragSelectStartRef.current;
    if (!start) return;
    if (start.rowId !== rowId || start.colKey !== colKey) {
      if (!isDraggingSelection) setIsDraggingSelection(true);
      setActiveCell({ rowId, colKey });
      setFocusedRowId(rowId);
    }
  };

  const handleTableKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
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

    // Cmd/Ctrl + C: Copy active cell, cell range, or checked rows (unless native text is highlighted)
    if (isMod && e.key.toLowerCase() === 'c') {
      const nativeSelection = window.getSelection()?.toString() || '';
      if (nativeSelection.trim().length > 0) return;
      if (cellRangeBounds || selectedRowIds.size > 0) {
        e.preventDefault();
        void copySelectedCells();
      }
      return;
    }

    // Cmd/Ctrl + V: Paste TSV / plain text into active cell or selected range
    if (isMod && e.key.toLowerCase() === 'v') {
      if (!readOnly && activeCell && navigator.clipboard?.readText) {
        e.preventDefault();
        void navigator.clipboard
          .readText()
          .then((txt) => pasteIntoActiveCell(txt))
          .catch(() => {});
      }
      return;
    }

    // Cmd/Ctrl + A: Select all visible cells in table
    if (isMod && e.key.toLowerCase() === 'a') {
      if (flatVisibleRowIds.length > 0 && orderedColKeys.length > 0) {
        e.preventDefault();
        setSelectionAnchor({
          rowId: flatVisibleRowIds[0],
          colKey: orderedColKeys[0],
        });
        setActiveCell({
          rowId: flatVisibleRowIds[flatVisibleRowIds.length - 1],
          colKey: orderedColKeys[orderedColKeys.length - 1],
        });
      }
      return;
    }

    if (e.key === 'Escape') {
      if (selectedRowIds.size > 0 || focusedRowId || activeCell || selectionAnchor) {
        e.preventDefault();
        setSelectedRowIds(new Set());
        setConfirmBulkDelete(false);
        setFocusedRowId(null);
        setActiveCell(null);
        setSelectionAnchor(null);
      }
      return;
    }

    if (
      (e.key === 'Backspace' || e.key === 'Delete') &&
      cellRangeBounds &&
      !readOnly
    ) {
      e.preventDefault();
      void clearSelectedCells();
      return;
    }

    if (flatVisibleRowIds.length === 0 || orderedColKeys.length === 0) return;

    // Spreadsheet-style cell & range navigation with Arrow keys / Shift+Arrow / Tab
    if (
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'Tab'
    ) {
      e.preventDefault();
      const curRowIdx = activeCell
        ? (rowIndexById.get(activeCell.rowId) ?? 0)
        : focusedRowId
          ? (rowIndexById.get(focusedRowId) ?? -1)
          : -1;
      const curColIdx = activeCell
        ? (colIndexByKey.get(activeCell.colKey) ?? 0)
        : 0;

      let nextRowIdx = curRowIdx < 0 ? 0 : curRowIdx;
      let nextColIdx = curColIdx;

      if (e.key === 'ArrowUp') {
        nextRowIdx = curRowIdx <= 0 ? 0 : curRowIdx - 1;
      } else if (e.key === 'ArrowDown') {
        nextRowIdx =
          curRowIdx < flatVisibleRowIds.length - 1
            ? curRowIdx + 1
            : flatVisibleRowIds.length - 1;
      } else if (e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)) {
        if (curColIdx > 0) {
          nextColIdx = curColIdx - 1;
        } else if (e.key === 'Tab' && curRowIdx > 0) {
          nextRowIdx = curRowIdx - 1;
          nextColIdx = orderedColKeys.length - 1;
        }
      } else if (e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey)) {
        if (curColIdx < orderedColKeys.length - 1) {
          nextColIdx = curColIdx + 1;
        } else if (e.key === 'Tab' && curRowIdx < flatVisibleRowIds.length - 1) {
          nextRowIdx = curRowIdx + 1;
          nextColIdx = 0;
        }
      }

      const nextCoord: TableCellCoord = {
        rowId: flatVisibleRowIds[nextRowIdx],
        colKey: orderedColKeys[nextColIdx],
      };
      setActiveCell(nextCoord);
      if (!(e.shiftKey && e.key.startsWith('Arrow'))) {
        setSelectionAnchor(nextCoord);
      } else if (!selectionAnchor) {
        setSelectionAnchor(activeCell || nextCoord);
      }
      setFocusedRowId(nextCoord.rowId);
      return;
    }

    if (e.key === 'Enter') {
      const targetRowId = activeCell?.rowId || focusedRowId;
      if (targetRowId) {
        const activeTd = targetEl?.closest('td') as HTMLTableCellElement | null;
        const interactive = activeTd?.querySelector<HTMLElement>(
          'button, [role="button"], a'
        );
        if (interactive && interactive !== targetEl && activeCell?.colKey !== 'title') {
          e.preventDefault();
          interactive.click();
          return;
        }
        e.preventDefault();
        onOpenRecord(targetRowId);
      }
    } else if (e.key === 'F2' && (activeCell?.rowId || focusedRowId) && !readOnly && onRenameRecord) {
      e.preventDefault();
      setEditingRecordId(activeCell?.rowId || focusedRowId);
    }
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

  const handleColumnDrop = (
    e: React.DragEvent,
    targetKey: string,
    placeAfter: boolean
  ) => {
    e.preventDefault();
    const fromKey =
      dragColKey || e.dataTransfer.getData('text/kalem-col-key') || e.dataTransfer.getData('text/plain');
    setDragColKey(null);
    setOverColTarget(null);
    if (!fromKey || fromKey === targetKey) return;
    const nextOrder = reorderTableColumnOrder(
      base.properties,
      view.columnOrder,
      fromKey,
      targetKey,
      placeAfter
    );
    onChangeView({ columnOrder: nextOrder });
  };

  // Kalem Pro Frozen Columns sticky left offset calculation (works with arbitrary column order!)
  const frozenMeta = useMemo(() => {
    const offsets = new Map<string, number>();
    let lastFrozenKey: string | null = null;
    if (view.frozenColumnKey) {
      const targetIdx = orderedColumns.findIndex(
        (c) => c.key === view.frozenColumnKey
      );
      if (targetIdx !== -1) {
        let acc = 0;
        for (let i = 0; i <= targetIdx; i++) {
          const col = orderedColumns[i];
          offsets.set(col.key, acc);
          acc +=
            col.kind === 'title'
              ? titleWidth
              : (liveColWidths[col.prop.key] ?? defaultColumnWidth(col.prop));
        }
        lastFrozenKey = view.frozenColumnKey;
      }
    } else if (orderedColumns[0]?.kind === 'title') {
      // Default behavior when Title is leftmost column: keep Title softly sticky at left-0
      offsets.set('title', 0);
    }
    return { offsets, lastFrozenKey };
  }, [view.frozenColumnKey, orderedColumns, titleWidth, liveColWidths]);

  const showPageIcon = view.showPageIcon !== false;
  const wrapTitle = Boolean(view.wrapTitle);

  const buildSubItemOverrides = (parentRec: NoteSummary): Partial<NoteFrontmatter> => {
    const overrides: Partial<NoteFrontmatter> = {};
    const targetParentKey = subConfig.parentKey;
    if (targetParentKey) {
      const parentProp = base.properties.find((p) => p.key === targetParentKey);
      const parentRef = getNoteRelationRef(parentRec, allNotes);
      overrides[targetParentKey] = parentProp?.multiRelation
        ? [parentRef]
        : parentRef;
    }
    if (tableGroupProp && parentRec.frontmatter[tableGroupProp.key] !== undefined) {
      overrides[tableGroupProp.key] = parentRec.frontmatter[tableGroupProp.key];
    }
    if (parentRec.frontmatter._collection !== undefined) {
      overrides._collection = parentRec.frontmatter._collection;
    }
    return overrides;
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
    const overrides = buildSubItemOverrides(parentRec);
    setSubItemDraft('');
    if (!keepAdding) {
      setAddingSubForId(null);
    }
    await onCreateRecord(overrides, trimmed || 'New Page');
  };

  const handleReparentRow = async (childId: string, newParentRec: NoteSummary | null) => {
    let targetParentKey = subConfig.parentKey;
    let targetParentProp = targetParentKey
      ? base.properties.find((p) => p.key === targetParentKey)
      : undefined;

    if (!targetParentKey) {
      if (!newParentRec || readOnly) return;
      if (subConfig.availableProps.length > 0) {
        targetParentProp = subConfig.availableProps[0];
        targetParentKey = targetParentProp.key;
        onChangeView({ subItemProperty: targetParentKey });
      } else {
        const existingKeys = new Set(base.properties.map((p) => p.key));
        const parentKey = existingKeys.has('parent_task')
          ? `parent_item_${Date.now().toString().slice(-3)}`
          : 'parent_task';
        const subKey = existingKeys.has('sub_task')
          ? `sub_items_${Date.now().toString().slice(-3)}`
          : 'sub_task';
        const parentProp: BasePropertyDef = {
          key: parentKey,
          label: isEn ? 'Parent item' : 'Üst öğe',
          type: 'relation',
          relationTarget: base.id,
          multiRelation: true,
          pairedRelationKey: subKey,
        };
        const subProp: BasePropertyDef = {
          key: subKey,
          label: isEn ? 'Sub-items' : 'Alt öğeler',
          type: 'relation',
          relationTarget: base.id,
          multiRelation: true,
          pairedRelationKey: parentKey,
        };
        const nextHidden = Array.from(
          new Set([...view.hiddenProperties, parentKey, subKey])
        );
        const nextViews = base.views.map((v) =>
          v.id === view.id
            ? { ...v, subItemProperty: parentKey, hiddenProperties: nextHidden }
            : v
        );
        onUpdateBase({
          ...base,
          properties: [...base.properties, parentProp, subProp],
          views: nextViews,
        });
        onChangeView({ subItemProperty: parentKey, hiddenProperties: nextHidden });
        targetParentKey = parentKey;
        targetParentProp = parentProp;
      }
    }

    if (newParentRec && !canReparentRecord(childId, newParentRec.id, parentByChildId)) {
      return;
    }
    const parentRef = newParentRec ? getNoteRelationRef(newParentRec, allNotes) : '';
    const nextVal = newParentRec
      ? targetParentProp?.multiRelation
        ? [parentRef]
        : parentRef
      : null;
    if (newParentRec) {
      setExpandedParents((prev) => ({ ...prev, [newParentRec.id]: true }));
    }
    await onUpdateNoteFrontmatter(childId, { [targetParentKey]: nextVal });
  };

  const handleReorderRow = async (
    sourceId: string,
    targetRec: NoteSummary,
    position: 'above' | 'below'
  ) => {
    if (readOnly || sourceId === targetRec.id) return;
    const baseIds =
      view.tableRowOrder && view.tableRowOrder.length > 0
        ? [
            ...view.tableRowOrder.filter((id) => records.some((r) => r.id === id)),
            ...records.map((r) => r.id).filter((id) => !view.tableRowOrder!.includes(id)),
          ]
        : records.map((r) => r.id);

    const withoutSource = baseIds.filter((id) => id !== sourceId);
    const targetIdx = withoutSource.indexOf(targetRec.id);
    if (targetIdx === -1) {
      withoutSource.push(sourceId);
    } else {
      withoutSource.splice(position === 'above' ? targetIdx : targetIdx + 1, 0, sourceId);
    }

    onChangeView({
      tableRowOrder: withoutSource,
      ...(view.sorts.length > 0 ? { sorts: [] } : {}),
    });

    // If dragging across hierarchy levels (e.g. sub-item -> sibling of another parent/root), match target's parent
    if (subConfig.enabled && subConfig.parentKey) {
      const sourceParentId = parentByChildId.get(sourceId) || null;
      const targetParentId = parentByChildId.get(targetRec.id) || null;
      if (sourceParentId !== targetParentId) {
        const targetParentRec = targetParentId
          ? (baseNotes || records).find((n) => n.id === targetParentId) || null
          : null;
        await handleReparentRow(sourceId, targetParentRec);
      }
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
    const totalDescendants = descendantCountById.get(rec.id) ?? children.length;
    const isExpanded = isSearching
      ? hasChildren
      : (expandedParents[rec.id] ?? false);
    const isAddingSubHere = addingSubForId === rec.id;
    const isDimmed = dimmedIds.has(rec.id);
    const isDragSource = dragRowId === rec.id;
    const isDropHere = Boolean(
      canDragReparent && dragRowId && dragRowId !== rec.id && dropTargetRowId === rec.id
    );
    const isDropAbove = isDropHere && dropTargetMode === 'above';
    const isDropBelow = isDropHere && dropTargetMode === 'below';
    const isValidDropTarget = Boolean(
      isDropHere &&
        dropTargetMode === 'nest' &&
        canReparentRecord(dragRowId!, rec.id, parentByChildId)
    );
    const nextAncestors = new Set(ancestors || []);
    nextAncestors.add(rec.id);
    const indentPx = depth * 22;

    return (
      <React.Fragment key={rec.id}>
        <tr
          data-inline-base-record-id={rec.id}
          data-inline-base-record-kind="row"
          draggable={canDragRow && activeEditingId !== rec.id}
          onDragStart={(e) => {
            if (!canDragRow || activeEditingId === rec.id) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
              e.preventDefault();
              return;
            }
            e.stopPropagation();
            dragRowIdRef.current = rec.id;
            e.dataTransfer.setData('text/kalem-row-id', rec.id);
            e.dataTransfer.setData('text/plain', rec.id);
            e.dataTransfer.effectAllowed = 'move';
            window.requestAnimationFrame(() => setDragRowId(rec.id));
          }}
          onDragEnd={() => {
            dragRowIdRef.current = null;
            setDragRowId(null);
            setDropTargetRowId(null);
            setDropTargetGroupVal(null);
            setDropOnRootActive(false);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setColMenuTarget(null);
            if (canBulkMutate && selectedRowIds.size > 1 && selectedRowIds.has(rec.id)) {
              openBulkRowContextMenu(e);
              return;
            }
            setRecordMenuTarget({
              record: rec,
              x: e.clientX,
              y: e.clientY,
            });
          }}
          onDragOver={(e) => {
            const activeDragId = dragRowIdRef.current || dragRowId;
            if (!canDragReparent || !activeDragId || activeDragId === rec.id) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
            const nextMode: 'above' | 'below' | 'nest' =
              relY < 0.28
                ? 'above'
                : relY > 0.72
                  ? 'below'
                  : canReparentRecord(activeDragId, rec.id, parentByChildId)
                    ? 'nest'
                    : relY < 0.5
                      ? 'above'
                      : 'below';
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (dropTargetRowId !== rec.id) setDropTargetRowId(rec.id);
            if (dropTargetMode !== nextMode) setDropTargetMode(nextMode);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
            if (dropTargetRowId === rec.id) setDropTargetRowId(null);
          }}
          onDrop={(e) => {
            const sourceId =
              dragRowIdRef.current ||
              dragRowId ||
              e.dataTransfer.getData('text/kalem-row-id') ||
              e.dataTransfer.getData('text/plain');
            if (!canDragReparent || !sourceId || sourceId === rec.id) return;
            e.preventDefault();
            const mode = dropTargetMode;
            dragRowIdRef.current = null;
            setDragRowId(null);
            setDropTargetRowId(null);
            setDropOnRootActive(false);
            if (mode === 'above' || mode === 'below') {
              void handleReorderRow(sourceId, rec, mode);
            } else if (canReparentRecord(sourceId, rec.id, parentByChildId)) {
              void handleReparentRow(sourceId, rec);
            }
          }}
          className={`group/row border-b border-[var(--vsc-border)]/75 transition-colors ${
            isDropAbove
              ? 'border-t-2 border-t-[var(--accent)]'
              : isDropBelow
                ? 'border-b-2 border-b-[var(--accent)]'
                : ''
          } ${
            isValidDropTarget
              ? 'bg-[var(--accent-soft)] ring-1 ring-inset ring-[var(--accent)]'
              : selectedRowIds.has(rec.id)
                ? 'bg-[var(--accent-soft)]/50'
                : focusedRowId === rec.id || recordMenuTarget?.record.id === rec.id
                  ? 'bg-[var(--kalem-hover)]'
                  : 'hover:bg-[var(--kalem-hover)]'
          } ${isDragSource ? 'opacity-45' : ''} ${
            isDimmed ? 'opacity-55 hover:opacity-90' : ''
          }`}
        >
          {/* Ordered Columns (Title + Property Cells — supports properties left of Title!) */}
          {orderedColumns.map((col, colIdx) => {
            const rowIdx = rowIndexById.get(rec.id) ?? -1;
            const isCellActive =
              activeCell?.rowId === rec.id && activeCell?.colKey === col.key;
            const isCellSelected =
              rowIdx >= 0 && isCellInRangeBounds(rowIdx, colIdx, cellRangeBounds);
            const cellSelectionClasses = isCellActive
              ? 'ring-2 ring-inset ring-[var(--accent)] bg-[var(--accent-soft)]/30'
              : isCellSelected
                ? 'bg-[var(--accent-soft)]/45 ring-1 ring-inset ring-[var(--accent)]/35'
                : '';

            if (col.kind === 'title') {
              const titleFrozenLeft = frozenMeta.offsets.get('title');
              const isTitleFrozen = titleFrozenLeft !== undefined;
              return (
                <td
                  key="__title__"
                  onMouseDown={(e) => handleCellMouseDown(e, rec.id, 'title')}
                  onMouseEnter={() => handleCellMouseEnter(rec.id, 'title')}
                  style={{
                    minWidth: titleWidth,
                    ...(typeof view.titleWidth === 'number' ? { width: titleWidth } : {}),
                    ...(isTitleFrozen ? { left: titleFrozenLeft } : {}),
                  }}
                  className={`group/cell border-r border-[var(--vsc-border)]/75 py-2 px-3 align-middle transition-colors relative ${
                    isTitleFrozen
                      ? isValidDropTarget
                        ? 'sticky z-10 bg-[var(--accent-soft)]'
                        : 'sticky z-10 bg-[var(--vsc-editor-bg)] group-hover/row:bg-[var(--vsc-sidebar-bg)]'
                      : ''
                  } ${
                    frozenMeta.lastFrozenKey === 'title'
                      ? 'border-r-[var(--accent)]/45 shadow-[2px_0_6px_rgba(0,0,0,0.12)]'
                      : ''
                  } ${cellSelectionClasses}`}
                >
                  {/* Subtle vertical hierarchy guide lines for nested depths */}
                  {depth > 0 &&
                    Array.from({ length: depth }).map((_, levelIdx) => (
                      <span
                        key={levelIdx}
                        aria-hidden="true"
                        style={{ left: 10 + levelIdx * 22 + 7 }}
                        className="pointer-events-none absolute top-0 bottom-0 w-px bg-[var(--vsc-border)]/70"
                      />
                    ))}

                  <div
                    className="flex items-center gap-1 min-w-0 relative"
                    style={{ paddingLeft: indentPx }}
                  >
                    {canBulkMutate && (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={selectedRowIds.has(rec.id)}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleRowSelection(rec.id);
                        }}
                        className={`-ml-1 w-3.5 h-3.5 rounded-[3.5px] border flex items-center justify-center shrink-0 cursor-pointer outline-none transition ${
                          selectedRowIds.has(rec.id)
                            ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)] opacity-100'
                            : selectedRowIds.size > 0
                              ? 'border-[var(--vsc-border-strong)] bg-transparent opacity-65 hover:opacity-100'
                              : 'border-[var(--vsc-border-strong)] bg-transparent opacity-0 group-hover/row:opacity-65 hover:!opacity-100'
                        }`}
                        title={isEn ? 'Select row' : 'Satırı seç'}
                      >
                        {selectedRowIds.has(rec.id) && <Check size={9.5} strokeWidth={3} />}
                      </button>
                    )}

                    {canDragRow && (
                      <span
                        data-row-drag-handle="true"
                        draggable
                        onDragStart={(e) => {
                          e.stopPropagation();
                          dragRowIdRef.current = rec.id;
                          e.dataTransfer.setData('text/kalem-row-id', rec.id);
                          e.dataTransfer.setData('text/plain', rec.id);
                          e.dataTransfer.effectAllowed = 'move';
                          window.requestAnimationFrame(() => setDragRowId(rec.id));
                        }}
                        onDragEnd={() => {
                          dragRowIdRef.current = null;
                          setDragRowId(null);
                          setDropTargetRowId(null);
                          setDropTargetGroupVal(null);
                          setDropOnRootActive(false);
                        }}
                        title={
                          tableGroupProp
                            ? isEn
                              ? 'Drag to another group or row'
                              : 'Başka gruba veya satıra sürükle'
                            : isEn
                              ? 'Drag onto a row to nest as sub-item'
                              : 'Alt öğe yapmak için başka bir satırın üzerine sürükle'
                        }
                        className="opacity-0 group-hover/row:opacity-65 hover:!opacity-100 w-3.5 h-4 flex items-center justify-center text-[var(--text-muted)] cursor-grab active:cursor-grabbing shrink-0"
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
                        title={
                          hasChildren
                            ? isEn
                              ? totalDescendants > children.length
                                ? `${children.length} direct (${totalDescendants} total) sub-items`
                                : `${children.length} sub-item${children.length === 1 ? '' : 's'}`
                              : totalDescendants > children.length
                                ? `${children.length} doğrudan (toplam ${totalDescendants}) alt öğe`
                                : `${children.length} alt öğe`
                            : undefined
                        }
                      >
                        <ChevronRight
                          size={12}
                          className="transition-transform"
                          style={{ transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)' }}
                        />
                      </button>
                    )}

                    {onRenameRecord && activeEditingId === rec.id ? (
                      <div
                        className="flex items-center gap-1.5 min-w-0 flex-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {showPageIcon && (
                          <AppIcon
                            icon={rec.icon}
                            fallback={getNoteFallbackIcon(rec)}
                            size={13}
                            className="text-[var(--text-muted)] shrink-0"
                          />
                        )}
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
                        <button
                          type="button"
                          onClick={(e) => {
                            if (e.shiftKey || isDraggingSelection) {
                              e.preventDefault();
                              return;
                            }
                            setFocusedRowId(rec.id);
                            onOpenRecord(rec.id, e);
                          }}
                          onDoubleClick={(e) => {
                            if (!readOnly && onRenameRecord) {
                              e.stopPropagation();
                              setEditingRecordId(rec.id);
                            }
                          }}
                          className="flex items-center gap-1.5 text-left min-w-0 flex-1 outline-none cursor-pointer"
                          title={
                            rec.isUnresolved
                              ? `${stripInlineLinksToPlainText(rec.title)} (${
                                  isEn
                                    ? `Unresolved — click to create .md & open full page · ${altKeyLabel}+Click: side view`
                                    : `Çözümlenmemiş — açıldığında .md oluşturulur · ${altKeyLabel}+Tık: yan görünüm`
                                })`
                              : !readOnly && onRenameRecord
                                ? `${stripInlineLinksToPlainText(rec.title)} (${
                                    isEn
                                      ? `Click to open full page · ${altKeyLabel}+Click: side view · Double-click to rename`
                                      : `Tam sayfa açmak için tıkla · ${altKeyLabel}+Tık: yan görünüm · Yeniden adlandırmak için çift tıkla`
                                  })`
                                : stripInlineLinksToPlainText(rec.title)
                          }
                        >
                          {showPageIcon && (
                            <span
                              role={!readOnly ? 'button' : undefined}
                              onClick={(e) => {
                                if (readOnly) return;
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                setIconPickerTarget((curr) =>
                                  curr?.noteId === rec.id
                                    ? null
                                    : { noteId: rec.id, currentIcon: rec.icon, rect }
                                );
                              }}
                              title={!readOnly ? (isEn ? 'Change icon' : 'İkonu değiştir') : undefined}
                              className={`inline-flex items-center justify-center rounded p-0.5 shrink-0 ${
                                !readOnly ? 'hover:bg-[var(--vsc-hover)] cursor-pointer' : ''
                              }`}
                            >
                              <AppIcon
                                icon={rec.icon}
                                fallback={getNoteFallbackIcon(rec)}
                                size={13}
                                className="text-[var(--text-muted)]"
                              />
                            </span>
                          )}
                          <span
                            className={`font-medium text-[12.5px] group-hover/row:text-[var(--accent)] transition-colors ${
                              rec.isUnresolved
                                ? 'text-[var(--text-secondary)] border-b border-dashed border-[var(--text-muted)]/60'
                                : 'text-[var(--text-primary)]'
                            } ${
                              wrapTitle ? 'whitespace-normal break-words leading-snug' : 'truncate'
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
                              title={
                                isEn
                                  ? `${totalDescendants} sub-item${totalDescendants === 1 ? '' : 's'}`
                                  : `${totalDescendants} alt öğe`
                              }
                            >
                              {progress.hasCompletionProp
                                ? `${progress.done}/${progress.total}`
                                : children.length}
                            </span>
                          )}
                        </button>

                        {!readOnly && onRenameRecord && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingRecordId(rec.id);
                            }}
                            className="opacity-0 group-hover/row:opacity-100 p-1 rounded border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer outline-none transition-opacity shrink-0"
                            title={isEn ? 'Rename (F2)' : 'Yeniden adlandır (F2)'}
                          >
                            <Pencil size={10} />
                          </button>
                        )}

                        {/* Floating Overlay Row-Hover Actions (OPEN pill at far right) */}
                        <div className="pointer-events-none opacity-0 group-hover/row:opacity-100 group-hover/row:pointer-events-auto absolute right-0 top-1/2 -translate-y-1/2 flex items-center gap-1 pl-3 bg-gradient-to-l from-[var(--vsc-sidebar-bg)] via-[var(--vsc-sidebar-bg)]/95 to-transparent transition-opacity">
                          {!readOnly && subConfig.enabled && subConfig.parentKey && depth > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleReparentRow(rec.id, null);
                              }}
                              className="p-0.5 rounded border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                              title={isEn ? 'Move to top level' : 'Üst düzeye çıkar'}
                            >
                              <CornerLeftUp size={10} />
                            </button>
                          )}
                          {!readOnly && subConfig.enabled && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                startInlineSubItem(rec);
                              }}
                              className="px-1.5 py-0.5 rounded border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                              title={isEn ? 'Add sub-item' : 'Alt öğe ekle'}
                            >
                              {isEn ? '+ Sub' : '+ Alt'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenRecord(rec.id, e);
                            }}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[var(--vsc-border-strong)]/90 bg-[var(--vsc-elevated)] text-[10px] font-medium uppercase tracking-wide text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer outline-none"
                            title={
                              isEn
                                ? `Open full page (${altKeyLabel}+Click: side view)`
                                : `Tam sayfa aç (${altKeyLabel}+Tık: yan görünüm)`
                            }
                          >
                            <PanelRightOpen size={10} />
                            <span>{isEn ? 'Open' : 'Aç'}</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </td>
              );
            }

            const prop = col.prop;
            const w = getColWidth(prop);
            const frozenLeft = frozenMeta.offsets.get(prop.key);
            const isFrozen = frozenLeft !== undefined;
            const isLastFrozen = frozenMeta.lastFrozenKey === prop.key;
            return (
              <td
                key={prop.key}
                onMouseDown={(e) => handleCellMouseDown(e, rec.id, prop.key)}
                onMouseEnter={() => handleCellMouseEnter(rec.id, prop.key)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setColMenuTarget(null);
                  if (canBulkMutate && selectedRowIds.size > 1 && selectedRowIds.has(rec.id)) {
                    openBulkRowContextMenu(e);
                    return;
                  }
                  setRecordMenuTarget({
                    record: rec,
                    x: e.clientX,
                    y: e.clientY,
                    cellProp: { prop, anchorEl: e.currentTarget },
                  });
                }}
                style={{
                  minWidth: w,
                  ...(liveColWidths[prop.key] || prop.width ? { width: w } : {}),
                  ...(isFrozen ? { left: frozenLeft } : {}),
                }}
                className={`group/cell relative py-2 px-3 align-middle border-r border-[var(--vsc-border)]/55 ${
                  prop.wrap ? 'whitespace-normal break-words' : 'overflow-hidden whitespace-nowrap'
                } ${
                  isFrozen
                    ? 'sticky z-10 bg-[var(--vsc-editor-bg)] group-hover/row:bg-[var(--vsc-sidebar-bg)]'
                    : ''
                } ${
                  isLastFrozen
                    ? 'border-r-[var(--accent)]/45 shadow-[2px_0_6px_rgba(0,0,0,0.12)]'
                    : ''
                } ${cellSelectionClasses}`}
              >
                <button
                  type="button"
                  data-cell-copy-btn="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    void copySingleCell(rec, prop);
                  }}
                  title={isEn ? 'Copy cell value (⌘C)' : 'Hücre değerini kopyala (⌘C)'}
                  className="opacity-0 group-hover/cell:opacity-80 hover:!opacity-100 absolute right-1 top-1 z-10 p-0.5 rounded bg-[var(--vsc-elevated)]/90 border border-[var(--vsc-border-strong)]/70 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer outline-none transition-opacity"
                >
                  <ClipboardCopy size={10} />
                </button>
                <BasePropertyCell
                  note={rec}
                  prop={prop}
                  allNotes={allNotes}
                  suppressContextMenu
                  onUpdate={(patch) => onUpdateNoteFrontmatter(rec.id, patch)}
                  onAddOption={onAddOption}
                  onUpdateOptions={(propKey, nextOptions) => {
                    onUpdateBase({
                      ...base,
                      properties: base.properties.map((p) =>
                        p.key === propKey ? { ...p, options: nextOptions } : p
                      ),
                    });
                  }}
                  onRenameOption={(propKey, oldValue, newValue, nextOptions) => {
                    onUpdateBase(
                      renameOptionInBaseConfig(
                        base,
                        propKey,
                        nextOptions,
                        oldValue,
                        newValue
                      )
                    );
                    const baseNotes = allNotes.filter((n) => noteMatchesBase(n, base));
                    const patches = computeOptionRenameNotePatches(
                      baseNotes,
                      propKey,
                      prop.type,
                      oldValue,
                      newValue
                    );
                    for (const { noteId, patch } of patches) {
                      onUpdateNoteFrontmatter(noteId, patch);
                    }
                  }}
                  onEditProperty={(p, anchorEl) => {
                    setEditingPropAnchor({ key: p.key, anchorEl });
                  }}
                  onOpenNote={(id, e) => onOpenRecord(id, e)}
                />
              </td>
            );
          })}

          <td className="w-9" />
        </tr>

        {((isExpanded && hasChildren) || isAddingSubHere) && (
          <>
            {isExpanded && children.map((child) => renderRow(child, depth + 1, nextAncestors))}
            {/* Kalem-style inline "+ New sub-item" row aligned directly under the Title column */}
            <tr className="border-b border-[var(--vsc-border)]/55 hover:bg-[var(--kalem-hover)]/60 transition-colors">
              {titleColumnIndex > 0 && <td colSpan={titleColumnIndex} />}
              <td
                style={{
                  minWidth: titleWidth,
                  ...(typeof view.titleWidth === 'number' ? { width: titleWidth } : {}),
                  ...(frozenMeta.offsets.get('title') !== undefined
                    ? { left: frozenMeta.offsets.get('title') }
                    : {}),
                }}
                className={`${
                  frozenMeta.offsets.get('title') !== undefined
                    ? 'sticky z-10 bg-[var(--vsc-editor-bg)]'
                    : ''
                } py-1 px-2.5 relative`}
              >
                {Array.from({ length: depth + 1 }).map((_, levelIdx) => (
                  <span
                    key={levelIdx}
                    aria-hidden="true"
                    style={{ left: 10 + levelIdx * 22 + 7 }}
                    className="pointer-events-none absolute top-0 bottom-0 w-px bg-[var(--vsc-border)]/70"
                  />
                ))}
                <div style={{ paddingLeft: (depth + 1) * 22 + 16 }}>
                  {isAddingSubHere ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void commitInlineSubItem(rec, true);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <InlineLinkInput
                        autoFocus
                        type="text"
                        value={subItemDraft}
                        onChangeValue={setSubItemDraft}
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
                        className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-[var(--vsc-elevated)] border border-[var(--accent)] text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startInlineSubItem(rec)}
                      className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] py-0.5 cursor-pointer outline-none"
                    >
                      <Plus size={11} />
                      <span>{isEn ? 'New sub-item' : 'Yeni alt öğe'}</span>
                    </button>
                  )}
                </div>
              </td>
              <td colSpan={orderedColumns.length - titleColumnIndex} />
            </tr>
          </>
        )}
      </React.Fragment>
    );
  };

  const renderTableHeader = () => (
    <thead className="sticky top-0 z-20 bg-[var(--vsc-sidebar-bg)]">
      <tr className="text-[var(--text-secondary)] text-[11.5px]">
        {/* Unified Draggable Column Headers (Title + Properties — any property can be dragged left of Title!) */}
        {orderedColumns.map((col) => {
          const isTitle = col.kind === 'title';
          const colKey = col.key;
          const w = isTitle ? titleWidth : getColWidth(col.prop);
          const colSort = view.sorts.find((s) => s.property === colKey);
          const isDropLeft =
            overColTarget?.key === colKey &&
            !overColTarget.placeAfter &&
            dragColKey &&
            dragColKey !== colKey;
          const isDropRight =
            overColTarget?.key === colKey &&
            overColTarget.placeAfter &&
            dragColKey &&
            dragColKey !== colKey;
          const frozenLeft = frozenMeta.offsets.get(colKey);
          const isFrozen = frozenLeft !== undefined;
          const isLastFrozen = frozenMeta.lastFrozenKey === colKey;

          return (
            <th
              key={colKey}
              draggable={!readOnly}
              onContextMenu={(e) => {
                if (readOnly) return;
                openColumnMenu(e, isTitle, colKey);
              }}
              onDragStart={(e) => {
                if (readOnly || resizingRef.current) {
                  e.preventDefault();
                  return;
                }
                setDragColKey(colKey);
                e.dataTransfer.setData('text/kalem-col-key', colKey);
                e.dataTransfer.setData('text/plain', colKey);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                if (readOnly || !dragColKey || dragColKey === colKey) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                const rect = e.currentTarget.getBoundingClientRect();
                const placeAfter = e.clientX >= rect.left + rect.width / 2;
                if (
                  overColTarget?.key !== colKey ||
                  overColTarget.placeAfter !== placeAfter
                ) {
                  setOverColTarget({ key: colKey, placeAfter });
                }
              }}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                setOverColTarget((curr) => (curr?.key === colKey ? null : curr));
              }}
              onDrop={(e) => {
                if (readOnly) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const placeAfter = e.clientX >= rect.left + rect.width / 2;
                handleColumnDrop(e, colKey, placeAfter);
              }}
              onDragEnd={() => {
                setDragColKey(null);
                setOverColTarget(null);
              }}
              style={{
                minWidth: w,
                ...((isTitle ? typeof view.titleWidth === 'number' : Boolean(liveColWidths[col.prop.key] || col.prop.width))
                  ? { width: w }
                  : {}),
                ...(isFrozen ? { left: frozenLeft } : {}),
              }}
              title={
                isTitle
                  ? base.titleDescription ||
                    (isEn
                      ? 'Click or right-click for column settings · Drag to reorder'
                      : 'Sütun ayarları için tıkla veya sağ tıkla · Sıralamak için sürükle')
                  : col.prop.description ||
                    (isEn
                      ? 'Click or right-click to edit / calculate · Drag to reorder (even left of Title)'
                      : 'Düzenlemek / Hesaplamak için tıkla veya sağ tıkla · Sıralamak için sürükle (Başlık soluna da taşınabilir)')
              }
              className={`py-2.5 px-3 font-medium tracking-[0.01em] whitespace-nowrap select-none border-b border-r border-[var(--vsc-border)]/75 relative bg-[var(--vsc-sidebar-bg)] ${
                readOnly ? '' : 'cursor-grab active:cursor-grabbing hover:bg-[var(--kalem-hover)]'
              } transition-colors ${
                dragColKey === colKey ? 'opacity-40' : ''
              } ${isDropLeft ? 'border-l-2 border-l-[var(--accent)]' : ''} ${
                isDropRight ? 'border-r-2 border-r-[var(--accent)]' : ''
              } ${
                isFrozen ? 'sticky z-30 bg-[var(--vsc-sidebar-bg)]' : ''
              } ${
                isLastFrozen
                  ? 'border-r-[var(--accent)]/45 shadow-[2px_0_6px_rgba(0,0,0,0.12)]'
                  : ''
              }`}
            >
              {isTitle ? (
                <div className="flex items-center gap-1 min-w-0">
                  {canBulkMutate && records.length > 0 && (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={selectedRowIds.size === records.length && records.length > 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelectAllRows();
                      }}
                      className={`-ml-1 mr-0.5 w-3.5 h-3.5 rounded-[3.5px] border flex items-center justify-center shrink-0 cursor-pointer outline-none transition ${
                        selectedRowIds.size > 0
                          ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)] opacity-100'
                          : 'border-[var(--vsc-border-strong)] bg-transparent opacity-40 hover:opacity-100'
                      }`}
                      title={isEn ? 'Select all rows' : 'Tüm satırları seç'}
                    >
                      {selectedRowIds.size > 0 && <Check size={9.5} strokeWidth={3} />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      if (readOnly) return;
                      openColumnMenu(e, true, 'title');
                    }}
                    className={`flex-1 min-w-0 inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] outline-none text-left ${
                      readOnly ? 'cursor-default' : 'cursor-pointer'
                    }`}
                  >
                    <PropertyTypeIcon type="title" />
                    <span className="truncate">{base.titleLabel || (isEn ? 'Note' : 'Not')}</span>
                    {view.frozenColumnKey === 'title' && (
                      <Pin size={10} className="text-[var(--accent)] shrink-0" />
                    )}
                    {colSort?.direction === 'asc' && (
                      <ArrowUp size={11} className="text-[var(--text-primary)] shrink-0" />
                    )}
                    {colSort?.direction === 'desc' && (
                      <ArrowDown size={11} className="text-[var(--text-primary)] shrink-0" />
                    )}
                  </button>
                  {hasAnyHierarchy && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleAllParents();
                      }}
                      title={
                        allParentsExpanded
                          ? isEn
                            ? 'Collapse all sub-items'
                            : 'Tüm alt öğeleri daralt'
                          : isEn
                            ? 'Expand all sub-items'
                            : 'Tüm alt öğeleri genişlet'
                      }
                      className="p-0.5 rounded hover:bg-[var(--vsc-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none shrink-0"
                    >
                      {allParentsExpanded ? (
                        <ChevronsDownUp size={12} />
                      ) : (
                        <ChevronsUpDown size={12} />
                      )}
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    if (readOnly) return;
                    openColumnMenu(e, false, col.prop.key);
                  }}
                  className={`w-full inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] outline-none max-w-full text-left ${
                    readOnly ? 'cursor-default' : 'cursor-pointer'
                  }`}
                >
                  <PropertyTypeIcon type={col.prop.type} />
                  <span className="truncate">{col.prop.label}</span>
                  {view.frozenColumnKey === col.prop.key && (
                    <Pin size={10} className="text-[var(--accent)] shrink-0" />
                  )}
                  {colSort?.direction === 'asc' && (
                    <ArrowUp size={11} className="text-[var(--text-primary)] shrink-0" />
                  )}
                  {colSort?.direction === 'desc' && (
                    <ArrowDown size={11} className="text-[var(--text-primary)] shrink-0" />
                  )}
                </button>
              )}

              {/* Column Resize Handle */}
              {!readOnly && (
                <div
                  onMouseDown={(e) =>
                    startColumnResize(e, isTitle ? '__title__' : col.prop.key, w)
                  }
                  onClick={(e) => e.stopPropagation()}
                  title={isEn ? 'Resize column width' : 'Sütun genişliğini ayarla'}
                  className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-[var(--accent)]/50 transition-colors"
                />
              )}
            </th>
          );
        })}

        {/* + Add Column Header */}
        <th className="py-2 px-1.5 w-10 text-center bg-[var(--vsc-sidebar-bg)] border-b border-[var(--vsc-border)]/75">
          {!readOnly && (
            <AddPropertyPopover
              iconOnly
              existingKeys={base.properties.map((p) => p.key)}
              onCreateProperty={(newProp) =>
                onUpdateBase({
                  ...base,
                  properties: [...base.properties, newProp],
                })
              }
            />
          )}
        </th>
      </tr>
    </thead>
  );

  const renderFooter = (rowSubset: NoteSummary[]) => {
    const titleCalcType: BaseCalculationType =
      view.calculations?.['title'] ?? 'count';
    const titleProp: BasePropertyDef = {
      key: 'title',
      label: base.titleLabel || (isEn ? 'Note' : 'Not'),
      type: 'text',
    };
    const titleCalcResult = computeColumnCalculation(
      rowSubset,
      titleProp,
      titleCalcType
    );

    return (
      <tfoot className="bg-[var(--vsc-sidebar-bg)]/45">
        <tr className="text-[11px] text-[var(--text-muted)]">
          {orderedColumns.map((col) => {
            const frozenLeft = frozenMeta.offsets.get(col.key);
            const isFrozen = frozenLeft !== undefined;
            if (col.kind === 'title') {
              return (
                <td
                  key="__title__"
                  style={isFrozen ? { left: frozenLeft } : undefined}
                  className={`group/calc py-1.5 px-2.5 border-r border-[var(--vsc-border)]/40 ${
                    isFrozen ? 'sticky z-10 bg-[var(--vsc-editor-bg)]' : ''
                  }`}
                >
                  <BaseCalcPopoverButton
                    propType="title"
                    calcType={titleCalcType}
                    result={titleCalcResult}
                    onChange={(next) =>
                      onChangeView({
                        calculations: {
                          ...(view.calculations || {}),
                          title: next,
                        },
                      })
                    }
                  />
                </td>
              );
            }
            const prop = col.prop;
            const calcType = view.calculations?.[prop.key] || 'none';
            const result = computeColumnCalculation(rowSubset, prop, calcType);
            return (
              <td
                key={prop.key}
                style={isFrozen ? { left: frozenLeft } : undefined}
                className={`group/calc py-1.5 px-2 border-r border-[var(--vsc-border)]/40 ${
                  isFrozen ? 'sticky z-10 bg-[var(--vsc-editor-bg)]' : ''
                }`}
              >
                <BaseCalcPopoverButton
                  propType={prop.type}
                  calcType={calcType}
                  result={result}
                  onChange={(next) =>
                    onChangeView({
                      calculations: {
                        ...(view.calculations || {}),
                        [prop.key]: next,
                      },
                    })
                  }
                />
              </td>
            );
          })}
          <td />
        </tr>
      </tfoot>
    );
  };

  const activeEditProp = editingPropAnchor
    ? base.properties.find((p) => p.key === editingPropAnchor.key) || null
    : null;

  const columnHeaderMenuEl = (
    <>
      {colMenuTarget && (
        <BaseColumnHeaderMenu
          target={colMenuTarget}
          base={base}
          allBases={allBases}
          view={view}
          onClose={() => setColMenuTarget(null)}
          onUpdateBase={onUpdateBase}
          onChangeView={onChangeView}
          onFilterActivated={onFilterActivated}
        />
      )}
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
            onUpdateBase(
              renameOptionInBaseConfig(
                base,
                activeEditProp.key,
                nextOptions,
                oldVal,
                newVal
              )
            );
            const scopedNotes = allNotes.filter((n) => noteMatchesBase(n, base));
            const patches = computeOptionRenameNotePatches(
              scopedNotes,
              activeEditProp.key,
              activeEditProp.type,
              oldVal,
              newVal
            );
            for (const { noteId, patch } of patches) {
              void onUpdateNoteFrontmatter(noteId, patch);
            }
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
      )}
    </>
  );

  const rootPromoteDropBar = isDraggingNestedRow ? (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!dropOnRootActive) setDropOnRootActive(true);
      }}
      onDragLeave={() => setDropOnRootActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        const sourceId = dragRowId;
        setDragRowId(null);
        setDropTargetRowId(null);
        setDropOnRootActive(false);
        if (sourceId) {
          void handleReparentRow(sourceId, null);
        }
      }}
      className={`mb-2 px-3 py-1.5 rounded-md border border-dashed text-[11.5px] flex items-center justify-center gap-1.5 transition-colors ${
        dropOnRootActive
          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
          : 'border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)]/60 text-[var(--text-muted)]'
      }`}
    >
      <CornerLeftUp size={12} />
      <span>
        {isEn
          ? 'Drop here to promote sub-item to top level'
          : 'Üst düzeye çıkarmak için buraya bırak'}
      </span>
    </div>
  ) : null;

  const bulkSelectionBar =
    canBulkMutate && selectedRowIds.size > 0 ? (
      <div className="mb-2 px-3 py-1.5 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)]/55 flex items-center justify-between gap-2 flex-wrap text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[var(--accent)]">
            {isEn
              ? `${selectedRowIds.size} selected`
              : `${selectedRowIds.size} seçili`}
          </span>

          {bulkStatusProp && (bulkStatusProp.options?.length || 0) > 0 && (
            <BaseDropdownSelect
              value=""
              placeholder={
                isEn ? `Set ${bulkStatusProp.label}` : `${bulkStatusProp.label} ata`
              }
              options={(bulkStatusProp.options || []).map((opt) => ({
                value: opt.value,
                label: opt.value,
              }))}
              onChange={(val) => {
                if (!val) return;
                applyBulkPatch({
                  [bulkStatusProp.key]: val,
                  ...(bulkStatusProp.type === 'status'
                    ? { done: isStatusOptionFinished(bulkStatusProp.options, val) }
                    : {}),
                });
              }}
              triggerClassName="border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] py-0.5 text-[11.5px] text-[var(--text-primary)]"
            />
          )}

          {editableBulkProps.length > 0 && (
            <div className="inline-flex items-center gap-1">
              <BaseDropdownSelect
                value={bulkPropKey}
                placeholder={isEn ? 'Set property…' : 'Özellik ata…'}
                options={editableBulkProps.map((p) => ({
                  value: p.key,
                  label: p.label,
                }))}
                onChange={(val) => {
                  setBulkPropKey(val);
                  setBulkValueDraft('');
                }}
                triggerClassName="border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] py-0.5 text-[11.5px] text-[var(--text-primary)]"
              />
              {bulkSelectedProp && (
                <>
                  {bulkSelectedProp.options && bulkSelectedProp.options.length > 0 ? (
                    <BaseDropdownSelect
                      value=""
                      placeholder={isEn ? 'Choose value…' : 'Değer seç…'}
                      options={bulkSelectedProp.options.map((o) => ({
                        value: o.value,
                        label: o.value,
                      }))}
                      onChange={(val) => {
                        if (!val) return;
                        if (
                          bulkSelectedProp.type === 'multi_select' ||
                          bulkSelectedProp.type === 'tags'
                        ) {
                          const targetKey =
                            bulkSelectedProp.type === 'tags'
                              ? 'tags'
                              : bulkSelectedProp.key;
                          for (const id of Array.from(selectedRowIds)) {
                            const rec = records.find((r) => r.id === id);
                            const existing =
                              bulkSelectedProp.type === 'tags'
                                ? rec?.tags || []
                                : toStringList(rec?.frontmatter[bulkSelectedProp.key]);
                            if (!existing.some((e) => e.toLowerCase() === val.toLowerCase())) {
                              void onUpdateNoteFrontmatter(id, {
                                [targetKey]: [...existing, val],
                              });
                            }
                          }
                        } else {
                          applyBulkPatch({
                            [bulkSelectedProp.key]: val,
                            ...(bulkSelectedProp.type === 'status'
                              ? {
                                  done: isStatusOptionFinished(
                                    bulkSelectedProp.options,
                                    val
                                  ),
                                }
                              : {}),
                          });
                        }
                      }}
                      triggerClassName="border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] py-0.5 text-[11.5px] text-[var(--text-primary)]"
                    />
                  ) : bulkSelectedProp.type === 'checkbox' ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => applyBulkPatch({ [bulkSelectedProp.key]: true })}
                        className="px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-primary)] cursor-pointer outline-none"
                      >
                        {isEn ? 'Check' : 'İşaretle'}
                      </button>
                      <button
                        type="button"
                        onClick={() => applyBulkPatch({ [bulkSelectedProp.key]: false })}
                        className="px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-primary)] cursor-pointer outline-none"
                      >
                        {isEn ? 'Uncheck' : 'Kaldır'}
                      </button>
                    </div>
                  ) : bulkSelectedProp.type === 'person' ? (
                    <BaseDropdownSelect
                      value=""
                      placeholder={isEn ? 'Assign member…' : 'Üye ata…'}
                      options={members
                        .filter((m) => m.status !== 'archived' && m.status !== 'removed')
                        .map((m) => ({
                          value: m.name,
                          label: `${m.name} (@${m.handle})`,
                        }))}
                      onChange={(val) => {
                        if (!val) return;
                        applyBulkPatch({ [bulkSelectedProp.key]: val });
                      }}
                      triggerClassName="border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] py-0.5 text-[11.5px] text-[var(--text-primary)]"
                    />
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!bulkValueDraft.trim() && bulkSelectedProp.type !== 'text') return;
                        const targetKey =
                          bulkSelectedProp.type === 'tags'
                            ? 'tags'
                            : bulkSelectedProp.key;
                        const nextVal =
                          bulkSelectedProp.type === 'number'
                            ? Number(bulkValueDraft)
                            : bulkSelectedProp.type === 'tags'
                              ? bulkValueDraft
                                  .split(',')
                                  .map((s) => normalizeTagToken(s))
                                  .filter(Boolean)
                              : bulkValueDraft;
                        applyBulkPatch({ [targetKey]: nextVal });
                        setBulkValueDraft('');
                      }}
                      className="inline-flex items-center gap-1"
                    >
                      <input
                        type={
                          bulkSelectedProp.type === 'date'
                            ? 'date'
                            : bulkSelectedProp.type === 'number'
                              ? 'number'
                              : 'text'
                        }
                        value={bulkValueDraft}
                        onChange={(e) => setBulkValueDraft(e.target.value)}
                        placeholder={isEn ? 'Value…' : 'Değer…'}
                        className="w-28 px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="submit"
                        className="px-2 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer outline-none"
                      >
                        {isEn ? 'Apply' : 'Uygula'}
                      </button>
                    </form>
                  )}
                </>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => void copyCheckedRows()}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] hover:bg-[var(--vsc-hover)] text-[11px] font-medium text-[var(--text-primary)] cursor-pointer outline-none transition"
            title={isEn ? 'Copy selected rows as TSV (⌘C)' : 'Seçili satırları TSV olarak kopyala (⌘C)'}
          >
            <ClipboardCopy size={11} />
            <span>{isEn ? 'Copy' : 'Kopyala'}</span>
          </button>

          {onDuplicateNote && (
            <button
              type="button"
              onClick={() => {
                const ids = Array.from(selectedRowIds);
                for (const id of ids) void onDuplicateNote(id);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] hover:bg-[var(--vsc-hover)] text-[11px] font-medium text-[var(--text-primary)] cursor-pointer outline-none transition"
            >
              <Copy size={11} />
              <span>{isEn ? 'Duplicate' : 'Çoğalt'}</span>
            </button>
          )}

          {onDeleteNote && (
            confirmBulkDelete ? (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const ids = Array.from(selectedRowIds);
                    setSelectedRowIds(new Set());
                    setConfirmBulkDelete(false);
                    for (const id of ids) {
                      void onDeleteNote(id);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--crimson)] text-white text-[11px] font-medium cursor-pointer outline-none"
                >
                  <Trash2 size={11} />
                  <span>
                    {isEn
                      ? `Confirm delete (${selectedRowIds.size})`
                      : `Silmeyi onayla (${selectedRowIds.size})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmBulkDelete(false)}
                  className="px-1.5 py-0.5 rounded text-[11px] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                >
                  {isEn ? 'Cancel' : 'İptal'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmBulkDelete(true)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--crimson)]/40 text-[var(--crimson)] hover:bg-[var(--crimson-soft)] text-[11px] font-medium cursor-pointer outline-none transition"
              >
                <Trash2 size={11} />
                <span>{isEn ? 'Delete' : 'Sil'}</span>
              </button>
            )
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedRowIds(new Set());
            setConfirmBulkDelete(false);
          }}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
        >
          <X size={11} />
          <span>{isEn ? 'Clear' : 'Temizle'}</span>
        </button>
      </div>
    ) : null;

  const cellRangeBar =
    cellRangeBounds && cellRangeBounds.cellCount > 1 && selectedRowIds.size === 0 ? (
      <div className="mb-2 px-3 py-1.5 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[var(--accent)] font-mono-code">
            {cellRangeBounds.rowCount} × {cellRangeBounds.colCount}
          </span>
          <span className="text-[var(--text-secondary)]">
            {isEn
              ? `${cellRangeBounds.cellCount} cells selected`
              : `${cellRangeBounds.cellCount} hücre seçili`}
          </span>
          <button
            type="button"
            onClick={() => void copySelectedCells()}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] hover:bg-[var(--vsc-hover)] text-[11px] font-medium text-[var(--text-primary)] cursor-pointer outline-none transition"
          >
            <ClipboardCopy size={11} />
            <span>{isEn ? 'Copy (⌘C)' : 'Kopyala (⌘C)'}</span>
          </button>
          {!readOnly && base.systemKind !== 'members' && (
            <button
              type="button"
              onClick={() => void clearSelectedCells()}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none transition"
            >
              <Trash2 size={11} />
              <span>{isEn ? 'Clear' : 'Temizle'}</span>
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            setActiveCell(null);
            setSelectionAnchor(null);
          }}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
        >
          <X size={11} />
          <span>Esc</span>
        </button>
      </div>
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

  // ---------- GROUPED TABLE RENDERING (Exact Kalem Collapsible Groups) ----------
  if (tableGroupProp && groupedSections) {
    const canAddNewGroupOption =
      !readOnly &&
      (tableGroupProp.type === 'select' ||
        tableGroupProp.type === 'multi_select' ||
        tableGroupProp.type === 'status' ||
        tableGroupProp.type === 'priority');

    return (
      <div
        tabIndex={-1}
        onKeyDown={handleTableKeyDown}
        className={`${inline ? 'px-3 py-2.5 space-y-4' : 'space-y-5'} outline-none ${
          isDraggingSelection ? 'select-none' : ''
        }`}
      >
        {bulkSelectionBar}
        {cellRangeBar}
        {rootPromoteDropBar}
        {groupedSections.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--text-muted)]">
            {isEn ? 'No matching records found.' : 'Eşleşen kayıt bulunamadı.'}
          </div>
        ) : (
          groupedSections.map((grp) => {
            const isCollapsed = collapsedGroups[grp.value] ?? false;
            const isEmpty = grp.value === EMPTY_GROUP_KEY;
            const colors = getOptionColors(tableGroupProp.options, grp.value);
            const isGroupDropActive = dropTargetGroupVal === grp.value && Boolean(dragRowId);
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
                  const sourceId = dragRowId;
                  setDragRowId(null);
                  setDropTargetRowId(null);
                  setDropTargetGroupVal(null);
                  void handleDropRowIntoGroup(sourceId, grp.value);
                }}
                className={`space-y-1 rounded-md transition ${
                  isGroupDropActive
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
                    pill={tableGroupProp.type === 'status'}
                  />
                  <span className="text-[11.5px] font-mono-code text-[var(--text-muted)]">
                    {grp.items.length}
                  </span>
                </div>

                {!isCollapsed && (
                  <div className="w-full overflow-x-auto rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]">
                    <table className="terracota-base-table text-left text-xs">
                      {renderTableHeader()}
                      <tbody>
                        {grp.items.length === 0 ? (
                          <tr className="border-b border-[var(--vsc-border)]/40">
                            <td
                              colSpan={visibleProps.length + 2}
                              className="py-2 px-3 text-[11px] text-[var(--text-muted)]/75 italic"
                            >
                              {isEn
                                ? 'No items — drag a row here or click New record'
                                : 'Kayıt yok — bir satırı buraya sürükleyin veya Yeni kayıt ekleyin'}
                            </td>
                          </tr>
                        ) : (
                          grp.items.map((rec) => renderRow(rec, 0))
                        )}
                        {!readOnly && (
                          <tr className="border-b border-[var(--vsc-border)]/40">
                            <td
                              colSpan={visibleProps.length + 2}
                              className="py-1.5 px-2.5"
                            >
                              {quickAddKey === grp.value ? (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    void commitQuickAdd(
                                      isEmpty
                                        ? {}
                                        : {
                                            [tableGroupProp.key]:
                                              tableGroupProp.type === 'multi_select'
                                                ? [grp.value]
                                                : grp.value,
                                          },
                                      true
                                    );
                                  }}
                                  className="flex items-center gap-1.5 max-w-md"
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
                                                [tableGroupProp.key]:
                                                  tableGroupProp.type === 'multi_select'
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
                                    className="flex-1 px-2 py-0.5 rounded bg-[var(--vsc-elevated)] border border-[var(--accent)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                                  />
                                </form>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQuickAddKey(grp.value);
                                    setQuickAddDraft('');
                                  }}
                                  className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                                >
                                  <Plus size={12} /> {isEn ? 'New record' : 'Yeni kayıt'}
                                </button>
                              )}
                            </td>
                          </tr>
                        )}
                      </tbody>
                      {renderFooter(
                        collectSubtreeRecords(grp.items, childrenByParent, dimmedIds)
                      )}
                    </table>
                  </div>
                )}
              </div>
            );
          })
        )}

        <div className="pt-1 flex items-center gap-2 flex-wrap">
          {canAddNewGroupOption && (
            addingGroup ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const targetKey =
                    tableGroupProp.type === 'tags' ? 'tags' : tableGroupProp.key;
                  const clean =
                    tableGroupProp.type === 'tags'
                      ? normalizeTagToken(newGroupName)
                      : newGroupName.trim();
                  if (clean) {
                    const colors = ['blue', 'sage', 'ochre', 'plum', 'terracotta', 'crimson'];
                    const color = colors[(tableGroupProp.options?.length || 0) % colors.length];
                    onAddOption(tableGroupProp.key, { value: clean, color });
                    void onCreateRecord({
                      [targetKey]:
                        tableGroupProp.type === 'multi_select' ||
                        tableGroupProp.type === 'tags'
                          ? [clean]
                          : clean,
                    });
                  }
                  setNewGroupName('');
                  setAddingGroup(false);
                }}
                className="inline-flex items-center gap-1.5"
              >
                <input
                  autoFocus
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  onBlur={() => {
                    if (!newGroupName.trim()) setAddingGroup(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setNewGroupName('');
                      setAddingGroup(false);
                    }
                  }}
                  placeholder={isEn ? 'New group name...' : 'Yeni grup adı...'}
                  className="px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-md bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium cursor-pointer"
                >
                  {isEn ? 'Add' : 'Ekle'}
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setAddingGroup(true)}
                className="inline-flex items-center gap-1.5 px-1.5 py-1 rounded text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] cursor-pointer outline-none"
              >
                <Plus size={12} /> {isEn ? 'New group' : 'Yeni grup'}
              </button>
            )
          )}

          {emptyGroupSectionCount > 0 && (
            <button
              type="button"
              onClick={() => onChangeView({ hideEmptyGroups: !view.hideEmptyGroups })}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] cursor-pointer outline-none"
            >
              {view.hideEmptyGroups ? <Eye size={12} /> : <EyeOff size={12} />}
              <span>
                {view.hideEmptyGroups
                  ? isEn
                    ? `Show ${emptyGroupSectionCount} empty group${emptyGroupSectionCount === 1 ? '' : 's'}`
                    : `${emptyGroupSectionCount} boş grubu göster`
                  : isEn
                    ? `Hide empty (${emptyGroupSectionCount})`
                    : `Boşları gizle (${emptyGroupSectionCount})`}
              </span>
            </button>
          )}
        </div>
        {columnHeaderMenuEl}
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
          onCopyCellValue={(rec, prop) => void copySingleCell(rec, prop)}
          onCopyRow={(rec) => void copySingleRow(rec)}
        />
        {copyToastEl}
      </div>
    );
  }

  // ---------- FLAT KALEM TABLE RENDERING ----------
  return (
    <div
      tabIndex={-1}
      onKeyDown={handleTableKeyDown}
      className={`w-full outline-none ${isDraggingSelection ? 'select-none' : ''}`}
    >
      {bulkSelectionBar}
      {cellRangeBar}
      {rootPromoteDropBar}
      <div className="w-full overflow-x-auto rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]">
        <table className="terracota-base-table text-left text-xs">
        {renderTableHeader()}
        <tbody>
          {rootRecords.length === 0 ? (
            <tr className="border-b border-[var(--vsc-border)]/60">
              <td
                colSpan={visibleProps.length + 2}
                className="py-6 text-center text-xs text-[var(--text-muted)]"
              >
                {isEn ? 'No records in this view.' : 'Bu görünümde kayıt yok.'}
              </td>
            </tr>
          ) : (
            rootRecords.map((rec) => renderRow(rec, 0))
          )}

          {/* Inline + New Row (AppFlowy-style quick inline entry) */}
          {!readOnly && (
            <tr className="border-b border-[var(--vsc-border)]/60">
              <td colSpan={visibleProps.length + 2} className="py-1.5 px-2.5">
                {quickAddKey === '__flat__' ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void commitQuickAdd({}, true);
                    }}
                    className="flex items-center gap-1.5 max-w-md"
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
                      className="flex-1 px-2 py-0.5 rounded bg-[var(--vsc-elevated)] border border-[var(--accent)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                    />
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setQuickAddKey('__flat__');
                      setQuickAddDraft('');
                    }}
                    className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] py-0.5 cursor-pointer outline-none"
                  >
                    <Plus size={12} /> {isEn ? 'New' : 'Yeni'}
                  </button>
                )}
              </td>
            </tr>
          )}
        </tbody>
        {renderFooter(records)}
      </table>
      </div>
      {columnHeaderMenuEl}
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
        onCopyCellValue={(rec, prop) => void copySingleCell(rec, prop)}
        onCopyRow={(rec) => void copySingleRow(rec)}
      />
      {copyToastEl}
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

import React, { useEffect, useMemo, useState } from 'react';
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
  noteMatchesBase,
  renameOptionInBaseConfig,
  resolveSubItemConfig,
  toStringList,
} from '@shared/baseEngine';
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
import { ChevronRight, PanelRightOpen, Pencil, Plus } from 'lucide-react';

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

  const subConfig = useMemo(
    () => resolveSubItemConfig(base, view, allBases),
    [base, view, allBases]
  );

  const { rootRecords, childrenByParent, dimmedIds } = useMemo(
    () => buildBaseHierarchy(records, baseNotes, subConfig),
    [records, baseNotes, subConfig]
  );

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

    const propsToShow = visibleProps.filter(
      (p) => p.key !== groupProp?.key && hasValue(rec, p)
    );

    return (
      <React.Fragment key={rec.id}>
        <div
          data-inline-base-record-id={rec.id}
          data-inline-base-record-kind="row"
          onClick={(e) => {
            if (onRenameRecord && activeEditingId === rec.id) return;
            onOpenRecord(rec.id, e);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setRecordMenuTarget({
              record: rec,
              x: e.clientX,
              y: e.clientY,
            });
          }}
          style={{ paddingLeft: `${10 + depth * 20}px` }}
          className={`group/row w-full flex items-center justify-between gap-4 pr-2.5 py-1.5 rounded-md transition cursor-pointer border-b border-[var(--vsc-border)]/35 last:border-b-0 ${
            recordMenuTarget?.record.id === rec.id
              ? 'bg-[var(--kalem-hover)]'
              : 'hover:bg-[var(--kalem-hover)]'
          } ${isDimmed ? 'opacity-55 hover:opacity-90' : ''}`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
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

  if (groupProp && groupedSections) {
    return (
      <div className="w-full space-y-4">
        {groupedSections.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--text-muted)]">
            {isEn ? 'No matching records found.' : 'Eşleşen kayıt bulunamadı.'}
          </div>
        ) : (
          groupedSections.map((grp) => {
            const isCollapsed = collapsedGroups[grp.value] ?? false;
            const isEmpty = grp.value === EMPTY_GROUP_KEY;
            const colors = getOptionColors(groupProp.options, grp.value);
            return (
              <div key={grp.value} className="space-y-1">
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
                      <button
                        type="button"
                        onClick={() =>
                          onCreateRecord(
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
                                }
                          )
                        }
                        className="w-full text-left px-2.5 py-1.5 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] flex items-center gap-1.5 cursor-pointer outline-none"
                      >
                        <Plus size={12} /> {isEn ? 'New record' : 'Yeni kayıt'}
                      </button>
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
        />
      </div>
    );
  }

  return (
    <div className="w-full">
      {rootRecords.length === 0 ? (
        <div className="py-8 text-center text-xs text-[var(--text-muted)]">
          {isEn ? 'No records in this view.' : 'Bu görünümde kayıt yok.'}
        </div>
      ) : (
        <div className="w-full">{rootRecords.map((rec) => renderRow(rec, 0))}</div>
      )}

      {!readOnly && (
        <button
          type="button"
          onClick={() => onCreateRecord()}
          className="w-full text-left px-2.5 py-1.5 mt-0.5 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] flex items-center gap-1.5 cursor-pointer outline-none"
        >
          <Plus size={12} /> {isEn ? 'New' : 'Yeni'}
        </button>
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
      />
    </div>
  );
};

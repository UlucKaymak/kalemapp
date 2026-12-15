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
  getRecordSubfolderLabel,
  toStringList,
} from '@shared/baseEngine';
import { BasePropertyCell } from './BasePropertyCell';
import { BaseInlineTitleEditor } from './BaseInlineTitleEditor';
import { AppIcon } from '@/components/common/AppIcon';
import { useI18n } from '@/lib/i18n';
import {
  ExternalLink,
  Folder,
  Layers,
  PanelRightOpen,
  Plus,
  Search,
  X,
} from 'lucide-react';

const EMPTY_GROUP_KEY = '__empty__';

interface BasePanelViewProps {
  base: BaseConfig;
  allBases?: BaseConfig[];
  allNotes: NoteSummary[];
  searchQuery?: string;
  view: BaseViewConfig;
  records: NoteSummary[];
  visibleProps: BasePropertyDef[];
  readOnly?: boolean;
  onOpenRecord: (noteId: string, e?: React.MouseEvent) => void;
  onOpenRecordFull?: (noteId: string) => void;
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
  compact?: boolean;
}

interface PanelGroup {
  key: string;
  label: string;
  items: NoteSummary[];
}

function getDescriptionText(rec: NoteSummary, descPropKey?: string): string {
  if (descPropKey) {
    const raw = rec.frontmatter[descPropKey];
    if (typeof raw === 'string' && raw.trim()) return raw.trim();
  }
  for (const candidate of ['description', 'desc', 'summary', 'açıklama']) {
    const val = rec.frontmatter[candidate];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return rec.excerpt?.trim() || '';
}

export const BasePanelView: React.FC<BasePanelViewProps> = ({
  base,
  allBases = [],
  allNotes,
  searchQuery = '',
  view,
  records,
  visibleProps,
  readOnly = false,
  onOpenRecord,
  onOpenRecordFull,
  onRenameRecord,
  editingRecordId,
  onEditingRecordChange,
  onUpdateNoteFrontmatter,
  onCreateRecord,
  onAddOption,
  compact = false,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [localQuery, setLocalQuery] = useState('');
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

  // Determine grouping property: view.groupBy -> view.tableGroupBy -> base.groupBy -> first select/status/tags prop
  const effectiveGroupKey = useMemo(() => {
    const explicit = view.groupBy || view.tableGroupBy || base.groupBy;
    if (explicit) return explicit;
    const fallbackProp = base.properties.find(
      (p) =>
        p.type === 'select' ||
        p.type === 'status' ||
        p.type === 'priority' ||
        p.type === 'multi_select' ||
        p.type === 'tags'
    );
    return fallbackProp?.key || null;
  }, [view.groupBy, view.tableGroupBy, base.groupBy, base.properties]);

  const isFolderGrouped = effectiveGroupKey === FOLDER_GROUP_KEY;

  const groupProp = useMemo(() => {
    if (!effectiveGroupKey || effectiveGroupKey === FOLDER_GROUP_KEY) return null;
    return base.properties.find((p) => p.key === effectiveGroupKey) || null;
  }, [base.properties, effectiveGroupKey]);

  // Identify description property so we render it under the title rather than as a right-hand cell
  const descProp = useMemo(
    () =>
      visibleProps.find((p) =>
        ['description', 'desc', 'summary', 'açıklama'].includes(p.key.toLowerCase())
      ) || null,
    [visibleProps]
  );

  // Properties rendered on the right side of each setting-style row
  const controlProps = useMemo(
    () =>
      visibleProps.filter(
        (p) => p.key !== effectiveGroupKey && p.key !== descProp?.key
      ),
    [visibleProps, effectiveGroupKey, descProp]
  );

  const normalizedQuery = (localQuery || searchQuery).trim().toLowerCase();

  const matchesLocalQuery = (rec: NoteSummary) => {
    if (!normalizedQuery) return true;
    if (rec.title.toLowerCase().includes(normalizedQuery)) return true;
    const desc = getDescriptionText(rec, descProp?.key);
    if (desc.toLowerCase().includes(normalizedQuery)) return true;
    for (const p of controlProps) {
      const val = rec.frontmatter[p.key];
      if (val !== undefined && val !== null && String(val).toLowerCase().includes(normalizedQuery)) {
        return true;
      }
    }
    return false;
  };

  const groups: PanelGroup[] = useMemo(() => {
    if (isFolderGrouped) {
      const buckets = new Map<string, NoteSummary[]>();
      const order: string[] = [];
      for (const rec of records) {
        if (!matchesLocalQuery(rec)) continue;
        const sub = getRecordSubfolderLabel(rec, base) || EMPTY_GROUP_KEY;
        if (!buckets.has(sub)) {
          order.push(sub);
          buckets.set(sub, []);
        }
        buckets.get(sub)!.push(rec);
      }
      order.sort((a, b) => {
        if (a === EMPTY_GROUP_KEY) return -1;
        if (b === EMPTY_GROUP_KEY) return 1;
        return a.localeCompare(b);
      });
      return order.map((k) => ({
        key: k,
        label: k === EMPTY_GROUP_KEY ? (isEn ? 'Root' : 'Kök') : k,
        items: buckets.get(k) || [],
      }));
    }

    if (!groupProp) {
      const filtered = records.filter(matchesLocalQuery);
      return [
        {
          key: '__all__',
          label: isEn ? 'All Items' : 'Tüm Öğeler',
          items: filtered,
        },
      ];
    }

    const order: { key: string; label: string }[] = [];
    const buckets = new Map<string, NoteSummary[]>();

    for (const opt of groupProp.options || []) {
      order.push({ key: opt.value, label: opt.value });
      buckets.set(opt.value, []);
    }

    const isMulti =
      groupProp.type === 'multi_select' ||
      groupProp.type === 'person' ||
      groupProp.type === 'relation' ||
      groupProp.type === 'tags';

    for (const rec of records) {
      if (!matchesLocalQuery(rec)) continue;
      const raw = rec.frontmatter[groupProp.key];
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
          order.push({
            key: k,
            label: k === EMPTY_GROUP_KEY ? (isEn ? 'Uncategorized' : 'Kategorisiz') : k,
          });
          buckets.set(k, []);
        }
        buckets.get(k)!.push(rec);
      }
    }

    const result = order
      .map((o) => ({
        key: o.key,
        label: o.label,
        items: buckets.get(o.key) || [],
      }))
      .filter((g) => (view.hideEmptyGroups || normalizedQuery ? g.items.length > 0 : g.key !== EMPTY_GROUP_KEY || g.items.length > 0));

    if (result.length === 0 && !normalizedQuery) {
      return [
        {
          key: '__all__',
          label: isEn ? 'All Items' : 'Tüm Öğeler',
          items: [],
        },
      ];
    }
    return result;
  }, [
    isFolderGrouped,
    groupProp,
    records,
    base,
    isEn,
    view.hideEmptyGroups,
    normalizedQuery,
    descProp,
    controlProps,
  ]);

  const [activeGroupKey, setActiveGroupKey] = useState<string>(
    groups[0]?.key || '__all__'
  );

  useEffect(() => {
    if (groups.length > 0 && !groups.some((g) => g.key === activeGroupKey)) {
      setActiveGroupKey(groups[0].key);
    }
  }, [groups, activeGroupKey]);

  const activeGroup = groups.find((g) => g.key === activeGroupKey) || groups[0] || null;

  const handleCreateInGroup = () => {
    if (readOnly) return;
    const overrides: Partial<NoteFrontmatter> = {};
    if (
      groupProp &&
      activeGroup &&
      activeGroup.key !== EMPTY_GROUP_KEY &&
      activeGroup.key !== '__all__'
    ) {
      const isMulti =
        groupProp.type === 'multi_select' ||
        groupProp.type === 'person' ||
        groupProp.type === 'tags';
      overrides[groupProp.key] = isMulti ? [activeGroup.key] : activeGroup.key;
    }
    void onCreateRecord(overrides);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0 bg-[var(--vsc-editor-bg)] overflow-hidden">
      {/* Top Panel Search Bar */}
      <div
        className={`shrink-0 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/40 flex items-center justify-between gap-3 ${
          compact ? 'px-3 py-2' : 'px-6 py-2.5'
        }`}
      >
        <div className="relative flex-1 max-w-[420px]">
          <Search
            size={13}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
          />
          <input
            type="text"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && localQuery) {
                e.stopPropagation();
                setLocalQuery('');
              }
            }}
            placeholder={
              isEn ? 'Search items in panel...' : 'Panel öğelerinde ara...'
            }
            className="w-full pl-8 pr-7 py-1 rounded-[2px] border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
          />
          {localQuery && (
            <button
              type="button"
              onClick={() => setLocalQuery('')}
              aria-label={isEn ? 'Clear search' : 'Aramayı temizle'}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded-[2px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
        </div>

        {!readOnly && (
          <button
            type="button"
            onClick={handleCreateInGroup}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-[12px] text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            <Plus size={13} />
            <span>{isEn ? 'New Item' : 'Yeni Öğe'}</span>
          </button>
        )}
      </div>

      {/* Split Category Nav + Settings-Style Rows */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Category Rail */}
        <nav
          className={`${
            compact ? 'w-[165px]' : 'w-[215px]'
          } shrink-0 border-r border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/30 overflow-y-auto p-2 flex flex-col gap-0.5 select-none`}
        >
          {groups.map((grp) => {
            const active = activeGroup?.key === grp.key;
            return (
              <button
                key={grp.key}
                type="button"
                onClick={() => setActiveGroupKey(grp.key)}
                className={`relative flex items-center gap-2 px-2.5 py-1.5 rounded-[2px] text-[12.5px] text-left cursor-pointer ${
                  active
                    ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]/60 hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1 bottom-1 w-[2px] bg-[var(--accent)]"
                  />
                )}
                {isFolderGrouped ? (
                  <Folder size={13} className="shrink-0 text-[var(--text-muted)]" />
                ) : (
                  <Layers size={13} className="shrink-0 text-[var(--text-muted)]" />
                )}
                <span className="truncate flex-1">{grp.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-[2px] text-[10.5px] leading-none shrink-0 ${
                    normalizedQuery && grp.items.length > 0
                      ? 'bg-[var(--accent)]/15 text-[var(--accent)] font-medium'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {grp.items.length}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Right Content Rows */}
        <div
          className={`flex-1 overflow-y-auto min-w-0 ${
            compact ? 'p-3 space-y-2.5' : 'px-6 py-5 space-y-3'
          }`}
        >
          {activeGroup ? (
            <>
              <div className="flex items-center justify-between gap-3 pb-2 border-b border-[var(--vsc-border)]">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                    {activeGroup.label}
                  </h3>
                  <span className="text-[11px] font-mono-code text-[var(--text-muted)]">
                    ({activeGroup.items.length})
                  </span>
                </div>
              </div>

              {activeGroup.items.length === 0 ? (
                <div className="py-10 px-4 text-center rounded-[2px] border border-dashed border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)]/30">
                  <p className="text-[12.5px] text-[var(--text-muted)]">
                    {normalizedQuery
                      ? isEn
                        ? 'No items match your search.'
                        : 'Aramanızla eşleşen öğe bulunamadı.'
                      : isEn
                        ? 'No items in this category yet.'
                        : 'Bu kategoride henüz öğe yok.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {activeGroup.items.map((rec) => {
                    const desc = getDescriptionText(rec, descProp?.key);
                    const isEditing = activeEditingId === rec.id;

                    return (
                      <div
                        key={rec.id}
                        className="group flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-[2px] border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50 hover:border-[var(--vsc-border-strong)]"
                      >
                        {/* Left: Icon + Title + Description */}
                        <div className="min-w-[200px] flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <AppIcon
                              icon={rec.icon}
                              fallback="file-text"
                              size={14}
                              className="text-[var(--text-secondary)] shrink-0"
                            />
                            {isEditing && onRenameRecord ? (
                              <BaseInlineTitleEditor
                                initialTitle={rec.title}
                                onCommit={async (next) => {
                                  await onRenameRecord(rec.id, next);
                                  setEditingRecordId(null);
                                }}
                                onCancel={() => setEditingRecordId(null)}
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => onOpenRecord(rec.id, e)}
                                className="text-[13px] font-medium text-[var(--text-primary)] hover:text-[var(--accent)] text-left truncate cursor-pointer"
                              >
                                {rec.title}
                              </button>
                            )}

                            <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => onOpenRecord(rec.id, e)}
                                title={isEn ? 'Open in Side Peek' : 'Yan panelde aç'}
                                className="p-1 rounded-[2px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
                              >
                                <PanelRightOpen size={12} />
                              </button>
                              {onOpenRecordFull && (
                                <button
                                  type="button"
                                  onClick={() => onOpenRecordFull(rec.id)}
                                  title={isEn ? 'Open full page' : 'Tam sayfa aç'}
                                  className="p-1 rounded-[2px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
                                >
                                  <ExternalLink size={12} />
                                </button>
                              )}
                            </div>
                          </div>

                          {desc && (
                            <p className="mt-0.5 pl-[22px] text-[12px] text-[var(--text-secondary)] leading-snug line-clamp-2">
                              {desc}
                            </p>
                          )}
                        </div>

                        {/* Right: Inline Property Controls */}
                        {controlProps.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {controlProps.map((prop) => {
                              if (prop.type === 'checkbox') {
                                const checked = Boolean(rec.frontmatter[prop.key]);
                                return (
                                  <label
                                    key={prop.key}
                                    className="inline-flex items-center gap-2 cursor-pointer select-none"
                                    title={prop.label || prop.key}
                                  >
                                    {controlProps.length > 1 && (
                                      <span className="text-[11px] text-[var(--text-muted)]">
                                        {prop.label || prop.key}
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      role="switch"
                                      aria-checked={checked}
                                      disabled={readOnly}
                                      onClick={() => {
                                        if (readOnly) return;
                                        void onUpdateNoteFrontmatter(rec.id, {
                                          [prop.key]: !checked,
                                        });
                                      }}
                                      className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-[2px] border cursor-pointer disabled:opacity-50 ${
                                        checked
                                          ? 'bg-[var(--accent)] border-[var(--accent)]'
                                          : 'bg-[var(--vsc-editor-bg)] border-[var(--vsc-border-strong)]'
                                      }`}
                                    >
                                      <span
                                        className={`inline-block h-3 w-3 rounded-[1px] bg-white ${
                                          checked ? 'translate-x-[16px]' : 'translate-x-[2px]'
                                        }`}
                                      />
                                    </button>
                                  </label>
                                );
                              }

                              return (
                                <div
                                  key={prop.key}
                                  className="min-w-[110px] max-w-[200px] rounded-[2px] border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] px-1.5 py-0.5"
                                  title={prop.label || prop.key}
                                >
                                  <BasePropertyCell
                                    note={rec}
                                    prop={prop}
                                    allNotes={allNotes}
                                    suppressContextMenu
                                    onUpdate={(patch) =>
                                      onUpdateNoteFrontmatter(rec.id, patch)
                                    }
                                    onAddOption={onAddOption}
                                    onOpenNote={(id) => onOpenRecord(id)}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};

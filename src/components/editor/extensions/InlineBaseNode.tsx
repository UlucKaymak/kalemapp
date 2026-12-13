import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React, { useMemo, useState } from 'react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { applyBaseFiltersAndSorts } from '@shared/baseEngine';
import type { BaseFilterRule, BaseOption, NoteFrontmatter } from '@shared/types';
import { BasePropertyCell, getOptionColors } from '@/components/database/BasePropertyCell';
import {
  FilterSortTriggers,
  toggleColumnSort,
} from '@/components/database/BaseFilterSortBar';
import { BaseViewsBar } from '@/components/database/BaseViewsBar';
import {
  BasePropertiesTrigger,
  reorderBaseProperties,
} from '@/components/database/BasePropertiesMenu';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    inlineBase: {
      insertInlineBase: (attrs?: {
        source?: string;
        viewId?: string;
        filter?: string;
      }) => ReturnType;
    };
  }
}

function parseQuickFilter(filterStr: string): BaseFilterRule[] {
  if (!filterStr.trim()) return [];
  const rules: BaseFilterRule[] = [];
  for (const part of filterStr.split(';')) {
    const [prop, val] = part.split('=').map((s) => s.trim());
    if (prop && val) {
      rules.push({
        id: `inline-${prop}`,
        property: prop,
        operator: 'contains',
        value: val,
      });
    }
  }
  return rules;
}

const InlineBaseView: React.FC<NodeViewProps> = ({
  node,
  updateAttributes,
  deleteNode,
}) => {
  const {
    bases,
    notes,
    onOpenNote,
    onPeekNote,
    onOpenBase,
    onUpdateNoteFrontmatter,
    onCreateRecord,
    onUpdateBaseConfig,
    onCreateBase,
  } = useWorkspace();

  const source = String(node.attrs.source || '');
  const viewId = String(node.attrs.viewId || '');
  const filterStr = String(node.attrs.filter || '');

  const [newBaseName, setNewBaseName] = useState('');
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [dragPropKey, setDragPropKey] = useState<string | null>(null);
  const [overPropKey, setOverPropKey] = useState<string | null>(null);
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());

  const openRecord = (noteId: string, e?: React.MouseEvent) => {
    if (e && (e.metaKey || e.ctrlKey)) {
      onOpenNote(noteId);
    } else {
      onPeekNote(noteId);
    }
  };

  const base = useMemo(
    () => bases.find((b) => b.id === source || b.name === source) || null,
    [bases, source]
  );

  const activeView = useMemo(() => {
    if (!base) return null;
    return (
      base.views.find((v) => v.id === viewId || v.type === viewId) ||
      base.views[0] ||
      null
    );
  }, [base, viewId]);

  const records = useMemo(() => {
    if (!base || !activeView) return [];
    const inBase = notes.filter((n) => n.folder === base.id);
    const mergedFilters = [
      ...activeView.filters,
      ...parseQuickFilter(filterStr),
    ];
    return applyBaseFiltersAndSorts(
      inBase,
      base.properties,
      mergedFilters,
      activeView.sorts,
      search
    );
  }, [base, activeView, notes, filterStr, search]);

  const patchActiveView = (patch: Partial<NonNullable<typeof activeView>>) => {
    if (!base || !activeView) return;
    const nextViews = base.views.map((v) =>
      v.id === activeView.id ? { ...v, ...patch } : v
    );
    onUpdateBaseConfig({ ...base, views: nextViews });
  };

  const visibleProps = useMemo(() => {
    if (!base || !activeView) return [];
    return base.properties.filter(
      (p) => !activeView.hiddenProperties.includes(p.key)
    );
  }, [base, activeView]);

  const handleAddOptionToProperty = (propKey: string, option: BaseOption) => {
    if (!base) return;
    const nextProps = base.properties.map((p) => {
      if (p.key !== propKey) return p;
      const existing = p.options || [];
      if (existing.some((o) => o.value === option.value)) return p;
      return { ...p, options: [...existing, option] };
    });
    onUpdateBaseConfig({ ...base, properties: nextProps });
  };

  const handleQuickAdd = async (overrides: Partial<NoteFrontmatter> = {}) => {
    if (!base) return;
    await onCreateRecord(base.id, 'Yeni Kayıt', {
      icon: '📝',
      ...(base.properties[0]?.type === 'status' && base.properties[0].options?.[0]
        ? { [base.properties[0].key]: base.properties[0].options[0].value }
        : {}),
      ...overrides,
    });
  };

  const groupableProps = useMemo(() => {
    if (!base) return [];
    return base.properties.filter((p) =>
      ['status', 'select', 'priority', 'person', 'relation', 'multi_select'].includes(
        p.type
      )
    );
  }, [base]);

  // Picker state when no Base is linked yet
  if (!base) {
    return (
      <NodeViewWrapper className="my-4 select-none" contentEditable={false}>
        <div className="rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)]/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <span>🗂️</span>
              <span>Sayfa İçi Base (Inline / Linked View) Seç</span>
            </div>
            <button
              type="button"
              onClick={deleteNode}
              className="p-1 rounded hover:bg-[var(--crimson-soft)] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer"
              title="Bloğu kaldır"
            >
              <Trash2 size={13} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {bases.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() =>
                  updateAttributes({
                    source: b.id,
                    viewId: b.activeViewId || b.views[0]?.id || '',
                  })
                }
                className="flex items-center gap-2.5 p-2.5 rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] hover:border-[var(--accent)] text-left transition cursor-pointer"
              >
                <span className="text-lg">{b.icon}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {b.name}
                  </div>
                  <div className="text-[10.5px] text-[var(--text-muted)]">
                    {notes.filter((n) => n.folder === b.id).length} not ·{' '}
                    {b.views.length} görünüm
                  </div>
                </div>
              </button>
            ))}
          </div>

          <div className="pt-2 border-t border-[var(--vsc-border)] flex items-center gap-2">
            <input
              type="text"
              value={newBaseName}
              onChange={(e) => setNewBaseName(e.target.value)}
              placeholder="Veya yeni Inline Base adı yaz..."
              className="flex-1 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
            <button
              type="button"
              disabled={creating || !newBaseName.trim()}
              onClick={async () => {
                if (!newBaseName.trim()) return;
                setCreating(true);
                try {
                  const created = await onCreateBase({
                    name: newBaseName.trim(),
                    icon: '🗂️',
                  });
                  updateAttributes({
                    source: created.id,
                    viewId: created.views[0]?.id || '',
                  });
                } finally {
                  setCreating(false);
                }
              }}
              className="px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium disabled:opacity-40 cursor-pointer"
            >
              + Oluştur & Göm
            </button>
          </div>
        </div>
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper
      className="terracota-inline-base-breakout my-6 select-none"
      contentEditable={false}
    >
      <div className="rounded-xl border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] overflow-hidden">
        {/* Compact Notion Inline Base Header */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50 flex-wrap">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <button
              type="button"
              onClick={() => onOpenBase(base.id)}
              className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] transition cursor-pointer shrink-0"
              title="Base'i tam sekmede aç"
            >
              <span>{base.icon}</span>
              <span className="truncate">{base.name}</span>
              <ExternalLink size={11} className="opacity-60" />
            </button>

            <BaseViewsBar
              base={base}
              activeViewId={activeView?.id || base.views[0]?.id || ''}
              variant="inline"
              onSelectView={(nextId) => updateAttributes({ viewId: nextId })}
              onUpdateBase={(nextBase) => onUpdateBaseConfig(nextBase)}
            />
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {activeView && (
              <FilterSortTriggers
                base={base}
                view={activeView}
                onChangeView={patchActiveView}
              />
            )}

            {activeView?.type === 'board' && groupableProps.length > 0 && (
              <select
                value={activeView.groupBy || groupableProps[0]?.key || ''}
                onChange={(e) => patchActiveView({ groupBy: e.target.value })}
                title="Gruplama özelliği"
                className="bg-transparent hover:bg-[var(--notion-hover)] rounded-md px-1.5 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] outline-none cursor-pointer"
              >
                {groupableProps.map((p) => (
                  <option key={p.key} value={p.key}>
                    Grup: {p.label}
                  </option>
                ))}
              </select>
            )}

            {activeView && (
              <BasePropertiesTrigger
                base={base}
                allBases={bases}
                view={activeView}
                onUpdateBase={(nextBase) => onUpdateBaseConfig(nextBase)}
                onChangeView={patchActiveView}
              />
            )}

            <div className="relative">
              <Search
                size={11}
                className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ara..."
                className="pl-6 pr-2 py-0.5 rounded-md bg-transparent hover:bg-[var(--notion-hover)] focus:bg-[var(--vsc-editor-bg)] border border-transparent focus:border-[var(--vsc-border-strong)] text-[11.5px] text-[var(--text-primary)] outline-none w-24 focus:w-36 transition-all"
              />
            </div>

            <button
              type="button"
              onClick={() => handleQuickAdd()}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer"
            >
              <Plus size={11} /> Yeni
            </button>
            <button
              type="button"
              onClick={deleteNode}
              className="p-1 rounded hover:bg-[var(--crimson-soft)] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer"
              title="Gömülü görünümü kaldır (Base silinmez)"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>

        {/* Inline View Body */}
        <div className="p-3">
          {activeView?.type === 'gallery' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {records.map((rec) => (
                <div
                  key={rec.id}
                  onClick={(e) => openRecord(rec.id, e)}
                  className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] overflow-hidden hover:border-[var(--accent)] transition cursor-pointer group"
                >
                  <div
                    className={`h-16 w-full flex items-center justify-center ${
                      rec.cover ? `cover-${rec.cover}` : 'bg-[var(--vsc-sidebar-bg)]'
                    }`}
                  >
                    {!rec.cover && <span className="text-2xl">{rec.icon || '📄'}</span>}
                  </div>
                  <div className="p-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] mb-1.5 truncate">
                      <span>{rec.icon || '📄'}</span>
                      <span className="truncate">{rec.title}</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {visibleProps.slice(0, 3).map((p) => (
                        <BasePropertyCell
                          key={p.key}
                          note={rec}
                          prop={p}
                          allNotes={notes}
                          compact
                          onUpdate={(patch) => onUpdateNoteFrontmatter(rec.id, patch)}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : activeView?.type === 'list' ? (
            <div className="space-y-0.5">
              {records.map((rec) => (
                <div
                  key={rec.id}
                  onClick={(e) => openRecord(rec.id, e)}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-[var(--notion-hover)] cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] truncate">
                    <span>{rec.icon || '📄'}</span>
                    <span className="truncate">{rec.title}</span>
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {visibleProps.slice(0, 3).map((p) => (
                      <BasePropertyCell
                        key={p.key}
                        note={rec}
                        prop={p}
                        allNotes={notes}
                        compact
                        onUpdate={(patch) => onUpdateNoteFrontmatter(rec.id, patch)}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : activeView?.type === 'board' ? (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {(() => {
                const gProp =
                  base.properties.find((p) => p.key === activeView.groupBy) ||
                  groupableProps[0] ||
                  null;
                const seen = new Map<string, { value: string; color: string }>();
                for (const opt of gProp?.options || []) seen.set(opt.value, opt);
                if (gProp) {
                  for (const rec of records) {
                    const raw = rec.frontmatter[gProp.key];
                    const vals = Array.isArray(raw)
                      ? raw.map(String)
                      : raw
                        ? [String(raw)]
                        : ['Atanmamış'];
                    for (const v of vals) {
                      if (!seen.has(v)) seen.set(v, { value: v, color: 'slate' });
                    }
                  }
                }
                const cols =
                  seen.size > 0
                    ? Array.from(seen.values())
                    : [{ value: 'Tümü', color: 'slate' }];

                return cols.map((col) => {
                  const colItems = gProp
                    ? records.filter((r) => {
                        const raw = r.frontmatter[gProp.key];
                        if (col.value === 'Atanmamış') {
                          return (
                            raw === undefined ||
                            raw === null ||
                            raw === '' ||
                            (Array.isArray(raw) && raw.length === 0)
                          );
                        }
                        if (Array.isArray(raw)) return raw.map(String).includes(col.value);
                        return String(raw || '') === col.value;
                      })
                    : records;
                  const c = getOptionColors(gProp?.options, col.value);
                  const isOver = dragOverCol === col.value;
                  return (
                    <div
                      key={col.value}
                      onDragOver={(e) => {
                        if (!gProp) return;
                        e.preventDefault();
                        setDragOverCol(col.value);
                      }}
                      onDragLeave={() => setDragOverCol(null)}
                      onDrop={async (e) => {
                        e.preventDefault();
                        setDragOverCol(null);
                        if (!gProp || !draggedNoteId) return;
                        const nextVal = col.value === 'Atanmamış' ? '' : col.value;
                        await onUpdateNoteFrontmatter(draggedNoteId, {
                          [gProp.key]:
                            gProp.type === 'multi_select'
                              ? nextVal
                                ? [nextVal]
                                : []
                              : nextVal,
                        });
                        setDraggedNoteId(null);
                      }}
                      className={`w-56 shrink-0 rounded-lg border p-2 transition ${
                        isOver
                          ? 'border-[var(--accent)] bg-[var(--vsc-hover)]/60'
                          : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[var(--text-primary)] text-[10.5px] font-medium">
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: c.dot }}
                          />
                          {col.value}
                        </span>
                        <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
                          {colItems.length}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {colItems.map((item) => (
                          <div
                            key={item.id}
                            draggable={Boolean(gProp)}
                            onDragStart={() => setDraggedNoteId(item.id)}
                            onDragEnd={() => {
                              setDraggedNoteId(null);
                              setDragOverCol(null);
                            }}
                            onClick={(e) => openRecord(item.id, e)}
                            className="p-2 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] hover:border-[var(--accent)] cursor-pointer text-xs font-medium text-[var(--text-primary)] space-y-1.5"
                          >
                            <div className="truncate">
                              {item.icon || '📄'} {item.title}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {visibleProps
                                .filter((p) => p.key !== gProp?.key)
                                .slice(0, 2)
                                .map((p) => (
                                  <BasePropertyCell
                                    key={p.key}
                                    note={item}
                                    prop={p}
                                    allNotes={notes}
                                    compact
                                    onUpdate={(patch) =>
                                      onUpdateNoteFrontmatter(item.id, patch)
                                    }
                                    onAddOption={handleAddOptionToProperty}
                                    onOpenNote={(id) => openRecord(id)}
                                  />
                                ))}
                            </div>
                          </div>
                        ))}
                        {gProp && (
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickAdd(
                                col.value === 'Atanmamış'
                                  ? {}
                                  : {
                                      [gProp.key]:
                                        gProp.type === 'multi_select'
                                          ? [col.value]
                                          : col.value,
                                    }
                              )
                            }
                            className="w-full text-left px-2 py-1 rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)] flex items-center gap-1 cursor-pointer"
                          >
                            <Plus size={11} /> Yeni
                          </button>
                        )}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          ) : activeView?.type === 'calendar' ? (
            (() => {
              const dateProp =
                base.properties.find((p) => p.key === activeView.dateProperty) ||
                base.properties.find((p) => p.type === 'date');
              const dateKey = dateProp?.key || '';
              const firstDay = new Date(calYear, calMonth, 1);
              const startOffset = (firstDay.getDay() + 6) % 7;
              const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
              const cells: (number | null)[] = [
                ...Array<null>(startOffset).fill(null),
                ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
              ];
              while (cells.length % 7 !== 0) cells.push(null);

              const byDate = new Map<string, typeof records>();
              for (const rec of records) {
                const raw = dateKey
                  ? String(rec.frontmatter[dateKey] || '')
                  : new Date(rec.updatedAt).toISOString().slice(0, 10);
                const iso = raw.slice(0, 10);
                if (!iso) continue;
                const list = byDate.get(iso) || [];
                list.push(rec);
                byDate.set(iso, list);
              }

              const monthLabel = new Date(calYear, calMonth, 1).toLocaleDateString(
                'tr-TR',
                { month: 'long', year: 'numeric' }
              );
              const todayIso = new Date().toISOString().slice(0, 10);

              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-semibold capitalize text-[var(--text-primary)]">
                      {monthLabel}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const t = new Date();
                          setCalYear(t.getFullYear());
                          setCalMonth(t.getMonth());
                        }}
                        className="px-2 py-0.5 rounded border border-[var(--vsc-border)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        Bugün
                      </button>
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
                        <ChevronLeft size={13} />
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
                        <ChevronRight size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-7 border-t border-l border-[var(--vsc-border)] rounded-md overflow-hidden">
                    {['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((wd) => (
                      <div
                        key={wd}
                        className="px-2 py-1 text-[10.5px] font-medium text-[var(--text-muted)] border-r border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50"
                      >
                        {wd}
                      </div>
                    ))}
                    {cells.map((day, idx) => {
                      const iso = day
                        ? `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                        : '';
                      const dayItems = iso ? byDate.get(iso) || [] : [];
                      const isToday = iso === todayIso;
                      return (
                        <div
                          key={idx}
                          className="min-h-[68px] p-1 border-r border-b border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] space-y-1"
                        >
                          {day && (
                            <div
                              className={`text-[10.5px] w-5 h-5 flex items-center justify-center rounded-full ${
                                isToday
                                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {day}
                            </div>
                          )}
                          {dayItems.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={(e) => openRecord(item.id, e)}
                              className="w-full text-left px-1.5 py-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] hover:border-[var(--accent)] text-[10.5px] text-[var(--text-primary)] truncate block cursor-pointer"
                            >
                              {item.icon || '📄'} {item.title}
                            </button>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()
          ) : (
            /* Full-width clean Table */
            <div className="overflow-x-auto">
              <table className="terracota-base-table text-left text-xs">
                <thead>
                  <tr className="text-[var(--text-muted)]">
                    <th className="py-2 px-3 font-medium min-w-[280px] whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          activeView &&
                          patchActiveView({
                            sorts: toggleColumnSort(activeView.sorts, 'title'),
                          })
                        }
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer outline-none"
                      >
                        <span>Not</span>
                        {activeView?.sorts.find((s) => s.property === 'title')
                          ?.direction === 'asc' && <ArrowUp size={11} />}
                        {activeView?.sorts.find((s) => s.property === 'title')
                          ?.direction === 'desc' && <ArrowDown size={11} />}
                      </button>
                    </th>
                    {visibleProps.map((p) => {
                      const colSort = activeView?.sorts.find(
                        (s) => s.property === p.key
                      );
                      const isDropTarget =
                        overPropKey === p.key && dragPropKey && dragPropKey !== p.key;
                      return (
                        <th
                          key={p.key}
                          draggable
                          onDragStart={(e) => {
                            setDragPropKey(p.key);
                            e.dataTransfer.setData('text/plain', p.key);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragOver={(e) => {
                            if (!dragPropKey || dragPropKey === p.key) return;
                            e.preventDefault();
                            setOverPropKey(p.key);
                          }}
                          onDragLeave={() => {
                            setOverPropKey((curr) => (curr === p.key ? null : curr));
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            const fromKey =
                              dragPropKey || e.dataTransfer.getData('text/plain');
                            setDragPropKey(null);
                            setOverPropKey(null);
                            if (fromKey && fromKey !== p.key) {
                              onUpdateBaseConfig({
                                ...base,
                                properties: reorderBaseProperties(
                                  base.properties,
                                  fromKey,
                                  p.key
                                ),
                              });
                            }
                          }}
                          onDragEnd={() => {
                            setDragPropKey(null);
                            setOverPropKey(null);
                          }}
                          title="Sıralamak için tıkla · Sütun sırasını değiştirmek için sürükle"
                          className={`py-2 px-3 font-medium whitespace-nowrap select-none cursor-grab active:cursor-grabbing transition ${
                            p.type === 'multi_select' || p.type === 'relation'
                              ? 'min-w-[180px]'
                              : 'min-w-[120px]'
                          } ${dragPropKey === p.key ? 'opacity-40' : ''} ${
                            isDropTarget ? 'border-l-2 border-l-[var(--text-primary)]' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              activeView &&
                              patchActiveView({
                                sorts: toggleColumnSort(activeView.sorts, p.key),
                              })
                            }
                            className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer outline-none"
                          >
                            <span>{p.label}</span>
                            {colSort?.direction === 'asc' && <ArrowUp size={11} />}
                            {colSort?.direction === 'desc' && <ArrowDown size={11} />}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {records.map((rec) => (
                    <tr
                      key={rec.id}
                      className="hover:bg-[var(--notion-hover)] transition"
                    >
                      <td className="py-2 px-3 min-w-[280px] max-w-[420px]">
                        <button
                          type="button"
                          onClick={(e) => openRecord(rec.id, e)}
                          className="flex items-center gap-2 font-medium text-[var(--text-primary)] hover:opacity-80 cursor-pointer text-left w-full outline-none"
                        >
                          <span className="shrink-0">{rec.icon || '📄'}</span>
                          <span className="truncate">{rec.title}</span>
                        </button>
                      </td>
                      {visibleProps.map((p) => (
                        <td key={p.key} className="py-2 px-3 whitespace-nowrap">
                          <BasePropertyCell
                            note={rec}
                            prop={p}
                            allNotes={notes}
                            onUpdate={(patch) => onUpdateNoteFrontmatter(rec.id, patch)}
                            onAddOption={handleAddOptionToProperty}
                            onOpenNote={(id) => openRecord(id)}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={visibleProps.length + 1} className="py-1.5 px-3">
                      <button
                        type="button"
                        onClick={() => handleQuickAdd()}
                        className="inline-flex items-center gap-1 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                      >
                        <Plus size={12} /> Yeni
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </NodeViewWrapper>
  );
};

export const InlineBaseNode = Node.create({
  name: 'inlineBase',
  group: 'block',
  atom: true,
  selectable: false,

  addAttributes() {
    return {
      source: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-source') || '',
        renderHTML: (attrs) => ({ 'data-source': attrs.source }),
      },
      viewId: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-view-id') || '',
        renderHTML: (attrs) => ({ 'data-view-id': attrs.viewId }),
      },
      filter: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-filter') || '',
        renderHTML: (attrs) => ({ 'data-filter': attrs.filter }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="inline-base"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'inline-base' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(InlineBaseView);
  },

  addCommands() {
    return {
      insertInlineBase:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              source: attrs?.source || '',
              viewId: attrs?.viewId || '',
              filter: attrs?.filter || '',
            },
          });
        },
    };
  },
});

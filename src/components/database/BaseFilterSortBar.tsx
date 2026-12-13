import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  BaseConfig,
  BaseFilterOperator,
  BaseFilterRule,
  BasePropertyDef,
  BaseSortRule,
  BaseViewConfig,
} from '@shared/types';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useDismissable } from '@/hooks/useDismissable';
import { ArrowDown, ArrowUp, ArrowUpDown, Filter, Plus, X } from 'lucide-react';

const FILTER_OPERATORS: { value: BaseFilterOperator; label: string }[] = [
  { value: 'equals', label: 'eşittir' },
  { value: 'not_equals', label: 'eşit değildir' },
  { value: 'contains', label: 'içerir' },
  { value: 'not_contains', label: 'içermez' },
  { value: 'is_empty', label: 'boş' },
  { value: 'is_not_empty', label: 'boş değil' },
  { value: 'gt', label: '>' },
  { value: 'lt', label: '<' },
];

function opSymbol(op: BaseFilterOperator): string {
  switch (op) {
    case 'equals':
      return '=';
    case 'not_equals':
      return '≠';
    case 'contains':
      return 'içerir';
    case 'not_contains':
      return 'içermez';
    case 'is_empty':
      return 'boş';
    case 'is_not_empty':
      return 'dolu';
    case 'gt':
      return '>';
    case 'lt':
      return '<';
  }
}

interface FloatingPanelProps {
  anchorEl: HTMLElement | null;
  width: number;
  onClose: () => void;
  children: React.ReactNode;
}

const FloatingPanel: React.FC<FloatingPanelProps> = ({
  anchorEl,
  width,
  onClose,
  children,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  useDismissable(true, onClose, ref);

  useEffect(() => {
    if (!anchorEl) return;
    const update = () => {
      const rect = anchorEl.getBoundingClientRect();
      const left = Math.min(
        Math.max(10, rect.right - width),
        window.innerWidth - width - 10
      );
      const top = Math.min(rect.bottom + 6, window.innerHeight - 280);
      setCoords({ top: Math.max(10, top), left });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [anchorEl, width]);

  if (!coords) return null;

  return createPortal(
    <div
      ref={ref}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        top: coords.top,
        left: coords.left,
        width,
        boxShadow: 'var(--shadow-lg)',
      }}
      className="fixed z-[120] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-2.5 text-xs select-none notion-font-sans"
    >
      {children}
    </div>,
    document.body
  );
};

interface FilterSortTriggersProps {
  base: BaseConfig;
  view: BaseViewConfig;
  onChangeView: (patch: Partial<BaseViewConfig>) => void;
}

export const FilterSortTriggers: React.FC<FilterSortTriggersProps> = ({
  base,
  view,
  onChangeView,
}) => {
  const { members } = useWorkspace();
  const [openMenu, setOpenMenu] = useState<null | 'filter' | 'sort'>(null);
  const filterBtnRef = useRef<HTMLButtonElement | null>(null);
  const sortBtnRef = useRef<HTMLButtonElement | null>(null);

  const closeMenu = useCallback(() => setOpenMenu(null), []);

  const propByKey = (key: string): BasePropertyDef | undefined =>
    base.properties.find((p) => p.key === key);

  const renderValueControl = (rule: BaseFilterRule) => {
    if (rule.operator === 'is_empty' || rule.operator === 'is_not_empty') {
      return null;
    }

    const prop = propByKey(rule.property);
    const updateVal = (val: string) =>
      onChangeView({
        filters: view.filters.map((r) =>
          r.id === rule.id ? { ...r, value: val } : r
        ),
      });

    if (
      prop &&
      (prop.type === 'status' ||
        prop.type === 'priority' ||
        prop.type === 'select' ||
        prop.type === 'multi_select') &&
      prop.options &&
      prop.options.length > 0
    ) {
      return (
        <select
          value={rule.value}
          onChange={(e) => updateVal(e.target.value)}
          className="flex-1 min-w-0 bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded-md px-2 py-1 text-[11.5px] text-[var(--text-primary)] outline-none"
        >
          <option value="">Değer seç...</option>
          {prop.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.value}
            </option>
          ))}
        </select>
      );
    }

    if (prop?.type === 'person' && members.length > 0) {
      return (
        <select
          value={rule.value}
          onChange={(e) => updateVal(e.target.value)}
          className="flex-1 min-w-0 bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded-md px-2 py-1 text-[11.5px] text-[var(--text-primary)] outline-none"
        >
          <option value="">Üye seç...</option>
          {members.map((m) => (
            <option key={m.id} value={m.name}>
              {m.name}
            </option>
          ))}
        </select>
      );
    }

    if (prop?.type === 'checkbox') {
      return (
        <select
          value={rule.value}
          onChange={(e) => updateVal(e.target.value)}
          className="flex-1 min-w-0 bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded-md px-2 py-1 text-[11.5px] text-[var(--text-primary)] outline-none"
        >
          <option value="true">İşaretli</option>
          <option value="false">İşaretsiz</option>
        </select>
      );
    }

    if (prop?.type === 'date') {
      return (
        <input
          type="date"
          value={rule.value}
          onChange={(e) => updateVal(e.target.value)}
          className="flex-1 min-w-0 bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded-md px-2 py-1 text-[11.5px] text-[var(--text-primary)] outline-none"
        />
      );
    }

    return (
      <input
        type="text"
        value={rule.value}
        onChange={(e) => updateVal(e.target.value)}
        placeholder="Değer..."
        className="flex-1 min-w-0 bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded-md px-2 py-1 text-[11.5px] text-[var(--text-primary)] outline-none"
      />
    );
  };

  return (
    <>
      <button
        ref={filterBtnRef}
        type="button"
        onClick={() => setOpenMenu(openMenu === 'filter' ? null : 'filter')}
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs cursor-pointer transition outline-none ${
          view.filters.length > 0
            ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)]'
        }`}
      >
        <Filter size={12} />
        <span>Filtrele</span>
        {view.filters.length > 0 && (
          <span className="font-mono-code text-[10px] opacity-75">
            {view.filters.length}
          </span>
        )}
      </button>

      <button
        ref={sortBtnRef}
        type="button"
        onClick={() => setOpenMenu(openMenu === 'sort' ? null : 'sort')}
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs cursor-pointer transition outline-none ${
          view.sorts.length > 0
            ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)]'
        }`}
      >
        <ArrowUpDown size={12} />
        <span>Sırala</span>
        {view.sorts.length > 0 && (
          <span className="font-mono-code text-[10px] opacity-75">
            {view.sorts.length}
          </span>
        )}
      </button>

      {/* Filter Popover */}
      {openMenu === 'filter' && (
        <FloatingPanel
          anchorEl={filterBtnRef.current}
          width={420}
          onClose={closeMenu}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="font-semibold text-[var(--text-primary)]">
                Filtreler
              </span>
              {view.filters.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeView({ filters: [] })}
                  className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                >
                  Temizle
                </button>
              )}
            </div>

            {view.filters.length === 0 ? (
              <div className="text-[11px] text-[var(--text-muted)] px-0.5 py-1">
                Henüz filtre kuralı eklenmedi.
              </div>
            ) : (
              <div className="space-y-1.5">
                {view.filters.map((rule) => (
                  <div key={rule.id} className="flex items-center gap-1.5">
                    <select
                      value={rule.property}
                      onChange={(e) => {
                        const nextProp = propByKey(e.target.value);
                        const defaultVal =
                          nextProp?.type === 'checkbox'
                            ? 'true'
                            : nextProp?.options?.[0]?.value || '';
                        onChangeView({
                          filters: view.filters.map((r) =>
                            r.id === rule.id
                              ? {
                                  ...r,
                                  property: e.target.value,
                                  value: defaultVal,
                                }
                              : r
                          ),
                        });
                      }}
                      className="bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded-md px-1.5 py-1 text-[11.5px] text-[var(--text-primary)] outline-none max-w-[115px]"
                    >
                      <option value="title">Not Adı</option>
                      {base.properties.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={rule.operator}
                      onChange={(e) =>
                        onChangeView({
                          filters: view.filters.map((r) =>
                            r.id === rule.id
                              ? {
                                  ...r,
                                  operator: e.target.value as BaseFilterOperator,
                                }
                              : r
                          ),
                        })
                      }
                      className="bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded-md px-1.5 py-1 text-[11.5px] text-[var(--text-primary)] outline-none"
                    >
                      {FILTER_OPERATORS.map((op) => (
                        <option key={op.value} value={op.value}>
                          {op.label}
                        </option>
                      ))}
                    </select>

                    {renderValueControl(rule)}

                    <button
                      type="button"
                      onClick={() =>
                        onChangeView({
                          filters: view.filters.filter((r) => r.id !== rule.id),
                        })
                      }
                      className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                const firstProp = base.properties[0];
                const nextRule: BaseFilterRule = {
                  id: `f-${Date.now()}`,
                  property: firstProp?.key || 'title',
                  operator: firstProp?.options ? 'equals' : 'contains',
                  value: firstProp?.options?.[0]?.value || '',
                };
                onChangeView({ filters: [...view.filters, nextRule] });
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
            >
              <Plus size={12} /> Filtre kuralı ekle
            </button>
          </div>
        </FloatingPanel>
      )}

      {/* Sort Popover */}
      {openMenu === 'sort' && (
        <FloatingPanel
          anchorEl={sortBtnRef.current}
          width={300}
          onClose={closeMenu}
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="font-semibold text-[var(--text-primary)]">
                Sıralama
              </span>
              {view.sorts.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeView({ sorts: [] })}
                  className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                >
                  Temizle
                </button>
              )}
            </div>

            {view.sorts.length === 0 ? (
              <div className="text-[11px] text-[var(--text-muted)] px-0.5 py-1">
                Henüz sıralama eklenmedi.
              </div>
            ) : (
              <div className="space-y-1.5">
                {view.sorts.map((sort, idx) => (
                  <div
                    key={`${sort.property}-${idx}`}
                    className="flex items-center gap-1.5"
                  >
                    <select
                      value={sort.property}
                      onChange={(e) => {
                        const next = [...view.sorts];
                        next[idx] = { ...sort, property: e.target.value };
                        onChangeView({ sorts: next });
                      }}
                      className="flex-1 bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded-md px-2 py-1 text-[11.5px] text-[var(--text-primary)] outline-none"
                    >
                      <option value="title">Not Adı</option>
                      {base.properties.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={sort.direction}
                      onChange={(e) => {
                        const next = [...view.sorts];
                        next[idx] = {
                          ...sort,
                          direction: e.target.value as 'asc' | 'desc',
                        };
                        onChangeView({ sorts: next });
                      }}
                      className="bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded-md px-1.5 py-1 text-[11.5px] text-[var(--text-primary)] outline-none"
                    >
                      <option value="asc">Artan ↑</option>
                      <option value="desc">Azalan ↓</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeView({
                          sorts: view.sorts.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                const nextSort: BaseSortRule = {
                  property: base.properties[0]?.key || 'title',
                  direction: 'asc',
                };
                onChangeView({ sorts: [...view.sorts, nextSort] });
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
            >
              <Plus size={12} /> Sıralama ekle
            </button>
          </div>
        </FloatingPanel>
      )}
    </>
  );
};

/** Compact Notion-style strip displaying active Filter & Sort pills right below the header */
export const ActiveFilterSortStrip: React.FC<{
  base: BaseConfig;
  view: BaseViewConfig;
  onChangeView: (patch: Partial<BaseViewConfig>) => void;
}> = ({ base, view, onChangeView }) => {
  if (view.filters.length === 0 && view.sorts.length === 0) return null;

  const getLabel = (key: string) => {
    if (key === 'title') return 'Not Adı';
    return base.properties.find((p) => p.key === key)?.label || key;
  };

  return (
    <div className="flex items-center flex-wrap gap-1.5 px-3.5 py-1.5 border-b border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[11px]">
      {view.sorts.map((sort, idx) => (
        <span
          key={`sort-${sort.property}-${idx}`}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[var(--text-primary)]"
        >
          <button
            type="button"
            onClick={() => {
              const next = [...view.sorts];
              next[idx] = {
                ...sort,
                direction: sort.direction === 'asc' ? 'desc' : 'asc',
              };
              onChangeView({ sorts: next });
            }}
            className="inline-flex items-center gap-1 cursor-pointer outline-none"
            title="Sıralama yönünü çevir"
          >
            {sort.direction === 'asc' ? <ArrowUp size={10} /> : <ArrowDown size={10} />}
            <span>{getLabel(sort.property)}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeView({
                sorts: view.sorts.filter((_, i) => i !== idx),
              })
            }
            className="opacity-55 hover:opacity-100 cursor-pointer outline-none"
          >
            <X size={10} />
          </button>
        </span>
      ))}

      {view.filters.map((rule) => (
        <span
          key={rule.id}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-elevated)] text-[var(--text-primary)]"
        >
          <Filter size={9.5} className="text-[var(--text-muted)]" />
          <span className="text-[var(--text-secondary)]">{getLabel(rule.property)}</span>
          <span className="text-[var(--text-muted)]">{opSymbol(rule.operator)}</span>
          {rule.operator !== 'is_empty' && rule.operator !== 'is_not_empty' && (
            <span className="font-medium">{rule.value || '…'}</span>
          )}
          <button
            type="button"
            onClick={() =>
              onChangeView({
                filters: view.filters.filter((r) => r.id !== rule.id),
              })
            }
            className="opacity-55 hover:opacity-100 cursor-pointer outline-none"
          >
            <X size={10} />
          </button>
        </span>
      ))}
    </div>
  );
};

export function toggleColumnSort(
  currentSorts: BaseSortRule[],
  property: string
): BaseSortRule[] {
  const existing = currentSorts.find((s) => s.property === property);
  if (!existing) {
    return [{ property, direction: 'asc' }];
  }
  if (existing.direction === 'asc') {
    return [{ property, direction: 'desc' }];
  }
  return [];
}

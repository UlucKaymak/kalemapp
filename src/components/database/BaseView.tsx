import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useDismissable } from '@/hooks/useDismissable';
import type {
  BaseCalculationType,
  BaseConfig,
  BaseFilterOperator,
  BaseFilterRule,
  BaseNumberFormat,
  BaseOption,
  BasePropertyDef,
  BasePropertyType,
  BaseSortRule,
  BaseViewConfig,
  BaseViewType,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import {
  applyBaseFiltersAndSorts,
  computeColumnCalculation,
  toStringList,
} from '@shared/baseEngine';
import {
  BADGE_STYLES,
  BasePropertyCell,
  getOptionColors,
} from './BasePropertyCell';
import {
  ArrowUpDown,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Eye,
  EyeOff,
  Filter,
  LayoutGrid,
  List as ListIcon,
  Plus,
  Search,
  SlidersHorizontal,
  Table2,
  Trash2,
  X,
} from 'lucide-react';

interface BaseViewProps {
  base: BaseConfig;
  allBases: BaseConfig[];
  allNotes: NoteSummary[];
  onOpenNote: (noteId: string) => void;
  onUpdateNoteFrontmatter: (
    noteId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  onCreateRecord: (
    folder: string,
    title: string,
    frontmatter: NoteFrontmatter
  ) => Promise<void>;
  onUpdateBaseConfig: (config: BaseConfig) => Promise<void>;
}

const VIEW_TYPE_META: Record<
  BaseViewType,
  { label: string; icon: React.ComponentType<{ size?: number }> }
> = {
  table: { label: 'Tablo', icon: Table2 },
  board: { label: 'Pano', icon: Columns3 },
  gallery: { label: 'Galeri', icon: LayoutGrid },
  list: { label: 'Liste', icon: ListIcon },
  calendar: { label: 'Takvim', icon: CalendarIcon },
};

const PROPERTY_TYPE_OPTIONS: { type: BasePropertyType; label: string }[] = [
  { type: 'text', label: 'Metin (Text)' },
  { type: 'number', label: 'Sayı (Number)' },
  { type: 'select', label: 'Tekli Seçim (Select)' },
  { type: 'multi_select', label: 'Çoklu Seçim (Multi-select)' },
  { type: 'status', label: 'Durum (Status)' },
  { type: 'priority', label: 'Öncelik (Priority)' },
  { type: 'person', label: 'Kişi (Person)' },
  { type: 'date', label: 'Tarih (Date)' },
  { type: 'checkbox', label: 'Onay Kutusu (Checkbox)' },
  { type: 'url', label: 'Bağlantı (URL)' },
  { type: 'files', label: 'Dosya & Medya (Files)' },
  { type: 'relation', label: 'İlişki (Relation)' },
  { type: 'formula', label: 'Formül (Formula)' },
  { type: 'created_time', label: 'Oluşturulma Tarihi' },
  { type: 'tags', label: 'Etiketler (#tags)' },
];

const CALC_OPTIONS: { value: BaseCalculationType; label: string }[] = [
  { value: 'none', label: 'Hesapla...' },
  { value: 'count', label: 'Toplam Satır' },
  { value: 'count_values', label: 'Dolu Sayısı' },
  { value: 'sum', label: 'Toplam (Sum)' },
  { value: 'avg', label: 'Ortalama' },
  { value: 'min', label: 'En Küçük' },
  { value: 'max', label: 'En Büyük' },
  { value: 'percent_checked', label: '% İşaretli' },
];

const FILTER_OPERATORS: { value: BaseFilterOperator; label: string }[] = [
  { value: 'contains', label: 'içerir' },
  { value: 'not_contains', label: 'içermez' },
  { value: 'equals', label: 'eşittir' },
  { value: 'not_equals', label: 'eşit değildir' },
  { value: 'is_empty', label: 'boş' },
  { value: 'is_not_empty', label: 'boş değil' },
  { value: 'gt', label: 'büyüktür (>)' },
  { value: 'lt', label: 'küçüktür (<)' },
];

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

const TR_WEEKDAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

export const BaseView: React.FC<BaseViewProps> = ({
  base,
  allBases,
  allNotes,
  onOpenNote,
  onUpdateNoteFrontmatter,
  onCreateRecord,
  onUpdateBaseConfig,
}) => {
  const [activeViewId, setActiveViewId] = useState<string>(
    base.activeViewId || base.views[0]?.id || 'view-table'
  );
  const [search, setSearch] = useState('');
  const [openPopover, setOpenPopover] = useState<
    null | 'filter' | 'sort' | 'properties' | 'add-view' | 'add-prop'
  >(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const closePopover = useCallback(() => setOpenPopover(null), []);
  useDismissable(openPopover !== null, closePopover, toolbarRef);

  // Add View draft state
  const [newViewName, setNewViewName] = useState('');
  const [newViewType, setNewViewType] = useState<BaseViewType>('table');

  // Add Property draft state
  const [newPropLabel, setNewPropLabel] = useState('');
  const [newPropType, setNewPropType] = useState<BasePropertyType>('text');
  const [newPropNumberFmt, setNewPropNumberFmt] = useState<BaseNumberFormat>('plain');
  const [newPropRelation, setNewPropRelation] = useState('');
  const [newPropFormula, setNewPropFormula] = useState('');

  // Table sub-items expansion state
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});

  // Kanban drag state
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);

  // Calendar month state
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());

  const activeView: BaseViewConfig = useMemo(() => {
    return (
      base.views.find((v) => v.id === activeViewId) ||
      base.views[0] || {
        id: 'default',
        name: 'Tablo',
        type: 'table',
        filters: [],
        sorts: [],
        hiddenProperties: [],
        calculations: {},
      }
    );
  }, [base.views, activeViewId]);

  const baseNotes = useMemo(
    () => allNotes.filter((n) => n.folder === base.id),
    [allNotes, base.id]
  );

  const visibleRecords = useMemo(
    () =>
      applyBaseFiltersAndSorts(
        baseNotes,
        base.properties,
        activeView.filters,
        activeView.sorts,
        search
      ),
    [baseNotes, base.properties, activeView.filters, activeView.sorts, search]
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

  const handleAddView = (e: React.FormEvent) => {
    e.preventDefault();
    const id = `view-${Date.now()}`;
    const name = newViewName.trim() || VIEW_TYPE_META[newViewType].label;
    const newView: BaseViewConfig = {
      id,
      name,
      type: newViewType,
      groupBy: activeView.groupBy || base.groupBy,
      dateProperty: activeView.dateProperty || base.dateProperty,
      filters: [],
      sorts: [],
      hiddenProperties: [],
      calculations: {},
    };
    onUpdateBaseConfig({
      ...base,
      activeViewId: id,
      views: [...base.views, newView],
    });
    setActiveViewId(id);
    setNewViewName('');
    setOpenPopover(null);
  };

  const handleDeleteView = (viewId: string) => {
    if (base.views.length <= 1) return;
    const remaining = base.views.filter((v) => v.id !== viewId);
    const nextActive = activeViewId === viewId ? remaining[0].id : activeViewId;
    setActiveViewId(nextActive);
    onUpdateBaseConfig({ ...base, activeViewId: nextActive, views: remaining });
  };

  const handleAddProperty = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newPropLabel.trim();
    if (!label) return;
    const rawKey = label
      .toLowerCase()
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ş/g, 's')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const key =
      rawKey && !base.properties.some((p) => p.key === rawKey)
        ? rawKey
        : `${rawKey || 'prop'}_${Date.now().toString().slice(-3)}`;

    const newProp: BasePropertyDef = {
      key,
      label,
      type: newPropType,
      ...(newPropType === 'number' || newPropType === 'formula'
        ? { numberFormat: newPropNumberFmt }
        : {}),
      ...(newPropType === 'relation' && newPropRelation
        ? { relationTarget: newPropRelation }
        : {}),
      ...(newPropType === 'formula' ? { formulaExpr: newPropFormula.trim() } : {}),
      ...(newPropType === 'status'
        ? {
            options: [
              { value: 'Not started', color: 'slate', group: 'not_started' as const },
              { value: 'In progress', color: 'blue', group: 'in_progress' as const },
              { value: 'Finished', color: 'sage', group: 'finished' as const },
            ],
          }
        : newPropType === 'select' ||
            newPropType === 'multi_select' ||
            newPropType === 'priority'
          ? {
              options: [
                { value: 'Seçenek 1', color: 'slate' },
                { value: 'Seçenek 2', color: 'blue' },
                { value: 'Seçenek 3', color: 'sage' },
              ],
            }
          : {}),
    };

    onUpdateBaseConfig({
      ...base,
      properties: [...base.properties, newProp],
    });
    setNewPropLabel('');
    setNewPropFormula('');
    setOpenPopover(null);
  };

  const handleDeleteProperty = (propKey: string) => {
    onUpdateBaseConfig({
      ...base,
      properties: base.properties.filter((p) => p.key !== propKey),
    });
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

  const handleQuickAdd = async (overrides: Partial<NoteFrontmatter> = {}) => {
    const today = new Date().toISOString().slice(0, 10);
    const defaults: NoteFrontmatter = { icon: '📝' };
    for (const prop of base.properties) {
      if (prop.type === 'status' && prop.options?.[0]) {
        defaults[prop.key] = prop.options[0].value;
      } else if (prop.type === 'priority' && prop.options?.[1]) {
        defaults[prop.key] = prop.options[1].value;
      } else if (prop.type === 'date') {
        defaults[prop.key] = today;
      } else if (prop.type === 'checkbox') {
        defaults[prop.key] = false;
      }
    }
    await onCreateRecord(base.id, 'Yeni Kayıt', {
      ...defaults,
      ...overrides,
    });
  };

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
          : ['Atanmamış'];
      for (const v of vals) {
        if (!seen.has(v)) {
          seen.set(v, { value: v, color: v === 'Atanmamış' ? 'slate' : 'terracotta' });
        }
      }
    }

    if (seen.size === 0) {
      seen.set('Atanmamış', { value: 'Atanmamış', color: 'slate' });
    }
    return Array.from(seen.values());
  }, [activeGroupProp, visibleRecords]);

  // Sub-item hierarchy computation for Table view
  const { rootTableRecords, childrenByParent } = useMemo(() => {
    const subKey = activeView.subItemProperty;
    if (!subKey) {
      return {
        rootTableRecords: visibleRecords,
        childrenByParent: new Map<string, NoteSummary[]>(),
      };
    }

    const byName = new Map<string, NoteSummary>();
    for (const r of visibleRecords) {
      byName.set(r.name.toLowerCase(), r);
      byName.set(r.title.toLowerCase(), r);
    }

    const childMap = new Map<string, NoteSummary[]>();
    const childIds = new Set<string>();

    for (const r of visibleRecords) {
      const parentRef = String(r.frontmatter[subKey] || '').trim().toLowerCase();
      if (!parentRef) continue;
      const parent = byName.get(parentRef);
      if (parent && parent.id !== r.id) {
        childIds.add(r.id);
        const list = childMap.get(parent.id) || [];
        list.push(r);
        childMap.set(parent.id, list);
      }
    }

    return {
      rootTableRecords: visibleRecords.filter((r) => !childIds.has(r.id)),
      childrenByParent: childMap,
    };
  }, [visibleRecords, activeView.subItemProperty]);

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

  // Render a single table row (reused for parent & indented sub-items)
  const renderTableRow = (rec: NoteSummary, isSubItem = false) => {
    const children = childrenByParent.get(rec.id) || [];
    const isExpanded = expandedParents[rec.id] ?? true;

    return (
      <React.Fragment key={rec.id}>
        <tr className="border-b border-[var(--vsc-border)]/70 hover:bg-[var(--notion-hover)] transition group">
          <td className="py-2 px-3 min-w-[230px]">
            <div
              className="flex items-center gap-1.5"
              style={{ paddingLeft: isSubItem ? '22px' : '0px' }}
            >
              {activeView.subItemProperty && !isSubItem && (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedParents((prev) => ({
                      ...prev,
                      [rec.id]: !isExpanded,
                    }))
                  }
                  className={`w-4 h-4 rounded flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--vsc-subtle)] cursor-pointer shrink-0 ${
                    children.length === 0 ? 'opacity-0 pointer-events-none' : ''
                  }`}
                >
                  <ChevronRight
                    size={12}
                    style={{
                      transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)',
                    }}
                    className="transition-transform"
                  />
                </button>
              )}

              {isSubItem && (
                <span className="text-[var(--text-muted)] text-[10px]">↳</span>
              )}

              <button
                type="button"
                onClick={() => onOpenNote(rec.id)}
                className="flex items-center gap-1.5 font-medium text-[var(--text-primary)] hover:text-[var(--accent)] cursor-pointer text-left truncate flex-1"
              >
                <span className="shrink-0">{rec.icon || '📄'}</span>
                <span
                  className={`truncate ${
                    rec.frontmatter.done ? 'line-through opacity-55' : ''
                  }`}
                >
                  {rec.title}
                </span>
              </button>

              {children.length > 0 && (
                <span className="text-[10px] font-mono-code px-1.5 py-0.5 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)] shrink-0">
                  {children.length}
                </span>
              )}

              {activeView.subItemProperty && !isSubItem && (
                <button
                  type="button"
                  onClick={() =>
                    handleQuickAdd({
                      [activeView.subItemProperty!]: rec.name,
                    })
                  }
                  className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-subtle)] cursor-pointer shrink-0"
                  title="Alt görev ekle"
                >
                  + Alt
                </button>
              )}
            </div>
          </td>

          {visibleProps.map((prop) => (
            <td key={prop.key} className="py-2 px-3 align-middle">
              <BasePropertyCell
                note={rec}
                prop={prop}
                allNotes={allNotes}
                onUpdate={(patch) => onUpdateNoteFrontmatter(rec.id, patch)}
                onAddOption={handleAddOptionToProperty}
                onOpenNote={onOpenNote}
              />
            </td>
          ))}
          <td className="w-8" />
        </tr>

        {isExpanded && children.map((child) => renderTableRow(child, true))}
      </React.Fragment>
    );
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--vsc-editor-bg)] notion-font-sans">
      {/* Notion-style Base Header */}
      <div className="px-8 pt-7 pb-0 border-b border-[var(--vsc-border)] shrink-0">
        <div className="flex items-start justify-between gap-4 flex-wrap mb-4">
          <div className="flex items-start gap-3">
            <span className="text-4xl leading-none mt-0.5">{base.icon}</span>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-3xl font-bold tracking-[-0.025em] leading-tight text-[var(--text-primary)]">
                  {base.name}
                </h1>
                <span className="text-[10px] font-mono-code uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-semibold">
                  Base
                </span>
              </div>
              {base.description && (
                <p className="text-xs text-[var(--text-muted)] mt-1 max-w-2xl">
                  {base.description}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleQuickAdd()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold transition cursor-pointer"
          >
            <Plus size={14} />
            Yeni Not
          </button>
        </div>

        {/* Saved Views Tabs + Notion Database Toolbar */}
        <div ref={toolbarRef} className="flex items-center justify-between gap-3 flex-wrap">
          {/* Multi-View Tabs */}
          <div className="flex items-center gap-0.5 overflow-x-auto">
            {base.views.map((v) => {
              const Icon = VIEW_TYPE_META[v.type]?.icon || Table2;
              const isActive = v.id === activeView.id;
              return (
                <div
                  key={v.id}
                  onClick={() => handleSelectView(v.id)}
                  className={`group relative flex items-center gap-1.5 px-3 py-2 text-xs font-medium cursor-pointer transition whitespace-nowrap ${
                    isActive
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon size={13} />
                  <span>{v.name}</span>
                  {base.views.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteView(v.id);
                      }}
                      className="opacity-0 group-hover:opacity-70 hover:!opacity-100 p-0.5 rounded hover:bg-[var(--vsc-hover)] cursor-pointer"
                      title="Görünümü sil"
                    >
                      <X size={10} />
                    </button>
                  )}
                  {isActive && (
                    <span className="absolute bottom-0 left-1 right-1 h-[2px] bg-[var(--text-primary)] rounded-t" />
                  )}
                </div>
              );
            })}

            {/* + Add Saved View */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenPopover(openPopover === 'add-view' ? null : 'add-view')
                }
                className="p-1.5 ml-1 rounded hover:bg-[var(--notion-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title="Yeni Görünüm Sekmesi Ekle"
              >
                <Plus size={14} />
              </button>

              {openPopover === 'add-view' && (
                <form
                  onSubmit={handleAddView}
                  className="absolute left-0 top-9 z-50 w-64 rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-3 space-y-2.5 text-xs"
                  style={{ boxShadow: 'var(--shadow-lg)' }}
                >
                  <div className="font-semibold text-[var(--text-primary)]">
                    Yeni Görünüm Ekle
                  </div>
                  <input
                    autoFocus
                    type="text"
                    value={newViewName}
                    onChange={(e) => setNewViewName(e.target.value)}
                    placeholder="Görünüm adı (ör. Aktif İşler)"
                    className="w-full px-2.5 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                  <div className="grid grid-cols-5 gap-1">
                    {(Object.keys(VIEW_TYPE_META) as BaseViewType[]).map((t) => {
                      const Icon = VIEW_TYPE_META[t].icon;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setNewViewType(t)}
                          title={VIEW_TYPE_META[t].label}
                          className={`p-2 rounded border flex flex-col items-center gap-1 cursor-pointer ${
                            newViewType === t
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'border-[var(--vsc-border)] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                          }`}
                        >
                          <Icon size={14} />
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setOpenPopover(null)}
                      className="px-2.5 py-1 rounded text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] cursor-pointer"
                    >
                      İptal
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1 rounded bg-[var(--accent)] text-[var(--accent-fg)] font-medium cursor-pointer"
                    >
                      Ekle
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Right Toolbar: Filter | Sort | Group | Properties | Search */}
          <div className="flex items-center gap-1 pb-1.5 relative">
            {/* Filter Popover Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenPopover(openPopover === 'filter' ? null : 'filter')
                }
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs cursor-pointer transition ${
                  activeView.filters.length > 0
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)]'
                }`}
              >
                <Filter size={12} />
                <span>Filtrele</span>
                {activeView.filters.length > 0 && (
                  <span className="font-mono-code text-[10px]">
                    ({activeView.filters.length})
                  </span>
                )}
              </button>

              {openPopover === 'filter' && (
                <div
                  className="absolute right-0 top-8 z-50 w-[400px] rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-3 space-y-2 text-xs"
                  style={{ boxShadow: 'var(--shadow-lg)' }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Filtreler
                    </span>
                    {activeView.filters.length > 0 && (
                      <button
                        type="button"
                        onClick={() => patchActiveView({ filters: [] })}
                        className="text-[11px] text-[var(--crimson)] hover:underline cursor-pointer"
                      >
                        Tümünü Temizle
                      </button>
                    )}
                  </div>

                  {activeView.filters.length === 0 ? (
                    <div className="text-[11px] text-[var(--text-muted)] py-1">
                      Aktif filtre yok.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {activeView.filters.map((rule) => (
                        <div key={rule.id} className="flex items-center gap-1.5">
                          <select
                            value={rule.property}
                            onChange={(e) =>
                              patchActiveView({
                                filters: activeView.filters.map((r) =>
                                  r.id === rule.id
                                    ? { ...r, property: e.target.value }
                                    : r
                                ),
                              })
                            }
                            className="bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded px-1.5 py-1 text-[11px] text-[var(--text-primary)] outline-none"
                          >
                            <option value="title">Başlık</option>
                            {base.properties.map((p) => (
                              <option key={p.key} value={p.key}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                          <select
                            value={rule.operator}
                            onChange={(e) =>
                              patchActiveView({
                                filters: activeView.filters.map((r) =>
                                  r.id === rule.id
                                    ? {
                                        ...r,
                                        operator: e.target.value as BaseFilterOperator,
                                      }
                                    : r
                                ),
                              })
                            }
                            className="bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded px-1.5 py-1 text-[11px] text-[var(--text-primary)] outline-none"
                          >
                            {FILTER_OPERATORS.map((op) => (
                              <option key={op.value} value={op.value}>
                                {op.label}
                              </option>
                            ))}
                          </select>
                          {rule.operator !== 'is_empty' &&
                            rule.operator !== 'is_not_empty' && (
                              <input
                                type="text"
                                value={rule.value}
                                onChange={(e) =>
                                  patchActiveView({
                                    filters: activeView.filters.map((r) =>
                                      r.id === rule.id
                                        ? { ...r, value: e.target.value }
                                        : r
                                    ),
                                  })
                                }
                                placeholder="Değer..."
                                className="flex-1 min-w-0 bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded px-2 py-1 text-[11px] text-[var(--text-primary)] outline-none"
                              />
                            )}
                          <button
                            type="button"
                            onClick={() =>
                              patchActiveView({
                                filters: activeView.filters.filter(
                                  (r) => r.id !== rule.id
                                ),
                              })
                            }
                            className="p-1 text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer"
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
                      const nextRule: BaseFilterRule = {
                        id: `f-${Date.now()}`,
                        property: base.properties[0]?.key || 'title',
                        operator: 'contains',
                        value: '',
                      };
                      patchActiveView({
                        filters: [...activeView.filters, nextRule],
                      });
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--accent)] hover:underline cursor-pointer pt-1"
                  >
                    <Plus size={12} /> Filtre kuralı ekle
                  </button>
                </div>
              )}
            </div>

            {/* Sort Popover Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenPopover(openPopover === 'sort' ? null : 'sort')
                }
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs cursor-pointer transition ${
                  activeView.sorts.length > 0
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)]'
                }`}
              >
                <ArrowUpDown size={12} />
                <span>Sırala</span>
                {activeView.sorts.length > 0 && (
                  <span className="font-mono-code text-[10px]">
                    ({activeView.sorts.length})
                  </span>
                )}
              </button>

              {openPopover === 'sort' && (
                <div
                  className="absolute right-0 top-8 z-50 w-72 rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-3 space-y-2 text-xs"
                  style={{ boxShadow: 'var(--shadow-lg)' }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Sıralama
                    </span>
                    {activeView.sorts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => patchActiveView({ sorts: [] })}
                        className="text-[11px] text-[var(--crimson)] hover:underline cursor-pointer"
                      >
                        Temizle
                      </button>
                    )}
                  </div>

                  {activeView.sorts.map((sort, idx) => (
                    <div key={`${sort.property}-${idx}`} className="flex items-center gap-1.5">
                      <select
                        value={sort.property}
                        onChange={(e) => {
                          const next = [...activeView.sorts];
                          next[idx] = { ...sort, property: e.target.value };
                          patchActiveView({ sorts: next });
                        }}
                        className="flex-1 bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded px-2 py-1 text-[11px] text-[var(--text-primary)] outline-none"
                      >
                        <option value="title">Başlık</option>
                        {base.properties.map((p) => (
                          <option key={p.key} value={p.key}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={sort.direction}
                        onChange={(e) => {
                          const next = [...activeView.sorts];
                          next[idx] = {
                            ...sort,
                            direction: e.target.value as 'asc' | 'desc',
                          };
                          patchActiveView({ sorts: next });
                        }}
                        className="bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] rounded px-1.5 py-1 text-[11px] text-[var(--text-primary)] outline-none"
                      >
                        <option value="asc">Artan ↑</option>
                        <option value="desc">Azalan ↓</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          patchActiveView({
                            sorts: activeView.sorts.filter((_, i) => i !== idx),
                          })
                        }
                        className="p-1 text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={() => {
                      const nextSort: BaseSortRule = {
                        property: base.properties[0]?.key || 'title',
                        direction: 'asc',
                      };
                      patchActiveView({ sorts: [...activeView.sorts, nextSort] });
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--accent)] hover:underline cursor-pointer pt-1"
                  >
                    <Plus size={12} /> Sıralama ekle
                  </button>
                </div>
              )}
            </div>

            {/* Group By selector for Board view */}
            {activeView.type === 'board' && groupableProps.length > 0 && (
              <select
                value={activeGroupProp?.key || ''}
                onChange={(e) => patchActiveView({ groupBy: e.target.value })}
                title="Gruplama özelliği"
                className="bg-transparent hover:bg-[var(--notion-hover)] rounded px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] outline-none cursor-pointer"
              >
                {groupableProps.map((p) => (
                  <option key={p.key} value={p.key}>
                    Grup: {p.label}
                  </option>
                ))}
              </select>
            )}

            {/* Properties Visibility & Schema Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenPopover(
                    openPopover === 'properties' ? null : 'properties'
                  )
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)] cursor-pointer transition"
              >
                <SlidersHorizontal size={12} />
                <span>Özellikler</span>
              </button>

              {openPopover === 'properties' && (
                <div
                  className="absolute right-0 top-8 z-50 w-64 rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-3 space-y-2 text-xs"
                  style={{ boxShadow: 'var(--shadow-lg)' }}
                >
                  <div className="font-semibold text-[var(--text-primary)]">
                    Özellikler ({base.properties.length})
                  </div>
                  <div className="max-h-56 overflow-y-auto space-y-1">
                    {base.properties.map((p) => {
                      const hidden = activeView.hiddenProperties.includes(p.key);
                      return (
                        <div
                          key={p.key}
                          className="flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-[var(--vsc-hover)]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[var(--text-primary)]">
                              {p.label}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)]">
                              {p.type}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const nextHidden = hidden
                                ? activeView.hiddenProperties.filter(
                                    (k) => k !== p.key
                                  )
                                : [...activeView.hiddenProperties, p.key];
                              patchActiveView({ hiddenProperties: nextHidden });
                            }}
                            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                            title={hidden ? 'Göster' : 'Gizle'}
                          >
                            {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProperty(p.key)}
                            className="p-1 text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer"
                            title="Özelliği sil"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenPopover('add-prop')}
                    className="w-full py-1.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] font-medium transition cursor-pointer flex items-center justify-center gap-1"
                  >
                    <Plus size={13} /> Yeni Özellik Ekle
                  </button>
                </div>
              )}

              {/* Add Property Modal Popover */}
              {openPopover === 'add-prop' && (
                <form
                  onSubmit={handleAddProperty}
                  className="absolute right-0 top-8 z-50 w-72 rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-3.5 space-y-2.5 text-xs"
                  style={{ boxShadow: 'var(--shadow-lg)' }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Yeni Base Özelliği
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenPopover(null)}
                      className="text-[var(--text-muted)] cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      Özellik Adı
                    </label>
                    <input
                      autoFocus
                      type="text"
                      value={newPropLabel}
                      onChange={(e) => setNewPropLabel(e.target.value)}
                      placeholder="Örn: Bütçe, Platform, Proje..."
                      className="w-full px-2.5 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      Tip
                    </label>
                    <select
                      value={newPropType}
                      onChange={(e) =>
                        setNewPropType(e.target.value as BasePropertyType)
                      }
                      className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none"
                    >
                      {PROPERTY_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.type} value={opt.type}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {(newPropType === 'number' || newPropType === 'formula') && (
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        Sayı Biçimi
                      </label>
                      <select
                        value={newPropNumberFmt}
                        onChange={(e) =>
                          setNewPropNumberFmt(e.target.value as BaseNumberFormat)
                        }
                        className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none"
                      >
                        <option value="plain">Sade Sayı</option>
                        <option value="currency_try">Türk Lirası (₺)</option>
                        <option value="currency_usd">Dolar ($)</option>
                        <option value="percent">Yüzde (%)</option>
                      </select>
                    </div>
                  )}

                  {newPropType === 'relation' && (
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        Hedef Base (İlişki)
                      </label>
                      <select
                        value={newPropRelation}
                        onChange={(e) => setNewPropRelation(e.target.value)}
                        className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none"
                      >
                        <option value="">Tüm Vault Notları</option>
                        {allBases.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.icon} {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {newPropType === 'formula' && (
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        Formül İfadesi
                      </label>
                      <input
                        type="text"
                        value={newPropFormula}
                        onChange={(e) => setNewPropFormula(e.target.value)}
                        placeholder="Örn: adet * fiyat"
                        className="w-full px-2.5 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] font-mono-code text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                  )}

                  <div className="flex justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setOpenPopover(null)}
                      className="px-2.5 py-1 rounded text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] cursor-pointer"
                    >
                      İptal
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1 rounded bg-[var(--accent)] text-[var(--accent-fg)] font-medium cursor-pointer"
                    >
                      Oluştur
                    </button>
                  </div>
                </form>
              )}
            </div>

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
                placeholder="Ara..."
                className="pl-6 pr-2 py-1 rounded bg-transparent hover:bg-[var(--notion-hover)] focus:bg-[var(--vsc-sidebar-bg)] border border-transparent focus:border-[var(--vsc-border-strong)] text-xs text-[var(--text-primary)] outline-none w-28 focus:w-44 transition-all"
              />
            </div>
          </div>
        </div>
      </div>

      {/* ================= ACTIVE BASE VIEW CONTENT ================= */}
      <div className="flex-1 overflow-auto px-8 py-6">
        {/* ---------- 1. TABLE VIEW ---------- */}
        {activeView.type === 'table' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--vsc-border)] text-[var(--text-muted)]">
                  <th className="py-2 px-3 font-medium min-w-[230px]">Not Adı</th>
                  {visibleProps.map((prop) => (
                    <th
                      key={prop.key}
                      className={`py-2 px-3 font-medium whitespace-nowrap ${
                        prop.type === 'multi_select' || prop.type === 'relation'
                          ? 'min-w-[175px]'
                          : 'min-w-[125px]'
                      }`}
                    >
                      {prop.label}
                    </th>
                  ))}
                  <th className="py-2 px-2 w-8">
                    <button
                      type="button"
                      onClick={() => setOpenPopover('add-prop')}
                      className="p-1 rounded hover:bg-[var(--notion-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      title="Yeni Özellik (Sütun) Ekle"
                    >
                      <Plus size={13} />
                    </button>
                  </th>
                </tr>
              </thead>

              <tbody>
                {rootTableRecords.map((rec) => renderTableRow(rec, false))}

                {/* Inline + New Row */}
                <tr>
                  <td colSpan={visibleProps.length + 2} className="py-1.5 px-3">
                    <button
                      type="button"
                      onClick={() => handleQuickAdd()}
                      className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] py-1 cursor-pointer"
                    >
                      <Plus size={13} /> Yeni
                    </button>
                  </td>
                </tr>
              </tbody>

              {/* Notion Column Footer Calculations Row */}
              <tfoot>
                <tr className="border-t border-[var(--vsc-border)] text-[11px] text-[var(--text-muted)]">
                  <td className="py-2 px-3 font-mono-code">
                    SAYI {visibleRecords.length}
                  </td>
                  {visibleProps.map((prop) => {
                    const calcType = activeView.calculations[prop.key] || 'none';
                    const result = computeColumnCalculation(
                      visibleRecords,
                      prop,
                      calcType
                    );
                    return (
                      <td key={prop.key} className="py-1.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <select
                            value={calcType}
                            onChange={(e) =>
                              patchActiveView({
                                calculations: {
                                  ...activeView.calculations,
                                  [prop.key]: e.target.value as BaseCalculationType,
                                },
                              })
                            }
                            className="bg-transparent hover:bg-[var(--notion-hover)] rounded px-1 py-0.5 text-[11px] text-[var(--text-muted)] outline-none cursor-pointer max-w-[92px]"
                          >
                            {CALC_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          {result && (
                            <span className="font-mono-code font-semibold text-[var(--text-primary)]">
                              {result}
                            </span>
                          )}
                        </div>
                      </td>
                    );
                  })}
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* ---------- 2. BOARD (KANBAN) VIEW ---------- */}
        {activeView.type === 'board' && activeGroupProp && (
          <div className="flex gap-4 items-start overflow-x-auto pb-4 min-h-full">
            {boardColumns.map((col) => {
              const colCards = visibleRecords.filter((r) => {
                const raw = r.frontmatter[activeGroupProp.key];
                if (Array.isArray(raw)) {
                  const list = toStringList(raw);
                  return list.length === 0
                    ? col.value === 'Atanmamış'
                    : list.includes(col.value);
                }
                const val = raw ? String(raw) : 'Atanmamış';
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
                      col.value === 'Atanmamış'
                        ? null
                        : activeGroupProp.type === 'multi_select'
                          ? [col.value]
                          : col.value;
                    await onUpdateNoteFrontmatter(noteId, {
                      [activeGroupProp.key]: patchValue,
                      ...(activeGroupProp.type === 'status'
                        ? { done: col.value === 'Tamamlandı' }
                        : {}),
                    });
                  }}
                  className={`w-[276px] shrink-0 rounded-xl p-2.5 transition border ${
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
                      {col.value}
                    </span>
                    <span className="text-xs font-mono-code text-[var(--text-muted)]">
                      {colCards.length}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {colCards.map((card) => (
                      <div
                        key={card.id}
                        draggable
                        onDragStart={(e) => {
                          setDraggedNoteId(card.id);
                          e.dataTransfer.setData('text/plain', card.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDraggedNoteId(null);
                          setDragOverCol(null);
                        }}
                        onClick={() => onOpenNote(card.id)}
                        className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] p-3 hover:border-[var(--accent)] transition cursor-pointer group"
                        style={{ boxShadow: 'var(--shadow-sm)' }}
                      >
                        <div className="flex items-start gap-2 mb-2">
                          <span className="text-sm leading-none mt-0.5">
                            {card.icon || '📄'}
                          </span>
                          <div className="text-[13.5px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] leading-snug">
                            {card.title}
                          </div>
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
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      handleQuickAdd({
                        [activeGroupProp.key]:
                          col.value === 'Atanmamış'
                            ? null
                            : activeGroupProp.type === 'multi_select'
                              ? [col.value]
                              : col.value,
                      })
                    }
                    className="mt-2 w-full py-1.5 px-2 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)] transition cursor-pointer flex items-center gap-1"
                  >
                    <Plus size={13} /> Yeni
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* ---------- 3. GALLERY VIEW ---------- */}
        {activeView.type === 'gallery' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {visibleRecords.map((card) => (
              <div
                key={card.id}
                onClick={() => onOpenNote(card.id)}
                className="rounded-xl border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] overflow-hidden hover:border-[var(--accent)] transition cursor-pointer group flex flex-col"
                style={{ boxShadow: 'var(--shadow-sm)' }}
              >
                {/* Cover Preview Strip */}
                <div
                  className={`h-28 w-full relative flex items-center justify-center ${
                    card.cover ? `cover-${card.cover}` : 'bg-[var(--vsc-sidebar-bg)]'
                  }`}
                >
                  {!card.cover && (
                    <span className="text-4xl opacity-80">{card.icon || '📄'}</span>
                  )}
                </div>

                <div className="p-3.5 flex-1 flex flex-col">
                  <div className="flex items-center gap-1.5 mb-2">
                    <span className="text-base leading-none">
                      {card.icon || '📄'}
                    </span>
                    <div className="text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] truncate">
                      {card.title}
                    </div>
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
            ))}

            <button
              type="button"
              onClick={() => handleQuickAdd()}
              className="min-h-[190px] rounded-xl border border-dashed border-[var(--vsc-border-strong)] hover:border-[var(--accent)] hover:bg-[var(--notion-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex flex-col items-center justify-center gap-1.5 text-xs transition cursor-pointer"
            >
              <Plus size={18} />
              Yeni Kart
            </button>
          </div>
        )}

        {/* ---------- 4. LIST VIEW ---------- */}
        {activeView.type === 'list' && (
          <div className="max-w-4xl space-y-0.5">
            {visibleRecords.map((rec) => (
              <div
                key={rec.id}
                onClick={() => onOpenNote(rec.id)}
                className="flex items-center justify-between gap-4 px-3 py-2 rounded-md hover:bg-[var(--notion-hover)] transition cursor-pointer group"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="text-base leading-none shrink-0">
                    {rec.icon || '📄'}
                  </span>
                  <span className="text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent)] truncate">
                    {rec.title}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                  {visibleProps.slice(0, 4).map((prop) => (
                    <BasePropertyCell
                      key={prop.key}
                      note={rec}
                      prop={prop}
                      allNotes={allNotes}
                      compact
                      onUpdate={(patch) => onUpdateNoteFrontmatter(rec.id, patch)}
                    />
                  ))}
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={() => handleQuickAdd()}
              className="w-full text-left px-3 py-2 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)] flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={13} /> Yeni
            </button>
          </div>
        )}

        {/* ---------- 5. CALENDAR VIEW ---------- */}
        {activeView.type === 'calendar' && (
          <div className="rounded-xl border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60">
              <div className="flex items-center gap-3">
                <h3 className="text-lg font-bold text-[var(--text-primary)]">
                  {TR_MONTHS[calMonth]} {calYear}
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
                  Bugün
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
                        Tarih: {dp.label}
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
              {TR_WEEKDAYS.map((day) => (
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
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onOpenNote(item.id)}
                            style={{ backgroundColor: c.bg, color: c.fg }}
                            className="w-full text-left px-1.5 py-0.5 rounded text-[11px] font-medium truncate hover:brightness-95 transition cursor-pointer flex items-center gap-1"
                          >
                            <span>{item.icon || '📄'}</span>
                            <span className="truncate">{item.title}</span>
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
    </div>
  );
};

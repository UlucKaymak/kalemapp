import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  BaseConfig,
  BaseFilterOperator,
  BaseFilterRule,
  BaseOption,
  BasePropertyDef,
  BaseSortRule,
  BaseViewConfig,
} from '@shared/types';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import { resolveRelationFolder } from '@shared/baseEngine';
import { useDismissable } from '@/hooks/useDismissable';
import {
  BADGE_STYLES,
  PropertyTypeIcon,
  TagPill,
  getOptionColors,
} from './BasePropertyCell';
import { DatePickerCalendar } from './DatePickerCalendar';
import { AppIcon } from '@/components/common/AppIcon';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  Check,
  ChevronDown,
  Filter,
  GripVertical,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';

const ALL_OPERATORS: { value: BaseFilterOperator; label: string; enLabel: string }[] = [
  { value: 'equals', label: 'eşittir', enLabel: 'is' },
  { value: 'not_equals', label: 'eşit değildir', enLabel: 'is not' },
  { value: 'contains', label: 'içerir', enLabel: 'contains' },
  { value: 'not_contains', label: 'içermez', enLabel: 'does not contain' },
  { value: 'is_empty', label: 'boş', enLabel: 'is empty' },
  { value: 'is_not_empty', label: 'boş değil', enLabel: 'is not empty' },
  { value: 'gt', label: 'büyüktür (>)', enLabel: 'greater than (>)' },
  { value: 'lt', label: 'küçüktür (<)', enLabel: 'less than (<)' },
];

function operatorsForProperty(
  prop: BasePropertyDef | undefined,
  isEn: boolean
): { value: BaseFilterOperator; label: string }[] {
  const localize = (ops: typeof ALL_OPERATORS) =>
    ops.map((o) => ({ value: o.value, label: isEn ? o.enLabel : o.label }));
  if (!prop) {
    return localize(
      ALL_OPERATORS.filter((o) =>
        ['contains', 'not_contains', 'equals', 'not_equals', 'is_empty', 'is_not_empty'].includes(
          o.value
        )
      )
    );
  }
  switch (prop.type) {
    case 'status':
    case 'select':
    case 'priority':
    case 'person':
      return localize(
        ALL_OPERATORS.filter((o) =>
          ['equals', 'not_equals', 'is_empty', 'is_not_empty'].includes(o.value)
        )
      );
    case 'multi_select':
    case 'tags':
      return localize(
        ALL_OPERATORS.filter((o) =>
          ['contains', 'not_contains', 'is_empty', 'is_not_empty'].includes(o.value)
        )
      );
    case 'number':
    case 'formula':
    case 'date':
    case 'created_time':
      return localize(
        ALL_OPERATORS.filter((o) =>
          ['equals', 'not_equals', 'gt', 'lt', 'is_empty', 'is_not_empty'].includes(o.value)
        )
      );
    case 'checkbox':
      return [{ value: 'equals', label: isEn ? 'is' : 'durumu' }];
    default:
      return localize(
        ALL_OPERATORS.filter((o) =>
          ['contains', 'not_contains', 'equals', 'not_equals', 'is_empty', 'is_not_empty'].includes(
            o.value
          )
        )
      );
  }
}

function defaultOperatorForProperty(prop?: BasePropertyDef): BaseFilterOperator {
  if (!prop) return 'contains';
  if (
    prop.type === 'status' ||
    prop.type === 'select' ||
    prop.type === 'priority' ||
    prop.type === 'person' ||
    prop.type === 'checkbox' ||
    prop.type === 'date'
  ) {
    return 'equals';
  }
  return 'contains';
}

function opLabel(op: BaseFilterOperator, isEn: boolean): string {
  const found = ALL_OPERATORS.find((o) => o.value === op);
  if (!found) return op;
  return isEn ? found.enLabel : found.label;
}

function opSymbol(op: BaseFilterOperator, isEn: boolean): string {
  switch (op) {
    case 'equals':
      return '=';
    case 'not_equals':
      return '≠';
    case 'contains':
      return isEn ? 'contains' : 'içerir';
    case 'not_contains':
      return isEn ? 'does not contain' : 'içermez';
    case 'is_empty':
      return isEn ? 'empty' : 'boş';
    case 'is_not_empty':
      return isEn ? 'not empty' : 'dolu';
    case 'gt':
      return '>';
    case 'lt':
      return '<';
  }
}

const DEFAULT_STATUS_OPTIONS: BaseOption[] = [
  { value: 'Not started', color: 'slate', group: 'not_started' },
  { value: 'In progress', color: 'blue', group: 'in_progress' },
  { value: 'Finished', color: 'sage', group: 'finished' },
];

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
      const top = Math.min(rect.bottom + 6, window.innerHeight - 360);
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
      className="fixed z-[130] rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-xs select-none notion-font-sans overflow-hidden"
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
  const { bases, members, notes } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [openMenu, setOpenMenu] = useState<null | 'filter' | 'sort'>(null);

  // Filter sub-UI states
  const [pickingFilterProp, setPickingFilterProp] = useState(false);
  const [propQuery, setPropQuery] = useState('');
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);
  const [openOpMenu, setOpenOpMenu] = useState<{
    ruleId: string;
    anchorEl: HTMLElement;
  } | null>(null);
  const [opCoords, setOpCoords] = useState<{ top: number; left: number } | null>(null);

  // Sort sub-UI states
  const [pickingSortProp, setPickingSortProp] = useState(false);
  const [sortPropQuery, setSortPropQuery] = useState('');
  const [dragSortIdx, setDragSortIdx] = useState<number | null>(null);
  const [overSortIdx, setOverSortIdx] = useState<number | null>(null);

  const filterBtnRef = useRef<HTMLButtonElement | null>(null);
  const sortBtnRef = useRef<HTMLButtonElement | null>(null);

  const closeMenu = useCallback(() => {
    setOpenMenu(null);
    setPickingFilterProp(false);
    setPickingSortProp(false);
    setExpandedRuleId(null);
    setOpenOpMenu(null);
    setOpCoords(null);
    setPropQuery('');
    setSortPropQuery('');
  }, []);

  // Position the portaled operator dropdown cleanly outside FloatingPanel's overflow clip
  useEffect(() => {
    if (!openOpMenu) {
      setOpCoords(null);
      return;
    }
    const menuWidth = 152;
    const estHeight = 200;
    const update = () => {
      const rect = openOpMenu.anchorEl.getBoundingClientRect();
      const left = Math.min(
        Math.max(10, rect.left),
        window.innerWidth - menuWidth - 10
      );
      const fitsBelow = rect.bottom + 4 + estHeight <= window.innerHeight - 10;
      const top = fitsBelow
        ? rect.bottom + 4
        : Math.max(10, rect.top - estHeight - 4);
      setOpCoords({ top, left });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [openOpMenu]);

  const propByKey = (key: string): BasePropertyDef | undefined =>
    base.properties.find((p) => p.key === key);

  const getPropLabel = (key: string) => {
    if (key === 'title') return isEn ? 'Note' : 'Not';
    return propByKey(key)?.label || key;
  };

  const allFilterableProps = useMemo(
    () => [
      { key: 'title', label: isEn ? 'Note' : 'Not', type: 'title' as const },
      ...base.properties.map((p) => ({ key: p.key, label: p.label, type: p.type })),
    ],
    [base.properties, isEn]
  );

  const filterTooltip =
    view.filters.length > 0
      ? view.filters
          .map(
            (r) =>
              `${getPropLabel(r.property)} ${opSymbol(r.operator, isEn)}${
                r.operator !== 'is_empty' && r.operator !== 'is_not_empty' && r.value
                  ? ` ${r.value}`
                  : ''
              }`
          )
          .join(' · ')
      : isEn
        ? 'Filter'
        : 'Filtrele';

  const sortTooltip =
    view.sorts.length > 0
      ? view.sorts
          .map((s) => `${getPropLabel(s.property)} ${s.direction === 'asc' ? '↑' : '↓'}`)
          .join(' · ')
      : isEn
        ? 'Sort'
        : 'Sırala';

  const updateRule = (ruleId: string, patch: Partial<BaseFilterRule>) => {
    onChangeView({
      filters: view.filters.map((r) => (r.id === ruleId ? { ...r, ...patch } : r)),
    });
  };

  const removeRule = (ruleId: string) => {
    onChangeView({
      filters: view.filters.filter((r) => r.id !== ruleId),
    });
    if (expandedRuleId === ruleId) setExpandedRuleId(null);
    if (openOpMenu?.ruleId === ruleId) setOpenOpMenu(null);
  };

  const addFilterForProperty = (propKey: string) => {
    const prop = propByKey(propKey);
    const id = `f-${Date.now()}`;
    const nextRule: BaseFilterRule = {
      id,
      property: propKey,
      operator: defaultOperatorForProperty(prop),
      value: prop?.type === 'checkbox' ? 'true' : '',
    };
    onChangeView({ filters: [...view.filters, nextRule] });
    setPickingFilterProp(false);
    setPropQuery('');
    setExpandedRuleId(id);
    setOpenOpMenu(null);
  };

  const addSortForProperty = (propKey: string) => {
    const nextSort: BaseSortRule = {
      property: propKey,
      direction: 'asc',
    };
    onChangeView({ sorts: [...view.sorts, nextSort] });
    setPickingSortProp(false);
    setSortPropQuery('');
  };

  const reorderSort = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    const next = [...view.sorts];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onChangeView({ sorts: next });
  };

  const renderValueSummary = (rule: BaseFilterRule, prop?: BasePropertyDef) => {
    if (rule.operator === 'is_empty' || rule.operator === 'is_not_empty') {
      return null;
    }

    if (prop?.type === 'checkbox') {
      const checked = rule.value !== 'false';
      return (
        <button
          type="button"
          onClick={() => updateRule(rule.id, { value: checked ? 'false' : 'true' })}
          className="px-2 py-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
        >
          {checked ? (isEn ? 'Checked' : 'İşaretli') : isEn ? 'Unchecked' : 'İşaretsiz'}
        </button>
      );
    }

    const isChoiceProp =
      prop &&
      (prop.type === 'status' ||
        prop.type === 'priority' ||
        prop.type === 'select' ||
        prop.type === 'multi_select');

    if (isChoiceProp) {
      const options =
        prop.type === 'status' && (!prop.options || prop.options.length === 0)
          ? DEFAULT_STATUS_OPTIONS
          : prop.options || [];
      const colors = rule.value ? getOptionColors(options, rule.value) : null;
      return (
        <button
          type="button"
          onClick={() => {
            setOpenOpMenu(null);
            setExpandedRuleId((curr) => (curr === rule.id ? null : rule.id));
          }}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md hover:bg-[var(--vsc-hover)] cursor-pointer outline-none min-h-[24px]"
        >
          {rule.value ? (
            <TagPill
              label={rule.value}
              colors={colors}
              pill={prop.type === 'status'}
            />
          ) : (
            <span className="text-[11.5px] text-[var(--text-muted)] px-1">
              {isEn ? 'Select option…' : 'Seçenek seç…'}
            </span>
          )}
          <ChevronDown size={11} className="text-[var(--text-muted)]" />
        </button>
      );
    }

    if (prop?.type === 'person') {
      const matched = members.find(
        (m) =>
          m.name.toLowerCase() === rule.value.toLowerCase() ||
          m.handle.toLowerCase() === rule.value.toLowerCase()
      );
      return (
        <button
          type="button"
          onClick={() => {
            setOpenOpMenu(null);
            setExpandedRuleId((curr) => (curr === rule.id ? null : rule.id));
          }}
          className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-md hover:bg-[var(--vsc-hover)] cursor-pointer outline-none min-h-[24px]"
        >
          {rule.value ? (
            <>
              <span className="w-4 h-4 rounded-full bg-[var(--vsc-subtle)] text-[var(--text-primary)] text-[9px] font-bold flex items-center justify-center">
                {matched?.icon || rule.value.slice(0, 2).toUpperCase()}
              </span>
              <span className="text-[11.5px] text-[var(--text-primary)] font-medium">
                {matched?.name || rule.value}
              </span>
            </>
          ) : (
            <span className="text-[11.5px] text-[var(--text-muted)]">
              {isEn ? 'Select person…' : 'Kişi seç…'}
            </span>
          )}
          <ChevronDown size={11} className="text-[var(--text-muted)]" />
        </button>
      );
    }

    if (prop?.type === 'date' || prop?.type === 'created_time') {
      return (
        <button
          type="button"
          onClick={() => {
            setOpenOpMenu(null);
            setExpandedRuleId((curr) => (curr === rule.id ? null : rule.id));
          }}
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] hover:border-[var(--vsc-border-strong)] cursor-pointer outline-none min-h-[24px]"
        >
          <Calendar size={11} className="text-[var(--text-muted)]" />
          <span className="text-[11.5px] text-[var(--text-primary)] font-mono-code">
            {rule.value || (isEn ? 'Select date…' : 'Tarih seç…')}
          </span>
        </button>
      );
    }

    if (prop?.type === 'relation') {
      return (
        <button
          type="button"
          onClick={() => {
            setOpenOpMenu(null);
            setExpandedRuleId((curr) => (curr === rule.id ? null : rule.id));
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] hover:border-[var(--vsc-border-strong)] cursor-pointer outline-none min-h-[24px] max-w-[140px]"
        >
          <span className="text-[11.5px] text-[var(--text-primary)] truncate">
            {rule.value || (isEn ? 'Select page…' : 'Sayfa seç…')}
          </span>
          <ChevronDown size={11} className="text-[var(--text-muted)] shrink-0" />
        </button>
      );
    }

    // Text / Number / URL / Tags inline input
    return (
      <input
        type={prop?.type === 'number' ? 'number' : 'text'}
        value={rule.value}
        onChange={(e) => updateRule(rule.id, { value: e.target.value })}
        placeholder={isEn ? 'Type value...' : 'Değer yaz...'}
        className="flex-1 min-w-[90px] bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] focus:border-[var(--accent)] rounded-md px-2 py-0.5 text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
      />
    );
  };

  const renderExpandedValuePicker = (rule: BaseFilterRule, prop?: BasePropertyDef) => {
    if (
      expandedRuleId !== rule.id ||
      rule.operator === 'is_empty' ||
      rule.operator === 'is_not_empty'
    ) {
      return null;
    }

    if (
      prop &&
      (prop.type === 'status' ||
        prop.type === 'priority' ||
        prop.type === 'select' ||
        prop.type === 'multi_select')
    ) {
      const options =
        prop.type === 'status' && (!prop.options || prop.options.length === 0)
          ? DEFAULT_STATUS_OPTIONS
          : prop.options || [];
      return (
        <div className="mt-1.5 pt-1.5 border-t border-[var(--vsc-border)]/70 max-h-48 overflow-y-auto space-y-0.5">
          {options.map((opt) => {
            const selected = rule.value === opt.value;
            const c = BADGE_STYLES[opt.color] || BADGE_STYLES.slate;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  updateRule(rule.id, { value: selected ? '' : opt.value });
                  setExpandedRuleId(null);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] cursor-pointer outline-none ${
                  selected ? 'bg-[var(--vsc-hover)]' : ''
                }`}
              >
                <TagPill label={opt.value} colors={c} pill={prop.type === 'status'} />
                {selected && <Check size={12} className="text-[var(--text-primary)] shrink-0" />}
              </button>
            );
          })}
        </div>
      );
    }

    if (prop?.type === 'person') {
      return (
        <div className="mt-1.5 pt-1.5 border-t border-[var(--vsc-border)]/70 max-h-44 overflow-y-auto space-y-0.5">
          {members.map((m) => {
            const selected = rule.value.toLowerCase() === m.name.toLowerCase();
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  updateRule(rule.id, { value: selected ? '' : m.name });
                  setExpandedRuleId(null);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] cursor-pointer outline-none ${
                  selected ? 'bg-[var(--vsc-hover)]' : ''
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-[var(--vsc-subtle)] text-[var(--text-primary)] text-[10px] font-bold flex items-center justify-center shrink-0">
                    {m.icon || m.name.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="text-xs text-[var(--text-primary)] truncate">{m.name}</span>
                </span>
                {selected && <Check size={12} className="text-[var(--text-primary)] shrink-0" />}
              </button>
            );
          })}
        </div>
      );
    }

    if (prop?.type === 'date' || prop?.type === 'created_time') {
      return (
        <div className="mt-1.5 pt-1 border-t border-[var(--vsc-border)]/70">
          <DatePickerCalendar
            value={rule.value}
            onSelect={(iso) => {
              updateRule(rule.id, { value: iso || '' });
              setExpandedRuleId(null);
            }}
          />
        </div>
      );
    }

    if (prop?.type === 'relation') {
      const targetFolder = prop.relationTarget
        ? resolveRelationFolder(prop.relationTarget, bases)
        : '';
      const candidates = prop.relationTarget
        ? notes.filter(
            (n) =>
              !targetFolder ||
              n.folder === targetFolder ||
              n.folder.startsWith(`${targetFolder}/`)
          )
        : notes;
      return (
        <div className="mt-1.5 pt-1.5 border-t border-[var(--vsc-border)]/70 max-h-44 overflow-y-auto space-y-0.5">
          {candidates.slice(0, 30).map((cand) => {
            const selected = rule.value.toLowerCase() === cand.name.toLowerCase();
            return (
              <button
                key={cand.id}
                type="button"
                onClick={() => {
                  updateRule(rule.id, { value: selected ? '' : cand.name });
                  setExpandedRuleId(null);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] cursor-pointer outline-none ${
                  selected ? 'bg-[var(--vsc-hover)]' : ''
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <AppIcon
                    icon={cand.icon}
                    fallback="file-text"
                    size={12}
                    className="text-[var(--text-muted)]"
                  />
                  <span className="text-xs text-[var(--text-primary)] truncate">
                    {cand.title}
                  </span>
                </span>
                {selected && <Check size={12} className="text-[var(--text-primary)] shrink-0" />}
              </button>
            );
          })}
        </div>
      );
    }

    return null;
  };

  const showFilterPropertyPicker =
    pickingFilterProp || view.filters.length === 0;
  const filteredFilterProps = allFilterableProps.filter(
    (p) => !propQuery.trim() || p.label.toLowerCase().includes(propQuery.trim().toLowerCase())
  );

  const showSortPropertyPicker =
    pickingSortProp || view.sorts.length === 0;
  const filteredSortProps = allFilterableProps.filter(
    (p) =>
      !sortPropQuery.trim() ||
      p.label.toLowerCase().includes(sortPropQuery.trim().toLowerCase())
  );

  return (
    <>
      <button
        ref={filterBtnRef}
        type="button"
        onClick={() => {
          if (openMenu === 'filter') {
            closeMenu();
          } else {
            setOpenMenu('filter');
            setPickingFilterProp(view.filters.length === 0);
            setExpandedRuleId(null);
            setOpenOpMenu(null);
          }
        }}
        title={filterTooltip}
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs cursor-pointer transition outline-none ${
          view.filters.length > 0
            ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)]'
        }`}
      >
        <Filter size={12} />
        <span>{isEn ? 'Filter' : 'Filtrele'}</span>
        {view.filters.length > 0 && (
          <span className="font-mono-code text-[10px] opacity-75">
            {view.filters.length}
          </span>
        )}
      </button>

      <button
        ref={sortBtnRef}
        type="button"
        onClick={() => {
          if (openMenu === 'sort') {
            closeMenu();
          } else {
            setOpenMenu('sort');
            setPickingSortProp(view.sorts.length === 0);
          }
        }}
        title={sortTooltip}
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs cursor-pointer transition outline-none ${
          view.sorts.length > 0
            ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)]'
        }`}
      >
        <ArrowUpDown size={12} />
        <span>{isEn ? 'Sort' : 'Sırala'}</span>
        {view.sorts.length > 0 && (
          <span className="font-mono-code text-[10px] opacity-75">
            {view.sorts.length}
          </span>
        )}
      </button>

      {/* ==================== NOTION-STYLE FILTER POPOVER ==================== */}
      {openMenu === 'filter' && (
        <FloatingPanel
          anchorEl={filterBtnRef.current}
          width={showFilterPropertyPicker ? 248 : 372}
          onClose={closeMenu}
        >
          {showFilterPropertyPicker ? (
            <div className="p-1.5">
              <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-[var(--vsc-border)] mb-1">
                <Search size={12} className="text-[var(--text-muted)] shrink-0" />
                <input
                  autoFocus
                  type="text"
                  value={propQuery}
                  onChange={(e) => setPropQuery(e.target.value)}
                  placeholder={isEn ? 'Add filter...' : 'Filtre ekle...'}
                  className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                />
                {view.filters.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPickingFilterProp(false);
                      setPropQuery('');
                    }}
                    className="text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none shrink-0"
                  >
                    {isEn ? 'Back' : 'Geri'}
                  </button>
                )}
              </div>

              <div className="max-h-64 overflow-y-auto space-y-0.5">
                {filteredFilterProps.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => addFilterForProperty(p.key)}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] text-left cursor-pointer outline-none transition"
                  >
                    <PropertyTypeIcon type={p.type} size={13} />
                    <span className="truncate">{p.label}</span>
                  </button>
                ))}
                {filteredFilterProps.length === 0 && (
                  <div className="px-2.5 py-3 text-[11px] text-[var(--text-muted)] text-center">
                    {isEn ? 'No properties found' : 'Özellik bulunamadı'}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div
              className="p-2 space-y-2"
              onClick={() => {
                if (openOpMenu) setOpenOpMenu(null);
              }}
            >
              <div className="space-y-1.5 max-h-[380px] overflow-y-auto">
                {view.filters.map((rule, idx) => {
                  const prop = propByKey(rule.property);
                  const isOpOpen = openOpMenu?.ruleId === rule.id;

                  return (
                    <div
                      key={rule.id}
                      className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 p-2"
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {idx > 0 && (
                          <span className="text-[10px] font-mono-code uppercase text-[var(--text-muted)] mr-0.5">
                            {isEn ? 'AND' : 'VE'}
                          </span>
                        )}

                        {/* Property Badge */}
                        <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--text-primary)] px-1.5 py-0.5 rounded bg-[var(--vsc-elevated)] border border-[var(--vsc-border)] shrink-0">
                          <PropertyTypeIcon
                            type={prop?.type || 'title'}
                            size={11}
                          />
                          <span>{getPropLabel(rule.property)}</span>
                        </span>

                        {/* Custom Operator Selector (portaled above overflow container) */}
                        <div className="relative">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedRuleId(null);
                              const anchorEl = e.currentTarget;
                              setOpenOpMenu((curr) =>
                                curr?.ruleId === rule.id ? null : { ruleId: rule.id, anchorEl }
                              );
                            }}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11.5px] cursor-pointer outline-none transition ${
                              isOpOpen
                                ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                                : 'hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <span>{opLabel(rule.operator, isEn)}</span>
                            <ChevronDown size={10} className="opacity-70" />
                          </button>
                        </div>

                        {/* Value Summary / Trigger */}
                        <div className="flex-1 min-w-0 flex items-center">
                          {renderValueSummary(rule, prop)}
                        </div>

                        {/* Remove Rule */}
                        <button
                          type="button"
                          onClick={() => removeRule(rule.id)}
                          title={isEn ? 'Remove filter' : 'Filtreyi kaldır'}
                          className="p-1 rounded-md hover:bg-[var(--crimson-soft)] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer outline-none shrink-0"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>

                      {/* Expanded Rich Picker (Pills / Members / Calendar / Relations) */}
                      {renderExpandedValuePicker(rule, prop)}
                    </div>
                  );
                })}
              </div>

              <div className="pt-1.5 border-t border-[var(--vsc-border)] flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setExpandedRuleId(null);
                    setOpenOpMenu(null);
                    setPickingFilterProp(true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                >
                  <Plus size={12} /> {isEn ? 'Add filter' : 'Filtre ekle'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onChangeView({ filters: [] });
                    closeMenu();
                  }}
                  className="px-2 py-1 rounded-md hover:bg-[var(--crimson-soft)] text-[11px] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer outline-none"
                >
                  {isEn ? 'Clear all' : 'Tümünü temizle'}
                </button>
              </div>
            </div>
          )}
        </FloatingPanel>
      )}

      {/* Portaled Filter Operator Dropdown (never clipped by scroll container or FloatingPanel) */}
      {openMenu === 'filter' &&
        openOpMenu &&
        opCoords &&
        (() => {
          const activeRule = view.filters.find((r) => r.id === openOpMenu.ruleId);
          if (!activeRule) return null;
          const activeProp = propByKey(activeRule.property);
          const ops = operatorsForProperty(activeProp, isEn);
          return createPortal(
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{
                top: opCoords.top,
                left: opCoords.left,
                width: 152,
                boxShadow: 'var(--shadow-lg)',
              }}
              className="fixed z-[160] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 space-y-0.5 text-xs select-none notion-font-sans"
            >
              {ops.map((op) => (
                <button
                  key={op.value}
                  type="button"
                  onClick={() => {
                    updateRule(activeRule.id, { operator: op.value });
                    setOpenOpMenu(null);
                  }}
                  className={`w-full text-left px-2 py-1.5 rounded-md text-[11.5px] hover:bg-[var(--vsc-hover)] flex items-center justify-between cursor-pointer outline-none ${
                    activeRule.operator === op.value
                      ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <span>{op.label}</span>
                  {activeRule.operator === op.value && (
                    <Check size={11} className="text-[var(--accent)]" />
                  )}
                </button>
              ))}
            </div>,
            document.body
          );
        })()}

      {/* ==================== NOTION-STYLE SORT POPOVER ==================== */}
      {openMenu === 'sort' && (
        <FloatingPanel
          anchorEl={sortBtnRef.current}
          width={showSortPropertyPicker ? 248 : 304}
          onClose={closeMenu}
        >
          {showSortPropertyPicker ? (
            <div className="p-1.5">
              <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-[var(--vsc-border)] mb-1">
                <Search size={12} className="text-[var(--text-muted)] shrink-0" />
                <input
                  autoFocus
                  type="text"
                  value={sortPropQuery}
                  onChange={(e) => setSortPropQuery(e.target.value)}
                  placeholder={isEn ? 'Add sort...' : 'Sıralama ekle...'}
                  className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                />
                {view.sorts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPickingSortProp(false);
                      setSortPropQuery('');
                    }}
                    className="text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none shrink-0"
                  >
                    {isEn ? 'Back' : 'Geri'}
                  </button>
                )}
              </div>

              <div className="max-h-64 overflow-y-auto space-y-0.5">
                {filteredSortProps.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => addSortForProperty(p.key)}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] text-left cursor-pointer outline-none transition"
                  >
                    <PropertyTypeIcon type={p.type} size={13} />
                    <span className="truncate">{p.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div
              className="p-2 space-y-2"
              onClick={() => {
                if (openOpMenu) setOpenOpMenu(null);
              }}
            >
              <div className="space-y-1">
                {view.sorts.map((sort, idx) => {
                  const prop = propByKey(sort.property);
                  const isOver =
                    overSortIdx === idx && dragSortIdx !== null && dragSortIdx !== idx;
                  return (
                    <div
                      key={`${sort.property}-${idx}`}
                      draggable
                      onDragStart={() => setDragSortIdx(idx)}
                      onDragOver={(e) => {
                        if (dragSortIdx === null || dragSortIdx === idx) return;
                        e.preventDefault();
                        setOverSortIdx(idx);
                      }}
                      onDragLeave={() => {
                        setOverSortIdx((curr) => (curr === idx ? null : curr));
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragSortIdx !== null && dragSortIdx !== idx) {
                          reorderSort(dragSortIdx, idx);
                        }
                        setDragSortIdx(null);
                        setOverSortIdx(null);
                      }}
                      onDragEnd={() => {
                        setDragSortIdx(null);
                        setOverSortIdx(null);
                      }}
                      className={`flex items-center gap-1.5 px-1.5 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 ${
                        dragSortIdx === idx ? 'opacity-45' : ''
                      } ${isOver ? 'border-t-2 border-t-[var(--text-primary)]' : ''}`}
                    >
                      <span
                        className="text-[var(--text-muted)] cursor-grab active:cursor-grabbing shrink-0"
                        title={isEn ? 'Change priority order' : 'Öncelik sırasını değiştir'}
                      >
                        <GripVertical size={12} />
                      </span>

                      <span className="flex-1 min-w-0 inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-primary)] truncate">
                        <PropertyTypeIcon type={prop?.type || 'title'} size={12} />
                        <span className="truncate">{getPropLabel(sort.property)}</span>
                      </span>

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
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-primary)] cursor-pointer outline-none shrink-0"
                        title={isEn ? 'Toggle direction' : 'Yönü değiştir'}
                      >
                        {sort.direction === 'asc' ? (
                          <>
                            <ArrowUp size={10} />
                            <span>{isEn ? 'Ascending' : 'Artan'}</span>
                          </>
                        ) : (
                          <>
                            <ArrowDown size={10} />
                            <span>{isEn ? 'Descending' : 'Azalan'}</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onChangeView({
                            sorts: view.sorts.filter((_, i) => i !== idx),
                          })
                        }
                        className="p-1 rounded hover:bg-[var(--crimson-soft)] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer outline-none shrink-0"
                        title={isEn ? 'Remove sort' : 'Sıralamayı kaldır'}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="pt-1.5 border-t border-[var(--vsc-border)] flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setPickingSortProp(true)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                >
                  <Plus size={12} /> {isEn ? 'Add sort' : 'Sıralama ekle'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onChangeView({ sorts: [] });
                    closeMenu();
                  }}
                  className="px-2 py-1 rounded-md hover:bg-[var(--crimson-soft)] text-[11px] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer outline-none"
                >
                  {isEn ? 'Clear' : 'Temizle'}
                </button>
              </div>
            </div>
          )}
        </FloatingPanel>
      )}
    </>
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

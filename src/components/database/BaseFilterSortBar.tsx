import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BaseConfig,
  BaseFilterGroup,
  BaseFilterOperator,
  BaseFilterRule,
  BaseOption,
  BasePropertyDef,
  BaseSortRule,
  BaseViewConfig,
} from '@shared/types';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import {
  getFilterRuleValues,
  noteMatchesBase,
  resolveRelationFilterOptions,
} from '@shared/baseEngine';
import {
  BADGE_STYLES,
  getOptionColors,
  PropertyTypeIcon,
  TagPill,
} from './BasePropertyCell';
import { BaseDropdownSelect, ViewportPopover } from './BaseDropdownSelect';
import { DatePickerCalendar } from './DatePickerCalendar';
import { AppIcon } from '@/components/common/AppIcon';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Filter,
  GripVertical,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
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
  { value: 'gte', label: 'büyük eşittir (≥)', enLabel: 'at least (≥)' },
  { value: 'lt', label: 'küçüktür (<)', enLabel: 'less than (<)' },
  { value: 'lte', label: 'küçük eşittir (≤)', enLabel: 'at most (≤)' },
];

const RELATIVE_DATE_PRESETS: { value: string; label: string; enLabel: string }[] = [
  { value: '@today', label: 'Bugün', enLabel: 'Today' },
  { value: '@yesterday', label: 'Dün', enLabel: 'Yesterday' },
  { value: '@tomorrow', label: 'Yarın', enLabel: 'Tomorrow' },
  { value: '@past_week', label: 'Son 7 gün', enLabel: 'Past week' },
  { value: '@next_week', label: 'Gelecek 7 gün', enLabel: 'Next week' },
];

function formatDateTokenLabel(val: string, isEn: boolean): string {
  const found = RELATIVE_DATE_PRESETS.find((p) => p.value === val.trim().toLowerCase());
  if (found) return isEn ? found.enLabel : found.label;
  return val;
}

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
    case 'relation':
      return localize(
        ALL_OPERATORS.filter((o) =>
          ['contains', 'not_contains', 'equals', 'not_equals', 'is_empty', 'is_not_empty'].includes(
            o.value
          )
        )
      );
    case 'number':
    case 'formula':
      return localize(
        ALL_OPERATORS.filter((o) =>
          ['equals', 'not_equals', 'gt', 'gte', 'lt', 'lte', 'is_empty', 'is_not_empty'].includes(
            o.value
          )
        )
      );
    case 'date':
    case 'created_time':
      return [
        { value: 'equals', label: isEn ? 'is' : 'tarihi' },
        { value: 'not_equals', label: isEn ? 'is not' : 'tarihi değil' },
        { value: 'lt', label: isEn ? 'is before' : 'öncesinde' },
        { value: 'lte', label: isEn ? 'on or before' : 've öncesinde' },
        { value: 'gt', label: isEn ? 'is after' : 'sonrasında' },
        { value: 'gte', label: isEn ? 'on or after' : 've sonrasında' },
        { value: 'is_empty', label: isEn ? 'is empty' : 'boş' },
        { value: 'is_not_empty', label: isEn ? 'is not empty' : 'boş değil' },
      ];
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
    prop.type === 'date' ||
    prop.type === 'created_time'
  ) {
    return 'equals';
  }
  return 'contains';
}

function opLabel(op: BaseFilterOperator, isEn: boolean, prop?: BasePropertyDef): string {
  const list = operatorsForProperty(prop, isEn);
  const matched = list.find((o) => o.value === op);
  if (matched) return matched.label;
  const found = ALL_OPERATORS.find((o) => o.value === op);
  if (!found) return op;
  return isEn ? found.enLabel : found.label;
}

function opShortBadge(op: BaseFilterOperator, isEn: boolean): string {
  switch (op) {
    case 'equals':
      return ':';
    case 'not_equals':
      return '≠';
    case 'contains':
      return ':';
    case 'not_contains':
      return isEn ? 'not' : 'içermez';
    case 'is_empty':
      return isEn ? 'is empty' : 'boş';
    case 'is_not_empty':
      return isEn ? 'is not empty' : 'dolu';
    case 'gt':
      return '>';
    case 'gte':
      return '≥';
    case 'lt':
      return '<';
    case 'lte':
      return '≤';
  }
}

function isRuleConfigured(rule: BaseFilterRule, prop?: BasePropertyDef): boolean {
  if (rule.operator === 'is_empty' || rule.operator === 'is_not_empty') return true;
  if (prop?.type === 'checkbox') return true;
  return getFilterRuleValues(rule).length > 0;
}

const DEFAULT_STATUS_OPTIONS: BaseOption[] = [
  { value: 'Not started', color: 'slate', group: 'not_started' },
  { value: 'In progress', color: 'amber', group: 'in_progress' },
  { value: 'Done', color: 'sage', group: 'finished' },
];

// ============================================================================
// Reusable Viewport-Measured Portaled Popover anchored to any trigger / pill
// ============================================================================
const FloatingPanel: React.FC<{
  anchorEl: HTMLElement | null;
  width: number;
  align?: 'left' | 'right';
  onClose: () => void;
  children: React.ReactNode;
}> = ({ anchorEl, width, align = 'left', onClose, children }) => (
  <ViewportPopover
    anchorEl={anchorEl}
    width={width}
    align={align}
    zIndex={140}
    onClose={onClose}
  >
    {children}
  </ViewportPopover>
);

// ============================================================================
// Shared Multi-Option / Rich Rule Value Editor (used in both Pill & Advanced Popovers)
// ============================================================================
const FilterRuleValueEditor: React.FC<{
  rule: BaseFilterRule;
  prop?: BasePropertyDef;
  base: BaseConfig;
  allVaultTags: string[];
  compact?: boolean;
  onUpdateRule: (patch: Partial<BaseFilterRule>) => void;
  onDone?: () => void;
}> = ({ rule, prop, base, allVaultTags, compact = false, onUpdateRule, onDone }) => {
  const { bases, members, notes } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [search, setSearch] = useState('');

  if (rule.operator === 'is_empty' || rule.operator === 'is_not_empty') {
    return null;
  }

  const toggleVal = (rawVal: string) => {
    const trimmed = rawVal.trim();
    if (!trimmed) return;
    const current = getFilterRuleValues(rule);
    const lower = trimmed.toLowerCase();
    const exists = current.some((v) => v.toLowerCase() === lower);
    const next = exists
      ? current.filter((v) => v.toLowerCase() !== lower)
      : [...current, trimmed];
    onUpdateRule({
      value: next[0] || '',
      values: next.length > 0 ? next : undefined,
    });
  };

  const clearVals = () => onUpdateRule({ value: '', values: undefined });

  const renderCheckbox = (checked: boolean) => (
    <span
      className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center shrink-0 transition ${
        checked
          ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)]'
          : 'border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)]'
      }`}
    >
      {checked && <Check size={10} strokeWidth={3} />}
    </span>
  );

  const renderFooter = (selectedCount: number) => (
    <div className="mt-1.5 pt-1.5 border-t border-[var(--vsc-border)]/60 flex items-center justify-between text-[11px]">
      <div className="flex items-center gap-2 text-[var(--text-muted)]">
        <span>
          {selectedCount > 0
            ? isEn
              ? `${selectedCount} selected`
              : `${selectedCount} seçili`
            : isEn
              ? 'Select one or more'
              : 'Birden fazla seçilebilir'}
        </span>
        {selectedCount > 0 && (
          <button
            type="button"
            onClick={clearVals}
            className="text-[var(--text-secondary)] hover:text-[var(--crimson)] cursor-pointer outline-none"
          >
            {isEn ? 'Clear' : 'Temizle'}
          </button>
        )}
      </div>
      {onDone && (
        <button
          type="button"
          onClick={onDone}
          className="px-2 py-0.5 rounded bg-[var(--vsc-hover)] hover:bg-[var(--vsc-subtle)] text-[var(--text-primary)] font-medium cursor-pointer outline-none"
        >
          {isEn ? 'Done' : 'Tamam'}
        </button>
      )}
    </div>
  );

  if (prop?.type === 'checkbox') {
    const isChecked = rule.value !== 'false';
    return (
      <div className="space-y-0.5">
        {[
          { val: 'true', label: isEn ? 'Checked' : 'İşaretli' },
          { val: 'false', label: isEn ? 'Unchecked' : 'İşaretsiz' },
        ].map((item) => {
          const active = (item.val === 'true') === isChecked;
          return (
            <button
              key={item.val}
              type="button"
              onClick={() => {
                onUpdateRule({ value: item.val, values: undefined });
                onDone?.();
              }}
              className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] cursor-pointer outline-none ${
                active ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)] font-medium' : 'text-[var(--text-secondary)]'
              }`}
            >
              <span>{item.label}</span>
              {active && <Check size={12} className="text-[var(--accent)]" />}
            </button>
          );
        })}
      </div>
    );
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
    const selectedVals = getFilterRuleValues(rule);
    const selectedSet = new Set(selectedVals.map((v) => v.toLowerCase()));
    const q = search.trim().toLowerCase();
    const filtered = q ? options.filter((o) => o.value.toLowerCase().includes(q)) : options;

    return (
      <div>
        {options.length > 5 && (
          <div className="flex items-center gap-1.5 px-2 py-1 mb-1.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]">
            <Search size={11} className="text-[var(--text-muted)] shrink-0" />
            <input
              autoFocus={!compact}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isEn ? 'Search options...' : 'Seçenek ara...'}
              className="w-full bg-transparent text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
          </div>
        )}
        <div className="max-h-48 overflow-y-auto space-y-0.5">
          {filtered.map((opt) => {
            const selected = selectedSet.has(opt.value.toLowerCase());
            const colors = BADGE_STYLES[opt.color] || BADGE_STYLES.slate;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => toggleVal(opt.value)}
                className={`w-full flex items-center gap-2 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] cursor-pointer outline-none ${
                  selected ? 'bg-[var(--vsc-hover)]/75' : ''
                }`}
              >
                {renderCheckbox(selected)}
                <TagPill label={opt.value} colors={colors} pill={prop.type === 'status'} />
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="px-2 py-2 text-[11px] text-[var(--text-muted)] text-center">
              {isEn ? 'No matching options' : 'Eşleşen seçenek yok'}
            </div>
          )}
        </div>
        {renderFooter(selectedVals.length)}
      </div>
    );
  }

  if (prop?.type === 'tags') {
    const selectedVals = getFilterRuleValues(rule).map((t) => t.replace(/^#/, ''));
    const selectedSet = new Set(selectedVals.map((v) => v.toLowerCase()));
    const q = search.replace(/^#/, '').trim();
    const qLower = q.toLowerCase();
    const candidates = Array.from(new Set([...allVaultTags, ...selectedVals]));
    const filtered = qLower
      ? candidates.filter((t) => t.toLowerCase().includes(qLower))
      : candidates;
    const canAdd = Boolean(q) && !candidates.some((t) => t.toLowerCase() === qLower);

    return (
      <div>
        <div className="flex items-center gap-1.5 px-2 py-1 mb-1.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]">
          <Search size={11} className="text-[var(--text-muted)] shrink-0" />
          <input
            autoFocus={!compact}
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && q) {
                e.preventDefault();
                toggleVal(q);
                setSearch('');
              }
            }}
            placeholder={isEn ? 'Search or add tag...' : 'Etiket ara veya ekle...'}
            className="w-full bg-transparent text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
          />
        </div>
        <div className="max-h-44 overflow-y-auto space-y-0.5">
          {canAdd && (
            <button
              type="button"
              onClick={() => {
                toggleVal(q);
                setSearch('');
              }}
              className="w-full flex items-center gap-2 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] text-xs text-[var(--accent)] cursor-pointer outline-none"
            >
              <Plus size={12} />
              <span>#{q}</span>
            </button>
          )}
          {filtered.map((tag) => {
            const selected = selectedSet.has(tag.toLowerCase());
            return (
              <button
                key={tag}
                type="button"
                onClick={() => toggleVal(tag)}
                className={`w-full flex items-center gap-2 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] cursor-pointer outline-none ${
                  selected ? 'bg-[var(--vsc-hover)]/75' : ''
                }`}
              >
                {renderCheckbox(selected)}
                <TagPill label={`#${tag}`} colors={getOptionColors(prop.options, tag)} />
              </button>
            );
          })}
          {filtered.length === 0 && !canAdd && (
            <div className="px-2 py-2 text-[11px] text-[var(--text-muted)] text-center">
              {isEn ? 'No tags found' : 'Etiket bulunamadı'}
            </div>
          )}
        </div>
        {renderFooter(selectedVals.length)}
      </div>
    );
  }

  if (prop?.type === 'person') {
    const selectedVals = getFilterRuleValues(rule);
    const selectedSet = new Set(selectedVals.map((v) => v.toLowerCase()));
    const q = search.trim().toLowerCase();
    const filtered = q
      ? members.filter(
          (m) =>
            m.name.toLowerCase().includes(q) || m.handle.toLowerCase().includes(q)
        )
      : members;

    return (
      <div>
        {members.length > 5 && (
          <div className="flex items-center gap-1.5 px-2 py-1 mb-1.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]">
            <Search size={11} className="text-[var(--text-muted)] shrink-0" />
            <input
              autoFocus={!compact}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isEn ? 'Search people...' : 'Kişi ara...'}
              className="w-full bg-transparent text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
          </div>
        )}
        <div className="max-h-44 overflow-y-auto space-y-0.5">
          {filtered.map((m) => {
            const selected =
              selectedSet.has(m.name.toLowerCase()) ||
              selectedSet.has(m.handle.toLowerCase());
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => toggleVal(m.name)}
                className={`w-full flex items-center gap-2 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] cursor-pointer outline-none ${
                  selected ? 'bg-[var(--vsc-hover)]/75' : ''
                }`}
              >
                {renderCheckbox(selected)}
                <span className="w-5 h-5 rounded-full bg-[var(--vsc-subtle)] text-[var(--text-primary)] text-[10px] font-bold flex items-center justify-center shrink-0">
                  {m.icon || m.name.slice(0, 2).toUpperCase()}
                </span>
                <span className="text-xs text-[var(--text-primary)] truncate">{m.name}</span>
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="px-2 py-2 text-[11px] text-[var(--text-muted)] text-center">
              {isEn ? 'No members found' : 'Üye bulunamadı'}
            </div>
          )}
        </div>
        {renderFooter(selectedVals.length)}
      </div>
    );
  }

  if (prop?.type === 'relation') {
    const selectedVals = getFilterRuleValues(rule);
    const candidates = resolveRelationFilterOptions(
      base,
      prop,
      bases,
      notes,
      selectedVals
    );
    const selectedSet = new Set(selectedVals.map((v) => v.toLowerCase()));
    const q = search.trim().toLowerCase();
    const filtered = q
      ? candidates.filter(
          (c) => c.label.toLowerCase().includes(q) || c.value.toLowerCase().includes(q)
        )
      : candidates;

    return (
      <div>
        {candidates.length > 5 && (
          <div className="flex items-center gap-1.5 px-2 py-1 mb-1.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]">
            <Search size={11} className="text-[var(--text-muted)] shrink-0" />
            <input
              autoFocus={!compact}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isEn ? 'Search pages...' : 'Sayfa ara...'}
              className="w-full bg-transparent text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
          </div>
        )}
        <div className="max-h-44 overflow-y-auto space-y-0.5">
          {filtered.slice(0, 50).map((cand) => {
            const selected =
              selectedSet.has(cand.value.toLowerCase()) ||
              selectedSet.has(cand.label.toLowerCase());
            return (
              <button
                key={cand.value}
                type="button"
                onClick={() => toggleVal(cand.value)}
                className={`w-full flex items-center gap-2 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] cursor-pointer outline-none ${
                  selected ? 'bg-[var(--vsc-hover)]/75' : ''
                }`}
              >
                {renderCheckbox(selected)}
                <AppIcon
                  icon={cand.icon}
                  fallback="file-text"
                  size={12}
                  className="text-[var(--text-muted)] shrink-0"
                />
                <span className="text-xs text-[var(--text-primary)] truncate">{cand.label}</span>
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="px-2 py-2 text-[11px] text-[var(--text-muted)] text-center">
              {isEn ? 'No options available' : 'Seçenek bulunamadı'}
            </div>
          )}
        </div>
        {renderFooter(selectedVals.length)}
      </div>
    );
  }

  if (prop?.type === 'date' || prop?.type === 'created_time') {
    const currentLower = rule.value.trim().toLowerCase();
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1">
          {RELATIVE_DATE_PRESETS.map((preset) => {
            const active = currentLower === preset.value;
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => {
                  onUpdateRule({ value: active ? '' : preset.value, values: undefined });
                }}
                className={`px-2 py-0.5 rounded-md border text-[11px] transition cursor-pointer outline-none ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                    : 'border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                }`}
              >
                {isEn ? preset.enLabel : preset.label}
              </button>
            );
          })}
        </div>
        <div className="pt-1 border-t border-[var(--vsc-border)]/60">
          <DatePickerCalendar
            value={rule.value.startsWith('@') ? '' : rule.value}
            onSelect={(iso) => {
              onUpdateRule({ value: iso || '', values: undefined });
              onDone?.();
            }}
          />
        </div>
      </div>
    );
  }

  // Generic Text / Number / URL / Email / Title input
  return (
    <div className="flex items-center gap-1.5">
      <input
        autoFocus={!compact}
        type={prop?.type === 'number' || prop?.type === 'formula' ? 'number' : 'text'}
        value={rule.value}
        onChange={(e) => onUpdateRule({ value: e.target.value, values: undefined })}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onDone?.();
          }
        }}
        placeholder={isEn ? 'Type a value...' : 'Değer yazın...'}
        className="w-full bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] rounded-md px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
      />
      {rule.value && (
        <button
          type="button"
          onClick={clearVals}
          title={isEn ? 'Clear' : 'Temizle'}
          className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none shrink-0"
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
};

// ============================================================================
// Kalem Sort Popover (shared between Toolbar Sort trigger and Sort Pill)
// ============================================================================
const KalemSortPopover: React.FC<{
  anchorEl: HTMLElement | null;
  align?: 'left' | 'right';
  base: BaseConfig;
  view: BaseViewConfig;
  onChangeView: (patch: Partial<BaseViewConfig>) => void;
  onClose: () => void;
}> = ({ anchorEl, align = 'left', base, view, onChangeView, onClose }) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [pickingProp, setPickingProp] = useState(view.sorts.length === 0);
  const [propQuery, setPropQuery] = useState('');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  const allProps = useMemo(
    () => [
      { key: 'title', label: base.titleLabel || (isEn ? 'Note' : 'Not'), type: 'title' as const },
      ...base.properties.map((p) => ({ key: p.key, label: p.label, type: p.type })),
    ],
    [base.properties, base.titleLabel, isEn]
  );

  const filteredProps = allProps.filter(
    (p) => !propQuery.trim() || p.label.toLowerCase().includes(propQuery.trim().toLowerCase())
  );

  const addSort = (propKey: string) => {
    const nextSort: BaseSortRule = { property: propKey, direction: 'asc' };
    onChangeView({ sorts: [...view.sorts, nextSort] });
    setPickingProp(false);
    setPropQuery('');
  };

  const reorderSort = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    const next = [...view.sorts];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onChangeView({ sorts: next });
  };

  return (
    <FloatingPanel
      anchorEl={anchorEl}
      width={pickingProp || view.sorts.length === 0 ? 248 : 352}
      align={align}
      onClose={onClose}
    >
      {pickingProp || view.sorts.length === 0 ? (
        <div className="p-1.5">
          <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-[var(--vsc-border)] mb-1">
            <Search size={12} className="text-[var(--text-muted)] shrink-0" />
            <input
              autoFocus
              type="text"
              value={propQuery}
              onChange={(e) => setPropQuery(e.target.value)}
              placeholder={isEn ? 'Sort by...' : 'Sıralama ölçütü...'}
              className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
            {view.sorts.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPickingProp(false);
                  setPropQuery('');
                }}
                className="text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none shrink-0"
              >
                {isEn ? 'Back' : 'Geri'}
              </button>
            )}
          </div>
          <div className="max-h-64 overflow-y-auto space-y-0.5">
            {filteredProps.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => addSort(p.key)}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] text-left cursor-pointer outline-none transition"
              >
                <PropertyTypeIcon type={p.type} size={13} />
                <span className="truncate">{p.label}</span>
              </button>
            ))}
            {filteredProps.length === 0 && (
              <div className="px-2.5 py-3 text-[11px] text-[var(--text-muted)] text-center">
                {isEn ? 'No properties found' : 'Özellik bulunamadı'}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="p-2 space-y-1.5">
          <div className="space-y-1 max-h-64 overflow-y-auto">
            {view.sorts.map((sort, idx) => {
              const isOver = overIdx === idx && dragIdx !== null && dragIdx !== idx;
              return (
                <div
                  key={`${sort.property}-${idx}`}
                  draggable
                  onDragStart={(e) => {
                    setDragIdx(idx);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(idx));
                  }}
                  onDragOver={(e) => {
                    if (dragIdx === null || dragIdx === idx) return;
                    e.preventDefault();
                    setOverIdx(idx);
                  }}
                  onDragLeave={() => setOverIdx((curr) => (curr === idx ? null : curr))}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragIdx !== null && dragIdx !== idx) {
                      reorderSort(dragIdx, idx);
                    }
                    setDragIdx(null);
                    setOverIdx(null);
                  }}
                  onDragEnd={() => {
                    setDragIdx(null);
                    setOverIdx(null);
                  }}
                  className={`flex items-center gap-1.5 px-1.5 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60 transition ${
                    dragIdx === idx ? 'opacity-45' : ''
                  } ${isOver ? 'border-t-2 border-t-[var(--accent)]' : ''}`}
                >
                  <span
                    className="text-[var(--text-muted)] cursor-grab active:cursor-grabbing shrink-0"
                    title={isEn ? 'Drag to change priority' : 'Önceliği değiştirmek için sürükle'}
                  >
                    <GripVertical size={12} />
                  </span>

                  <BaseDropdownSelect
                    value={sort.property}
                    options={allProps.map((p) => ({
                      value: p.key,
                      label: p.label,
                      icon: <PropertyTypeIcon type={p.type} size={11} />,
                    }))}
                    onChange={(val) =>
                      onChangeView({
                        sorts: view.sorts.map((s, i) =>
                          i === idx ? { ...s, property: val } : s
                        ),
                      })
                    }
                    menuWidth={196}
                    triggerClassName="flex-1 min-w-0 justify-between bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] px-1.5 py-1 text-[11.5px] text-[var(--text-primary)]"
                  />

                  <BaseDropdownSelect
                    value={sort.direction}
                    options={[
                      {
                        value: 'asc',
                        label: isEn ? 'Ascending' : 'Artan',
                        icon: <ArrowUp size={11} />,
                      },
                      {
                        value: 'desc',
                        label: isEn ? 'Descending' : 'Azalan',
                        icon: <ArrowDown size={11} />,
                      },
                    ]}
                    onChange={(val) =>
                      onChangeView({
                        sorts: view.sorts.map((s, i) =>
                          i === idx
                            ? { ...s, direction: val as 'asc' | 'desc' }
                            : s
                        ),
                      })
                    }
                    menuWidth={132}
                    triggerClassName="bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] px-1.5 py-1 text-[11.5px] text-[var(--text-primary)] shrink-0"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      onChangeView({
                        sorts: view.sorts.filter((_, i) => i !== idx),
                      })
                    }
                    title={isEn ? 'Remove sort' : 'Sıralamayı kaldır'}
                    className="p-1 rounded hover:bg-[var(--crimson-soft)] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer outline-none shrink-0"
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
              onClick={() => setPickingProp(true)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
            >
              <Plus size={12} /> {isEn ? 'Add sort' : 'Sıralama ekle'}
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeView({ sorts: [] });
                onClose();
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--crimson-soft)] text-[11.5px] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer outline-none"
            >
              <Trash2 size={11} /> {isEn ? 'Delete sort' : 'Sıralamayı sil'}
            </button>
          </div>
        </div>
      )}
    </FloatingPanel>
  );
};

// ============================================================================
// Kalem "Add Filter" Property Picker Popover (with "+ Add advanced filter")
// ============================================================================
const AddFilterPropertyPopover: React.FC<{
  anchorEl: HTMLElement | null;
  align?: 'left' | 'right';
  base: BaseConfig;
  hasAdvancedFilter: boolean;
  onSelectProperty: (propKey: string) => void;
  onAddAdvancedFilter: () => void;
  onClose: () => void;
}> = ({
  anchorEl,
  align = 'left',
  base,
  hasAdvancedFilter,
  onSelectProperty,
  onAddAdvancedFilter,
  onClose,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [query, setQuery] = useState('');

  const allProps = useMemo(
    () => [
      { key: 'title', label: base.titleLabel || (isEn ? 'Note' : 'Not'), type: 'title' as const },
      ...base.properties.map((p) => ({ key: p.key, label: p.label, type: p.type })),
    ],
    [base.properties, base.titleLabel, isEn]
  );

  const filtered = allProps.filter(
    (p) => !query.trim() || p.label.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <FloatingPanel anchorEl={anchorEl} width={256} align={align} onClose={onClose}>
      <div className="p-1.5">
        <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-[var(--vsc-border)] mb-1">
          <Search size={12} className="text-[var(--text-muted)] shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isEn ? 'Filter by...' : 'Filtreleme ölçütü...'}
            className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
          />
        </div>
        <div className="max-h-60 overflow-y-auto space-y-0.5">
          {filtered.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => onSelectProperty(p.key)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] text-left cursor-pointer outline-none transition"
            >
              <PropertyTypeIcon type={p.type} size={13} />
              <span className="truncate">{p.label}</span>
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="px-2.5 py-3 text-[11px] text-[var(--text-muted)] text-center">
              {isEn ? 'No properties found' : 'Özellik bulunamadı'}
            </div>
          )}
        </div>
        <div className="mt-1 pt-1 border-t border-[var(--vsc-border)]">
          <button
            type="button"
            onClick={onAddAdvancedFilter}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-left cursor-pointer outline-none transition"
          >
            <Sparkles size={12} className="text-[var(--accent)] shrink-0" />
            <span>
              {hasAdvancedFilter
                ? isEn
                  ? 'Edit advanced filter (AND / OR)'
                  : 'Gelişmiş filtreyi düzenle (VE / VEYA)'
                : isEn
                  ? 'Add advanced filter (AND / OR)'
                  : 'Gelişmiş filtre ekle (VE / VEYA)'}
            </span>
          </button>
        </div>
      </div>
    </FloatingPanel>
  );
};

// ============================================================================
// 1. Right-Toolbar Triggers: Filter & Sort Buttons (Kalem-style)
// ============================================================================
interface FilterSortTriggersProps {
  base: BaseConfig;
  view: BaseViewConfig;
  iconOnly?: boolean;
  barOpen?: boolean;
  onToggleBar?: () => void;
  onOpenBarForRule?: (ruleId: string) => void;
  onOpenBarForAdvanced?: () => void;
  onOpenBarForSort?: () => void;
  onChangeView: (patch: Partial<BaseViewConfig>) => void;
}

export const FilterSortTriggers: React.FC<FilterSortTriggersProps> = ({
  base,
  view,
  iconOnly = false,
  barOpen,
  onToggleBar,
  onOpenBarForRule,
  onOpenBarForAdvanced,
  onOpenBarForSort,
  onChangeView,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [openMenu, setOpenMenu] = useState<'add-filter' | 'sort' | null>(null);
  const filterBtnRef = useRef<HTMLButtonElement | null>(null);
  const sortBtnRef = useRef<HTMLButtonElement | null>(null);

  const propByKey = (key: string) => base.properties.find((p) => p.key === key);

  const totalFilterCount =
    view.filters.length + (view.advancedFilters?.rules.length ? 1 : 0);
  const hasFilters = totalFilterCount > 0;
  const hasSorts = view.sorts.length > 0;

  const handleAddSimpleFilter = (propKey: string) => {
    const prop = propByKey(propKey);
    const id = `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nextRule: BaseFilterRule = {
      id,
      property: propKey,
      operator: defaultOperatorForProperty(prop),
      value: prop?.type === 'checkbox' ? 'true' : '',
    };
    onChangeView({ filters: [...view.filters, nextRule] });
    setOpenMenu(null);
    onOpenBarForRule?.(id);
  };

  const handleAddAdvanced = () => {
    setOpenMenu(null);
    if (!view.advancedFilters || view.advancedFilters.rules.length === 0) {
      const firstProp = base.properties[0];
      const defaultKey = firstProp ? firstProp.key : 'title';
      onChangeView({
        advancedFilters: {
          combinator: 'and',
          rules: [
            {
              id: `af-${Date.now()}`,
              property: defaultKey,
              operator: defaultOperatorForProperty(firstProp),
              value: firstProp?.type === 'checkbox' ? 'true' : '',
            },
          ],
        },
      });
    }
    onOpenBarForAdvanced?.();
  };

  return (
    <>
      <button
        ref={filterBtnRef}
        type="button"
        onClick={() => {
          if (hasFilters && !barOpen && onToggleBar) {
            setOpenMenu(null);
            onToggleBar();
          } else {
            setOpenMenu((curr) => (curr === 'add-filter' ? null : 'add-filter'));
          }
        }}
        title={
          hasFilters && !barOpen
            ? isEn
              ? 'Show active filters'
              : 'Aktif filtreleri göster'
            : isEn
              ? 'Add filter'
              : 'Filtre ekle'
        }
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs cursor-pointer transition outline-none ${
          hasFilters
            ? 'text-[var(--accent)] bg-[var(--accent-soft)]/70 hover:bg-[var(--accent-soft)] font-medium'
            : openMenu === 'add-filter'
              ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)]'
        }`}
      >
        <Filter size={iconOnly ? 13 : 12} />
        {!iconOnly && <span>{isEn ? 'Filter' : 'Filtrele'}</span>}
        {hasFilters && (
          <span className="font-mono-code text-[10px]">{totalFilterCount}</span>
        )}
      </button>

      <button
        ref={sortBtnRef}
        type="button"
        onClick={() => {
          if (hasSorts && onOpenBarForSort) {
            setOpenMenu(null);
            onOpenBarForSort();
          } else {
            setOpenMenu((curr) => (curr === 'sort' ? null : 'sort'));
          }
        }}
        title={isEn ? 'Sort' : 'Sırala'}
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs cursor-pointer transition outline-none ${
          hasSorts
            ? 'text-[var(--accent)] bg-[var(--accent-soft)]/70 hover:bg-[var(--accent-soft)] font-medium'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)]'
        }`}
      >
        <ArrowUpDown size={iconOnly ? 13 : 12} />
        {!iconOnly && <span>{isEn ? 'Sort' : 'Sırala'}</span>}
        {hasSorts && (
          <span className="font-mono-code text-[10px]">{view.sorts.length}</span>
        )}
      </button>

      {openMenu === 'add-filter' && (
        <AddFilterPropertyPopover
          anchorEl={filterBtnRef.current}
          align="right"
          base={base}
          hasAdvancedFilter={Boolean(view.advancedFilters?.rules.length)}
          onSelectProperty={handleAddSimpleFilter}
          onAddAdvancedFilter={handleAddAdvanced}
          onClose={() => setOpenMenu(null)}
        />
      )}

      {openMenu === 'sort' && (
        <KalemSortPopover
          anchorEl={sortBtnRef.current}
          align="right"
          base={base}
          view={view}
          onChangeView={onChangeView}
          onClose={() => setOpenMenu(null)}
        />
      )}
    </>
  );
};

// ============================================================================
// 2. Inline Kalem-Style Filter & Sort Pill Bar (below view tabs)
// ============================================================================
export interface FilterSortBarRequest {
  type: 'rule' | 'advanced' | 'sort';
  ruleId?: string;
  nonce: number;
}

interface FilterSortPillBarProps {
  base: BaseConfig;
  view: BaseViewConfig;
  visible: boolean;
  openRequest?: FilterSortBarRequest | null;
  onChangeView: (patch: Partial<BaseViewConfig>) => void;
  onHideBar?: () => void;
  onCollapseBar?: () => void;
}

export const FilterSortPillBar: React.FC<FilterSortPillBarProps> = ({
  base,
  view,
  visible,
  openRequest,
  onChangeView,
  onHideBar,
  onCollapseBar,
}) => {
  const { notes, members } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [activePopover, setActivePopover] = useState<
    | { kind: 'sort' }
    | { kind: 'rule'; ruleId: string }
    | { kind: 'advanced' }
    | { kind: 'add-filter' }
    | null
  >(null);
  const [ruleMoreOpen, setRuleMoreOpen] = useState(false);
  const [expandedAdvRuleId, setExpandedAdvRuleId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const sortPillRef = useRef<HTMLDivElement | null>(null);
  const advPillRef = useRef<HTMLDivElement | null>(null);
  const addFilterBtnRef = useRef<HTMLButtonElement | null>(null);
  const rulePillRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const propByKey = useCallback(
    (key: string) => base.properties.find((p) => p.key === key),
    [base.properties]
  );

  const getPropLabel = useCallback(
    (key: string) => {
      if (key === 'title') return base.titleLabel || (isEn ? 'Note' : 'Not');
      return propByKey(key)?.label || key;
    },
    [base.titleLabel, isEn, propByKey]
  );

  const allVaultTags = useMemo(() => {
    const seen = new Map<string, string>();
    const scopedNotes = notes.filter((n) => noteMatchesBase(n, base));
    for (const n of scopedNotes) {
      for (const rawTag of n.tags || []) {
        const clean = String(rawTag || '').replace(/^#/, '').trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (!seen.has(key)) seen.set(key, clean);
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, locale));
  }, [notes, base, locale]);

  // Honor external open requests from toolbar buttons (e.g., auto-open newly added pill!)
  useEffect(() => {
    if (!openRequest) return;
    if (openRequest.type === 'rule' && openRequest.ruleId) {
      setActivePopover({ kind: 'rule', ruleId: openRequest.ruleId });
      setRuleMoreOpen(false);
    } else if (openRequest.type === 'advanced') {
      setActivePopover({ kind: 'advanced' });
    } else if (openRequest.type === 'sort') {
      setActivePopover({ kind: 'sort' });
    }
  }, [openRequest]);

  const hasSorts = view.sorts.length > 0;
  const hasSimpleFilters = view.filters.length > 0;
  const advGroup = view.advancedFilters;
  const hasAdvanced = Boolean(advGroup && advGroup.rules.length > 0);
  const hasAnything = hasSorts || hasSimpleFilters || hasAdvanced;

  if (!visible || !hasAnything) return null;

  const updateSimpleRule = (ruleId: string, patch: Partial<BaseFilterRule>) => {
    onChangeView({
      filters: view.filters.map((r) => (r.id === ruleId ? { ...r, ...patch } : r)),
    });
  };

  const removeSimpleRule = (ruleId: string) => {
    onChangeView({
      filters: view.filters.filter((r) => r.id !== ruleId),
    });
    if (activePopover?.kind === 'rule' && activePopover.ruleId === ruleId) {
      setActivePopover(null);
    }
  };

  const moveSimpleRuleToAdvanced = (rule: BaseFilterRule) => {
    const nextAdv: BaseFilterGroup = {
      combinator: advGroup?.combinator || 'and',
      rules: [...(advGroup?.rules || []), rule],
    };
    onChangeView({
      filters: view.filters.filter((r) => r.id !== rule.id),
      advancedFilters: nextAdv,
    });
    setRuleMoreOpen(false);
    setActivePopover({ kind: 'advanced' });
  };

  const addSimpleFilter = (propKey: string) => {
    const prop = propByKey(propKey);
    const id = `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nextRule: BaseFilterRule = {
      id,
      property: propKey,
      operator: defaultOperatorForProperty(prop),
      value: prop?.type === 'checkbox' ? 'true' : '',
    };
    onChangeView({ filters: [...view.filters, nextRule] });
    setRuleMoreOpen(false);
    setActivePopover({ kind: 'rule', ruleId: id });
  };

  const openOrCreateAdvanced = () => {
    if (!advGroup || advGroup.rules.length === 0) {
      const firstProp = base.properties[0];
      const defaultKey = firstProp ? firstProp.key : 'title';
      onChangeView({
        advancedFilters: {
          combinator: 'and',
          rules: [
            {
              id: `af-${Date.now()}`,
              property: defaultKey,
              operator: defaultOperatorForProperty(firstProp),
              value: firstProp?.type === 'checkbox' ? 'true' : '',
            },
          ],
        },
      });
    }
    setActivePopover({ kind: 'advanced' });
  };

  const updateAdvGroup = (patch: Partial<BaseFilterGroup>) => {
    const current: BaseFilterGroup = advGroup || { combinator: 'and', rules: [] };
    const next: BaseFilterGroup = { ...current, ...patch };
    onChangeView({
      advancedFilters: next.rules.length > 0 ? next : undefined,
    });
    if (next.rules.length === 0 && activePopover?.kind === 'advanced') {
      setActivePopover(null);
    }
  };

  const formatRulePillValue = (rule: BaseFilterRule, prop?: BasePropertyDef): string => {
    if (rule.operator === 'is_empty') return isEn ? 'Is empty' : 'Boş';
    if (rule.operator === 'is_not_empty') return isEn ? 'Is not empty' : 'Dolu';
    if (prop?.type === 'checkbox') {
      return rule.value === 'false'
        ? isEn
          ? 'Unchecked'
          : 'İşaretsiz'
        : isEn
          ? 'Checked'
          : 'İşaretli';
    }
    const vals = getFilterRuleValues(rule);
    if (vals.length === 0) return '';
    if (prop?.type === 'date' || prop?.type === 'created_time') {
      return vals.map((v) => formatDateTokenLabel(v, isEn)).join(', ');
    }
    if (prop?.type === 'tags') {
      const formatted = vals.map((t) => `#${t.replace(/^#/, '')}`);
      return formatted.length <= 2
        ? formatted.join(', ')
        : `${formatted.slice(0, 2).join(', ')} +${formatted.length - 2}`;
    }
    if (prop?.type === 'person') {
      const names = vals.map((v) => {
        const m = members.find(
          (mem) =>
            mem.name.toLowerCase() === v.toLowerCase() ||
            mem.handle.toLowerCase() === v.toLowerCase()
        );
        return m?.name || v;
      });
      return names.length <= 2
        ? names.join(', ')
        : `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
    }
    return vals.length <= 2
      ? vals.join(', ')
      : `${vals.slice(0, 2).join(', ')} +${vals.length - 2}`;
  };

  const activeSimpleRule =
    activePopover?.kind === 'rule'
      ? view.filters.find((r) => r.id === activePopover.ruleId) || null
      : null;

  const allProps = [
    { key: 'title', label: base.titleLabel || (isEn ? 'Note' : 'Not'), type: 'title' as const },
    ...base.properties.map((p) => ({ key: p.key, label: p.label, type: p.type })),
  ];

  return (
    <div className="flex items-center gap-1.5 flex-wrap py-1.5 px-0.5 text-xs select-none">
      {/* 1. Kalem Sort Pill (with quick X close button) */}
      {hasSorts && (
        <div
          ref={sortPillRef}
          className={`inline-flex items-center h-[26px] rounded-full border text-[11.5px] transition overflow-hidden ${
            activePopover?.kind === 'sort'
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
              : 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/55 text-[var(--accent)] hover:bg-[var(--accent-soft)] font-medium'
          }`}
        >
          <button
            type="button"
            onClick={() =>
              setActivePopover((curr) => (curr?.kind === 'sort' ? null : { kind: 'sort' }))
            }
            className="inline-flex items-center gap-1.5 h-full pl-2.5 pr-1 cursor-pointer outline-none"
          >
            {view.sorts.length === 1 ? (
              <>
                {view.sorts[0].direction === 'asc' ? (
                  <ArrowUp size={11} />
                ) : (
                  <ArrowDown size={11} />
                )}
                <span className="truncate max-w-[140px]">
                  {getPropLabel(view.sorts[0].property)}
                </span>
              </>
            ) : (
              <>
                <ArrowUpDown size={11} />
                <span>
                  {view.sorts.length} {isEn ? 'sorts' : 'sıralama'}
                </span>
              </>
            )}
            <ChevronDown size={11} className="opacity-75 shrink-0" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeView({ sorts: [] });
              if (activePopover?.kind === 'sort') setActivePopover(null);
            }}
            className="inline-flex items-center justify-center h-full pl-0.5 pr-2 opacity-65 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 transition cursor-pointer outline-none"
            title={isEn ? 'Remove sort' : 'Sıralamayı kapat'}
          >
            <X size={10.5} />
          </button>
        </div>
      )}

      {hasSorts && (hasSimpleFilters || hasAdvanced) && (
        <span className="h-4 w-px bg-[var(--vsc-border-strong)] mx-0.5" />
      )}

      {/* 2. Individual Kalem Simple Filter Pills (each with quick X close button) */}
      {view.filters.map((rule) => {
        const prop = propByKey(rule.property);
        const configured = isRuleConfigured(rule, prop);
        const isOpen =
          activePopover?.kind === 'rule' && activePopover.ruleId === rule.id;
        const valDisplay = formatRulePillValue(rule, prop);
        const showOp =
          configured &&
          rule.operator !== 'is_empty' &&
          rule.operator !== 'is_not_empty';
        const opSym = opShortBadge(rule.operator, isEn);

        return (
          <div
            key={rule.id}
            ref={(el) => {
              if (el) rulePillRefs.current.set(rule.id, el);
              else rulePillRefs.current.delete(rule.id);
            }}
            className={`inline-flex items-center h-[26px] rounded-full border text-[11.5px] transition max-w-[280px] overflow-hidden ${
              configured
                ? isOpen
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                  : 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/55 text-[var(--accent)] hover:bg-[var(--accent-soft)] font-medium'
                : isOpen
                  ? 'border-[var(--vsc-border-strong)] bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                  : 'border-dashed border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)]/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setRuleMoreOpen(false);
                setActivePopover((curr) =>
                  curr?.kind === 'rule' && curr.ruleId === rule.id
                    ? null
                    : { kind: 'rule', ruleId: rule.id }
                );
              }}
              className="inline-flex items-center gap-1.5 h-full pl-2.5 pr-1 min-w-0 cursor-pointer outline-none"
            >
              <PropertyTypeIcon type={prop?.type || 'title'} size={11} />
              <span className="truncate">
                {getPropLabel(rule.property)}
                {configured && (
                  <>
                    {showOp ? (opSym === ':' ? ': ' : ` ${opSym} `) : ': '}
                    <span className="font-normal opacity-95">{valDisplay}</span>
                  </>
                )}
              </span>
              <ChevronDown size={11} className="opacity-75 shrink-0" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeSimpleRule(rule.id);
              }}
              className="inline-flex items-center justify-center h-full pl-0.5 pr-2 opacity-65 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 transition cursor-pointer outline-none shrink-0"
              title={isEn ? 'Remove filter' : 'Filtreyi kapat'}
            >
              <X size={10.5} />
            </button>
          </div>
        );
      })}

      {/* 3. Kalem Advanced Filter Pill (AND / OR Group — with quick X close button) */}
      {hasAdvanced && advGroup && (
        <div
          ref={advPillRef}
          className={`inline-flex items-center h-[26px] rounded-full border text-[11.5px] transition overflow-hidden ${
            activePopover?.kind === 'advanced'
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
              : 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/55 text-[var(--accent)] hover:bg-[var(--accent-soft)] font-medium'
          }`}
        >
          <button
            type="button"
            onClick={() =>
              setActivePopover((curr) =>
                curr?.kind === 'advanced' ? null : { kind: 'advanced' }
              )
            }
            className="inline-flex items-center gap-1.5 h-full pl-2.5 pr-1 cursor-pointer outline-none"
          >
            <Sparkles size={11} />
            <span>
              {advGroup.rules.length}{' '}
              {advGroup.rules.length === 1
                ? isEn
                  ? 'rule'
                  : 'kural'
                : isEn
                  ? 'rules'
                  : 'kural'}
              {advGroup.rules.length > 1 && (
                <span className="ml-1 uppercase text-[10px] opacity-85">
                  ({advGroup.combinator === 'or' ? (isEn ? 'OR' : 'VEYA') : isEn ? 'AND' : 'VE'})
                </span>
              )}
            </span>
            <ChevronDown size={11} className="opacity-75 shrink-0" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeView({ advancedFilters: undefined });
              setExpandedAdvRuleId(null);
              if (activePopover?.kind === 'advanced') setActivePopover(null);
            }}
            className="inline-flex items-center justify-center h-full pl-0.5 pr-2 opacity-65 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 transition cursor-pointer outline-none shrink-0"
            title={isEn ? 'Remove advanced filter' : 'Gelişmiş filtreyi kapat'}
          >
            <X size={10.5} />
          </button>
        </div>
      )}

      {/* 4. "+ Filter" Button at the end of the pill bar */}
      <button
        ref={addFilterBtnRef}
        type="button"
        onClick={() =>
          setActivePopover((curr) =>
            curr?.kind === 'add-filter' ? null : { kind: 'add-filter' }
          )
        }
        className="inline-flex items-center gap-1 h-[26px] px-2 rounded-full text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] transition cursor-pointer outline-none"
      >
        <Plus size={12} />
        <span>{isEn ? 'Filter' : 'Filtre'}</span>
      </button>

      {/* Right Side Controls: Reset All + Collapse Pill Bar */}
      <div className="ml-auto inline-flex items-center gap-1">
        {(view.filters.length + view.sorts.length + (advGroup?.rules.length || 0)) > 0 && (
          confirmReset ? (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onChangeView({ filters: [], advancedFilters: undefined, sorts: [] });
                  setActivePopover(null);
                  setConfirmReset(false);
                  onHideBar?.();
                }}
                className="inline-flex items-center gap-1 h-[24px] px-2 rounded bg-[var(--crimson)] text-white text-[11px] font-medium cursor-pointer outline-none"
              >
                <X size={11} />
                <span>{isEn ? 'Confirm reset' : 'Temizlemeyi onayla'}</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="h-[24px] px-1.5 rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
              >
                {isEn ? 'Cancel' : 'İptal'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                const total =
                  view.filters.length + view.sorts.length + (advGroup?.rules.length || 0);
                if (total <= 1) {
                  onChangeView({ filters: [], advancedFilters: undefined, sorts: [] });
                  setActivePopover(null);
                  onHideBar?.();
                } else {
                  setConfirmReset(true);
                }
              }}
              className="inline-flex items-center gap-1 h-[24px] px-2 rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--crimson)] hover:bg-[var(--crimson-soft)]/50 transition cursor-pointer outline-none"
              title={isEn ? 'Clear all filters & sorts' : 'Tüm filtre ve sıralamaları temizle'}
            >
              <X size={11} />
              <span>{isEn ? 'Reset' : 'Temizle'}</span>
            </button>
          )
        )}

        {onCollapseBar && (
          <button
            type="button"
            onClick={() => {
              setActivePopover(null);
              setConfirmReset(false);
              onCollapseBar();
            }}
            className="inline-flex items-center justify-center w-6 h-6 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
            title={
              isEn
                ? 'Hide filter bar (filters stay active)'
                : 'Filtre çubuğunu gizle (filtreler aktif kalır)'
            }
          >
            <ChevronUp size={13} />
          </button>
        )}
      </div>

      {/* ==================== POPOVER: SORT ==================== */}
      {activePopover?.kind === 'sort' && (
        <KalemSortPopover
          anchorEl={sortPillRef.current}
          align="left"
          base={base}
          view={view}
          onChangeView={onChangeView}
          onClose={() => setActivePopover(null)}
        />
      )}

      {/* ==================== POPOVER: SINGLE SIMPLE FILTER PILL ==================== */}
      {activeSimpleRule && (() => {
        const prop = propByKey(activeSimpleRule.property);
        const ops = operatorsForProperty(prop, isEn);
        const anchor =
          rulePillRefs.current.get(activeSimpleRule.id) || addFilterBtnRef.current;
        return (
          <FloatingPanel
            anchorEl={anchor}
            width={prop?.type === 'date' || prop?.type === 'created_time' ? 276 : 268}
            align="left"
            onClose={() => {
              setRuleMoreOpen(false);
              setActivePopover(null);
            }}
          >
            <div className="p-2.5 space-y-2">
              {/* Kalem Pill Popover Header: Property + Operator dropdown + ··· actions */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <span className="text-[11.5px] font-medium text-[var(--text-secondary)] truncate">
                    {getPropLabel(activeSimpleRule.property)}
                  </span>
                  <BaseDropdownSelect
                    value={activeSimpleRule.operator}
                    options={ops.map((o) => ({ value: o.value, label: o.label }))}
                    onChange={(val) => {
                      const nextOp = val as BaseFilterOperator;
                      updateSimpleRule(activeSimpleRule.id, {
                        operator: nextOp,
                        ...(nextOp === 'is_empty' || nextOp === 'is_not_empty'
                          ? { value: '', values: undefined }
                          : {}),
                      });
                    }}
                    menuWidth={172}
                    triggerClassName="bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] border border-[var(--vsc-border)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)] max-w-[138px]"
                  />
                </div>

                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setRuleMoreOpen((v) => !v)}
                    className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                    title={isEn ? 'Filter options' : 'Filtre seçenekleri'}
                  >
                    <MoreHorizontal size={13} />
                  </button>
                  {ruleMoreOpen && (
                    <div
                      style={{ boxShadow: 'var(--shadow-lg)' }}
                      className="absolute right-0 top-full mt-1 w-48 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 z-20"
                    >
                      <button
                        type="button"
                        onClick={() => moveSimpleRuleToAdvanced(activeSimpleRule)}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-primary)] text-left cursor-pointer outline-none"
                      >
                        <Sparkles size={12} className="text-[var(--accent)]" />
                        <span>
                          {isEn ? 'Add to advanced filter' : 'Gelişmiş filtreye taşı'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSimpleRule(activeSimpleRule.id)}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md bg-[var(--crimson-soft)] hover:bg-[var(--crimson)]/20 text-[11.5px] text-[var(--crimson)] text-left cursor-pointer outline-none transition"
                      >
                        <Trash2 size={12} />
                        <span>{isEn ? 'Delete filter' : 'Filtreyi sil'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Value Editor */}
              <FilterRuleValueEditor
                rule={activeSimpleRule}
                prop={prop}
                base={base}
                allVaultTags={allVaultTags}
                onUpdateRule={(patch) => updateSimpleRule(activeSimpleRule.id, patch)}
                onDone={() => setActivePopover(null)}
              />
            </div>
          </FloatingPanel>
        );
      })()}

      {/* ==================== POPOVER: ADVANCED FILTER (AND / OR) ==================== */}
      {activePopover?.kind === 'advanced' && advGroup && (
        <FloatingPanel
          anchorEl={advPillRef.current || addFilterBtnRef.current}
          width={484}
          align="left"
          onClose={() => {
            setExpandedAdvRuleId(null);
            setActivePopover(null);
          }}
        >
          <div className="p-2.5 space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <Sparkles size={12} className="text-[var(--accent)]" />
                <span>{isEn ? 'Advanced Filter' : 'Gelişmiş Filtre'}</span>
              </div>
              <span className="text-[10.5px] text-[var(--text-muted)]">
                {advGroup.combinator === 'or'
                  ? isEn
                    ? 'Matches ANY rule below'
                    : 'Aşağıdaki kurallardan HERHANGİ biri'
                  : isEn
                    ? 'Matches ALL rules below'
                    : 'Aşağıdaki kuralların TAMAMI'}
              </span>
            </div>

            <div className="space-y-1.5 max-h-[340px] overflow-y-auto">
              {advGroup.rules.map((rule, idx) => {
                const prop = propByKey(rule.property);
                const ops = operatorsForProperty(prop, isEn);
                const needsValue =
                  rule.operator !== 'is_empty' && rule.operator !== 'is_not_empty';
                const isRichPickerProp =
                  prop &&
                  (prop.type === 'status' ||
                    prop.type === 'priority' ||
                    prop.type === 'select' ||
                    prop.type === 'multi_select' ||
                    prop.type === 'tags' ||
                    prop.type === 'person' ||
                    prop.type === 'relation' ||
                    prop.type === 'date' ||
                    prop.type === 'created_time');
                const isExpanded = expandedAdvRuleId === rule.id;

                const updateThisAdvRule = (patch: Partial<BaseFilterRule>) => {
                  updateAdvGroup({
                    rules: advGroup.rules.map((r) =>
                      r.id === rule.id ? { ...r, ...patch } : r
                    ),
                  });
                };

                return (
                  <div
                    key={rule.id}
                    className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/55 p-1.5"
                  >
                    <div className="flex items-center gap-1.5">
                      {/* Kalem Where / AND / OR Prefix Column */}
                      <div className="w-[56px] shrink-0 text-right pr-0.5">
                        {idx === 0 ? (
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {isEn ? 'Where' : 'Koşul'}
                          </span>
                        ) : idx === 1 ? (
                          <BaseDropdownSelect
                            value={advGroup.combinator}
                            options={[
                              { value: 'and', label: isEn ? 'And' : 'Ve' },
                              { value: 'or', label: isEn ? 'Or' : 'Veya' },
                            ]}
                            onChange={(val) =>
                              updateAdvGroup({ combinator: val as 'and' | 'or' })
                            }
                            menuWidth={96}
                            triggerClassName="w-full justify-between bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border-strong)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]"
                          />
                        ) : (
                          <span className="text-[11px] font-medium text-[var(--text-muted)]">
                            {advGroup.combinator === 'or'
                              ? isEn
                                ? 'Or'
                                : 'Veya'
                              : isEn
                                ? 'And'
                                : 'Ve'}
                          </span>
                        )}
                      </div>

                      {/* Property Selector */}
                      <BaseDropdownSelect
                        value={rule.property}
                        options={allProps.map((p) => ({
                          value: p.key,
                          label: p.label,
                          icon: <PropertyTypeIcon type={p.type} size={11} />,
                        }))}
                        onChange={(val) => {
                          const nextProp = propByKey(val);
                          updateThisAdvRule({
                            property: val,
                            operator: defaultOperatorForProperty(nextProp),
                            value: nextProp?.type === 'checkbox' ? 'true' : '',
                            values: undefined,
                          });
                        }}
                        menuWidth={190}
                        triggerClassName="w-[116px] shrink-0 justify-between bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] px-1.5 py-1 text-[11.5px] text-[var(--text-primary)]"
                      />

                      {/* Operator Selector */}
                      <BaseDropdownSelect
                        value={rule.operator}
                        options={ops.map((o) => ({ value: o.value, label: o.label }))}
                        onChange={(val) => {
                          const nextOp = val as BaseFilterOperator;
                          updateThisAdvRule({
                            operator: nextOp,
                            ...(nextOp === 'is_empty' || nextOp === 'is_not_empty'
                              ? { value: '', values: undefined }
                              : {}),
                          });
                        }}
                        menuWidth={168}
                        triggerClassName="w-[108px] shrink-0 justify-between bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] px-1.5 py-1 text-[11.5px] text-[var(--text-secondary)]"
                      />

                      {/* Value Trigger or Inline Input */}
                      <div className="flex-1 min-w-0">
                        {!needsValue ? (
                          <span className="text-[11px] text-[var(--text-muted)] px-1">—</span>
                        ) : prop?.type === 'checkbox' ? (
                          <button
                            type="button"
                            onClick={() =>
                              updateThisAdvRule({
                                value: rule.value === 'false' ? 'true' : 'false',
                                values: undefined,
                              })
                            }
                            className="w-full px-2 py-1 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)] text-left cursor-pointer outline-none"
                          >
                            {rule.value === 'false'
                              ? isEn
                                ? 'Unchecked'
                                : 'İşaretsiz'
                              : isEn
                                ? 'Checked'
                                : 'İşaretli'}
                          </button>
                        ) : isRichPickerProp ? (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedAdvRuleId((curr) =>
                                curr === rule.id ? null : rule.id
                              )
                            }
                            className="w-full flex items-center justify-between gap-1 px-2 py-1 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] hover:border-[var(--vsc-border-strong)] text-[11.5px] text-[var(--text-primary)] cursor-pointer outline-none"
                          >
                            <span className="truncate">
                              {formatRulePillValue(rule, prop) ||
                                (isEn ? 'Select...' : 'Seç...')}
                            </span>
                            <ChevronDown size={11} className="text-[var(--text-muted)] shrink-0" />
                          </button>
                        ) : (
                          <input
                            type={
                              prop?.type === 'number' || prop?.type === 'formula'
                                ? 'number'
                                : 'text'
                            }
                            value={rule.value}
                            onChange={(e) =>
                              updateThisAdvRule({
                                value: e.target.value,
                                values: undefined,
                              })
                            }
                            placeholder={isEn ? 'Value...' : 'Değer...'}
                            className="w-full bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] focus:border-[var(--accent)] rounded px-2 py-1 text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                          />
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          updateAdvGroup({
                            rules: advGroup.rules.filter((r) => r.id !== rule.id),
                          })
                        }
                        title={isEn ? 'Remove rule' : 'Kuralı kaldır'}
                        className="p-1 rounded hover:bg-[var(--crimson-soft)] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer outline-none shrink-0"
                      >
                        <X size={12} />
                      </button>
                    </div>

                    {isExpanded && needsValue && isRichPickerProp && (
                      <div className="mt-2 pt-2 border-t border-[var(--vsc-border)]/70 pl-[62px]">
                        <FilterRuleValueEditor
                          rule={rule}
                          prop={prop}
                          base={base}
                          allVaultTags={allVaultTags}
                          compact
                          onUpdateRule={updateThisAdvRule}
                          onDone={() => setExpandedAdvRuleId(null)}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pt-1.5 border-t border-[var(--vsc-border)] flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  const firstProp = base.properties[0];
                  const nextId = `af-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
                  updateAdvGroup({
                    rules: [
                      ...advGroup.rules,
                      {
                        id: nextId,
                        property: firstProp ? firstProp.key : 'title',
                        operator: defaultOperatorForProperty(firstProp),
                        value: firstProp?.type === 'checkbox' ? 'true' : '',
                      },
                    ],
                  });
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
              >
                <Plus size={12} /> {isEn ? 'Add filter rule' : 'Kural ekle'}
              </button>

              <button
                type="button"
                onClick={() => {
                  onChangeView({ advancedFilters: undefined });
                  setExpandedAdvRuleId(null);
                  setActivePopover(null);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--crimson-soft)] text-[11.5px] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer outline-none"
              >
                <Trash2 size={11} /> {isEn ? 'Delete filter' : 'Filtreyi sil'}
              </button>
            </div>
          </div>
        </FloatingPanel>
      )}

      {/* ==================== POPOVER: ADD FILTER FROM PILL BAR ==================== */}
      {activePopover?.kind === 'add-filter' && (
        <AddFilterPropertyPopover
          anchorEl={addFilterBtnRef.current}
          align="left"
          base={base}
          hasAdvancedFilter={hasAdvanced}
          onSelectProperty={addSimpleFilter}
          onAddAdvancedFilter={openOrCreateAdvanced}
          onClose={() => setActivePopover(null)}
        />
      )}
    </div>
  );
};

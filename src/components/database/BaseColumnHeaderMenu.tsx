import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  BaseCalculationType,
  BaseConfig,
  BaseNumberDisplay,
  BaseNumberFormat,
  BasePropertyDef,
  BasePropertyType,
  BaseRollupCalculation,
  BaseViewConfig,
} from '@shared/types';
import { useDismissable } from '@/hooks/useDismissable';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import { AppIcon } from '@/components/common/AppIcon';
import {
  computeOptionRenameNotePatches,
  findPairedRelation,
  getBaseSourceFolder,
  isSelfRelationProperty,
  noteMatchesBase,
  renameOptionInBaseConfig,
  resolveAllColumnOrderKeys,
  resolveRelationTargetBase,
} from '@shared/baseEngine';
import { PropertyOptionsEditor, PropertyTypeIcon } from './BasePropertyCell';
import { BaseDropdownSelect, ViewportPopover } from './BaseDropdownSelect';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  EyeOff,
  Info,
  LayoutGrid,
  ListFilter,
  Pin,
  PinOff,
  Sigma,
  SlidersHorizontal,
  Smile,
  Trash2,
  WrapText,
  X,
} from 'lucide-react';

export interface CalcOptionDef {
  value: BaseCalculationType;
  label: string;
  enLabel: string;
  shortLabel: string;
  enShortLabel: string;
  group: 'basic' | 'number' | 'checkbox' | 'date';
}

export const ALL_CALC_OPTIONS: CalcOptionDef[] = [
  { value: 'none', label: 'Yok', enLabel: 'None', shortLabel: '', enShortLabel: '', group: 'basic' },
  { value: 'count', label: 'Tümünü say', enLabel: 'Count all', shortLabel: 'SAYI', enShortLabel: 'COUNT', group: 'basic' },
  { value: 'count_values', label: 'Değerleri say', enLabel: 'Count values', shortLabel: 'DEĞER', enShortLabel: 'VALUES', group: 'basic' },
  { value: 'count_unique', label: 'Benzersizleri say', enLabel: 'Count unique', shortLabel: 'BENZERSİZ', enShortLabel: 'UNIQUE', group: 'basic' },
  { value: 'count_empty', label: 'Boşları say', enLabel: 'Count empty', shortLabel: 'BOŞ', enShortLabel: 'EMPTY', group: 'basic' },
  { value: 'count_not_empty', label: 'Dolu olanları say', enLabel: 'Count not empty', shortLabel: 'DOLU', enShortLabel: 'NOT EMPTY', group: 'basic' },
  { value: 'percent_empty', label: '% Boş', enLabel: '% Empty', shortLabel: '% BOŞ', enShortLabel: '% EMPTY', group: 'basic' },
  { value: 'percent_not_empty', label: '% Dolu', enLabel: '% Not empty', shortLabel: '% DOLU', enShortLabel: '% FILLED', group: 'basic' },
  // Numeric
  { value: 'sum', label: 'Toplam (Sum)', enLabel: 'Sum', shortLabel: 'TOPLAM', enShortLabel: 'SUM', group: 'number' },
  { value: 'avg', label: 'Ortalama (Avg)', enLabel: 'Average', shortLabel: 'ORT', enShortLabel: 'AVG', group: 'number' },
  { value: 'median', label: 'Medyan', enLabel: 'Median', shortLabel: 'MEDYAN', enShortLabel: 'MEDIAN', group: 'number' },
  { value: 'min', label: 'En küçük (Min)', enLabel: 'Min', shortLabel: 'MİN', enShortLabel: 'MIN', group: 'number' },
  { value: 'max', label: 'En büyük (Max)', enLabel: 'Max', shortLabel: 'MAKS', enShortLabel: 'MAX', group: 'number' },
  { value: 'range', label: 'Aralık (Range)', enLabel: 'Range', shortLabel: 'ARALIK', enShortLabel: 'RANGE', group: 'number' },
  // Checkbox
  { value: 'count_checked', label: 'İşaretli sayısı', enLabel: 'Checked', shortLabel: 'İŞARETLİ', enShortLabel: 'CHECKED', group: 'checkbox' },
  { value: 'percent_checked', label: '% İşaretli', enLabel: '% Checked', shortLabel: '% İŞARETLİ', enShortLabel: '% CHECKED', group: 'checkbox' },
  // Date
  { value: 'earliest_date', label: 'En erken tarih', enLabel: 'Earliest date', shortLabel: 'EN ERKEN', enShortLabel: 'EARLIEST', group: 'date' },
  { value: 'latest_date', label: 'En geç tarih', enLabel: 'Latest date', shortLabel: 'EN GEÇ', enShortLabel: 'LATEST', group: 'date' },
  { value: 'date_range', label: 'Tarih aralığı', enLabel: 'Date range', shortLabel: 'ARALIK', enShortLabel: 'RANGE', group: 'date' },
];

export function getCalcOptionsForType(propType: BasePropertyType | 'title'): CalcOptionDef[] {
  const basic = ALL_CALC_OPTIONS.filter((c) => c.group === 'basic');
  if (propType === 'number' || propType === 'formula') {
    return [...basic, ...ALL_CALC_OPTIONS.filter((c) => c.group === 'number')];
  }
  if (propType === 'checkbox') {
    return [...basic, ...ALL_CALC_OPTIONS.filter((c) => c.group === 'checkbox')];
  }
  if (propType === 'date' || propType === 'created_time') {
    return [...basic, ...ALL_CALC_OPTIONS.filter((c) => c.group === 'date')];
  }
  return basic;
}

export function getCalcShortLabel(calc: BaseCalculationType, isEn = false): string {
  const found = ALL_CALC_OPTIONS.find((c) => c.value === calc);
  if (!found) return '';
  return isEn ? found.enShortLabel : found.shortLabel;
}

const PROPERTY_TYPE_LIST: { value: BasePropertyType; label: string; enLabel: string }[] = [
  { value: 'text', label: 'Metin', enLabel: 'Text' },
  { value: 'number', label: 'Sayı', enLabel: 'Number' },
  { value: 'select', label: 'Seçim', enLabel: 'Select' },
  { value: 'multi_select', label: 'Çoklu Seçim', enLabel: 'Multi-select' },
  { value: 'status', label: 'Durum', enLabel: 'Status' },
  { value: 'priority', label: 'Öncelik', enLabel: 'Priority' },
  { value: 'date', label: 'Tarih', enLabel: 'Date' },
  { value: 'person', label: 'Kişi', enLabel: 'Person' },
  { value: 'files', label: 'Dosya & Medya', enLabel: 'Files & media' },
  { value: 'checkbox', label: 'Onay Kutusu', enLabel: 'Checkbox' },
  { value: 'url', label: 'URL', enLabel: 'URL' },
  { value: 'email', label: 'E-posta', enLabel: 'Email' },
  { value: 'phone', label: 'Telefon', enLabel: 'Phone' },
  { value: 'formula', label: 'Formül', enLabel: 'Formula' },
  { value: 'relation', label: 'İlişki (Relation)', enLabel: 'Relation' },
  { value: 'rollup', label: 'Özet (Rollup)', enLabel: 'Rollup' },
  { value: 'created_time', label: 'Oluşturulma Zamanı', enLabel: 'Created time' },
  { value: 'created_by', label: 'Oluşturan', enLabel: 'Created by' },
  { value: 'last_edited_time', label: 'Son Düzenleme Zamanı', enLabel: 'Last edited time' },
  { value: 'last_edited_by', label: 'Son Düzenleyen', enLabel: 'Last edited by' },
  { value: 'button', label: 'Düğme', enLabel: 'Button' },
  { value: 'place', label: 'Konum', enLabel: 'Place' },
  { value: 'id', label: 'ID', enLabel: 'ID' },
  { value: 'tags', label: 'Etiketler', enLabel: 'Tags' },
];

export interface ColumnMenuTarget {
  isTitle: boolean;
  propKey: string; // 'title' for title column, otherwise prop.key
  x: number;
  y: number;
}

interface BaseColumnHeaderMenuProps {
  target: ColumnMenuTarget;
  base: BaseConfig;
  allBases: BaseConfig[];
  view: BaseViewConfig;
  onClose: () => void;
  onUpdateBase: (nextBase: BaseConfig) => void;
  onChangeView: (patch: Partial<BaseViewConfig>) => void;
  onFilterActivated?: (ruleId: string) => void;
}

export const BaseColumnHeaderMenu: React.FC<BaseColumnHeaderMenuProps> = ({
  target,
  base,
  allBases,
  view,
  onClose,
  onUpdateBase,
  onChangeView,
  onFilterActivated,
}) => {
  const { locale } = useI18n();
  const { notes: allNotes, onUpdateBaseConfig, onUpdateNoteFrontmatter } =
    useWorkspace();
  const isEn = locale === 'en';
  const defaultTitleLabel = isEn ? 'Note' : 'Not';
  const menuRef = useRef<HTMLDivElement | null>(null);
  useDismissable(true, onClose, menuRef);

  const prop = useMemo(
    () =>
      target.isTitle
        ? null
        : base.properties.find((p) => p.key === target.propKey) || null,
    [base.properties, target.isTitle, target.propKey]
  );

  const [nameInput, setNameInput] = useState(
    target.isTitle ? base.titleLabel || defaultTitleLabel : prop?.label || ''
  );
  const [showDesc, setShowDesc] = useState(false);
  const [descInput, setDescInput] = useState(
    target.isTitle ? base.titleDescription || '' : prop?.description || ''
  );
  const [activeSubmenu, setActiveSubmenu] = useState<
    null | 'sort' | 'calculate' | 'edit'
  >(null);
  const [typePickerOpen, setTypePickerOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setNameInput(target.isTitle ? base.titleLabel || defaultTitleLabel : prop?.label || '');
    setDescInput(
      target.isTitle ? base.titleDescription || '' : prop?.description || ''
    );
    setActiveSubmenu(null);
    setTypePickerOpen(false);
    setConfirmDelete(false);
    setShowDesc(false);
  }, [target.propKey, target.isTitle, base.titleLabel, base.titleDescription, prop?.label, prop?.description, defaultTitleLabel]);

  const commitName = useCallback(() => {
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    if (target.isTitle) {
      if (trimmed !== (base.titleLabel || defaultTitleLabel)) {
        onUpdateBase({ ...base, titleLabel: trimmed });
      }
    } else if (prop && trimmed !== prop.label) {
      onUpdateBase({
        ...base,
        properties: base.properties.map((p) =>
          p.key === prop.key ? { ...p, label: trimmed } : p
        ),
      });
    }
  }, [nameInput, target.isTitle, base, prop, onUpdateBase, defaultTitleLabel]);

  const commitDescription = useCallback(() => {
    const trimmed = descInput.trim();
    if (target.isTitle) {
      onUpdateBase({ ...base, titleDescription: trimmed || undefined });
    } else if (prop) {
      onUpdateBase({
        ...base,
        properties: base.properties.map((p) =>
          p.key === prop.key ? { ...p, description: trimmed || undefined } : p
        ),
      });
    }
  }, [descInput, target.isTitle, base, prop, onUpdateBase]);

  const updateProp = (patch: Partial<BasePropertyDef>) => {
    if (!prop) return;
    onUpdateBase({
      ...base,
      properties: base.properties.map((p) =>
        p.key === prop.key ? { ...p, ...patch } : p
      ),
    });
  };

  const insertAdjacentColumn = (side: 'left' | 'right') => {
    const baseKey = `sutun_${Date.now().toString(36).slice(-4)}`;
    const newProp: BasePropertyDef = {
      key: baseKey,
      label: isEn ? 'New Property' : 'Yeni Özellik',
      type: 'text',
    };
    const nextProps = [...base.properties];
    if (target.isTitle) {
      nextProps.unshift(newProp);
    } else {
      const idx = nextProps.findIndex((p) => p.key === target.propKey);
      const insertAt = idx === -1 ? nextProps.length : side === 'left' ? idx : idx + 1;
      nextProps.splice(insertAt, 0, newProp);
    }

    // Also insert into the active view's unified columnOrder (supports inserting left of Title!)
    const curOrder = resolveAllColumnOrderKeys(base.properties, view.columnOrder);
    const targetColKey = target.isTitle ? 'title' : target.propKey;
    const orderIdx = curOrder.indexOf(targetColKey);
    const nextOrder = [...curOrder];
    if (orderIdx === -1) {
      nextOrder.push(baseKey);
    } else {
      nextOrder.splice(side === 'left' ? orderIdx : orderIdx + 1, 0, baseKey);
    }

    const nextViews = base.views.map((v) =>
      v.id === view.id ? { ...v, columnOrder: nextOrder } : v
    );
    onUpdateBase({ ...base, properties: nextProps, views: nextViews });
    onClose();
  };

  const duplicateProperty = () => {
    if (!prop) return;
    const copyKey = `${prop.key}_${Date.now().toString(36).slice(-3)}`;
    const copy: BasePropertyDef = {
      ...prop,
      key: copyKey,
      label: isEn ? `${prop.label} (Copy)` : `${prop.label} (Kopya)`,
      options: prop.options ? prop.options.map((o) => ({ ...o })) : undefined,
    };
    const idx = base.properties.findIndex((p) => p.key === prop.key);
    const nextProps = [...base.properties];
    nextProps.splice(idx + 1, 0, copy);

    const curOrder = resolveAllColumnOrderKeys(base.properties, view.columnOrder);
    const orderIdx = curOrder.indexOf(prop.key);
    const nextOrder = [...curOrder];
    if (orderIdx === -1) nextOrder.push(copyKey);
    else nextOrder.splice(orderIdx + 1, 0, copyKey);

    const nextViews = base.views.map((v) =>
      v.id === view.id ? { ...v, columnOrder: nextOrder } : v
    );
    onUpdateBase({ ...base, properties: nextProps, views: nextViews });
    onClose();
  };

  const deleteProperty = () => {
    if (!prop) return;
    const nextProps = base.properties.filter((p) => p.key !== prop.key);
    const nextViews = base.views.map((v) => ({
      ...v,
      hiddenProperties: v.hiddenProperties.filter((k) => k !== prop.key),
      ...(v.columnOrder
        ? { columnOrder: v.columnOrder.filter((k) => k !== prop.key) }
        : {}),
      filters: v.filters.filter((f) => f.property !== prop.key),
      ...(v.advancedFilters
        ? {
            advancedFilters:
              v.advancedFilters.rules.filter((f) => f.property !== prop.key).length > 0
                ? {
                    ...v.advancedFilters,
                    rules: v.advancedFilters.rules.filter((f) => f.property !== prop.key),
                  }
                : undefined,
          }
        : {}),
      sorts: v.sorts.filter((s) => s.property !== prop.key),
      tableGroupBy: v.tableGroupBy === prop.key ? undefined : v.tableGroupBy,
      subItemProperty: v.subItemProperty === prop.key ? undefined : v.subItemProperty,
      frozenColumnKey: v.frozenColumnKey === prop.key ? null : v.frozenColumnKey,
    }));
    onUpdateBase({ ...base, properties: nextProps, views: nextViews });
    onClose();
  };

  const handleAddQuickFilter = () => {
    const existing = view.filters.find((f) => f.property === target.propKey);
    if (existing) {
      onFilterActivated?.(existing.id);
      onClose();
      return;
    }
    const defaultOp =
      prop &&
      (prop.type === 'status' ||
        prop.type === 'select' ||
        prop.type === 'priority' ||
        prop.type === 'person' ||
        prop.type === 'checkbox' ||
        prop.type === 'date' ||
        prop.type === 'created_time')
        ? 'equals'
        : 'contains';
    const nextId = `f-${Date.now()}`;
    onChangeView({
      filters: [
        ...view.filters,
        {
          id: nextId,
          property: target.propKey,
          operator: defaultOp,
          value: prop?.type === 'checkbox' ? 'true' : '',
        },
      ],
    });
    onFilterActivated?.(nextId);
    onClose();
  };

  const handleApplySort = (direction: 'asc' | 'desc' | null) => {
    const others = view.sorts.filter((s) => s.property !== target.propKey);
    if (!direction) {
      onChangeView({ sorts: others });
    } else {
      onChangeView({ sorts: [{ property: target.propKey, direction }, ...others] });
    }
    onClose();
  };

  const handleToggleGroup = () => {
    if (target.isTitle) return;
    onChangeView({
      tableGroupBy: view.tableGroupBy === target.propKey ? undefined : target.propKey,
    });
    onClose();
  };

  const isFrozenTarget = view.frozenColumnKey === target.propKey;
  const handleToggleFreeze = () => {
    onChangeView({
      frozenColumnKey: isFrozenTarget ? null : target.propKey,
    });
    onClose();
  };

  const isWrapped = target.isTitle ? Boolean(view.wrapTitle) : Boolean(prop?.wrap);
  const handleToggleWrap = () => {
    if (target.isTitle) {
      onChangeView({ wrapTitle: !view.wrapTitle });
    } else if (prop) {
      updateProp({ wrap: !prop.wrap });
    }
    onClose();
  };

  const currentCalc: BaseCalculationType = view.calculations?.[target.propKey] || 'none';
  const currentSort = view.sorts.find((s) => s.property === target.propKey);
  const calcOptions = getCalcOptionsForType(target.isTitle ? 'title' : prop?.type || 'text');

  // Position safely inside viewport
  const menuWidth = 244;
  const approxHeight = target.isTitle ? 390 : 450;
  const left = Math.min(Math.max(10, target.x), window.innerWidth - menuWidth - 14);
  const top = Math.min(Math.max(10, target.y), window.innerHeight - approxHeight - 14);
  const openSubmenuLeft = left + menuWidth + 236 > window.innerWidth;

  return createPortal(
    <div
      ref={menuRef}
      style={{ top, left, width: menuWidth, boxShadow: 'var(--shadow-lg)' }}
      className="fixed z-[130] rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-2 text-[12.5px] text-[var(--text-primary)] select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Top Row: [Type Icon] [Editable Column Name Input] [(i) Info] */}
      <div className="flex items-center gap-1.5 mb-1.5">
        <div className="w-7 h-7 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] flex items-center justify-center shrink-0 text-[var(--text-secondary)]">
          <PropertyTypeIcon type={target.isTitle ? 'title' : prop?.type || 'text'} />
        </div>
        <div className="flex-1 flex items-center gap-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] px-2 h-7 focus-within:border-[var(--accent)]">
          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitName();
                onClose();
              }
            }}
            className="flex-1 min-w-0 bg-transparent border-none outline-none text-[12.5px] font-medium text-[var(--text-primary)]"
          />
          <button
            type="button"
            onClick={() => setShowDesc((v) => !v)}
            title={descInput || (isEn ? 'Add description' : 'Açıklama ekle')}
            className={`p-0.5 rounded transition cursor-pointer ${
              showDesc || descInput
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Info size={13} />
          </button>
        </div>
      </div>

      {/* Optional Description Editor */}
      {showDesc && (
        <div className="mb-2">
          <input
            autoFocus
            type="text"
            value={descInput}
            onChange={(e) => setDescInput(e.target.value)}
            onBlur={commitDescription}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitDescription();
                setShowDesc(false);
              }
            }}
            placeholder={isEn ? 'Add property description…' : 'Özellik açıklaması ekle…'}
            className="w-full px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-secondary)] outline-none focus:border-[var(--accent)]"
          />
        </div>
      )}

      {/* Title-specific: Show Page Icon Toggle Switch */}
      {target.isTitle && (
        <>
          <div className="flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] transition">
            <span className="flex items-center gap-2 text-[var(--text-primary)]">
              <Smile size={14} className="text-[var(--text-secondary)]" />
              <span>{isEn ? 'Show page icon' : 'Sayfa ikonunu göster'}</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={view.showPageIcon !== false}
              onClick={() =>
                onChangeView({ showPageIcon: view.showPageIcon === false })
              }
              className={`relative w-8 h-[18px] rounded-full transition-colors cursor-pointer ${
                view.showPageIcon !== false
                  ? 'bg-[var(--accent)]'
                  : 'bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)]'
              }`}
            >
              <span
                className={`absolute top-[2px] left-[2px] w-[14px] h-[14px] rounded-full transition-transform ${
                  view.showPageIcon !== false
                    ? 'translate-x-[14px] bg-[var(--accent-fg)]'
                    : 'translate-x-0 bg-[var(--text-muted)]'
                }`}
              />
            </button>
          </div>
          <div className="my-1 border-t border-[var(--vsc-border)]" />
        </>
      )}

      {/* Property-specific: Edit Property Submenu */}
      {!target.isTitle && prop && (
        <>
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setTypePickerOpen(false);
                setActiveSubmenu((s) => (s === 'edit' ? null : 'edit'));
              }}
              className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md transition cursor-pointer outline-none ${
                activeSubmenu === 'edit'
                  ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                  : 'hover:bg-[var(--vsc-hover)] text-[var(--text-primary)]'
              }`}
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal size={13} className="text-[var(--text-secondary)]" />
                <span>{isEn ? 'Edit property' : 'Özelliği düzenle'}</span>
              </span>
              <ChevronRight size={13} className="text-[var(--text-muted)]" />
            </button>

            {activeSubmenu === 'edit' && (() => {
              const currentTypeMeta = PROPERTY_TYPE_LIST.find(
                (pt) => pt.value === prop.type
              );
              return (
              <div
                style={{ boxShadow: 'var(--shadow-lg)' }}
                className={`absolute top-0 w-64 max-h-[75vh] overflow-y-auto rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-2.5 space-y-2.5 z-50 ${
                  openSubmenuLeft ? 'right-full mr-1.5' : 'left-full ml-1.5'
                }`}
              >
                {/* Collapsible Notion-style Type Row */}
                <div>
                  <button
                    type="button"
                    onClick={() => setTypePickerOpen((v) => !v)}
                    className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-[11.5px] transition cursor-pointer outline-none"
                  >
                    <span className="text-[var(--text-muted)]">
                      {isEn ? 'Type' : 'Tip'}
                    </span>
                    <span className="flex items-center gap-1.5 text-[var(--text-primary)] font-medium">
                      <PropertyTypeIcon type={prop.type} />
                      <span>
                        {currentTypeMeta
                          ? isEn
                            ? currentTypeMeta.enLabel
                            : currentTypeMeta.label
                          : prop.type}
                      </span>
                      <ChevronDown
                        size={11}
                        className={`text-[var(--text-muted)] transition-transform ${
                          typePickerOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </span>
                  </button>

                  {typePickerOpen && (
                    <div className="mt-1.5 max-h-44 overflow-y-auto space-y-0.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-1">
                      {PROPERTY_TYPE_LIST.map((pt) => {
                        const active = prop.type === pt.value;
                        return (
                          <button
                            key={pt.value}
                            type="button"
                            onClick={() => {
                              updateProp({ type: pt.value });
                              setTypePickerOpen(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded text-[11.5px] transition cursor-pointer outline-none ${
                              active
                                ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <span className="flex items-center gap-1.5">
                              <PropertyTypeIcon type={pt.value} />
                              <span>{isEn ? pt.enLabel : pt.label}</span>
                            </span>
                            {active && <Check size={11} className="text-[var(--accent)]" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Select / Multi-Select / Status / Priority Options Editor */}
                {(prop.type === 'select' ||
                  prop.type === 'multi_select' ||
                  prop.type === 'status' ||
                  prop.type === 'priority') && (
                  <div className="border-t border-[var(--vsc-border)] pt-2">
                    <PropertyOptionsEditor
                      prop={prop}
                      onUpdateOptions={(nextOptions) =>
                        updateProp({ options: nextOptions })
                      }
                      onRenameOption={(oldVal, newVal, nextOptions) => {
                        onUpdateBase(
                          renameOptionInBaseConfig(
                            base,
                            prop.key,
                            nextOptions,
                            oldVal,
                            newVal
                          )
                        );
                        const baseNotes = allNotes.filter((n) =>
                          noteMatchesBase(n, base)
                        );
                        const patches = computeOptionRenameNotePatches(
                          baseNotes,
                          prop.key,
                          prop.type,
                          oldVal,
                          newVal
                        );
                        for (const { noteId, patch } of patches) {
                          void onUpdateNoteFrontmatter(noteId, patch);
                        }
                      }}
                    />
                  </div>
                )}

                {/* Number / Formula Format + Notion Pro Progress Bar/Ring */}
                {(prop.type === 'number' || prop.type === 'formula') && (
                  <div className="space-y-2 border-t border-[var(--vsc-border)] pt-2">
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                        {isEn ? 'Number Format' : 'Sayı Biçimi'}
                      </label>
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            { id: 'plain', label: '123' },
                            { id: 'currency_try', label: '₺' },
                            { id: 'currency_usd', label: '$' },
                            { id: 'percent', label: '%' },
                          ] as { id: BaseNumberFormat; label: string }[]
                        ).map((fmt) => (
                          <button
                            key={fmt.id}
                            type="button"
                            onClick={() => updateProp({ numberFormat: fmt.id })}
                            className={`py-1 rounded text-[11px] border cursor-pointer transition ${
                              (prop.numberFormat || 'plain') === fmt.id
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                                : 'border-[var(--vsc-border)] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                            }`}
                          >
                            {fmt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                        {isEn ? 'Display Style' : 'Görünüm Biçimi'}
                      </label>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'number', label: isEn ? 'Number' : 'Sayı' },
                            { id: 'bar', label: isEn ? 'Bar' : 'Çubuk' },
                            { id: 'ring', label: isEn ? 'Ring' : 'Halka' },
                          ] as { id: BaseNumberDisplay; label: string }[]
                        ).map((disp) => (
                          <button
                            key={disp.id}
                            type="button"
                            onClick={() => updateProp({ numberDisplay: disp.id })}
                            className={`py-1 rounded text-[11px] border cursor-pointer transition ${
                              (prop.numberDisplay || 'number') === disp.id
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                                : 'border-[var(--vsc-border)] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                            }`}
                          >
                            {disp.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {(prop.numberDisplay === 'bar' || prop.numberDisplay === 'ring') && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          {isEn ? 'Divide by' : 'Bölünme hedefi'}
                        </span>
                        <input
                          type="number"
                          min={1}
                          value={prop.progressTarget ?? 100}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            if (Number.isFinite(n) && n > 0) {
                              updateProp({ progressTarget: n });
                            }
                          }}
                          className="w-20 px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-xs text-right font-mono-code outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Formula Expression Editor */}
                {prop.type === 'formula' && (
                  <div className="border-t border-[var(--vsc-border)] pt-2">
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                      {isEn ? 'Formula Expression' : 'Formül İfadesi'}
                    </label>
                    <input
                      type="text"
                      value={prop.formulaExpr || ''}
                      onChange={(e) => updateProp({ formulaExpr: e.target.value })}
                      placeholder={isEn ? 'e.g. qty * price' : 'Örn: adet * fiyat'}
                      className="w-full px-2 py-1 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] font-mono-code text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                )}

                {/* Relation Target Base + Multi-Relation Toggle */}
                {prop.type === 'relation' && (
                  <div className="space-y-2 border-t border-[var(--vsc-border)] pt-2">
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                        {isEn ? 'Target Base' : 'Hedef Base'}
                      </label>
                      <div className="max-h-28 overflow-y-auto space-y-0.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-1">
                        <button
                          type="button"
                          onClick={() => updateProp({ relationTarget: '' })}
                          className={`w-full text-left px-2 py-1 rounded text-[11px] cursor-pointer ${
                            !prop.relationTarget
                              ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                          }`}
                        >
                          {isEn ? 'All Vault Notes' : 'Tüm Vault Notları'}
                        </button>
                        {allBases.map((b) => {
                          const isSelected =
                            prop.relationTarget === b.id ||
                            (Boolean(prop.relationTarget) &&
                              prop.relationTarget === getBaseSourceFolder(b));
                          return (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => updateProp({ relationTarget: b.id })}
                              className={`w-full flex items-center gap-1.5 text-left px-2 py-1 rounded text-[11px] cursor-pointer truncate ${
                                isSelected
                                  ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                                  : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                              }`}
                            >
                              <AppIcon
                                icon={b.icon}
                                fallback="database"
                                size={12}
                                className="shrink-0 opacity-80"
                              />
                              <span className="truncate">{b.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        {isEn ? 'Multi-relation' : 'Çoklu ilişki (Multi-relation)'}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(prop.multiRelation)}
                        onClick={() =>
                          updateProp({ multiRelation: !prop.multiRelation })
                        }
                        className={`relative w-8 h-[18px] rounded-full transition-colors cursor-pointer ${
                          prop.multiRelation
                            ? 'bg-[var(--accent)]'
                            : 'bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)]'
                        }`}
                      >
                        <span
                          className={`absolute top-[2px] left-[2px] w-[14px] h-[14px] rounded-full transition-transform ${
                            prop.multiRelation
                              ? 'translate-x-[14px] bg-[var(--accent-fg)]'
                              : 'translate-x-0 bg-[var(--text-muted)]'
                          }`}
                        />
                      </button>
                    </div>

                    {/* Two-Way Relation Toggle (Notion "Show on Target Base") */}
                    {(() => {
                      const isSelf = isSelfRelationProperty(prop, base, allBases);
                      const targetBase = isSelf
                        ? base
                        : resolveRelationTargetBase(prop.relationTarget, allBases);
                      if (!targetBase) return null;
                      const paired = findPairedRelation(base, prop, allBases);
                      const isTwoWay = Boolean(paired);

                      const handleToggleTwoWay = () => {
                        if (isTwoWay && paired) {
                          // Unlink both sides
                          if (paired.targetBase.id === base.id) {
                            onUpdateBase({
                              ...base,
                              properties: base.properties.map((p) =>
                                p.key === prop.key || p.key === paired.pairedProp.key
                                  ? { ...p, pairedRelationKey: undefined }
                                  : p
                              ),
                            });
                          } else {
                            updateProp({ pairedRelationKey: undefined });
                            void onUpdateBaseConfig({
                              ...paired.targetBase,
                              properties: paired.targetBase.properties.map((p) =>
                                p.key === paired.pairedProp.key
                                  ? { ...p, pairedRelationKey: undefined }
                                  : p
                              ),
                            });
                          }
                          return;
                        }

                        // Enable two-way: create reciprocal relation property on targetBase
                        const baseLabel = isSelf
                          ? isEn
                            ? 'Related items'
                            : 'İlişkili öğeler'
                          : base.name;
                        const rawKey = baseLabel
                          .toLowerCase()
                          .replace(/ğ/g, 'g')
                          .replace(/ü/g, 'u')
                          .replace(/ş/g, 's')
                          .replace(/ı/g, 'i')
                          .replace(/ö/g, 'o')
                          .replace(/ç/g, 'c')
                          .replace(/[^a-z0-9]+/g, '_')
                          .replace(/^_+|_+$/g, '') || 'related';
                        const existingKeys = new Set(targetBase.properties.map((p) => p.key));
                        const reciprocalKey = existingKeys.has(rawKey)
                          ? `${rawKey}_${Date.now().toString().slice(-3)}`
                          : rawKey;

                        const reciprocalProp: BasePropertyDef = {
                          key: reciprocalKey,
                          label: baseLabel,
                          type: 'relation',
                          relationTarget: base.id,
                          multiRelation: true,
                          pairedRelationKey: prop.key,
                        };

                        if (targetBase.id === base.id) {
                          onUpdateBase({
                            ...base,
                            properties: [
                              ...base.properties.map((p) =>
                                p.key === prop.key
                                  ? {
                                      ...p,
                                      relationTarget: base.id,
                                      pairedRelationKey: reciprocalKey,
                                    }
                                  : p
                              ),
                              reciprocalProp,
                            ],
                          });
                        } else {
                          updateProp({
                            relationTarget: targetBase.id,
                            pairedRelationKey: reciprocalKey,
                          });
                          void onUpdateBaseConfig({
                            ...targetBase,
                            properties: [...targetBase.properties, reciprocalProp],
                          });
                        }
                      };

                      return (
                        <div className="space-y-1 pt-1 border-t border-[var(--vsc-border)]/60">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-[var(--text-secondary)] truncate">
                              {isEn
                                ? `Two-way (${targetBase.name})`
                                : `Çift yönlü (${targetBase.name})`}
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isTwoWay}
                              onClick={handleToggleTwoWay}
                              className={`relative w-8 h-[18px] rounded-full transition-colors cursor-pointer shrink-0 ${
                                isTwoWay
                                  ? 'bg-[var(--accent)]'
                                  : 'bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)]'
                              }`}
                            >
                              <span
                                className={`absolute top-[2px] left-[2px] w-[14px] h-[14px] rounded-full transition-transform ${
                                  isTwoWay
                                    ? 'translate-x-[14px] bg-[var(--accent-fg)]'
                                    : 'translate-x-0 bg-[var(--text-muted)]'
                                }`}
                              />
                            </button>
                          </div>
                          {paired && (
                            <div className="flex items-center gap-1 text-[10px] text-[var(--text-muted)] truncate">
                              <ArrowLeftRight size={10.5} className="shrink-0 opacity-80" />
                              <span className="truncate">
                                {paired.targetBase.name} · {paired.pairedProp.label}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Rollup Configurator (Relation -> Target Property -> Calculate) */}
                {prop.type === 'rollup' && (() => {
                  const relationProps = base.properties.filter((p) => p.type === 'relation');
                  const activeRelProp =
                    relationProps.find((p) => p.key === prop.rollupRelationKey) ||
                    relationProps[0];
                  const targetBase = activeRelProp
                    ? isSelfRelationProperty(activeRelProp, base, allBases)
                      ? base
                      : resolveRelationTargetBase(activeRelProp.relationTarget, allBases)
                    : undefined;
                  const targetProps = targetBase?.properties || [];
                  const rollupCalcs: { value: BaseRollupCalculation; label: string; enLabel: string }[] = [
                    { value: 'show_original', label: 'Orijinali göster', enLabel: 'Show original' },
                    { value: 'show_unique', label: 'Benzersizleri göster', enLabel: 'Show unique' },
                    { value: 'count_all', label: 'Tümünü say', enLabel: 'Count all' },
                    { value: 'count_values', label: 'Değerleri say', enLabel: 'Count values' },
                    { value: 'count_unique', label: 'Benzersizleri say', enLabel: 'Count unique' },
                    { value: 'count_checked', label: 'Tamamlananları say', enLabel: 'Count checked / done' },
                    { value: 'percent_checked', label: '% Tamamlanan', enLabel: '% Checked / done' },
                    { value: 'sum', label: 'Toplam (Sum)', enLabel: 'Sum' },
                    { value: 'avg', label: 'Ortalama (Avg)', enLabel: 'Average' },
                    { value: 'min', label: 'En küçük (Min)', enLabel: 'Min' },
                    { value: 'max', label: 'En büyük (Max)', enLabel: 'Max' },
                    { value: 'earliest_date', label: 'En erken tarih', enLabel: 'Earliest date' },
                    { value: 'latest_date', label: 'En geç tarih', enLabel: 'Latest date' },
                    { value: 'date_range', label: 'Tarih aralığı', enLabel: 'Date range' },
                  ];

                  return (
                    <div className="space-y-2 border-t border-[var(--vsc-border)] pt-2">
                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                          {isEn ? 'Relation' : 'İlişki'}
                        </label>
                        {relationProps.length === 0 ? (
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {isEn
                              ? 'Add a Relation column first.'
                              : 'Önce bir İlişki (Relation) sütunu ekleyin.'}
                          </div>
                        ) : (
                          <BaseDropdownSelect
                            value={activeRelProp?.key || ''}
                            options={relationProps.map((rp) => ({
                              value: rp.key,
                              label: rp.label,
                            }))}
                            onChange={(val) =>
                              updateProp({
                                rollupRelationKey: val,
                                rollupTargetProperty: 'title',
                              })
                            }
                            menuWidth={216}
                            triggerClassName="w-full justify-between px-2 py-1 border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11px] text-[var(--text-primary)]"
                          />
                        )}
                      </div>

                      {activeRelProp && (
                        <>
                          <div>
                            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                              {isEn ? 'Property' : 'Özellik'}
                            </label>
                            <BaseDropdownSelect
                              value={prop.rollupTargetProperty || 'title'}
                              options={[
                                { value: 'title', label: isEn ? 'Title' : 'Başlık' },
                                ...targetProps.map((tp) => ({
                                  value: tp.key,
                                  label: tp.label,
                                })),
                              ]}
                              onChange={(val) =>
                                updateProp({
                                  rollupRelationKey: activeRelProp.key,
                                  rollupTargetProperty: val,
                                })
                              }
                              menuWidth={216}
                              triggerClassName="w-full justify-between px-2 py-1 border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11px] text-[var(--text-primary)]"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                              {isEn ? 'Calculate' : 'Hesapla'}
                            </label>
                            <BaseDropdownSelect
                              value={prop.rollupCalculation || 'show_original'}
                              options={rollupCalcs.map((rc) => ({
                                value: rc.value,
                                label: isEn ? rc.enLabel : rc.label,
                              }))}
                              onChange={(val) =>
                                updateProp({
                                  rollupRelationKey: activeRelProp.key,
                                  rollupCalculation: val as BaseRollupCalculation,
                                })
                              }
                              menuWidth={216}
                              triggerClassName="w-full justify-between px-2 py-1 border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11px] text-[var(--text-primary)]"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  );
                })()}
              </div>
              );
            })()}
          </div>
          <div className="my-1 border-t border-[var(--vsc-border)]" />
        </>
      )}

      {/* Filter */}
      <button
        type="button"
        onClick={handleAddQuickFilter}
        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer transition outline-none"
      >
        <ListFilter size={13} className="text-[var(--text-secondary)]" />
        <span>{isEn ? 'Filter' : 'Filtrele'}</span>
      </button>

      {/* Sort Submenu */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setActiveSubmenu((s) => (s === 'sort' ? null : 'sort'))}
          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md cursor-pointer transition outline-none ${
            activeSubmenu === 'sort'
              ? 'bg-[var(--vsc-hover)]'
              : 'hover:bg-[var(--vsc-hover)]'
          }`}
        >
          <span className="flex items-center gap-2">
            <ArrowUpDown size={13} className="text-[var(--text-secondary)]" />
            <span>{isEn ? 'Sort' : 'Sırala'}</span>
          </span>
          <ChevronRight size={13} className="text-[var(--text-muted)]" />
        </button>

        {activeSubmenu === 'sort' && (
          <div
            style={{ boxShadow: 'var(--shadow-lg)' }}
            className={`absolute top-0 w-44 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1.5 z-50 ${
              openSubmenuLeft ? 'right-full mr-1.5' : 'left-full ml-1.5'
            }`}
          >
            <button
              type="button"
              onClick={() => handleApplySort('asc')}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-xs cursor-pointer outline-none"
            >
              <span className="flex items-center gap-2">
                <ArrowUp size={12} /> {isEn ? 'Sort ascending' : 'Artan sırala'}
              </span>
              {currentSort?.direction === 'asc' && (
                <Check size={12} className="text-[var(--accent)]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => handleApplySort('desc')}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-xs cursor-pointer outline-none"
            >
              <span className="flex items-center gap-2">
                <ArrowDown size={12} /> {isEn ? 'Sort descending' : 'Azalan sırala'}
              </span>
              {currentSort?.direction === 'desc' && (
                <Check size={12} className="text-[var(--accent)]" />
              )}
            </button>
            {currentSort && (
              <>
                <div className="my-1 border-t border-[var(--vsc-border)]" />
                <button
                  type="button"
                  onClick={() => handleApplySort(null)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-xs text-[var(--text-muted)] cursor-pointer outline-none"
                >
                  <X size={12} /> {isEn ? 'Remove sort' : 'Sıralamayı kaldır'}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Group */}
      {!target.isTitle && (
        <button
          type="button"
          onClick={handleToggleGroup}
          className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer transition outline-none"
        >
          <span className="flex items-center gap-2">
            <LayoutGrid size={13} className="text-[var(--text-secondary)]" />
            <span>{isEn ? 'Group' : 'Grupla'}</span>
          </span>
          {view.tableGroupBy === target.propKey && (
            <Check size={12} className="text-[var(--accent)]" />
          )}
        </button>
      )}

      {/* Calculate Submenu (Full Notion Pro Suite) */}
      <div className="relative">
        <button
          type="button"
          onClick={() =>
            setActiveSubmenu((s) => (s === 'calculate' ? null : 'calculate'))
          }
          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md cursor-pointer transition outline-none ${
            activeSubmenu === 'calculate'
              ? 'bg-[var(--vsc-hover)]'
              : 'hover:bg-[var(--vsc-hover)]'
          }`}
        >
          <span className="flex items-center gap-2">
            <Sigma size={13} className="text-[var(--text-secondary)]" />
            <span>{isEn ? 'Calculate' : 'Hesapla'}</span>
          </span>
          <span className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
            {currentCalc !== 'none' && (
              <span className="text-[10px] text-[var(--accent)] font-medium">
                {getCalcShortLabel(currentCalc, isEn)}
              </span>
            )}
            <ChevronRight size={13} />
          </span>
        </button>

        {activeSubmenu === 'calculate' && (
          <div
            style={{ boxShadow: 'var(--shadow-lg)' }}
            className={`absolute top-0 w-48 max-h-72 overflow-y-auto rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1.5 z-50 ${
              openSubmenuLeft ? 'right-full mr-1.5' : 'left-full ml-1.5'
            }`}
          >
            {calcOptions.map((opt) => {
              const active = currentCalc === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChangeView({
                      calculations: {
                        ...(view.calculations || {}),
                        [target.propKey]: opt.value,
                      },
                    });
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-xs text-left cursor-pointer transition outline-none ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{isEn ? opt.enLabel : opt.label}</span>
                  {active && <Check size={12} className="text-[var(--accent)]" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Freeze up to column */}
      <button
        type="button"
        onClick={handleToggleFreeze}
        className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer transition outline-none"
      >
        <span className="flex items-center gap-2">
          {isFrozenTarget ? (
            <PinOff size={13} className="text-[var(--accent)]" />
          ) : (
            <Pin size={13} className="text-[var(--text-secondary)]" />
          )}
          <span>
            {isFrozenTarget
              ? isEn
                ? 'Unfreeze column'
                : 'Sabitlemeyi kaldır'
              : isEn
                ? 'Freeze up to column'
                : 'Sütunu sabitle'}
          </span>
        </span>
      </button>

      {/* Wrap / Unwrap content */}
      <button
        type="button"
        onClick={handleToggleWrap}
        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer transition outline-none"
      >
        <WrapText size={13} className="text-[var(--text-secondary)]" />
        <span>
          {isWrapped
            ? isEn
              ? 'Unwrap text'
              : 'Tek satır yap'
            : isEn
              ? 'Wrap text'
              : 'Metni kaydır'}
        </span>
      </button>

      <div className="my-1 border-t border-[var(--vsc-border)]" />

      {/* Insert left / Insert right (both work on Title and Property columns!) */}
      <button
        type="button"
        onClick={() => insertAdjacentColumn('left')}
        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer transition outline-none"
      >
        <ArrowLeftToLine size={13} className="text-[var(--text-secondary)]" />
        <span>{isEn ? 'Insert left' : 'Sola sütun ekle'}</span>
      </button>
      <button
        type="button"
        onClick={() => insertAdjacentColumn('right')}
        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer transition outline-none"
      >
        <ArrowRightToLine size={13} className="text-[var(--text-secondary)]" />
        <span>{isEn ? 'Insert right' : 'Sağa sütun ekle'}</span>
      </button>

      {/* Hide / Duplicate / Delete (Property columns only) */}
      {!target.isTitle && prop && (
        <>
          <div className="my-1 border-t border-[var(--vsc-border)]" />
          <button
            type="button"
            onClick={() => {
              onChangeView({
                hiddenProperties: Array.from(
                  new Set([...view.hiddenProperties, prop.key])
                ),
              });
              onClose();
            }}
            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer transition outline-none"
          >
            <EyeOff size={13} className="text-[var(--text-secondary)]" />
            <span>{isEn ? 'Hide in view' : 'Görünümde gizle'}</span>
          </button>
          <button
            type="button"
            onClick={duplicateProperty}
            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer transition outline-none"
          >
            <Copy size={13} className="text-[var(--text-secondary)]" />
            <span>{isEn ? 'Duplicate property' : 'Özelliği çoğalt'}</span>
          </button>
          {confirmDelete ? (
            <div className="flex items-center gap-1 px-1 py-1">
              <button
                type="button"
                onClick={deleteProperty}
                className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded-md bg-[var(--crimson)] text-white text-[11.5px] font-medium cursor-pointer outline-none"
              >
                <Trash2 size={12} />
                <span>{isEn ? 'Confirm delete' : 'Silmeyi onayla'}</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] text-[11.5px] cursor-pointer outline-none"
              >
                {isEn ? 'Cancel' : 'İptal'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--crimson-soft)] text-[var(--crimson)] cursor-pointer transition outline-none"
            >
              <Trash2 size={13} />
              <span>{isEn ? 'Delete property' : 'Özelliği sil'}</span>
            </button>
          )}
        </>
      )}
    </div>,
    document.body
  );
};

/**
 * Custom Notion-styled Footer Calculation Popover (zero native <select>)
 */
export const BaseCalcPopoverButton: React.FC<{
  propType: BasePropertyType | 'title';
  calcType: BaseCalculationType;
  result: string;
  onChange: (next: BaseCalculationType) => void;
}> = ({ propType, calcType, result, onChange }) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const close = useCallback(() => setOpen(false), []);

  const options = useMemo(() => getCalcOptionsForType(propType), [propType]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`w-full flex items-center justify-end gap-1.5 py-0.5 rounded hover:bg-[var(--vsc-hover)] px-1 transition cursor-pointer outline-none ${
          calcType === 'none'
            ? 'opacity-0 group-hover/calc:opacity-100 focus:opacity-100'
            : 'opacity-100'
        }`}
        title={isEn ? 'Change column calculation' : 'Sütun hesaplamasını değiştir'}
      >
        {calcType === 'none' ? (
          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
            <Sigma size={11} />
            <span>{isEn ? 'Calculate' : 'Hesapla'}</span>
          </span>
        ) : (
          <>
            <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              {getCalcShortLabel(calcType, isEn)}
            </span>
            <span className="font-mono-code font-semibold text-[var(--text-primary)]">
              {result}
            </span>
          </>
        )}
      </button>

      {open && (
        <ViewportPopover
          anchorEl={btnRef.current}
          width={200}
          align="right"
          zIndex={135}
          onClose={close}
          className="p-1.5"
        >
          <div className="max-h-64 overflow-y-auto space-y-0.5">
            {options.map((opt) => {
              const active = calcType === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-left cursor-pointer transition outline-none ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{isEn ? opt.enLabel : opt.label}</span>
                  {active && <Check size={12} className="text-[var(--accent)]" />}
                </button>
              );
            })}
          </div>
        </ViewportPopover>
      )}
    </>
  );
};

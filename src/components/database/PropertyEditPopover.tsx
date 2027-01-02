import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  BaseButtonActionType,
  BaseConfig,
  BaseNumberDisplay,
  BaseNumberFormat,
  BaseOption,
  BasePropertyDef,
  BasePropertyType,
  BaseRollupCalculation,
} from '@shared/types';
import {
  computePropertyTypeConversion,
  getBaseSourceFolder,
  noteMatchesBase,
  resolveRelationTargetBase,
} from '@shared/baseEngine';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import { useDismissable } from '@/hooks/useDismissable';
import {
  PropertyOptionsEditor,
  PropertyTypeIcon,
} from './BasePropertyCell';
import { BaseDropdownSelect } from './BaseDropdownSelect';
import { KALEM_PROPERTY_TYPES } from './AddPropertyPopover';
import {
  Check,
  ChevronRight,
  Copy,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';

const NUMBER_FORMAT_OPTIONS: {
  value: BaseNumberFormat;
  label: string;
  labelEn: string;
}[] = [
  { value: 'plain', label: 'Düz sayı', labelEn: 'Plain number' },
  { value: 'percent', label: 'Yüzde (%)', labelEn: 'Percent (%)' },
  { value: 'currency_try', label: 'Türk Lirası (₺)', labelEn: 'Turkish Lira (₺)' },
  { value: 'currency_usd', label: 'ABD Doları ($)', labelEn: 'US Dollar ($)' },
];

const NUMBER_DISPLAY_OPTIONS: {
  value: BaseNumberDisplay;
  label: string;
  labelEn: string;
}[] = [
  { value: 'number', label: 'Sayı', labelEn: 'Number' },
  { value: 'bar', label: 'Çubuk', labelEn: 'Bar' },
  { value: 'ring', label: 'Halka', labelEn: 'Ring' },
];

const ROLLUP_CALCS: {
  value: BaseRollupCalculation;
  label: string;
  enLabel: string;
}[] = [
  { value: 'show_original', label: 'Orijinali göster', enLabel: 'Show original' },
  { value: 'show_unique', label: 'Benzersiz değerler', enLabel: 'Show unique values' },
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

export const EditPropertyFooterButton: React.FC<{
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}> = ({ onClick }) => {
  const { locale } = useI18n();
  const { notes: allNotes, onUpdateNoteFrontmatter } = useWorkspace();
  const isEn = locale === 'en';
  return (
    <div className="border-t border-[var(--vsc-border)] mt-1 pt-1 px-0.5">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick(e);
        }}
        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
      >
        <SlidersHorizontal size={12} className="shrink-0 opacity-80" />
        <span>{isEn ? 'Edit property' : 'Özelliği düzenle'}</span>
      </button>
    </div>
  );
};

export interface PropertyEditPopoverProps {
  prop: BasePropertyDef;
  anchorEl: HTMLElement | null;
  anchorRect?: { top: number; bottom: number; left: number; right: number } | null;
  bases: BaseConfig[];
  ownerBase?: BaseConfig | null;
  isBaseProperty: boolean;
  onUpdate: (updated: BasePropertyDef) => void;
  onRenameOption?: (
    oldValue: string,
    newValue: string,
    nextOptions: BaseOption[]
  ) => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  onClose: () => void;
}

export const PropertyEditPopover: React.FC<PropertyEditPopoverProps> = ({
  prop,
  anchorEl,
  anchorRect,
  bases,
  ownerBase,
  isBaseProperty,
  onUpdate,
  onRenameOption,
  onDuplicate,
  onDelete,
  onClose,
}) => {
  const { locale } = useI18n();
  const { notes: allNotes, onUpdateNoteFrontmatter } = useWorkspace();
  const isEn = locale === 'en';
  const popRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    maxHeight: number;
  } | null>(null);
  const [labelDraft, setLabelDraft] = useState(prop.label);
  const [descDraft, setDescDraft] = useState(prop.description || '');
  const [formulaDraft, setFormulaDraft] = useState(prop.formulaExpr || '');
  const [idPrefixDraft, setIdPrefixDraft] = useState(prop.idPrefix || 'KLM');
  const [buttonLabelDraft, setButtonLabelDraft] = useState(
    prop.buttonLabel || prop.label
  );
  const [pickingType, setPickingType] = useState(false);
  const [typeQuery, setTypeQuery] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useDismissable(true, onClose, popRef);

  useEffect(() => {
    setLabelDraft(prop.label);
    setDescDraft(prop.description || '');
    setFormulaDraft(prop.formulaExpr || '');
    setIdPrefixDraft(prop.idPrefix || 'KLM');
    setButtonLabelDraft(prop.buttonLabel || prop.label);
  }, [prop]);

  useEffect(() => {
    const width = 336;
    const minTop = 48;
    const pad = 12;
    const update = () => {
      const liveRect =
        anchorEl && anchorEl.isConnected ? anchorEl.getBoundingClientRect() : null;
      const validLiveRect =
        liveRect && (liveRect.width > 0 || liveRect.height > 0) ? liveRect : null;
      const rect = validLiveRect || anchorRect || null;

      if (!rect || (rect.left === 0 && rect.top === 0 && rect.bottom === 0 && rect.right === 0)) {
        // Fallback when opened from an unmounted menu: center gracefully below titlebar
        const centeredLeft = Math.max(pad, Math.round((window.innerWidth - width) / 2));
        const centeredTop = Math.max(minTop + 12, Math.round(window.innerHeight * 0.14));
        setCoords({
          top: centeredTop,
          left: centeredLeft,
          maxHeight: Math.min(600, Math.max(260, window.innerHeight - centeredTop - 24)),
        });
        return;
      }

      const left = Math.min(
        Math.max(pad, rect.left),
        Math.max(pad, window.innerWidth - width - pad)
      );
      const spaceBelow = window.innerHeight - rect.bottom - 16;
      const spaceAbove = rect.top - minTop - 8;
      if (spaceBelow >= 300 || spaceBelow >= spaceAbove) {
        const top = Math.max(minTop, rect.bottom + 6);
        setCoords({
          top,
          left,
          maxHeight: Math.min(580, Math.max(240, window.innerHeight - top - 16)),
        });
      } else {
        const h = Math.min(560, Math.max(240, spaceAbove));
        setCoords({
          top: Math.max(minTop, rect.top - h - 6),
          left,
          maxHeight: h,
        });
      }
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [anchorEl, anchorRect]);

  const commitLabel = () => {
    const trimmed = labelDraft.trim();
    if (trimmed && trimmed !== prop.label) {
      onUpdate({ ...prop, label: trimmed });
    } else if (!trimmed) {
      setLabelDraft(prop.label);
    }
  };

  const commitDesc = () => {
    const trimmed = descDraft.trim();
    if (trimmed !== (prop.description || '')) {
      onUpdate({ ...prop, description: trimmed || undefined });
    }
  };

  const handleSelectType = (nextType: BasePropertyType) => {
    if (nextType === prop.type) {
      setPickingType(false);
      return;
    }
    const targetBase =
      ownerBase ||
      bases.find((b) => b.properties.some((p) => p.key === prop.key));
    const affectedNotes = targetBase
      ? allNotes.filter((n) => noteMatchesBase(n, targetBase))
      : allNotes;
    const { nextProp: convertedProp, notePatches } =
      computePropertyTypeConversion(prop, nextType, affectedNotes);

    const nextDef: BasePropertyDef = {
      ...convertedProp,
      type: nextType,
    };
    if (nextType === 'status' && (!nextDef.options || nextDef.options.length === 0)) {
      nextDef.options = [
        { value: 'Not started', color: 'slate', group: 'not_started' },
        { value: 'In progress', color: 'blue', group: 'in_progress' },
        { value: 'Finished', color: 'sage', group: 'finished' },
      ];
    } else if (
      (nextType === 'select' || nextType === 'multi_select' || nextType === 'priority') &&
      (!nextDef.options || nextDef.options.length === 0)
    ) {
      nextDef.options = [
        { value: isEn ? 'Option 1' : 'Seçenek 1', color: 'slate' },
        { value: isEn ? 'Option 2' : 'Seçenek 2', color: 'blue' },
        { value: isEn ? 'Option 3' : 'Seçenek 3', color: 'sage' },
      ];
    }
    if (nextType === 'number' || nextType === 'formula') {
      nextDef.numberFormat = nextDef.numberFormat || 'plain';
    }
    if (nextType === 'id') {
      nextDef.idPrefix = nextDef.idPrefix || 'KLM';
    }
    if (nextType === 'button') {
      nextDef.buttonLabel = nextDef.buttonLabel || prop.label;
    }
    onUpdate(nextDef);
    for (const { noteId, patch } of notePatches) {
      void onUpdateNoteFrontmatter(noteId, patch);
    }
    setPickingType(false);
    setTypeQuery('');
  };

  const filteredTypes = useMemo(() => {
    const q = typeQuery.trim().toLowerCase();
    if (!q) return KALEM_PROPERTY_TYPES;
    return KALEM_PROPERTY_TYPES.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.enLabel.toLowerCase().includes(q) ||
        item.keywords.some((kw) => kw.includes(q))
    );
  }, [typeQuery]);

  const currentTypeMeta = KALEM_PROPERTY_TYPES.find((m) => m.type === prop.type);
  const currentTypeLabel = currentTypeMeta
    ? isEn
      ? currentTypeMeta.enLabel
      : currentTypeMeta.label
    : prop.type === 'tags'
      ? isEn
        ? 'Tags'
        : 'Etiketler'
      : prop.type;

  if (!coords) return null;

  return createPortal(
    <div
      ref={popRef}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        top: coords.top,
        left: coords.left,
        width: 336,
        maxHeight: coords.maxHeight,
        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.14), 0 2px 8px rgba(0, 0, 0, 0.06)',
      }}
      className="kalem-pop-in fixed z-[var(--z-floating-bar)] rounded-xl border border-[var(--vsc-border)] bg-[var(--vsc-elevated)] text-xs select-none overflow-y-auto kalem-font-sans"
    >
      {pickingType ? (
        <div className="p-1.5 space-y-1">
          <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-[var(--vsc-border)]">
            <Search size={12} className="text-[var(--text-muted)] shrink-0" />
            <input
              autoFocus
              type="text"
              value={typeQuery}
              onChange={(e) => setTypeQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setPickingType(false);
                }
              }}
              placeholder={isEn ? 'Search property type...' : 'Özellik türü ara...'}
              className="flex-1 min-w-0 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setPickingType(false);
                setTypeQuery('');
              }}
              className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
            >
              {isEn ? 'Back' : 'Geri'}
            </button>
          </div>

          <div className="max-h-64 overflow-y-auto space-y-0.5">
            {filteredTypes.map((item) => {
              const active = item.type === prop.type;
              return (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => handleSelectType(item.type)}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-left transition cursor-pointer outline-none ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <PropertyTypeIcon type={item.type} size={13} />
                    <span className="truncate">{isEn ? item.enLabel : item.label}</span>
                  </span>
                  {active && <Check size={12} className="text-[var(--accent)] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="p-2.5 space-y-2">
          {/* Header: Type Icon + Editable Property Name + Close */}
          <div className="flex items-center gap-1.5">
            <span className="w-7 h-7 rounded-lg bg-[var(--vsc-sidebar-bg)] flex items-center justify-center text-[var(--text-secondary)] shrink-0">
              <PropertyTypeIcon type={prop.type} size={14} />
            </span>
            <input
              type="text"
              value={labelDraft}
              onChange={(e) => setLabelDraft(e.target.value)}
              onBlur={commitLabel}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitLabel();
                  onClose();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  onClose();
                }
              }}
              placeholder={isEn ? 'Property name...' : 'Özellik adı...'}
              className="flex-1 min-w-0 h-7 px-2 rounded-lg border border-transparent hover:bg-[var(--vsc-hover)]/60 focus:border-[var(--accent)]/70 focus:bg-[var(--vsc-editor-bg)] bg-[var(--vsc-sidebar-bg)]/70 text-[12.5px] font-semibold text-[var(--text-primary)] outline-none transition"
            />
            <button
              type="button"
              onClick={onClose}
              className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none shrink-0"
              title={isEn ? 'Close' : 'Kapat'}
            >
              <X size={13} />
            </button>
          </div>

          {/* Type Switcher Row */}
          {prop.key !== 'tags' && (
            <button
              type="button"
              onClick={() => setPickingType(true)}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
            >
              <span className="text-[11.5px]">{isEn ? 'Type' : 'Tür'}</span>
              <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-primary)]">
                <PropertyTypeIcon type={prop.type} size={12} />
                <span>{currentTypeLabel}</span>
                <ChevronRight size={12} className="text-[var(--text-muted)]" />
              </span>
            </button>
          )}

          {/* Select / Multi-Select / Status / Priority / Tags Options Editor */}
          {(prop.type === 'select' ||
            prop.type === 'multi_select' ||
            prop.type === 'status' ||
            prop.type === 'priority' ||
            prop.type === 'tags') && (
            <div className="px-1 pt-2 pb-1 border-t border-[var(--vsc-border)]/50">
              <PropertyOptionsEditor
                prop={prop}
                onUpdateOptions={(nextOptions) =>
                  onUpdate({ ...prop, options: nextOptions })
                }
                onUpdateOptionGroups={(nextGroups) =>
                  onUpdate({ ...prop, optionGroups: nextGroups })
                }
                onRenameOption={(oldVal, newVal, nextOptions) => {
                  if (onRenameOption) {
                    onRenameOption(oldVal, newVal, nextOptions);
                  } else {
                    onUpdate({ ...prop, options: nextOptions });
                  }
                }}
              />
            </div>
          )}

          {/* Number / Formula */}
          {(prop.type === 'number' || prop.type === 'formula') && (
            <div className="px-2 py-1 space-y-1.5 border-t border-[var(--vsc-border)]/70">
              <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                {isEn ? 'Number format' : 'Sayı biçimi'}
              </div>
              <div className="grid grid-cols-2 gap-1">
                {NUMBER_FORMAT_OPTIONS.map((fmt) => {
                  const active = (prop.numberFormat || 'plain') === fmt.value;
                  return (
                    <button
                      key={fmt.value}
                      type="button"
                      onClick={() => onUpdate({ ...prop, numberFormat: fmt.value })}
                      className={`px-2 py-1 rounded text-[11px] text-left truncate transition cursor-pointer outline-none ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                      }`}
                    >
                      {isEn ? fmt.labelEn : fmt.label}
                    </button>
                  );
                })}
              </div>
              <div className="text-[10.5px] font-medium text-[var(--text-muted)] pt-0.5">
                {isEn ? 'Display' : 'Görünüm'}
              </div>
              <div className="grid grid-cols-3 gap-1">
                {NUMBER_DISPLAY_OPTIONS.map((disp) => {
                  const active = (prop.numberDisplay || 'number') === disp.value;
                  return (
                    <button
                      key={disp.value}
                      type="button"
                      onClick={() => onUpdate({ ...prop, numberDisplay: disp.value })}
                      className={`px-2 py-1 rounded text-[11px] text-center transition cursor-pointer outline-none ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                      }`}
                    >
                      {isEn ? disp.labelEn : disp.label}
                    </button>
                  );
                })}
              </div>
              {(prop.numberDisplay === 'bar' || prop.numberDisplay === 'ring') && (
                <div className="flex items-center justify-between gap-2 pt-1">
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
                        onUpdate({ ...prop, progressTarget: n });
                      }
                    }}
                    className="w-20 px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-xs text-right font-mono-code outline-none focus:border-[var(--accent)]"
                  />
                </div>
              )}
            </div>
          )}

          {prop.type === 'formula' && (
            <div className="px-2 py-1 space-y-1 border-t border-[var(--vsc-border)]/70">
              <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                {isEn ? 'Formula' : 'Formül'}
              </div>
              <input
                type="text"
                value={formulaDraft}
                onChange={(e) => setFormulaDraft(e.target.value)}
                onBlur={() => onUpdate({ ...prop, formulaExpr: formulaDraft.trim() })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onUpdate({ ...prop, formulaExpr: formulaDraft.trim() });
                  }
                }}
                placeholder={isEn ? 'qty * price' : 'adet * fiyat'}
                className="w-full px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-[11px] text-[var(--text-primary)] outline-none"
              />
            </div>
          )}

          {prop.type === 'relation' && (
            <div className="px-2 py-1 space-y-1.5 border-t border-[var(--vsc-border)]/70">
              {bases.length > 0 && (
                <>
                  <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                    {isEn ? 'Target Base' : 'Hedef Base'}
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-0.5">
                    <button
                      type="button"
                      onClick={() => onUpdate({ ...prop, relationTarget: '' })}
                      className={`w-full flex items-center justify-between px-2 py-1 rounded text-[11px] text-left cursor-pointer outline-none ${
                        !prop.relationTarget
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                      }`}
                    >
                      <span className="truncate">
                        {isEn ? 'All Vault Notes' : 'Tüm Vault Notları'}
                      </span>
                      {!prop.relationTarget && <Check size={11} />}
                    </button>
                    {bases.map((b) => {
                      const active =
                        prop.relationTarget === b.id ||
                        (Boolean(prop.relationTarget) &&
                          prop.relationTarget === getBaseSourceFolder(b));
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => onUpdate({ ...prop, relationTarget: b.id })}
                          className={`w-full flex items-center justify-between px-2 py-1 rounded text-[11px] text-left cursor-pointer outline-none ${
                            active
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                          }`}
                        >
                          <span className="truncate">{b.name}</span>
                          {active && <Check size={11} />}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-[var(--text-secondary)]">
                  {isEn ? 'Allow multiple pages' : 'Çoklu sayfa bağlantısı'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(prop.multiRelation)}
                  onClick={() =>
                    onUpdate({ ...prop, multiRelation: !prop.multiRelation })
                  }
                  className={`relative w-8 h-[18px] rounded-full transition-colors cursor-pointer outline-none ${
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
            </div>
          )}

          {prop.type === 'rollup' && ownerBase && (() => {
            const relationProps = ownerBase.properties.filter(
              (p) => p.type === 'relation'
            );
            const activeRelProp =
              relationProps.find((p) => p.key === prop.rollupRelationKey) ||
              relationProps[0];
            const targetBase = activeRelProp?.relationTarget
              ? resolveRelationTargetBase(activeRelProp.relationTarget, bases)
              : undefined;
            const targetProps = targetBase?.properties || [];
            return (
              <div className="px-2 py-1 space-y-1.5 border-t border-[var(--vsc-border)]/70">
                <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                  {isEn ? 'Relation' : 'İlişki'}
                </div>
                {relationProps.length === 0 ? (
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {isEn
                      ? 'Add a Relation property first.'
                      : 'Önce bir İlişki özelliği ekleyin.'}
                  </div>
                ) : (
                  <>
                    <BaseDropdownSelect
                      value={activeRelProp?.key || ''}
                      options={relationProps.map((rp) => ({
                        value: rp.key,
                        label: rp.label,
                      }))}
                      onChange={(val) =>
                        onUpdate({
                          ...prop,
                          rollupRelationKey: val,
                          rollupTargetProperty: 'title',
                        })
                      }
                      menuWidth={228}
                      triggerClassName="w-full justify-between px-2 py-1 border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11px] text-[var(--text-primary)]"
                    />
                    <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                      {isEn ? 'Property' : 'Özellik'}
                    </div>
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
                        onUpdate({
                          ...prop,
                          rollupRelationKey: activeRelProp?.key,
                          rollupTargetProperty: val,
                        })
                      }
                      menuWidth={228}
                      triggerClassName="w-full justify-between px-2 py-1 border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11px] text-[var(--text-primary)]"
                    />
                    <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                      {isEn ? 'Calculate' : 'Hesapla'}
                    </div>
                    <BaseDropdownSelect
                      value={prop.rollupCalculation || 'show_original'}
                      options={ROLLUP_CALCS.map((rc) => ({
                        value: rc.value,
                        label: isEn ? rc.enLabel : rc.label,
                      }))}
                      onChange={(val) =>
                        onUpdate({
                          ...prop,
                          rollupRelationKey: activeRelProp?.key,
                          rollupCalculation: val as BaseRollupCalculation,
                        })
                      }
                      menuWidth={228}
                      triggerClassName="w-full justify-between px-2 py-1 border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[11px] text-[var(--text-primary)]"
                    />
                  </>
                )}
              </div>
            );
          })()}

          {prop.type === 'id' && (
            <div className="px-2 py-1 space-y-1 border-t border-[var(--vsc-border)]/70">
              <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                {isEn ? 'ID Prefix' : 'ID Öneki'}
              </div>
              <input
                type="text"
                value={idPrefixDraft}
                onChange={(e) => setIdPrefixDraft(e.target.value.toUpperCase())}
                onBlur={() =>
                  onUpdate({ ...prop, idPrefix: idPrefixDraft.trim() || 'KLM' })
                }
                placeholder="KLM"
                className="w-full px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] font-mono-code text-[11px] text-[var(--text-primary)] outline-none"
              />
            </div>
          )}

          {prop.type === 'button' && (
            <div className="px-2 py-1.5 space-y-2 border-t border-[var(--vsc-border)]/70">
              <div className="space-y-1">
                <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                  {isEn ? 'Button Label' : 'Düğme Etiketi'}
                </div>
                <input
                  type="text"
                  value={buttonLabelDraft}
                  onChange={(e) => setButtonLabelDraft(e.target.value)}
                  onBlur={() =>
                    onUpdate({
                      ...prop,
                      buttonLabel: buttonLabelDraft.trim() || prop.label,
                    })
                  }
                  placeholder={isEn ? 'Click' : 'Tıkla'}
                  className="w-full px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)] outline-none"
                />
              </div>

              <div className="space-y-1">
                <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                  {isEn ? 'Button Purpose / Action' : 'Düğme Amacı / Aksiyonu'}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      {
                        type: 'increment',
                        label: isEn ? 'Increment count' : 'Sayaç artır',
                      },
                      {
                        type: 'set_property',
                        label: isEn ? 'Set property' : 'Özellik ata',
                      },
                      {
                        type: 'toggle_checkbox',
                        label: isEn ? 'Toggle checkbox' : 'Onay kutusu değiştir',
                      },
                      {
                        type: 'open_url',
                        label: isEn ? 'Open URL' : 'URL aç',
                      },
                    ] as { type: BaseButtonActionType; label: string }[]
                  ).map((act) => {
                    const currentType = prop.buttonAction?.type || 'increment';
                    const active = currentType === act.type;
                    return (
                      <button
                        key={act.type}
                        type="button"
                        onClick={() =>
                          onUpdate({
                            ...prop,
                            buttonAction: {
                              ...(prop.buttonAction || {}),
                              type: act.type,
                            },
                          })
                        }
                        className={`px-2 py-1 rounded text-[11px] text-left truncate transition cursor-pointer outline-none ${
                          active
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                        }`}
                      >
                        {act.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(prop.buttonAction?.type === 'set_property' ||
                prop.buttonAction?.type === 'toggle_checkbox') && (
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                    {isEn ? 'Target Property' : 'Hedef Özellik'}
                  </div>
                  <BaseDropdownSelect
                    value={prop.buttonAction?.targetKey || ''}
                    placeholder={isEn ? 'Select property…' : 'Özellik seç…'}
                    options={(ownerBase?.properties || [])
                      .filter((p) => {
                        if (p.key === prop.key) return false;
                        if (prop.buttonAction?.type === 'toggle_checkbox') {
                          return p.type === 'checkbox';
                        }
                        return (
                          p.type !== 'button' &&
                          p.type !== 'formula' &&
                          p.type !== 'rollup' &&
                          p.type !== 'created_time' &&
                          p.type !== 'created_by' &&
                          p.type !== 'last_edited_time' &&
                          p.type !== 'last_edited_by'
                        );
                      })
                      .map((p) => ({ value: p.key, label: p.label }))}
                    onChange={(val) =>
                      onUpdate({
                        ...prop,
                        buttonAction: {
                          type: prop.buttonAction?.type || 'set_property',
                          ...prop.buttonAction,
                          targetKey: val,
                        },
                      })
                    }
                    triggerClassName="w-full justify-between border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] py-1 text-[11.5px]"
                  />

                  {prop.buttonAction?.type === 'set_property' &&
                    prop.buttonAction?.targetKey && (() => {
                      const targetProp = (ownerBase?.properties || []).find(
                        (p) => p.key === prop.buttonAction?.targetKey
                      );
                      if (targetProp?.options && targetProp.options.length > 0) {
                        return (
                          <BaseDropdownSelect
                            value={prop.buttonAction?.targetValue || ''}
                            placeholder={isEn ? 'Select value…' : 'Değer seç…'}
                            options={targetProp.options.map((o) => ({
                              value: o.value,
                              label: o.value,
                            }))}
                            onChange={(val) =>
                              onUpdate({
                                ...prop,
                                buttonAction: {
                                  type: 'set_property',
                                  ...prop.buttonAction,
                                  targetValue: val,
                                },
                              })
                            }
                            triggerClassName="w-full justify-between border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] py-1 text-[11.5px]"
                          />
                        );
                      }
                      return (
                        <input
                          type="text"
                          defaultValue={prop.buttonAction?.targetValue || ''}
                          onBlur={(e) =>
                            onUpdate({
                              ...prop,
                              buttonAction: {
                                type: 'set_property',
                                ...prop.buttonAction,
                                targetValue: e.target.value,
                              },
                            })
                          }
                          placeholder={isEn ? 'Value to set…' : 'Atanacak değer…'}
                          className="w-full px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)] outline-none"
                        />
                      );
                    })()}
                </div>
              )}

              {prop.buttonAction?.type === 'open_url' && (
                <div className="space-y-1">
                  <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                    {isEn ? 'URL to open' : 'Açılacak URL'}
                  </div>
                  <input
                    type="url"
                    defaultValue={prop.buttonAction?.url || ''}
                    onBlur={(e) =>
                      onUpdate({
                        ...prop,
                        buttonAction: {
                          type: 'open_url',
                          ...prop.buttonAction,
                          url: e.target.value.trim(),
                        },
                      })
                    }
                    placeholder="https://..."
                    className="w-full px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)] outline-none"
                  />
                </div>
              )}
            </div>
          )}

          {/* Description */}
          <div className="px-2 pt-1.5 border-t border-[var(--vsc-border)]/70">
            <input
              type="text"
              value={descDraft}
              onChange={(e) => setDescDraft(e.target.value)}
              onBlur={commitDesc}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitDesc();
                }
              }}
              placeholder={isEn ? 'Add a description...' : 'Açıklama ekle...'}
              className="w-full px-2 py-1 rounded-md bg-transparent hover:bg-[var(--vsc-hover)] focus:bg-[var(--vsc-editor-bg)] border border-transparent focus:border-[var(--vsc-border-strong)] text-[11.5px] text-[var(--text-secondary)] placeholder:text-[var(--text-muted)] outline-none transition"
            />
          </div>

          {/* Actions: Duplicate & Delete */}
          {(onDuplicate || onDelete) && (
            <div className="pt-1 border-t border-[var(--vsc-border)]/70 space-y-0.5">
              {onDuplicate && prop.key !== 'tags' && (
                <button
                  type="button"
                  onClick={() => {
                    onDuplicate();
                    onClose();
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
                >
                  <Copy size={12} />
                  <span>{isEn ? 'Duplicate property' : 'Özelliği çoğalt'}</span>
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={() => {
                    if (confirmDelete) {
                      onDelete();
                      onClose();
                    } else {
                      setConfirmDelete(true);
                    }
                  }}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left transition cursor-pointer outline-none ${
                    confirmDelete
                      ? 'bg-[var(--crimson)] text-white'
                      : 'bg-[var(--crimson-soft)] text-[var(--crimson)] hover:bg-[var(--crimson)]/20'
                  }`}
                >
                  {confirmDelete ? <Check size={12} /> : <Trash2 size={12} />}
                  <span>
                    {isBaseProperty
                      ? isEn
                        ? 'Delete property'
                        : 'Özelliği sil'
                      : isEn
                        ? 'Remove from page'
                        : 'Sayfadan kaldır'}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>,
    document.body
  );
};

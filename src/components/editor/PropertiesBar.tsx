import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  BaseConfig,
  BaseNumberDisplay,
  BaseNumberFormat,
  BaseOption,
  BasePropertyDef,
  BasePropertyType,
  NoteDocument,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import {
  findMemberForNote,
  hasInlineLinks,
  normalizeTagToken,
  parsePageCustomProps,
  serializePageCustomProps,
} from '@shared/frontmatter';
import { memberToVirtualNote } from '@shared/membersBase';
import {
  buildBaseHierarchy,
  computeOptionRenameNotePatches,
  computeSubItemProgress,
  getBaseSourceFolder,
  noteMatchesBase,
  pickDefaultStatusValue,
  renameOptionInBaseConfig,
  resolveSubItemConfig,
} from '@shared/baseEngine';
import { AppIcon } from '@/components/common/AppIcon';
import { InlineLinkedText } from '@/components/common/InlineLinkedText';
import { InlineLinkInput } from '@/components/common/InlineLinkAutocomplete';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import { useDismissable } from '@/hooks/useDismissable';
import {
  BasePropertyCell,
  PropertyOptionsEditor,
  PropertyTypeIcon,
} from '@/components/database/BasePropertyCell';
import { PropertyEditPopover as SharedPropertyEditPopover } from '@/components/database/PropertyEditPopover';
import { reorderBaseProperties } from '@/components/database/BasePropertiesMenu';
import {
  AddPropertyPopover,
  KALEM_PROPERTY_TYPES,
  slugifyPropertyKey,
} from '@/components/database/AddPropertyPopover';
import {
  Check,
  ChevronRight,
  Copy,
  GripVertical,
  Hash,
  ListTree,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface PropertiesBarProps {
  note: NoteDocument;
  frontmatter: NoteFrontmatter;
  forceShowAddMenu?: boolean;
  hideEmpty?: boolean;
  onCloseForceAddMenu?: () => void;
  onChange: (next: NoteFrontmatter) => void;
  onSelectTag?: (tag: string) => void;
}

function getStandalonePropDefs(isEn: boolean): Record<string, BasePropertyDef> {
  return {
    status: {
      key: 'status',
      label: isEn ? 'Status' : 'Durum',
      type: 'status',
      options: [
        { value: 'Not started', color: 'slate', group: 'not_started' },
        { value: 'In progress', color: 'blue', group: 'in_progress' },
        { value: 'Finished', color: 'sage', group: 'finished' },
      ],
    },
    priority: {
      key: 'priority',
      label: isEn ? 'Priority' : 'Öncelik',
      type: 'priority',
      options: [
        { value: 'High', color: 'crimson' },
        { value: 'Medium', color: 'ochre' },
        { value: 'Low', color: 'sage' },
        { value: 'OnHold', color: 'plum' },
      ],
    },
    dueDate: {
      key: 'dueDate',
      label: isEn ? 'Due Date' : 'Hedef Tarih',
      type: 'date',
    },
    assignee: {
      key: 'assignee',
      label: isEn ? 'Assignee' : 'Sorumlu',
      type: 'person',
    },
    done: {
      key: 'done',
      label: isEn ? 'Done' : 'Tamamlandı',
      type: 'checkbox',
    },
    tags: {
      key: 'tags',
      label: isEn ? 'Tags' : 'Etiketler',
      type: 'tags',
    },
  };
}

const STANDALONE_ORDER = ['status', 'priority', 'dueDate', 'assignee', 'done', 'tags'] as const;

const NUMBER_FORMAT_OPTIONS: { value: BaseNumberFormat; label: string; labelEn: string }[] = [
  { value: 'plain', label: 'Düz sayı', labelEn: 'Plain number' },
  { value: 'percent', label: 'Yüzde (%)', labelEn: 'Percent (%)' },
  { value: 'currency_try', label: 'Türk Lirası (₺)', labelEn: 'Turkish Lira (₺)' },
  { value: 'currency_usd', label: 'ABD Doları ($)', labelEn: 'US Dollar ($)' },
];

const NUMBER_DISPLAY_OPTIONS: { value: BaseNumberDisplay; label: string; labelEn: string }[] = [
  { value: 'number', label: 'Sayı', labelEn: 'Number' },
  { value: 'bar', label: 'Çubuk', labelEn: 'Bar' },
  { value: 'ring', label: 'Halka', labelEn: 'Ring' },
];

interface PropertyEditPopoverProps {
  prop: BasePropertyDef;
  anchorEl: HTMLElement;
  bases: BaseConfig[];
  isBaseProperty: boolean;
  onUpdate: (updated: BasePropertyDef) => void;
  onRenameOption?: (
    oldValue: string,
    newValue: string,
    nextOptions: BaseOption[]
  ) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
}

const PropertyEditPopover: React.FC<PropertyEditPopoverProps> = ({
  prop,
  anchorEl,
  bases,
  isBaseProperty,
  onUpdate,
  onRenameOption,
  onDuplicate,
  onDelete,
  onClose,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const popRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; maxHeight: number } | null>(
    null
  );
  const [labelDraft, setLabelDraft] = useState(prop.label);
  const [descDraft, setDescDraft] = useState(prop.description || '');
  const [formulaDraft, setFormulaDraft] = useState(prop.formulaExpr || '');
  const [idPrefixDraft, setIdPrefixDraft] = useState(prop.idPrefix || 'KLM');
  const [buttonLabelDraft, setButtonLabelDraft] = useState(prop.buttonLabel || prop.label);
  const [pickingType, setPickingType] = useState(false);
  const [typeQuery, setTypeQuery] = useState('');

  useDismissable(true, onClose, popRef);

  useEffect(() => {
    setLabelDraft(prop.label);
    setDescDraft(prop.description || '');
    setFormulaDraft(prop.formulaExpr || '');
    setIdPrefixDraft(prop.idPrefix || 'KLM');
    setButtonLabelDraft(prop.buttonLabel || prop.label);
  }, [prop]);

  useEffect(() => {
    const width = 348;
    const update = () => {
      const rect = anchorEl.getBoundingClientRect();
      const left = Math.min(Math.max(10, rect.left), window.innerWidth - width - 10);
      const spaceBelow = window.innerHeight - rect.bottom - 14;
      const spaceAbove = rect.top - 14;
      if (spaceBelow >= 280 || spaceBelow >= spaceAbove) {
        setCoords({
          top: rect.bottom + 4,
          left,
          maxHeight: Math.min(620, Math.max(220, spaceBelow)),
        });
      } else {
        const h = Math.min(580, Math.max(220, spaceAbove));
        setCoords({
          top: Math.max(10, rect.top - h - 4),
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
  }, [anchorEl]);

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
    const nextDef: BasePropertyDef = {
      ...prop,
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
        width: 348,
        maxHeight: coords.maxHeight,
        boxShadow: 'var(--shadow-lg)',
      }}
      className="fixed z-[165] rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-xs select-none overflow-y-auto"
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
        <div className="p-2 space-y-2">
          {/* Header: Type Icon + Editable Property Name */}
          <div className="flex items-center gap-1.5">
            <span className="w-7 h-7 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] flex items-center justify-center text-[var(--text-secondary)] shrink-0">
              <PropertyTypeIcon type={prop.type} size={14} />
            </span>
            <input
              autoFocus
              type="text"
              value={labelDraft}
              onChange={(e) => setLabelDraft(e.target.value)}
              onBlur={commitLabel}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitLabel();
                  onClose();
                }
              }}
              placeholder={isEn ? 'Property name...' : 'Özellik adı...'}
              className="flex-1 min-w-0 h-7 px-2 rounded-md border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-xs font-medium text-[var(--text-primary)] outline-none"
            />
          </div>

          {/* Type Switcher Row */}
          {prop.key !== 'tags' && (
            <button
              type="button"
              onClick={() => setPickingType(true)}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
            >
              <span className="text-[11.5px]">{isEn ? 'Type' : 'Tür'}</span>
              <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--text-primary)]">
                <PropertyTypeIcon type={prop.type} size={12} />
                <span>{currentTypeLabel}</span>
                <ChevronRight size={12} className="text-[var(--text-muted)]" />
              </span>
            </button>
          )}

          {/* Type-specific configuration fields */}
          {(prop.type === 'select' ||
            prop.type === 'multi_select' ||
            prop.type === 'status' ||
            prop.type === 'priority') && (
            <div className="px-2 py-1.5 border-t border-[var(--vsc-border)]/70">
              <PropertyOptionsEditor
                prop={prop}
                onUpdateOptions={(nextOptions) =>
                  onUpdate({ ...prop, options: nextOptions })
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

          {prop.type === 'relation' && bases.length > 0 && (
            <div className="px-2 py-1 space-y-1 border-t border-[var(--vsc-border)]/70">
              <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                {isEn ? 'Target Base' : 'Hedef Base'}
              </div>
              <div className="max-h-28 overflow-y-auto space-y-0.5">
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
            </div>
          )}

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
            <div className="px-2 py-1 space-y-1 border-t border-[var(--vsc-border)]/70">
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
          )}

          {/* Optional Description */}
          <div className="px-2 py-1 space-y-1 border-t border-[var(--vsc-border)]/70">
            <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
              {isEn ? 'Description' : 'Açıklama'}
            </div>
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
              placeholder={isEn ? 'Optional description...' : 'İsteğe bağlı açıklama...'}
              className="w-full px-2 py-1 rounded-md border border-[var(--vsc-border)] focus:border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
          </div>

          {/* Duplicate & Delete Actions */}
          <div className="pt-1.5 border-t border-[var(--vsc-border)] space-y-0.5">
            {prop.key !== 'tags' && (
              <button
                type="button"
                onClick={() => {
                  onDuplicate();
                  onClose();
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
              >
                <Copy size={12} />
                <span>{isEn ? 'Duplicate property' : 'Özelliği çoğalt'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onDelete();
                onClose();
              }}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md bg-[var(--crimson-soft)] text-[var(--crimson)] hover:bg-[var(--crimson)]/20 transition cursor-pointer outline-none"
            >
              <Trash2 size={12} />
              <span>
                {isBaseProperty
                  ? isEn
                    ? 'Delete property from Base'
                    : 'Özelliği Base’ten sil'
                  : isEn
                    ? 'Delete property'
                    : 'Özelliği sil'}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
};

export const PropertiesBar: React.FC<PropertiesBarProps> = ({
  note,
  frontmatter,
  forceShowAddMenu = false,
  hideEmpty = false,
  onCloseForceAddMenu,
  onChange,
  onSelectTag,
}) => {
  const {
    bases,
    membersBase,
    members,
    notes,
    currentUserHandle,
    onPeekNote,
    onOpenNote,
    onUpdateNoteFrontmatter,
    onUpdateMemberFrontmatter,
    onSaveMembersBase,
    onCreateRecord,
    onUpdateBaseConfig,
  } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const standalonePropDefs = useMemo(() => getStandalonePropDefs(isEn), [isEn]);

  const [newTag, setNewTag] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const [editingPropMenu, setEditingPropMenu] = useState<{
    key: string;
    anchorEl: HTMLElement;
  } | null>(null);
  const [subItemsOpen, setSubItemsOpen] = useState(true);
  const [addingSubItem, setAddingSubItem] = useState(false);
  const [subItemTitle, setSubItemTitle] = useState('');

  const closeEditMenu = useCallback(() => setEditingPropMenu(null), []);

  const linkedMember = useMemo(
    () => findMemberForNote(members, notes, note),
    [members, notes, note]
  );
  const isMembersOwner = Boolean(linkedMember && membersBase);

  const ownerBase = useMemo(() => {
    if (linkedMember && membersBase) return membersBase;
    if (!note.folder) return null;
    return (
      bases.find((b) => getBaseSourceFolder(b) === note.folder) ||
      bases.find((b) => {
        const src = getBaseSourceFolder(b);
        return Boolean(src) && note.folder.startsWith(`${src}/`);
      }) ||
      null
    );
  }, [linkedMember, membersBase, bases, note.folder]);

  const saveOwnerBase = useCallback(
    (nextConfig: BaseConfig) => {
      if (isMembersOwner) {
        return onSaveMembersBase?.(nextConfig);
      }
      return onUpdateBaseConfig(nextConfig);
    },
    [isMembersOwner, onSaveMembersBase, onUpdateBaseConfig]
  );

  const ownerSubConfig = useMemo(() => {
    if (!ownerBase) return null;
    const primaryView =
      ownerBase.views.find((v) => v.type === 'table') || ownerBase.views[0] || { subItemProperty: undefined };
    const cfg = resolveSubItemConfig(ownerBase, primaryView, bases);
    return cfg.enabled ? cfg : null;
  }, [ownerBase, bases]);

  const ownerSubItems = useMemo(() => {
    if (!ownerBase || !ownerSubConfig) return [];
    const inBase = notes.filter((n) => noteMatchesBase(n, ownerBase));
    const tree = buildBaseHierarchy(inBase, inBase, ownerSubConfig);
    return tree.childrenByParent.get(note.id) || [];
  }, [ownerBase, ownerSubConfig, notes, note.id]);

  const customPageProps = useMemo(
    () => parsePageCustomProps(frontmatter),
    [frontmatter]
  );

  // Live NoteSummary view of current page with latest unsaved frontmatter
  // When the page belongs to a Member, project directly from the live Member record so
  // Members Base and the Member page always share the exact same schema, options, and values.
  const liveNoteSummary = useMemo<NoteSummary>(() => {
    const tagsList = Array.isArray(frontmatter.tags)
      ? frontmatter.tags.map(String)
      : typeof frontmatter.tags === 'string'
        ? frontmatter.tags
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : note.tags;
    const baseSummary: NoteSummary = {
      ...note,
      frontmatter,
      tags: tagsList,
    };
    if (isMembersOwner && linkedMember) {
      return memberToVirtualNote(linkedMember, baseSummary);
    }
    return baseSummary;
  }, [note, frontmatter, isMembersOwner, linkedMember]);

  const hasTagsProp =
    frontmatter.tags !== undefined &&
    frontmatter.tags !== null &&
    (Array.isArray(frontmatter.tags)
      ? frontmatter.tags.length > 0
      : String(frontmatter.tags).trim() !== '');

  const tags = liveNoteSummary.tags;

  const patchFrontmatter = (patch: Partial<NoteFrontmatter>) => {
    if (isMembersOwner && linkedMember && onUpdateMemberFrontmatter) {
      void onUpdateMemberFrontmatter(linkedMember.id, patch);
    }
    const next: NoteFrontmatter = { ...frontmatter };
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === undefined) {
        delete next[k];
      } else {
        next[k] = v;
      }
    }
    onChange(next);
  };

  const removeKey = (key: string) => {
    const next: NoteFrontmatter = { ...frontmatter };
    delete next[key];
    const nextCustom = customPageProps.filter((p) => p.key !== key);
    const serialized = serializePageCustomProps(nextCustom);
    if (serialized) next._props = serialized;
    else delete next._props;
    onChange(next);
  };

  const handleUpdateStandaloneProperty = (updated: BasePropertyDef) => {
    const existsInCustom = customPageProps.some((p) => p.key === updated.key);
    const nextCustom = existsInCustom
      ? customPageProps.map((p) => (p.key === updated.key ? updated : p))
      : [...customPageProps, updated];
    const serialized = serializePageCustomProps(nextCustom);
    patchFrontmatter({ _props: serialized });
  };

  const handleDuplicateStandaloneProperty = (prop: BasePropertyDef, existingKeys: string[]) => {
    const newLabel = isEn ? `${prop.label} copy` : `${prop.label} kopyası`;
    const newKey = slugifyPropertyKey(newLabel, existingKeys);
    const copyDef: BasePropertyDef = {
      ...prop,
      key: newKey,
      label: newLabel,
    };
    const nextCustom = [...customPageProps, copyDef];
    const serialized = serializePageCustomProps(nextCustom);
    const patch: Partial<NoteFrontmatter> = { _props: serialized };
    if (frontmatter[prop.key] !== undefined) {
      patch[newKey] = frontmatter[prop.key];
    }
    patchFrontmatter(patch);
  };

  const handleStandaloneAddOption = (propKey: string, option: BaseOption) => {
    const baseDef =
      customPageProps.find((p) => p.key === propKey) ||
      standalonePropDefs[propKey];
    if (!baseDef) return;
    const existing = baseDef.options || [];
    if (existing.some((o) => o.value === option.value)) return;
    const updatedDef: BasePropertyDef = {
      ...baseDef,
      options: [...existing, option],
    };
    const nextCustom = customPageProps.some((p) => p.key === propKey)
      ? customPageProps.map((p) => (p.key === propKey ? updatedDef : p))
      : [...customPageProps, updatedDef];
    const serialized = serializePageCustomProps(nextCustom);
    patchFrontmatter({ _props: serialized });
  };

  const handleStandaloneUpdateOptions = (
    propKey: string,
    nextOptions: BaseOption[]
  ) => {
    const baseDef =
      customPageProps.find((p) => p.key === propKey) ||
      standalonePropDefs[propKey];
    if (!baseDef) return;
    const updatedDef: BasePropertyDef = { ...baseDef, options: nextOptions };
    const nextCustom = customPageProps.some((p) => p.key === propKey)
      ? customPageProps.map((p) => (p.key === propKey ? updatedDef : p))
      : [...customPageProps, updatedDef];
    const serialized = serializePageCustomProps(nextCustom);
    patchFrontmatter({ _props: serialized });
  };

  const handleStandaloneRenameOption = (
    propKey: string,
    oldValue: string,
    newValue: string,
    nextOptions: BaseOption[]
  ) => {
    const baseDef =
      customPageProps.find((p) => p.key === propKey) ||
      standalonePropDefs[propKey];
    if (!baseDef) return;
    const updatedDef: BasePropertyDef = { ...baseDef, options: nextOptions };
    const nextCustom = customPageProps.some((p) => p.key === propKey)
      ? customPageProps.map((p) => (p.key === propKey ? updatedDef : p))
      : [...customPageProps, updatedDef];
    const serialized = serializePageCustomProps(nextCustom);
    const selfPatches = computeOptionRenameNotePatches(
      [liveNoteSummary],
      propKey,
      baseDef.type,
      oldValue,
      newValue
    );
    patchFrontmatter({
      _props: serialized,
      ...(selfPatches[0]?.patch || {}),
    });
  };

  const handleCreateStandaloneProperty = (prop: BasePropertyDef) => {
    const nextCustom = [...customPageProps.filter((p) => p.key !== prop.key), prop];
    const serialized = serializePageCustomProps(nextCustom);
    const patch: Partial<NoteFrontmatter> = { _props: serialized };

    if (prop.type === 'status') {
      patch[prop.key] = 'Not started';
    } else if (prop.type === 'checkbox') {
      patch[prop.key] = false;
    } else if (prop.type === 'date') {
      patch[prop.key] = new Date().toISOString().slice(0, 10);
    } else if (prop.type === 'created_time') {
      patch[prop.key] = new Date(note.createdAt).toISOString().slice(0, 10);
    } else if (prop.type === 'created_by') {
      const existingAuthor =
        frontmatter.created_by || currentUserHandle || '';
      if (existingAuthor) patch[prop.key] = String(existingAuthor);
    } else if (prop.type === 'last_edited_by') {
      const existingEditor =
        frontmatter.last_edited_by || currentUserHandle || frontmatter.created_by || '';
      if (existingEditor) patch[prop.key] = String(existingEditor);
    } else if (prop.type === 'id') {
      const prefix = (prop.idPrefix || 'KLM').toUpperCase();
      let hash = 0;
      for (let i = 0; i < note.id.length; i++) hash = (hash * 31 + note.id.charCodeAt(i)) | 0;
      patch[prop.key] = `${prefix}-${(Math.abs(hash) % 900) + 100}`;
    } else if (prop.type === 'tags') {
      setAddingTag(true);
    }

    patchFrontmatter(patch);
  };

  const reorderStandaloneKey = (fromKey: string, toKey: string) => {
    if (fromKey === toKey) return;
    const customKeys = customPageProps.map((p) => p.key);
    if (customKeys.includes(fromKey) && customKeys.includes(toKey)) {
      const nextCustom = reorderBaseProperties(customPageProps, fromKey, toKey);
      const serialized = serializePageCustomProps(nextCustom);
      patchFrontmatter({ _props: serialized });
      return;
    }
    const keys = Object.keys(frontmatter);
    const fromIdx = keys.indexOf(fromKey);
    const toIdx = keys.indexOf(toKey);
    if (fromIdx === -1 || toIdx === -1) return;
    keys.splice(fromIdx, 1);
    keys.splice(toIdx, 0, fromKey);
    const next: NoteFrontmatter = {};
    for (const k of keys) next[k] = frontmatter[k];
    onChange(next);
  };

  const handleAddOption = (propKey: string, option: BaseOption) => {
    if (!ownerBase) return;
    const nextProps = ownerBase.properties.map((p) => {
      if (p.key !== propKey) return p;
      const existing = p.options || [];
      if (existing.some((o) => o.value === option.value)) return p;
      return { ...p, options: [...existing, option] };
    });
    void saveOwnerBase({ ...ownerBase, properties: nextProps });
  };

  const handleUpdateOptions = (propKey: string, nextOptions: BaseOption[]) => {
    if (!ownerBase) return;
    const nextProps = ownerBase.properties.map((p) =>
      p.key === propKey ? { ...p, options: nextOptions } : p
    );
    void saveOwnerBase({ ...ownerBase, properties: nextProps });
  };

  const handleRenameOption = (
    propKey: string,
    oldValue: string,
    newValue: string,
    nextOptions: BaseOption[]
  ) => {
    if (!ownerBase) return;
    const targetProp = ownerBase.properties.find((p) => p.key === propKey);
    void saveOwnerBase(
      renameOptionInBaseConfig(ownerBase, propKey, nextOptions, oldValue, newValue)
    );
    if (!targetProp) return;
    if (isMembersOwner) {
      const memberVirtuals = members.map((m) => memberToVirtualNote(m));
      const patches = computeOptionRenameNotePatches(
        memberVirtuals,
        propKey,
        targetProp.type,
        oldValue,
        newValue
      );
      for (const { noteId, patch } of patches) {
        void onUpdateMemberFrontmatter?.(noteId, patch);
      }
      return;
    }
    const baseNotes = notes.filter((n) => noteMatchesBase(n, ownerBase));
    const patches = computeOptionRenameNotePatches(
      baseNotes,
      propKey,
      targetProp.type,
      oldValue,
      newValue
    );
    for (const { noteId, patch } of patches) {
      if (noteId === note.id) {
        patchFrontmatter(patch);
      } else {
        void onUpdateNoteFrontmatter(noteId, patch);
      }
    }
  };

  const addTag = () => {
    const cleaned = normalizeTagToken(newTag);
    if (!cleaned) {
      setAddingTag(false);
      return;
    }
    if (!tags.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
      patchFrontmatter({ tags: [...tags, cleaned] });
    }
    setNewTag('');
    setAddingTag(false);
  };

  const removeTag = (tagToRemove: string) => {
    const remaining = tags.filter((t) => t !== tagToRemove);
    if (remaining.length === 0) removeKey('tags');
    else patchFrontmatter({ tags: remaining });
  };

  // ---------- MODE 1: PAGE BELONGS TO A BASE (100% Unified with Base Table!) ----------
  if (ownerBase) {
    const isPropEmpty = (prop: BasePropertyDef): boolean => {
      if (
        prop.type === 'created_time' ||
        prop.type === 'last_edited_time' ||
        prop.type === 'id' ||
        prop.type === 'formula' ||
        prop.type === 'rollup' ||
        prop.type === 'button' ||
        prop.type === 'checkbox'
      ) {
        return false;
      }
      if (prop.type === 'tags') {
        return !Array.isArray(frontmatter.tags) || frontmatter.tags.length === 0;
      }
      const val = frontmatter[prop.key];
      if (val === undefined || val === null || val === '') return true;
      if (Array.isArray(val)) return val.length === 0;
      return false;
    };

    const baseProps = hideEmpty
      ? ownerBase.properties.filter((p) => !isPropEmpty(p))
      : ownerBase.properties;
    const activeEditProp = editingPropMenu
      ? ownerBase.properties.find((p) => p.key === editingPropMenu.key) || null
      : null;

    return (
      <div className="mb-6 pb-3 border-b border-[var(--vsc-border)]/70 text-[13px] space-y-0.5">
        {baseProps.map((prop) => {
          const isOver = overKey === prop.key && dragKey && dragKey !== prop.key;
          const isEditingThis = editingPropMenu?.key === prop.key;
          return (
            <div
              key={prop.key}
              draggable
              onDragStart={(e) => {
                setDragKey(prop.key);
                e.dataTransfer.setData('text/plain', prop.key);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                if (!dragKey || dragKey === prop.key) return;
                e.preventDefault();
                setOverKey(prop.key);
              }}
              onDragLeave={() => {
                setOverKey((curr) => (curr === prop.key ? null : curr));
              }}
              onDrop={(e) => {
                e.preventDefault();
                const from = dragKey || e.dataTransfer.getData('text/plain');
                setDragKey(null);
                setOverKey(null);
                if (from && from !== prop.key) {
                  void saveOwnerBase({
                    ...ownerBase,
                    properties: reorderBaseProperties(ownerBase.properties, from, prop.key),
                  });
                }
              }}
              onDragEnd={() => {
                setDragKey(null);
                setOverKey(null);
              }}
              className={`group/row flex items-center min-h-[32px] rounded-md px-1 -mx-1 hover:bg-[var(--kalem-hover)] transition ${
                dragKey === prop.key ? 'opacity-45' : ''
              } ${
                isOver
                  ? 'border-t-2 border-[var(--text-primary)]'
                  : 'border-t-2 border-transparent'
              }`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const anchorEl = e.currentTarget;
                  setEditingPropMenu((curr) =>
                    curr?.key === prop.key ? null : { key: prop.key, anchorEl }
                  );
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setEditingPropMenu({ key: prop.key, anchorEl: e.currentTarget });
                }}
                className={`w-40 shrink-0 flex items-center gap-1.5 px-1.5 py-1 rounded-md text-left cursor-pointer select-none transition outline-none ${
                  isEditingThis
                    ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                }`}
                title={
                  prop.description
                    ? `${prop.description} · ${isEn ? 'Click to edit or delete' : 'Düzenlemek veya silmek için tıkla'}`
                    : isEn
                      ? 'Click to edit or delete property'
                      : 'Özelliği düzenlemek veya silmek için tıkla'
                }
              >
                <GripVertical
                  size={12}
                  className="opacity-0 group-hover/row:opacity-60 shrink-0 -ml-0.5 cursor-grab"
                />
                <PropertyTypeIcon type={prop.type} size={13} />
                <span className="truncate text-[12.5px]">{prop.label}</span>
              </button>

              <div className="flex-1 min-w-0 px-1.5 py-0.5">
                <BasePropertyCell
                  note={liveNoteSummary}
                  prop={prop}
                  allNotes={notes}
                  onUpdate={patchFrontmatter}
                  onAddOption={handleAddOption}
                  onUpdateOptions={handleUpdateOptions}
                  onRenameOption={handleRenameOption}
                  onEditProperty={(p, anchorEl) => {
                    if (anchorEl) setEditingPropMenu({ key: p.key, anchorEl });
                  }}
                  onOpenNote={(id) => onPeekNote(id)}
                />
              </div>
            </div>
          );
        })}

        {/* Kalem-style "+ Add property" panel directly inside the Base page */}
        <div className="pt-1">
          <AddPropertyPopover
            existingKeys={ownerBase.properties.map((p) => p.key)}
            forceOpen={forceShowAddMenu}
            onCloseForceOpen={onCloseForceAddMenu}
            buttonLabel={isEn ? 'Add property' : 'Özellik ekle'}
            onCreateProperty={(newProp) => {
              void saveOwnerBase({
                ...ownerBase,
                properties: [...ownerBase.properties, newProp],
              });
            }}
          />
        </div>

        {/* Interactive Kalem-style Sub-items Section inside Base Record Page */}
        {ownerSubConfig && (
          <div className="mt-2 pt-2.5 border-t border-[var(--vsc-border)]/70">
            {(() => {
              const progress = computeSubItemProgress(ownerSubItems, ownerBase);
              const statusProp = ownerBase.properties.find((p) => p.type === 'status');
              const checkProp = !statusProp
                ? ownerBase.properties.find((p) => p.type === 'checkbox')
                : undefined;

              const handleAddSubFromPage = async (keepAdding = false) => {
                const cleanTitle = subItemTitle.trim() || 'New Page';
                const defaults: NoteFrontmatter = {};
                for (const p of ownerBase.properties) {
                  if (p.type === 'status') {
                    const def = pickDefaultStatusValue(p);
                    if (def) defaults[p.key] = def;
                  } else if (p.type === 'checkbox') {
                    defaults[p.key] = false;
                  }
                }
                if (ownerSubConfig.parentKey) {
                  const pDef = ownerBase.properties.find(
                    (p) => p.key === ownerSubConfig.parentKey
                  );
                  defaults[ownerSubConfig.parentKey] = pDef?.multiRelation
                    ? [note.name]
                    : note.name;
                }
                if (frontmatter._collection !== undefined) {
                  defaults._collection = frontmatter._collection;
                }
                setSubItemTitle('');
                if (!keepAdding) setAddingSubItem(false);
                await onCreateRecord(
                  getBaseSourceFolder(ownerBase),
                  cleanTitle,
                  defaults
                );
              };

              return (
                <>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <button
                      type="button"
                      onClick={() => setSubItemsOpen((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                    >
                      <ChevronRight
                        size={12}
                        className="transition-transform"
                        style={{
                          transform: subItemsOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                        }}
                      />
                      <ListTree size={12} className="text-[var(--text-muted)]" />
                      <span>{isEn ? 'Sub-items' : 'Alt öğeler'}</span>
                      {ownerSubItems.length > 0 && (
                        <span
                          className={`text-[10px] font-mono-code px-1.5 py-0.2 rounded ${
                            progress.hasCompletionProp &&
                            progress.done === progress.total
                              ? 'bg-[var(--pill-green-bg)] text-[var(--pill-green-fg)]'
                              : 'bg-[var(--vsc-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          {progress.hasCompletionProp
                            ? `${progress.done}/${progress.total}`
                            : ownerSubItems.length}
                        </span>
                      )}
                    </button>
                  </div>

                  {subItemsOpen && (
                    <div className="space-y-0.5 pl-3">
                      {ownerSubItems.map((sub) => (
                        <div
                          key={sub.id}
                          className="group/sub flex items-center justify-between gap-2 px-2 py-1 rounded-md hover:bg-[var(--kalem-hover)] transition"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              if (e.metaKey || e.ctrlKey) onOpenNote(sub.id);
                              else onPeekNote(sub.id);
                            }}
                            className="flex items-center gap-1.5 min-w-0 flex-1 text-left text-[12.5px] font-medium text-[var(--text-primary)] hover:text-[var(--accent)] cursor-pointer outline-none"
                          >
                            <AppIcon
                              icon={sub.icon}
                              fallback="file-text"
                              size={12}
                              className="text-[var(--text-muted)]"
                            />
                            <span className="truncate">
                              <InlineLinkedText text={sub.title} iconSize={11} />
                            </span>
                          </button>

                          {(statusProp || checkProp) && (
                            <div
                              className="shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <BasePropertyCell
                                note={sub}
                                prop={(statusProp || checkProp)!}
                                allNotes={notes}
                                onUpdate={(patch) =>
                                  onUpdateNoteFrontmatter(sub.id, patch)
                                }
                              />
                            </div>
                          )}
                        </div>
                      ))}

                      {addingSubItem ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleAddSubFromPage(true);
                          }}
                          className="px-2 py-1"
                        >
                          <InlineLinkInput
                            autoFocus
                            type="text"
                            value={subItemTitle}
                            onChangeValue={setSubItemTitle}
                            onBlur={() => {
                              if (subItemTitle.trim()) {
                                void handleAddSubFromPage(false);
                              } else {
                                setAddingSubItem(false);
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                setAddingSubItem(false);
                                setSubItemTitle('');
                              }
                            }}
                            placeholder={
                              isEn
                                ? 'Sub-item title (Enter to add)...'
                                : 'Alt öğe başlığı (eklemek için Enter)...'
                            }
                            className="w-full max-w-sm px-2 py-1 rounded bg-[var(--vsc-elevated)] border border-[var(--accent)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                          />
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setAddingSubItem(true);
                            setSubItemTitle('');
                          }}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] cursor-pointer outline-none"
                        >
                          <Plus size={11} />
                          <span>{isEn ? 'New sub-item' : 'Yeni alt öğe'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* Property Edit & Delete Popover (Base Page) */}
        {editingPropMenu && activeEditProp && (
          <SharedPropertyEditPopover
            prop={activeEditProp}
            anchorEl={editingPropMenu.anchorEl}
            bases={bases}
            ownerBase={ownerBase}
            isBaseProperty
            onUpdate={(updated) => {
              void saveOwnerBase({
                ...ownerBase,
                properties: ownerBase.properties.map((p) =>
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
                ownerBase.properties.map((p) => p.key)
              );
              const copyDef: BasePropertyDef = {
                ...activeEditProp,
                key: newKey,
                label: newLabel,
              };
              const idx = ownerBase.properties.findIndex((p) => p.key === activeEditProp.key);
              const nextProps = [...ownerBase.properties];
              nextProps.splice(idx + 1, 0, copyDef);
              void saveOwnerBase({ ...ownerBase, properties: nextProps });
            }}
            onDelete={() => {
              const nextProps = ownerBase.properties.filter(
                (p) => p.key !== activeEditProp.key
              );
              void saveOwnerBase({ ...ownerBase, properties: nextProps });
              if (frontmatter[activeEditProp.key] !== undefined) {
                patchFrontmatter({ [activeEditProp.key]: null });
              }
            }}
            onClose={closeEditMenu}
          />
        )}
      </div>
    );
  }

  // ---------- MODE 2: STANDALONE PAGE (Full 22 Kalem Property Types!) ----------
  const isPropVisible = (k: string) => {
    if (k === 'tags') return hasTagsProp || addingTag;
    return frontmatter[k] !== undefined && frontmatter[k] !== null;
  };

  const standalonePropMap = new Map<string, BasePropertyDef>();
  for (const [k, def] of Object.entries(standalonePropDefs)) {
    standalonePropMap.set(k, def);
  }
  for (const def of customPageProps) {
    standalonePropMap.set(def.key, def);
  }

  const orderedVisibleKeys: string[] = [];
  const seen = new Set<string>();
  const pushKey = (k: string) => {
    if (seen.has(k) || !standalonePropMap.has(k)) return;
    seen.add(k);
    orderedVisibleKeys.push(k);
  };

  // Preserve frontmatter order for existing standard properties
  for (const k of Object.keys(frontmatter)) {
    if (k === '_props') continue;
    if (k in standalonePropDefs && isPropVisible(k)) pushKey(k);
  }
  for (const k of STANDALONE_ORDER) {
    if (isPropVisible(k)) pushKey(k);
  }
  // Always show user-added custom page properties (even while empty)
  for (const def of customPageProps) {
    pushKey(def.key);
  }

  // Clean page rule: if no properties and add menu isn't forced open, render nothing
  if (orderedVisibleKeys.length === 0 && !forceShowAddMenu) {
    return null;
  }

  const activeStandaloneEditProp = editingPropMenu
    ? standalonePropMap.get(editingPropMenu.key) || null
    : null;

  return (
    <div className="mb-6 pb-3 border-b border-[var(--vsc-border)]/70 text-[13px] space-y-0.5">
      {orderedVisibleKeys.map((propKey) => {
        const prop = standalonePropMap.get(propKey);
        if (!prop) return null;
        const isOver = overKey === propKey && dragKey && dragKey !== propKey;
        const isEditingThis = editingPropMenu?.key === propKey;

        return (
          <div
            key={propKey}
            draggable
            onDragStart={(e) => {
              setDragKey(propKey);
              e.dataTransfer.setData('text/plain', propKey);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              if (!dragKey || dragKey === propKey) return;
              e.preventDefault();
              setOverKey(propKey);
            }}
            onDragLeave={() => {
              setOverKey((curr) => (curr === propKey ? null : curr));
            }}
            onDrop={(e) => {
              e.preventDefault();
              const from = dragKey || e.dataTransfer.getData('text/plain');
              setDragKey(null);
              setOverKey(null);
              if (from && from !== propKey) {
                reorderStandaloneKey(from, propKey);
              }
            }}
            onDragEnd={() => {
              setDragKey(null);
              setOverKey(null);
            }}
            className={`group/row flex items-center min-h-[32px] rounded-md px-1 -mx-1 hover:bg-[var(--kalem-hover)] transition ${
              dragKey === propKey ? 'opacity-45' : ''
            } ${
              isOver
                ? 'border-t-2 border-[var(--text-primary)]'
                : 'border-t-2 border-transparent'
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const anchorEl = e.currentTarget;
                setEditingPropMenu((curr) =>
                  curr?.key === propKey ? null : { key: propKey, anchorEl }
                );
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setEditingPropMenu({ key: propKey, anchorEl: e.currentTarget });
              }}
              className={`w-40 shrink-0 flex items-center gap-1.5 px-1.5 py-1 rounded-md text-left cursor-pointer select-none transition outline-none ${
                isEditingThis
                  ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
              }`}
              title={
                prop.description
                  ? `${prop.description} · ${isEn ? 'Click to edit or delete' : 'Düzenlemek veya silmek için tıkla'}`
                  : isEn
                    ? 'Click to edit or delete property'
                    : 'Özelliği düzenlemek veya silmek için tıkla'
              }
            >
              <GripVertical
                size={12}
                className="opacity-0 group-hover/row:opacity-60 shrink-0 -ml-0.5 cursor-grab"
              />
              <PropertyTypeIcon type={prop.type} size={13} />
              <span className="truncate text-[12.5px]">{prop.label}</span>
            </button>

            {propKey === 'tags' ? (
              <div className="flex-1 flex items-center flex-wrap gap-1.5 px-1.5 py-1">
                {tags.map((tag) => {
                  const linked = hasInlineLinks(tag);
                  return (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] bg-[var(--pill-gray-bg)] text-[var(--pill-gray-fg)] text-[11.5px] font-medium"
                    >
                      {linked ? (
                        <InlineLinkedText text={tag} iconSize={11} />
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectTag?.(tag)}
                          className="flex items-center gap-0.5 cursor-pointer hover:underline outline-none"
                        >
                          <Hash size={10} className="opacity-70" />
                          {tag}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removeTag(tag)}
                        className="opacity-60 hover:opacity-100 cursor-pointer outline-none"
                      >
                        <X size={10} />
                      </button>
                    </span>
                  );
                })}
                {addingTag ? (
                  <InlineLinkInput
                    autoFocus
                    type="text"
                    appendSpace={false}
                    value={newTag}
                    onChangeValue={setNewTag}
                    onBlur={addTag}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') addTag();
                      if (e.key === 'Escape') {
                        setAddingTag(false);
                        setNewTag('');
                      }
                    }}
                    placeholder={isEn ? 'tag, @, [[...' : 'etiket, @, [[...'}
                    className="w-36 px-1.5 py-0.5 rounded bg-[var(--vsc-elevated)] border border-[var(--accent)] outline-none text-xs text-[var(--text-primary)]"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingTag(true)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
                  >
                    <Plus size={12} />
                  </button>
                )}
              </div>
            ) : (
              <div className="flex-1 min-w-0 px-1.5 py-0.5">
                <BasePropertyCell
                  note={liveNoteSummary}
                  prop={prop}
                  allNotes={notes}
                  onUpdate={patchFrontmatter}
                  onAddOption={handleStandaloneAddOption}
                  onUpdateOptions={handleStandaloneUpdateOptions}
                  onRenameOption={handleStandaloneRenameOption}
                  onEditProperty={(p, anchorEl) => {
                    if (anchorEl) setEditingPropMenu({ key: p.key, anchorEl });
                  }}
                  onOpenNote={(id) => onOpenNote(id)}
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                if (propKey === 'tags') setAddingTag(false);
                removeKey(propKey);
              }}
              className="opacity-0 group-hover/row:opacity-60 hover:!opacity-100 p-1 text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer outline-none"
              title={isEn ? 'Remove property' : 'Özelliği kaldır'}
            >
              <X size={12} />
            </button>
          </div>
        );
      })}

      {/* Standalone Kalem-style "+ Add property" panel */}
      <div className="pt-1">
        <AddPropertyPopover
          existingKeys={[
            ...orderedVisibleKeys,
            ...customPageProps.map((p) => p.key),
          ]}
          forceOpen={forceShowAddMenu}
          onCloseForceOpen={onCloseForceAddMenu}
          buttonLabel={isEn ? 'Add property' : 'Özellik ekle'}
          onCreateProperty={handleCreateStandaloneProperty}
        />
      </div>

      {/* Property Edit & Delete Popover (Standalone Page) */}
      {editingPropMenu && activeStandaloneEditProp && (
        <SharedPropertyEditPopover
          prop={activeStandaloneEditProp}
          anchorEl={editingPropMenu.anchorEl}
          bases={bases}
          isBaseProperty={false}
          onUpdate={handleUpdateStandaloneProperty}
          onRenameOption={(oldVal, newVal, nextOptions) => {
            handleStandaloneRenameOption(
              activeStandaloneEditProp.key,
              oldVal,
              newVal,
              nextOptions
            );
          }}
          onDuplicate={() =>
            handleDuplicateStandaloneProperty(activeStandaloneEditProp, [
              ...orderedVisibleKeys,
              ...customPageProps.map((p) => p.key),
            ])
          }
          onDelete={() => {
            if (activeStandaloneEditProp.key === 'tags') setAddingTag(false);
            removeKey(activeStandaloneEditProp.key);
          }}
          onClose={closeEditMenu}
        />
      )}
    </div>
  );
};

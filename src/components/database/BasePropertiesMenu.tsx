import React, { useCallback, useMemo, useRef, useState } from 'react';
import type {
  BaseConfig,
  BasePropertyDef,
  BasePropertyType,
  BaseViewConfig,
} from '@shared/types';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import {
  computeOptionRenameNotePatches,
  noteMatchesBase,
  renameOptionInBaseConfig,
  reorderTableColumnOrder,
  resolveAllColumnOrderKeys,
} from '@shared/baseEngine';
import { PropertyEditPopover } from './PropertyEditPopover';
import {
  buildNewPropertyDef,
  KALEM_PROPERTY_TYPES,
  slugifyPropertyKey,
} from './AddPropertyPopover';
import { PropertyTypeIcon } from './BasePropertyCell';
import { ViewportPopover } from './BaseDropdownSelect';
import {
  Check,
  Eye,
  EyeOff,
  GripVertical,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';

export function reorderBaseProperties(
  properties: BasePropertyDef[],
  fromKey: string,
  toKey: string
): BasePropertyDef[] {
  if (fromKey === toKey) return properties;
  const fromIdx = properties.findIndex((p) => p.key === fromKey);
  const toIdx = properties.findIndex((p) => p.key === toKey);
  if (fromIdx === -1 || toIdx === -1) return properties;
  const next = [...properties];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export const PROPERTY_TYPE_OPTIONS: { type: BasePropertyType; label: string; enLabel: string }[] = [
  { type: 'text', label: 'Metin (Text)', enLabel: 'Text' },
  { type: 'number', label: 'Sayı (Number)', enLabel: 'Number' },
  { type: 'select', label: 'Seçim (Select)', enLabel: 'Select' },
  { type: 'multi_select', label: 'Çoklu seçim (Multi-select)', enLabel: 'Multi-select' },
  { type: 'status', label: 'Durum (Status)', enLabel: 'Status' },
  { type: 'priority', label: 'Öncelik (Priority)', enLabel: 'Priority' },
  { type: 'date', label: 'Tarih (Date)', enLabel: 'Date' },
  { type: 'person', label: 'Kişi (Person)', enLabel: 'Person' },
  { type: 'files', label: 'Dosya & medya', enLabel: 'Files & media' },
  { type: 'checkbox', label: 'Onay kutusu (Checkbox)', enLabel: 'Checkbox' },
  { type: 'url', label: 'URL', enLabel: 'URL' },
  { type: 'email', label: 'E-posta (Email)', enLabel: 'Email' },
  { type: 'phone', label: 'Telefon (Phone)', enLabel: 'Phone' },
  { type: 'formula', label: 'Formül (Formula)', enLabel: 'Formula' },
  { type: 'relation', label: 'İlişki (Relation)', enLabel: 'Relation' },
  { type: 'rollup', label: 'Özet (Rollup)', enLabel: 'Rollup' },
  { type: 'created_time', label: 'Oluşturulma zamanı', enLabel: 'Created time' },
  { type: 'created_by', label: 'Oluşturan', enLabel: 'Created by' },
  { type: 'last_edited_time', label: 'Son düzenleme zamanı', enLabel: 'Last edited time' },
  { type: 'last_edited_by', label: 'Son düzenleyen', enLabel: 'Last edited by' },
  { type: 'button', label: 'Düğme (Button)', enLabel: 'Button' },
  { type: 'place', label: 'Konum (Place)', enLabel: 'Place' },
  { type: 'id', label: 'ID', enLabel: 'ID' },
  { type: 'tags', label: 'Etiketler (#tags)', enLabel: 'Tags (#tags)' },
];

interface BasePropertiesTriggerProps {
  base: BaseConfig;
  allBases: BaseConfig[];
  view: BaseViewConfig;
  iconOnly?: boolean;
  addOnly?: boolean;
  readOnly?: boolean;
  onUpdateBase: (nextBase: BaseConfig) => void;
  onChangeView: (patch: Partial<BaseViewConfig>) => void;
}

export const BasePropertiesTrigger: React.FC<BasePropertiesTriggerProps> = ({
  base,
  allBases,
  view,
  iconOnly = false,
  addOnly = false,
  readOnly = false,
  onUpdateBase,
  onChangeView,
}) => {
  const { locale } = useI18n();
  const { notes: allNotes, onUpdateNoteFrontmatter } = useWorkspace();
  const isEn = locale === 'en';
  const [panel, setPanel] = useState<null | 'list' | 'add'>(null);
  const [editingProp, setEditingProp] = useState<{
    key: string;
    anchorEl: HTMLElement;
  } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const [newPropLabel, setNewPropLabel] = useState('');
  const [typeQuery, setTypeQuery] = useState('');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);

  const close = useCallback(() => {
    setPanel(null);
    setConfirmDeleteKey(null);
    setTypeQuery('');
    setNewPropLabel('');
  }, []);

  const filteredAddTypes = useMemo(() => {
    const q = typeQuery.trim().toLowerCase();
    if (!q) return KALEM_PROPERTY_TYPES;
    return KALEM_PROPERTY_TYPES.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.enLabel.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q))
    );
  }, [typeQuery]);

  const handleCreateTypedProperty = (type: BasePropertyType) => {
    if (readOnly) return;
    const newProp = buildNewPropertyDef(
      newPropLabel,
      type,
      base.properties.map((p) => p.key),
      isEn
    );
    onUpdateBase({
      ...base,
      properties: [...base.properties, newProp],
    });
    setNewPropLabel('');
    setTypeQuery('');
    setPanel(addOnly ? null : 'list');
  };

  const handleDeleteProperty = (propKey: string) => {
    if (readOnly) return;
    setConfirmDeleteKey(null);
    onUpdateBase({
      ...base,
      properties: base.properties.filter((p) => p.key !== propKey),
    });
  };

  if (addOnly && readOnly) return null;

  return (
    <>
      {addOnly ? (
        <button
          ref={btnRef}
          type="button"
          onClick={() => setPanel((curr) => (curr ? null : 'add'))}
          className="p-1 rounded hover:bg-[var(--kalem-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
          title={isEn ? 'Add New Property (Column)' : 'Yeni Özellik (Sütun) Ekle'}
        >
          <Plus size={13} />
        </button>
      ) : (
        <button
          ref={btnRef}
          type="button"
          onClick={() => setPanel((curr) => (curr ? null : 'list'))}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] cursor-pointer transition outline-none"
          title={
            isEn
              ? 'Manage properties / reorder / add column'
              : 'Özellikleri yönet / sırayı değiştir / sütun ekle'
          }
        >
          <SlidersHorizontal size={iconOnly ? 13 : 12} />
          {!iconOnly && <span>{isEn ? 'Properties' : 'Özellikler'}</span>}
        </button>
      )}

      {panel && (
        <ViewportPopover
          anchorEl={btnRef.current}
          width={panel === 'add' ? 276 : 268}
          align="right"
          zIndex={135}
          onClose={close}
          className="p-2.5"
        >
          {panel === 'list' ? (
            <div className="space-y-2">
              <div className="font-semibold text-[var(--text-primary)] px-0.5">
                {isEn ? 'Properties' : 'Özellikler'} ({base.properties.length})
              </div>
              <div className="max-h-60 overflow-y-auto space-y-0.5">
                {resolveAllColumnOrderKeys(base.properties, view.columnOrder).map((colKey) => {
                  const isTitle = colKey === 'title';
                  const p = isTitle
                    ? null
                    : base.properties.find((prop) => prop.key === colKey) || null;
                  if (!isTitle && !p) return null;
                  const hidden = !isTitle && view.hiddenProperties.includes(colKey);
                  const isOver = overKey === colKey && dragKey && dragKey !== colKey;
                  const isConfirmingDel = confirmDeleteKey === colKey;
                  return (
                    <div
                      key={colKey}
                      draggable={!readOnly}
                      onDragStart={(e) => {
                        if (readOnly) return;
                        setDragKey(colKey);
                        e.dataTransfer.setData('text/plain', colKey);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragOver={(e) => {
                        if (readOnly || !dragKey || dragKey === colKey) return;
                        e.preventDefault();
                        setOverKey(colKey);
                      }}
                      onDragLeave={() => {
                        setOverKey((curr) => (curr === colKey ? null : curr));
                      }}
                      onDrop={(e) => {
                        if (readOnly) return;
                        e.preventDefault();
                        const fromKey = dragKey || e.dataTransfer.getData('text/plain');
                        setDragKey(null);
                        setOverKey(null);
                        if (fromKey && fromKey !== colKey) {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const placeAfter = e.clientY >= rect.top + rect.height / 2;
                          const nextOrder = reorderTableColumnOrder(
                            base.properties,
                            view.columnOrder,
                            fromKey,
                            colKey,
                            placeAfter
                          );
                          onChangeView({ columnOrder: nextOrder });
                        }
                      }}
                      onDragEnd={() => {
                        setDragKey(null);
                        setOverKey(null);
                      }}
                      className={`flex items-center justify-between gap-1.5 px-1.5 py-1 rounded-md hover:bg-[var(--vsc-hover)] transition ${
                        dragKey === colKey ? 'opacity-45' : ''
                      } ${isOver ? 'border-t-2 border-[var(--accent)]' : 'border-t-2 border-transparent'}`}
                    >
                      {!readOnly && (
                        <span
                          className="text-[var(--text-muted)] cursor-grab active:cursor-grabbing shrink-0"
                          title={isEn ? 'Drag to reorder' : 'Sırayı değiştirmek için sürükle'}
                        >
                          <GripVertical size={12} />
                        </span>
                      )}
                      {isTitle ? (
                        <>
                          <div className="min-w-0 flex-1 text-left">
                            <div className="truncate text-[var(--text-primary)] font-medium">
                              {base.titleLabel || (isEn ? 'Note' : 'Not')}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)]">
                              {isEn ? 'title · always visible' : 'başlık · her zaman görünür'}
                            </div>
                          </div>
                          <span className="p-1 text-[var(--text-muted)]/50">
                            <Eye size={13} />
                          </span>
                        </>
                      ) : p ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              if (readOnly) return;
                              e.stopPropagation();
                              setEditingProp({ key: p.key, anchorEl: e.currentTarget });
                              setPanel(null);
                            }}
                            className={`min-w-0 flex-1 text-left outline-none flex items-center gap-1.5 ${
                              readOnly ? 'cursor-default' : 'cursor-pointer'
                            }`}
                            title={readOnly ? p.label : isEn ? 'Edit property' : 'Özelliği düzenle'}
                          >
                            <PropertyTypeIcon type={p.type} size={12} />
                            <span className="truncate text-[var(--text-primary)]">
                              {p.label}
                            </span>
                          </button>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingProp({ key: p.key, anchorEl: e.currentTarget });
                                setPanel(null);
                              }}
                              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                              title={isEn ? 'Edit property' : 'Özelliği düzenle'}
                            >
                              <SlidersHorizontal size={12} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const nextHidden = hidden
                                ? view.hiddenProperties.filter((k) => k !== p.key)
                                : [...view.hiddenProperties, p.key];
                              onChangeView({ hiddenProperties: nextHidden });
                            }}
                            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                            title={hidden ? (isEn ? 'Show' : 'Göster') : isEn ? 'Hide' : 'Gizle'}
                          >
                            {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() =>
                                isConfirmingDel
                                  ? handleDeleteProperty(p.key)
                                  : setConfirmDeleteKey(p.key)
                              }
                              className={`p-1 rounded cursor-pointer outline-none shrink-0 transition ${
                                isConfirmingDel
                                  ? 'bg-[var(--crimson)] text-white'
                                  : 'text-[var(--text-muted)] hover:text-[var(--crimson)]'
                              }`}
                              title={
                                isConfirmingDel
                                  ? isEn
                                    ? 'Click again to permanently delete'
                                    : 'Silmek için tekrar tıkla'
                                  : isEn
                                    ? 'Delete property'
                                    : 'Özelliği sil'
                              }
                            >
                              {isConfirmingDel ? <Check size={12} /> : <Trash2 size={12} />}
                            </button>
                          )}
                        </>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              {!readOnly && view.type === 'gallery' && (
                <div className="pt-2 border-t border-[var(--vsc-border)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[var(--text-muted)]">
                      {isEn ? 'Card Size' : 'Kart Boyutu'}
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-primary)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(view.masonry)}
                        onChange={(e) => onChangeView({ masonry: e.target.checked })}
                        className="accent-[var(--accent)] cursor-pointer"
                      />
                      <span>Masonry</span>
                    </label>
                  </div>
                  <div className="flex items-center rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-0.5">
                    {(
                      [
                        { id: 'small' as const, label: isEn ? 'Small' : 'Küçük' },
                        { id: 'medium' as const, label: isEn ? 'Medium' : 'Orta' },
                        { id: 'large' as const, label: isEn ? 'Large' : 'Büyük' },
                      ] as const
                    ).map((sz) => {
                      const active = (view.cardSize || 'medium') === sz.id;
                      return (
                        <button
                          key={sz.id}
                          type="button"
                          onClick={() => onChangeView({ cardSize: sz.id })}
                          className={`flex-1 py-1 rounded-[4px] text-[11px] cursor-pointer transition ${
                            active
                              ? 'bg-[var(--vsc-elevated)] text-[var(--accent)] font-semibold shadow-xs'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {sz.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {!readOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteKey(null);
                    setPanel('add');
                  }}
                  className="w-full py-1.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] font-medium transition cursor-pointer flex items-center justify-center gap-1 outline-none"
                >
                  <Plus size={13} /> {isEn ? 'Add New Property' : 'Yeni Özellik Ekle'}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--text-primary)]">
                  {isEn ? 'New Property' : 'Yeni Özellik'}
                </span>
                <button
                  type="button"
                  onClick={() => setPanel('list')}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                >
                  <X size={13} />
                </button>
              </div>

              <input
                autoFocus
                type="text"
                value={newPropLabel}
                onChange={(e) => setNewPropLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredAddTypes.length > 0) {
                    e.preventDefault();
                    handleCreateTypedProperty(filteredAddTypes[0].type);
                  }
                }}
                placeholder={isEn ? 'Property name (optional)...' : 'Özellik adı (isteğe bağlı)...'}
                className="w-full px-2.5 py-1.5 rounded-md border border-[var(--accent)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />

              <div className="flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]">
                <Search size={11} className="text-[var(--text-muted)] shrink-0" />
                <input
                  type="text"
                  value={typeQuery}
                  onChange={(e) => setTypeQuery(e.target.value)}
                  placeholder={isEn ? 'Filter type...' : 'Tür ara...'}
                  className="w-full bg-transparent text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                />
              </div>

              <div className="max-h-56 overflow-y-auto space-y-0.5">
                {filteredAddTypes.map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => handleCreateTypedProperty(item.type)}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] text-left transition cursor-pointer outline-none"
                  >
                    <PropertyTypeIcon
                      type={item.type}
                      size={13}
                      className="shrink-0 text-[var(--text-secondary)]"
                    />
                    <span className="truncate">{isEn ? item.enLabel : item.label}</span>
                  </button>
                ))}
                {filteredAddTypes.length === 0 && (
                  <div className="py-3 text-center text-[11px] text-[var(--text-muted)]">
                    {isEn ? 'No matching type' : 'Eşleşen tür yok'}
                  </div>
                )}
              </div>
            </div>
          )}
        </ViewportPopover>
      )}

      {editingProp && (() => {
        const activeProp = base.properties.find((p) => p.key === editingProp.key);
        if (!activeProp) return null;
        return (
          <PropertyEditPopover
            prop={activeProp}
            anchorEl={editingProp.anchorEl}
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
              onUpdateBase(
                renameOptionInBaseConfig(
                  base,
                  activeProp.key,
                  nextOptions,
                  oldVal,
                  newVal
                )
              );
              const baseNotes = allNotes.filter((n) => noteMatchesBase(n, base));
              const patches = computeOptionRenameNotePatches(
                baseNotes,
                activeProp.key,
                activeProp.type,
                oldVal,
                newVal
              );
              for (const { noteId, patch } of patches) {
                void onUpdateNoteFrontmatter(noteId, patch);
              }
            }}
            onDuplicate={() => {
              const newLabel = isEn
                ? `${activeProp.label} copy`
                : `${activeProp.label} kopyası`;
              const newKey = slugifyPropertyKey(
                newLabel,
                base.properties.map((p) => p.key)
              );
              const copyDef: BasePropertyDef = {
                ...activeProp,
                key: newKey,
                label: newLabel,
              };
              const idx = base.properties.findIndex((p) => p.key === activeProp.key);
              const nextProps = [...base.properties];
              nextProps.splice(idx + 1, 0, copyDef);
              onUpdateBase({ ...base, properties: nextProps });
            }}
            onDelete={() => handleDeleteProperty(activeProp.key)}
            onClose={() => setEditingProp(null)}
          />
        );
      })()}
    </>
  );
};

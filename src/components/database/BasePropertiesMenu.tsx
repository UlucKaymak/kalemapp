import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  BaseConfig,
  BaseNumberFormat,
  BasePropertyDef,
  BasePropertyType,
  BaseViewConfig,
} from '@shared/types';
import { useDismissable } from '@/hooks/useDismissable';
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
import { slugifyPropertyKey } from './AddPropertyPopover';
import { Eye, EyeOff, GripVertical, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';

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
  addOnly?: boolean;
  onUpdateBase: (nextBase: BaseConfig) => void;
  onChangeView: (patch: Partial<BaseViewConfig>) => void;
}

export const BasePropertiesTrigger: React.FC<BasePropertiesTriggerProps> = ({
  base,
  allBases,
  view,
  addOnly = false,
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
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const [newPropLabel, setNewPropLabel] = useState('');
  const [newPropType, setNewPropType] = useState<BasePropertyType>('text');
  const [newPropNumberFmt, setNewPropNumberFmt] = useState<BaseNumberFormat>('plain');
  const [newPropRelation, setNewPropRelation] = useState('');
  const [newPropFormula, setNewPropFormula] = useState('');
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);

  const close = useCallback(() => setPanel(null), []);
  useDismissable(panel !== null, close, panelRef);

  const width = panel === 'add' ? 288 : 264;

  useEffect(() => {
    if (!panel || !btnRef.current) return;
    const update = () => {
      if (!btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const left = Math.min(
        Math.max(10, rect.right - width),
        window.innerWidth - width - 10
      );
      const top = Math.min(rect.bottom + 6, window.innerHeight - 320);
      setCoords({ top: Math.max(10, top), left });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [panel, width]);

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
                { value: isEn ? 'Option 1' : 'Seçenek 1', color: 'slate' },
                { value: isEn ? 'Option 2' : 'Seçenek 2', color: 'blue' },
                { value: isEn ? 'Option 3' : 'Seçenek 3', color: 'sage' },
              ],
            }
          : {}),
    };

    onUpdateBase({
      ...base,
      properties: [...base.properties, newProp],
    });
    setNewPropLabel('');
    setNewPropFormula('');
    setPanel(addOnly ? null : 'list');
  };

  const handleDeleteProperty = (propKey: string) => {
    onUpdateBase({
      ...base,
      properties: base.properties.filter((p) => p.key !== propKey),
    });
  };

  return (
    <>
      {addOnly ? (
        <button
          ref={btnRef}
          type="button"
          onClick={() => setPanel((curr) => (curr ? null : 'add'))}
          className="p-1 rounded hover:bg-[var(--notion-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
          title={isEn ? 'Add New Property (Column)' : 'Yeni Özellik (Sütun) Ekle'}
        >
          <Plus size={13} />
        </button>
      ) : (
        <button
          ref={btnRef}
          type="button"
          onClick={() => setPanel((curr) => (curr ? null : 'list'))}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--notion-hover)] cursor-pointer transition outline-none"
          title={
            isEn
              ? 'Manage properties / reorder / add column'
              : 'Özellikleri yönet / sırayı değiştir / sütun ekle'
          }
        >
          <SlidersHorizontal size={12} />
          <span>{isEn ? 'Properties' : 'Özellikler'}</span>
        </button>
      )}

      {panel &&
        coords &&
        createPortal(
          <div
            ref={panelRef}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              top: coords.top,
              left: coords.left,
              width,
              boxShadow: 'var(--shadow-lg)',
            }}
            className="fixed z-[130] rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-2.5 text-xs select-none notion-font-sans"
          >
            {panel === 'list' ? (
              <div className="space-y-2">
                <div className="font-semibold text-[var(--text-primary)] px-0.5">
                  {isEn ? 'Properties' : 'Özellikler'} ({base.properties.length})
                </div>
                <div className="max-h-56 overflow-y-auto space-y-0.5">
                  {resolveAllColumnOrderKeys(base.properties, view.columnOrder).map((colKey) => {
                    const isTitle = colKey === 'title';
                    const p = isTitle
                      ? null
                      : base.properties.find((prop) => prop.key === colKey) || null;
                    if (!isTitle && !p) return null;
                    const hidden = !isTitle && view.hiddenProperties.includes(colKey);
                    const isOver = overKey === colKey && dragKey && dragKey !== colKey;
                    return (
                      <div
                        key={colKey}
                        draggable
                        onDragStart={(e) => {
                          setDragKey(colKey);
                          e.dataTransfer.setData('text/plain', colKey);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragOver={(e) => {
                          if (!dragKey || dragKey === colKey) return;
                          e.preventDefault();
                          setOverKey(colKey);
                        }}
                        onDragLeave={() => {
                          setOverKey((curr) => (curr === colKey ? null : curr));
                        }}
                        onDrop={(e) => {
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
                        <span
                          className="text-[var(--text-muted)] cursor-grab active:cursor-grabbing shrink-0"
                          title={isEn ? 'Drag to reorder' : 'Sırayı değiştirmek için sürükle'}
                        >
                          <GripVertical size={12} />
                        </span>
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
                                e.stopPropagation();
                                setEditingProp({ key: p.key, anchorEl: e.currentTarget });
                                setPanel(null);
                              }}
                              className="min-w-0 flex-1 text-left cursor-pointer outline-none"
                              title={isEn ? 'Edit property' : 'Özelliği düzenle'}
                            >
                              <div className="truncate text-[var(--text-primary)]">
                                {p.label}
                              </div>
                              <div className="text-[10px] text-[var(--text-muted)]">
                                {p.type}
                              </div>
                            </button>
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
                            <button
                              type="button"
                              onClick={() => handleDeleteProperty(p.key)}
                              className="p-1 text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer outline-none"
                              title={isEn ? 'Delete property' : 'Özelliği sil'}
                            >
                              <Trash2 size={12} />
                            </button>
                          </>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setPanel('add')}
                  className="w-full py-1.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] font-medium transition cursor-pointer flex items-center justify-center gap-1 outline-none"
                >
                  <Plus size={13} /> {isEn ? 'Add New Property' : 'Yeni Özellik Ekle'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleAddProperty} className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {isEn ? 'New Base Property' : 'Yeni Base Özelliği'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPanel('list')}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                  >
                    <X size={13} />
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                    {isEn ? 'Property Name' : 'Özellik Adı'}
                  </label>
                  <input
                    autoFocus
                    type="text"
                    value={newPropLabel}
                    onChange={(e) => setNewPropLabel(e.target.value)}
                    placeholder={
                      isEn ? 'e.g. Budget, Platform, Project...' : 'Örn: Bütçe, Platform, Proje...'
                    }
                    className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                    {isEn ? 'Type' : 'Tip'}
                  </label>
                  <select
                    value={newPropType}
                    onChange={(e) => setNewPropType(e.target.value as BasePropertyType)}
                    className="w-full px-2 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none"
                  >
                    {PROPERTY_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.type} value={opt.type}>
                        {isEn ? opt.enLabel : opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {(newPropType === 'number' || newPropType === 'formula') && (
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      {isEn ? 'Number Format' : 'Sayı Biçimi'}
                    </label>
                    <select
                      value={newPropNumberFmt}
                      onChange={(e) =>
                        setNewPropNumberFmt(e.target.value as BaseNumberFormat)
                      }
                      className="w-full px-2 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none"
                    >
                      <option value="plain">{isEn ? 'Plain Number' : 'Sade Sayı'}</option>
                      <option value="currency_try">
                        {isEn ? 'Turkish Lira (₺)' : 'Türk Lirası (₺)'}
                      </option>
                      <option value="currency_usd">
                        {isEn ? 'US Dollar ($)' : 'Dolar ($)'}
                      </option>
                      <option value="percent">{isEn ? 'Percent (%)' : 'Yüzde (%)'}</option>
                    </select>
                  </div>
                )}

                {newPropType === 'relation' && (
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      {isEn ? 'Target Base (Relation)' : 'Hedef Base (İlişki)'}
                    </label>
                    <select
                      value={newPropRelation}
                      onChange={(e) => setNewPropRelation(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none"
                    >
                      <option value="">{isEn ? 'All Vault Notes' : 'Tüm Vault Notları'}</option>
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
                      {isEn ? 'Formula Expression' : 'Formül İfadesi'}
                    </label>
                    <input
                      type="text"
                      value={newPropFormula}
                      onChange={(e) => setNewPropFormula(e.target.value)}
                      placeholder={isEn ? 'e.g. qty * price' : 'Örn: adet * fiyat'}
                      className="w-full px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] font-mono-code text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                )}

                <div className="flex justify-end gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setPanel('list')}
                    className="px-2.5 py-1 rounded-md text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                  >
                    {isEn ? 'Back' : 'Geri'}
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 rounded-md bg-[var(--accent)] text-[var(--accent-fg)] font-medium cursor-pointer outline-none"
                  >
                    {isEn ? 'Create' : 'Oluştur'}
                  </button>
                </div>
              </form>
            )}
          </div>,
          document.body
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

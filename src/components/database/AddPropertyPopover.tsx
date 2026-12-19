import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BasePropertyDef, BasePropertyType } from '@shared/types';
import { useDismissable } from '@/hooks/useDismissable';
import { useI18n } from '@/lib/i18n';
import { PropertyTypeIcon } from './BasePropertyCell';
import { Plus, Search, X } from 'lucide-react';

export interface KalemPropertyTypeMeta {
  type: BasePropertyType;
  label: string;
  enLabel: string;
  keywords: string[];
}

export const KALEM_PROPERTY_TYPES: KalemPropertyTypeMeta[] = [
  { type: 'text', label: 'Metin', enLabel: 'Text', keywords: ['text', 'metin', 'yazi'] },
  { type: 'number', label: 'Sayı', enLabel: 'Number', keywords: ['number', 'sayi', 'rakam'] },
  { type: 'select', label: 'Seçim', enLabel: 'Select', keywords: ['select', 'secim', 'tekli'] },
  { type: 'multi_select', label: 'Çoklu seçim', enLabel: 'Multi-select', keywords: ['multi', 'coklu', 'etiket', 'tag'] },
  { type: 'status', label: 'Durum', enLabel: 'Status', keywords: ['status', 'durum'] },
  { type: 'date', label: 'Tarih', enLabel: 'Date', keywords: ['date', 'tarih', 'takvim'] },
  { type: 'person', label: 'Kişi', enLabel: 'Person', keywords: ['person', 'kisi', 'sorumlu', 'assignee'] },
  { type: 'files', label: 'Dosya & medya', enLabel: 'Files & media', keywords: ['files', 'media', 'dosya', 'medya'] },
  { type: 'checkbox', label: 'Onay kutusu', enLabel: 'Checkbox', keywords: ['checkbox', 'onay', 'tamam'] },
  { type: 'url', label: 'URL', enLabel: 'URL', keywords: ['url', 'link', 'baglanti', 'web'] },
  { type: 'email', label: 'E-posta', enLabel: 'Email', keywords: ['email', 'eposta', 'mail'] },
  { type: 'phone', label: 'Telefon', enLabel: 'Phone', keywords: ['phone', 'telefon', 'tel'] },
  { type: 'formula', label: 'Formül', enLabel: 'Formula', keywords: ['formula', 'formul', 'hesap'] },
  { type: 'relation', label: 'İlişki', enLabel: 'Relation', keywords: ['relation', 'iliski', 'bag'] },
  { type: 'rollup', label: 'Özet (Rollup)', enLabel: 'Rollup', keywords: ['rollup', 'ozet'] },
  { type: 'created_time', label: 'Oluşturulma zamanı', enLabel: 'Created time', keywords: ['created', 'olusturulma', 'zaman'] },
  { type: 'created_by', label: 'Oluşturan', enLabel: 'Created by', keywords: ['created', 'olusturan', 'yazar'] },
  { type: 'last_edited_time', label: 'Son düzenleme zamanı', enLabel: 'Last edited time', keywords: ['edited', 'guncelleme', 'duzenleme'] },
  { type: 'last_edited_by', label: 'Son düzenleyen', enLabel: 'Last edited by', keywords: ['edited', 'duzenleyen'] },
  { type: 'button', label: 'Düğme', enLabel: 'Button', keywords: ['button', 'dugme', 'buton', 'aksiyon'] },
  { type: 'place', label: 'Konum', enLabel: 'Place', keywords: ['place', 'konum', 'yer', 'adres', 'location'] },
  { type: 'id', label: 'ID', enLabel: 'ID', keywords: ['id', 'no', 'numara'] },
  { type: 'tags', label: 'Etiketler', enLabel: 'Tags', keywords: ['tags', 'tag', 'etiket', 'etiketler', '#'] },
];

export function slugifyPropertyKey(label: string, existingKeys: string[]): string {
  const raw = label
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const base = raw || 'ozellik';
  if (!existingKeys.includes(base)) return base;
  let i = 2;
  while (existingKeys.includes(`${base}_${i}`)) i += 1;
  return `${base}_${i}`;
}

export function buildNewPropertyDef(
  rawLabel: string,
  type: BasePropertyType,
  existingKeys: string[],
  isEn = false
): BasePropertyDef {
  const meta = KALEM_PROPERTY_TYPES.find((m) => m.type === type);
  const defaultLabel = isEn
    ? meta?.enLabel || 'Property'
    : meta?.label || 'Özellik';
  const label = rawLabel.trim() || defaultLabel;
  const key =
    type === 'tags' && !rawLabel.trim() && !existingKeys.includes('tags')
      ? 'tags'
      : slugifyPropertyKey(label, existingKeys);

  return {
    key,
    label,
    type,
    ...(type === 'number' || type === 'formula' ? { numberFormat: 'plain' as const } : {}),
    ...(type === 'status'
      ? {
          options: [
            { value: 'Not started', color: 'slate', group: 'not_started' as const },
            { value: 'In progress', color: 'blue', group: 'in_progress' as const },
            { value: 'Finished', color: 'sage', group: 'finished' as const },
          ],
        }
      : type === 'select' || type === 'multi_select' || type === 'priority'
        ? {
            options: [
              { value: isEn ? 'Option 1' : 'Seçenek 1', color: 'slate' },
              { value: isEn ? 'Option 2' : 'Seçenek 2', color: 'blue' },
              { value: isEn ? 'Option 3' : 'Seçenek 3', color: 'sage' },
            ],
          }
        : {}),
    ...(type === 'id' ? { idPrefix: 'KLM' } : {}),
    ...(type === 'button' ? { buttonLabel: label } : {}),
  };
}

interface AddPropertyPopoverProps {
  existingKeys: string[];
  /** Controlled external open trigger (e.g. from Page title hover bar) */
  forceOpen?: boolean;
  onCloseForceOpen?: () => void;
  /** Compact `+` icon-only button (for Table header) vs full `+ Özellik ekle` button */
  iconOnly?: boolean;
  buttonLabel?: string;
  onCreateProperty: (prop: BasePropertyDef) => void;
}

export const AddPropertyPopover: React.FC<AddPropertyPopoverProps> = ({
  existingKeys,
  forceOpen = false,
  onCloseForceOpen,
  iconOnly = false,
  buttonLabel,
  onCreateProperty,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const resolvedButtonLabel = buttonLabel ?? (isEn ? 'Add property' : 'Özellik ekle');
  const [open, setOpen] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [typeQuery, setTypeQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [coords, setCoords] = useState<{ top: number; left: number; maxHeight: number } | null>(
    null
  );

  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const isOpen = open || forceOpen;

  const close = useCallback(() => {
    setOpen(false);
    setNameInput('');
    setSearchOpen(false);
    setTypeQuery('');
    setActiveIndex(0);
    onCloseForceOpen?.();
  }, [onCloseForceOpen]);

  useDismissable(isOpen, close, popRef);

  const filteredTypes = useMemo(() => {
    const q = typeQuery.trim().toLowerCase();
    if (!q) return KALEM_PROPERTY_TYPES;
    return KALEM_PROPERTY_TYPES.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.enLabel.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q))
    );
  }, [typeQuery]);

  const clampedIndex = Math.min(activeIndex, Math.max(0, filteredTypes.length - 1));
  const highlightedType: BasePropertyType =
    filteredTypes[clampedIndex]?.type || 'text';

  // Position portal directly below the "+ Özellik ekle" trigger
  useEffect(() => {
    if (!isOpen || !btnRef.current) return;
    const width = 308;
    const update = () => {
      if (!btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - 14;
      const spaceAbove = rect.top - 14;
      const left = iconOnly
        ? Math.min(Math.max(10, rect.right - width), window.innerWidth - width - 10)
        : Math.min(Math.max(10, rect.left), window.innerWidth - width - 10);

      if (spaceBelow >= 280 || spaceBelow >= spaceAbove) {
        setCoords({
          top: rect.bottom + 6,
          left,
          maxHeight: Math.min(580, Math.max(220, spaceBelow)),
        });
      } else {
        const panelH = Math.min(580, Math.max(220, spaceAbove));
        setCoords({
          top: Math.max(10, rect.top - panelH - 6),
          left,
          maxHeight: panelH,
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
  }, [isOpen, iconOnly]);

  // Focus Property Name input when opened
  useEffect(() => {
    if (!isOpen) return;
    const t = window.setTimeout(() => {
      nameInputRef.current?.focus();
    }, 15);
    return () => window.clearTimeout(t);
  }, [isOpen]);

  const commitType = (type: BasePropertyType) => {
    const def = buildNewPropertyDef(nameInput, type, existingKeys, isEn);
    onCreateProperty(def);
    close();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % Math.max(1, filteredTypes.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(
        (i) => (i - 1 + Math.max(1, filteredTypes.length)) % Math.max(1, filteredTypes.length)
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredTypes[clampedIndex]) {
        commitType(filteredTypes[clampedIndex].type);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };

  return (
    <>
      {iconOnly ? (
        <button
          ref={btnRef}
          type="button"
          onClick={() => (isOpen ? close() : setOpen(true))}
          className="p-1 rounded hover:bg-[var(--kalem-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
          title={isEn ? 'Add New Property (Column)' : 'Yeni Özellik (Sütun) Ekle'}
        >
          <Plus size={13} />
        </button>
      ) : (
        <button
          ref={btnRef}
          type="button"
          onClick={() => (isOpen ? close() : setOpen(true))}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[12.5px] transition cursor-pointer outline-none ${
            isOpen
              ? 'bg-[var(--kalem-hover)] text-[var(--text-primary)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)]'
          }`}
        >
          <Plus size={14} className="opacity-80" />
          <span>{resolvedButtonLabel}</span>
        </button>
      )}

      {isOpen &&
        coords &&
        createPortal(
          <div
            ref={popRef}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            style={{
              top: coords.top,
              left: coords.left,
              width: 308,
              maxHeight: coords.maxHeight,
              boxShadow: 'var(--shadow-lg)',
            }}
            className="fixed z-[150] flex flex-col rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-[13px] select-none overflow-hidden"
          >
            {/* Top Row: [Icon Box] [Property name input] */}
            <div className="p-2.5 pb-1.5 flex items-center gap-2 shrink-0">
              <div
                className="w-8 h-8 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-bg)]/45 flex items-center justify-center shrink-0 text-[var(--text-primary)]"
                title={isEn ? filteredTypes[clampedIndex]?.enLabel : filteredTypes[clampedIndex]?.label}
              >
                <PropertyTypeIcon type={highlightedType} size={15} className="opacity-90" />
              </div>
              <input
                ref={nameInputRef}
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder={isEn ? 'Property name' : 'Özellik adı'}
                className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-[var(--accent)] bg-[var(--vsc-bg)]/45 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none ring-1 ring-[var(--accent)]/35"
              />
            </div>

            {/* Subheader: Type + Search icon */}
            <div className="px-3 py-1.5 flex items-center gap-1.5 shrink-0">
              {searchOpen ? (
                <div className="flex-1 flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-bg)]/45">
                  <Search size={12} className="text-[var(--text-muted)] shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={typeQuery}
                    onChange={(e) => {
                      setTypeQuery(e.target.value);
                      setActiveIndex(0);
                    }}
                    placeholder={isEn ? 'Search type...' : 'Tür ara...'}
                    className="flex-1 min-w-0 bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setTypeQuery('');
                      setSearchOpen(false);
                      nameInputRef.current?.focus();
                    }}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
                    title={isEn ? 'Close search' : 'Aramayı kapat'}
                  >
                    <X size={11} />
                  </button>
                </div>
              ) : (
                <>
                  <span className="text-[11.5px] font-medium text-[var(--text-muted)]">
                    {isEn ? 'Type' : 'Tür'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchOpen(true);
                      window.setTimeout(() => searchInputRef.current?.focus(), 10);
                    }}
                    className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none transition"
                    title={isEn ? 'Search property type' : 'Özellik türü ara'}
                  >
                    <Search size={12} />
                  </button>
                </>
              )}
            </div>

            {/* Scrollable Kalem Property Types List */}
            <div className="flex-1 overflow-y-auto px-1.5 pb-1.5 space-y-0.5">
              {filteredTypes.length === 0 ? (
                <div className="px-2.5 py-4 text-center text-xs text-[var(--text-muted)]">
                  {isEn ? 'No matching type found.' : 'Eşleşen tür bulunamadı.'}
                </div>
              ) : (
                filteredTypes.map((item, idx) => {
                  const isActive = idx === clampedIndex;
                  return (
                    <button
                      key={item.type}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => commitType(item.type)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-[13px] transition cursor-pointer outline-none ${
                        isActive
                          ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                          : 'text-[var(--text-primary)]/90 hover:bg-[var(--vsc-hover)]'
                      }`}
                    >
                      <PropertyTypeIcon
                        type={item.type}
                        size={15}
                        className="shrink-0 text-[var(--text-secondary)]"
                      />
                      <span className="truncate">{isEn ? item.enLabel : item.label}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

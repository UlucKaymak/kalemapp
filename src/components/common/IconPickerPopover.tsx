import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppIcon,
  extractFirstGrapheme,
  formatMaterialIconValue,
  isImageIconPath,
  parseMaterialIconValue,
} from './AppIcon';
import {
  MATERIAL_ICON_CATEGORIES,
  UNIQUE_MATERIAL_ICONS,
  type MaterialIconDef,
} from './materialIconsCatalog';
import {
  NOTION_COLORS,
  type NotionColorId,
} from '@/components/editor/extensions/ColorSystem';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import {
  extractClipboardFiles,
  isImageFile,
  readImageFromClipboard,
  uploadImageFileToAsset,
} from '@/lib/clipboardImage';
import {
  ClipboardPaste,
  Link2,
  RotateCcw,
  Search,
  Smile,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';

const ICON_CATEGORY_LABELS_EN: Record<MaterialIconDef['category'], string> = {
  general: 'General & Notes',
  project: 'Projects & Databases',
  tech: 'Software & Tech',
  team: 'Team & Communication',
  design: 'Design & Media',
  business: 'Business & Finance',
  life: 'Nature & Life',
  status: 'Status & Symbols',
};

export type IconPickerTab = 'icons' | 'emoji' | 'upload';

interface IconPickerPopoverProps {
  currentIcon?: string | null;
  onSelect: (iconValue: string) => void;
  onClear?: () => void;
  clearLabel?: string;
  initialTab?: IconPickerTab;
  width?: number;
}

export const IconPickerPopover: React.FC<IconPickerPopoverProps> = ({
  currentIcon,
  onSelect,
  onClear,
  clearLabel,
  initialTab = 'icons',
  width = 336,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const resolvedClearLabel = clearLabel ?? (isEn ? 'Remove' : 'Kaldır');
  const { pickAssetFile, saveAsset, showEmojiPanel } = useWorkspace();

  const parsedCurrent = useMemo(
    () => parseMaterialIconValue(currentIcon),
    [currentIcon]
  );

  const [tab, setTab] = useState<IconPickerTab>(initialTab);
  const [query, setQuery] = useState('');
  const [selectedColor, setSelectedColor] = useState<NotionColorId>(
    parsedCurrent?.colorId || 'default'
  );
  const [urlInput, setUrlInput] = useState(
    currentIcon && /^https?:\/\//i.test(currentIcon) ? currentIcon : ''
  );
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pasteHint, setPasteHint] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const emojiInputRef = useRef<HTMLInputElement | null>(null);

  // Focus search input when Icons tab is active
  useEffect(() => {
    if (tab === 'icons') {
      const id = window.setTimeout(() => searchInputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
  }, [tab]);

  // Auto-focus & open native OS Emoji Panel when user opens the Emoji tab
  useEffect(() => {
    if (tab !== 'emoji') return;
    const id = window.setTimeout(() => {
      emojiInputRef.current?.focus();
      window.requestAnimationFrame(() => {
        void showEmojiPanel();
      });
    }, 25);
    return () => window.clearTimeout(id);
  }, [tab, showEmojiPanel]);

  const normalizedQuery = query
    .trim()
    .toLowerCase()
    .replace(/[ıİ]/g, 'i')
    .replace(/[ğĞ]/g, 'g')
    .replace(/[üÜ]/g, 'u')
    .replace(/[şŞ]/g, 's')
    .replace(/[öÖ]/g, 'o')
    .replace(/[çÇ]/g, 'c');

  const filteredIcons = useMemo(() => {
    if (!normalizedQuery) return UNIQUE_MATERIAL_ICONS;
    const terms = normalizedQuery.split(/\s+/).filter(Boolean);
    return UNIQUE_MATERIAL_ICONS.filter((item) => {
      const hay = `${item.name.replace(/_/g, ' ')} ${item.name} ${item.keywords}`;
      return terms.every((term) => hay.includes(term));
    });
  }, [normalizedQuery]);

  const groupedByCategory = useMemo(() => {
    if (normalizedQuery) return null;
    const map = new Map<MaterialIconDef['category'], MaterialIconDef[]>();
    for (const cat of MATERIAL_ICON_CATEGORIES) {
      map.set(cat.id, []);
    }
    for (const item of UNIQUE_MATERIAL_ICONS) {
      map.get(item.category)?.push(item);
    }
    return MATERIAL_ICON_CATEGORIES.map((cat) => ({
      ...cat,
      items: map.get(cat.id) || [],
    })).filter((g) => g.items.length > 0);
  }, [normalizedQuery]);

  // Allow direct custom Material Symbol name if user typed a snake_case symbol
  const directSymbolCandidate = useMemo(() => {
    const clean = query.trim().toLowerCase().replace(/\s+/g, '_');
    if (!clean || !/^[a-z][a-z0-9_]{1,40}$/.test(clean)) return null;
    if (filteredIcons.some((i) => i.name === clean)) return null;
    return clean;
  }, [query, filteredIcons]);

  const handlePickMaterialIcon = (symbolName: string) => {
    onSelect(formatMaterialIconValue(symbolName, selectedColor));
  };

  const handleUploadFile = useCallback(
    async (file: File) => {
      if (!isImageFile(file)) return;
      setUploading(true);
      setPasteHint(null);
      try {
        const saved = await uploadImageFileToAsset(file, saveAsset, 'icon');
        onSelect(saved.relativePath);
      } finally {
        setUploading(false);
      }
    },
    [saveAsset, onSelect]
  );

  const handlePasteFromClipboardButton = async () => {
    setPasteHint(null);
    const file = await readImageFromClipboard('icon');
    if (!file) {
      setPasteHint(
        isEn
          ? 'No image found in clipboard. Copy an image first.'
          : 'Panoda görsel bulunamadı. Önce bir görsel kopyala.'
      );
      return;
    }
    await handleUploadFile(file);
  };

  // Support Cmd/Ctrl+V image paste while IconPickerPopover is open
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const images = extractClipboardFiles(e.clipboardData, { imagesOnly: true });
      if (images.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      void handleUploadFile(images[0]);
    };
    window.addEventListener('paste', onPaste, true);
    return () => window.removeEventListener('paste', onPaste, true);
  }, [handleUploadFile]);

  const activeColorVar = useMemo(() => {
    if (selectedColor === 'default') return undefined;
    return NOTION_COLORS.find((c) => c.id === selectedColor)?.textVar;
  }, [selectedColor]);

  return (
    <div
      style={{ width, boxShadow: 'var(--shadow-lg)' }}
      className="rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] overflow-hidden text-xs select-none"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Top Tabs + Clear Action */}
      <div className="flex items-center justify-between px-2 pt-1.5 border-b border-[var(--vsc-border)]">
        <div className="flex items-center gap-0.5">
          {(
            [
              { id: 'icons', label: isEn ? 'Icons' : 'İkonlar', Icon: Sparkles },
              { id: 'emoji', label: 'Emoji', Icon: Smile },
              { id: 'upload', label: isEn ? 'Upload' : 'Yükle', Icon: Upload },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            const TabIcon = item.Icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] font-medium border-b-2 -mb-px transition cursor-pointer outline-none ${
                  active
                    ? 'border-[var(--accent)] text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                <TabIcon size={12} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {onClear && currentIcon && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 px-1.5 py-1 mb-1 rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--crimson)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
            title={resolvedClearLabel}
          >
            <RotateCcw size={10} />
            <span>{resolvedClearLabel}</span>
          </button>
        )}
      </div>

      {/* TAB 1: Material Symbols Rounded + Search + Color Tint */}
      {tab === 'icons' && (
        <div className="p-2.5 space-y-2">
          {/* Search Bar */}
          <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg border border-[var(--vsc-border-strong)] focus-within:border-[var(--accent)] bg-[var(--vsc-bg)]/50">
            <Search size={12} className="text-[var(--text-muted)] shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (filteredIcons[0]) {
                    handlePickMaterialIcon(filteredIcons[0].name);
                  } else if (directSymbolCandidate) {
                    handlePickMaterialIcon(directSymbolCandidate);
                  }
                }
              }}
              placeholder={
                isEn
                  ? 'Search Material icons (rocket, code, calendar...)'
                  : 'Material ikon ara (roket, kod, takvim...)'
              }
              className="flex-1 min-w-0 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none"
              >
                <X size={11} />
              </button>
            )}
          </div>

          {/* Optional Color Tint Row */}
          <div className="flex items-center justify-between gap-1 px-0.5">
            <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              {isEn ? 'Color' : 'Renk'}
            </span>
            <div className="flex items-center gap-1">
              {NOTION_COLORS.map((c) => {
                const active = selectedColor === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedColor(c.id);
                      if (parsedCurrent?.symbol) {
                        onSelect(formatMaterialIconValue(parsedCurrent.symbol, c.id));
                      }
                    }}
                    title={isEn ? c.labelEn : c.labelTr}
                    className={`w-4 h-4 rounded-full flex items-center justify-center transition cursor-pointer outline-none ${
                      active
                        ? 'ring-2 ring-offset-1 ring-offset-[var(--vsc-elevated)] ring-[var(--accent)] scale-110'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{
                      backgroundColor:
                        c.id === 'default' ? 'var(--text-secondary)' : c.textVar,
                    }}
                  />
                );
              })}
            </div>
          </div>

          {/* Icons Grid */}
          <div className="max-h-64 overflow-y-auto pr-0.5 space-y-2.5">
            {groupedByCategory ? (
              groupedByCategory.map((group) => (
                <div key={group.id}>
                  <div className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {isEn ? ICON_CATEGORY_LABELS_EN[group.id] || group.label : group.label}
                  </div>
                  <div className="grid grid-cols-8 gap-0.5">
                    {group.items.map((item) => {
                      const isSelected = parsedCurrent?.symbol === item.name;
                      return (
                        <button
                          key={item.name}
                          type="button"
                          onClick={() => handlePickMaterialIcon(item.name)}
                          title={item.name.replace(/_/g, ' ')}
                          className={`w-9 h-9 rounded-lg flex items-center justify-center transition cursor-pointer outline-none ${
                            isSelected
                              ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent)] text-[var(--accent)]'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                          }`}
                          style={{
                            color: activeColorVar,
                          }}
                        >
                          <span
                            className="material-symbols-rounded terracota-ms-icon"
                            style={{ fontSize: 19 }}
                          >
                            {item.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            ) : filteredIcons.length > 0 ? (
              <div className="grid grid-cols-8 gap-0.5">
                {filteredIcons.map((item) => {
                  const isSelected = parsedCurrent?.symbol === item.name;
                  return (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => handlePickMaterialIcon(item.name)}
                      title={item.name.replace(/_/g, ' ')}
                      className={`w-9 h-9 rounded-lg flex items-center justify-center transition cursor-pointer outline-none ${
                        isSelected
                          ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent)] text-[var(--accent)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                      }`}
                      style={{ color: activeColorVar }}
                    >
                      <span
                        className="material-symbols-rounded terracota-ms-icon"
                        style={{ fontSize: 19 }}
                      >
                        {item.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="py-5 text-center space-y-2">
                <div className="text-xs text-[var(--text-muted)]">
                  {isEn ? 'No matching icons found.' : 'Eşleşen ikon bulunamadı.'}
                </div>
                {directSymbolCandidate && (
                  <button
                    type="button"
                    onClick={() => handlePickMaterialIcon(directSymbolCandidate)}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--vsc-border-strong)] hover:border-[var(--accent)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)] cursor-pointer transition"
                  >
                    <span
                      className="material-symbols-rounded terracota-ms-icon"
                      style={{ fontSize: 18, color: activeColorVar }}
                    >
                      {directSymbolCandidate}
                    </span>
                    <span className="font-mono-code text-[11px]">
                      {directSymbolCandidate}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Native OS Emoji Picker */}
      {tab === 'emoji' && (
        <div className="p-3 space-y-2.5">
          <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-[var(--accent)] bg-[var(--vsc-bg)]/50">
            <Smile size={14} className="text-[var(--accent)] shrink-0" />
            <input
              ref={emojiInputRef}
              type="text"
              value=""
              onChange={(e) => {
                const picked = extractFirstGrapheme(e.target.value);
                if (picked) {
                  onSelect(picked);
                }
              }}
              placeholder={
                isEn
                  ? 'Pick emoji from system panel (⌃⌘Space)...'
                  : 'Sistem panelinden emoji seç (⌃⌘Space)...'
              }
              className="flex-1 min-w-0 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              emojiInputRef.current?.focus();
              window.requestAnimationFrame(() => void showEmojiPanel());
            }}
            className="w-full py-2 rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent)] hover:text-[var(--accent-fg)] font-medium text-xs inline-flex items-center justify-center gap-1.5 transition cursor-pointer outline-none"
          >
            <Smile size={13} />
            <span>
              {isEn ? 'Open System Emoji Panel' : 'Sistem Emoji Panelini Aç'}
            </span>
          </button>

          <p className="text-[11px] leading-relaxed text-[var(--text-muted)] text-center px-1">
            {isEn ? (
              <>
                Pick any emoji from the native macOS (
                <span className="font-mono-code">⌃⌘Space</span>) or Windows (
                <span className="font-mono-code">Win+.</span>) emoji panel to apply it
                immediately.
              </>
            ) : (
              <>
                macOS (<span className="font-mono-code">⌃⌘Space</span>) veya Windows (
                <span className="font-mono-code">Win+.</span>) yerel emoji panelinden herhangi
                bir emoji seçtiğinde anında uygulanır.
              </>
            )}
          </p>
        </div>
      )}

      {/* TAB 3: Upload Image File or Image URL */}
      {tab === 'upload' && (
        <div className="p-3 space-y-3">
          {isImageIconPath(currentIcon) && (
            <div className="flex items-center gap-2.5 p-2 rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]">
              <AppIcon icon={currentIcon} size={28} />
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium text-[var(--text-primary)]">
                  {isEn ? 'Active Custom Image' : 'Aktif Özel Görsel'}
                </div>
                <div className="text-[10px] font-mono-code text-[var(--text-muted)] truncate">
                  {currentIcon}
                </div>
              </div>
            </div>
          )}

          {/* Click or Drag-and-Drop Upload Area */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleUploadFile(file);
            }}
            onClick={async () => {
              const picked = await pickAssetFile({ kind: 'image' });
              if (picked) {
                onSelect(picked.relativePath);
              }
            }}
            className={`rounded-lg border border-dashed p-4 text-center space-y-1.5 cursor-pointer transition ${
              dragOver
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                : 'border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)]/60 hover:border-[var(--accent)] hover:bg-[var(--vsc-hover)]'
            }`}
          >
            <div className="w-8 h-8 rounded-lg bg-[var(--vsc-elevated)] border border-[var(--vsc-border)] mx-auto flex items-center justify-center text-[var(--text-secondary)]">
              <Upload size={14} />
            </div>
            <div className="text-xs font-medium text-[var(--text-primary)]">
              {uploading
                ? isEn
                  ? 'Uploading...'
                  : 'Yükleniyor...'
                : isEn
                  ? 'Choose, Drag & Drop, or Paste (⌘V)'
                  : 'Seç, Sürükle-Bırak veya Yapıştır (⌘V)'}
            </div>
            <div className="text-[10.5px] text-[var(--text-muted)]">
              {isEn
                ? 'PNG, JPG, SVG, WebP · Saved to Vault _assets folder'
                : 'PNG, JPG, SVG, WebP · Vault _assets klasörüne kaydedilir'}
            </div>
          </div>

          <button
            type="button"
            disabled={uploading}
            onClick={() => void handlePasteFromClipboardButton()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition disabled:opacity-50"
          >
            <ClipboardPaste size={12.5} className="text-[var(--accent)]" />
            <span>
              {isEn ? 'Paste Image from Clipboard (⌘V)' : 'Panodan Görsel Yapıştır (⌘V)'}
            </span>
          </button>
          {pasteHint && (
            <div className="text-[11px] text-[var(--text-muted)] text-center">
              {pasteHint}
            </div>
          )}

          {/* Direct Image URL */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = urlInput.trim();
              if (!trimmed) return;
              const normalized = /^https?:\/\//i.test(trimmed)
                ? trimmed
                : `https://${trimmed}`;
              onSelect(normalized);
            }}
            className="flex items-center gap-1.5"
          >
            <div className="flex-1 flex items-center gap-1.5 px-2 py-1.5 rounded-lg border border-[var(--vsc-border-strong)] focus-within:border-[var(--accent)] bg-[var(--vsc-bg)]/50">
              <Link2 size={12} className="text-[var(--text-muted)] shrink-0" />
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder={
                  isEn
                    ? 'Paste image URL (https://...)'
                    : 'Görsel URL yapıştır (https://...)'
                }
                className="flex-1 min-w-0 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!urlInput.trim()}
              className="px-2.5 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium disabled:opacity-40 cursor-pointer transition outline-none"
            >
              {isEn ? 'Apply' : 'Uygula'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

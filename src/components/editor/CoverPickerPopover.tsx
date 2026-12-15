import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MET_COVER_CATEGORIES,
  MET_MUSEUM_TOP_100,
  resolveHdCoverUrl,
  type MetCoverCategory,
  type MetMuseumCover,
} from './metMuseumCovers';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import {
  extractClipboardFiles,
  isImageFile,
  readImageFromClipboard,
  uploadImageFileToAsset,
} from '@/lib/clipboardImage';
import {
  Check,
  ClipboardPaste,
  Landmark,
  Link2,
  Palette,
  RotateCcw,
  Search,
  Shuffle,
  Upload,
  X,
} from 'lucide-react';

export const COVER_GRADIENT_PRESETS = [
  { id: 'terracotta', label: 'Kömür', labelEn: 'Charcoal' },
  { id: 'kiln', label: 'Kömür', labelEn: 'Charcoal' },
  { id: 'sage', label: 'Grafit', labelEn: 'Graphite' },
  { id: 'desert', label: 'Gümüş', labelEn: 'Silver' },
  { id: 'mediterranean', label: 'Bazalt', labelEn: 'Basalt' },
];

type CoverTab = 'met' | 'gradients' | 'upload';

interface CoverPickerPopoverProps {
  currentCover?: string | null;
  onSelect: (coverValue: string) => void;
  onClear?: () => void;
}

export const CoverPickerPopover: React.FC<CoverPickerPopoverProps> = ({
  currentCover,
  onSelect,
  onClear,
}) => {
  const { pickAssetFile, saveAsset } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [tab, setTab] = useState<CoverTab>('met');
  const [category, setCategory] = useState<MetCoverCategory>('all');
  const [query, setQuery] = useState('');
  const [urlInput, setUrlInput] = useState(
    currentCover && /^https?:\/\//i.test(currentCover) ? currentCover : ''
  );
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pasteHint, setPasteHint] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);

  const filteredArtworks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MET_MUSEUM_TOP_100.filter((art) => {
      if (category !== 'all' && art.category !== category) return false;
      if (!q) return true;
      return (
        art.title.toLowerCase().includes(q) ||
        art.artist.toLowerCase().includes(q) ||
        art.date.toLowerCase().includes(q) ||
        (art.dateEn ? art.dateEn.toLowerCase().includes(q) : false)
      );
    });
  }, [category, query]);

  const pickRandomMet = () => {
    const pool = filteredArtworks.length > 0 ? filteredArtworks : MET_MUSEUM_TOP_100;
    const candidates = pool.filter((a) => a.imageUrl !== currentCover);
    const list = candidates.length > 0 ? candidates : pool;
    const chosen = list[Math.floor(Math.random() * list.length)];
    if (chosen) onSelect(chosen.imageUrl);
  };

  const handleUploadFile = useCallback(
    async (file: File) => {
      if (!isImageFile(file)) return;
      setUploading(true);
      setPasteHint(null);
      try {
        const saved = await uploadImageFileToAsset(file, saveAsset, 'cover');
        onSelect(saved.relativePath);
      } finally {
        setUploading(false);
      }
    },
    [saveAsset, onSelect]
  );

  const handlePasteFromClipboardButton = async () => {
    setPasteHint(null);
    const file = await readImageFromClipboard('cover');
    if (!file) {
      setPasteHint(
        isEn
          ? 'No image found in clipboard. Copy an image or screenshot first.'
          : 'Panoda görsel bulunamadı. Önce bir görsel veya ekran görüntüsü kopyala.'
      );
      return;
    }
    await handleUploadFile(file);
  };

  // Support Cmd/Ctrl+V image paste while CoverPickerPopover is open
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

  return (
    <div
      style={{ width: 488, maxWidth: 'calc(100vw - 24px)', boxShadow: 'var(--shadow-lg)' }}
      className="rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] overflow-hidden text-xs select-none"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Top Tabs + Remove */}
      <div className="flex items-center justify-between gap-2 px-3 pt-1.5 border-b border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50">
        <div className="flex items-center gap-1 min-w-0">
          {(
            [
              { id: 'met', label: 'The Met', Icon: Landmark },
              { id: 'gradients', label: isEn ? 'Gradients' : 'Gradyan', Icon: Palette },
              { id: 'upload', label: isEn ? 'Upload / URL' : 'Yükle / URL', Icon: Upload },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            const TabIcon = item.Icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-2 text-[11.5px] font-medium whitespace-nowrap shrink-0 border-b-2 -mb-px transition cursor-pointer outline-none ${
                  active
                    ? 'border-[var(--accent)] text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                <TabIcon size={12.5} className={active ? 'text-[var(--accent)]' : ''} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {onClear && currentCover && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 px-2 py-1 mb-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 text-[var(--text-muted)] hover:text-[var(--crimson)] hover:bg-[var(--crimson-soft)] transition cursor-pointer outline-none"
            title={isEn ? 'Remove cover' : 'Kapağı kaldır'}
          >
            <RotateCcw size={10.5} />
            <span>{isEn ? 'Remove' : 'Kaldır'}</span>
          </button>
        )}
      </div>

      {/* TAB 1: The Metropolitan Museum of Art — Top 100 Masterpieces */}
      {tab === 'met' && (
        <div className="flex flex-col">
          {/* Search + Random + Category Filters */}
          <div className="px-3 pt-3 pb-2 space-y-2 border-b border-[var(--vsc-border)]/70">
            <div className="flex items-center gap-1.5">
              <div className="flex-1 flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus-within:border-[var(--accent)] bg-[var(--vsc-bg)]/60 transition-colors">
                <Search size={12.5} className="text-[var(--text-muted)] shrink-0" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Search artwork, artist, or year...'
                      : 'Eser, sanatçı veya yıl ara...'
                  }
                  className="flex-1 min-w-0 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none transition"
                  >
                    <X size={11.5} />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={pickRandomMet}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:border-[var(--accent)] hover:text-[var(--accent)] text-[11px] font-medium whitespace-nowrap shrink-0 text-[var(--text-secondary)] transition cursor-pointer outline-none"
                title={isEn ? 'Pick a random artwork' : 'Rastgele eser seç'}
              >
                <Shuffle size={11.5} />
                <span>{isEn ? 'Random' : 'Rastgele'}</span>
              </button>
            </div>

            {/* Category Filter Pills */}
            <div className="flex items-center flex-wrap gap-1">
              {MET_COVER_CATEGORIES.map((cat) => {
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition cursor-pointer outline-none ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                    }`}
                  >
                    {isEn ? cat.labelEn : cat.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3-Column Museum Gallery Grid */}
          <div className="max-h-[296px] overflow-y-auto px-3 py-2.5">
            {filteredArtworks.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                {isEn ? 'No matching artworks found.' : 'Eşleşen eser bulunamadı.'}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {filteredArtworks.map((art: MetMuseumCover) => {
                  const isActive =
                    currentCover === art.imageUrl ||
                    (Boolean(currentCover) &&
                      resolveHdCoverUrl(currentCover!) === art.imageUrl);
                  const displayDate = isEn ? art.dateEn || art.date : art.date;
                  return (
                    <button
                      key={art.id}
                      type="button"
                      onClick={() => onSelect(art.imageUrl)}
                      title={`${art.title} — ${art.artist}${displayDate ? ` (${displayDate})` : ''}`}
                      className={`group relative flex flex-col rounded-md overflow-hidden border bg-[var(--vsc-sidebar-bg)] text-left cursor-pointer transition outline-none ${
                        isActive
                          ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/60'
                          : 'border-[var(--vsc-border)] hover:border-[var(--accent)]/80'
                      }`}
                    >
                      <div className="relative w-full h-[74px] overflow-hidden bg-[var(--vsc-bg)]">
                        <img
                          src={art.thumbUrl}
                          alt={art.title}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        {isActive && (
                          <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shadow-sm">
                            <Check size={10} strokeWidth={2.5} />
                          </span>
                        )}
                      </div>
                      <div className="px-2 py-1.5 w-full bg-[var(--vsc-sidebar-bg)]">
                        <div className="text-[10.5px] font-medium text-[var(--text-primary)] truncate leading-tight">
                          {art.title}
                        </div>
                        <div className="text-[9.5px] text-[var(--text-muted)] truncate leading-tight mt-0.5">
                          {art.artist}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)] px-3 py-2 border-t border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/40">
            <span>The Metropolitan Museum of Art · Open Access (CC0)</span>
            <span className="font-mono-code text-[var(--text-secondary)]">
              {isEn
                ? `${filteredArtworks.length} ${filteredArtworks.length === 1 ? 'artwork' : 'artworks'}`
                : `${filteredArtworks.length} eser`}
            </span>
          </div>
        </div>
      )}

      {/* TAB 2: Minimalist Gradients */}
      {tab === 'gradients' && (
        <div className="p-3">
          <div className="grid grid-cols-2 gap-2">
            {COVER_GRADIENT_PRESETS.map((cov) => (
              <button
                key={cov.id}
                type="button"
                onClick={() => onSelect(cov.id)}
                className={`group rounded-md overflow-hidden border text-left cursor-pointer transition outline-none ${
                  currentCover === cov.id
                    ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                    : 'border-[var(--vsc-border)] hover:border-[var(--accent)]'
                }`}
              >
                <div className={`h-12 w-full cover-${cov.id}`} />
                <div className="px-2.5 py-1.5 text-[11px] text-[var(--text-primary)]">
                  {isEn ? cov.labelEn : cov.label}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Upload from Disk / Drag-and-Drop / URL */}
      {tab === 'upload' && (
        <div className="p-3 space-y-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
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
            className={`rounded-md border border-dashed p-5 text-center space-y-1.5 cursor-pointer transition ${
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
                ? 'PNG, JPG, WebP · Saved to Vault _assets folder'
                : 'PNG, JPG, WebP · Vault _assets klasörüne kaydedilir'}
            </div>
          </div>

          <button
            type="button"
            disabled={uploading}
            onClick={() => void handlePasteFromClipboardButton()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition disabled:opacity-50"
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
            <div className="flex-1 flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] focus-within:border-[var(--accent)] bg-[var(--vsc-bg)]/50">
              <Link2 size={12} className="text-[var(--text-muted)] shrink-0" />
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder={
                  isEn ? 'Paste image URL (https://...)' : 'Görsel URL yapıştır (https://...)'
                }
                className="flex-1 min-w-0 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!urlInput.trim()}
              className="px-3 py-1.5 rounded-md bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium disabled:opacity-40 cursor-pointer transition outline-none"
            >
              {isEn ? 'Apply' : 'Uygula'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

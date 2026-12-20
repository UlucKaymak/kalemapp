import React, { useEffect, useRef, useState } from 'react';
import type { NoteDocument, NoteFrontmatter, NoteSummary } from '@shared/types';
import { NoteEditor } from './NoteEditor';
import { stripInlineLinksToPlainText } from '@shared/frontmatter';
import { useI18n } from '@/lib/i18n';
import { useWorkspace } from '@/context/WorkspaceContext';
import { INK_OVERLAY_ENABLED } from '@/lib/featureFlags';
import { ChevronsRight, Code2, Eye, EyeOff, Maximize2, PenTool } from 'lucide-react';

interface SidePeekPanelProps {
  note: NoteDocument;
  allNotes: NoteSummary[];
  isClosing?: boolean;
  onClose: () => void;
  onExpandFull: (noteId: string) => void;
  onSave: (noteId: string, content: string, frontmatter: NoteFrontmatter) => Promise<void>;
  onSaveRaw: (noteId: string, raw: string) => Promise<void>;
  onRename: (noteId: string, newTitle: string) => Promise<void>;
  onDelete: (noteId: string) => Promise<void>;
  onNavigateWikilink: (target: string, opts?: { peek?: boolean }) => void;
  onSelectTag?: (tag: string) => void;
}

export const SidePeekPanel: React.FC<SidePeekPanelProps> = ({
  note,
  allNotes,
  isClosing = false,
  onClose,
  onExpandFull,
  onSave,
  onSaveRaw,
  onRename,
  onDelete,
  onNavigateWikilink,
  onSelectTag,
}) => {
  const { locale } = useI18n();
  const { inkOverlayEnabled = INK_OVERLAY_ENABLED } = useWorkspace();
  const isEn = locale === 'en';
  const [width, setWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('terracota_sidepeek_width'));
    return Number.isFinite(saved) && saved >= 400 && saved <= 900 ? saved : 580;
  });
  const [mode, setMode] = useState<'rich' | 'source'>('rich');
  const [inkActive, setInkActive] = useState(false);
  const [hideEmptyProps, setHideEmptyProps] = useState<boolean>(
    () => localStorage.getItem('terracota_sidepeek_hide_empty_props') === 'true'
  );
  const resizingRef = useRef(false);

  useEffect(() => {
    localStorage.setItem('terracota_sidepeek_hide_empty_props', String(hideEmptyProps));
  }, [hideEmptyProps]);

  useEffect(() => {
    if (!inkOverlayEnabled) {
      setInkActive(false);
    }
  }, [inkOverlayEnabled]);

  useEffect(() => {
    localStorage.setItem('terracota_sidepeek_width', String(width));
  }, [width]);

  // Bubble-phase Esc closes Side Peek only when no inner popover/menu already handled Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, false);
    return () => window.removeEventListener('keydown', onKeyDown, false);
  }, [onClose]);

  const handleStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = true;
    const startX = e.clientX;
    const startWidth = width;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: MouseEvent) => {
      if (!resizingRef.current) return;
      const next = Math.min(
        Math.max(startWidth - (ev.clientX - startX), 400),
        Math.min(920, window.innerWidth - 280)
      );
      setWidth(next);
    };

    const onUp = () => {
      resizingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <aside
      style={{
        width,
        boxShadow: 'var(--shadow-lg)',
      }}
      className={`h-full shrink-0 border-l border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] flex flex-col relative z-30 ${
        isClosing ? 'kalem-side-peek-exit' : 'kalem-side-peek-enter'
      }`}
    >
      {/* Left Resizable Sash */}
      <div
        onMouseDown={handleStartResize}
        title={isEn ? 'Resize width' : 'Genişliği ayarla'}
        className="absolute left-0 top-0 bottom-0 w-1.5 -ml-0.5 cursor-col-resize hover:bg-[var(--accent)]/40 transition-colors z-40"
      />

      {/* Kalem Side Peek Top Bar */}
      <div className="h-[38px] px-3 border-b border-[var(--vsc-border)] flex items-center justify-between gap-2 shrink-0 select-none bg-[var(--vsc-editor-bg)]">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={onClose}
            title={isEn ? 'Close side peek (Esc)' : 'Yan önizlemeyi kapat (Esc)'}
            className="p-1.5 rounded-md hover:bg-[var(--kalem-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition outline-none"
          >
            <ChevronsRight size={15} />
          </button>

          <button
            type="button"
            onClick={() => onExpandFull(note.id)}
            title={isEn ? 'Open as full page' : 'Tam sayfa olarak aç'}
            className="p-1.5 rounded-md hover:bg-[var(--kalem-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition outline-none"
          >
            <Maximize2 size={13} />
          </button>

          <span className="text-[11px] text-[var(--text-muted)] truncate ml-1">
            {note.folder ? `${note.folder} / ` : ''}
            <span className="text-[var(--text-secondary)] font-medium">
              {stripInlineLinksToPlainText(note.title)}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {mode === 'rich' && (
            <button
              type="button"
              onClick={() => setHideEmptyProps((v) => !v)}
              title={
                hideEmptyProps
                  ? isEn
                    ? 'Show all properties'
                    : 'Tüm özellikleri göster'
                  : isEn
                    ? 'Hide empty properties'
                    : 'Boş özellikleri gizle'
              }
              className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] cursor-pointer transition outline-none shrink-0 ${
                hideEmptyProps
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)]'
              }`}
            >
              {hideEmptyProps ? <EyeOff size={12} /> : <Eye size={12} />}
              <span className="hidden sm:inline">
                {isEn ? 'Empty' : 'Boş'}
              </span>
            </button>
          )}
          {inkOverlayEnabled && mode === 'rich' && (
            <button
              type="button"
              onClick={() => setInkActive((v) => !v)}
              title={
                inkActive
                  ? isEn
                    ? 'Exit Pen Mode (Esc)'
                    : 'Kalem Modundan Çık (Esc)'
                  : isEn
                    ? 'Pen Mode'
                    : 'Kalem Modu'
              }
              className={`p-1.5 rounded-md cursor-pointer transition outline-none ${
                inkActive
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)]'
              }`}
            >
              <PenTool size={13} />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setMode((m) => {
                const next = m === 'rich' ? 'source' : 'rich';
                if (next === 'source') setInkActive(false);
                return next;
              });
            }}
            title={
              mode === 'rich'
                ? isEn
                  ? 'Markdown source'
                  : 'Markdown kaynağı'
                : isEn
                  ? 'Page view'
                  : 'Sayfa görünümü'
            }
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--kalem-hover)] cursor-pointer transition outline-none shrink-0"
          >
            {mode === 'rich' ? <Code2 size={12} /> : <Eye size={12} />}
            <span>{mode === 'rich' ? 'MD' : isEn ? 'Preview' : 'Önizleme'}</span>
          </button>
        </div>
      </div>

      {/* Full Live Kalem Editor Inside Side Peek */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <NoteEditor
          note={note}
          allNotes={allNotes}
          mode={mode}
          compact
          hideEmptyProperties={hideEmptyProps}
          inkActive={inkActive}
          onSetInkActive={setInkActive}
          onSave={onSave}
          onSaveRaw={onSaveRaw}
          onRename={onRename}
          onDelete={async (id) => {
            await onDelete(id);
            onClose();
          }}
          onNavigateWikilink={onNavigateWikilink}
          onSelectTag={onSelectTag}
        />
      </div>
    </aside>
  );
};

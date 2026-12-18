import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React, { useEffect, useRef, useState } from 'react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import { isPdfSource, normalizeWebUrl } from '@/lib/embeds';
import { openExternalHref } from '@/lib/vaultClient';
import { PdfReader } from '@/components/pdf/PdfReader';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  GripHorizontal,
  Link2,
  Paperclip,
  Trash2,
  Upload,
} from 'lucide-react';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fileAttachment: {
      insertFileAttachment: (attrs: {
        src: string;
        name: string;
        display?: 'embed' | 'card' | '';
        height?: number;
      }) => ReturnType;
    };
  }
}

const DEFAULT_PDF_HEIGHT = 560;
const MIN_PDF_HEIGHT = 260;
const MAX_PDF_HEIGHT = 1100;

const FileAttachmentView: React.FC<NodeViewProps> = ({
  node,
  updateAttributes,
  deleteNode,
}) => {
  const { openAsset, resolveAssetUrl, pickAssetFile } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const src = String(node.attrs.src || '');
  const rawName = String(node.attrs.name || '');
  const displayAttr = String(node.attrs.display || '');
  const savedHeight = Number(node.attrs.height) || DEFAULT_PDF_HEIGHT;

  const isPdf = isPdfSource(src) || isPdfSource(rawName) || displayAttr === 'embed';
  const showPdfEmbed = isPdf && displayAttr !== 'card' && Boolean(src);

  const [height, setHeight] = useState(savedHeight);
  const [resizing, setResizing] = useState(false);
  const [pickerTab, setPickerTab] = useState<'upload' | 'url'>('upload');
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState('');
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setHeight(Number(node.attrs.height) || DEFAULT_PDF_HEIGHT);
  }, [node.attrs.height]);

  useEffect(() => {
    if (!src && pickerTab === 'url') {
      window.setTimeout(() => urlInputRef.current?.focus(), 20);
    }
  }, [src, pickerTab]);

  const name =
    rawName && !(isEn && rawName === 'Dosya' && !src)
      ? rawName
      : src.split('/').pop()?.split('?')[0] || (isEn ? 'File' : 'Dosya');

  const isRemote = /^https?:\/\//i.test(src);

  const handleOpen = () => {
    if (!src) return;
    if (isRemote) {
      openExternalHref(src);
    } else {
      void openAsset(src);
    }
  };

  const handleStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startH = height;
    setResizing(true);

    const onMove = (ev: MouseEvent) => {
      const nextH = Math.max(
        MIN_PDF_HEIGHT,
        Math.min(MAX_PDF_HEIGHT, Math.round(startH + (ev.clientY - startY)))
      );
      setHeight(nextH);
    };
    const onUp = (ev: MouseEvent) => {
      const finalH = Math.max(
        MIN_PDF_HEIGHT,
        Math.min(MAX_PDF_HEIGHT, Math.round(startH + (ev.clientY - startY)))
      );
      setResizing(false);
      updateAttributes({ height: finalH });
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Unconfigured inline picker (used when /pdf is triggered)
  if (!src) {
    const handlePickPdf = async () => {
      const picked = await pickAssetFile({ kind: displayAttr === 'embed' ? 'pdf' : 'any' });
      if (!picked) return;
      updateAttributes({
        src: picked.relativePath,
        name: picked.fileName,
        display: isPdfSource(picked.relativePath) ? 'embed' : 'card',
      });
    };

    const handleSubmitPdfUrl = (e: React.FormEvent) => {
      e.preventDefault();
      const normalized = normalizeWebUrl(urlInput);
      if (!normalized) {
        setUrlError(isEn ? 'Enter a valid PDF URL.' : 'Geçerli bir PDF bağlantısı girin.');
        return;
      }
      const inferredName =
        normalized.split('/').pop()?.split('?')[0] || 'document.pdf';
      updateAttributes({
        src: normalized,
        name: inferredName,
        display: 'embed',
      });
    };

    return (
      <NodeViewWrapper className="my-3 select-none" contentEditable={false}>
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-3.5"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-1 bg-[var(--vsc-sidebar-bg)] p-0.5 rounded-md border border-[var(--vsc-border)]">
              <button
                type="button"
                onClick={() => setPickerTab('upload')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-xs font-medium transition cursor-pointer ${
                  pickerTab === 'upload'
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Upload size={12} />
                {isEn ? 'Local PDF' : 'Yerel PDF Seç'}
              </button>
              <button
                type="button"
                onClick={() => setPickerTab('url')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-xs font-medium transition cursor-pointer ${
                  pickerTab === 'url'
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Link2 size={12} />
                {isEn ? 'PDF URL' : 'PDF Bağlantısı'}
              </button>
            </div>
            <button
              type="button"
              onClick={deleteNode}
              className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] cursor-pointer transition"
              title={isEn ? 'Remove block' : 'Bloğu kaldır'}
            >
              <Trash2 size={13} />
            </button>
          </div>

          {pickerTab === 'upload' ? (
            <button
              type="button"
              onClick={handlePickPdf}
              className="w-full flex flex-col items-center justify-center gap-1.5 py-5 px-4 rounded-md border border-dashed border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)]/50 hover:border-[var(--accent)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
            >
              <FileText size={20} className="text-[var(--accent)]" />
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                {isEn ? 'Choose a PDF file to embed' : 'Gömülecek PDF dosyasını seç'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {isEn
                  ? 'Saved in _assets/ and rendered inline inside the note'
                  : '_assets/ klasörüne kaydedilir ve not içinde doğrudan görüntülenir'}
              </div>
            </button>
          ) : (
            <form onSubmit={handleSubmitPdfUrl} className="space-y-2">
              <div className="flex items-center gap-2">
                <input
                  ref={urlInputRef}
                  type="text"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (urlError) setUrlError('');
                  }}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      deleteNode();
                    }
                  }}
                  placeholder="https://example.com/document.pdf"
                  className="flex-1 text-xs px-3 py-2 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-md text-xs font-medium bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 transition cursor-pointer shrink-0"
                >
                  {isEn ? 'Embed PDF' : 'PDF Göm'}
                </button>
              </div>
              {urlError && (
                <div className="text-[11px] text-[var(--crimson)]">{urlError}</div>
              )}
            </form>
          )}
        </div>
      </NodeViewWrapper>
    );
  }

  // Embedded PDF Viewer
  if (showPdfEmbed) {
    const resolvedUrl = resolveAssetUrl(src);
    return (
      <NodeViewWrapper className="my-3.5 select-none" contentEditable={false}>
        <div className="group rounded-lg overflow-hidden border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50">
          {/* Header Bar */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--vsc-border)] bg-[var(--kalem-callout-bg)]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded bg-[var(--crimson-soft)] text-[var(--crimson)] flex items-center justify-center shrink-0">
                <FileText size={13} />
              </span>
              <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                {name}
              </span>
              <span className="text-[10px] font-mono-code uppercase px-1.5 py-0.5 rounded bg-[var(--vsc-hover)] text-[var(--text-muted)] shrink-0">
                PDF
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => updateAttributes({ display: 'card' })}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
                title={isEn ? 'Collapse to compact card' : 'Kompakt karta daralt'}
              >
                <ChevronUp size={12} />
                <span>{isEn ? 'Collapse' : 'Daralt'}</span>
              </button>
              <button
                type="button"
                onClick={handleOpen}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--accent)] cursor-pointer transition"
                title={isEn ? 'Open in system app' : 'Sistem uygulamasında aç'}
              >
                <ExternalLink size={12} />
                <span>{isEn ? 'Open' : 'Aç'}</span>
              </button>
              <button
                type="button"
                onClick={deleteNode}
                className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] cursor-pointer transition"
                title={isEn ? 'Remove PDF' : 'PDF\'yi kaldır'}
              >
                <Trash2 size={12.5} />
              </button>
            </div>
          </div>

          {/* Embedded PDF Reader */}
          <div
            className="relative w-full flex flex-col"
            style={{ height }}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <PdfReader
              url={resolvedUrl}
              title={name}
              compact
              onOpenExternal={handleOpen}
            />
            {resizing && <div className="absolute inset-0 z-10 cursor-ns-resize" />}
          </div>

          {/* Bottom Resize Handle */}
          <div
            onMouseDown={handleStartResize}
            className="h-3 flex items-center justify-center border-t border-[var(--vsc-border)] bg-[var(--kalem-callout-bg)]/70 hover:bg-[var(--vsc-hover)] cursor-ns-resize text-[var(--text-muted)] transition"
            title={isEn ? 'Drag to resize height' : 'Yüksekliği ayarlamak için sürükle'}
          >
            <GripHorizontal size={12} />
          </div>
        </div>
      </NodeViewWrapper>
    );
  }

  // Standard File Attachment Card (and Collapsed PDF Card)
  return (
    <NodeViewWrapper className="my-2 select-none" contentEditable={false}>
      <div
        onClick={handleOpen}
        className="group flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-[var(--vsc-border)] bg-[var(--kalem-callout-bg)] hover:border-[var(--accent)] transition cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 ${
              isPdf
                ? 'bg-[var(--crimson-soft)] text-[var(--crimson)]'
                : 'bg-[var(--accent-soft)] text-[var(--accent)]'
            }`}
          >
            {isPdf ? <FileText size={15} /> : <Paperclip size={15} />}
          </span>
          <div className="min-w-0">
            <div className="text-sm font-medium text-[var(--text-primary)] truncate">
              {name}
            </div>
            <div className="text-[11px] font-mono-code text-[var(--text-muted)] truncate">
              {src}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {isPdf && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                updateAttributes({ display: 'embed' });
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--accent)] cursor-pointer transition"
              title={isEn ? 'Show inline PDF preview' : 'PDF\'yi sayfa içinde göster'}
            >
              <ChevronDown size={12} />
              <span>{isEn ? 'Preview' : 'Önizle'}</span>
            </button>
          )}
          <span className="text-xs text-[var(--text-muted)] group-hover:text-[var(--accent)] flex items-center gap-1 px-2">
            <ExternalLink size={12} />
            {isEn ? 'Open' : 'Aç'}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              deleteNode();
            }}
            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--crimson-soft)] text-[var(--text-muted)] hover:text-[var(--crimson)] cursor-pointer"
            title={isEn ? 'Remove attachment' : 'Eki kaldır'}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </NodeViewWrapper>
  );
};

export const FileAttachmentNode = Node.create({
  name: 'fileAttachment',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      src: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-src') || '',
        renderHTML: (attrs) => ({ 'data-src': attrs.src }),
      },
      name: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-name') || '',
        renderHTML: (attrs) => ({ 'data-name': attrs.name }),
      },
      display: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-display') || '',
        renderHTML: (attrs) => (attrs.display ? { 'data-display': attrs.display } : {}),
      },
      height: {
        default: DEFAULT_PDF_HEIGHT,
        parseHTML: (el) => Number(el.getAttribute('data-height')) || DEFAULT_PDF_HEIGHT,
        renderHTML: (attrs) =>
          attrs.height && attrs.height !== DEFAULT_PDF_HEIGHT
            ? { 'data-height': String(attrs.height) }
            : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="file-attachment"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'file-attachment' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(FileAttachmentView);
  },

  addCommands() {
    return {
      insertFileAttachment:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs,
          });
        },
    };
  },
});

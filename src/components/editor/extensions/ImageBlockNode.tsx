import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import {
  CroppedImage,
  ImageCropModal,
  parseImageCrop,
  serializeImageCrop,
} from '@/components/common/ImageCropModal';
import {
  Crop,
  ExternalLink,
  ImageOff,
  Maximize2,
  Trash2,
  Type,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    imageBlock: {
      insertImageBlock: (attrs: {
        src: string;
        alt?: string;
        crop?: string;
        width?: number | null;
      }) => ReturnType;
    };
  }
}

const ImageBlockView: React.FC<NodeViewProps> = ({
  node,
  updateAttributes,
  deleteNode,
}) => {
  const { resolveAssetUrl, openAsset } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const src = String(node.attrs.src || '');
  const alt = String(node.attrs.alt || '');
  const cropRaw = String(node.attrs.crop || '');
  const savedWidth =
    typeof node.attrs.width === 'number' && Number.isFinite(node.attrs.width) && node.attrs.width > 0
      ? Math.round(node.attrs.width)
      : null;
  const parsedCrop = parseImageCrop(cropRaw);
  const resolved = resolveAssetUrl(src);

  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxZoom, setLightboxZoom] = useState(1);
  const [imgError, setImgError] = useState(false);
  const [widthDraft, setWidthDraft] = useState<number | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [captionDraft, setCaptionDraft] = useState(alt);
  const [editingCaption, setEditingCaption] = useState(false);
  const captionInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setImgError(false);
  }, [resolved]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setLightboxOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

  const startEdgeResize = (side: 'left' | 'right', e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const el = frameRef.current;
    if (!el) return;
    const parentW = el.parentElement?.clientWidth || 720;
    const startW = el.getBoundingClientRect().width;
    const startX = e.clientX;
    let latestW = Math.round(startW);
    setWidthDraft(latestW);

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const delta = side === 'right' ? dx * 2 : -dx * 2;
      latestW = Math.round(Math.min(parentW, Math.max(140, startW + delta)));
      setWidthDraft(latestW);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setWidthDraft(null);
      updateAttributes({ width: latestW >= parentW - 8 ? null : latestW });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  useEffect(() => {
    if (!editingCaption) {
      setCaptionDraft(alt);
    }
  }, [alt, editingCaption]);

  const startCaptionEdit = () => {
    setCaptionDraft(alt);
    setEditingCaption(true);
    window.setTimeout(() => {
      captionInputRef.current?.focus();
      captionInputRef.current?.select();
    }, 10);
  };

  const commitCaption = () => {
    setEditingCaption(false);
    const trimmed = captionDraft.trim();
    if (trimmed !== alt) {
      updateAttributes({ alt: trimmed });
    }
  };

  const activeWidth = widthDraft ?? savedWidth;

  return (
    <NodeViewWrapper className="my-4 group relative" contentEditable={false}>
      <div
        ref={frameRef}
        style={activeWidth ? { width: `${activeWidth}px`, maxWidth: '100%' } : undefined}
        onDoubleClick={() => {
          if (!imgError) {
            setLightboxZoom(1);
            setLightboxOpen(true);
          }
        }}
        className="relative mx-auto rounded-md overflow-hidden border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/40"
      >
        {imgError ? (
          <div className="py-8 px-4 flex flex-col items-center justify-center gap-1.5 text-center text-[var(--text-muted)]">
            <ImageOff size={22} />
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              {isEn ? 'Image not found' : 'Görsel bulunamadı'}
            </div>
            <div className="text-[11px] font-mono-code opacity-75 truncate max-w-full">
              {src}
            </div>
          </div>
        ) : (
          <div
            onErrorCapture={() => setImgError(true)}
            className="w-full"
          >
            <CroppedImage src={resolved} alt={alt} crop={parsedCrop} maxHeight={520} />
          </div>
        )}

        {/* Notion-style Left & Right Edge Resize Handles */}
        {!imgError && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              onPointerDown={(e) => startEdgeResize('left', e)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                updateAttributes({ width: null });
              }}
              title={isEn ? 'Drag to resize (double-click to reset)' : 'Boyutlandırmak için sürükle (sıfırlamak için çift tıkla)'}
              className="absolute left-1 top-1/2 -translate-y-1/2 w-3 h-14 flex items-center justify-center cursor-ew-resize z-10 opacity-0 group-hover:opacity-100 transition"
            >
              <span className="w-1 h-10 rounded-full bg-white/90 shadow border border-black/30" />
            </div>
            <div
              role="separator"
              aria-orientation="vertical"
              onPointerDown={(e) => startEdgeResize('right', e)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                updateAttributes({ width: null });
              }}
              title={isEn ? 'Drag to resize (double-click to reset)' : 'Boyutlandırmak için sürükle (sıfırlamak için çift tıkla)'}
              className="absolute right-1 top-1/2 -translate-y-1/2 w-3 h-14 flex items-center justify-center cursor-ew-resize z-10 opacity-0 group-hover:opacity-100 transition"
            >
              <span className="w-1 h-10 rounded-full bg-white/90 shadow border border-black/30" />
            </div>
          </>
        )}

        {widthDraft !== null && (
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-black/75 text-white text-[11px] font-mono-code pointer-events-none z-20">
            {widthDraft}px
          </div>
        )}

        {/* Hover Action Toolbar (VS Code Unified Surface) */}
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          style={{ boxShadow: 'var(--shadow-md)' }}
          className="absolute top-2 right-2 inline-flex items-center gap-0.5 p-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]/95 opacity-0 group-hover:opacity-100 transition z-20"
        >
          {!imgError && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxZoom(1);
                setLightboxOpen(true);
              }}
              className="p-1.5 rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
              title={isEn ? 'View full size' : 'Tam ekran görüntüle'}
            >
              <Maximize2 size={12.5} />
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setCropModalOpen(true);
            }}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-[4px] text-xs cursor-pointer transition ${
              parsedCrop
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
            }`}
            title={isEn ? 'Crop image' : 'Görseli kırp'}
          >
            <Crop size={12} />
            <span>{isEn ? 'Crop' : 'Kırp'}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              startCaptionEdit();
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] text-xs cursor-pointer transition"
            title={isEn ? 'Edit caption' : 'Alt metni düzenle'}
          >
            <Type size={12} />
            <span>{isEn ? 'Caption' : 'Alt metin'}</span>
          </button>
          {!src.startsWith('http') && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openAsset(src);
              }}
              className="p-1.5 rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
              title={isEn ? 'Open in system app' : 'Sistem uygulamasında aç'}
            >
              <ExternalLink size={12.5} />
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              deleteNode();
            }}
            className="p-1.5 rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] cursor-pointer transition"
            title={isEn ? 'Delete image' : 'Görseli sil'}
          >
            <Trash2 size={12.5} />
          </button>
        </div>
      </div>

      {/* Editable Caption Underneath Image (isolated from ProseMirror key/mouse events) */}
      <div
        className="mt-1.5 flex items-center justify-center"
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {editingCaption ? (
          <input
            ref={captionInputRef}
            type="text"
            value={captionDraft}
            onChange={(e) => {
              setCaptionDraft(e.target.value);
              updateAttributes({ alt: e.target.value });
            }}
            onBlur={commitCaption}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                commitCaption();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setCaptionDraft(alt);
                setEditingCaption(false);
              }
            }}
            placeholder={isEn ? 'Write a caption...' : 'Görsel altı açıklaması yaz...'}
            className="w-full max-w-[90%] text-center text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] bg-[var(--vsc-sidebar-bg)]/70 border border-[var(--accent)]/60 rounded-md px-2.5 py-1 outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={startCaptionEdit}
            className={`px-2 py-0.5 rounded-md text-xs text-center cursor-text transition outline-none hover:bg-[var(--kalem-hover)] ${
              alt
                ? 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                : 'text-[var(--text-muted)]/60 opacity-0 group-hover:opacity-100'
            }`}
            title={isEn ? 'Click to edit caption' : 'Alt metni düzenlemek için tıkla'}
          >
            {alt || (isEn ? 'Add a caption...' : 'Alt metin ekle...')}
          </button>
        )}
      </div>

      {/* Interactive Crop Modal */}
      {cropModalOpen && (
        <ImageCropModal
          src={resolved}
          initialCrop={parsedCrop}
          onApply={(nextCrop) => {
            updateAttributes({ crop: serializeImageCrop(nextCrop) });
            setCropModalOpen(false);
          }}
          onClose={() => setCropModalOpen(false)}
        />
      )}

      {/* Fullscreen Lightbox Modal */}
      {lightboxOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[160] bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-6"
            onMouseDown={() => setLightboxOpen(false)}
          >
            <div
              onMouseDown={(e) => e.stopPropagation()}
              className="absolute top-4 right-4 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[var(--vsc-elevated)]/90 border border-[var(--vsc-border-strong)] text-xs text-[var(--text-primary)]"
            >
              <button
                type="button"
                onClick={() => setLightboxZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="p-1 rounded hover:bg-[var(--vsc-hover)] cursor-pointer"
                title={isEn ? 'Zoom out' : 'Uzaklaştır'}
              >
                <ZoomOut size={14} />
              </button>
              <button
                type="button"
                onClick={() => setLightboxZoom(1)}
                className="px-1.5 py-0.5 rounded hover:bg-[var(--vsc-hover)] font-mono-code text-[11px] cursor-pointer"
              >
                {Math.round(lightboxZoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setLightboxZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                className="p-1 rounded hover:bg-[var(--vsc-hover)] cursor-pointer"
                title={isEn ? 'Zoom in' : 'Yakınlaştır'}
              >
                <ZoomIn size={14} />
              </button>
              <span className="w-px h-3.5 bg-[var(--vsc-border)] mx-0.5" />
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="p-1 rounded hover:bg-[var(--vsc-hover)] cursor-pointer"
                title={isEn ? 'Close (Esc)' : 'Kapat (Esc)'}
              >
                <X size={14} />
              </button>
            </div>

            <div
              onMouseDown={(e) => e.stopPropagation()}
              className="max-w-[92vw] max-h-[84vh] overflow-auto flex items-center justify-center"
            >
              <img
                src={resolved}
                alt={alt}
                style={{ transform: `scale(${lightboxZoom})`, transformOrigin: 'center center' }}
                className="max-w-full max-h-[82vh] object-contain rounded transition-transform duration-150 select-none"
                draggable={false}
              />
            </div>

            {alt && (
              <div className="mt-3 px-3 py-1 rounded bg-black/60 text-white/90 text-xs max-w-xl text-center">
                {alt}
              </div>
            )}
          </div>,
          document.body
        )}
    </NodeViewWrapper>
  );
};

export const ImageBlockNode = Node.create({
  name: 'imageBlock',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      src: {
        default: '',
        parseHTML: (el) =>
          el.getAttribute('data-src') || el.getAttribute('src') || '',
        renderHTML: (attrs) => ({ 'data-src': attrs.src }),
      },
      alt: {
        default: '',
        parseHTML: (el) =>
          el.getAttribute('data-alt') || el.getAttribute('alt') || '',
        renderHTML: (attrs) => ({ 'data-alt': attrs.alt }),
      },
      crop: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-crop') || '',
        renderHTML: (attrs) => (attrs.crop ? { 'data-crop': attrs.crop } : {}),
      },
      width: {
        default: null,
        parseHTML: (el) => {
          const raw = el.getAttribute('data-width');
          const n = raw ? Number(raw) : NaN;
          return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
        },
        renderHTML: (attrs) =>
          typeof attrs.width === 'number' && attrs.width > 0
            ? { 'data-width': String(Math.round(attrs.width)) }
            : {},
      },
    };
  },

  parseHTML() {
    return [
      { tag: 'div[data-type="image-block"]' },
      { tag: 'img[src]' },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'image-block' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageBlockView);
  },

  addCommands() {
    return {
      insertImageBlock:
        (attrs) =>
        ({ state, commands }) => {
          const nodePayload = {
            type: this.name,
            attrs: {
              src: attrs.src,
              alt: attrs.alt || '',
              crop: attrs.crop || '',
              width: attrs.width ?? null,
            },
          };
          // If an atom/block node (e.g. an existing image) is selected via NodeSelection,
          // insert the new image after it instead of replacing the selected node.
          if ('node' in state.selection && state.selection.node) {
            return commands.insertContentAt(state.selection.to, nodePayload);
          }
          return commands.insertContent(nodePayload);
        },
    };
  },
});

import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { normalizeWebUrl, resolveEmbedUrl } from '@/lib/embeds';
import { openExternalHref } from '@/lib/vaultClient';
import {
  Bookmark,
  ExternalLink,
  Globe,
  GripHorizontal,
  Pencil,
  Trash2,
  Type,
} from 'lucide-react';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    embedBlock: {
      insertEmbedBlock: (attrs?: {
        url?: string;
        caption?: string;
        height?: number;
      }) => ReturnType;
    };
  }
}

const MIN_EMBED_HEIGHT = 140;
const MAX_EMBED_HEIGHT = 1000;

const QUICK_PROVIDER_BADGES = [
  'YouTube',
  'Vimeo',
  'Loom',
  'Spotify',
  'SoundCloud',
  'Figma',
  'Miro',
  'Excalidraw',
  'Canva',
  'CodePen',
  'Google Maps',
  'Google Docs',
  'Tally',
];

const EmbedBlockView: React.FC<NodeViewProps> = ({
  node,
  editor,
  getPos,
  updateAttributes,
  deleteNode,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const url = String(node.attrs.url || '');
  const caption = String(node.attrs.caption || '');
  const customHeight = Number(node.attrs.height) || 0;

  const resolved = useMemo(() => (url ? resolveEmbedUrl(url) : null), [url]);

  const [editingUrl, setEditingUrl] = useState(!url);
  const [urlDraft, setUrlDraft] = useState(url);
  const [error, setError] = useState('');
  const [resizing, setResizing] = useState(false);
  const [liveHeight, setLiveHeight] = useState<number>(customHeight);
  const [editingCaption, setEditingCaption] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(caption);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const captionInputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLiveHeight(Number(node.attrs.height) || 0);
  }, [node.attrs.height]);

  useEffect(() => {
    if (!editingCaption) setCaptionDraft(caption);
  }, [caption, editingCaption]);

  useEffect(() => {
    if (editingUrl) {
      window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 20);
    }
  }, [editingUrl]);

  const replaceCurrentNode = (content: Record<string, unknown>) => {
    const pos = typeof getPos === 'function' ? getPos() : null;
    if (typeof pos === 'number') {
      editor
        .chain()
        .focus()
        .deleteRange({ from: pos, to: pos + node.nodeSize })
        .insertContentAt(pos, content)
        .run();
    }
  };

  const handleSubmitUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeWebUrl(urlDraft);
    if (!normalized) {
      setError(
        isEn
          ? 'Please enter a valid https:// URL.'
          : 'Lütfen geçerli bir https:// adresi girin.'
      );
      return;
    }
    setError('');
    const nextResolved = resolveEmbedUrl(normalized);
    if (nextResolved?.kind === 'image') {
      replaceCurrentNode({
        type: 'imageBlock',
        attrs: { src: normalized, alt: '', crop: '' },
      });
      return;
    }
    if (nextResolved?.kind === 'pdf') {
      replaceCurrentNode({
        type: 'fileAttachment',
        attrs: {
          src: normalized,
          name: normalized.split('/').pop()?.split('?')[0] || 'document.pdf',
          display: 'embed',
        },
      });
      return;
    }
    if (nextResolved?.kind === 'video' || nextResolved?.kind === 'audio') {
      replaceCurrentNode({
        type: 'mediaBlock',
        attrs: { src: normalized, mediaType: nextResolved.kind, caption: '' },
      });
      return;
    }
    setEditingUrl(false);
    updateAttributes({ url: normalized, height: 0 });
  };

  const handleConvertToBookmark = () => {
    if (!url) return;
    replaceCurrentNode({
      type: 'bookmarkBlock',
      attrs: { url },
    });
  };

  const handleStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const currentRenderedH =
      liveHeight ||
      containerRef.current?.getBoundingClientRect().height ||
      resolved?.defaultHeight ||
      400;
    setResizing(true);

    const onMove = (ev: MouseEvent) => {
      const nextH = Math.max(
        MIN_EMBED_HEIGHT,
        Math.min(MAX_EMBED_HEIGHT, Math.round(currentRenderedH + (ev.clientY - startY)))
      );
      setLiveHeight(nextH);
    };
    const onUp = (ev: MouseEvent) => {
      const finalH = Math.max(
        MIN_EMBED_HEIGHT,
        Math.min(MAX_EMBED_HEIGHT, Math.round(currentRenderedH + (ev.clientY - startY)))
      );
      setResizing(false);
      updateAttributes({ height: finalH });
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startCaptionEdit = () => {
    setCaptionDraft(caption);
    setEditingCaption(true);
    window.setTimeout(() => {
      captionInputRef.current?.focus();
      captionInputRef.current?.select();
    }, 10);
  };

  const commitCaption = () => {
    setEditingCaption(false);
    const trimmed = captionDraft.trim();
    if (trimmed !== caption) {
      updateAttributes({ caption: trimmed });
    }
  };

  if (editingUrl || !url || !resolved) {
    return (
      <NodeViewWrapper className="my-3 select-none" contentEditable={false}>
        <form
          onSubmit={handleSubmitUrl}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <Globe size={13} className="text-[var(--accent)]" />
              <span>{isEn ? 'Embed Content' : 'İçerik Göm (Embed)'}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                if (url) {
                  setUrlDraft(url);
                  setEditingUrl(false);
                } else {
                  deleteNode();
                }
              }}
              className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] cursor-pointer transition"
              title={isEn ? 'Cancel' : 'İptal'}
            >
              <Trash2 size={13} />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={urlDraft}
              onChange={(e) => {
                setUrlDraft(e.target.value);
                if (error) setError('');
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Escape') {
                  e.preventDefault();
                  if (url) {
                    setUrlDraft(url);
                    setEditingUrl(false);
                  } else {
                    deleteNode();
                  }
                }
              }}
              placeholder={
                isEn
                  ? 'Paste YouTube, Spotify, Figma, Miro, Loom, Maps, or any embeddable link...'
                  : 'YouTube, Spotify, Figma, Miro, Loom, Harita veya herhangi bir link yapıştır...'
              }
              className="flex-1 text-xs px-3 py-2 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-md text-xs font-medium bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 transition cursor-pointer shrink-0"
            >
              {isEn ? 'Embed' : 'Göm'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {QUICK_PROVIDER_BADGES.map((name) => (
              <span
                key={name}
                className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] text-[var(--text-muted)]"
              >
                {name}
              </span>
            ))}
          </div>

          {error && <div className="text-[11px] text-[var(--crimson)]">{error}</div>}
        </form>
      </NodeViewWrapper>
    );
  }

  const useAspectVideo = resolved.aspectRatio === '16/9' && !liveHeight;
  const frameHeight = liveHeight || resolved.defaultHeight;

  return (
    <NodeViewWrapper className="my-3.5 group relative select-none" contentEditable={false}>
      <div className="rounded-lg overflow-hidden border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/40">
        {/* Compact Provider Header Bar */}
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--vsc-border)] bg-[var(--notion-callout-bg)]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] shrink-0">
              {resolved.label}
            </span>
            <span className="text-[11px] font-mono-code text-[var(--text-muted)] truncate">
              {resolved.originalUrl}
            </span>
          </div>
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className="flex items-center gap-0.5 shrink-0"
          >
            <button
              type="button"
              onClick={handleConvertToBookmark}
              className="inline-flex items-center gap-1 px-1.5 py-1 rounded text-[11px] text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
              title={isEn ? 'Convert to Bookmark card' : 'Yer İmi kartına dönüştür'}
            >
              <Bookmark size={11.5} />
              <span className="hidden md:inline">
                {isEn ? 'Bookmark' : 'Yer İmi'}
              </span>
            </button>
            <button
              type="button"
              onClick={startCaptionEdit}
              className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
              title={isEn ? 'Edit caption' : 'Alt metin ekle'}
            >
              <Type size={12} />
            </button>
            <button
              type="button"
              onClick={() => {
                setUrlDraft(url);
                setEditingUrl(true);
              }}
              className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
              title={isEn ? 'Change URL' : 'URL değiştir'}
            >
              <Pencil size={12} />
            </button>
            <button
              type="button"
              onClick={() => openExternalHref(resolved.originalUrl)}
              className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--accent)] cursor-pointer transition"
              title={isEn ? 'Open original link' : 'Orijinal bağlantıyı aç'}
            >
              <ExternalLink size={12} />
            </button>
            <button
              type="button"
              onClick={deleteNode}
              className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] cursor-pointer transition"
              title={isEn ? 'Remove embed' : 'Gömülü içeriği kaldır'}
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>

        {/* Embedded Content Frame */}
        <div
          ref={containerRef}
          className={`relative w-full bg-[var(--bg-primary)] ${
            useAspectVideo ? 'aspect-video' : ''
          }`}
          style={useAspectVideo ? undefined : { height: frameHeight }}
        >
          <iframe
            src={resolved.embedUrl}
            title={caption || resolved.label}
            loading="lazy"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-presentation"
            className="w-full h-full border-0 block"
          />
          {resizing && <div className="absolute inset-0 z-10 cursor-ns-resize" />}
        </div>

        {/* Bottom Resize Handle */}
        <div
          onMouseDown={handleStartResize}
          className="h-3 flex items-center justify-center border-t border-[var(--vsc-border)] bg-[var(--notion-callout-bg)]/70 hover:bg-[var(--vsc-hover)] cursor-ns-resize text-[var(--text-muted)] transition"
          title={isEn ? 'Drag to resize height' : 'Yüksekliği ayarlamak için sürükle'}
        >
          <GripHorizontal size={12} />
        </div>
      </div>

      {/* Optional Editable Caption */}
      {(editingCaption || caption) && (
        <div
          className="mt-1.5 flex items-center justify-center"
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {editingCaption ? (
            <input
              ref={captionInputRef}
              type="text"
              value={captionDraft}
              onChange={(e) => {
                setCaptionDraft(e.target.value);
                updateAttributes({ caption: e.target.value });
              }}
              onBlur={commitCaption}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitCaption();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setCaptionDraft(caption);
                  setEditingCaption(false);
                }
              }}
              placeholder={isEn ? 'Write a caption...' : 'Açıklama yaz...'}
              className="w-full max-w-[90%] text-center text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] bg-[var(--vsc-sidebar-bg)]/70 border border-[var(--accent)]/60 rounded-md px-2.5 py-1 outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={startCaptionEdit}
              className="px-2 py-0.5 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-[var(--notion-hover)] cursor-text transition"
            >
              {caption}
            </button>
          )}
        </div>
      )}
    </NodeViewWrapper>
  );
};

export const EmbedBlockNode = Node.create({
  name: 'embedBlock',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      url: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-url') || '',
        renderHTML: (attrs) => ({ 'data-url': attrs.url }),
      },
      caption: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-caption') || '',
        renderHTML: (attrs) => (attrs.caption ? { 'data-caption': attrs.caption } : {}),
      },
      height: {
        default: 0,
        parseHTML: (el) => Number(el.getAttribute('data-height')) || 0,
        renderHTML: (attrs) =>
          attrs.height ? { 'data-height': String(attrs.height) } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="embed-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'embed-block' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EmbedBlockView);
  },

  addCommands() {
    return {
      insertEmbedBlock:
        (attrs = {}) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              url: attrs.url || '',
              caption: attrs.caption || '',
              height: attrs.height || 0,
            },
          });
        },
    };
  },
});

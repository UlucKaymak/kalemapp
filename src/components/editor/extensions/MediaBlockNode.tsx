import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React, { useEffect, useRef, useState } from 'react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import {
  classifyMediaKind,
  normalizeWebUrl,
  resolveEmbedUrl,
} from '@/lib/embeds';
import { openExternalHref } from '@/lib/vaultClient';
import {
  ExternalLink,
  Film,
  Image as ImageIcon,
  Link2,
  Music,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';

export type MediaBlockKind = 'video' | 'audio' | 'picker';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    mediaBlock: {
      insertMediaBlock: (attrs?: {
        src?: string;
        mediaType?: MediaBlockKind;
        caption?: string;
      }) => ReturnType;
    };
  }
}

const MediaBlockView: React.FC<NodeViewProps> = ({
  node,
  editor,
  getPos,
  updateAttributes,
  deleteNode,
}) => {
  const { resolveAssetUrl, openAsset, pickAssetFile } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const src = String(node.attrs.src || '');
  const rawType = String(node.attrs.mediaType || 'picker') as MediaBlockKind;
  const caption = String(node.attrs.caption || '');

  const [tab, setTab] = useState<'upload' | 'url'>('upload');
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState('');
  const [editingCaption, setEditingCaption] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(caption);
  const urlInputRef = useRef<HTMLInputElement | null>(null);
  const captionInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!editingCaption) setCaptionDraft(caption);
  }, [caption, editingCaption]);

  useEffect(() => {
    if (!src && tab === 'url') {
      window.setTimeout(() => urlInputRef.current?.focus(), 20);
    }
  }, [src, tab]);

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

  const handlePickLocalMedia = async () => {
    const picked = await pickAssetFile({ kind: 'media' });
    if (!picked) return;
    const kind = classifyMediaKind(picked.relativePath || picked.fileName);
    if (kind === 'image') {
      replaceCurrentNode({
        type: 'imageBlock',
        attrs: { src: picked.relativePath, alt: picked.fileName, crop: '' },
      });
      return;
    }
    if (kind === 'pdf') {
      replaceCurrentNode({
        type: 'fileAttachment',
        attrs: { src: picked.relativePath, name: picked.fileName, display: 'embed' },
      });
      return;
    }
    if (kind === 'video' || kind === 'audio') {
      updateAttributes({
        src: picked.relativePath,
        mediaType: kind,
        caption: picked.fileName,
      });
      return;
    }
    replaceCurrentNode({
      type: 'fileAttachment',
      attrs: { src: picked.relativePath, name: picked.fileName },
    });
  };

  const handleSubmitUrl = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const normalized = normalizeWebUrl(urlInput);
    if (!normalized) {
      setUrlError(isEn ? 'Enter a valid https:// URL.' : 'Geçerli bir https:// bağlantısı girin.');
      return;
    }
    setUrlError('');
    const resolved = resolveEmbedUrl(normalized);
    if (resolved) {
      if (resolved.kind === 'image') {
        replaceCurrentNode({
          type: 'imageBlock',
          attrs: { src: normalized, alt: '', crop: '' },
        });
        return;
      }
      if (resolved.kind === 'video' || resolved.kind === 'audio') {
        updateAttributes({
          src: normalized,
          mediaType: resolved.kind,
          caption: '',
        });
        return;
      }
      if (resolved.kind === 'pdf') {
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
      // YouTube, Vimeo, Spotify, SoundCloud, Loom, etc. pasted inside /media
      replaceCurrentNode({
        type: 'embedBlock',
        attrs: { url: normalized, caption: '' },
      });
      return;
    }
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

  // Unconfigured /media inline picker
  if (!src) {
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
                onClick={() => setTab('upload')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-xs font-medium transition cursor-pointer ${
                  tab === 'upload'
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Upload size={12} />
                {isEn ? 'Local File' : 'Bilgisayardan Seç'}
              </button>
              <button
                type="button"
                onClick={() => setTab('url')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-xs font-medium transition cursor-pointer ${
                  tab === 'url'
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Link2 size={12} />
                {isEn ? 'Paste URL' : 'Bağlantı Yapıştır'}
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

          {tab === 'upload' ? (
            <button
              type="button"
              onClick={handlePickLocalMedia}
              className="w-full flex flex-col items-center justify-center gap-2 py-5 px-4 rounded-md border border-dashed border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)]/50 hover:border-[var(--accent)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
            >
              <div className="flex items-center gap-2 text-[var(--accent)]">
                <ImageIcon size={17} />
                <Film size={17} />
                <Music size={17} />
              </div>
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                {isEn
                  ? 'Choose Image, Video, or Audio'
                  : 'Görsel, Video veya Ses Dosyası Seç'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                PNG, JPG, WebP, GIF, SVG · MP4, WebM, MOV · MP3, WAV, M4A, OGG
              </div>
            </button>
          ) : (
            <form onSubmit={handleSubmitUrl} className="space-y-2">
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
                  placeholder={
                    isEn
                      ? 'Paste image, video, audio, YouTube, or Spotify URL...'
                      : 'Görsel, video, ses, YouTube veya Spotify linki yapıştır...'
                  }
                  className="flex-1 text-xs px-3 py-2 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-md text-xs font-medium bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 transition cursor-pointer shrink-0"
                >
                  {isEn ? 'Insert' : 'Ekle'}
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

  const resolvedSrc = resolveAssetUrl(src);
  const inferredKind =
    rawType === 'video' || rawType === 'audio'
      ? rawType
      : classifyMediaKind(src) === 'audio'
        ? 'audio'
        : 'video';
  const isRemote = /^https?:\/\//i.test(src);
  const displayName = caption || src.split('/').pop()?.split('?')[0] || (inferredKind === 'audio' ? 'Audio' : 'Video');

  const handleOpenExternal = () => {
    if (isRemote) {
      openExternalHref(src);
    } else {
      void openAsset(src);
    }
  };

  return (
    <NodeViewWrapper className="my-3.5 group relative select-none" contentEditable={false}>
      {inferredKind === 'video' ? (
        <div className="relative rounded-lg overflow-hidden border border-[var(--vsc-border)] bg-black/90">
          <video
            src={resolvedSrc}
            controls
            playsInline
            preload="metadata"
            className="w-full max-h-[540px] block bg-black"
          />
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            style={{ boxShadow: 'var(--shadow-md)' }}
            className="absolute top-2 right-2 inline-flex items-center gap-0.5 p-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]/95 opacity-0 group-hover:opacity-100 transition"
          >
            <button
              type="button"
              onClick={startCaptionEdit}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-[4px] text-xs text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
              title={isEn ? 'Edit caption' : 'Alt metni düzenle'}
            >
              <Type size={12} />
              <span>{isEn ? 'Caption' : 'Alt metin'}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenExternal}
              className="p-1.5 rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
              title={isEn ? 'Open externally' : 'Dışarıda aç'}
            >
              <ExternalLink size={12.5} />
            </button>
            <button
              type="button"
              onClick={deleteNode}
              className="p-1.5 rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] cursor-pointer transition"
              title={isEn ? 'Delete video' : 'Videoyu sil'}
            >
              <Trash2 size={12.5} />
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--notion-callout-bg)] p-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <Music size={14} />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {displayName}
                </div>
                <div className="text-[10px] font-mono-code text-[var(--text-muted)] truncate">
                  {src}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={startCaptionEdit}
                className="opacity-0 group-hover:opacity-100 p-1 rounded text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
                title={isEn ? 'Edit caption' : 'Başlığı düzenle'}
              >
                <Type size={12.5} />
              </button>
              <button
                type="button"
                onClick={handleOpenExternal}
                className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--accent)] cursor-pointer transition"
                title={isEn ? 'Open externally' : 'Dışarıda aç'}
              >
                <ExternalLink size={12.5} />
              </button>
              <button
                type="button"
                onClick={deleteNode}
                className="opacity-0 group-hover:opacity-100 p-1 rounded text-[var(--text-muted)] hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] cursor-pointer transition"
                title={isEn ? 'Remove audio' : 'Sesi kaldır'}
              >
                <Trash2 size={12.5} />
              </button>
            </div>
          </div>
          <audio src={resolvedSrc} controls preload="metadata" className="w-full h-9" />
        </div>
      )}

      {/* Editable Caption Underneath Video / Audio */}
      {(editingCaption || (inferredKind === 'video' && caption)) && (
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

export const MediaBlockNode = Node.create({
  name: 'mediaBlock',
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
      mediaType: {
        default: 'picker',
        parseHTML: (el) => el.getAttribute('data-media-type') || 'video',
        renderHTML: (attrs) => ({ 'data-media-type': attrs.mediaType }),
      },
      caption: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-caption') || '',
        renderHTML: (attrs) => (attrs.caption ? { 'data-caption': attrs.caption } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="media-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'media-block' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MediaBlockView);
  },

  addCommands() {
    return {
      insertMediaBlock:
        (attrs = {}) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              src: attrs.src || '',
              mediaType: attrs.mediaType || (attrs.src ? 'video' : 'picker'),
              caption: attrs.caption || '',
            },
          });
        },
    };
  },
});

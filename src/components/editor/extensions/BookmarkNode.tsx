import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import { normalizeWebUrl } from '@/lib/embeds';
import { openExternalHref } from '@/lib/vaultClient';
import {
  Bookmark,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    bookmarkBlock: {
      insertBookmarkBlock: (attrs?: {
        url?: string;
        title?: string;
        description?: string;
        image?: string;
        favicon?: string;
        siteName?: string;
      }) => ReturnType;
    };
  }
}

const BookmarkView: React.FC<NodeViewProps> = ({
  node,
  updateAttributes,
  deleteNode,
}) => {
  const { fetchLinkPreview } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const url = String(node.attrs.url || '');
  const title = String(node.attrs.title || '');
  const description = String(node.attrs.description || '');
  const image = String(node.attrs.image || '');
  const favicon = String(node.attrs.favicon || '');
  const siteName = String(node.attrs.siteName || '');

  const [editing, setEditing] = useState(!url);
  const [urlDraft, setUrlDraft] = useState(url);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [imageBroken, setImageBroken] = useState(false);
  const [faviconBroken, setFaviconBroken] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fetchedForUrlRef = useRef<string>('');

  useEffect(() => {
    setImageBroken(false);
  }, [image]);

  useEffect(() => {
    setFaviconBroken(false);
  }, [favicon]);

  useEffect(() => {
    if (editing) {
      window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 20);
    }
  }, [editing]);

  const hydratePreview = useCallback(
    async (targetUrl: string) => {
      setLoading(true);
      try {
        const preview = await fetchLinkPreview(targetUrl);
        updateAttributes({
          url: preview.url || targetUrl,
          title: preview.title || targetUrl,
          description: preview.description || '',
          image: preview.image || '',
          favicon: preview.favicon || '',
          siteName: preview.siteName || '',
        });
      } catch {
        // Keep current attributes on offline/error
      } finally {
        setLoading(false);
      }
    },
    [fetchLinkPreview, updateAttributes]
  );

  // Auto-hydrate if a bookmark node was inserted with a URL but no title/description yet
  useEffect(() => {
    if (!url || editing) return;
    if (!title && fetchedForUrlRef.current !== url) {
      fetchedForUrlRef.current = url;
      void hydratePreview(url);
    }
  }, [url, title, editing, hydratePreview]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawDraft = urlDraft.trim();
    const normalized = /^file:\/\//i.test(rawDraft)
      ? rawDraft
      : rawDraft.startsWith('/') && !rawDraft.startsWith('//')
        ? `file://${encodeURI(rawDraft)}`
        : /^[a-zA-Z]:[\\/]/.test(rawDraft)
          ? `file:///${encodeURI(rawDraft.replace(/\\/g, '/'))}`
          : normalizeWebUrl(rawDraft);
    if (!normalized) {
      setError(
        isEn
          ? 'Please enter a valid web URL (https://...)'
          : 'Lütfen geçerli bir web adresi girin (https://...)'
      );
      return;
    }
    if (/^file:\/\//i.test(normalized)) {
      let readablePath = normalized;
      try {
        readablePath = decodeURIComponent(normalized.replace(/^file:\/\//i, ''));
      } catch {
        // ignore
      }
      const folderName = readablePath.split('/').filter(Boolean).pop() || readablePath;
      setError('');
      setEditing(false);
      updateAttributes({
        url: normalized,
        title: `📁 ${folderName}`,
        description: readablePath,
        image: '',
        favicon: '',
        siteName: isEn ? 'Local Folder' : 'Yerel Klasör',
      });
      return;
    }
    setError('');
    setEditing(false);
    let fallbackHost = normalized;
    try {
      fallbackHost = new URL(normalized).hostname.replace(/^www\./, '');
    } catch {
      // ignore
    }
    updateAttributes({
      url: normalized,
      title: fallbackHost,
      description: '',
      image: '',
      favicon: '',
      siteName: fallbackHost,
    });
    fetchedForUrlRef.current = normalized;
    await hydratePreview(normalized);
  };

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!url) return;
    void navigator.clipboard?.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  if (editing || !url) {
    return (
      <NodeViewWrapper className="my-3 select-none" contentEditable={false}>
        <form
          onSubmit={handleSubmit}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-3 space-y-2"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <Bookmark size={13} className="text-[var(--accent)]" />
              <span>{isEn ? 'Web Bookmark' : 'Web Yer İmi'}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                if (url) {
                  setUrlDraft(url);
                  setEditing(false);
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
                    setEditing(false);
                  } else {
                    deleteNode();
                  }
                }
              }}
              placeholder="https://example.com/article"
              className="flex-1 text-xs px-3 py-2 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-md text-xs font-medium bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 transition cursor-pointer shrink-0"
            >
              {isEn ? 'Create Bookmark' : 'Yer İmi Ekle'}
            </button>
          </div>
          {error && <div className="text-[11px] text-[var(--crimson)]">{error}</div>}
        </form>
      </NodeViewWrapper>
    );
  }

  let displayHost = siteName;
  if (!displayHost) {
    if (/^file:\/\//i.test(url)) {
      try {
        displayHost = decodeURIComponent(url.replace(/^file:\/\//i, ''));
      } catch {
        displayHost = url;
      }
    } else {
      try {
        displayHost = new URL(url).hostname.replace(/^www\./, '');
      } catch {
        displayHost = url;
      }
    }
  }

  return (
    <NodeViewWrapper className="my-3 select-none" contentEditable={false}>
      <div
        onClick={() => openExternalHref(url)}
        className="group relative flex items-stretch justify-between overflow-hidden rounded-lg border border-[var(--vsc-border)] bg-[var(--notion-callout-bg)] hover:border-[var(--accent)] transition cursor-pointer min-h-[92px]"
      >
        {/* Left Metadata Column */}
        <div className="flex-1 min-w-0 p-3.5 flex flex-col justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <div className="text-sm font-semibold text-[var(--text-primary)] truncate flex items-center gap-1.5">
              {loading && (
                <Loader2 size={13} className="animate-spin text-[var(--accent)] shrink-0" />
              )}
              <span className="truncate">{title || displayHost}</span>
            </div>
            {description && (
              <p className="text-xs text-[var(--text-muted)] line-clamp-2 leading-relaxed m-0">
                {description}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] min-w-0">
            {favicon && !faviconBroken ? (
              <img
                src={favicon}
                alt=""
                onError={() => setFaviconBroken(true)}
                className="w-3.5 h-3.5 rounded-sm object-contain shrink-0"
              />
            ) : (
              <Globe size={12} className="shrink-0 opacity-75" />
            )}
            <span className="font-medium text-[var(--text-secondary)] shrink-0">
              {displayHost}
            </span>
            <span className="opacity-50">·</span>
            <span className="font-mono-code truncate opacity-80">{url}</span>
          </div>
        </div>

        {/* Right Preview Image */}
        {image && !imageBroken && (
          <div className="hidden sm:block w-[180px] shrink-0 border-l border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] relative">
            <img
              src={image}
              alt={title || displayHost}
              onError={() => setImageBroken(true)}
              className="w-full h-full object-cover block max-h-[126px]"
            />
          </div>
        )}

        {/* Hover Toolbar */}
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          style={{ boxShadow: 'var(--shadow-md)' }}
          className="absolute top-2 right-2 inline-flex items-center gap-0.5 p-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]/95 opacity-0 group-hover:opacity-100 transition"
        >
          <button
            type="button"
            onClick={() => void hydratePreview(url)}
            className="p-1.5 rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
            title={isEn ? 'Refresh preview' : 'Önizlemeyi yenile'}
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="p-1.5 rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
            title={isEn ? 'Copy URL' : 'URL kopyala'}
          >
            {copied ? <Check size={12} className="text-[var(--accent)]" /> : <Copy size={12} />}
          </button>
          <button
            type="button"
            onClick={() => {
              setUrlDraft(url);
              setEditing(true);
            }}
            className="p-1.5 rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
            title={isEn ? 'Edit URL' : 'URL düzenle'}
          >
            <Pencil size={12} />
          </button>
          <button
            type="button"
            onClick={() => openExternalHref(url)}
            className="p-1.5 rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--accent)] cursor-pointer transition"
            title={isEn ? 'Open in browser' : 'Tarayıcıda aç'}
          >
            <ExternalLink size={12} />
          </button>
          <button
            type="button"
            onClick={deleteNode}
            className="p-1.5 rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] cursor-pointer transition"
            title={isEn ? 'Remove bookmark' : 'Yer imini kaldır'}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>
    </NodeViewWrapper>
  );
};

export const BookmarkNode = Node.create({
  name: 'bookmarkBlock',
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
      title: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-title') || '',
        renderHTML: (attrs) => (attrs.title ? { 'data-title': attrs.title } : {}),
      },
      description: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-description') || '',
        renderHTML: (attrs) =>
          attrs.description ? { 'data-description': attrs.description } : {},
      },
      image: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-image') || '',
        renderHTML: (attrs) => (attrs.image ? { 'data-image': attrs.image } : {}),
      },
      favicon: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-favicon') || '',
        renderHTML: (attrs) => (attrs.favicon ? { 'data-favicon': attrs.favicon } : {}),
      },
      siteName: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-site-name') || '',
        renderHTML: (attrs) =>
          attrs.siteName ? { 'data-site-name': attrs.siteName } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="bookmark-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'bookmark-block' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(BookmarkView);
  },

  addCommands() {
    return {
      insertBookmarkBlock:
        (attrs = {}) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              url: attrs.url || '',
              title: attrs.title || '',
              description: attrs.description || '',
              image: attrs.image || '',
              favicon: attrs.favicon || '',
              siteName: attrs.siteName || '',
            },
          });
        },
    };
  },
});

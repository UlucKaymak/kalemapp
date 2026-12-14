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
  CroppedImage,
  ImageCropModal,
  parseImageCrop,
  serializeImageCrop,
} from '@/components/common/ImageCropModal';
import { Crop, ExternalLink, Trash2, Type } from 'lucide-react';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    imageBlock: {
      insertImageBlock: (attrs: {
        src: string;
        alt?: string;
        crop?: string;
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
  const parsedCrop = parseImageCrop(cropRaw);
  const resolved = resolveAssetUrl(src);

  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(alt);
  const [editingCaption, setEditingCaption] = useState(false);
  const captionInputRef = useRef<HTMLInputElement | null>(null);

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

  return (
    <NodeViewWrapper className="my-4 group relative" contentEditable={false}>
      <div className="relative rounded-md overflow-hidden border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/40">
        <CroppedImage src={resolved} alt={alt} crop={parsedCrop} maxHeight={520} />

        {/* Hover Action Toolbar (VS Code Unified Surface) */}
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          style={{ boxShadow: 'var(--shadow-md)' }}
          className="absolute top-2 right-2 inline-flex items-center gap-0.5 p-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]/95 opacity-0 group-hover:opacity-100 transition"
        >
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
            className={`px-2 py-0.5 rounded-md text-xs text-center cursor-text transition outline-none hover:bg-[var(--notion-hover)] ${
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
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              src: attrs.src,
              alt: attrs.alt || '',
              crop: attrs.crop || '',
            },
          });
        },
    };
  },
});

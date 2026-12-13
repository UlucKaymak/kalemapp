import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React from 'react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { ExternalLink, Trash2 } from 'lucide-react';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    imageBlock: {
      insertImageBlock: (attrs: { src: string; alt?: string }) => ReturnType;
    };
  }
}

const ImageBlockView: React.FC<NodeViewProps> = ({
  node,
  updateAttributes,
  deleteNode,
}) => {
  const { resolveAssetUrl, openAsset } = useWorkspace();
  const src = String(node.attrs.src || '');
  const alt = String(node.attrs.alt || '');
  const resolved = resolveAssetUrl(src);

  return (
    <NodeViewWrapper className="my-4 group relative" contentEditable={false}>
      <div className="relative rounded-lg overflow-hidden border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/40">
        <img
          src={resolved}
          alt={alt}
          className="max-w-full max-h-[520px] mx-auto block object-contain"
        />
        <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
          {!src.startsWith('http') && (
            <button
              type="button"
              onClick={() => openAsset(src)}
              className="p-1.5 rounded-md bg-black/60 hover:bg-black/80 text-white cursor-pointer"
              title="Sistem uygulamasında aç"
            >
              <ExternalLink size={13} />
            </button>
          )}
          <button
            type="button"
            onClick={deleteNode}
            className="p-1.5 rounded-md bg-black/60 hover:bg-[var(--crimson)] text-white cursor-pointer"
            title="Görseli sil"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
      <input
        type="text"
        value={alt}
        onChange={(e) => updateAttributes({ alt: e.target.value })}
        placeholder="Açıklama ekle..."
        className="w-full text-center text-xs text-[var(--text-muted)] bg-transparent border-none outline-none mt-1.5"
      />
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
            attrs: { src: attrs.src, alt: attrs.alt || '' },
          });
        },
    };
  },
});

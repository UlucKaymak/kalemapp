import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React from 'react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import { ExternalLink, Paperclip, Trash2 } from 'lucide-react';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fileAttachment: {
      insertFileAttachment: (attrs: {
        src: string;
        name: string;
      }) => ReturnType;
    };
  }
}

const FileAttachmentView: React.FC<NodeViewProps> = ({ node, deleteNode }) => {
  const { openAsset } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const src = String(node.attrs.src || '');
  const rawName = String(node.attrs.name || '');
  const name =
    rawName && !(isEn && rawName === 'Dosya' && !src)
      ? rawName
      : src.split('/').pop() || (isEn ? 'File' : 'Dosya');

  return (
    <NodeViewWrapper className="my-2 select-none" contentEditable={false}>
      <div
        onClick={() => openAsset(src)}
        className="group flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-[var(--vsc-border)] bg-[var(--notion-callout-bg)] hover:border-[var(--accent)] transition cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <Paperclip size={15} />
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

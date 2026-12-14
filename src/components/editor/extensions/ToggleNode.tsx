import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React, { useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { ChevronRight } from 'lucide-react';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    toggle: {
      insertToggle: (attrs?: { summary?: string }) => ReturnType;
    };
  }
}

const ToggleView: React.FC<NodeViewProps> = ({ node, updateAttributes }) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [open, setOpen] = useState(true);
  const summary = String(node.attrs.summary ?? '');
  const blockColor = node.attrs.blockColor ? String(node.attrs.blockColor) : undefined;
  const blockBg = node.attrs.blockBg ? String(node.attrs.blockBg) : undefined;

  return (
    <NodeViewWrapper
      className="terracota-toggle"
      data-block-color={blockColor}
      data-block-bg={blockBg}
    >
      <div className="flex items-center gap-1.5 select-none" contentEditable={false}>
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="w-6 h-6 rounded hover:bg-[var(--notion-hover)] flex items-center justify-center transition cursor-pointer text-[var(--text-primary)] shrink-0"
          title={open ? (isEn ? 'Collapse' : 'Daralt') : isEn ? 'Expand' : 'Genişlet'}
        >
          <ChevronRight
            size={14}
            className="transition-transform duration-150"
            style={{ transform: open ? 'rotate(90deg)' : 'rotate(0deg)' }}
          />
        </button>
        <input
          type="text"
          value={summary}
          onChange={(e) => updateAttributes({ summary: e.target.value })}
          className="bg-transparent border-none outline-none font-medium text-[16px] flex-1 text-[var(--text-primary)]"
          placeholder={isEn ? 'Toggle title...' : 'Toggle başlığı...'}
        />
      </div>
      <div
        className="pl-7 pt-1"
        style={{ display: open ? 'block' : 'none' }}
      >
        <NodeViewContent />
      </div>
    </NodeViewWrapper>
  );
};

export const ToggleNode = Node.create({
  name: 'toggle',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      summary: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-summary') || '',
        renderHTML: (attrs) => ({ 'data-summary': attrs.summary }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="toggle"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'toggle', class: 'terracota-toggle' }),
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ToggleView);
  },

  addCommands() {
    return {
      insertToggle:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: { summary: attrs?.summary ?? '' },
            content: [{ type: 'paragraph' }],
          });
        },
    };
  },
});

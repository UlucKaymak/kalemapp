import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React from 'react';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      setCallout: (attrs?: { calloutType?: string; title?: string }) => ReturnType;
    };
  }
}

const CALLOUT_META: Record<string, { emoji: string; label: string }> = {
  note: { emoji: '💡', label: 'Not' },
  tip: { emoji: '🌿', label: 'İpucu' },
  info: { emoji: 'ℹ️', label: 'Bilgi' },
  warning: { emoji: '⚠️', label: 'Uyarı' },
};

const CALLOUT_ORDER = ['note', 'tip', 'info', 'warning'];

const CalloutView: React.FC<NodeViewProps> = ({ node, updateAttributes }) => {
  const calloutType = String(node.attrs.calloutType || 'note');
  const title = String(node.attrs.title || '');
  const meta = CALLOUT_META[calloutType] || CALLOUT_META.note;

  const cycleType = () => {
    const idx = CALLOUT_ORDER.indexOf(calloutType);
    const nextType = CALLOUT_ORDER[(idx + 1) % CALLOUT_ORDER.length];
    updateAttributes({
      calloutType: nextType,
      title: title === meta.label ? CALLOUT_META[nextType].label : title,
    });
  };

  return (
    <NodeViewWrapper
      className="terracota-callout"
      data-callout-type={calloutType}
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          contentEditable={false}
          onClick={cycleType}
          title="Callout rengini / ikonunu değiştir"
          className="text-xl leading-none mt-0.5 w-7 h-7 rounded hover:bg-[var(--notion-hover)] flex items-center justify-center shrink-0 cursor-pointer select-none transition"
        >
          {meta.emoji}
        </button>
        <div className="flex-1 min-w-0">
          {title && (
            <input
              type="text"
              contentEditable={false}
              value={title}
              onChange={(e) => updateAttributes({ title: e.target.value })}
              className="w-full bg-transparent border-none outline-none font-semibold text-[15px] text-[var(--text-primary)] mb-0.5"
              placeholder="Başlık..."
            />
          )}
          <div className="text-[15.5px] leading-relaxed">
            <NodeViewContent />
          </div>
        </div>
      </div>
    </NodeViewWrapper>
  );
};

export const CalloutNode = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      calloutType: {
        default: 'note',
        parseHTML: (el) => el.getAttribute('data-callout-type') || 'note',
        renderHTML: (attrs) => ({ 'data-callout-type': attrs.calloutType }),
      },
      title: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-title') || '',
        renderHTML: (attrs) => ({ 'data-title': attrs.title }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'callout', class: 'terracota-callout' }),
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutView);
  },

  addCommands() {
    return {
      setCallout:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              calloutType: attrs?.calloutType || 'note',
              title: attrs?.title || '',
            },
            content: [{ type: 'paragraph' }],
          });
        },
    };
  },
});

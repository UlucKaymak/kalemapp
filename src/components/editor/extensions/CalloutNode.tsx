import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React, { useState } from 'react';
import { AlertTriangle, Info, Leaf, Lightbulb, type LucideIcon } from 'lucide-react';

const TR_SHORT_MONTHS = [
  'Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz',
  'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara',
];

function formatCalloutTitle(raw: string): string {
  return raw.replace(
    /@\[([^\]]+)\]\((date|member|base):([^)]+)\)/g,
    (_m, label: string, kind: string, id: string) => {
      if (kind === 'date') {
        const match = id.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (match) {
          const month = TR_SHORT_MONTHS[Number(match[2]) - 1] || match[2];
          return `@${Number(match[3])} ${month} ${match[1]}`;
        }
        return `@${label.trim()}`;
      }
      if (kind === 'base') return label.trim();
      return `@${label.trim()}`;
    }
  );
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      setCallout: (attrs?: { calloutType?: string; title?: string }) => ReturnType;
    };
  }
}

const CALLOUT_META: Record<string, { Icon: LucideIcon; label: string }> = {
  note: { Icon: Lightbulb, label: 'Not' },
  tip: { Icon: Leaf, label: 'İpucu' },
  info: { Icon: Info, label: 'Bilgi' },
  warning: { Icon: AlertTriangle, label: 'Uyarı' },
};

const CALLOUT_ORDER = ['note', 'tip', 'info', 'warning'];

const CalloutView: React.FC<NodeViewProps> = ({ node, updateAttributes }) => {
  const calloutType = String(node.attrs.calloutType || 'note');
  const title = String(node.attrs.title || '');
  const blockColor = node.attrs.blockColor ? String(node.attrs.blockColor) : undefined;
  const blockBg = node.attrs.blockBg ? String(node.attrs.blockBg) : undefined;
  const meta = CALLOUT_META[calloutType] || CALLOUT_META.note;
  const [editingTitle, setEditingTitle] = useState(false);

  const cycleType = () => {
    const idx = CALLOUT_ORDER.indexOf(calloutType);
    const nextType = CALLOUT_ORDER[(idx + 1) % CALLOUT_ORDER.length];
    updateAttributes({ calloutType: nextType });
  };

  return (
    <NodeViewWrapper
      className="terracota-callout"
      data-callout-type={calloutType}
      data-block-color={blockColor}
      data-block-bg={blockBg}
    >
      <div className="flex items-start gap-3">
        <button
          type="button"
          contentEditable={false}
          onClick={cycleType}
          title="Callout stilini değiştir"
          className="w-7 h-7 rounded-md hover:bg-[var(--notion-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer select-none transition outline-none"
        >
          <meta.Icon size={16} strokeWidth={1.8} />
        </button>
        <div className="flex-1 min-w-0 pt-0.5">
          {title &&
            (editingTitle ? (
              <input
                autoFocus
                type="text"
                contentEditable={false}
                value={title}
                onChange={(e) => updateAttributes({ title: e.target.value })}
                onBlur={() => setEditingTitle(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'Escape') {
                    e.currentTarget.blur();
                  }
                }}
                className="w-full bg-transparent border-none outline-none font-semibold text-[15px] text-[var(--text-primary)] mb-1"
                placeholder="Başlık..."
              />
            ) : (
              <div
                contentEditable={false}
                onClick={() => setEditingTitle(true)}
                className="font-semibold text-[15px] text-[var(--text-primary)] mb-1 cursor-text"
              >
                {formatCalloutTitle(title)}
              </div>
            ))}
          <div className="text-[15.5px] leading-[1.55] min-h-[24px]">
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
        ({ chain, state }) => {
          const insertPos = state.selection.from;
          return chain()
            .insertContent({
              type: this.name,
              attrs: {
                calloutType: attrs?.calloutType || 'note',
                title: attrs?.title || '',
              },
              content: [{ type: 'paragraph' }],
            })
            .setTextSelection(insertPos + 2)
            .run();
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      // Shift+Enter or Mod+Enter exits cleanly below the callout
      'Mod-Enter': () => {
        if (!this.editor.isActive('callout')) return false;
        const { $from } = this.editor.state.selection;
        for (let d = $from.depth; d > 0; d--) {
          if ($from.node(d).type.name === 'callout') {
            const after = $from.after(d);
            return this.editor
              .chain()
              .insertContentAt(after, { type: 'paragraph' })
              .setTextSelection(after + 1)
              .run();
          }
        }
        return false;
      },
    };
  },
});

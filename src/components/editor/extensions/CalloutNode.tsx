import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React from 'react';
import { Flame, Info, Lightbulb, AlertTriangle } from 'lucide-react';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      setCallout: (attrs?: { calloutType?: string; title?: string }) => ReturnType;
    };
  }
}

const CALLOUT_META: Record<
  string,
  { label: string; icon: React.ComponentType<{ size?: number; className?: string }>; color: string }
> = {
  note: { label: 'Not', icon: Flame, color: 'var(--accent)' },
  info: { label: 'Bilgi', icon: Info, color: 'var(--slate)' },
  tip: { label: 'İpucu', icon: Lightbulb, color: 'var(--sage)' },
  warning: { label: 'Uyarı', icon: AlertTriangle, color: 'var(--ochre)' },
};

const CALLOUT_ORDER = ['note', 'tip', 'info', 'warning'];

const CalloutView: React.FC<NodeViewProps> = ({ node, updateAttributes }) => {
  const calloutType = String(node.attrs.calloutType || 'note');
  const title = String(node.attrs.title || CALLOUT_META[calloutType]?.label || 'Not');
  const meta = CALLOUT_META[calloutType] || CALLOUT_META.note;
  const Icon = meta.icon;

  const cycleType = () => {
    const idx = CALLOUT_ORDER.indexOf(calloutType);
    const nextType = CALLOUT_ORDER[(idx + 1) % CALLOUT_ORDER.length];
    updateAttributes({
      calloutType: nextType,
      title:
        title === meta.label ? CALLOUT_META[nextType].label : title,
    });
  };

  return (
    <NodeViewWrapper
      className="terracota-callout"
      data-callout-type={calloutType}
    >
      <div className="flex items-center gap-2 mb-1.5 select-none" contentEditable={false}>
        <button
          type="button"
          onClick={cycleType}
          title="Callout türünü değiştir"
          className="p-1 rounded-md hover:opacity-80 transition cursor-pointer flex items-center justify-center"
          style={{ color: meta.color }}
        >
          <Icon size={16} />
        </button>
        <input
          type="text"
          value={title}
          onChange={(e) => updateAttributes({ title: e.target.value })}
          className="bg-transparent border-none outline-none font-semibold text-sm flex-1"
          style={{ color: meta.color }}
          placeholder="Callout başlığı..."
        />
        <span
          className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded opacity-65 font-medium"
          style={{ color: meta.color }}
        >
          {meta.label}
        </span>
      </div>
      <div className="pl-7 text-[15px]">
        <NodeViewContent />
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
        default: 'Not',
        parseHTML: (el) => el.getAttribute('data-title') || 'Not',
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
              title: attrs?.title || 'Not',
            },
            content: [{ type: 'paragraph' }],
          });
        },
    };
  },
});

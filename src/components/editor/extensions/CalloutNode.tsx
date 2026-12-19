import { InputRule, Node, mergeAttributes } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppIcon, type AppIconName } from '@/components/common/AppIcon';
import { IconPickerPopover } from '@/components/common/IconPickerPopover';
import { useDismissable } from '@/hooks/useDismissable';
import { useI18n } from '@/lib/i18n';
import type { ResolvedLocale } from '@shared/types';

const TR_SHORT_MONTHS = [
  'Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz',
  'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara',
];

const EN_SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function formatCalloutTitle(raw: string, locale: ResolvedLocale = 'tr'): string {
  const months = locale === 'en' ? EN_SHORT_MONTHS : TR_SHORT_MONTHS;
  return raw.replace(
    /@\[([^\]]+)\]\((date|member|base):([^)]+)\)/g,
    (_m, label: string, kind: string, id: string) => {
      if (kind === 'date') {
        const match = id.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (match) {
          const month = months[Number(match[2]) - 1] || match[2];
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
      setCallout: (attrs?: {
        calloutType?: string;
        icon?: string;
        title?: string;
      }) => ReturnType;
    };
  }
}

const DEFAULT_ICON_BY_TYPE: Record<string, AppIconName> = {
  note: 'lightbulb',
  tip: 'leaf',
  info: 'info',
  warning: 'alert-triangle',
};

const CalloutView: React.FC<NodeViewProps> = ({ node, updateAttributes }) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const calloutType = String(node.attrs.calloutType || 'note');
  const iconAttr = String(node.attrs.icon || '');
  const title = String(node.attrs.title || '');
  const blockColor = node.attrs.blockColor ? String(node.attrs.blockColor) : undefined;
  const blockBg = node.attrs.blockBg ? String(node.attrs.blockBg) : undefined;
  const effectiveIcon =
    iconAttr || DEFAULT_ICON_BY_TYPE[calloutType] || 'lightbulb';

  const [editingTitle, setEditingTitle] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  const closePicker = useCallback(() => {
    setPickerOpen(false);
  }, []);
  useDismissable(pickerOpen, closePicker, popRef);

  useEffect(() => {
    if (!pickerOpen || !btnRef.current) return;
    const width = 336;
    const height = 370;
    const update = () => {
      if (!btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const top =
        rect.bottom + height + 10 > window.innerHeight
          ? Math.max(10, rect.top - height - 6)
          : rect.bottom + 6;
      const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 10);
      setCoords({ top, left });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [pickerOpen]);

  return (
    <NodeViewWrapper
      className="terracota-callout"
      data-callout-type={calloutType}
      data-block-color={blockColor}
      data-block-bg={blockBg}
    >
      <div className="flex items-start gap-3">
        <button
          ref={btnRef}
          type="button"
          contentEditable={false}
          onClick={(e) => {
            e.stopPropagation();
            setPickerOpen((v) => !v);
          }}
          title={isEn ? 'Change icon / emoji' : 'İkon / Emoji değiştir'}
          className="w-7 h-7 rounded-md hover:bg-[var(--kalem-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer select-none transition outline-none"
        >
          <AppIcon icon={effectiveIcon} fallback="lightbulb" size={16} strokeWidth={1.8} />
        </button>

        {pickerOpen &&
          coords &&
          createPortal(
            <div
              ref={popRef}
              contentEditable={false}
              style={{
                top: coords.top,
                left: coords.left,
              }}
              className="fixed z-[165]"
            >
              <IconPickerPopover
                currentIcon={iconAttr || undefined}
                onSelect={(iconValue) => {
                  updateAttributes({ icon: iconValue });
                  closePicker();
                }}
                onClear={
                  iconAttr
                    ? () => {
                        updateAttributes({ icon: '' });
                        closePicker();
                      }
                    : undefined
                }
                clearLabel={isEn ? 'Reset' : 'Sıfırla'}
              />
            </div>,
            document.body
          )}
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
                placeholder={isEn ? 'Title...' : 'Başlık...'}
              />
            ) : (
              <div
                contentEditable={false}
                onClick={() => setEditingTitle(true)}
                className="font-semibold text-[15px] text-[var(--text-primary)] mb-1 cursor-text"
              >
                {formatCalloutTitle(title, locale)}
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
      icon: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-callout-icon') || '',
        renderHTML: (attrs) =>
          attrs.icon ? { 'data-callout-icon': attrs.icon } : {},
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
                icon: attrs?.icon || '',
                title: attrs?.title || '',
              },
              content: [{ type: 'paragraph' }],
            })
            .setTextSelection(insertPos + 2)
            .run();
        },
    };
  },

  addInputRules() {
    return [
      // `> [!note] `, `> [!tip] `, `> [!info] `, `> [!warning] `, `> [!caution] `, `> [!important] `
      new InputRule({
        find: /^\[!(note|tip|info|warning|caution|important)\]\s$/i,
        handler: ({ state, range, match }) => {
          const { $from } = state.selection;
          if ($from.parent.type.name !== 'paragraph' || $from.depth < 2) return null;
          const parentBlockquote = $from.node($from.depth - 1);
          if (parentBlockquote.type.name !== 'blockquote' || parentBlockquote.childCount !== 1) {
            return null;
          }
          const calloutType = (match[1] || 'note').toLowerCase();
          const paragraphType = state.schema.nodes.paragraph;
          if (!paragraphType) return null;

          const bqFrom = $from.before($from.depth - 1);
          const bqTo = $from.after($from.depth - 1);
          const tr = state.tr;
          tr.delete(range.from, range.to);
          const mappedTo = tr.mapping.map(bqTo);
          const calloutNode = this.type.create(
            { calloutType, icon: '', title: '' },
            paragraphType.create()
          );
          tr.replaceWith(bqFrom, mappedTo, calloutNode);
          tr.setSelection(
            TextSelection.near(tr.doc.resolve(Math.min(bqFrom + 2, tr.doc.content.size)))
          );
        },
      }),
    ];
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

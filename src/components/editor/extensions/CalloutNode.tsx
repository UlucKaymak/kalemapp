import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AppIcon,
  CALLOUT_ICON_PRESETS,
  type AppIconName,
} from '@/components/common/AppIcon';
import { useDismissable } from '@/hooks/useDismissable';
import { Search } from 'lucide-react';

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
  const calloutType = String(node.attrs.calloutType || 'note');
  const iconAttr = String(node.attrs.icon || '');
  const title = String(node.attrs.title || '');
  const blockColor = node.attrs.blockColor ? String(node.attrs.blockColor) : undefined;
  const blockBg = node.attrs.blockBg ? String(node.attrs.blockBg) : undefined;
  const effectiveIcon: AppIconName =
    (iconAttr as AppIconName) || DEFAULT_ICON_BY_TYPE[calloutType] || 'lightbulb';

  const [editingTitle, setEditingTitle] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [iconQuery, setIconQuery] = useState('');
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  const closePicker = useCallback(() => {
    setPickerOpen(false);
    setIconQuery('');
  }, []);
  useDismissable(pickerOpen, closePicker, popRef);

  useEffect(() => {
    if (!pickerOpen || !btnRef.current) return;
    const width = 264;
    const update = () => {
      if (!btnRef.current) return;
      const rect = btnRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const estH = 210;
      const top =
        spaceBelow < estH && rect.top > estH
          ? Math.max(8, rect.top - estH - 6)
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

  const filteredIcons = useMemo(() => {
    const q = iconQuery.trim().toLowerCase();
    if (!q) return CALLOUT_ICON_PRESETS;
    return CALLOUT_ICON_PRESETS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.name.toLowerCase().includes(q)
    );
  }, [iconQuery]);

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
          title="İkon seç"
          className="w-7 h-7 rounded-md hover:bg-[var(--notion-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer select-none transition outline-none"
        >
          <AppIcon icon={effectiveIcon} fallback="lightbulb" size={16} strokeWidth={1.8} />
        </button>

        {pickerOpen &&
          coords &&
          createPortal(
            <div
              ref={popRef}
              contentEditable={false}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              style={{
                top: coords.top,
                left: coords.left,
                width: 264,
                boxShadow: 'var(--shadow-lg)',
              }}
              className="fixed z-[150] rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-2.5 text-xs select-none notion-font-sans"
            >
              <div className="flex items-center justify-between gap-2 pb-2 mb-1.5 border-b border-[var(--vsc-border)]">
                <div className="flex-1 flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-bg)]/50">
                  <Search size={11} className="text-[var(--text-muted)] shrink-0" />
                  <input
                    autoFocus
                    type="text"
                    value={iconQuery}
                    onChange={(e) => setIconQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') closePicker();
                    }}
                    placeholder="İkon ara..."
                    className="flex-1 min-w-0 bg-transparent text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                  />
                </div>
                {iconAttr && (
                  <button
                    type="button"
                    onClick={() => {
                      updateAttributes({ icon: '' });
                      closePicker();
                    }}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] px-1 cursor-pointer outline-none shrink-0"
                    title="Varsayılan ikona dön"
                  >
                    Sıfırla
                  </button>
                )}
              </div>

              {filteredIcons.length === 0 ? (
                <div className="py-4 text-center text-[11px] text-[var(--text-muted)]">
                  İkon bulunamadı.
                </div>
              ) : (
                <div className="grid grid-cols-6 gap-1">
                  {filteredIcons.map((item) => {
                    const selected = effectiveIcon === item.name;
                    return (
                      <button
                        key={item.name}
                        type="button"
                        title={item.label}
                        onClick={() => {
                          updateAttributes({ icon: item.name });
                          closePicker();
                        }}
                        className={`h-8 rounded-md flex items-center justify-center transition cursor-pointer outline-none ${
                          selected
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent)]/60'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <AppIcon icon={item.name} size={15} />
                      </button>
                    );
                  })}
                </div>
              )}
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

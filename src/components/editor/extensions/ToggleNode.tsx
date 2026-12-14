import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React, { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { ChevronRight } from 'lucide-react';

export const TOGGLE_ALL_EVENT = 'kalem:toggle-all';
export const TOGGLE_ONE_EVENT = 'kalem:toggle-one';

/**
 * Notion `Cmd+Opt+T` / `Ctrl+Alt+T`: Expand all toggles if any are closed,
 * otherwise collapse all toggles inside the given editor root.
 */
export function toggleAllTogglesInDom(rootEl: HTMLElement | null | undefined): boolean {
  if (!rootEl) return false;
  const toggles = Array.from(rootEl.querySelectorAll<HTMLElement>('[data-toggle-open]'));
  if (toggles.length === 0) return false;
  const anyClosed = toggles.some((el) => el.getAttribute('data-toggle-open') === 'false');
  rootEl.dispatchEvent(
    new CustomEvent(TOGGLE_ALL_EVENT, {
      detail: { open: anyClosed },
      bubbles: false,
    })
  );
  return true;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    toggle: {
      insertToggle: (attrs?: { summary?: string }) => ReturnType;
    };
  }
}

const ToggleView: React.FC<NodeViewProps> = ({ node, updateAttributes, editor, getPos }) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [open, setOpen] = useState(true);
  const summary = String(node.attrs.summary ?? '');
  const blockColor = node.attrs.blockColor ? String(node.attrs.blockColor) : undefined;
  const blockBg = node.attrs.blockBg ? String(node.attrs.blockBg) : undefined;

  useEffect(() => {
    const viewDom = editor?.view?.dom;
    if (!viewDom) return;

    const onToggleAll = (ev: Event) => {
      const detail = (ev as CustomEvent<{ open?: boolean }>).detail;
      if (typeof detail?.open === 'boolean') {
        setOpen(detail.open);
      }
    };

    const onToggleOne = (ev: Event) => {
      const detail = (ev as CustomEvent<{ pos?: number }>).detail;
      const myPos = typeof getPos === 'function' ? getPos() : -1;
      if (typeof detail?.pos === 'number' && detail.pos === myPos) {
        setOpen((prev) => !prev);
      }
    };

    viewDom.addEventListener(TOGGLE_ALL_EVENT, onToggleAll);
    viewDom.addEventListener(TOGGLE_ONE_EVENT, onToggleOne);
    return () => {
      viewDom.removeEventListener(TOGGLE_ALL_EVENT, onToggleAll);
      viewDom.removeEventListener(TOGGLE_ONE_EVENT, onToggleOne);
    };
  }, [editor, getPos]);

  const focusInsideToggle = () => {
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos === 'number' && editor && !editor.isDestroyed) {
      editor.chain().focus().setTextSelection(Math.min(pos + 2, editor.state.doc.content.size)).run();
    }
  };

  return (
    <NodeViewWrapper
      className="terracota-toggle"
      data-block-color={blockColor}
      data-block-bg={blockBg}
      data-toggle-open={open ? 'true' : 'false'}
    >
      <div className="flex items-center gap-1.5 select-none" contentEditable={false}>
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="w-6 h-6 rounded hover:bg-[var(--notion-hover)] flex items-center justify-center transition cursor-pointer text-[var(--text-primary)] shrink-0"
          title={open ? (isEn ? 'Collapse (⌘↵)' : 'Daralt (⌘↵)') : isEn ? 'Expand (⌘↵)' : 'Genişlet (⌘↵)'}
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
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              setOpen((prev) => !prev);
              return;
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (!open) setOpen(true);
              window.requestAnimationFrame(focusInsideToggle);
              return;
            }
            if (e.key === 'ArrowDown' && open) {
              e.preventDefault();
              focusInsideToggle();
            }
          }}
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

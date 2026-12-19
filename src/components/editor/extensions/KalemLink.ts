import Link from '@tiptap/extension-link';
import { InputRule, mergeAttributes } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { classifyHrefKind } from '@shared/linkKind';

const MARKDOWN_LINK_INPUT_RE = /(?:^|[^!])(\[([^\]\n]+)\]\(([^)\s\n]+)\))$/;

/**
 * Custom TipTap Link mark that stamps `data-link-type` (`web` | `page` | `toc` | `base` | `mail` | `file`)
 * onto every rendered `<a>` element so CSS renders a crisp, theme-aware vector icon
 * (World/Globe for browser links, Page for internal pages, ListTree for TOC/in-page anchors, etc.)
 * without interfering with ProseMirror cursor movement, selection, or copy/paste.
 */
export const KalemLink = Link.extend({
  addInputRules() {
    const parentRules = this.parent?.() ?? [];
    return [
      ...parentRules,
      new InputRule({
        find: MARKDOWN_LINK_INPUT_RE,
        handler: ({ state, range, match }) => {
          const fullToken = match[1];
          const label = match[2];
          const href = match[3];
          if (!fullToken || !label || !href) return null;
          if (state.selection.$from.parent.type.name === 'codeBlock') return null;

          const start = range.to - fullToken.length;
          const linkMark = this.type.create({ href });
          const tr = state.tr;
          tr.replaceWith(start, range.to, state.schema.text(label, [linkMark]));
          const endPos = start + label.length;
          tr.setSelection(TextSelection.create(tr.doc, endPos));
          tr.removeStoredMark(this.type);
        },
      }),
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const href = typeof HTMLAttributes.href === 'string' ? HTMLAttributes.href : '';
    const linkKind = classifyHrefKind(href);
    const merged = mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
      'data-link-type': linkKind,
    });
    // Strip target="_blank" for in-page / vault-internal links so semantics stay clean
    if (linkKind === 'toc' || linkKind === 'page' || linkKind === 'base') {
      delete merged.target;
    }
    return ['a', merged, 0];
  },
});

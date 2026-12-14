import Link from '@tiptap/extension-link';
import { mergeAttributes } from '@tiptap/core';
import { classifyHrefKind } from '@shared/linkKind';

/**
 * Custom TipTap Link mark that stamps `data-link-type` (`web` | `page` | `toc` | `base` | `mail` | `file`)
 * onto every rendered `<a>` element so CSS renders a crisp, theme-aware vector icon
 * (World/Globe for browser links, Page for internal pages, ListTree for TOC/in-page anchors, etc.)
 * without interfering with ProseMirror cursor movement, selection, or copy/paste.
 */
export const KalemLink = Link.extend({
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

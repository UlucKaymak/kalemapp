import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';

const INLINE_TAG_PLUGIN_KEY = new PluginKey('terracotaInlineTag');

// Matches #tag at start of text or after whitespace / opening delimiter.
// Supports Turkish characters, numbers, hyphens, underscores, and nested /tags.
export const INLINE_TAG_REGEX =
  /(^|[\s([{"'“‘])(#([a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_][a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_/-]{0,40}))(?=$|[\s.,;:!?)}\]'"”’])/g;

export function isValidInlineTag(tagName: string): boolean {
  if (!tagName) return false;
  // Must not start or end with a slash
  if (tagName.startsWith('/') || tagName.endsWith('/')) return false;
  // Must contain at least one letter (avoid matching #1, #2026)
  if (!/[a-zA-ZğüşöçıİĞÜŞÖÇ]/.test(tagName)) return false;
  // Skip 6- or 8-digit hex color codes that contain digits (e.g., #1f1c14, #fef08a)
  if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(tagName) && /\d/.test(tagName)) {
    return false;
  }
  return true;
}

function buildTagDecorations(doc: PMNode): DecorationSet {
  const decorations: Decoration[] = [];

  doc.descendants((node, pos) => {
    // Skip fenced code blocks completely
    if (node.type.name === 'codeBlock') {
      return false;
    }

    if (!node.isText || !node.text) {
      return;
    }

    // Skip inline code spans and URL links
    if (
      node.marks.some(
        (m) => m.type.name === 'code' || m.type.name === 'link'
      )
    ) {
      return;
    }

    const text = node.text;
    INLINE_TAG_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = INLINE_TAG_REGEX.exec(text)) !== null) {
      const prefix = match[1];
      const fullTag = match[2]; // includes leading #
      const tagName = match[3]; // without #

      if (!isValidInlineTag(tagName)) continue;

      const from = pos + match.index + prefix.length;
      const to = from + fullTag.length;

      const isEn = typeof document !== 'undefined' && document.documentElement.lang === 'en';
      decorations.push(
        Decoration.inline(from, to, {
          class: 'terracota-inline-tag',
          'data-tag': tagName.toLowerCase(),
          title: isEn
            ? `Tag: #${tagName} (⌘+Click to open tags)`
            : `Etiket: #${tagName} (⌘+Tık ile etiketleri aç)`,
        })
      );
    }
  });

  return DecorationSet.create(doc, decorations);
}

export const InlineTagExtension = Extension.create({
  name: 'inlineTag',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: INLINE_TAG_PLUGIN_KEY,
        state: {
          init: (_config, state) => buildTagDecorations(state.doc),
          apply: (tr, oldDecorations) => {
            if (!tr.docChanged) return oldDecorations;
            return buildTagDecorations(tr.doc);
          },
        },
        props: {
          decorations(state) {
            return INLINE_TAG_PLUGIN_KEY.getState(state) as DecorationSet | undefined;
          },
        },
      }),
    ];
  },
});

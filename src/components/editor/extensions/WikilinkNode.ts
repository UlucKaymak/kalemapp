import { Node, mergeAttributes, nodeInputRule } from '@tiptap/core';

export interface WikilinkOptions {
  onNavigate?: (target: string) => void;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    wikilink: {
      insertWikilink: (attrs: { target: string; label?: string }) => ReturnType;
    };
  }
}

export const WikilinkNode = Node.create<WikilinkOptions>({
  name: 'wikilink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return {
      onNavigate: undefined,
    };
  },

  addAttributes() {
    return {
      target: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-target') || el.textContent || '',
        renderHTML: (attrs) => ({ 'data-target': attrs.target }),
      },
      label: {
        default: '',
        parseHTML: (el) =>
          el.getAttribute('data-label') || el.getAttribute('data-target') || el.textContent || '',
        renderHTML: (attrs) => ({ 'data-label': attrs.label || attrs.target }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="wikilink"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const display = node.attrs.label || node.attrs.target;
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'wikilink',
        class: 'terracota-wikilink',
        title: `Notu aç: ${node.attrs.target}`,
      }),
      display,
    ];
  },

  addCommands() {
    return {
      insertWikilink:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent([
            {
              type: this.name,
              attrs: {
                target: attrs.target,
                label: attrs.label || attrs.target,
              },
            },
            { type: 'text', text: ' ' },
          ]);
        },
    };
  },

  addInputRules() {
    return [
      nodeInputRule({
        find: /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/,
        type: this.type,
        getAttributes: (match) => {
          const target = (match[1] || '').trim();
          const label = (match[2] || target).trim();
          return { target, label };
        },
      }),
    ];
  },
});

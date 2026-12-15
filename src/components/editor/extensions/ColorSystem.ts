import { Extension, Mark, mergeAttributes } from '@tiptap/core';

export type KalemColorId =
  | 'default'
  | 'gray'
  | 'brown'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'purple'
  | 'pink'
  | 'red';

export interface KalemColorDef {
  id: KalemColorId;
  labelTr: string;
  labelEn: string;
  textVar: string;
  bgVar: string;
}

export const KALEM_COLORS: KalemColorDef[] = [
  { id: 'default', labelTr: 'Varsayılan', labelEn: 'Default', textVar: 'var(--text-primary)', bgVar: 'transparent' },
  { id: 'gray', labelTr: 'Gri', labelEn: 'Gray', textVar: 'var(--kalem-fg-gray)', bgVar: 'var(--kalem-bg-gray)' },
  { id: 'brown', labelTr: 'Kahverengi', labelEn: 'Brown', textVar: 'var(--kalem-fg-brown)', bgVar: 'var(--kalem-bg-brown)' },
  { id: 'orange', labelTr: 'Turuncu', labelEn: 'Orange', textVar: 'var(--kalem-fg-orange)', bgVar: 'var(--kalem-bg-orange)' },
  { id: 'yellow', labelTr: 'Sarı', labelEn: 'Yellow', textVar: 'var(--kalem-fg-yellow)', bgVar: 'var(--kalem-bg-yellow)' },
  { id: 'green', labelTr: 'Yeşil', labelEn: 'Green', textVar: 'var(--kalem-fg-green)', bgVar: 'var(--kalem-bg-green)' },
  { id: 'blue', labelTr: 'Mavi', labelEn: 'Blue', textVar: 'var(--kalem-fg-blue)', bgVar: 'var(--kalem-bg-blue)' },
  { id: 'purple', labelTr: 'Mor', labelEn: 'Purple', textVar: 'var(--kalem-fg-purple)', bgVar: 'var(--kalem-bg-purple)' },
  { id: 'pink', labelTr: 'Pembe', labelEn: 'Pink', textVar: 'var(--kalem-fg-pink)', bgVar: 'var(--kalem-bg-pink)' },
  { id: 'red', labelTr: 'Kırmızı', labelEn: 'Red', textVar: 'var(--kalem-fg-red)', bgVar: 'var(--kalem-bg-red)' },
];

export const VALID_KALEM_COLORS = new Set<string>(
  KALEM_COLORS.filter((c) => c.id !== 'default').map((c) => c.id)
);

export const COLORABLE_BLOCK_TYPES = [
  'paragraph',
  'heading',
  'blockquote',
  'callout',
  'toggle',
  'bulletList',
  'orderedList',
  'taskList',
  'bulletItem',
  'orderedItem',
  'todoItem',
];

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    textColor: {
      setTextColor: (color: KalemColorId) => ReturnType;
      unsetTextColor: () => ReturnType;
    };
    textBg: {
      setTextBg: (bg: KalemColorId) => ReturnType;
      unsetTextBg: () => ReturnType;
    };
    blockColor: {
      setBlockColorAtPos: (pos: number, color: KalemColorId) => ReturnType;
      setBlockBgAtPos: (pos: number, bg: KalemColorId) => ReturnType;
    };
  }
}

/**
 * Inline Text Foreground Color Mark (<span data-text-color="blue">)
 */
export const TextColorMark = Mark.create({
  name: 'textColor',

  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (el) => {
          const val = el.getAttribute('data-text-color');
          return val && VALID_KALEM_COLORS.has(val) ? val : null;
        },
        renderHTML: (attrs) => {
          if (!attrs.color || !VALID_KALEM_COLORS.has(attrs.color)) return {};
          return { 'data-text-color': attrs.color };
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-text-color]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setTextColor:
        (color) =>
        ({ commands }) => {
          if (!color || color === 'default') {
            return commands.unsetMark(this.name);
          }
          return commands.setMark(this.name, { color });
        },
      unsetTextColor:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },
});

/**
 * Inline Text Background Highlight Mark (<span data-bg-color="yellow">)
 */
export const TextBgMark = Mark.create({
  name: 'textBg',

  addAttributes() {
    return {
      bg: {
        default: null,
        parseHTML: (el) => {
          const val = el.getAttribute('data-bg-color');
          return val && VALID_KALEM_COLORS.has(val) ? val : null;
        },
        renderHTML: (attrs) => {
          if (!attrs.bg || !VALID_KALEM_COLORS.has(attrs.bg)) return {};
          return { 'data-bg-color': attrs.bg };
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-bg-color]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setTextBg:
        (bg) =>
        ({ commands }) => {
          if (!bg || bg === 'default') {
            return commands.unsetMark(this.name);
          }
          return commands.setMark(this.name, { bg });
        },
      unsetTextBg:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },
});

/**
 * Global Block Color Extension:
 * Adds `blockColor` and `blockBg` attributes to every major block node
 * (paragraphs, headings, callouts, toggles, blockquotes, lists, task lists).
 */
export const BlockColorExtension = Extension.create({
  name: 'blockColor',

  addGlobalAttributes() {
    return [
      {
        types: COLORABLE_BLOCK_TYPES,
        attributes: {
          blockColor: {
            default: null,
            parseHTML: (el) => {
              const val = el.getAttribute('data-block-color');
              return val && VALID_KALEM_COLORS.has(val) ? val : null;
            },
            renderHTML: (attrs) => {
              if (!attrs.blockColor || !VALID_KALEM_COLORS.has(attrs.blockColor)) {
                return {};
              }
              return { 'data-block-color': attrs.blockColor };
            },
          },
          blockBg: {
            default: null,
            parseHTML: (el) => {
              const val = el.getAttribute('data-block-bg');
              return val && VALID_KALEM_COLORS.has(val) ? val : null;
            },
            renderHTML: (attrs) => {
              if (!attrs.blockBg || !VALID_KALEM_COLORS.has(attrs.blockBg)) {
                return {};
              }
              return { 'data-block-bg': attrs.blockBg };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setBlockColorAtPos:
        (pos, color) =>
        ({ tr, dispatch }) => {
          const node = tr.doc.nodeAt(pos);
          if (!node || !COLORABLE_BLOCK_TYPES.includes(node.type.name)) {
            return false;
          }
          const nextVal = color === 'default' ? null : color;
          if (dispatch) {
            tr.setNodeMarkup(pos, undefined, {
              ...node.attrs,
              blockColor: nextVal,
            });
          }
          return true;
        },
      setBlockBgAtPos:
        (pos, bg) =>
        ({ tr, dispatch }) => {
          const node = tr.doc.nodeAt(pos);
          if (!node || !COLORABLE_BLOCK_TYPES.includes(node.type.name)) {
            return false;
          }
          const nextVal = bg === 'default' ? null : bg;
          if (dispatch) {
            tr.setNodeMarkup(pos, undefined, {
              ...node.attrs,
              blockBg: nextVal,
            });
          }
          return true;
        },
    };
  },
});

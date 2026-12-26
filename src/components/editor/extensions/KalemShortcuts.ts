import { Extension, InputRule, Mark, markInputRule, mergeAttributes } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import {
  duplicateTopLevelBlocks,
  getSelectedTopLevelBlockIndices,
  moveTopLevelBlocks,
} from '../blockOps';
import { TOGGLE_ONE_EVENT, toggleAllTogglesInDom } from './ToggleNode';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    underline: {
      setUnderline: () => ReturnType;
      toggleUnderline: () => ReturnType;
      unsetUnderline: () => ReturnType;
    };
    kalemShortcuts: {
      turnIntoToggle: () => ReturnType;
      moveCurrentBlockUp: () => ReturnType;
      moveCurrentBlockDown: () => ReturnType;
      duplicateCurrentBlock: () => ReturnType;
    };
  }
}

/**
 * Lightweight Kalem Underline Mark (`<u>text</u>`) with `Cmd/Ctrl + U`.
 */
export const UnderlineMark = Mark.create({
  name: 'underline',

  parseHTML() {
    return [
      { tag: 'u' },
      {
        style: 'text-decoration',
        consuming: false,
        getAttrs: (value) =>
          typeof value === 'string' && value.includes('underline') ? {} : false,
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['u', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setUnderline:
        () =>
        ({ commands }) =>
          commands.setMark(this.name),
      toggleUnderline:
        () =>
        ({ commands }) =>
          commands.toggleMark(this.name),
      unsetUnderline:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },

  addKeyboardShortcuts() {
    return {
      'Mod-u': () => this.editor.commands.toggleUnderline(),
    };
  },
});

export interface KalemShortcutsOptions {
  /** Called on `Cmd/Ctrl + K` when text is selected or caret is inside a link */
  onOpenLinkPopover?: () => boolean;
  /** Called on `Cmd/Ctrl + /` to open the block action menu for the current block */
  onOpenBlockMenu?: () => boolean;
  /** Called on `Escape` (when no popup is active) to select the current top-level block */
  onSelectCurrentBlock?: (blockIndex: number) => boolean;
  /** Called on `Cmd/Ctrl + Shift + H` to apply the last used color/highlight */
  onApplyLastColor?: () => boolean;
  /** Returns true when a floating popup (Slash, Wikilink, Mention, Tag) is open */
  isPopupOpen?: () => boolean;
  /** When true, top-level block 0 (mandatory leading H1) cannot be moved, duplicated, or turned into another block type */
  lockFirstBlock?: boolean;
}

const KALEM_SHORTCUTS_PLUGIN_KEY = new PluginKey('kalemKalemShortcuts');

/**
 * Matches Kalem's Turn-Into digit shortcut across macOS and Windows/Linux:
 * - macOS: `Cmd + Option + 0..9` (`event.code` Digit0..Digit9)
 * - Windows / Linux: `Ctrl + Shift + 0..9` (official Kalem) OR `Ctrl + Alt + 0..9`
 */
export function matchTurnIntoDigitEvent(event: {
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  code: string;
}): number | null {
  const digitMatch = event.code.match(/^Digit([0-9])$/);
  if (!digitMatch) return null;

  const isModAlt = (event.metaKey || event.ctrlKey) && event.altKey && !event.shiftKey;
  const isWinCtrlShift = event.ctrlKey && !event.metaKey && event.shiftKey && !event.altKey;

  if (!isModAlt && !isWinCtrlShift) return null;
  return Number(digitMatch[1]);
}

export function applyTurnIntoDigit(editor: import('@tiptap/core').Editor, digit: number): boolean {
  switch (digit) {
    case 0:
      return editor.chain().focus().setParagraph().run();
    case 1:
      return editor.chain().focus().toggleHeading({ level: 1 }).run();
    case 2:
      return editor.chain().focus().toggleHeading({ level: 2 }).run();
    case 3:
      return editor.chain().focus().toggleHeading({ level: 3 }).run();
    case 4:
      return editor.chain().focus().toggleTaskList().run();
    case 5:
      return editor.chain().focus().toggleBulletList().run();
    case 6:
      return editor.chain().focus().toggleOrderedList().run();
    case 7:
      return editor.chain().focus().turnIntoToggle().run();
    case 8:
      return editor.chain().focus().toggleCodeBlock().run();
    case 9:
      return editor.chain().focus().toggleBlockquote().run();
    default:
      return false;
  }
}

export const KalemShortcutsExtension = Extension.create<KalemShortcutsOptions>({
  name: 'kalemShortcuts',

  addOptions() {
    return {
      onOpenLinkPopover: undefined,
      onOpenBlockMenu: undefined,
      onSelectCurrentBlock: undefined,
      onApplyLastColor: undefined,
      isPopupOpen: undefined,
      lockFirstBlock: false,
    };
  },

  addCommands() {
    return {
      turnIntoToggle:
        () =>
        ({ state, tr, dispatch }) => {
          const toggleType = state.schema.nodes.toggle;
          const paragraphType = state.schema.nodes.paragraph;
          if (!toggleType || !paragraphType) return false;

          const { from, to, empty } = state.selection;
          if (empty) {
            const { $from } = state.selection;
            if ($from.depth < 1) return false;
            const parent = $from.parent;
            if (!parent.isTextblock) return false;

            const blockFrom = $from.before();
            const blockTo = $from.after();
            const summary = parent.textContent.trim();
            const toggleNode = toggleType.create(
              {
                summary,
                ...(parent.attrs?.blockColor ? { blockColor: parent.attrs.blockColor } : {}),
                ...(parent.attrs?.blockBg ? { blockBg: parent.attrs.blockBg } : {}),
              },
              paragraphType.create()
            );

            if (dispatch) {
              tr.replaceWith(blockFrom, blockTo, toggleNode);
              tr.setSelection(
                TextSelection.near(tr.doc.resolve(Math.min(blockFrom + 2, tr.doc.content.size)))
              );
              dispatch(tr.scrollIntoView());
            }
            return true;
          }

          const targets: { pos: number; node: import('@tiptap/pm/model').Node }[] = [];
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (node.type === toggleType) return false;
            if (node.isTextblock) {
              targets.push({ pos, node });
              return false;
            }
            return true;
          });
          if (targets.length === 0) return false;

          if (dispatch) {
            for (let i = targets.length - 1; i >= 0; i--) {
              const { pos, node } = targets[i];
              const summary = node.textContent.trim();
              const toggleNode = toggleType.create(
                {
                  summary,
                  ...(node.attrs?.blockColor ? { blockColor: node.attrs.blockColor } : {}),
                  ...(node.attrs?.blockBg ? { blockBg: node.attrs.blockBg } : {}),
                },
                paragraphType.create()
              );
              tr.replaceWith(pos, pos + node.nodeSize, toggleNode);
            }
            tr.setSelection(
              TextSelection.near(tr.doc.resolve(Math.min(targets[0].pos + 2, tr.doc.content.size)))
            );
            dispatch(tr.scrollIntoView());
          }
          return true;
        },

      moveCurrentBlockUp:
        () =>
        ({ state, dispatch }) => {
          const indices = getSelectedTopLevelBlockIndices(state);
          const result = moveTopLevelBlocks(state, indices, 'up', {
            lockFirstBlock: Boolean(this.options.lockFirstBlock),
          });
          if (!result) return false;
          if (dispatch) dispatch(result.tr.scrollIntoView());
          return true;
        },

      moveCurrentBlockDown:
        () =>
        ({ state, dispatch }) => {
          const indices = getSelectedTopLevelBlockIndices(state);
          const result = moveTopLevelBlocks(state, indices, 'down', {
            lockFirstBlock: Boolean(this.options.lockFirstBlock),
          });
          if (!result) return false;
          if (dispatch) dispatch(result.tr.scrollIntoView());
          return true;
        },

      duplicateCurrentBlock:
        () =>
        ({ state, dispatch }) => {
          const indices = getSelectedTopLevelBlockIndices(state);
          const result = duplicateTopLevelBlocks(state, indices, {
            lockFirstBlock: Boolean(this.options.lockFirstBlock),
          });
          if (!result) return false;
          if (dispatch) dispatch(result.tr.scrollIntoView());
          return true;
        },
    };
  },

  addInputRules() {
    const rules: InputRule[] = [
      // `>> ` at start of paragraph -> Toggle block (keeps `> ` for Markdown blockquote)
      new InputRule({
        find: /^>>\s$/,
        handler: ({ state, range }) => {
          const { $from } = state.selection;
          if ($from.parent.type.name !== 'paragraph') return null;
          const toggleType = state.schema.nodes.toggle;
          const paragraphType = state.schema.nodes.paragraph;
          if (!toggleType || !paragraphType) return null;

          const blockFrom = $from.before();
          const blockTo = $from.after();
          const tr = state.tr;
          tr.delete(range.from, range.to);
          const mappedTo = tr.mapping.map(blockTo);
          const toggleNode = toggleType.create({ summary: '' }, paragraphType.create());
          tr.replaceWith(blockFrom, mappedTo, toggleNode);
          tr.setSelection(
            TextSelection.near(tr.doc.resolve(Math.min(blockFrom + 2, tr.doc.content.size)))
          );
        },
      }),
      // Kalem Quote shortcut: `" ` at start of empty paragraph (handles both `"` and auto-paired `""`)
      new InputRule({
        find: /^"\s$/,
        handler: ({ state, range }) => {
          const { $from } = state.selection;
          if ($from.parent.type.name !== 'paragraph') return null;
          const blockquoteType = state.schema.nodes.blockquote;
          const paragraphType = state.schema.nodes.paragraph;
          if (!blockquoteType || !paragraphType) return null;

          const trailingText = $from.parent.textBetween(
            $from.parentOffset,
            $from.parent.content.size,
            undefined,
            '\ufffc'
          );
          // Only trigger when the paragraph is otherwise empty or only has the auto-paired closing `"`
          if (trailingText !== '' && trailingText !== '"') return null;

          const blockFrom = $from.before();
          const blockTo = $from.after();
          const tr = state.tr;
          tr.delete(range.from, range.to + (trailingText === '"' ? 1 : 0));
          const mappedTo = tr.mapping.map(blockTo);
          const quoteNode = blockquoteType.create(null, paragraphType.create());
          tr.replaceWith(blockFrom, mappedTo, quoteNode);
          tr.setSelection(
            TextSelection.near(tr.doc.resolve(Math.min(blockFrom + 2, tr.doc.content.size)))
          );
        },
      }),
    ];

    // Kalem single-tilde strikethrough: `~text~` (in addition to Markdown `~~text~~`)
    const strikeMark = this.editor.schema.marks.strike;
    if (strikeMark) {
      rules.push(
        markInputRule({
          find: /(?:^|[^~])(~([^~\s][^~]*?)~)$/,
          type: strikeMark,
        })
      );
    }

    return rules;
  },

  addKeyboardShortcuts() {
    return {
      // Kalem inline formatting shortcuts
      'Mod-Shift-s': () => this.editor.commands.toggleStrike(),
      'Mod-e': () => this.editor.commands.toggleCode(),
      'Mod-Shift-h': () => {
        if (this.options.onApplyLastColor?.()) {
          return true;
        }
        return this.editor.commands.toggleHighlight();
      },
      'Mod-k': () => {
        const { selection } = this.editor.state;
        const hasSelection = !selection.empty;
        const inLink = this.editor.isActive('link');
        if ((hasSelection || inLink) && this.options.onOpenLinkPopover) {
          return this.options.onOpenLinkPopover();
        }
        return false;
      },
      'Mod-/': () => {
        if (this.options.onOpenBlockMenu) {
          return this.options.onOpenBlockMenu();
        }
        return false;
      },

      // Kalem block manipulation shortcuts
      'Mod-Shift-ArrowUp': () => this.editor.commands.moveCurrentBlockUp(),
      'Mod-Shift-ArrowDown': () => this.editor.commands.moveCurrentBlockDown(),
      'Mod-d': () => this.editor.commands.duplicateCurrentBlock(),

      // Kalem Smart Select All: first Cmd+A selects current block, second Cmd+A selects whole page
      'Mod-a': () => {
        const { state, view } = this.editor;
        const { selection } = state;
        const { $from, $to } = selection;

        if ($from.sameParent($to) && $from.parent.isTextblock && $from.parent.content.size > 0) {
          const blockStart = $from.start();
          const blockEnd = $from.end();
          if (selection.from !== blockStart || selection.to !== blockEnd) {
            const tr = state.tr.setSelection(
              TextSelection.create(state.doc, blockStart, blockEnd)
            );
            view.dispatch(tr);
            return true;
          }
        }
        return false;
      },

      // Mod+Enter toggles a Toggle open/closed (Kalem) or exits codeBlock/blockquote cleanly
      'Mod-Enter': () => {
        const { state, view } = this.editor;
        const { $from } = state.selection;
        for (let d = $from.depth; d > 0; d -= 1) {
          const name = $from.node(d).type.name;
          if (name === 'toggle') {
            const togglePos = $from.before(d);
            view.dom.dispatchEvent(
              new CustomEvent(TOGGLE_ONE_EVENT, {
                detail: { pos: togglePos },
                bubbles: false,
              })
            );
            return true;
          }
          if (name === 'codeBlock' || name === 'blockquote') {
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

      // Shift+Mod+Enter exits toggle into a new paragraph below
      'Shift-Mod-Enter': () => {
        const { state } = this.editor;
        const { $from } = state.selection;
        for (let d = $from.depth; d > 0; d -= 1) {
          if ($from.node(d).type.name === 'toggle') {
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

      // Shift+Tab inside codeBlock unindents current line by up to 2 spaces
      'Shift-Tab': () => {
        if (!this.editor.isActive('codeBlock')) return false;
        const { state, view } = this.editor;
        const { $from } = state.selection;
        const parent = $from.parent;
        const offset = $from.parentOffset;
        const textBefore = parent.textBetween(0, offset, undefined, '\ufffc');
        const lineStartOffset = textBefore.lastIndexOf('\n') + 1;
        const lineText = parent.textBetween(lineStartOffset, parent.content.size, undefined, '\ufffc');
        let removeCount = 0;
        if (lineText.startsWith('  ')) removeCount = 2;
        else if (lineText.startsWith(' ') || lineText.startsWith('\t')) removeCount = 1;
        if (removeCount === 0) return true;
        const delFrom = $from.start() + lineStartOffset;
        const tr = state.tr.delete(delFrom, delFrom + removeCount);
        view.dispatch(tr.scrollIntoView());
        return true;
      },
    };
  },

  addProseMirrorPlugins() {
    const editor = this.editor;
    const options = this.options;

    return [
      new Plugin({
        key: KALEM_SHORTCUTS_PLUGIN_KEY,
        props: {
          handleKeyDown(view, event) {
            if (!editor.isEditable) return false;
            const mod = event.metaKey || event.ctrlKey;

            // Reliable cross-layout Kalem Turn-Into shortcuts:
            // macOS: Cmd + Opt + 0..9 | Windows/Linux: Ctrl + Shift + 0..9 (or Ctrl + Alt + 0..9)
            const digit = matchTurnIntoDigitEvent(event);
            if (digit !== null) {
              if (options.lockFirstBlock) {
                const { $from } = view.state.selection;
                if ($from.depth >= 1 && $from.index(0) === 0) {
                  event.preventDefault();
                  return true;
                }
              }
              event.preventDefault();
              return applyTurnIntoDigit(editor, digit);
            }

            // Kalem Expand / Collapse All Toggles: Cmd/Ctrl + Option/Alt + T (code-based for macOS Option)
            if (mod && event.altKey && !event.shiftKey && event.code === 'KeyT') {
              if (toggleAllTogglesInDom(view.dom)) {
                event.preventDefault();
                return true;
              }
            }

            // Cmd/Ctrl + / (also handles Turkish keyboard layouts where Slash key code differs)
            if (mod && !event.altKey && !event.shiftKey && (event.key === '/' || event.code === 'Slash')) {
              if (options.onOpenBlockMenu?.()) {
                event.preventDefault();
                return true;
              }
            }

            // Escape while typing (and no popup open) -> select current top-level block (Kalem behavior)
            if (
              event.key === 'Escape' &&
              !mod &&
              !event.altKey &&
              !event.shiftKey &&
              !options.isPopupOpen?.()
            ) {
              const { selection } = view.state;
              if (selection.$from.depth >= 1 && options.onSelectCurrentBlock) {
                const blockIdx = selection.$from.index(0);
                if (options.onSelectCurrentBlock(blockIdx)) {
                  event.preventDefault();
                  return true;
                }
              }
            }

            return false;
          },
        },
      }),
    ];
  },
});

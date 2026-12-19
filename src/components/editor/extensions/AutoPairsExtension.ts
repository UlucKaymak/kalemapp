import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { parseWikilinkInner } from '@shared/frontmatter';

export const AUTO_PAIRS_MAP: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
  '"': '"',
  "'": "'",
  '`': '`',
};

const CLOSING_CHARS = new Set(Object.values(AUTO_PAIRS_MAP));
const WORD_CHAR_RE = /[a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_]/;
const ALLOWED_NEXT_CHAR_RE = /^$|[\s)\].,;:!?"'`}\u201d\u2019]/;

export type AutoPairDecision =
  | { action: 'none' }
  | { action: 'skip' }
  | { action: 'insert-pair'; open: string; close: string }
  | { action: 'wrap'; open: string; close: string }
  | { action: 'toggle-code-mark' };

export interface AutoPairContext {
  typed: string;
  prevChar: string;
  prevTwoChars: string;
  nextChar: string;
  hasSelection: boolean;
  sameTextblock: boolean;
  inCodeBlock: boolean;
  inInlineCode: boolean;
}

/**
 * Pure decision engine for Kalem / VS Code style auto-closing pairs,
 * smart selection wrapping, and closing-character skip-over.
 */
export function decideAutoPairAction(ctx: AutoPairContext): AutoPairDecision {
  const {
    typed,
    prevChar,
    prevTwoChars,
    nextChar,
    hasSelection,
    sameTextblock,
    inCodeBlock,
    inInlineCode,
  } = ctx;

  if (typed.length !== 1) return { action: 'none' };

  // 1. Wrap selected text inside the same textblock
  if (hasSelection) {
    if (!sameTextblock) return { action: 'none' };
    if (typed === '`' && !inCodeBlock) {
      return { action: 'toggle-code-mark' };
    }
    const close = AUTO_PAIRS_MAP[typed];
    if (close) {
      return { action: 'wrap', open: typed, close };
    }
    return { action: 'none' };
  }

  // 2. Skip-over (overtype) an already-present closing character directly ahead of the caret
  if (CLOSING_CHARS.has(typed) && nextChar === typed) {
    // Allow triple-backtick code fence typing: `` ` `` + `` ` `` -> `` ``| `` -> 3rd `` ` `` inserts normally
    return { action: 'skip' };
  }

  // 3. Auto-close opening pairs
  const close = AUTO_PAIRS_MAP[typed];
  if (!close) return { action: 'none' };

  const nextAllowsClose = nextChar === '' || ALLOWED_NEXT_CHAR_RE.test(nextChar);
  if (!nextAllowsClose) return { action: 'none' };

  // Brackets: (, [, {
  if (typed === '(' || typed === '[' || typed === '{') {
    return { action: 'insert-pair', open: typed, close };
  }

  // Single quote: never auto-close after a word char (Turkish/English apostrophes: Kalem'daki, don't)
  if (typed === "'") {
    if (WORD_CHAR_RE.test(prevChar) || prevChar === "'") {
      return { action: 'none' };
    }
    return { action: 'insert-pair', open: "'", close: "'" };
  }

  // Double quote
  if (typed === '"') {
    if (WORD_CHAR_RE.test(prevChar) || prevChar === '"') {
      return { action: 'none' };
    }
    return { action: 'insert-pair', open: '"', close: '"' };
  }

  // Backtick
  if (typed === '`') {
    // Don't auto-close when user is typing ``` code fence or inside inline code
    if (prevTwoChars === '``' || prevChar === '`' || WORD_CHAR_RE.test(prevChar) || inInlineCode) {
      return { action: 'none' };
    }
    return { action: 'insert-pair', open: '`', close: '`' };
  }

  return { action: 'none' };
}

export function shouldDeleteEmptyPair(prevChar: string, nextChar: string): boolean {
  if (!prevChar || !nextChar) return false;
  return AUTO_PAIRS_MAP[prevChar] === nextChar;
}

const AUTO_PAIRS_PLUGIN_KEY = new PluginKey('kalemAutoPairs');

export const AutoPairsExtension = Extension.create({
  name: 'autoPairs',

  addProseMirrorPlugins() {
    const editor = this.editor;

    return [
      new Plugin({
        key: AUTO_PAIRS_PLUGIN_KEY,
        props: {
          handleTextInput(view, from, to, text) {
            if (!editor.isEditable || text.length !== 1) return false;
            const { state } = view;
            const { doc } = state;
            const $from = doc.resolve(from);
            const $to = doc.resolve(to);
            const parent = $from.parent;

            const inCodeBlock = parent.type.name === 'codeBlock';
            const inInlineCode =
              !inCodeBlock &&
              $from.marks().some((m) => m.type.name === 'code');

            const textBefore = parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
            const textAfter = parent.textBetween(
              $to.parentOffset,
              parent.content.size,
              undefined,
              '\ufffc'
            );
            const prevChar = textBefore.slice(-1);
            const prevTwoChars = textBefore.slice(-2);
            const nextChar = textAfter.slice(0, 1);

            const decision = decideAutoPairAction({
              typed: text,
              prevChar,
              prevTwoChars,
              nextChar,
              hasSelection: from !== to,
              sameTextblock: $from.sameParent($to),
              inCodeBlock,
              inInlineCode,
            });

            if (decision.action === 'none') return false;

            if (decision.action === 'toggle-code-mark') {
              return editor.chain().focus().toggleCode().run();
            }

            if (decision.action === 'wrap') {
              const tr = state.tr;
              tr.insertText(decision.close, to, to);
              tr.insertText(decision.open, from, from);
              tr.setSelection(TextSelection.create(tr.doc, from + 1, to + 1));
              view.dispatch(tr.scrollIntoView());
              return true;
            }

            if (decision.action === 'skip') {
              const nextPos = from + 1;
              const tr = state.tr.setSelection(TextSelection.create(state.doc, nextPos));

              // If user just overtyped the closing backtick of `` `code` ``, convert to inline code mark
              if (text === '`' && !inCodeBlock && !inInlineCode) {
                const codeMarkType = state.schema.marks.code;
                if (codeMarkType) {
                  const $after = tr.doc.resolve(nextPos);
                  const afterBefore = $after.parent.textBetween(
                    0,
                    $after.parentOffset,
                    undefined,
                    '\ufffc'
                  );
                  const inlineCodeMatch = afterBefore.match(/(?:^|[^`])(`([^`\n]+)`)$/);
                  if (inlineCodeMatch && inlineCodeMatch[2]) {
                    const fullSpan = inlineCodeMatch[1];
                    const innerCode = inlineCodeMatch[2];
                    const replaceFrom = nextPos - fullSpan.length;
                    const codeTextNode = state.schema.text(innerCode, [codeMarkType.create()]);
                    tr.replaceWith(replaceFrom, nextPos, codeTextNode);
                    const endPos = replaceFrom + innerCode.length;
                    tr.setSelection(TextSelection.create(tr.doc, endPos));
                    tr.removeStoredMark(codeMarkType);
                  }
                }
              }

              // If user just overtyped the second `]` of `[[Note]]`, convert into a real Wikilink node
              if (text === ']' && !inCodeBlock && !inInlineCode) {
                const wikilinkType = state.schema.nodes.wikilink;
                if (wikilinkType) {
                  const $after = tr.doc.resolve(nextPos);
                  const afterBefore = $after.parent.textBetween(
                    0,
                    $after.parentOffset,
                    undefined,
                    '\ufffc'
                  );
                  const wikiComplete = afterBefore.match(/\[\[([^\]]+)\]\]$/);
                  if (wikiComplete) {
                    const matchLen = wikiComplete[0].length;
                    const parsed = parseWikilinkInner(wikiComplete[1] || '');
                    if (parsed) {
                      const replaceFrom = nextPos - matchLen;
                      const node = wikilinkType.create({
                        target: parsed.target,
                        heading: parsed.heading,
                        label: parsed.label,
                      });
                      tr.replaceWith(replaceFrom, nextPos, [node, state.schema.text(' ')]);
                      tr.setSelection(TextSelection.near(tr.doc.resolve(replaceFrom + node.nodeSize + 1)));
                    }
                  }
                }
              }

              // If user just overtyped the closing `)` of `[text](url)`, convert into a live Link mark
              if (text === ')' && !inCodeBlock && !inInlineCode) {
                const linkMarkType = state.schema.marks.link;
                if (linkMarkType) {
                  const $after = tr.doc.resolve(nextPos);
                  const afterBefore = $after.parent.textBetween(
                    0,
                    $after.parentOffset,
                    undefined,
                    '\ufffc'
                  );
                  const linkMatch = afterBefore.match(/(?:^|[^!])(\[([^\]\n]+)\]\(([^)\s\n]+)\))$/);
                  if (linkMatch && linkMatch[1] && linkMatch[2] && linkMatch[3]) {
                    const fullToken = linkMatch[1];
                    const label = linkMatch[2];
                    const href = linkMatch[3];
                    const replaceFrom = nextPos - fullToken.length;
                    const linkTextNode = state.schema.text(label, [linkMarkType.create({ href })]);
                    tr.replaceWith(replaceFrom, nextPos, linkTextNode);
                    const endPos = replaceFrom + label.length;
                    tr.setSelection(TextSelection.create(tr.doc, endPos));
                    tr.removeStoredMark(linkMarkType);
                  }
                }
              }

              view.dispatch(tr.scrollIntoView());
              return true;
            }

            if (decision.action === 'insert-pair') {
              const tr = state.tr;
              tr.insertText(decision.open + decision.close, from, to);
              tr.setSelection(TextSelection.create(tr.doc, from + 1));
              view.dispatch(tr.scrollIntoView());
              return true;
            }

            return false;
          },

          handleKeyDown(view, event) {
            if (!editor.isEditable) return false;
            const { state } = view;
            const { selection } = state;
            if (!selection.empty) return false;

            const { $from } = selection;
            const parent = $from.parent;

            // Paired Backspace deletion: `(|)` -> empty, `[|]` -> empty, `"|"` -> empty
            if (
              event.key === 'Backspace' &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.altKey &&
              !event.shiftKey
            ) {
              const offset = $from.parentOffset;
              if (offset > 0 && offset < parent.content.size) {
                const prevChar = parent.textBetween(offset - 1, offset, undefined, '\ufffc');
                const nextChar = parent.textBetween(offset, offset + 1, undefined, '\ufffc');
                if (shouldDeleteEmptyPair(prevChar, nextChar)) {
                  event.preventDefault();
                  const tr = state.tr.delete(selection.from - 1, selection.from + 1);
                  view.dispatch(tr.scrollIntoView());
                  return true;
                }
              }
              return false;
            }

            // Code block smart Enter inside `{|}`, `(|)`, `[|]`
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.altKey &&
              parent.type.name === 'codeBlock'
            ) {
              const offset = $from.parentOffset;
              if (offset > 0 && offset < parent.content.size) {
                const prevChar = parent.textBetween(offset - 1, offset, undefined, '\ufffc');
                const nextChar = parent.textBetween(offset, offset + 1, undefined, '\ufffc');
                if (
                  (prevChar === '{' && nextChar === '}') ||
                  (prevChar === '(' && nextChar === ')') ||
                  (prevChar === '[' && nextChar === ']')
                ) {
                  event.preventDefault();
                  const before = parent.textBetween(0, offset, undefined, '\ufffc');
                  const lastNewline = before.lastIndexOf('\n');
                  const currentLine = before.slice(lastNewline + 1);
                  const indentMatch = currentLine.match(/^(\s*)/);
                  const baseIndent = indentMatch ? indentMatch[1] : '';
                  const inserted = `\n${baseIndent}  \n${baseIndent}`;
                  const tr = state.tr.insertText(inserted, selection.from, selection.to);
                  tr.setSelection(
                    TextSelection.create(tr.doc, selection.from + 1 + baseIndent.length + 2)
                  );
                  view.dispatch(tr.scrollIntoView());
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

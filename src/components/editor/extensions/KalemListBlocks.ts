import { Extension, InputRule, Node, mergeAttributes } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export const MAX_LIST_INDENT = 6;

export const KALEM_LIST_BLOCK_TYPES = [
  'bulletItem',
  'orderedItem',
  'todoItem',
] as const;

export type KalemListBlockType = (typeof KALEM_LIST_BLOCK_TYPES)[number];

export function isKalemListBlockName(name: string): name is KalemListBlockType {
  return name === 'bulletItem' || name === 'orderedItem' || name === 'todoItem';
}

export function clampListIndent(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(Math.floor(num), MAX_LIST_INDENT);
}

/**
 * Convert 1-based positive integer to Kalem lowercase alpha marker: 1 -> a, 26 -> z, 27 -> aa
 */
export function formatAlphaIndex(n: number): string {
  let num = Math.max(1, Math.floor(n));
  let out = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    out = String.fromCharCode(97 + rem) + out;
    num = Math.floor((num - 1) / 26);
  }
  return out;
}

/**
 * Convert 1-based positive integer to lowercase Roman numerals: 1 -> i, 4 -> iv, 9 -> ix
 */
export function formatRomanIndex(n: number): string {
  let num = Math.max(1, Math.min(3999, Math.floor(n)));
  const table: [number, string][] = [
    [1000, 'm'],
    [900, 'cm'],
    [500, 'd'],
    [400, 'cd'],
    [100, 'c'],
    [90, 'xc'],
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ];
  let out = '';
  for (const [val, sym] of table) {
    while (num >= val) {
      out += sym;
      num -= val;
    }
  }
  return out;
}

/**
 * Kalem numbered list marker formatting by indent level:
 *   level 0, 3, 6 -> 1. 2. 3.
 *   level 1, 4    -> a. b. c.
 *   level 2, 5    -> i. ii. iii.
 */
export function formatOrderedListMarker(indent: number, count: number): string {
  const level = clampListIndent(indent) % 3;
  if (level === 1) return `${formatAlphaIndex(count)}.`;
  if (level === 2) return `${formatRomanIndex(count)}.`;
  return `${Math.max(1, Math.floor(count))}.`;
}

export interface OrderedSiblingLike {
  typeName: string;
  indent?: number;
  start?: number | null;
}

/**
 * Compute sequential 1-based numeric counters for each child in a flat container.
 * Non-orderedItem entries receive `null`.
 */
export function computeOrderedNumbersForSiblings(
  siblings: OrderedSiblingLike[]
): (number | null)[] {
  const counters: number[] = [];
  return siblings.map((item) => {
    if (item.typeName === 'orderedItem') {
      const indent = clampListIndent(item.indent);
      // Clear counters strictly deeper than this indent
      counters.length = Math.min(counters.length, indent + 1);
      if (counters[indent] === undefined) {
        const explicitStart =
          typeof item.start === 'number' && Number.isFinite(item.start) && item.start >= 1
            ? Math.floor(item.start)
            : 1;
        counters[indent] = explicitStart;
      } else {
        counters[indent] += 1;
      }
      return counters[indent];
    }

    // Nested bullet/todo items inside an ordered list don't reset outer ordered counters
    if (isKalemListBlockName(item.typeName)) {
      const indent = clampListIndent(item.indent);
      if (indent > 0) {
        counters.length = Math.min(counters.length, indent);
      } else {
        counters.length = 0;
      }
      return null;
    }

    counters.length = 0;
    return null;
  });
}

const ORDERED_LIST_DECO_KEY = new PluginKey('kalemOrderedListMarkers');

function buildOrderedMarkerDecorations(doc: PMNode): DecorationSet {
  const decorations: Decoration[] = [];

  const walkContainer = (container: PMNode, containerContentStart: number) => {
    const childInfos: { node: PMNode; pos: number }[] = [];
    let offset = 0;
    for (let i = 0; i < container.childCount; i += 1) {
      const child = container.child(i);
      const pos = containerContentStart + offset;
      childInfos.push({ node: child, pos });
      offset += child.nodeSize;
    }

    const counts = computeOrderedNumbersForSiblings(
      childInfos.map(({ node }) => ({
        typeName: node.type.name,
        indent: node.attrs?.indent,
        start: node.attrs?.start,
      }))
    );

    for (let i = 0; i < childInfos.length; i += 1) {
      const { node, pos } = childInfos[i];
      const count = counts[i];
      if (node.type.name === 'orderedItem' && count !== null) {
        const indent = clampListIndent(node.attrs?.indent);
        const marker = formatOrderedListMarker(indent, count);
        decorations.push(
          Decoration.node(pos, pos + node.nodeSize, {
            'data-list-marker': marker,
          })
        );
      } else if (!node.isTextblock && !node.isAtom && node.childCount > 0) {
        walkContainer(node, pos + 1);
      }
    }
  };

  walkContainer(doc, 0);
  return DecorationSet.create(doc, decorations);
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    kalemLists: {
      toggleBulletList: () => ReturnType;
      toggleOrderedList: () => ReturnType;
      toggleTaskList: () => ReturnType;
      toggleTodoChecked: () => ReturnType;
      indentListItem: () => ReturnType;
      outdentListItem: () => ReturnType;
    };
  }
}

function preserveColorAttrs(attrs: Record<string, unknown> | undefined) {
  const out: Record<string, unknown> = {};
  if (attrs?.blockColor) out.blockColor = attrs.blockColor;
  if (attrs?.blockBg) out.blockBg = attrs.blockBg;
  return out;
}

/**
 * Helper to toggle a set of selected textblocks between a target Kalem list block type and paragraph.
 */
function toggleSelectionListType(targetType: KalemListBlockType) {
  return ({
    state,
    tr,
    dispatch,
  }: {
    state: import('@tiptap/pm/state').EditorState;
    tr: import('@tiptap/pm/state').Transaction;
    dispatch?: (tr: import('@tiptap/pm/state').Transaction) => void;
  }) => {
    const nodeType = state.schema.nodes[targetType];
    const paragraphType = state.schema.nodes.paragraph;
    if (!nodeType || !paragraphType) return false;

    const { from, to } = state.selection;
    const targets: { pos: number; node: PMNode }[] = [];

    state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.isTextblock && node.type.name !== 'codeBlock') {
        targets.push({ pos, node });
        return false;
      }
      return true;
    });

    if (targets.length === 0) return false;

    const allAlreadyTarget = targets.every((t) => t.node.type.name === targetType);

    if (dispatch) {
      for (const { pos, node } of targets) {
        const preservedColors = preserveColorAttrs(node.attrs);
        if (allAlreadyTarget) {
          tr.setNodeMarkup(pos, paragraphType, preservedColors);
        } else {
          const indent = isKalemListBlockName(node.type.name)
            ? clampListIndent(node.attrs?.indent)
            : 0;
          const nextAttrs: Record<string, unknown> = {
            ...preservedColors,
            indent,
          };
          if (targetType === 'todoItem') {
            nextAttrs.checked = Boolean(node.attrs?.checked);
          } else if (targetType === 'orderedItem') {
            nextAttrs.start = null;
          }
          tr.setNodeMarkup(pos, nodeType, nextAttrs);
        }
      }
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

/**
 * Compute max allowed indent for a list item at `pos` inside its parent container
 * (capped at previous sibling list item's indent + 1 so Markdown nesting is always valid).
 */
function getMaxAllowedIndent(doc: PMNode, blockPos: number): number {
  const $pos = doc.resolve(blockPos);
  const parent = $pos.parent;
  const idx = $pos.index();
  if (idx <= 0) return 0;
  const prev = parent.child(idx - 1);
  if (!isKalemListBlockName(prev.type.name)) return 0;
  return Math.min(MAX_LIST_INDENT, clampListIndent(prev.attrs?.indent) + 1);
}

function adjustSelectedListIndent(delta: 1 | -1) {
  return ({
    state,
    tr,
    dispatch,
  }: {
    state: import('@tiptap/pm/state').EditorState;
    tr: import('@tiptap/pm/state').Transaction;
    dispatch?: (tr: import('@tiptap/pm/state').Transaction) => void;
  }) => {
    const { from, to } = state.selection;
    const targets: { pos: number; node: PMNode }[] = [];

    state.doc.nodesBetween(from, to, (node, pos) => {
      if (isKalemListBlockName(node.type.name)) {
        targets.push({ pos, node });
        return false;
      }
      return true;
    });

    if (targets.length === 0) return false;

    let changed = false;
    for (const { pos, node } of targets) {
      const currentIndent = clampListIndent(node.attrs?.indent);
      let nextIndent = currentIndent + delta;
      if (delta > 0) {
        const maxAllowed = getMaxAllowedIndent(tr.doc, pos);
        nextIndent = Math.min(nextIndent, maxAllowed);
      } else {
        nextIndent = Math.max(0, nextIndent);
      }
      if (nextIndent !== currentIndent) {
        changed = true;
        if (dispatch) {
          tr.setNodeMarkup(pos, undefined, {
            ...node.attrs,
            indent: nextIndent,
          });
        }
      }
    }

    if (changed && dispatch) {
      dispatch(tr.scrollIntoView());
    }
    // Always consume Tab/Shift+Tab while on a list item so focus never jumps away
    return true;
  };
}

/**
 * Shared Enter / Backspace behavior for all Kalem flat list blocks.
 */
function handleListBlockEnter(editor: import('@tiptap/core').Editor): boolean {
  const { state, view } = editor;
  const { selection, schema } = state;
  const { $from } = selection;
  const parent = $from.parent;

  if (!isKalemListBlockName(parent.type.name)) return false;

  const blockPos = $from.before();
  const indent = clampListIndent(parent.attrs?.indent);

  // Empty list item: outdent if indented, otherwise convert to regular paragraph
  if (selection.empty && parent.content.size === 0) {
    const tr = state.tr;
    if (indent > 0) {
      tr.setNodeMarkup(blockPos, undefined, {
        ...parent.attrs,
        indent: indent - 1,
      });
    } else if (schema.nodes.paragraph) {
      tr.setNodeMarkup(blockPos, schema.nodes.paragraph, preserveColorAttrs(parent.attrs));
    }
    view.dispatch(tr.scrollIntoView());
    return true;
  }

  // Non-empty list item: split into another list item of the same type & indent
  const tr = state.tr;
  if (!selection.empty) {
    tr.deleteSelection();
  }
  const splitPos = tr.selection.from;
  const nextAttrs: Record<string, unknown> = {
    ...preserveColorAttrs(parent.attrs),
    indent,
  };
  if (parent.type.name === 'todoItem') {
    nextAttrs.checked = false;
  } else if (parent.type.name === 'orderedItem') {
    nextAttrs.start = null;
  }
  tr.split(splitPos, 1, [{ type: parent.type, attrs: nextAttrs }]);
  view.dispatch(tr.scrollIntoView());
  return true;
}

function handleListBlockBackspace(editor: import('@tiptap/core').Editor): boolean {
  const { state, view } = editor;
  const { selection, schema } = state;
  if (!selection.empty) return false;
  const { $from } = selection;
  const parent = $from.parent;

  if (!isKalemListBlockName(parent.type.name)) return false;
  if ($from.parentOffset !== 0) return false;

  const blockPos = $from.before();
  const indent = clampListIndent(parent.attrs?.indent);
  const tr = state.tr;

  if (indent > 0) {
    tr.setNodeMarkup(blockPos, undefined, {
      ...parent.attrs,
      indent: indent - 1,
    });
  } else if (schema.nodes.paragraph) {
    tr.setNodeMarkup(blockPos, schema.nodes.paragraph, preserveColorAttrs(parent.attrs));
  }

  view.dispatch(tr.scrollIntoView());
  return true;
}

function createListInputRule(
  find: RegExp,
  typeName: KalemListBlockType,
  getAttrs?: (match: RegExpMatchArray) => Record<string, unknown>,
  allowBulletToTodo = false
): InputRule {
  return new InputRule({
    find,
    handler: ({ state, range, match }) => {
      const { $from } = state.selection;
      const parentName = $from.parent.type.name;
      const isAllowedBulletConversion = allowBulletToTodo && parentName === 'bulletItem';
      if (parentName !== 'paragraph' && !isAllowedBulletConversion) return null;
      const targetType = state.schema.nodes[typeName];
      if (!targetType) return null;

      const tr = state.tr;
      const blockPos = $from.before();
      const extra = getAttrs ? getAttrs(match) : {};
      tr.delete(range.from, range.to);
      tr.setNodeMarkup(blockPos, targetType, {
        ...preserveColorAttrs($from.parent.attrs),
        indent: isAllowedBulletConversion ? clampListIndent($from.parent.attrs.indent) : 0,
        ...extra,
      });
      tr.setSelection(TextSelection.near(tr.doc.resolve(blockPos + 1)));
    },
  });
}

/**
 * Independent Kalem Bullet List Block (`bulletItem`)
 */
export const BulletItemNode = Node.create({
  name: 'bulletItem',
  group: 'block',
  content: 'inline*',
  defining: true,

  addAttributes() {
    return {
      indent: {
        default: 0,
        parseHTML: (el) => clampListIndent(el.getAttribute('data-indent')),
        renderHTML: (attrs) => {
          const indent = clampListIndent(attrs.indent);
          return {
            'data-indent': String(indent),
            'data-bullet-level': String(indent % 3),
            style: `--list-indent: ${indent}`,
          };
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="bullet-item"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'bullet-item',
        class: 'kalem-list-block kalem-bullet-item',
      }),
      0,
    ];
  },

  addInputRules() {
    return [createListInputRule(/^[-*+]\s$/, 'bulletItem')];
  },
});

/**
 * Independent Kalem Numbered List Block (`orderedItem`)
 * Automatically computes 1./2./3., a./b./c., i./ii./iii. markers via ProseMirror Node Decorations.
 */
export const OrderedItemNode = Node.create({
  name: 'orderedItem',
  group: 'block',
  content: 'inline*',
  defining: true,

  addAttributes() {
    return {
      indent: {
        default: 0,
        parseHTML: (el) => clampListIndent(el.getAttribute('data-indent')),
        renderHTML: (attrs) => {
          const indent = clampListIndent(attrs.indent);
          return {
            'data-indent': String(indent),
            style: `--list-indent: ${indent}`,
          };
        },
      },
      start: {
        default: null,
        parseHTML: (el) => {
          const raw = el.getAttribute('data-start');
          if (!raw) return null;
          const n = Number(raw);
          return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
        },
        renderHTML: (attrs) => {
          if (typeof attrs.start === 'number' && attrs.start > 1) {
            return { 'data-start': String(attrs.start) };
          }
          return {};
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="ordered-item"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'ordered-item',
        class: 'kalem-list-block kalem-ordered-item',
      }),
      0,
    ];
  },

  addInputRules() {
    return [
      createListInputRule(/^(\d+)\.\s$/, 'orderedItem', (match) => {
        const n = Number(match[1]);
        return { start: Number.isFinite(n) && n > 1 ? Math.floor(n) : null };
      }),
    ];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: ORDERED_LIST_DECO_KEY,
        state: {
          init: (_config, state) => buildOrderedMarkerDecorations(state.doc),
          apply: (tr, old) => (tr.docChanged ? buildOrderedMarkerDecorations(tr.doc) : old),
        },
        props: {
          decorations(state) {
            return ORDERED_LIST_DECO_KEY.getState(state) as DecorationSet | undefined;
          },
        },
      }),
    ];
  },
});

/**
 * Independent Kalem To-do List Block (`todoItem`)
 * Native lightweight DOM NodeView for fast, zero-lag interactive checkboxes with full native cursor support.
 */
export const TodoItemNode = Node.create({
  name: 'todoItem',
  group: 'block',
  content: 'inline*',
  defining: true,

  addAttributes() {
    return {
      checked: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-checked') === 'true',
        renderHTML: (attrs) => ({
          'data-checked': attrs.checked ? 'true' : 'false',
        }),
      },
      indent: {
        default: 0,
        parseHTML: (el) => clampListIndent(el.getAttribute('data-indent')),
        renderHTML: (attrs) => {
          const indent = clampListIndent(attrs.indent);
          return {
            'data-indent': String(indent),
            style: `--list-indent: ${indent}`,
          };
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="todo-item"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'todo-item',
        class: 'kalem-list-block kalem-todo-item',
      }),
      0,
    ];
  },

  addNodeView() {
    return ({ node: initialNode, editor, getPos }) => {
      let currentNode = initialNode;

      const dom = document.createElement('div');
      dom.setAttribute('data-type', 'todo-item');
      dom.className = 'kalem-list-block kalem-todo-item';

      const checkWrap = document.createElement('span');
      checkWrap.className = 'kalem-todo-check-wrap';
      checkWrap.contentEditable = 'false';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'terracota-checkbox';
      checkbox.tabIndex = -1;

      const contentDOM = document.createElement('div');
      contentDOM.className = 'kalem-todo-content';

      const syncDom = (n: PMNode) => {
        const checked = Boolean(n.attrs.checked);
        const indent = clampListIndent(n.attrs.indent);
        dom.setAttribute('data-checked', checked ? 'true' : 'false');
        dom.setAttribute('data-indent', String(indent));
        dom.style.setProperty('--list-indent', String(indent));
        if (n.attrs.blockColor) {
          dom.setAttribute('data-block-color', String(n.attrs.blockColor));
        } else {
          dom.removeAttribute('data-block-color');
        }
        if (n.attrs.blockBg) {
          dom.setAttribute('data-block-bg', String(n.attrs.blockBg));
        } else {
          dom.removeAttribute('data-block-bg');
        }
        checkbox.checked = checked;
      };

      syncDom(currentNode);

      const onCheckboxMouseDown = (e: MouseEvent) => {
        // Prevent ProseMirror from collapsing selection or stealing focus awkwardly
        e.preventDefault();
      };

      const onCheckboxClick = (e: MouseEvent) => {
        e.stopPropagation();
        if (!editor.isEditable) {
          e.preventDefault();
          return;
        }
        const pos = typeof getPos === 'function' ? getPos() : undefined;
        if (typeof pos !== 'number') {
          e.preventDefault();
          return;
        }
        const liveNode = editor.state.doc.nodeAt(pos);
        if (!liveNode || liveNode.type.name !== 'todoItem') {
          e.preventDefault();
          return;
        }
        const nextChecked = !liveNode.attrs.checked;
        const tr = editor.state.tr.setNodeMarkup(pos, undefined, {
          ...liveNode.attrs,
          checked: nextChecked,
        });
        editor.view.dispatch(tr);
        checkbox.checked = nextChecked;
      };

      checkbox.addEventListener('mousedown', onCheckboxMouseDown);
      checkbox.addEventListener('click', onCheckboxClick);

      checkWrap.appendChild(checkbox);
      dom.appendChild(checkWrap);
      dom.appendChild(contentDOM);

      return {
        dom,
        contentDOM,
        update: (updatedNode) => {
          if (updatedNode.type.name !== 'todoItem') return false;
          currentNode = updatedNode;
          syncDom(updatedNode);
          return true;
        },
        stopEvent: (event) => {
          const target = event.target as HTMLElement | null;
          return Boolean(target && checkWrap.contains(target));
        },
        ignoreMutation: (mutation) => {
          if (mutation.type === 'attributes' && mutation.target === dom) {
            return true;
          }
          if (checkWrap.contains(mutation.target)) {
            return true;
          }
          return false;
        },
        destroy: () => {
          checkbox.removeEventListener('mousedown', onCheckboxMouseDown);
          checkbox.removeEventListener('click', onCheckboxClick);
        },
      };
    };
  },

  addInputRules() {
    return [
      // Supports Kalem's `[] `, `[ ] `, `[x] `, `[X] ` as well as `- [ ] ` / `- [x] ` (after `- ` creates bulletItem)
      createListInputRule(
        /^\[(\s|x|X)?\]\s$/,
        'todoItem',
        (match) => ({
          checked: Boolean(match[1] && match[1].toLowerCase() === 'x'),
        }),
        true
      ),
    ];
  },
});

/**
 * Commands & Keyboard Shortcuts shared across BulletItem, OrderedItem, and TodoItem
 */
export const KalemListCommandsExtension = Extension.create({
  name: 'kalemLists',

  addCommands() {
    return {
      toggleBulletList: () => toggleSelectionListType('bulletItem'),
      toggleOrderedList: () => toggleSelectionListType('orderedItem'),
      toggleTaskList: () => toggleSelectionListType('todoItem'),
      toggleTodoChecked:
        () =>
        ({ state, tr, dispatch }) => {
          const { from, to } = state.selection;
          const targets: { pos: number; node: PMNode }[] = [];
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (node.type.name === 'todoItem') {
              targets.push({ pos, node });
              return false;
            }
            return true;
          });
          if (targets.length === 0) return false;
          if (dispatch) {
            const allChecked = targets.every((t) => Boolean(t.node.attrs.checked));
            for (const { pos, node } of targets) {
              tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                checked: !allChecked,
              });
            }
            dispatch(tr);
          }
          return true;
        },
      indentListItem: () => adjustSelectedListIndent(1),
      outdentListItem: () => adjustSelectedListIndent(-1),
    };
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => handleListBlockEnter(this.editor),
      Backspace: () => handleListBlockBackspace(this.editor),
      Tab: () => this.editor.commands.indentListItem(),
      'Shift-Tab': () => this.editor.commands.outdentListItem(),
      'Mod-Enter': () => {
        if (!this.editor.isActive('todoItem')) return false;
        return this.editor.commands.toggleTodoChecked();
      },
    };
  },
});

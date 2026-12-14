import type { Editor } from '@tiptap/core';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import { TextSelection } from '@tiptap/pm/state';
import {
  addColumn,
  addRow,
  isInTable,
  rowIsHeader,
  selectedRect,
  TableMap,
} from '@tiptap/pm/tables';

export type TableColumnAlign = 'left' | 'center' | 'right' | null;

function normalizeTextAlign(raw: string | null | undefined): TableColumnAlign {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'left' || val === 'center' || val === 'right') return val;
  return null;
}

const textAlignAttr = {
  textAlign: {
    default: null as TableColumnAlign,
    parseHTML: (element: HTMLElement): TableColumnAlign =>
      normalizeTextAlign(element.style.textAlign || element.getAttribute('align')),
    renderHTML: (attributes: Record<string, unknown>) => {
      const align = normalizeTextAlign(attributes.textAlign as string | null);
      if (!align) return {};
      return { style: `text-align: ${align}` };
    },
  },
};

export function exitTableBelow(editor: Editor): boolean {
  const { state, view } = editor;
  const { $from } = state.selection;
  let tableDepth = -1;
  for (let d = $from.depth; d >= 1; d -= 1) {
    if ($from.node(d).type.name === 'table') {
      tableDepth = d;
      break;
    }
  }
  if (tableDepth === -1) return false;

  const afterPos = $from.after(tableDepth);
  if (afterPos < state.doc.content.size) {
    const tr = state.tr.setSelection(TextSelection.near(state.doc.resolve(afterPos), 1));
    view.dispatch(tr.scrollIntoView());
    return true;
  }

  const paraType = state.schema.nodes.paragraph;
  if (!paraType) return false;
  const tr = state.tr.insert(afterPos, paraType.create());
  tr.setSelection(TextSelection.near(tr.doc.resolve(afterPos + 1), 1));
  view.dispatch(tr.scrollIntoView());
  return true;
}

export const KalemTable = Table.extend({
  addKeyboardShortcuts() {
    const parentShortcuts = this.parent?.() || {};
    return {
      ...parentShortcuts,
      'Mod-Enter': () => {
        if (!isInTable(this.editor.state)) return false;
        return exitTableBelow(this.editor);
      },
      ArrowDown: () => {
        const { state } = this.editor;
        if (!state.selection.empty || !isInTable(state)) return false;
        try {
          const rect = selectedRect(state);
          // Only intercept ArrowDown when cursor is on the very last row of the table
          if (rect.bottom !== rect.map.height) return false;

          const { $from } = state.selection;
          let tableDepth = -1;
          let cellDepth = -1;
          for (let d = $from.depth; d >= 1; d -= 1) {
            const name = $from.node(d).type.name;
            if (cellDepth === -1 && (name === 'tableCell' || name === 'tableHeader')) {
              cellDepth = d;
            }
            if (name === 'table') {
              tableDepth = d;
              break;
            }
          }
          if (tableDepth === -1 || cellDepth === -1) return false;

          // Let ArrowDown navigate between multiple paragraphs inside the same cell first
          const cellNode = $from.node(cellDepth);
          const childIdx = $from.index(cellDepth);
          if (childIdx < cellNode.childCount - 1) return false;

          // Only create a trailing paragraph if this table is the very last node in the document
          const afterPos = $from.after(tableDepth);
          if (afterPos < state.doc.content.size) return false;

          // Ensure cursor is at the end of the last paragraph (so multi-line wrapped text can move down first)
          if ($from.parentOffset < $from.parent.content.size) return false;

          return exitTableBelow(this.editor);
        } catch {
          return false;
        }
      },
    };
  },
}).configure({
  resizable: true,
  cellMinWidth: 96,
  lastColumnResizable: true,
  allowTableNodeSelection: true,
});

export const KalemTableRow = TableRow;

export const KalemTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...textAlignAttr,
    };
  },
});

export const KalemTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...textAlignAttr,
    };
  },
});

export function getActiveColumnAlignment(editor: Editor): TableColumnAlign {
  const { state } = editor;
  if (!isInTable(state)) return null;
  try {
    const rect = selectedRect(state);
    const cellOffset = rect.map.map[rect.top * rect.map.width + rect.left];
    const cellNode = rect.table.nodeAt(cellOffset);
    return normalizeTextAlign(cellNode?.attrs?.textAlign as string | null);
  } catch {
    return null;
  }
}

export function isTableHeaderRowActive(editor: Editor): boolean {
  const { state } = editor;
  if (!isInTable(state)) return false;
  try {
    const rect = selectedRect(state);
    return rowIsHeader(rect.map, rect.table, 0);
  } catch {
    return false;
  }
}

export function setActiveColumnAlignment(
  editor: Editor,
  align: TableColumnAlign
): boolean {
  const { state, view } = editor;
  if (!isInTable(state)) return false;
  try {
    const rect = selectedRect(state);
    const seen = new Set<number>();
    const tr = state.tr;

    for (let row = 0; row < rect.map.height; row += 1) {
      for (let col = rect.left; col < rect.right; col += 1) {
        const cellOffset = rect.map.map[row * rect.map.width + col];
        if (seen.has(cellOffset)) continue;
        seen.add(cellOffset);
        const cellPos = rect.tableStart + cellOffset;
        const cellNode = state.doc.nodeAt(cellPos);
        if (!cellNode) continue;
        tr.setNodeMarkup(cellPos, undefined, {
          ...cellNode.attrs,
          textAlign: align,
        });
      }
    }

    if (!tr.docChanged) return false;
    view.dispatch(tr.scrollIntoView());
    editor.commands.focus();
    return true;
  } catch {
    return false;
  }
}

export function appendTableRowAtEnd(editor: Editor): boolean {
  const { state, view } = editor;
  if (!isInTable(state)) return false;
  try {
    const rect = selectedRect(state);
    const tr = addRow(state.tr, rect, rect.map.height);
    const nextTable = tr.doc.nodeAt(rect.tableStart - 1);
    if (nextTable) {
      const nextMap = TableMap.get(nextTable);
      const lastRowFirstCellOffset = nextMap.map[(nextMap.height - 1) * nextMap.width];
      const focusPos = rect.tableStart + lastRowFirstCellOffset + 1;
      tr.setSelection(TextSelection.near(tr.doc.resolve(focusPos), 1));
    }
    view.dispatch(tr.scrollIntoView());
    editor.commands.focus();
    return true;
  } catch {
    return false;
  }
}

export function appendTableColumnAtEnd(editor: Editor): boolean {
  const { state, view } = editor;
  if (!isInTable(state)) return false;
  try {
    const rect = selectedRect(state);
    const tr = addColumn(state.tr, rect, rect.map.width);
    const nextTable = tr.doc.nodeAt(rect.tableStart - 1);
    if (nextTable) {
      const nextMap = TableMap.get(nextTable);
      const newColTopCellOffset = nextMap.map[nextMap.width - 1];
      const focusPos = rect.tableStart + newColTopCellOffset + 1;
      tr.setSelection(TextSelection.near(tr.doc.resolve(focusPos), 1));
    }
    view.dispatch(tr.scrollIntoView());
    editor.commands.focus();
    return true;
  } catch {
    return false;
  }
}

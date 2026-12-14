import { Selection, type EditorState, type Transaction } from '@tiptap/pm/state';

/**
 * Deletes one or more top-level blocks from a ProseMirror document by child index.
 * Safely replaces the document with an empty paragraph if all blocks are deleted
 * (e.g. deleting the sole table, image, callout, or paragraph in a note), and
 * positions the resulting selection cleanly near the deleted range.
 */
export function deleteTopLevelBlocks(
  state: EditorState,
  indices: number[]
): Transaction | null {
  const { doc, schema } = state;
  const count = doc.childCount;
  if (count === 0 || indices.length === 0) return null;

  const sorted = Array.from(new Set(indices))
    .filter((i) => Number.isInteger(i) && i >= 0 && i < count)
    .sort((a, b) => a - b);

  if (sorted.length === 0) return null;

  const paragraphType = schema.nodes.paragraph;
  const tr = state.tr;

  if (sorted.length === count && paragraphType) {
    tr.replaceWith(0, doc.content.size, paragraphType.create());
    const safePos = Math.min(1, tr.doc.content.size);
    tr.setSelection(Selection.near(tr.doc.resolve(safePos)));
    return tr;
  }

  const offsets: { pos: number; size: number }[] = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const size = doc.child(i).nodeSize;
    offsets.push({ pos: cursor, size });
    cursor += size;
  }

  const firstDeletedPos = offsets[sorted[0]].pos;
  for (let k = sorted.length - 1; k >= 0; k--) {
    const entry = offsets[sorted[k]];
    tr.delete(entry.pos, entry.pos + entry.size);
  }

  if (tr.doc.childCount === 0 && paragraphType) {
    tr.insert(0, paragraphType.create());
  }

  const safePos = Math.min(firstDeletedPos, tr.doc.content.size);
  tr.setSelection(Selection.near(tr.doc.resolve(safePos)));
  return tr;
}

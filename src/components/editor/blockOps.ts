import { Selection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';
import {
  parseKalemBaseContent,
  parseKalemBookmarkContent,
  parseKalemEmbedContent,
} from '@/lib/markdown';

export const PROTECTED_ATOMIC_BLOCKS: ReadonlySet<string> = new Set([
  'horizontalRule',
  'inlineBase',
  'imageBlock',
  'mediaBlock',
  'fileAttachment',
  'bookmarkBlock',
  'embedBlock',
  'table',
]);

/**
 * Guards Backspace at offset 0 of a block directly below a protected atomic/structural block
 * (e.g. `horizontalRule` / `---` divider, Inline Base, Table, Image, Media, File, Embed).
 *
 * Prevents TipTap's `undoInputRule` (which reverts `---` back to raw dashes),
 * ProseMirror's `joinBackward` (which deletes leaf atoms like `<hr>` or turns them into a
 * `NodeSelection`), and `selectNodeBackward` from corrupting or deleting the block above.
 */
export function handleBackspaceAfterProtectedBlock(
  state: EditorState,
  protectedTypes: ReadonlySet<string> = PROTECTED_ATOMIC_BLOCKS
): { tr: Transaction | null } | null {
  const { selection } = state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if ($from.parentOffset !== 0 || $from.depth < 1) return null;

  const parentBlockType = $from.parent.type.name;
  // Headings and Kalem list blocks convert to paragraph first via their own handlers
  if (parentBlockType !== 'paragraph' && parentBlockType !== 'codeBlock') {
    return null;
  }

  const containerDepth = $from.depth - 1;
  const container = $from.node(containerDepth);
  const curIdx = $from.index(containerDepth);
  if (curIdx <= 0) return null;

  const prevNode = container.child(curIdx - 1);
  if (!protectedTypes.has(prevNode.type.name)) return null;

  if (parentBlockType === 'codeBlock') {
    if ($from.parent.content.size === 0 && state.schema.nodes.paragraph) {
      const tr = state.tr.setBlockType(
        $from.before($from.depth),
        $from.after($from.depth),
        state.schema.nodes.paragraph
      );
      return { tr };
    }
    return { tr: null };
  }

  const isEmptyPara = $from.parent.content.size === 0;
  if (isEmptyPara && curIdx < container.childCount - 1) {
    const delFrom = $from.before($from.depth);
    const delTo = $from.after($from.depth);
    const tr = state.tr.delete(delFrom, delTo);
    const safePos = Math.min(delFrom, tr.doc.content.size);
    const nextSel = TextSelection.near(tr.doc.resolve(safePos), 1);
    if (nextSel instanceof TextSelection) {
      tr.setSelection(nextSel);
      return { tr };
    }
    return { tr: null };
  }

  return { tr: null };
}

/**
 * Handles Backspace when the caret is at the very start of an empty top-level
 * first paragraph in the note body.
 *
 * - If additional blocks exist below the empty first paragraph, returns a transaction
 *   that deletes that empty first paragraph (so no blank line is left behind) along
 *   with `shouldFocusTitle: true`.
 * - If the empty first paragraph is the sole block in the document, returns `tr: null`
 *   with `shouldFocusTitle: true` so focus still moves to the Page Title without
 *   violating ProseMirror's `block+` document invariant.
 * - Otherwise returns `null`.
 */
export function handleBackspaceAtEmptyFirstLine(
  state: EditorState
): { tr: Transaction | null; shouldFocusTitle: boolean } | null {
  const { selection, doc } = state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if ($from.depth !== 1 || $from.index(0) !== 0 || $from.parentOffset !== 0) {
    return null;
  }

  const firstChild = doc.firstChild;
  if (!firstChild || firstChild.type.name !== 'paragraph' || firstChild.content.size !== 0) {
    return null;
  }

  if (doc.childCount > 1) {
    const tr = state.tr.delete(0, firstChild.nodeSize);
    const safePos = Math.min(0, tr.doc.content.size);
    tr.setSelection(Selection.near(tr.doc.resolve(safePos), 1));
    return { tr, shouldFocusTitle: true };
  }

  return { tr: null, shouldFocusTitle: true };
}

/**
 * Returns the top-level doc child index offsets `{ index, pos, size }[]`.
 */
export function getTopLevelBlockOffsets(
  doc: EditorState['doc']
): { index: number; pos: number; size: number }[] {
  const out: { index: number; pos: number; size: number }[] = [];
  let cursor = 0;
  for (let i = 0; i < doc.childCount; i++) {
    const size = doc.child(i).nodeSize;
    out.push({ index: i, pos: cursor, size });
    cursor += size;
  }
  return out;
}

/**
 * Returns the sorted top-level block indices touched by the current selection.
 */
export function getSelectedTopLevelBlockIndices(state: EditorState): number[] {
  const { doc, selection } = state;
  if (doc.childCount === 0) return [];
  const startIdx = selection.$from.depth >= 1 ? selection.$from.index(0) : 0;
  const endIdx = selection.$to.depth >= 1 ? selection.$to.index(0) : startIdx;
  const from = Math.max(0, Math.min(startIdx, endIdx));
  const to = Math.min(doc.childCount - 1, Math.max(startIdx, endIdx));
  const out: number[] = [];
  for (let i = from; i <= to; i++) out.push(i);
  return out;
}

/**
 * Handles Backspace when the caret is at offset 0 of child index 1 (the first body block
 * directly below the mandatory leading H1 at index 0).
 *
 * - If child 1 is an empty paragraph and additional blocks follow (`doc.childCount > 2`),
 *   deletes the empty paragraph and places the caret at the end of the leading H1.
 * - If child 1 is the sole body paragraph (`doc.childCount === 2`) or is a non-empty
 *   paragraph/codeBlock, moves the caret to the end of the leading H1 without sucking
 *   body text into the Page Title H1.
 * - Returns `null` if not at offset 0 of child 1 (or if child 1 is a heading/list that
 *   should first convert to a paragraph via its own Backspace handler).
 */
export function handleBackspaceAtFirstBodyBlock(
  state: EditorState
): Transaction | null {
  const { selection, doc } = state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if ($from.depth !== 1 || $from.index(0) !== 1 || $from.parentOffset !== 0) {
    return null;
  }

  const firstChild = doc.firstChild;
  if (!firstChild || firstChild.type.name !== 'heading') {
    return null;
  }

  const bodyBlock = doc.child(1);
  if (bodyBlock.type.name !== 'paragraph' && bodyBlock.type.name !== 'codeBlock') {
    return null;
  }

  const h1EndPos = Math.max(1, firstChild.nodeSize - 1);
  const tr = state.tr;

  if (
    bodyBlock.type.name === 'paragraph' &&
    bodyBlock.content.size === 0 &&
    doc.childCount > 2
  ) {
    const delFrom = firstChild.nodeSize;
    const delTo = delFrom + bodyBlock.nodeSize;
    tr.delete(delFrom, delTo);
  }

  tr.setSelection(TextSelection.create(tr.doc, h1EndPos));
  return tr.scrollIntoView();
}

/**
 * Moves one or more top-level blocks up or down by one slot, preserving the relative
 * caret offset when a single block is moved via keyboard (`Cmd+Shift+Up/Down`).
 * When `options.lockFirstBlock` is true, block 0 (mandatory leading H1) cannot be moved
 * and no other block can be moved above index 0.
 */
export function moveTopLevelBlocks(
  state: EditorState,
  indices: number[],
  direction: 'up' | 'down',
  options?: { lockFirstBlock?: boolean }
): { tr: Transaction; newIndices: number[] } | null {
  const { doc, selection } = state;
  const count = doc.childCount;
  const minIndex = options?.lockFirstBlock ? 1 : 0;
  if (count <= 1 || indices.length === 0) return null;

  const sorted = Array.from(new Set(indices))
    .filter((i) => Number.isInteger(i) && i >= minIndex && i < count)
    .sort((a, b) => a - b);

  if (sorted.length === 0) return null;

  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (direction === 'up' && first <= minIndex) return null;
  if (direction === 'down' && last >= count - 1) return null;

  const offsets = getTopLevelBlockOffsets(doc);
  const targetSlot = direction === 'up' ? first - 1 : last + 2;
  const movingNodes = sorted.map((i) => doc.child(i));
  const removedBefore = sorted.filter((i) => i < targetSlot).length;
  const adjustedSlot = targetSlot - removedBefore;

  // Capture relative caret offset inside the anchor block before mutating
  const anchorBlockIndex =
    selection.$from.depth >= 1 ? selection.$from.index(0) : sorted[0];
  const anchorInMoving = sorted.indexOf(anchorBlockIndex);
  const anchorRelOffset =
    anchorInMoving !== -1
      ? Math.max(0, selection.from - offsets[anchorBlockIndex].pos)
      : 1;
  const selectionSpan = Math.max(0, selection.to - selection.from);

  const tr = state.tr;
  for (let k = sorted.length - 1; k >= 0; k--) {
    const entry = offsets[sorted[k]];
    tr.delete(entry.pos, entry.pos + entry.size);
  }

  let insertPos = 0;
  for (let i = 0; i < adjustedSlot && i < tr.doc.childCount; i++) {
    insertPos += tr.doc.child(i).nodeSize;
  }

  for (let k = movingNodes.length - 1; k >= 0; k--) {
    tr.insert(insertPos, movingNodes[k]);
  }

  const newIndices = movingNodes.map((_n, idx) => adjustedSlot + idx);

  // Restore cursor inside the moved block so repeated Cmd+Shift+Up/Down works smoothly
  try {
    const newOffsets = getTopLevelBlockOffsets(tr.doc);
    const targetNewIdx =
      anchorInMoving !== -1 ? newIndices[anchorInMoving] : newIndices[0];
    const targetEntry = newOffsets[targetNewIdx];
    if (targetEntry) {
      const nextFrom = Math.min(
        targetEntry.pos + anchorRelOffset,
        targetEntry.pos + targetEntry.size - 1
      );
      const nextTo = Math.min(nextFrom + selectionSpan, tr.doc.content.size);
      if (selectionSpan > 0 && nextTo > nextFrom) {
        tr.setSelection(TextSelection.create(tr.doc, nextFrom, nextTo));
      } else {
        tr.setSelection(Selection.near(tr.doc.resolve(Math.max(0, nextFrom))));
      }
    }
  } catch {
    // keep ProseMirror fallback selection
  }

  return { tr, newIndices };
}

/**
 * Duplicates one or more top-level blocks immediately after the last block in `indices`.
 * Places cursor cleanly inside the duplicated copy (Kalem `Cmd+D` behavior).
 */
export function duplicateTopLevelBlocks(
  state: EditorState,
  indices: number[],
  options?: { lockFirstBlock?: boolean }
): { tr: Transaction; newIndices: number[] } | null {
  const { doc } = state;
  const count = doc.childCount;
  const minIndex = options?.lockFirstBlock ? 1 : 0;
  if (count === 0 || indices.length === 0) return null;

  const sorted = Array.from(new Set(indices))
    .filter((i) => Number.isInteger(i) && i >= minIndex && i < count)
    .sort((a, b) => a - b);

  if (sorted.length === 0) return null;

  const offsets = getTopLevelBlockOffsets(doc);
  const nodes = sorted.map((i) => doc.child(i));
  const lastEntry = offsets[sorted[sorted.length - 1]];
  if (!lastEntry) return null;

  const insertPos = lastEntry.pos + lastEntry.size;
  const tr = state.tr;
  for (let k = nodes.length - 1; k >= 0; k--) {
    tr.insert(insertPos, nodes[k]);
  }

  const startNew = sorted[sorted.length - 1] + 1;
  const newIndices = nodes.map((_n, idx) => startNew + idx);

  try {
    const safePos = Math.min(insertPos + 1, tr.doc.content.size);
    tr.setSelection(Selection.near(tr.doc.resolve(safePos)));
  } catch {
    // ignore
  }

  return { tr, newIndices };
}

/**
 * Deletes one or more top-level blocks from a ProseMirror document by child index.
 * Safely replaces the document with an empty paragraph if all blocks are deleted
 * (e.g. deleting the sole table, image, callout, or paragraph in a note), and
 * positions the resulting selection cleanly near the deleted range.
 */
export function deleteTopLevelBlocks(
  state: EditorState,
  indices: number[],
  options?: { lockFirstBlock?: boolean }
): Transaction | null {
  const { doc, schema } = state;
  const count = doc.childCount;
  const minIndex = options?.lockFirstBlock ? 1 : 0;
  if (count === 0 || indices.length === 0) return null;

  const sorted = Array.from(new Set(indices))
    .filter((i) => Number.isInteger(i) && i >= minIndex && i < count)
    .sort((a, b) => a - b);

  if (sorted.length === 0) return null;

  const paragraphType = schema.nodes.paragraph;
  const tr = state.tr;

  if (!options?.lockFirstBlock && sorted.length === count && paragraphType) {
    tr.replaceWith(0, doc.content.size, paragraphType.create());
    const safePos = Math.min(1, tr.doc.content.size);
    tr.setSelection(Selection.near(tr.doc.resolve(safePos)));
    return tr;
  }

  if (options?.lockFirstBlock && sorted.length === count - 1 && paragraphType && doc.firstChild) {
    const bodyStart = doc.firstChild.nodeSize;
    tr.replaceWith(bodyStart, doc.content.size, paragraphType.create());
    const safePos = Math.min(bodyStart + 1, tr.doc.content.size);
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

  if (options?.lockFirstBlock && tr.doc.childCount <= 1 && paragraphType) {
    tr.insert(tr.doc.content.size, paragraphType.create());
  } else if (tr.doc.childCount === 0 && paragraphType) {
    tr.insert(0, paragraphType.create());
  }

  const safePos = Math.min(firstDeletedPos, tr.doc.content.size);
  tr.setSelection(Selection.near(tr.doc.resolve(safePos)));
  return tr;
}

/**
 * Safely moves focus from the Page Title into the start of the editor body.
 * If the first top-level block is a non-textblock (e.g. inlineBase Gallery/Table,
 * imageBlock, mediaBlock, table, callout, etc.), inserts an empty paragraph above it
 * at position 0 and places a collapsed TextSelection inside that paragraph so typing
 * NEVER produces an AllSelection/NodeSelection that wipes out the block.
 */
export function createFocusBodyStartTransaction(
  state: EditorState
): Transaction | null {
  const { doc, schema } = state;
  const firstChild = doc.firstChild;
  const paragraphType = schema.nodes.paragraph;

  if (!firstChild || !firstChild.isTextblock) {
    if (!paragraphType) return null;
    const tr = state.tr.insert(0, paragraphType.create());
    tr.setSelection(TextSelection.create(tr.doc, 1));
    return tr.scrollIntoView();
  }

  const tr = state.tr.setSelection(TextSelection.create(doc, 1));
  return tr.scrollIntoView();
}

const BLOCK_UPGRADE_PARENT_TYPES = new Set(['doc', 'callout', 'toggle', 'column']);

/**
 * Self-healing ProseMirror repair pass for Kalemlique rich blocks that arrived as raw
 * `codeBlock` nodes (e.g. `kalem-bookmark`, `kalem-base`, `kalem-embed` seeded by older
 * Teamspace Yjs clients or raw copy-paste) or standalone `[embed: ...]` / `[bookmark: ...]`
 * paragraphs/links. Returns a single atomic transaction or `null` if nothing needs repair.
 */
export function createRepairLegacyBlocksTransaction(
  state: EditorState
): Transaction | null {
  const { doc, schema } = state;
  const bookmarkType = schema.nodes.bookmarkBlock;
  const embedType = schema.nodes.embedBlock;
  const inlineBaseType = schema.nodes.inlineBase;
  if (!bookmarkType && !embedType && !inlineBaseType) return null;

  const replacements: { pos: number; size: number; node: PMNode }[] = [];

  doc.descendants((node, pos, parent) => {
    if (node.type.name === 'codeBlock') {
      const lang = String(node.attrs.language || '').trim().toLowerCase();
      if (
        (lang === 'kalem-bookmark' || lang === 'terracota-bookmark') &&
        bookmarkType
      ) {
        const parsed = parseKalemBookmarkContent(node.textContent);
        if (parsed.url) {
          replacements.push({
            pos,
            size: node.nodeSize,
            node: bookmarkType.create(parsed),
          });
        }
        return false;
      }
      if ((lang === 'kalem-base' || lang === 'terracota-base') && inlineBaseType) {
        const parsed = parseKalemBaseContent(node.textContent);
        if (parsed.source || parsed.viewId || parsed.filter || parsed.viewsJson) {
          replacements.push({
            pos,
            size: node.nodeSize,
            node: inlineBaseType.create(parsed),
          });
        }
        return false;
      }
      if ((lang === 'kalem-embed' || lang === 'terracota-embed') && embedType) {
        const parsed = parseKalemEmbedContent(node.textContent);
        if (parsed.url) {
          replacements.push({
            pos,
            size: node.nodeSize,
            node: embedType.create(parsed),
          });
        }
        return false;
      }
      return false;
    }

    if (
      node.type.name === 'paragraph' &&
      parent &&
      BLOCK_UPGRADE_PARENT_TYPES.has(parent.type.name) &&
      node.childCount === 1 &&
      node.firstChild?.isText
    ) {
      const textNode = node.firstChild;
      const text = (textNode.text || '').trim();
      const linkMark = textNode.marks.find((m) => m.type.name === 'link');
      const href = String(linkMark?.attrs?.href || '').trim();

      if (linkMark && /^https?:\/\//i.test(href)) {
        const embedLabel = text.match(/^embed:\s*(.*)$/i);
        if (embedLabel && embedType) {
          const titleAttr = String(linkMark.attrs?.title || '');
          const hMatch = titleAttr.match(/\bh=(\d+)\b/i);
          replacements.push({
            pos,
            size: node.nodeSize,
            node: embedType.create({
              url: href,
              caption: embedLabel[1].trim(),
              height: hMatch ? Number(hMatch[1]) || 0 : 0,
            }),
          });
          return false;
        }
        const bookmarkLabel = text.match(/^bookmark:\s*(.*)$/i);
        if (bookmarkLabel && bookmarkType) {
          replacements.push({
            pos,
            size: node.nodeSize,
            node: bookmarkType.create({
              url: href,
              title: bookmarkLabel[1].trim(),
            }),
          });
          return false;
        }
      } else if (textNode.marks.length === 0) {
        const rawEmbed = text.match(
          /^\[embed:\s*([^\]]*)\]\((https?:\/\/[^\s]+?)(?:\s+"h=(\d+)")?\)$/i
        );
        if (rawEmbed && embedType) {
          replacements.push({
            pos,
            size: node.nodeSize,
            node: embedType.create({
              url: rawEmbed[2].trim(),
              caption: rawEmbed[1].trim(),
              height: rawEmbed[3] ? Number(rawEmbed[3]) || 0 : 0,
            }),
          });
          return false;
        }
        const rawBookmark = text.match(
          /^\[bookmark:\s*([^\]]*)\]\((https?:\/\/[^\s]+?)\)$/i
        );
        if (rawBookmark && bookmarkType) {
          replacements.push({
            pos,
            size: node.nodeSize,
            node: bookmarkType.create({
              url: rawBookmark[2].trim(),
              title: rawBookmark[1].trim(),
            }),
          });
          return false;
        }
      }
    }

    return true;
  });

  if (replacements.length === 0) return null;

  const tr = state.tr;
  for (let i = replacements.length - 1; i >= 0; i--) {
    const r = replacements[i];
    tr.replaceWith(r.pos, r.pos + r.size, r.node);
  }
  tr.setMeta('addToHistory', false);
  return tr;
}

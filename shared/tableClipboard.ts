import type {
  BaseConfig,
  BasePropertyDef,
  NoteFrontmatter,
  NoteSummary,
} from './types';
import {
  evaluateFormula,
  evaluateRollup,
  isStatusOptionFinished,
  toStringList,
  type TableColumnItem,
} from './baseEngine';
import { normalizeTagToken, stripInlineLinksToPlainText } from './frontmatter';

export interface TableCellCoord {
  rowId: string;
  colKey: string;
}

export interface TableCellRangeBounds {
  rowStart: number;
  rowEnd: number;
  colStart: number;
  colEnd: number;
  rowCount: number;
  colCount: number;
  cellCount: number;
}

/**
 * Computes normalized rectangular selection bounds for a pair of anchor/focus
 * coordinates against the currently visible flat row IDs and ordered column keys.
 */
export function getCellRangeBounds(
  anchor: TableCellCoord | null,
  focus: TableCellCoord | null,
  rowIds: string[],
  colKeys: string[]
): TableCellRangeBounds | null {
  const a = anchor || focus;
  const f = focus || anchor;
  if (!a || !f) return null;
  const r1 = rowIds.indexOf(a.rowId);
  const r2 = rowIds.indexOf(f.rowId);
  const c1 = colKeys.indexOf(a.colKey);
  const c2 = colKeys.indexOf(f.colKey);
  if (r1 === -1 || r2 === -1 || c1 === -1 || c2 === -1) return null;

  const rowStart = Math.min(r1, r2);
  const rowEnd = Math.max(r1, r2);
  const colStart = Math.min(c1, c2);
  const colEnd = Math.max(c1, c2);
  const rowCount = rowEnd - rowStart + 1;
  const colCount = colEnd - colStart + 1;
  return {
    rowStart,
    rowEnd,
    colStart,
    colEnd,
    rowCount,
    colCount,
    cellCount: rowCount * colCount,
  };
}

export function isCellInRangeBounds(
  rowIdx: number,
  colIdx: number,
  bounds: TableCellRangeBounds | null
): boolean {
  if (!bounds) return false;
  return (
    rowIdx >= bounds.rowStart &&
    rowIdx <= bounds.rowEnd &&
    colIdx >= bounds.colStart &&
    colIdx <= bounds.colEnd
  );
}

/**
 * Extracts a clean, copy-ready plain-text value for any Base table cell
 * (Title or any BasePropertyDef).
 */
export function formatCellValueForCopy(
  note: NoteSummary,
  col: TableColumnItem,
  base: BaseConfig,
  allBases: BaseConfig[],
  allNotes: NoteSummary[]
): string {
  if (col.kind === 'title') {
    return stripInlineLinksToPlainText(note.title || '').trim();
  }

  const prop = col.prop;
  const raw = prop.type === 'tags' ? note.tags : note.frontmatter[prop.key];

  switch (prop.type) {
    case 'checkbox':
      return raw === true || raw === 'true' ? 'true' : 'false';
    case 'number': {
      if (raw === undefined || raw === null || raw === '') return '';
      const num = typeof raw === 'number' ? raw : Number(raw);
      return Number.isFinite(num) ? String(num) : String(raw);
    }
    case 'multi_select':
    case 'tags':
    case 'files':
      return toStringList(raw).join(', ');
    case 'relation': {
      return toStringList(raw)
        .map((ref) =>
          ref
            .replace(/^\[\[/, '')
            .replace(/\]\]$/, '')
            .replace(/\.md$/i, '')
            .trim()
        )
        .filter(Boolean)
        .join(', ');
    }
    case 'formula': {
      const val = evaluateFormula(prop.formulaExpr, note);
      return val === '—' ? '' : String(val ?? '');
    }
    case 'rollup': {
      const res = evaluateRollup(note, prop, base, allBases, allNotes);
      return res.kind === 'empty' ? '' : res.display;
    }
    case 'created_time': {
      const val = note.frontmatter.created || (note.createdAt ? new Date(note.createdAt).toISOString().slice(0, 10) : '');
      return String(val || '');
    }
    case 'last_edited_time': {
      const val = note.frontmatter.updated || (note.updatedAt ? new Date(note.updatedAt).toISOString().slice(0, 10) : '');
      return String(val || '');
    }
    case 'id': {
      const stored = note.frontmatter[prop.key];
      if (stored !== undefined && stored !== null && String(stored).trim() !== '') {
        return String(stored);
      }
      const prefix = prop.idPrefix ? `${prop.idPrefix}-` : '';
      return `${prefix}${note.id.slice(-4).toUpperCase()}`;
    }
    case 'button':
      return prop.buttonLabel || prop.label;
    default: {
      if (raw === undefined || raw === null) return '';
      if (Array.isArray(raw)) return toStringList(raw).join(', ');
      return stripInlineLinksToPlainText(String(raw)).trim();
    }
  }
}

function escapeTsvCell(value: string): string {
  if (/[\t\r\n"]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Serializes a 2D grid of cell strings into Excel / Google Sheets / AppFlowy
 * compatible TSV (Tab-Separated Values).
 */
export function serializeGridToTsv(grid: string[][]): string {
  if (grid.length === 0) return '';
  if (grid.length === 1 && grid[0].length === 1) {
    // Single cell: keep exact plain text without surrounding quotes
    return grid[0][0];
  }
  return grid.map((row) => row.map(escapeTsvCell).join('\t')).join('\n');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Serializes a 2D grid of cell strings into a minimal HTML `<table>` for rich
 * clipboard pasting into spreadsheets or document editors.
 */
export function serializeGridToHtml(grid: string[][]): string {
  const rowsHtml = grid
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`
    )
    .join('');
  return `<table><tbody>${rowsHtml}</tbody></table>`;
}

/**
 * Builds the 2D text grid for a set of records and columns.
 */
export function buildCellTextGrid(
  rows: NoteSummary[],
  cols: TableColumnItem[],
  base: BaseConfig,
  allBases: BaseConfig[],
  allNotes: NoteSummary[]
): string[][] {
  return rows.map((row) =>
    cols.map((col) => formatCellValueForCopy(row, col, base, allBases, allNotes))
  );
}

/**
 * Parses spreadsheet TSV text (including RFC-4180 style quoted fields with
 * embedded tabs or newlines) into a 2D array of strings.
 */
export function parseTsvClipboard(rawText: string): string[][] {
  if (!rawText) return [];
  // Normalize CRLF -> LF and strip a single trailing newline often appended by Excel/Sheets
  const text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n$/, '');
  if (!text) return [];

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === '\t') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field);
  rows.push(row);
  return rows;
}

const READONLY_PROP_TYPES = new Set([
  'formula',
  'rollup',
  'button',
  'created_time',
  'created_by',
  'last_edited_time',
  'last_edited_by',
  'id',
]);

export function isPropertyEditableForPaste(prop: BasePropertyDef): boolean {
  return !READONLY_PROP_TYPES.has(prop.type);
}

/**
 * Converts a pasted plain-text string into a `NoteFrontmatter` patch for a
 * given `BasePropertyDef`. Returns `null` if the property is read-only or the
 * value cannot be coerced safely.
 */
export function parsePastedValueToPatch(
  rawText: string,
  prop: BasePropertyDef
): Partial<NoteFrontmatter> | null {
  if (!isPropertyEditableForPaste(prop)) return null;
  const trimmed = rawText.trim();

  switch (prop.type) {
    case 'checkbox': {
      const lower = trimmed.toLowerCase();
      const truthy =
        lower === 'true' ||
        lower === '1' ||
        lower === 'yes' ||
        lower === 'evet' ||
        lower === '✓' ||
        lower === '✔' ||
        lower === 'x' ||
        lower === 'checked';
      return { [prop.key]: truthy };
    }
    case 'number': {
      if (!trimmed) return { [prop.key]: null };
      // Support currency symbols, percent, spaces, and comma/dot decimals cleanly
      const cleaned = trimmed.replace(/[₺$€£%\s]/g, '').replace(/,/g, '.');
      const num = Number(cleaned);
      if (!Number.isFinite(num)) return null;
      return { [prop.key]: num };
    }
    case 'tags': {
      if (!trimmed) return { tags: [] };
      const tags = trimmed
        .split(/[,;]+/)
        .map((s) => normalizeTagToken(s))
        .filter(Boolean);
      return { tags: Array.from(new Set(tags)) };
    }
    case 'multi_select': {
      if (!trimmed) return { [prop.key]: [] };
      const items = trimmed
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      return { [prop.key]: Array.from(new Set(items)) };
    }
    case 'status': {
      if (!trimmed) return { [prop.key]: null, done: false };
      return {
        [prop.key]: trimmed,
        done: isStatusOptionFinished(prop.options, trimmed),
      };
    }
    case 'select':
    case 'priority': {
      return { [prop.key]: trimmed || null };
    }
    case 'date': {
      if (!trimmed) return { [prop.key]: null };
      return { [prop.key]: trimmed };
    }
    case 'relation': {
      if (!trimmed) return { [prop.key]: prop.multiRelation ? [] : null };
      const refs = trimmed
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => (s.startsWith('[[') && s.endsWith(']]') ? s : `[[${s}]]`));
      return { [prop.key]: prop.multiRelation ? refs : refs[0] || null };
    }
    default:
      return { [prop.key]: trimmed || null };
  }
}

/**
 * Returns a frontmatter patch that clears a cell's value (used for Delete / Backspace).
 */
export function buildClearCellPatch(
  prop: BasePropertyDef
): Partial<NoteFrontmatter> | null {
  if (!isPropertyEditableForPaste(prop)) return null;
  if (prop.type === 'checkbox') return { [prop.key]: false };
  if (prop.type === 'tags') return { tags: [] };
  if (prop.type === 'multi_select' || prop.type === 'files') return { [prop.key]: [] };
  if (prop.type === 'status') return { [prop.key]: null, done: false };
  return { [prop.key]: null };
}

/**
 * Writes both plain text (TSV) and HTML table representations to the system
 * clipboard, falling back cleanly to `writeText` when `ClipboardItem` is unavailable.
 */
export async function copyGridToClipboard(grid: string[][]): Promise<string> {
  const tsv = serializeGridToTsv(grid);
  if (typeof navigator === 'undefined' || !navigator.clipboard) {
    return tsv;
  }
  const isMultiCell = grid.length > 1 || (grid[0]?.length ?? 0) > 1;
  if (
    isMultiCell &&
    typeof ClipboardItem !== 'undefined' &&
    typeof navigator.clipboard.write === 'function'
  ) {
    try {
      const html = serializeGridToHtml(grid);
      const item = new ClipboardItem({
        'text/plain': new Blob([tsv], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      });
      await navigator.clipboard.write([item]);
      return tsv;
    } catch {
      // Fallback to writeText below
    }
  }
  await navigator.clipboard.writeText(tsv).catch(() => {});
  return tsv;
}

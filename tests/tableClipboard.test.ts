import { describe, expect, it } from 'vitest';
import type { BaseConfig, BasePropertyDef, NoteSummary } from '../shared/types';
import type { TableColumnItem } from '../shared/baseEngine';
import {
  buildCellTextGrid,
  buildClearCellPatch,
  formatCellValueForCopy,
  getCellRangeBounds,
  isCellInRangeBounds,
  parsePastedValueToPatch,
  parseTsvClipboard,
  serializeGridToHtml,
  serializeGridToTsv,
} from '../shared/tableClipboard';

const SAMPLE_PROPS: BasePropertyDef[] = [
  {
    key: 'status',
    label: 'Status',
    type: 'status',
    options: [
      { value: 'Todo', color: 'slate', group: 'not_started' },
      { value: 'Done', color: 'sage', group: 'finished' },
    ],
  },
  { key: 'amount', label: 'Amount', type: 'number' },
  { key: 'done_flag', label: 'Done', type: 'checkbox' },
  { key: 'tags_prop', label: 'Tags', type: 'tags' },
  { key: 'labels', label: 'Labels', type: 'multi_select' },
  { key: 'due', label: 'Due', type: 'date' },
  { key: 'total', label: 'Total', type: 'formula', formulaExpr: 'amount * 2' },
];

const SAMPLE_BASE: BaseConfig = {
  id: 'Tasks.base',
  name: 'Tasks',
  icon: 'ms:database',
  properties: SAMPLE_PROPS,
  views: [],
};

const SAMPLE_NOTES: NoteSummary[] = [
  {
    id: 'n1',
    name: 'Design grid',
    title: 'Design grid',
    folder: 'Tasks',
    path: 'Tasks/Design grid.md',
    tags: ['ui', 'table'],
    links: [],
    frontmatter: {
      status: 'Done',
      amount: 42,
      done_flag: true,
      labels: ['Alpha', 'Beta'],
      due: '2026-12-28',
    },
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  },
  {
    id: 'n2',
    name: 'Ship calendar',
    title: 'Ship calendar',
    folder: 'Tasks',
    path: 'Tasks/Ship calendar.md',
    tags: [],
    links: [],
    frontmatter: {
      status: 'Todo',
      amount: 10,
      done_flag: false,
      labels: [],
      due: '',
    },
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  },
];

describe('tableClipboard', () => {
  it('computes rectangular cell range bounds regardless of drag direction', () => {
    const rowIds = ['r1', 'r2', 'r3', 'r4'];
    const colKeys = ['title', 'status', 'amount', 'due'];

    const bounds = getCellRangeBounds(
      { rowId: 'r3', colKey: 'amount' },
      { rowId: 'r1', colKey: 'status' },
      rowIds,
      colKeys
    );

    expect(bounds).toEqual({
      rowStart: 0,
      rowEnd: 2,
      colStart: 1,
      colEnd: 2,
      rowCount: 3,
      colCount: 2,
      cellCount: 6,
    });
    expect(isCellInRangeBounds(1, 1, bounds)).toBe(true);
    expect(isCellInRangeBounds(0, 0, bounds)).toBe(false);
    expect(isCellInRangeBounds(3, 2, bounds)).toBe(false);
  });

  it('formats all property cell types cleanly for clipboard copy', () => {
    const note = SAMPLE_NOTES[0];
    expect(
      formatCellValueForCopy(note, { kind: 'title', key: 'title' }, SAMPLE_BASE, [SAMPLE_BASE], SAMPLE_NOTES)
    ).toBe('Design grid');
    expect(
      formatCellValueForCopy(note, { kind: 'prop', key: 'status', prop: SAMPLE_PROPS[0] }, SAMPLE_BASE, [SAMPLE_BASE], SAMPLE_NOTES)
    ).toBe('Done');
    expect(
      formatCellValueForCopy(note, { kind: 'prop', key: 'amount', prop: SAMPLE_PROPS[1] }, SAMPLE_BASE, [SAMPLE_BASE], SAMPLE_NOTES)
    ).toBe('42');
    expect(
      formatCellValueForCopy(note, { kind: 'prop', key: 'done_flag', prop: SAMPLE_PROPS[2] }, SAMPLE_BASE, [SAMPLE_BASE], SAMPLE_NOTES)
    ).toBe('true');
    expect(
      formatCellValueForCopy(note, { kind: 'prop', key: 'tags_prop', prop: SAMPLE_PROPS[3] }, SAMPLE_BASE, [SAMPLE_BASE], SAMPLE_NOTES)
    ).toBe('ui, table');
    expect(
      formatCellValueForCopy(note, { kind: 'prop', key: 'labels', prop: SAMPLE_PROPS[4] }, SAMPLE_BASE, [SAMPLE_BASE], SAMPLE_NOTES)
    ).toBe('Alpha, Beta');
    expect(
      formatCellValueForCopy(note, { kind: 'prop', key: 'total', prop: SAMPLE_PROPS[6] }, SAMPLE_BASE, [SAMPLE_BASE], SAMPLE_NOTES)
    ).toBe('84');
  });

  it('serializes grids to TSV and HTML and round-trips quoted TSV fields', () => {
    const cols: TableColumnItem[] = [
      { kind: 'title', key: 'title' },
      { kind: 'prop', key: 'status', prop: SAMPLE_PROPS[0] },
      { kind: 'prop', key: 'amount', prop: SAMPLE_PROPS[1] },
    ];
    const grid = buildCellTextGrid(SAMPLE_NOTES, cols, SAMPLE_BASE, [SAMPLE_BASE], SAMPLE_NOTES);
    const tsv = serializeGridToTsv(grid);
    expect(tsv).toBe('Design grid\tDone\t42\nShip calendar\tTodo\t10');
    expect(parseTsvClipboard(tsv)).toEqual(grid);

    const html = serializeGridToHtml([['A & B', 'C']]);
    expect(html).toBe('<table><tbody><tr><td>A &amp; B</td><td>C</td></tr></tbody></table>');

    // Quoted multi-line & embedded-tab cell round-trip
    const tricky = [['Line 1\nLine 2', 'Has "quote"\tand tab']];
    const serializedTricky = serializeGridToTsv([
      ['Header 1', 'Header 2'],
      tricky[0],
    ]);
    expect(parseTsvClipboard(serializedTricky)).toEqual([
      ['Header 1', 'Header 2'],
      tricky[0],
    ]);
  });

  it('parses pasted strings into typed frontmatter patches and ignores read-only columns', () => {
    expect(parsePastedValueToPatch('Done', SAMPLE_PROPS[0])).toEqual({
      status: 'Done',
      done: true,
    });
    expect(parsePastedValueToPatch('125,50 ₺', SAMPLE_PROPS[1])).toEqual({
      amount: 125.5,
    });
    expect(parsePastedValueToPatch('not-a-number', SAMPLE_PROPS[1])).toBeNull();
    expect(parsePastedValueToPatch('evet', SAMPLE_PROPS[2])).toEqual({
      done_flag: true,
    });
    expect(parsePastedValueToPatch('false', SAMPLE_PROPS[2])).toEqual({
      done_flag: false,
    });
    expect(parsePastedValueToPatch('#design, roadmap', SAMPLE_PROPS[3])).toEqual({
      tags: ['design', 'roadmap'],
    });
    expect(parsePastedValueToPatch('One, Two', SAMPLE_PROPS[4])).toEqual({
      labels: ['One', 'Two'],
    });
    // Formula is read-only
    expect(parsePastedValueToPatch('999', SAMPLE_PROPS[6])).toBeNull();
  });

  it('builds clear patches for editable properties and returns null for read-only ones', () => {
    expect(buildClearCellPatch(SAMPLE_PROPS[0])).toEqual({ status: null, done: false });
    expect(buildClearCellPatch(SAMPLE_PROPS[2])).toEqual({ done_flag: false });
    expect(buildClearCellPatch(SAMPLE_PROPS[3])).toEqual({ tags: [] });
    expect(buildClearCellPatch(SAMPLE_PROPS[6])).toBeNull();
  });
});

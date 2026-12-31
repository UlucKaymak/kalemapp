import { describe, expect, it } from 'vitest';
import { Schema } from '@tiptap/pm/model';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import {
  computeOrderedNumbersForSiblings,
  formatAlphaIndex,
  formatOrderedListMarker,
  formatRomanIndex,
} from '../src/components/editor/extensions/KalemListBlocks';
import {
  decideAutoPairAction,
  shouldDeleteEmptyPair,
} from '../src/components/editor/extensions/AutoPairsExtension';
import {
  deleteTopLevelBlocks,
  duplicateTopLevelBlocks,
  getSelectedTopLevelBlockIndices,
  handleBackspaceAfterProtectedBlock,
  handleBackspaceAtEmptyFirstLine,
  handleBackspaceAtFirstBodyBlock,
  moveTopLevelBlocks,
} from '../src/components/editor/blockOps';
import {
  ensureLeadingH1,
  extractExcerpt,
  extractLeadingH1,
  replaceLeadingH1,
} from '../shared/frontmatter';
import { matchTurnIntoDigitEvent } from '../src/components/editor/extensions/KalemShortcuts';
import {
  convertPastedKalemMarkdownToHtml,
  convertPastedMarkdownToHtml,
  flattenListsToBlocksHtml,
  markdownToKalemHtml,
  tiptapDocToMarkdown,
} from '../src/lib/markdown';
import {
  getWikilinkChoices,
  resolveTreeItemDropWikilinkAttrs,
  resolveWikilinkInsertAttrs,
} from '../src/components/editor/WikilinkPopup';
import { formatInlineLinkToken } from '../src/components/common/InlineLinkAutocomplete';
import { WikilinkNode } from '../src/components/editor/extensions/WikilinkNode';

const flatBlockSchema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: {
      group: 'block',
      content: 'inline*',
      attrs: { blockColor: { default: null }, blockBg: { default: null } },
      toDOM: () => ['p', 0],
    },
    bulletItem: {
      group: 'block',
      content: 'inline*',
      attrs: {
        indent: { default: 0 },
        blockColor: { default: null },
        blockBg: { default: null },
      },
      toDOM: () => ['div', { 'data-type': 'bullet-item' }, 0],
    },
    orderedItem: {
      group: 'block',
      content: 'inline*',
      attrs: {
        indent: { default: 0 },
        start: { default: null },
        blockColor: { default: null },
        blockBg: { default: null },
      },
      toDOM: () => ['div', { 'data-type': 'ordered-item' }, 0],
    },
    todoItem: {
      group: 'block',
      content: 'inline*',
      attrs: {
        checked: { default: false },
        indent: { default: 0 },
        blockColor: { default: null },
        blockBg: { default: null },
      },
      toDOM: () => ['div', { 'data-type': 'todo-item' }, 0],
    },
    text: { group: 'inline' },
  },
  marks: {
    bold: { toDOM: () => ['strong', 0] },
    underline: { toDOM: () => ['u', 0] },
  },
});

describe('Kalem independent flat list blocks', () => {
  it('computes sequential, nested, custom-start, and paragraph-reset ordered list numbers', () => {
    const counts = computeOrderedNumbersForSiblings([
      { typeName: 'orderedItem', indent: 0 },
      { typeName: 'orderedItem', indent: 0 },
      { typeName: 'orderedItem', indent: 1 },
      { typeName: 'orderedItem', indent: 1 },
      { typeName: 'bulletItem', indent: 2 },
      { typeName: 'orderedItem', indent: 0 },
      { typeName: 'paragraph' },
      { typeName: 'orderedItem', indent: 0, start: 5 },
      { typeName: 'orderedItem', indent: 0 },
    ]);

    expect(counts).toEqual([1, 2, 1, 2, null, 3, null, 5, 6]);
  });

  it('formats Kalem numbered list markers across indent levels (1., a., i.)', () => {
    expect(formatOrderedListMarker(0, 1)).toBe('1.');
    expect(formatOrderedListMarker(0, 12)).toBe('12.');
    expect(formatOrderedListMarker(1, 1)).toBe('a.');
    expect(formatOrderedListMarker(1, 26)).toBe('z.');
    expect(formatAlphaIndex(27)).toBe('aa');
    expect(formatOrderedListMarker(2, 1)).toBe('i.');
    expect(formatOrderedListMarker(2, 4)).toBe('iv.');
    expect(formatRomanIndex(9)).toBe('ix');
    expect(formatOrderedListMarker(3, 2)).toBe('2.');
  });

  it('flattens nested Markdown lists, custom start numbers, todos, and per-item colors into independent blocks', () => {
    const md = [
      '- First bullet',
      '  - Nested bullet',
      '- <!-- block-style: bg=yellow --> Highlighted bullet',
      '',
      '5. Fifth item',
      '6. Sixth item',
      '   1. Sub step',
      '',
      '- [ ] Open task',
      '  - [x] Done subtask',
    ].join('\n');

    const html = markdownToKalemHtml(md);

    expect(html).not.toContain('<ul>');
    expect(html).not.toContain('<ol>');
    expect(html).toContain('<div data-type="bullet-item" data-indent="0">First bullet</div>');
    expect(html).toContain('<div data-type="bullet-item" data-indent="1">Nested bullet</div>');
    expect(html).toContain(
      '<div data-type="bullet-item" data-indent="0" data-block-bg="yellow">Highlighted bullet</div>'
    );
    expect(html).toContain(
      '<div data-type="ordered-item" data-indent="0" data-start="5">Fifth item</div>'
    );
    expect(html).toContain('<div data-type="ordered-item" data-indent="0">Sixth item</div>');
    expect(html).toContain('<div data-type="ordered-item" data-indent="1">Sub step</div>');
    expect(html).toContain(
      '<div data-type="todo-item" data-checked="false" data-indent="0">Open task</div>'
    );
    expect(html).toContain(
      '<div data-type="todo-item" data-checked="true" data-indent="1">Done subtask</div>'
    );

    // Pasted external nested HTML also flattens cleanly
    const pasted = '<ul><li>One<ul><li>Two</li></ul></li></ul>';
    expect(flattenListsToBlocksHtml(pasted)).toBe(
      '<div data-type="bullet-item" data-indent="0">One</div><div data-type="bullet-item" data-indent="1">Two</div>'
    );
  });

  it('serializes flat list blocks and underline marks back to clean CommonMark Markdown', () => {
    const { doc, paragraph, bulletItem, orderedItem, todoItem } = flatBlockSchema.nodes;
    const { underline } = flatBlockSchema.marks;

    const pmDoc = doc.create(null, [
      paragraph.create(null, [
        flatBlockSchema.text('Intro '),
        flatBlockSchema.text('underlined', [underline.create()]),
      ]),
      bulletItem.create({ indent: 0 }, flatBlockSchema.text('Alpha')),
      bulletItem.create({ indent: 1 }, flatBlockSchema.text('Alpha child')),
      bulletItem.create({ indent: 0, blockBg: 'blue' }, flatBlockSchema.text('Beta')),
      paragraph.create(null, flatBlockSchema.text('Steps:')),
      orderedItem.create({ indent: 0 }, flatBlockSchema.text('One')),
      orderedItem.create({ indent: 0 }, flatBlockSchema.text('Two')),
      orderedItem.create({ indent: 1 }, flatBlockSchema.text('Sub A')),
      orderedItem.create({ indent: 1 }, flatBlockSchema.text('Sub B')),
      orderedItem.create({ indent: 0 }, flatBlockSchema.text('Three')),
      paragraph.create(null, flatBlockSchema.text('Tasks:')),
      todoItem.create({ indent: 0, checked: false }, flatBlockSchema.text('Write tests')),
      todoItem.create({ indent: 1, checked: true }, flatBlockSchema.text('Run vitest')),
    ]);

    const md = tiptapDocToMarkdown(pmDoc);
    expect(md).toBe(
      [
        'Intro <u>underlined</u>',
        '',
        '- Alpha',
        '  - Alpha child',
        '- <!-- block-style: bg=blue --> Beta',
        '',
        'Steps:',
        '',
        '1. One',
        '2. Two',
        '   1. Sub A',
        '   2. Sub B',
        '3. Three',
        '',
        'Tasks:',
        '',
        '- [ ] Write tests',
        '  - [x] Run vitest',
      ].join('\n')
    );
  });
});

describe('Auto-closing pairs & smart wrap', () => {
  const baseCtx = {
    prevChar: '',
    prevTwoChars: '',
    nextChar: '',
    hasSelection: false,
    sameTextblock: true,
    inCodeBlock: false,
    inInlineCode: false,
  };

  it('auto-closes parentheses, brackets, braces, quotes, and backticks', () => {
    expect(decideAutoPairAction({ ...baseCtx, typed: '(' })).toEqual({
      action: 'insert-pair',
      open: '(',
      close: ')',
    });
    expect(decideAutoPairAction({ ...baseCtx, typed: '[' })).toEqual({
      action: 'insert-pair',
      open: '[',
      close: ']',
    });
    expect(decideAutoPairAction({ ...baseCtx, typed: '{' })).toEqual({
      action: 'insert-pair',
      open: '{',
      close: '}',
    });
    expect(decideAutoPairAction({ ...baseCtx, typed: '"' })).toEqual({
      action: 'insert-pair',
      open: '"',
      close: '"',
    });
    expect(decideAutoPairAction({ ...baseCtx, typed: "'" })).toEqual({
      action: 'insert-pair',
      open: "'",
      close: "'",
    });
    expect(decideAutoPairAction({ ...baseCtx, typed: '`' })).toEqual({
      action: 'insert-pair',
      open: '`',
      close: '`',
    });
  });

  it('supports [[Wikilink]] double bracket nesting without breaking', () => {
    expect(
      decideAutoPairAction({ ...baseCtx, typed: '[', prevChar: '[', nextChar: ']' })
    ).toEqual({
      action: 'insert-pair',
      open: '[',
      close: ']',
    });
  });

  it('never auto-closes single quotes on Turkish or English apostrophes', () => {
    expect(decideAutoPairAction({ ...baseCtx, typed: "'", prevChar: 'n' })).toEqual({
      action: 'none',
    });
    expect(decideAutoPairAction({ ...baseCtx, typed: "'", prevChar: 'ç' })).toEqual({
      action: 'none',
    });
  });

  it('does not auto-close the third backtick of a ``` code fence', () => {
    expect(
      decideAutoPairAction({ ...baseCtx, typed: '`', prevChar: '`', prevTwoChars: '``' })
    ).toEqual({
      action: 'none',
    });
  });

  it('wraps selected text and toggles inline code on backtick outside code blocks', () => {
    expect(
      decideAutoPairAction({ ...baseCtx, typed: '(', hasSelection: true })
    ).toEqual({
      action: 'wrap',
      open: '(',
      close: ')',
    });
    expect(
      decideAutoPairAction({ ...baseCtx, typed: '`', hasSelection: true, inCodeBlock: false })
    ).toEqual({
      action: 'toggle-code-mark',
    });
    expect(
      decideAutoPairAction({ ...baseCtx, typed: '`', hasSelection: true, inCodeBlock: true })
    ).toEqual({
      action: 'wrap',
      open: '`',
      close: '`',
    });
  });

  it('skips over matching closing characters and deletes empty pairs on Backspace', () => {
    expect(decideAutoPairAction({ ...baseCtx, typed: ')', nextChar: ')' })).toEqual({
      action: 'skip',
    });
    expect(decideAutoPairAction({ ...baseCtx, typed: ']', nextChar: ']' })).toEqual({
      action: 'skip',
    });
    expect(shouldDeleteEmptyPair('(', ')')).toBe(true);
    expect(shouldDeleteEmptyPair('[', ']')).toBe(true);
    expect(shouldDeleteEmptyPair('"', '"')).toBe(true);
    expect(shouldDeleteEmptyPair('(', ']')).toBe(false);
  });
});

describe('Kalem keyboard block operations (move & duplicate)', () => {
  it('moves a single block up/down while preserving caret offset', () => {
    const { doc, bulletItem } = flatBlockSchema.nodes;
    const initialDoc = doc.create(null, [
      bulletItem.create({ indent: 0 }, flatBlockSchema.text('First')),
      bulletItem.create({ indent: 0 }, flatBlockSchema.text('Second')),
      bulletItem.create({ indent: 0 }, flatBlockSchema.text('Third')),
    ]);

    // Put caret after "Sec" inside block 1 ("Second")
    const block1Start = initialDoc.child(0).nodeSize;
    let state = EditorState.create({
      doc: initialDoc,
      selection: TextSelection.create(initialDoc, block1Start + 4),
    });

    expect(getSelectedTopLevelBlockIndices(state)).toEqual([1]);

    const movedUp = moveTopLevelBlocks(state, [1], 'up');
    expect(movedUp).not.toBeNull();
    state = state.apply(movedUp!.tr);
    expect(movedUp!.newIndices).toEqual([0]);
    expect(state.doc.child(0).textContent).toBe('Second');
    expect(state.doc.child(1).textContent).toBe('First');
    // Caret stays right after "Sec" (offset 4 from pos 0)
    expect(state.selection.from).toBe(4);

    // Moving further up from index 0 is a safe no-op
    expect(moveTopLevelBlocks(state, [0], 'up')).toBeNull();

    const movedDown = moveTopLevelBlocks(state, [0], 'down');
    expect(movedDown).not.toBeNull();
    state = state.apply(movedDown!.tr);
    expect(state.doc.child(0).textContent).toBe('First');
    expect(state.doc.child(1).textContent).toBe('Second');
  });

  it('duplicates a block immediately below and moves caret into the copy', () => {
    const { doc, orderedItem } = flatBlockSchema.nodes;
    const initialDoc = doc.create(null, [
      orderedItem.create({ indent: 0 }, flatBlockSchema.text('Step A')),
      orderedItem.create({ indent: 0 }, flatBlockSchema.text('Step B')),
    ]);
    const state = EditorState.create({ doc: initialDoc });

    const dup = duplicateTopLevelBlocks(state, [0]);
    expect(dup).not.toBeNull();
    const nextState = state.apply(dup!.tr);
    expect(nextState.doc.childCount).toBe(3);
    expect(nextState.doc.child(0).textContent).toBe('Step A');
    expect(nextState.doc.child(1).textContent).toBe('Step A');
    expect(nextState.doc.child(2).textContent).toBe('Step B');
    expect(dup!.newIndices).toEqual([1]);
    expect(getSelectedTopLevelBlockIndices(nextState)).toEqual([1]);
  });

  it('matches Kalem Turn-Into 0-9 shortcuts on both macOS (Cmd+Opt+0-9) and Windows/Linux (Ctrl+Shift+0-9)', () => {
    // macOS Cmd+Option+1..9
    expect(
      matchTurnIntoDigitEvent({
        metaKey: true,
        ctrlKey: false,
        altKey: true,
        shiftKey: false,
        code: 'Digit1',
      })
    ).toBe(1);
    expect(
      matchTurnIntoDigitEvent({
        metaKey: true,
        ctrlKey: false,
        altKey: true,
        shiftKey: false,
        code: 'Digit0',
      })
    ).toBe(0);

    // Windows/Linux Ctrl+Shift+0..9 (official Kalem)
    expect(
      matchTurnIntoDigitEvent({
        metaKey: false,
        ctrlKey: true,
        altKey: false,
        shiftKey: true,
        code: 'Digit4',
      })
    ).toBe(4);

    // Windows/Linux Ctrl+Alt+0..9 fallback
    expect(
      matchTurnIntoDigitEvent({
        metaKey: false,
        ctrlKey: true,
        altKey: true,
        shiftKey: false,
        code: 'Digit7',
      })
    ).toBe(7);

    // Plain Cmd+1 (tab switch) or Cmd+Shift+1 (macOS) must NOT match Turn-Into
    expect(
      matchTurnIntoDigitEvent({
        metaKey: true,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        code: 'Digit1',
      })
    ).toBeNull();
    expect(
      matchTurnIntoDigitEvent({
        metaKey: true,
        ctrlKey: false,
        altKey: false,
        shiftKey: true,
        code: 'Digit1',
      })
    ).toBeNull();
  });
});

describe('Pasted wikilinks & mentions conversion', () => {
  it('converts multi-line copied wikilinks into separate live wikilink paragraphs', () => {
    const html = convertPastedKalemMarkdownToHtml(
      '[[Kardiya: Chapter 1]]\n[[The Tales of the Trade - VA]]'
    );
    expect(html).not.toBeNull();
    expect(html).toContain('data-type="wikilink"');
    expect(html).toContain('data-target="Kardiya: Chapter 1"');
    expect(html).toContain('data-target="The Tales of the Trade - VA"');
    expect((html!.match(/<p>/g) || []).length).toBe(2);
  });

  it('keeps single-line wikilinks inline without wrapping in a paragraph', () => {
    const html = convertPastedKalemMarkdownToHtml('See [[Kardiya: Chapter 1]] now');
    expect(html).toBe(
      'See <span data-type="wikilink" data-target="Kardiya: Chapter 1" data-label="Kardiya: Chapter 1">Kardiya: Chapter 1</span> now'
    );
  });

  it('converts pasted member mentions into live mention spans and ignores plain text', () => {
    const html = convertPastedKalemMarkdownToHtml('@[UlucKaymak](member:uluckaymak10)');
    expect(html).toContain('data-type="mention"');
    expect(html).toContain('data-mention-kind="member"');
    expect(html).toContain('data-mention-id="uluckaymak10"');
    expect(convertPastedKalemMarkdownToHtml('Just regular plain text')).toBeNull();
  });

  it('uses clean target name as wikilink label when creating a new page link via [[]]', () => {
    const enChoices = getWikilinkChoices([], [], 'Oğuzhandan Gelen', 'en');
    const enNew = enChoices.find((c) => c.isNew);
    expect(enNew).toBeDefined();
    expect(enNew!.label).toBe('Create "Oğuzhandan Gelen"');
    expect(resolveWikilinkInsertAttrs(enNew!)).toEqual({
      target: 'Oğuzhandan Gelen',
      label: 'Oğuzhandan Gelen',
    });

    const trChoices = getWikilinkChoices([], [], 'Oğuzhandan Gelen', 'tr');
    const trNew = trChoices.find((c) => c.isNew);
    expect(trNew).toBeDefined();
    expect(resolveWikilinkInsertAttrs(trNew!)).toEqual({
      target: 'Oğuzhandan Gelen',
      label: 'Oğuzhandan Gelen',
    });
  });

  it('protects horizontalRule (---) divider when pressing Backspace at start of the block below it', () => {
    const hrSchema = new Schema({
      nodes: {
        doc: { content: 'block+' },
        paragraph: { group: 'block', content: 'text*' },
        horizontalRule: { group: 'block' },
        codeBlock: { group: 'block', content: 'text*' },
        text: { group: 'inline' },
      },
    });
    const { doc, paragraph, horizontalRule, codeBlock } = hrSchema.nodes;

    // Case 1: Empty trailing paragraph directly below <hr> -> intercepted no-op (keeps <hr> and <p> intact)
    const d1 = doc.create(null, [
      paragraph.create(null, hrSchema.text('Above')),
      horizontalRule.create(),
      paragraph.create(),
    ]);
    const hrEndPos1 = d1.child(0).nodeSize + d1.child(1).nodeSize;
    const s1 = EditorState.create({
      doc: d1,
      selection: TextSelection.create(d1, hrEndPos1 + 1),
    });
    const r1 = handleBackspaceAfterProtectedBlock(s1);
    expect(r1).toEqual({ tr: null });

    // Case 2: Non-empty paragraph directly below <hr> at offset 0 -> intercepted no-op (never deletes <hr>)
    const d2 = doc.create(null, [
      paragraph.create(null, hrSchema.text('Above')),
      horizontalRule.create(),
      paragraph.create(null, hrSchema.text('Below')),
    ]);
    const hrEndPos2 = d2.child(0).nodeSize + d2.child(1).nodeSize;
    const s2 = EditorState.create({
      doc: d2,
      selection: TextSelection.create(d2, hrEndPos2 + 1),
    });
    expect(handleBackspaceAfterProtectedBlock(s2)).toEqual({ tr: null });

    // Offset > 0 inside paragraph below <hr> -> returns null so normal character deletion works
    const s2Mid = EditorState.create({
      doc: d2,
      selection: TextSelection.create(d2, hrEndPos2 + 3),
    });
    expect(handleBackspaceAfterProtectedBlock(s2Mid)).toBeNull();

    // Case 3: Empty paragraph between <hr> and a following paragraph -> removes blank line, keeps <hr>, places TextSelection in next paragraph
    const d3 = doc.create(null, [
      paragraph.create(null, hrSchema.text('Above')),
      horizontalRule.create(),
      paragraph.create(),
      paragraph.create(null, hrSchema.text('Next')),
    ]);
    const hrEndPos3 = d3.child(0).nodeSize + d3.child(1).nodeSize;
    const s3 = EditorState.create({
      doc: d3,
      selection: TextSelection.create(d3, hrEndPos3 + 1),
    });
    const r3 = handleBackspaceAfterProtectedBlock(s3);
    expect(r3?.tr).not.toBeNull();
    const nextState3 = s3.apply(r3!.tr!);
    expect(nextState3.doc.childCount).toBe(3);
    expect(nextState3.doc.child(1).type.name).toBe('horizontalRule');
    expect(nextState3.doc.child(2).textContent).toBe('Next');
    expect(nextState3.selection).toBeInstanceOf(TextSelection);
    expect(nextState3.selection.$from.parent.textContent).toBe('Next');

    // Case 4: Empty codeBlock right below <hr> -> converts to paragraph without touching <hr>
    const d4 = doc.create(null, [horizontalRule.create(), codeBlock.create()]);
    const s4 = EditorState.create({
      doc: d4,
      selection: TextSelection.create(d4, d4.child(0).nodeSize + 1),
    });
    const r4 = handleBackspaceAfterProtectedBlock(s4);
    expect(r4?.tr).not.toBeNull();
    const nextState4 = s4.apply(r4!.tr!);
    expect(nextState4.doc.child(0).type.name).toBe('horizontalRule');
    expect(nextState4.doc.child(1).type.name).toBe('paragraph');
  });

  it('parses image and file-attachment markdown lines whose asset paths contain spaces', () => {
    const html = markdownToKalemHtml(
      [
        '![](_assets/mxomqukp-Screenshot 2026-12-15 at 14.39.24.png)',
        '![Ekran Görüntüsü](_assets/Screenshot 2026-12-15 at 14.45.24.png "crop=0.1,0.2,0.8,0.6")',
        '[pdf: Rapor 2026.pdf](_assets/Rapor 2026 Final.pdf "embed")',
      ].join('\n\n')
    );

    expect(html).toContain('data-type="image-block"');
    expect(html).toContain('data-src="_assets/mxomqukp-Screenshot 2026-12-15 at 14.39.24.png"');
    expect(html).toContain('data-src="_assets/Screenshot 2026-12-15 at 14.45.24.png"');
    expect(html).toContain('data-crop="0.1,0.2,0.8,0.6"');
    expect(html).toContain('data-type="file-attachment"');
    expect(html).toContain('data-src="_assets/Rapor 2026 Final.pdf"');
    expect(html).toContain('data-display="embed"');
  });

  it('supports #heading, |alias, duplicate folder disambiguation, and members/canvases in WikilinkPopup', () => {
    const sampleNotes = [
      {
        id: 'Work/Meeting.md',
        path: 'Work/Meeting.md',
        folder: 'Work',
        name: 'Meeting',
        title: 'Meeting',
        tags: [],
        outgoingLinks: [],
        headings: [],
        wordCount: 10,
        excerpt: '',
        frontmatter: {},
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'Personal/Meeting.md',
        path: 'Personal/Meeting.md',
        folder: 'Personal',
        name: 'Meeting',
        title: 'Meeting',
        tags: [],
        outgoingLinks: [],
        headings: [],
        wordCount: 10,
        excerpt: '',
        frontmatter: {},
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    // Duplicate names across folders should use full relative path without .md
    const dupChoices = getWikilinkChoices(sampleNotes, [], 'Meet', 'en');
    expect(dupChoices.some((c) => c.target === 'Work/Meeting')).toBe(true);
    expect(dupChoices.some((c) => c.target === 'Personal/Meeting')).toBe(true);

    // Note#Heading and Note|Alias should match existing note instead of suggesting isNew
    const headingChoices = getWikilinkChoices(sampleNotes, [], 'Meeting#Agenda', 'en');
    expect(headingChoices.some((c) => c.isNew)).toBe(false);
    expect(resolveWikilinkInsertAttrs(headingChoices[0])).toEqual({
      target: 'Work/Meeting',
      heading: 'Agenda',
      label: 'Work/Meeting#Agenda',
    });

    const aliasChoices = getWikilinkChoices(
      sampleNotes,
      [],
      'Meeting#Agenda|Weekly Sync',
      'en'
    );
    expect(aliasChoices.some((c) => c.isNew)).toBe(false);
    expect(resolveWikilinkInsertAttrs(aliasChoices[0])).toEqual({
      target: 'Work/Meeting',
      heading: 'Agenda',
      label: 'Weekly Sync',
    });

    // Member match should suppress isNew and surface member choice
    const memberChoices = getWikilinkChoices(
      [],
      [],
      'Uluç',
      'tr',
      [],
      [{ id: 'm1', name: 'Uluç', handle: 'uluc' }]
    );
    expect(memberChoices.some((c) => c.isNew)).toBe(false);
    expect(memberChoices[0]?.isMember).toBe(true);

    // formatInlineLinkToken preserves #heading and alias
    expect(
      formatInlineLinkToken({
        source: 'wikilink',
        item: {
          target: '',
          heading: 'Kurulum',
          label: 'Kurulum',
          subtitle: '',
          isHeading: true,
        },
      })
    ).toBe('[[#Kurulum]]');
    expect(
      formatInlineLinkToken({
        source: 'wikilink',
        item: aliasChoices[0],
      })
    ).toBe('[[Work/Meeting#Agenda|Weekly Sync]]');
  });

  it('resolves wikilink attrs for note, base, canvas, and generic file dragged from file browser', () => {
    const notes = [
      {
        id: 'Projects/Roadmap.md',
        path: 'Projects/Roadmap.md',
        folder: 'Projects',
        name: 'Roadmap',
        title: 'Q1 Roadmap',
        tags: [],
        outgoingLinks: [],
        headings: [],
        wordCount: 5,
        excerpt: '',
        frontmatter: {},
        createdAt: 1,
        updatedAt: 1,
      },
    ];
    const bases = [
      {
        id: 'Tasks.base',
        name: 'Tasks',
        properties: [],
        views: [],
      } as any,
    ];
    const canvases = [
      {
        id: 'Design/System.canvas',
        path: 'Design/System.canvas',
        folder: 'Design',
        name: 'System',
      },
    ];

    expect(
      resolveTreeItemDropWikilinkAttrs(
        { type: 'note', id: 'Projects/Roadmap.md', name: 'Roadmap' },
        notes,
        bases,
        canvases
      )
    ).toEqual({ target: 'Projects/Roadmap', label: 'Projects/Roadmap' });

    expect(
      resolveTreeItemDropWikilinkAttrs(
        { type: 'base', id: 'Tasks.base', name: 'Tasks.base' },
        notes,
        bases,
        canvases
      )
    ).toEqual({ target: 'Tasks.base', label: 'Tasks' });

    expect(
      resolveTreeItemDropWikilinkAttrs(
        { type: 'canvas', id: 'Design/System.canvas', name: 'System.canvas' },
        notes,
        bases,
        canvases
      )
    ).toEqual({ target: 'Design/System.canvas', label: 'Design/System.canvas' });

    // Even a unique note in a subfolder should always produce a vault-relative path target in WikilinkPopup
    const uniqueChoices = getWikilinkChoices(notes, bases, 'Road', 'en', [], [], canvases);
    expect(uniqueChoices[0]?.target).toBe('Projects/Roadmap');
    expect(resolveWikilinkInsertAttrs(uniqueChoices[0])).toEqual({
      target: 'Projects/Roadmap',
      heading: undefined,
      label: 'Projects/Roadmap',
    });

    expect(
      resolveTreeItemDropWikilinkAttrs(
        { type: 'file', id: 'docs/Spec.pdf', name: 'Spec.pdf' },
        notes,
        bases,
        canvases
      )
    ).toEqual({ target: 'docs/Spec.pdf', label: 'Spec.pdf' });

    expect(
      resolveTreeItemDropWikilinkAttrs(
        { type: 'folder', id: 'Projects', name: 'Projects' },
        notes,
        bases,
        canvases
      )
    ).toBeNull();
  });

  it('replaces the entire [[target]] text without leaving surrounding [[ and ]] brackets on WikilinkNode InputRule', () => {
    const schema = new Schema({
      nodes: {
        doc: { content: 'block+' },
        paragraph: { group: 'block', content: 'inline*', toDOM: () => ['p', 0] },
        text: { group: 'inline' },
        wikilink: {
          group: 'inline',
          inline: true,
          atom: true,
          attrs: {
            target: { default: '' },
            heading: { default: '' },
            label: { default: '' },
          },
          toDOM: () => ['span', { 'data-type': 'wikilink' }],
        },
      },
    });

    // Simulate document state right as the user types the closing `]` of `See [[Work/Meeting]]`
    const doc = schema.node('doc', null, [
      schema.node('paragraph', null, [schema.text('See [[Work/Meeting]')]),
    ]);
    const state = EditorState.create({ doc });
    const rules = (WikilinkNode.config.addInputRules as any).call({
      type: schema.nodes.wikilink,
    });
    expect(rules).toHaveLength(1);
    const rule = rules[0];
    const fullTyped = 'See [[Work/Meeting]]';
    const match = fullTyped.match(rule.find);
    expect(match).toBeTruthy();

    const tr = state.tr;
    // range.from = start of `[[` (pos 1 + 4 = 5), range.to = end of `[[Work/Meeting]` (pos 1 + 19 = 20)
    rule.handler({
      state: { schema: state.schema, tr },
      range: { from: 5, to: 20 },
      match,
    });

    const p = tr.doc.firstChild!;
    const children: Array<{ type: string; text?: string; attrs?: Record<string, unknown> }> = [];
    p.forEach((child) => {
      children.push({
        type: child.type.name,
        text: child.isText ? child.text : undefined,
        attrs: child.isText ? undefined : child.attrs,
      });
    });

    expect(children).toEqual([
      { type: 'text', text: 'See ', attrs: undefined },
      {
        type: 'wikilink',
        text: undefined,
        attrs: { target: 'Work/Meeting', heading: '', label: 'Work/Meeting' },
      },
      { type: 'text', text: ' ', attrs: undefined },
    ]);
  });
});

describe('Pasted standard Markdown conversion', () => {
  it('converts single-line inline markdown without wrapping in <p>', () => {
    const html = convertPastedMarkdownToHtml('**Kalemlique** is a *local-first* `note` app');
    expect(html).toBe(
      '<strong>Kalemlique</strong> is a <em>local-first</em> <code>note</code> app'
    );
  });

  it('converts multi-line markdown blocks (headings, lists, tasks, callouts, links) into Kalemlique HTML', () => {
    const md = [
      '# Title',
      '',
      '- Item one',
      '- [x] Done task',
      '',
      '> [!note] Callout body',
      '',
      'See [Docs](https://example.com)',
    ].join('\n');
    const html = convertPastedMarkdownToHtml(md, '', { flatLists: true });
    expect(html).not.toBeNull();
    expect(html).toContain('<h1>Title</h1>');
    expect(html).toContain('data-type="bullet-item"');
    expect(html).toContain('data-type="todo-item"');
    expect(html).toContain('data-checked="true"');
    expect(html).toContain('data-type="callout"');
    expect(html).toContain('href="https://example.com"');
  });

  it('returns null for plain text without markdown syntax and for semantic HTML clipboards', () => {
    expect(convertPastedMarkdownToHtml('Just regular plain text')).toBeNull();
    expect(convertPastedMarkdownToHtml('2 * 3 = 6')).toBeNull();
    expect(
      convertPastedMarkdownToHtml(
        '**Kalemlique** is local-first',
        '<p><strong>Kalemlique</strong> is local-first</p>'
      )
    ).toBeNull();
  });

  it('still converts plainText markdown when clipboard html is only non-semantic editor spans', () => {
    const html = convertPastedMarkdownToHtml(
      '**Kalemlique** is local-first',
      '<div style="font-family: monospace"><span>**Kalemlique** is local-first</span></div>'
    );
    expect(html).toBe('<strong>Kalemlique</strong> is local-first');
  });
});

describe('Backspace at empty top line transitions to Page Header', () => {
  const { doc, paragraph, bulletItem } = flatBlockSchema.nodes;

  it('deletes the empty first paragraph when more blocks follow and requests title focus', () => {
    const pmDoc = doc.create(null, [
      paragraph.create(),
      paragraph.create(null, flatBlockSchema.text('Second line')),
    ]);
    const state = EditorState.create({
      doc: pmDoc,
      selection: TextSelection.create(pmDoc, 1),
    });

    const result = handleBackspaceAtEmptyFirstLine(state);
    expect(result).not.toBeNull();
    expect(result?.shouldFocusTitle).toBe(true);
    expect(result?.tr).not.toBeNull();

    const nextState = state.apply(result!.tr!);
    expect(nextState.doc.childCount).toBe(1);
    expect(nextState.doc.firstChild?.textContent).toBe('Second line');
  });

  it('focuses the page title without deleting when the empty first paragraph is the only block', () => {
    const pmDoc = doc.create(null, [paragraph.create()]);
    const state = EditorState.create({
      doc: pmDoc,
      selection: TextSelection.create(pmDoc, 1),
    });

    const result = handleBackspaceAtEmptyFirstLine(state);
    expect(result).toEqual({ tr: null, shouldFocusTitle: true });
  });

  it('returns null when the first paragraph is non-empty, not a paragraph, or caret is not on the first line', () => {
    const nonEmptyDoc = doc.create(null, [
      paragraph.create(null, flatBlockSchema.text('Hello')),
      paragraph.create(),
    ]);
    expect(
      handleBackspaceAtEmptyFirstLine(
        EditorState.create({
          doc: nonEmptyDoc,
          selection: TextSelection.create(nonEmptyDoc, 1),
        })
      )
    ).toBeNull();

    const listFirstDoc = doc.create(null, [bulletItem.create({ indent: 0 })]);
    expect(
      handleBackspaceAtEmptyFirstLine(
        EditorState.create({
          doc: listFirstDoc,
          selection: TextSelection.create(listFirstDoc, 1),
        })
      )
    ).toBeNull();

    const secondLineDoc = doc.create(null, [paragraph.create(), paragraph.create()]);
    expect(
      handleBackspaceAtEmptyFirstLine(
        EditorState.create({
          doc: secondLineDoc,
          selection: TextSelection.create(secondLineDoc, 3),
        })
      )
    ).toBeNull();
  });
});

describe('Mandatory leading H1 page title helpers & block guards', () => {
  const leadingH1Schema = new Schema({
    nodes: {
      doc: { content: 'heading block+' },
      heading: {
        content: 'inline*',
        group: 'block',
        attrs: { level: { default: 1 } },
      },
      paragraph: { content: 'inline*', group: 'block' },
      text: { group: 'inline' },
    },
  });
  const { doc, heading, paragraph } = leadingH1Schema.nodes;

  it('extracts, ensures, and replaces leading ATX H1 in Markdown', () => {
    expect(extractLeadingH1('# My Page\n\nBody text')).toEqual({
      title: 'My Page',
      rawLine: '# My Page\n',
      rest: '\nBody text',
    });
    expect(extractLeadingH1('## Subtitle\nBody')).toBeNull();
    expect(extractLeadingH1('Plain body')).toBeNull();

    expect(ensureLeadingH1('Plain body', 'Legacy Note')).toBe('# Legacy Note\n\nPlain body');
    expect(ensureLeadingH1('', 'Fresh Note')).toBe('# Fresh Note\n');
    expect(ensureLeadingH1('# Already H1\n\nBody', 'Ignored')).toBe('# Already H1\n\nBody');

    expect(replaceLeadingH1('# Old Title\n\nBody', 'New Title')).toBe('# New Title\n\nBody');
    expect(replaceLeadingH1('Legacy body', 'Renamed')).toBe('# Renamed\n\nLegacy body');

    expect(extractExcerpt('# Page Title\n\nFirst body sentence.')).toBe('First body sentence.');
  });

  it('handles Backspace at first body block below leading H1 without pulling body text into H1', () => {
    const h1 = heading.create({ level: 1 }, leadingH1Schema.text('Page Title'));
    // Empty first body line with more blocks below -> delete empty line and jump to H1 end
    const withExtra = doc.create(null, [
      h1,
      paragraph.create(),
      paragraph.create(null, leadingH1Schema.text('Keep me')),
    ]);
    const state1 = EditorState.create({
      doc: withExtra,
      selection: TextSelection.create(withExtra, h1.nodeSize + 1),
    });
    const tr1 = handleBackspaceAtFirstBodyBlock(state1);
    expect(tr1).not.toBeNull();
    const next1 = state1.apply(tr1!);
    expect(next1.doc.childCount).toBe(2);
    expect(next1.doc.child(0).textContent).toBe('Page Title');
    expect(next1.doc.child(1).textContent).toBe('Keep me');
    expect(next1.selection.from).toBe(h1.nodeSize - 1);

    // Non-empty first body line -> preserve text and jump caret to H1 end
    const nonEmpty = doc.create(null, [
      h1,
      paragraph.create(null, leadingH1Schema.text('Do not merge into title')),
    ]);
    const state2 = EditorState.create({
      doc: nonEmpty,
      selection: TextSelection.create(nonEmpty, h1.nodeSize + 1),
    });
    const tr2 = handleBackspaceAtFirstBodyBlock(state2);
    expect(tr2).not.toBeNull();
    const next2 = state2.apply(tr2!);
    expect(next2.doc.childCount).toBe(2);
    expect(next2.doc.child(0).textContent).toBe('Page Title');
    expect(next2.doc.child(1).textContent).toBe('Do not merge into title');
    expect(next2.selection.from).toBe(h1.nodeSize - 1);
  });

  it('locks block 0 from moving, duplicating, or deleting when lockFirstBlock is true', () => {
    const pmDoc = doc.create(null, [
      heading.create({ level: 1 }, leadingH1Schema.text('Title')),
      paragraph.create(null, leadingH1Schema.text('First body')),
      paragraph.create(null, leadingH1Schema.text('Second body')),
    ]);
    const state = EditorState.create({ doc: pmDoc });

    expect(moveTopLevelBlocks(state, [0], 'down', { lockFirstBlock: true })).toBeNull();
    expect(moveTopLevelBlocks(state, [1], 'up', { lockFirstBlock: true })).toBeNull();
    expect(duplicateTopLevelBlocks(state, [0], { lockFirstBlock: true })).toBeNull();
    expect(deleteTopLevelBlocks(state, [0], { lockFirstBlock: true })).toBeNull();

    // Moving body block 2 up to slot 1 still works
    const moved = moveTopLevelBlocks(state, [2], 'up', { lockFirstBlock: true });
    expect(moved).not.toBeNull();
    const afterMove = state.apply(moved!.tr);
    expect(afterMove.doc.child(0).textContent).toBe('Title');
    expect(afterMove.doc.child(1).textContent).toBe('Second body');

    // Deleting all body blocks keeps block 0 and ensures a fresh empty body paragraph remains
    const deletedBody = deleteTopLevelBlocks(state, [0, 1, 2], { lockFirstBlock: true });
    expect(deletedBody).not.toBeNull();
    const afterDel = state.apply(deletedBody!);
    expect(afterDel.doc.childCount).toBe(2);
    expect(afterDel.doc.child(0).textContent).toBe('Title');
    expect(afterDel.doc.child(1).type.name).toBe('paragraph');
  });
});

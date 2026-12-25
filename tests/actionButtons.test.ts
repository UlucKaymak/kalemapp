import { describe, expect, it } from 'vitest';
import type { BaseConfig, NoteSummary, VaultTreeNode } from '@shared/types';
import {
  baseMetaMatchesQuery,
  canvasDataMatchesQuery,
  cleanLinksInMarkdown,
  collectPropertiesFromBases,
  countItemsInText,
  createDefaultAction,
  createEmptyPipelineContext,
  evaluateLogicCondition,
  evaluateLogicGroup,
  extractMatchingLinksFromMarkdown,
  extractUrlsFromText,
  findEmptyFoldersInTree,
  findMatchingNotesInBases,
  folderMatchesQuery,
  formatMatchedBasesOutput,
  formatMatchedCanvasesOutput,
  formatMatchedFoldersOutput,
  formatMatchedNotesOutput,
  formatMemberMentions,
  getActionSummaryLabel,
  getAvailableOutputVars,
  getParentFolderPath,
  isFolderEmptyInTree,
  noteContentMatchesQuery,
  noteMatchesFolderScope,
  noteMatchesPropertyRule,
  recordStepOutput,
  resolveActionParams,
  resolveFolderNameTemplate,
  sanitizeActionButton,
} from '@/lib/actionButtons';

function makeBase(id: string, name: string, sourceFolder: string): BaseConfig {
  return {
    id,
    name,
    sourceFolder,
    properties: [
      {
        key: 'status',
        label: 'Status',
        type: 'select',
        options: [
          { value: 'Todo' },
          { value: 'Done' },
        ],
      },
      {
        key: 'archived',
        label: 'Archived',
        type: 'checkbox',
      },
    ],
    views: [
      {
        id: 'v1',
        name: 'Table',
        type: 'table',
        filters: [],
        sorts: [],
        visibleProperties: ['status'],
      },
    ],
  };
}

function makeNote(
  id: string,
  folder: string,
  frontmatter: Record<string, unknown>
): NoteSummary {
  return {
    id,
    title: id,
    name: id,
    folder,
    path: `${folder}/${id}.md`,
    updatedAt: 1000,
    createdAt: 1000,
    tags: [],
    wordCount: 10,
    excerpt: '',
    frontmatter: frontmatter as NoteSummary['frontmatter'],
  };
}

describe('actionButtons', () => {
  it('matches property rules across operators', () => {
    const doneNote = makeNote('n1', 'Tasks', {
      status: 'Done',
      archived: true,
      tags: ['sprint', 'qa'],
    });
    const emptyNote = makeNote('n2', 'Tasks', {
      status: '',
      archived: false,
    });

    expect(noteMatchesPropertyRule(doneNote, 'status', 'equals', 'done')).toBe(true);
    expect(noteMatchesPropertyRule(doneNote, 'status', 'not_equals', 'todo')).toBe(true);
    expect(noteMatchesPropertyRule(doneNote, 'tags', 'contains', 'spr')).toBe(true);
    expect(noteMatchesPropertyRule(doneNote, 'archived', 'is_true', '')).toBe(true);
    expect(noteMatchesPropertyRule(emptyNote, 'status', 'is_empty', '')).toBe(true);
    expect(noteMatchesPropertyRule(doneNote, 'status', 'is_not_empty', '')).toBe(true);
    expect(noteMatchesPropertyRule(emptyNote, 'archived', 'is_false', '')).toBe(true);
  });

  it('finds matching notes across multiple selected bases without duplicates', () => {
    const baseTasks = makeBase('b1', 'Tasks', 'Tasks');
    const baseProjects = makeBase('b2', 'Projects', 'Projects');
    const baseNotes = makeBase('b3', 'Notes', 'Notes');

    const notes = [
      makeNote('t1', 'Tasks', { status: 'Done' }),
      makeNote('t2', 'Tasks', { status: 'Todo' }),
      makeNote('p1', 'Projects', { status: 'Done' }),
      makeNote('o1', 'Notes', { status: 'Done' }),
    ];

    const matched = findMatchingNotesInBases(
      [baseTasks, baseProjects, baseNotes],
      notes,
      ['b1', 'b2'],
      'status',
      'equals',
      'Done'
    );

    expect(matched.map((n) => n.id)).toEqual(['t1', 'p1']);
  });

  it('resolves folder name placeholders and sanitizes invalid characters', () => {
    const fixedDate = new Date(2026, 11, 19, 9, 5); // 2026-12-19 09:05
    expect(resolveFolderNameTemplate('Sprint {{date}}', fixedDate)).toBe(
      'Sprint 2026-12-19'
    );
    expect(resolveFolderNameTemplate('Log {{YYYY-MM}} {{time}}', fixedDate)).toBe(
      'Log 2026-12 09-05'
    );
    expect(resolveFolderNameTemplate('Bad:Name*Here?', fixedDate)).toBe(
      'Bad-Name-Here-'
    );
  });

  it('collects and merges properties from selected bases', () => {
    const b1 = makeBase('b1', 'Tasks', 'Tasks');
    const b2: BaseConfig = {
      ...makeBase('b2', 'Projects', 'Projects'),
      properties: [
        {
          key: 'status',
          label: 'Status',
          type: 'select',
          options: [{ value: 'Archived' }],
        },
        {
          key: 'owner',
          label: 'Owner',
          type: 'text',
        },
      ],
    };

    const props = collectPropertiesFromBases([b1, b2], ['b1', 'b2']);
    const status = props.find((p) => p.key === 'status');
    expect(status?.options?.map((o) => o.value)).toEqual(['Todo', 'Done', 'Archived']);
    expect(props.some((p) => p.key === 'owner')).toBe(true);
  });

  it('sanitizes action button config with safe defaults', () => {
    const btn = sanitizeActionButton(
      {
        name: '  My Button  ',
        color: 'invalid' as never,
      },
      'tr'
    );
    expect(btn.name).toBe('My Button');
    expect(btn.color).toBe('terracotta');
    expect(btn.icon).toBe('play_circle');
    expect(btn.confirmBeforeRun).toBe(true);
    expect(btn.actions).toEqual([]);
  });

  it('records and resolves pipeline parameters across steps', () => {
    const ctx = createEmptyPipelineContext();
    recordStepOutput(ctx, 1, { count: 4 });
    recordStepOutput(ctx, 2, {
      folder: 'Sprints/Sprint 12',
      noteId: 'Sprints/Sprint 12/Plan.md',
      noteTitle: 'Plan',
    });

    expect(
      resolveActionParams(
        '{{step1.count}} silindi, {{prev.folder}} içine {{prev.noteTitle}} açıldı',
        ctx
      )
    ).toBe('4 silindi, Sprints/Sprint 12 içine Plan açıldı');
  });

  it('exposes available output variables from previous steps', () => {
    const vars = getAvailableOutputVars(
      [
        {
          id: 'a1',
          type: 'delete-base-records',
          baseIds: ['b1'],
          propertyKey: 'status',
          operator: 'equals',
          value: 'Done',
        },
        {
          id: 'a2',
          type: 'create-folder-with-templates',
          parentFolder: '',
          folderName: 'Sprint {{date}}',
          templateIds: ['t1'],
        },
      ],
      'tr'
    );

    const tokens = vars.map((v) => v.token);
    expect(tokens).toContain('{{step1.count}}');
    expect(tokens).toContain('{{prev.folder}}');
    expect(tokens).toContain('{{step2.folder}}');
    expect(tokens).toContain('{{prev.noteTitle}}');
  });

  it('formats member mentions for @all and selected handles, excluding archived', () => {
    const members = [
      { handle: 'alice', name: 'Alice', status: 'active' as const },
      { handle: 'bob', name: 'Bob', status: 'active' as const },
      { handle: 'old', name: 'Old User', status: 'archived' as const },
    ];

    expect(formatMemberMentions(members, true, [])).toBe(
      '@[Alice](member:alice) @[Bob](member:bob)'
    );
    expect(formatMemberMentions(members, false, ['bob', 'old'])).toBe(
      '@[Bob](member:bob)'
    );
  });

  it('evaluates logic conditions with AND and OR', () => {
    const ctx = createEmptyPipelineContext();
    recordStepOutput(ctx, 1, { count: 3, folder: 'Sprints/Sprint 12', input: 'Release' });

    expect(
      evaluateLogicCondition(
        { id: 'c1', leftValue: '{{prev.count}}', operator: 'greater_than', rightValue: '0' },
        ctx
      )
    ).toBe(true);
    expect(
      evaluateLogicCondition(
        { id: 'c2', leftValue: '{{prev.folder}}', operator: 'contains', rightValue: 'sprint' },
        ctx
      )
    ).toBe(true);

    expect(
      evaluateLogicGroup(
        'and',
        [
          { id: 'a', leftValue: '{{prev.count}}', operator: 'greater_than', rightValue: '2' },
          { id: 'b', leftValue: '{{prev.input}}', operator: 'equals', rightValue: 'Other' },
        ],
        ctx
      )
    ).toBe(false);

    expect(
      evaluateLogicGroup(
        'or',
        [
          { id: 'a', leftValue: '{{prev.count}}', operator: 'greater_than', rightValue: '2' },
          { id: 'b', leftValue: '{{prev.input}}', operator: 'equals', rightValue: 'Other' },
        ],
        ctx
      )
    ).toBe(true);
  });

  it('extracts and cleans unresolved and typed links in markdown', () => {
    const notes = [makeNote('Existing Note', 'Notes', {})];
    const md = [
      'Check [[Existing Note]] and [[Missing Page|Missing]] and [[Ghost]].',
      'Also visit [Google](https://google.com) and `[[IgnoredCode]]`.',
      '![[EmbeddedImage.png]]',
    ].join('\n');

    const unresolved = extractMatchingLinksFromMarkdown(md, notes, 'unresolved');
    expect(unresolved.map((l) => l.target)).toEqual(['Missing Page', 'Ghost']);

    const webLinks = extractMatchingLinksFromMarkdown(md, notes, 'web');
    expect(webLinks.map((l) => l.target)).toEqual(['https://google.com']);

    const unlinked = cleanLinksInMarkdown(md, notes, 'unresolved', 'unlink');
    expect(unlinked.count).toBe(2);
    expect(unlinked.content).toContain('Check [[Existing Note]] and Missing and Ghost.');
    expect(unlinked.content).toContain('`[[IgnoredCode]]`');

    const removed = cleanLinksInMarkdown(md, notes, 'unresolved', 'remove');
    expect(removed.count).toBe(2);
    expect(removed.content).not.toContain('Missing');
    expect(removed.content).not.toContain('Ghost');
  });

  it('matches note content/title by keyword and formats pipeline outputs', () => {
    const noteA = makeNote('Alpha Plan', 'Work', {});
    const noteB = makeNote('Beta Urgent', 'Work', {});

    expect(
      noteContentMatchesQuery(noteA, 'This has a TODO item inside.', 'todo')
    ).toBe(true);
    expect(
      noteContentMatchesQuery(noteA, 'This has a TODO item inside.', 'todo', {
        caseSensitive: true,
      })
    ).toBe(false);
    expect(
      noteContentMatchesQuery(noteB, 'Regular body text.', 'urgent', {
        searchIn: 'content',
      })
    ).toBe(false);
    expect(
      noteContentMatchesQuery(noteB, 'Regular body text.', 'urgent', {
        searchIn: 'title_and_content',
      })
    ).toBe(true);
    expect(noteContentMatchesQuery(noteA, 'Some text', '   ')).toBe(false);

    const out = formatMatchedNotesOutput([noteA, noteB]);
    expect(out.count).toBe(2);
    expect(out.noteId).toBe(noteA.id);
    expect(out.noteTitle).toBe('Alpha Plan');
    expect(out.matchedLinks).toBe('- [[Alpha Plan]]\n- [[Beta Urgent]]');
    expect(out.matchedTitles).toBe('Alpha Plan, Beta Urgent');

    const ctx = createEmptyPipelineContext();
    recordStepOutput(ctx, 1, out);
    expect(
      resolveActionParams('Found {{prev.count}}:\n{{prev.matchedLinks}}', ctx)
    ).toBe('Found 2:\n- [[Alpha Plan]]\n- [[Beta Urgent]]');

    const findAct = createDefaultAction('find-notes-containing');
    expect(findAct.type).toBe('find-notes-containing');
    if (findAct.type === 'find-notes-containing') {
      findAct.query = 'TODO';
      expect(getActionSummaryLabel(findAct, 'en')).toBe('Notes containing "TODO"');
      expect(getActionSummaryLabel(findAct, 'tr')).toBe('"TODO" içeren notları bul');
      const vars = getAvailableOutputVars([findAct], 'en');
      expect(vars.map((v) => v.token)).toContain('{{prev.matchedLinks}}');
      expect(vars.map((v) => v.token)).toContain('{{prev.count}}');
    }

    expect(noteMatchesFolderScope('Work/Sprints', 'Work', true)).toBe(true);
    expect(noteMatchesFolderScope('Work/Sprints', 'Work', false)).toBe(false);
    expect(noteMatchesFolderScope('Work', 'Work', false)).toBe(true);
    expect(noteMatchesFolderScope('Personal', 'Work', true)).toBe(false);
    expect(noteMatchesFolderScope('Work', '', true)).toBe(true);
    expect(noteMatchesFolderScope('Work', '', false)).toBe(false);
    expect(noteMatchesFolderScope('', '', false)).toBe(true);
  });

  it('matches folders, canvases, and bases by keyword and formats outputs', () => {
    // Folders
    expect(folderMatchesQuery('Projects/Sprint 12', 'sprint')).toBe(true);
    expect(folderMatchesQuery('Projects/Sprint 12', 'sprint', true)).toBe(false);
    const folderOut = formatMatchedFoldersOutput(['Projects/Sprint 12', 'Archive/Sprint 1']);
    expect(folderOut.count).toBe(2);
    expect(folderOut.folder).toBe('Projects/Sprint 12');
    expect(folderOut.matchedTitles).toBe('Projects/Sprint 12, Archive/Sprint 1');

    // Canvases
    const canvas = { id: 'Arch.canvas', name: 'Architecture', folder: 'Design' };
    const canvasData = {
      nodes: [
        { type: 'text', text: 'Auth Gateway & JWT' },
        { type: 'group', label: 'Backend Services' },
      ],
    };
    expect(canvasDataMatchesQuery(canvas, canvasData, 'gateway')).toBe(true);
    expect(canvasDataMatchesQuery(canvas, canvasData, 'architecture', { searchIn: 'content' })).toBe(false);
    expect(
      canvasDataMatchesQuery(canvas, canvasData, 'architecture', {
        searchIn: 'name_and_content',
      })
    ).toBe(true);
    const canvasOut = formatMatchedCanvasesOutput([canvas]);
    expect(canvasOut.canvasId).toBe('Arch.canvas');
    expect(canvasOut.canvasName).toBe('Architecture');
    expect(canvasOut.matchedLinks).toBe('- [[Architecture.canvas]]');

    // Bases
    const base = makeBase('b1', 'Tasks', 'Tasks');
    base.description = 'Sprint backlog tracker';
    expect(baseMetaMatchesQuery(base, 'backlog')).toBe(true);
    expect(baseMetaMatchesQuery(base, 'status')).toBe(true);
    expect(baseMetaMatchesQuery(base, 'nonexistent')).toBe(false);
    const baseOut = formatMatchedBasesOutput([base]);
    expect(baseOut.baseId).toBe('b1');
    expect(baseOut.baseName).toBe('Tasks');
    expect(baseOut.matchedLinks).toBe('- [[Tasks.base]]');

    const ctx = createEmptyPipelineContext();
    recordStepOutput(ctx, 1, canvasOut);
    expect(resolveActionParams('{{prev.canvasName}} ({{prev.count}})', ctx)).toBe(
      'Architecture (1)'
    );

    const openCanvasAct = createDefaultAction('open-canvas');
    expect(openCanvasAct.type).toBe('open-canvas');
    expect(getActionSummaryLabel(openCanvasAct, 'en')).toBe('Open Canvas');

    const folderAct = createDefaultAction('find-folders-containing');
    const canvasAct = createDefaultAction('find-canvases-containing');
    const baseAct = createDefaultAction('find-bases-containing');
    expect(getAvailableOutputVars([folderAct], 'en').map((v) => v.token)).toContain('{{prev.folder}}');
    expect(getAvailableOutputVars([canvasAct], 'en').map((v) => v.token)).toContain('{{prev.canvasName}}');
    expect(getAvailableOutputVars([baseAct], 'en').map((v) => v.token)).toContain('{{prev.baseName}}');
  });

  it('supports named variables, universal result outputs, countItemsInText, and extractUrlsFromText', () => {
    const ctx = createEmptyPipelineContext();
    recordStepOutput(ctx, 1, { input: '15' }, 'breakLength');
    expect(ctx.vars.breakLength).toBe('15');
    expect(
      resolveActionParams(
        'Timer for {{vars.breakLength}} min (raw={{step1.result}})',
        ctx
      )
    ).toBe('Timer for 15 min (raw=15)');

    expect(countItemsInText('alpha\nbeta\n\ngamma', 'lines')).toBe(3);
    expect(countItemsInText('one two   three', 'words')).toBe(3);
    expect(countItemsInText('abc', 'chars')).toBe(3);

    expect(
      extractUrlsFromText(
        'See https://example.com/a and http://is.gd/test, also https://example.com/a'
      )
    ).toEqual(['https://example.com/a', 'http://is.gd/test']);

    const txtAct = createDefaultAction('text-block');
    if (txtAct.type === 'text-block') txtAct.outputVar = 'targetUrl';
    const varAct = createDefaultAction('set-variable');
    if (varAct.type === 'set-variable') varAct.varName = 'customParam';
    const ifAct = createDefaultAction('if-condition');
    const tokens = getAvailableOutputVars([txtAct, varAct, ifAct], 'en').map(
      (v) => v.token
    );
    expect(tokens).toContain('{{vars.targetUrl}}');
    expect(tokens).toContain('{{vars.customParam}}');
    expect(tokens).toContain('{{prev.result}}');
  });

  it('finds empty folders in vault tree and checks folder emptiness', () => {
    const tree: VaultTreeNode[] = [
      {
        id: 'f-kalem',
        name: '.kalem',
        path: '.kalem',
        type: 'folder',
        children: [],
      },
      {
        id: 'f-empty',
        name: 'EmptyRoot',
        path: 'EmptyRoot',
        type: 'folder',
        children: [],
      },
      {
        id: 'f-nested',
        name: 'Nested',
        path: 'Nested',
        type: 'folder',
        children: [
          {
            id: 'f-nested-sub',
            name: 'SubEmpty',
            path: 'Nested/SubEmpty',
            type: 'folder',
            children: [],
          },
        ],
      },
      {
        id: 'f-projects',
        name: 'Projects',
        path: 'Projects',
        type: 'folder',
        children: [
          {
            id: 'f-proj-empty',
            name: 'EmptyChild',
            path: 'Projects/EmptyChild',
            type: 'folder',
            children: [],
          },
          {
            id: 'n-1',
            name: 'Note.md',
            path: 'Projects/Note.md',
            type: 'note',
          },
        ],
      },
    ];

    // Strict empty: skips .kalem, includes leaf empty folders only
    expect(findEmptyFoldersInTree(tree)).toEqual([
      'EmptyRoot',
      'Nested/SubEmpty',
      'Projects/EmptyChild',
    ]);

    // Include nested empty: Nested is also included after Nested/SubEmpty
    expect(findEmptyFoldersInTree(tree, { includeNestedEmpty: true })).toEqual([
      'EmptyRoot',
      'Nested/SubEmpty',
      'Nested',
      'Projects/EmptyChild',
    ]);

    // Scoped to parentFolder
    expect(findEmptyFoldersInTree(tree, { parentFolder: 'Projects' })).toEqual([
      'Projects/EmptyChild',
    ]);

    expect(isFolderEmptyInTree(tree, 'EmptyRoot')).toBe(true);
    expect(isFolderEmptyInTree(tree, 'Projects')).toBe(false);
    expect(isFolderEmptyInTree(tree, 'Nested')).toBe(false);
    expect(isFolderEmptyInTree(tree, '')).toBe(false);
    expect(getParentFolderPath('Nested/SubEmpty')).toBe('Nested');
    expect(getParentFolderPath('EmptyRoot')).toBe('');

    const findEmptyAct = createDefaultAction('find-empty-folders');
    const delFolderAct = createDefaultAction('delete-folder');
    expect(findEmptyAct.type).toBe('find-empty-folders');
    expect(delFolderAct.type).toBe('delete-folder');
    expect(getActionSummaryLabel(findEmptyAct, 'en')).toBe('Find empty folders');
    expect(getActionSummaryLabel(delFolderAct, 'en')).toBe('Delete folder');
    expect(getAvailableOutputVars([findEmptyAct], 'en').map((v) => v.token)).toContain(
      '{{prev.folder}}'
    );
    expect(getAvailableOutputVars([delFolderAct], 'en').map((v) => v.token)).toContain(
      '{{prev.count}}'
    );
  });
});

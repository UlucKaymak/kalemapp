import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { Schema } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';
import {
  createFocusBodyStartTransaction,
  deleteTopLevelBlocks,
} from '../src/components/editor/blockOps';
import {
  computeDimSurfaceTokens,
  computeIconPalette,
  getRelativeLuminance,
  getThemeStylePreview,
  getTitleBarOverlayColors,
} from '../src/lib/themeEngine';
import { buildKalemIconSvg } from '../src/lib/appIcon';
import {
  FrontmatterUndoStack,
  applyFrontmatterDeltas,
  computeFrontmatterDeltas,
  formatFrontmatterHistoryToast,
  isTextEditableElement,
} from '../src/lib/frontmatterUndo';
import {
  buildGraphBaseAugmentation,
  getDefaultRuleForBase,
} from '../src/lib/graphBaseEngine';
import { buildWindowMenus } from '../src/components/vscode/WindowMenuBar';
import {
  createUnresolvedBaseRecord,
  deleteUnresolvedBaseRecord,
  materializeBaseRecord,
  scanVault,
  updateUnresolvedBaseRecord,
} from '../electron/vaultService';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { BaseConfig, BaseFilterRule, BasePropertyDef, NoteSummary } from '../shared/types';
import {
  evaluateFormula,
  evaluateRollup,
  applyBaseFiltersAndSorts,
  buildBaseHierarchy,
  computeMainViewFolderMoves,
  getNoteRelationRef,
  isUnresolvedBaseRecordId,
  pruneDeletedRecordIdsFromBase,
  remapRecordIdInBase,
  unresolvedRecordToNoteSummary,
  buildNewRecordFromFilters,
  canReparentRecord,
  collectSubtreeRecords,
  computeColumnCalculation,
  computeSubItemProgress,
  computeTwoWayRelationSyncPatches,
  findPairedRelation,
  getBaseSourceFolder,
  getFilterRuleValues,
  getRelationTargetCandidates,
  isStatusOptionFinished,
  matchesFilterRule,
  normalizeBaseConfig,
  noteMatchesBase,
  parseBaseFileContent,
  pickDefaultStatusValue,
  renameOptionInBaseConfig,
  renameOptionInList,
  reorderTableColumnOrder,
  resolveAllColumnOrderKeys,
  resolveRelationFilterOptions,
  resolveTableColumnOrder,
  computeOptionRenameNotePatches,
  computePropertyTypeConversion,
  resolveRelationFolder,
  resolveSubItemConfig,
  serializeBaseFileContent,
} from '../shared/baseEngine';
import {
  buildIcoBuffer,
  resolveMacAppBundlePath,
} from '../shared/icoEncoder';
import {
  classifyHrefKind,
  normalizeLinkInputHref,
  slugifyHeading,
} from '../shared/linkKind';
import {
  decodeHtmlEntities,
  extractLocalAssets,
  parseWikilinkInner,
  extractTags,
  extractTasks,
  extractWikilinks,
  findMemberForNote,
  findUnlinkedMentions,
  hasInlineLinks,
  linkFirstUnlinkedMention,
  normalizeNoteMatchKey,
  normalizeTagToken,
  parseFrontmatter,
  parseInlineLinkSegments,
  parsePageCustomProps,
  resolveMemberNote,
  resolveNoteByTarget,
  serializeFrontmatter,
  serializePageCustomProps,
  stripInlineLinksToPlainText,
  toggleMarkdownTaskAtLine,
} from '../shared/frontmatter';
import {
  detectInlineLinkTrigger,
  formatInlineLinkToken,
} from '../src/components/common/InlineLinkAutocomplete';
import { getMentionChoices } from '../src/components/editor/MentionPopup';
import {
  clearVaultCache,
  createCanvas,
  createDatabase,
  createNote,
  deleteCanvas,
  deleteDatabase,
  ensureStarterVault,
  importExternalPaths,
  moveCanvas,
  moveDatabase,
  moveFolder,
  moveNote,
  readCanvas,
  readNote,
  renameCanvas,
  renameDatabase,
  renameFolder,
  renameNote,
  rewriteWikilinksByFolderPrefix,
  rewriteWikilinksInMarkdown,
  scanVault,
  updateDatabaseConfig,
  writeCanvas,
  writeNote,
} from '../electron/vaultService';
import {
  getDefaultBaseProperties,
  getStarterVaultFiles,
  pickDefaultWelcomeNote,
} from '../electron/starterVault';
import {
  classifyOpenTargetPath,
  extractOpenPathsFromArgv,
  fromExternalId,
  isExternalId,
  readExternalCanvas,
  readExternalNote,
  resolveContainingVault,
  toExternalId,
  writeExternalCanvas,
  writeExternalNote,
} from '../electron/openWith';
import {
  computeAccentTokens,
  normalizeHex,
  resolveAccentHex,
  resolveAppearanceMode,
  THEME_STYLES,
} from '../src/lib/themeEngine';
import {
  EN_STRINGS,
  resolveLocale,
  TR_STRINGS,
  translate,
} from '../src/lib/i18n';
import {
  DEFAULT_INTERFACE_PREFS,
  sanitizeInterfacePrefs,
} from '../src/lib/interfacePrefs';
import {
  createBuiltInNoteTemplates,
  formatCreatedTime,
  renderNoteTemplate,
  sanitizeNoteTemplateSettings,
} from '../src/lib/noteTemplates';
import {
  containsMarkdownTable,
  markdownToHtml,
  parseMarkdownTableHeaderPair,
  tiptapDocToMarkdown,
} from '../src/lib/markdown';
import {
  buildNoteSearchIndex,
  queryNoteSearchIndex,
} from '../src/lib/searchEngine';

function makeNote(frontmatter: NoteSummary['frontmatter']): NoteSummary {
  return {
    id: 'test.md',
    path: 'test.md',
    folder: '',
    name: 'test',
    title: 'Test',
    frontmatter,
    tags: [],
    outgoingLinks: [],
    headings: [],
    excerpt: '',
    wordCount: 0,
    updatedAt: Date.now(),
    createdAt: Date.now(),
  };
}

describe('CSP-Safe Formula Engine (baseEngine)', () => {
  it('evaluates arithmetic expressions with precedence and parentheses', () => {
    const note = makeNote({ adet: 4, fiyat: 25.5, indirim: 10 });
    expect(evaluateFormula('adet * fiyat - indirim', note)).toBe(92);
    expect(evaluateFormula('(adet + 2) * (fiyat - 5.5)', note)).toBe(120);
    expect(evaluateFormula('prop("adet") * prop("fiyat")', note)).toBe(102);
    expect(evaluateFormula('-adet + 10', note)).toBe(6);
  });

  it('handles division by zero and malformed syntax safely', () => {
    const note = makeNote({ a: 10, b: 0 });
    expect(evaluateFormula('a / b', note)).toBe('—');
    expect(evaluateFormula('(10 + 5', note)).toBe('—');
    expect(evaluateFormula('10 + * 5', note)).toBe('—');
  });

  it('blocks arbitrary JavaScript execution attempts', () => {
    const note = makeNote({ a: 5 });
    expect(evaluateFormula('(() => 42)()', note)).toBe('—');
    expect(evaluateFormula('process.exit(1)', note)).toBe('—');
    expect(evaluateFormula('constructor.constructor("return 1")()', note)).toBe('—');
  });

  it('filters and sorts base notes accurately', () => {
    const notes: NoteSummary[] = [
      { ...makeNote({ status: 'Done', priority: 'Low', score: 10 }), id: 'a.md', title: 'Alpha' },
      { ...makeNote({ status: 'In progress', priority: 'High', score: 50 }), id: 'b.md', title: 'Beta' },
      { ...makeNote({ status: 'In progress', priority: 'Medium', score: 30 }), id: 'c.md', title: 'Gamma' },
    ];
    const props = [
      { key: 'status', label: 'Status', type: 'status' as const },
      { key: 'score', label: 'Score', type: 'number' as const },
    ];
    const result = applyBaseFiltersAndSorts(
      notes,
      props,
      [{ id: '1', property: 'status', operator: 'not_equals', value: 'Done' }],
      [{ property: 'score', direction: 'desc' }],
      ''
    );
    expect(result.map((n) => n.id)).toEqual(['b.md', 'c.md']);
  });
});

describe('Frontmatter & Wikilink Utilities', () => {
  it('parses and serializes YAML frontmatter with Turkish characters and arrays', () => {
    const raw = serializeFrontmatter(
      {
        title: 'Görev Planı',
        tags: ['ürün', 'öncelik'],
        done: true,
        dueDate: '2026-12-20',
      },
      'İçerik [[Hedef Not]] ve #etiket'
    );

    const parsed = parseFrontmatter(raw);
    expect(parsed.frontmatter.title).toBe('Görev Planı');
    expect(parsed.frontmatter.tags).toEqual(['ürün', 'öncelik']);
    expect(parsed.frontmatter.done).toBe(true);
    expect(parsed.frontmatter.dueDate).toBe('2026-12-20');
    expect(extractWikilinks(parsed.content)).toEqual(['Hedef Not']);
    expect(extractTags(parsed.content, parsed.frontmatter)).toEqual([
      'ürün',
      'öncelik',
      'etiket',
    ]);
  });

  it('rewrites wikilinks while preserving aliases, headings, and skipping code blocks', () => {
    const input = [
      'Bakınız [[Eski Not]], [[Eski Not|Özel Etiket]] ve [[Eski Not#Bölüm 1]].',
      'Kod içi `[[Eski Not]]` değişmemeli.',
      '```md',
      '[[Eski Not]]',
      '```',
    ].join('\n');

    const { content, changed } = rewriteWikilinksInMarkdown(
      input,
      ['Eski Not'],
      'Yeni Not'
    );
    expect(changed).toBe(true);
    expect(content).toContain('[[Yeni Not]]');
    expect(content).toContain('[[Yeni Not|Özel Etiket]]');
    expect(content).toContain('[[Yeni Not#Bölüm 1]]');
    expect(content).toContain('`[[Eski Not]]`');
    expect(content).toContain('```md\n[[Eski Not]]\n```');
  });
});

describe('Vault Service (Atomic Writes, Incremental Cache & Link Refactoring)', () => {
  let tmpVault: string;

  beforeEach(async () => {
    tmpVault = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-vault-test-'));
    clearVaultCache();
  });

  afterEach(async () => {
    clearVaultCache(tmpVault);
    await fs.rm(tmpVault, { recursive: true, force: true });
  });

  it('writes atomically, caches scans incrementally, and propagates renames to wikilinks & relations', async () => {
    const target = await createNote(tmpVault, {
      title: 'Eski Hedef',
      content: 'Ana doküman içeriği.',
    });

    const referencing = await createNote(tmpVault, {
      title: 'Bağlı Görev',
      frontmatter: {
        parentTask: 'Eski Hedef',
        related: ['Eski Hedef', 'Diğer'],
      },
      content: 'Bu görev [[Eski Hedef]] ve [[Eski Hedef|Özet]] ile bağlantılıdır.',
    });

    // Initial scan populates incremental cache
    const index1 = await scanVault(tmpVault);
    expect(index1.notes).toHaveLength(2);
    expect(index1.backlinks[target.id]?.length).toBe(1);

    // Second scan hits incremental cache seamlessly
    const index2 = await scanVault(tmpVault);
    expect(index2.notes).toHaveLength(2);

    // Rename note and verify automatic wikilink + relation propagation
    const renamed = await renameNote(tmpVault, target.id, 'Yeni Hedef');
    expect(renamed?.title).toBe('Yeni Hedef');
    expect(renamed?.id).toBe('Yeni Hedef.md');

    const updatedRef = await readNote(tmpVault, referencing.id);
    expect(updatedRef?.content).toContain('[[Yeni Hedef]]');
    expect(updatedRef?.content).toContain('[[Yeni Hedef|Özet]]');
    expect(updatedRef?.frontmatter.parentTask).toBe('Yeni Hedef');
    expect(updatedRef?.frontmatter.related).toEqual(['Yeni Hedef', 'Diğer']);

    // Verify backlinks point to the renamed note after scan
    const index3 = await scanVault(tmpVault);
    expect(index3.backlinks['Yeni Hedef.md']?.length).toBe(1);

    // Verify atomic write updates content cleanly without leaving .tmp artifacts
    await writeNote(tmpVault, referencing.id, {
      frontmatter: updatedRef!.frontmatter,
      content: 'Güncel içerik [[Yeni Hedef]]',
    });
    const entries = await fs.readdir(tmpVault);
    expect(entries.some((f) => f.endsWith('.tmp'))).toBe(false);
  });

  it('supports multiple same-named files across folders with relative-path linking and safe rename/move propagation', async () => {
    const workMeeting = await createNote(tmpVault, {
      folder: 'Work',
      title: 'Meeting',
      content: 'Work sync agenda.',
    });
    const personalMeeting = await createNote(tmpVault, {
      folder: 'Personal',
      title: 'Meeting',
      content: 'Personal coffee chat.',
    });
    const hub = await createNote(tmpVault, {
      title: 'Hub',
      frontmatter: {
        workRef: 'Work/Meeting.md',
        personalRef: 'Personal/Meeting.md',
      },
      content: [
        'Work: [[Work/Meeting]] and [[Work/Meeting#Agenda|Work Agenda]]',
        'Personal: [[Personal/Meeting]]',
        'Ambiguous legacy: [[Meeting]]',
      ].join('\n'),
    });

    // Backlinks resolve each relative path to its exact folder-specific note
    const scanned1 = await scanVault(tmpVault);
    expect(scanned1.backlinks[workMeeting.id]?.map((b) => b.sourceId)).toEqual([hub.id]);
    expect(scanned1.backlinks[personalMeeting.id]?.map((b) => b.sourceId)).toEqual([hub.id]);

    // Renaming Work/Meeting.md -> Work/Standup.md must rewrite Work/Meeting ONLY
    // and must NOT hijack Personal/Meeting or ambiguous bare [[Meeting]]
    const renamed = await renameNote(tmpVault, workMeeting.id, 'Standup');
    expect(renamed?.id).toBe('Work/Standup.md');

    const hubAfterRename = await readNote(tmpVault, hub.id);
    expect(hubAfterRename?.content).toContain('[[Work/Standup]]');
    expect(hubAfterRename?.content).toContain('[[Work/Standup#Agenda|Work Agenda]]');
    expect(hubAfterRename?.content).toContain('[[Personal/Meeting]]');
    expect(hubAfterRename?.content).toContain('[[Meeting]]');
    expect(hubAfterRename?.frontmatter.workRef).toBe('Work/Standup.md');
    expect(hubAfterRename?.frontmatter.personalRef).toBe('Personal/Meeting.md');

    // Moving Work/Standup.md -> Archive/Standup.md propagates relative links & frontmatter
    const moved = await moveNote(tmpVault, renamed!.id, 'Archive');
    expect(moved?.id).toBe('Archive/Standup.md');

    const hubAfterMove = await readNote(tmpVault, hub.id);
    expect(hubAfterMove?.content).toContain('[[Archive/Standup]]');
    expect(hubAfterMove?.content).toContain('[[Archive/Standup#Agenda|Work Agenda]]');
    expect(hubAfterMove?.frontmatter.workRef).toBe('Archive/Standup.md');

    // Renaming folder Archive -> Done propagates [[Archive/Standup]] -> [[Done/Standup]]
    await renameFolder(tmpVault, 'Archive', 'Done');
    const hubAfterFolderRename = await readNote(tmpVault, hub.id);
    expect(hubAfterFolderRename?.content).toContain('[[Done/Standup]]');
    expect(hubAfterFolderRename?.content).toContain('[[Done/Standup#Agenda|Work Agenda]]');
    expect(hubAfterFolderRename?.frontmatter.workRef).toBe('Done/Standup.md');

    // Moving folder Done -> Old/Done propagates [[Done/Standup]] -> [[Old/Done/Standup]]
    await moveFolder(tmpVault, 'Done', 'Old');
    const hubAfterFolderMove = await readNote(tmpVault, hub.id);
    expect(hubAfterFolderMove?.content).toContain('[[Old/Done/Standup]]');
    expect(hubAfterFolderMove?.content).toContain('[[Old/Done/Standup#Agenda|Work Agenda]]');
    expect(hubAfterFolderMove?.frontmatter.workRef).toBe('Old/Done/Standup.md');

    // rewriteWikilinksByFolderPrefix skips code blocks & inline code
    const prefixTest = rewriteWikilinksByFolderPrefix(
      'Link [[Work/A#S|L]] and `[[Work/A]]`',
      'Work',
      'Team'
    );
    expect(prefixTest.changed).toBe(true);
    expect(prefixTest.content).toBe('Link [[Team/A#S|L]] and `[[Work/A]]`');

    // linkFirstUnlinkedMention supports vault-relative target with display title
    expect(
      linkFirstUnlinkedMention(
        'Discuss Meeting tomorrow.',
        'Meeting',
        'Personal/Meeting'
      )
    ).toBe('Discuss [[Personal/Meeting|Meeting]] tomorrow.');
  });

  it('rejects path traversal attempts outside the active vault', async () => {
    await expect(
      writeNote(tmpVault, '../escape.md', { frontmatter: {}, content: 'bad' })
    ).rejects.toThrow(/escapes the active Vault/i);
  });

  it('creates, updates, scans, renames, and deletes Vault/Canvas .canvas files atomically', async () => {
    const created = await createCanvas(tmpVault, {
      name: 'Sistem Mimarisi',
      initialData: {
        nodes: [
          { id: 'n1', type: 'text', x: 0, y: 0, width: 220, height: 120, text: 'Başlangıç', color: '3', sticky: true },
          { id: 'n2', type: 'shape', shape: 'diamond', x: 300, y: 40, width: 160, height: 90, text: 'Karar', color: '5' },
        ],
        edges: [
          { id: 'e1', fromNode: 'n1', fromSide: 'right', toNode: 'n2', toSide: 'left', label: 'akış', toEnd: 'arrow' },
        ],
        strokes: [
          { id: 's1', color: '#ffffff', width: 2, points: [[0, 0], [50, 50]] },
        ],
      },
    });
    expect(created.id).toBe('Sistem Mimarisi.canvas');
    expect(created.nodeCount).toBe(2);
    expect(created.edgeCount).toBe(1);

    const index = await scanVault(tmpVault);
    expect(index.canvases).toHaveLength(1);
    expect(index.canvases[0].name).toBe('Sistem Mimarisi');
    expect(index.tree.some((node) => node.type === 'canvas' && node.id === created.id)).toBe(true);

    const updated = await writeCanvas(tmpVault, created.id, {
      ...created.data,
      nodes: [
        ...created.data.nodes,
        { id: 'g1', type: 'group', x: -40, y: -40, width: 540, height: 240, label: 'Faz 1' },
      ],
    });
    expect(updated.nodeCount).toBe(3);

    const renamed = await renameCanvas(tmpVault, created.id, 'Ürün Haritası');
    expect(renamed?.id).toBe('Ürün Haritası.canvas');
    const reread = await readCanvas(tmpVault, 'Ürün Haritası.canvas');
    expect(reread?.data.nodes).toHaveLength(3);
    expect(reread?.data.strokes).toHaveLength(1);

    const deleted = await deleteCanvas(tmpVault, 'Ürün Haritası.canvas');
    expect(deleted).toBe(true);
    expect(await readCanvas(tmpVault, 'Ürün Haritası.canvas')).toBeNull();
  });

  it('stores databases as first-class .base YAML files with full CRUD, locale-aware defaults, zero mockup records, and legacy folder-base compatibility', async () => {
    const created = await createDatabase(
      tmpVault,
      {
        name: 'Projeler',
        icon: 'rocket',
        description: 'Aktif proje takip tablosu',
      },
      'en'
    );
    expect(created.id).toBe('Projeler.base');
    expect(created.filePath).toBe('Projeler.base');
    expect(created.sourceFolder).toBe('Projeler');
    expect(created.views.map((v) => v.name)).toEqual(['Table']);
    expect(created.properties).toEqual([]);
    expect(created.views[0].sorts).toEqual([]);
    expect(getDefaultBaseProperties('en').map((p) => p.label)).toEqual([
      'Status',
      'Priority',
      'Assignee',
      'Due Date',
      'Done',
      'Tags',
    ]);
    expect(getDefaultBaseProperties('tr').map((p) => p.label)).toEqual([
      'Durum',
      'Öncelik',
      'Sorumlu',
      'Son Tarih',
      'Tamamlandı',
      'Etiketler',
    ]);

    // Verify human-readable JSON on disk
    const rawBaseContent = await fs.readFile(path.join(tmpVault, 'Projeler.base'), 'utf-8');
    expect(rawBaseContent).toContain('"name": "Projeler"');
    expect(rawBaseContent).toContain('"sourceFolder": "Projeler"');
    expect(rawBaseContent).toContain('"icon": "rocket"');
    const parsedRoundTrip = parseBaseFileContent(rawBaseContent);
    expect(parsedRoundTrip.name).toBe('Projeler');
    expect(parsedRoundTrip.sourceFolder).toBe('Projeler');
    expect(serializeBaseFileContent(created)).toContain('"sourceFolder": "Projeler"');

    // Verify scanVault discovers .base file with zero auto-created mockup records
    const indexEmpty = await scanVault(tmpVault, 'en');
    const scannedProjeler = indexEmpty.bases.find((b) => b.id === 'Projeler.base');
    expect(scannedProjeler).toBeDefined();
    expect(scannedProjeler?.properties).toEqual([]);
    expect(
      indexEmpty.tree.some((node) => node.type === 'base' && node.id === 'Projeler.base')
    ).toBe(true);
    expect(indexEmpty.notes.filter((n) => noteMatchesBase(n, created))).toHaveLength(0);

    // Add a real note inside the Base source folder and verify matching + relation resolution
    await createNote(tmpVault, {
      folder: 'Projeler',
      title: 'Alpha',
      content: 'Real project record.',
    });
    const index1 = await scanVault(tmpVault, 'en');
    const matchingNotes = index1.notes.filter((n) => noteMatchesBase(n, created));
    expect(matchingNotes).toHaveLength(1);
    expect(matchingNotes[0].folder).toBe('Projeler');

    // Verify relation resolution handles both 'Projeler' and 'Projeler.base'
    expect(resolveRelationFolder('Projeler.base', index1.bases)).toBe('Projeler');
    expect(resolveRelationFolder('Projeler', index1.bases)).toBe('Projeler');
    expect(getBaseSourceFolder(created)).toBe('Projeler');

    // Update .base config and verify YAML persistence
    await updateDatabaseConfig(tmpVault, {
      ...created,
      description: 'Güncellenmiş açıklama',
    });
    const updatedYaml = await fs.readFile(path.join(tmpVault, 'Projeler.base'), 'utf-8');
    expect(updatedYaml).toContain('Güncellenmiş açıklama');

    // Legacy folder-based .kalem-base.json still scans alongside .base files
    await fs.mkdir(path.join(tmpVault, 'EskiTablo'), { recursive: true });
    await fs.writeFile(
      path.join(tmpVault, 'EskiTablo', '.kalem-base.json'),
      JSON.stringify({ name: 'EskiTablo', icon: 'database', properties: [], views: [] }),
      'utf-8'
    );
    const indexWithLegacy = await scanVault(tmpVault, 'en');
    expect(indexWithLegacy.bases.some((b) => b.id === 'Projeler.base')).toBe(true);
    expect(indexWithLegacy.bases.some((b) => b.id === 'EskiTablo')).toBe(true);

    // Rename .base file and verify sourceFolder still points to its notes
    const renamed = await renameDatabase(tmpVault, 'Projeler.base', 'Yol Haritası', 'en');
    expect(renamed?.id).toBe('Yol Haritası.base');
    expect(renamed?.name).toBe('Yol Haritası');
    expect(renamed?.sourceFolder).toBe('Projeler');

    const indexRenamed = await scanVault(tmpVault, 'en');
    expect(indexRenamed.bases.some((b) => b.id === 'Yol Haritası.base')).toBe(true);
    expect(indexRenamed.bases.some((b) => b.id === 'Projeler.base')).toBe(false);

    // Delete .base file leaves its markdown records folder intact
    const deleted = await deleteDatabase(tmpVault, 'Yol Haritası.base');
    expect(deleted).toBe(true);
    const indexAfterDelete = await scanVault(tmpVault, 'en');
    expect(indexAfterDelete.bases.some((b) => b.id === 'Yol Haritası.base')).toBe(false);
    expect(indexAfterDelete.notes.some((n) => n.folder === 'Projeler')).toBe(true);
  });
});

describe('Color Themes & Dynamic System Accent Engine', () => {
  it('normalizes 3-digit, 6-digit, and Electron 8-digit RRGGBBAA accent hex values', () => {
    expect(normalizeHex('007affff')).toBe('#007aff');
    expect(normalizeHex('#F0A')).toBe('#ff00aa');
    expect(normalizeHex('#D96B43')).toBe('#d96b43');
    expect(normalizeHex('not-a-color')).toBeNull();
  });

  it('computes WCAG-readable foreground contrast and derived soft/border tokens', () => {
    const lightAccent = computeAccentTokens('#facc15', 'dark'); // bright yellow
    expect(lightAccent.accentFg).toBe('#111111');
    expect(lightAccent.accentSoft).toMatch(/^rgba\(/);

    const darkAccent = computeAccentTokens('#007aff', 'dark'); // macOS blue
    expect(darkAccent.accentFg).toBe('#ffffff');
    expect(darkAccent.accentBorder).toMatch(/^rgba\(/);
  });

  it('resolves system OS accent color, monochrome mode, custom colors, 3 theme styles, and 3 appearance modes', () => {
    expect(resolveAccentHex('system', '#ff3b30', '#000000', 'dark')).toBe('#ff3b30');
    expect(resolveAccentHex('monochrome', '#ff3b30', '#000000', 'dark')).toBe('#f0f0f0');
    expect(resolveAccentHex('monochrome', '#ff3b30', '#000000', 'light')).toBe('#141414');
    expect(resolveAccentHex('custom', null, '#10b981', 'dark')).toBe('#10b981');
    expect(THEME_STYLES.map((s) => s.id)).toEqual([
      'monochrome',
      'dim',
      'catppuccin',
    ]);
    // Dim mode tints surfaces subtly toward the active accent color
    const blueDimDark = computeDimSurfaceTokens('#3b82f6', 'dark');
    const roseDimDark = computeDimSurfaceTokens('#f43f5e', 'dark');
    expect(blueDimDark.editor).not.toBe(roseDimDark.editor);
    expect(blueDimDark.border).not.toBe(roseDimDark.border);
    const dimStyleDef = THEME_STYLES.find((s) => s.id === 'dim')!;
    const livePreview = getThemeStylePreview(dimStyleDef, 'dark', '#10b981');
    expect(livePreview.editor).toBe(computeDimSurfaceTokens('#10b981', 'dark').editor);
    expect(resolveAppearanceMode('dark', false)).toBe('dark');
    expect(resolveAppearanceMode('light', true)).toBe('light');
    expect(resolveAppearanceMode('system', true)).toBe('dark');
    expect(resolveAppearanceMode('system', false)).toBe('light');
  });
});

describe('Internationalization (i18n TR / EN + System Auto)', () => {
  it('resolves system locale and explicit overrides accurately', () => {
    expect(resolveLocale('auto', 'tr-TR')).toBe('tr');
    expect(resolveLocale('auto', 'en-US')).toBe('en');
    expect(resolveLocale('auto', 'de-DE')).toBe('en');
    expect(resolveLocale('tr', 'en-US')).toBe('tr');
    expect(resolveLocale('en', 'tr-TR')).toBe('en');
  });

  it('maintains 100% dictionary key parity between Turkish and English and interpolates params', () => {
    const trKeys = Object.keys(TR_STRINGS).sort();
    const enKeys = Object.keys(EN_STRINGS).sort();
    expect(enKeys).toEqual(trKeys);

    expect(translate('tr', 'status.wordCount', { words: 240, min: 2 })).toBe(
      '240 kelime · ~2 dk'
    );
    expect(translate('en', 'status.wordCount', { words: 240, min: 2 })).toBe(
      '240 words · ~2 min'
    );
  });
});

describe('Markdown Block & Inline Color Round-Trip', () => {
  it('hydrates block-style comments into data-block-color and data-block-bg attributes and preserves inline spans', () => {
    const md = [
      '<!-- block-style: color=blue bg=yellow -->',
      'Renkli paragraf ve <span data-text-color="red"><span data-bg-color="pink">vurgulu</span></span> yazı.',
      '',
      '<!-- block-style: bg=green -->',
      '> [!note]',
      '> Yeşil callout',
    ].join('\n');

    const html = markdownToHtml(md);
    expect(html).toContain('data-block-color="blue"');
    expect(html).toContain('data-block-bg="yellow"');
    expect(html).toContain('data-text-color="red"');
    expect(html).toContain('data-bg-color="pink"');
    expect(html).toContain('data-block-bg="green"');
    expect(html).toContain('data-type="callout"');

    // Callout custom icon persistence (both Lucide icon names and user-picked native emojis)
    const calloutHtml = markdownToHtml(
      '> [!note|icon=rocket] Başlık\n> İçerik\n\n> [!tip|icon=\u{1F525}]\n> Ateşli not'
    );
    expect(calloutHtml).toContain('data-callout-icon="rocket"');
    expect(calloutHtml).toContain('data-callout-icon="\u{1F525}"');

    // Image block with caption and non-destructive crop metadata
    const imgHtml = markdownToHtml(
      '![Örnek açıklama](_assets/photo.png "crop=10,15,80,70")'
    );
    expect(imgHtml).toContain('data-type="image-block"');
    expect(imgHtml).toContain('data-alt="Örnek açıklama"');
    expect(imgHtml).toContain('data-src="_assets/photo.png"');
    expect(imgHtml).toContain('data-crop="10,15,80,70"');
  });
});

describe('Kalem Pro Base Column Calculations', () => {
  const sampleNotes: NoteSummary[] = [
    {
      ...makeNote({
        score: 10,
        done: true,
        status: 'In progress',
        dueDate: '2026-05-01',
        tags: ['a', 'b'],
      }),
      id: '1.md',
      title: 'Alpha',
    },
    {
      ...makeNote({
        score: 20,
        done: false,
        status: 'Finished',
        dueDate: '2026-05-10',
        tags: ['a'],
      }),
      id: '2.md',
      title: 'Beta',
    },
    {
      ...makeNote({
        score: 40,
        done: true,
        status: 'In progress',
        dueDate: '2026-05-21',
        tags: [],
      }),
      id: '3.md',
      title: 'Gamma',
    },
    {
      ...makeNote({
        score: null,
        done: false,
        status: null,
        dueDate: null,
      }),
      id: '4.md',
      title: 'Delta',
    },
  ];

  const scoreProp = { key: 'score', label: 'Score', type: 'number' as const };
  const statusProp = { key: 'status', label: 'Status', type: 'status' as const };
  const doneProp = { key: 'done', label: 'Done', type: 'checkbox' as const };
  const dateProp = { key: 'dueDate', label: 'Due', type: 'date' as const };
  const tagsProp = { key: 'tags', label: 'Tags', type: 'multi_select' as const };

  it('computes count, values, unique, empty/not-empty counts and percentages', () => {
    expect(computeColumnCalculation(sampleNotes, statusProp, 'count')).toBe('4');
    expect(computeColumnCalculation(sampleNotes, statusProp, 'count_values')).toBe('3');
    expect(computeColumnCalculation(sampleNotes, statusProp, 'count_unique')).toBe('2');
    expect(computeColumnCalculation(sampleNotes, statusProp, 'count_empty')).toBe('1');
    expect(computeColumnCalculation(sampleNotes, statusProp, 'count_not_empty')).toBe('3');
    expect(computeColumnCalculation(sampleNotes, statusProp, 'percent_empty')).toBe('%25');
    expect(computeColumnCalculation(sampleNotes, statusProp, 'percent_not_empty')).toBe('%75');
    // Multi-value property counts all individual entries for count_values
    expect(computeColumnCalculation(sampleNotes, tagsProp, 'count_values')).toBe('3');
    expect(computeColumnCalculation(sampleNotes, tagsProp, 'count_unique')).toBe('2');
  });

  it('computes numeric sum, avg, median (odd and even), min, max, and range', () => {
    expect(computeColumnCalculation(sampleNotes, scoreProp, 'sum')).toBe('70');
    expect(computeColumnCalculation(sampleNotes, scoreProp, 'min')).toBe('10');
    expect(computeColumnCalculation(sampleNotes, scoreProp, 'max')).toBe('40');
    expect(computeColumnCalculation(sampleNotes, scoreProp, 'median')).toBe('20');
    expect(computeColumnCalculation(sampleNotes, scoreProp, 'range')).toBe('30');
    // Even count median: [10, 20] -> 15
    expect(computeColumnCalculation(sampleNotes.slice(0, 2), scoreProp, 'median')).toBe('15');
  });

  it('computes checkbox checked count/percent and date earliest, latest, and range', () => {
    expect(computeColumnCalculation(sampleNotes, doneProp, 'count_checked')).toBe('2');
    expect(computeColumnCalculation(sampleNotes, doneProp, 'percent_checked')).toBe('%50');
    expect(computeColumnCalculation(sampleNotes, dateProp, 'earliest_date')).toBe('2026-05-01');
    expect(computeColumnCalculation(sampleNotes, dateProp, 'latest_date')).toBe('2026-05-21');
    expect(computeColumnCalculation(sampleNotes, dateProp, 'date_range')).toBe('20 gün');
  });

  it('persists standalone page custom properties (_props) losslessly through YAML frontmatter', () => {
    const customDefs = [
      { key: 'eposta', label: 'E-posta', type: 'email' as const },
      { key: 'konum', label: 'Konum', type: 'place' as const },
      {
        key: 'kategori',
        label: 'Kategori',
        type: 'select' as const,
        options: [{ value: 'Tasarım', color: 'blue' }],
      },
    ];
    const serialized = serializeFrontmatter(
      {
        title: 'Özel Sayfa',
        eposta: 'ekip@kalem.app',
        konum: 'İstanbul',
        _props: serializePageCustomProps(customDefs),
      },
      'Gövde metni'
    );
    const reparsed = parseFrontmatter(serialized);
    const restoredDefs = parsePageCustomProps(reparsed.frontmatter);
    expect(restoredDefs).toEqual(customDefs);
    expect(reparsed.frontmatter.eposta).toBe('ekip@kalem.app');
    expect(reparsed.frontmatter.konum).toBe('İstanbul');
  });

  it('extracts inline #tags inside blocks (including Turkish & nested tags) while skipping hex codes, URLs, and code blocks', () => {
    const md = [
      '# Başlık 1',
      'Bu paragrafta #tasarım, (#proje/v2) ve #dev etiketleri var.',
      'Renk kodu #1f1c14, sayı #2026 ve https://example.com#anchor yok sayılmalı.',
      'Kod içi `#kodici` ve',
      '```ts',
      '// #fencedkod',
      '```',
    ].join('\n');

    const tags = extractTags(md, { tags: ['mimari'] });
    expect(tags).toContain('mimari');
    expect(tags).toContain('tasarım');
    expect(tags).toContain('proje/v2');
    expect(tags).toContain('dev');
    expect(tags).not.toContain('1f1c14');
    expect(tags).not.toContain('2026');
    expect(tags).not.toContain('anchor');
    expect(tags).not.toContain('kodici');
    expect(tags).not.toContain('fencedkod');
  });

  it('supports Kalem inline-base fences and legacy terracota-base fences seamlessly', () => {
    const htmlKalem = markdownToHtml('```kalem-base\nsource: Projeler\nview: proj-gallery\n```');
    const htmlLegacy = markdownToHtml('```terracota-base\nsource: Projeler\nview: proj-gallery\n```');
    expect(htmlKalem).toContain('data-type="inline-base"');
    expect(htmlKalem).toContain('data-source="Projeler"');
    expect(htmlLegacy).toContain('data-type="inline-base"');
    expect(htmlLegacy).toContain('data-source="Projeler"');
  });

  it('parses full YAML 1.2 frontmatter (multiline blocks, colons, comments) via yaml library', () => {
    const raw = [
      '---',
      '# Vault metadata',
      'title: "Kalem: Yerel Bilgi Alanı"',
      'summary: |',
      '  Birinci satır',
      '  İkinci satır',
      'tags:',
      '  - mimari',
      '  - tasarım',
      'dueDate: 2026-12-25',
      'priority: 3',
      'done: false',
      '---',
      '',
      'Not gövdesi',
    ].join('\n');

    const { frontmatter, content } = parseFrontmatter(raw);
    expect(frontmatter.title).toBe('Kalem: Yerel Bilgi Alanı');
    expect(frontmatter.summary).toBe('Birinci satır\nİkinci satır\n');
    expect(frontmatter.tags).toEqual(['mimari', 'tasarım']);
    expect(frontmatter.dueDate).toBe('2026-12-25');
    expect(frontmatter.priority).toBe(3);
    expect(frontmatter.done).toBe(false);
    expect(content.trim()).toBe('Not gövdesi');
  });

  it('ranks notes with MiniSearch fuzzy matching and Turkish diacritic folding', () => {
    const sampleNotes: NoteSummary[] = [
      {
        ...makeNote({}),
        id: 'Görevler/Görev Takibi.md',
        path: 'Görevler/Görev Takibi.md',
        title: 'Görev Takibi',
        name: 'Görev Takibi',
        folder: 'Görevler',
        tags: ['planlama', 'öncelik'],
        excerpt: 'Haftalık sprint ve iş akışı',
      },
      {
        ...makeNote({}),
        id: 'Tasarım Sistemi.md',
        path: 'Tasarım Sistemi.md',
        title: 'Tasarım Sistemi',
        name: 'Tasarım Sistemi',
        folder: '',
        tags: ['ui', 'renk'],
        excerpt: 'Görev kartları için tipografi rehberi',
      },
      {
        ...makeNote({}),
        id: 'Bilgi Ağı.md',
        path: 'Bilgi Ağı.md',
        title: 'Bilgi Ağı Felsefesi',
        name: 'Bilgi Ağı',
        folder: '',
        tags: ['zettelkasten'],
        excerpt: 'Çift yönlü Wikilink bağlantıları',
      },
    ];

    const index = buildNoteSearchIndex(sampleNotes);

    // ASCII query matches Turkish title and boosts title match above excerpt match
    const turkishHits = queryNoteSearchIndex(index, sampleNotes, 'gorev');
    expect(turkishHits[0].id).toBe('Görevler/Görev Takibi.md');

    // Fuzzy typo tolerance
    const fuzzyHits = queryNoteSearchIndex(index, sampleNotes, 'tasarim sisemi');
    expect(fuzzyHits.some((n) => n.id === 'Tasarım Sistemi.md')).toBe(true);

    // Mid-word substring fallback
    const subHits = queryNoteSearchIndex(index, sampleNotes, 'link');
    expect(subHits.some((n) => n.id === 'Bilgi Ağı.md')).toBe(true);
  });

  it('sanitizes and preserves Interface Customization preferences safely', () => {
    expect(sanitizeInterfacePrefs(null)).toEqual(DEFAULT_INTERFACE_PREFS);
    expect(DEFAULT_INTERFACE_PREFS.cmdNAction).toBe('note');
    expect(DEFAULT_INTERFACE_PREFS.titleBarSearch).toBe('hidden');
    const custom = sanitizeInterfacePrefs({
      newPageSlots: ['titlebar', 'floating', 'invalid-slot', 'titlebar'],
      newCanvasSlots: ['tabBar', 'floating'],
      newBaseSlots: ['titlebar', 'activityBar'],
      newFolderSlots: [],
      newPageAction: 'home',
      cmdNAction: 'home',
      tabBarNewStyle: 'afterTabs',
      titleBarSearch: 'compact',
      showOpenEditors: 'hide',
      breadcrumbs: 'hide',
      tabBarActions: 'essential',
      activityBar: 'hidden',
      density: 'compact',
    });
    expect(custom.newPageSlots).toEqual(['titlebar', 'floating']);
    expect(custom.newCanvasSlots).toEqual(['tabBar', 'floating']);
    expect(custom.newBaseSlots).toEqual(['titlebar', 'activityBar']);
    expect(custom.newFolderSlots).toEqual([]);
    expect(custom.newPageAction).toBe('home');
    expect(custom.cmdNAction).toBe('home');
    expect(custom.tabBarNewStyle).toBe('afterTabs');
    expect(custom.titleBarSearch).toBe('compact');
    expect(custom.showOpenEditors).toBe('hide');
    expect(custom.breadcrumbs).toBe('hide');
    expect(custom.tabBarActions).toBe('essential');
    expect(custom.activityBar).toBe('hidden');
    expect(custom.density).toBe('compact');

    // Invalid cmdNAction falls back cleanly to 'note'
    expect(sanitizeInterfacePrefs({ cmdNAction: 'unknown' }).cmdNAction).toBe('note');
    expect(sanitizeInterfacePrefs({ cmdNAction: 'canvas' }).cmdNAction).toBe('canvas');
  });

  it('seeds a default vault with a concise welcome note and a usage wiki folder per locale', async () => {
    const enStarter = getStarterVaultFiles('en');
    expect(enStarter.every((f) => !/—/.test(f.content))).toBe(true);
    const enWinStarter = getStarterVaultFiles('en', { isMac: false });
    expect(enWinStarter.every((f) => !/[⌘⇧⌥]/.test(f.content))).toBe(true);
    expect(enWinStarter[0].content).toContain('Ctrl+N');
    const trWinStarter = getStarterVaultFiles('tr', { isMac: false });
    expect(trWinStarter.every((f) => !/[⌘⇧⌥]/.test(f.content))).toBe(true);
    expect(trWinStarter[0].content).toContain('Ctrl+N');
    expect(enStarter.map((f) => f.relativePath)).toEqual([
      'Welcome.md',
      'Guide/How to Use.md',
      'Guide/Kalemlique Guide.md',
      'Guide/Markdown Guide.md',
      'Guide/For LLM Models.md',
      'Guides.base',
      'Overview.canvas',
    ]);
    const enWelcome = parseFrontmatter(enStarter[0].content);
    expect(enWelcome.frontmatter.title).toBe('Welcome');
    expect(extractWikilinks(enWelcome.content)).toEqual([
      'How to Use',
      'Kalemlique Guide',
      'Markdown Guide',
      'Guides.base',
      'Overview.canvas',
    ]);
    expect(extractTags(enWelcome.content, enWelcome.frontmatter)).toEqual([]);

    const trStarter = getStarterVaultFiles('tr');
    expect(trStarter.map((f) => f.relativePath)).toEqual([
      'Hoş Geldiniz.md',
      'Rehber/Nasıl Kullanılır.md',
      'Rehber/Kalemlique Rehberi.md',
      'Rehber/Markdown Rehberi.md',
      'Rehber/For LLM Models.md',
      'Rehber.base',
      'Genel Bakış.canvas',
    ]);
    const trWelcome = parseFrontmatter(trStarter[0].content);
    expect(trWelcome.frontmatter.title).toBe('Hoş Geldiniz');
    expect(extractWikilinks(trWelcome.content)).toEqual([
      'Nasıl Kullanılır',
      'Kalemlique Rehberi',
      'Markdown Rehberi',
      'Rehber.base',
      'Genel Bakış.canvas',
    ]);
    expect(extractTags(trWelcome.content, trWelcome.frontmatter)).toEqual([]);

    for (const [locale, expectedWelcomeId, expectedFolder] of [
      ['en', 'Welcome.md', 'Guide'],
      ['tr', 'Hoş Geldiniz.md', 'Rehber'],
    ] as const) {
      const emptyVaultDir = await fs.mkdtemp(path.join(os.tmpdir(), `kalem-starter-${locale}-`));
      try {
        await ensureStarterVault(emptyVaultDir, locale);
        const index = await scanVault(emptyVaultDir);
        expect(index.notes).toHaveLength(5);
        expect(index.bases).toHaveLength(1);
        expect(index.canvases).toHaveLength(1);
        expect(index.tree).toHaveLength(4);
        expect(index.tree[0].type).toBe('folder');
        expect(index.tree[0].name).toBe(expectedFolder);
        expect(index.tree[0].children).toHaveLength(4);
        expect(
          index.tree.some((n) => n.type === 'note' && n.id === expectedWelcomeId)
        ).toBe(true);

        // Even though the wiki folder sorts first in scanVault, pickDefaultWelcomeNote picks the root landing page
        expect(pickDefaultWelcomeNote(index.notes)?.id).toBe(expectedWelcomeId);

        // Every wikilink in the starter vault resolves cleanly to an existing note, base, or canvas
        for (const note of index.notes) {
          for (const target of note.outgoingLinks) {
            const matched =
              resolveNoteByTarget(index.notes, target) ||
              index.bases.find((b) => b.id === target) ||
              index.canvases.find((c) => c.id === target);
            expect(matched).toBeDefined();
          }
        }

        // Starter wiki does not pollute tags, tasks, or members
        expect(index.allTags).toEqual([]);
        expect(index.tasks).toEqual([]);
        expect(index.bases).toHaveLength(1);
        expect(index.canvases).toHaveLength(1);
        expect(index.members).toEqual([]);
        expect(index.missingAssets).toEqual([]);
      } finally {
        clearVaultCache(emptyVaultDir);
        await fs.rm(emptyVaultDir, { recursive: true, force: true });
      }
    }
  });

  it('formats created timestamps across weekly, daily, hourly, hourly_slot, monthly, human, and none granularities', () => {
    const sampleDate = new Date(2026, 11, 14, 9, 45, 0); // 2026-12-14 09:45 (Monday, ISO Week 51)
    expect(formatCreatedTime('daily', sampleDate, 'tr')).toBe('2026-12-14');
    expect(formatCreatedTime('hourly', sampleDate, 'tr')).toBe('2026-12-14 09:45');
    expect(formatCreatedTime('hourly_slot', sampleDate, 'tr')).toBe('2026-12-14 09:00');
    expect(formatCreatedTime('weekly', sampleDate, 'tr')).toBe('2026-W51');
    expect(formatCreatedTime('monthly', sampleDate, 'tr')).toBe('2026-12');
    expect(formatCreatedTime('human', sampleDate, 'tr')).toBe('14 Aralık 2026, Pazartesi');
    expect(formatCreatedTime('human', sampleDate, 'en')).toBe('December 14, 2026, Monday');
    expect(formatCreatedTime('none', sampleDate, 'tr')).toBeNull();
  });

  it('renders built-in note templates (weekly meeting, quick note, reminder) with native properties and persists them to vault markdown', async () => {
    const sampleDate = new Date(2026, 11, 14, 9, 45, 0);
    const presets = createBuiltInNoteTemplates('tr');
    const weekly = presets.find((p) => p.id === 'weekly-meeting')!;
    const quick = presets.find((p) => p.id === 'quick-note')!;
    const reminder = presets.find((p) => p.id === 'reminder')!;
    const blank = presets.find((p) => p.id === 'blank')!;

    const renderedWeekly = renderNoteTemplate(weekly, { now: sampleDate, locale: 'tr' });
    expect(renderedWeekly.title).toBe('2026-W51 Haftalık Toplantı');
    expect(renderedWeekly.folder).toBe('Toplantılar');
    expect(renderedWeekly.frontmatter.created).toBe('2026-W51');
    expect(renderedWeekly.frontmatter.tags).toEqual(['toplantı', 'haftalık']);
    expect(renderedWeekly.frontmatter.meetingDate).toBe('2026-12-14');
    expect(renderedWeekly.frontmatter.nextReview).toBe('2026-12-21');
    const weeklyCustomProps = parsePageCustomProps(renderedWeekly.frontmatter);
    expect(weeklyCustomProps.some((p) => p.key === 'created' && p.type === 'created_time')).toBe(
      true
    );
    expect(weeklyCustomProps.some((p) => p.key === 'status' && p.type === 'status')).toBe(true);

    const renderedQuick = renderNoteTemplate(quick, { now: sampleDate, locale: 'tr' });
    expect(renderedQuick.title).toBe('Anlık Not — 2026-12-14 09:45');
    expect(renderedQuick.frontmatter.created).toBe('2026-12-14 09:45');
    expect(renderedQuick.frontmatter.tags).toEqual(['anlık-not', 'inbox']);
    expect(renderedQuick.frontmatter.processed).toBe(false);

    const renderedReminder = renderNoteTemplate(reminder, { now: sampleDate, locale: 'tr' });
    expect(renderedReminder.frontmatter.remindAt).toBe('2026-12-15');
    expect(renderedReminder.frontmatter.priority).toBe('Yüksek');
    expect(renderedReminder.frontmatter.done).toBe(false);

    const renderedNone = renderNoteTemplate(
      { ...blank, createdFormat: 'none' },
      { now: sampleDate, locale: 'tr' }
    );
    expect(renderedNone.frontmatter.created).toBe('');

    const sanitized = sanitizeNoteTemplateSettings(
      { defaultTemplateId: 'nonexistent', templates: [quick] },
      'tr'
    );
    expect(sanitized.templates.some((t) => t.id === 'blank')).toBe(true);
    expect(sanitized.defaultTemplateId).toBe('blank');

    // End-to-end disk persistence check with createNote + readNote
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-tpl-'));
    try {
      const created = await createNote(tmpDir, {
        folder: renderedWeekly.folder,
        title: renderedWeekly.title,
        frontmatter: renderedWeekly.frontmatter,
        content: renderedWeekly.content,
      });
      const reread = await readNote(tmpDir, created.id);
      expect(reread?.frontmatter.created).toBe('2026-W51');
      expect(reread?.tags).toEqual(['toplantı', 'haftalık']);
      expect(parsePageCustomProps(reread!.frontmatter).length).toBeGreaterThanOrEqual(4);

      const noDateNote = await createNote(tmpDir, {
        title: 'Tarihsiz',
        frontmatter: renderedNone.frontmatter,
        content: '',
      });
      const rereadNoDate = await readNote(tmpDir, noDateNote.id);
      expect(rereadNoDate?.frontmatter.created).toBeUndefined();
    } finally {
      clearVaultCache(tmpDir);
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('classifies Open With file targets, resolves containing vaults safely, and edits standalone external files', async () => {
    expect(classifyOpenTargetPath('/tmp/readme.md')).toBe('note');
    expect(classifyOpenTargetPath('/tmp/spec.markdown')).toBe('note');
    expect(classifyOpenTargetPath('/tmp/board.canvas')).toBe('canvas');
    expect(classifyOpenTargetPath('/tmp/tasks.base')).toBe('base');
    expect(classifyOpenTargetPath('/tmp/photo.png')).toBeNull();

    expect(
      extractOpenPathsFromArgv(['/Applications/Kalem', '--enable-logging', '/tmp/note.md'], true)
    ).toEqual([path.resolve('/tmp/note.md')]);
    expect(
      extractOpenPathsFromArgv(['/path/electron', '.', '/tmp/board.canvas', '--foo'], false)
    ).toEqual([path.resolve('/tmp/board.canvas')]);

    // Vault containment must avoid prefix collisions (/Vault vs /Vault2)
    const activeMatch = resolveContainingVault(
      '/Users/demo/Vault/Sub/Note.md',
      '/Users/demo/Vault',
      ['/Users/demo/Vault2']
    );
    expect(activeMatch).toEqual({
      vaultPath: path.resolve('/Users/demo/Vault'),
      relativePosix: 'Sub/Note.md',
      isActive: true,
    });

    const prefixCollision = resolveContainingVault(
      '/Users/demo/Vault2/Other.md',
      '/Users/demo/Vault',
      []
    );
    expect(prefixCollision).toBeNull();

    const deepestSaved = resolveContainingVault(
      '/Users/demo/Work/SubVault/Doc.md',
      '/Users/demo/Personal',
      ['/Users/demo/Work', '/Users/demo/Work/SubVault']
    );
    expect(deepestSaved).toEqual({
      vaultPath: path.resolve('/Users/demo/Work/SubVault'),
      relativePosix: 'Doc.md',
      isActive: false,
    });

    // Standalone external .md & .canvas read/write round-trip
    const extTmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-open-with-'));
    try {
      const extMd = path.join(extTmpDir, 'Standalone.markdown');
      await fs.writeFile(extMd, '---\ntitle: Standalone Spec\n---\n\nInitial body.\n', 'utf8');
      const extId = toExternalId(extMd);
      expect(isExternalId(extId)).toBe(true);
      expect(fromExternalId(extId)).toBe(path.resolve(extMd));

      const readDoc = await readExternalNote(extMd);
      expect(readDoc?.id).toBe(extId);
      expect(readDoc?.title).toBe('Standalone Spec');
      expect(readDoc?.content.trim()).toBe('Initial body.');

      const updated = await writeExternalNote(extMd, 'Updated body.', { title: 'Standalone Spec' });
      expect(updated.content.trim()).toBe('Updated body.');
      expect(await fs.readFile(extMd, 'utf8')).toContain('Updated body.');

      const extCanvas = path.join(extTmpDir, 'Sketch.canvas');
      await fs.writeFile(extCanvas, JSON.stringify({ nodes: [], edges: [], strokes: [] }), 'utf8');
      const savedCanvas = await writeExternalCanvas(extCanvas, {
        nodes: [{ id: 'n1', type: 'text', x: 0, y: 0, width: 200, height: 100, text: 'Hi' }],
        edges: [],
        strokes: [],
      });
      expect(savedCanvas.nodeCount).toBe(1);
      const reloadedCanvas = await readExternalCanvas(extCanvas);
      expect(reloadedCanvas?.id).toBe(toExternalId(extCanvas));
      expect(reloadedCanvas?.nodeCount).toBe(1);
    } finally {
      await fs.rm(extTmpDir, { recursive: true, force: true });
    }
  });

  it('does not double-escape HTML entities in wikilinks and resolves subfolder / macOS NFD notes accurately', async () => {
    // 1. Markdown -> HTML must single-escape '&', quotes, and apostrophes (never &amp;amp;)
    const md = [
      '- [[Oyun ve Oyuncak Ayrımı (Huizinga & Barthes)]]',
      '- [[Fotoğraf ve Anlamlandırma Düzeyleri (Studium & Punctum)|Fotoğraf & Anlam]]',
      '- [[It\'s a "Note" & Demo#Bölüm 1]]',
      '| Kavram | Bağlantı |',
      '| --- | --- |',
      '| Toy | [[Oyun ve Oyuncak Ayrımı (Huizinga & Barthes)\\|Oyuncak]] |',
      '',
      'Inline code `[[Oyun ve Oyuncak Ayrımı (Huizinga & Barthes)]]` stays literal.',
    ].join('\n');

    const html = markdownToHtml(md);
    expect(html).not.toContain('&amp;amp;');
    expect(html).toContain(
      'data-target="Oyun ve Oyuncak Ayrımı (Huizinga &amp; Barthes)"'
    );
    expect(html).toContain(
      'data-label="Fotoğraf &amp; Anlam"'
    );
    expect(html).toContain(
      'data-target="It\'s a &quot;Note&quot; &amp; Demo"'
    );
    expect(html).toContain(
      'data-label="Oyuncak"'
    );
    expect(html).toContain('<code>[[Oyun ve Oyuncak Ayrımı (Huizinga &amp; Barthes)]]</code>');

    // 2. Wikilink target extraction & HTML-entity / NFD / Turkish dotted-I resolution
    expect(extractWikilinks(md)).toEqual([
      'Oyun ve Oyuncak Ayrımı (Huizinga & Barthes)',
      'Fotoğraf ve Anlamlandırma Düzeyleri (Studium & Punctum)',
      'It\'s a "Note" & Demo',
    ]);
    expect(
      decodeHtmlEntities('Oyun ve Oyuncak Ayrımı (Huizinga &amp; Barthes)')
    ).toBe('Oyun ve Oyuncak Ayrımı (Huizinga & Barthes)');

    const nfdNotes: NoteSummary[] = [
      {
        ...makeNote({}),
        id: '01 - Kavramsal Tartıs\u0327malar/Oyun ve Oyuncak Ayrımı (Huizinga & Barthes).md',
        path: '01 - Kavramsal Tartıs\u0327malar/Oyun ve Oyuncak Ayrımı (Huizinga & Barthes).md',
        folder: '01 - Kavramsal Tartıs\u0327malar',
        name: 'Oyun ve Oyuncak Ayrımı (Huizinga & Barthes)',
        title: 'Oyun ve Oyuncak Ayrımı (Huizinga & Barthes)',
      },
      {
        ...makeNote({}),
        id: '02 - Kavramlar/Sihirli C\u0327ember (Magic Circle).md',
        path: '02 - Kavramlar/Sihirli C\u0327ember (Magic Circle).md',
        folder: '02 - Kavramlar',
        name: 'Sihirli C\u0327ember (Magic Circle)',
        title: 'Sihirli C\u0327ember (Magic Circle)',
      },
      {
        ...makeNote({}),
        id: '05 - Bilgi Mimarisi/Kuramcılar - Kaynaklar - Kavramlar I\u0307lis\u0327ki Modeli.md',
        path: '05 - Bilgi Mimarisi/Kuramcılar - Kaynaklar - Kavramlar I\u0307lis\u0327ki Modeli.md',
        folder: '05 - Bilgi Mimarisi',
        name: 'Kuramcılar - Kaynaklar - Kavramlar I\u0307lis\u0327ki Modeli',
        title: 'Kuramcılar - Kaynaklar - Kavramlar I\u0307lis\u0327ki Modeli',
      },
    ];

    expect(
      resolveNoteByTarget(nfdNotes, 'Oyun ve Oyuncak Ayrımı (Huizinga & Barthes)')?.id
    ).toBe(nfdNotes[0].id);
    // Even a previously HTML-escaped target must resolve to the existing note
    expect(
      resolveNoteByTarget(nfdNotes, 'Oyun ve Oyuncak Ayrımı (Huizinga &amp; Barthes)')?.id
    ).toBe(nfdNotes[0].id);
    // macOS NFD filenames must resolve against NFC wikilinks
    expect(
      resolveNoteByTarget(nfdNotes, 'Sihirli Çember (Magic Circle)')?.id
    ).toBe(nfdNotes[1].id);
    expect(
      resolveNoteByTarget(nfdNotes, 'Kuramcılar - Kaynaklar - Kavramlar İlişki Modeli')?.id
    ).toBe(nfdNotes[2].id);
    expect(
      normalizeNoteMatchKey('Fotog\u0306raf ve Anlamlandırma Du\u0308zeyleri (Studium & Punctum)')
    ).toBe(
      normalizeNoteMatchKey('Fotoğraf ve Anlamlandırma Düzeyleri (Studium &amp; Punctum)')
    );

    // 3. Real scanVault end-to-end check with subfolder '&' + Turkish filenames
    const vaultTmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-wikilink-'));
    try {
      const subDir = path.join(vaultTmpDir, '01 - Kavramsal Tartışmalar');
      await fs.mkdir(subDir, { recursive: true });
      await fs.writeFile(
        path.join(subDir, 'Oyun ve Oyuncak Ayrımı (Huizinga & Barthes).md'),
        '# Oyun ve Oyuncak Ayrımı (Huizinga & Barthes)\n\nİçerik.\n',
        'utf8'
      );
      await fs.writeFile(
        path.join(subDir, 'Fotoğraf ve Anlamlandırma Düzeyleri (Studium & Punctum).md'),
        '# Fotoğraf ve Anlamlandırma Düzeyleri (Studium & Punctum)\n\nİçerik.\n',
        'utf8'
      );
      await fs.writeFile(
        path.join(vaultTmpDir, 'Ana İndeks.md'),
        [
          '- [[Oyun ve Oyuncak Ayrımı (Huizinga & Barthes)]]',
          '- [[Fotoğraf ve Anlamlandırma Düzeyleri (Studium & Punctum)]]',
        ].join('\n'),
        'utf8'
      );

      clearVaultCache(vaultTmpDir);
      const scanned = await scanVault(vaultTmpDir);
      const huizinga = resolveNoteByTarget(
        scanned.notes,
        'Oyun ve Oyuncak Ayrımı (Huizinga & Barthes)'
      );
      const studium = resolveNoteByTarget(
        scanned.notes,
        'Fotoğraf ve Anlamlandırma Düzeyleri (Studium & Punctum)'
      );
      expect(huizinga).toBeDefined();
      expect(studium).toBeDefined();
      expect(scanned.backlinks[huizinga!.id]?.length).toBe(1);
      expect(scanned.backlinks[studium!.id]?.length).toBe(1);
    } finally {
      await fs.rm(vaultTmpDir, { recursive: true, force: true });
    }
  });
});

describe('Markdown Table Parsing, Detection, and Serialization', () => {
  it('detects GFM markdown tables while ignoring code fences and horizontal rules', () => {
    expect(
      containsMarkdownTable('| Özellik | Durum |\n| --- | --- |\n| Tablo | Hazır |')
    ).toBe(true);
    expect(
      containsMarkdownTable('Sol | Orta | Sağ\n:--- | :---: | ---:\n1 | 2 | 3')
    ).toBe(true);
    expect(containsMarkdownTable('Bir başlık\n\n---\n\nParagraf')).toBe(false);
    expect(
      containsMarkdownTable('```md\n| A | B |\n| --- | --- |\n| 1 | 2 |\n```')
    ).toBe(false);
  });

  it('parses GFM header + separator pairs with alignments and escaped pipes', () => {
    const parsed = parseMarkdownTableHeaderPair(
      '| A \\| B | Orta | Sağ |',
      '| :--- | :---: | ---: |'
    );
    expect(parsed).toEqual({
      headers: ['A | B', 'Orta', 'Sağ'],
      alignments: ['left', 'center', 'right'],
    });

    // Rejects mismatched column counts or non-table rules
    expect(parseMarkdownTableHeaderPair('| A | B |', '| --- |')).toBeNull();
    expect(parseMarkdownTableHeaderPair('Başlık', '---')).toBeNull();
  });

  it('renders GFM tables with alignment, <br> line breaks, wikilinks, and highlights', () => {
    const md = [
      '| Not | Açıklama | Puan |',
      '| :--- | :---: | ---: |',
      '| [[Hedef Not\\|Takma Ad]] | satır 1<br>satır 2 | ==95== |',
    ].join('\n');
    const html = markdownToHtml(md);
    expect(html).toContain('<th align="left">Not</th>');
    expect(html).toContain('<th align="center">Açıklama</th>');
    expect(html).toContain('<th align="right">Puan</th>');
    expect(html).toContain('data-type="wikilink"');
    expect(html).toContain('data-target="Hedef Not"');
    expect(html).toContain('data-label="Takma Ad"');
    expect(html).toContain('satır 1<br>satır 2');
    expect(html).toContain('<mark>95</mark>');
  });

  it('serializes ProseMirror table nodes preserving column alignment, <br> line breaks, and escaped pipes', () => {
    type FakeNode = {
      type: { name: string };
      attrs: Record<string, unknown>;
      text?: string;
      marks: Array<{ type: { name: string }; attrs: Record<string, unknown> }>;
      forEach: (cb: (child: FakeNode) => void) => void;
    };
    const makeNode = (
      name: string,
      attrs: Record<string, unknown> = {},
      children: FakeNode[] = [],
      text?: string
    ): FakeNode => ({
      type: { name },
      attrs,
      text,
      marks: [],
      forEach: (cb) => children.forEach(cb),
    });

    const textNode = (text: string) => makeNode('text', {}, [], text);
    const para = (...children: FakeNode[]) => makeNode('paragraph', {}, children);

    const doc = makeNode('doc', {}, [
      makeNode('table', {}, [
        makeNode('tableRow', {}, [
          makeNode('tableHeader', { textAlign: 'left' }, [para(textNode('Özellik'))]),
          makeNode('tableHeader', { textAlign: 'center' }, [para(textNode('Notlar'))]),
          makeNode('tableHeader', { textAlign: 'right' }, [para(textNode('Skor'))]),
        ]),
        makeNode('tableRow', {}, [
          makeNode('tableCell', { textAlign: 'left' }, [para(textNode('A | B'))]),
          makeNode('tableCell', { textAlign: 'center' }, [
            para(textNode('satır 1'), makeNode('hardBreak'), textNode('satır 2')),
          ]),
          makeNode('tableCell', { textAlign: 'right' }, [para(textNode('100'))]),
        ]),
      ]),
    ]);

    const md = tiptapDocToMarkdown(doc as unknown as Parameters<typeof tiptapDocToMarkdown>[0]);
    expect(md).toBe(
      [
        '| Özellik | Notlar | Skor |',
        '| :--- | :---: | ---: |',
        '| A \\| B | satır 1<br>satır 2 | 100 |',
      ].join('\n')
    );
  });
});

describe('Block Handle Deletion (deleteTopLevelBlocks)', () => {
  const testSchema = new Schema({
    nodes: {
      doc: { content: 'block+' },
      paragraph: {
        group: 'block',
        content: 'inline*',
        toDOM: () => ['p', 0],
      },
      horizontalRule: {
        group: 'block',
        atom: true,
        toDOM: () => ['hr'],
      },
      table: {
        group: 'block',
        content: 'tableRow+',
        toDOM: () => ['table', ['tbody', 0]],
      },
      tableRow: {
        content: 'tableCell+',
        toDOM: () => ['tr', 0],
      },
      tableCell: {
        content: 'paragraph+',
        toDOM: () => ['td', 0],
      },
      text: { group: 'inline' },
    },
  });

  const makePara = (txt?: string) =>
    testSchema.nodes.paragraph.create(null, txt ? [testSchema.text(txt)] : []);

  const makeTable = (cellText: string) =>
    testSchema.nodes.table.create(null, [
      testSchema.nodes.tableRow.create(null, [
        testSchema.nodes.tableCell.create(null, [makePara(cellText)]),
      ]),
    ]);

  it('deletes a single targeted block (including tables and atom nodes) cleanly', () => {
    const doc = testSchema.nodes.doc.create(null, [
      makePara('İlk'),
      makeTable('Hücre'),
      testSchema.nodes.horizontalRule.create(),
      makePara('Son'),
    ]);
    const state = EditorState.create({ doc });

    const tr = deleteTopLevelBlocks(state, [1]);
    expect(tr).not.toBeNull();
    const next = state.apply(tr!);
    expect(next.doc.childCount).toBe(3);
    expect(next.doc.child(0).textContent).toBe('İlk');
    expect(next.doc.child(1).type.name).toBe('horizontalRule');
    expect(next.doc.child(2).textContent).toBe('Son');
  });

  it('replaces document with an empty paragraph when deleting the sole table or block', () => {
    const doc = testSchema.nodes.doc.create(null, [makeTable('Tek Tablo')]);
    const state = EditorState.create({ doc });

    const tr = deleteTopLevelBlocks(state, [0]);
    expect(tr).not.toBeNull();
    const next = state.apply(tr!);
    expect(next.doc.childCount).toBe(1);
    expect(next.doc.child(0).type.name).toBe('paragraph');
    expect(next.doc.child(0).textContent).toBe('');
  });

  it('deletes multiple non-contiguous blocks while ignoring duplicates and out-of-range indices', () => {
    const doc = testSchema.nodes.doc.create(null, [
      makePara('A'),
      makePara('B'),
      makePara('C'),
      makePara('D'),
    ]);
    const state = EditorState.create({ doc });

    const tr = deleteTopLevelBlocks(state, [2, 0, 2, 99, -1]);
    expect(tr).not.toBeNull();
    const next = state.apply(tr!);
    expect(next.doc.childCount).toBe(2);
    expect(next.doc.child(0).textContent).toBe('B');
    expect(next.doc.child(1).textContent).toBe('D');
    expect(deleteTopLevelBlocks(state, [99])).toBeNull();
  });
});

describe('Windows VS Code-style TitleBar Overlay & MenuBar', () => {
  it('resolves exact titleBarOverlay colors for every theme style and mode', () => {
    expect(getTitleBarOverlayColors('monochrome', 'dark')).toEqual({
      color: '#191919',
      symbolColor: '#cccccc',
    });
    expect(getTitleBarOverlayColors('monochrome', 'light')).toEqual({
      color: '#fbfbfa',
      symbolColor: '#37352f',
    });
    const dimDark = getTitleBarOverlayColors('dim', 'dark', '#3b82f6');
    const dimDarkExpected = computeDimSurfaceTokens('#3b82f6', 'dark');
    expect(dimDark).toEqual({
      color: dimDarkExpected.activity,
      symbolColor: dimDarkExpected.textSecondary,
    });
    const dimLight = getTitleBarOverlayColors('dim', 'light', '#d96b43');
    const dimLightExpected = computeDimSurfaceTokens('#d96b43', 'light');
    expect(dimLight).toEqual({
      color: dimLightExpected.activity,
      symbolColor: dimLightExpected.textSecondary,
    });
    expect(getTitleBarOverlayColors('catppuccin', 'dark')).toEqual({
      color: '#11111b',
      symbolColor: '#cdd6f4',
    });
    expect(getTitleBarOverlayColors('catppuccin', 'light')).toEqual({
      color: '#dce0e8',
      symbolColor: '#4c4f69',
    });
  });

  it('builds localized Windows menu groups with all actions and dev-only entries', () => {
    const enMenus = buildWindowMenus('en', false);
    expect(enMenus.map((m) => m.label)).toEqual([
      'File',
      'Edit',
      'View',
      'Go',
      'Window',
      'Help',
    ]);
    const trMenus = buildWindowMenus('tr', true);
    expect(trMenus.map((m) => m.label)).toEqual([
      'Dosya',
      'Düzenle',
      'Görünüm',
      'Git',
      'Pencere',
      'Yardım',
    ]);

    const enViewItems = enMenus.find((m) => m.id === 'view')!.items;
    const trDevViewItems = trMenus.find((m) => m.id === 'view')!.items;
    expect(enViewItems.some((i) => i.type === 'item' && i.id === 'toggle-devtools')).toBe(false);
    expect(trDevViewItems.some((i) => i.type === 'item' && i.id === 'toggle-devtools')).toBe(true);

    for (const group of trMenus) {
      for (const entry of group.items) {
        if (entry.type === 'item') {
          expect(Boolean(entry.action) || Boolean(entry.command)).toBe(true);
        }
      }
    }
  });
});

describe('Dynamic Accent-Color App Icon Palette & SVG', () => {
  it('derives high-contrast glyph colors for light, dark, and saturated accents', () => {
    // Bright monochrome dark accent -> dark glyph
    const monoDark = computeIconPalette('#f0f0f0', 'dark');
    expect(getRelativeLuminance(monoDark.glyph)).toBeLessThan(0.1);
    expect(monoDark.gradMid).toBe('#f0f0f0');

    // Deep monochrome light accent -> bright light glyph
    const monoLight = computeIconPalette('#141414', 'light');
    expect(getRelativeLuminance(monoLight.glyph)).toBeGreaterThan(0.7);

    // Classic Terracotta -> dark debossed glyph
    const terracotta = computeIconPalette('#d96b43', 'dark');
    expect(getRelativeLuminance(terracotta.glyph)).toBeLessThan(0.1);

    // Vibrant dark magenta (e.g. Windows pink accent) -> bright light glyph
    const magenta = computeIconPalette('#b4009e', 'dark');
    expect(getRelativeLuminance(magenta.glyph)).toBeGreaterThan(0.7);
  });

  it('embeds all derived palette tokens cleanly into standalone icon SVG', () => {
    const palette = computeIconPalette('#3b82f6', 'dark');
    const svg = buildKalemIconSvg(palette);
    expect(svg).toContain('<svg ');
    expect(svg).toContain(palette.gradTop);
    expect(svg).toContain(palette.gradMid);
    expect(svg).toContain(palette.gradBottom);
    expect(svg).toContain(palette.glyph);
    expect(svg.endsWith('</svg>')).toBe(true);
  });
});

describe('PKM Bottom Panel & Right Inspector Helpers', () => {
  it('extracts and toggles markdown checklist tasks while ignoring code blocks', () => {
    const md = [
      '# Sprint',
      '- [ ] Tasarımı tamamla',
      '- [x] **Testleri** çalıştır',
      '```md',
      '- [ ] Kod içindeki örnek',
      '```',
      '  - [ ] [[Mimari]] gözden geçir',
    ].join('\n');

    const tasks = extractTasks(md);
    expect(tasks).toHaveLength(3);
    expect(tasks[0]).toEqual({ lineIndex: 1, text: 'Tasarımı tamamla', checked: false });
    expect(tasks[1]).toEqual({ lineIndex: 2, text: 'Testleri çalıştır', checked: true });
    expect(tasks[2]).toEqual({ lineIndex: 6, text: 'Mimari gözden geçir', checked: false });

    const toggled = toggleMarkdownTaskAtLine(md, 1);
    expect(toggled.split('\n')[1]).toBe('- [x] Tasarımı tamamla');
    const toggledBack = toggleMarkdownTaskAtLine(toggled, 1);
    expect(toggledBack.split('\n')[1]).toBe('- [ ] Tasarımı tamamla');
  });

  it('extracts local _assets references from markdown and frontmatter', () => {
    const md = [
      '![Kapak](_assets/hero.png)',
      '[Spec PDF](_assets/docs/spec.pdf)',
      '![Harici](https://example.com/pic.png)',
      '```',
      '![Kod](_assets/ignored.png)',
      '```',
    ].join('\n');
    const assets = extractLocalAssets(md, { cover: '_assets/cover.webp' });
    expect(assets.map((a) => ({ path: a.path, kind: a.kind }))).toEqual([
      { path: '_assets/cover.webp', kind: 'image' },
      { path: '_assets/hero.png', kind: 'image' },
      { path: '_assets/docs/spec.pdf', kind: 'file' },
    ]);
  });

  it('finds unlinked mentions and converts the first plain-text mention to a wikilink', () => {
    const noteA: NoteSummary = {
      id: 'Mimari.md',
      path: 'Mimari.md',
      folder: '',
      name: 'Mimari',
      title: 'Mimari',
      frontmatter: {},
      tags: [],
      outgoingLinks: [],
      headings: [],
      excerpt: '',
      wordCount: 5,
      updatedAt: 1,
      createdAt: 1,
    };
    const noteB: NoteSummary = {
      ...noteA,
      id: 'Plan.md',
      path: 'Plan.md',
      name: 'Plan',
      title: 'Plan',
    };

    const bodies = new Map<string, string>([
      ['Mimari.md', 'Sistem tasarımı burada anlatılır.'],
      ['Plan.md', 'Bu hafta Mimari kararlarını netleştireceğiz.\n`Mimari` kod içinde.'],
    ]);

    const mentions = findUnlinkedMentions([noteA, noteB], bodies, {});
    expect(mentions['Mimari.md']).toHaveLength(1);
    expect(mentions['Mimari.md'][0].sourceId).toBe('Plan.md');

    const linked = linkFirstUnlinkedMention(bodies.get('Plan.md')!, 'Mimari');
    expect(linked).toContain('Bu hafta [[Mimari]] kararlarını netleştireceğiz.');
    expect(linked).toContain('`Mimari` kod içinde.');
  });

  it('indexes vault tasks, missing local assets, and unlinked mentions during scanVault', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-pkm-'));
    try {
      await createNote(tmpDir, {
        title: 'Yol Haritası',
        content: 'Bu sayfada hedefler var.',
      });
      await createNote(tmpDir, {
        title: 'Haftalık Not',
        content: [
          '- [ ] Yol Haritası dosyasını incele',
          '![Eksik](_assets/nonexistent.png)',
        ].join('\n'),
      });
      const index = await scanVault(tmpDir);
      expect(index.tasks?.length).toBe(1);
      expect(index.tasks?.[0].checked).toBe(false);
      expect(index.missingAssets?.length).toBe(1);
      expect(index.missingAssets?.[0].assetPath).toBe('_assets/nonexistent.png');
      expect(index.unlinkedMentions?.['Yol Haritası.md']?.length).toBe(1);
      expect(index.unlinkedMentions?.['Yol Haritası.md']?.[0].sourceId).toBe('Haftalık Not.md');
    } finally {
      clearVaultCache(tmpDir);
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Base Table View — Hierarchical Sub-Items Engine', () => {
  const makeTask = (
    name: string,
    frontmatter: NoteSummary['frontmatter'] = {}
  ): NoteSummary => ({
    id: `TASK TRACKER/${name}.md`,
    path: `TASK TRACKER/${name}.md`,
    folder: 'TASK TRACKER',
    name,
    title: name,
    frontmatter: { title: name, ...frontmatter },
    tags: [],
    outgoingLinks: [],
    headings: [],
    excerpt: '',
    wordCount: 0,
    updatedAt: 1,
    createdAt: 1,
  });

  const taskBase: BaseConfig = {
    id: 'TASK TRACKER.base',
    filePath: 'TASK TRACKER.base',
    sourceFolder: 'TASK TRACKER',
    name: 'TASK TRACKER',
    icon: '🧠',
    properties: [
      { key: 'status', label: 'Status', type: 'status' },
      {
        key: 'parent_task',
        label: 'Parent task',
        type: 'relation',
        relationTarget: 'TASK TRACKER.base',
        multiRelation: true,
      },
      {
        key: 'sub_task',
        label: 'Sub-task',
        type: 'relation',
        relationTarget: 'TASK TRACKER.base',
        multiRelation: true,
      },
    ],
    views: [
      {
        id: 'view-table',
        name: 'Tablo',
        type: 'table',
        filters: [],
        sorts: [],
        hiddenProperties: [],
        calculations: {},
        subItemProperty: 'sub_task',
      },
    ],
  };

  it('pairs parent_task and sub_task in both directions and respects explicit disable', () => {
    const resolvedFromSub = resolveSubItemConfig(
      taskBase,
      { subItemProperty: 'sub_task' },
      [taskBase]
    );
    expect(resolvedFromSub.enabled).toBe(true);
    expect(resolvedFromSub.childrenKey).toBe('sub_task');
    expect(resolvedFromSub.parentKey).toBe('parent_task');

    const autoResolved = resolveSubItemConfig(
      taskBase,
      { subItemProperty: undefined },
      [taskBase]
    );
    expect(autoResolved.enabled).toBe(true);
    expect(autoResolved.parentKey).toBe('parent_task');
    expect(autoResolved.childrenKey).toBe('sub_task');

    const explicitlyDisabled = resolveSubItemConfig(
      taskBase,
      { subItemProperty: '' },
      [taskBase]
    );
    expect(explicitlyDisabled.enabled).toBe(false);
  });

  it('builds 3-level nested hierarchy and preserves dimmed bridge ancestors when filtered', () => {
    const root = makeTask('InEv Backend Systems R&D', {
      status: 'In progress',
      sub_task: ['Ortak Drive Düzenleme', 'Google Organization Handling'],
    });
    const mid = makeTask('Ortak Drive Düzenleme', {
      status: 'Done',
      parent_task: ['InEv Backend Systems R&D'],
      sub_task: ['Ortak Drive Kalem Entegrasyonu', 'Ortak Drive Bilgisayara bağlama'],
    });
    const leafA = makeTask('Ortak Drive Kalem Entegrasyonu', {
      status: 'Not started',
      parent_task: ['Ortak Drive Düzenleme'],
    });
    const leafB = makeTask('Ortak Drive Bilgisayara bağlama', {
      status: 'Not started',
      parent_task: ['Ortak Drive Düzenleme'],
    });
    const sibling = makeTask('Google Organization Handling', {
      status: 'In progress',
      parent_task: ['InEv Backend Systems R&D'],
    });

    const allNotes = [root, mid, leafA, leafB, sibling];
    const subConfig = resolveSubItemConfig(
      taskBase,
      { subItemProperty: 'sub_task' },
      [taskBase]
    );

    // Unfiltered: full 3-level tree, zero dimmed bridges
    const fullTree = buildBaseHierarchy(allNotes, allNotes, subConfig);
    expect(fullTree.rootRecords.map((r) => r.name)).toEqual(['InEv Backend Systems R&D']);
    expect(fullTree.dimmedIds.size).toBe(0);
    expect(fullTree.childrenByParent.get(root.id)?.map((r) => r.name)).toEqual([
      'Ortak Drive Düzenleme',
      'Google Organization Handling',
    ]);
    expect(fullTree.childrenByParent.get(mid.id)?.map((r) => r.name)).toEqual([
      'Ortak Drive Kalem Entegrasyonu',
      'Ortak Drive Bilgisayara bağlama',
    ]);
    expect(fullTree.descendantCountById.get(root.id)).toBe(4);

    // Filtered (status !== 'Done' hides `mid`): `mid` stays as a dimmed bridge between `root` and `leafA`/`leafB`
    const visibleOnly = [root, leafA, leafB, sibling];
    const filteredTree = buildBaseHierarchy(visibleOnly, allNotes, subConfig);
    expect(filteredTree.rootRecords.map((r) => r.name)).toEqual(['InEv Backend Systems R&D']);
    expect(filteredTree.dimmedIds.has(mid.id)).toBe(true);
    expect(filteredTree.childrenByParent.get(mid.id)?.map((r) => r.name)).toEqual([
      'Ortak Drive Kalem Entegrasyonu',
      'Ortak Drive Bilgisayara bağlama',
    ]);

    const nonDimmed = collectSubtreeRecords(
      filteredTree.rootRecords,
      filteredTree.childrenByParent,
      filteredTree.dimmedIds
    );
    expect(nonDimmed.map((r) => r.name)).toEqual([
      'InEv Backend Systems R&D',
      'Ortak Drive Kalem Entegrasyonu',
      'Ortak Drive Bilgisayara bağlama',
      'Google Organization Handling',
    ]);
  });

  it('handles relation cycles safely without dropping records', () => {
    const a = makeTask('Task A', { parent_task: ['Task B'] });
    const b = makeTask('Task B', { parent_task: ['Task A'] });
    const c = makeTask('Task C', { parent_task: ['Task C'] });
    const subConfig = { enabled: true, parentKey: 'parent_task' };

    const tree = buildBaseHierarchy([a, b, c], [a, b, c], subConfig);
    const flattened = collectSubtreeRecords(tree.rootRecords, tree.childrenByParent);
    expect(flattened.map((r) => r.name).sort()).toEqual(['Task A', 'Task B', 'Task C']);
  });

  it('computes subtask progress, prevents cycle reparenting, and picks not_started default status', () => {
    const doneTask = makeTask('Child 1', { status: 'Done' });
    const wipTask = makeTask('Child 2', { status: 'In progress' });
    const progress = computeSubItemProgress([doneTask, wipTask], taskBase);
    expect(progress).toEqual({ done: 1, total: 2, hasCompletionProp: true });

    const parentMap = new Map<string, string>([
      ['mid', 'root'],
      ['leaf', 'mid'],
    ]);
    expect(canReparentRecord('root', 'leaf', parentMap)).toBe(false);
    expect(canReparentRecord('root', 'mid', parentMap)).toBe(false);
    expect(canReparentRecord('leaf', 'root', parentMap)).toBe(true);
    expect(canReparentRecord('other', 'leaf', parentMap)).toBe(true);

    expect(
      pickDefaultStatusValue({
        key: 'status',
        label: 'Status',
        type: 'status',
        options: [
          { value: 'Done', color: 'sage', group: 'finished' },
          { value: 'Not started', color: 'slate', group: 'not_started' },
          { value: 'In progress', color: 'blue', group: 'in_progress' },
        ],
      })
    ).toBe('Not started');
  });

  it('keeps subtasks separate when two pages share the same name or title', () => {
    const p1: NoteSummary = {
      ...makeTask('Overview'),
      id: 'Tasks/GroupA/Overview.md',
      path: 'Tasks/GroupA/Overview.md',
      folder: 'Tasks/GroupA',
    };
    const p2: NoteSummary = {
      ...makeTask('Overview'),
      id: 'Tasks/GroupB/Overview.md',
      path: 'Tasks/GroupB/Overview.md',
      folder: 'Tasks/GroupB',
    };
    const all = [p1, p2];
    const ref1 = getNoteRelationRef(p1, all);
    const ref2 = getNoteRelationRef(p2, all);
    expect(ref1).toBe(p1.id);
    expect(ref2).toBe(p2.id);

    const c1 = makeTask('Child A', { parent_task: [ref1] });
    const c2 = makeTask('Child B', { parent_task: [ref2] });
    const tree = buildBaseHierarchy([p1, p2, c1, c2], [p1, p2, c1, c2], {
      enabled: true,
      parentKey: 'parent_task',
      childrenKey: 'sub_task',
    });

    expect((tree.childrenByParent.get(p1.id) || []).map((n) => n.name)).toEqual(['Child A']);
    expect((tree.childrenByParent.get(p2.id) || []).map((n) => n.name)).toEqual(['Child B']);
  });
});

describe('Base Two-Way Relations & Real Rollup Engine', () => {
  const makeNote = (
    folder: string,
    name: string,
    frontmatter: NoteSummary['frontmatter'] = {}
  ): NoteSummary => ({
    id: `${folder}/${name}.md`,
    path: `${folder}/${name}.md`,
    folder,
    name,
    title: name,
    frontmatter: { title: name, ...frontmatter },
    tags: [],
    outgoingLinks: [],
    headings: [],
    excerpt: '',
    wordCount: 0,
    updatedAt: 1,
    createdAt: 1,
  });

  const projectsBase: BaseConfig = {
    id: 'Projects.base',
    filePath: 'Projects.base',
    sourceFolder: 'Projects',
    name: 'Projects',
    icon: '🎮',
    properties: [
      {
        key: 'tasks',
        label: 'Tasks',
        type: 'relation',
        relationTarget: 'Tasks.base',
        multiRelation: true,
        pairedRelationKey: 'project',
      },
      {
        key: 'progress',
        label: 'Progress',
        type: 'rollup',
        rollupRelationKey: 'tasks',
        rollupTargetProperty: 'status',
        rollupCalculation: 'percent_checked',
      },
      {
        key: 'total_hours',
        label: 'Total Hours',
        type: 'rollup',
        rollupRelationKey: 'tasks',
        rollupTargetProperty: 'hours',
        rollupCalculation: 'sum',
      },
    ],
    views: [],
  };

  const tasksBase: BaseConfig = {
    id: 'Tasks.base',
    filePath: 'Tasks.base',
    sourceFolder: 'Tasks',
    name: 'Tasks',
    icon: '🧠',
    properties: [
      {
        key: 'project',
        label: 'Project',
        type: 'relation',
        relationTarget: 'Projects.base',
        multiRelation: false,
        pairedRelationKey: 'tasks',
      },
      {
        key: 'parent_task',
        label: 'Parent task',
        type: 'relation',
        relationTarget: 'Tasks.base',
        multiRelation: true,
      },
      {
        key: 'sub_task',
        label: 'Sub-task',
        type: 'relation',
        relationTarget: 'Tasks.base',
        multiRelation: true,
      },
      {
        key: 'status',
        label: 'Status',
        type: 'status',
        options: [
          { value: 'Not started', color: 'slate', group: 'not_started' },
          { value: 'In progress', color: 'blue', group: 'in_progress' },
          { value: 'Done', color: 'sage', group: 'finished' },
        ],
      },
      {
        key: 'hours',
        label: 'Hours',
        type: 'number',
        numberFormat: 'plain',
      },
    ],
    views: [],
  };

  it('computes reciprocal two-way relation patches across Bases and for self-relations', () => {
    const kardiya = makeNote('Projects', 'Kardiya', { tasks: ['Task 1'] });
    const voidle = makeNote('Projects', 'Voidle', {});
    const epic = makeNote('Tasks', 'Epic', {});
    const task1 = makeNote('Tasks', 'Task 1', { project: 'Kardiya' });
    const allBases = [projectsBase, tasksBase];
    const allNotes = [kardiya, voidle, epic, task1];

    // Switch Task 1 from Kardiya -> Voidle AND attach parent_task -> Epic
    const patches = computeTwoWayRelationSyncPatches(
      task1,
      { project: 'Kardiya' },
      { project: 'Voidle', parent_task: ['Epic'] },
      allBases,
      allNotes
    );

    const byId = new Map(patches.map((p) => [p.noteId, p.patch]));
    expect(byId.get(kardiya.id)).toEqual({ tasks: null });
    expect(byId.get(voidle.id)).toEqual({ tasks: ['Tasks/Task 1.md'] });
    expect(byId.get(epic.id)).toEqual({ sub_task: ['Tasks/Task 1.md'] });

    // Confirm auto-pairing for parent_task <-> sub_task
    const paired = findPairedRelation(tasksBase, tasksBase.properties[1], allBases);
    expect(paired?.pairedProp.key).toBe('sub_task');
  });

  it('evaluates Rollups over linked records (percent_checked, sum, show_unique, count_all)', () => {
    const t1 = makeNote('Tasks', 'T1', { status: 'Done', hours: 4 });
    const t2 = makeNote('Tasks', 'T2', { status: 'In progress', hours: 6 });
    const t3 = makeNote('Tasks', 'T3', { status: 'Done', hours: 2 });
    const proj = makeNote('Projects', 'Kardiya', { tasks: ['T1', 'T2', 'T3'] });
    const allBases = [projectsBase, tasksBase];
    const allNotes = [proj, t1, t2, t3];

    const pct = evaluateRollup(proj, projectsBase.properties[1], projectsBase, allBases, allNotes);
    expect(pct.kind).toBe('percent');
    expect(pct.numeric).toBe(67);
    expect(pct.display).toBe('%67');

    const totalHours = evaluateRollup(
      proj,
      projectsBase.properties[2],
      projectsBase,
      allBases,
      allNotes
    );
    expect(totalHours.kind).toBe('scalar');
    expect(totalHours.numeric).toBe(12);

    const uniqueStatuses = evaluateRollup(
      proj,
      {
        key: 'st_rollup',
        label: 'Statuses',
        type: 'rollup',
        rollupRelationKey: 'tasks',
        rollupTargetProperty: 'status',
        rollupCalculation: 'show_unique',
      },
      projectsBase,
      allBases,
      allNotes
    );
    expect(uniqueStatuses.kind).toBe('values');
    expect(uniqueStatuses.values).toEqual(['Done', 'In progress']);
  });

  it('renames folders and propagates sourceFolder and relationTarget updates across .base files', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-folder-rename-'));
    try {
      const base = await createDatabase(
        tmpDir,
        {
          name: 'Tasks',
          properties: [
            {
              key: 'parent_task',
              label: 'Parent task',
              type: 'relation',
              relationTarget: 'Tasks',
              multiRelation: true,
            },
          ],
        },
        'en'
      );
      await createNote(tmpDir, {
        folder: 'Tasks',
        title: 'Alpha',
        content: 'Inside renamed folder.',
      });

      const res = await renameFolder(tmpDir, 'Tasks', 'Sprint Tasks');
      expect(res).toEqual({ oldPath: 'Tasks', newPath: 'Sprint Tasks' });

      const index = await scanVault(tmpDir, 'en');
      expect(index.notes.some((n) => n.id === 'Sprint Tasks/Alpha.md')).toBe(true);
      const updatedBase = index.bases.find((b) => b.id === base.id);
      expect(updatedBase?.sourceFolder).toBe('Sprint Tasks');
      expect(updatedBase?.properties[0]?.relationTarget).toBe('Sprint Tasks');

      // Case-only rename works cleanly on case-insensitive macOS/Windows filesystems
      const caseRes = await renameFolder(tmpDir, 'Sprint Tasks', 'sprint tasks');
      expect(caseRes).toEqual({ oldPath: 'Sprint Tasks', newPath: 'sprint tasks' });
    } finally {
      clearVaultCache(tmpDir);
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Inline Page Links Everywhere (@ and [[]] in Title, Properties, Tags)', () => {
  it('parses wikilinks and @mentions into segments and strips cleanly to plain text', () => {
    const raw =
      'Launch [[Voidle]] with @[Uluc](member:uluc) on @[2026-12-14](date:2026-12-14) in [[Tasks.base|Tasks]]';
    expect(hasInlineLinks(raw)).toBe(true);
    expect(hasInlineLinks('Just a normal title')).toBe(false);

    const segments = parseInlineLinkSegments(raw);
    expect(segments.filter((s) => s.type !== 'text')).toEqual([
      {
        type: 'wikilink',
        raw: '[[Voidle]]',
        target: 'Voidle',
        heading: '',
        label: 'Voidle',
      },
      {
        type: 'mention',
        raw: '@[Uluc](member:uluc)',
        kind: 'member',
        id: 'uluc',
        label: 'Uluc',
      },
      {
        type: 'mention',
        raw: '@[2026-12-14](date:2026-12-14)',
        kind: 'date',
        id: '2026-12-14',
        label: '2026-12-14',
      },
      {
        type: 'wikilink',
        raw: '[[Tasks.base|Tasks]]',
        target: 'Tasks.base',
        heading: '',
        label: 'Tasks',
      },
    ]);

    expect(stripInlineLinksToPlainText(raw)).toBe(
      'Launch Voidle with @Uluc on @2026-12-14 in Tasks'
    );
  });

  it('extracts wikilinks from frontmatter title, text properties, and tags while preserving linked tag casing', () => {
    const fm = {
      title: '[[Project Alpha]] Sprint Plan',
      notes: 'Coordinate with [[Backend Spec]] and [[Tasks.base|Tasks]]',
      tags: ['Frontend', '[[Design System]]', '@[Uluc](member:uluc)'],
      icon: '[[ShouldIgnoreIcon]]',
    };
    const links = extractWikilinks('Body references [[Body Page]].', fm);
    expect(links).toEqual(
      expect.arrayContaining([
        'Body Page',
        'Project Alpha',
        'Backend Spec',
        'Tasks.base',
        'Design System',
      ])
    );
    expect(links).not.toContain('ShouldIgnoreIcon');

    expect(normalizeTagToken('#Frontend')).toBe('Frontend');
    expect(normalizeTagToken('[[Design System]]')).toBe('[[Design System]]');
    expect(extractTags('', fm)).toEqual([
      'Frontend',
      '[[Design System]]',
      '@[Uluc](member:uluc)',
    ]);
    expect(
      extractTags('Body with #PascalCase and #pascalcase and #CamelCase', {
        tags: ['MyTag', 'mytag'],
      })
    ).toEqual(['MyTag', 'PascalCase', 'CamelCase']);
  });

  it('detects [[ and @ inline triggers and includes Vault pages in @ mention choices', () => {
    expect(detectInlineLinkTrigger('Work on [[Voi', 13)).toEqual({
      type: 'wikilink',
      query: 'Voi',
      replaceStart: 8,
      replaceEnd: 13,
    });
    expect(detectInlineLinkTrigger('Work on [[Voi]]', 13)).toEqual({
      type: 'wikilink',
      query: 'Voi',
      replaceStart: 8,
      replaceEnd: 15,
    });
    expect(detectInlineLinkTrigger('See @Task Tracker', 17)).toEqual({
      type: 'mention',
      query: 'Task Tracker',
      replaceStart: 4,
      replaceEnd: 17,
    });
    // Space right after @ cancels the mention trigger
    expect(detectInlineLinkTrigger('See @ ', 6)).toBeNull();

    const sampleNotes: NoteSummary[] = [
      {
        ...makeNote({}),
        id: 'Roadmap.md',
        path: 'Roadmap.md',
        name: 'Roadmap',
        title: '[[Voidle]] Roadmap',
      },
    ];
    const choices = getMentionChoices([], [], 'road', 'en', sampleNotes);
    const pageChoice = choices.find((c) => c.kind === 'page');
    expect(pageChoice).toBeDefined();
    expect(pageChoice?.id).toBe('Roadmap');
    expect(pageChoice?.label).toBe('Voidle Roadmap');
    expect(formatInlineLinkToken({ source: 'mention', item: pageChoice! })).toBe(
      '[[Roadmap]]'
    );
  });

  it('sanitizes filenames cleanly for linked titles, indexes frontmatter backlinks, and propagates renames into title/property/tag links', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-inline-links-'));
    try {
      const target = await createNote(tmpDir, {
        title: 'Old Project',
        content: 'Core project doc.',
      });
      const host = await createNote(tmpDir, {
        title: '[[Old Project]] Launch Plan',
        frontmatter: {
          summary: 'Depends on [[Old Project]] milestones',
          tags: ['release', '[[Old Project]]'],
        },
        content: 'Body without direct link.',
      });

      // Filename on disk is sanitized without brackets, while frontmatter.title keeps raw link markup
      expect(host.id).toBe('Old Project Launch Plan.md');
      expect(host.title).toBe('[[Old Project]] Launch Plan');

      // Backlinks include the host note via its title/property/tag links
      const scannedBefore = await scanVault(tmpDir, 'en');
      expect(scannedBefore.backlinks[target.id]?.some((b) => b.sourceId === host.id)).toBe(
        true
      );

      // Renaming Old Project propagates into host's title, summary property, and tags
      const renamedTarget = await renameNote(tmpDir, target.id, 'New Project');
      expect(renamedTarget?.title).toBe('New Project');

      const reloadedHost = await readNote(tmpDir, host.id);
      expect(reloadedHost?.title).toBe('[[New Project]] Launch Plan');
      expect(reloadedHost?.frontmatter.summary).toBe(
        'Depends on [[New Project]] milestones'
      );
      expect(reloadedHost?.frontmatter.tags).toEqual(['release', '[[New Project]]']);
    } finally {
      clearVaultCache(tmpDir);
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Base & Property Option Rename Propagation', () => {
  it('renames options cleanly, merges duplicates, and updates Base view filters & collapsedGroups', () => {
    const opts = [
      { value: 'Not started', color: 'slate', group: 'not_started' as const },
      { value: 'In progress', color: 'blue', group: 'in_progress' as const },
      { value: 'Done', color: 'sage', group: 'finished' as const },
    ];

    const res = renameOptionInList(opts, 'In progress', 'Devam Ediyor');
    expect(res.renamed).toBe(true);
    expect(res.newValue).toBe('Devam Ediyor');
    expect(res.nextOptions.map((o) => o.value)).toEqual([
      'Not started',
      'Devam Ediyor',
      'Done',
    ]);
    expect(res.nextOptions[1].color).toBe('blue');
    expect(res.nextOptions[1].group).toBe('in_progress');

    // Renaming into an existing option merges cleanly without duplicate entries
    const merged = renameOptionInList(opts, 'In progress', 'Done');
    expect(merged.renamed).toBe(true);
    expect(merged.nextOptions.map((o) => o.value)).toEqual(['Not started', 'Done']);

    const base: BaseConfig = {
      id: 'Tasks.base',
      name: 'Tasks',
      icon: 'database',
      sourceFolder: 'Tasks',
      properties: [{ key: 'status', label: 'Status', type: 'status', options: opts }],
      views: [
        {
          id: 'v1',
          name: 'Board',
          type: 'board',
          groupBy: 'status',
          filters: [{ id: 'f1', property: 'status', operator: 'equals', value: 'In progress' }],
          sorts: [],
          hiddenProperties: [],
          calculations: {},
        },
      ],
    };

    const nextBase = renameOptionInBaseConfig(
      base,
      'status',
      res.nextOptions,
      'In progress',
      'Devam Ediyor'
    );
    expect(nextBase.properties[0].options?.map((o) => o.value)).toEqual([
      'Not started',
      'Devam Ediyor',
      'Done',
    ]);
    expect(nextBase.views[0].filters[0].value).toBe('Devam Ediyor');
  });

  it('computes frontmatter rename patches for single-select and multi-select notes without duplicates', () => {
    const notes: NoteSummary[] = [
      { ...makeNote({ status: 'In progress', labels: ['Bug', 'Urgent'] }), id: 'a.md' },
      { ...makeNote({ status: 'Done', labels: ['Bug', 'Critical'] }), id: 'b.md' },
      { ...makeNote({ status: 'In progress', labels: ['Feature'] }), id: 'c.md' },
    ];

    const statusPatches = computeOptionRenameNotePatches(
      notes,
      'status',
      'status',
      'In progress',
      'Devam Ediyor'
    );
    expect(statusPatches).toEqual([
      { noteId: 'a.md', patch: { status: 'Devam Ediyor' } },
      { noteId: 'c.md', patch: { status: 'Devam Ediyor' } },
    ]);

    // Multi-select rename into an already-present value deduplicates cleanly
    const multiPatches = computeOptionRenameNotePatches(
      notes,
      'labels',
      'multi_select',
      'Bug',
      'Critical'
    );
    expect(multiPatches).toEqual([
      { noteId: 'a.md', patch: { labels: ['Critical', 'Urgent'] } },
      { noteId: 'b.md', patch: { labels: ['Critical'] } },
    ]);

    // Tags rename updates frontmatter.tags case-insensitively and strips leading #
    const tagNotes = [
      { ...makeNote({ tags: ['work', 'Urgent'] }), id: 't1.md' },
      { ...makeNote({ tags: ['#Work'] }), id: 't2.md' },
    ];
    const tagPatches = computeOptionRenameNotePatches(
      tagNotes,
      'etiketler',
      'tags',
      'work',
      '#focus'
    );
    expect(tagPatches).toEqual([
      { noteId: 't1.md', patch: { tags: ['focus', 'Urgent'] } },
      { noteId: 't2.md', patch: { tags: ['focus'] } },
    ]);
  });

  it('converts select and multi_select properties to tags (and back) while preserving colors and note values', () => {
    const selectProp = {
      key: 'category',
      label: 'Category',
      type: 'select' as const,
      options: [
        { value: 'Work', color: 'blue' },
        { value: '#Personal', color: 'sage' },
      ],
    };
    const notes = [
      { ...makeNote({ category: 'Work', tags: ['urgent'] }), id: 'n1.md' },
      { ...makeNote({ category: 'Personal' }), id: 'n2.md' },
      { ...makeNote({}), id: 'n3.md' },
    ];

    const fromSelect = computePropertyTypeConversion(selectProp, 'tags', notes);
    expect(fromSelect.nextProp.type).toBe('tags');
    expect(fromSelect.nextProp.options).toEqual([
      { value: 'Work', color: 'blue' },
      { value: 'Personal', color: 'sage' },
    ]);
    expect(fromSelect.notePatches).toEqual([
      { noteId: 'n1.md', patch: { tags: ['urgent', 'Work'], category: null } },
      { noteId: 'n2.md', patch: { tags: ['Personal'], category: null } },
    ]);

    const multiProp = {
      key: 'labels',
      label: 'Labels',
      type: 'multi_select' as const,
      options: [{ value: 'Bug', color: 'crimson' }],
    };
    const multiNotes = [
      { ...makeNote({ labels: ['Bug', '#Feature'], tags: ['bug'] }), id: 'm1.md' },
    ];
    const fromMulti = computePropertyTypeConversion(multiProp, 'tags', multiNotes);
    expect(fromMulti.nextProp.type).toBe('tags');
    expect(fromMulti.notePatches).toEqual([
      { noteId: 'm1.md', patch: { tags: ['bug', 'Feature'], labels: null } },
    ]);

    // Converting tags -> select takes first tag and populates options
    const tagsProp = {
      key: 'etiketler',
      label: 'Etiketler',
      type: 'tags' as const,
      options: [{ value: 'focus', color: 'plum' }],
    };
    const tagNotes = [
      { ...makeNote({ tags: ['focus', 'deep'] }), id: 'x1.md', tags: ['focus', 'deep'] },
    ];
    const toSelect = computePropertyTypeConversion(tagsProp, 'select', tagNotes);
    expect(toSelect.nextProp.type).toBe('select');
    expect(toSelect.nextProp.options?.map((o) => o.value)).toEqual(['focus', 'deep']);
    expect(toSelect.notePatches).toEqual([
      { noteId: 'x1.md', patch: { etiketler: 'focus' } },
    ]);
  });

  it('persists cover, coverPosition, and coverHeight cleanly through .base YAML files', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-base-cover-'));
    try {
      const created = await createDatabase(tmpDir, { name: 'Roadmap' }, 'en');
      const updated = await updateDatabaseConfig(tmpDir, {
        ...created,
        cover: '_assets/roadmap-hero.jpg',
        coverPosition: 35,
        coverHeight: 220,
      });
      expect(updated.cover).toBe('_assets/roadmap-hero.jpg');
      expect(updated.coverPosition).toBe(35);
      expect(updated.coverHeight).toBe(220);

      clearVaultCache(tmpDir);
      const scanned = await scanVault(tmpDir, 'en');
      const reloaded = scanned.bases.find((b) => b.id === created.id);
      expect(reloaded?.cover).toBe('_assets/roadmap-hero.jpg');
      expect(reloaded?.coverPosition).toBe(35);
      expect(reloaded?.coverHeight).toBe(220);

      // Removing cover clears all cover fields cleanly
      const cleared = { ...reloaded! };
      delete cleared.cover;
      delete cleared.coverPosition;
      delete cleared.coverHeight;
      await updateDatabaseConfig(tmpDir, cleared);

      clearVaultCache(tmpDir);
      const rescanned = await scanVault(tmpDir, 'en');
      const afterClear = rescanned.bases.find((b) => b.id === created.id);
      expect(afterClear?.cover).toBeUndefined();
      expect(afterClear?.coverPosition).toBeUndefined();
      expect(afterClear?.coverHeight).toBeUndefined();
    } finally {
      clearVaultCache(tmpDir);
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('inserts a safe paragraph above a leading inlineBase atom when focusing body from Page Title', () => {
    const schema = new Schema({
      nodes: {
        doc: { content: 'block+' },
        paragraph: { content: 'inline*', group: 'block' },
        inlineBase: {
          group: 'block',
          atom: true,
          selectable: false,
          attrs: { source: { default: '' } },
        },
        text: { group: 'inline' },
      },
    });

    const doc = schema.nodes.doc.create(null, [
      schema.nodes.inlineBase.create({ source: 'Projects' }),
    ]);
    const state = EditorState.create({ schema, doc });
    const tr = createFocusBodyStartTransaction(state);
    expect(tr).not.toBeNull();
    const nextState = state.apply(tr!);

    expect(nextState.doc.childCount).toBe(2);
    expect(nextState.doc.child(0).type.name).toBe('paragraph');
    expect(nextState.doc.child(1).type.name).toBe('inlineBase');
    expect(nextState.doc.child(1).attrs.source).toBe('Projects');
    expect(nextState.selection.empty).toBe(true);
    expect(nextState.selection.from).toBe(1);

    // Typing after focusing inserts into the new paragraph without deleting the Gallery
    const typedState = nextState.apply(nextState.tr.insertText('Merhaba'));
    expect(typedState.doc.childCount).toBe(2);
    expect(typedState.doc.child(0).textContent).toBe('Merhaba');
    expect(typedState.doc.child(1).type.name).toBe('inlineBase');
  });

  it('unifies Member pages and @mentions to the same page and deduplicates them in @ mention choices', () => {
    const memberNotes: NoteSummary[] = [
      {
        ...makeNote({}),
        id: 'Members/Uluckaymak.md',
        path: 'Members/Uluckaymak.md',
        folder: 'Members',
        name: 'Uluckaymak',
        title: 'Uluckaymak',
      },
      {
        ...makeNote({}),
        id: 'Notes/Roadmap.md',
        path: 'Notes/Roadmap.md',
        folder: 'Notes',
        name: 'Roadmap',
        title: 'Roadmap',
      },
    ];
    const members = [
      {
        id: 'm1',
        handle: 'uluckaymak10',
        name: 'Uluckaymak',
        permission: 'owner' as const,
        color: 'terracotta',
        status: 'active' as const,
        joinedAt: Date.now(),
      },
    ];

    // Even before noteId is saved, resolveMemberNote & findMemberForNote resolve bidirectionally
    const resolved = resolveMemberNote(memberNotes, members[0]);
    expect(resolved?.id).toBe('Members/Uluckaymak.md');
    expect(findMemberForNote(members, memberNotes, memberNotes[0])?.id).toBe('m1');
    expect(findMemberForNote(members, memberNotes, undefined, 'Uluckaymak')?.id).toBe('m1');

    // @ mention popup shows Uluckaymak ONCE as a member (not duplicated as a generic page)
    const choices = getMentionChoices(members, [], 'uluc', 'en', memberNotes);
    expect(choices.filter((c) => c.label.toLowerCase().includes('uluc'))).toEqual([
      expect.objectContaining({ kind: 'member', id: 'uluckaymak10', label: 'Uluckaymak' }),
    ]);
  });

  it('classifies link hrefs into semantic icon kinds (web, page, toc, base, mail, file) and annotates HTML', () => {
    expect(classifyHrefKind('https://kalemlique.app/docs')).toBe('web');
    expect(classifyHrefKind('http://example.com')).toBe('web');
    expect(classifyHrefKind('www.github.com/inev')).toBe('web');
    expect(classifyHrefKind('github.com/inev')).toBe('web');

    expect(classifyHrefKind('#table-of-contents')).toBe('toc');
    expect(classifyHrefKind('#Bölüm 1')).toBe('toc');
    expect(classifyHrefKind('Roadmap.md#Milestones')).toBe('toc');
    expect(classifyHrefKind('./Specs/Core#Architecture')).toBe('toc');

    expect(classifyHrefKind('Roadmap.md')).toBe('page');
    expect(classifyHrefKind('./Projects/Kardiya.md')).toBe('page');
    expect(classifyHrefKind('note:Projects/Kardiya.md')).toBe('page');

    expect(classifyHrefKind('Tasks.base')).toBe('base');
    expect(classifyHrefKind('base:Tasks')).toBe('base');

    expect(classifyHrefKind('mailto:team@kalemlique.app')).toBe('mail');
    expect(classifyHrefKind('_assets/spec.pdf')).toBe('file');
    expect(classifyHrefKind('file:///tmp/demo.png')).toBe('file');

    expect(normalizeLinkInputHref('#kurulum')).toBe('#kurulum');
    expect(normalizeLinkInputHref('Roadmap.md')).toBe('Roadmap.md');
    expect(normalizeLinkInputHref('example.com/guide')).toBe('https://example.com/guide');

    expect(slugifyHeading('Bölüm 1: Başlangıç!')).toBe('bölüm-1-başlangıç');
    expect(parseWikilinkInner('#Table of Contents')).toEqual({
      target: '',
      heading: 'Table of Contents',
      label: 'Table of Contents',
    });
    expect(parseWikilinkInner('#Kurulum|Başlangıç')).toEqual({
      target: '',
      heading: 'Kurulum',
      label: 'Başlangıç',
    });

    const html = markdownToHtml(
      [
        '[Website](https://example.com)',
        '[Roadmap](Roadmap.md)',
        '[İçindekiler](#table-of-contents)',
        '[[#Kurulum]]',
        '[[Roadmap#Milestones]]',
      ].join(' · ')
    );
    expect(html).toContain('href="https://example.com" data-link-type="web"');
    expect(html).toContain('href="Roadmap.md" data-link-type="page"');
    expect(html).toContain('href="#table-of-contents" data-link-type="toc"');
    expect(html).toContain('data-type="wikilink" data-target="" data-heading="Kurulum"');
    expect(html).toContain('data-type="wikilink" data-target="Roadmap" data-heading="Milestones"');
  });

  it('encodes multi-size Windows ICO headers cleanly and resolves packaged macOS .app bundles safely', () => {
    const png16 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    const png256 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 5, 6, 7, 8, 9, 10]);
    const ico = buildIcoBuffer([
      { size: 16, png: png16 },
      { size: 256, png: png256 },
    ]);
    const view = new DataView(ico.buffer, ico.byteOffset, ico.byteLength);

    // ICONDIR header: reserved=0, type=1 (.ico), count=2
    expect(view.getUint16(0, true)).toBe(0);
    expect(view.getUint16(2, true)).toBe(1);
    expect(view.getUint16(4, true)).toBe(2);

    // Entry 0 (16x16)
    expect(ico[6]).toBe(16);
    expect(ico[7]).toBe(16);
    expect(view.getUint32(6 + 8, true)).toBe(png16.byteLength);
    expect(view.getUint32(6 + 12, true)).toBe(6 + 32);

    // Entry 1 (256x256 encoded as 0 per Microsoft ICO spec)
    expect(ico[22]).toBe(0);
    expect(ico[23]).toBe(0);
    expect(view.getUint32(22 + 8, true)).toBe(png256.byteLength);
    expect(view.getUint32(22 + 12, true)).toBe(6 + 32 + png16.byteLength);

    // Payload bytes preserved intact
    expect(Array.from(ico.slice(38, 38 + png16.byteLength))).toEqual(Array.from(png16));
    expect(
      Array.from(ico.slice(38 + png16.byteLength, 38 + png16.byteLength + png256.byteLength))
    ).toEqual(Array.from(png256));

    // macOS bundle path detection skips Electron.app dev binaries
    expect(
      resolveMacAppBundlePath('/Applications/Kalemlique.app/Contents/MacOS/Kalemlique')
    ).toBe('/Applications/Kalemlique.app');
    expect(
      resolveMacAppBundlePath('/Users/dev/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron')
    ).toBeNull();
    expect(resolveMacAppBundlePath('C:\\Program Files\\Kalemlique\\Kalemlique.exe')).toBeNull();
  });

  it('derives new Base record frontmatter & title matching active view filters', () => {
    const properties: BasePropertyDef[] = [
      {
        key: 'status',
        label: 'Status',
        type: 'status',
        options: [
          { value: 'Not started', color: 'slate', group: 'not_started' },
          { value: 'In progress', color: 'blue', group: 'in_progress' },
          { value: 'Finished', color: 'sage', group: 'finished' },
        ],
      },
      {
        key: 'priority',
        label: 'Priority',
        type: 'priority',
        options: [
          { value: 'Low', color: 'slate' },
          { value: 'High', color: 'crimson' },
        ],
      },
      {
        key: 'done',
        label: 'Done',
        type: 'checkbox',
      },
      {
        key: 'labels',
        label: 'Labels',
        type: 'multi_select',
        options: [
          { value: 'Frontend', color: 'blue' },
          { value: 'Urgent', color: 'crimson' },
        ],
      },
      {
        key: 'tags',
        label: 'Tags',
        type: 'tags',
      },
      {
        key: 'project',
        label: 'Project',
        type: 'relation',
        relationTarget: 'Projects.base',
      },
      {
        key: 'points',
        label: 'Points',
        type: 'number',
      },
      {
        key: 'dueDate',
        label: 'Due Date',
        type: 'date',
      },
      {
        key: 'notes',
        label: 'Notes',
        type: 'text',
      },
      {
        key: 'calc',
        label: 'Calc',
        type: 'formula',
        formulaExpr: 'points * 2',
      },
    ];

    const toMockNote = (title: string, frontmatter: Record<string, unknown>): NoteSummary => ({
      id: `Tasks/${title}.md`,
      path: `Tasks/${title}.md`,
      folder: 'Tasks',
      name: title,
      title,
      frontmatter: frontmatter as NoteSummary['frontmatter'],
      tags: Array.isArray(frontmatter.tags) ? (frontmatter.tags as string[]) : [],
      outgoingLinks: [],
      headings: [],
      excerpt: '',
      wordCount: 0,
      updatedAt: Date.now(),
      createdAt: Date.now(),
    });

    // 1. Multi-property positive filters (status, priority, checkbox, multi_select, tags, relation, number range, date, text)
    const complexFilters: BaseFilterRule[] = [
      { id: 'f1', property: 'status', operator: 'equals', value: 'in progress' },
      { id: 'f2', property: 'priority', operator: 'equals', value: 'High' },
      { id: 'f3', property: 'done', operator: 'equals', value: 'true' },
      { id: 'f4', property: 'labels', operator: 'contains', value: 'frontend' },
      { id: 'f5', property: 'labels', operator: 'contains', value: 'urgent' },
      { id: 'f6', property: 'tags', operator: 'contains', value: '#sprint-4' },
      { id: 'f7', property: 'project', operator: 'equals', value: 'Kalemlique' },
      { id: 'f8', property: 'points', operator: 'gt', value: '5' },
      { id: 'f9', property: 'points', operator: 'lt', value: '10' },
      { id: 'f10', property: 'dueDate', operator: 'equals', value: '2026-12-20' },
      { id: 'f11', property: 'notes', operator: 'contains', value: 'backend' },
      { id: 'f12', property: 'calc', operator: 'equals', value: '99' }, // read-only formula ignored
    ];

    const res1 = buildNewRecordFromFilters(properties, complexFilters);
    expect(res1.title).toBe('New Page');
    expect(res1.frontmatter.status).toBe('In progress'); // canonical option casing
    expect(res1.frontmatter.priority).toBe('High');
    expect(res1.frontmatter.done).toBe(true);
    expect(res1.frontmatter.labels).toEqual(['Frontend', 'Urgent']);
    expect(res1.frontmatter.tags).toEqual(['sprint-4']);
    expect(res1.frontmatter.project).toBe('Kalemlique');
    expect(res1.frontmatter.points).toBe(6);
    expect(res1.frontmatter.dueDate).toBe('2026-12-20');
    expect(res1.frontmatter.notes).toBe('backend');
    expect(res1.frontmatter.calc).toBeUndefined();

    // Verify the generated record actually passes all non-formula filters!
    const created1 = toMockNote(res1.title, res1.frontmatter);
    const nonFormulaFilters = complexFilters.filter((f) => f.property !== 'calc');
    expect(
      applyBaseFiltersAndSorts([created1], properties, nonFormulaFilters, [], '')
    ).toHaveLength(1);

    // 2. Negative filter overriding default status + is_empty clearing default checkbox
    const negFilters: BaseFilterRule[] = [
      { id: 'n1', property: 'status', operator: 'not_equals', value: 'Not started' },
      { id: 'n2', property: 'done', operator: 'is_empty', value: '' },
      { id: 'n3', property: 'title', operator: 'contains', value: 'Sprint' },
    ];
    const res2 = buildNewRecordFromFilters(properties, negFilters);
    expect(res2.title).toBe('Sprint');
    expect(res2.frontmatter.status).toBe('In progress');
    expect(res2.frontmatter.done).toBeUndefined();
    const created2 = toMockNote(res2.title, res2.frontmatter);
    expect(
      applyBaseFiltersAndSorts([created2], properties, negFilters, [], '')
    ).toHaveLength(1);

    // 3. Overrides merge array values with filter values and take precedence for scalars
    const res3 = buildNewRecordFromFilters(
      properties,
      [
        { id: 'm1', property: 'labels', operator: 'contains', value: 'Urgent' },
        { id: 'm2', property: 'status', operator: 'equals', value: 'In progress' },
      ],
      { labels: ['Frontend'], status: 'Finished' }
    );
    expect(res3.frontmatter.labels).toEqual(['Urgent', 'Frontend']);
    expect(res3.frontmatter.status).toBe('Finished');
  });

  it('moves .base files, .canvas files, and folders across directories while preserving sourceFolder and relation targets', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-move-test-'));
    try {
      const tasksBase = await createDatabase(
        tmp,
        {
          name: 'Tasks',
          properties: [
            {
              key: 'project',
              label: 'Project',
              type: 'relation',
              relationTarget: 'Projects.base',
            },
          ],
        },
        'en'
      );
      const projectsBase = await createDatabase(tmp, { name: 'Projects' }, 'en');
      await createNote(tmp, { folder: 'Projects', title: 'Alpha' }, 'en');
      const boardCanvas = await createCanvas(tmp, { name: 'Architecture' }, 'en');

      // 1. Move Projects.base into a new folder "Work/Databases"
      const movedProjects = await moveDatabase(tmp, projectsBase.id, 'Work/Databases', 'en');
      expect(movedProjects).not.toBeNull();
      expect(movedProjects!.id).toBe('Work/Databases/Projects.base');
      // Companion sourceFolder stays intact so existing records in Projects/ stay linked
      expect(movedProjects!.sourceFolder).toBe('Projects');

      // Tasks.base relationTarget updated to follow moved Projects.base
      const scanned1 = await scanVault(tmp, 'en');
      const reloadedTasks = scanned1.bases.find((b) => b.id === tasksBase.id);
      expect(reloadedTasks?.properties.find((p) => p.key === 'project')?.relationTarget).toBe(
        'Work/Databases/Projects.base'
      );

      // 2. Move Architecture.canvas into "Work"
      const movedCanvas = await moveCanvas(tmp, boardCanvas.id, 'Work');
      expect(movedCanvas).not.toBeNull();
      expect(movedCanvas!.id).toBe('Work/Architecture.canvas');
      expect(movedCanvas!.folder).toBe('Work');

      // 3. Move companion folder "Projects" into "Work" -> updates Projects.base sourceFolder automatically
      expect(await moveFolder(tmp, 'Work', 'Work/Databases')).toBeNull(); // self/descendant guard
      const movedFolderRes = await moveFolder(tmp, 'Projects', 'Work');
      expect(movedFolderRes).toEqual({ oldPath: 'Projects', newPath: 'Work/Projects' });

      const scanned2 = await scanVault(tmp, 'en');
      const reloadedProjects = scanned2.bases.find((b) => b.id === 'Work/Databases/Projects.base');
      expect(reloadedProjects?.sourceFolder).toBe('Work/Projects');
      expect(scanned2.notes.some((n) => n.id === 'Work/Projects/Alpha.md')).toBe(true);

      // 4. Move Projects.base back to root ""
      const movedBack = await moveDatabase(tmp, 'Work/Databases/Projects.base', '', 'en');
      expect(movedBack?.id).toBe('Projects.base');
      expect(movedBack?.sourceFolder).toBe('Work/Projects');
    } finally {
      clearVaultCache(tmp);
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('imports external files and folders recursively, rewrites local asset links, creates wrapper notes for standalone attachments, and guards against self-import', async () => {
    const vaultDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-import-vault-'));
    const extDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-import-src-'));
    try {
      // 1. Standalone files: .md, .txt, .canvas, .pdf, .png
      const mdFile = path.join(extDir, 'Guide.md');
      const txtFile = path.join(extDir, 'Meeting Notes.txt');
      const canvasFile = path.join(extDir, 'Flow.canvas');
      const pdfFile = path.join(extDir, 'Brochure.pdf');
      const pngFile = path.join(extDir, 'Logo.png');

      await fs.writeFile(mdFile, '# Welcome\n\nHello from outside.\n', 'utf8');
      await fs.writeFile(txtFile, 'Action item 1\nAction item 2\n', 'utf8');
      await fs.writeFile(canvasFile, JSON.stringify({ nodes: [], edges: [] }), 'utf8');
      await fs.writeFile(pdfFile, Buffer.from('%PDF-1.4 fake pdf'));
      await fs.writeFile(pngFile, Buffer.from([0x89, 0x50, 0x4e, 0x47]));

      // Single standalone markdown file sets firstOpenedTarget
      const singleRes = await importExternalPaths(vaultDir, [mdFile], '');
      expect(singleRes.importedNotes).toEqual(['Guide.md']);
      expect(singleRes.firstOpenedTarget).toEqual({ kind: 'note', id: 'Guide.md' });

      // Collision-safe re-import of same file -> Guide 2.md
      const dupRes = await importExternalPaths(vaultDir, [mdFile], '');
      expect(dupRes.importedNotes).toEqual(['Guide 2.md']);

      // Standalone .txt, .canvas, .pdf, .png imported into target subfolder "Inbox"
      const multiRes = await importExternalPaths(
        vaultDir,
        [txtFile, canvasFile, pdfFile, pngFile],
        'Inbox'
      );
      expect(multiRes.importedNotes).toContain('Inbox/Meeting Notes.md');
      expect(multiRes.importedCanvases).toEqual(['Inbox/Flow.canvas']);
      expect(multiRes.importedAssets.length).toBe(2);
      expect(multiRes.importedAssets).toContain('Inbox/Brochure.pdf');
      expect(multiRes.importedNotes).not.toContain('Inbox/Brochure.md');
      expect(multiRes.importedNotes).toContain('Inbox/Logo.md');

      const importedPdfBytes = await fs.readFile(path.join(vaultDir, 'Inbox/Brochure.pdf'), 'utf8');
      expect(importedPdfBytes).toBe('%PDF-1.4 fake pdf');
      const pngWrapper = await fs.readFile(path.join(vaultDir, 'Inbox/Logo.md'), 'utf8');
      expect(pngWrapper).toMatch(/^!\[Logo\]\(_assets\/.+\.png\)\n$/);

      // Single standalone PDF sets firstOpenedTarget to kind: 'file' without a .md wrapper
      const singlePdfRes = await importExternalPaths(vaultDir, [pdfFile], '');
      expect(singlePdfRes.importedNotes).toEqual([]);
      expect(singlePdfRes.importedAssets).toEqual(['Brochure.pdf']);
      expect(singlePdfRes.firstOpenedTarget).toEqual({
        kind: 'file',
        id: 'Brochure.pdf',
      });

      // 2. Recursive folder import with referenced images (Markdown + Vault embed), unreferenced PDF, empty subfolder, and .DS_Store
      const folderRoot = path.join(extDir, 'KnowledgeBase');
      await fs.mkdir(path.join(folderRoot, 'Chapters'), { recursive: true });
      await fs.mkdir(path.join(folderRoot, 'images'), { recursive: true });
      await fs.mkdir(path.join(folderRoot, 'EmptyDir'), { recursive: true });
      await fs.mkdir(path.join(folderRoot, '.git'), { recursive: true });
      await fs.writeFile(path.join(folderRoot, '.DS_Store'), 'junk');
      await fs.writeFile(path.join(folderRoot, '.git/HEAD'), 'ref: refs/heads/main');
      await fs.writeFile(path.join(folderRoot, 'images/diagram.png'), Buffer.from([1, 2, 3, 4]));
      await fs.writeFile(path.join(folderRoot, 'images/hero.jpg'), Buffer.from([5, 6, 7, 8]));
      await fs.writeFile(path.join(folderRoot, 'Chapters/Handout.pdf'), Buffer.from('%PDF-1.4'));
      await fs.writeFile(
        path.join(folderRoot, 'Chapters/Ch1.md'),
        '# Chapter 1\n\n![Arch](../images/diagram.png)\n\n![[hero.jpg]]\n',
        'utf8'
      );

      const folderRes = await importExternalPaths(vaultDir, [folderRoot], 'Archive');
      expect(folderRes.importedFolders).toEqual(['Archive/KnowledgeBase']);
      expect(folderRes.importedNotes).toContain('Archive/KnowledgeBase/Chapters/Ch1.md');
      expect(folderRes.importedNotes).toContain('Archive/KnowledgeBase/Chapters/Handout.md');
      // Referenced images must NOT generate noisy wrapper notes
      expect(folderRes.importedNotes.some((n) => n.includes('diagram'))).toBe(false);
      expect(folderRes.importedNotes.some((n) => n.includes('hero'))).toBe(false);
      // 3 assets: diagram.png, hero.jpg, Handout.pdf
      expect(folderRes.importedAssets.length).toBe(3);

      // Verify both Markdown image link and Vault ![[hero.jpg]] were rewritten to _assets/...
      const ch1Content = await fs.readFile(
        path.join(vaultDir, 'Archive/KnowledgeBase/Chapters/Ch1.md'),
        'utf8'
      );
      expect(ch1Content).toMatch(/!\[Arch\]\(_assets\/.*diagram\.png\)/);
      expect(ch1Content).toMatch(/!\[hero\]\(_assets\/.*hero\.jpg\)/);

      // Empty subfolder preserved and .DS_Store / .git skipped
      const emptyStat = await fs.stat(path.join(vaultDir, 'Archive/KnowledgeBase/EmptyDir'));
      expect(emptyStat.isDirectory()).toBe(true);
      expect(folderRes.skippedCount).toBeGreaterThanOrEqual(2);

      // 3. Vault scan sees all imported items cleanly
      const scanned = await scanVault(vaultDir, 'en');
      expect(scanned.notes.some((n) => n.id === 'Archive/KnowledgeBase/Chapters/Ch1.md')).toBe(true);
      expect(scanned.canvases.some((c) => c.id === 'Inbox/Flow.canvas')).toBe(true);

      // 4. Self-containment guard: dropping vaultDir itself into vaultDir must be safely skipped
      const selfRes = await importExternalPaths(vaultDir, [vaultDir], '');
      expect(selfRes.importedFolders).toEqual([]);
      expect(selfRes.importedNotes).toEqual([]);
      expect(selfRes.skippedCount).toBe(1);
    } finally {
      clearVaultCache(vaultDir);
      await fs.rm(vaultDir, { recursive: true, force: true });
      await fs.rm(extDir, { recursive: true, force: true });
    }
  });

  it('supports multi-option Base filters (OR for equals/contains, NOR for not_equals/not_contains), YAML persistence, option rename, and filter-aware record creation', () => {
    const props: BasePropertyDef[] = [
      {
        key: 'status',
        label: 'Status',
        type: 'status',
        options: [
          { value: 'Not started', color: 'slate', group: 'todo' },
          { value: 'In progress', color: 'amber', group: 'in_progress' },
          { value: 'Review', color: 'indigo', group: 'in_progress' },
          { value: 'Done', color: 'sage', group: 'complete' },
        ],
      },
      {
        key: 'labels',
        label: 'Labels',
        type: 'multi_select',
        options: [
          { value: 'Frontend', color: 'indigo' },
          { value: 'Backend', color: 'amber' },
          { value: 'Urgent', color: 'crimson' },
        ],
      },
      { key: 'tags', label: 'Tags', type: 'tags' },
    ];

    const makeNote = (
      id: string,
      status: string,
      labels: string[],
      tags: string[]
    ): NoteSummary => ({
      id,
      name: id.replace(/\.md$/, ''),
      path: id,
      folder: 'Tasks',
      title: id.replace(/\.md$/, ''),
      excerpt: '',
      tags,
      frontmatter: { status, labels, tags },
      links: [],
      wordCount: 5,
      updatedAt: 1000,
      createdAt: 1000,
    });

    const notes = [
      makeNote('A.md', 'Not started', ['Frontend'], ['ui']),
      makeNote('B.md', 'In progress', ['Backend'], ['api']),
      makeNote('C.md', 'Review', ['Urgent'], ['release']),
      makeNote('D.md', 'Done', ['Frontend', 'Urgent'], ['done']),
    ];

    // 1. Multi-option equals (OR): status is "Not started" OR "Review"
    const ruleEqMulti: BaseFilterRule = {
      id: 'f1',
      property: 'status',
      operator: 'equals',
      value: 'Not started',
      values: ['Not started', 'Review'],
    };
    expect(getFilterRuleValues(ruleEqMulti)).toEqual(['Not started', 'Review']);
    const eqMatches = applyBaseFiltersAndSorts(notes, props, [ruleEqMulti], [], '');
    expect(eqMatches.map((n) => n.id)).toEqual(['A.md', 'C.md']);

    // 2. Multi-option not_equals (NOR): status is neither "Not started" nor "Done"
    const ruleNeqMulti: BaseFilterRule = {
      id: 'f2',
      property: 'status',
      operator: 'not_equals',
      value: 'Not started',
      values: ['Not started', 'Done'],
    };
    const neqMatches = applyBaseFiltersAndSorts(notes, props, [ruleNeqMulti], [], '');
    expect(neqMatches.map((n) => n.id)).toEqual(['B.md', 'C.md']);

    // 3. Multi-option contains / not_contains on multi_select & tags
    const ruleMultiContains: BaseFilterRule = {
      id: 'f3',
      property: 'labels',
      operator: 'contains',
      value: 'Backend',
      values: ['Backend', 'Urgent'],
    };
    expect(
      applyBaseFiltersAndSorts(notes, props, [ruleMultiContains], [], '').map((n) => n.id)
    ).toEqual(['B.md', 'C.md', 'D.md']);

    const ruleTagsNotContains: BaseFilterRule = {
      id: 'f4',
      property: 'tags',
      operator: 'not_contains',
      value: '#api',
      values: ['#api', '#done'],
    };
    expect(
      applyBaseFiltersAndSorts(notes, props, [ruleTagsNotContains], [], '').map((n) => n.id)
    ).toEqual(['A.md', 'C.md']);

    // 4. Filter-aware record creation respects multi-option positive & negative filters
    const created1 = buildNewRecordFromFilters(props, [ruleEqMulti]);
    expect(created1.frontmatter.status).toBe('Not started');
    const created2 = buildNewRecordFromFilters(props, [ruleNeqMulti]);
    expect(created2.frontmatter.status).toBe('In progress');
    expect(matchesFilterRule(makeNote('New.md', String(created2.frontmatter.status), [], []), ruleNeqMulti, props[0])).toBe(true);

    // 5. Option rename updates rule.values cleanly + YAML round-trip preserves rule.values
    const baseCfg = normalizeBaseConfig(
      {
        name: 'Tasks',
        sourceFolder: 'Tasks',
        properties: props,
        views: [
          {
            id: 'v1',
            name: 'Active',
            type: 'table',
            filters: [ruleEqMulti],
            sorts: [],
            hiddenProperties: [],
            calculations: {},
          },
        ],
      },
      'Tasks.base',
      'Tasks',
      props
    );
    const renamed = renameOptionInBaseConfig(
      baseCfg,
      'status',
      props[0].options!.map((o) => (o.value === 'Review' ? { ...o, value: 'QA Review' } : o)),
      'Review',
      'QA Review'
    );
    expect(renamed.views[0].filters[0].values).toEqual(['Not started', 'QA Review']);

    const yaml = serializeBaseFileContent(renamed);
    const reparsed = normalizeBaseConfig(parseBaseFileContent(yaml), 'Tasks.base', 'Tasks', props);
    expect(reparsed.views[0].filters[0].values).toEqual(['Not started', 'QA Review']);
  });

  it('supports Kalem-style column reordering left of Title, AND/OR advanced filters, date comparisons, and option-order sorting with empties at bottom', () => {
    const props: BasePropertyDef[] = [
      {
        key: 'status',
        label: 'Status',
        type: 'status',
        options: [
          { value: 'Backlog', color: 'slate', group: 'not_started' },
          { value: 'Active', color: 'amber', group: 'in_progress' },
          { value: 'Complete', color: 'sage', group: 'finished' },
        ],
      },
      { key: 'due', label: 'Due', type: 'date' },
      { key: 'score', label: 'Score', type: 'number' },
      { key: 'done', label: 'Done', type: 'checkbox' },
    ];

    // 1. Dragging properties to the left of Title & dragging Title itself
    expect(resolveAllColumnOrderKeys(props)).toEqual([
      'title',
      'status',
      'due',
      'score',
      'done',
    ]);
    // Drag 'status' to the LEFT of 'title'
    const order1 = reorderTableColumnOrder(props, undefined, 'status', 'title', false);
    expect(order1).toEqual(['status', 'title', 'due', 'score', 'done']);
    // Drag 'done' to the LEFT of 'status'
    const order2 = reorderTableColumnOrder(props, order1, 'done', 'status', false);
    expect(order2).toEqual(['done', 'status', 'title', 'due', 'score']);
    // Drag 'title' to the RIGHT of 'due'
    const order3 = reorderTableColumnOrder(props, order2, 'title', 'due', true);
    expect(order3).toEqual(['done', 'status', 'due', 'title', 'score']);

    // Visible resolution skips hidden properties while keeping Title in its custom slot
    const visibleCols = resolveTableColumnOrder(props, ['due'], order3);
    expect(visibleCols.map((c) => c.key)).toEqual(['done', 'status', 'title', 'score']);

    // 2. Kalem Advanced Filter (OR combinator), unconfigured rule no-op, date >= / <=, and option-order sorting
    const mk = (
      id: string,
      status: string | undefined,
      due: string | undefined,
      score: number | undefined,
      done: boolean
    ): NoteSummary => ({
      id,
      name: id.replace(/\.md$/, ''),
      path: id,
      folder: 'Tasks',
      title: id.replace(/\.md$/, ''),
      excerpt: '',
      tags: [],
      frontmatter: {
        ...(status !== undefined ? { status } : {}),
        ...(due !== undefined ? { due } : {}),
        ...(score !== undefined ? { score } : {}),
        done,
      },
      links: [],
      wordCount: 5,
      updatedAt: 1000,
      createdAt: 1000,
    });

    const records = [
      mk('1.md', 'Complete', '2026-12-20', 30, true),
      mk('2.md', 'Backlog', '2026-12-10', 10, false),
      mk('3.md', undefined, undefined, undefined, false),
      mk('4.md', 'Active', '2026-12-15', 20, false),
    ];

    // Unconfigured pill (equals "") does NOT hide records
    expect(
      applyBaseFiltersAndSorts(
        records,
        props,
        [{ id: 'empty-pill', property: 'status', operator: 'equals', value: '' }],
        [],
        ''
      )
    ).toHaveLength(4);

    // Advanced OR filter: status === Backlog OR score >= 25
    const orFiltered = applyBaseFiltersAndSorts(
      records,
      props,
      [],
      [],
      '',
      {
        combinator: 'or',
        rules: [
          { id: 'r1', property: 'status', operator: 'equals', value: 'Backlog' },
          { id: 'r2', property: 'score', operator: 'gte', value: '25' },
        ],
      }
    );
    expect(orFiltered.map((n) => n.id)).toEqual(['1.md', '2.md']);

    // Date comparison (gte & lte)
    const dateFiltered = applyBaseFiltersAndSorts(
      records,
      props,
      [
        { id: 'd1', property: 'due', operator: 'gte', value: '2026-12-12' },
        { id: 'd2', property: 'due', operator: 'lte', value: '2026-12-20' },
      ],
      [],
      ''
    );
    expect(dateFiltered.map((n) => n.id)).toEqual(['1.md', '4.md']);

    // Kalem option-order sort (Backlog -> Active -> Complete, NOT alphabetical Active -> Backlog -> Complete)
    // AND empty value (3.md) always sinks to the bottom in BOTH asc and desc!
    const sortedAsc = applyBaseFiltersAndSorts(
      records,
      props,
      [],
      [{ property: 'status', direction: 'asc' }],
      ''
    );
    expect(sortedAsc.map((n) => n.id)).toEqual(['2.md', '4.md', '1.md', '3.md']);

    const sortedDesc = applyBaseFiltersAndSorts(
      records,
      props,
      [],
      [{ property: 'status', direction: 'desc' }],
      ''
    );
    expect(sortedDesc.map((n) => n.id)).toEqual(['1.md', '4.md', '2.md', '3.md']);

    // YAML round-trip preserves columnOrder and advancedFilters
    const cfg = normalizeBaseConfig(
      {
        name: 'Board',
        sourceFolder: 'Tasks',
        properties: props,
        views: [
          {
            id: 'v1',
            name: 'All',
            type: 'table',
            filters: [],
            advancedFilters: {
              combinator: 'or',
              rules: [{ id: 'r1', property: 'status', operator: 'equals', value: 'Active' }],
            },
            sorts: [{ property: 'status', direction: 'asc' }],
            hiddenProperties: [],
            columnOrder: order2,
            calculations: {},
          },
        ],
      },
      'Board.base',
      'Board',
      props
    );
    const roundTripped = normalizeBaseConfig(
      parseBaseFileContent(serializeBaseFileContent(cfg)),
      'Board.base',
      'Board',
      props
    );
    expect(roundTripped.views[0].columnOrder).toEqual(order2);
    expect(roundTripped.views[0].advancedFilters).toEqual({
      combinator: 'or',
      rules: [{ id: 'r1', property: 'status', operator: 'equals', value: 'Active' }],
    });
  });

  it('scopes relation filter options strictly to property target Base or actually used values (never leaking unrelated vault notes)', () => {
    const projectsBase: BaseConfig = normalizeBaseConfig(
      { name: 'Projects', sourceFolder: 'Projects', properties: [] },
      'Projects.base',
      'Projects',
      []
    );
    const tasksBase: BaseConfig = normalizeBaseConfig(
      {
        name: 'Tasks',
        sourceFolder: 'Tasks',
        properties: [
          { key: 'project', label: 'Project', type: 'relation', relationTarget: 'Projects.base' },
          { key: 'unscoped_rel', label: 'Unscoped', type: 'relation' },
        ],
      },
      'Tasks.base',
      'Tasks',
      []
    );
    const nestedBase: BaseConfig = normalizeBaseConfig(
      { name: 'Assets', sourceFolder: 'Projects/Assets', properties: [] },
      'Projects/Assets.base',
      'Assets',
      []
    );
    const allBases = [projectsBase, tasksBase, nestedBase];

    const mkNote = (id: string, folder: string, fm: Record<string, unknown> = {}): NoteSummary => ({
      id,
      name: id.split('/').pop()!.replace(/\.md$/, ''),
      path: id,
      folder,
      title: id.split('/').pop()!.replace(/\.md$/, ''),
      excerpt: '',
      tags: [],
      frontmatter: fm,
      links: [],
      wordCount: 5,
      updatedAt: 1000,
      createdAt: 1000,
    });

    const allNotes = [
      mkNote('Projects/Voidle.md', 'Projects'),
      mkNote('Projects/The Tales of the Trade.md', 'Projects'),
      mkNote('Projects/Assets/Sesler.md', 'Projects/Assets'),
      mkNote('Tasks/Fix Bug.md', 'Tasks', { project: 'Voidle', unscoped_rel: 'The Tales of the Trade' }),
      mkNote('Oguzhandan Gelen.md', ''),
    ];

    // 1. Scoped relation (Projects.base): only includes Projects records, excludes root notes, Tasks, and nested Assets Base
    const scopedOpts = resolveRelationFilterOptions(
      tasksBase,
      tasksBase.properties[0],
      allBases,
      allNotes
    );
    expect(scopedOpts.map((o) => o.value)).toEqual(['Voidle', 'The Tales of the Trade']);

    // 2. Unscoped relation (no relationTarget): only shows values actually used in this property on Tasks (NOT random vault notes!)
    const unscopedOpts = resolveRelationFilterOptions(
      tasksBase,
      tasksBase.properties[1],
      allBases,
      allNotes
    );
    expect(unscopedOpts.map((o) => o.value)).toEqual(['The Tales of the Trade']);
  });
});

describe('Frontmatter Undo / Redo Stack', () => {
  it('computes field-level deltas, ignores last_edited_by, and treats null/undefined as absent', () => {
    const deltas = computeFrontmatterDeltas(
      { status: 'To Do', priority: 'Low', last_edited_by: 'alice' },
      { status: 'In Progress', priority: 'Low', last_edited_by: 'bob', done: false }
    );
    expect(deltas).toEqual([
      { key: 'status', before: 'To Do', after: 'In Progress' },
      { key: 'done', before: undefined, after: false },
    ]);

    // Pure last_edited_by or no-op changes produce zero deltas
    expect(
      computeFrontmatterDeltas(
        { status: 'Done', last_edited_by: 'alice', extra: undefined },
        { status: 'Done', last_edited_by: 'bob', extra: null }
      )
    ).toEqual([]);
  });

  it('applies undo/redo deltas without clobbering unrelated concurrent properties', () => {
    const deltas = computeFrontmatterDeltas(
      { status: 'To Do', done: false },
      { status: 'Done', done: true }
    );

    // Suppose `tags` and `assignee` changed concurrently while status was Done
    const current = {
      status: 'Done',
      done: true,
      tags: ['urgent'],
      assignee: 'uluc',
    };

    const undone = applyFrontmatterDeltas(current, deltas, 'undo');
    expect(undone).toEqual({
      status: 'To Do',
      done: false,
      tags: ['urgent'],
      assignee: 'uluc',
    });

    const redone = applyFrontmatterDeltas(undone, deltas, 'redo');
    expect(redone).toEqual({
      status: 'Done',
      done: true,
      tags: ['urgent'],
      assignee: 'uluc',
    });
  });

  it('deletes newly added keys on undo and restores cleared keys cleanly', () => {
    const addedDeltas = computeFrontmatterDeltas({}, { status: 'In Progress' });
    expect(applyFrontmatterDeltas({ status: 'In Progress', tags: ['a'] }, addedDeltas, 'undo')).toEqual({
      tags: ['a'],
    });
    expect(applyFrontmatterDeltas({ tags: ['a'] }, addedDeltas, 'redo')).toEqual({
      status: 'In Progress',
      tags: ['a'],
    });

    const clearedDeltas = computeFrontmatterDeltas({ status: 'Done' }, { status: null });
    expect(applyFrontmatterDeltas({}, clearedDeltas, 'undo')).toEqual({ status: 'Done' });
    expect(applyFrontmatterDeltas({ status: 'Done' }, clearedDeltas, 'redo')).toEqual({});
  });

  it('manages undo/redo stacks with redo invalidation on new push, deep cloning, and max depth', () => {
    const stack = new FrontmatterUndoStack(2);
    const mutableTags = ['v1'];
    stack.push({
      noteId: 'Tasks/A.md',
      noteTitle: 'A',
      deltas: [{ key: 'tags', before: [], after: mutableTags }],
      timestamp: 1,
    });
    mutableTags.push('mutated');

    stack.push({
      noteId: 'Tasks/A.md',
      noteTitle: 'A',
      deltas: [{ key: 'status', before: 'To Do', after: 'In Progress' }],
      timestamp: 2,
    });
    stack.push({
      noteId: 'Tasks/A.md',
      noteTitle: 'A',
      deltas: [{ key: 'status', before: 'In Progress', after: 'Done' }],
      timestamp: 3,
    });

    // Respects maxSize = 2 (oldest entry evicted)
    expect(stack.getCounts()).toEqual({ undo: 2, redo: 0 });
    const popped1 = stack.popUndo();
    expect(popped1?.deltas[0]).toEqual({ key: 'status', before: 'In Progress', after: 'Done' });
    expect(stack.canRedo()).toBe(true);

    // Pushing a new change clears redo stack
    stack.push({
      noteId: 'Tasks/A.md',
      noteTitle: 'A',
      deltas: [{ key: 'status', before: 'In Progress', after: 'Blocked' }],
      timestamp: 4,
    });
    expect(stack.canRedo()).toBe(false);
    expect(stack.popRedo()).toBeUndefined();

    // Deep-cloned arrays are insulated from external mutation
    const cloneStack = new FrontmatterUndoStack(5);
    const arr = ['alpha'];
    cloneStack.push({
      noteId: 'Tasks/B.md',
      noteTitle: 'B',
      deltas: [{ key: 'tags', before: [], after: arr }],
      timestamp: 5,
    });
    arr.push('beta');
    expect(cloneStack.popUndo()?.deltas[0].after).toEqual(['alpha']);
  });

  it('classifies text-editable vs non-text controls and formats localized toasts', () => {
    expect(isTextEditableElement(null)).toBe(false);
    expect(
      isTextEditableElement({ tagName: 'INPUT', type: 'checkbox', readOnly: false, disabled: false } as unknown as Element)
    ).toBe(false);
    expect(
      isTextEditableElement({ tagName: 'BUTTON' } as unknown as Element)
    ).toBe(false);
    expect(
      isTextEditableElement({ tagName: 'INPUT', type: 'text', readOnly: false, disabled: false } as unknown as Element)
    ).toBe(true);
    expect(
      isTextEditableElement({ tagName: 'TEXTAREA', readOnly: false, disabled: false } as unknown as Element)
    ).toBe(true);
    expect(
      isTextEditableElement({ tagName: 'DIV', isContentEditable: true } as unknown as Element)
    ).toBe(true);

    const entry = {
      noteId: 'Tasks/T1.md',
      noteTitle: 'Release',
      deltas: [
        { key: 'done', before: false, after: true },
        { key: 'status', before: 'In Progress', after: 'Done' },
      ],
      timestamp: 10,
    };
    expect(formatFrontmatterHistoryToast(entry, 'undo', 'tr')).toBe(
      'Geri alındı: status → In Progress (Release)'
    );
    expect(formatFrontmatterHistoryToast(entry, 'redo', 'en')).toBe(
      'Redone: status → Done (Release)'
    );
  });
});

describe('Base UX Overhaul Helpers (titleWidth, hideEmptyGroups & Status Completion)', () => {
  it('persists titleWidth and hideEmptyGroups across .base YAML serialize/parse/normalize round-trips', () => {
    const config: BaseConfig = {
      id: 'Tasks.base',
      filePath: 'Tasks.base',
      sourceFolder: 'Tasks',
      name: 'Tasks',
      icon: 'ms:checklist',
      properties: [
        {
          key: 'status',
          label: 'Status',
          type: 'status',
          options: [
            { value: 'Backlog', color: 'slate', group: 'not_started' },
            { value: 'Shipped', color: 'sage', group: 'finished' },
          ],
        },
      ],
      views: [
        {
          id: 'view-table',
          name: 'Table',
          type: 'table',
          filters: [],
          sorts: [],
          hiddenProperties: [],
          calculations: {},
          titleWidth: 420,
          hideEmptyGroups: true,
        },
      ],
    };

    const yaml = serializeBaseFileContent(config);
    const parsed = parseBaseFileContent(yaml);
    const normalized = normalizeBaseConfig(parsed, 'Tasks.base', 'Tasks', []);

    expect(normalized.views[0].titleWidth).toBe(420);
    expect(normalized.views[0].hideEmptyGroups).toBe(true);
  });

  it('detects finished status options via explicit option.group and multilingual fallback', () => {
    const customOptions = [
      { value: 'Backlog', color: 'slate', group: 'not_started' as const },
      { value: 'Shipped to Prod', color: 'sage', group: 'finished' as const },
      { value: 'In Review', color: 'blue', group: 'in_progress' as const },
    ];

    expect(isStatusOptionFinished(customOptions, 'Shipped to Prod')).toBe(true);
    expect(isStatusOptionFinished(customOptions, 'shipped to prod')).toBe(true);
    expect(isStatusOptionFinished(customOptions, 'In Review')).toBe(false);
    expect(isStatusOptionFinished(customOptions, 'Backlog')).toBe(false);
    // Fallback without option metadata
    expect(isStatusOptionFinished(undefined, 'Tamamlandı')).toBe(true);
    expect(isStatusOptionFinished(undefined, 'Finished')).toBe(true);
    expect(isStatusOptionFinished(undefined, 'In progress')).toBe(false);
  });
});

describe('Graph View Base Connections & Coloring Engine', () => {
  const makeNote = (
    folder: string,
    name: string,
    frontmatter: NoteSummary['frontmatter'] = {}
  ): NoteSummary => ({
    id: `${folder}/${name}.md`,
    path: `${folder}/${name}.md`,
    folder,
    name,
    title: name,
    frontmatter: { title: name, ...frontmatter },
    tags: [],
    outgoingLinks: [],
    headings: [],
    excerpt: '',
    wordCount: 0,
    updatedAt: 1,
    createdAt: 1,
  });

  const projectsBase: BaseConfig = {
    id: 'Projects.base',
    filePath: 'Projects.base',
    sourceFolder: 'Projects',
    name: 'Projects',
    icon: 'ms:folder',
    properties: [],
    views: [],
  };

  const taskBase: BaseConfig = {
    id: 'Tasks.base',
    filePath: 'Tasks.base',
    sourceFolder: 'Tasks',
    name: 'Task Tracker',
    icon: 'ms:checklist',
    properties: [
      {
        key: 'status',
        label: 'Status',
        type: 'status',
        options: [
          { value: 'To Do', color: 'slate', group: 'not_started' },
          { value: 'In Progress', color: 'blue', group: 'in_progress' },
          { value: 'Done', color: 'sage', group: 'finished' },
        ],
      },
      {
        key: 'project',
        label: 'Project',
        type: 'relation',
        relationTarget: 'Projects.base',
      },
    ],
    views: [],
  };

  const notes = [
    makeNote('Projects', 'Alpha'),
    makeNote('Tasks', 'Build Graph', { status: 'In Progress', project: 'Alpha' }),
    makeNote('Tasks', 'Ship Release', { status: 'Done', project: 'Alpha' }),
  ];

  it('defaults Bases to base_hub + base color and generates direct relation edges in relations mode', () => {
    expect(getDefaultRuleForBase(taskBase)).toEqual({
      connectBy: 'base_hub',
      colorBy: 'base',
    });
    expect(getDefaultRuleForBase(projectsBase)).toEqual({
      connectBy: 'base_hub',
      colorBy: 'base',
    });

    const aug = buildGraphBaseAugmentation(
      notes,
      [projectsBase, taskBase],
      {
        'Projects.base': { connectBy: 'none', colorBy: 'none' },
        'Tasks.base': { connectBy: 'relations', colorBy: 'none' },
      },
      true
    );
    expect(aug.hubNodes).toHaveLength(0);
    expect(aug.edges).toEqual([
      { source: 'Tasks/Build Graph.md', target: 'Projects/Alpha.md', kind: 'relation' },
      { source: 'Tasks/Ship Release.md', target: 'Projects/Alpha.md', kind: 'relation' },
    ]);
  });

  it('connects by property hub (e.g. Status) and colors nodes using option semantic colors', () => {
    const aug = buildGraphBaseAugmentation(
      notes,
      [projectsBase, taskBase],
      {
        'Projects.base': { connectBy: 'none', colorBy: 'none' },
        'Tasks.base': { connectBy: 'prop:status', colorBy: 'prop:status' },
      },
      true
    );

    expect(aug.hubNodes.map((h) => ({ label: h.label, colorKey: h.colorKey }))).toEqual([
      { label: 'In Progress', colorKey: 'blue' },
      { label: 'Done', colorKey: 'sage' },
    ]);
    expect(aug.edges).toHaveLength(2);
    expect(aug.nodeColors.get('Tasks/Build Graph.md')?.colorKey).toBe('blue');
    expect(aug.nodeColors.get('Tasks/Ship Release.md')?.colorKey).toBe('sage');
    expect(aug.legendItems).toEqual([
      { label: 'In Progress', colorKey: 'blue' },
      { label: 'Done', colorKey: 'sage' },
    ]);
  });

  it('connects all Base records to a central Base hub node when base_hub mode is selected', () => {
    const aug = buildGraphBaseAugmentation(
      notes,
      [projectsBase, taskBase],
      {
        'Projects.base': { connectBy: 'none', colorBy: 'none' },
        'Tasks.base': { connectBy: 'base_hub', colorBy: 'base' },
      },
      true
    );

    expect(aug.hubNodes).toHaveLength(1);
    expect(aug.hubNodes[0].kind).toBe('base_hub');
    expect(aug.hubNodes[0].label).toBe('Task Tracker');
    expect(aug.edges).toHaveLength(2);
    expect(aug.nodeColors.get('Tasks/Build Graph.md')?.legendLabel).toBe('Task Tracker');
  });

  it('computes automatic subfolder moves from Main View grouping', () => {
    const base: BaseConfig = {
      id: '00_Bases/Tasks.base',
      name: 'Tasks',
      sourceFolder: '00_Bases/Base_Tasks',
      mainViewId: 'view-main',
      properties: [
        { key: 'relation', label: 'Project', type: 'relation' },
      ],
      views: [
        {
          id: 'view-main',
          name: 'By Project',
          type: 'table',
          tableGroupBy: 'relation',
          columnOrder: ['title', 'relation'],
          hiddenProperties: [],
          filters: [],
          sorts: [],
        },
      ],
    };

    const n1: NoteSummary = {
      id: '00_Bases/Base_Tasks/A.md',
      path: '00_Bases/Base_Tasks/A.md',
      folder: '00_Bases/Base_Tasks',
      name: 'A',
      title: 'A',
      frontmatter: { relation: 'Kalemlique' },
      updatedAt: 1,
    };
    const n2: NoteSummary = {
      id: '00_Bases/Base_Tasks/Voidle/B.md',
      path: '00_Bases/Base_Tasks/Voidle/B.md',
      folder: '00_Bases/Base_Tasks/Voidle',
      name: 'B',
      title: 'B',
      frontmatter: {},
      updatedAt: 1,
    };
    const n3: NoteSummary = {
      id: '00_Bases/Base_Tasks/Voidle/C.md',
      path: '00_Bases/Base_Tasks/Voidle/C.md',
      folder: '00_Bases/Base_Tasks/Voidle',
      name: 'C',
      title: 'C',
      frontmatter: { relation: 'Voidle' },
      updatedAt: 1,
    };

    expect(computeMainViewFolderMoves(base, [n1, n2, n3])).toEqual([
      { noteId: n1.id, targetFolder: '00_Bases/Base_Tasks/Kalemlique' },
      { noteId: n2.id, targetFolder: '00_Bases/Base_Tasks' },
    ]);
  });

  it('computes per-record folder moves when folderPerRecord is enabled without touching nested extra notes', () => {
    const base: BaseConfig = {
      id: 'ProjectBase.base',
      name: 'ProjectBase',
      icon: 'ms:database',
      sourceFolder: 'Base_ProjectFolder',
      folderPerRecord: true,
      properties: [],
      views: [],
    };

    const p1: NoteSummary = {
      id: 'Base_ProjectFolder/Kalemlique.md',
      path: 'Base_ProjectFolder/Kalemlique.md',
      folder: 'Base_ProjectFolder',
      name: 'Kalemlique',
      title: 'Kalemlique',
      frontmatter: {},
      updatedAt: 1,
    };
    const p2: NoteSummary = {
      id: 'Base_ProjectFolder/Voidle/Voidle.md',
      path: 'Base_ProjectFolder/Voidle/Voidle.md',
      folder: 'Base_ProjectFolder/Voidle',
      name: 'Voidle',
      title: 'Voidle',
      frontmatter: {},
      updatedAt: 1,
    };
    const extraInVoidle: NoteSummary = {
      id: 'Base_ProjectFolder/Voidle/Design.md',
      path: 'Base_ProjectFolder/Voidle/Design.md',
      folder: 'Base_ProjectFolder/Voidle',
      name: 'Design',
      title: 'Design',
      frontmatter: {},
      updatedAt: 1,
    };

    expect(computeMainViewFolderMoves(base, [p1, p2, extraInVoidle])).toEqual([
      { noteId: p1.id, targetFolder: 'Base_ProjectFolder/Kalemlique' },
    ]);
    // Extra notes inside a project's folder must not show up as Base rows
    expect(noteMatchesBase(p1, base)).toBe(true);
    expect(noteMatchesBase(p2, base)).toBe(true);
    expect(noteMatchesBase(extraInVoidle, base)).toBe(false);

    // Relation candidate picker and filter options targeting a folderPerRecord Base
    // must also exclude extra notes inside record subfolders (like Design.md)
    const tasksBase: BaseConfig = {
      id: 'Tasks.base',
      name: 'Tasks',
      sourceFolder: 'Tasks',
      properties: [
        {
          key: 'project',
          label: 'Project',
          type: 'relation',
          relationTarget: base.id,
        },
      ],
      views: [],
    };
    const taskNote: NoteSummary = {
      id: 'Tasks/T1.md',
      path: 'Tasks/T1.md',
      folder: 'Tasks',
      name: 'T1',
      title: 'T1',
      frontmatter: {},
      updatedAt: 1,
    };
    const candidates = getRelationTargetCandidates(
      base.id,
      [base, tasksBase],
      [p1, p2, extraInVoidle, taskNote],
      taskNote.id
    );
    expect(candidates.map((c) => c.id)).toEqual([p1.id, p2.id]);

    const filterOpts = resolveRelationFilterOptions(
      tasksBase,
      tasksBase.properties[0],
      [base, tasksBase],
      [p1, p2, extraInVoidle, taskNote]
    );
    expect(filterOpts.map((o) => o.value)).toEqual(['Kalemlique', 'Voidle']);
  });

  it('prunes deleted record IDs and remaps materialized IDs in Base views', () => {
    const base: BaseConfig = {
      id: 'Tasks.base',
      filePath: 'Tasks.base',
      sourceFolder: 'Tasks',
      name: 'Tasks',
      icon: 'list',
      properties: [],
      views: [
        {
          id: 'v-board',
          name: 'Board',
          type: 'board',
          filters: [],
          sorts: [],
          hiddenProperties: [],
          calculations: {},
          boardCardOrder: {
            Done: ['Tasks/Deleted.md', 'Tasks/Kept.md'],
            Todo: ['unresolved:base:123', 'Tasks/AlsoDeleted.md'],
          },
          tableRowOrder: ['Tasks/Deleted.md', 'unresolved:base:123', 'Tasks/Kept.md'],
        },
      ],
    };

    const validIds = new Set(['Tasks/Kept.md', 'unresolved:base:123']);
    const pruned = pruneDeletedRecordIdsFromBase(base, validIds);
    expect(pruned.changed).toBe(true);
    expect(pruned.base.views[0].boardCardOrder).toEqual({
      Done: ['Tasks/Kept.md'],
      Todo: ['unresolved:base:123'],
    });
    expect(pruned.base.views[0].tableRowOrder).toEqual([
      'unresolved:base:123',
      'Tasks/Kept.md',
    ]);

    const remapped = remapRecordIdInBase(
      pruned.base,
      'unresolved:base:123',
      'Tasks/New Task.md'
    );
    expect(remapped.changed).toBe(true);
    expect(remapped.base.views[0].boardCardOrder?.Todo).toEqual(['Tasks/New Task.md']);
    expect(remapped.base.views[0].tableRowOrder).toEqual([
      'Tasks/New Task.md',
      'Tasks/Kept.md',
    ]);
  });

  it('creates, updates, materializes, and prunes unresolved Base records inside .base JSON (and migrates legacy .kalem/base-records.json)', async () => {
    const tmpVault = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-unresolved-'));
    try {
      await fs.mkdir(path.join(tmpVault, 'Tasks'), { recursive: true });
      await fs.writeFile(
        path.join(tmpVault, 'Tasks.base'),
        [
          'name: Tasks',
          'sourceFolder: Tasks',
          'views:',
          '  - id: v-board',
          '    name: Board',
          '    type: board',
          '    boardCardOrder:',
          '      Done:',
          '        - Tasks/GhostDeleted.md',
        ].join('\n'),
        'utf8'
      );

      // 1. Create unresolved record -> stored inside Tasks.base JSON, no .md on disk
      const created = await createUnresolvedBaseRecord(tmpVault, {
        folder: 'Tasks',
        title: 'Draft Spec',
        frontmatter: { status: 'Not started', priority: 'High' },
      });
      expect(isUnresolvedBaseRecordId(created.id)).toBe(true);
      expect(created.isUnresolved).toBe(true);
      const mdFilesBefore = await fs.readdir(path.join(tmpVault, 'Tasks'));
      expect(mdFilesBefore).toEqual([]);

      const rawBaseAfterCreate = JSON.parse(
        await fs.readFile(path.join(tmpVault, 'Tasks.base'), 'utf8')
      ) as { unresolvedRecords?: Array<{ id: string; title: string }> };
      expect(rawBaseAfterCreate.unresolvedRecords?.length).toBe(1);
      expect(rawBaseAfterCreate.unresolvedRecords?.[0].id).toBe(created.id);

      // 2. Update unresolved record -> updates Tasks.base JSON, still no .md on disk
      const updated = await updateUnresolvedBaseRecord(tmpVault, created.id, {
        title: 'Final Spec',
        frontmatter: { status: 'In progress', priority: 'High' },
      });
      expect(updated?.title).toBe('Final Spec');
      expect(updated?.frontmatter.status).toBe('In progress');

      // 3. scanVault reads unresolved record into notes AND prunes GhostDeleted.md from Tasks.base
      const idx1 = await scanVault(tmpVault, 'en');
      const found = idx1.notes.find((n) => n.id === created.id);
      expect(found?.isUnresolved).toBe(true);
      expect(found?.title).toBe('Final Spec');
      const tasksBase = idx1.databases.find((b) => b.id === 'Tasks.base');
      expect(tasksBase?.views[0].boardCardOrder).toBeUndefined();
      expect(tasksBase?.unresolvedRecords?.length).toBe(1);

      // 4. Materialize on open -> creates Tasks/Final Spec.md and removes from Tasks.base
      const doc = await materializeBaseRecord(tmpVault, created.id);
      expect(doc).not.toBeNull();
      expect(doc?.id).toBe('Tasks/Final Spec.md');
      expect(doc?.frontmatter.status).toBe('In progress');
      const mdFilesAfter = await fs.readdir(path.join(tmpVault, 'Tasks'));
      expect(mdFilesAfter).toContain('Final Spec.md');

      const rawBaseAfterMat = JSON.parse(
        await fs.readFile(path.join(tmpVault, 'Tasks.base'), 'utf8')
      ) as { unresolvedRecords?: unknown[] };
      expect(rawBaseAfterMat.unresolvedRecords).toBeUndefined();

      const idx2 = await scanVault(tmpVault, 'en');
      expect(idx2.notes.some((n) => n.id === created.id)).toBe(false);
      expect(idx2.notes.some((n) => n.id === 'Tasks/Final Spec.md' && !n.isUnresolved)).toBe(true);

      // 5. Delete unresolved record
      const tempRec = await createUnresolvedBaseRecord(tmpVault, {
        folder: 'Tasks',
        title: 'Temp',
      });
      expect(await deleteUnresolvedBaseRecord(tmpVault, tempRec.id)).toBe(true);
      const rawBaseAfterDel = JSON.parse(
        await fs.readFile(path.join(tmpVault, 'Tasks.base'), 'utf8')
      ) as { unresolvedRecords?: unknown[] };
      expect(rawBaseAfterDel.unresolvedRecords).toBeUndefined();

      // 6. Legacy .kalem/base-records.json migration into Tasks.base on scanVault
      await fs.mkdir(path.join(tmpVault, '.kalem'), { recursive: true });
      await fs.writeFile(
        path.join(tmpVault, '.kalem/base-records.json'),
        JSON.stringify({
          version: 1,
          updatedAt: Date.now(),
          records: [
            {
              id: 'unresolved:base:legacy-1',
              folder: 'Tasks',
              name: 'Legacy Task',
              title: 'Legacy Task',
              frontmatter: { title: 'Legacy Task', status: 'Todo' },
              createdAt: 1,
              updatedAt: 1,
            },
          ],
        }),
        'utf8'
      );
      const idx3 = await scanVault(tmpVault, 'en');
      expect(idx3.notes.some((n) => n.id === 'unresolved:base:legacy-1' && n.isUnresolved)).toBe(true);
      const rawBaseAfterMig = JSON.parse(
        await fs.readFile(path.join(tmpVault, 'Tasks.base'), 'utf8')
      ) as { unresolvedRecords?: Array<{ id: string }> };
      expect(rawBaseAfterMig.unresolvedRecords?.some((r) => r.id === 'unresolved:base:legacy-1')).toBe(true);

      const summary = unresolvedRecordToNoteSummary({
        id: tempRec.id,
        folder: 'Tasks',
        name: 'Temp',
        title: 'Temp',
        frontmatter: { title: 'Temp' },
        createdAt: 1,
        updatedAt: 1,
      });
      expect(summary.isUnresolved).toBe(true);
    } finally {
      await fs.rm(tmpVault, { recursive: true, force: true });
    }
  });
});

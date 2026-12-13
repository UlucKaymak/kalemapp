import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { NoteSummary } from '../shared/types';
import { evaluateFormula, applyBaseFiltersAndSorts } from '../shared/baseEngine';
import {
  extractTags,
  extractWikilinks,
  parseFrontmatter,
  serializeFrontmatter,
} from '../shared/frontmatter';
import {
  clearVaultCache,
  createNote,
  readNote,
  renameNote,
  rewriteWikilinksInMarkdown,
  scanVault,
  writeNote,
} from '../electron/vaultService';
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
import { markdownToHtml } from '../src/lib/markdown';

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
    tmpVault = await fs.mkdtemp(path.join(os.tmpdir(), 'terracota-vault-test-'));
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

  it('rejects path traversal attempts outside the active vault', async () => {
    await expect(
      writeNote(tmpVault, '../escape.md', { frontmatter: {}, content: 'bad' })
    ).rejects.toThrow(/escapes the active Vault/i);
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
      'contrast',
      'catppuccin',
    ]);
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
  });
});

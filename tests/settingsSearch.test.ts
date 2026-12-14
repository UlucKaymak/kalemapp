import { describe, expect, it } from 'vitest';
import {
  buildSettingsSearchEntries,
  normalizeSearchText,
  runSettingsSearch,
} from '../src/lib/settingsSearch';

describe('settingsSearch', () => {
  it('normalizes Turkish characters and case consistently', () => {
    expect(normalizeSearchText('Şablonlar İKON Güncelleme Çubuk')).toBe(
      'sablonlar ikon guncelleme cubuk'
    );
    expect(normalizeSearchText('  Status   Bar  ')).toBe('status bar');
  });

  it('matches multi-word queries across title, description, and keywords', () => {
    const entries = buildSettingsSearchEntries({ locale: 'tr', vaultKind: 'personal' });

    const statusRes = runSettingsSearch('status bar', entries, 1);
    expect(statusRes.matchedIds.has('wb.panel.statusBar')).toBe(true);
    expect(statusRes.matchedIds.has('if.breadcrumbs')).toBe(true);
    expect(statusRes.matchedIds.has('wb.language')).toBe(false);

    const darkRes = runSettingsSearch('koyu tema', entries, 0);
    expect(darkRes.matchedIds.has('wb.appearance')).toBe(true);
    expect(darkRes.topCategory).toBe('workbench');
  });

  it('matches Turkish queries even without diacritics', () => {
    const entries = buildSettingsSearchEntries({ locale: 'tr', vaultKind: 'personal' });

    const templateRes = runSettingsSearch('sablon', entries, 0);
    expect(templateRes.topCategory).toBe('templates');
    expect(templateRes.matchedIds.has('templates.manage')).toBe(true);

    const updateRes = runSettingsSearch('guncelleme', entries, 0);
    expect(updateRes.topCategory).toBe('updates');
    expect(updateRes.matchedIds.has('updates.manage')).toBe(true);
  });

  it('does not falsely jump to templates on a single letter like "a"', () => {
    const entries = buildSettingsSearchEntries({ locale: 'tr', vaultKind: 'personal' });
    const res = runSettingsSearch('a', entries, 5);
    expect(res.countsByCategory.workbench).toBeGreaterThan(0);
    expect(res.countsByCategory.interface).toBeGreaterThan(0);
  });

  it('falls back to shortcuts category when only shortcuts match', () => {
    const entries = buildSettingsSearchEntries({ locale: 'en', vaultKind: 'personal' });
    const res = runSettingsSearch('⌘⇧P', entries, 1);
    expect(res.rankedEntries).toHaveLength(0);
    expect(res.topCategory).toBe('shortcuts');
    expect(res.countsByCategory.shortcuts).toBe(1);
  });

  it('returns empty results and null topCategory when nothing matches', () => {
    const entries = buildSettingsSearchEntries({ locale: 'en', vaultKind: 'personal' });
    const res = runSettingsSearch('xyznonexistent123', entries, 0);
    expect(res.rankedEntries).toHaveLength(0);
    expect(res.topCategory).toBeNull();
  });
});

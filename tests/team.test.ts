import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  clearVaultCache,
  createMember,
  createNote,
  deleteMember,
  readNote,
  readTeamConfig,
  scanVault,
  updateMember,
  writeNote,
  writeTeamConfig,
} from '../electron/vaultService';
import { getRawPropertyValue } from '../shared/baseEngine';
import type { BasePropertyDef, NoteSummary } from '../shared/types';
import {
  applyAutoAuthorOnCreate,
  applyAutoAuthorOnSave,
  getMemberInitials,
  resolveMemberByRef,
} from '../src/lib/memberUtils';

const tempDirs: string[] = [];

async function makeTempVault(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-team-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  clearVaultCache();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('Team Config (.kalem/team.json) & Member Directory CRUD', () => {
  it('returns sensible defaults when .kalem/team.json does not exist and persists updates atomically', async () => {
    const vault = await makeTempVault();
    const defaultsTr = await readTeamConfig(vault, 'tr');
    expect(defaultsTr.enabled).toBe(false);
    expect(defaultsTr.membersFolder).toBe('Üyeler');
    expect(defaultsTr.autoAuthorMetadata).toBe(true);

    const defaultsEn = await readTeamConfig(vault, 'en');
    expect(defaultsEn.membersFolder).toBe('Members');

    const saved = await writeTeamConfig(vault, {
      enabled: true,
      teamName: 'Ürün Ekibi',
      membersFolder: 'Ekibimiz',
      autoAuthorMetadata: false,
    });
    expect(saved.enabled).toBe(true);
    expect(saved.teamName).toBe('Ürün Ekibi');
    expect(saved.membersFolder).toBe('Ekibimiz');
    expect(saved.autoAuthorMetadata).toBe(false);

    const reloaded = await readTeamConfig(vault);
    expect(reloaded.enabled).toBe(true);
    expect(reloaded.teamName).toBe('Ürün Ekibi');
    expect(reloaded.membersFolder).toBe('Ekibimiz');
    expect(reloaded.autoAuthorMetadata).toBe(false);
  });

  it('creates members as Markdown notes, disambiguates duplicate handles, updates while preserving body, and deletes cleanly', async () => {
    const vault = await makeTempVault();
    await writeTeamConfig(vault, {
      enabled: true,
      teamName: 'Kalem Core',
      membersFolder: 'Ekibimiz',
    });

    const first = await createMember(
      vault,
      {
        name: 'Uluç Kaymak',
        role: 'Kurucu',
        email: 'uluc@kalem.app',
        color: 'terracotta',
      },
      'tr'
    );
    expect(first.id).toBe('Ekibimiz/Uluç Kaymak.md');
    expect(first.handle).toBe('uluckaymak');
    expect(first.role).toBe('Kurucu');
    expect(first.email).toBe('uluc@kalem.app');

    // Duplicate handle should automatically disambiguate
    const second = await createMember(
      vault,
      {
        name: 'Uluç Kaymak',
        handle: 'uluckaymak',
        role: 'Tasarımcı',
      },
      'tr'
    );
    expect(second.handle).toBe('uluckaymak2');

    // Add custom notes into first member's profile markdown body
    const doc = await readNote(vault, first.id);
    expect(doc).not.toBeNull();
    await writeNote(vault, first.id, {
      content: '## Sorumluluklar\n- Mimari kararlar',
      frontmatter: doc!.frontmatter,
    });

    // Update member metadata and name — body must be preserved!
    const updated = await updateMember(vault, {
      id: first.id,
      name: 'Uluç K.',
      handle: 'uluc',
      role: 'Lead Engineer',
      email: 'lead@kalem.app',
      color: 'sage',
    });
    expect(updated).not.toBeNull();
    expect(updated!.id).toBe('Ekibimiz/Uluç K..md');
    expect(updated!.handle).toBe('uluc');
    expect(updated!.role).toBe('Lead Engineer');
    expect(updated!.email).toBe('lead@kalem.app');
    expect(updated!.color).toBe('sage');

    const updatedDoc = await readNote(vault, updated!.id);
    expect(updatedDoc?.content).toContain('## Sorumluluklar');

    // scanVault detects custom configured membersFolder + teamConfig
    const index = await scanVault(vault);
    expect(index.teamConfig?.enabled).toBe(true);
    expect(index.members).toHaveLength(2);
    const scannedUluc = index.members.find((m) => m.handle === 'uluc');
    expect(scannedUluc?.email).toBe('lead@kalem.app');
    expect(scannedUluc?.role).toBe('Lead Engineer');

    // Delete second member
    const deleted = await deleteMember(vault, second.id);
    expect(deleted).toBe(true);
    const afterDelete = await scanVault(vault);
    expect(afterDelete.members).toHaveLength(1);
  });
});

describe('Automatic Author Metadata & Member Resolution', () => {
  it('stamps created_by and last_edited_by on create/save only when enabled with active handle', () => {
    const disabled = applyAutoAuthorOnCreate({ title: 'Test' }, 'uluc', false);
    expect(disabled.created_by).toBeUndefined();

    const anonymous = applyAutoAuthorOnCreate({ title: 'Test' }, '', true);
    expect(anonymous.created_by).toBeUndefined();

    const created = applyAutoAuthorOnCreate({ title: 'Test' }, '@Uluc', true);
    expect(created.created_by).toBe('uluc');
    expect(created.last_edited_by).toBe('uluc');

    // Saving as another teammate updates last_edited_by while preserving created_by
    const edited = applyAutoAuthorOnSave(created, 'deniz', true);
    expect(edited.created_by).toBe('uluc');
    expect(edited.last_edited_by).toBe('deniz');

    // Re-saving with same handle returns exact reference (no redundant churn)
    const unchanged = applyAutoAuthorOnSave(edited, 'deniz', true);
    expect(unchanged).toBe(edited);
  });

  it('resolves members by handle, @handle, name, or note id and computes initials', () => {
    const members = [
      {
        id: 'Üyeler/Uluç Kaymak.md',
        handle: 'uluc',
        name: 'Uluç Kaymak',
        color: 'terracotta',
      },
      {
        id: 'Üyeler/Deniz.md',
        handle: 'deniz',
        name: 'Deniz',
        color: 'sage',
      },
    ];
    expect(resolveMemberByRef(members, 'uluc')?.name).toBe('Uluç Kaymak');
    expect(resolveMemberByRef(members, '@ULUC')?.name).toBe('Uluç Kaymak');
    expect(resolveMemberByRef(members, 'Deniz')?.handle).toBe('deniz');
    expect(resolveMemberByRef(members, 'Üyeler/Deniz.md')?.handle).toBe('deniz');
    expect(resolveMemberByRef(members, 'unknown')).toBeNull();

    expect(getMemberInitials('Uluç Kaymak')).toBe('UK');
    expect(getMemberInitials('Deniz')).toBe('DE');
  });

  it('resolves Base created_by and last_edited_by columns regardless of localized property key', async () => {
    const vault = await makeTempVault();
    const created = await createNote(vault, {
      title: 'Sprint Plan',
      frontmatter: {
        created_by: 'uluc',
        last_edited_by: 'deniz',
      },
    });

    const summary: NoteSummary = created;
    const createdByProp: BasePropertyDef = {
      key: 'olusturan',
      label: 'Oluşturan',
      type: 'created_by',
    };
    const lastEditedByProp: BasePropertyDef = {
      key: 'son_duzenleyen',
      label: 'Son düzenleyen',
      type: 'last_edited_by',
    };

    expect(getRawPropertyValue(summary, 'olusturan', createdByProp)).toBe('uluc');
    expect(getRawPropertyValue(summary, 'son_duzenleyen', lastEditedByProp)).toBe('deniz');
  });
});

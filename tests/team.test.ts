import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  acceptTeamInvite,
  clearVaultCache,
  createMember,
  createNote,
  deleteMember,
  ensureBootstrapOwner,
  inviteMemberByEmail,
  listMembers,
  readMembersBase,
  readMembersFile,
  readTeamConfig,
  requestJoinTeam,
  scanVault,
  syncUserProfileToVaultMembers,
  updateMember,
  writeMembersBase,
  writeTeamConfig,
} from '../electron/vaultService';
import { getRawPropertyValue } from '../shared/baseEngine';
import { isValidUsername, sanitizeUsernameInput } from '../shared/frontmatter';
import { formatTeamspaceRev } from '../shared/teamspace';
import {
  buildInviteEmailContent,
  deriveNameFromEmail,
  frontmatterPatchToMemberUpdate,
  isValidEmail,
  MEMBERS_BASE_ID,
  MEMBERS_BASE_SOURCE_FOLDER,
  memberToVirtualNote,
} from '../shared/membersBase';
import type { BasePropertyDef, MemberProfile, NoteSummary } from '../shared/types';
import {
  applyAutoAuthorOnCreate,
  applyAutoAuthorOnSave,
  getActiveMembers,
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

describe('Per-Vault .kalem/members.json & Team Config', () => {
  it('initializes .kalem/team.json and .kalem/members.json when a Vault becomes a Team Vault', async () => {
    const vault = await makeTempVault();
    const defaults = await readTeamConfig(vault, 'tr');
    expect(defaults.enabled).toBe(false);
    expect(defaults.autoAuthorMetadata).toBe(true);

    const beforeMembers = await readMembersFile(vault);
    expect(beforeMembers.exists).toBe(false);

    const saved = await writeTeamConfig(vault, {
      enabled: true,
      teamName: 'Ürün Ekibi',
      autoAuthorMetadata: true,
    });
    expect(saved.enabled).toBe(true);
    expect(saved.teamName).toBe('Ürün Ekibi');

    const afterMembers = await readMembersFile(vault);
    expect(afterMembers.exists).toBe(true);
    expect(afterMembers.file.members).toEqual([]);
  });

  it('stores members cleanly in .kalem/members.json per vault without polluting markdown notes', async () => {
    const vaultA = await makeTempVault();
    const vaultB = await makeTempVault();

    await writeTeamConfig(vaultA, { enabled: true, teamName: 'Alpha' });
    await writeTeamConfig(vaultB, { enabled: true, teamName: 'Beta' });

    // First member in Vault A automatically becomes Owner
    const owner = await createMember(vaultA, {
      name: 'Uluç Kaymak',
      role: 'Kurucu',
      email: 'uluc@kalem.app',
      color: 'terracotta',
    });
    expect(owner.id.startsWith('mem_')).toBe(true);
    expect(owner.handle).toBe('uluckaymak');
    expect(owner.permission).toBe('owner');
    expect(owner.status).toBe('active');

    // Second member defaults to Editor and disambiguates duplicate handle
    const editor = await createMember(vaultA, {
      name: 'Uluç Kaymak',
      handle: 'uluckaymak',
      role: 'Tasarımcı',
    });
    expect(editor.handle).toBe('uluckaymak2');
    expect(editor.permission).toBe('editor');

    // Zero markdown files created in the Vault tree!
    const indexA = await scanVault(vaultA);
    expect(indexA.notes).toHaveLength(0);
    expect(indexA.members).toHaveLength(2);

    // Vault B remains completely isolated with its own members.json
    const membersB = await listMembers(vaultB);
    expect(membersB).toHaveLength(0);

    // Update member preserves stable UUID even when name & handle change
    const updatedOwner = await updateMember(vaultA, {
      id: owner.id,
      name: 'Uluç K.',
      handle: 'uluc',
      role: 'Lead Engineer',
      avatar: '_assets/uluc.png',
    });
    expect(updatedOwner?.id).toBe(owner.id);
    expect(updatedOwner?.handle).toBe('uluc');
    expect(updatedOwner?.avatar).toBe('_assets/uluc.png');
  });

  it('enforces last-owner protection, handle uniqueness, archive lifecycle, and clean deletion', async () => {
    const vault = await makeTempVault();
    const owner = await createMember(vault, {
      name: 'Alice',
      handle: 'alice',
      permission: 'owner',
    });
    const bob = await createMember(vault, {
      name: 'Bob',
      handle: 'bob',
      permission: 'editor',
    });

    // Cannot demote, archive, or delete the last active owner while another active member exists
    await expect(
      updateMember(vault, { id: owner.id, permission: 'admin' })
    ).rejects.toThrow(/owner/i);
    await expect(
      updateMember(vault, { id: owner.id, status: 'archived' })
    ).rejects.toThrow(/owner/i);
    await expect(deleteMember(vault, owner.id)).rejects.toThrow(/owner/i);

    // Cannot rename Bob's handle to Alice's handle
    await expect(
      updateMember(vault, { id: bob.id, handle: 'alice' })
    ).rejects.toThrow(/already in use/i);

    // Archiving Bob keeps him in members.json for historical author lookup, excluded from active list
    const archivedBob = await updateMember(vault, { id: bob.id, status: 'archived' });
    expect(archivedBob?.status).toBe('archived');
    const allMembers = await listMembers(vault);
    expect(allMembers).toHaveLength(2);
    expect(getActiveMembers(allMembers)).toHaveLength(1);

    // Promoting Bob (after restore) allows demoting Alice safely
    await updateMember(vault, { id: bob.id, status: 'active', permission: 'owner' });
    const demotedAlice = await updateMember(vault, { id: owner.id, permission: 'admin' });
    expect(demotedAlice?.permission).toBe('admin');

    // Deleting Alice now succeeds
    expect(await deleteMember(vault, owner.id)).toBe(true);
    expect(await listMembers(vault)).toHaveLength(1);
  });

  it('smoothly reads legacy markdown member notes if .kalem/members.json does not exist yet', async () => {
    const vault = await makeTempVault();
    await createNote(vault, {
      folder: 'Üyeler',
      title: 'Deniz',
      frontmatter: {
        type: 'member',
        handle: 'deniz',
        role: 'Backend',
        color: 'sage',
      },
    });

    const scanned = await scanVault(vault);
    expect(scanned.members).toHaveLength(1);
    expect(scanned.members[0].handle).toBe('deniz');
    expect(scanned.members[0].noteId).toBe('Üyeler/Deniz.md');
    expect(scanned.members[0].permission).toBe('owner');
  });

  it('bootstraps owner with userId, handles guest join requests, and syncs global profile updates', async () => {
    const vault = await makeTempVault();
    const ownerProfile = {
      userId: 'usr_owner01',
      username: 'uluc',
      displayName: 'Uluç Kaymak',
      email: 'uluc@kalem.app',
      color: 'terracotta',
      createdAt: 1000,
      updatedAt: 1000,
    };
    const guestProfile = {
      userId: 'usr_guest02',
      username: 'zeynep',
      displayName: 'Zeynep Kaya',
      email: 'zeynep@kalem.app',
      color: 'blue',
      createdAt: 1001,
      updatedAt: 1001,
    };

    const bootstrapped = await ensureBootstrapOwner(vault, ownerProfile);
    expect(bootstrapped?.userId).toBe('usr_owner01');
    expect(bootstrapped?.permission).toBe('owner');

    // Second bootstrap call is a no-op once an active member exists
    expect(await ensureBootstrapOwner(vault, guestProfile)).toBeNull();

    // Guest sends join request -> stored as status: 'pending', permission: 'viewer'
    const req = await requestJoinTeam(vault, guestProfile);
    expect(req.status).toBe('pending');
    expect(req.permission).toBe('viewer');
    expect(req.userId).toBe('usr_guest02');

    // Duplicate request returns same pending record without duplicating
    const reqAgain = await requestJoinTeam(vault, guestProfile);
    expect(reqAgain.id).toBe(req.id);
    expect(await listMembers(vault)).toHaveLength(2);

    // Updating owner's global profile syncs displayName & handle in Vault members.json
    const synced = await syncUserProfileToVaultMembers(vault, {
      ...ownerProfile,
      displayName: 'Uluç K.',
      username: 'uluck',
    });
    expect(synced).toBe(true);
    const updatedList = await listMembers(vault);
    const syncedOwner = updatedList.find((m) => m.userId === 'usr_owner01');
    expect(syncedOwner?.name).toBe('Uluç K.');
    expect(syncedOwner?.handle).toBe('uluck');
  });

  it('auto-generates a vault-specific .kalem/members.base with views and persists custom columns on members', async () => {
    const personalVault = await makeTempVault();
    const teamVault = await makeTempVault();

    // Personal Vault has no membersBase
    const personalScan = await scanVault(personalVault);
    expect(personalScan.membersBase).toBeUndefined();

    // Enabling Team Vault generates .kalem/members.base automatically
    await writeTeamConfig(teamVault, { enabled: true, teamName: 'Studio' }, 'tr');
    const teamScan = await scanVault(teamVault);
    expect(teamScan.membersBase).toBeDefined();
    expect(teamScan.membersBase?.id).toBe(MEMBERS_BASE_ID);
    expect(teamScan.membersBase?.systemKind).toBe('members');
    expect(teamScan.membersBase?.views.length).toBeGreaterThanOrEqual(4);

    // Customizing the Vault's Members Base (adding a custom column "departman") persists in .kalem/members.base
    const nextBase = {
      ...teamScan.membersBase!,
      properties: [
        ...teamScan.membersBase!.properties,
        { key: 'departman', label: 'Departman', type: 'text' as const },
      ],
    };
    await writeMembersBase(teamVault, nextBase, 'tr');
    const reloadedBase = await readMembersBase(teamVault, 'tr');
    expect(reloadedBase.properties.some((p) => p.key === 'departman')).toBe(true);

    // Updating a member via Base frontmatter patch updates both core fields and customFields
    const m = await createMember(teamVault, {
      name: 'Deniz',
      handle: 'deniz',
      permission: 'owner',
    });
    const virtual = memberToVirtualNote(m);
    expect(virtual.folder).toBe(MEMBERS_BASE_SOURCE_FOLDER);
    expect(virtual.frontmatter.handle).toBe('deniz');

    const patchPayload = frontmatterPatchToMemberUpdate(m, {
      email: 'deniz@studio.dev',
      departman: 'Tasarım',
    });
    const updated = await updateMember(teamVault, patchPayload);
    expect(updated?.email).toBe('deniz@studio.dev');
    expect(updated?.customFields?.departman).toBe('Tasarım');

    const virtualAfter = memberToVirtualNote(updated!);
    expect(virtualAfter.frontmatter.departman).toBe('Tasarım');
  });

  it('invites members by email, builds mailto content, rejects duplicates, and activates on acceptInvite', async () => {
    const vault = await makeTempVault();
    const inviter = {
      userId: 'usr_owner99',
      username: 'uluc',
      displayName: 'Uluç Kaymak',
      email: 'uluc@studio.dev',
      color: 'terracotta',
      createdAt: 1000,
      updatedAt: 1000,
    };

    expect(isValidEmail('deniz.kaya@studio.dev')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(deriveNameFromEmail('deniz.kaya@studio.dev')).toBe('Deniz Kaya');

    // Invalid email rejected
    await expect(
      inviteMemberByEmail(vault, { email: 'invalid' }, inviter)
    ).rejects.toThrow(/valid email/i);

    // Valid invite creates status: 'invited' with single-use inv_* token
    const invited = await inviteMemberByEmail(
      vault,
      { email: 'Deniz.Kaya@Studio.dev', permission: 'editor' },
      inviter
    );
    expect(invited.status).toBe('invited');
    expect(invited.email).toBe('deniz.kaya@studio.dev');
    expect(invited.name).toBe('Deniz Kaya');
    expect(invited.permission).toBe('editor');
    expect(invited.inviteToken?.startsWith('inv_')).toBe(true);

    // Duplicate email invite rejected while pending/invited
    await expect(
      inviteMemberByEmail(vault, { email: 'deniz.kaya@studio.dev' }, inviter)
    ).rejects.toThrow(/already/i);

    // Builds valid mailto URL with subject, invite code, and instructions
    const mail = buildInviteEmailContent({
      email: invited.email!,
      permission: invited.permission,
      inviteToken: invited.inviteToken,
      teamName: 'Studio',
      inviterName: inviter.displayName,
      message: 'Hoş geldin!',
      locale: 'tr',
    });
    expect(mail.mailtoUrl.startsWith('mailto:deniz.kaya%40studio.dev?subject=')).toBe(true);
    expect(mail.body).toContain(invited.inviteToken!);
    expect(mail.body).toContain('Hoş geldin!');

    // Teammate accepts invite via Invite Code even with a different profile email
    const teammate = {
      userId: 'usr_deniz01',
      username: 'denizk',
      displayName: 'Deniz K.',
      email: 'personal@gmail.com',
      color: 'blue',
      createdAt: 2000,
      updatedAt: 2000,
    };
    const activated = await acceptTeamInvite(vault, teammate, invited.inviteToken);
    expect(activated).not.toBeNull();
    expect(activated?.status).toBe('active');
    expect(activated?.userId).toBe('usr_deniz01');
    expect(activated?.name).toBe('Deniz K.');
    expect(activated?.handle).toBe('denizk');
    expect(activated?.inviteToken).toBeUndefined();

    // Reusing the same invite code fails (single-use)
    const reused = await acceptTeamInvite(vault, teammate, invited.inviteToken);
    expect(reused).toBeNull();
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

    const edited = applyAutoAuthorOnSave(created, 'deniz', true);
    expect(edited.created_by).toBe('uluc');
    expect(edited.last_edited_by).toBe('deniz');

    const unchanged = applyAutoAuthorOnSave(edited, 'deniz', true);
    expect(unchanged).toBe(edited);
  });

  it('resolves members by id, handle, @handle, or name (including archived) and computes initials', () => {
    const members: MemberProfile[] = [
      {
        id: 'mem_111111',
        handle: 'uluc',
        name: 'Uluç Kaymak',
        permission: 'owner',
        color: 'terracotta',
        status: 'active',
        joinedAt: 1,
      },
      {
        id: 'mem_222222',
        handle: 'deniz',
        name: 'Deniz',
        permission: 'editor',
        color: 'sage',
        status: 'archived',
        joinedAt: 2,
      },
    ];
    expect(resolveMemberByRef(members, 'mem_111111')?.handle).toBe('uluc');
    expect(resolveMemberByRef(members, 'uluc')?.name).toBe('Uluç Kaymak');
    expect(resolveMemberByRef(members, '@ULUC')?.name).toBe('Uluç Kaymak');
    expect(resolveMemberByRef(members, 'Deniz')?.status).toBe('archived');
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

  it('enforces space-free English ASCII usernames while allowing free-form display names', () => {
    expect(sanitizeUsernameInput('Uluç Kaymak')).toBe('uluckaymak');
    expect(sanitizeUsernameInput('İsmail Şahin ÖZTÜRK')).toBe('ismailsahinozturk');
    expect(sanitizeUsernameInput('René_12-dev!')).toBe('rene_12-dev');
    expect(sanitizeUsernameInput('   ')).toBe('');
    expect(isValidUsername('uluc_kaymak-1')).toBe(true);
    expect(isValidUsername('uluç')).toBe(false);
    expect(isValidUsername('uluc kaymak')).toBe(false);
    expect(isValidUsername('')).toBe(false);
  });

  it('wraps formatted Teamspace revisions back to rev #1 when reaching 1000', () => {
    expect(formatTeamspaceRev(0)).toBe('rev #0');
    expect(formatTeamspaceRev(1)).toBe('rev #1');
    expect(formatTeamspaceRev(999)).toBe('rev #999');
    expect(formatTeamspaceRev(1000)).toBe('rev #1');
    expect(formatTeamspaceRev(1001)).toBe('rev #2');
    expect(formatTeamspaceRev(1998)).toBe('rev #999');
    expect(formatTeamspaceRev(1999)).toBe('rev #1');
  });
});

import { describe, expect, it } from 'vitest';
import {
  canManageTargetMember,
  findMatchingMemberForUser,
  GRANULAR_PERMISSION_ITEMS,
  resolveVaultIdentity,
  roleCan,
} from '../shared/permissions';
import { frontmatterPatchToMemberUpdate } from '../shared/membersBase';
import type { CustomTeamRole, LocalUserProfile, MemberProfile } from '../shared/types';

const ALICE_PROFILE: LocalUserProfile = {
  userId: 'usr_alice001',
  username: 'alice',
  displayName: 'Alice Founder',
  email: 'alice@kalem.app',
  color: 'terracotta',
  createdAt: 1000,
  updatedAt: 1000,
};

const BOB_PROFILE: LocalUserProfile = {
  userId: 'usr_bob002',
  username: 'bob',
  displayName: 'Bob Editor',
  email: 'bob@kalem.app',
  color: 'sage',
  createdAt: 1000,
  updatedAt: 1000,
};

const GUEST_PROFILE: LocalUserProfile = {
  userId: 'usr_guest999',
  username: 'outsider',
  displayName: 'New Teammate',
  email: 'new@kalem.app',
  color: 'blue',
  createdAt: 1000,
  updatedAt: 1000,
};

const ROSTER: MemberProfile[] = [
  {
    id: 'mem_1',
    userId: 'usr_alice001',
    handle: 'alice',
    name: 'Alice Founder',
    permission: 'owner',
    email: 'alice@kalem.app',
    color: 'terracotta',
    status: 'active',
    joinedAt: 1000,
  },
  {
    id: 'mem_2',
    handle: 'bob',
    name: 'Bob Editor',
    permission: 'editor',
    email: 'bob@kalem.app',
    color: 'sage',
    status: 'active',
    joinedAt: 1001,
  },
  {
    id: 'mem_3',
    userId: 'usr_carol003',
    handle: 'carol',
    name: 'Carol Viewer',
    permission: 'viewer',
    color: 'slate',
    status: 'active',
    joinedAt: 1002,
  },
  {
    id: 'mem_4',
    userId: 'usr_dave004',
    handle: 'dave',
    name: 'Dave Pending',
    permission: 'viewer',
    color: 'ochre',
    status: 'pending',
    joinedAt: 1003,
  },
  {
    id: 'mem_5',
    userId: 'usr_eve005',
    handle: 'eve',
    name: 'Eve Archived',
    permission: 'admin',
    color: 'plum',
    status: 'archived',
    joinedAt: 1004,
  },
];

describe('Global User Identity & Vault RBAC Permissions', () => {
  it('matches by immutable userId first, then email, then username', () => {
    // Even if Alice changes her username and email, userId still matches!
    const renamedAlice: LocalUserProfile = {
      ...ALICE_PROFILE,
      username: 'alice_new',
      email: 'other@kalem.app',
    };
    expect(findMatchingMemberForUser(renamedAlice, ROSTER)?.id).toBe('mem_1');

    // Bob has no userId linked in roster yet -> matches by email
    expect(findMatchingMemberForUser(BOB_PROFILE, ROSTER)?.id).toBe('mem_2');

    // Guest does not match anyone
    expect(findMatchingMemberForUser(GUEST_PROFILE, ROSTER)).toBeNull();
  });

  it('grants full local access in Personal Vaults regardless of roster', () => {
    const id = resolveVaultIdentity('personal', GUEST_PROFILE, ROSTER);
    expect(id.mode).toBe('personal');
    expect(id.canEditContent).toBe(true);
    expect(id.canManageMembers).toBe(true);
    expect(id.isReadOnly).toBe(false);
  });

  it('enforces Owner, Admin, Editor, and Viewer capabilities strictly in Team Vaults', () => {
    // Owner
    const ownerId = resolveVaultIdentity('team', ALICE_PROFILE, ROSTER);
    expect(ownerId.mode).toBe('member');
    expect(ownerId.effectivePermission).toBe('owner');
    expect(ownerId.canEditContent).toBe(true);
    expect(ownerId.canManageMembers).toBe(true);
    expect(ownerId.canManageOwners).toBe(true);
    expect(ownerId.canEditTeamSettings).toBe(true);
    expect(ownerId.canManagePermissions).toBe(true);
    expect(ownerId.canPreviewRoles).toBe(true);

    // Editor
    const editorId = resolveVaultIdentity('team', BOB_PROFILE, ROSTER);
    expect(editorId.mode).toBe('member');
    expect(editorId.effectivePermission).toBe('editor');
    expect(editorId.canEditContent).toBe(true);
    expect(editorId.canDrawInk).toBe(true);
    expect(editorId.canManageMembers).toBe(false);
    expect(editorId.canEditTeamSettings).toBe(false);
    expect(editorId.canManagePermissions).toBe(false);
    expect(editorId.canPreviewRoles).toBe(false);

    // Viewer -> Read-Only!
    const carolProfile: LocalUserProfile = {
      ...GUEST_PROFILE,
      userId: 'usr_carol003',
      username: 'carol',
    };
    const viewerId = resolveVaultIdentity('team', carolProfile, ROSTER);
    expect(viewerId.mode).toBe('member');
    expect(viewerId.isReadOnly).toBe(true);
    expect(viewerId.canEditContent).toBe(false);
    expect(viewerId.canDeleteContent).toBe(false);
    expect(viewerId.canDrawInk).toBe(false);
    expect(viewerId.canManageMembers).toBe(false);
    expect(viewerId.canManagePermissions).toBe(false);
  });

  it('opens shared Team Vaults as Read-Only Guest for unknown users, Pending for join requests, and Archived for archived members', () => {
    const guestId = resolveVaultIdentity('team', GUEST_PROFILE, ROSTER);
    expect(guestId.mode).toBe('guest');
    expect(guestId.isReadOnly).toBe(true);
    expect(guestId.canEditContent).toBe(false);
    expect(guestId.actualPermission).toBeNull();

    const pendingId = resolveVaultIdentity(
      'team',
      { ...GUEST_PROFILE, userId: 'usr_dave004', username: 'dave' },
      ROSTER
    );
    expect(pendingId.mode).toBe('pending');
    expect(pendingId.isReadOnly).toBe(true);

    const archivedId = resolveVaultIdentity(
      'team',
      { ...GUEST_PROFILE, userId: 'usr_eve005', username: 'eve' },
      ROSTER
    );
    expect(archivedId.mode).toBe('archived');
    expect(archivedId.isReadOnly).toBe(true);
    expect(archivedId.canManageMembers).toBe(false);
  });

  it('allows Owners/Admins to preview lower roles safely while ignoring preview for Editors/Viewers', () => {
    const ownerAsViewer = resolveVaultIdentity('team', ALICE_PROFILE, ROSTER, {
      previewRole: 'viewer',
    });
    expect(ownerAsViewer.isPreviewingRole).toBe(true);
    expect(ownerAsViewer.actualPermission).toBe('owner');
    expect(ownerAsViewer.effectivePermission).toBe('viewer');
    expect(ownerAsViewer.isReadOnly).toBe(true);
    expect(ownerAsViewer.canManageMembers).toBe(false);

    // Editor cannot escalate via previewRole!
    const editorTryingOwner = resolveVaultIdentity('team', BOB_PROFILE, ROSTER, {
      previewRole: 'owner',
    });
    expect(editorTryingOwner.isPreviewingRole).toBe(false);
    expect(editorTryingOwner.effectivePermission).toBe('editor');
    expect(editorTryingOwner.canManageMembers).toBe(false);
  });

  it('enforces target-member hierarchy so Admins cannot edit Owners', () => {
    expect(canManageTargetMember('owner', { permission: 'owner' })).toBe(true);
    expect(canManageTargetMember('admin', { permission: 'owner' })).toBe(false);
    expect(canManageTargetMember('admin', { permission: 'admin' })).toBe(true);
    expect(canManageTargetMember('admin', { permission: 'editor' })).toBe(true);
    expect(canManageTargetMember('editor', { permission: 'viewer' })).toBe(false);
    expect(roleCan('admin', 'team.settings')).toBe(true);
    expect(roleCan('owner', 'team.settings')).toBe(true);
    for (const item of GRANULAR_PERMISSION_ITEMS) {
      expect(roleCan('owner', item.key)).toBe(true);
      expect(roleCan('admin', item.key)).toBe(true);
    }
    expect(roleCan('editor', 'content.write')).toBe(true);
    expect(roleCan('editor', 'ink.draw')).toBe(true);
    expect(roleCan('editor', 'members.manage')).toBe(false);
    expect(roleCan('editor', 'members.permissions')).toBe(false);
    expect(roleCan('viewer', 'content.read')).toBe(true);
    expect(roleCan('viewer', 'content.write')).toBe(false);
    expect(roleCan('viewer', 'members.permissions')).toBe(false);
  });

  it('supports custom Teamspace roles with per-member individual permission overrides', () => {
    const customRoles: CustomTeamRole[] = [
      {
        id: 'role_reviewer',
        name: 'Reviewer',
        basePermission: 'viewer',
        permissions: {
          'content.read': true,
          'content.write': false,
          'ink.draw': true,
          'members.view': true,
          'members.permissions': false,
        },
        createdAt: 1000,
        updatedAt: 1000,
      },
    ];

    const customRoster: MemberProfile[] = [
      {
        ...ROSTER[2], // carol
        permission: 'viewer',
        customRoleId: 'role_reviewer',
        permissionOverrides: {
          'canvas.edit': true,
          'ink.draw': false,
        },
      },
    ];

    const carolProfile: LocalUserProfile = {
      ...GUEST_PROFILE,
      userId: 'usr_carol003',
      username: 'carol',
    };
    const carolId = resolveVaultIdentity('team', carolProfile, customRoster, {
      customRoles,
    });
    expect(carolId.canEditContent).toBe(false);
    expect(carolId.canEditCanvas).toBe(true); // overridden on person
    expect(carolId.canDrawInk).toBe(false); // overridden off on person
    expect(carolId.canManagePermissions).toBe(false);

    const update = frontmatterPatchToMemberUpdate(
      customRoster[0],
      { permission: 'Reviewer' },
      customRoles
    );
    expect(update.permission).toBe('viewer');
    expect(update.customRoleId).toBe('role_reviewer');
  });

  it('clears permissionOverrides when changing a member role so roles act as permission presets', () => {
    const memberWithOverrides: MemberProfile = {
      ...ROSTER[2],
      permission: 'viewer',
      permissionOverrides: {
        'ink.draw': true,
      },
    };
    const update = frontmatterPatchToMemberUpdate(memberWithOverrides, {
      permission: 'editor',
    });
    expect(update.permission).toBe('editor');
    expect(update.permissionOverrides).toEqual({});
  });

  it('supports Discord-style per-area permissionOverrides including independent ink.draw permission', () => {
    const customRoster: MemberProfile[] = [
      {
        ...ROSTER[2], // carol (viewer)
        permissionOverrides: {
          'ink.draw': true,
          'base.edit': true,
        },
      },
      {
        ...ROSTER[1], // bob (editor)
        permissionOverrides: {
          'ink.draw': false,
          'canvas.edit': false,
        },
      },
    ];

    const carolProfile: LocalUserProfile = {
      ...GUEST_PROFILE,
      userId: 'usr_carol003',
      username: 'carol',
    };
    const carolId = resolveVaultIdentity('team', carolProfile, customRoster);
    expect(carolId.effectivePermission).toBe('viewer');
    expect(carolId.isReadOnly).toBe(true);
    expect(carolId.canDrawInk).toBe(true);
    expect(carolId.canEditBases).toBe(true);
    expect(carolId.canEditCanvas).toBe(false);

    const bobId = resolveVaultIdentity('team', BOB_PROFILE, customRoster);
    expect(bobId.effectivePermission).toBe('editor');
    expect(bobId.canEditContent).toBe(true);
    expect(bobId.canDrawInk).toBe(false);
    expect(bobId.canEditCanvas).toBe(false);
  });
});

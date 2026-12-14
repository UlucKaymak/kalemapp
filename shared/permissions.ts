import type {
  LocalUserProfile,
  MemberPermissionRole,
  MemberProfile,
  VaultKind,
} from './types';

export type VaultAction =
  | 'content.read'
  | 'content.write'
  | 'content.delete'
  | 'ink.draw'
  | 'members.view'
  | 'members.manage'
  | 'members.manageOwners'
  | 'members.approveJoin'
  | 'team.settings';

export type VaultAccessMode =
  | 'personal'
  | 'member'
  | 'pending'
  | 'archived'
  | 'guest'
  | 'bootstrap';

export interface EffectiveVaultIdentity {
  mode: VaultAccessMode;
  /** The permission currently enforced in UI & handlers (may reflect role preview). */
  effectivePermission: MemberPermissionRole;
  /** The member's true permission in this vault before any preview override (null if guest). */
  actualPermission: MemberPermissionRole | null;
  /** Matched member record from .kalem/members.json, if any. */
  member: MemberProfile | null;
  /** Active author handle used for created_by / last_edited_by / @Inbox. */
  authorHandle: string;
  isPreviewingRole: boolean;
  canPreviewRoles: boolean;
  canEditContent: boolean;
  canDeleteContent: boolean;
  canDrawInk: boolean;
  canManageMembers: boolean;
  canManageOwners: boolean;
  canApproveJoinRequests: boolean;
  canEditTeamSettings: boolean;
  isReadOnly: boolean;
}

const ROLE_CAPABILITIES: Record<MemberPermissionRole, Set<VaultAction>> = {
  owner: new Set<VaultAction>([
    'content.read',
    'content.write',
    'content.delete',
    'ink.draw',
    'members.view',
    'members.manage',
    'members.manageOwners',
    'members.approveJoin',
    'team.settings',
  ]),
  admin: new Set<VaultAction>([
    'content.read',
    'content.write',
    'content.delete',
    'ink.draw',
    'members.view',
    'members.manage',
    'members.approveJoin',
  ]),
  editor: new Set<VaultAction>([
    'content.read',
    'content.write',
    'content.delete',
    'ink.draw',
    'members.view',
  ]),
  viewer: new Set<VaultAction>(['content.read', 'members.view']),
};

export function roleCan(
  permission: MemberPermissionRole,
  action: VaultAction
): boolean {
  return ROLE_CAPABILITIES[permission].has(action);
}

/**
 * Matches the current Global User Profile against a Vault's member roster.
 * Priority:
 *  1. Immutable userId (strongest identity binding)
 *  2. Email address (case-insensitive, for pre-invited teammates)
 *  3. Username / @handle (fallback for local setups)
 */
export function findMatchingMemberForUser(
  userProfile: LocalUserProfile | null,
  members: MemberProfile[],
  legacyHandleFallback = ''
): MemberProfile | null {
  if (userProfile) {
    const byUserId = members.find(
      (m) => m.userId && m.userId === userProfile.userId
    );
    if (byUserId) return byUserId;

    if (userProfile.email?.trim()) {
      const targetEmail = userProfile.email.trim().toLowerCase();
      const byEmail = members.find(
        (m) => m.email && m.email.trim().toLowerCase() === targetEmail
      );
      if (byEmail) return byEmail;
    }

    if (userProfile.username?.trim()) {
      const targetHandle = userProfile.username
        .trim()
        .replace(/^@/, '')
        .toLowerCase();
      const byHandle = members.find(
        (m) => m.handle.toLowerCase() === targetHandle
      );
      if (byHandle) return byHandle;
    }
  }

  const cleanLegacy = legacyHandleFallback
    .trim()
    .replace(/^@/, '')
    .toLowerCase();
  if (cleanLegacy) {
    const byLegacy = members.find(
      (m) => m.handle.toLowerCase() === cleanLegacy
    );
    if (byLegacy) return byLegacy;
  }

  return null;
}

export function resolveVaultIdentity(
  vaultKind: VaultKind,
  userProfile: LocalUserProfile | null,
  members: MemberProfile[],
  options?: {
    legacyHandleFallback?: string;
    previewRole?: MemberPermissionRole | null;
  }
): EffectiveVaultIdentity {
  const buildFromPermission = (
    mode: VaultAccessMode,
    effectivePermission: MemberPermissionRole,
    actualPermission: MemberPermissionRole | null,
    member: MemberProfile | null,
    authorHandle: string,
    isPreviewingRole: boolean,
    canPreviewRoles: boolean
  ): EffectiveVaultIdentity => {
    const canEditContent = roleCan(effectivePermission, 'content.write');
    return {
      mode,
      effectivePermission,
      actualPermission,
      member,
      authorHandle,
      isPreviewingRole,
      canPreviewRoles,
      canEditContent,
      canDeleteContent: roleCan(effectivePermission, 'content.delete'),
      canDrawInk: roleCan(effectivePermission, 'ink.draw'),
      canManageMembers: roleCan(effectivePermission, 'members.manage'),
      canManageOwners: roleCan(effectivePermission, 'members.manageOwners'),
      canApproveJoinRequests: roleCan(
        effectivePermission,
        'members.approveJoin'
      ),
      canEditTeamSettings: roleCan(effectivePermission, 'team.settings'),
      isReadOnly: !canEditContent,
    };
  };

  // Personal vaults always grant full local control
  if (vaultKind !== 'team') {
    const matched = findMatchingMemberForUser(
      userProfile,
      members,
      options?.legacyHandleFallback
    );
    const authorHandle =
      matched?.handle ||
      userProfile?.username ||
      options?.legacyHandleFallback ||
      '';
    return buildFromPermission(
      'personal',
      'owner',
      'owner',
      matched,
      authorHandle,
      false,
      false
    );
  }

  const activeRoster = members.filter(
    (m) => m.status === 'active' || m.status === 'invited'
  );

  // Brand-new Team Vault with zero members yet -> creator is in bootstrap owner mode
  if (activeRoster.length === 0) {
    const authorHandle =
      userProfile?.username || options?.legacyHandleFallback || '';
    return buildFromPermission(
      'bootstrap',
      'owner',
      'owner',
      null,
      authorHandle,
      false,
      false
    );
  }

  const matched = findMatchingMemberForUser(
    userProfile,
    members,
    options?.legacyHandleFallback
  );

  if (!matched) {
    // Unknown user in a shared Team Vault -> safe Read-Only Guest (Viewer)
    return buildFromPermission(
      'guest',
      'viewer',
      null,
      null,
      userProfile?.username || '',
      false,
      false
    );
  }

  if (matched.status === 'pending') {
    return buildFromPermission(
      'pending',
      'viewer',
      'viewer',
      matched,
      matched.handle,
      false,
      false
    );
  }

  if (matched.status === 'archived') {
    return buildFromPermission(
      'archived',
      'viewer',
      'viewer',
      matched,
      matched.handle,
      false,
      false
    );
  }

  const actualPermission = matched.permission;
  const canPreviewRoles =
    actualPermission === 'owner' || actualPermission === 'admin';
  const previewRole =
    canPreviewRoles && options?.previewRole && options.previewRole !== actualPermission
      ? options.previewRole
      : null;
  const effectivePermission = previewRole ?? actualPermission;

  return buildFromPermission(
    'member',
    effectivePermission,
    actualPermission,
    matched,
    matched.handle,
    previewRole !== null,
    canPreviewRoles
  );
}

/**
 * Checks whether an actor with `actorPermission` is allowed to edit/remove/change
 * `targetMember` (e.g., Admins can manage Editors/Viewers/Admins, but never Owners).
 */
export function canManageTargetMember(
  actorPermission: MemberPermissionRole,
  targetMember: Pick<MemberProfile, 'permission'>
): boolean {
  if (actorPermission === 'owner') return true;
  if (actorPermission === 'admin') {
    return targetMember.permission !== 'owner';
  }
  return false;
}

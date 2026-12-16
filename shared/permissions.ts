import type {
  CustomTeamRole,
  GranularPermissionKey,
  LocalUserProfile,
  MemberPermissionRole,
  MemberProfile,
  VaultKind,
} from './types';

export type VaultAction =
  | GranularPermissionKey
  | 'members.manageOwners';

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
  canEditBases: boolean;
  canEditCanvas: boolean;
  canManageMembers: boolean;
  canManagePermissions: boolean;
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
    'base.edit',
    'canvas.edit',
    'members.view',
    'members.manage',
    'members.permissions',
    'members.manageOwners',
    'members.approveJoin',
    'team.settings',
  ]),
  admin: new Set<VaultAction>([
    'content.read',
    'content.write',
    'content.delete',
    'ink.draw',
    'base.edit',
    'canvas.edit',
    'members.view',
    'members.manage',
    'members.permissions',
    'members.approveJoin',
    'team.settings',
  ]),
  editor: new Set<VaultAction>([
    'content.read',
    'content.write',
    'content.delete',
    'ink.draw',
    'base.edit',
    'canvas.edit',
    'members.view',
  ]),
  viewer: new Set<VaultAction>(['content.read', 'members.view']),
};

export interface GranularPermissionMeta {
  key: GranularPermissionKey;
  areaEn: string;
  areaTr: string;
  labelEn: string;
  labelTr: string;
  descEn: string;
  descTr: string;
}

export const GRANULAR_PERMISSION_ITEMS: GranularPermissionMeta[] = [
  {
    key: 'content.read',
    areaEn: 'Notes & Content',
    areaTr: 'Notlar ve İçerik',
    labelEn: 'View notes & files',
    labelTr: 'Notları ve dosyaları görüntüleme',
    descEn: 'Read pages, attachments, and folders in the vault.',
    descTr: 'Vault içindeki sayfaları, ekleri ve klasörleri okur.',
  },
  {
    key: 'content.write',
    areaEn: 'Notes & Content',
    areaTr: 'Notlar ve İçerik',
    labelEn: 'Create & edit notes',
    labelTr: 'Not oluşturma ve düzenleme',
    descEn: 'Write, rename, and edit markdown notes and properties.',
    descTr: 'Markdown notlarını ve özelliklerini oluşturur ve düzenler.',
  },
  {
    key: 'content.delete',
    areaEn: 'Notes & Content',
    areaTr: 'Notlar ve İçerik',
    labelEn: 'Delete notes & files',
    labelTr: 'Not ve dosya silme',
    descEn: 'Move pages or folders to trash / delete them.',
    descTr: 'Sayfaları veya klasörleri silebilir.',
  },
  {
    key: 'ink.draw',
    areaEn: 'Drawing & Ink',
    areaTr: 'Çizim ve Kalem',
    labelEn: 'Draw with Pen / Ink',
    labelTr: 'Çizim yapma yetkisi (Kalem / Ink)',
    descEn: 'Draw, highlight, and erase ink annotations on notes, bases, and graph.',
    descTr: 'Notlar, base görünümleri ve grafik üzerinde kalemle çizim yapar.',
  },
  {
    key: 'base.edit',
    areaEn: 'Bases & Databases',
    areaTr: 'Base ve Veritabanları',
    labelEn: 'Edit Base views & properties',
    labelTr: 'Base görünümleri ve özellikleri düzenleme',
    descEn: 'Add/edit Base columns, views, filters, and records.',
    descTr: 'Base sütunları, görünümleri, filtreleri ve kayıtları düzenler.',
  },
  {
    key: 'canvas.edit',
    areaEn: 'Canvas',
    areaTr: 'Canvas',
    labelEn: 'Edit Canvas boards',
    labelTr: 'Canvas panolarını düzenleme',
    descEn: 'Add, move, connect, and edit cards on .canvas boards.',
    descTr: '.canvas panolarında kart ekler, taşır ve düzenler.',
  },
  {
    key: 'members.view',
    areaEn: 'Team & Members',
    areaTr: 'Ekip ve Üyeler',
    labelEn: 'View team members',
    labelTr: 'Ekip üyelerini görüntüleme',
    descEn: 'See the member directory and roles.',
    descTr: 'Üye listesini ve rollerini görüntüler.',
  },
  {
    key: 'members.manage',
    areaEn: 'Team & Members',
    areaTr: 'Ekip ve Üyeler',
    labelEn: 'Manage members & invites',
    labelTr: 'Üyeleri ve davetleri yönetme',
    descEn: 'Invite members, update member profiles, and manage membership status.',
    descTr: 'Üye davet eder, profilleri ve üyelik durumlarını yönetir.',
  },
  {
    key: 'members.permissions',
    areaEn: 'Team & Members',
    areaTr: 'Ekip ve Üyeler',
    labelEn: 'Manage roles & permissions',
    labelTr: 'Yetki ve rol değiştirme',
    descEn: 'Change member roles, toggle individual permissions, and create custom roles.',
    descTr: 'Üyelerin rollerini, tekil yetkilerini ve özel rolleri yönetir.',
  },
  {
    key: 'members.approveJoin',
    areaEn: 'Team & Members',
    areaTr: 'Ekip ve Üyeler',
    labelEn: 'Approve join requests',
    labelTr: 'Katılma isteklerini onaylama',
    descEn: 'Accept or reject pending Teamspace join requests.',
    descTr: 'Bekleyen Teamspace katılma isteklerini onaylar veya reddeder.',
  },
  {
    key: 'team.settings',
    areaEn: 'Team & Members',
    areaTr: 'Ekip ve Üyeler',
    labelEn: 'Manage Teamspace settings',
    labelTr: 'Teamspace ayarlarını yönetme',
    descEn: 'Change Teamspace join policy, server, and space settings.',
    descTr: 'Teamspace katılım politikasını ve sunucu ayarlarını yönetir.',
  },
];

export function roleCan(
  permission: MemberPermissionRole,
  action: VaultAction,
  customRole?: CustomTeamRole | null
): boolean {
  if (
    customRole &&
    action !== 'members.manageOwners' &&
    customRole.permissions &&
    action in customRole.permissions
  ) {
    const val = customRole.permissions[action as GranularPermissionKey];
    if (typeof val === 'boolean') return val;
  }
  return ROLE_CAPABILITIES[permission].has(action);
}

export function memberCan(
  permission: MemberPermissionRole,
  overrides: Partial<Record<GranularPermissionKey, boolean>> | undefined,
  action: VaultAction,
  customRole?: CustomTeamRole | null
): boolean {
  if (action !== 'members.manageOwners' && overrides && action in overrides) {
    const val = overrides[action as GranularPermissionKey];
    if (typeof val === 'boolean') return val;
  }
  return roleCan(permission, action, customRole);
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
    customRoles?: CustomTeamRole[];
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
    const overrides =
      !isPreviewingRole && mode === 'member' ? member?.permissionOverrides : undefined;
    const customRole =
      !isPreviewingRole &&
      mode === 'member' &&
      member?.customRoleId &&
      effectivePermission !== 'owner'
        ? options?.customRoles?.find((r) => r.id === member.customRoleId) || null
        : null;
    const canEditContent = memberCan(
      effectivePermission,
      overrides,
      'content.write',
      customRole
    );
    return {
      mode,
      effectivePermission,
      actualPermission,
      member,
      authorHandle,
      isPreviewingRole,
      canPreviewRoles,
      canEditContent,
      canDeleteContent: memberCan(
        effectivePermission,
        overrides,
        'content.delete',
        customRole
      ),
      canDrawInk: memberCan(effectivePermission, overrides, 'ink.draw', customRole),
      canEditBases: memberCan(effectivePermission, overrides, 'base.edit', customRole),
      canEditCanvas: memberCan(
        effectivePermission,
        overrides,
        'canvas.edit',
        customRole
      ),
      canManageMembers: memberCan(
        effectivePermission,
        overrides,
        'members.manage',
        customRole
      ),
      canManagePermissions: memberCan(
        effectivePermission,
        overrides,
        'members.permissions',
        customRole
      ),
      canManageOwners: memberCan(
        effectivePermission,
        overrides,
        'members.manageOwners',
        customRole
      ),
      canApproveJoinRequests: memberCan(
        effectivePermission,
        overrides,
        'members.approveJoin',
        customRole
      ),
      canEditTeamSettings: memberCan(
        effectivePermission,
        overrides,
        'team.settings',
        customRole
      ),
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
  targetMember: Pick<MemberProfile, 'permission'>,
  actorCanManagePermissions = false
): boolean {
  if (actorPermission === 'owner') return true;
  if (actorPermission === 'admin' || actorCanManagePermissions) {
    return targetMember.permission !== 'owner';
  }
  return false;
}

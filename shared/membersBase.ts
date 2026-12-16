import type {
  BaseConfig,
  BasePropertyDef,
  BaseViewConfig,
  CustomTeamRole,
  FrontmatterValue,
  GranularPermissionKey,
  MemberPermissionRole,
  MemberProfile,
  MemberStatus,
  NoteFrontmatter,
  NoteSummary,
  ResolvedLocale,
  UpdateMemberPayload,
} from './types';
import { sanitizeUsernameInput } from './frontmatter';
import { GRANULAR_PERMISSION_ITEMS, memberCan, roleCan } from './permissions';
import { formatDiscordUserTag } from './teamspace';

export const MEMBERS_BASE_ID = '.kalem/members.base';
export const MEMBERS_BASE_SOURCE_FOLDER = '__kalem_members__';

export function isMembersBaseSource(
  source: string | null | undefined,
  membersBase?: BaseConfig | null
): boolean {
  const q = (source || '').trim().toLowerCase();
  if (!q) return false;
  const qNoExt = q.replace(/\.base$/i, '');
  if (
    q === MEMBERS_BASE_ID.toLowerCase() ||
    qNoExt === MEMBERS_BASE_ID.replace(/\.base$/i, '').toLowerCase() ||
    q === MEMBERS_BASE_SOURCE_FOLDER.toLowerCase() ||
    q === 'members' ||
    q === 'üyeler' ||
    q === 'uyeler'
  ) {
    return true;
  }
  if (membersBase && membersBase.name.trim().toLowerCase() === q) {
    return true;
  }
  return false;
}

export function permissionKeyToPropertyKey(key: GranularPermissionKey): string {
  return `perm_${key.replace(/\./g, '_')}`;
}

export const MEMBER_PERMISSION_PROPERTY_KEYS: string[] = GRANULAR_PERMISSION_ITEMS.map(
  (item) => permissionKeyToPropertyKey(item.key)
);

const PROPERTY_KEY_TO_PERMISSION_KEY = new Map<string, GranularPermissionKey>(
  GRANULAR_PERMISSION_ITEMS.map((item) => [permissionKeyToPropertyKey(item.key), item.key])
);

const CORE_MEMBER_FRONTMATTER_KEYS = new Set([
  'title',
  'handle',
  'permission',
  'status',
  'email',
  'color',
  'userId',
  'joinedAt',
  'role',
  'avatar',
  'icon',
  ...MEMBER_PERMISSION_PROPERTY_KEYS,
]);

export function createDefaultMembersBaseConfig(
  locale: ResolvedLocale = 'en',
  teamName?: string
): BaseConfig {
  const isEn = locale === 'en';
  const properties: BasePropertyDef[] = [
    {
      key: 'handle',
      label: isEn ? 'Username' : 'Kullanıcı Adı',
      type: 'text',
      width: 145,
    },
    {
      key: 'permission',
      label: isEn ? 'Role' : 'Rol',
      type: 'select',
      width: 130,
      options: [
        { value: 'owner', color: 'terracotta' },
        { value: 'admin', color: 'plum' },
        { value: 'editor', color: 'blue' },
        { value: 'viewer', color: 'slate' },
      ],
    },
    {
      key: 'status',
      label: isEn ? 'Status' : 'Durum',
      type: 'status',
      width: 125,
      options: [
        { value: 'active', color: 'sage', group: 'in_progress' },
        { value: 'invited', color: 'ochre', group: 'not_started' },
        { value: 'pending', color: 'blue', group: 'not_started' },
        { value: 'removed', color: 'rose', group: 'finished' },
        { value: 'archived', color: 'slate', group: 'finished' },
      ],
    },
    {
      key: 'color',
      label: isEn ? 'Cursor Color' : 'İmleç Rengi',
      type: 'select',
      width: 130,
      options: [
        { value: 'terracotta', color: 'terracotta' },
        { value: 'sage', color: 'sage' },
        { value: 'ochre', color: 'ochre' },
        { value: 'blue', color: 'blue' },
        { value: 'plum', color: 'plum' },
        { value: 'rose', color: 'crimson' },
        { value: 'slate', color: 'slate' },
      ],
    },
    {
      key: 'joinedAt',
      label: isEn ? 'Joined' : 'Katılım',
      type: 'date',
      width: 120,
    },
    {
      key: 'userId',
      label: 'User ID',
      type: 'text',
      width: 150,
    },
    ...GRANULAR_PERMISSION_ITEMS.map<BasePropertyDef>((item) => ({
      key: permissionKeyToPropertyKey(item.key),
      label: isEn ? item.labelEn : item.labelTr,
      type: 'checkbox',
      width: 155,
    })),
  ];

  const views: BaseViewConfig[] = [
    {
      id: 'members-table',
      name: isEn ? 'All Members' : 'Tüm Üyeler',
      type: 'table',
      filters: [],
      sorts: [{ property: 'permission', direction: 'asc' }],
      hiddenProperties: ['userId', ...MEMBER_PERMISSION_PROPERTY_KEYS],
      calculations: {},
      showPageIcon: false,
    },
    {
      id: 'members-permissions',
      name: isEn ? 'Permissions' : 'Yetkiler',
      type: 'table',
      filters: [],
      sorts: [{ property: 'permission', direction: 'asc' }],
      hiddenProperties: ['handle', 'status', 'color', 'joinedAt', 'userId'],
      calculations: {},
      showPageIcon: false,
    },
    {
      id: 'members-by-role',
      name: isEn ? 'By Role' : 'Role Göre',
      type: 'board',
      groupBy: 'permission',
      filters: [],
      sorts: [],
      hiddenProperties: ['userId', 'joinedAt', ...MEMBER_PERMISSION_PROPERTY_KEYS],
      calculations: {},
      showPageIcon: false,
    },
    {
      id: 'members-by-status',
      name: isEn ? 'By Status' : 'Duruma Göre',
      type: 'board',
      groupBy: 'status',
      filters: [],
      sorts: [],
      hiddenProperties: ['userId', 'joinedAt', ...MEMBER_PERMISSION_PROPERTY_KEYS],
      calculations: {},
      showPageIcon: false,
    },
    {
      id: 'members-gallery',
      name: isEn ? 'Gallery' : 'Galeri',
      type: 'gallery',
      filters: [],
      sorts: [],
      hiddenProperties: ['userId', 'joinedAt', ...MEMBER_PERMISSION_PROPERTY_KEYS],
      calculations: {},
      showPageIcon: false,
    },
    {
      id: 'members-list',
      name: isEn ? 'List' : 'Liste',
      type: 'list',
      filters: [],
      sorts: [],
      hiddenProperties: ['userId', 'joinedAt', 'color', ...MEMBER_PERMISSION_PROPERTY_KEYS],
      calculations: {},
      showPageIcon: false,
    },
  ];

  return {
    id: MEMBERS_BASE_ID,
    filePath: MEMBERS_BASE_ID,
    sourceFolder: MEMBERS_BASE_SOURCE_FOLDER,
    systemKind: 'members',
    name: teamName?.trim()
      ? isEn
        ? `${teamName.trim()} — Members`
        : `${teamName.trim()} — Üyeler`
      : isEn
        ? 'Members'
        : 'Üyeler',
    icon: 'ms:group',
    description: isEn
      ? 'Vault member directory powered by .kalem/members.json'
      : 'Bu Vault\'a özel üye veritabanı (.kalem/members.json)',
    titleLabel: isEn ? 'Display Name' : 'Ad Soyad',
    activeViewId: 'members-table',
    properties,
    views,
  };
}

export function ensureMembersBaseSystemDefaults(
  config: BaseConfig,
  locale: ResolvedLocale = 'en',
  teamName?: string,
  customRoles?: CustomTeamRole[]
): BaseConfig {
  const defaults = createDefaultMembersBaseConfig(locale, teamName);
  const existingPropKeys = new Set(config.properties.map((p) => p.key));
  const missingProps = defaults.properties.filter(
    (p) => !existingPropKeys.has(p.key)
  );
  const baseProperties =
    missingProps.length > 0 ? [...config.properties, ...missingProps] : config.properties;

  const nextProperties =
    customRoles && customRoles.length > 0
      ? baseProperties.map((prop) => {
          if (prop.key !== 'permission') return prop;
          const builtinOptions = (prop.options || []).filter((opt) =>
            ['owner', 'admin', 'editor', 'viewer'].includes(opt.value)
          );
          const customOptions = customRoles.map((r) => ({
            value: r.name,
            color: r.color || 'blue',
          }));
          return {
            ...prop,
            options: [...builtinOptions, ...customOptions],
          };
        })
      : baseProperties;

  const missingPermKeys = missingProps
    .map((p) => p.key)
    .filter((k) => MEMBER_PERMISSION_PROPERTY_KEYS.includes(k));

  const hasPermissionsView = config.views.some(
    (v) => v.id === 'members-permissions'
  );
  const defaultPermissionsView = defaults.views.find(
    (v) => v.id === 'members-permissions'
  );

  let nextViews = config.views.map((view) => {
    if (view.id === 'members-permissions' || missingPermKeys.length === 0) {
      return view;
    }
    const hidden = new Set(view.hiddenProperties || []);
    for (const k of missingPermKeys) hidden.add(k);
    return {
      ...view,
      hiddenProperties: Array.from(hidden),
    };
  });

  if (!hasPermissionsView && defaultPermissionsView) {
    const tableIdx = nextViews.findIndex((v) => v.id === 'members-table');
    if (tableIdx >= 0) {
      nextViews = [
        ...nextViews.slice(0, tableIdx + 1),
        defaultPermissionsView,
        ...nextViews.slice(tableIdx + 1),
      ];
    } else {
      nextViews = [...nextViews, defaultPermissionsView];
    }
  }

  return {
    ...config,
    properties: nextProperties,
    views: nextViews,
  };
}

export function memberToVirtualNote(
  member: MemberProfile,
  linkedNote?: NoteSummary,
  customRoles?: CustomTeamRole[]
): NoteSummary {
  const joinedIso = new Date(member.joinedAt || Date.now())
    .toISOString()
    .slice(0, 10);

  const resolvedCover =
    (linkedNote?.cover ? String(linkedNote.cover) : '') ||
    (linkedNote?.frontmatter?.cover ? String(linkedNote.frontmatter.cover) : '') ||
    (member.avatar ? String(member.avatar) : '');
  const resolvedCoverPos =
    typeof linkedNote?.frontmatter?.coverPosition === 'number'
      ? linkedNote.frontmatter.coverPosition
      : undefined;

  const matchedCustomRole =
    member.customRoleId && member.permission !== 'owner'
      ? customRoles?.find((r) => r.id === member.customRoleId) || null
      : null;

  const permissionCheckboxes: Record<string, boolean> = {};
  for (const item of GRANULAR_PERMISSION_ITEMS) {
    permissionCheckboxes[permissionKeyToPropertyKey(item.key)] = memberCan(
      member.permission,
      member.permissionOverrides,
      item.key,
      matchedCustomRole
    );
  }

  const frontmatter: NoteFrontmatter = {
    ...(member.customFields || {}),
    ...(resolvedCover ? { cover: resolvedCover } : {}),
    ...(resolvedCoverPos !== undefined ? { coverPosition: resolvedCoverPos } : {}),
    ...permissionCheckboxes,
    title: member.name,
    handle: member.handle,
    permission: matchedCustomRole ? matchedCustomRole.name : member.permission,
    status: member.status,
    email: member.email || '',
    color: member.color,
    joinedAt: joinedIso,
    userId: member.userId || '',
  };

  return {
    id: member.id,
    path: linkedNote?.path || `${MEMBERS_BASE_SOURCE_FOLDER}/${member.handle}`,
    folder: MEMBERS_BASE_SOURCE_FOLDER,
    name: member.name,
    title: member.name,
    icon: linkedNote?.icon || member.icon || 'ms:person',
    ...(resolvedCover ? { cover: resolvedCover } : {}),
    frontmatter,
    tags: [member.permission, member.status],
    outgoingLinks: linkedNote?.outgoingLinks || [],
    headings: linkedNote?.headings || [],
    excerpt: formatDiscordUserTag(member.handle, member.userId),
    wordCount: linkedNote?.wordCount || 0,
    updatedAt: linkedNote?.updatedAt || member.joinedAt || Date.now(),
    createdAt: linkedNote?.createdAt || member.joinedAt || Date.now(),
  };
}

const VALID_PERMISSIONS = new Set<MemberPermissionRole>([
  'owner',
  'admin',
  'editor',
  'viewer',
]);
const VALID_STATUSES = new Set<MemberStatus>([
  'active',
  'invited',
  'pending',
  'removed',
  'archived',
]);

export function frontmatterPatchToMemberUpdate(
  member: MemberProfile,
  patch: Partial<NoteFrontmatter>,
  customRoles?: CustomTeamRole[]
): UpdateMemberPayload {
  const payload: UpdateMemberPayload = { id: member.id };
  let customChanged = false;
  const nextCustom: Record<string, FrontmatterValue> = {
    ...(member.customFields || {}),
  };
  const rawPermPatch =
    patch.permission !== undefined ? String(patch.permission ?? '').trim() : undefined;
  const matchedPatchCustomRole =
    rawPermPatch !== undefined
      ? customRoles?.find(
          (r) =>
            r.id === rawPermPatch ||
            r.name.toLowerCase() === rawPermPatch.toLowerCase()
        ) || null
      : null;
  const nextPermissionRaw =
    rawPermPatch !== undefined
      ? matchedPatchCustomRole
        ? matchedPatchCustomRole.basePermission
        : (rawPermPatch.toLowerCase() as MemberPermissionRole)
      : member.permission;
  const effectiveRole: MemberPermissionRole = VALID_PERMISSIONS.has(nextPermissionRaw)
    ? nextPermissionRaw
    : member.permission;
  const effectiveCustomRole =
    rawPermPatch !== undefined
      ? matchedPatchCustomRole
      : member.customRoleId && effectiveRole !== 'owner'
        ? customRoles?.find((r) => r.id === member.customRoleId) || null
        : null;
  const hasExplicitPermCheckboxes = Object.keys(patch).some((k) =>
    PROPERTY_KEY_TO_PERMISSION_KEY.has(k)
  );
  const roleChanged =
    rawPermPatch !== undefined &&
    ((matchedPatchCustomRole && matchedPatchCustomRole.id !== member.customRoleId) ||
      (!matchedPatchCustomRole &&
        VALID_PERMISSIONS.has(nextPermissionRaw) &&
        (nextPermissionRaw !== member.permission || Boolean(member.customRoleId))));
  let overridesChanged = roleChanged && !hasExplicitPermCheckboxes;
  const nextOverrides: Partial<Record<GranularPermissionKey, boolean>> =
    roleChanged && !hasExplicitPermCheckboxes
      ? {}
      : {
          ...(member.permissionOverrides || {}),
        };

  for (const [key, rawVal] of Object.entries(patch)) {
    const mappedPermKey = PROPERTY_KEY_TO_PERMISSION_KEY.get(key);
    if (mappedPermKey) {
      const nextBool = Boolean(rawVal);
      const roleDefault = roleCan(effectiveRole, mappedPermKey, effectiveCustomRole);
      if (nextBool === roleDefault) {
        delete nextOverrides[mappedPermKey];
      } else {
        nextOverrides[mappedPermKey] = nextBool;
      }
      overridesChanged = true;
    } else if (key === 'title') {
      const nextName = String(rawVal ?? '').trim();
      if (nextName) payload.name = nextName;
    } else if (key === 'handle') {
      const clean = sanitizeUsernameInput(String(rawVal ?? ''));
      if (clean) payload.handle = clean;
    } else if (key === 'permission') {
      if (matchedPatchCustomRole) {
        payload.permission = matchedPatchCustomRole.basePermission;
        payload.customRoleId = matchedPatchCustomRole.id;
      } else {
        const val = String(rawVal ?? '').trim().toLowerCase() as MemberPermissionRole;
        if (VALID_PERMISSIONS.has(val)) {
          payload.permission = val;
          payload.customRoleId = '';
        }
      }
    } else if (key === 'status') {
      const val = String(rawVal ?? '').trim().toLowerCase() as MemberStatus;
      if (VALID_STATUSES.has(val)) payload.status = val;
    } else if (key === 'email') {
      payload.email = String(rawVal ?? '').trim();
    } else if (key === 'color') {
      const c = String(rawVal ?? '').trim().toLowerCase();
      if (c) payload.color = c;
    } else if (key === 'userId') {
      payload.userId = String(rawVal ?? '').trim();
    } else if (key === 'role') {
      payload.role = String(rawVal ?? '').trim();
    } else if (!CORE_MEMBER_FRONTMATTER_KEYS.has(key)) {
      if (rawVal === null || rawVal === undefined) {
        delete nextCustom[key];
      } else {
        nextCustom[key] = rawVal;
      }
      customChanged = true;
    }
  }

  if (overridesChanged) {
    payload.permissionOverrides = nextOverrides;
  }
  if (customChanged) {
    payload.customFields = nextCustom;
  }

  return payload;
}

export function isValidEmail(raw: string): boolean {
  const clean = raw.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

export function deriveNameFromEmail(email: string): string {
  const local = email.trim().split('@')[0] || 'member';
  const words = local
    .replace(/[._+-]+/g, ' ')
    .replace(/\d+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return local;
  return words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export function buildInviteEmailContent(params: {
  email: string;
  permission: MemberPermissionRole;
  inviteToken?: string;
  teamName: string;
  inviterName?: string;
  message?: string;
  locale: ResolvedLocale;
}): { subject: string; body: string; mailtoUrl: string } {
  const isEn = params.locale === 'en';
  const roleLabel = isEn
    ? params.permission === 'owner'
      ? 'Owner'
      : params.permission === 'admin'
        ? 'Admin'
        : params.permission === 'viewer'
          ? 'Viewer'
          : 'Editor'
    : params.permission === 'owner'
      ? 'Sahip (Owner)'
      : params.permission === 'admin'
        ? 'Yönetici (Admin)'
        : params.permission === 'viewer'
          ? 'İzleyici (Viewer)'
          : 'Düzenleyici (Editor)';

  const subject = isEn
    ? `Kalemlique — Invitation to "${params.teamName}" Teamspace`
    : `Kalemlique — "${params.teamName}" Teamspace Daveti`;

  const lines: string[] = isEn
    ? [
        `Hello,`,
        ``,
        `${params.inviterName ? `${params.inviterName} has invited` : 'You have been invited'} you to join the "${params.teamName}" local-first Teamspace in Kalemlique as ${roleLabel}.`,
      ]
    : [
        `Merhaba,`,
        ``,
        `${params.inviterName ? `${params.inviterName} sizi` : 'Kalemlique üzerinden'} "${params.teamName}" yerel öncelikli Teamspace çalışma alanına ${roleLabel} yetkisiyle davet etti.`,
      ];

  if (params.message?.trim()) {
    lines.push('', `"${params.message.trim()}"`);
  }

  if (params.inviteToken) {
    lines.push(
      '',
      isEn
        ? `Invite Code: ${params.inviteToken}`
        : `Davet Kodu: ${params.inviteToken}`
    );
  }

  lines.push(
    '',
    isEn ? 'How to join:' : 'Katılım adımları:',
    isEn
      ? `1. Open Kalemlique and navigate to Settings -> Saved Vaults -> Join Teamspace (ID), or open the shared "${params.teamName}" folder.`
      : `1. Kalemlique uygulamasını açın ve Ayarlar -> Kayıtlı Vaultlar -> Teamspace ID ile Katıl yolunu izleyin veya paylaşılan "${params.teamName}" klasörünü açın.`,
    isEn
      ? `2. Enter your Invite Code or verify that your email (${params.email}) is configured in Settings -> My Profile.`
      : `2. Davet Kodunuzu girin veya Ayarlar -> Profilim bölümünde e-posta adresinizin (${params.email}) tanımlı olduğunu doğrulayın.`
  );

  const body = lines.join('\n');
  const mailtoUrl = `mailto:${encodeURIComponent(params.email.trim())}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(body)}`;

  return { subject, body, mailtoUrl };
}

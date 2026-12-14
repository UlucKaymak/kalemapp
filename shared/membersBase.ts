import type {
  BaseConfig,
  BasePropertyDef,
  BaseViewConfig,
  FrontmatterValue,
  MemberPermissionRole,
  MemberProfile,
  MemberStatus,
  NoteFrontmatter,
  NoteSummary,
  ResolvedLocale,
  UpdateMemberPayload,
} from './types';
import { sanitizeUsernameInput } from './frontmatter';

export const MEMBERS_BASE_ID = '.kalem/members.base';
export const MEMBERS_BASE_SOURCE_FOLDER = '__kalem_members__';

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
]);

export function createDefaultMembersBaseConfig(
  locale: ResolvedLocale = 'tr',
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
      label: isEn ? 'Permission' : 'Yetki',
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
        { value: 'archived', color: 'slate', group: 'finished' },
      ],
    },
    {
      key: 'email',
      label: isEn ? 'Email' : 'E-posta',
      type: 'email',
      width: 210,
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
  ];

  const views: BaseViewConfig[] = [
    {
      id: 'members-table',
      name: isEn ? 'All Members' : 'Tüm Üyeler',
      type: 'table',
      filters: [],
      sorts: [{ property: 'permission', direction: 'asc' }],
      hiddenProperties: ['userId'],
      calculations: {},
      showPageIcon: false,
    },
    {
      id: 'members-by-role',
      name: isEn ? 'By Permission' : 'Yetkiye Göre',
      type: 'board',
      groupBy: 'permission',
      filters: [],
      sorts: [],
      hiddenProperties: ['userId', 'joinedAt'],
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
      hiddenProperties: ['userId', 'joinedAt'],
      calculations: {},
      showPageIcon: false,
    },
    {
      id: 'members-gallery',
      name: isEn ? 'Gallery' : 'Galeri',
      type: 'gallery',
      filters: [],
      sorts: [],
      hiddenProperties: ['userId', 'joinedAt'],
      calculations: {},
      showPageIcon: false,
    },
    {
      id: 'members-list',
      name: isEn ? 'List' : 'Liste',
      type: 'list',
      filters: [],
      sorts: [],
      hiddenProperties: ['userId', 'joinedAt', 'color'],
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

export function memberToVirtualNote(member: MemberProfile): NoteSummary {
  const joinedIso = new Date(member.joinedAt || Date.now())
    .toISOString()
    .slice(0, 10);

  const frontmatter: NoteFrontmatter = {
    ...(member.customFields || {}),
    title: member.name,
    handle: member.handle,
    permission: member.permission,
    status: member.status,
    email: member.email || '',
    color: member.color,
    joinedAt: joinedIso,
    userId: member.userId || '',
  };

  return {
    id: member.id,
    path: `${MEMBERS_BASE_SOURCE_FOLDER}/${member.handle}`,
    folder: MEMBERS_BASE_SOURCE_FOLDER,
    name: member.name,
    title: member.name,
    icon: member.icon || 'ms:person',
    frontmatter,
    tags: [member.permission, member.status],
    outgoingLinks: [],
    headings: [],
    excerpt: `@${member.handle}${member.email ? ` · ${member.email}` : ''}`,
    wordCount: 0,
    updatedAt: member.joinedAt || Date.now(),
    createdAt: member.joinedAt || Date.now(),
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
  'archived',
]);

export function frontmatterPatchToMemberUpdate(
  member: MemberProfile,
  patch: Partial<NoteFrontmatter>
): UpdateMemberPayload {
  const payload: UpdateMemberPayload = { id: member.id };
  let customChanged = false;
  const nextCustom: Record<string, FrontmatterValue> = {
    ...(member.customFields || {}),
  };

  for (const [key, rawVal] of Object.entries(patch)) {
    if (key === 'title') {
      const nextName = String(rawVal ?? '').trim();
      if (nextName) payload.name = nextName;
    } else if (key === 'handle') {
      const clean = sanitizeUsernameInput(String(rawVal ?? ''));
      if (clean) payload.handle = clean;
    } else if (key === 'permission') {
      const val = String(rawVal ?? '').trim().toLowerCase() as MemberPermissionRole;
      if (VALID_PERMISSIONS.has(val)) payload.permission = val;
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

  if (customChanged) {
    payload.customFields = nextCustom;
  }

  return payload;
}

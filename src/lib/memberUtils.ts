import type {
  MemberPermissionRole,
  MemberProfile,
  MemberStatus,
  NoteFrontmatter,
  ResolvedLocale,
} from '@shared/types';

export interface MemberColorOption {
  id: string;
  labelTr: string;
  labelEn: string;
  bg: string;
  fg: string;
  dot: string;
  textOnDot?: string;
}

export const ACCENT_MEMBER_COLOR: MemberColorOption = {
  id: 'accent',
  labelTr: 'Vurgu Rengi (Accent)',
  labelEn: 'Accent Color',
  bg: 'var(--accent-soft)',
  fg: 'var(--accent)',
  dot: 'var(--accent)',
  textOnDot: 'var(--accent-fg)',
};

export const MEMBER_COLOR_OPTIONS: MemberColorOption[] = [
  {
    id: 'terracotta',
    labelTr: 'Terracotta',
    labelEn: 'Terracotta',
    bg: 'rgba(196, 98, 63, 0.18)',
    fg: '#d47452',
    dot: '#c4623f',
  },
  {
    id: 'sage',
    labelTr: 'Adaçayı',
    labelEn: 'Sage',
    bg: 'rgba(91, 140, 108, 0.18)',
    fg: '#5e9e74',
    dot: '#5b8c6c',
  },
  {
    id: 'ochre',
    labelTr: 'Aşıboyası',
    labelEn: 'Ochre',
    bg: 'rgba(196, 146, 58, 0.18)',
    fg: '#cf9e46',
    dot: '#c4923a',
  },
  {
    id: 'blue',
    labelTr: 'Mavi',
    labelEn: 'Blue',
    bg: 'rgba(78, 134, 212, 0.18)',
    fg: '#6098e6',
    dot: '#4e86d4',
  },
  {
    id: 'plum',
    labelTr: 'Erik',
    labelEn: 'Plum',
    bg: 'rgba(148, 98, 178, 0.18)',
    fg: '#b17ad1',
    dot: '#9462b2',
  },
  {
    id: 'rose',
    labelTr: 'Gül',
    labelEn: 'Rose',
    bg: 'rgba(202, 86, 118, 0.18)',
    fg: '#db6e8c',
    dot: '#ca5676',
  },
  {
    id: 'slate',
    labelTr: 'Arduvaz',
    labelEn: 'Slate',
    bg: 'rgba(125, 137, 152, 0.2)',
    fg: '#96a3b3',
    dot: '#7d8998',
  },
];

export interface PermissionRoleMeta {
  id: MemberPermissionRole;
  labelTr: string;
  labelEn: string;
  descTr: string;
  descEn: string;
  badgeBg: string;
  badgeFg: string;
}

export const MEMBER_PERMISSION_ROLES: PermissionRoleMeta[] = [
  {
    id: 'owner',
    labelTr: 'Sahip (Owner)',
    labelEn: 'Owner',
    descTr: 'Tüm yetkilere sahip: Vault ve Teamspace ayarları, üye yönetimi ve içerik.',
    descEn: 'Full permissions: Vault & Teamspace settings, member management, and content.',
    badgeBg: 'rgba(196, 98, 63, 0.18)',
    badgeFg: '#d47452',
  },
  {
    id: 'admin',
    labelTr: 'Yönetici (Admin)',
    labelEn: 'Admin',
    descTr: 'Tüm yetkilere sahip: Üye yönetimi, Teamspace ayarları ve içerik.',
    descEn: 'Full permissions: Manage members, Teamspace settings, and all content.',
    badgeBg: 'rgba(148, 98, 178, 0.18)',
    badgeFg: '#b17ad1',
  },
  {
    id: 'editor',
    labelTr: 'Düzenleyici (Editor)',
    labelEn: 'Editor',
    descTr: 'Yazma, çizme, yeni sayfa/Base/Canvas açma ve düzenleme.',
    descEn: 'Write, draw, and create or edit pages, Bases, and Canvases.',
    badgeBg: 'rgba(78, 134, 212, 0.18)',
    badgeFg: '#6098e6',
  },
  {
    id: 'viewer',
    labelTr: 'İzleyici (Viewer)',
    labelEn: 'Viewer',
    descTr: 'Sadece okuma yetkisi (salt okunur erişim).',
    descEn: 'Read-only access (view only).',
    badgeBg: 'rgba(125, 137, 152, 0.2)',
    badgeFg: '#96a3b3',
  },
];

export function getPermissionMeta(
  permission?: MemberPermissionRole
): PermissionRoleMeta {
  return (
    MEMBER_PERMISSION_ROLES.find((r) => r.id === permission) ||
    MEMBER_PERMISSION_ROLES[2]
  );
}

export function getMemberStatusLabel(
  status: MemberStatus,
  locale: ResolvedLocale
): string {
  const isEn = locale === 'en';
  if (status === 'invited') return isEn ? 'Invited' : 'Davetli';
  if (status === 'pending') return isEn ? 'Pending' : 'Onay Bekliyor';
  if (status === 'removed') return isEn ? 'Removed' : 'Çıkarıldı';
  if (status === 'archived') return isEn ? 'Archived' : 'Arşivli';
  return isEn ? 'Active' : 'Aktif';
}

export function getMemberColorStyle(colorId?: string): MemberColorOption {
  const key = (colorId || '').trim().toLowerCase();
  if (key === 'accent') return ACCENT_MEMBER_COLOR;
  const preset = MEMBER_COLOR_OPTIONS.find((c) => c.id === key);
  if (preset) return preset;
  if (/^#[0-9a-f]{6}$/i.test(key)) {
    const r = parseInt(key.slice(1, 3), 16);
    const g = parseInt(key.slice(3, 5), 16);
    const b = parseInt(key.slice(5, 7), 16);
    return {
      id: key,
      labelTr: key.toUpperCase(),
      labelEn: key.toUpperCase(),
      bg: `rgba(${r}, ${g}, ${b}, 0.18)`,
      fg: key,
      dot: key,
    };
  }
  return MEMBER_COLOR_OPTIONS[0];
}

export function getMemberInitials(name: string): string {
  const clean = name.replace(/^@/, '').trim();
  if (!clean) return '?';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function getActiveMembers(members: MemberProfile[]): MemberProfile[] {
  return members.filter(
    (m) => m.status !== 'archived' && m.status !== 'pending'
  );
}

export function resolveMemberByRef(
  members: MemberProfile[],
  ref?: string | null
): MemberProfile | null {
  if (!ref) return null;
  const normalized = String(ref).trim().replace(/^@/, '').toLowerCase();
  if (!normalized) return null;
  return (
    members.find(
      (m) =>
        m.id.toLowerCase() === normalized ||
        m.handle.toLowerCase() === normalized ||
        m.name.toLowerCase() === normalized ||
        (m.noteId && m.noteId.toLowerCase() === normalized)
    ) || null
  );
}

export function applyAutoAuthorOnCreate(
  frontmatter: NoteFrontmatter | undefined,
  authorHandle: string,
  enabled: boolean
): NoteFrontmatter {
  const next: NoteFrontmatter = frontmatter ? { ...frontmatter } : {};
  const cleanHandle = authorHandle.trim().replace(/^@/, '').toLowerCase();
  if (!enabled || !cleanHandle) return next;
  if (!next.created_by) {
    next.created_by = cleanHandle;
  }
  if (!next.last_edited_by) {
    next.last_edited_by = cleanHandle;
  }
  return next;
}

export function applyAutoAuthorOnSave(
  frontmatter: NoteFrontmatter,
  authorHandle: string,
  enabled: boolean
): NoteFrontmatter {
  const cleanHandle = authorHandle.trim().replace(/^@/, '').toLowerCase();
  if (!enabled || !cleanHandle) return frontmatter;
  if (frontmatter.last_edited_by === cleanHandle) return frontmatter;
  return {
    ...frontmatter,
    last_edited_by: cleanHandle,
  };
}

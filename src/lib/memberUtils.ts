import type { MemberProfile, NoteFrontmatter } from '@shared/types';

export interface MemberColorOption {
  id: string;
  labelTr: string;
  labelEn: string;
  bg: string;
  fg: string;
  dot: string;
}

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

export function getMemberColorStyle(colorId?: string): MemberColorOption {
  const key = (colorId || '').trim().toLowerCase();
  return (
    MEMBER_COLOR_OPTIONS.find((c) => c.id === key) || MEMBER_COLOR_OPTIONS[0]
  );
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
        m.handle.toLowerCase() === normalized ||
        m.name.toLowerCase() === normalized ||
        m.id.toLowerCase() === normalized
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

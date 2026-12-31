import React, { useMemo } from 'react';
import type {
  BaseConfig,
  MemberProfile,
  NoteSummary,
  ResolvedLocale,
} from '@shared/types';
import {
  getNoteLinkTarget,
  normalizeNoteMatchKey,
  resolveMemberNote,
  stripInlineLinksToPlainText,
} from '@shared/frontmatter';
import { AppIcon } from '@/components/common/AppIcon';
import { useI18n } from '@/lib/i18n';
import { Calendar, TableProperties } from 'lucide-react';

export interface MentionChoice {
  kind: 'page' | 'member' | 'date' | 'base';
  id: string;
  label: string;
  subtitle: string;
  icon?: string;
}

function offsetIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function getMentionChoices(
  members: MemberProfile[],
  bases: BaseConfig[],
  query: string,
  locale: ResolvedLocale = 'tr',
  notes: NoteSummary[] = []
): MentionChoice[] {
  const isEn = locale === 'en';
  const q = query.trim().toLowerCase();
  const normQ = normalizeNoteMatchKey(query);
  const memberItems: MentionChoice[] = [];
  const baseItems: MentionChoice[] = [];
  const pageItems: MentionChoice[] = [];
  const dateMatches: MentionChoice[] = [];

  for (const m of members) {
    if (m.status === 'archived') continue;
    const hay = `${m.name} ${m.handle} ${m.role || ''}`.toLowerCase();
    if (!q || hay.includes(q)) {
      memberItems.push({
        kind: 'member',
        id: m.handle,
        label: m.name,
        subtitle: `@${m.handle}${m.role ? ` · ${m.role}` : ''}`,
        icon: m.icon,
      });
    }
  }

  for (const b of bases) {
    const hay = `${b.name} ${b.id} ${b.systemKind === 'members' ? 'members uyeler üyeler team ekip' : ''} base veritabani database`.toLowerCase();
    if (!q || hay.includes(q) || (normQ && normalizeNoteMatchKey(b.name).includes(normQ))) {
      baseItems.push({
        kind: 'base',
        id: b.id,
        label: b.systemKind === 'members' ? (isEn ? 'Members' : 'Üyeler') : b.name,
        subtitle: isEn
          ? `Base · ${b.views.length} ${b.views.length === 1 ? 'view' : 'views'}`
          : `Base · ${b.views.length} görünüm`,
        icon: b.icon,
      });
    }
  }

  const memberNoteIds = new Set<string>();
  for (const m of members) {
    if (m.status === 'archived') continue;
    const linked = resolveMemberNote(notes, m);
    if (linked) memberNoteIds.add(linked.id);
    else if (m.noteId) memberNoteIds.add(m.noteId);
  }

  for (const n of notes) {
    if (memberNoteIds.has(n.id)) continue;
    const plainTitle = stripInlineLinksToPlainText(n.title);
    const matches =
      !normQ ||
      normalizeNoteMatchKey(plainTitle).includes(normQ) ||
      normalizeNoteMatchKey(n.title).includes(normQ) ||
      normalizeNoteMatchKey(n.name).includes(normQ) ||
      normalizeNoteMatchKey(n.id).includes(normQ) ||
      normalizeNoteMatchKey(n.folder).includes(normQ);
    if (matches) {
      pageItems.push({
        kind: 'page',
        id: getNoteLinkTarget(n),
        label: plainTitle || n.name,
        subtitle: n.folder || (isEn ? 'Page · Root Vault' : 'Sayfa · Kök Vault'),
        icon: n.icon,
      });
    }
  }

  const today = offsetIso(0);
  const tomorrow = offsetIso(1);
  const nextWeek = offsetIso(7);
  const dateItems: MentionChoice[] = [
    { kind: 'date', id: today, label: isEn ? 'Today' : 'Bugün', subtitle: today },
    { kind: 'date', id: tomorrow, label: isEn ? 'Tomorrow' : 'Yarın', subtitle: tomorrow },
    { kind: 'date', id: nextWeek, label: isEn ? 'Next Week' : 'Gelecek Hafta', subtitle: nextWeek },
  ];

  if (/^\d{4}-\d{2}-\d{2}$/.test(q)) {
    dateMatches.push({
      kind: 'date',
      id: q,
      label: q,
      subtitle: isEn ? 'Custom Date' : 'Özel Tarih',
    });
  } else {
    for (const d of dateItems) {
      if (
        !q ||
        d.label.toLowerCase().includes(q) ||
        d.id.includes(q) ||
        'tarih date bugun yarin today tomorrow next week'.includes(q)
      ) {
        dateMatches.push(d);
      }
    }
  }

  if (!q) {
    return [
      ...pageItems.slice(0, 5),
      ...baseItems.slice(0, 3),
      ...memberItems.slice(0, 3),
      ...dateMatches.slice(0, 3),
    ].slice(0, 14);
  }

  return [
    ...pageItems.slice(0, 6),
    ...baseItems.slice(0, 3),
    ...memberItems.slice(0, 3),
    ...dateMatches.slice(0, 2),
  ].slice(0, 14);
}

interface MentionPopupProps {
  members: MemberProfile[];
  bases: BaseConfig[];
  notes?: NoteSummary[];
  query: string;
  position: { top: number; left: number };
  selectedIndex: number;
  allowInlineBase?: boolean;
  onSelect: (choice: MentionChoice, options?: { embedInline?: boolean }) => void;
  onHoverIndex: (index: number) => void;
}

export const MentionPopup: React.FC<MentionPopupProps> = ({
  members,
  bases,
  notes = [],
  query,
  position,
  selectedIndex,
  allowInlineBase = false,
  onSelect,
  onHoverIndex,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const choices = useMemo(
    () => getMentionChoices(members, bases, query, locale, notes),
    [members, bases, notes, query, locale]
  );
  const hasBaseChoice = allowInlineBase && choices.some((c) => c.kind === 'base');

  const clampedLeft = Math.min(position.left, window.innerWidth - 320);
  const clampedTop = Math.min(position.top + 8, window.innerHeight - 310);

  return (
    <div
      className="fixed z-50 w-[295px] max-h-[300px] overflow-y-auto rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1"
      style={{
        top: Math.max(12, clampedTop),
        left: Math.max(12, clampedLeft),
        boxShadow: 'var(--shadow-lg)',
      }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between">
        <span>
          {isEn ? 'Page, Member, Base, or Date' : 'Sayfa, Üye, Base veya Tarih'}
        </span>
        <span className="font-mono-code text-[var(--text-secondary)]">@{query}</span>
      </div>

      {choices.length === 0 ? (
        <div className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">
          {isEn ? 'No matching results found.' : 'Eşleşen sonuç bulunamadı.'}
        </div>
      ) : (
        choices.map((choice, idx) => {
          const isActive = idx === selectedIndex;
          return (
            <div
              key={`${choice.kind}:${choice.id}`}
              onClick={() => onSelect(choice)}
              onMouseEnter={() => onHoverIndex(idx)}
              role="option"
              aria-selected={isActive}
              className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left transition cursor-pointer outline-none ${
                isActive
                  ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
              }`}
            >
              <span className="w-6 h-6 rounded-md bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] flex items-center justify-center text-xs shrink-0">
                {choice.kind === 'date' ? (
                  <Calendar size={12} className="text-[var(--text-secondary)]" />
                ) : (
                  <AppIcon
                    icon={choice.icon}
                    fallback={
                      choice.kind === 'base'
                        ? 'database'
                        : choice.kind === 'page'
                          ? 'file-text'
                          : 'user'
                    }
                    size={12}
                    className="text-[var(--text-secondary)]"
                  />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                  {choice.label}
                </div>
                <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                  {choice.subtitle}
                </div>
              </div>
              {allowInlineBase && choice.kind === 'base' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(choice, { embedInline: true });
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[var(--accent)]/45 bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent)] hover:text-[var(--accent-fg)] text-[10px] font-medium transition cursor-pointer shrink-0"
                  title={
                    isEn
                      ? 'Embed as Inline Base (Shift+Enter)'
                      : 'Inline Base olarak göm (Shift+Enter)'
                  }
                >
                  <TableProperties size={10.5} />
                  <span>{isEn ? 'Inline' : 'Inline'}</span>
                </button>
              )}
            </div>
          );
        })
      )}

      {hasBaseChoice && (
        <div className="mt-1 pt-1 px-2 border-t border-[var(--vsc-border)] flex items-center justify-between text-[10px] text-[var(--text-muted)]">
          <span>{isEn ? '↵ Link' : '↵ Bağla'}</span>
          <span>{isEn ? '⇧↵ Embed Inline Base' : '⇧↵ Inline Base Göm'}</span>
        </div>
      )}
    </div>
  );
};

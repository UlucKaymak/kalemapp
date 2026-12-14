import React, { useMemo } from 'react';
import type { BaseConfig, MemberProfile, ResolvedLocale } from '@shared/types';
import { AppIcon } from '@/components/common/AppIcon';
import { useI18n } from '@/lib/i18n';
import { Calendar } from 'lucide-react';

export interface MentionChoice {
  kind: 'member' | 'date' | 'base';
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
  locale: ResolvedLocale = 'tr'
): MentionChoice[] {
  const isEn = locale === 'en';
  const q = query.trim().toLowerCase();
  const list: MentionChoice[] = [];

  for (const m of members) {
    if (m.status === 'archived') continue;
    const hay = `${m.name} ${m.handle} ${m.role || ''}`.toLowerCase();
    if (!q || hay.includes(q)) {
      list.push({
        kind: 'member',
        id: m.handle,
        label: m.name,
        subtitle: `@${m.handle}${m.role ? ` · ${m.role}` : ''}`,
        icon: m.icon,
      });
    }
  }

  for (const b of bases) {
    const hay = `${b.name} ${b.id} base veritabani database`.toLowerCase();
    if (!q || hay.includes(q)) {
      list.push({
        kind: 'base',
        id: b.id,
        label: b.name,
        subtitle: isEn
          ? `Base · ${b.views.length} ${b.views.length === 1 ? 'view' : 'views'}`
          : `Base · ${b.views.length} görünüm`,
        icon: b.icon,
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
    list.push({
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
        list.push(d);
      }
    }
  }

  return list.slice(0, 12);
}

interface MentionPopupProps {
  members: MemberProfile[];
  bases: BaseConfig[];
  query: string;
  position: { top: number; left: number };
  selectedIndex: number;
  onSelect: (choice: MentionChoice) => void;
  onHoverIndex: (index: number) => void;
}

export const MentionPopup: React.FC<MentionPopupProps> = ({
  members,
  bases,
  query,
  position,
  selectedIndex,
  onSelect,
  onHoverIndex,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const choices = useMemo(
    () => getMentionChoices(members, bases, query, locale),
    [members, bases, query, locale]
  );

  const clampedLeft = Math.min(position.left, window.innerWidth - 300);
  const clampedTop = Math.min(position.top + 8, window.innerHeight - 300);

  return (
    <div
      className="fixed z-50 w-[270px] max-h-[290px] overflow-y-auto rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1"
      style={{
        top: Math.max(12, clampedTop),
        left: Math.max(12, clampedLeft),
        boxShadow: 'var(--shadow-lg)',
      }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between">
        <span>{isEn ? 'Member, Base, or Date' : 'Üye, Base veya Tarih'}</span>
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
            <button
              key={`${choice.kind}:${choice.id}`}
              type="button"
              onClick={() => onSelect(choice)}
              onMouseEnter={() => onHoverIndex(idx)}
              className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-left transition cursor-pointer outline-none ${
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
                    fallback={choice.kind === 'base' ? 'database' : 'user'}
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
            </button>
          );
        })
      )}
    </div>
  );
};

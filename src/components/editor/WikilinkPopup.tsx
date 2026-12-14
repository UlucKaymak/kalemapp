import React, { useMemo } from 'react';
import type { BaseConfig, NoteSummary, ResolvedLocale } from '@shared/types';
import {
  normalizeNoteMatchKey,
  resolveBaseByTarget,
  resolveNoteByTarget,
  stripInlineLinksToPlainText,
} from '@shared/frontmatter';
import { AppIcon } from '@/components/common/AppIcon';
import { LinkTypeIcon } from '@/components/common/LinkTypeIcon';
import { useI18n } from '@/lib/i18n';
import { PlusCircle } from 'lucide-react';

export interface WikilinkHeadingItem {
  level: number;
  text: string;
}

export interface WikilinkChoice {
  target: string;
  heading?: string;
  label: string;
  subtitle: string;
  icon?: string;
  isBase?: boolean;
  isHeading?: boolean;
  isNew?: boolean;
}

export function getWikilinkChoices(
  notes: NoteSummary[],
  bases: BaseConfig[],
  query: string,
  locale: ResolvedLocale = 'tr',
  headings: WikilinkHeadingItem[] = []
): WikilinkChoice[] {
  const isEn = locale === 'en';
  const trimmedQuery = query.trim();

  // In-page Table of Contents / Heading jump: `[[#...`
  if (trimmedQuery.startsWith('#')) {
    const headingQuery = normalizeNoteMatchKey(trimmedQuery.slice(1));
    const matchedHeadings = headings
      .filter((h) => !headingQuery || normalizeNoteMatchKey(h.text).includes(headingQuery))
      .slice(0, 12)
      .map<WikilinkChoice>((h) => ({
        target: '',
        heading: h.text,
        label: h.text,
        subtitle: isEn
          ? `In-page section · H${h.level}`
          : `Sayfa içi bölüm · H${h.level}`,
        isHeading: true,
      }));
    if (matchedHeadings.length > 0) return matchedHeadings;
    const rawHeading = trimmedQuery.slice(1).trim();
    if (rawHeading) {
      return [
        {
          target: '',
          heading: rawHeading,
          label: rawHeading,
          subtitle: isEn ? 'Jump to in-page heading' : 'Sayfa içi başlığa git',
          isHeading: true,
        },
      ];
    }
    return [];
  }

  const q = normalizeNoteMatchKey(query);

  const matchedBases = bases
    .filter(
      (b) =>
        !q ||
        normalizeNoteMatchKey(b.name).includes(q) ||
        normalizeNoteMatchKey(b.id).includes(q) ||
        'base'.includes(q)
    )
    .map<WikilinkChoice>((b) => ({
      target: b.id,
      label: b.name,
      subtitle: isEn
        ? `Base · ${b.views.length} ${b.views.length === 1 ? 'view' : 'views'}`
        : `Base · ${b.views.length} görünüm`,
      icon: b.icon,
      isBase: true,
    }));

  const matchedNotes = notes
    .filter(
      (n) =>
        !q ||
        normalizeNoteMatchKey(stripInlineLinksToPlainText(n.title)).includes(q) ||
        normalizeNoteMatchKey(n.title).includes(q) ||
        normalizeNoteMatchKey(n.name).includes(q) ||
        normalizeNoteMatchKey(n.folder).includes(q)
    )
    .slice(0, 8)
    .map<WikilinkChoice>((n) => ({
      target: n.name,
      label: stripInlineLinksToPlainText(n.title) || n.name,
      subtitle: n.folder || (isEn ? 'Root Vault' : 'Kök Vault'),
      icon: n.icon,
    }));

  const matched = [...matchedBases, ...matchedNotes].slice(0, 10);

  if (
    q &&
    !resolveBaseByTarget(bases, query) &&
    !resolveNoteByTarget(notes, query)
  ) {
    matched.push({
      target: query.trim(),
      label: isEn
        ? `Create link "${query.trim()}"`
        : `"${query.trim()}" bağlantısı oluştur`,
      subtitle: isEn
        ? 'Creates a new note when clicked'
        : 'Tıklandığında yeni not oluşturulur',
      isNew: true,
    });
  }

  return matched;
}

interface WikilinkPopupProps {
  notes: NoteSummary[];
  bases: BaseConfig[];
  headings?: WikilinkHeadingItem[];
  query: string;
  position: { top: number; left: number };
  selectedIndex: number;
  onSelect: (choice: WikilinkChoice) => void;
  onHoverIndex: (index: number) => void;
}

export const WikilinkPopup: React.FC<WikilinkPopupProps> = ({
  notes,
  bases,
  headings = [],
  query,
  position,
  selectedIndex,
  onSelect,
  onHoverIndex,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const choices = useMemo(
    () => getWikilinkChoices(notes, bases, query, locale, headings),
    [notes, bases, query, locale, headings]
  );

  const clampedLeft = Math.min(position.left, window.innerWidth - 300);
  const clampedTop = Math.min(position.top + 8, window.innerHeight - 280);

  return (
    <div
      className="fixed z-50 w-[285px] max-h-[260px] overflow-y-auto rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1"
      style={{
        top: Math.max(12, clampedTop),
        left: Math.max(12, clampedLeft),
        boxShadow: 'var(--shadow-lg)',
      }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between">
        <span>
          {query.trim().startsWith('#')
            ? isEn
              ? 'Page Sections'
              : 'Sayfa Bölümleri'
            : isEn
              ? 'Link Note'
              : 'Not Bağla'}
        </span>
        <span className="font-mono-code text-[var(--accent)]">[[{query}]]</span>
      </div>

      {choices.length === 0 ? (
        <div className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">
          {isEn ? 'Type a note name to link...' : 'Bağlanacak not adı yaz...'}
        </div>
      ) : (
        choices.map((choice, idx) => {
          const isActive = idx === selectedIndex;
          return (
            <button
              key={`${choice.target}-${idx}`}
              type="button"
              onClick={() => onSelect(choice)}
              onMouseEnter={() => onHoverIndex(idx)}
              className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-[4px] text-left transition cursor-pointer ${
                isActive
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <span className="w-6 h-6 rounded-md bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] flex items-center justify-center text-xs shrink-0">
                {choice.isHeading ? (
                  <LinkTypeIcon kind="toc" size={13} className="text-[var(--accent)]" />
                ) : choice.isNew ? (
                  <PlusCircle size={14} className="text-[var(--text-secondary)]" />
                ) : (
                  <AppIcon
                    icon={choice.icon}
                    fallback={choice.isBase ? 'database' : 'file-text'}
                    size={13}
                    className="text-[var(--text-secondary)]"
                  />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                  {choice.label}
                </div>
                <div className="text-[10px] text-[var(--text-muted)] truncate">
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

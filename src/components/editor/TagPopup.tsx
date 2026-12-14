import React, { useMemo } from 'react';
import type { NoteSummary } from '@shared/types';
import { useI18n } from '@/lib/i18n';
import { Hash, Plus } from 'lucide-react';

export interface TagChoice {
  tag: string;
  count: number;
  isNew?: boolean;
}

export function getTagChoices(notes: NoteSummary[], query: string): TagChoice[] {
  const counts = new Map<string, number>();
  for (const n of notes) {
    for (const rawTag of n.tags) {
      const normalized = rawTag.replace(/^#/, '').trim().toLowerCase();
      if (!normalized) continue;
      counts.set(normalized, (counts.get(normalized) || 0) + 1);
    }
  }

  const q = query.replace(/^#/, '').trim().toLowerCase();
  const matched: TagChoice[] = Array.from(counts.entries())
    .filter(([tag]) => !q || tag.includes(q))
    .sort((a, b) => {
      // Exact prefix matches first, then higher usage count, then alphabetical
      const aStarts = q && a[0].startsWith(q) ? 1 : 0;
      const bStarts = q && b[0].startsWith(q) ? 1 : 0;
      if (aStarts !== bStarts) return bStarts - aStarts;
      return b[1] - a[1] || a[0].localeCompare(b[0], 'tr');
    })
    .slice(0, 10)
    .map(([tag, count]) => ({ tag, count }));

  if (
    q &&
    /[a-zA-ZğüşöçıİĞÜŞÖÇ]/.test(q) &&
    !q.startsWith('/') &&
    !q.endsWith('/') &&
    !counts.has(q)
  ) {
    matched.unshift({ tag: q, count: 0, isNew: true });
  }

  return matched;
}

interface TagPopupProps {
  notes: NoteSummary[];
  query: string;
  position: { top: number; left: number };
  selectedIndex: number;
  onSelect: (choice: TagChoice) => void;
  onHoverIndex: (index: number) => void;
  zIndexClass?: string;
}

export const TagPopup: React.FC<TagPopupProps> = ({
  notes,
  query,
  position,
  selectedIndex,
  onSelect,
  onHoverIndex,
  zIndexClass = 'z-50',
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const choices = useMemo(() => getTagChoices(notes, query), [notes, query]);

  const clampedLeft = Math.min(position.left, window.innerWidth - 260);
  const clampedTop = Math.min(position.top + 8, window.innerHeight - 280);

  return (
    <div
      className={`fixed ${zIndexClass} w-[240px] max-h-[260px] overflow-y-auto rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 select-none`}
      style={{
        top: Math.max(12, clampedTop),
        left: Math.max(12, clampedLeft),
        boxShadow: 'var(--shadow-lg)',
      }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between">
        <span>{isEn ? 'Tag' : 'Etiket'}</span>
        <span className="italic text-[var(--accent)]">#{query}</span>
      </div>

      {choices.length === 0 ? (
        <div className="px-3 py-3.5 text-center text-xs text-[var(--text-muted)]">
          {isEn ? 'Keep typing a tag...' : 'Etiket yazmaya devam et...'}
        </div>
      ) : (
        choices.map((choice, idx) => {
          const isActive = idx === selectedIndex;
          return (
            <button
              key={`${choice.isNew ? 'new:' : 'tag:'}${choice.tag}`}
              type="button"
              onClick={() => onSelect(choice)}
              onMouseEnter={() => onHoverIndex(idx)}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left transition cursor-pointer outline-none ${
                isActive
                  ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                {choice.isNew ? (
                  <Plus size={12} className="text-[var(--accent)] shrink-0" />
                ) : (
                  <Hash size={12} className="text-[var(--accent)] shrink-0" />
                )}
                <span className="text-xs italic truncate">
                  {choice.isNew ? `#${choice.tag}` : choice.tag}
                </span>
              </span>
              <span className="text-[10.5px] font-mono-code text-[var(--text-muted)] shrink-0">
                {choice.isNew ? (isEn ? 'New' : 'Yeni') : choice.count}
              </span>
            </button>
          );
        })
      )}
    </div>
  );
};

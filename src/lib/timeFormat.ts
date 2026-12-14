import type { ResolvedLocale } from '@shared/types';

/**
 * Formats a timestamp into a compact Notion-style relative "Edited X ago" label.
 *
 * Examples (EN): "Edited just now", "Edited 5m ago", "Edited 15h ago", "Edited 3d ago", "Edited Dec 4"
 * Examples (TR): "Az önce düzenlendi", "5 dk önce düzenlendi", "15 sa önce düzenlendi", "3 gün önce düzenlendi", "Düzenleme: 4 Ara"
 */
export function formatEditedAgo(
  timestampMs: number | undefined | null,
  nowMs: number = Date.now(),
  locale: ResolvedLocale = 'en'
): string {
  if (!timestampMs || !Number.isFinite(timestampMs) || timestampMs <= 0) {
    return '';
  }

  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  const isTr = locale === 'tr';

  if (diffSec < 60) {
    return isTr ? 'Az önce düzenlendi' : 'Edited just now';
  }

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return isTr ? `${diffMin} dk önce düzenlendi` : `Edited ${diffMin}m ago`;
  }

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return isTr ? `${diffHours} sa önce düzenlendi` : `Edited ${diffHours}h ago`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) {
    return isTr ? `${diffDays} gün önce düzenlendi` : `Edited ${diffDays}d ago`;
  }

  const editedDate = new Date(timestampMs);
  const nowDate = new Date(nowMs);
  const sameYear = editedDate.getFullYear() === nowDate.getFullYear();

  const formattedDate = new Intl.DateTimeFormat(isTr ? 'tr-TR' : 'en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(editedDate);

  return isTr ? `Düzenleme: ${formattedDate}` : `Edited ${formattedDate}`;
}

/**
 * Formats a detailed tooltip for the "Edited X ago" label (exact date/time + optional editor handle).
 */
export function formatEditedTooltip(
  timestampMs: number | undefined | null,
  locale: ResolvedLocale = 'en',
  editedBy?: string | null
): string {
  if (!timestampMs || !Number.isFinite(timestampMs) || timestampMs <= 0) {
    return '';
  }
  const isTr = locale === 'tr';
  const full = new Intl.DateTimeFormat(isTr ? 'tr-TR' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(timestampMs));
  const cleanBy = editedBy?.trim();
  const bySuffix = cleanBy
    ? ` · ${cleanBy.startsWith('@') ? cleanBy : `@${cleanBy}`}`
    : '';
  return isTr
    ? `Son düzenleme: ${full}${bySuffix}`
    : `Last edited: ${full}${bySuffix}`;
}

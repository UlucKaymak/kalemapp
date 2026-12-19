import React, { useMemo } from 'react';
import type {
  BaseConfig,
  CanvasSummary,
  MemberProfile,
  NoteSummary,
  ResolvedLocale,
} from '@shared/types';
import {
  normalizeNoteMatchKey,
  resolveBaseByTarget,
  resolveCanvasByTarget,
  resolveNoteByTarget,
  stripInlineLinksToPlainText,
} from '@shared/frontmatter';
import { AppIcon, isNoteEmpty } from '@/components/common/AppIcon';
import { LinkTypeIcon } from '@/components/common/LinkTypeIcon';
import { useI18n } from '@/lib/i18n';
import { PlusCircle, TableProperties } from 'lucide-react';

export const TREE_DRAG_MIME = 'application/x-kalem-tree-item';

export interface DroppedTreeItemPayload {
  type: 'note' | 'base' | 'canvas' | 'file' | 'folder';
  id: string;
  path?: string;
  name?: string;
}

/**
 * Resolves TipTap WikilinkNode attributes for a file/note/base/canvas dragged
 * from the left sidebar file browser into an editor.
 */
export function resolveTreeItemDropWikilinkAttrs(
  payload: DroppedTreeItemPayload,
  notes: NoteSummary[],
  bases: BaseConfig[],
  canvases: Pick<CanvasSummary, 'id' | 'name' | 'folder' | 'path'>[] = [],
  locale: ResolvedLocale = 'tr'
): { target: string; label: string } | null {
  if (!payload || !payload.id || payload.type === 'folder') return null;

  if (payload.type === 'base') {
    const foundBase =
      bases.find((b) => b.id === payload.id) ||
      resolveBaseByTarget(bases, payload.id);
    if (foundBase) {
      const label =
        foundBase.systemKind === 'members'
          ? locale === 'en'
            ? 'Members'
            : 'Üyeler'
          : foundBase.name;
      return { target: foundBase.id, label };
    }
    const fallbackLabel = (
      payload.name ||
      payload.id.split('/').pop() ||
      payload.id
    ).replace(/\.base$/i, '');
    return { target: payload.id, label: fallbackLabel };
  }

  if (payload.type === 'canvas') {
    const foundCanvas =
      canvases.find((c) => c.id === payload.id) ||
      resolveCanvasByTarget(canvases, payload.id);
    if (foundCanvas) {
      const key = normalizeNoteMatchKey(foundCanvas.name);
      const dupCount = canvases.filter(
        (c) => normalizeNoteMatchKey(c.name) === key
      ).length;
      const target =
        dupCount > 1
          ? foundCanvas.id.replace(/\.canvas$/i, '')
          : foundCanvas.name;
      return {
        target,
        label: foundCanvas.name.replace(/\.canvas$/i, ''),
      };
    }
    const rawNoExt = payload.id.replace(/\.canvas$/i, '');
    const fallbackLabel = (
      payload.name ||
      rawNoExt.split('/').pop() ||
      rawNoExt
    ).replace(/\.canvas$/i, '');
    return { target: rawNoExt, label: fallbackLabel };
  }

  if (payload.type === 'file') {
    const label = payload.name || payload.id.split('/').pop() || payload.id;
    return { target: payload.id, label };
  }

  // payload.type === 'note'
  const foundNote =
    notes.find((n) => n.id === payload.id) ||
    resolveNoteByTarget(notes, payload.id);
  if (foundNote) {
    const key = normalizeNoteMatchKey(foundNote.name);
    const dupCount = notes.filter(
      (n) => normalizeNoteMatchKey(n.name) === key
    ).length;
    const target =
      dupCount > 1 ? foundNote.id.replace(/\.md$/i, '') : foundNote.name;
    const label = stripInlineLinksToPlainText(foundNote.title) || foundNote.name;
    return { target, label };
  }
  const rawNoExt = payload.id.replace(/\.md$/i, '');
  const fallbackLabel = payload.name || rawNoExt.split('/').pop() || rawNoExt;
  return { target: rawNoExt, label: fallbackLabel };
}

export interface WikilinkHeadingItem {
  level: number;
  text: string;
}

export interface WikilinkChoice {
  target: string;
  heading?: string;
  alias?: string;
  label: string;
  subtitle: string;
  icon?: string;
  isBase?: boolean;
  isCanvas?: boolean;
  isHeading?: boolean;
  isMember?: boolean;
  isNew?: boolean;
  isEmpty?: boolean;
}

/**
 * Resolves the TipTap WikilinkNode attributes to insert when a popup choice is picked.
 * Ensures "Create link ..." UI prompt text on `isNew` items never leaks into the inserted link label.
 */
export function resolveWikilinkInsertAttrs(choice: WikilinkChoice): {
  target: string;
  heading?: string;
  label: string;
} {
  if (choice.isHeading) {
    return {
      target: choice.target,
      heading: choice.heading,
      label: choice.alias || choice.heading || choice.label || choice.target,
    };
  }
  if (choice.isNew) {
    return {
      target: choice.target,
      heading: choice.heading,
      label:
        choice.alias ||
        (choice.heading ? `${choice.target}#${choice.heading}` : choice.target),
    };
  }
  if (choice.alias) {
    return {
      target: choice.target,
      heading: choice.heading,
      label: choice.alias,
    };
  }
  if (choice.heading) {
    return {
      target: choice.target,
      heading: choice.heading,
      label: `${choice.target}#${choice.heading}`,
    };
  }
  return {
    target: choice.target,
    heading: choice.heading,
    label: choice.label || choice.target,
  };
}

export function getWikilinkChoices(
  notes: NoteSummary[],
  bases: BaseConfig[],
  query: string,
  locale: ResolvedLocale = 'tr',
  headings: WikilinkHeadingItem[] = [],
  members: Pick<MemberProfile, 'id' | 'name' | 'handle' | 'role' | 'noteId'>[] = [],
  canvases: Pick<CanvasSummary, 'id' | 'name' | 'folder' | 'path'>[] = []
): WikilinkChoice[] {
  const isEn = locale === 'en';
  const pipeIdx = query.indexOf('|');
  const rawTargetAndHeading = pipeIdx >= 0 ? query.slice(0, pipeIdx) : query;
  const aliasQuery = pipeIdx >= 0 ? query.slice(pipeIdx + 1).trim() : '';
  const trimmedTargetAndHeading = rawTargetAndHeading.trim();

  // In-page Table of Contents / Heading jump: `[[#...`
  if (trimmedTargetAndHeading.startsWith('#')) {
    const headingQuery = normalizeNoteMatchKey(trimmedTargetAndHeading.slice(1));
    const matchedHeadings = headings
      .filter((h) => !headingQuery || normalizeNoteMatchKey(h.text).includes(headingQuery))
      .slice(0, 12)
      .map<WikilinkChoice>((h) => ({
        target: '',
        heading: h.text,
        alias: aliasQuery || undefined,
        label: aliasQuery || h.text,
        subtitle: isEn
          ? `In-page section · H${h.level}`
          : `Sayfa içi bölüm · H${h.level}`,
        isHeading: true,
      }));
    if (matchedHeadings.length > 0) return matchedHeadings;
    const rawHeading = trimmedTargetAndHeading.slice(1).trim();
    if (rawHeading) {
      return [
        {
          target: '',
          heading: rawHeading,
          alias: aliasQuery || undefined,
          label: aliasQuery || rawHeading,
          subtitle: isEn ? 'Jump to in-page heading' : 'Sayfa içi başlığa git',
          isHeading: true,
        },
      ];
    }
    return [];
  }

  const hashIdx = rawTargetAndHeading.indexOf('#');
  const pageQuery =
    hashIdx >= 0 ? rawTargetAndHeading.slice(0, hashIdx) : rawTargetAndHeading;
  const headingQuery =
    hashIdx >= 0 ? rawTargetAndHeading.slice(hashIdx + 1).trim() : '';

  const q = normalizeNoteMatchKey(pageQuery);

  // Detect duplicate note names across folders so we can disambiguate with folder path
  const nameCounts = new Map<string, number>();
  for (const n of notes) {
    const key = normalizeNoteMatchKey(n.name);
    if (key) nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
  }

  const matchedBases = bases
    .filter(
      (b) =>
        !q ||
        normalizeNoteMatchKey(b.name).includes(q) ||
        normalizeNoteMatchKey(b.id).includes(q) ||
        (b.systemKind === 'members' &&
          ('members'.includes(q) || 'uyeler'.includes(q) || 'üyeler'.includes(q))) ||
        'base'.includes(q)
    )
    .map<WikilinkChoice>((b) => {
      const baseLabel =
        b.systemKind === 'members' ? (isEn ? 'Members' : 'Üyeler') : b.name;
      return {
        target: b.id,
        heading: headingQuery || undefined,
        alias: aliasQuery || undefined,
        label:
          aliasQuery ||
          (headingQuery ? `${baseLabel} › ${headingQuery}` : baseLabel),
        subtitle: isEn
          ? `Base · ${b.views.length} ${b.views.length === 1 ? 'view' : 'views'}`
          : `Base · ${b.views.length} görünüm`,
        icon: b.icon,
        isBase: true,
      };
    });

  const matchedCanvases = canvases
    .filter((c) => {
      const cleanName = c.name.replace(/\.canvas$/i, '');
      return (
        !q ||
        normalizeNoteMatchKey(cleanName).includes(q) ||
        normalizeNoteMatchKey(c.id).includes(q) ||
        normalizeNoteMatchKey(c.folder).includes(q) ||
        'canvas'.includes(q)
      );
    })
    .map<WikilinkChoice>((c) => {
      const cleanName = c.name.replace(/\.canvas$/i, '');
      const key = normalizeNoteMatchKey(c.name);
      const dupCount = canvases.filter((x) => normalizeNoteMatchKey(x.name) === key).length;
      const target = dupCount > 1 ? c.id.replace(/\.canvas$/i, '') : cleanName;
      return {
        target,
        heading: headingQuery || undefined,
        alias: aliasQuery || undefined,
        label: aliasQuery || (headingQuery ? `${cleanName} › ${headingQuery}` : cleanName),
        subtitle: c.folder ? `${c.folder} · Canvas` : 'Canvas',
        icon: 'layers',
        isCanvas: true,
      };
    });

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
    .map<WikilinkChoice>((n) => {
      const isCanvas =
        n.id.toLowerCase().endsWith('.canvas') ||
        n.name.toLowerCase().endsWith('.canvas');
      const rawLabel = stripInlineLinksToPlainText(n.title) || n.name;
      const cleanLabel = isCanvas ? rawLabel.replace(/\.canvas$/i, '') : rawLabel;
      const nameKey = normalizeNoteMatchKey(n.name);
      const isDuplicateName = (nameCounts.get(nameKey) || 0) > 1;
      const noteTarget = isDuplicateName ? n.id.replace(/\.md$/i, '') : n.name;
      return {
        target: noteTarget,
        heading: headingQuery || undefined,
        alias: aliasQuery || undefined,
        label:
          aliasQuery ||
          (headingQuery ? `${cleanLabel} › ${headingQuery}` : cleanLabel),
        subtitle: isCanvas
          ? n.folder
            ? `${n.folder} · Canvas`
            : 'Canvas'
          : n.folder || (isEn ? 'Root Vault' : 'Kök Vault'),
        icon: n.icon || (isCanvas ? 'layers' : undefined),
        isEmpty: !isCanvas && isNoteEmpty(n),
      };
    });

  const matchedMembers = q
    ? members
        .filter((m) => {
          const nameKey = normalizeNoteMatchKey(m.name);
          const handleKey = normalizeNoteMatchKey(m.handle);
          const alreadyListed = matchedNotes.some(
            (n) =>
              normalizeNoteMatchKey(n.target) === nameKey ||
              normalizeNoteMatchKey(n.label) === nameKey
          );
          if (alreadyListed) return false;
          return nameKey.includes(q) || handleKey.includes(q);
        })
        .slice(0, 4)
        .map<WikilinkChoice>((m) => ({
          target: m.name,
          alias: aliasQuery || undefined,
          label: aliasQuery || m.name,
          subtitle: m.role
            ? `@${m.handle} · ${m.role}`
            : `@${m.handle} · ${isEn ? 'Member' : 'Üye'}`,
          icon: 'user',
          isMember: true,
        }))
    : [];

  const matched = !q
    ? [
        ...matchedBases.slice(0, 3),
        ...matchedCanvases.slice(0, 3),
        ...matchedNotes.slice(0, 6),
      ].slice(0, 12)
    : [...matchedBases, ...matchedCanvases, ...matchedNotes, ...matchedMembers].slice(0, 12);

  const exactMember = q
    ? members.some(
        (m) =>
          normalizeNoteMatchKey(m.name) === q ||
          normalizeNoteMatchKey(m.handle) === q
      )
    : false;

  if (
    q &&
    !resolveBaseByTarget(bases, pageQuery) &&
    !resolveNoteByTarget(notes, pageQuery) &&
    !resolveCanvasByTarget(canvases, pageQuery) &&
    !exactMember
  ) {
    const cleanTarget = pageQuery.trim();
    const displayTarget = headingQuery ? `${cleanTarget}#${headingQuery}` : cleanTarget;
    matched.push({
      target: cleanTarget,
      heading: headingQuery || undefined,
      alias: aliasQuery || undefined,
      label: isEn
        ? `Create "${displayTarget}"`
        : `"${displayTarget}" oluştur ve bağla`,
      subtitle: isEn
        ? 'Creates a live page and links it here'
        : 'Yeni sayfa oluşturur ve buraya bağlar',
      isNew: true,
    });
  }

  return matched;
}

interface WikilinkPopupProps {
  notes: NoteSummary[];
  bases: BaseConfig[];
  members?: Pick<MemberProfile, 'id' | 'name' | 'handle' | 'role' | 'noteId'>[];
  canvases?: Pick<CanvasSummary, 'id' | 'name' | 'folder' | 'path'>[];
  headings?: WikilinkHeadingItem[];
  query: string;
  position: { top: number; left: number };
  selectedIndex: number;
  allowInlineBase?: boolean;
  isEmbedSyntax?: boolean;
  onSelect: (choice: WikilinkChoice, options?: { embedInline?: boolean }) => void;
  onHoverIndex: (index: number) => void;
}

export const WikilinkPopup: React.FC<WikilinkPopupProps> = ({
  notes,
  bases,
  members = [],
  canvases = [],
  headings = [],
  query,
  position,
  selectedIndex,
  allowInlineBase = false,
  isEmbedSyntax = false,
  onSelect,
  onHoverIndex,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const choices = useMemo(
    () =>
      getWikilinkChoices(
        notes,
        bases,
        query,
        locale,
        headings,
        members,
        canvases
      ),
    [notes, bases, query, locale, headings, members, canvases]
  );
  const hasBaseChoice = allowInlineBase && choices.some((c) => c.isBase);
  const hasNewChoice = choices.some((c) => c.isNew);

  const clampedLeft = Math.min(position.left, window.innerWidth - 364);
  const clampedTop = Math.min(position.top + 8, window.innerHeight - 352);

  return (
    <div
      className="fixed z-50 w-[348px] max-h-[340px] overflow-y-auto rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1.5"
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
            : isEmbedSyntax
              ? isEn
                ? 'Embed Inline Base'
                : 'Inline Base Göm'
              : isEn
                ? 'Link Note or Base'
                : 'Not veya Base Bağla'}
        </span>
        <span className="font-mono-code text-[var(--accent)]">
          {isEmbedSyntax ? `![[${query}]]` : `[[${query}]]`}
        </span>
      </div>

      {choices.length === 0 ? (
        <div className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">
          {isEn ? 'Type a note name to link...' : 'Bağlanacak not adı yaz...'}
        </div>
      ) : (
        choices.map((choice, idx) => {
          const isActive = idx === selectedIndex;
          return (
            <div
              key={`${choice.target}-${idx}`}
              role="option"
              aria-selected={isActive}
              onClick={() =>
                onSelect(choice, {
                  embedInline: Boolean(isEmbedSyntax && choice.isBase),
                })
              }
              onMouseEnter={() => onHoverIndex(idx)}
              className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-[4px] text-left transition cursor-pointer ${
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
                    fallback={
                      choice.isBase
                        ? 'database'
                        : choice.isCanvas
                          ? 'layers'
                          : choice.isEmpty
                            ? 'file-empty'
                            : 'file-text'
                    }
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
              {allowInlineBase && choice.isBase && (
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
                  <span>Inline</span>
                </button>
              )}
              {choice.isNew && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(choice, { embedInline: true });
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[var(--accent)]/45 bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent)] hover:text-[var(--accent-fg)] text-[10px] font-medium transition cursor-pointer shrink-0"
                  title={
                    isEn
                      ? 'Create and open page (Shift+Enter)'
                      : 'Oluştur ve sayfayı aç (Shift+Enter)'
                  }
                >
                  <span>{isEn ? 'Open' : 'Aç'}</span>
                </button>
              )}
            </div>
          );
        })
      )}

      {(hasBaseChoice || hasNewChoice) && (
        <div className="mt-1 pt-1 px-2 border-t border-[var(--vsc-border)] flex items-center justify-between text-[10px] text-[var(--text-muted)]">
          <span>
            {hasBaseChoice
              ? isEmbedSyntax
                ? isEn
                  ? '↵ Embed Inline Base'
                  : '↵ Inline Base Göm'
                : isEn
                  ? '↵ Link'
                  : '↵ Bağla'
              : isEn
                ? '↵ Create & link'
                : '↵ Oluştur ve bağla'}
          </span>
          <span>
            {hasBaseChoice
              ? isEmbedSyntax
                ? '![[Base]]'
                : isEn
                  ? '⇧↵ Embed Inline Base'
                  : '⇧↵ Inline Base Göm'
              : isEn
                ? '⇧↵ Create & open'
                : '⇧↵ Oluştur ve aç'}
          </span>
        </div>
      )}
    </div>
  );
};

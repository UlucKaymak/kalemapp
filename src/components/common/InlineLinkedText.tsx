import React from 'react';
import {
  findMemberForNote,
  hasInlineLinks,
  parseInlineLinkSegments,
  resolveBaseByTarget,
  resolveCanvasByTarget,
  resolveNoteByTarget,
  stripInlineLinksToPlainText,
} from '@shared/frontmatter';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';
import { AppIcon } from './AppIcon';
import { LinkTypeIcon } from './LinkTypeIcon';
import { Calendar } from 'lucide-react';

interface InlineLinkedTextProps {
  text: string;
  className?: string;
  interactive?: boolean;
  iconSize?: number;
  openMode?: 'tab' | 'peek';
  onNavigateNote?: (noteId: string) => void;
}

export const InlineLinkedText: React.FC<InlineLinkedTextProps> = ({
  text,
  className,
  interactive = true,
  iconSize = 12,
  openMode = 'tab',
  onNavigateNote,
}) => {
  const {
    notes,
    bases,
    canvases = [],
    members,
    onOpenNote,
    onPeekNote,
    onOpenBase,
    onOpenCanvas,
    onOpenMembers,
    onOpenMemberPage,
    onCreateRecord,
  } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';

  if (!text) return null;
  if (!hasInlineLinks(text)) {
    return className ? <span className={className}>{text}</span> : <>{text}</>;
  }

  const segments = parseInlineLinkSegments(text);

  const openResolvedNote = (noteId: string, e: React.MouseEvent) => {
    if (onNavigateNote) {
      onNavigateNote(noteId);
      return;
    }
    if (e.altKey || (openMode === 'peek' && !e.metaKey && !e.ctrlKey)) {
      onPeekNote(noteId);
    } else {
      onOpenNote(noteId);
    }
  };

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
        }

        if (seg.type === 'wikilink') {
          if (!seg.target && seg.heading) {
            const displayTitle = seg.label || seg.heading;
            return (
              <span
                key={idx}
                title={
                  isEn
                    ? `Section: #${seg.heading}`
                    : `Bölüm: #${seg.heading}`
                }
                className={`terracota-wikilink ${interactive ? '' : 'pointer-events-none'}`}
              >
                <span className="terracota-wikilink-icon">
                  <LinkTypeIcon kind="toc" size={iconSize} />
                </span>
                <span className="terracota-wikilink-label">{displayTitle}</span>
              </span>
            );
          }

          const resolvedBase = resolveBaseByTarget(bases, seg.target);
          const resolvedCanvas = resolvedBase
            ? undefined
            : resolveCanvasByTarget(canvases, seg.target);
          const resolvedNote =
            resolvedBase || resolvedCanvas
              ? undefined
              : resolveNoteByTarget(notes, seg.target);
          const matchedMember =
            resolvedBase || resolvedCanvas || seg.heading
              ? undefined
              : findMemberForNote(members, notes, resolvedNote, seg.target);

          if (matchedMember) {
            const memberLabel =
              seg.label && seg.label !== seg.target
                ? seg.label
                : matchedMember.name || seg.target;
            return (
              <span
                key={idx}
                role={interactive ? 'link' : undefined}
                tabIndex={interactive ? 0 : undefined}
                onClick={(e) => {
                  if (!interactive) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (onOpenMemberPage) {
                    void onOpenMemberPage(matchedMember.id, {
                      peek: openMode === 'peek' && !e.metaKey && !e.ctrlKey,
                      fallbackLabel: memberLabel,
                    });
                  } else if (resolvedNote) {
                    openResolvedNote(resolvedNote.id, e);
                  }
                }}
                onMouseDown={interactive ? (e) => e.stopPropagation() : undefined}
                title={`@${matchedMember.handle}`}
                className={`terracota-mention terracota-mention-member ${
                  interactive ? '' : 'pointer-events-none'
                }`}
              >
                @{memberLabel}
              </span>
            );
          }

          const resolved = resolvedBase || resolvedCanvas || resolvedNote;
          const baseTitle =
            resolvedBase?.name ||
            (resolvedCanvas ? resolvedCanvas.name.replace(/\.canvas$/i, '') : undefined) ||
            (resolvedNote
              ? stripInlineLinksToPlainText(resolvedNote.title)
              : seg.target);
          const displayTitle =
            seg.label && seg.label !== seg.target
              ? seg.label
              : seg.heading
                ? `${baseTitle} › ${seg.heading}`
                : baseTitle;
          const icon =
            resolvedBase?.icon ||
            (resolvedCanvas ? 'layers' : undefined) ||
            resolvedNote?.icon;

          const handleClick = (e: React.MouseEvent) => {
            if (!interactive) return;
            e.preventDefault();
            e.stopPropagation();
            if (resolvedBase) {
              onOpenBase(resolvedBase.id);
              return;
            }
            if (resolvedCanvas) {
              onOpenCanvas?.(resolvedCanvas.id);
              return;
            }
            if (resolvedNote) {
              openResolvedNote(resolvedNote.id, e);
              return;
            }
            if (seg.target.trim()) {
              void onCreateRecord('', seg.target.trim(), {});
            }
          };

          return (
            <span
              key={idx}
              role={interactive ? 'link' : undefined}
              tabIndex={interactive ? 0 : undefined}
              onClick={handleClick}
              onMouseDown={interactive ? (e) => e.stopPropagation() : undefined}
              onKeyDown={
                interactive
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        if (resolvedBase) onOpenBase(resolvedBase.id);
                        else if (resolvedCanvas) onOpenCanvas?.(resolvedCanvas.id);
                        else if (resolvedNote) onOpenNote(resolvedNote.id);
                        else if (seg.target.trim()) {
                          void onCreateRecord('', seg.target.trim(), {});
                        }
                      }
                    }
                  : undefined
              }
              title={
                resolvedBase
                  ? isEn
                    ? `Open Base: ${resolvedBase.name}`
                    : `Base'i aç: ${resolvedBase.name}`
                  : resolvedCanvas
                    ? isEn
                      ? `Open Canvas: ${resolvedCanvas.name.replace(/\.canvas$/i, '')}`
                      : `Canvas'ı aç: ${resolvedCanvas.name.replace(/\.canvas$/i, '')}`
                    : resolvedNote
                      ? resolvedNote.path
                      : isEn
                        ? `Create new page: ${seg.target}`
                        : `Yeni sayfa oluştur: ${seg.target}`
              }
              className={`terracota-wikilink ${
                resolved ? '' : 'terracota-wikilink-unresolved'
              } ${interactive ? '' : 'pointer-events-none'}`}
            >
              <span className="terracota-wikilink-icon">
                {seg.heading ? (
                  <LinkTypeIcon kind="toc" size={iconSize} />
                ) : (
                  <AppIcon
                    icon={icon}
                    fallback={
                      resolvedBase
                        ? 'database'
                        : resolvedCanvas
                          ? 'layers'
                          : 'file-text'
                    }
                    size={iconSize}
                  />
                )}
              </span>
              <span className="terracota-wikilink-label">{displayTitle}</span>
            </span>
          );
        }

        // Mention segment: member | date | base
        if (seg.kind === 'base') {
          const resolvedBase = resolveBaseByTarget(bases, seg.id);
          const displayTitle = resolvedBase?.name || seg.label || seg.id;
          return (
            <span
              key={idx}
              role={interactive ? 'link' : undefined}
              tabIndex={interactive ? 0 : undefined}
              onClick={(e) => {
                if (!interactive) return;
                e.preventDefault();
                e.stopPropagation();
                if (resolvedBase) onOpenBase(resolvedBase.id);
                else onOpenBase(seg.id);
              }}
              onMouseDown={interactive ? (e) => e.stopPropagation() : undefined}
              title={
                isEn
                  ? `Open Base: ${displayTitle}`
                  : `Base'i aç: ${displayTitle}`
              }
              className={`terracota-wikilink ${
                resolvedBase ? '' : 'terracota-wikilink-unresolved'
              } ${interactive ? '' : 'pointer-events-none'}`}
            >
              <span className="terracota-wikilink-icon">
                <AppIcon
                  icon={resolvedBase?.icon}
                  fallback="database"
                  size={iconSize}
                />
              </span>
              <span className="terracota-wikilink-label">{displayTitle}</span>
            </span>
          );
        }

        if (seg.kind === 'member') {
          const found = members.find(
            (m) => m.handle.toLowerCase() === seg.id.toLowerCase()
          );
          const displayName = found?.name || seg.label || seg.id;
          return (
            <span
              key={idx}
              role={interactive ? 'link' : undefined}
              tabIndex={interactive ? 0 : undefined}
              onClick={(e) => {
                if (!interactive) return;
                e.preventDefault();
                e.stopPropagation();
                if (onOpenMemberPage) {
                  void onOpenMemberPage(found ? found.id : seg.id, {
                    peek: openMode === 'peek' && !e.metaKey && !e.ctrlKey,
                    fallbackLabel: displayName,
                  });
                } else if (found?.noteId) openResolvedNote(found.noteId, e);
                else if (found) onOpenMembers?.(found.id);
                else onOpenMembers?.();
              }}
              onMouseDown={interactive ? (e) => e.stopPropagation() : undefined}
              title={`@${found?.handle || seg.id}`}
              className={`terracota-mention terracota-mention-member ${
                interactive ? '' : 'pointer-events-none'
              }`}
            >
              @{displayName}
            </span>
          );
        }

        // Date mention
        return (
          <span
            key={idx}
            className="terracota-mention terracota-mention-date inline-flex items-center gap-0.5"
            title={seg.id}
          >
            <Calendar size={Math.max(10, iconSize - 1)} className="opacity-70" />
            <span>@{seg.label || seg.id}</span>
          </span>
        );
      })}
    </span>
  );
};

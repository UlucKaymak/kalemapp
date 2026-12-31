import { InputRule, Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React from 'react';
import {
  decodeHtmlEntities,
  findMemberForNote,
  parseWikilinkInner,
  resolveBaseByTarget,
  resolveCanvasByTarget,
  resolveNoteByTarget,
} from '@shared/frontmatter';
import { isMembersBaseSource } from '@shared/membersBase';
import { AppIcon } from '@/components/common/AppIcon';
import { LinkTypeIcon } from '@/components/common/LinkTypeIcon';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';

export interface WikilinkOptions {
  onNavigate?: (target: string, opts?: { peek?: boolean }) => void;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    wikilink: {
      insertWikilink: (attrs: {
        target: string;
        heading?: string;
        label?: string;
      }) => ReturnType;
    };
  }
}

const WikilinkView: React.FC<NodeViewProps> = ({ node, extension }) => {
  const { notes, bases, canvases = [], membersBase, members, onOpenMemberPage } =
    useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const rawTarget = decodeHtmlEntities(String(node.attrs.target || ''));
  const rawHeading = decodeHtmlEntities(String(node.attrs.heading || ''));
  const hashIdx = !rawHeading ? rawTarget.indexOf('#') : -1;
  const target = (hashIdx >= 0 ? rawTarget.slice(0, hashIdx) : rawTarget).trim();
  const heading = (
    rawHeading || (hashIdx >= 0 ? rawTarget.slice(hashIdx + 1) : '')
  ).trim();
  const label = decodeHtmlEntities(String(node.attrs.label || '')).trim();
  const fullTarget = heading ? `${target}#${heading}` : target;

  // Same-page heading / Table of Contents anchor: `[[#Heading]]` or `[[#Heading|Alias]]`
  if (!target && heading) {
    const displayTitle = label && label !== fullTarget ? label : heading;
    return (
      <NodeViewWrapper
        as="span"
        data-type="wikilink"
        data-target=""
        data-heading={heading}
        onClick={(e: React.MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
          const nav = (extension.options as WikilinkOptions).onNavigate;
          if (nav) nav(`#${heading}`);
        }}
        title={isEn ? `Jump to section: #${heading}` : `Bölüme git: #${heading}`}
        className="terracota-wikilink"
        contentEditable={false}
      >
        <span className="terracota-wikilink-icon">
          <LinkTypeIcon kind="toc" size={13} />
        </span>
        <span className="terracota-wikilink-label">{displayTitle}</span>
      </NodeViewWrapper>
    );
  }

  const resolvedBase =
    (membersBase && isMembersBaseSource(target, membersBase)
      ? membersBase
      : undefined) || resolveBaseByTarget(bases, target);
  const resolvedCanvas = resolvedBase
    ? undefined
    : resolveCanvasByTarget(canvases, target);
  const resolvedNote =
    resolvedBase || resolvedCanvas ? undefined : resolveNoteByTarget(notes, target);
  const matchedMember =
    resolvedBase || heading
      ? undefined
      : findMemberForNote(members, notes, resolvedNote, target);

  if (matchedMember) {
    const memberLabel =
      label && label !== target ? label : matchedMember.name || target;
    return (
      <NodeViewWrapper
        as="span"
        data-type="wikilink"
        data-target={target}
        onClick={(e: React.MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
          if (onOpenMemberPage) {
            void onOpenMemberPage(matchedMember.id, { fallbackLabel: memberLabel });
            return;
          }
          const nav = (extension.options as WikilinkOptions).onNavigate;
          if (nav && target) nav(target);
        }}
        title={`@${matchedMember.handle}${matchedMember.role ? ` · ${matchedMember.role}` : ''}`}
        className="terracota-mention terracota-mention-member"
        contentEditable={false}
      >
        @{memberLabel}
      </NodeViewWrapper>
    );
  }

  const resolved = resolvedBase || resolvedCanvas || resolvedNote;
  const baseTitle =
    resolvedBase?.name ||
    (resolvedCanvas ? resolvedCanvas.name.replace(/\.canvas$/i, '') : undefined) ||
    resolvedNote?.title ||
    target;
  const hasCustomLabel = Boolean(label && label !== target && label !== fullTarget);
  const displayTitle = hasCustomLabel
    ? label
    : heading
      ? `${baseTitle} › ${heading}`
      : baseTitle;

  const icon = resolvedBase?.icon || (resolvedCanvas ? 'layers' : resolvedNote?.icon);

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const nav = (extension.options as WikilinkOptions).onNavigate;
    if (nav && fullTarget) nav(fullTarget, { peek: e.altKey });
  };

  return (
    <NodeViewWrapper
      as="span"
      data-type="wikilink"
      data-target={target}
      data-heading={heading || undefined}
      onClick={handleClick}
      title={
        heading
          ? isEn
            ? `Jump to ${baseTitle} › #${heading}`
            : `Bölüme git: ${baseTitle} › #${heading}`
          : resolvedBase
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
                  ? `Create new page: ${target}`
                  : `Yeni sayfa oluştur: ${target}`
      }
      className={`terracota-wikilink ${resolved ? '' : 'terracota-wikilink-unresolved'}`}
      contentEditable={false}
    >
      <span className="terracota-wikilink-icon">
        {heading ? (
          <LinkTypeIcon kind="toc" size={13} />
        ) : (
          <AppIcon
            icon={icon}
            fallback={
              resolvedBase ? 'database' : resolvedCanvas ? 'layers' : 'file-text'
            }
            size={13}
          />
        )}
      </span>
      <span className="terracota-wikilink-label">{displayTitle}</span>
    </NodeViewWrapper>
  );
};

export const WikilinkNode = Node.create<WikilinkOptions>({
  name: 'wikilink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,

  addOptions() {
    return {
      onNavigate: undefined,
    };
  },

  addAttributes() {
    return {
      target: {
        default: '',
        parseHTML: (el) => {
          const attr = el.getAttribute('data-target');
          if (attr !== null) return decodeHtmlEntities(attr);
          return decodeHtmlEntities(el.textContent || '');
        },
        renderHTML: (attrs) => ({ 'data-target': attrs.target ?? '' }),
      },
      heading: {
        default: '',
        parseHTML: (el) => decodeHtmlEntities(el.getAttribute('data-heading') || ''),
        renderHTML: (attrs) => (attrs.heading ? { 'data-heading': attrs.heading } : {}),
      },
      label: {
        default: '',
        parseHTML: (el) =>
          decodeHtmlEntities(
            el.getAttribute('data-label') ||
              el.getAttribute('data-target') ||
              el.getAttribute('data-heading') ||
              el.textContent ||
              ''
          ),
        renderHTML: (attrs) => ({
          'data-label': attrs.label || attrs.target || attrs.heading || '',
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="wikilink"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const display = node.attrs.label || node.attrs.target || node.attrs.heading || '';
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'wikilink',
        class: 'terracota-wikilink',
      }),
      display,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(WikilinkView);
  },

  addCommands() {
    return {
      insertWikilink:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent([
            {
              type: this.name,
              attrs: {
                target: attrs.target,
                heading: attrs.heading || '',
                label: attrs.label || attrs.target || attrs.heading || '',
              },
            },
            { type: 'text', text: ' ' },
          ]);
        },
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: /\[\[([^\]]+)\]\]$/,
        handler: ({ state, range, match }) => {
          const parsed = parseWikilinkInner(match[1] || '');
          const raw = (match[1] || '').trim();
          const attrs = parsed
            ? {
                target: parsed.target,
                heading: parsed.heading,
                label: parsed.label,
              }
            : { target: raw, heading: '', label: raw };
          if (!attrs.target && !attrs.heading) return null;
          const node = this.type.create(attrs);
          state.tr.replaceWith(range.from, range.to, [
            node,
            state.schema.text(' '),
          ]);
        },
      }),
    ];
  },
});

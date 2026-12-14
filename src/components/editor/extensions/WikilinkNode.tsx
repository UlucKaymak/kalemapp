import { Node, mergeAttributes, nodeInputRule } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React from 'react';
import {
  decodeHtmlEntities,
  findMemberForNote,
  resolveBaseByTarget,
  resolveNoteByTarget,
} from '@shared/frontmatter';
import { AppIcon } from '@/components/common/AppIcon';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useI18n } from '@/lib/i18n';

export interface WikilinkOptions {
  onNavigate?: (target: string) => void;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    wikilink: {
      insertWikilink: (attrs: { target: string; label?: string }) => ReturnType;
    };
  }
}

const WikilinkView: React.FC<NodeViewProps> = ({ node, extension }) => {
  const { notes, bases, members, onOpenMemberPage } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const target = decodeHtmlEntities(String(node.attrs.target || ''));
  const label = decodeHtmlEntities(String(node.attrs.label || target));

  const resolvedBase = resolveBaseByTarget(bases, target);
  const resolvedNote = resolvedBase ? undefined : resolveNoteByTarget(notes, target);
  const matchedMember = resolvedBase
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

  const resolved = resolvedBase || resolvedNote;
  const displayTitle =
    label && label !== target
      ? label
      : resolvedBase?.name || resolvedNote?.title || target;

  const icon = resolvedBase?.icon || resolvedNote?.icon;

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const nav = (extension.options as WikilinkOptions).onNavigate;
    if (nav && target) nav(target);
  };

  return (
    <NodeViewWrapper
      as="span"
      data-type="wikilink"
      data-target={target}
      onClick={handleClick}
      title={
        resolvedBase
          ? isEn
            ? `Open Base: ${resolvedBase.name}`
            : `Base'i aç: ${resolvedBase.name}`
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
        <AppIcon
          icon={icon}
          fallback={resolvedBase ? 'database' : 'file-text'}
          size={13}
        />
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
        parseHTML: (el) =>
          decodeHtmlEntities(el.getAttribute('data-target') || el.textContent || ''),
        renderHTML: (attrs) => ({ 'data-target': attrs.target }),
      },
      label: {
        default: '',
        parseHTML: (el) =>
          decodeHtmlEntities(
            el.getAttribute('data-label') ||
              el.getAttribute('data-target') ||
              el.textContent ||
              ''
          ),
        renderHTML: (attrs) => ({ 'data-label': attrs.label || attrs.target }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="wikilink"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const display = node.attrs.label || node.attrs.target;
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
                label: attrs.label || attrs.target,
              },
            },
            { type: 'text', text: ' ' },
          ]);
        },
    };
  },

  addInputRules() {
    return [
      nodeInputRule({
        find: /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/,
        type: this.type,
        getAttributes: (match) => {
          const target = (match[1] || '').trim();
          const label = (match[2] || target).trim();
          return { target, label };
        },
      }),
    ];
  },
});

import { Node, mergeAttributes, nodeInputRule } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import React from 'react';
import { Database, FileText } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';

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
  const { notes, bases, resolveAssetUrl } = useWorkspace();
  const target = String(node.attrs.target || '');
  const label = String(node.attrs.label || target);

  const lower = target.toLowerCase();
  const resolvedBase = bases.find(
    (b) => b.id.toLowerCase() === lower || b.name.toLowerCase() === lower
  );
  const resolvedNote = resolvedBase
    ? undefined
    : notes.find(
        (n) =>
          n.name.toLowerCase() === lower ||
          n.title.toLowerCase() === lower ||
          n.id.replace(/\.md$/i, '').toLowerCase() === lower
      );

  const resolved = resolvedBase || resolvedNote;
  const displayTitle =
    label && label !== target
      ? label
      : resolvedBase?.name || resolvedNote?.title || target;

  const icon = resolvedBase?.icon || resolvedNote?.icon;
  const isImageIcon =
    icon &&
    (icon.includes('/') || icon.startsWith('http') || icon.startsWith('data:'));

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
          ? `Base'i aç: ${resolvedBase.name}`
          : resolvedNote
            ? resolvedNote.path
            : `Yeni sayfa oluştur: ${target}`
      }
      className={`terracota-wikilink ${resolved ? '' : 'terracota-wikilink-unresolved'}`}
      contentEditable={false}
    >
      <span className="terracota-wikilink-icon">
        {isImageIcon ? (
          <img
            src={resolveAssetUrl(icon)}
            alt=""
            className="w-3.5 h-3.5 rounded-[3px] object-cover"
          />
        ) : icon ? (
          <span className="text-[0.92em] leading-none">{icon}</span>
        ) : resolvedBase ? (
          <Database size={13} strokeWidth={1.75} />
        ) : (
          <FileText size={13} strokeWidth={1.75} />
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
        parseHTML: (el) => el.getAttribute('data-target') || el.textContent || '',
        renderHTML: (attrs) => ({ 'data-target': attrs.target }),
      },
      label: {
        default: '',
        parseHTML: (el) =>
          el.getAttribute('data-label') ||
          el.getAttribute('data-target') ||
          el.textContent ||
          '',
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

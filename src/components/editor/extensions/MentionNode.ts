import { Node, mergeAttributes } from '@tiptap/core';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    mention: {
      insertMention: (attrs: {
        kind: 'member' | 'date' | 'base';
        id: string;
        label: string;
      }) => ReturnType;
    };
  }
}

export function formatMentionDateLabel(isoDate: string): string {
  const isEn = typeof document !== 'undefined' && document.documentElement.lang === 'en';
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().slice(0, 10);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().slice(0, 10);

  if (isoDate === todayStr) return isEn ? 'Today' : 'Bugün';
  if (isoDate === tomorrowStr) return isEn ? 'Tomorrow' : 'Yarın';
  if (isoDate === yesterdayStr) return isEn ? 'Yesterday' : 'Dün';

  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString(isEn ? 'en-US' : 'tr-TR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const MentionNode = Node.create({
  name: 'mention',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      kind: {
        default: 'member',
        parseHTML: (el) => el.getAttribute('data-mention-kind') || 'member',
        renderHTML: (attrs) => ({ 'data-mention-kind': attrs.kind }),
      },
      id: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-mention-id') || '',
        renderHTML: (attrs) => ({ 'data-mention-id': attrs.id }),
      },
      label: {
        default: '',
        parseHTML: (el) =>
          el.getAttribute('data-mention-label') ||
          el.textContent?.replace(/^@/, '') ||
          '',
        renderHTML: (attrs) => ({ 'data-mention-label': attrs.label }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="mention"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const isEn = typeof document !== 'undefined' && document.documentElement.lang === 'en';
    const kind = String(node.attrs.kind || 'member');
    const id = String(node.attrs.id || '');
    const display =
      kind === 'date'
        ? formatMentionDateLabel(id)
        : String(node.attrs.label || id);

    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'mention',
        class:
          kind === 'date'
            ? 'terracota-mention terracota-mention-date'
            : kind === 'base'
              ? 'terracota-mention terracota-mention-base'
              : 'terracota-mention terracota-mention-member',
        title:
          kind === 'date'
            ? isEn
              ? `Date: ${id}`
              : `Tarih: ${id}`
            : kind === 'base'
              ? isEn
                ? `Open Base: ${display}`
                : `Base'i aç: ${display}`
              : isEn
                ? `Open member profile: @${id}`
                : `Üye profilini aç: @${id}`,
      }),
      kind === 'base' ? display : `@${display}`,
    ];
  },

  addCommands() {
    return {
      insertMention:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent([
            {
              type: this.name,
              attrs,
            },
            { type: 'text', text: ' ' },
          ]);
        },
    };
  },
});

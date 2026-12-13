import React, { useEffect, useMemo, useRef } from 'react';
import type { Editor } from '@tiptap/react';
import {
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  CheckSquare,
  Flame,
  Lightbulb,
  AlertTriangle,
  ChevronRightSquare,
  Quote,
  Code2,
  Minus,
  Table2,
  Link2,
  Database,
  Image as ImageIcon,
  Paperclip,
  AtSign,
  Columns2,
  Columns3,
} from 'lucide-react';

export interface SlashCommandItem {
  id: string;
  label: string;
  description: string;
  keywords: string[];
  group: string;
  icon: React.ComponentType<{ size?: number }>;
  run: (editor: Editor) => void;
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'h1',
    label: 'Başlık 1',
    description: 'Büyük bölüm başlığı (Serif)',
    keywords: ['h1', 'heading', 'baslik', 'title'],
    group: 'Temel Bloklar',
    icon: Heading1,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 1 }).run(),
  },
  {
    id: 'h2',
    label: 'Başlık 2',
    description: 'Orta alt başlık',
    keywords: ['h2', 'heading', 'baslik', 'alt'],
    group: 'Temel Bloklar',
    icon: Heading2,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    label: 'Başlık 3',
    description: 'Küçük alt başlık',
    keywords: ['h3', 'heading', 'baslik'],
    group: 'Temel Bloklar',
    icon: Heading3,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    id: 'todo',
    label: 'Yapılacaklar Listesi',
    description: 'İşaretlenebilir görev maddeleri',
    keywords: ['todo', 'task', 'gorev', 'check', 'yapilacak'],
    group: 'Listeler',
    icon: CheckSquare,
    run: (editor) => editor.chain().focus().toggleTaskList().run(),
  },
  {
    id: 'bullet',
    label: 'Madde İşaretli Liste',
    description: 'Basit madde listesi',
    keywords: ['ul', 'bullet', 'liste', 'madde'],
    group: 'Listeler',
    icon: List,
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    id: 'ordered',
    label: 'Numaralı Liste',
    description: 'Sıralı adımlar listesi',
    keywords: ['ol', 'number', 'numara', 'sirali'],
    group: 'Listeler',
    icon: ListOrdered,
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    id: 'callout-note',
    label: 'Callout',
    description: 'Vurgulu bilgi/not kutusu',
    keywords: ['callout', 'note', 'kutu', 'not'],
    group: 'Notion & Obsidian Blokları',
    icon: Flame,
    run: (editor) =>
      editor.chain().focus().setCallout({ calloutType: 'note', title: '' }).run(),
  },
  {
    id: 'callout-tip',
    label: 'İpucu Callout',
    description: 'Yeşil tonlu ipucu kutusu',
    keywords: ['tip', 'ipucu', 'callout', 'hint'],
    group: 'Notion & Obsidian Blokları',
    icon: Lightbulb,
    run: (editor) =>
      editor.chain().focus().setCallout({ calloutType: 'tip', title: '' }).run(),
  },
  {
    id: 'callout-warning',
    label: 'Uyarı Callout',
    description: 'Sarı tonlu dikkat kutusu',
    keywords: ['warning', 'uyari', 'dikkat', 'callout'],
    group: 'Notion & Obsidian Blokları',
    icon: AlertTriangle,
    run: (editor) =>
      editor.chain().focus().setCallout({ calloutType: 'warning', title: '' }).run(),
  },
  {
    id: 'toggle',
    label: 'Toggle Bloğu',
    description: 'Açılıp kapanabilen detay bölümü',
    keywords: ['toggle', 'details', 'katlanabilir', 'acilir', 'collapse'],
    group: 'Notion & Obsidian Blokları',
    icon: ChevronRightSquare,
    run: (editor) => editor.chain().focus().insertToggle({ summary: 'Detayları göster' }).run(),
  },
  {
    id: 'columns-2',
    label: '2 Sütun (Columns)',
    description: 'İki sütunlu yan yana Notion yerleşimi',
    keywords: ['column', 'columns', 'sutun', '2col', 'iki', 'layout', 'grid'],
    group: 'Notion & Obsidian Blokları',
    icon: Columns2,
    run: (editor) => editor.chain().focus().insertColumns(2).run(),
  },
  {
    id: 'columns-3',
    label: '3 Sütun (Columns)',
    description: 'Üç sütunlu yan yana Notion yerleşimi',
    keywords: ['column', 'columns', 'sutun', '3col', 'uc', 'layout', 'grid'],
    group: 'Notion & Obsidian Blokları',
    icon: Columns3,
    run: (editor) => editor.chain().focus().insertColumns(3).run(),
  },
  {
    id: 'table',
    label: 'Tablo',
    description: '3x3 Markdown uyumlu tablo',
    keywords: ['table', 'tablo', 'grid'],
    group: 'Notion & Obsidian Blokları',
    icon: Table2,
    run: (editor) =>
      editor
        .chain()
        .focus()
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run(),
  },
  {
    id: 'inline-base',
    label: 'Gömülü Base (Inline / Linked)',
    description: 'Sayfa içine canlı Base görünümü yerleştir',
    keywords: ['base', 'database', 'veritabani', 'inline', 'linked', 'kanban'],
    group: 'Notion & Obsidian Blokları',
    icon: Database,
    run: (editor) => editor.chain().focus().insertInlineBase().run(),
  },
  {
    id: 'mention',
    label: 'Kişi veya Tarih (@Mention)',
    description: 'Ekip üyesi veya tarih etiketi ekle',
    keywords: ['mention', 'at', 'kisi', 'tarih', 'user', 'date'],
    group: 'Notion & Obsidian Blokları',
    icon: AtSign,
    run: (editor) => {
      editor.chain().focus().insertContent('@').run();
    },
  },
  {
    id: 'image',
    label: 'Görsel Ekle (Yerel)',
    description: 'Diskten görsel seç ve _assets/ klasörüne kaydet',
    keywords: ['image', 'gorsel', 'resim', 'foto', 'png', 'jpg'],
    group: 'Medya & Dosyalar',
    icon: ImageIcon,
    run: () => {
      // Handled asynchronously in NoteEditor via custom command id
    },
  },
  {
    id: 'file',
    label: 'Dosya Eki (PDF, DOCX, vb.)',
    description: 'Yerel dosya ekle ve tek tıkla aç',
    keywords: ['file', 'dosya', 'attachment', 'ek', 'pdf', 'docx'],
    group: 'Medya & Dosyalar',
    icon: Paperclip,
    run: () => {
      // Handled asynchronously in NoteEditor via custom command id
    },
  },
  {
    id: 'wikilink',
    label: 'Wikilink ([[Not]])',
    description: 'Başka bir nota çift yönlü bağlantı ekle',
    keywords: ['wiki', 'link', 'baglanti', 'not'],
    group: 'Notion & Obsidian Blokları',
    icon: Link2,
    run: (editor) => {
      editor.chain().focus().insertContent('[[').run();
    },
  },
  {
    id: 'quote',
    label: 'Alıntı',
    description: 'Vurgulu alıntı paragrafı',
    keywords: ['quote', 'alinti', 'blockquote'],
    group: 'Biçimlendirme',
    icon: Quote,
    run: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },
  {
    id: 'code',
    label: 'Kod Bloğu',
    description: 'Monospace kod parçası',
    keywords: ['code', 'kod', 'snippet'],
    group: 'Biçimlendirme',
    icon: Code2,
    run: (editor) => editor.chain().focus().toggleCodeBlock().run(),
  },
  {
    id: 'divider',
    label: 'Ayırıcı Çizgi',
    description: 'Bölümler arası yatay çizgi',
    keywords: ['hr', 'divider', 'cizgi', 'ayirici'],
    group: 'Biçimlendirme',
    icon: Minus,
    run: (editor) => editor.chain().focus().setHorizontalRule().run(),
  },
];

interface SlashMenuProps {
  query: string;
  position: { top: number; left: number };
  selectedIndex: number;
  onSelect: (item: SlashCommandItem) => void;
  onHoverIndex: (index: number) => void;
}

export function filterSlashCommands(query: string): SlashCommandItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return SLASH_COMMANDS;
  return SLASH_COMMANDS.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.keywords.some((k) => k.includes(q))
  );
}

export const SlashMenu: React.FC<SlashMenuProps> = ({
  query,
  position,
  selectedIndex,
  onSelect,
  onHoverIndex,
}) => {
  const items = useMemo(() => filterSlashCommands(query), [query]);
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const clampedLeft = Math.min(position.left, window.innerWidth - 310);
  const clampedTop = Math.min(position.top + 8, window.innerHeight - 360);

  return (
    <div
      className="fixed z-50 w-[290px] max-h-[340px] overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5"
      style={{
        top: Math.max(12, clampedTop),
        left: Math.max(12, clampedLeft),
        boxShadow: 'var(--shadow-lg)',
      }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between">
        <span>Blok Ekle</span>
        {query && <span className="font-mono-code text-[var(--accent)]">/{query}</span>}
      </div>

      {items.length === 0 ? (
        <div className="px-3 py-5 text-center text-xs text-[var(--text-muted)]">
          Eşleşen blok bulunamadı.
        </div>
      ) : (
        items.map((item, idx) => {
          const Icon = item.icon;
          const isActive = idx === selectedIndex;
          const showGroup = idx === 0 || items[idx - 1].group !== item.group;
          return (
            <React.Fragment key={item.id}>
              {showGroup && (
                <div className="px-2.5 pt-2 pb-1 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                  {item.group}
                </div>
              )}
              <button
                ref={isActive ? activeRef : null}
                type="button"
                onClick={() => onSelect(item)}
                onMouseEnter={() => onHoverIndex(idx)}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition cursor-pointer ${
                  isActive
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 border ${
                    isActive
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-transparent'
                      : 'bg-[var(--bg-sidebar)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  <Icon size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {item.label}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                    {item.description}
                  </div>
                </div>
              </button>
            </React.Fragment>
          );
        })
      )}
    </div>
  );
};

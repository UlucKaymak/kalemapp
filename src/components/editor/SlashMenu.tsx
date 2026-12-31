import React, { useEffect, useMemo, useRef } from 'react';
import type { Editor } from '@tiptap/react';
import type { ResolvedLocale } from '@shared/types';
import { useI18n } from '@/lib/i18n';
import {
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  CheckSquare,
  Flame,
  ChevronRightSquare,
  Quote,
  Code2,
  GitBranch,
  Minus,
  Table2,
  Link2,
  Database,
  FileText,
  Film,
  Globe,
  Bookmark,
  Paperclip,
  FolderOpen,
  HardDrive,
  AtSign,
  Columns2,
  Columns3,
} from 'lucide-react';

export interface SlashCommandItem {
  id: string;
  label: string;
  labelEn: string;
  description: string;
  descriptionEn: string;
  keywords: string[];
  group: string;
  groupEn: string;
  shortcut?: string;
  icon: React.ComponentType<{ size?: number }>;
  run: (editor: Editor, locale?: ResolvedLocale) => void;
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'h1',
    label: 'Başlık 1',
    labelEn: 'Heading 1',
    description: 'Büyük bölüm başlığı',
    descriptionEn: 'Large section heading',
    keywords: ['h1', 'heading', 'heading 1', 'baslik', 'title'],
    group: 'Temel Bloklar',
    groupEn: 'Basic Blocks',
    shortcut: '#',
    icon: Heading1,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 1 }).run(),
  },
  {
    id: 'h2',
    label: 'Başlık 2',
    labelEn: 'Heading 2',
    description: 'Orta alt başlık',
    descriptionEn: 'Medium subheading',
    keywords: ['h2', 'heading', 'heading 2', 'baslik', 'alt', 'subheading'],
    group: 'Temel Bloklar',
    groupEn: 'Basic Blocks',
    shortcut: '##',
    icon: Heading2,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    label: 'Başlık 3',
    labelEn: 'Heading 3',
    description: 'Küçük alt başlık',
    descriptionEn: 'Small subheading',
    keywords: ['h3', 'heading', 'heading 3', 'baslik', 'subheading'],
    group: 'Temel Bloklar',
    groupEn: 'Basic Blocks',
    shortcut: '###',
    icon: Heading3,
    run: (editor) => editor.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    id: 'todo',
    label: 'Yapılacaklar Listesi',
    labelEn: 'To-do List',
    description: 'İşaretlenebilir görev maddeleri',
    descriptionEn: 'Checkable task items',
    keywords: ['todo', 'to-do', 'task', 'checklist', 'gorev', 'check', 'yapilacak'],
    group: 'Listeler',
    groupEn: 'Lists',
    shortcut: '[]',
    icon: CheckSquare,
    run: (editor) => editor.chain().focus().toggleTaskList().run(),
  },
  {
    id: 'bullet',
    label: 'Madde İşaretli Liste',
    labelEn: 'Bulleted List',
    description: 'Basit madde listesi',
    descriptionEn: 'Simple bulleted list',
    keywords: ['ul', 'bullet', 'bulleted', 'list', 'liste', 'madde'],
    group: 'Listeler',
    groupEn: 'Lists',
    shortcut: '-',
    icon: List,
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    id: 'ordered',
    label: 'Numaralı Liste',
    labelEn: 'Numbered List',
    description: 'Sıralı adımlar listesi',
    descriptionEn: 'Ordered step list',
    keywords: ['ol', 'number', 'numbered', 'ordered', 'list', 'numara', 'sirali'],
    group: 'Listeler',
    groupEn: 'Lists',
    shortcut: '1.',
    icon: ListOrdered,
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    id: 'callout-note',
    label: 'Callout',
    labelEn: 'Callout',
    description: 'Vurgulu not kutusu (⋮⋮ menüsünden renklendirilebilir)',
    descriptionEn: 'Highlighted note box (colorable from ⋮⋮ menu)',
    keywords: ['callout', 'note', 'box', 'kutu', 'not', 'tip', 'ipucu', 'uyari', 'warning', 'info'],
    group: 'Gelişmiş Bloklar',
    groupEn: 'Advanced Blocks',
    icon: Flame,
    run: (editor) =>
      editor.chain().focus().setCallout({ calloutType: 'note', title: '' }).run(),
  },
  {
    id: 'toggle',
    label: 'Toggle Bloğu',
    labelEn: 'Toggle Block',
    description: 'Açılıp kapanabilen detay bölümü',
    descriptionEn: 'Collapsible details section',
    keywords: ['toggle', 'details', 'collapsible', 'dropdown', 'katlanabilir', 'acilir', 'collapse'],
    group: 'Gelişmiş Bloklar',
    groupEn: 'Advanced Blocks',
    shortcut: '>>',
    icon: ChevronRightSquare,
    run: (editor, locale) =>
      editor
        .chain()
        .focus()
        .insertToggle({ summary: locale === 'en' ? 'Show details' : 'Detayları göster' })
        .run(),
  },
  {
    id: 'columns-2',
    label: '2 Sütun (Columns)',
    labelEn: '2 Columns',
    description: 'İki sütunlu yan yana yerleşim',
    descriptionEn: 'Two-column side-by-side layout',
    keywords: ['column', 'columns', 'sutun', '2col', 'two', 'iki', 'layout', 'grid'],
    group: 'Gelişmiş Bloklar',
    groupEn: 'Advanced Blocks',
    icon: Columns2,
    run: (editor) => editor.chain().focus().insertColumns(2).run(),
  },
  {
    id: 'columns-3',
    label: '3 Sütun (Columns)',
    labelEn: '3 Columns',
    description: 'Üç sütunlu yan yana yerleşim',
    descriptionEn: 'Three-column side-by-side layout',
    keywords: ['column', 'columns', 'sutun', '3col', 'three', 'uc', 'layout', 'grid'],
    group: 'Gelişmiş Bloklar',
    groupEn: 'Advanced Blocks',
    icon: Columns3,
    run: (editor) => editor.chain().focus().insertColumns(3).run(),
  },
  {
    id: 'table',
    label: 'Tablo',
    labelEn: 'Table',
    description: '3x3 Markdown uyumlu tablo',
    descriptionEn: '3x3 Markdown-compatible table',
    keywords: ['table', 'tablo', 'grid', 'spreadsheet'],
    group: 'Gelişmiş Bloklar',
    groupEn: 'Advanced Blocks',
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
    labelEn: 'Embedded Base (Inline / Linked)',
    description: 'Sayfa içine canlı Base görünümü yerleştir',
    descriptionEn: 'Embed a live Base view inside the page',
    keywords: ['base', 'database', 'veritabani', 'inline', 'linked', 'kanban', 'embed'],
    group: 'Gelişmiş Bloklar',
    groupEn: 'Advanced Blocks',
    icon: Database,
    run: (editor) => editor.chain().focus().insertInlineBase().run(),
  },
  {
    id: 'mention',
    label: 'Kişi veya Tarih (@Mention)',
    labelEn: 'Person or Date (@Mention)',
    description: 'Ekip üyesi veya tarih etiketi ekle',
    descriptionEn: 'Insert a team member or date mention',
    keywords: ['mention', 'at', 'person', 'member', 'kisi', 'tarih', 'user', 'date'],
    group: 'Gelişmiş Bloklar',
    groupEn: 'Advanced Blocks',
    icon: AtSign,
    run: (editor) => {
      editor.chain().focus().insertContent('@').run();
    },
  },
  {
    id: 'media',
    label: 'Medya (Görsel, Video, Ses)',
    labelEn: 'Media (Image, Video, Audio)',
    description: 'Diskten veya URL ile görsel, video ya da ses ekle',
    descriptionEn: 'Insert image, video, or audio from disk or URL',
    keywords: [
      'media',
      'medya',
      'image',
      'picture',
      'photo',
      'gorsel',
      'resim',
      'foto',
      'video',
      'film',
      'mp4',
      'webm',
      'audio',
      'ses',
      'mp3',
      'wav',
      'png',
      'jpg',
    ],
    group: 'Medya & Gömülü İçerikler',
    groupEn: 'Media & Embeds',
    icon: Film,
    run: (editor) => {
      editor.chain().focus().insertMediaBlock({ mediaType: 'picker' }).run();
    },
  },
  {
    id: 'file',
    label: 'Dosya Eki (PDF, DOCX, vb.)',
    labelEn: 'File Attachment (PDF, DOCX, etc.)',
    description: 'Yerel dosya ekle — PDF dosyaları gömülü açılır',
    descriptionEn: 'Attach a local file — PDFs render embedded inline',
    keywords: ['file', 'dosya', 'attachment', 'ek', 'docx', 'zip', 'upload'],
    group: 'Medya & Gömülü İçerikler',
    groupEn: 'Media & Embeds',
    icon: Paperclip,
    run: () => {
      // Handled asynchronously in NoteEditor via custom command id
    },
  },
  {
    id: 'folder',
    label: 'Bilgisayardan Klasör Linki',
    labelEn: 'Local Folder Link',
    description: 'Bilgisayardaki bir klasöre tıklanabilir bağlantı ekle',
    descriptionEn: 'Insert a clickable link to a folder on your computer',
    keywords: ['folder', 'klasör', 'klasor', 'finder', 'explorer', 'directory', 'local', 'link'],
    group: 'Medya & Gömülü İçerikler',
    groupEn: 'Media & Embeds',
    icon: FolderOpen,
    run: () => {
      // Handled asynchronously in NoteEditor via custom command id
    },
  },
  {
    id: 'gdrive',
    label: "Google Drive'dan Link Ekle",
    labelEn: 'Link from Google Drive',
    description: "Ortak Drive veya Drive'ımdan dosya/klasör linki ekle",
    descriptionEn: 'Insert a file or folder link from Google Drive',
    keywords: ['drive', 'google', 'gdrive', 'ortak', 'shared', 'link', 'dosya'],
    group: 'Medya & Gömülü İçerikler',
    groupEn: 'Media & Embeds',
    icon: HardDrive,
    run: () => {
      // Handled asynchronously in NoteEditor via custom command id
    },
  },
  {
    id: 'pdf',
    label: 'PDF Göm',
    labelEn: 'Embed PDF',
    description: 'Yerel PDF veya bağlantıdan sayfa içi PDF okuyucu',
    descriptionEn: 'Inline PDF viewer from local disk or URL',
    keywords: ['pdf', 'document', 'belge', 'reader', 'okuyucu', 'embed'],
    group: 'Medya & Gömülü İçerikler',
    groupEn: 'Media & Embeds',
    icon: FileText,
    run: (editor) => {
      editor
        .chain()
        .focus()
        .insertFileAttachment({ src: '', name: '', display: 'embed' })
        .run();
    },
  },
  {
    id: 'bookmark',
    label: 'Web Yer İmi (Bookmark)',
    labelEn: 'Web Bookmark',
    description: 'Herhangi bir bağlantıyı başlık ve önizleme kartı olarak ekle',
    descriptionEn: 'Save a web link as a rich preview card',
    keywords: ['bookmark', 'yerimi', 'yer imi', 'web', 'link', 'url', 'card', 'kart'],
    group: 'Medya & Gömülü İçerikler',
    groupEn: 'Media & Embeds',
    icon: Bookmark,
    run: (editor) => {
      editor.chain().focus().insertBookmarkBlock({}).run();
    },
  },
  {
    id: 'embed',
    label: 'Göm (YouTube, Spotify, Figma...)',
    labelEn: 'Embed (YouTube, Spotify, Figma...)',
    description: 'YouTube, Loom, Vimeo, Spotify, Figma, Miro, Maps, CodePen vb.',
    descriptionEn: 'YouTube, Loom, Vimeo, Spotify, Figma, Miro, Maps, CodePen & more',
    keywords: [
      'embed',
      'gom',
      'iframe',
      'youtube',
      'vimeo',
      'loom',
      'spotify',
      'soundcloud',
      'apple music',
      'figma',
      'figjam',
      'miro',
      'excalidraw',
      'canva',
      'codepen',
      'codesandbox',
      'stackblitz',
      'maps',
      'harita',
      'google docs',
      'sheets',
      'slides',
      'tally',
      'typeform',
      'airtable',
      'twitch',
      'giphy',
    ],
    group: 'Medya & Gömülü İçerikler',
    groupEn: 'Media & Embeds',
    icon: Globe,
    run: (editor) => {
      editor.chain().focus().insertEmbedBlock({}).run();
    },
  },
  {
    id: 'page',
    label: 'Yeni Sayfa (Bağla)',
    labelEn: 'New Page (Link)',
    description: 'Yeni bir sayfa oluştur ve buraya bağlantısını ekle',
    descriptionEn: 'Create a new page and insert a link to it',
    keywords: ['page', 'sayfa', 'new', 'yeni', 'subpage', 'alt sayfa', 'not', 'note'],
    group: 'Temel Bloklar',
    groupEn: 'Basic Blocks',
    icon: FileText,
    run: () => {
      // Handled asynchronously in NoteEditor via custom command id
    },
  },
  {
    id: 'wikilink',
    label: 'Wikilink ([[Not]])',
    labelEn: 'Wikilink ([[Note]])',
    description: 'Başka bir nota çift yönlü bağlantı ekle',
    descriptionEn: 'Add a bidirectional link to another note',
    keywords: ['wiki', 'wikilink', 'link', 'note', 'page', 'baglanti', 'not'],
    group: 'Gelişmiş Bloklar',
    groupEn: 'Advanced Blocks',
    icon: Link2,
    run: (editor) => {
      editor.chain().focus().insertContent('[[').run();
    },
  },
  {
    id: 'quote',
    label: 'Alıntı',
    labelEn: 'Quote',
    description: 'Vurgulu alıntı paragrafı',
    descriptionEn: 'Highlighted quote paragraph',
    keywords: ['quote', 'alinti', 'blockquote'],
    group: 'Biçimlendirme',
    groupEn: 'Formatting',
    shortcut: '>',
    icon: Quote,
    run: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },
  {
    id: 'code',
    label: 'Kod Bloğu',
    labelEn: 'Code Block',
    description: 'Monospace kod parçası',
    descriptionEn: 'Monospace code snippet',
    keywords: ['code', 'kod', 'snippet', 'pre'],
    group: 'Biçimlendirme',
    groupEn: 'Formatting',
    shortcut: '```',
    icon: Code2,
    run: (editor) => editor.chain().focus().toggleCodeBlock().run(),
  },
  {
    id: 'mermaid',
    label: 'Mermaid Diyagramı',
    labelEn: 'Mermaid Diagram',
    description: 'Akış, sıra veya mimari diyagramı',
    descriptionEn: 'Flowchart, sequence, or architecture diagram',
    keywords: [
      'mermaid',
      'diagram',
      'diyagram',
      'flowchart',
      'sequence',
      'chart',
      'sema',
      'akis',
    ],
    group: 'Gelişmiş Bloklar',
    groupEn: 'Advanced Blocks',
    shortcut: '```mermaid',
    icon: GitBranch,
    run: (editor, locale) => {
      const starter =
        locale === 'en'
          ? 'flowchart LR\n  A[Start] --> B{Decision}\n  B -->|Yes| C[Done]\n  B -->|No| D[Retry]'
          : 'flowchart LR\n  A[Başlangıç] --> B{Karar}\n  B -->|Evet| C[Tamamlandı]\n  B -->|Hayır| D[Tekrar Dene]';
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'codeBlock',
          attrs: { language: 'mermaid' },
          content: [{ type: 'text', text: starter }],
        })
        .run();
    },
  },
  {
    id: 'divider',
    label: 'Ayırıcı Çizgi',
    labelEn: 'Divider',
    description: 'Bölümler arası yatay çizgi',
    descriptionEn: 'Horizontal rule between sections',
    keywords: ['hr', 'divider', 'line', 'separator', 'cizgi', 'ayirici'],
    group: 'Biçimlendirme',
    groupEn: 'Formatting',
    shortcut: '---',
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
      item.labelEn.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.descriptionEn.toLowerCase().includes(q) ||
      item.group.toLowerCase().includes(q) ||
      item.groupEn.toLowerCase().includes(q) ||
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
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const items = useMemo(() => filterSlashCommands(query), [query]);
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const clampedLeft = Math.min(position.left, window.innerWidth - 310);
  const clampedTop = Math.min(position.top + 8, window.innerHeight - 360);

  return (
    <div
      className="fixed z-50 w-[290px] max-h-[340px] overflow-y-auto rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1"
      style={{
        top: Math.max(12, clampedTop),
        left: Math.max(12, clampedLeft),
        boxShadow: 'var(--shadow-lg)',
      }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between">
        <span>{isEn ? 'Insert Block' : 'Blok Ekle'}</span>
        {query && <span className="font-mono-code text-[var(--accent)]">/{query}</span>}
      </div>

      {items.length === 0 ? (
        <div className="px-3 py-5 text-center text-xs text-[var(--text-muted)]">
          {isEn ? 'No matching blocks found.' : 'Eşleşen blok bulunamadı.'}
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
                  {isEn ? item.groupEn : item.group}
                </div>
              )}
              <button
                ref={isActive ? activeRef : null}
                type="button"
                onClick={() => onSelect(item)}
                onMouseEnter={() => onHoverIndex(idx)}
                className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-[4px] text-left transition cursor-pointer ${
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
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {isEn ? item.labelEn : item.label}
                    </span>
                    {item.shortcut && (
                      <span className="text-[10px] font-mono-code text-[var(--text-muted)] opacity-75 shrink-0">
                        {item.shortcut}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                    {isEn ? item.descriptionEn : item.description}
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

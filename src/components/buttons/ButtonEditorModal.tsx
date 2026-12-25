import React, { useMemo, useRef, useState } from 'react';
import type {
  BaseConfig,
  CanvasSummary,
  MemberProfile,
  NoteSummary,
  ResolvedLocale,
} from '@shared/types';
import type { NoteTemplate } from '@/lib/noteTemplates';
import { AppIcon } from '@/components/common/AppIcon';
import { AppSelect } from '@/components/common/AppFormControls';
import { IconPickerPopover } from '@/components/common/IconPickerPopover';
import { useDismissable } from '@/hooks/useDismissable';
import {
  BUTTON_COLOR_OPTIONS,
  collectPropertiesFromBases,
  createActionId,
  createDefaultAction,
  findMatchingNotesInBases,
  getAvailableOutputVars,
  getButtonColorHex,
  PREV_BASE_TOKEN,
  PREV_CANVAS_TOKEN,
  PREV_FOLDER_TOKEN,
  PREV_NOTE_TOKEN,
  type ActionButtonConfig,
  type ActionLinkFilter,
  type BasePropertyOperator,
  type ButtonAction,
  type ButtonColorId,
  type FindBasesContainingAction,
  type FindCanvasesContainingAction,
  type FindEmptyFoldersAction,
  type FindFoldersContainingAction,
  type FindNotesContainingAction,
  type IfConditionAction,
  type LogicCondition,
  type LogicOperator,
} from '@/lib/actionButtons';
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  AtSign,
  Bell,
  Braces,
  Check,
  ChevronRight,
  Clipboard,
  ClipboardCopy,
  Copy,
  Database,
  FilePlus,
  FileSearch,
  FileText,
  FolderPlus,
  FolderSearch,
  GitBranch,
  Hash,
  Layers,
  LayoutGrid,
  Link2,
  Link2Off,
  ListPlus,
  MessageSquarePlus,
  OctagonX,
  PencilLine,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Type,
  Unlink,
  X,
} from 'lucide-react';

interface ButtonEditorModalProps {
  initialButton?: ActionButtonConfig | null;
  presetActionType?: ButtonAction['type'];
  bases: BaseConfig[];
  notes: NoteSummary[];
  canvases?: CanvasSummary[];
  folders: string[];
  templates: NoteTemplate[];
  members?: MemberProfile[];
  locale: ResolvedLocale;
  onSave: (button: ActionButtonConfig) => void;
  onClose: () => void;
}

const OPERATOR_OPTIONS: {
  value: BasePropertyOperator;
  labelTr: string;
  labelEn: string;
  needsValue: boolean;
}[] = [
  { value: 'equals', labelTr: 'Eşittir (=)', labelEn: 'Equals (=)', needsValue: true },
  { value: 'not_equals', labelTr: 'Eşit değildir (≠)', labelEn: 'Not equals (≠)', needsValue: true },
  { value: 'contains', labelTr: 'İçerir', labelEn: 'Contains', needsValue: true },
  { value: 'is_empty', labelTr: 'Boş', labelEn: 'Is empty', needsValue: false },
  { value: 'is_not_empty', labelTr: 'Boş değil', labelEn: 'Is not empty', needsValue: false },
  { value: 'is_true', labelTr: 'İşaretli (true)', labelEn: 'Checked (true)', needsValue: false },
  { value: 'is_false', labelTr: 'İşaretsiz (false)', labelEn: 'Unchecked (false)', needsValue: false },
];

type CatalogCategory = 'bases' | 'templates' | 'links' | 'logic';

interface ActionCatalogItem {
  type: ButtonAction['type'];
  category: CatalogCategory;
  titleTr: string;
  titleEn: string;
  descTr: string;
  descEn: string;
  badgeBg: string;
  icon: React.ReactNode;
}

const ACTION_CATALOG: ActionCatalogItem[] = [
  {
    type: 'delete-base-records',
    category: 'bases',
    titleTr: "Base'den Dosya Sil",
    titleEn: 'Delete Base Files',
    descTr: "Seçili Base'lerdeki eşleşen dosyaları sil",
    descEn: 'Delete matching files in selected Bases',
    badgeBg: '#E11D48',
    icon: <Trash2 size={14} className="text-white" />,
  },
  {
    type: 'update-base-property',
    category: 'bases',
    titleTr: 'Base Özelliği Güncelle',
    titleEn: 'Update Base Property',
    descTr: 'Eşleşen kayıtların özelliğini değiştir',
    descEn: 'Batch update a property on matching files',
    badgeBg: '#D97706',
    icon: <PencilLine size={14} className="text-white" />,
  },
  {
    type: 'open-base',
    category: 'bases',
    titleTr: 'Base Aç',
    titleEn: 'Open Base',
    descTr: 'Seçili Base görünümünü sekmede aç',
    descEn: 'Open a selected Base in a tab',
    badgeBg: '#EA580C',
    icon: <Database size={14} className="text-white" />,
  },
  {
    type: 'find-bases-containing',
    category: 'bases',
    titleTr: "İçeren Base'leri Bul",
    titleEn: 'Bases That Contain',
    descTr: "Base adı, özellikleri veya kayıtlarında anahtar kelime ara",
    descEn: 'Search for a keyword in Base metadata or records',
    badgeBg: '#D97706',
    icon: <Database size={14} className="text-white" />,
  },
  {
    type: 'create-folder-with-templates',
    category: 'templates',
    titleTr: 'Yeni Klasör + Template Aç',
    titleEn: 'New Folder + Templates',
    descTr: 'Klasör oluştur ve içine şablonları aç',
    descEn: 'Create folder and Markdown templates inside',
    badgeBg: '#059669',
    icon: <FolderPlus size={14} className="text-white" />,
  },
  {
    type: 'create-note',
    category: 'templates',
    titleTr: 'Boş Not Oluştur',
    titleEn: 'Create Blank Note',
    descTr: 'İsteğe bağlı başlık ve klasörle yeni boş not aç',
    descEn: 'Create a new blank Markdown note',
    badgeBg: '#3B82F6',
    icon: <FileText size={14} className="text-white" />,
  },
  {
    type: 'create-note-from-template',
    category: 'templates',
    titleTr: "Template'ten Not Oluştur",
    titleEn: 'Create Note from Template',
    descTr: 'Seçili şablondan yeni Markdown notu aç',
    descEn: 'Create a Markdown note from a template',
    badgeBg: '#2563EB',
    icon: <FilePlus size={14} className="text-white" />,
  },
  {
    type: 'open-note',
    category: 'templates',
    titleTr: 'Not Aç',
    titleEn: 'Open Note',
    descTr: 'Belirli bir notu sekmede aç',
    descEn: 'Open a specific note in a tab',
    badgeBg: '#4F46E5',
    icon: <FileText size={14} className="text-white" />,
  },
  {
    type: 'open-canvas',
    category: 'templates',
    titleTr: 'Canvas Aç',
    titleEn: 'Open Canvas',
    descTr: "Belirli bir Canvas'ı sekmede aç",
    descEn: 'Open a specific Canvas in a tab',
    badgeBg: '#7C3AED',
    icon: <LayoutGrid size={14} className="text-white" />,
  },
  {
    type: 'mention-members',
    category: 'templates',
    titleTr: 'Üyeleri Mentionla (@all)',
    titleEn: 'Mention Members (@all)',
    descTr: 'Nota @all veya seçili üyelerle mention/görev ekle',
    descEn: 'Add @all or member mentions/tasks to a note',
    badgeBg: '#DB2777',
    icon: <AtSign size={14} className="text-white" />,
  },
  {
    type: 'append-to-note',
    category: 'templates',
    titleTr: 'Nota İçerik / Görev Ekle',
    titleEn: 'Append to Note',
    descTr: 'Seçili notun başına veya sonuna satır/görev ekle',
    descEn: 'Append or prepend a line or task to a note',
    badgeBg: '#0D9488',
    icon: <ListPlus size={14} className="text-white" />,
  },
  {
    type: 'find-notes-containing',
    category: 'templates',
    titleTr: 'İçeren Notları Bul',
    titleEn: 'Notes That Contain',
    descTr: 'Not içinde anahtar kelime ara ve bulduklarını aksiyona sok',
    descEn: 'Search for a keyword inside notes and run actions on matches',
    badgeBg: '#0891B2',
    icon: <FileSearch size={14} className="text-white" />,
  },
  {
    type: 'find-folders-containing',
    category: 'templates',
    titleTr: 'İçeren Klasörleri Bul',
    titleEn: 'Folders That Contain',
    descTr: 'Klasör adı veya içindeki notlara göre klasör bul ve işle',
    descEn: 'Find folders by name or note content and run actions on matches',
    badgeBg: '#059669',
    icon: <FolderSearch size={14} className="text-white" />,
  },
  {
    type: 'find-empty-folders',
    category: 'templates',
    titleTr: 'Boş Klasörleri Bul',
    titleEn: 'Find Empty Folders',
    descTr: 'Alt dosya/klasör içermeyen boş klasörleri bul ve işle',
    descEn: 'Find empty folders with no files or subfolders and run actions on matches',
    badgeBg: '#10B981',
    icon: <FolderSearch size={14} className="text-white" />,
  },
  {
    type: 'delete-folder',
    category: 'templates',
    titleTr: 'Klasör Sil',
    titleEn: 'Delete Folder',
    descTr: 'Belirtilen klasörü çöp kutusuna taşı (isteğe bağlı boşsa)',
    descEn: 'Move a folder to trash (optionally only if empty)',
    badgeBg: '#E11D48',
    icon: <Trash2 size={14} className="text-white" />,
  },
  {
    type: 'find-canvases-containing',
    category: 'templates',
    titleTr: "İçeren Canvas'ları Bul",
    titleEn: 'Canvases That Contain',
    descTr: 'Canvas düğümlerinde anahtar kelime ara ve bulduklarını işle',
    descEn: 'Search for a keyword inside Canvas nodes and run actions on matches',
    badgeBg: '#7C3AED',
    icon: <LayoutGrid size={14} className="text-white" />,
  },
  {
    type: 'ask-input',
    category: 'logic',
    titleTr: 'Kullanıcıdan Değer Sor',
    titleEn: 'Ask for Input',
    descTr: 'Çalışırken değer sor ve sonraki adımlara aktar',
    descEn: 'Prompt for input and pass to next steps',
    badgeBg: '#0284C7',
    icon: <MessageSquarePlus size={14} className="text-white" />,
  },
  {
    type: 'text-block',
    category: 'logic',
    titleTr: 'Metin / Parametre Oluştur',
    titleEn: 'Text',
    descTr: 'Önceki adımlardan veya sabit metinden çıktı üret',
    descEn: 'Build text from previous outputs and pass to next steps',
    badgeBg: '#EAB308',
    icon: <Type size={14} className="text-white" />,
  },
  {
    type: 'set-variable',
    category: 'logic',
    titleTr: 'Parametre / Değişken Ata',
    titleEn: 'Set Variable',
    descTr: 'Herhangi bir değeri isimlendirilmiş parametreye kaydet',
    descEn: 'Save any value into a named {{vars.name}} parameter',
    badgeBg: '#F97316',
    icon: <Braces size={14} className="text-white" />,
  },
  {
    type: 'get-clipboard',
    category: 'logic',
    titleTr: 'Panodan Al (Clipboard)',
    titleEn: 'Get Clipboard',
    descTr: 'Sistem panosundaki metni sonraki adımlara aktar',
    descEn: 'Read clipboard text into {{prev.result}}',
    badgeBg: '#3B82F6',
    icon: <Clipboard size={14} className="text-white" />,
  },
  {
    type: 'copy-to-clipboard',
    category: 'logic',
    titleTr: 'Panoya Kopyala',
    titleEn: 'Copy to Clipboard',
    descTr: 'Parametre veya metni sistem panosuna kopyala',
    descEn: 'Copy text or a parameter to the clipboard',
    badgeBg: '#2563EB',
    icon: <ClipboardCopy size={14} className="text-white" />,
  },
  {
    type: 'count-items',
    category: 'logic',
    titleTr: 'Öğeleri Say (Count)',
    titleEn: 'Count Items',
    descTr: 'Metindeki satır, kelime veya karakter sayısını hesapla',
    descEn: 'Count lines, words, or characters and output {{prev.count}}',
    badgeBg: '#64748B',
    icon: <Hash size={14} className="text-white" />,
  },
  {
    type: 'get-urls',
    category: 'links',
    titleTr: "Metinden URL'leri Çıkar",
    titleEn: 'Get URLs from Text',
    descTr: 'Metin veya parametre içindeki https:// linklerini ayıkla',
    descEn: 'Extract https:// URLs from text or previous output',
    badgeBg: '#0284C7',
    icon: <Link2 size={14} className="text-white" />,
  },
  {
    type: 'show-toast',
    category: 'logic',
    titleTr: 'Bildirim Göster',
    titleEn: 'Show Notification',
    descTr: 'Özel toast bildirimi göster',
    descEn: 'Show a custom toast notification',
    badgeBg: '#9333EA',
    icon: <Bell size={14} className="text-white" />,
  },
  {
    type: 'comment',
    category: 'logic',
    titleTr: 'Açıklama (Comment)',
    titleEn: 'Comment',
    descTr: 'Akış içine not / açıklama bloğu ekle',
    descEn: 'Add a note explaining this workflow',
    badgeBg: '#CA8A04',
    icon: <AlignLeft size={14} className="text-white" />,
  },
  {
    type: 'if-condition',
    category: 'logic',
    titleTr: 'Eğer / Koşul (AND / OR)',
    titleEn: 'If (AND / OR)',
    descTr: 'VE / VEYA koşullarına göre akışı dallandır',
    descEn: 'Branch workflow based on AND / OR conditions',
    badgeBg: '#475569',
    icon: <GitBranch size={14} className="text-white" />,
  },
  {
    type: 'stop-flow',
    category: 'logic',
    titleTr: 'Akışı Durdur',
    titleEn: 'Stop Shortcut',
    descTr: 'Akışı bu noktada sonlandır',
    descEn: 'Stop executing further steps here',
    badgeBg: '#64748B',
    icon: <OctagonX size={14} className="text-white" />,
  },
  {
    type: 'collect-links',
    category: 'links',
    titleTr: 'Bağlantıları Nota Topla',
    titleEn: 'Collect Links to Note',
    descTr: 'Unresolved, unlinked veya tipine göre linkleri nota topla',
    descEn: 'Collect unresolved, unlinked, or typed links into a note',
    badgeBg: '#0EA5E9',
    icon: <Link2 size={14} className="text-white" />,
  },
  {
    type: 'clean-links',
    category: 'links',
    titleTr: 'Bağlantıları Temizle / Sil',
    titleEn: 'Clean / Remove Links',
    descTr: 'Unresolved veya seçili tipteki bağlantıları kaldır/sil',
    descEn: 'Unlink or remove unresolved or typed links',
    badgeBg: '#F43F5E',
    icon: <Link2Off size={14} className="text-white" />,
  },
  {
    type: 'link-unlinked-mentions',
    category: 'links',
    titleTr: 'Unlinked Bahisleri Bağla',
    titleEn: 'Link Unlinked Mentions',
    descTr: 'Düz metin not bahislerini [[Wikilink]]e çevir',
    descEn: 'Convert plain-text unlinked mentions to [[Wikilinks]]',
    badgeBg: '#14B8A6',
    icon: <Unlink size={14} className="text-white" />,
  },
];

const LINK_FILTER_OPTIONS: {
  value: ActionLinkFilter;
  labelTr: string;
  labelEn: string;
}[] = [
  { value: 'unresolved', labelTr: 'Çözümlenmemiş (Unresolved [[...]])', labelEn: 'Unresolved [[Wikilinks]]' },
  { value: 'unlinked', labelTr: 'Bağlanmamış Bahisler (Unlinked)', labelEn: 'Unlinked Mentions' },
  { value: 'web', labelTr: 'Web Linkleri (https://)', labelEn: 'Web Links (https://)' },
  { value: 'page', labelTr: 'Sayfa Bağlantıları (Page)', labelEn: 'Internal Page Links' },
  { value: 'base', labelTr: 'Base Bağlantıları (.base)', labelEn: 'Base Links (.base)' },
  { value: 'file', labelTr: 'Dosya / Ek Bağlantıları', labelEn: 'File / Asset Links' },
  { value: 'mail', labelTr: 'E-posta (mailto:)', labelEn: 'Email Links (mailto:)' },
  { value: 'toc', labelTr: 'Başlık Çapaları (#section)', labelEn: 'Heading Anchors (#section)' },
  { value: 'all', labelTr: 'Tüm Bağlantılar', labelEn: 'All Links' },
];

const LOGIC_OPERATOR_OPTIONS: {
  value: LogicOperator;
  labelTr: string;
  labelEn: string;
  needsRight: boolean;
}[] = [
  { value: 'equals', labelTr: 'Eşittir (=)', labelEn: 'is', needsRight: true },
  { value: 'not_equals', labelTr: 'Eşit değildir (≠)', labelEn: 'is not', needsRight: true },
  { value: 'greater_than', labelTr: 'Büyüktür (>)', labelEn: 'is greater than', needsRight: true },
  { value: 'less_than', labelTr: 'Küçüktür (<)', labelEn: 'is less than', needsRight: true },
  { value: 'contains', labelTr: 'İçerir', labelEn: 'contains', needsRight: true },
  { value: 'not_contains', labelTr: 'İçermez', labelEn: 'does not contain', needsRight: true },
  { value: 'is_empty', labelTr: 'Boş', labelEn: 'is empty', needsRight: false },
  { value: 'is_not_empty', labelTr: 'Boş değil', labelEn: 'is not empty', needsRight: false },
];

export const ButtonEditorModal: React.FC<ButtonEditorModalProps> = ({
  initialButton,
  presetActionType,
  bases,
  notes,
  canvases = [],
  folders,
  templates,
  members = [],
  locale,
  onSave,
  onClose,
}) => {
  const isEn = locale === 'en';

  const [name, setName] = useState<string>(() => {
    if (initialButton) return initialButton.name;
    if (presetActionType === 'delete-base-records') {
      return isEn ? 'Clean Up Base Files' : "Base'den Dosya Temizle";
    }
    if (presetActionType === 'create-folder-with-templates') {
      return isEn ? 'New Folder + Templates' : 'Yeni Klasör + Şablonlar';
    }
    return isEn ? 'New Shortcut Button' : 'Yeni Buton Akışı';
  });
  const [description, setDescription] = useState<string>(
    initialButton?.description ?? ''
  );
  const [icon, setIcon] = useState<string>(initialButton?.icon ?? 'play_circle');
  const [color, setColor] = useState<ButtonColorId>(
    initialButton?.color ?? 'terracotta'
  );
  const [confirmBeforeRun, setConfirmBeforeRun] = useState<boolean>(
    initialButton?.confirmBeforeRun ?? true
  );
  const [actions, setActions] = useState<ButtonAction[]>(() => {
    if (initialButton) return initialButton.actions;
    if (presetActionType) {
      const def = createDefaultAction(presetActionType);
      if (
        (def.type === 'delete-base-records' ||
          def.type === 'update-base-property') &&
        bases[0]
      ) {
        def.baseIds = [bases[0].id];
        if (bases[0].properties?.[0]) {
          def.propertyKey = bases[0].properties[0].key;
          if (def.type === 'update-base-property') {
            def.targetPropertyKey = bases[0].properties[0].key;
          }
        }
      } else if (def.type === 'create-note-from-template' && templates[0]) {
        def.templateId = templates[0].id;
      } else if (def.type === 'open-base' && bases[0]) {
        def.baseId = bases[0].id;
      } else if (def.type === 'open-note' && notes[0]) {
        def.noteId = notes[0].id;
      } else if (
        (def.type === 'mention-members' || def.type === 'append-to-note') &&
        notes[0]
      ) {
        def.targetNoteId = notes[0].id;
      }
      return [def];
    }
    return [];
  });
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    if (!initialButton && presetActionType) {
      // Newly created preset starts expanded
      return map;
    }
    return map;
  });

  const [actionSearch, setActionSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<CatalogCategory | null>(null);
  const [insertTarget, setInsertTarget] = useState<{
    parentId: string;
    branch: 'then' | 'else' | 'each';
  } | null>(null);

  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const iconPickerRef = useRef<HTMLDivElement>(null);
  useDismissable(iconPickerOpen, () => setIconPickerOpen(false), iconPickerRef);

  const sortedCanvases = useMemo(
    () =>
      [...canvases].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      ),
    [canvases]
  );

  const sortedFolders = useMemo(
    () =>
      [...folders]
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })),
    [folders]
  );

  const sortedNotes = useMemo(
    () =>
      [...notes].sort((a, b) => {
        const la = a.folder ? `${a.folder}/${a.title}` : a.title;
        const lb = b.folder ? `${b.folder}/${b.title}` : b.title;
        return la.localeCompare(lb, undefined, { sensitivity: 'base' });
      }),
    [notes]
  );

  const sortedBases = useMemo(
    () =>
      [...bases].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      ),
    [bases]
  );

  const sortedTemplates = useMemo(
    () =>
      [...templates].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      ),
    [templates]
  );

  const filteredCatalog = useMemo(() => {
    const q = actionSearch.trim().toLowerCase();
    return ACTION_CATALOG.filter((item) => {
      if (activeCategory !== null && item.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.titleTr.toLowerCase().includes(q) ||
        item.titleEn.toLowerCase().includes(q) ||
        item.descTr.toLowerCase().includes(q) ||
        item.descEn.toLowerCase().includes(q)
      );
    });
  }, [actionSearch, activeCategory]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const updateAction = (index: number, patch: Partial<ButtonAction>) => {
    setActions((prev) =>
      prev.map((act, i) =>
        i === index ? ({ ...act, ...patch } as ButtonAction) : act
      )
    );
  };

  const removeAction = (index: number) => {
    setActions((prev) => prev.filter((_, i) => i !== index));
  };

  const duplicateAction = (index: number) => {
    setActions((prev) => {
      const target = prev[index];
      if (!target) return prev;
      const copy = { ...target, id: createActionId('act') } as ButtonAction;
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      setExpandedIds((e) => ({ ...e, [copy.id]: true }));
      return next;
    });
  };

  const moveAction = (index: number, delta: -1 | 1) => {
    setActions((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const addAction = (type: ButtonAction['type']) => {
    const next = createDefaultAction(type);
    const prevHasFolder = actions.some(
      (a) =>
        a.type === 'create-folder-with-templates' ||
        a.type === 'create-note' ||
        a.type === 'create-note-from-template' ||
        a.type === 'find-folders-containing' ||
        a.type === 'find-empty-folders'
    );
    const prevHasNote = actions.some(
      (a) =>
        a.type === 'create-folder-with-templates' ||
        a.type === 'create-note' ||
        a.type === 'create-note-from-template' ||
        a.type === 'find-notes-containing'
    );
    const prevHasBase = actions.some(
      (a) => a.type === 'open-base' || a.type === 'find-bases-containing'
    );
    const prevHasCanvas = actions.some(
      (a) => a.type === 'open-canvas' || a.type === 'find-canvases-containing'
    );
    if (
      (next.type === 'delete-base-records' ||
        next.type === 'update-base-property') &&
      bases[0]
    ) {
      next.baseIds = [bases[0].id];
      if (bases[0].properties?.[0]) {
        next.propertyKey = bases[0].properties[0].key;
        if (next.type === 'update-base-property') {
          next.targetPropertyKey = bases[0].properties[0].key;
        }
      }
    } else if (next.type === 'create-note' && prevHasFolder) {
      next.folder = PREV_FOLDER_TOKEN;
    } else if (next.type === 'delete-folder' && prevHasFolder) {
      next.folder = PREV_FOLDER_TOKEN;
    } else if (type === 'create-note-from-template' && templates[0]) {
      (next as Extract<ButtonAction, { type: 'create-note-from-template' }>).templateId =
        templates[0].id;
      if (prevHasFolder) {
        (next as Extract<ButtonAction, { type: 'create-note-from-template' }>).folderOverride =
          PREV_FOLDER_TOKEN;
      }
    } else if (type === 'open-base') {
      (next as Extract<ButtonAction, { type: 'open-base' }>).baseId =
        prevHasBase ? PREV_BASE_TOKEN : bases[0]?.id || '';
    } else if (type === 'open-canvas') {
      (next as Extract<ButtonAction, { type: 'open-canvas' }>).canvasId =
        prevHasCanvas ? PREV_CANVAS_TOKEN : sortedCanvases[0]?.id || '';
    } else if (type === 'open-note' && sortedNotes[0]) {
      (next as Extract<ButtonAction, { type: 'open-note' }>).noteId =
        prevHasNote ? PREV_NOTE_TOKEN : sortedNotes[0].id;
    } else if (type === 'mention-members') {
      if (prevHasNote) {
        (next as Extract<ButtonAction, { type: 'mention-members' }>).targetNoteId =
          PREV_NOTE_TOKEN;
      } else if (sortedNotes[0]) {
        (next as Extract<ButtonAction, { type: 'mention-members' }>).targetNoteId =
          sortedNotes[0].id;
      }
    } else if (type === 'append-to-note') {
      if (prevHasNote) {
        (next as Extract<ButtonAction, { type: 'append-to-note' }>).targetNoteId =
          PREV_NOTE_TOKEN;
      } else if (sortedNotes[0]) {
        (next as Extract<ButtonAction, { type: 'append-to-note' }>).targetNoteId =
          sortedNotes[0].id;
      }
    } else if (type === 'collect-links') {
      if (prevHasNote) {
        (next as Extract<ButtonAction, { type: 'collect-links' }>).targetNoteId =
          PREV_NOTE_TOKEN;
      } else if (sortedNotes[0]) {
        (next as Extract<ButtonAction, { type: 'collect-links' }>).targetNoteId =
          sortedNotes[0].id;
      }
    }
    const appendToBranch = (
      list: ButtonAction[],
      parentId: string,
      branch: 'then' | 'else' | 'each',
      item: ButtonAction
    ): ButtonAction[] =>
      list.map((act) => {
        if (act.type === 'if-condition') {
          if (act.id === parentId && (branch === 'then' || branch === 'else')) {
            return branch === 'then'
              ? { ...act, thenActions: [...act.thenActions, item] }
              : { ...act, elseActions: [...act.elseActions, item] };
          }
          return {
            ...act,
            thenActions: appendToBranch(act.thenActions, parentId, branch, item),
            elseActions: appendToBranch(act.elseActions, parentId, branch, item),
          };
        }
        if (
          act.type === 'find-notes-containing' ||
          act.type === 'find-folders-containing' ||
          act.type === 'find-empty-folders' ||
          act.type === 'find-canvases-containing' ||
          act.type === 'find-bases-containing'
        ) {
          if (act.id === parentId && branch === 'each') {
            return { ...act, eachActions: [...(act.eachActions || []), item] };
          }
          return {
            ...act,
            eachActions: appendToBranch(act.eachActions || [], parentId, branch, item),
          };
        }
        return act;
      });

    if (insertTarget) {
      setActions((prev) =>
        appendToBranch(prev, insertTarget.parentId, insertTarget.branch, next)
      );
    } else {
      setActions((prev) => [...prev, next]);
    }
    setExpandedIds((prev) => ({ ...prev, [next.id]: true }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const now = Date.now();
    const saved: ActionButtonConfig = {
      id: initialButton?.id ?? createActionId('btn'),
      name:
        name.trim() || (isEn ? 'Untitled Button' : 'İsimsiz Buton'),
      description: description.trim() || undefined,
      icon: icon.trim() || 'play_circle',
      color,
      confirmBeforeRun,
      actions,
      createdAt: initialButton?.createdAt ?? now,
      updatedAt: now,
    };
    onSave(saved);
  };

  const colorHex = getButtonColorHex(color);

  const categories: { id: CatalogCategory; labelTr: string; labelEn: string }[] = [
    { id: 'bases', labelTr: 'Bases', labelEn: 'Bases' },
    { id: 'templates', labelTr: 'Klasör & Not', labelEn: 'Folders & Notes' },
    { id: 'links', labelTr: 'Bağlantılar', labelEn: 'Links' },
    { id: 'logic', labelTr: 'Mantık & Akış', labelEn: 'Logic & Flow' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-5xl h-[86vh] flex flex-col rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] shadow-2xl overflow-hidden"
      >
        {/* Apple Shortcuts Top Bar */}
        <div className="px-4 py-2.5 border-b border-[var(--vsc-border)] flex flex-wrap items-center justify-between gap-3 bg-[var(--vsc-sidebar-bg)]">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="relative" ref={iconPickerRef}>
              <button
                type="button"
                onClick={() => setIconPickerOpen((v) => !v)}
                title={isEn ? 'Change Icon' : 'İkonu Değiştir'}
                className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition shadow-sm"
                style={{ backgroundColor: colorHex, color: '#ffffff' }}
              >
                <AppIcon icon={icon} size={16} />
              </button>
              {iconPickerOpen && (
                <div className="absolute left-0 top-full mt-1.5 z-50">
                  <IconPickerPopover
                    currentIcon={icon}
                    onSelect={(val) => {
                      setIcon(val);
                      setIconPickerOpen(false);
                    }}
                  />
                </div>
              )}
            </div>

            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isEn ? 'Shortcut Name' : 'Buton Adı'}
              className="min-w-[140px] max-w-[260px] px-2 py-1 rounded-md border border-transparent hover:border-[var(--vsc-border)] focus:border-[var(--accent)] bg-transparent focus:bg-[var(--vsc-editor-bg)] text-sm font-semibold text-[var(--text-primary)] focus:outline-none"
              autoFocus
            />

            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={isEn ? 'Description...' : 'Kısa açıklama...'}
              className="hidden md:block flex-1 max-w-[220px] px-2 py-1 rounded-md border border-transparent hover:border-[var(--vsc-border)] focus:border-[var(--accent)] bg-transparent focus:bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-muted)] focus:text-[var(--text-primary)] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3">
            {/* Color dots */}
            <div className="hidden sm:flex items-center gap-1">
              {BUTTON_COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setColor(opt.id)}
                  title={isEn ? opt.labelEn : opt.labelTr}
                  className={`w-4 h-4 rounded-full flex items-center justify-center cursor-pointer transition ${
                    color === opt.id
                      ? 'ring-2 ring-offset-1 ring-offset-[var(--vsc-sidebar-bg)] ring-[var(--text-primary)] scale-110'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: opt.hex }}
                />
              ))}
            </div>

            <label className="hidden lg:flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={confirmBeforeRun}
                onChange={(e) => setConfirmBeforeRun(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>{isEn ? 'Confirm on run' : 'Onay sor'}</span>
            </label>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg border border-[var(--vsc-border-strong)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] cursor-pointer transition"
              >
                {isEn ? 'Cancel' : 'İptal'}
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold cursor-pointer transition"
              >
                {initialButton
                  ? isEn
                    ? 'Save'
                    : 'Kaydet'
                  : isEn
                    ? 'Create'
                    : 'Oluştur'}
              </button>
            </div>
          </div>
        </div>

        {/* 2-Pane Body: Left Pipeline Canvas + Right Action Library */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* LEFT: Sequential Shortcut Canvas */}
          <div className="flex-1 overflow-y-auto p-6 bg-[var(--vsc-editor-bg)]/35">
            {actions.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-sm mx-auto space-y-3">
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center shadow-md"
                  style={{ backgroundColor: `${colorHex}25`, color: colorHex }}
                >
                  <Sparkles size={22} />
                </div>
                <div className="text-sm font-semibold text-[var(--text-primary)]">
                  {isEn
                    ? 'Build Your Shortcut Flow'
                    : 'Buton Akışını Oluştur'}
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  {isEn
                    ? 'Click any action from the right panel to add it here. Actions run top to bottom and pass parameters to the next step.'
                    : 'Sağdaki panelden istediğin aksiyona tıklayarak buraya ekle. Adımlar yukarıdan aşağıya sırayla çalışır ve birbirine parametre aktarır.'}
                </p>
              </div>
            ) : (
              <div className="max-w-2xl mx-auto">
                {actions.map((action, idx) => (
                  <React.Fragment key={action.id}>
                    <ShortcutStepRow
                      index={idx}
                      total={actions.length}
                      action={action}
                      isExpanded={Boolean(expandedIds[action.id])}
                      previousActions={actions.slice(0, idx)}
                      bases={sortedBases}
                      notes={sortedNotes}
                      canvases={sortedCanvases}
                      folders={sortedFolders}
                      templates={sortedTemplates}
                      members={members}
                      locale={locale}
                      expandedIds={expandedIds}
                      insertTarget={insertTarget}
                      onSetInsertTarget={setInsertTarget}
                      onToggleExpandId={toggleExpand}
                      onToggleExpand={() => toggleExpand(action.id)}
                      onChange={(patch) => updateAction(idx, patch)}
                      onMove={(delta) => moveAction(idx, delta)}
                      onDuplicate={() => duplicateAction(idx)}
                      onRemove={() => removeAction(idx)}
                    />
                    {idx < actions.length - 1 && (
                      <div className="flex justify-center">
                        <div className="w-[1.5px] h-3.5 bg-[var(--vsc-border-strong)]" />
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          {/* RIGHT: Apple Shortcuts-style Action Library Sidebar */}
          <aside className="w-72 sm:w-80 shrink-0 border-l border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] flex flex-col min-h-0">
            <div className="p-3 border-b border-[var(--vsc-border)] space-y-2.5">
              {insertTarget && (
                <div className="px-2.5 py-2 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-[var(--text-primary)] truncate">
                    {insertTarget.branch === 'then'
                      ? isEn
                        ? 'Adding to: If (True)'
                        : 'Ekleniyor: Eğer (Doğruysa)'
                      : insertTarget.branch === 'else'
                        ? isEn
                          ? 'Adding to: Otherwise (Else)'
                          : 'Ekleniyor: Değilse (Else)'
                        : isEn
                          ? 'Adding to: For Each Found Note'
                          : 'Ekleniyor: Bulunan Her Not İçin'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setInsertTarget(null)}
                    className="shrink-0 px-1.5 py-0.5 rounded bg-[var(--vsc-sidebar-bg)] text-[10px] font-semibold text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
                  >
                    {isEn ? 'Root' : 'Ana Akış'}
                  </button>
                </div>
              )}
              <div className="relative">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                />
                <input
                  type="text"
                  value={actionSearch}
                  onChange={(e) => setActionSearch(e.target.value)}
                  placeholder={isEn ? 'Search Actions' : 'Aksiyon Ara'}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-1">
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() =>
                      setActiveCategory((prev) => (prev === cat.id ? null : cat.id))
                    }
                    className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium text-left flex items-center gap-1.5 cursor-pointer transition ${
                      activeCategory === cat.id
                        ? 'bg-[var(--vsc-active)] text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Layers size={11} className="shrink-0 opacity-75" />
                    <span className="truncate">
                      {isEn ? cat.labelEn : cat.labelTr}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              {filteredCatalog.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => addAction(item.type)}
                  className="w-full text-left px-2.5 py-2 rounded-lg border border-transparent hover:border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)]/50 hover:bg-[var(--vsc-hover)] transition cursor-pointer flex items-center gap-2.5"
                >
                  <span
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 shadow-sm"
                    style={{ backgroundColor: item.badgeBg }}
                  >
                    {item.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {isEn ? item.titleEn : item.titleTr}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] truncate">
                      {isEn ? item.descEn : item.descTr}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </aside>
        </div>
      </form>
    </div>
  );
};

interface ShortcutStepRowProps {
  index: number;
  total: number;
  action: ButtonAction;
  isExpanded: boolean;
  previousActions: ButtonAction[];
  bases: BaseConfig[];
  notes: NoteSummary[];
  canvases: CanvasSummary[];
  folders: string[];
  templates: NoteTemplate[];
  members: MemberProfile[];
  locale: ResolvedLocale;
  expandedIds: Record<string, boolean>;
  insertTarget: { parentId: string; branch: 'then' | 'else' | 'each' } | null;
  onSetInsertTarget: (
    target: { parentId: string; branch: 'then' | 'else' | 'each' } | null
  ) => void;
  onToggleExpandId: (id: string) => void;
  onToggleExpand: () => void;
  onChange: (patch: Partial<ButtonAction>) => void;
  onMove: (delta: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}

const ShortcutStepRow: React.FC<ShortcutStepRowProps> = ({
  index,
  total,
  action,
  isExpanded,
  previousActions,
  bases,
  notes,
  canvases,
  folders,
  templates,
  members,
  locale,
  expandedIds,
  insertTarget,
  onSetInsertTarget,
  onToggleExpandId,
  onToggleExpand,
  onChange,
  onMove,
  onDuplicate,
  onRemove,
}) => {
  const isEn = locale === 'en';
  const catalogMeta = ACTION_CATALOG.find((c) => c.type === action.type);

  const availableVars = useMemo(
    () => getAvailableOutputVars(previousActions, locale),
    [previousActions, locale]
  );

  const hasPrevFolderStep = previousActions.some(
    (a) =>
      a.type === 'create-folder-with-templates' ||
      a.type === 'create-note' ||
      a.type === 'create-note-from-template' ||
      a.type === 'find-folders-containing' ||
      a.type === 'find-empty-folders'
  );
  const hasPrevNoteStep = previousActions.some(
    (a) =>
      a.type === 'create-folder-with-templates' ||
      a.type === 'create-note' ||
      a.type === 'create-note-from-template' ||
      a.type === 'open-note' ||
      a.type === 'find-notes-containing'
  );
  const hasPrevBaseStep = previousActions.some(
    (a) => a.type === 'open-base' || a.type === 'find-bases-containing'
  );
  const hasPrevCanvasStep = previousActions.some(
    (a) => a.type === 'open-canvas' || a.type === 'find-canvases-containing'
  );

  const [focusedField, setFocusedField] = useState<string | null>(null);

  const insertVariableToken = (token: string) => {
    const field =
      focusedField ??
      (action.type === 'show-toast'
        ? 'message'
        : action.type === 'ask-input'
          ? 'prompt'
          : action.type === 'create-note'
            ? 'title'
            : action.type === 'create-folder-with-templates'
              ? 'folderName'
            : action.type === 'create-note-from-template'
              ? 'titleOverride'
              : action.type === 'update-base-property'
                ? 'targetValue'
                : action.type === 'delete-base-records'
                  ? 'value'
                  : action.type === 'mention-members'
                    ? 'message'
                    : action.type === 'append-to-note'
                      ? 'content'
                      : action.type === 'find-notes-containing' ||
                          action.type === 'find-folders-containing' ||
                          action.type === 'find-canvases-containing' ||
                          action.type === 'find-bases-containing'
                        ? 'query'
                        : action.type === 'delete-folder'
                          ? 'folder'
                        : action.type === 'text-block'
                          ? 'text'
                          : action.type === 'set-variable' ||
                              action.type === 'copy-to-clipboard'
                            ? 'value'
                            : action.type === 'count-items' ||
                                action.type === 'get-urls'
                              ? 'source'
                              : null);
    if (!field) return;
    const current = String(
      (action as unknown as Record<string, unknown>)[field] ?? ''
    );
    const nextVal = current ? `${current} ${token}` : token;
    onChange({ [field]: nextVal } as Partial<ButtonAction>);
  };

  const isBaseAction =
    action.type === 'delete-base-records' ||
    action.type === 'update-base-property';

  const availableProps = useMemo(() => {
    if (!isBaseAction) return [];
    return collectPropertiesFromBases(bases, action.baseIds).sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })
    );
  }, [isBaseAction, bases, isBaseAction ? action.baseIds : undefined]);

  const selectedPropDef = useMemo(() => {
    if (!isBaseAction) return undefined;
    return availableProps.find((p) => p.key === action.propertyKey);
  }, [isBaseAction, availableProps, isBaseAction ? action.propertyKey : '']);

  const matchedNotes = useMemo(() => {
    if (!isBaseAction) return [];
    return findMatchingNotesInBases(
      bases,
      notes,
      action.baseIds,
      action.propertyKey,
      action.operator,
      action.value
    );
  }, [isBaseAction, bases, notes, action]);

  const operatorMeta = isBaseAction
    ? OPERATOR_OPTIONS.find((o) => o.value === action.operator)
    : undefined;

  // Special Apple Shortcuts If / AND / OR / Else / End If Block
  if (action.type === 'if-condition') {
    const updateCondition = (condIdx: number, patch: Partial<LogicCondition>) => {
      const next = action.conditions.map((c, i) =>
        i === condIdx ? { ...c, ...patch } : c
      );
      onChange({ conditions: next } as Partial<IfConditionAction>);
    };
    const addCondition = () => {
      const newCond: LogicCondition = {
        id: createActionId('cnd'),
        leftValue: availableVars[0]?.token || '{{prev.count}}',
        operator: 'equals',
        rightValue: '',
      };
      onChange({
        conditions: [...action.conditions, newCond],
      } as Partial<IfConditionAction>);
    };
    const removeCondition = (condIdx: number) => {
      if (action.conditions.length <= 1) return;
      onChange({
        conditions: action.conditions.filter((_, i) => i !== condIdx),
      } as Partial<IfConditionAction>);
    };

    const updateBranchAction = (
      branch: 'then' | 'else',
      childIdx: number,
      patch: Partial<ButtonAction>
    ) => {
      const list = branch === 'then' ? action.thenActions : action.elseActions;
      const next = list.map((a, i) =>
        i === childIdx ? ({ ...a, ...patch } as ButtonAction) : a
      );
      onChange(
        (branch === 'then'
          ? { thenActions: next }
          : { elseActions: next }) as Partial<IfConditionAction>
      );
    };
    const removeBranchAction = (branch: 'then' | 'else', childIdx: number) => {
      const list = branch === 'then' ? action.thenActions : action.elseActions;
      const next = list.filter((_, i) => i !== childIdx);
      onChange(
        (branch === 'then'
          ? { thenActions: next }
          : { elseActions: next }) as Partial<IfConditionAction>
      );
    };
    const moveBranchAction = (
      branch: 'then' | 'else',
      childIdx: number,
      delta: -1 | 1
    ) => {
      const list = branch === 'then' ? action.thenActions : action.elseActions;
      const target = childIdx + delta;
      if (target < 0 || target >= list.length) return;
      const next = [...list];
      const [item] = next.splice(childIdx, 1);
      next.splice(target, 0, item);
      onChange(
        (branch === 'then'
          ? { thenActions: next }
          : { elseActions: next }) as Partial<IfConditionAction>
      );
    };

    const renderBranch = (branch: 'then' | 'else', list: ButtonAction[]) => {
      const isTargetingThis =
        insertTarget?.parentId === action.id && insertTarget?.branch === branch;
      return (
        <div className="pl-4 ml-3 border-l-2 border-slate-500/35 space-y-2 py-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
              {branch === 'then'
                ? isEn
                  ? 'If True (Then)'
                  : 'Doğruysa (Then)'
                : isEn
                  ? 'Otherwise (Else)'
                  : 'Değilse (Else)'}
            </span>
            <button
              type="button"
              onClick={() =>
                onSetInsertTarget(
                  isTargetingThis ? null : { parentId: action.id, branch }
                )
              }
              className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium flex items-center gap-1 cursor-pointer transition border ${
                isTargetingThis
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                  : 'bg-[var(--vsc-sidebar-bg)] text-[var(--text-secondary)] border-[var(--vsc-border)] hover:border-[var(--accent)]'
              }`}
            >
              <Plus size={10} />
              <span>
                {isTargetingThis
                  ? isEn
                    ? 'Click action on right →'
                    : 'Sağdan aksiyon seç →'
                  : isEn
                    ? 'Add step'
                    : 'Adım ekle'}
              </span>
            </button>
          </div>

          {list.length === 0 ? (
            <div className="text-[11px] text-[var(--text-faint)] italic py-1">
              {isEn ? 'No steps in this branch.' : 'Bu dalda henüz adım yok.'}
            </div>
          ) : (
            <div className="space-y-2">
              {list.map((child, cIdx) => (
                <ShortcutStepRow
                  key={child.id}
                  index={cIdx}
                  total={list.length}
                  action={child}
                  isExpanded={Boolean(expandedIds[child.id])}
                  previousActions={[...previousActions, ...list.slice(0, cIdx)]}
                  bases={bases}
                  notes={notes}
                  canvases={canvases}
                  folders={folders}
                  templates={templates}
                  members={members}
                  locale={locale}
                  expandedIds={expandedIds}
                  insertTarget={insertTarget}
                  onSetInsertTarget={onSetInsertTarget}
                  onToggleExpandId={onToggleExpandId}
                  onToggleExpand={() => onToggleExpandId(child.id)}
                  onChange={(patch) => updateBranchAction(branch, cIdx, patch)}
                  onMove={(delta) => moveBranchAction(branch, cIdx, delta)}
                  onDuplicate={() => {
                    const copy = {
                      ...child,
                      id: createActionId('act'),
                    } as ButtonAction;
                    const next = [...list];
                    next.splice(cIdx + 1, 0, copy);
                    onChange(
                      (branch === 'then'
                        ? { thenActions: next }
                        : { elseActions: next }) as Partial<IfConditionAction>
                    );
                  }}
                  onRemove={() => removeBranchAction(branch, cIdx)}
                />
              ))}
            </div>
          )}
        </div>
      );
    };

    return (
      <div className="group rounded-xl border border-slate-500/40 bg-[var(--vsc-sidebar-bg)] shadow-sm overflow-hidden">
        {/* If Header */}
        <div className="px-3 py-2.5 bg-slate-500/10 border-b border-slate-500/25 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-slate-600 flex items-center justify-center shrink-0">
              <GitBranch size={14} className="text-white" />
            </span>
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {isEn ? 'If' : 'Eğer'}
            </span>
            {/* AND / OR segmented toggle */}
            <div className="inline-flex rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] p-0.5">
              <button
                type="button"
                onClick={() =>
                  onChange({ logicMode: 'and' } as Partial<IfConditionAction>)
                }
                className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition ${
                  action.logicMode === 'and'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isEn ? 'AND' : 'VE (AND)'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({ logicMode: 'or' } as Partial<IfConditionAction>)
                }
                className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition ${
                  action.logicMode === 'or'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isEn ? 'OR' : 'VEYA (OR)'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              disabled={index === 0}
              onClick={() => onMove(-1)}
              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
            >
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              disabled={index === total - 1}
              onClick={() => onMove(1)}
              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
            >
              <ArrowDown size={12} />
            </button>
            <button
              type="button"
              onClick={onRemove}
              className="p-1 rounded text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>

        {/* Conditions List */}
        <div className="p-3 space-y-2 border-b border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/45">
          {action.conditions.map((cond, cIdx) => {
            const opMeta = LOGIC_OPERATOR_OPTIONS.find(
              (o) => o.value === cond.operator
            );
            return (
              <div key={cond.id} className="space-y-1">
                {cIdx > 0 && (
                  <div className="text-[10px] font-bold uppercase text-[var(--accent)] pl-1">
                    {action.logicMode === 'or'
                      ? isEn
                        ? 'OR'
                        : 'VEYA'
                      : isEn
                        ? 'AND'
                        : 'VE'}
                  </div>
                )}
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                  <input
                    type="text"
                    value={cond.leftValue}
                    onChange={(e) =>
                      updateCondition(cIdx, { leftValue: e.target.value })
                    }
                    placeholder="{{prev.count}}"
                    list={`logic-vars-${cond.id}`}
                    className="flex-1 min-w-[110px] px-2 py-1 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)] font-mono-code"
                  />
                  {availableVars.length > 0 && (
                    <datalist id={`logic-vars-${cond.id}`}>
                      {availableVars.map((v) => (
                        <option key={v.token} value={v.token}>
                          {v.label}
                        </option>
                      ))}
                    </datalist>
                  )}
                  <AppSelect
                    size="xs"
                    value={cond.operator}
                    onChange={(val) =>
                      updateCondition(cIdx, {
                        operator: val as LogicOperator,
                      })
                    }
                    options={LOGIC_OPERATOR_OPTIONS.map((op) => ({
                      value: op.value,
                      label: isEn ? op.labelEn : op.labelTr,
                    }))}
                    className="min-w-[140px]"
                  />
                  {opMeta?.needsRight && (
                    <input
                      type="text"
                      value={cond.rightValue}
                      onChange={(e) =>
                        updateCondition(cIdx, { rightValue: e.target.value })
                      }
                      placeholder={isEn ? 'Value' : 'Değer'}
                      className="flex-1 min-w-[90px] px-2 py-1 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                    />
                  )}
                  {action.conditions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeCondition(cIdx)}
                      className="p-1 rounded text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          <button
            type="button"
            onClick={addCondition}
            className="text-[11px] font-medium text-[var(--accent)] hover:underline flex items-center gap-1 cursor-pointer pt-0.5"
          >
            <Plus size={11} />
            <span>{isEn ? 'Add condition' : 'Koşul ekle'}</span>
          </button>
        </div>

        {/* Nested Branches */}
        <div className="p-2.5 space-y-2 bg-[var(--vsc-editor-bg)]/25">
          {renderBranch('then', action.thenActions)}
          {renderBranch('else', action.elseActions)}
        </div>

        {/* End If Footer */}
        <div className="px-3 py-1.5 bg-slate-500/10 border-t border-slate-500/25 flex items-center gap-2 text-[11px] font-semibold text-[var(--text-muted)]">
          <GitBranch size={11} />
          <span>{isEn ? 'End If' : 'Eğer Sonu (End If)'}</span>
        </div>
      </div>
    );
  }

  // Special Apple Shortcuts Comment Card
  if (action.type === 'comment') {
    return (
      <div className="group rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
            <AlignLeft size={13} />
            <span>{isEn ? 'Comment' : 'Açıklama'}</span>
          </div>
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
            <button
              type="button"
              disabled={index === 0}
              onClick={() => onMove(-1)}
              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
            >
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              disabled={index === total - 1}
              onClick={() => onMove(1)}
              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
            >
              <ArrowDown size={12} />
            </button>
            <button
              type="button"
              onClick={onRemove}
              className="p-1 rounded text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
            >
              <X size={12} />
            </button>
          </div>
        </div>
        <textarea
          value={action.text}
          onChange={(e) => onChange({ text: e.target.value })}
          rows={2}
          placeholder={
            isEn
              ? 'Write a note explaining what the steps below do...'
              : 'Bu akışın ne yaptığını açıklayan bir not yaz...'
          }
          className="w-full px-2.5 py-1.5 rounded-lg border border-amber-500/25 bg-black/15 text-xs text-[var(--text-primary)] focus:outline-none focus:border-amber-400/60 resize-y"
        />
      </div>
    );
  }

  const pillClass =
    'inline-flex items-center px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] font-medium text-[11.5px] mx-0.5 max-w-[180px] truncate align-middle';

  const renderSentenceSummary = () => {
    switch (action.type) {
      case 'delete-base-records':
        return (
          <span>
            {isEn ? 'Delete files in' : 'Şurada dosya sil:'}
            <span className={pillClass}>
              {action.baseIds.length
                ? `${action.baseIds.length} Base`
                : isEn
                  ? 'Select Bases'
                  : 'Base seç'}
            </span>
            {isEn ? 'where' : 'koşul:'}
            <span className={pillClass}>{action.propertyKey || 'status'}</span>
            {operatorMeta?.needsValue && (
              <span className={pillClass}>
                {action.value || (isEn ? 'Value' : 'Değer')}
              </span>
            )}
          </span>
        );
      case 'update-base-property':
        return (
          <span>
            {isEn ? 'Update' : 'Güncelle:'}
            <span className={pillClass}>
              {action.baseIds.length ? `${action.baseIds.length} Base` : 'Base'}
            </span>
            {isEn ? 'set' : '→'}
            <span className={pillClass}>{action.targetPropertyKey || 'status'}</span>
            <span className={pillClass}>
              {action.targetValue || (isEn ? 'Value' : 'Değer')}
            </span>
          </span>
        );
      case 'create-folder-with-templates':
        return (
          <span>
            {isEn ? 'Create folder' : 'Klasör aç:'}
            <span className={pillClass}>{action.folderName || 'Folder'}</span>
            {isEn ? 'with' : 'içine:'}
            <span className={pillClass}>
              {action.templateIds.length}{' '}
              {isEn ? 'template(s)' : 'şablon'}
            </span>
          </span>
        );
      case 'create-note':
        return (
          <span>
            {isEn ? 'Create blank note' : 'Boş not oluştur:'}
            <span className={pillClass}>{action.title || (isEn ? 'Untitled' : 'Yeni Not')}</span>
            {action.folder && (
              <>
                {isEn ? 'in' : 'konum:'}
                <span className={pillClass}>
                  {action.folder === PREV_FOLDER_TOKEN
                    ? isEn
                      ? 'Previous Folder'
                      : 'Önceki Klasör'
                    : action.folder}
                </span>
              </>
            )}
          </span>
        );
      case 'create-note-from-template': {
        const tpl = templates.find((t) => t.id === action.templateId);
        return (
          <span>
            {isEn ? 'Create note from' : "Şablondan not aç:"}
            <span className={pillClass}>
              {tpl ? `${tpl.icon} ${tpl.name}` : isEn ? 'Template' : 'Şablon'}
            </span>
            {action.folderOverride && (
              <>
                {isEn ? 'in' : 'konum:'}
                <span className={pillClass}>
                  {action.folderOverride === PREV_FOLDER_TOKEN
                    ? isEn
                      ? 'Previous Folder'
                      : 'Önceki Klasör'
                    : action.folderOverride}
                </span>
              </>
            )}
          </span>
        );
      }
      case 'open-base': {
        const b = bases.find((item) => item.id === action.baseId);
        return (
          <span>
            {isEn ? 'Open Base' : 'Base aç:'}
            <span className={pillClass}>
              {action.baseId === PREV_BASE_TOKEN
                ? isEn
                  ? 'Previous Base'
                  : 'Önceki Base'
                : b?.name || 'Base'}
            </span>
          </span>
        );
      }
      case 'open-canvas': {
        const c = canvases.find((item) => item.id === action.canvasId);
        return (
          <span>
            {isEn ? 'Open Canvas' : 'Canvas aç:'}
            <span className={pillClass}>
              {action.canvasId === PREV_CANVAS_TOKEN
                ? isEn
                  ? 'Previous Canvas'
                  : 'Önceki Canvas'
                : c?.name || 'Canvas'}
            </span>
          </span>
        );
      }
      case 'open-note': {
        const n = notes.find((item) => item.id === action.noteId);
        return (
          <span>
            {isEn ? 'Open Note' : 'Not aç:'}
            <span className={pillClass}>
              {action.noteId === PREV_NOTE_TOKEN
                ? isEn
                  ? 'Previous Note'
                  : 'Önceki Not'
                : n?.title || (isEn ? 'Note' : 'Not')}
            </span>
          </span>
        );
      }
      case 'ask-input':
        return (
          <span>
            {isEn ? 'Ask for Input with' : 'Değer sor:'}
            <span className={pillClass}>
              {action.prompt || (isEn ? 'Prompt' : 'Soru')}
            </span>
            {action.outputVar?.trim() && (
              <span className={pillClass}>→ {`{{vars.${action.outputVar.trim()}}}`}</span>
            )}
          </span>
        );
      case 'text-block':
        return (
          <span>
            {isEn ? 'Text:' : 'Metin:'}
            <span className={pillClass}>
              {action.text.trim()
                ? action.text.trim().slice(0, 36) +
                  (action.text.trim().length > 36 ? '…' : '')
                : isEn
                  ? 'Empty text'
                  : 'Boş metin'}
            </span>
            {action.outputVar?.trim() && (
              <span className={pillClass}>→ {`{{vars.${action.outputVar.trim()}}}`}</span>
            )}
          </span>
        );
      case 'set-variable':
        return (
          <span>
            {isEn ? 'Set' : 'Ata:'}
            <span className={pillClass}>
              {action.varName.trim() || 'param'}
            </span>
            {isEn ? 'to' : '='}
            <span className={pillClass}>
              {action.value.trim() || '""'}
            </span>
          </span>
        );
      case 'get-clipboard':
        return (
          <span>
            {isEn ? 'Get clipboard' : 'Panodan al'}
            {action.outputVar?.trim() && (
              <span className={pillClass}>→ {`{{vars.${action.outputVar.trim()}}}`}</span>
            )}
          </span>
        );
      case 'copy-to-clipboard':
        return (
          <span>
            {isEn ? 'Copy' : 'Panoya kopyala:'}
            <span className={pillClass}>
              {action.value.trim() || '{{prev.result}}'}
            </span>
            {isEn ? 'to clipboard' : ''}
          </span>
        );
      case 'count-items':
        return (
          <span>
            {isEn ? 'Count' : 'Say:'}
            <span className={pillClass}>{action.mode}</span>
            {isEn ? 'in' : '→'}
            <span className={pillClass}>
              {action.source.trim() || '{{prev.result}}'}
            </span>
            {action.outputVar?.trim() && (
              <span className={pillClass}>→ {`{{vars.${action.outputVar.trim()}}}`}</span>
            )}
          </span>
        );
      case 'get-urls':
        return (
          <span>
            {isEn ? 'Get URLs from' : "URL'leri çıkar:"}
            <span className={pillClass}>
              {action.source.trim() || '{{prev.result}}'}
            </span>
            {action.outputVar?.trim() && (
              <span className={pillClass}>→ {`{{vars.${action.outputVar.trim()}}}`}</span>
            )}
          </span>
        );
      case 'show-toast':
        return (
          <span>
            {isEn ? 'Show notification' : 'Bildirim göster:'}
            <span className={pillClass}>
              {action.message || (isEn ? 'Message' : 'Mesaj')}
            </span>
          </span>
        );
      case 'mention-members': {
        const targetNote = notes.find((n) => n.id === action.targetNoteId);
        return (
          <span>
            {isEn ? 'Mention' : 'Mentionla:'}
            <span className={pillClass}>
              {action.includeAll
                ? '@all'
                : `${action.memberHandles.length} ${isEn ? 'member(s)' : 'üye'}`}
            </span>
            {isEn ? 'in' : '→'}
            <span className={pillClass}>
              {action.targetNoteId === PREV_NOTE_TOKEN
                ? isEn
                  ? 'Previous Note'
                  : 'Önceki Not'
                : targetNote?.title || (isEn ? 'Select Note' : 'Not seç')}
            </span>
          </span>
        );
      }
      case 'append-to-note': {
        const targetNote = notes.find((n) => n.id === action.targetNoteId);
        return (
          <span>
            {action.asTask
              ? isEn
                ? 'Add task to'
                : 'Görev ekle:'
              : isEn
                ? 'Append to'
                : 'Nota ekle:'}
            <span className={pillClass}>
              {action.targetNoteId === PREV_NOTE_TOKEN
                ? isEn
                  ? 'Previous Note'
                  : 'Önceki Not'
                : targetNote?.title || (isEn ? 'Select Note' : 'Not seç')}
            </span>
          </span>
        );
      }
      case 'stop-flow':
        return (
          <span>
            {isEn ? 'Stop shortcut' : 'Akışı durdur'}
            {action.message && (
              <span className={pillClass}>{action.message}</span>
            )}
          </span>
        );
      case 'collect-links': {
        const targetNote = notes.find((n) => n.id === action.targetNoteId);
        return (
          <span>
            {isEn ? 'Collect' : 'Topla:'}
            <span className={pillClass}>{action.linkFilter}</span>
            {isEn ? 'into' : '→'}
            <span className={pillClass}>
              {action.targetNoteId === PREV_NOTE_TOKEN
                ? isEn
                  ? 'Previous Note'
                  : 'Önceki Not'
                : targetNote?.title || (isEn ? 'Note' : 'Not')}
            </span>
          </span>
        );
      }
      case 'clean-links':
        return (
          <span>
            {action.mode === 'remove'
              ? isEn
                ? 'Remove'
                : 'Sil:'
              : isEn
                ? 'Unlink'
                : 'Bağlantıyı kaldır:'}
            <span className={pillClass}>{action.linkFilter}</span>
            {isEn ? 'in' : 'kapsam:'}
            <span className={pillClass}>
              {action.scope === 'bases'
                ? `${action.baseIds.length} Base`
                : isEn
                  ? 'Entire Vault'
                  : 'Tüm Vault'}
            </span>
          </span>
        );
      case 'link-unlinked-mentions':
        return (
          <span>
            {isEn ? 'Link unlinked mentions in' : 'Unlinked bahisleri bağla:'}
            <span className={pillClass}>
              {action.scope === 'bases'
                ? `${action.baseIds.length} Base`
                : isEn
                  ? 'Entire Vault'
                  : 'Tüm Vault'}
            </span>
          </span>
        );
      case 'find-notes-containing':
        return (
          <span>
            {isEn ? 'Notes containing' : 'İçeren notlar:'}
            <span className={pillClass}>
              {action.query.trim() || (isEn ? 'keyword...' : 'anahtar kelime...')}
            </span>
            {isEn ? 'in' : 'kapsam:'}
            <span className={pillClass}>
              {action.scope === 'bases'
                ? `${action.baseIds.length} Base`
                : action.scope === 'folder'
                  ? action.folderPath === PREV_FOLDER_TOKEN
                    ? isEn
                      ? 'Previous Folder'
                      : 'Önceki Klasör'
                    : action.folderPath || (isEn ? 'Root' : 'Ana Klasör')
                  : isEn
                    ? 'Entire Vault'
                    : 'Tüm Vault'}
            </span>
            {(action.eachActions?.length || 0) > 0 && (
              <span className={pillClass}>
                → {action.eachActions.length}{' '}
                {isEn ? 'step(s)' : 'adım'}
              </span>
            )}
          </span>
        );
      case 'find-folders-containing':
        return (
          <span>
            {isEn ? 'Folders containing' : 'İçeren klasörler:'}
            <span className={pillClass}>
              {action.query.trim() || (isEn ? 'keyword...' : 'anahtar kelime...')}
            </span>
            <span className={pillClass}>
              {action.matchTarget === 'note_content'
                ? isEn
                  ? 'By note content'
                  : 'Not içeriğine göre'
                : isEn
                  ? 'By folder name'
                  : 'Klasör adına göre'}
            </span>
            {(action.eachActions?.length || 0) > 0 && (
              <span className={pillClass}>
                → {action.eachActions.length} {isEn ? 'step(s)' : 'adım'}
              </span>
            )}
          </span>
        );
      case 'find-empty-folders':
        return (
          <span>
            {isEn ? 'Empty folders' : 'Boş klasörler'}
            {action.parentFolder?.trim() && (
              <span className={pillClass}>{action.parentFolder.trim()}</span>
            )}
            {action.includeNestedEmpty && (
              <span className={pillClass}>
                {isEn ? 'Incl. nested empty' : 'İç içe boşlar dahil'}
              </span>
            )}
            {(action.eachActions?.length || 0) > 0 && (
              <span className={pillClass}>
                → {action.eachActions.length} {isEn ? 'step(s)' : 'adım'}
              </span>
            )}
          </span>
        );
      case 'delete-folder':
        return (
          <span>
            {isEn ? 'Delete folder' : 'Klasör sil:'}
            <span className={pillClass}>
              {action.folder === PREV_FOLDER_TOKEN
                ? isEn
                  ? 'Previous Folder'
                  : 'Önceki Klasör'
                : action.folder.trim() || (isEn ? 'Not selected' : 'Seçilmedi')}
            </span>
            {(action.onlyIfEmpty ?? true) && (
              <span className={pillClass}>
                {isEn ? 'Only if empty' : 'Sadece boşsa'}
              </span>
            )}
            {action.recursive && (
              <span className={pillClass}>
                {isEn ? 'Recursive parents' : 'Özyinelemeli üst'}
              </span>
            )}
          </span>
        );
      case 'find-canvases-containing':
        return (
          <span>
            {isEn ? 'Canvases containing' : "İçeren canvas'lar:"}
            <span className={pillClass}>
              {action.query.trim() || (isEn ? 'keyword...' : 'anahtar kelime...')}
            </span>
            {(action.eachActions?.length || 0) > 0 && (
              <span className={pillClass}>
                → {action.eachActions.length} {isEn ? 'step(s)' : 'adım'}
              </span>
            )}
          </span>
        );
      case 'find-bases-containing':
        return (
          <span>
            {isEn ? 'Bases containing' : "İçeren base'ler:"}
            <span className={pillClass}>
              {action.query.trim() || (isEn ? 'keyword...' : 'anahtar kelime...')}
            </span>
            {(action.eachActions?.length || 0) > 0 && (
              <span className={pillClass}>
                → {action.eachActions.length} {isEn ? 'step(s)' : 'adım'}
              </span>
            )}
          </span>
        );
    }
  };

  return (
    <div className="group rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] shadow-sm overflow-hidden transition">
      {/* Compact Apple Shortcuts Action Row */}
      <div
        onClick={onToggleExpand}
        className="px-3 py-2.5 flex items-center gap-2.5 cursor-pointer hover:bg-[var(--vsc-hover)]/50 transition select-none"
      >
        {catalogMeta && (
          <span
            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 shadow-sm"
            style={{ backgroundColor: catalogMeta.badgeBg }}
          >
            {catalogMeta.icon}
          </span>
        )}

        <div className="flex-1 min-w-0 text-xs text-[var(--text-primary)] leading-relaxed">
          {renderSentenceSummary()}
        </div>

        <div
          className="flex items-center gap-0.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 opacity-0 group-hover:opacity-100 cursor-pointer transition"
            title={isEn ? 'Move up' : 'Yukarı taşı'}
          >
            <ArrowUp size={12} />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 opacity-0 group-hover:opacity-100 cursor-pointer transition"
            title={isEn ? 'Move down' : 'Aşağı taşı'}
          >
            <ArrowDown size={12} />
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] opacity-0 group-hover:opacity-100 cursor-pointer transition"
            title={isEn ? 'Duplicate' : 'Çoğalt'}
          >
            <Copy size={12} />
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="p-1 rounded text-[var(--text-muted)] hover:text-rose-400 opacity-0 group-hover:opacity-100 cursor-pointer transition"
            title={isEn ? 'Remove' : 'Kaldır'}
          >
            <Trash2 size={12} />
          </button>
          <button
            type="button"
            onClick={onToggleExpand}
            className="p-1 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-active)] cursor-pointer transition"
          >
            <ChevronRight
              size={14}
              className={`transition-transform ${isExpanded ? 'rotate-90' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Expanded Configuration Drawer */}
      {isExpanded && (
        <div className="px-3.5 pb-3.5 pt-2.5 border-t border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)]/60 space-y-3 text-xs">
          {(action.type === 'delete-base-records' ||
            action.type === 'update-base-property') && (
            <>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1.5">
                  {isEn ? 'Target Bases' : "Hedef Base'ler"}
                </label>
                {bases.length === 0 ? (
                  <div className="text-[11px] text-[var(--text-faint)] italic">
                    {isEn
                      ? 'No Bases found in this vault.'
                      : 'Bu vault içinde Base bulunamadı.'}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {bases.map((base) => {
                      const selected = action.baseIds.includes(base.id);
                      return (
                        <button
                          key={base.id}
                          type="button"
                          onClick={() => {
                            const next = selected
                              ? action.baseIds.filter((id) => id !== base.id)
                              : [...action.baseIds, base.id];
                            onChange({ baseIds: next });
                          }}
                          className={`px-2 py-1 rounded-md border text-[11px] flex items-center gap-1.5 cursor-pointer transition ${
                            selected
                              ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)] font-medium'
                              : 'bg-[var(--vsc-sidebar-bg)] border-[var(--vsc-border)] text-[var(--text-muted)] hover:border-[var(--vsc-border-strong)]'
                          }`}
                        >
                          <Database size={11} className="shrink-0" />
                          <span className="truncate max-w-[160px]">
                            {base.name}
                          </span>
                          {selected && (
                            <Check size={11} className="text-[var(--accent)]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Property' : 'Özellik'}
                  </label>
                  {availableProps.length > 0 ? (
                    <AppSelect
                      size="xs"
                      value={
                        availableProps.some((p) => p.key === action.propertyKey)
                          ? action.propertyKey
                          : availableProps[0].key
                      }
                      onChange={(val) => onChange({ propertyKey: val })}
                      options={availableProps.map((p) => ({
                        value: p.key,
                        label: `${p.label} (${p.key})`,
                      }))}
                    />
                  ) : (
                    <input
                      type="text"
                      value={action.propertyKey}
                      onChange={(e) => onChange({ propertyKey: e.target.value })}
                      placeholder="status"
                      className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Condition' : 'Koşul'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.operator}
                    onChange={(val) =>
                      onChange({
                        operator: val as BasePropertyOperator,
                      })
                    }
                    options={OPERATOR_OPTIONS.map((op) => ({
                      value: op.value,
                      label: isEn ? op.labelEn : op.labelTr,
                    }))}
                  />
                </div>

                {operatorMeta?.needsValue && (
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                      {isEn ? 'Value' : 'Değer'}
                    </label>
                    <input
                      type="text"
                      value={action.value}
                      onFocus={() => setFocusedField('value')}
                      onChange={(e) => onChange({ value: e.target.value })}
                      placeholder={isEn ? 'e.g. Done' : 'örn. Tamamlandı'}
                      list={`prop-opts-${action.id}`}
                      className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                    />
                    {selectedPropDef?.options &&
                      selectedPropDef.options.length > 0 && (
                        <datalist id={`prop-opts-${action.id}`}>
                          {selectedPropDef.options.map((opt) => (
                            <option key={opt.value} value={opt.value} />
                          ))}
                        </datalist>
                      )}
                  </div>
                )}
              </div>

              {selectedPropDef?.options &&
                selectedPropDef.options.length > 0 &&
                operatorMeta?.needsValue && (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] text-[var(--text-muted)] mr-1">
                      {isEn ? 'Quick pick:' : 'Hızlı seç:'}
                    </span>
                    {selectedPropDef.options.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChange({ value: opt.value })}
                        className={`px-1.5 py-0.5 rounded text-[10px] border cursor-pointer transition ${
                          action.value === opt.value
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                            : 'bg-[var(--vsc-sidebar-bg)] border-[var(--vsc-border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.value}
                      </button>
                    ))}
                  </div>
                )}

              {action.type === 'update-base-property' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[var(--vsc-border)]/70">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                      {isEn ? 'Target Property to Set' : 'Güncellenecek Özellik'}
                    </label>
                    {availableProps.length > 0 ? (
                      <AppSelect
                        size="xs"
                        value={action.targetPropertyKey}
                        onChange={(val) => onChange({ targetPropertyKey: val })}
                        options={availableProps.map((p) => ({
                          value: p.key,
                          label: `${p.label} (${p.key})`,
                        }))}
                      />
                    ) : (
                      <input
                        type="text"
                        value={action.targetPropertyKey}
                        onChange={(e) =>
                          onChange({ targetPropertyKey: e.target.value })
                        }
                        className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                      />
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                      {isEn ? 'New Value' : 'Yeni Değer'}
                    </label>
                    <input
                      type="text"
                      value={action.targetValue}
                      onFocus={() => setFocusedField('targetValue')}
                      onChange={(e) => onChange({ targetValue: e.target.value })}
                      placeholder={isEn ? 'e.g. Archived' : 'örn. Arşiv'}
                      className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                    />
                  </div>
                </div>
              )}

              <div className="text-[11px] text-[var(--text-muted)]">
                {action.baseIds.length === 0
                  ? isEn
                    ? 'Select at least one Base above.'
                    : 'Yukarıdan en az bir Base seç.'
                  : isEn
                    ? `Currently matching: ${matchedNotes.length} file(s)`
                    : `Şu an eşleşen: ${matchedNotes.length} dosya`}
              </div>
            </>
          )}

          {action.type === 'create-folder-with-templates' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Parent Folder' : 'Üst Klasör'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.parentFolder}
                    onChange={(val) => onChange({ parentFolder: val })}
                    options={[
                      {
                        value: '',
                        label: isEn ? '/ (Vault Root)' : '/ (Ana Dizin)',
                      },
                      ...(hasPrevFolderStep
                        ? [
                            {
                              value: PREV_FOLDER_TOKEN,
                              label: isEn
                                ? 'Folder from previous step'
                                : 'Önceki adımdaki klasör',
                            },
                          ]
                        : []),
                      ...folders.map((f) => ({ value: f, label: f })),
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'New Folder Name' : 'Yeni Klasör Adı'}
                  </label>
                  <input
                    type="text"
                    value={action.folderName}
                    onFocus={() => setFocusedField('folderName')}
                    onChange={(e) => onChange({ folderName: e.target.value })}
                    placeholder="Sprint {{date}}"
                    className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] text-[var(--text-muted)]">
                  {isEn ? 'Placeholders:' : 'Değişkenler:'}
                </span>
                {['{{date}}', '{{YYYY-MM}}', '{{time}}'].map((ph) => (
                  <button
                    key={ph}
                    type="button"
                    onClick={() =>
                      onChange({
                        folderName: `${action.folderName} ${ph}`.trim(),
                      })
                    }
                    className="px-1.5 py-0.5 rounded bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] text-[10px] font-mono-code text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {ph}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1.5">
                  {isEn
                    ? 'Markdown Templates to Create Inside'
                    : "İçinde Açılacak Markdown Template'leri"}
                </label>
                {templates.length === 0 ? (
                  <div className="text-[11px] text-[var(--text-faint)] italic">
                    {isEn
                      ? 'No templates available.'
                      : 'Kullanılabilir template bulunamadı.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
                    {templates.map((tpl) => {
                      const checked = action.templateIds.includes(tpl.id);
                      return (
                        <label
                          key={tpl.id}
                          className={`flex items-center gap-2 px-2 py-1.5 rounded border cursor-pointer transition ${
                            checked
                              ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                              : 'bg-[var(--vsc-sidebar-bg)] border-[var(--vsc-border)] text-[var(--text-secondary)] hover:border-[var(--vsc-border-strong)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              const next = checked
                                ? action.templateIds.filter((id) => id !== tpl.id)
                                : [...action.templateIds, tpl.id];
                              onChange({ templateIds: next });
                            }}
                            className="accent-[var(--accent)]"
                          />
                          <span className="shrink-0 text-xs">{tpl.icon}</span>
                          <span className="text-[11px] font-medium truncate">
                            {tpl.name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(action.askFolderNameOnRun)}
                    onChange={(e) =>
                      onChange({ askFolderNameOnRun: e.target.checked })
                    }
                    className="accent-[var(--accent)]"
                  />
                  <span>
                    {isEn
                      ? 'Ask folder name when clicked'
                      : 'Tıklandığında klasör adını sor'}
                  </span>
                </label>

                <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={action.openCreatedNotes !== false}
                    onChange={(e) =>
                      onChange({ openCreatedNotes: e.target.checked })
                    }
                    className="accent-[var(--accent)]"
                  />
                  <span>
                    {isEn
                      ? 'Open created notes in tabs'
                      : 'Oluşturulan notları sekmede aç'}
                  </span>
                </label>
              </div>
            </>
          )}

          {action.type === 'create-note' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Note Title' : 'Not Başlığı'}
                  </label>
                  <input
                    type="text"
                    value={action.title}
                    onFocus={() => setFocusedField('title')}
                    onChange={(e) => onChange({ title: e.target.value })}
                    placeholder={isEn ? 'New Note {{date}}' : 'Yeni Not {{date}}'}
                    className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Folder' : 'Klasör'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.folder}
                    onChange={(val) => onChange({ folder: val })}
                    options={[
                      {
                        value: '',
                        label: isEn ? '/ (Vault Root)' : '/ (Ana Dizin)',
                      },
                      ...(hasPrevFolderStep
                        ? [
                            {
                              value: PREV_FOLDER_TOKEN,
                              label: isEn
                                ? 'Folder from previous step'
                                : 'Önceki adımdaki klasör',
                            },
                          ]
                        : []),
                      ...folders.map((f) => ({ value: f, label: f })),
                    ]}
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Initial Content (optional)' : 'Başlangıç İçeriği (isteğe bağlı)'}
                </label>
                <textarea
                  value={action.content || ''}
                  onFocus={() => setFocusedField('content')}
                  onChange={(e) => onChange({ content: e.target.value })}
                  rows={2}
                  placeholder={isEn ? 'Leave empty for blank note' : 'Boş not için boş bırak'}
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)] resize-y"
                />
              </div>
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={action.openInTab !== false}
                  onChange={(e) => onChange({ openInTab: e.target.checked })}
                  className="accent-[var(--accent)]"
                />
                <span>
                  {isEn ? 'Open created note in tab' : 'Oluşturulan notu sekmede aç'}
                </span>
              </label>
            </div>
          )}

          {action.type === 'create-note-from-template' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Template' : 'Template'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.templateId || templates[0]?.id || ''}
                    onChange={(val) => onChange({ templateId: val })}
                    options={
                      templates.length === 0
                        ? [{ value: '', label: isEn ? 'No templates' : 'Template yok' }]
                        : templates.map((tpl) => ({
                            value: tpl.id,
                            label: `${tpl.icon} ${tpl.name}`,
                          }))
                    }
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Target Folder' : 'Hedef Klasör'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.folderOverride || ''}
                    onChange={(val) => onChange({ folderOverride: val })}
                    options={[
                      {
                        value: '',
                        label: isEn ? "Template's default folder" : 'Template varsayılanı',
                      },
                      ...(hasPrevFolderStep
                        ? [
                            {
                              value: PREV_FOLDER_TOKEN,
                              label: isEn
                                ? 'Folder from previous step'
                                : 'Önceki adımdaki klasör',
                            },
                          ]
                        : []),
                      ...folders.map((f) => ({ value: f, label: f })),
                    ]}
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Note Title Override (optional)' : 'Not Başlığı (isteğe bağlı)'}
                </label>
                <input
                  type="text"
                  value={action.titleOverride || ''}
                  onFocus={() => setFocusedField('titleOverride')}
                  onChange={(e) => onChange({ titleOverride: e.target.value })}
                  placeholder={
                    isEn
                      ? 'Leave empty for template default, or use {{prev.folder}}'
                      : 'Boşsa şablon başlığı kullanılır, veya {{prev.folder}} yaz'
                  }
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={action.openInTab !== false}
                  onChange={(e) => onChange({ openInTab: e.target.checked })}
                  className="accent-[var(--accent)]"
                />
                <span>
                  {isEn ? 'Open created note in tab' : 'Oluşturulan notu sekmede aç'}
                </span>
              </label>
            </div>
          )}

          {action.type === 'open-base' && (
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                {isEn ? 'Base to Open' : 'Açılacak Base'}
              </label>
              <AppSelect
                size="xs"
                value={
                  action.baseId ||
                  (hasPrevBaseStep ? PREV_BASE_TOKEN : bases[0]?.id || '')
                }
                onChange={(val) => onChange({ baseId: val })}
                options={
                  !hasPrevBaseStep && bases.length === 0
                    ? [{ value: '', label: isEn ? 'No Bases' : 'Base yok' }]
                    : [
                        ...(hasPrevBaseStep
                          ? [
                              {
                                value: PREV_BASE_TOKEN,
                                label: isEn
                                  ? 'Base from previous step'
                                  : 'Önceki adımdaki Base',
                              },
                            ]
                          : []),
                        ...bases.map((b) => ({ value: b.id, label: b.name })),
                      ]
                }
              />
            </div>
          )}

          {action.type === 'open-canvas' && (
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                {isEn ? 'Canvas to Open' : 'Açılacak Canvas'}
              </label>
              <AppSelect
                size="xs"
                value={
                  action.canvasId ||
                  (hasPrevCanvasStep ? PREV_CANVAS_TOKEN : canvases[0]?.id || '')
                }
                onChange={(val) => onChange({ canvasId: val })}
                options={
                  !hasPrevCanvasStep && canvases.length === 0
                    ? [{ value: '', label: isEn ? 'No Canvases' : 'Canvas yok' }]
                    : [
                        ...(hasPrevCanvasStep
                          ? [
                              {
                                value: PREV_CANVAS_TOKEN,
                                label: isEn
                                  ? 'Canvas from previous step'
                                  : 'Önceki adımdaki Canvas',
                              },
                            ]
                          : []),
                        ...canvases.map((c) => ({
                          value: c.id,
                          label: c.folder ? `${c.folder}/${c.name}` : c.name,
                        })),
                      ]
                }
              />
            </div>
          )}

          {action.type === 'open-note' && (
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                {isEn ? 'Note to Open' : 'Açılacak Not'}
              </label>
              <AppSelect
                size="xs"
                value={
                  action.noteId ||
                  (hasPrevNoteStep ? PREV_NOTE_TOKEN : notes[0]?.id || '')
                }
                onChange={(val) => onChange({ noteId: val })}
                options={
                  !hasPrevNoteStep && notes.length === 0
                    ? [{ value: '', label: isEn ? 'No Notes' : 'Not yok' }]
                    : [
                        ...(hasPrevNoteStep
                          ? [
                              {
                                value: PREV_NOTE_TOKEN,
                                label: isEn
                                  ? 'Note from previous step'
                                  : 'Önceki adımdaki not',
                              },
                            ]
                          : []),
                        ...notes.map((n) => ({
                          value: n.id,
                          label: n.folder ? `${n.folder}/${n.title}` : n.title,
                        })),
                      ]
                }
              />
            </div>
          )}

          {action.type === 'ask-input' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Prompt Question' : 'Kullanıcıya Sorulacak Soru'}
                </label>
                <input
                  type="text"
                  value={action.prompt}
                  onFocus={() => setFocusedField('prompt')}
                  onChange={(e) => onChange({ prompt: e.target.value })}
                  placeholder={isEn ? 'e.g. Sprint Name?' : 'örn. Sprint Adı?'}
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Default Value (optional)' : 'Varsayılan Değer'}
                </label>
                <input
                  type="text"
                  value={action.defaultValue || ''}
                  onChange={(e) => onChange({ defaultValue: e.target.value })}
                  placeholder="Sprint {{date}}"
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Save to Parameter (optional)' : 'Parametre Adı (isteğe bağlı)'}
                </label>
                <input
                  type="text"
                  value={action.outputVar || ''}
                  onChange={(e) => onChange({ outputVar: e.target.value })}
                  placeholder="e.g. breakLength"
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)] font-mono-code"
                />
              </div>
            </div>
          )}

          {action.type === 'text-block' && (
            <div className="space-y-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Text / Template' : 'Metin / Şablon'}
                </label>
                <textarea
                  value={action.text}
                  onFocus={() => setFocusedField('text')}
                  onChange={(e) => onChange({ text: e.target.value })}
                  rows={2}
                  placeholder={
                    isEn
                      ? 'e.g. https://example.com/?q={{prev.result}}'
                      : 'örn. https://example.com/?q={{prev.result}}'
                  }
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)] resize-y"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Save to Parameter (optional)' : 'Parametre Adı (isteğe bağlı)'}
                </label>
                <input
                  type="text"
                  value={action.outputVar || ''}
                  onChange={(e) => onChange({ outputVar: e.target.value })}
                  placeholder="e.g. targetUrl"
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)] font-mono-code"
                />
              </div>
            </div>
          )}

          {action.type === 'set-variable' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Parameter Name' : 'Parametre Adı'}
                </label>
                <input
                  type="text"
                  value={action.varName}
                  onChange={(e) => onChange({ varName: e.target.value })}
                  placeholder="e.g. summary"
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)] font-mono-code"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Value' : 'Değer'}
                </label>
                <input
                  type="text"
                  value={action.value}
                  onFocus={() => setFocusedField('value')}
                  onChange={(e) => onChange({ value: e.target.value })}
                  placeholder="{{prev.result}}"
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                />
              </div>
            </div>
          )}

          {action.type === 'get-clipboard' && (
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                {isEn ? 'Save to Parameter (optional)' : 'Parametre Adı (isteğe bağlı)'}
              </label>
              <input
                type="text"
                value={action.outputVar || ''}
                onChange={(e) => onChange({ outputVar: e.target.value })}
                placeholder="e.g. clipText"
                className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)] font-mono-code"
              />
            </div>
          )}

          {action.type === 'copy-to-clipboard' && (
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                {isEn ? 'Value to Copy' : 'Kopyalanacak Değer'}
              </label>
              <input
                type="text"
                value={action.value}
                onFocus={() => setFocusedField('value')}
                onChange={(e) => onChange({ value: e.target.value })}
                placeholder="{{prev.result}}"
                className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
              />
            </div>
          )}

          {action.type === 'count-items' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Input / Parameter' : 'Kaynak / Parametre'}
                </label>
                <input
                  type="text"
                  value={action.source}
                  onFocus={() => setFocusedField('source')}
                  onChange={(e) => onChange({ source: e.target.value })}
                  placeholder="{{prev.result}}"
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Count Mode' : 'Sayım Türü'}
                </label>
                <AppSelect
                  size="xs"
                  value={action.mode}
                  onChange={(val) =>
                    onChange({ mode: val as 'lines' | 'words' | 'chars' })
                  }
                  options={[
                    { value: 'lines', label: isEn ? 'Lines / Items' : 'Satır / Öğe' },
                    { value: 'words', label: isEn ? 'Words' : 'Kelime' },
                    { value: 'chars', label: isEn ? 'Characters' : 'Karakter' },
                  ]}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Save to Parameter (optional)' : 'Parametre Adı (isteğe bağlı)'}
                </label>
                <input
                  type="text"
                  value={action.outputVar || ''}
                  onChange={(e) => onChange({ outputVar: e.target.value })}
                  placeholder="e.g. itemCount"
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)] font-mono-code"
                />
              </div>
            </div>
          )}

          {action.type === 'get-urls' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Source Text / Parameter' : 'Kaynak Metin / Parametre'}
                </label>
                <input
                  type="text"
                  value={action.source}
                  onFocus={() => setFocusedField('source')}
                  onChange={(e) => onChange({ source: e.target.value })}
                  placeholder="{{prev.result}}"
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Save to Parameter (optional)' : 'Parametre Adı (isteğe bağlı)'}
                </label>
                <input
                  type="text"
                  value={action.outputVar || ''}
                  onChange={(e) => onChange({ outputVar: e.target.value })}
                  placeholder="e.g. extractedUrls"
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)] font-mono-code"
                />
              </div>
            </div>
          )}

          {action.type === 'show-toast' && (
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                {isEn ? 'Notification Message' : 'Bildirim Mesajı'}
              </label>
              <input
                type="text"
                value={action.message}
                onFocus={() => setFocusedField('message')}
                onChange={(e) => onChange({ message: e.target.value })}
                placeholder={
                  isEn ? 'e.g. Sprint setup complete!' : 'örn. Sprint kurulumu hazır!'
                }
                className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
              />
            </div>
          )}

          {action.type === 'stop-flow' && (
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                {isEn ? 'Stop Message (optional)' : 'Durdurma Mesajı (isteğe bağlı)'}
              </label>
              <input
                type="text"
                value={action.message || ''}
                onChange={(e) => onChange({ message: e.target.value })}
                placeholder={
                  isEn ? 'e.g. Nothing to clean up' : 'örn. Silinecek dosya bulunamadı'
                }
                className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
              />
            </div>
          )}

          {action.type === 'collect-links' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Link Type' : 'Bağlantı Tipi'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.linkFilter}
                    onChange={(val) =>
                      onChange({ linkFilter: val as ActionLinkFilter })
                    }
                    options={[...LINK_FILTER_OPTIONS]
                      .sort((a, b) =>
                        (isEn ? a.labelEn : a.labelTr).localeCompare(
                          isEn ? b.labelEn : b.labelTr,
                          undefined,
                          { sensitivity: 'base' }
                        )
                      )
                      .map((opt) => ({
                        value: opt.value,
                        label: isEn ? opt.labelEn : opt.labelTr,
                      }))}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Target Note' : 'Hedef Not'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.targetNoteId || (hasPrevNoteStep ? PREV_NOTE_TOKEN : notes[0]?.id || '')}
                    onChange={(val) => onChange({ targetNoteId: val })}
                    options={
                      !hasPrevNoteStep && notes.length === 0
                        ? [{ value: '', label: isEn ? 'No Notes' : 'Not yok' }]
                        : [
                            ...(hasPrevNoteStep
                              ? [
                                  {
                                    value: PREV_NOTE_TOKEN,
                                    label: isEn
                                      ? 'Note from previous step'
                                      : 'Önceki adımdaki not',
                                  },
                                ]
                              : []),
                            ...notes.map((n) => ({
                              value: n.id,
                              label: n.folder ? `${n.folder}/${n.title}` : n.title,
                            })),
                          ]
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Scope' : 'Kapsam'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.scope}
                    onChange={(val) =>
                      onChange({ scope: val as 'vault' | 'bases' })
                    }
                    options={[
                      {
                        value: 'vault',
                        label: isEn ? 'Entire Vault' : 'Tüm Vault',
                      },
                      {
                        value: 'bases',
                        label: isEn
                          ? 'Selected Bases Only'
                          : "Sadece Seçili Base'ler",
                      },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Output Format' : 'Liste Formatı'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.format}
                    onChange={(val) =>
                      onChange({
                        format: val as 'list' | 'tasks' | 'plain',
                      })
                    }
                    options={[
                      {
                        value: 'list',
                        label: isEn
                          ? 'Bullet list with source (- link — source)'
                          : 'Kaynaklı liste (- link — kaynak)',
                      },
                      {
                        value: 'tasks',
                        label: isEn
                          ? 'Task checkboxes (- [ ] link — source)'
                          : 'Görev listesi (- [ ] link — kaynak)',
                      },
                      {
                        value: 'plain',
                        label: isEn
                          ? 'Simple list (- target)'
                          : 'Sade liste (- hedef)',
                      },
                    ]}
                  />
                </div>
              </div>

              {action.scope === 'bases' && bases.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {bases.map((base) => {
                    const selected = action.baseIds.includes(base.id);
                    return (
                      <button
                        key={base.id}
                        type="button"
                        onClick={() => {
                          const next = selected
                            ? action.baseIds.filter((id) => id !== base.id)
                            : [...action.baseIds, base.id];
                          onChange({ baseIds: next });
                        }}
                        className={`px-2 py-1 rounded-md border text-[11px] flex items-center gap-1 cursor-pointer transition ${
                          selected
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)] font-medium'
                            : 'bg-[var(--vsc-sidebar-bg)] border-[var(--vsc-border)] text-[var(--text-muted)]'
                        }`}
                      >
                        <Database size={11} />
                        <span>{base.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={action.deduplicate !== false}
                  onChange={(e) => onChange({ deduplicate: e.target.checked })}
                  className="accent-[var(--accent)]"
                />
                <span>
                  {isEn ? 'Deduplicate identical targets' : 'Aynı bağlantıları tekilleştir'}
                </span>
              </label>
            </div>
          )}

          {action.type === 'clean-links' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Link Type' : 'Bağlantı Tipi'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.linkFilter}
                    onChange={(val) =>
                      onChange({
                        linkFilter: val as Exclude<ActionLinkFilter, 'unlinked'>,
                      })
                    }
                    options={LINK_FILTER_OPTIONS.filter((o) => o.value !== 'unlinked')
                      .sort((a, b) =>
                        (isEn ? a.labelEn : a.labelTr).localeCompare(
                          isEn ? b.labelEn : b.labelTr,
                          undefined,
                          { sensitivity: 'base' }
                        )
                      )
                      .map((opt) => ({
                        value: opt.value,
                        label: isEn ? opt.labelEn : opt.labelTr,
                      }))}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Action Mode' : 'Temizleme Modu'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.mode}
                    onChange={(val) =>
                      onChange({ mode: val as 'unlink' | 'remove' })
                    }
                    options={[
                      {
                        value: 'unlink',
                        label: isEn
                          ? 'Unlink (keep text)'
                          : 'Bağlantıyı kaldır (metni koru)',
                      },
                      {
                        value: 'remove',
                        label: isEn ? 'Delete completely' : 'Tamamen sil',
                      },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Scope' : 'Kapsam'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.scope}
                    onChange={(val) =>
                      onChange({ scope: val as 'vault' | 'bases' })
                    }
                    options={[
                      {
                        value: 'vault',
                        label: isEn ? 'Entire Vault' : 'Tüm Vault',
                      },
                      {
                        value: 'bases',
                        label: isEn
                          ? 'Selected Bases Only'
                          : "Sadece Seçili Base'ler",
                      },
                    ]}
                  />
                </div>
              </div>

              {action.scope === 'bases' && bases.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {bases.map((base) => {
                    const selected = action.baseIds.includes(base.id);
                    return (
                      <button
                        key={base.id}
                        type="button"
                        onClick={() => {
                          const next = selected
                            ? action.baseIds.filter((id) => id !== base.id)
                            : [...action.baseIds, base.id];
                          onChange({ baseIds: next });
                        }}
                        className={`px-2 py-1 rounded-md border text-[11px] flex items-center gap-1 cursor-pointer transition ${
                          selected
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)] font-medium'
                            : 'bg-[var(--vsc-sidebar-bg)] border-[var(--vsc-border)] text-[var(--text-muted)]'
                        }`}
                      >
                        <Database size={11} />
                        <span>{base.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {action.type === 'link-unlinked-mentions' && (
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Scope' : 'Kapsam'}
                </label>
                <AppSelect
                  size="xs"
                  value={action.scope}
                  onChange={(val) =>
                    onChange({ scope: val as 'vault' | 'bases' })
                  }
                  options={[
                    {
                      value: 'vault',
                      label: isEn ? 'Entire Vault' : 'Tüm Vault',
                    },
                    {
                      value: 'bases',
                      label: isEn
                        ? 'Selected Bases Only'
                        : "Sadece Seçili Base'ler",
                    },
                  ]}
                />
              </div>

              {action.scope === 'bases' && bases.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {bases.map((base) => {
                    const selected = action.baseIds.includes(base.id);
                    return (
                      <button
                        key={base.id}
                        type="button"
                        onClick={() => {
                          const next = selected
                            ? action.baseIds.filter((id) => id !== base.id)
                            : [...action.baseIds, base.id];
                          onChange({ baseIds: next });
                        }}
                        className={`px-2 py-1 rounded-md border text-[11px] flex items-center gap-1 cursor-pointer transition ${
                          selected
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)] font-medium'
                            : 'bg-[var(--vsc-sidebar-bg)] border-[var(--vsc-border)] text-[var(--text-muted)]'
                        }`}
                      >
                        <Database size={11} />
                        <span>{base.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {action.type === 'mention-members' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Target Note' : 'Hedef Not'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.targetNoteId || (hasPrevNoteStep ? PREV_NOTE_TOKEN : notes[0]?.id || '')}
                    onChange={(val) => onChange({ targetNoteId: val })}
                    options={
                      !hasPrevNoteStep && notes.length === 0
                        ? [{ value: '', label: isEn ? 'No Notes' : 'Not yok' }]
                        : [
                            ...(hasPrevNoteStep
                              ? [
                                  {
                                    value: PREV_NOTE_TOKEN,
                                    label: isEn
                                      ? 'Note from previous step'
                                      : 'Önceki adımdaki not',
                                  },
                                ]
                              : []),
                            ...notes.map((n) => ({
                              value: n.id,
                              label: n.folder ? `${n.folder}/${n.title}` : n.title,
                            })),
                          ]
                    }
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Placement' : 'Konum'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.position || 'append'}
                    onChange={(val) =>
                      onChange({
                        position: val as 'append' | 'prepend',
                      })
                    }
                    options={[
                      {
                        value: 'append',
                        label: isEn ? 'Append to bottom' : 'Notun sonuna ekle',
                      },
                      {
                        value: 'prepend',
                        label: isEn ? 'Prepend to top' : 'Notun başına ekle',
                      },
                    ]}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1.5">
                  {isEn ? 'Members to Mention' : 'Mentionlanacak Üyeler'}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChange({ includeAll: !action.includeAll })}
                    className={`px-2 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition ${
                      action.includeAll
                        ? 'bg-pink-500/20 border-pink-400 text-pink-300'
                        : 'bg-[var(--vsc-sidebar-bg)] border-[var(--vsc-border)] text-[var(--text-muted)] hover:border-[var(--vsc-border-strong)]'
                    }`}
                  >
                    <AtSign size={11} />
                    <span>
                      @all ({isEn ? 'All active members' : 'Tüm aktif üyeler'})
                    </span>
                    {action.includeAll && <Check size={11} />}
                  </button>

                  {!action.includeAll &&
                    members
                      .filter((m) => m.status !== 'archived')
                      .map((m) => {
                        const selected = action.memberHandles.includes(m.handle);
                        return (
                          <button
                            key={m.handle}
                            type="button"
                            onClick={() => {
                              const next = selected
                                ? action.memberHandles.filter(
                                    (h) => h !== m.handle
                                  )
                                : [...action.memberHandles, m.handle];
                              onChange({ memberHandles: next });
                            }}
                            className={`px-2 py-1 rounded-md border text-[11px] flex items-center gap-1 cursor-pointer transition ${
                              selected
                                ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)] font-medium'
                                : 'bg-[var(--vsc-sidebar-bg)] border-[var(--vsc-border)] text-[var(--text-muted)] hover:border-[var(--vsc-border-strong)]'
                            }`}
                          >
                            <span>@{m.name || m.handle}</span>
                            {selected && <Check size={11} />}
                          </button>
                        );
                      })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Mention Message' : 'Mention Mesajı'}
                </label>
                <input
                  type="text"
                  value={action.message}
                  onFocus={() => setFocusedField('message')}
                  onChange={(e) => onChange({ message: e.target.value })}
                  placeholder={
                    isEn
                      ? 'e.g. Please review {{prev.folder}}'
                      : 'örn. Lütfen {{prev.folder}} klasörünü inceleyin'
                  }
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                />
              </div>

              <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={action.asTask !== false}
                  onChange={(e) => onChange({ asTask: e.target.checked })}
                  className="accent-[var(--accent)]"
                />
                <span>
                  {isEn
                    ? 'Insert as task checkbox (- [ ])'
                    : 'Görev kutucuğu olarak ekle (- [ ])'}
                </span>
              </label>
            </div>
          )}

          {action.type === 'append-to-note' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Target Note' : 'Hedef Not'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.targetNoteId || (hasPrevNoteStep ? PREV_NOTE_TOKEN : notes[0]?.id || '')}
                    onChange={(val) => onChange({ targetNoteId: val })}
                    options={
                      !hasPrevNoteStep && notes.length === 0
                        ? [{ value: '', label: isEn ? 'No Notes' : 'Not yok' }]
                        : [
                            ...(hasPrevNoteStep
                              ? [
                                  {
                                    value: PREV_NOTE_TOKEN,
                                    label: isEn
                                      ? 'Note from previous step'
                                      : 'Önceki adımdaki not',
                                  },
                                ]
                              : []),
                            ...notes.map((n) => ({
                              value: n.id,
                              label: n.folder ? `${n.folder}/${n.title}` : n.title,
                            })),
                          ]
                    }
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Placement' : 'Konum'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.position || 'append'}
                    onChange={(val) =>
                      onChange({
                        position: val as 'append' | 'prepend',
                      })
                    }
                    options={[
                      {
                        value: 'append',
                        label: isEn ? 'Append to bottom' : 'Notun sonuna ekle',
                      },
                      {
                        value: 'prepend',
                        label: isEn ? 'Prepend to top' : 'Notun başına ekle',
                      },
                    ]}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Content / Task Text' : 'Eklenecek İçerik / Görev'}
                </label>
                <textarea
                  value={action.content}
                  onFocus={() => setFocusedField('content')}
                  onChange={(e) => onChange({ content: e.target.value })}
                  rows={2}
                  placeholder={
                    isEn
                      ? 'e.g. Review {{prev.folder}} ({{prev.count}} items cleaned)'
                      : 'örn. {{prev.folder}} kontrolü ({{prev.count}} dosya temizlendi)'
                  }
                  className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)] resize-y"
                />
              </div>

              <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(action.asTask)}
                  onChange={(e) => onChange({ asTask: e.target.checked })}
                  className="accent-[var(--accent)]"
                />
                <span>
                  {isEn
                    ? 'Insert as task checkbox (- [ ])'
                    : 'Görev kutucuğu olarak ekle (- [ ])'}
                </span>
              </label>
            </div>
          )}

          {action.type === 'find-notes-containing' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Keyword / Phrase to Find' : 'Aranacak Anahtar Kelime'}
                  </label>
                  <input
                    type="text"
                    value={action.query}
                    onFocus={() => setFocusedField('query')}
                    onChange={(e) => onChange({ query: e.target.value })}
                    placeholder={
                      isEn
                        ? 'e.g. TODO, #urgent, {{prev.input}}'
                        : 'örn. TODO, acil, {{prev.input}}'
                    }
                    className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Search In' : 'Nerede Ara'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.searchIn || 'content'}
                    onChange={(val) =>
                      onChange({
                        searchIn: val as 'content' | 'title_and_content',
                      })
                    }
                    options={[
                      {
                        value: 'content',
                        label: isEn ? 'Note Content Only' : 'Sadece Not İçeriği',
                      },
                      {
                        value: 'title_and_content',
                        label: isEn ? 'Title & Content' : 'Başlık ve İçerik',
                      },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-end">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Scope' : 'Kapsam'}
                  </label>
                  <AppSelect
                    size="xs"
                    value={action.scope}
                    onChange={(val) =>
                      onChange({ scope: val as 'vault' | 'bases' | 'folder' })
                    }
                    options={[
                      {
                        value: 'vault',
                        label: isEn ? 'Entire Vault' : 'Tüm Vault',
                      },
                      {
                        value: 'folder',
                        label: isEn ? 'Selected Folder' : 'Seçili Klasör',
                      },
                      {
                        value: 'bases',
                        label: isEn
                          ? 'Selected Bases Only'
                          : "Sadece Seçili Base'ler",
                      },
                    ]}
                  />
                </div>

                <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none pb-1.5">
                  <input
                    type="checkbox"
                    checked={Boolean(action.caseSensitive)}
                    onChange={(e) => onChange({ caseSensitive: e.target.checked })}
                    className="accent-[var(--accent)]"
                  />
                  <span>
                    {isEn ? 'Case sensitive' : 'Büyük/küçük harf duyarlı'}
                  </span>
                </label>
              </div>

              {action.scope === 'folder' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-end">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                      {isEn ? 'Target Folder' : 'Hedef Klasör'}
                    </label>
                    <AppSelect
                      size="xs"
                      value={action.folderPath ?? ''}
                      onChange={(val) => onChange({ folderPath: val })}
                      options={[
                        ...(hasPrevFolderStep
                          ? [
                              {
                                value: PREV_FOLDER_TOKEN,
                                label: isEn
                                  ? 'Folder from previous step'
                                  : 'Önceki adımdaki klasör',
                              },
                            ]
                          : []),
                        {
                          value: '',
                          label: isEn ? 'Root Folder (/)' : 'Ana Klasör (/)',
                        },
                        ...folders.map((f) => ({ value: f, label: f })),
                      ]}
                    />
                  </div>

                  <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none pb-1.5">
                    <input
                      type="checkbox"
                      checked={action.includeSubfolders !== false}
                      onChange={(e) =>
                        onChange({ includeSubfolders: e.target.checked })
                      }
                      className="accent-[var(--accent)]"
                    />
                    <span>
                      {isEn ? 'Include subfolders' : 'Alt klasörleri dahil et'}
                    </span>
                  </label>
                </div>
              )}

              {action.scope === 'bases' && bases.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {bases.map((base) => {
                    const selected = action.baseIds.includes(base.id);
                    return (
                      <button
                        key={base.id}
                        type="button"
                        onClick={() => {
                          const next = selected
                            ? action.baseIds.filter((id) => id !== base.id)
                            : [...action.baseIds, base.id];
                          onChange({ baseIds: next });
                        }}
                        className={`px-2 py-1 rounded-md border text-[11px] flex items-center gap-1 cursor-pointer transition ${
                          selected
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)] font-medium'
                            : 'bg-[var(--vsc-sidebar-bg)] border-[var(--vsc-border)] text-[var(--text-muted)]'
                        }`}
                      >
                        {selected && <Check size={10} />}
                        <span>{base.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Nested For-Each-Matched-Note Actions */}
              <div className="pl-3.5 ml-1 border-l-2 border-cyan-500/40 space-y-2 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                    {isEn
                      ? 'For each matched note, run'
                      : 'Bulunan her not için çalıştır'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onSetInsertTarget(
                        insertTarget?.parentId === action.id &&
                          insertTarget?.branch === 'each'
                          ? null
                          : { parentId: action.id, branch: 'each' }
                      )
                    }
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium flex items-center gap-1 cursor-pointer transition border ${
                      insertTarget?.parentId === action.id &&
                      insertTarget?.branch === 'each'
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                        : 'bg-[var(--vsc-sidebar-bg)] text-[var(--text-secondary)] border-[var(--vsc-border)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <Plus size={10} />
                    <span>
                      {insertTarget?.parentId === action.id &&
                      insertTarget?.branch === 'each'
                        ? isEn
                          ? 'Click action on right →'
                          : 'Sağdan aksiyon seç →'
                        : isEn
                          ? 'Add step'
                          : 'Adım ekle'}
                    </span>
                  </button>
                </div>

                {(action.eachActions?.length || 0) === 0 ? (
                  <div className="text-[11px] text-[var(--text-faint)] italic py-0.5">
                    {isEn
                      ? 'Optional: add actions to run on every matched note, or use {{prev.matchedLinks}} in later steps.'
                      : 'İsteğe bağlı: bulunan her notta çalışacak aksiyonlar ekleyin veya sonraki adımlarda {{prev.matchedLinks}} kullanın.'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {action.eachActions.map((child, cIdx) => (
                      <ShortcutStepRow
                        key={child.id}
                        index={cIdx}
                        total={action.eachActions.length}
                        action={child}
                        isExpanded={Boolean(expandedIds[child.id])}
                        previousActions={[
                          ...previousActions,
                          action,
                          ...action.eachActions.slice(0, cIdx),
                        ]}
                        bases={bases}
                        notes={notes}
                        canvases={canvases}
                        folders={folders}
                        templates={templates}
                        members={members}
                        locale={locale}
                        expandedIds={expandedIds}
                        insertTarget={insertTarget}
                        onSetInsertTarget={onSetInsertTarget}
                        onToggleExpandId={onToggleExpandId}
                        onToggleExpand={() => onToggleExpandId(child.id)}
                        onChange={(patch) => {
                          const next = action.eachActions.map((a, i) =>
                            i === cIdx ? ({ ...a, ...patch } as ButtonAction) : a
                          );
                          onChange({
                            eachActions: next,
                          } as Partial<FindNotesContainingAction>);
                        }}
                        onMove={(delta) => {
                          const target = cIdx + delta;
                          if (target < 0 || target >= action.eachActions.length)
                            return;
                          const next = [...action.eachActions];
                          const [item] = next.splice(cIdx, 1);
                          next.splice(target, 0, item);
                          onChange({
                            eachActions: next,
                          } as Partial<FindNotesContainingAction>);
                        }}
                        onDuplicate={() => {
                          const copy = {
                            ...child,
                            id: createActionId('act'),
                          } as ButtonAction;
                          const next = [...action.eachActions];
                          next.splice(cIdx + 1, 0, copy);
                          onChange({
                            eachActions: next,
                          } as Partial<FindNotesContainingAction>);
                        }}
                        onRemove={() => {
                          const next = action.eachActions.filter(
                            (_, i) => i !== cIdx
                          );
                          onChange({
                            eachActions: next,
                          } as Partial<FindNotesContainingAction>);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {(action.type === 'find-folders-containing' ||
            action.type === 'find-empty-folders' ||
            action.type === 'find-canvases-containing' ||
            action.type === 'find-bases-containing') && (
            <div className="space-y-2.5">
              {action.type !== 'find-empty-folders' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                    {isEn ? 'Keyword / Phrase to Find' : 'Aranacak Anahtar Kelime'}
                  </label>
                  <input
                    type="text"
                    value={action.query}
                    onFocus={() => setFocusedField('query')}
                    onChange={(e) => onChange({ query: e.target.value })}
                    placeholder={
                      isEn
                        ? 'e.g. Sprint, Mimari, {{prev.input}}'
                        : 'örn. Sprint, Mimari, {{prev.input}}'
                    }
                    className="w-full px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                  />
                </div>

                {action.type === 'find-folders-containing' && (
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                      {isEn ? 'Match By' : 'Arama Kriteri'}
                    </label>
                    <AppSelect
                      size="xs"
                      value={action.matchTarget || 'name'}
                      onChange={(val) =>
                        onChange({
                          matchTarget: val as 'name' | 'note_content',
                        })
                      }
                      options={[
                        {
                          value: 'name',
                          label: isEn ? 'Folder Name / Path' : 'Klasör Adı / Yolu',
                        },
                        {
                          value: 'note_content',
                          label: isEn
                            ? 'Folders with Matching Notes'
                            : 'İçindeki Notlarda Ara',
                        },
                      ]}
                    />
                  </div>
                )}

                {action.type === 'find-canvases-containing' && (
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                      {isEn ? 'Search In' : 'Nerede Ara'}
                    </label>
                    <AppSelect
                      size="xs"
                      value={action.searchIn || 'content'}
                      onChange={(val) =>
                        onChange({
                          searchIn: val as 'content' | 'name_and_content',
                        })
                      }
                      options={[
                        {
                          value: 'content',
                          label: isEn ? 'Canvas Nodes Only' : 'Sadece Canvas İçeriği',
                        },
                        {
                          value: 'name_and_content',
                          label: isEn ? 'Name & Content' : 'Ad ve İçerik',
                        },
                      ]}
                    />
                  </div>
                )}

                {action.type === 'find-bases-containing' && (
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                      {isEn ? 'Search In' : 'Nerede Ara'}
                    </label>
                    <AppSelect
                      size="xs"
                      value={action.searchIn || 'all'}
                      onChange={(val) =>
                        onChange({
                          searchIn: val as 'meta' | 'records' | 'all',
                        })
                      }
                      options={[
                        {
                          value: 'all',
                          label: isEn ? 'Name, Properties & Records' : 'Ad, Özellikler ve Kayıtlar',
                        },
                        {
                          value: 'meta',
                          label: isEn ? 'Name & Properties Only' : 'Sadece Ad ve Özellikler',
                        },
                        {
                          value: 'records',
                          label: isEn ? 'Base Records Only' : "Sadece Base Kayıtları",
                        },
                      ]}
                    />
                  </div>
                )}
              </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                {(action.type === 'find-folders-containing' ||
                  action.type === 'find-empty-folders') && (
                  <div className="flex-1 min-w-[180px]">
                    <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                      {isEn ? 'Parent Folder Filter (optional)' : 'Üst Klasör Filtresi (isteğe bağlı)'}
                    </label>
                    <AppSelect
                      size="xs"
                      value={action.parentFolder || ''}
                      onChange={(val) => onChange({ parentFolder: val })}
                      options={[
                        {
                          value: '',
                          label: isEn ? 'All Folders' : 'Tüm Klasörler',
                        },
                        ...folders.map((f) => ({ value: f, label: f })),
                      ]}
                    />
                  </div>
                )}

                {action.type === 'find-empty-folders' ? (
                  <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none pt-1">
                    <input
                      type="checkbox"
                      checked={Boolean(action.includeNestedEmpty)}
                      onChange={(e) =>
                        onChange({ includeNestedEmpty: e.target.checked })
                      }
                      className="accent-[var(--accent)]"
                    />
                    <span>
                      {isEn
                        ? 'Include nested empty folders'
                        : 'İç içe boş klasörleri dahil et'}
                    </span>
                  </label>
                ) : (
                  <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none pt-1">
                    <input
                      type="checkbox"
                      checked={Boolean(action.caseSensitive)}
                      onChange={(e) => onChange({ caseSensitive: e.target.checked })}
                      className="accent-[var(--accent)]"
                    />
                    <span>
                      {isEn ? 'Case sensitive' : 'Büyük/küçük harf duyarlı'}
                    </span>
                  </label>
                )}
              </div>

              {/* Nested For-Each-Matched-Item Actions */}
              <div className="pl-3.5 ml-1 border-l-2 border-cyan-500/40 space-y-2 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                    {action.type === 'find-folders-containing' ||
                    action.type === 'find-empty-folders'
                      ? isEn
                        ? 'For each matched folder, run'
                        : 'Bulunan her klasör için çalıştır'
                      : action.type === 'find-canvases-containing'
                        ? isEn
                          ? 'For each matched canvas, run'
                          : 'Bulunan her canvas için çalıştır'
                        : isEn
                          ? 'For each matched base, run'
                          : 'Bulunan her base için çalıştır'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onSetInsertTarget(
                        insertTarget?.parentId === action.id &&
                          insertTarget?.branch === 'each'
                          ? null
                          : { parentId: action.id, branch: 'each' }
                      )
                    }
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium flex items-center gap-1 cursor-pointer transition border ${
                      insertTarget?.parentId === action.id &&
                      insertTarget?.branch === 'each'
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                        : 'bg-[var(--vsc-sidebar-bg)] text-[var(--text-secondary)] border-[var(--vsc-border)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <Plus size={10} />
                    <span>
                      {insertTarget?.parentId === action.id &&
                      insertTarget?.branch === 'each'
                        ? isEn
                          ? 'Click action on right →'
                          : 'Sağdan aksiyon seç →'
                        : isEn
                          ? 'Add step'
                          : 'Adım ekle'}
                    </span>
                  </button>
                </div>

                {(action.eachActions?.length || 0) === 0 ? (
                  <div className="text-[11px] text-[var(--text-faint)] italic py-0.5">
                    {isEn
                      ? 'Optional: add actions to run on every match, or use {{prev.matchedLinks}} in later steps.'
                      : 'İsteğe bağlı: bulunan her öğede çalışacak aksiyonlar ekleyin veya sonraki adımlarda {{prev.matchedLinks}} kullanın.'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {action.eachActions.map((child, cIdx) => (
                      <ShortcutStepRow
                        key={child.id}
                        index={cIdx}
                        total={action.eachActions.length}
                        action={child}
                        isExpanded={Boolean(expandedIds[child.id])}
                        previousActions={[
                          ...previousActions,
                          action,
                          ...action.eachActions.slice(0, cIdx),
                        ]}
                        bases={bases}
                        notes={notes}
                        canvases={canvases}
                        folders={folders}
                        templates={templates}
                        members={members}
                        locale={locale}
                        expandedIds={expandedIds}
                        insertTarget={insertTarget}
                        onSetInsertTarget={onSetInsertTarget}
                        onToggleExpandId={onToggleExpandId}
                        onToggleExpand={() => onToggleExpandId(child.id)}
                        onChange={(patch) => {
                          const next = action.eachActions.map((a, i) =>
                            i === cIdx ? ({ ...a, ...patch } as ButtonAction) : a
                          );
                          onChange({
                            eachActions: next,
                          } as Partial<
                            | FindFoldersContainingAction
                            | FindEmptyFoldersAction
                            | FindCanvasesContainingAction
                            | FindBasesContainingAction
                          >);
                        }}
                        onMove={(delta) => {
                          const target = cIdx + delta;
                          if (target < 0 || target >= action.eachActions.length)
                            return;
                          const next = [...action.eachActions];
                          const [item] = next.splice(cIdx, 1);
                          next.splice(target, 0, item);
                          onChange({
                            eachActions: next,
                          } as Partial<
                            | FindFoldersContainingAction
                            | FindEmptyFoldersAction
                            | FindCanvasesContainingAction
                            | FindBasesContainingAction
                          >);
                        }}
                        onDuplicate={() => {
                          const copy = {
                            ...child,
                            id: createActionId('act'),
                          } as ButtonAction;
                          const next = [...action.eachActions];
                          next.splice(cIdx + 1, 0, copy);
                          onChange({
                            eachActions: next,
                          } as Partial<
                            | FindFoldersContainingAction
                            | FindEmptyFoldersAction
                            | FindCanvasesContainingAction
                            | FindBasesContainingAction
                          >);
                        }}
                        onRemove={() => {
                          const next = action.eachActions.filter(
                            (_, i) => i !== cIdx
                          );
                          onChange({
                            eachActions: next,
                          } as Partial<
                            | FindFoldersContainingAction
                            | FindEmptyFoldersAction
                            | FindCanvasesContainingAction
                            | FindBasesContainingAction
                          >);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {action.type === 'delete-folder' && (
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {isEn ? 'Folder to Delete' : 'Silinecek Klasör'}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex-1">
                    <AppSelect
                      size="xs"
                      value={
                        action.folder === PREV_FOLDER_TOKEN ||
                        folders.includes(action.folder)
                          ? action.folder
                          : '__custom__'
                      }
                      onChange={(val) => {
                        if (val === '__custom__') {
                          onChange({ folder: '' });
                        } else {
                          onChange({ folder: val });
                        }
                      }}
                      options={[
                        ...(hasPrevFolderStep
                          ? [
                              {
                                value: PREV_FOLDER_TOKEN,
                                label: isEn
                                  ? 'Previous Folder ({{prev.folder}})'
                                  : 'Önceki Klasör ({{prev.folder}})',
                              },
                            ]
                          : []),
                        ...folders.map((f) => ({ value: f, label: f })),
                        {
                          value: '__custom__',
                          label: isEn
                            ? 'Custom path / variable...'
                            : 'Özel yol / değişken...',
                        },
                      ]}
                    />
                  </div>
                  {action.folder !== PREV_FOLDER_TOKEN &&
                    !folders.includes(action.folder) && (
                      <input
                        type="text"
                        value={action.folder}
                        onFocus={() => setFocusedField('folder')}
                        onChange={(e) => onChange({ folder: e.target.value })}
                        placeholder="{{prev.folder}}"
                        className="flex-1 px-2 py-1.5 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] text-xs text-[var(--text-primary)]"
                      />
                    )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={action.onlyIfEmpty ?? true}
                    onChange={(e) => onChange({ onlyIfEmpty: e.target.checked })}
                    className="accent-[var(--accent)]"
                  />
                  <span>
                    {isEn ? 'Only delete if empty' : 'Yalnızca boşsa sil'}
                  </span>
                </label>

                <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(action.recursive)}
                    onChange={(e) => onChange({ recursive: e.target.checked })}
                    className="accent-[var(--accent)]"
                  />
                  <span>
                    {isEn
                      ? 'Also clean up empty parent folders'
                      : 'Boş kalan üst klasörleri de temizle'}
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* Magic Variables from Previous Steps */}
          {availableVars.length > 0 && action.type !== 'open-base' && (
            <div className="pt-2 border-t border-[var(--vsc-border)]/70 flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-medium text-[var(--accent)] flex items-center gap-1">
                <Link2 size={10} />
                {isEn ? 'From previous steps:' : 'Önceki adımlardan:'}
              </span>
              {availableVars.map((v) => (
                <button
                  key={v.token}
                  type="button"
                  onClick={() => insertVariableToken(v.token)}
                  title={v.token}
                  className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[10px] font-medium text-[var(--text-primary)] hover:brightness-110 cursor-pointer transition"
                >
                  {v.label}{' '}
                  <span className="font-mono-code opacity-75">{v.token}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

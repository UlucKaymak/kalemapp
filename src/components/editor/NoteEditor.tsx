import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import Link from '@tiptap/extension-link';
import Highlight from '@tiptap/extension-highlight';
import type { NoteDocument, NoteFrontmatter, NoteSummary } from '@shared/types';
import { parseFrontmatter, serializeFrontmatter } from '@shared/frontmatter';
import { markdownToHtml, tiptapDocToMarkdown } from '@/lib/markdown';
import { WikilinkNode } from './extensions/WikilinkNode';
import { CalloutNode } from './extensions/CalloutNode';
import { ToggleNode } from './extensions/ToggleNode';
import { MentionNode } from './extensions/MentionNode';
import { InlineBaseNode } from './extensions/InlineBaseNode';
import { ImageBlockNode } from './extensions/ImageBlockNode';
import { FileAttachmentNode } from './extensions/FileAttachmentNode';
import { ColumnsNode, ColumnNode } from './extensions/ColumnsNode';
import { CodeBlockNode } from './extensions/CodeBlockNode';
import {
  BlockColorExtension,
  NOTION_COLORS,
  TextBgMark,
  TextColorMark,
  type NotionColorId,
} from './extensions/ColorSystem';
import { SlashMenu, filterSlashCommands, type SlashCommandItem } from './SlashMenu';
import {
  WikilinkPopup,
  getWikilinkChoices,
  type WikilinkChoice,
} from './WikilinkPopup';
import {
  MentionPopup,
  getMentionChoices,
  type MentionChoice,
} from './MentionPopup';
import { PropertiesBar } from './PropertiesBar';
import { AppIcon, NOTE_ICON_PRESETS } from '@/components/common/AppIcon';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useDismissable } from '@/hooks/useDismissable';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Check,
  CheckSquare,
  ChevronRight,
  Code,
  Copy,
  FilePlus2,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  MoreHorizontal,
  Palette,
  Plus,
  Quote,
  Smile,
  Strikethrough,
  Trash2,
  Type,
  Unlink,
  Upload,
  X,
} from 'lucide-react';

interface NoteEditorProps {
  note: NoteDocument;
  allNotes: NoteSummary[];
  mode: 'rich' | 'source';
  compact?: boolean;
  onSave: (noteId: string, content: string, frontmatter: NoteFrontmatter) => Promise<void>;
  onSaveRaw: (noteId: string, raw: string) => Promise<void>;
  onRename: (noteId: string, newTitle: string) => Promise<void>;
  onDelete: (noteId: string) => Promise<void>;
  onNavigateWikilink: (target: string) => void;
  onSelectTag?: (tag: string) => void;
}

type NotionFont = 'sans' | 'serif' | 'mono';

const COVER_PRESETS = [
  { id: 'terracotta', label: 'Kömür' },
  { id: 'kiln', label: 'Obsidyen' },
  { id: 'sage', label: 'Grafit' },
  { id: 'desert', label: 'Gümüş' },
  { id: 'mediterranean', label: 'Bazalt' },
];

interface TriggerState {
  type: 'slash' | 'wikilink' | 'mention';
  query: string;
  rangeFrom: number;
  rangeTo: number;
  position: { top: number; left: number };
}

interface HoveredBlock {
  top: number;
  left: number;
  pos: number;
  nodeSize: number;
  index: number;
}

interface DragBlockState {
  fromIndex: number;
  targetSlot: number; // 0..blockCount
  indicatorTop: number;
  previewText: string;
  pointerY: number;
  pointerX: number;
}

interface SelectionBubble {
  top: number;
  left: number;
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  note,
  allNotes,
  mode,
  compact = false,
  onSave,
  onSaveRaw,
  onRename,
  onDelete,
  onNavigateWikilink,
  onSelectTag,
}) => {
  const {
    bases,
    members,
    onOpenNote,
    onOpenBase,
    pickAssetFile,
    saveAsset,
    resolveAssetUrl,
  } = useWorkspace();

  const [titleInput, setTitleInput] = useState(note.title);
  const [frontmatter, setFrontmatter] = useState<NoteFrontmatter>(note.frontmatter);
  const [rawText, setRawText] = useState(note.raw);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showCoverPicker, setShowCoverPicker] = useState(false);
  const [showPageMenu, setShowPageMenu] = useState(false);
  const [forcePropertyMenu, setForcePropertyMenu] = useState(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const pageMenuRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const blockMenuRef = useRef<HTMLDivElement | null>(null);

  // Notion page style preferences (persisted)
  const [notionFont, setNotionFont] = useState<NotionFont>(() => {
    const saved = localStorage.getItem('terracota_notion_font');
    return saved === 'serif' || saved === 'mono' || saved === 'sans' ? saved : 'sans';
  });
  const [fullWidth, setFullWidth] = useState(() => localStorage.getItem('terracota_full_width') === 'true');
  const [smallText, setSmallText] = useState(() => localStorage.getItem('terracota_small_text') === 'true');

  useEffect(() => {
    localStorage.setItem('terracota_notion_font', notionFont);
  }, [notionFont]);

  useEffect(() => {
    localStorage.setItem('terracota_full_width', String(fullWidth));
  }, [fullWidth]);

  useEffect(() => {
    localStorage.setItem('terracota_small_text', String(smallText));
  }, [smallText]);

  // Slash & Wikilink popups
  const [trigger, setTrigger] = useState<TriggerState | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Notion Left-Gutter Block Handle (+ and ⋮⋮) + Drag-and-Drop Reorder
  const [hoveredBlock, setHoveredBlock] = useState<HoveredBlock | null>(null);
  const [blockMenuOpen, setBlockMenuOpen] = useState(false);
  const [turnIntoOpen, setTurnIntoOpen] = useState(false);
  const [blockColorOpen, setBlockColorOpen] = useState(false);
  const [dragState, setDragState] = useState<DragBlockState | null>(null);
  const editorContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const suppressNextHandleClickRef = useRef(false);

  // Notion Floating Selection Bubble Toolbar
  const [bubble, setBubble] = useState<SelectionBubble | null>(null);
  const [bubbleColorOpen, setBubbleColorOpen] = useState(false);
  const [linkInputOpen, setLinkInputOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const linkInputOpenRef = useRef(false);
  const linkRangeRef = useRef<{ from: number; to: number } | null>(null);
  linkInputOpenRef.current = linkInputOpen;

  const closeHeaderPickers = useCallback(() => {
    setShowEmojiPicker(false);
    setShowCoverPicker(false);
  }, []);
  const closePageMenu = useCallback(() => setShowPageMenu(false), []);
  const closeBlockMenu = useCallback(() => {
    setBlockMenuOpen(false);
    setTurnIntoOpen(false);
    setBlockColorOpen(false);
  }, []);
  const closeBubble = useCallback(() => {
    setBubbleColorOpen(false);
    setLinkInputOpen(false);
    setLinkUrlInput('');
    linkRangeRef.current = null;
    setBubble(null);
  }, []);
  const closeTrigger = useCallback(() => setTrigger(null), []);

  useDismissable(showEmojiPicker || showCoverPicker, closeHeaderPickers, headerRef);
  useDismissable(showPageMenu, closePageMenu, pageMenuRef);
  useDismissable(blockMenuOpen, closeBlockMenu, blockMenuRef);
  useDismissable(Boolean(bubble), closeBubble, bubbleRef);
  useDismissable(Boolean(trigger), closeTrigger);

  const noteIdRef = useRef(note.id);
  const frontmatterRef = useRef(frontmatter);
  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<(() => void) | null>(null);
  const lastLocalSaveAtRef = useRef<number>(0);
  const triggerRef = useRef<TriggerState | null>(null);
  const selectedIndexRef = useRef(0);
  const allNotesRef = useRef(allNotes);
  const basesRef = useRef(bases);
  const membersRef = useRef(members);
  const suppressEditorChangeRef = useRef(false);
  const prevModeRef = useRef(mode);

  frontmatterRef.current = frontmatter;
  triggerRef.current = trigger;
  selectedIndexRef.current = selectedIndex;
  allNotesRef.current = allNotes;
  basesRef.current = bases;
  membersRef.current = members;

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    pendingSaveRef.current = null;
    if (pending) pending();
  }, []);

  const scheduleRichSave = useCallback(
    (nextContent: string, nextFm: NoteFrontmatter) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const targetId = noteIdRef.current;
      const run = () => {
        pendingSaveRef.current = null;
        lastLocalSaveAtRef.current = Date.now();
        void onSave(targetId, nextContent, nextFm);
      };
      pendingSaveRef.current = run;
      saveTimerRef.current = window.setTimeout(run, 360);
    },
    [onSave]
  );

  const scheduleRawSave = useCallback(
    (nextRaw: string) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const targetId = noteIdRef.current;
      const run = () => {
        pendingSaveRef.current = null;
        lastLocalSaveAtRef.current = Date.now();
        void onSaveRaw(targetId, nextRaw);
      };
      pendingSaveRef.current = run;
      saveTimerRef.current = window.setTimeout(run, 400);
    },
    [onSaveRaw]
  );

  // Flush any pending debounced save when unmounting (e.g. closing tab / Side Peek)
  useEffect(() => {
    return () => {
      flushPendingSave();
    };
  }, [flushPendingSave]);

  const applySlashCommand = useCallback(
    async (ed: ReturnType<typeof useEditor>, item: SlashCommandItem) => {
      const active = triggerRef.current;
      if (!ed || !active) return;
      ed.chain().focus().deleteRange({ from: active.rangeFrom, to: active.rangeTo }).run();
      setTrigger(null);
      setSelectedIndex(0);

      if (item.id === 'image') {
        const picked = await pickAssetFile({ kind: 'image' });
        if (picked) {
          ed.chain().focus().insertImageBlock({ src: picked.relativePath, alt: picked.fileName }).run();
        }
        return;
      }
      if (item.id === 'file') {
        const picked = await pickAssetFile({ kind: 'any' });
        if (picked) {
          ed.chain().focus().insertFileAttachment({ src: picked.relativePath, name: picked.fileName }).run();
        }
        return;
      }
      item.run(ed);
    },
    [pickAssetFile]
  );

  const applyMentionChoice = useCallback(
    (ed: ReturnType<typeof useEditor>, choice: MentionChoice) => {
      const active = triggerRef.current;
      if (!ed || !active) return;
      if (choice.kind === 'base') {
        ed.chain()
          .focus()
          .deleteRange({ from: active.rangeFrom, to: active.rangeTo })
          .insertWikilink({ target: choice.id, label: choice.label })
          .run();
      } else {
        ed.chain()
          .focus()
          .deleteRange({ from: active.rangeFrom, to: active.rangeTo })
          .insertMention({
            kind: choice.kind,
            id: choice.id,
            label: choice.kind === 'date' ? choice.id : choice.label,
          })
          .run();
      }
      setTrigger(null);
      setSelectedIndex(0);
    },
    []
  );

  const applyWikilinkChoice = useCallback(
    (ed: ReturnType<typeof useEditor>, choice: WikilinkChoice) => {
      const active = triggerRef.current;
      if (!ed || !active) return;
      ed.chain()
        .focus()
        .deleteRange({ from: active.rangeFrom, to: active.rangeTo })
        .insertWikilink({ target: choice.target, label: choice.target })
        .run();
      setTrigger(null);
      setSelectedIndex(0);
    },
    []
  );

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        codeBlock: false,
      }),
      CodeBlockNode,
      Placeholder.configure({
        placeholder: ({ node, editor: ed }) => {
          if (node.type.name === 'heading') return 'Başlık';
          if (node.type.name !== 'paragraph') return '';
          if (ed.isActive('callout') || ed.isActive('toggle')) {
            return 'Bir şeyler yaz...';
          }
          return "Komutlar için '/' veya not bağlamak için '[[' yaz...";
        },
        includeChildren: true,
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Link.configure({ openOnClick: false }),
      Highlight,
      TextColorMark,
      TextBgMark,
      BlockColorExtension,
      WikilinkNode.configure({ onNavigate: onNavigateWikilink }),
      CalloutNode,
      ToggleNode,
      MentionNode,
      InlineBaseNode,
      ImageBlockNode,
      FileAttachmentNode,
      ColumnsNode,
      ColumnNode,
    ],
    content: markdownToHtml(note.content),
    editorProps: {
      handleKeyDown: (view, event) => {
        const active = triggerRef.current;
        if (!active) {
          const { selection, doc, schema } = view.state;
          const { $from } = selection;
          const PROTECTED_PREV_BLOCKS = new Set([
            'inlineBase',
            'imageBlock',
            'fileAttachment',
            'table',
          ]);

          // 1. Backspace at start of a Heading -> always convert Heading to Paragraph first (never delete previous block!)
          if (
            event.key === 'Backspace' &&
            selection.empty &&
            $from.parentOffset === 0 &&
            $from.parent.type.name === 'heading'
          ) {
            event.preventDefault();
            const tr = view.state.tr.setBlockType(
              $from.before(),
              $from.after(),
              schema.nodes.paragraph
            );
            view.dispatch(tr.scrollIntoView());
            return true;
          }

          // 2. Backspace at start of a block right below an Inline Base / Table / Image / File -> NEVER delete that block above!
          if (
            event.key === 'Backspace' &&
            selection.empty &&
            $from.parentOffset === 0 &&
            $from.depth === 1 &&
            $from.index(0) > 0
          ) {
            const curIdx = $from.index(0);
            const prevNode = doc.child(curIdx - 1);
            if (PROTECTED_PREV_BLOCKS.has(prevNode.type.name)) {
              event.preventDefault();
              const isEmptyPara =
                $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0;
              if (isEmptyPara && curIdx < doc.childCount - 1) {
                const delFrom = $from.before(1);
                const delTo = $from.after(1);
                const tr = view.state.tr.delete(delFrom, delTo);
                tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(delFrom, tr.doc.content.size))));
                view.dispatch(tr.scrollIntoView());
              }
              return true;
            }
          }

          // 3. Forward Delete at end of a block directly above an Inline Base / Image / File -> don't silently nuke it
          if (
            event.key === 'Delete' &&
            selection.empty &&
            $from.parentOffset === $from.parent.content.size &&
            $from.depth === 1 &&
            $from.index(0) < doc.childCount - 1
          ) {
            const nextNode = doc.child($from.index(0) + 1);
            if (PROTECTED_PREV_BLOCKS.has(nextNode.type.name)) {
              event.preventDefault();
              return true;
            }
          }

          // 4. Notion-like keyboard transition: ArrowUp or Backspace at very start of body -> focus Title end
          if (event.key === 'ArrowUp' || event.key === 'Backspace') {
            if (selection.empty && selection.from <= 1) {
              const firstChild = doc.firstChild;
              const isEmptyFirstParagraph =
                firstChild?.type.name === 'paragraph' && firstChild.content.size === 0;
              if (event.key === 'ArrowUp' || isEmptyFirstParagraph) {
                const titleEl = titleInputRef.current;
                if (titleEl) {
                  event.preventDefault();
                  titleEl.focus();
                  const len = titleEl.value.length;
                  titleEl.setSelectionRange(len, len);
                  return true;
                }
              }
            }
          }
          return false;
        }

        const listLength =
          active.type === 'slash'
            ? filterSlashCommands(active.query).length
            : active.type === 'wikilink'
              ? getWikilinkChoices(allNotesRef.current, basesRef.current, active.query).length
              : getMentionChoices(membersRef.current, basesRef.current, active.query).length;

        if (event.key === 'ArrowDown') {
          event.preventDefault();
          if (listLength > 0) setSelectedIndex((prev) => (prev + 1) % listLength);
          return true;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          if (listLength > 0) setSelectedIndex((prev) => (prev - 1 + listLength) % listLength);
          return true;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          setTrigger(null);
          return true;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          if (listLength === 0) return false;
          event.preventDefault();
          if (active.type === 'slash') {
            const cmds = filterSlashCommands(active.query);
            const chosen = cmds[selectedIndexRef.current] || cmds[0];
            if (chosen && editor) applySlashCommand(editor, chosen);
          } else if (active.type === 'wikilink') {
            const choices = getWikilinkChoices(
              allNotesRef.current,
              basesRef.current,
              active.query
            );
            const chosen = choices[selectedIndexRef.current] || choices[0];
            if (chosen && editor) applyWikilinkChoice(editor, chosen);
          } else {
            const choices = getMentionChoices(
              membersRef.current,
              basesRef.current,
              active.query
            );
            const chosen = choices[selectedIndexRef.current] || choices[0];
            if (chosen && editor) applyMentionChoice(editor, chosen);
          }
          return true;
        }
        return false;
      },
      handleClick: (_view, _pos, event) => {
        setBlockMenuOpen(false);
        const targetEl = event.target as HTMLElement | null;
        const wikiEl = targetEl?.closest?.('[data-type="wikilink"]') as HTMLElement | null;
        if (wikiEl) {
          const linkTarget = wikiEl.getAttribute('data-target');
          if (linkTarget) {
            event.preventDefault();
            onNavigateWikilink(linkTarget);
            return true;
          }
        }
        const mentionEl = targetEl?.closest?.('[data-type="mention"]') as HTMLElement | null;
        if (mentionEl) {
          const kind = mentionEl.getAttribute('data-mention-kind');
          const id = mentionEl.getAttribute('data-mention-id');
          if (kind === 'member' && id) {
            const found = membersRef.current.find((m) => m.handle === id.toLowerCase());
            if (found) {
              event.preventDefault();
              onOpenNote(found.id);
              return true;
            }
          } else if (kind === 'base' && id) {
            event.preventDefault();
            onOpenBase(id);
            return true;
          }
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const files = event.clipboardData?.files;
        if (!files || files.length === 0) return false;
        event.preventDefault();
        Array.from(files).forEach((file) => {
          const reader = new FileReader();
          reader.onload = async () => {
            if (typeof reader.result !== 'string' || !editor) return;
            const saved = await saveAsset({
              fileName: file.name || `pasted-${Date.now()}.png`,
              base64Data: reader.result,
            });
            if (file.type.startsWith('image/')) {
              editor.chain().focus().insertImageBlock({ src: saved.relativePath, alt: saved.fileName }).run();
            } else {
              editor.chain().focus().insertFileAttachment({ src: saved.relativePath, name: saved.fileName }).run();
            }
          };
          reader.readAsDataURL(file);
        });
        return true;
      },
      handleDrop: (_view, event) => {
        const files = event.dataTransfer?.files;
        if (!files || files.length === 0) return false;
        event.preventDefault();
        Array.from(files).forEach((file) => {
          const reader = new FileReader();
          reader.onload = async () => {
            if (typeof reader.result !== 'string' || !editor) return;
            const saved = await saveAsset({
              fileName: file.name,
              base64Data: reader.result,
            });
            if (file.type.startsWith('image/')) {
              editor.chain().focus().insertImageBlock({ src: saved.relativePath, alt: saved.fileName }).run();
            } else {
              editor.chain().focus().insertFileAttachment({ src: saved.relativePath, name: saved.fileName }).run();
            }
          };
          reader.readAsDataURL(file);
        });
        return true;
      },
    },
    onBlur: () => {
      if (linkInputOpenRef.current) return;
      setBubble(null);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      if (linkInputOpenRef.current) return;
      const { selection } = ed.state;
      if (
        !(selection instanceof TextSelection) ||
        selection.empty ||
        ed.isActive('codeBlock') ||
        !ed.view.hasFocus()
      ) {
        setBubble(null);
        return;
      }
      const selectedText = ed.state.doc
        .textBetween(selection.from, selection.to)
        .trim();
      if (!selectedText) {
        setBubble(null);
        return;
      }
      try {
        const domSel = window.getSelection();
        if (domSel && domSel.rangeCount > 0) {
          const rect = domSel.getRangeAt(0).getBoundingClientRect();
          if (rect.width > 0 || rect.height > 0) {
            const midX = rect.left + rect.width / 2;
            setBubble({
              top: Math.max(48, rect.top - 46),
              left: Math.min(Math.max(180, midX), window.innerWidth - 180),
            });
            return;
          }
        }
        const fromCoords = ed.view.coordsAtPos(selection.from);
        const toCoords = ed.view.coordsAtPos(selection.to);
        const midX = (fromCoords.left + toCoords.right) / 2;
        setBubble({
          top: Math.max(48, fromCoords.top - 44),
          left: Math.min(Math.max(180, midX), window.innerWidth - 180),
        });
      } catch {
        setBubble(null);
      }
    },
    onUpdate: ({ editor: ed }) => {
      if (suppressEditorChangeRef.current) return;

      const { selection } = ed.state;
      if (selection.empty) {
        const $from = selection.$from;
        const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
        const wikiMatch = textBefore.match(/\[\[([^\[\]\n]*)$/);
        const mentionMatch = textBefore.match(/(?:^|\s)@([a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_-]*)$/);
        const slashMatch = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_-]*)$/);

        if (wikiMatch) {
          const query = wikiMatch[1];
          const rangeFrom = selection.from - query.length - 2;
          const coords = ed.view.coordsAtPos(selection.from);
          setTrigger({
            type: 'wikilink',
            query,
            rangeFrom,
            rangeTo: selection.from,
            position: { top: coords.bottom, left: coords.left },
          });
          setSelectedIndex(0);
        } else if (mentionMatch) {
          const query = mentionMatch[1];
          const rangeFrom = selection.from - query.length - 1;
          const coords = ed.view.coordsAtPos(selection.from);
          setTrigger({
            type: 'mention',
            query,
            rangeFrom,
            rangeTo: selection.from,
            position: { top: coords.bottom, left: coords.left },
          });
          setSelectedIndex(0);
        } else if (slashMatch) {
          const query = slashMatch[1];
          const rangeFrom = selection.from - query.length - 1;
          const coords = ed.view.coordsAtPos(selection.from);
          setTrigger({
            type: 'slash',
            query,
            rangeFrom,
            rangeTo: selection.from,
            position: { top: coords.bottom, left: coords.left },
          });
          setSelectedIndex(0);
        } else if (triggerRef.current) {
          setTrigger(null);
        }
      } else if (triggerRef.current) {
        setTrigger(null);
      }

      const md = tiptapDocToMarkdown(ed.state.doc);
      setRawText(serializeFrontmatter(frontmatterRef.current, md));
      scheduleRichSave(md, frontmatterRef.current);
    },
  });

  // Sync editor when active note changes (flush previous note first!)
  useEffect(() => {
    if (noteIdRef.current !== note.id) {
      flushPendingSave();
    }
    noteIdRef.current = note.id;
    setTitleInput(note.title);
    setFrontmatter(note.frontmatter);
    setRawText(note.raw);
    setTrigger(null);
    setBubble(null);
    setHoveredBlock(null);
    setBlockMenuOpen(false);
    setShowEmojiPicker(false);
    setShowCoverPicker(false);
    setShowPageMenu(false);
    setForcePropertyMenu(false);

    // Notion UX: auto-focus title on brand-new untitled pages
    if (
      (note.title === 'Adsız' || note.title === 'Yeni Sayfa') &&
      !note.content.trim()
    ) {
      setTitleInput('');
      window.setTimeout(() => titleInputRef.current?.focus(), 30);
    }

    if (editor) {
      const currentMd = tiptapDocToMarkdown(editor.state.doc).trim();
      const nextMd = note.content.trim();
      if (currentMd !== nextMd) {
        suppressEditorChangeRef.current = true;
        editor.commands.setContent(markdownToHtml(note.content), false);
        suppressEditorChangeRef.current = false;
      }
    }
  }, [note.id, editor, flushPendingSave]);

  // Live sync when this same note is updated externally (e.g. Base table cell edit or Git pull)
  useEffect(() => {
    if (pendingSaveRef.current) return;
    if (Date.now() - lastLocalSaveAtRef.current < 600) return;

    const fmChanged =
      JSON.stringify(note.frontmatter) !== JSON.stringify(frontmatterRef.current);
    if (fmChanged) {
      setFrontmatter(note.frontmatter);
    }
    if (document.activeElement !== titleInputRef.current) {
      setTitleInput(note.title);
    }
    if (editor && !editor.isFocused) {
      const currentMd = tiptapDocToMarkdown(editor.state.doc).trim();
      const nextMd = note.content.trim();
      if (currentMd !== nextMd) {
        suppressEditorChangeRef.current = true;
        editor.commands.setContent(markdownToHtml(note.content), false);
        suppressEditorChangeRef.current = false;
        setRawText(note.raw);
      }
    }
  }, [note.updatedAt, note.frontmatter, note.title, note.content, note.raw, editor]);

  // Handle Rich <-> Source mode transitions driven by VS Code TabBar
  useEffect(() => {
    if (prevModeRef.current === mode) return;
    prevModeRef.current = mode;

    if (mode === 'source' && editor) {
      const md = tiptapDocToMarkdown(editor.state.doc);
      setRawText(serializeFrontmatter(frontmatterRef.current, md));
      setBubble(null);
      setTrigger(null);
    } else if (mode === 'rich' && editor) {
      const parsed = parseFrontmatter(rawText);
      setFrontmatter(parsed.frontmatter);
      suppressEditorChangeRef.current = true;
      editor.commands.setContent(markdownToHtml(parsed.content), false);
      suppressEditorChangeRef.current = false;
    }
  }, [mode, editor, rawText]);

  const handleFrontmatterChange = (nextFm: NoteFrontmatter) => {
    setFrontmatter(nextFm);
    const md = editor ? tiptapDocToMarkdown(editor.state.doc) : note.content;
    setRawText(serializeFrontmatter(nextFm, md));
    scheduleRichSave(md, nextFm);
  };

  const commitTitleRename = async () => {
    const trimmed = titleInput.trim();
    if (!trimmed || trimmed === note.title) {
      setTitleInput(note.title);
      return;
    }
    await onRename(note.id, trimmed);
  };

  // Track hovered top-level block across the full page width (including left gutter & full-width Inline Bases)
  const handleEditorMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!editor || blockMenuOpen || dragState) return;
    if ((e.target as HTMLElement | null)?.closest?.('[data-block-handle="true"]')) {
      return;
    }
    const container = editorContainerRef.current;
    if (!container) return;

    const proseEl = container.querySelector('.ProseMirror');
    if (!proseEl) return;

    const containerRect = container.getBoundingClientRect();
    const mouseY = e.clientY;

    if (mouseY < containerRect.top - 12 || mouseY > containerRect.bottom + 24) {
      if (hoveredBlock) setHoveredBlock(null);
      return;
    }

    let matchedChild: HTMLElement | null = null;
    let matchedIndex = -1;
    for (let i = 0; i < proseEl.children.length; i++) {
      const child = proseEl.children[i] as HTMLElement;
      const rect = child.getBoundingClientRect();
      const slop = child.tagName === 'HR' ? 12 : 6;
      if (mouseY >= rect.top - slop && mouseY <= rect.bottom + slop) {
        matchedChild = child;
        matchedIndex = i;
        break;
      }
    }

    if (!matchedChild || matchedIndex === -1) return;

    try {
      // Walk exact top-level doc children by index for 100% accuracy (even on atom/NodeView blocks)
      const doc = editor.state.doc;
      if (matchedIndex >= doc.childCount) return;
      let blockPos = 0;
      for (let i = 0; i < matchedIndex; i++) {
        blockPos += doc.child(i).nodeSize;
      }
      const node = doc.child(matchedIndex);
      const inlineBaseCard = (
        matchedChild.matches('.terracota-inline-base-breakout')
          ? matchedChild.firstElementChild
          : matchedChild.querySelector('.terracota-inline-base-breakout > div')
      ) as HTMLElement | null;
      const markdownTable = matchedChild.classList.contains('tableWrapper')
        ? (matchedChild.querySelector('table') as HTMLElement | null)
        : null;
      const calloutBox =
        node.type.name === 'callout'
          ? ((matchedChild.querySelector('.terracota-callout') as HTMLElement | null) ||
              matchedChild)
          : null;
      const cardChildBox =
        !inlineBaseCard &&
        !markdownTable &&
        !calloutBox &&
        (node.type.name === 'codeBlock' ||
          node.type.name === 'imageBlock' ||
          node.type.name === 'fileAttachment')
          ? (matchedChild.querySelector('[data-node-view-wrapper] > div') as HTMLElement | null)
          : null;
      const targetBox =
        inlineBaseCard || markdownTable || calloutBox || cardChildBox || matchedChild;
      const targetRect = targetBox.getBoundingClientRect();
      const handleWidth = 46;
      const rawLeft = targetRect.left - containerRect.left - handleWidth;
      const scrollerRect = scrollerRef.current?.getBoundingClientRect();
      const minLeft = scrollerRect
        ? scrollerRect.left - containerRect.left + 6
        : -46;
      const verticalOffset = inlineBaseCard
        ? 8
        : markdownTable
          ? 7
          : calloutBox
            ? 14
            : cardChildBox
              ? 6
              : node.type.name === 'horizontalRule'
                ? -11
                : matchedChild.tagName === 'H1'
                  ? 8
                  : matchedChild.tagName === 'H2'
                    ? 4
                    : 3;
      setHoveredBlock({
        top: targetRect.top - containerRect.top + verticalOffset,
        left: Math.max(minLeft, rawLeft),
        pos: blockPos,
        nodeSize: node.nodeSize,
        index: matchedIndex,
      });
    } catch {
      // ignore transient DOM sync
    }
  };

  // Single-transaction ProseMirror top-level block reorder (preserves NodeViews & Undo stack)
  const reorderTopLevelBlock = useCallback(
    (fromIndex: number, targetSlot: number) => {
      if (!editor) return;
      if (targetSlot === fromIndex || targetSlot === fromIndex + 1) return;

      const { state, view } = editor;
      const { doc } = state;
      const count = doc.childCount;
      if (fromIndex < 0 || fromIndex >= count) return;
      if (targetSlot < 0 || targetSlot > count) return;

      const offsets: { pos: number; size: number }[] = [];
      let cursor = 0;
      for (let i = 0; i < count; i++) {
        const size = doc.child(i).nodeSize;
        offsets.push({ pos: cursor, size });
        cursor += size;
      }

      const movingNode = doc.child(fromIndex);
      const { pos: fromPos, size: fromSize } = offsets[fromIndex];
      const tr = state.tr;

      if (targetSlot < fromIndex) {
        const targetPos = offsets[targetSlot].pos;
        tr.delete(fromPos, fromPos + fromSize);
        tr.insert(targetPos, movingNode);
      } else {
        const targetPos =
          targetSlot < count ? offsets[targetSlot].pos : doc.content.size;
        tr.insert(targetPos, movingNode);
        tr.delete(fromPos, fromPos + fromSize);
      }

      view.dispatch(tr.scrollIntoView());
    },
    [editor]
  );

  // Pointer-based smooth drag-and-drop on the ⋮⋮ handle
  const handleGripPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !editor || !hoveredBlock) return;
    const container = editorContainerRef.current;
    const proseEl = container?.querySelector('.ProseMirror');
    if (!container || !proseEl) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const fromIndex = hoveredBlock.index;
    const doc = editor.state.doc;
    if (fromIndex < 0 || fromIndex >= doc.childCount) return;

    const sourceNode = doc.child(fromIndex);
    const previewText =
      sourceNode.textContent.trim().slice(0, 46) ||
      (sourceNode.type.name === 'inlineBase'
        ? 'Gömülü Base'
        : sourceNode.type.name === 'columns'
          ? 'Çoklu Sütun'
          : sourceNode.type.name === 'imageBlock'
          ? 'Görsel'
          : sourceNode.type.name === 'fileAttachment'
            ? 'Dosya Eki'
            : sourceNode.type.name === 'horizontalRule'
              ? 'Ayırıcı Çizgi'
              : 'Blok');

    let isDragging = false;
    let latestSlot = fromIndex;

    const computeDropTarget = (clientY: number) => {
      const containerRect = container.getBoundingClientRect();
      const children = Array.from(proseEl.children) as HTMLElement[];
      if (children.length === 0) return { slot: 0, top: 0 };

      for (let i = 0; i < children.length; i++) {
        const rect = children[i].getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        if (clientY < midY) {
          return { slot: i, top: rect.top - containerRect.top - 1 };
        }
      }
      const lastRect = children[children.length - 1].getBoundingClientRect();
      return {
        slot: children.length,
        top: lastRect.bottom - containerRect.top + 1,
      };
    };

    const onPointerMove = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!isDragging && dist < 5) return;

      if (!isDragging) {
        isDragging = true;
        suppressNextHandleClickRef.current = true;
        setBlockMenuOpen(false);
        setTurnIntoOpen(false);
        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
      }

      const { slot, top } = computeDropTarget(ev.clientY);
      latestSlot = slot;
      setDragState({
        fromIndex,
        targetSlot: slot,
        indicatorTop: top,
        previewText,
        pointerX: ev.clientX,
        pointerY: ev.clientY,
      });
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setDragState(null);
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        isDragging = false;
        cleanup();
      }
    };

    const onPointerUp = () => {
      const didDrag = isDragging;
      const finalSlot = latestSlot;
      cleanup();
      if (didDrag) {
        reorderTopLevelBlock(fromIndex, finalSlot);
        setHoveredBlock(null);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
  };

  // Notion Left-Gutter "+" button: insert paragraph below & open slash menu
  const handleInsertBlockBelow = () => {
    if (!editor || !hoveredBlock) return;
    const insertAt = hoveredBlock.pos + hoveredBlock.nodeSize;
    editor
      .chain()
      .focus()
      .insertContentAt(insertAt, { type: 'paragraph', content: [{ type: 'text', text: '/' }] })
      .setTextSelection(insertAt + 2)
      .run();
    setBlockMenuOpen(false);
  };

  // Notion Left-Gutter "⋮⋮" Block Actions
  const focusHoveredBlock = () => {
    if (!editor || !hoveredBlock) return false;
    editor.chain().focus().setTextSelection(hoveredBlock.pos + 1).run();
    return true;
  };

  const handleDuplicateBlock = () => {
    if (!editor || !hoveredBlock) return;
    const node = editor.state.doc.nodeAt(hoveredBlock.pos);
    if (!node) return;
    const insertAt = hoveredBlock.pos + hoveredBlock.nodeSize;
    editor.chain().focus().insertContentAt(insertAt, node.toJSON()).run();
    setBlockMenuOpen(false);
  };

  const handleDeleteBlock = () => {
    if (!editor || !hoveredBlock) return;
    editor
      .chain()
      .focus()
      .deleteRange({ from: hoveredBlock.pos, to: hoveredBlock.pos + hoveredBlock.nodeSize })
      .run();
    setHoveredBlock(null);
    setBlockMenuOpen(false);
  };

  const handleMoveBlock = (direction: 'up' | 'down') => {
    if (!editor || !hoveredBlock) return;
    const doc = editor.state.doc;
    const blocks: { pos: number; size: number; json: ReturnType<typeof doc.toJSON> }[] = [];
    doc.forEach((child, offset) => {
      blocks.push({ pos: offset, size: child.nodeSize, json: child.toJSON() });
    });
    const idx = blocks.findIndex((b) => b.pos === hoveredBlock.pos);
    if (idx === -1) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= blocks.length) return;

    const reordered = [...blocks];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, moved);

    editor.commands.setContent(
      {
        type: 'doc',
        content: reordered.map((b) => b.json),
      },
      true
    );
    setBlockMenuOpen(false);
  };

  const fontClass =
    notionFont === 'serif'
      ? 'notion-font-serif'
      : notionFont === 'mono'
        ? 'notion-font-mono'
        : 'notion-font-sans';

  return (
    <div
      className={`flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[var(--vsc-editor-bg)] relative ${fontClass}`}
    >
      {mode === 'rich' ? (
        <div
          ref={scrollerRef}
          onMouseMove={handleEditorMouseMove}
          onMouseLeave={() => {
            if (!blockMenuOpen) setHoveredBlock(null);
          }}
          className="notion-page-scroller flex-1 overflow-y-auto overflow-x-hidden relative"
          onScroll={() => {
            if (bubble) setBubble(null);
          }}
        >
          {/* Top-right subtle Notion Page Style Menu (···) */}
          <div className="sticky top-2 right-3 z-20 flex justify-end px-4 pointer-events-none h-0">
            <div ref={pageMenuRef} className="relative pointer-events-auto">
              <button
                type="button"
                onClick={() => setShowPageMenu((v) => !v)}
                className="p-1.5 rounded-md bg-[var(--vsc-editor-bg)]/80 backdrop-blur-sm hover:bg-[var(--notion-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
                title="Sayfa Stili ve Seçenekler"
              >
                <MoreHorizontal size={18} />
              </button>

              {showPageMenu && (
                <div
                  className="absolute right-0 top-9 w-60 rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-3 text-xs space-y-3 z-40"
                  style={{ boxShadow: 'var(--shadow-lg)' }}
                >
                  <div>
                    <div className="text-[11px] font-medium text-[var(--text-muted)] mb-2">
                      Yazı Tipi
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'sans', label: 'Varsayılan', cls: 'notion-font-sans' },
                          { id: 'serif', label: 'Serif', cls: 'notion-font-serif' },
                          { id: 'mono', label: 'Mono', cls: 'notion-font-mono' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setNotionFont(f.id)}
                          className={`py-2 rounded-lg border flex flex-col items-center gap-0.5 cursor-pointer transition ${
                            notionFont === f.id
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'border-[var(--vsc-border)] hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)]'
                          }`}
                        >
                          <span className={`text-lg font-semibold leading-none ${f.cls}`}>
                            Ag
                          </span>
                          <span className="text-[10px]">{f.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-[var(--vsc-border)] pt-2.5 space-y-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={smallText}
                      onClick={() => setSmallText((v) => !v)}
                      className="w-full flex items-center justify-between cursor-pointer outline-none"
                    >
                      <span className="text-[var(--text-primary)]">Küçük metin</span>
                      <span
                        className={`relative w-8 h-[18px] rounded-full transition-colors ${
                          smallText
                            ? 'bg-[var(--accent)]'
                            : 'bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)]'
                        }`}
                      >
                        <span
                          className={`absolute top-[2px] left-[2px] w-3 h-3 rounded-full transition-transform ${
                            smallText
                              ? 'translate-x-[14px] bg-[var(--accent-fg)]'
                              : 'translate-x-0 bg-[var(--text-muted)]'
                          }`}
                        />
                      </span>
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={fullWidth}
                      onClick={() => setFullWidth((v) => !v)}
                      className="w-full flex items-center justify-between cursor-pointer outline-none"
                    >
                      <span className="text-[var(--text-primary)]">Tam genişlik</span>
                      <span
                        className={`relative w-8 h-[18px] rounded-full transition-colors ${
                          fullWidth
                            ? 'bg-[var(--accent)]'
                            : 'bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)]'
                        }`}
                      >
                        <span
                          className={`absolute top-[2px] left-[2px] w-3 h-3 rounded-full transition-transform ${
                            fullWidth
                              ? 'translate-x-[14px] bg-[var(--accent-fg)]'
                              : 'translate-x-0 bg-[var(--text-muted)]'
                          }`}
                        />
                      </span>
                    </button>
                  </div>

                  <div className="border-t border-[var(--vsc-border)] pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPageMenu(false);
                        onDelete(note.id);
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-[var(--crimson)] hover:bg-[var(--crimson-soft)] transition cursor-pointer"
                    >
                      <Trash2 size={13} />
                      Sayfayı Sil
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Signature Notion Full-Bleed Cover Banner (Gradient OR Custom Local Image) */}
          {frontmatter.cover && (
            <div
              className={`group/cover h-48 w-full relative overflow-hidden ${
                String(frontmatter.cover).includes('/') ||
                String(frontmatter.cover).startsWith('http') ||
                String(frontmatter.cover).startsWith('data:')
                  ? 'bg-[var(--vsc-sidebar-bg)]'
                  : `cover-${frontmatter.cover}`
              }`}
            >
              {(String(frontmatter.cover).includes('/') ||
                String(frontmatter.cover).startsWith('http') ||
                String(frontmatter.cover).startsWith('data:')) && (
                <img
                  src={resolveAssetUrl(String(frontmatter.cover))}
                  alt="Kapak"
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute bottom-3 right-6 flex items-center gap-1.5 opacity-0 group-hover/cover:opacity-100 transition">
                <button
                  type="button"
                  onClick={() => setShowCoverPicker((v) => !v)}
                  className="px-2.5 py-1 rounded-md bg-black/55 hover:bg-black/75 text-white text-xs backdrop-blur-sm cursor-pointer transition"
                >
                  Kapağı değiştir
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...frontmatter };
                    delete next.cover;
                    handleFrontmatterChange(next);
                  }}
                  className="px-2.5 py-1 rounded-md bg-black/55 hover:bg-black/75 text-white text-xs backdrop-blur-sm cursor-pointer transition"
                >
                  Kaldır
                </button>
              </div>
            </div>
          )}

          {/* Centered Notion Page Column */}
          <div
            className={`mx-auto pb-36 transition-all duration-200 ${
              compact
                ? 'px-12 max-w-none'
                : `px-12 sm:px-20 ${fullWidth ? 'max-w-[1140px]' : 'max-w-[780px]'}`
            } ${frontmatter.cover ? 'pt-0' : compact ? 'pt-8' : 'pt-14'}`}
          >
            {/* Notion Page Header Block (Icon + Hover Action Row + Bold Title) */}
            <div ref={headerRef} className="group/header relative">
              {/* Overlapping Notion Icon (Emoji OR Custom Local Logo Image) */}
              {frontmatter.icon && (
                <div className={frontmatter.cover ? '-mt-10 mb-3 relative z-10' : 'mb-3'}>
                  <button
                    type="button"
                    onClick={() => {
                      setShowEmojiPicker((v) => !v);
                      setShowCoverPicker(false);
                    }}
                    className="hover:bg-[var(--notion-hover)] p-2 rounded-xl transition cursor-pointer select-none inline-flex items-center justify-center text-[var(--text-primary)]"
                    title="İkonu değiştir"
                  >
                    <AppIcon
                      icon={String(frontmatter.icon)}
                      fallback="file-text"
                      size={44}
                      strokeWidth={1.5}
                      className="rounded-xl"
                    />
                  </button>
                </div>
              )}

              {/* Hover-revealed Notion Controls: Add Icon / Add Cover */}
              <div
                className={`flex items-center gap-1 text-xs text-[var(--text-muted)] mb-1.5 transition-opacity ${
                  !frontmatter.icon || !frontmatter.cover
                    ? 'opacity-0 group-hover/header:opacity-100'
                    : 'opacity-0 group-hover/header:opacity-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setShowEmojiPicker((v) => !v);
                    setShowCoverPicker(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded hover:bg-[var(--notion-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
                >
                  <Smile size={13} />
                  {frontmatter.icon ? 'İkonu değiştir' : 'İkon ekle'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowCoverPicker((v) => !v);
                    setShowEmojiPicker(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded hover:bg-[var(--notion-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
                >
                  <ImageIcon size={13} />
                  {frontmatter.cover ? 'Kapağı değiştir' : 'Kapak ekle'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForcePropertyMenu((v) => !v);
                    setShowEmojiPicker(false);
                    setShowCoverPicker(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded hover:bg-[var(--notion-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
                >
                  <Plus size={13} />
                  Özellik ekle
                </button>
              </div>

              {/* Emoji Picker Popover */}
              {showEmojiPicker && (
                <div
                  className="absolute left-0 top-full z-40 mt-1 p-2.5 rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] w-72"
                  style={{ boxShadow: 'var(--shadow-lg)' }}
                >
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] px-1 pb-2">
                    <span>İkon Seç</span>
                    {frontmatter.icon && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...frontmatter };
                          delete next.icon;
                          handleFrontmatterChange(next);
                          setShowEmojiPicker(false);
                        }}
                        className="hover:text-[var(--crimson)] cursor-pointer"
                      >
                        Kaldır
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-8 gap-1">
                    {NOTE_ICON_PRESETS.map((iconName) => (
                      <button
                        key={iconName}
                        type="button"
                        onClick={() => {
                          handleFrontmatterChange({ ...frontmatter, icon: iconName });
                          setShowEmojiPicker(false);
                        }}
                        className="w-8 h-8 rounded-md hover:bg-[var(--vsc-hover)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
                      >
                        <AppIcon icon={iconName} size={16} />
                      </button>
                    ))}
                  </div>
                  <div className="pt-2 mt-2 border-t border-[var(--vsc-border)]">
                    <button
                      type="button"
                      onClick={async () => {
                        const picked = await pickAssetFile({ kind: 'image' });
                        if (picked) {
                          handleFrontmatterChange({
                            ...frontmatter,
                            icon: picked.relativePath,
                          });
                          setShowEmojiPicker(false);
                        }
                      }}
                      className="w-full py-1.5 rounded-md bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] border border-[var(--vsc-border)] text-xs text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Upload size={12} />
                      <span>Özel Logo / Görsel İkon Yükle</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Cover Picker Popover */}
              {showCoverPicker && (
                <div
                  className="absolute left-24 top-full z-40 mt-1 p-2.5 rounded-xl border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] w-72"
                  style={{ boxShadow: 'var(--shadow-lg)' }}
                >
                  <div className="text-[11px] text-[var(--text-muted)] px-1 pb-2">
                    Kapak Gradyanı veya Görsel
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {COVER_PRESETS.map((cov) => (
                      <button
                        key={cov.id}
                        type="button"
                        onClick={() => {
                          handleFrontmatterChange({ ...frontmatter, cover: cov.id });
                          setShowCoverPicker(false);
                        }}
                        className="group rounded-lg overflow-hidden border border-[var(--vsc-border)] hover:border-[var(--accent)] cursor-pointer text-left"
                      >
                        <div className={`h-10 w-full cover-${cov.id}`} />
                        <div className="px-2 py-1 text-[11px] text-[var(--text-primary)]">
                          {cov.label}
                        </div>
                      </button>
                    ))}
                  </div>
                  <div className="pt-2 mt-2 border-t border-[var(--vsc-border)]">
                    <button
                      type="button"
                      onClick={async () => {
                        const picked = await pickAssetFile({ kind: 'image' });
                        if (picked) {
                          handleFrontmatterChange({
                            ...frontmatter,
                            cover: picked.relativePath,
                          });
                          setShowCoverPicker(false);
                        }
                      }}
                      className="w-full py-1.5 rounded-md bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent)] hover:text-[var(--accent-fg)] text-xs font-medium inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <ImageIcon size={12} />
                      <span>Diskten Kapak Görseli Seç</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Pure Notion Large Bold Page Title */}
              <input
                ref={titleInputRef}
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                onBlur={commitTitleRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    e.currentTarget.blur();
                    editor?.commands.focus('start');
                  }
                }}
                placeholder="Adsız"
                className="w-full bg-transparent border-none outline-none text-[40px] font-bold leading-[1.2] tracking-[-0.025em] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] mb-4"
              />
            </div>

            {/* Borderless Properties Table (unified with BasePropertyCell; hidden on clean pages until added) */}
            <PropertiesBar
              note={note}
              frontmatter={frontmatter}
              forceShowAddMenu={forcePropertyMenu}
              onCloseForceAddMenu={() => setForcePropertyMenu(false)}
              onChange={handleFrontmatterChange}
              onSelectTag={onSelectTag}
            />

            {/* Pure Notion Block Editor with Left-Gutter (+ and ⋮⋮) Handle */}
            <div
              ref={editorContainerRef}
              className={`terracota-editor relative ${smallText ? 'text-[14px]' : ''}`}
            >
              {/* Notion Left-Margin Floating Block Controls */}
              {hoveredBlock && (
                <div
                  data-block-handle="true"
                  className="absolute flex items-center gap-0.5 pr-1 z-30 transition-[top,opacity] duration-75"
                  style={{ top: hoveredBlock.top, left: hoveredBlock.left }}
                >
                  <button
                    type="button"
                    onClick={handleInsertBlockBelow}
                    title="Altına blok ekle (/)"
                    className="w-5 h-6 rounded hover:bg-[var(--notion-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
                  >
                    <Plus size={14} />
                  </button>
                  <div ref={blockMenuRef} className="relative">
                    <button
                      type="button"
                      onPointerDown={handleGripPointerDown}
                      onClick={() => {
                        if (suppressNextHandleClickRef.current) {
                          suppressNextHandleClickRef.current = false;
                          return;
                        }
                        setBlockMenuOpen((v) => !v);
                        setTurnIntoOpen(false);
                      }}
                      title="Sürükleyerek taşı · Tıklayarak menüyü aç"
                      className="w-5 h-6 rounded hover:bg-[var(--notion-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-grab active:cursor-grabbing outline-none"
                    >
                      <GripVertical size={14} />
                    </button>

                    {blockMenuOpen && editor && (
                      <div
                        className="absolute left-0 top-7 w-44 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-xs z-50 select-none"
                        style={{ boxShadow: 'var(--shadow-lg)' }}
                        onMouseDown={(e) => e.preventDefault()}
                      >
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setTurnIntoOpen((v) => !v)}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none ${
                              turnIntoOpen ? 'bg-[var(--vsc-hover)]' : ''
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <Type size={13} className="text-[var(--text-secondary)]" />
                              <span>Dönüştür</span>
                            </span>
                            <ChevronRight
                              size={12}
                              className="text-[var(--text-muted)]"
                            />
                          </button>

                          {turnIntoOpen && (
                            <div
                              className="absolute left-full top-0 ml-1 w-44 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-xs z-50"
                              style={{ boxShadow: 'var(--shadow-lg)' }}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().setParagraph().run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <Type size={13} className="text-[var(--text-secondary)]" /> Metin
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleHeading({ level: 1 }).run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <Heading1 size={13} className="text-[var(--text-secondary)]" /> Başlık 1
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleHeading({ level: 2 }).run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <Heading2 size={13} className="text-[var(--text-secondary)]" /> Başlık 2
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleHeading({ level: 3 }).run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <Heading3 size={13} className="text-[var(--text-secondary)]" /> Başlık 3
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleTaskList().run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <CheckSquare size={13} className="text-[var(--text-secondary)]" /> Yapılacaklar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleBulletList().run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <List size={13} className="text-[var(--text-secondary)]" /> Madde Listesi
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleBlockquote().run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <Quote size={13} className="text-[var(--text-secondary)]" /> Alıntı
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleCodeBlock().run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <Code size={13} className="text-[var(--text-secondary)]" /> Kod Bloğu
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Block Color Submenu (Text + Background Color for any block) */}
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => {
                              setBlockColorOpen((v) => !v);
                              setTurnIntoOpen(false);
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                          >
                            <span className="flex items-center gap-2">
                              <Palette size={13} className="text-[var(--text-secondary)]" />
                              Renk
                            </span>
                            <ChevronRight size={12} className="text-[var(--text-muted)]" />
                          </button>

                          {blockColorOpen && hoveredBlock && (
                            <div
                              style={{ boxShadow: 'var(--shadow-lg)' }}
                              className="absolute left-full top-0 ml-1 w-56 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-2.5 z-50"
                            >
                              {(() => {
                                const blockNode = editor.state.doc.nodeAt(hoveredBlock.pos);
                                const activeFg =
                                  (blockNode?.attrs?.blockColor as NotionColorId | null) ||
                                  'default';
                                const activeBg =
                                  (blockNode?.attrs?.blockBg as NotionColorId | null) ||
                                  'default';
                                return (
                                  <NotionColorPickerContent
                                    activeTextColor={activeFg}
                                    activeBgColor={activeBg}
                                    onPickText={(c) => {
                                      editor
                                        .chain()
                                        .focus()
                                        .setBlockColorAtPos(hoveredBlock.pos, c)
                                        .run();
                                      closeBlockMenu();
                                    }}
                                    onPickBg={(bg) => {
                                      editor
                                        .chain()
                                        .focus()
                                        .setBlockBgAtPos(hoveredBlock.pos, bg)
                                        .run();
                                      closeBlockMenu();
                                    }}
                                  />
                                );
                              })()}
                            </div>
                          )}
                        </div>

                        <div className="my-1 border-t border-[var(--vsc-border)]" />
                        <button
                          type="button"
                          onClick={() => handleMoveBlock('up')}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                        >
                          <ArrowUp size={13} className="text-[var(--text-secondary)]" /> Yukarı Taşı
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveBlock('down')}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                        >
                          <ArrowDown size={13} className="text-[var(--text-secondary)]" /> Aşağı Taşı
                        </button>
                        <button
                          type="button"
                          onClick={handleDuplicateBlock}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                        >
                          <Copy size={13} className="text-[var(--text-secondary)]" /> Çoğalt
                        </button>
                        <div className="my-1 border-t border-[var(--vsc-border)]" />
                        <button
                          type="button"
                          onClick={handleDeleteBlock}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--crimson-soft)] text-[var(--crimson)] cursor-pointer outline-none"
                        >
                          <Trash2 size={13} /> Sil
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Live Drop Indicator Line during Block Drag */}
              {dragState && (
                <div
                  className="absolute left-0 right-0 pointer-events-none z-40 flex items-center"
                  style={{ top: dragState.indicatorTop }}
                >
                  <span className="w-2 h-2 rounded-full bg-[var(--text-primary)] -ml-1 shrink-0" />
                  <span className="h-[2px] flex-1 bg-[var(--text-primary)] rounded-full" />
                  <span className="w-2 h-2 rounded-full bg-[var(--text-primary)] -mr-1 shrink-0" />
                </div>
              )}

              <EditorContent editor={editor} />
            </div>
          </div>
        </div>
      ) : (
        /* VS Code Monospace Raw Markdown Source View */
        <div className="flex-1 flex flex-col p-6 overflow-hidden">
          <div className="text-[11px] font-mono-code text-[var(--text-muted)] mb-2 flex items-center justify-between">
            <span>YAML Frontmatter + Markdown Kaynağı</span>
            <span>{note.path}</span>
          </div>
          <textarea
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              scheduleRawSave(e.target.value);
            }}
            spellCheck={false}
            className="flex-1 w-full p-5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] font-mono-code text-[13.5px] leading-relaxed text-[var(--text-primary)] outline-none focus:border-[var(--accent)] resize-none"
          />
        </div>
      )}

      {/* Pure Notion Floating Selection Bubble Toolbar */}
      {mode === 'rich' && bubble && editor && (
        <div
          ref={bubbleRef}
          className="fixed z-50 -translate-x-1/2 flex items-center gap-0.5 px-1.5 py-1 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-xs"
          style={{
            top: bubble.top,
            left: bubble.left,
            boxShadow: 'var(--shadow-lg)',
          }}
          onMouseDown={(e) => {
            if (!linkInputOpen) e.preventDefault();
          }}
        >
          {linkInputOpen ? (
            <form
              className="flex items-center gap-1 px-1"
              onSubmit={(e) => {
                e.preventDefault();
                const raw = linkUrlInput.trim();
                const range = linkRangeRef.current;
                if (raw) {
                  const href = /^(https?:\/\/|mailto:|tel:|\/|#)/i.test(raw)
                    ? raw
                    : `https://${raw}`;
                  const chain = editor.chain().focus();
                  if (range) chain.setTextSelection(range);
                  chain.extendMarkRange('link').setLink({ href }).run();
                } else {
                  const chain = editor.chain().focus();
                  if (range) chain.setTextSelection(range);
                  chain.extendMarkRange('link').unsetLink().run();
                }
                closeBubble();
              }}
            >
              <Link2 size={13} className="text-[var(--accent)] shrink-0 ml-0.5" />
              <input
                autoFocus
                type="text"
                value={linkUrlInput}
                onChange={(e) => setLinkUrlInput(e.target.value)}
                onMouseDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setLinkInputOpen(false);
                    editor.commands.focus();
                  }
                }}
                placeholder="https://…"
                className="w-48 px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] focus:border-[var(--accent)] text-xs text-[var(--text-primary)] outline-none"
              />
              <button
                type="submit"
                className="p-1 rounded text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer transition"
                title="Linki Uygula"
              >
                <Check size={13} />
              </button>
              {editor.isActive('link') && (
                <button
                  type="button"
                  onClick={() => {
                    const range = linkRangeRef.current;
                    const chain = editor.chain().focus();
                    if (range) chain.setTextSelection(range);
                    chain.extendMarkRange('link').unsetLink().run();
                    closeBubble();
                  }}
                  className="p-1 rounded text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer transition"
                  title="Linki Kaldır"
                >
                  <Unlink size={13} />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setLinkInputOpen(false);
                  editor.commands.focus();
                }}
                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer transition"
                title="İptal"
              >
                <X size={13} />
              </button>
            </form>
          ) : (
            <>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                className={`px-1.5 py-1 rounded font-semibold cursor-pointer ${
                  editor.isActive('heading', { level: 1 })
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                }`}
                title="Başlık 1"
              >
                H1
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                className={`px-1.5 py-1 rounded font-semibold cursor-pointer ${
                  editor.isActive('heading', { level: 2 })
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                }`}
                title="Başlık 2"
              >
                H2
              </button>

              <div className="w-px h-4 bg-[var(--vsc-border-strong)] mx-1" />

              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBold().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('bold')
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                }`}
                title="Kalın (⌘B)"
              >
                <Bold size={13} />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleItalic().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('italic')
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                }`}
                title="İtalik (⌘I)"
              >
                <Italic size={13} />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleStrike().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('strike')
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                }`}
                title="Üstü Çizili"
              >
                <Strikethrough size={13} />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleCode().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('code')
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                }`}
                title="Satır İçi Kod"
              >
                <Code size={13} />
              </button>
              {/* Notion Text & Background Color Picker Button (Icon-only) */}
              <div className="relative">
                {(() => {
                  const activeTextColor =
                    (editor.getAttributes('textColor')?.color as NotionColorId | undefined) ||
                    'default';
                  const activeBgColor =
                    (editor.getAttributes('textBg')?.bg as NotionColorId | undefined) ||
                    'default';
                  const fgDef = NOTION_COLORS.find((c) => c.id === activeTextColor);
                  const bgDef = NOTION_COLORS.find((c) => c.id === activeBgColor);
                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => setBubbleColorOpen((v) => !v)}
                        className={`w-[26px] h-[26px] rounded flex items-center justify-center font-semibold text-[12.5px] cursor-pointer transition ${
                          bubbleColorOpen ||
                          activeTextColor !== 'default' ||
                          activeBgColor !== 'default'
                            ? 'ring-1 ring-[var(--accent)]/60'
                            : 'hover:bg-[var(--vsc-hover)]'
                        }`}
                        style={{
                          color: fgDef?.textVar || 'var(--text-primary)',
                          backgroundColor:
                            activeBgColor !== 'default' ? bgDef?.bgVar : undefined,
                        }}
                        title="Metin ve Arka Plan Rengi"
                        aria-label="Metin ve Arka Plan Rengi"
                      >
                        A
                      </button>

                      {bubbleColorOpen && (
                        <div
                          style={{ boxShadow: 'var(--shadow-lg)' }}
                          className="absolute left-1/2 -translate-x-1/2 top-full mt-2 w-56 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-2.5 z-50"
                        >
                          <NotionColorPickerContent
                            activeTextColor={activeTextColor}
                            activeBgColor={activeBgColor}
                            onPickText={(c) => {
                              editor.chain().focus().setTextColor(c).run();
                              setBubbleColorOpen(false);
                            }}
                            onPickBg={(bg) => {
                              editor.chain().focus().setTextBg(bg).run();
                              setBubbleColorOpen(false);
                            }}
                          />
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              <div className="w-px h-4 bg-[var(--vsc-border-strong)] mx-1" />

              {/* Icon-only: Add / Edit URL Link */}
              <button
                type="button"
                onClick={() => {
                  const { from, to } = editor.state.selection;
                  linkRangeRef.current = { from, to };
                  const existingHref =
                    (editor.getAttributes('link')?.href as string | undefined) || '';
                  setLinkUrlInput(existingHref);
                  setBubbleColorOpen(false);
                  setLinkInputOpen(true);
                }}
                className={`p-1.5 rounded cursor-pointer transition ${
                  editor.isActive('link')
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                }`}
                title="Link Ekle"
                aria-label="Link Ekle"
              >
                <Link2 size={13} />
              </button>

              {/* Icon-only: Turn Selection into Page (Wikilink + Create/Open Note) */}
              <button
                type="button"
                onClick={() => {
                  const { from, to } = editor.state.selection;
                  const selectedText = editor.state.doc.textBetween(from, to).trim();
                  if (!selectedText) return;
                  editor
                    .chain()
                    .focus()
                    .deleteRange({ from, to })
                    .insertWikilink({ target: selectedText, label: selectedText })
                    .run();
                  closeBubble();
                  flushPendingSave();
                  onNavigateWikilink(selectedText);
                }}
                className="p-1.5 rounded text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer transition"
                title="Sayfa Haline Getir"
                aria-label="Sayfa Haline Getir"
              >
                <FilePlus2 size={13} />
              </button>
            </>
          )}
        </div>
      )}

      {/* Floating Drag Ghost Pill */}
      {dragState && (
        <div
          className="fixed z-[150] pointer-events-none px-3 py-1.5 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]/95 text-xs text-[var(--text-primary)] flex items-center gap-2 max-w-[260px]"
          style={{
            top: dragState.pointerY + 12,
            left: dragState.pointerX + 14,
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <GripVertical size={12} className="text-[var(--text-muted)] shrink-0" />
          <span className="truncate">{dragState.previewText}</span>
        </div>
      )}

      {/* Floating Slash Command Menu */}
      {trigger?.type === 'slash' && editor && (
        <SlashMenu
          query={trigger.query}
          position={trigger.position}
          selectedIndex={selectedIndex}
          onHoverIndex={setSelectedIndex}
          onSelect={(item) => applySlashCommand(editor, item)}
        />
      )}

      {/* Floating [[Wikilink]] Autocomplete Popup */}
      {trigger?.type === 'wikilink' && editor && (
        <WikilinkPopup
          notes={allNotes}
          bases={bases}
          query={trigger.query}
          position={trigger.position}
          selectedIndex={selectedIndex}
          onHoverIndex={setSelectedIndex}
          onSelect={(choice) => applyWikilinkChoice(editor, choice)}
        />
      )}

      {/* Floating @Mention Autocomplete Popup */}
      {trigger?.type === 'mention' && editor && (
        <MentionPopup
          members={members}
          bases={bases}
          query={trigger.query}
          position={trigger.position}
          selectedIndex={selectedIndex}
          onHoverIndex={setSelectedIndex}
          onSelect={(choice) => applyMentionChoice(editor, choice)}
        />
      )}
    </div>
  );
};

const NotionColorPickerContent: React.FC<{
  activeTextColor: NotionColorId;
  activeBgColor: NotionColorId;
  onPickText: (color: NotionColorId) => void;
  onPickBg: (bg: NotionColorId) => void;
}> = ({ activeTextColor, activeBgColor, onPickText, onPickBg }) => (
  <div className="space-y-2.5 select-none">
    <div>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
        Metin Rengi
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {NOTION_COLORS.map((c) => {
          const active = activeTextColor === c.id;
          return (
            <button
              key={`fg:${c.id}`}
              type="button"
              onClick={() => onPickText(c.id)}
              title={c.labelTr}
              className={`h-7 rounded-md border flex items-center justify-center font-semibold text-xs transition cursor-pointer ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]'
                  : 'border-[var(--vsc-border-strong)]/70 bg-[var(--vsc-editor-bg)]/60 hover:bg-[var(--vsc-hover)]'
              }`}
              style={{ color: c.textVar }}
            >
              A
            </button>
          );
        })}
      </div>
    </div>

    <div>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
        Arka Plan Rengi
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {NOTION_COLORS.map((c) => {
          const active = activeBgColor === c.id;
          return (
            <button
              key={`bg:${c.id}`}
              type="button"
              onClick={() => onPickBg(c.id)}
              title={c.labelTr}
              className={`h-7 rounded-md border flex items-center justify-center transition cursor-pointer ${
                active
                  ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                  : 'border-[var(--vsc-border-strong)]/70 hover:scale-105'
              }`}
              style={{
                backgroundColor:
                  c.id === 'default' ? 'var(--vsc-editor-bg)' : c.bgVar,
              }}
            >
              {c.id === 'default' && (
                <span className="text-[10px] text-[var(--text-muted)]">∅</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  </div>
);

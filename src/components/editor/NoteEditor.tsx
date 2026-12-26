import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEditor, EditorContent } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import {
  PROTECTED_ATOMIC_BLOCKS,
  createFocusBodyStartTransaction,
  createRepairLegacyBlocksTransaction,
  deleteTopLevelBlocks,
  handleBackspaceAfterProtectedBlock,
  handleBackspaceAtEmptyFirstLine,
  moveTopLevelBlocks,
} from './blockOps';
import StarterKit from '@tiptap/starter-kit';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCursor from '@tiptap/extension-collaboration-cursor';
import Placeholder from '@tiptap/extension-placeholder';
import Highlight from '@tiptap/extension-highlight';
import type { NoteDocument, NoteFrontmatter, NoteSummary } from '@shared/types';
import { parseFrontmatter, serializeFrontmatter } from '@shared/frontmatter';
import { isPrivateVaultPath } from '@shared/teamspace';
import {
  classifyHrefKind,
  findMatchingHeadingElement,
  normalizeLinkInputHref,
} from '@shared/linkKind';
import { KalemLink } from './extensions/KalemLink';
import { LinkTypeIcon } from '@/components/common/LinkTypeIcon';
import { GoogleDrivePickerModal } from '@/components/common/GoogleDrivePickerModal';
import {
  containsMarkdownTable,
  convertPastedKalemMarkdownToHtml,
  convertPastedMarkdownToHtml,
  flattenListsToBlocksHtml,
  markdownToKalemHtml,
  parseMarkdownTableHeaderPair,
  tiptapDocToMarkdown,
} from '@/lib/markdown';
import {
  BulletItemNode,
  KalemListCommandsExtension,
  OrderedItemNode,
  TodoItemNode,
} from './extensions/KalemListBlocks';
import { AutoPairsExtension } from './extensions/AutoPairsExtension';
import {
  applyTurnIntoDigit,
  matchTurnIntoDigitEvent,
  KalemShortcutsExtension,
  UnderlineMark,
} from './extensions/KalemShortcuts';
import {
  KalemTable,
  KalemTableCell,
  KalemTableHeader,
  KalemTableRow,
  appendTableColumnAtEnd,
  appendTableRowAtEnd,
  getActiveColumnAlignment,
  isTableHeaderRowActive,
  setActiveColumnAlignment,
  type TableColumnAlign,
} from './extensions/TableExtensions';
import { WikilinkNode } from './extensions/WikilinkNode';
import { CalloutNode } from './extensions/CalloutNode';
import { ToggleNode } from './extensions/ToggleNode';
import { MentionNode } from './extensions/MentionNode';
import { InlineBaseNode } from './extensions/InlineBaseNode';
import { ImageBlockNode } from './extensions/ImageBlockNode';
import { MediaBlockNode } from './extensions/MediaBlockNode';
import { FileAttachmentNode } from './extensions/FileAttachmentNode';
import { BookmarkNode } from './extensions/BookmarkNode';
import { EmbedBlockNode } from './extensions/EmbedBlockNode';
import {
  classifyMediaKind,
  isPdfSource,
  isSingleHttpUrl,
  resolveEmbedUrl,
} from '@/lib/embeds';
import { isVaultImportPreferredDrop } from '@/lib/externalDrop';
import { ColumnsNode, ColumnNode } from './extensions/ColumnsNode';
import { CodeBlockNode } from './extensions/CodeBlockNode';
import { InlineTagExtension } from './extensions/InlineTagExtension';
import {
  BlockColorExtension,
  KALEM_COLORS,
  TextBgMark,
  TextColorMark,
  type KalemColorId,
} from './extensions/ColorSystem';
import { SlashMenu, filterSlashCommands, type SlashCommandItem } from './SlashMenu';
import {
  WikilinkPopup,
  TREE_DRAG_MIME,
  getWikilinkChoices,
  resolveTreeItemDropWikilinkAttrs,
  resolveWikilinkInsertAttrs,
  type DroppedTreeItemPayload,
  type WikilinkChoice,
} from './WikilinkPopup';
import {
  MentionPopup,
  getMentionChoices,
  type MentionChoice,
} from './MentionPopup';
import { TagPopup, getTagChoices, type TagChoice } from './TagPopup';
import { CoverPickerPopover } from './CoverPickerPopover';
import {
  findMetCoverByUrl,
  getFallbackCoverUrl,
  resolveHdCoverUrl,
} from './metMuseumCovers';
import { PropertiesBar } from './PropertiesBar';
import { AppIcon, getNoteFallbackIcon } from '@/components/common/AppIcon';
import { IconPickerPopover } from '@/components/common/IconPickerPopover';
import { InlineLinkedText } from '@/components/common/InlineLinkedText';
import {
  InlineLinkAutocompleteMenu,
  useInlineLinkAutocomplete,
} from '@/components/common/InlineLinkAutocomplete';
import { InkLayer } from '@/components/common/InkLayer';
import { hasInlineLinks } from '@shared/frontmatter';
import { useI18n } from '@/lib/i18n';
import { formatEditedAgo, formatEditedTooltip } from '@/lib/timeFormat';
import { getVaultClient, openExternalHref } from '@/lib/vaultClient';
import {
  resolveCollaboratorHex,
  TeamspaceYjsProvider,
} from '@/lib/yjsCollabProvider';
import { useWorkspace } from '@/context/WorkspaceContext';
import { extractClipboardFiles, uploadImageFileToAsset } from '@/lib/clipboardImage';
import { useDismissable } from '@/hooks/useDismissable';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Ban,
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  Bold,
  Bookmark,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronRightSquare,
  Code,
  Columns3,
  Copy,
  ExternalLink,
  FilePlus2,
  Flame,
  Globe,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  MoreHorizontal,
  MoveVertical,
  Palette,
  PanelTop,
  Plus,
  RefreshCw,
  Quote,
  Rows3,
  Search,
  Smile,
  Star,
  Strikethrough,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
  Type,
  Underline,
  Unlink,
  X,
} from 'lucide-react';

interface NoteEditorProps {
  note: NoteDocument;
  allNotes: NoteSummary[];
  mode: 'rich' | 'source';
  compact?: boolean;
  hideEmptyProperties?: boolean;
  inkActive?: boolean;
  onSetInkActive?: (active: boolean) => void;
  onSave: (
    noteId: string,
    content: string,
    frontmatter: NoteFrontmatter,
    source?: 'yjs'
  ) => Promise<void>;
  onSaveRaw: (noteId: string, raw: string) => Promise<void>;
  onRename: (noteId: string, newTitle: string) => Promise<void>;
  onDelete: (noteId: string) => Promise<void>;
  onNavigateWikilink: (target: string, opts?: { peek?: boolean }) => void;
  onSelectTag?: (tag: string) => void;
}

type SelectionBubbleType = never;

interface TriggerState {
  type: 'slash' | 'wikilink' | 'mention' | 'tag';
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

interface ActiveTableOverlay {
  top: number;
  left: number;
  width: number;
  height: number;
  align: TableColumnAlign;
  hasHeaderRow: boolean;
  canMerge: boolean;
  canSplit: boolean;
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  note,
  allNotes,
  mode,
  compact = false,
  hideEmptyProperties = false,
  inkActive = false,
  onSetInkActive,
  onSave,
  onSaveRaw,
  onRename,
  onDelete,
  onNavigateWikilink,
  onSelectTag,
}) => {
  const {
    bases,
    membersBase,
    members,
    onOpenNote,
    onOpenBase,
    pickAssetFile,
    saveAsset,
    resolveAssetUrl,
    inkSettings,
    updateInkSettings,
    reportInkStrokeCount,
    onPeekNote,
    onDeleteNote,
    onCreateRecord,
    onOpenMembers,
    onOpenMemberPage,
    members: workspaceMembers = [],
    canvases = [],
    favoriteNoteIds = [],
    onToggleFavoriteNote,
    readOnly: workspaceReadOnly = false,
    teamspaceCollab = null,
  } = useWorkspace();
  const readOnly =
    workspaceReadOnly &&
    !isPrivateVaultPath(note.id) &&
    !note.id.startsWith('ext::');
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const onNavigateWikilinkRef = useRef(onNavigateWikilink);
  onNavigateWikilinkRef.current = onNavigateWikilink;

  const [titleInput, setTitleInput] = useState(note.title);
  const [titleFocused, setTitleFocused] = useState(false);
  const [frontmatter, setFrontmatter] = useState<NoteFrontmatter>(note.frontmatter);
  const [rawText, setRawText] = useState(note.raw);
  const [lastEditedAt, setLastEditedAt] = useState<number>(note.updatedAt);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showDrivePicker, setShowDrivePicker] = useState(false);
  const [showCoverPicker, setShowCoverPicker] = useState(false);
  const [repositioningCover, setRepositioningCover] = useState(false);
  const [coverPosDraft, setCoverPosDraft] = useState<number>(50);
  const [coverHeightDraft, setCoverHeightDraft] = useState<number | null>(null);
  const [showPageMenu, setShowPageMenu] = useState(false);
  const [forcePropertyMenu, setForcePropertyMenu] = useState(false);
  const titleInputRef = useRef<HTMLTextAreaElement | null>(null);
  const pageMenuRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const blockMenuRef = useRef<HTMLDivElement | null>(null);

  // Kalem page style preferences (persisted)
  const [fullWidth, setFullWidth] = useState(() => localStorage.getItem('terracota_full_width') === 'true');
  const [smallText, setSmallText] = useState(() => localStorage.getItem('terracota_small_text') === 'true');
  const [hideProperties, setHideProperties] = useState(
    () => localStorage.getItem('terracota_hide_properties') === 'true'
  );

  useEffect(() => {
    localStorage.setItem('terracota_full_width', String(fullWidth));
  }, [fullWidth]);

  useEffect(() => {
    localStorage.setItem('terracota_small_text', String(smallText));
  }, [smallText]);

  useEffect(() => {
    localStorage.setItem('terracota_hide_properties', String(hideProperties));
  }, [hideProperties]);

  // Slash & Wikilink popups
  const [trigger, setTrigger] = useState<TriggerState | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Kalem Left-Gutter Block Handle (+ and ⋮⋮) + Drag-and-Drop Reorder + Marquee Multi-Block Selection
  const [hoveredBlock, setHoveredBlock] = useState<HoveredBlock | null>(null);
  const [blockMenuOpen, setBlockMenuOpen] = useState(false);
  const [turnIntoOpen, setTurnIntoOpen] = useState(false);
  const [blockColorOpen, setBlockColorOpen] = useState(false);
  const [dragState, setDragState] = useState<DragBlockState | null>(null);
  const [selectedBlockIndices, setSelectedBlockIndices] = useState<number[]>([]);
  const [selectedBlockOverlays, setSelectedBlockOverlays] = useState<
    {
      index: number;
      top: number;
      left: number;
      width: number;
      height: number;
      isCard?: boolean;
    }[]
  >([]);
  const [marqueeRect, setMarqueeRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [multiColorOpen, setMultiColorOpen] = useState(false);
  const [multiTurnIntoOpen, setMultiTurnIntoOpen] = useState(false);
  const [selectedInlineRecords, setSelectedInlineRecords] = useState<
    { id: string; isMember: boolean }[]
  >([]);
  const [copiedInlineLinks, setCopiedInlineLinks] = useState(false);
  const selectedBlockIndicesRef = useRef<number[]>([]);
  selectedBlockIndicesRef.current = selectedBlockIndices;
  const selectedInlineRecordsRef = useRef<{ id: string; isMember: boolean }[]>([]);
  selectedInlineRecordsRef.current = selectedInlineRecords;
  const isMarqueeDraggingRef = useRef(false);
  const editorContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const sourceContainerRef = useRef<HTMLDivElement | null>(null);
  const sourceTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const editorRootRef = useRef<HTMLDivElement | null>(null);
  const suppressNextHandleClickRef = useRef(false);

  // Kalem-style Find & Replace in Page (Cmd/Ctrl + F, Cmd/Ctrl + H)
  const [findOpen, setFindOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findMatchCount, setFindMatchCount] = useState(0);
  const [findActiveIndex, setFindActiveIndex] = useState(0);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const findRangesRef = useRef<Range[]>([]);
  const findSourceOffsetsRef = useRef<{ start: number; end: number }[]>([]);

  const scrollToHeadingInEditor = useCallback(
    (headingText: string, headingIndex = -1): boolean => {
      if (mode === 'rich') {
        const proseEl = editorContainerRef.current?.querySelector('.ProseMirror');
        if (!proseEl) return false;
        const headingEls = Array.from(
          proseEl.querySelectorAll('h1, h2, h3, h4, h5, h6')
        ) as HTMLElement[];
        if (headingEls.length === 0) return false;

        const targetEl =
          (headingIndex >= 0 ? headingEls[headingIndex] : undefined) ||
          findMatchingHeadingElement(proseEl, headingText);
        if (!targetEl) return false;

        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const prevBg = targetEl.style.backgroundColor;
        const prevTransition = targetEl.style.transition;
        targetEl.style.transition = 'background-color 220ms ease';
        targetEl.style.backgroundColor = 'var(--accent-soft)';
        window.setTimeout(() => {
          targetEl.style.backgroundColor = prevBg;
          window.setTimeout(() => {
            targetEl.style.transition = prevTransition;
          }, 260);
        }, 900);
        return true;
      }

      const textarea = sourceContainerRef.current?.querySelector('textarea');
      if (!textarea) return false;
      const lines = textarea.value.split(/\r?\n/);
      let matchCount = 0;
      let charOffset = 0;
      const needle = headingText.replace(/^#+/, '').trim().toLowerCase();
      for (const line of lines) {
        const headingMatch = line.match(/^#{1,6}\s+(.*)$/);
        if (headingMatch) {
          const textMatches =
            headingIndex >= 0
              ? matchCount === headingIndex
              : headingMatch[1].trim().toLowerCase() === needle;
          if (textMatches) {
            textarea.focus();
            textarea.setSelectionRange(charOffset, charOffset + line.length);
            return true;
          }
          matchCount += 1;
        }
        charOffset += line.length + 1;
      }
      return false;
    },
    [mode]
  );

  // Smooth scroll to heading when triggered from Right Inspector Outline or in-page TOC/anchor links
  useEffect(() => {
    const onScrollToHeading = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        noteId: string;
        headingIndex: number;
        headingText: string;
      }>).detail;
      if (!detail || detail.noteId !== note.id) return;
      if (detail.headingIndex === -1) {
        scrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      scrollToHeadingInEditor(detail.headingText, detail.headingIndex);
    };

    window.addEventListener('kalem:scroll-to-heading', onScrollToHeading);
    return () =>
      window.removeEventListener('kalem:scroll-to-heading', onScrollToHeading);
  }, [note.id, scrollToHeadingInEditor]);

  const clearBlockSelection = useCallback(() => {
    setSelectedBlockIndices([]);
    setSelectedInlineRecords([]);
    setMultiColorOpen(false);
    setMultiTurnIntoOpen(false);
    setCopiedInlineLinks(false);
    const proseEl = editorContainerRef.current?.querySelector('.ProseMirror');
    if (proseEl) {
      proseEl
        .querySelectorAll('[data-inline-record-selected="true"]')
        .forEach((el) => el.removeAttribute('data-inline-record-selected'));
    }
  }, []);

  // Kalem Floating Selection Bubble Toolbar
  const [bubble, setBubble] = useState<SelectionBubble | null>(null);
  const [activeTable, setActiveTable] = useState<ActiveTableOverlay | null>(null);
  const [bubbleColorOpen, setBubbleColorOpen] = useState(false);
  const [linkInputOpen, setLinkInputOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const linkInputOpenRef = useRef(false);
  const linkRangeRef = useRef<{ from: number; to: number } | null>(null);
  const lastColorRef = useRef<{ kind: 'text' | 'bg'; color: KalemColorId } | null>(null);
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
    if (selectedBlockIndicesRef.current.length <= 1) {
      clearBlockSelection();
    }
  }, [clearBlockSelection]);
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

  const [pastedUrlMenu, setPastedUrlMenu] = useState<{
    url: string;
    from: number;
    to: number;
    top: number;
    left: number;
    providerLabel: string;
    recognizedEmbed: boolean;
    embedKind: 'iframe' | 'video' | 'audio' | 'pdf' | 'image';
  } | null>(null);
  const pastedUrlMenuRef = useRef<HTMLDivElement | null>(null);
  const suppressPastedUrlDismissRef = useRef(false);
  const closePastedUrlMenu = useCallback(() => setPastedUrlMenu(null), []);
  useDismissable(Boolean(pastedUrlMenu), closePastedUrlMenu, pastedUrlMenuRef);

  useEffect(() => {
    if (!pastedUrlMenu) return;
    const timer = window.setTimeout(() => setPastedUrlMenu(null), 8000);
    return () => window.clearTimeout(timer);
  }, [pastedUrlMenu]);

  const noteIdRef = useRef(note.id);
  const noteContentRef = useRef(note.content);
  const frontmatterRef = useRef(frontmatter);
  const saveTimerRef = useRef<number | null>(null);
  const pendingSaveRef = useRef<(() => Promise<void>) | null>(null);
  const lastLocalSaveAtRef = useRef<number>(0);
  const triggerRef = useRef<TriggerState | null>(null);
  const selectedIndexRef = useRef(0);
  const allEmbeddableBases = useMemo(
    () => (membersBase ? [...bases, membersBase] : bases),
    [bases, membersBase]
  );

  const allNotesRef = useRef(allNotes);
  const basesRef = useRef(allEmbeddableBases);
  const membersRef = useRef(members);
  const canvasesRef = useRef(canvases);
  const onOpenMemberPageRef = useRef(onOpenMemberPage);
  const suppressEditorChangeRef = useRef(false);
  const isRemoteYjsUpdateRef = useRef(false);
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);
  const prevModeRef = useRef(mode);

  noteContentRef.current = note.content;
  frontmatterRef.current = frontmatter;
  triggerRef.current = trigger;
  selectedIndexRef.current = selectedIndex;
  allNotesRef.current = allNotes;
  basesRef.current = allEmbeddableBases;
  membersRef.current = members;
  canvasesRef.current = canvases;
  onOpenMemberPageRef.current = onOpenMemberPage;

  // Live Yjs CRDT collaboration session for Teamspace notes (Personal vaults and local Private/ notes stay 100% local)
  const collabKey =
    teamspaceCollab && !note.id.startsWith('ext:') && !isPrivateVaultPath(note.id)
      ? `${teamspaceCollab.spaceId}:${note.id}`
      : null;
  const [collabBundle, setCollabBundle] = useState<{
    key: string;
    provider: TeamspaceYjsProvider;
  } | null>(null);
  const activeCollabProvider =
    collabKey && collabBundle?.key === collabKey ? collabBundle.provider : null;
  const activeCollabProviderRef = useRef<TeamspaceYjsProvider | null>(null);
  activeCollabProviderRef.current = activeCollabProvider;
  const editorBoundProviderRef = useRef<TeamspaceYjsProvider | null>(null);

  useEffect(() => {
    if (!collabKey || !teamspaceCollab) {
      setCollabBundle(null);
      return;
    }
    const client = getVaultClient();
    if (!client.sendTeamspaceYjs || !client.onTeamspaceYjsEvent) {
      setCollabBundle(null);
      return;
    }
    const provider = new TeamspaceYjsProvider({
      client,
      notePath: note.id,
      user: {
        userId: teamspaceCollab.userId,
        name: teamspaceCollab.displayName,
        color: teamspaceCollab.color,
      },
      readOnly,
      onSeedNeeded: () => {
        const ed = editorRef.current;
        if (!ed || ed.isDestroyed || editorBoundProviderRef.current !== provider) {
          return;
        }
        provider.runSeedTransaction(() => {
          suppressEditorChangeRef.current = true;
          ed.commands.setContent(markdownToKalemHtml(noteContentRef.current), false);
          suppressEditorChangeRef.current = false;
        });
      },
      onRemoteUpdate: (kind) => {
        if (kind === 'update') {
          setLastEditedAt(Date.now());
        }
        isRemoteYjsUpdateRef.current = true;
        window.setTimeout(() => {
          isRemoteYjsUpdateRef.current = false;
        }, 0);
        // Self-heal legacy `kalem-bookmark` / `kalem-base` / `kalem-embed` codeBlocks or raw embed links synced via Yjs
        window.setTimeout(() => {
          const ed = editorRef.current;
          if (!ed || ed.isDestroyed || editorBoundProviderRef.current !== provider) {
            return;
          }
          const repairTr = createRepairLegacyBlocksTransaction(ed.state);
          if (repairTr) {
            ed.view.dispatch(repairTr);
          }
        }, 30);
      },
    });
    setCollabBundle({ key: collabKey, provider });
    return () => {
      provider.destroy();
      setCollabBundle((prev) => (prev?.provider === provider ? null : prev));
    };
  }, [
    collabKey,
    note.id,
    teamspaceCollab?.spaceId,
    teamspaceCollab?.userId,
    teamspaceCollab?.displayName,
    teamspaceCollab?.color,
    readOnly,
  ]);

  const cancelPendingSave = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingSaveRef.current = null;
  }, []);

  const flushPendingSave = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    pendingSaveRef.current = null;
    if (pending) {
      await pending();
    }
  }, []);

  const scheduleRichSave = useCallback(
    (nextContent: string | (() => string), nextFm: NoteFrontmatter, source?: 'yjs') => {
      if (readOnly) return;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const targetId = noteIdRef.current;
      const run = async () => {
        pendingSaveRef.current = null;
        const resolvedContent =
          typeof nextContent === 'function' ? nextContent() : nextContent;
        setRawText(serializeFrontmatter(nextFm, resolvedContent));
        const now = Date.now();
        lastLocalSaveAtRef.current = now;
        setLastEditedAt(now);
        await onSave(targetId, resolvedContent, nextFm, source);
      };
      pendingSaveRef.current = run;
      // In Yjs mode, deltas stream every 100ms over WS; persist canonical .md snapshot gently (1100ms)
      saveTimerRef.current = window.setTimeout(() => {
        void run();
      }, source === 'yjs' ? 1100 : 360);
    },
    [onSave, readOnly]
  );

  const scheduleRawSave = useCallback(
    (nextRaw: string) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const targetId = noteIdRef.current;
      const run = async () => {
        pendingSaveRef.current = null;
        lastLocalSaveAtRef.current = Date.now();
        await onSaveRaw(targetId, nextRaw);
      };
      pendingSaveRef.current = run;
      saveTimerRef.current = window.setTimeout(() => {
        void run();
      }, 400);
    },
    [onSaveRaw]
  );

  // Flush any pending debounced save when unmounting (e.g. closing tab / Side Peek)
  useEffect(() => {
    return () => {
      void flushPendingSave();
    };
  }, [flushPendingSave]);

  const applySlashCommand = useCallback(
    async (ed: ReturnType<typeof useEditor>, item: SlashCommandItem) => {
      const active = triggerRef.current;
      if (!ed || !active) return;
      ed.chain().focus().deleteRange({ from: active.rangeFrom, to: active.rangeTo }).run();
      setTrigger(null);
      setSelectedIndex(0);

      if (item.id === 'file') {
        const picked = await pickAssetFile({ kind: 'any' });
        if (picked) {
          ed
            .chain()
            .focus()
            .insertFileAttachment({
              src: picked.relativePath,
              name: picked.fileName,
              display: isPdfSource(picked.relativePath || picked.fileName)
                ? 'embed'
                : '',
            })
            .run();
        }
        return;
      }
      if (item.id === 'folder') {
        const pickedFolder = await getVaultClient().pickFolderPath?.();
        if (pickedFolder) {
          const cleanPath = pickedFolder.replace(/\\/g, '/');
          const folderUrl = cleanPath.startsWith('/')
            ? `file://${encodeURI(cleanPath)}`
            : `file:///${encodeURI(cleanPath)}`;
          const folderName =
            cleanPath.split('/').filter(Boolean).pop() || cleanPath;
          ed.chain()
            .focus()
            .insertBookmarkBlock({
              url: folderUrl,
              title: `📁 ${folderName}`,
              description: pickedFolder,
              siteName:
                localeRef.current === 'en' ? 'Local Folder' : 'Yerel Klasör',
            })
            .run();
        }
        return;
      }
      if (item.id === 'gdrive') {
        setShowDrivePicker(true);
        return;
      }
      if (item.id === 'page') {
        const defaultTitle = localeRef.current === 'en' ? 'New Page' : 'Yeni Sayfa';
        const created = onCreateRecord
          ? await onCreateRecord(note.folder || '', defaultTitle, {}, { openPeek: false })
          : undefined;
        if (created) {
          ed.chain()
            .focus()
            .insertWikilink({ target: created.name, label: created.title })
            .run();
          onOpenNote?.(created.id);
        } else {
          ed.chain().focus().insertContent('[[').run();
        }
        return;
      }
      item.run(ed, localeRef.current);
    },
    [pickAssetFile, onCreateRecord, note.folder, onOpenNote]
  );

  const titleAutocomplete = useInlineLinkAutocomplete({
    value: titleInput,
    onChange: (nextVal) => setTitleInput(nextVal.replace(/\r?\n/g, ' ')),
    inputRef: titleInputRef,
    disabled: readOnly,
  });

  const embedBaseInlineAtRange = useCallback(
    (
      ed: NonNullable<ReturnType<typeof useEditor>>,
      baseId: string,
      from: number,
      to: number
    ) => {
      const matchedBase = basesRef.current.find((b) => b.id === baseId);
      const firstView = matchedBase
        ? matchedBase.views.find((v) => v.id === matchedBase.activeViewId) ||
          matchedBase.views[0]
        : undefined;
      const initialView = firstView
        ? {
            ...firstView,
            id: `lv-${Date.now()}`,
            filters: firstView.filters.map((f) => ({ ...f })),
            sorts: firstView.sorts.map((s) => ({ ...s })),
            hiddenProperties: [...firstView.hiddenProperties],
            calculations: { ...(firstView.calculations || {}) },
          }
        : {
            id: `lv-${Date.now()}`,
            name: localeRef.current === 'en' ? 'Table' : 'Tablo',
            type: 'table' as const,
            filters: [],
            sorts: [],
            hiddenProperties: [],
            calculations: {},
          };
      ed.chain()
        .focus()
        .deleteRange({ from, to })
        .insertInlineBase({
          source: matchedBase ? matchedBase.id : baseId,
          viewId: initialView.id,
          viewsJson: JSON.stringify([initialView]),
        })
        .run();
    },
    []
  );

  const applyMentionChoice = useCallback(
    (
      ed: ReturnType<typeof useEditor>,
      choice: MentionChoice,
      options?: { embedInline?: boolean }
    ) => {
      const active = triggerRef.current;
      if (!ed || !active) return;
      if (choice.kind === 'base' && options?.embedInline) {
        embedBaseInlineAtRange(ed, choice.id, active.rangeFrom, active.rangeTo);
      } else if (choice.kind === 'base' || choice.kind === 'page') {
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
    [embedBaseInlineAtRange]
  );

  const applyWikilinkChoice = useCallback(
    (
      ed: ReturnType<typeof useEditor>,
      choice: WikilinkChoice,
      options?: { embedInline?: boolean }
    ) => {
      const active = triggerRef.current;
      if (!ed || !active) return;
      // Consume trailing auto-closed `]]` or `]` inserted by AutoPairsExtension
      let deleteTo = active.rangeTo;
      const docSize = ed.state.doc.content.size;
      const afterTwo = ed.state.doc.textBetween(
        active.rangeTo,
        Math.min(active.rangeTo + 2, docSize),
        '',
        ''
      );
      if (afterTwo === ']]') {
        deleteTo = active.rangeTo + 2;
      } else if (afterTwo.startsWith(']')) {
        deleteTo = active.rangeTo + 1;
      }
      // Support Markdown-style `![[Base]]` embed syntax directly!
      const charBefore =
        active.rangeFrom > 0
          ? ed.state.doc.textBetween(active.rangeFrom - 1, active.rangeFrom, '', '')
          : '';
      const isBangEmbed = charBefore === '!';
      const deleteFrom = isBangEmbed ? active.rangeFrom - 1 : active.rangeFrom;

      if (choice.isBase && (options?.embedInline || isBangEmbed)) {
        embedBaseInlineAtRange(ed, choice.target, deleteFrom, deleteTo);
      } else if (choice.isNew) {
        const attrs = resolveWikilinkInsertAttrs(choice);
        ed.chain()
          .focus()
          .deleteRange({ from: isBangEmbed ? deleteFrom : active.rangeFrom, to: deleteTo })
          .insertWikilink(attrs)
          .run();
        if (onCreateRecord && choice.target.trim()) {
          void onCreateRecord(note.folder || '', choice.target.trim(), {}, { openPeek: false }).then(
            (created) => {
              if (created && options?.embedInline) {
                onOpenNote?.(created.id);
              }
            }
          );
        }
      } else {
        ed.chain()
          .focus()
          .deleteRange({ from: isBangEmbed ? deleteFrom : active.rangeFrom, to: deleteTo })
          .insertWikilink(resolveWikilinkInsertAttrs(choice))
          .run();
        if (options?.embedInline && !choice.isBase && !choice.isHeading && choice.target.trim()) {
          onNavigateWikilink(choice.target);
        }
      }
      setTrigger(null);
      setSelectedIndex(0);
    },
    [embedBaseInlineAtRange, onCreateRecord, note.folder, onOpenNote, onNavigateWikilink]
  );

  const applySlashCommandRef = useRef(applySlashCommand);
  applySlashCommandRef.current = applySlashCommand;
  const applyMentionChoiceRef = useRef(applyMentionChoice);
  applyMentionChoiceRef.current = applyMentionChoice;
  const applyWikilinkChoiceRef = useRef(applyWikilinkChoice);
  applyWikilinkChoiceRef.current = applyWikilinkChoice;

  const applyTagChoice = useCallback(
    (ed: ReturnType<typeof useEditor>, choice: TagChoice) => {
      const active = triggerRef.current;
      if (!ed || !active) return;
      ed.chain()
        .focus()
        .deleteRange({ from: active.rangeFrom, to: active.rangeTo })
        .insertContent(`#${choice.tag} `)
        .run();
      setTrigger(null);
      setSelectedIndex(0);
    },
    []
  );

  const syncActiveTableOverlay = useCallback((ed: ReturnType<typeof useEditor>) => {
    if (!ed || !ed.isActive('table') || !editorContainerRef.current) {
      setActiveTable(null);
      return;
    }
    try {
      const domNode = ed.view.domAtPos(ed.state.selection.from).node;
      const domEl = domNode instanceof HTMLElement ? domNode : domNode.parentElement;
      const wrapper = (domEl?.closest('.tableWrapper') ||
        domEl?.closest('table:not(.terracota-base-table)')) as HTMLElement | null;
      if (!wrapper || wrapper.classList.contains('terracota-base-table')) {
        setActiveTable(null);
        return;
      }
      const containerRect = editorContainerRef.current.getBoundingClientRect();
      const rect = wrapper.getBoundingClientRect();
      setActiveTable({
        top: rect.top - containerRect.top,
        left: rect.left - containerRect.left,
        width: rect.width,
        height: rect.height,
        align: getActiveColumnAlignment(ed),
        hasHeaderRow: isTableHeaderRowActive(ed),
        canMerge: ed.can().mergeCells(),
        canSplit: ed.can().splitCell(),
      });
    } catch {
      setActiveTable(null);
    }
  }, []);

  const openLinkPopoverForSelection = useCallback((): boolean => {
    const ed = editorRef.current;
    if (!ed || ed.isDestroyed || readOnly) return false;
    const { from, to } = ed.state.selection;
    if (from === to && !ed.isActive('link')) return false;
    linkRangeRef.current = { from, to };
    const existingHref = (ed.getAttributes('link')?.href as string | undefined) || '';
    setLinkUrlInput(existingHref);
    setBubbleColorOpen(false);
    try {
      const fromCoords = ed.view.coordsAtPos(from);
      const toCoords = ed.view.coordsAtPos(to);
      const midX = (fromCoords.left + toCoords.right) / 2;
      setBubble({
        top: Math.max(48, fromCoords.top - 46),
        left: Math.min(Math.max(180, midX), window.innerWidth - 180),
      });
    } catch {
      setBubble({ top: 96, left: Math.round(window.innerWidth / 2) });
    }
    setLinkInputOpen(true);
    return true;
  }, [readOnly]);

  const openBlockMenuForIndex = useCallback(
    (idx: number, preserveSelection = false): boolean => {
      const ed = editorRef.current;
      const container = editorContainerRef.current;
      if (!ed || ed.isDestroyed || !container || readOnly) return false;
      const { doc } = ed.state;
      if (idx < 0 || idx >= doc.childCount) return false;
      const proseEl = container.querySelector('.ProseMirror');
      const childEl = proseEl?.children[idx] as HTMLElement | undefined;
      if (!childEl) return false;
      let blockPos = 0;
      for (let i = 0; i < idx; i++) blockPos += doc.child(i).nodeSize;
      const node = doc.child(idx);
      const containerRect = container.getBoundingClientRect();
      const targetRect = childEl.getBoundingClientRect();
      const scrollerRect = scrollerRef.current?.getBoundingClientRect();
      const minLeft = scrollerRect ? scrollerRect.left - containerRect.left + 6 : -46;
      const rawLeft = targetRect.left - containerRect.left - 46;
      setHoveredBlock({
        top: targetRect.top - containerRect.top + 3,
        left: Math.max(minLeft, rawLeft),
        pos: blockPos,
        nodeSize: node.nodeSize,
        index: idx,
      });
      if (!preserveSelection) {
        setSelectedBlockIndices([idx]);
      }
      setBlockMenuOpen(true);
      setTurnIntoOpen(false);
      setBlockColorOpen(false);
      return true;
    },
    [readOnly]
  );

  const openBlockMenuForCursor = useCallback((): boolean => {
    const ed = editorRef.current;
    if (!ed || ed.isDestroyed || readOnly) return false;
    const { selection } = ed.state;
    if (selection.$from.depth < 1) return false;
    return openBlockMenuForIndex(selection.$from.index(0), false);
  }, [readOnly, openBlockMenuForIndex]);

  const applyLastUsedColor = useCallback((): boolean => {
    const ed = editorRef.current;
    const last = lastColorRef.current;
    if (!ed || ed.isDestroyed || readOnly || !last) return false;
    const { selection, doc } = ed.state;
    if (!selection.empty) {
      if (last.kind === 'text') {
        return ed.chain().focus().setTextColor(last.color).run();
      }
      return ed.chain().focus().setTextBg(last.color).run();
    }
    if (selection.$from.depth >= 1) {
      const idx = selection.$from.index(0);
      if (idx >= 0 && idx < doc.childCount) {
        let blockPos = 0;
        for (let i = 0; i < idx; i++) blockPos += doc.child(i).nodeSize;
        if (last.kind === 'text') {
          return ed.chain().focus().setBlockColorAtPos(blockPos, last.color).run();
        }
        return ed.chain().focus().setBlockBgAtPos(blockPos, last.color).run();
      }
    }
    return false;
  }, [readOnly]);

  const openLinkPopoverRef = useRef(openLinkPopoverForSelection);
  openLinkPopoverRef.current = openLinkPopoverForSelection;
  const openBlockMenuRef = useRef(openBlockMenuForCursor);
  openBlockMenuRef.current = openBlockMenuForCursor;
  const applyLastColorRef = useRef(applyLastUsedColor);
  applyLastColorRef.current = applyLastUsedColor;

  const editor = useEditor(
    {
      editable: !readOnly,
      extensions: [
        StarterKit.configure({
          heading: { levels: [1, 2, 3] },
          codeBlock: false,
          bulletList: false,
          orderedList: false,
          listItem: false,
          ...(activeCollabProvider ? { history: false } : {}),
        }),
        ...(activeCollabProvider
          ? [
              Collaboration.configure({
                document: activeCollabProvider.doc,
              }),
              CollaborationCursor.configure({
                provider: activeCollabProvider,
                user: {
                  name: teamspaceCollab?.displayName || 'Member',
                  color: resolveCollaboratorHex(teamspaceCollab?.color),
                },
              }),
            ]
          : []),
        CodeBlockNode,
        BulletItemNode,
        OrderedItemNode,
        TodoItemNode,
        KalemListCommandsExtension,
        UnderlineMark,
        AutoPairsExtension,
        KalemShortcutsExtension.configure({
          onOpenLinkPopover: () => openLinkPopoverRef.current(),
          onOpenBlockMenu: () => openBlockMenuRef.current(),
          onApplyLastColor: () => applyLastColorRef.current(),
          isPopupOpen: () => Boolean(triggerRef.current),
          onSelectCurrentBlock: (blockIndex) => {
            if (selectedBlockIndicesRef.current.length > 0) return false;
            setSelectedBlockIndices([blockIndex]);
            editorRef.current?.commands.blur();
            return true;
          },
        }),
      Placeholder.configure({
        placeholder: ({ node, pos, editor: ed }) => {
          const en = localeRef.current === 'en';
          if (node.type.name === 'heading') {
            const lvl = Number(node.attrs?.level) || 1;
            return en ? `Heading ${lvl}` : `Başlık ${lvl}`;
          }
          if (node.type.name === 'bulletItem' || node.type.name === 'orderedItem') {
            return en ? 'List' : 'Liste';
          }
          if (node.type.name === 'todoItem') {
            return en ? 'To-do' : 'Yapılacak';
          }
          if (node.type.name !== 'paragraph') return '';
          try {
            const $pos = ed.state.doc.resolve(pos);
            for (let d = $pos.depth; d >= 1; d -= 1) {
              const ancestorName = $pos.node(d).type.name;
              if (ancestorName === 'tableCell' || ancestorName === 'tableHeader') {
                return '';
              }
              if (ancestorName === 'callout' || ancestorName === 'toggle') {
                return en ? 'Write something...' : 'Bir şeyler yaz...';
              }
            }
          } catch {
            // fallback to default placeholder
          }
          return en
            ? "Type '/' for commands or '[[' to link a note..."
            : "Komutlar için '/' veya not bağlamak için '[[' yaz...";
        },
        includeChildren: true,
      }),
      KalemTable,
      KalemTableRow,
      KalemTableHeader,
      KalemTableCell,
      KalemLink.configure({ openOnClick: false, autolink: true }),
      Highlight,
      TextColorMark,
      TextBgMark,
      BlockColorExtension,
      InlineTagExtension,
      WikilinkNode.configure({
        onNavigate: (t: string, opts?: { peek?: boolean }) =>
          onNavigateWikilinkRef.current(t, opts),
      }),
      CalloutNode,
      ToggleNode,
      MentionNode,
      InlineBaseNode,
      ImageBlockNode,
      MediaBlockNode,
      FileAttachmentNode,
      BookmarkNode,
      EmbedBlockNode,
      ColumnsNode,
      ColumnNode,
    ],
    content: activeCollabProvider ? undefined : markdownToKalemHtml(note.content),
    editorProps: {
      transformPastedHTML: (html) => flattenListsToBlocksHtml(html),
      handleKeyDown: (view, event) => {
        const active = triggerRef.current;
        if (!active) {
          const { selection, doc, schema } = view.state;
          // Cmd/Ctrl+Enter inside a Markdown table exits the table cleanly to a new paragraph below
          if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
            const $from = selection.$from;
            for (let d = $from.depth; d >= 1; d -= 1) {
              if ($from.node(d).type.name === 'table') {
                event.preventDefault();
                const afterTable = $from.after(d);
                const tr = view.state.tr.insert(afterTable, schema.nodes.paragraph.create());
                tr.setSelection(TextSelection.near(tr.doc.resolve(afterTable + 1)));
                view.dispatch(tr.scrollIntoView());
                return true;
              }
            }
          }
          const { $from } = selection;

          // 0a. Safety guard: if an atom-only document (e.g. sole inlineBase Gallery/Table) has an
          // AllSelection covering the entire doc and user types a character, insert a paragraph above
          // instead of replacing/deleting the Gallery!
          if (
            selection.from === 0 &&
            selection.to === doc.content.size &&
            doc.childCount === 1 &&
            doc.firstChild &&
            !doc.firstChild.isTextblock &&
            PROTECTED_ATOMIC_BLOCKS.has(doc.firstChild.type.name) &&
            event.key.length === 1 &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.altKey
          ) {
            const pType = schema.nodes.paragraph;
            if (pType) {
              event.preventDefault();
              const tr = view.state.tr.insert(0, pType.create(null, schema.text(event.key)));
              tr.setSelection(TextSelection.create(tr.doc, 1 + event.key.length));
              view.dispatch(tr.scrollIntoView());
              return true;
            }
          }

          const focusPageTitleEnd = () => {
            const titleEl = titleInputRef.current;
            if (titleEl) {
              titleEl.focus();
              const len = titleEl.value.length;
              titleEl.setSelectionRange(len, len);
              return true;
            }
            if (view.editable) {
              setTitleFocused(true);
              requestAnimationFrame(() => {
                const el = titleInputRef.current;
                if (el) {
                  el.focus();
                  const len = el.value.length;
                  el.setSelectionRange(len, len);
                }
              });
              return true;
            }
            return false;
          };

          // 0. ArrowUp at the very start of the first block -> jump focus smoothly to the Page Title (Kalem UX)
          if (
            event.key === 'ArrowUp' &&
            !event.shiftKey &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.altKey &&
            selection.empty &&
            $from.depth === 1 &&
            $from.index(0) === 0 &&
            $from.parentOffset === 0
          ) {
            if (focusPageTitleEnd()) {
              event.preventDefault();
              return true;
            }
          }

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

          // 2. Backspace at start of a block right below a Divider (`---`), Inline Base, Table, Image, or File -> NEVER corrupt or delete that block above!
          if (event.key === 'Backspace') {
            const guarded = handleBackspaceAfterProtectedBlock(view.state);
            if (guarded) {
              event.preventDefault();
              if (guarded.tr) {
                view.dispatch(guarded.tr.scrollIntoView());
              }
              return true;
            }
          }

          // 3. Forward Delete at end of a block directly above a Divider / Inline Base / Image / File -> don't silently nuke it
          if (
            event.key === 'Delete' &&
            selection.empty &&
            $from.parentOffset === $from.parent.content.size &&
            $from.depth === 1 &&
            $from.index(0) < doc.childCount - 1
          ) {
            const nextNode = doc.child($from.index(0) + 1);
            if (PROTECTED_ATOMIC_BLOCKS.has(nextNode.type.name)) {
              event.preventDefault();
              return true;
            }
          }

          // 4. Live Markdown table typing: "| A | B |" + Enter + "| --- | --- |" + Enter -> real table
          if (
            event.key === 'Enter' &&
            !event.shiftKey &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.altKey &&
            selection.empty &&
            $from.depth === 1 &&
            $from.parent.type.name === 'paragraph' &&
            $from.index(0) > 0
          ) {
            const curIdx = $from.index(0);
            const prevNode = doc.child(curIdx - 1);
            if (prevNode.type.name === 'paragraph') {
              const parsedTable = parseMarkdownTableHeaderPair(
                prevNode.textContent,
                $from.parent.textContent
              );
              const currentEditor = editorRef.current;
              if (parsedTable && currentEditor && !currentEditor.isDestroyed) {
                event.preventDefault();
                const fromPos = $from.before(1) - prevNode.nodeSize;
                const toPos = $from.after(1);
                const escapeCellHtml = (text: string) =>
                  text
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;');
                const headerRowHtml = parsedTable.headers
                  .map((cell, idx) => {
                    const align = parsedTable.alignments[idx];
                    const alignAttr = align ? ` align="${align}"` : '';
                    return `<th${alignAttr}><p>${escapeCellHtml(cell)}</p></th>`;
                  })
                  .join('');
                const bodyRowHtml = parsedTable.headers
                  .map((_, idx) => {
                    const align = parsedTable.alignments[idx];
                    const alignAttr = align ? ` align="${align}"` : '';
                    return `<td${alignAttr}><p></p></td>`;
                  })
                  .join('');
                const tableHtml = `<table><tbody><tr>${headerRowHtml}</tr><tr>${bodyRowHtml}</tr></tbody></table>`;
                currentEditor
                  .chain()
                  .focus()
                  .deleteRange({ from: fromPos, to: toPos })
                  .insertContentAt(fromPos, tableHtml)
                  .run();
                try {
                  const inserted = currentEditor.state.doc.nodeAt(fromPos);
                  if (inserted && inserted.type.name === 'table' && inserted.childCount >= 2) {
                    const row0Size = inserted.child(0).nodeSize;
                    const targetPos = Math.min(
                      fromPos + 1 + row0Size + 2,
                      currentEditor.state.doc.content.size
                    );
                    const tr = currentEditor.state.tr.setSelection(
                      TextSelection.near(currentEditor.state.doc.resolve(targetPos), 1)
                    );
                    currentEditor.view.dispatch(tr.scrollIntoView());
                  }
                } catch {
                  // ignore selection placement edge cases
                }
                return true;
              }
            }
          }

          // 5. Kalem-like keyboard transition:
          // - Backspace on an empty top-level first paragraph -> delete that empty line (when more blocks follow) and focus Title end
          // - ArrowUp at very start of body -> focus Title end
          if (
            event.key === 'Backspace' &&
            !event.shiftKey &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.altKey
          ) {
            const topLineAction = handleBackspaceAtEmptyFirstLine(view.state);
            if (topLineAction) {
              event.preventDefault();
              if (topLineAction.tr && view.editable) {
                view.dispatch(topLineAction.tr);
              }
              focusPageTitleEnd();
              return true;
            }
          }
          if (
            event.key === 'ArrowUp' &&
            !event.shiftKey &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.altKey &&
            selection.empty &&
            selection.from <= 1
          ) {
            if (focusPageTitleEnd()) {
              event.preventDefault();
              return true;
            }
          }
          return false;
        }

        const getEditorHeadings = () => {
          const out: { level: number; text: string }[] = [];
          const ed = editorRef.current;
          if (!ed || ed.isDestroyed) return out;
          ed.state.doc.descendants((n) => {
            if (n.type.name === 'heading') {
              const text = n.textContent.trim();
              if (text) out.push({ level: Number(n.attrs.level) || 1, text });
            }
          });
          return out;
        };

        const listLength =
          active.type === 'slash'
            ? filterSlashCommands(active.query).length
            : active.type === 'wikilink'
              ? getWikilinkChoices(
                  allNotesRef.current,
                  basesRef.current,
                  active.query,
                  localeRef.current,
                  getEditorHeadings(),
                  membersRef.current,
                  canvasesRef.current
                ).length
              : active.type === 'tag'
                ? getTagChoices(allNotesRef.current, active.query).length
                : getMentionChoices(
                    membersRef.current,
                    basesRef.current,
                    active.query,
                    localeRef.current,
                    allNotesRef.current
                  ).length;

        if (event.key === 'ArrowDown') {
          event.preventDefault();
          if (listLength > 0) {
            const next = (selectedIndexRef.current + 1) % listLength;
            selectedIndexRef.current = next;
            setSelectedIndex(next);
          }
          return true;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          if (listLength > 0) {
            const next = (selectedIndexRef.current - 1 + listLength) % listLength;
            selectedIndexRef.current = next;
            setSelectedIndex(next);
          }
          return true;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          setTrigger(null);
          return true;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          if (listLength === 0) return false;
          const currentEditor = editorRef.current;
          if (!currentEditor || currentEditor.isDestroyed) return false;
          event.preventDefault();
          if (active.type === 'slash') {
            const cmds = filterSlashCommands(active.query);
            const chosen = cmds[selectedIndexRef.current] || cmds[0];
            if (chosen) void applySlashCommandRef.current(currentEditor, chosen);
          } else if (active.type === 'wikilink') {
            const choices = getWikilinkChoices(
              allNotesRef.current,
              basesRef.current,
              active.query,
              localeRef.current,
              getEditorHeadings(),
              membersRef.current,
              canvasesRef.current
            );
            const chosen = choices[selectedIndexRef.current] || choices[0];
            if (chosen) {
              applyWikilinkChoiceRef.current(currentEditor, chosen, {
                embedInline: event.shiftKey || event.altKey,
              });
            }
          } else if (active.type === 'tag') {
            const choices = getTagChoices(allNotesRef.current, active.query);
            const chosen = choices[selectedIndexRef.current] || choices[0];
            if (chosen) applyTagChoice(currentEditor, chosen);
          } else {
            const choices = getMentionChoices(
              membersRef.current,
              basesRef.current,
              active.query,
              localeRef.current,
              allNotesRef.current
            );
            const chosen = choices[selectedIndexRef.current] || choices[0];
            if (chosen) {
              applyMentionChoiceRef.current(currentEditor, chosen, {
                embedInline: event.shiftKey || event.altKey,
              });
            }
          }
          return true;
        }
        return false;
      },
      handleClick: (_view, _pos, event) => {
        setBlockMenuOpen(false);
        setTurnIntoOpen(false);
        setBlockColorOpen(false);
        if (selectedBlockIndicesRef.current.length > 0) {
          clearBlockSelection();
        }
        const targetEl = event.target as HTMLElement | null;
        const wikiEl = targetEl?.closest?.('[data-type="wikilink"]') as HTMLElement | null;
        if (wikiEl) {
          const linkTarget = (wikiEl.getAttribute('data-target') || '').trim();
          const linkHeading = (wikiEl.getAttribute('data-heading') || '').trim();
          if (!linkTarget && linkHeading) {
            event.preventDefault();
            scrollToHeadingInEditor(linkHeading);
            return true;
          }
          const fullTarget = linkHeading ? `${linkTarget}#${linkHeading}` : linkTarget;
          if (fullTarget) {
            event.preventDefault();
            onNavigateWikilinkRef.current(fullTarget, { peek: event.altKey });
            return true;
          }
        }
        const mentionEl = targetEl?.closest?.('[data-type="mention"]') as HTMLElement | null;
        if (mentionEl) {
          const kind = mentionEl.getAttribute('data-mention-kind');
          const id = mentionEl.getAttribute('data-mention-id');
          const label = mentionEl.getAttribute('data-mention-label') || undefined;
          if (kind === 'member' && id) {
            event.preventDefault();
            const found = membersRef.current.find(
              (m) => m.handle.toLowerCase() === id.toLowerCase()
            );
            if (onOpenMemberPageRef.current) {
              void onOpenMemberPageRef.current(found ? found.id : id, {
                fallbackLabel: label,
                peek: event.altKey,
              });
              return true;
            }
            if (found) {
              if (found.noteId) onOpenNote(found.noteId);
              else onOpenMembers?.(found.id);
              return true;
            }
          } else if (kind === 'base' && id) {
            event.preventDefault();
            onOpenBase(id);
            return true;
          }
        }
        const tagEl = targetEl?.closest?.('.terracota-inline-tag') as HTMLElement | null;
        if (tagEl && onSelectTag && (event.metaKey || event.ctrlKey)) {
          const tag = tagEl.getAttribute('data-tag');
          if (tag) {
            event.preventDefault();
            onSelectTag(tag);
            return true;
          }
        }
        const anchorEl = targetEl?.closest?.('a[href]') as HTMLAnchorElement | null;
        if (
          anchorEl &&
          !event.altKey &&
          !event.shiftKey &&
          window.getSelection()?.isCollapsed !== false
        ) {
          const href = (anchorEl.getAttribute('href') || '').trim();
          if (href.startsWith('#')) {
            event.preventDefault();
            scrollToHeadingInEditor(href.slice(1));
            return true;
          }
          const kind = classifyHrefKind(href);
          if (kind === 'page' || kind === 'base' || (kind === 'toc' && !href.startsWith('#'))) {
            event.preventDefault();
            onNavigateWikilinkRef.current(href);
            return true;
          }
          if (openExternalHref(href)) {
            event.preventDefault();
            return true;
          }
        }
        return false;
      },
      handlePaste: (view, event) => {
        const files = extractClipboardFiles(event.clipboardData);
        if (files.length > 0) {
          event.preventDefault();
          files.forEach((file) => {
            void (async () => {
              const currentEditor = editorRef.current;
              if (!currentEditor || currentEditor.isDestroyed) return;
              const saved = await uploadImageFileToAsset(file, saveAsset, 'pasted');
              const kind = classifyMediaKind(saved.fileName || saved.relativePath, file.type);
              if (kind === 'image') {
                currentEditor.chain().focus().insertImageBlock({ src: saved.relativePath, alt: saved.fileName }).run();
              } else if (kind === 'video' || kind === 'audio') {
                currentEditor.chain().focus().insertMediaBlock({ src: saved.relativePath, mediaType: kind, caption: saved.fileName }).run();
              } else if (kind === 'pdf') {
                currentEditor.chain().focus().insertFileAttachment({ src: saved.relativePath, name: saved.fileName, display: 'embed' }).run();
              } else {
                currentEditor.chain().focus().insertFileAttachment({ src: saved.relativePath, name: saved.fileName }).run();
              }
            })();
          });
          return true;
        }

        // Convert pasted GFM Markdown tables (e.g. from ChatGPT, GitHub, Markdown, .md files) into live TipTap tables
        const currentEditor = editorRef.current;
        const plainText = event.clipboardData?.getData('text/plain') || '';
        const htmlText = event.clipboardData?.getData('text/html') || '';
        if (
          currentEditor &&
          !currentEditor.isDestroyed &&
          plainText &&
          !htmlText.includes('<table') &&
          !currentEditor.isActive('codeBlock') &&
          !currentEditor.isActive('table') &&
          containsMarkdownTable(plainText)
        ) {
          event.preventDefault();
          const html = markdownToKalemHtml(plainText);
          currentEditor.chain().focus().insertContent(html).run();
          return true;
        }

        // Convert pasted `[[Page]]`, `![[Base]]`, and `@[Member](member:handle)` links into live nodes
        if (
          currentEditor &&
          !currentEditor.isDestroyed &&
          plainText &&
          !currentEditor.isActive('codeBlock') &&
          !htmlText.includes('data-type="wikilink"') &&
          !htmlText.includes('data-type="mention"')
        ) {
          const linkHtml = convertPastedKalemMarkdownToHtml(plainText, { flatLists: true });
          if (linkHtml) {
            event.preventDefault();
            currentEditor.chain().focus().insertContent(linkHtml).run();
            return true;
          }
        }

        // Convert pasted standard Markdown (e.g. **bold**, headings, lists, code blocks, links) into live nodes
        if (
          currentEditor &&
          !currentEditor.isDestroyed &&
          plainText &&
          !currentEditor.isActive('codeBlock')
        ) {
          const mdHtml = convertPastedMarkdownToHtml(plainText, htmlText, { flatLists: true });
          if (mdHtml) {
            event.preventDefault();
            currentEditor.chain().focus().insertContent(mdHtml).run();
            return true;
          }
        }

        // Effortless URL paste: insert clickable link and show floating Bookmark / Embed action pill
        const pastedUrl = isSingleHttpUrl(plainText);
        if (
          pastedUrl &&
          currentEditor &&
          !currentEditor.isDestroyed &&
          !currentEditor.isActive('codeBlock') &&
          view.state.selection.empty
        ) {
          event.preventDefault();
          const insertFrom = view.state.selection.from;
          suppressPastedUrlDismissRef.current = true;
          currentEditor
            .chain()
            .focus()
            .insertContent({
              type: 'text',
              text: pastedUrl,
              marks: [{ type: 'link', attrs: { href: pastedUrl } }],
            })
            .run();
          suppressPastedUrlDismissRef.current = false;
          const insertTo = currentEditor.state.selection.from;
          const resolved = resolveEmbedUrl(pastedUrl);
          try {
            const coords = currentEditor.view.coordsAtPos(insertTo);
            setPastedUrlMenu({
              url: pastedUrl,
              from: insertFrom,
              to: insertTo,
              top: Math.min(coords.bottom + 8, window.innerHeight - 64),
              left: Math.max(12, Math.min(coords.left, window.innerWidth - 360)),
              providerLabel: resolved?.label || 'Embed',
              recognizedEmbed: Boolean(resolved?.recognized),
              embedKind: resolved?.kind || 'iframe',
            });
          } catch {
            // ignore coords error
          }
          return true;
        }

        return false;
      },
      handleDOMEvents: {
        dragover: (_view, event) => {
          if (event.dataTransfer?.types?.includes(TREE_DRAG_MIME)) {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
            return true;
          }
          return false;
        },
      },
      handleDrop: (view, event) => {
        const treeRaw = event.dataTransfer?.getData(TREE_DRAG_MIME);
        if (treeRaw) {
          try {
            const payload = JSON.parse(treeRaw) as DroppedTreeItemPayload;
            const attrs = resolveTreeItemDropWikilinkAttrs(
              payload,
              allNotesRef.current,
              basesRef.current,
              canvasesRef.current,
              localeRef.current
            );
            const currentEditor = editorRef.current;
            if (attrs && currentEditor && !currentEditor.isDestroyed) {
              event.preventDefault();
              event.stopPropagation();
              const coords = view.posAtCoords({
                left: event.clientX,
                top: event.clientY,
              });
              const chain = currentEditor.chain().focus();
              if (coords) {
                chain.setTextSelection(coords.pos);
              }
              chain.insertWikilink(attrs).run();
              return true;
            }
          } catch {
            // ignore malformed tree drag payload
          }
        }
        const files = event.dataTransfer?.files;
        if (!files || files.length === 0) return false;
        // Let folders and Vault-native documents (.md/.canvas/.base) bubble up to the Vault importer
        if (isVaultImportPreferredDrop(event.dataTransfer)) {
          return false;
        }
        event.preventDefault();
        event.stopPropagation();
        Array.from(files).forEach((file) => {
          const reader = new FileReader();
          reader.onload = async () => {
            const currentEditor = editorRef.current;
            if (typeof reader.result !== 'string' || !currentEditor || currentEditor.isDestroyed) return;
            const saved = await saveAsset({
              fileName: file.name,
              base64Data: reader.result,
            });
            const kind = classifyMediaKind(saved.fileName || saved.relativePath, file.type);
            if (kind === 'image') {
              currentEditor.chain().focus().insertImageBlock({ src: saved.relativePath, alt: saved.fileName }).run();
            } else if (kind === 'video' || kind === 'audio') {
              currentEditor.chain().focus().insertMediaBlock({ src: saved.relativePath, mediaType: kind, caption: saved.fileName }).run();
            } else if (kind === 'pdf') {
              currentEditor.chain().focus().insertFileAttachment({ src: saved.relativePath, name: saved.fileName, display: 'embed' }).run();
            } else {
              currentEditor.chain().focus().insertFileAttachment({ src: saved.relativePath, name: saved.fileName }).run();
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
      setActiveTable(null);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      if (ed.isActive('table') && ed.view.hasFocus()) {
        syncActiveTableOverlay(ed);
      } else {
        setActiveTable(null);
      }
      if (linkInputOpenRef.current) return;
      if (
        !isMarqueeDraggingRef.current &&
        selectedBlockIndicesRef.current.length > 0 &&
        ed.view.hasFocus()
      ) {
        clearBlockSelection();
      }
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
    onUpdate: ({ editor: ed, transaction }) => {
      if (suppressEditorChangeRef.current) return;
      if (!suppressPastedUrlDismissRef.current && transaction.docChanged) {
        setPastedUrlMenu((prev) => (prev ? null : prev));
      }

      const { selection } = ed.state;
      if (selection.empty && !ed.isActive('codeBlock') && !ed.isActive('code')) {
        const $from = selection.$from;
        const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
        const wikiMatch = textBefore.match(/\[\[([^\[\]\n]*)$/);
        const mentionMatch = textBefore.match(
          /(?:^|[\s([{"'“‘])@([^\s@\[\]\n][^@\[\]\n]{0,38})?$/
        );
        const slashMatch = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_-]*)$/);
        const tagMatch = textBefore.match(/(?:^|[\s([{"'“‘])#([a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_/-]*)$/);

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
          const query = mentionMatch[1] ?? '';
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
        } else if (slashMatch && !ed.isActive('table')) {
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
        } else if (tagMatch) {
          const query = tagMatch[1];
          const rangeFrom = selection.from - query.length - 1;
          const coords = ed.view.coordsAtPos(selection.from);
          setTrigger({
            type: 'tag',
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

      const isPasteTx =
        transaction.getMeta('uiEvent') === 'paste' ||
        Boolean(transaction.getMeta('paste'));
      if (isPasteTx && !activeCollabProviderRef.current) {
        queueMicrotask(() => {
          if (!ed.isDestroyed) {
            ed.view.dispatch(closeHistory(ed.state.tr));
          }
        });
      }

      const isRemoteYjs =
        isRemoteYjsUpdateRef.current ||
        Boolean(activeCollabProviderRef.current?.isApplyingRemote) ||
        Boolean(transaction.getMeta('y-sync$'));
      if (!isRemoteYjs) {
        scheduleRichSave(
          () => tiptapDocToMarkdown(ed.state.doc),
          frontmatterRef.current,
          activeCollabProviderRef.current ? 'yjs' : undefined
        );
      }
      if (ed.isActive('table') && ed.view.hasFocus()) {
        window.requestAnimationFrame(() => syncActiveTableOverlay(ed));
      } else {
        setActiveTable(null);
      }
    },
  },
  [collabKey, activeCollabProvider]
  );

  editorRef.current = editor;

  // Complete deferred Yjs seed once TipTap is confirmed bound to this exact provider
  useEffect(() => {
    editorBoundProviderRef.current = editor && !editor.isDestroyed ? activeCollabProvider : null;
    if (!editor || editor.isDestroyed || !activeCollabProvider) return;
    if (activeCollabProvider.needsSeed) {
      activeCollabProvider.runSeedTransaction(() => {
        suppressEditorChangeRef.current = true;
        editor.commands.setContent(markdownToKalemHtml(noteContentRef.current), false);
        suppressEditorChangeRef.current = false;
      });
    }
  }, [editor, activeCollabProvider]);

  // Self-heal legacy bookmark/embed/base codeBlocks whenever editor mounts or switches note
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const timer = window.setTimeout(() => {
      if (!editor || editor.isDestroyed) return;
      const repairTr = createRepairLegacyBlocksTransaction(editor.state);
      if (repairTr) {
        editor.view.dispatch(repairTr);
      }
    }, 40);
    return () => window.clearTimeout(timer);
  }, [editor, note.id, activeCollabProvider]);

  useEffect(() => {
    if (editor && editor.isEditable !== !readOnly) {
      editor.setEditable(!readOnly);
    }
  }, [editor, readOnly]);

  // Refresh TipTap Placeholder decorations immediately when UI language switches
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    try {
      editor.view.dispatch(editor.state.tr.setMeta('i18nLocale', locale));
    } catch {
      // ignore if editor view not mounted yet
    }
  }, [editor, locale]);

  // Keep relative "Edited X ago" indicator fresh every 30s
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowTick(Date.now());
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Sync editor when active note changes (flush previous note first!)
  useEffect(() => {
    if (noteIdRef.current !== note.id) {
      flushPendingSave();
    }
    noteIdRef.current = note.id;
    setTitleInput(note.title);
    setFrontmatter(note.frontmatter);
    setRawText(note.raw);
    setLastEditedAt(note.updatedAt);
    setNowTick(Date.now());
    setTrigger(null);
    clearBlockSelection();
    setBubble(null);
    setActiveTable(null);
    setHoveredBlock(null);
    setBlockMenuOpen(false);
    setShowEmojiPicker(false);
    setShowCoverPicker(false);
    setRepositioningCover(false);
    setShowPageMenu(false);
    setForcePropertyMenu(false);

    // Kalem UX: auto-focus title on brand-new untitled pages
    const isUntitledName = (t: string) =>
      ['Adsız', 'Yeni Sayfa', 'Untitled', 'New Page'].includes(t.trim());
    if (isUntitledName(note.title)) {
      if (!note.content.trim()) {
        setTitleInput('');
      }
      window.setTimeout(() => {
        titleInputRef.current?.focus();
        if (note.content.trim()) {
          titleInputRef.current?.select();
        }
      }, 30);
    }

    if (editor && !activeCollabProvider) {
      const currentMd = tiptapDocToMarkdown(editor.state.doc).trim();
      const nextMd = note.content.trim();
      if (currentMd !== nextMd) {
        suppressEditorChangeRef.current = true;
        editor.commands.setContent(markdownToKalemHtml(note.content), false);
        suppressEditorChangeRef.current = false;
      }
    }
  }, [note.id, editor, activeCollabProvider, flushPendingSave]);

  // Live sync when this same note is updated externally (e.g. Base table cell edit, WS sync, or Git pull)
  useEffect(() => {
    if (note.updatedAt > 0) {
      setLastEditedAt((prev) => Math.max(prev, note.updatedAt));
      setNowTick(Date.now());
    }
    if (pendingSaveRef.current) return;
    if (Date.now() - lastLocalSaveAtRef.current < 600) return;

    const fmChanged =
      JSON.stringify(note.frontmatter) !== JSON.stringify(frontmatterRef.current);
    if (fmChanged) {
      setFrontmatter(note.frontmatter);
    }
    if (document.activeElement !== titleInputRef.current) {
      setTitleInput((prev) => {
        const isUntitled = ['Adsız', 'Yeni Sayfa', 'Untitled', 'New Page'].includes(
          note.title.trim()
        );
        if (prev === '' && isUntitled && !note.content.trim()) {
          return prev;
        }
        return note.title;
      });
    }
    // For Teamspace Yjs notes, NEVER inject disk Markdown into the Y.Doc here —
    // doing so before yjs:sync arrives creates a separate local CRDT copy that merges
    // with the server state and doubles all content on every open/close!
    if (editor && !activeCollabProvider && !editor.isFocused) {
      const currentMd = tiptapDocToMarkdown(editor.state.doc).trim();
      const nextMd = note.content.trim();
      if (currentMd !== nextMd) {
        suppressEditorChangeRef.current = true;
        editor.commands.setContent(markdownToKalemHtml(note.content), false);
        suppressEditorChangeRef.current = false;
        setRawText(note.raw);
      }
    }
  }, [
    note.updatedAt,
    note.frontmatter,
    note.title,
    note.content,
    note.raw,
    editor,
    activeCollabProvider,
  ]);

  useEffect(() => {
    if (!editor || !editor.isActive('table')) return;
    const onResize = () => syncActiveTableOverlay(editor);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [editor, fullWidth, compact, smallText, syncActiveTableOverlay]);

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
      const currentMd = tiptapDocToMarkdown(editor.state.doc).trim();
      if (currentMd !== parsed.content.trim()) {
        suppressEditorChangeRef.current = true;
        editor.commands.setContent(markdownToKalemHtml(parsed.content), false);
        suppressEditorChangeRef.current = false;
      }
    }
  }, [mode, editor, rawText]);

  // Apply frontmatter Undo/Redo immediately even within the local-save cooldown window
  useEffect(() => {
    const onFrontmatterReplayed = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          noteId: string;
          frontmatter: NoteFrontmatter;
          raw: string;
        }>
      ).detail;
      if (!detail || detail.noteId !== noteIdRef.current) return;
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      pendingSaveRef.current = null;
      frontmatterRef.current = detail.frontmatter;
      setFrontmatter(detail.frontmatter);
      setRawText(detail.raw);
    };
    window.addEventListener('kalemlique:frontmatter-replayed', onFrontmatterReplayed);
    return () => {
      window.removeEventListener('kalemlique:frontmatter-replayed', onFrontmatterReplayed);
    };
  }, []);

  // Route macOS/Windows menu Edit -> Undo/Redo to focused TipTap (local & Yjs collab)
  useEffect(() => {
    const onEditHistory = (event: Event) => {
      const custom = event as CustomEvent<{
        direction: 'undo' | 'redo';
        topFrontmatterNoteId?: string;
        hasWorkspaceHistory?: boolean;
        allowFrontmatterFallback?: boolean;
      }>;
      if (custom.defaultPrevented) return;
      if (!editor || !editor.isFocused) return;
      const dir = custom.detail?.direction;
      if (dir !== 'undo' && dir !== 'redo') return;
      const handled =
        dir === 'undo' ? editor.commands.undo() : editor.commands.redo();
      if (handled) {
        custom.preventDefault();
        return;
      }
      if (
        custom.detail?.topFrontmatterNoteId === noteIdRef.current ||
        custom.detail?.hasWorkspaceHistory
      ) {
        custom.detail.allowFrontmatterFallback = true;
      } else {
        custom.preventDefault();
      }
    };
    window.addEventListener('kalemlique:edit-history', onEditHistory);
    return () => {
      window.removeEventListener('kalemlique:edit-history', onEditHistory);
    };
  }, [editor]);

  const handleFrontmatterChange = (nextFm: NoteFrontmatter) => {
    setFrontmatter(nextFm);
    frontmatterRef.current = nextFm;
    const md = editor ? tiptapDocToMarkdown(editor.state.doc) : note.content;
    setRawText(serializeFrontmatter(nextFm, md));
    if (readOnly) return;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingSaveRef.current = null;
    const now = Date.now();
    lastLocalSaveAtRef.current = now;
    setLastEditedAt(now);
    const targetId = noteIdRef.current;
    void onSave(
      targetId,
      md,
      nextFm,
      activeCollabProviderRef.current ? 'yjs' : undefined
    );
  };

  const syncTitleHeight = useCallback(() => {
    const el = titleInputRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, []);

  useLayoutEffect(() => {
    syncTitleHeight();
  }, [titleInput, titleFocused, fullWidth, compact, smallText, mode, syncTitleHeight]);

  useEffect(() => {
    const el = titleInputRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => syncTitleHeight());
    ro.observe(el);
    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) syncTitleHeight();
    });
    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, [mode, syncTitleHeight]);

  const commitTitleRename = async () => {
    const trimmed = titleInput.trim();
    if (!trimmed || trimmed === note.title) {
      setTitleInput(note.title);
      return;
    }
    // Flush any pending body save BEFORE renaming so unmount after rename never resurrects the old path!
    await flushPendingSave();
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
        ? matchedChild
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
          node.type.name === 'mediaBlock' ||
          node.type.name === 'fileAttachment' ||
          node.type.name === 'bookmarkBlock' ||
          node.type.name === 'embedBlock')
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
                  ? 7
                  : matchedChild.tagName === 'H2'
                    ? 3
                    : matchedChild.tagName === 'H3'
                      ? 1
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

  const resolveBlockVisualBox = useCallback(
    (child: HTMLElement): { el: HTMLElement; isCard: boolean } => {
      const inlineBaseCard = (
        child.matches('.terracota-inline-base-breakout')
          ? child.firstElementChild
          : child.querySelector('.terracota-inline-base-breakout > div')
      ) as HTMLElement | null;
      if (inlineBaseCard) return { el: inlineBaseCard, isCard: true };
      if (child.classList.contains('tableWrapper')) {
        return { el: child, isCard: true };
      }
      const calloutBox = child.querySelector('.terracota-callout') as HTMLElement | null;
      if (calloutBox) return { el: calloutBox, isCard: true };
      const nodeCard = child.querySelector(
        '[data-node-view-wrapper] > div'
      ) as HTMLElement | null;
      if (nodeCard) return { el: nodeCard, isCard: true };
      return { el: child, isCard: false };
    },
    []
  );

  // Sync visual `data-block-selected="true"` attribute & Kalem-style translucent overlay boxes
  useLayoutEffect(() => {
    const container = editorContainerRef.current;
    const proseEl = container?.querySelector('.ProseMirror');
    if (!container || !proseEl) {
      setSelectedBlockOverlays([]);
      return;
    }

    const computeOverlays = () => {
      const selectedSet = new Set(selectedBlockIndices);
      const children = Array.from(proseEl.children) as HTMLElement[];
      const containerRect = container.getBoundingClientRect();
      const nextOverlays: {
        index: number;
        top: number;
        left: number;
        width: number;
        height: number;
        isCard?: boolean;
      }[] = [];

      children.forEach((child, idx) => {
        if (selectedSet.has(idx)) {
          child.setAttribute('data-block-selected', 'true');
          const { el, isCard } = resolveBlockVisualBox(child);
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            nextOverlays.push({
              index: idx,
              top: r.top - containerRect.top,
              left: r.left - containerRect.left,
              width: r.width,
              height: r.height,
              isCard,
            });
          }
        } else {
          child.removeAttribute('data-block-selected');
        }
      });
      setSelectedBlockOverlays(nextOverlays);
    };

    computeOverlays();
    window.addEventListener('resize', computeOverlays);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(computeOverlays);
      ro.observe(container);
      if (scrollerRef.current) ro.observe(scrollerRef.current);
    }
    return () => {
      window.removeEventListener('resize', computeOverlays);
      ro?.disconnect();
      const children = Array.from(proseEl.children) as HTMLElement[];
      children.forEach((child) => child.removeAttribute('data-block-selected'));
    };
  }, [selectedBlockIndices, editor, mode, fullWidth, smallText, resolveBlockVisualBox]);

  // Sync visual `data-inline-record-selected="true"` attribute for marquee-selected Inline Base records
  useLayoutEffect(() => {
    const proseEl = editorContainerRef.current?.querySelector('.ProseMirror');
    if (!proseEl) return;
    const selectedIds = new Set(selectedInlineRecords.map((r) => r.id));
    const recordEls = Array.from(
      proseEl.querySelectorAll('[data-inline-base-record-id]')
    ) as HTMLElement[];
    recordEls.forEach((el) => {
      const id = el.getAttribute('data-inline-base-record-id');
      if (id && selectedIds.has(id)) {
        el.setAttribute('data-inline-record-selected', 'true');
      } else {
        el.removeAttribute('data-inline-record-selected');
      }
    });
    return () => {
      recordEls.forEach((el) => el.removeAttribute('data-inline-record-selected'));
    };
  }, [selectedInlineRecords, mode, note.id]);

  // Clear inline record selection when switching notes or leaving rich mode
  useEffect(() => {
    setSelectedInlineRecords([]);
    setCopiedInlineLinks(false);
  }, [note.id, mode]);

  // Fallback Note-level image paste (works even if cursor isn't focused inside ProseMirror yet)
  useEffect(() => {
    if (mode !== 'rich' || readOnly || showCoverPicker || showEmojiPicker) return;
    const onWindowPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('[role="dialog"], [role="menu"], [data-inline-base-card="true"]'))
      ) {
        return;
      }
      // Only handle when this NoteEditor instance is visible/mounted and active
      const rootEl = editorRootRef.current;
      if (!rootEl || rootEl.offsetParent === null) return;
      if (
        target &&
        target !== document.body &&
        target !== document.documentElement &&
        !rootEl.contains(target)
      ) {
        return;
      }
      const images = extractClipboardFiles(e.clipboardData, { imagesOnly: true });
      if (images.length === 0) return;
      const currentEditor = editorRef.current;
      if (!currentEditor || currentEditor.isDestroyed) return;
      e.preventDefault();
      images.forEach((file) => {
        void (async () => {
          const saved = await uploadImageFileToAsset(file, saveAsset, 'pasted');
          if (!currentEditor.isDestroyed) {
            currentEditor
              .chain()
              .focus('end')
              .insertImageBlock({ src: saved.relativePath, alt: saved.fileName })
              .run();
          }
        })();
      });
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [mode, readOnly, showCoverPicker, showEmojiPicker, saveAsset]);

  const handleOpenSelectedInlineRecords = useCallback(() => {
    const recs = selectedInlineRecordsRef.current;
    if (recs.length === 0) return;
    if (recs.length === 1) {
      const target = recs[0];
      if (target.isMember && onOpenMemberPage) {
        void onOpenMemberPage(target.id, { peek: true });
      } else {
        onPeekNote(target.id);
      }
    } else {
      for (const target of recs) {
        if (target.isMember && onOpenMemberPage) {
          void onOpenMemberPage(target.id, { peek: false });
        } else {
          onOpenNote(target.id);
        }
      }
    }
    clearBlockSelection();
  }, [onPeekNote, onOpenNote, onOpenMemberPage, clearBlockSelection]);

  const handleCopySelectedInlineRecordLinks = useCallback(async () => {
    const recs = selectedInlineRecordsRef.current;
    if (recs.length === 0) return;
    const lines = recs.map((r) => {
      if (r.isMember) {
        const member = workspaceMembers.find((m) => m.id === r.id);
        return member ? `@[${member.name}](member:${member.handle})` : `[[${r.id}]]`;
      }
      const found = allNotes.find((n) => n.id === r.id);
      return found ? `[[${found.title || found.name}]]` : `[[${r.id}]]`;
    });
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedInlineLinks(true);
      window.setTimeout(() => setCopiedInlineLinks(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  }, [allNotes, workspaceMembers]);

  const handleDeleteSelectedInlineRecords = useCallback(async () => {
    if (readOnly || !onDeleteNote) return;
    const deletable = selectedInlineRecordsRef.current.filter((r) => !r.isMember);
    if (deletable.length === 0) return;
    clearBlockSelection();
    for (const rec of deletable) {
      await onDeleteNote(rec.id);
    }
  }, [readOnly, onDeleteNote, clearBlockSelection]);

  // Multi-block batch operations (Delete, Duplicate, Copy Markdown, Color, Group Reorder)
  const getTopLevelOffsets = useCallback(() => {
    if (!editor) return [] as { index: number; pos: number; size: number }[];
    const doc = editor.state.doc;
    const out: { index: number; pos: number; size: number }[] = [];
    let cursor = 0;
    for (let i = 0; i < doc.childCount; i++) {
      const size = doc.child(i).nodeSize;
      out.push({ index: i, pos: cursor, size });
      cursor += size;
    }
    return out;
  }, [editor]);

  const reorderTopLevelBlocks = useCallback(
    (indices: number[], targetSlot: number) => {
      if (!editor || indices.length === 0) return;
      const sorted = Array.from(new Set(indices)).sort((a, b) => a - b);
      const { state, view } = editor;
      const { doc } = state;
      const count = doc.childCount;
      if (sorted.some((i) => i < 0 || i >= count)) return;
      if (targetSlot < 0 || targetSlot > count) return;

      // No-op if contiguous block group is dropped right onto itself
      const isContiguous = sorted[sorted.length - 1] - sorted[0] === sorted.length - 1;
      if (
        isContiguous &&
        targetSlot >= sorted[0] &&
        targetSlot <= sorted[sorted.length - 1] + 1
      ) {
        return;
      }

      const offsets = getTopLevelOffsets();
      const movingNodes = sorted.map((i) => doc.child(i));
      const removedBefore = sorted.filter((i) => i < targetSlot).length;
      const adjustedSlot = targetSlot - removedBefore;

      const tr = state.tr;
      // 1. Delete selected blocks from bottom to top
      for (let k = sorted.length - 1; k >= 0; k--) {
        const { pos, size } = offsets[sorted[k]];
        tr.delete(pos, pos + size);
      }

      // 2. Compute insertion position in the post-delete document
      let insertPos = 0;
      for (let i = 0; i < adjustedSlot && i < tr.doc.childCount; i++) {
        insertPos += tr.doc.child(i).nodeSize;
      }

      // 3. Insert all moved blocks preserving order
      for (let k = movingNodes.length - 1; k >= 0; k--) {
        tr.insert(insertPos, movingNodes[k]);
      }

      view.dispatch(tr.scrollIntoView());
      if (sorted.length > 1) {
        setSelectedBlockIndices(
          movingNodes.map((_n, offsetIdx) => adjustedSlot + offsetIdx)
        );
      }
    },
    [editor, getTopLevelOffsets]
  );

  const deleteBlocksByIndices = useCallback(
    (indices: number[]) => {
      if (!editor || indices.length === 0) return;
      const tr = deleteTopLevelBlocks(editor.state, indices);
      if (!tr) return;
      editor.view.dispatch(tr.scrollIntoView());
      clearBlockSelection();
      setBlockMenuOpen(false);
      setTurnIntoOpen(false);
      setBlockColorOpen(false);
      setHoveredBlock(null);
      setActiveTable(null);
      editor.view.focus();
    },
    [editor, clearBlockSelection]
  );

  const handleDeleteSelectedBlocks = useCallback(() => {
    deleteBlocksByIndices(selectedBlockIndicesRef.current);
  }, [deleteBlocksByIndices]);

  const handleDuplicateSelectedBlocks = useCallback(() => {
    if (!editor || selectedBlockIndices.length === 0) return;
    const sorted = Array.from(new Set(selectedBlockIndices)).sort((a, b) => a - b);
    const offsets = getTopLevelOffsets();
    const { state, view } = editor;
    const nodes = sorted
      .map((i) => (i >= 0 && i < state.doc.childCount ? state.doc.child(i) : null))
      .filter((n): n is NonNullable<typeof n> => Boolean(n));
    const lastEntry = offsets[sorted[sorted.length - 1]];
    if (!lastEntry || nodes.length === 0) return;

    const insertPos = lastEntry.pos + lastEntry.size;
    const tr = state.tr;
    for (let k = nodes.length - 1; k >= 0; k--) {
      tr.insert(insertPos, nodes[k]);
    }
    view.dispatch(tr.scrollIntoView());
    const startNew = sorted[sorted.length - 1] + 1;
    setSelectedBlockIndices(nodes.map((_n, idx) => startNew + idx));
  }, [editor, selectedBlockIndices, getTopLevelOffsets]);

  const handleCopySelectedBlocks = useCallback(async () => {
    if (!editor || selectedBlockIndices.length === 0) return;
    const sorted = Array.from(new Set(selectedBlockIndices)).sort((a, b) => a - b);
    const { doc, schema } = editor.state;
    const nodes = sorted
      .map((i) => (i >= 0 && i < doc.childCount ? doc.child(i) : null))
      .filter((n): n is NonNullable<typeof n> => Boolean(n));
    if (nodes.length === 0) return;
    try {
      const tempDoc = schema.topNodeType.create(null, nodes);
      const md = tiptapDocToMarkdown(tempDoc);
      await navigator.clipboard.writeText(md);
    } catch {
      // Fallback plain text copy
      const plain = nodes.map((n) => n.textContent).join('\n\n');
      void navigator.clipboard.writeText(plain).catch(() => {});
    }
  }, [editor, selectedBlockIndices]);

  const handleApplyColorToSelectedBlocks = useCallback(
    (kind: 'color' | 'bg', value: KalemColorId) => {
      if (!editor || selectedBlockIndices.length === 0) return;
      const sorted = Array.from(new Set(selectedBlockIndices)).sort((a, b) => a - b);
      const offsets = getTopLevelOffsets();
      const { state, view } = editor;
      const attrName = kind === 'color' ? 'blockColor' : 'blockBg';
      const attrVal = value === 'default' ? null : value;
      const tr = state.tr;
      for (const idx of sorted) {
        const entry = offsets[idx];
        if (!entry) continue;
        const node = tr.doc.nodeAt(entry.pos);
        if (!node || !(attrName in node.attrs)) continue;
        tr.setNodeMarkup(entry.pos, undefined, {
          ...node.attrs,
          [attrName]: attrVal,
        });
      }
      view.dispatch(tr);
      setMultiColorOpen(false);
    setMultiTurnIntoOpen(false);
    },
    [editor, selectedBlockIndices, getTopLevelOffsets]
  );

  // Kalem Keyboard Shortcuts while blocks are selected or a block handle menu is active
  // Supports: Esc, ArrowUp/Down, Shift+ArrowUp/Down, Enter, Backspace/Delete, Cmd+C/X/D, Cmd+Shift+Up/Down, Cmd+/, Cmd+Shift+H, Turn-Into 0-9
  useEffect(() => {
    const hasBlockTarget =
      selectedBlockIndices.length > 0 ||
      selectedInlineRecords.length > 0 ||
      (blockMenuOpen && hoveredBlock !== null);
    if (!hasBlockTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (
        target &&
        target.isContentEditable &&
        editorContainerRef.current &&
        !editorContainerRef.current.contains(target)
      ) {
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (e.key === 'Escape') {
        if (blockMenuOpen) return;
        e.preventDefault();
        e.stopPropagation();
        clearBlockSelection();
      } else if (
        selectedInlineRecordsRef.current.length > 0 &&
        selectedBlockIndicesRef.current.length === 0
      ) {
        if (e.key === 'Enter' && !mod && !e.altKey && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          handleOpenSelectedInlineRecords();
        } else if (e.key === 'Backspace' || e.key === 'Delete') {
          if (
            !readOnly &&
            selectedInlineRecordsRef.current.some((r) => !r.isMember)
          ) {
            e.preventDefault();
            e.stopPropagation();
            void handleDeleteSelectedInlineRecords();
          }
        } else if (mod && !e.shiftKey && !e.altKey && key === 'c') {
          e.preventDefault();
          e.stopPropagation();
          void handleCopySelectedInlineRecordLinks();
        }
      } else if (e.key === 'Enter' && !mod && !e.altKey && !e.shiftKey) {
        if (blockMenuOpen || !editor || selectedBlockIndicesRef.current.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        const firstIdx = Math.min(...selectedBlockIndicesRef.current);
        const offsets = getTopLevelOffsets();
        const entry = offsets[firstIdx];
        clearBlockSelection();
        if (entry) {
          const endPos = Math.min(entry.pos + Math.max(1, entry.size - 1), editor.state.doc.content.size);
          editor.chain().focus().setTextSelection(endPos).run();
        }
      } else if (
        (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        !mod &&
        !e.altKey &&
        !blockMenuOpen
      ) {
        if (!editor || selectedBlockIndicesRef.current.length === 0) return;
        const total = editor.state.doc.childCount;
        if (total <= 0) return;
        e.preventDefault();
        e.stopPropagation();
        const sorted = Array.from(new Set(selectedBlockIndicesRef.current)).sort((a, b) => a - b);
        if (e.shiftKey) {
          if (e.key === 'ArrowDown') {
            const nextIdx = Math.min(total - 1, sorted[sorted.length - 1] + 1);
            if (!sorted.includes(nextIdx)) setSelectedBlockIndices([...sorted, nextIdx]);
          } else {
            const prevIdx = Math.max(0, sorted[0] - 1);
            if (!sorted.includes(prevIdx)) setSelectedBlockIndices([prevIdx, ...sorted]);
          }
        } else {
          const nextIdx =
            e.key === 'ArrowDown'
              ? Math.min(total - 1, sorted[sorted.length - 1] + 1)
              : Math.max(0, sorted[0] - 1);
          setSelectedBlockIndices([nextIdx]);
          const proseEl = editorContainerRef.current?.querySelector('.ProseMirror');
          const el = proseEl?.children[nextIdx] as HTMLElement | undefined;
          el?.scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        e.stopPropagation();
        const indicesToDelete =
          selectedBlockIndicesRef.current.length > 0
            ? selectedBlockIndicesRef.current
            : hoveredBlock
              ? [hoveredBlock.index]
              : [];
        deleteBlocksByIndices(indicesToDelete);
      } else if (mod && !e.shiftKey && !e.altKey && key === 'c') {
        if (selectedBlockIndicesRef.current.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        void handleCopySelectedBlocks();
      } else if (mod && !e.shiftKey && !e.altKey && key === 'x') {
        if (selectedBlockIndicesRef.current.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        void handleCopySelectedBlocks().then(() => handleDeleteSelectedBlocks());
      } else if (mod && !e.shiftKey && !e.altKey && key === 'd') {
        if (selectedBlockIndicesRef.current.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        handleDuplicateSelectedBlocks();
      } else if (mod && !e.shiftKey && !e.altKey && (e.key === '/' || e.code === 'Slash')) {
        if (selectedBlockIndicesRef.current.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        const firstIdx = Math.min(...selectedBlockIndicesRef.current);
        openBlockMenuForIndex(firstIdx, true);
      } else if (mod && e.shiftKey && !e.altKey && key === 'h') {
        const last = lastColorRef.current;
        if (!last || selectedBlockIndicesRef.current.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        handleApplyColorToSelectedBlocks(last.kind === 'text' ? 'color' : 'bg', last.color);
      } else if (
        mod &&
        e.shiftKey &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        if (!editor || selectedBlockIndicesRef.current.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        const dir = e.key === 'ArrowUp' ? 'up' : 'down';
        const res = moveTopLevelBlocks(editor.state, selectedBlockIndicesRef.current, dir);
        if (res) {
          editor.view.dispatch(res.tr.scrollIntoView());
          setSelectedBlockIndices(res.newIndices);
        }
      } else {
        const digit = matchTurnIntoDigitEvent(e);
        if (digit !== null && editor && selectedBlockIndicesRef.current.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          const sorted = [...selectedBlockIndicesRef.current].sort((a, b) => a - b);
          const offsets = getTopLevelOffsets();
          const firstEntry = offsets[sorted[0]];
          const lastEntry = offsets[sorted[sorted.length - 1]];
          if (firstEntry && lastEntry) {
            clearBlockSelection();
            const docSize = editor.state.doc.content.size;
            const fromPos = Math.min(firstEntry.pos + 1, docSize);
            const toPos = Math.max(
              fromPos,
              Math.min(lastEntry.pos + lastEntry.size - 1, docSize)
            );
            editor.chain().focus().setTextSelection({ from: fromPos, to: toPos }).run();
            applyTurnIntoDigit(editor, digit);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    editor,
    selectedBlockIndices,
    selectedInlineRecords,
    blockMenuOpen,
    hoveredBlock,
    readOnly,
    clearBlockSelection,
    getTopLevelOffsets,
    openBlockMenuForIndex,
    handleApplyColorToSelectedBlocks,
    deleteBlocksByIndices,
    handleDeleteSelectedBlocks,
    handleCopySelectedBlocks,
    handleDuplicateSelectedBlocks,
    handleOpenSelectedInlineRecords,
    handleCopySelectedInlineRecordLinks,
    handleDeleteSelectedInlineRecords,
  ]);

  // Kalem Find in Page (Cmd/Ctrl + F)
  const clearFindHighlights = useCallback(() => {
    try {
      const cssHighlights = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
      cssHighlights?.delete('kalem-find');
      cssHighlights?.delete('kalem-find-active');
    } catch {
      // ignore unsupported CSS Highlight API
    }
  }, []);

  const applyFindHighlights = useCallback(
    (queryStr: string, targetActiveIdx: number, shouldScroll = true) => {
      clearFindHighlights();
      const needle = queryStr.trim().toLowerCase();
      if (!needle) {
        findRangesRef.current = [];
        findSourceOffsetsRef.current = [];
        setFindMatchCount(0);
        setFindActiveIndex(0);
        return;
      }

      if (mode === 'source') {
        const haystack = rawText.toLowerCase();
        const offsets: { start: number; end: number }[] = [];
        let cursor = 0;
        while (cursor < haystack.length) {
          const found = haystack.indexOf(needle, cursor);
          if (found === -1) break;
          offsets.push({ start: found, end: found + needle.length });
          cursor = found + Math.max(1, needle.length);
        }
        findSourceOffsetsRef.current = offsets;
        findRangesRef.current = [];
        setFindMatchCount(offsets.length);
        if (offsets.length === 0) {
          setFindActiveIndex(0);
          return;
        }
        const safeIdx = ((targetActiveIdx % offsets.length) + offsets.length) % offsets.length;
        setFindActiveIndex(safeIdx);
        if (shouldScroll && sourceTextareaRef.current) {
          const ta = sourceTextareaRef.current;
          const match = offsets[safeIdx];
          ta.setSelectionRange(match.start, match.end);
          const textBefore = rawText.slice(0, match.start);
          const lineIndex = textBefore.split('\n').length - 1;
          const lineHeight = parseFloat(getComputedStyle(ta).lineHeight) || 21;
          const targetTop = Math.max(0, lineIndex * lineHeight - ta.clientHeight / 2);
          ta.scrollTo({ top: targetTop, behavior: 'smooth' });
        }
        return;
      }

      const proseEl = editorContainerRef.current?.querySelector('.ProseMirror');
      if (!proseEl) {
        findRangesRef.current = [];
        setFindMatchCount(0);
        setFindActiveIndex(0);
        return;
      }

      const ranges: Range[] = [];
      const walker = document.createTreeWalker(proseEl, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const text = node.textContent || '';
        const lower = text.toLowerCase();
        let cursor = 0;
        while (cursor < lower.length) {
          const idx = lower.indexOf(needle, cursor);
          if (idx === -1) break;
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + needle.length);
          ranges.push(range);
          cursor = idx + Math.max(1, needle.length);
        }
      }

      findRangesRef.current = ranges;
      findSourceOffsetsRef.current = [];
      setFindMatchCount(ranges.length);
      if (ranges.length === 0) {
        setFindActiveIndex(0);
        return;
      }

      const safeIdx = ((targetActiveIdx % ranges.length) + ranges.length) % ranges.length;
      setFindActiveIndex(safeIdx);

      try {
        const HighlightCtor = (window as unknown as { Highlight?: new (...r: Range[]) => unknown })
          .Highlight;
        const cssHighlights = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
        if (HighlightCtor && cssHighlights) {
          cssHighlights.set('kalem-find', new HighlightCtor(...ranges));
          cssHighlights.set('kalem-find-active', new HighlightCtor(ranges[safeIdx]));
        }
      } catch {
        // fallback below
      }

      if (shouldScroll) {
        const activeRange = ranges[safeIdx];
        const parentEl =
          activeRange.startContainer.nodeType === Node.TEXT_NODE
            ? activeRange.startContainer.parentElement
            : (activeRange.startContainer as HTMLElement | null);
        const rangeRect = activeRange.getBoundingClientRect();
        let scrollContainer: HTMLElement | null = parentEl?.parentElement ?? null;
        while (scrollContainer) {
          const style = window.getComputedStyle(scrollContainer);
          const overflowY = style.overflowY;
          if (
            (overflowY === 'auto' || overflowY === 'scroll') &&
            scrollContainer.scrollHeight > scrollContainer.clientHeight + 4
          ) {
            break;
          }
          scrollContainer = scrollContainer.parentElement;
        }
        if (scrollContainer && (rangeRect.width > 0 || rangeRect.height > 0)) {
          const cRect = scrollContainer.getBoundingClientRect();
          const delta =
            rangeRect.top +
            rangeRect.height / 2 -
            (cRect.top + cRect.height / 2);
          scrollContainer.scrollBy({ top: delta, behavior: 'smooth' });
        } else {
          parentEl?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
      }
    },
    [mode, rawText, clearFindHighlights]
  );

  useEffect(() => {
    if (!findOpen) {
      clearFindHighlights();
      return;
    }
    applyFindHighlights(findQuery, 0, true);
  }, [findOpen, findQuery, mode, applyFindHighlights, clearFindHighlights]);

  useEffect(() => {
    return () => clearFindHighlights();
  }, [clearFindHighlights]);

  useEffect(() => {
    const onFindKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      const isFind = !e.shiftKey && !e.altKey && key === 'f';
      const isReplace =
        !readOnly &&
        ((!e.shiftKey && !e.altKey && key === 'h') ||
          (!e.shiftKey && e.altKey && key === 'f'));
      if (!isFind && !isReplace) return;

      // Only intercept for the focused editor root (or primary non-compact editor when focus is elsewhere)
      const root = editorRootRef.current;
      if (!root) return;
      const activeEl = document.activeElement as HTMLElement | null;
      const focusInsideMe = Boolean(activeEl && root.contains(activeEl));
      const focusInsideAnotherEditor = Boolean(
        activeEl?.closest?.('[data-note-editor-root="true"]') && !focusInsideMe
      );
      if (focusInsideAnotherEditor) return;
      if (!focusInsideMe && compact) return;

      e.preventDefault();
      // Pre-fill find query with current text selection if short
      const selText = window.getSelection()?.toString().trim() || '';
      if (selText && selText.length <= 80 && !selText.includes('\n')) {
        setFindQuery(selText);
      }
      setFindOpen(true);
      if (isReplace) {
        setReplaceOpen(true);
        window.requestAnimationFrame(() => {
          if (selText || findQuery) {
            replaceInputRef.current?.focus();
            replaceInputRef.current?.select();
          } else {
            findInputRef.current?.focus();
            findInputRef.current?.select();
          }
        });
      } else {
        window.requestAnimationFrame(() => {
          findInputRef.current?.focus();
          findInputRef.current?.select();
        });
      }
    };
    window.addEventListener('keydown', onFindKeyDown);
    return () => window.removeEventListener('keydown', onFindKeyDown);
  }, [compact, readOnly, findQuery]);

  const stepFindMatch = useCallback(
    (delta: number) => {
      if (findMatchCount === 0) return;
      const next = (findActiveIndex + delta + findMatchCount) % findMatchCount;
      applyFindHighlights(findQuery, next, true);
    },
    [findMatchCount, findActiveIndex, findQuery, applyFindHighlights]
  );

  const collectRichMatchPositions = useCallback((needle: string) => {
    const ed = editorRef.current;
    if (!ed || !needle) return [] as { from: number; to: number }[];
    const lowerNeedle = needle.toLowerCase();
    const matches: { from: number; to: number }[] = [];
    ed.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return;
      const hay = node.text.toLowerCase();
      let idx = hay.indexOf(lowerNeedle);
      while (idx !== -1) {
        matches.push({ from: pos + idx, to: pos + idx + needle.length });
        idx = hay.indexOf(lowerNeedle, idx + needle.length);
      }
    });
    return matches;
  }, []);

  const replaceCurrentMatch = useCallback(() => {
    if (readOnly) return;
    const needle = findQuery.trim();
    if (!needle || findMatchCount === 0) return;

    if (mode === 'source') {
      const offsets = findSourceOffsetsRef.current;
      if (offsets.length === 0) return;
      const safeIdx = Math.max(0, Math.min(findActiveIndex, offsets.length - 1));
      const target = offsets[safeIdx];
      const nextRaw =
        rawText.slice(0, target.start) + replaceQuery + rawText.slice(target.end);
      setRawText(nextRaw);
      scheduleRawSave(nextRaw);
      window.requestAnimationFrame(() => {
        applyFindHighlights(findQuery, safeIdx, true);
      });
      return;
    }

    const ed = editorRef.current;
    if (!ed) return;
    const matches = collectRichMatchPositions(needle);
    if (matches.length === 0) return;
    const safeIdx = Math.max(0, Math.min(findActiveIndex, matches.length - 1));
    const target = matches[safeIdx];
    ed.view.dispatch(ed.state.tr.insertText(replaceQuery, target.from, target.to));
    window.requestAnimationFrame(() => {
      applyFindHighlights(findQuery, safeIdx, true);
    });
  }, [
    readOnly,
    findQuery,
    replaceQuery,
    findMatchCount,
    findActiveIndex,
    mode,
    rawText,
    scheduleRawSave,
    applyFindHighlights,
    collectRichMatchPositions,
  ]);

  const replaceAllMatches = useCallback(() => {
    if (readOnly) return;
    const needle = findQuery.trim();
    if (!needle || findMatchCount === 0) return;

    if (mode === 'source') {
      const offsets = findSourceOffsetsRef.current;
      if (offsets.length === 0) return;
      let nextRaw = rawText;
      for (let i = offsets.length - 1; i >= 0; i--) {
        const m = offsets[i];
        nextRaw = nextRaw.slice(0, m.start) + replaceQuery + nextRaw.slice(m.end);
      }
      setRawText(nextRaw);
      scheduleRawSave(nextRaw);
      window.requestAnimationFrame(() => {
        applyFindHighlights(findQuery, 0, false);
      });
      return;
    }

    const ed = editorRef.current;
    if (!ed) return;
    const matches = collectRichMatchPositions(needle);
    if (matches.length === 0) return;
    const tr = ed.state.tr;
    for (let i = matches.length - 1; i >= 0; i--) {
      const m = matches[i];
      tr.insertText(replaceQuery, m.from, m.to);
    }
    ed.view.dispatch(tr);
    window.requestAnimationFrame(() => {
      applyFindHighlights(findQuery, 0, false);
    });
  }, [
    readOnly,
    findQuery,
    replaceQuery,
    findMatchCount,
    mode,
    rawText,
    scheduleRawSave,
    applyFindHighlights,
    collectRichMatchPositions,
  ]);

  const closeFindBar = useCallback(() => {
    setFindOpen(false);
    clearFindHighlights();
    if (mode === 'rich') {
      editorRef.current?.commands.focus();
    } else {
      sourceTextareaRef.current?.focus();
    }
  }, [clearFindHighlights, mode]);

  // Helper: detect if pointer coordinates land directly over non-empty text inside a block
  const isPointOverText = (el: HTMLElement, x: number, y: number): boolean => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (!node.textContent || !node.textContent.trim()) continue;
      range.selectNodeContents(node);
      const rects = range.getClientRects();
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (
          x >= r.left - 6 &&
          x <= r.right + 6 &&
          y >= r.top - 3 &&
          y <= r.bottom + 3
        ) {
          return true;
        }
      }
    }
    return false;
  };

  // Kalem-style Click-and-Drag Marquee Multi-Block Selection on the editor canvas & margins
  const handleScrollerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (inkActive || e.button !== 0 || mode !== 'rich' || !editor) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // Never hijack interactive controls, popovers, header inputs, properties, markdown tables, draggable cards, or code blocks
    if (
      target.closest(
        'button, input, textarea, select, a, [draggable="true"], [data-block-handle], [data-multi-toolbar], [data-table-toolbar], [data-table-quick-add], .tableWrapper, table:not(.terracota-base-table), .column-resize-handle, pre, code, [role="menu"], [role="dialog"]'
      ) ||
      (headerRef.current && headerRef.current.contains(target)) ||
      (pageMenuRef.current && pageMenuRef.current.contains(target))
    ) {
      return;
    }

    const proseEl = editorContainerRef.current?.querySelector('.ProseMirror') as HTMLElement | null;
    const scroller = scrollerRef.current;
    if (!proseEl || !scroller) return;

    // If pointerdown is inside ProseMirror (outside an Inline Base card), only allow marquee
    // when starting in empty space (NOT over editable prose text!)
    const startedInInlineBase = Boolean(target.closest('[data-inline-base-card="true"]'));
    if (proseEl.contains(target) && !startedInInlineBase) {
      let blockEl: HTMLElement | null = target;
      while (blockEl && blockEl.parentElement !== proseEl) {
        blockEl = blockEl.parentElement;
      }
      if (blockEl && isPointOverText(blockEl, e.clientX, e.clientY)) {
        if (
          selectedBlockIndicesRef.current.length > 0 ||
          selectedInlineRecordsRef.current.length > 0
        ) {
          clearBlockSelection();
        }
        return;
      }
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const startScrollTop = scroller.scrollTop;
    const anchorContentY = startY + startScrollTop;
    let isMarquee = false;
    let autoScrollRaf: number | null = null;
    let lastClientX = startX;
    let lastClientY = startY;

    const updateSelectionFromPointer = (curX: number, curY: number) => {
      const scrollerRect = scroller.getBoundingClientRect();
      const currentAnchorY = anchorContentY - scroller.scrollTop;

      const left = Math.max(scrollerRect.left, Math.min(startX, curX));
      const right = Math.min(scrollerRect.right, Math.max(startX, curX));
      const top = Math.max(scrollerRect.top, Math.min(currentAnchorY, curY));
      const bottom = Math.min(scrollerRect.bottom, Math.max(currentAnchorY, curY));

      if (right <= left || bottom <= top) {
        setMarqueeRect(null);
      } else {
        setMarqueeRect({
          left,
          top,
          width: Math.max(1, right - left),
          height: Math.max(1, bottom - top),
        });
      }

      const rawTop = Math.min(currentAnchorY, curY);
      const rawBottom = Math.max(currentAnchorY, curY);

      // True 2D Kalem-style intersection against each top-level block's visual bounding rect.
      // For Inline Bases: only select the Base block itself if the marquee touches its top header bar;
      // otherwise let the marquee select the individual records/cards/rows inside the Inline Base!
      const children = Array.from(proseEl.children) as HTMLElement[];
      const hit: number[] = [];
      const hitRecords: { id: string; isMember: boolean }[] = [];
      const seenRecordIds = new Set<string>();

      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        const inlineHeaderEl = child.querySelector(
          '[data-inline-base-header="true"]'
        ) as HTMLElement | null;

        if (inlineHeaderEl) {
          const hr = inlineHeaderEl.getBoundingClientRect();
          const headerHit =
            hr.width > 0 &&
            hr.height > 0 &&
            hr.right >= left &&
            hr.left <= right &&
            hr.bottom >= rawTop &&
            hr.top <= rawBottom;

          const recordEls = Array.from(
            child.querySelectorAll('[data-inline-base-record-id]')
          ) as HTMLElement[];

          if (headerHit) {
            hit.push(i);
            child.setAttribute('data-block-selected', 'true');
            recordEls.forEach((recEl) =>
              recEl.removeAttribute('data-inline-record-selected')
            );
          } else {
            child.removeAttribute('data-block-selected');
            const isMembersCard = Boolean(
              child.querySelector('[data-inline-base-members="true"]')
            );
            for (const recEl of recordEls) {
              const recId = recEl.getAttribute('data-inline-base-record-id');
              if (!recId) continue;
              const rr = recEl.getBoundingClientRect();
              if (
                rr.width > 0 &&
                rr.height > 0 &&
                rr.right >= left &&
                rr.left <= right &&
                rr.bottom >= rawTop &&
                rr.top <= rawBottom
              ) {
                recEl.setAttribute('data-inline-record-selected', 'true');
                if (!seenRecordIds.has(recId)) {
                  seenRecordIds.add(recId);
                  hitRecords.push({ id: recId, isMember: isMembersCard });
                }
              } else {
                recEl.removeAttribute('data-inline-record-selected');
              }
            }
          }
          continue;
        }

        const { el } = resolveBlockVisualBox(child);
        const r = el.getBoundingClientRect();
        if (
          r.right >= left - 6 &&
          r.left <= right + 6 &&
          r.bottom >= rawTop &&
          r.top <= rawBottom
        ) {
          hit.push(i);
          child.setAttribute('data-block-selected', 'true');
        } else {
          child.removeAttribute('data-block-selected');
        }
      }

      const prev = selectedBlockIndicesRef.current;
      const unchanged =
        prev.length === hit.length && prev.every((val, idx) => val === hit[idx]);
      if (!unchanged) {
        setSelectedBlockIndices(hit);
      }

      const prevRecs = selectedInlineRecordsRef.current;
      const recsUnchanged =
        prevRecs.length === hitRecords.length &&
        prevRecs.every((val, idx) => val.id === hitRecords[idx].id);
      if (!recsUnchanged) {
        setSelectedInlineRecords(hitRecords);
      }
    };

    const tickAutoScroll = () => {
      if (!isMarquee) return;
      const rect = scroller.getBoundingClientRect();
      const edge = 44;
      let delta = 0;
      if (lastClientY < rect.top + edge) {
        delta = -Math.ceil(((rect.top + edge - lastClientY) / edge) * 14);
      } else if (lastClientY > rect.bottom - edge) {
        delta = Math.ceil(((lastClientY - (rect.bottom - edge)) / edge) * 14);
      }
      if (delta !== 0) {
        scroller.scrollTop += delta;
        updateSelectionFromPointer(lastClientX, lastClientY);
        autoScrollRaf = window.requestAnimationFrame(tickAutoScroll);
      } else {
        autoScrollRaf = null;
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      lastClientX = ev.clientX;
      lastClientY = ev.clientY;
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!isMarquee && dist < 5) return;

      if (!isMarquee) {
        isMarquee = true;
        isMarqueeDraggingRef.current = true;
        window.getSelection()?.removeAllRanges();
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        setBubble(null);
        setBlockMenuOpen(false);
        setMultiColorOpen(false);
    setMultiTurnIntoOpen(false);
        document.body.style.userSelect = 'none';
      }

      updateSelectionFromPointer(ev.clientX, ev.clientY);
      if (autoScrollRaf === null) {
        autoScrollRaf = window.requestAnimationFrame(tickAutoScroll);
      }
    };

    const cleanup = () => {
      if (autoScrollRaf !== null) {
        window.cancelAnimationFrame(autoScrollRaf);
        autoScrollRaf = null;
      }
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.userSelect = '';
      isMarqueeDraggingRef.current = false;
      setMarqueeRect(null);
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        cleanup();
        clearBlockSelection();
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      const didMarquee = isMarquee;
      cleanup();
      if (didMarquee) {
        // Prevent the trailing click event after a marquee drag from accidentally opening a card/row
        const suppressTrailingClick = (clickEv: MouseEvent) => {
          clickEv.preventDefault();
          clickEv.stopPropagation();
        };
        window.addEventListener('click', suppressTrailingClick, true);
        window.setTimeout(() => {
          window.removeEventListener('click', suppressTrailingClick, true);
        }, 0);
        return;
      }
      if (
        !didMarquee &&
        (selectedBlockIndicesRef.current.length > 0 ||
          selectedInlineRecordsRef.current.length > 0)
      ) {
        clearBlockSelection();
        return;
      }
      // Kalem comfort: clicking empty canvas space below the last block focuses or appends a paragraph
      if (!didMarquee && !readOnly && editor && !editor.isDestroyed) {
        const lastChild = proseEl.lastElementChild as HTMLElement | null;
        if (lastChild) {
          const lastRect = lastChild.getBoundingClientRect();
          if (ev.clientY > lastRect.bottom + 8) {
            const doc = editor.state.doc;
            const lastNode = doc.lastChild;
            if (lastNode && lastNode.type.name === 'paragraph' && lastNode.content.size === 0) {
              editor.chain().focus('end').run();
            } else {
              const endPos = doc.content.size;
              editor
                .chain()
                .focus()
                .insertContentAt(endPos, { type: 'paragraph' })
                .setTextSelection(endPos + 1)
                .run();
            }
          }
        }
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
  };

  // Pointer-based smooth drag-and-drop on the ⋮⋮ handle (supports single OR multi-selected blocks!)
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

    const activeMulti =
      selectedBlockIndicesRef.current.length > 1 &&
      selectedBlockIndicesRef.current.includes(fromIndex)
        ? selectedBlockIndicesRef.current
        : [fromIndex];

    const sourceNode = doc.child(fromIndex);
    const previewText =
      activeMulti.length > 1
        ? isEn
          ? `Moving ${activeMulti.length} blocks`
          : `${activeMulti.length} blok taşınıyor`
        : sourceNode.textContent.trim().slice(0, 46) ||
          (sourceNode.type.name === 'inlineBase'
            ? isEn
              ? 'Embedded Base'
              : 'Gömülü Base'
            : sourceNode.type.name === 'columns'
              ? isEn
                ? 'Columns'
                : 'Çoklu Sütun'
              : sourceNode.type.name === 'imageBlock'
                ? isEn
                  ? 'Image'
                  : 'Görsel'
                : sourceNode.type.name === 'mediaBlock'
                  ? isEn
                    ? 'Media'
                    : 'Medya'
                  : sourceNode.type.name === 'fileAttachment'
                    ? isEn
                      ? 'File / PDF'
                      : 'Dosya / PDF'
                    : sourceNode.type.name === 'bookmarkBlock'
                      ? isEn
                        ? 'Bookmark'
                        : 'Yer İmi'
                      : sourceNode.type.name === 'embedBlock'
                        ? isEn
                          ? 'Embed'
                          : 'Gömülü İçerik'
                        : sourceNode.type.name === 'horizontalRule'
                    ? isEn
                      ? 'Divider'
                      : 'Ayırıcı Çizgi'
                    : isEn
                      ? 'Block'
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
      window.removeEventListener('keydown', onKeyDown, true);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setDragState(null);
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        isDragging = false;
        cleanup();
      } else if (ev.key === 'Backspace' || ev.key === 'Delete') {
        ev.preventDefault();
        ev.stopPropagation();
        isDragging = false;
        suppressNextHandleClickRef.current = true;
        cleanup();
        deleteBlocksByIndices(activeMulti);
      }
    };

    const onPointerUp = () => {
      const didDrag = isDragging;
      const finalSlot = latestSlot;
      cleanup();
      if (didDrag) {
        reorderTopLevelBlocks(activeMulti, finalSlot);
        setHoveredBlock(null);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown, true);
  };

  // Kalem Left-Gutter "+" button: insert paragraph below & open slash menu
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

  // Kalem Left-Gutter "⋮⋮" Block Actions
  const applyTurnIntoToSelectedBlocks = (
    runCommand: (ed: NonNullable<typeof editor>) => void
  ) => {
    if (!editor || selectedBlockIndicesRef.current.length === 0) return;
    const sorted = [...selectedBlockIndicesRef.current].sort((a, b) => a - b);
    const offsets = getTopLevelOffsets();
    const firstEntry = offsets[sorted[0]];
    const lastEntry = offsets[sorted[sorted.length - 1]];
    if (!firstEntry || !lastEntry) return;
    const docSize = editor.state.doc.content.size;
    const fromPos = Math.min(firstEntry.pos + 1, docSize);
    const toPos = Math.max(
      fromPos,
      Math.min(lastEntry.pos + lastEntry.size - 1, docSize)
    );
    editor.chain().focus().setTextSelection({ from: fromPos, to: toPos }).run();
    runCommand(editor);
    clearBlockSelection();
  };

  const focusHoveredBlock = () => {
    if (!editor || !hoveredBlock) return false;
    const indices = selectedBlockIndicesRef.current;
    if (indices.length > 1 && indices.includes(hoveredBlock.index)) {
      const sorted = [...indices].sort((a, b) => a - b);
      const offsets = getTopLevelOffsets();
      const firstEntry = offsets[sorted[0]];
      const lastEntry = offsets[sorted[sorted.length - 1]];
      if (firstEntry && lastEntry) {
        const docSize = editor.state.doc.content.size;
        const fromPos = Math.min(firstEntry.pos + 1, docSize);
        const toPos = Math.max(
          fromPos,
          Math.min(lastEntry.pos + lastEntry.size - 1, docSize)
        );
        editor.chain().focus().setTextSelection({ from: fromPos, to: toPos }).run();
        return true;
      }
    }
    const { from, to, empty } = editor.state.selection;
    if (!empty) {
      const blockStart = hoveredBlock.pos;
      const blockEnd = hoveredBlock.pos + hoveredBlock.nodeSize;
      if (from <= blockEnd && to >= blockStart) {
        editor.chain().focus().run();
        return true;
      }
    }
    editor.chain().focus().setTextSelection(hoveredBlock.pos + 1).run();
    return true;
  };

  const handleDuplicateBlock = () => {
    if (!editor || !hoveredBlock) return;
    const node = editor.state.doc.nodeAt(hoveredBlock.pos);
    if (!node) return;
    const insertAt = hoveredBlock.pos + hoveredBlock.nodeSize;
    editor.chain().focus().insertContentAt(insertAt, node.toJSON()).run();
    closeBlockMenu();
  };

  const handleDeleteBlock = () => {
    if (!editor || !hoveredBlock) return;
    const indicesToDelete =
      selectedBlockIndicesRef.current.length > 1 &&
      selectedBlockIndicesRef.current.includes(hoveredBlock.index)
        ? selectedBlockIndicesRef.current
        : [hoveredBlock.index];
    deleteBlocksByIndices(indicesToDelete);
  };

  const handleMoveBlock = (direction: 'up' | 'down') => {
    if (!editor || !hoveredBlock) return;
    const result = moveTopLevelBlocks(editor.state, [hoveredBlock.index], direction);
    if (result) {
      editor.view.dispatch(result.tr.scrollIntoView());
    }
    closeBlockMenu();
  };

  return (
    <div
      ref={editorRootRef}
      data-note-editor-root="true"
      className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[var(--vsc-editor-bg)] relative"
    >
      {/* Kalem-style Floating Find & Replace Bar (Cmd/Ctrl + F, Cmd/Ctrl + H) */}
      {findOpen && (
        <div
          style={{ boxShadow: 'var(--shadow-lg)' }}
          className="absolute top-3 right-4 z-40 flex flex-col gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-xs"
        >
          <div className="flex items-center gap-1.5">
            {!readOnly && (
              <button
                type="button"
                onClick={() => setReplaceOpen((v) => !v)}
                className="p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer outline-none shrink-0"
                title={isEn ? 'Toggle Replace (⌘H)' : 'Değiştir Panelini Aç/Kapat (⌘H)'}
              >
                <ChevronRight
                  size={12}
                  className={`transition-transform duration-100 ${replaceOpen ? 'rotate-90' : ''}`}
                />
              </button>
            )}
            <Search size={13} className="text-[var(--text-muted)] shrink-0" />
            <input
              ref={findInputRef}
              type="text"
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  closeFindBar();
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  stepFindMatch(e.shiftKey ? -1 : 1);
                }
              }}
              placeholder={isEn ? 'Find in page...' : 'Sayfada bul...'}
              className="w-44 bg-transparent border-none outline-none text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            <span className="text-[10.5px] font-mono-code tabular-nums text-[var(--text-muted)] min-w-[36px] text-right">
              {findQuery.trim()
                ? findMatchCount > 0
                  ? `${findActiveIndex + 1}/${findMatchCount}`
                  : '0/0'
                : ''}
            </span>
            <button
              type="button"
              onClick={() => stepFindMatch(-1)}
              disabled={findMatchCount === 0}
              className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] disabled:opacity-35 cursor-pointer"
              title={isEn ? 'Previous match (⇧↵)' : 'Önceki eşleşme (⇧↵)'}
            >
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              onClick={() => stepFindMatch(1)}
              disabled={findMatchCount === 0}
              className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] disabled:opacity-35 cursor-pointer"
              title={isEn ? 'Next match (↵)' : 'Sonraki eşleşme (↵)'}
            >
              <ArrowDown size={12} />
            </button>
            <button
              type="button"
              onClick={closeFindBar}
              className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              title={isEn ? 'Close (Esc)' : 'Kapat (Esc)'}
            >
              <X size={12} />
            </button>
          </div>

          {replaceOpen && !readOnly && (
            <div className="flex items-center gap-1.5 pt-1 border-t border-[var(--vsc-border)]">
              <span className="w-[16px] shrink-0" />
              <input
                ref={replaceInputRef}
                type="text"
                value={replaceQuery}
                onChange={(e) => setReplaceQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    closeFindBar();
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    replaceCurrentMatch();
                  }
                }}
                placeholder={isEn ? 'Replace with...' : 'Bununla değiştir...'}
                className="w-44 bg-transparent border-none outline-none text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
              <button
                type="button"
                onClick={replaceCurrentMatch}
                disabled={findMatchCount === 0}
                className="px-2 py-0.5 rounded border border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-primary)] disabled:opacity-35 cursor-pointer outline-none"
                title={isEn ? 'Replace current match (↵)' : 'Seçili eşleşmeyi değiştir (↵)'}
              >
                {isEn ? 'Replace' : 'Değiştir'}
              </button>
              <button
                type="button"
                onClick={replaceAllMatches}
                disabled={findMatchCount === 0}
                className="px-2 py-0.5 rounded bg-[var(--accent-soft)] hover:bg-[var(--accent)]/20 text-[11px] font-medium text-[var(--accent)] disabled:opacity-35 cursor-pointer outline-none"
                title={isEn ? 'Replace all matches' : 'Tüm eşleşmeleri değiştir'}
              >
                {isEn ? 'All' : 'Tümü'}
              </button>
            </div>
          )}
        </div>
      )}
      {mode === 'rich' ? (
        <div
          ref={scrollerRef}
          onPointerDown={handleScrollerPointerDown}
          onMouseMove={handleEditorMouseMove}
          onMouseLeave={() => {
            if (!blockMenuOpen) setHoveredBlock(null);
          }}
          className="kalem-page-scroller flex-1 overflow-y-auto overflow-x-hidden relative"
          onScroll={() => {
            if (bubble) setBubble(null);
          }}
        >
          {/* Persistent Document Ink Overlay (scroll-synced & center-column anchored) */}
          <InkLayer
            docKey={`note:${note.id}`}
            active={inkActive}
            settings={inkSettings}
            onUpdateSettings={updateInkSettings}
            onDeactivate={() => onSetInkActive?.(false)}
            onAutoActivate={() => onSetInkActive?.(true)}
            coordOrigin="center-x"
            hostRef={scrollerRef}
            onStrokeCountChange={reportInkStrokeCount}
          />

          {/* Top-right subtle VS Code "Edited X ago" + Page Style Menu (···) */}
          <div className="sticky top-2.5 right-3 z-20 flex justify-end items-start px-4 pointer-events-none h-0">
            <div className="flex items-center gap-2">
              {lastEditedAt > 0 && (
                <span
                  className="pointer-events-auto h-7 inline-flex items-center text-[11.5px] font-normal text-[var(--text-secondary)] select-none whitespace-nowrap tabular-nums leading-none"
                  title={formatEditedTooltip(
                    lastEditedAt,
                    locale,
                    typeof frontmatter.last_edited_by === 'string'
                      ? frontmatter.last_edited_by
                      : null
                  )}
                >
                  {formatEditedAgo(lastEditedAt, nowTick, locale)}
                </span>
              )}
              <div ref={pageMenuRef} className="relative pointer-events-auto">
                <button
                  type="button"
                  onClick={() => setShowPageMenu((v) => !v)}
                  style={{ boxShadow: 'var(--shadow-sm)' }}
                  className="w-7 h-7 rounded-[4px] border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]/95 hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer flex items-center justify-center"
                  title={locale === 'en' ? 'Page Style & Options' : 'Sayfa Stili ve Seçenekler'}
                >
                  <MoreHorizontal size={15} />
                </button>

              {showPageMenu && (
                <div
                  className="absolute right-0 top-8 w-60 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-3 text-xs space-y-2 z-40"
                  style={{ boxShadow: 'var(--shadow-lg)' }}
                >
                  <div className="space-y-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={smallText}
                      onClick={() => setSmallText((v) => !v)}
                      className="w-full flex items-center justify-between cursor-pointer outline-none"
                    >
                      <span className="text-[var(--text-primary)]">
                        {isEn ? 'Small text' : 'Küçük metin'}
                      </span>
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
                      <span className="text-[var(--text-primary)]">
                        {isEn ? 'Full width' : 'Tam genişlik'}
                      </span>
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
                    <button
                      type="button"
                      role="switch"
                      aria-checked={hideProperties}
                      onClick={() => setHideProperties((v) => !v)}
                      className="w-full flex items-center justify-between cursor-pointer outline-none"
                    >
                      <span className="text-[var(--text-primary)]">
                        {isEn ? 'Hide properties' : 'Özellikleri gizle'}
                      </span>
                      <span
                        className={`relative w-8 h-[18px] rounded-full transition-colors ${
                          hideProperties
                            ? 'bg-[var(--accent)]'
                            : 'bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)]'
                        }`}
                      >
                        <span
                          className={`absolute top-[2px] left-[2px] w-3 h-3 rounded-full transition-transform ${
                            hideProperties
                              ? 'translate-x-[14px] bg-[var(--accent-fg)]'
                              : 'translate-x-0 bg-[var(--text-muted)]'
                          }`}
                        />
                      </span>
                    </button>
                    {onToggleFavoriteNote && !note.id.startsWith('ext::') && (() => {
                      const isFav = favoriteNoteIds.includes(note.id);
                      return (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isFav}
                          onClick={() => {
                            onToggleFavoriteNote(note.id);
                            setShowPageMenu(false);
                          }}
                          className="w-full flex items-center justify-between cursor-pointer outline-none"
                        >
                          <span className="text-[var(--text-primary)]">
                            {isFav
                              ? isEn
                                ? 'Remove from Favorites'
                                : 'Favorilerden Çıkar'
                              : isEn
                                ? 'Add to Favorites'
                                : 'Favorilere Ekle'}
                          </span>
                          <span className="w-8 flex items-center justify-end">
                            <Star
                              size={15}
                              fill={isFav ? 'currentColor' : 'none'}
                              className={
                                isFav
                                  ? 'text-[var(--accent)]'
                                  : 'text-[var(--text-muted)]'
                              }
                            />
                          </span>
                        </button>
                      );
                    })()}
                  </div>

                  <div className="border-t border-[var(--vsc-border)] pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPageMenu(false);
                        cancelPendingSave();
                        onDelete(note.id);
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-[var(--crimson)] hover:bg-[var(--crimson-soft)] transition cursor-pointer"
                    >
                      <Trash2 size={13} />
                      {isEn ? 'Delete Page' : 'Sayfayı Sil'}
                    </button>
                  </div>
                </div>
              )}
              </div>
            </div>
          </div>

          {/* Signature Kalem Full-Bleed Cover Banner (The Met Top 100 / Gradient / Custom Image) */}
          {frontmatter.cover && (() => {
            const coverVal = String(frontmatter.cover);
            const isImgCover =
              coverVal.includes('/') ||
              coverVal.startsWith('http') ||
              coverVal.startsWith('data:');
            const metArtwork = isImgCover ? findMetCoverByUrl(coverVal) : undefined;
            const savedPos =
              typeof frontmatter.coverPosition === 'number'
                ? Math.min(100, Math.max(0, frontmatter.coverPosition))
                : 50;
            const displayPos = repositioningCover ? coverPosDraft : savedPos;
            const savedHeight =
              typeof frontmatter.coverHeight === 'number' &&
              Number.isFinite(frontmatter.coverHeight)
                ? Math.min(680, Math.max(180, Math.round(frontmatter.coverHeight)))
                : null;
            const resolvedHeightStyle: React.CSSProperties =
              coverHeightDraft !== null
                ? { height: `${coverHeightDraft}px` }
                : savedHeight !== null
                  ? { height: `${savedHeight}px` }
                  : compact
                    ? { height: '200px' }
                    : { height: 'clamp(220px, 28vh, 320px)' };

            return (
              <div
                data-cover-hero="true"
                style={resolvedHeightStyle}
                onPointerDown={(e) => {
                  if (!repositioningCover || !isImgCover) return;
                  e.preventDefault();
                  const startY = e.clientY;
                  const startPos = coverPosDraft;
                  const boxH = Math.max(180, e.currentTarget.clientHeight || 340);
                  const onMove = (ev: PointerEvent) => {
                    const deltaPct = ((startY - ev.clientY) / boxH) * 100;
                    setCoverPosDraft(Math.round(Math.min(100, Math.max(0, startPos + deltaPct))));
                  };
                  const onUp = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                  };
                  window.addEventListener('pointermove', onMove);
                  window.addEventListener('pointerup', onUp);
                }}
                className={`group/cover w-full relative overflow-hidden ${
                  isImgCover ? 'bg-[var(--vsc-sidebar-bg)]' : `cover-${coverVal}`
                } ${repositioningCover ? 'cursor-ns-resize select-none' : ''}`}
              >
                {isImgCover && (
                  <img
                    src={resolveHdCoverUrl(resolveAssetUrl(coverVal))}
                    onError={(e) => {
                      const fallback = getFallbackCoverUrl(e.currentTarget.src);
                      if (fallback && e.currentTarget.src !== fallback) {
                        e.currentTarget.src = fallback;
                      }
                    }}
                    alt={
                      metArtwork
                        ? `${metArtwork.title} — ${metArtwork.artist}`
                        : isEn
                          ? 'Cover'
                          : 'Kapak'
                    }
                    draggable={false}
                    style={{ objectPosition: `center ${displayPos}%` }}
                    className="w-full h-full object-cover"
                  />
                )}

                {/* Subtle top edge scrim only (keeps bottom edge 100% crisp) */}
                {isImgCover && (
                  <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/28 to-transparent pointer-events-none" />
                )}

                {/* Repositioning guidance pill */}
                {repositioningCover && (
                  <div className="absolute inset-0 bg-black/20 flex items-center justify-center pointer-events-none">
                    <span
                      style={{ boxShadow: 'var(--shadow-md)' }}
                      className="px-3 py-1 rounded-[4px] border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]/95 text-[var(--text-primary)] text-xs"
                    >
                      {isEn
                        ? 'Drag up or down to reposition cover'
                        : 'Kapağı konumlandırmak için yukarı / aşağı sürükle'}
                    </span>
                  </div>
                )}

                {/* Bottom-Right Stack: Artwork Info directly above Cover Action Controls */}
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  className={`absolute bottom-3 right-5 z-20 flex flex-col items-end gap-1 max-w-[min(85%,560px)] transition ${
                    repositioningCover || coverHeightDraft !== null
                      ? 'opacity-100'
                      : 'opacity-0 group-hover/cover:opacity-100'
                  }`}
                >
                  {metArtwork && !repositioningCover && (() => {
                    const artworkDate = isEn
                      ? metArtwork.dateEn || metArtwork.date
                      : metArtwork.date;
                    return (
                      <div
                        style={{
                          textShadow:
                            '0 1px 3px rgba(0, 0, 0, 0.9), 0 2px 10px rgba(0, 0, 0, 0.65)',
                        }}
                        className="max-w-full px-1 text-[11px] leading-snug text-right pointer-events-none space-y-0.5 select-none"
                      >
                        {artworkDate && (
                          <div className="text-[10.5px] font-mono-code text-white/80 truncate">
                            {artworkDate}
                          </div>
                        )}
                        {metArtwork.artist && (
                          <div className="text-white/90 truncate">
                            {metArtwork.artist}
                          </div>
                        )}
                        <div className="font-medium text-white truncate">
                          {metArtwork.title}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Cover Action Controls (VS Code Toolbar, Resize Grip on Far Left) */}
                  <div
                    style={{ boxShadow: 'var(--shadow-md)' }}
                    className="inline-flex items-center gap-0 p-0.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]/95 text-[var(--text-secondary)]"
                  >
                  {repositioningCover ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          handleFrontmatterChange({
                            ...frontmatter,
                            coverPosition: coverPosDraft,
                          });
                          setRepositioningCover(false);
                        }}
                        className="px-2 py-0.5 rounded-[3px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer transition"
                      >
                        {isEn ? 'Save' : 'Kaydet'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCoverPosDraft(savedPos);
                          setRepositioningCover(false);
                        }}
                        className="px-1.5 py-0.5 rounded-[3px] hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[11px] cursor-pointer transition"
                      >
                        {isEn ? 'Cancel' : 'İptal'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        role="separator"
                        aria-orientation="horizontal"
                        title={
                          isEn
                            ? 'Drag up or down to resize cover height (double-click to reset)'
                            : 'Kapak yüksekliğini ayarlamak için yukarı/aşağı sürükle (çift tıkla sıfırla)'
                        }
                        onPointerDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const coverEl = e.currentTarget.closest(
                            '[data-cover-hero="true"]'
                          ) as HTMLElement | null;
                          const startY = e.clientY;
                          const startH = coverEl
                            ? coverEl.getBoundingClientRect().height
                            : 280;
                          let latestH = Math.round(startH);
                          setCoverHeightDraft(latestH);

                          const onMove = (ev: PointerEvent) => {
                            latestH = Math.round(
                              Math.min(680, Math.max(180, startH + (ev.clientY - startY)))
                            );
                            setCoverHeightDraft(latestH);
                          };
                          const onUp = () => {
                            window.removeEventListener('pointermove', onMove);
                            window.removeEventListener('pointerup', onUp);
                            setCoverHeightDraft(null);
                            handleFrontmatterChange({
                              ...frontmatter,
                              coverHeight: latestH,
                            });
                          };
                          window.addEventListener('pointermove', onMove);
                          window.addEventListener('pointerup', onUp);
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          const next = { ...frontmatter };
                          delete next.coverHeight;
                          handleFrontmatterChange(next);
                          setCoverHeightDraft(null);
                        }}
                        className={`inline-flex items-center gap-1 px-1 py-0.5 rounded-[3px] text-[11px] cursor-ns-resize transition select-none ${
                          coverHeightDraft !== null
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <GripVertical size={12} />
                        {coverHeightDraft !== null && (
                          <span className="font-mono-code text-[10px] tabular-nums">
                            {coverHeightDraft}px
                          </span>
                        )}
                      </button>
                      <span className="w-px h-3 bg-[var(--vsc-border)] mx-0.5 shrink-0" />
                      {isImgCover && (
                        <button
                          type="button"
                          onClick={() => {
                            setCoverPosDraft(savedPos);
                            setRepositioningCover(true);
                            setShowCoverPicker(false);
                          }}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] text-[11px] cursor-pointer transition"
                        >
                          <MoveVertical size={10.5} />
                          <span>{isEn ? 'Reposition' : 'Konumlandır'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setShowCoverPicker((v) => !v);
                          setShowEmojiPicker(false);
                        }}
                        className="px-1.5 py-0.5 rounded-[3px] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] text-[11px] cursor-pointer transition"
                      >
                        {isEn ? 'Change' : 'Değiştir'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...frontmatter };
                          delete next.cover;
                          delete next.coverPosition;
                          delete next.coverHeight;
                          handleFrontmatterChange(next);
                          setRepositioningCover(false);
                          setCoverHeightDraft(null);
                        }}
                        className="px-1.5 py-0.5 rounded-[3px] text-[var(--text-muted)] hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] text-[11px] cursor-pointer transition"
                      >
                        {isEn ? 'Remove' : 'Kaldır'}
                      </button>
                    </>
                  )}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Centered Kalem Page Column */}
          <div
            className={`mx-auto pb-36 transition-all duration-200 ${
              compact
                ? 'px-12 max-w-none'
                : `px-12 sm:px-20 ${fullWidth ? 'max-w-[1140px]' : 'max-w-[780px]'}`
            } ${frontmatter.cover ? 'pt-0' : compact ? 'pt-8' : 'pt-14'}`}
          >
            {/* Page Header Block (Pure Kalem Hero Icon + Hover Actions + Bold Title) */}
            <div ref={headerRef} data-ink-anchor="note:header" className="group/header relative">
              {(() => {
                const iconStr = frontmatter.icon ? String(frontmatter.icon) : '';
                const isImageIcon =
                  iconStr.startsWith('_assets/') ||
                  iconStr.startsWith('http://') ||
                  iconStr.startsWith('https://') ||
                  iconStr.startsWith('data:') ||
                  iconStr.startsWith('kalem-asset:') ||
                  iconStr.startsWith('terracota-asset:');
                const isEmojiIcon =
                  Boolean(iconStr) &&
                  !isImageIcon &&
                  !iconStr.startsWith('ms:') &&
                  /\p{Extended_Pictographic}/u.test(iconStr);

                const heroBoxSize = compact ? 72 : 96;
                const heroGlyphSize = isImageIcon
                  ? heroBoxSize
                  : isEmojiIcon
                    ? compact
                      ? 66
                      : 86
                    : compact
                      ? 56
                      : 74;

                const headerControls = (
                  <div className="w-fit flex items-center gap-0.5 h-6 text-[11.5px] leading-none text-[var(--text-muted)] opacity-0 group-hover/header:opacity-100 focus-within:opacity-100 transition-opacity pointer-events-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setShowEmojiPicker((v) => !v);
                        setShowCoverPicker(false);
                      }}
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md hover:bg-[var(--kalem-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
                    >
                      <Smile size={12} />
                      <span>
                        {frontmatter.icon
                          ? isEn
                            ? 'Change icon'
                            : 'İkonu değiştir'
                          : isEn
                            ? 'Add icon'
                            : 'İkon ekle'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCoverPicker((v) => !v);
                        setShowEmojiPicker(false);
                      }}
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md hover:bg-[var(--kalem-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
                    >
                      <ImageIcon size={12} />
                      <span>
                        {frontmatter.cover
                          ? isEn
                            ? 'Change cover'
                            : 'Kapağı değiştir'
                          : isEn
                            ? 'Add cover'
                            : 'Kapak ekle'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHideProperties(false);
                        setForcePropertyMenu((v) => !v);
                        setShowEmojiPicker(false);
                        setShowCoverPicker(false);
                      }}
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md hover:bg-[var(--kalem-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
                    >
                      <Plus size={12} />
                      <span>{isEn ? 'Add property' : 'Özellik ekle'}</span>
                    </button>
                  </div>
                );

                if (frontmatter.icon) {
                  return (
                    <div
                      className={`relative z-10 ${
                        frontmatter.cover
                          ? compact
                            ? '-mt-[36px] pointer-events-none'
                            : '-mt-[48px] pointer-events-none'
                          : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setShowEmojiPicker((v) => !v);
                          setShowCoverPicker(false);
                        }}
                        style={{ width: heroBoxSize, height: heroBoxSize }}
                        className="pointer-events-auto rounded-lg bg-transparent hover:bg-[var(--kalem-hover)]/45 transition cursor-pointer select-none inline-flex items-center justify-center text-[var(--text-primary)] overflow-hidden shrink-0"
                        title={isEn ? 'Change icon' : 'İkonu değiştir'}
                      >
                        <AppIcon
                          icon={iconStr}
                          fallback={getNoteFallbackIcon(note)}
                          size={heroGlyphSize}
                          strokeWidth={1.5}
                          className={isImageIcon ? 'drop-shadow-sm' : ''}
                        />
                      </button>
                      <div className="mt-2 mb-1">{headerControls}</div>
                    </div>
                  );
                }

                return (
                  <div className={frontmatter.cover ? 'mt-5 mb-1' : '-mt-6 mb-1'}>
                    {headerControls}
                  </div>
                );
              })()}

              {/* Unified Material Icon / Emoji / Upload Picker Popover */}
              {showEmojiPicker && (
                <div className="absolute left-0 top-full z-40 mt-1">
                  <IconPickerPopover
                    currentIcon={frontmatter.icon ? String(frontmatter.icon) : undefined}
                    onSelect={(iconValue) => {
                      handleFrontmatterChange({ ...frontmatter, icon: iconValue });
                      setShowEmojiPicker(false);
                    }}
                    onClear={() => {
                      const next = { ...frontmatter };
                      delete next.icon;
                      handleFrontmatterChange(next);
                      setShowEmojiPicker(false);
                    }}
                  />
                </div>
              )}

              {/* The Met Top 100 / Gradient / Upload Cover Picker Popover */}
              {showCoverPicker && (
                <div className="absolute left-0 top-full z-40 mt-1">
                  <CoverPickerPopover
                    currentCover={frontmatter.cover ? String(frontmatter.cover) : undefined}
                    onSelect={(coverValue) => {
                      handleFrontmatterChange({
                        ...frontmatter,
                        cover: coverValue,
                        coverPosition: 50,
                      });
                      setShowCoverPicker(false);
                    }}
                    onClear={() => {
                      const next = { ...frontmatter };
                      delete next.cover;
                      delete next.coverPosition;
                      delete next.coverHeight;
                      handleFrontmatterChange(next);
                      setShowCoverPicker(false);
                    }}
                  />
                </div>
              )}

              {/* Pure Kalem Large Bold Page Title (clickable inline links + @ and [[]] autocomplete) */}
              {!titleFocused && hasInlineLinks(titleInput) ? (
                <div
                  onClick={() => {
                    if (readOnly) return;
                    setTitleFocused(true);
                    requestAnimationFrame(() => {
                      const el = titleInputRef.current;
                      if (el) {
                        el.focus();
                        el.setSelectionRange(el.value.length, el.value.length);
                      }
                    });
                  }}
                  className={`terracota-display-title block w-full whitespace-pre-wrap break-words font-extrabold leading-[0.98] pt-[0.04em] pb-[0.12em] tracking-[-0.045em] text-[var(--text-primary)] mb-4 ${
                    readOnly ? '' : 'cursor-text'
                  } ${
                    compact
                      ? smallText
                        ? 'text-[32px]'
                        : 'text-[38px]'
                      : smallText
                        ? 'text-[42px]'
                        : 'text-[52px]'
                  }`}
                >
                  <InlineLinkedText
                    text={titleInput}
                    iconSize={compact ? 22 : 26}
                  />
                </div>
              ) : (
                <textarea
                  ref={titleInputRef}
                  rows={1}
                  readOnly={readOnly}
                  value={titleInput}
                  onFocus={() => setTitleFocused(true)}
                  onChange={(e) => {
                    if (readOnly) return;
                    const nextVal = e.target.value.replace(/\r?\n/g, ' ');
                    setTitleInput(nextVal);
                    titleAutocomplete.syncFromInput(nextVal, e.target.selectionStart);
                  }}
                  onSelect={(e) => {
                    if (!readOnly && titleFocused) {
                      titleAutocomplete.syncFromInput(
                        e.currentTarget.value,
                        e.currentTarget.selectionStart
                      );
                    }
                  }}
                  onBlur={() => {
                    if (titleAutocomplete.pickingRef.current) return;
                    titleAutocomplete.dismiss();
                    setTitleFocused(false);
                    if (!readOnly) void commitTitleRename();
                  }}
                  onKeyDown={(e) => {
                    if (readOnly) return;
                    if (titleAutocomplete.handleKeyDown(e)) return;
                    const focusBodySafely = () => {
                      if (!editor || editor.isDestroyed) return;
                      const tr = createFocusBodyStartTransaction(editor.state);
                      if (tr) {
                        editor.view.dispatch(tr);
                      }
                      editor.view.focus();
                    };
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.currentTarget.blur();
                      focusBodySafely();
                      return;
                    }
                    if (e.key === 'ArrowDown') {
                      const el = e.currentTarget;
                      const atEnd =
                        el.selectionStart === el.selectionEnd &&
                        el.selectionStart === el.value.length;
                      const computed = window.getComputedStyle(el);
                      const lineHeight = parseFloat(computed.lineHeight) || 51;
                      const isSingleLine = el.scrollHeight <= lineHeight * 1.65;
                      if (atEnd || isSingleLine) {
                        e.preventDefault();
                        el.blur();
                        focusBodySafely();
                      }
                    }
                  }}
                  placeholder="New Page"
                  className={`terracota-display-title block w-full bg-transparent border-none outline-none resize-none overflow-hidden whitespace-pre-wrap break-words font-extrabold leading-[0.98] pt-[0.04em] pb-[0.12em] tracking-[-0.045em] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] mb-4 ${
                    compact
                      ? smallText
                        ? 'text-[32px]'
                        : 'text-[38px]'
                      : smallText
                        ? 'text-[42px]'
                        : 'text-[52px]'
                  }`}
                />
              )}
              <InlineLinkAutocompleteMenu
                trigger={titleAutocomplete.trigger}
                choices={titleAutocomplete.choices}
                selectedIndex={titleAutocomplete.selectedIndex}
                anchorRect={titleAutocomplete.anchorRect}
                onSelect={titleAutocomplete.applyChoice}
                onHoverIndex={titleAutocomplete.setSelectedIndex}
              />
            </div>

            {/* Borderless Properties Table (unified with BasePropertyCell; hidden when hideProperties is enabled) */}
            {!hideProperties && (
              <div data-ink-anchor="note:properties">
                <PropertiesBar
                  note={note}
                  frontmatter={frontmatter}
                  forceShowAddMenu={forcePropertyMenu}
                  hideEmpty={hideEmptyProperties}
                  onCloseForceAddMenu={() => setForcePropertyMenu(false)}
                  onChange={handleFrontmatterChange}
                  onSelectTag={onSelectTag}
                />
              </div>
            )}

            {/* Pure Kalem Block Editor with Left-Gutter (+ and ⋮⋮) Handle */}
            <div
              ref={editorContainerRef}
              className={`terracota-editor relative ${smallText ? 'kalem-small-text' : ''}`}
            >
              {/* Kalem-style Translucent Block Selection Overlays (renders cleanly on top of text, images, code, callouts & tables) */}
              {selectedBlockOverlays.length > 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-20"
                >
                  {selectedBlockOverlays.map((box) => (
                    <div
                      key={box.index}
                      className="absolute rounded-[6px] transition-[opacity,background-color] duration-75"
                      style={{
                        top: box.isCard ? box.top : box.top - 2,
                        left: box.isCard ? box.left : box.left - 8,
                        width: box.isCard ? box.width : box.width + 16,
                        height: box.isCard ? box.height : box.height + 4,
                        backgroundColor:
                          'color-mix(in srgb, var(--accent) 20%, transparent)',
                        boxShadow:
                          'inset 0 0 0 1px color-mix(in srgb, var(--accent) 42%, transparent)',
                      }}
                    />
                  ))}
                </div>
              )}
              {/* Kalem Left-Margin Floating Block Controls */}
              {hoveredBlock && (
                <div
                  data-block-handle="true"
                  className="absolute flex items-center gap-0.5 pr-1 z-30 transition-[top,opacity] duration-75"
                  style={{ top: hoveredBlock.top, left: hoveredBlock.left }}
                >
                  <button
                    type="button"
                    onClick={handleInsertBlockBelow}
                    title={isEn ? 'Add block below (/)' : 'Altına blok ekle (/)'}
                    className="w-5 h-6 rounded hover:bg-[var(--kalem-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
                  >
                    <Plus size={14} />
                  </button>
                  <div ref={blockMenuRef} className="relative">
                    <button
                      type="button"
                      onPointerDown={handleGripPointerDown}
                      onClick={(ev) => {
                        if (suppressNextHandleClickRef.current) {
                          suppressNextHandleClickRef.current = false;
                          return;
                        }
                        if (!hoveredBlock) return;
                        ev.stopPropagation();
                        const idx = hoveredBlock.index;

                        if (ev.shiftKey || ev.metaKey || ev.ctrlKey) {
                          editor?.commands.blur();
                          window.getSelection()?.removeAllRanges();
                          setBubble(null);
                          setActiveTable(null);
                          setBlockMenuOpen(false);
                          setTurnIntoOpen(false);
                          setBlockColorOpen(false);
                          setSelectedBlockIndices((prev) => {
                            if (ev.shiftKey && prev.length > 0) {
                              const anchor = prev[0];
                              const lo = Math.min(anchor, idx);
                              const hi = Math.max(anchor, idx);
                              const range: number[] = [];
                              for (let i = lo; i <= hi; i++) range.push(i);
                              return range;
                            }
                            return prev.includes(idx)
                              ? prev.filter((x) => x !== idx)
                              : [...prev, idx].sort((a, b) => a - b);
                          });
                          return;
                        }

                        if (blockMenuOpen) {
                          closeBlockMenu();
                          return;
                        }

                        editor?.commands.blur();
                        window.getSelection()?.removeAllRanges();
                        setBubble(null);
                        setActiveTable(null);
                        setSelectedBlockIndices((prev) =>
                          prev.length > 1 && prev.includes(idx) ? prev : [idx]
                        );
                        setBlockMenuOpen(true);
                        setTurnIntoOpen(false);
                        setBlockColorOpen(false);
                      }}
                      title={
                        isEn
                          ? 'Drag to move · Click to select & open menu (Delete: ⌫)'
                          : 'Sürükleyerek taşı · Tıklayarak seç ve menüyü aç (Sil: ⌫)'
                      }
                      className="w-5 h-6 rounded hover:bg-[var(--kalem-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-grab active:cursor-grabbing outline-none"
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
                              <span>{isEn ? 'Turn into' : 'Dönüştür'}</span>
                            </span>
                            <ChevronRight
                              size={12}
                              className="text-[var(--text-muted)]"
                            />
                          </button>

                          {turnIntoOpen && (
                            <div
                              className="absolute left-full top-0 ml-1 w-52 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-xs z-50"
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
                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <span className="flex items-center gap-2">
                                  <Type size={13} className="text-[var(--text-secondary)]" />
                                  {isEn ? 'Text' : 'Metin'}
                                </span>
                                <span className="text-[10px] opacity-55 font-mono">⌘⌥0</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleHeading({ level: 1 }).run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <span className="flex items-center gap-2">
                                  <Heading1 size={13} className="text-[var(--text-secondary)]" />
                                  {isEn ? 'Heading 1' : 'Başlık 1'}
                                </span>
                                <span className="text-[10px] opacity-55 font-mono">⌘⌥1</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleHeading({ level: 2 }).run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <span className="flex items-center gap-2">
                                  <Heading2 size={13} className="text-[var(--text-secondary)]" />
                                  {isEn ? 'Heading 2' : 'Başlık 2'}
                                </span>
                                <span className="text-[10px] opacity-55 font-mono">⌘⌥2</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleHeading({ level: 3 }).run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <span className="flex items-center gap-2">
                                  <Heading3 size={13} className="text-[var(--text-secondary)]" />
                                  {isEn ? 'Heading 3' : 'Başlık 3'}
                                </span>
                                <span className="text-[10px] opacity-55 font-mono">⌘⌥3</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleTaskList().run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <span className="flex items-center gap-2">
                                  <CheckSquare size={13} className="text-[var(--text-secondary)]" />
                                  {isEn ? 'To-do list' : 'Yapılacaklar'}
                                </span>
                                <span className="text-[10px] opacity-55 font-mono">⌘⌥4</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleBulletList().run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <span className="flex items-center gap-2">
                                  <List size={13} className="text-[var(--text-secondary)]" />
                                  {isEn ? 'Bulleted list' : 'Madde Listesi'}
                                </span>
                                <span className="text-[10px] opacity-55 font-mono">⌘⌥5</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleOrderedList().run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <span className="flex items-center gap-2">
                                  <ListOrdered size={13} className="text-[var(--text-secondary)]" />
                                  {isEn ? 'Numbered list' : 'Numaralı Liste'}
                                </span>
                                <span className="text-[10px] opacity-55 font-mono">⌘⌥6</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().turnIntoToggle().run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <span className="flex items-center gap-2">
                                  <ChevronRightSquare size={13} className="text-[var(--text-secondary)]" />
                                  {isEn ? 'Toggle list' : 'Toggle Bloğu'}
                                </span>
                                <span className="text-[10px] opacity-55 font-mono">⌘⌥7</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleCodeBlock().run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <span className="flex items-center gap-2">
                                  <Code size={13} className="text-[var(--text-secondary)]" />
                                  {isEn ? 'Code block' : 'Kod Bloğu'}
                                </span>
                                <span className="text-[10px] opacity-55 font-mono">⌘⌥8</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().toggleBlockquote().run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <span className="flex items-center gap-2">
                                  <Quote size={13} className="text-[var(--text-secondary)]" />
                                  {isEn ? 'Quote' : 'Alıntı'}
                                </span>
                                <span className="text-[10px] opacity-55 font-mono">⌘⌥9</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (focusHoveredBlock()) {
                                    editor.chain().focus().setCallout({ calloutType: 'note', title: '' }).run();
                                    closeBlockMenu();
                                  }
                                }}
                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                              >
                                <span className="flex items-center gap-2">
                                  <Flame size={13} className="text-[var(--text-secondary)]" />
                                  Callout
                                </span>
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
                              {isEn ? 'Color' : 'Renk'}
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
                                  (blockNode?.attrs?.blockColor as KalemColorId | null) ||
                                  'default';
                                const activeBg =
                                  (blockNode?.attrs?.blockBg as KalemColorId | null) ||
                                  'default';
                                return (
                                  <KalemColorPickerContent
                                    activeTextColor={activeFg}
                                    activeBgColor={activeBg}
                                    onPickText={(c) => {
                                      lastColorRef.current = { kind: 'text', color: c };
                                      editor
                                        .chain()
                                        .focus()
                                        .setBlockColorAtPos(hoveredBlock.pos, c)
                                        .run();
                                      closeBlockMenu();
                                    }}
                                    onPickBg={(bg) => {
                                      lastColorRef.current = { kind: 'bg', color: bg };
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
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                        >
                          <span className="flex items-center gap-2">
                            <ArrowUp size={13} className="text-[var(--text-secondary)]" />
                            {isEn ? 'Move up' : 'Yukarı Taşı'}
                          </span>
                          <span className="text-[10px] opacity-55 font-mono">⌘⇧↑</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveBlock('down')}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                        >
                          <span className="flex items-center gap-2">
                            <ArrowDown size={13} className="text-[var(--text-secondary)]" />
                            {isEn ? 'Move down' : 'Aşağı Taşı'}
                          </span>
                          <span className="text-[10px] opacity-55 font-mono">⌘⇧↓</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleDuplicateBlock}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                        >
                          <span className="flex items-center gap-2">
                            <Copy size={13} className="text-[var(--text-secondary)]" />
                            {isEn ? 'Duplicate' : 'Çoğalt'}
                          </span>
                          <span className="text-[10px] opacity-55 font-mono">⌘D</span>
                        </button>
                        <div className="my-1 border-t border-[var(--vsc-border)]" />
                        <button
                          type="button"
                          onClick={handleDeleteBlock}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--crimson-soft)] text-[var(--crimson)] cursor-pointer outline-none"
                        >
                          <span className="flex items-center gap-2">
                            <Trash2 size={13} /> {isEn ? 'Delete' : 'Sil'}
                          </span>
                          <span className="text-[10px] opacity-65 font-mono">⌫</span>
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

              {/* Floating Markdown Table Controls + Kalem Quick-Add Row/Column Strips */}
              {activeTable && editor && !dragState && (
                <>
                  {!bubble && (
                    <div
                      data-table-toolbar="true"
                      onMouseDown={(e) => e.preventDefault()}
                      style={{
                        top: Math.max(4, activeTable.top - 38),
                        left: activeTable.left,
                        boxShadow: 'var(--shadow-md)',
                      }}
                      className="absolute z-30 flex items-center gap-0.5 px-1.5 py-1 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-[var(--text-secondary)] select-none max-w-full overflow-x-auto"
                    >
                      {/* Row Actions */}
                      <button
                        type="button"
                        onClick={() => {
                          editor.chain().focus().addRowBefore().run();
                          window.requestAnimationFrame(() => syncActiveTableOverlay(editor));
                        }}
                        title={isEn ? 'Add row above' : 'Üste satır ekle'}
                        className="p-1 rounded hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
                      >
                        <BetweenHorizontalEnd size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          editor.chain().focus().addRowAfter().run();
                          window.requestAnimationFrame(() => syncActiveTableOverlay(editor));
                        }}
                        title={isEn ? 'Add row below' : 'Alta satır ekle'}
                        className="p-1 rounded hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
                      >
                        <BetweenHorizontalStart size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          editor.chain().focus().deleteRow().run();
                          window.requestAnimationFrame(() => syncActiveTableOverlay(editor));
                        }}
                        title={isEn ? 'Delete row' : 'Satırı sil'}
                        className="p-1 rounded hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] cursor-pointer transition flex items-center gap-0.5"
                      >
                        <Rows3 size={12} />
                        <X size={9} />
                      </button>

                      <div className="w-px h-3.5 bg-[var(--vsc-border-strong)] mx-1 shrink-0" />

                      {/* Column Actions */}
                      <button
                        type="button"
                        onClick={() => {
                          editor.chain().focus().addColumnBefore().run();
                          window.requestAnimationFrame(() => syncActiveTableOverlay(editor));
                        }}
                        title={isEn ? 'Add column left' : 'Sola sütun ekle'}
                        className="p-1 rounded hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
                      >
                        <BetweenVerticalEnd size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          editor.chain().focus().addColumnAfter().run();
                          window.requestAnimationFrame(() => syncActiveTableOverlay(editor));
                        }}
                        title={isEn ? 'Add column right' : 'Sağa sütun ekle'}
                        className="p-1 rounded hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
                      >
                        <BetweenVerticalStart size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          editor.chain().focus().deleteColumn().run();
                          window.requestAnimationFrame(() => syncActiveTableOverlay(editor));
                        }}
                        title={isEn ? 'Delete column' : 'Sütunu sil'}
                        className="p-1 rounded hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] cursor-pointer transition flex items-center gap-0.5"
                      >
                        <Columns3 size={12} />
                        <X size={9} />
                      </button>

                      <div className="w-px h-3.5 bg-[var(--vsc-border-strong)] mx-1 shrink-0" />

                      {/* Column Alignment (persisted as GFM :--- / :---: / ---:) */}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveColumnAlignment(
                            editor,
                            activeTable.align === 'left' ? null : 'left'
                          );
                          window.requestAnimationFrame(() => syncActiveTableOverlay(editor));
                        }}
                        title={isEn ? 'Align column left' : 'Sütunu sola hizala'}
                        className={`p-1 rounded cursor-pointer transition ${
                          activeTable.align === 'left'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <AlignLeft size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveColumnAlignment(
                            editor,
                            activeTable.align === 'center' ? null : 'center'
                          );
                          window.requestAnimationFrame(() => syncActiveTableOverlay(editor));
                        }}
                        title={isEn ? 'Center column' : 'Sütunu ortala'}
                        className={`p-1 rounded cursor-pointer transition ${
                          activeTable.align === 'center'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <AlignCenter size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveColumnAlignment(
                            editor,
                            activeTable.align === 'right' ? null : 'right'
                          );
                          window.requestAnimationFrame(() => syncActiveTableOverlay(editor));
                        }}
                        title={isEn ? 'Align column right' : 'Sütunu sağa hizala'}
                        className={`p-1 rounded cursor-pointer transition ${
                          activeTable.align === 'right'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <AlignRight size={13} />
                      </button>

                      <div className="w-px h-3.5 bg-[var(--vsc-border-strong)] mx-1 shrink-0" />

                      {/* Header Row Toggle */}
                      <button
                        type="button"
                        onClick={() => {
                          editor.chain().focus().toggleHeaderRow().run();
                          window.requestAnimationFrame(() => syncActiveTableOverlay(editor));
                        }}
                        title={isEn ? 'Toggle header row' : 'Başlık satırını aç/kapat'}
                        className={`p-1 rounded cursor-pointer transition ${
                          activeTable.hasHeaderRow
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <PanelTop size={13} />
                      </button>

                      {/* Merge / Split Cells when applicable */}
                      {activeTable.canMerge && (
                        <button
                          type="button"
                          onClick={() => {
                            editor.chain().focus().mergeCells().run();
                            window.requestAnimationFrame(() => syncActiveTableOverlay(editor));
                          }}
                          title={isEn ? 'Merge selected cells' : 'Seçili hücreleri birleştir'}
                          className="p-1 rounded hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
                        >
                          <TableCellsMerge size={13} />
                        </button>
                      )}
                      {activeTable.canSplit && (
                        <button
                          type="button"
                          onClick={() => {
                            editor.chain().focus().splitCell().run();
                            window.requestAnimationFrame(() => syncActiveTableOverlay(editor));
                          }}
                          title={isEn ? 'Split cell' : 'Hücreyi böl'}
                          className="p-1 rounded hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
                        >
                          <TableCellsSplit size={13} />
                        </button>
                      )}

                      <div className="w-px h-3.5 bg-[var(--vsc-border-strong)] mx-1 shrink-0" />

                      {/* Delete Table */}
                      <button
                        type="button"
                        onClick={() => {
                          editor.chain().focus().deleteTable().run();
                          setActiveTable(null);
                        }}
                        title={isEn ? 'Delete table' : 'Tabloyu sil'}
                        className="p-1 rounded hover:bg-[var(--crimson-soft)] hover:text-[var(--crimson)] cursor-pointer transition"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}

                  {/* Kalem-style Quick Add Row Strip (Bottom) */}
                  <button
                    type="button"
                    data-table-quick-add="row"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      appendTableRowAtEnd(editor);
                      window.requestAnimationFrame(() => syncActiveTableOverlay(editor));
                    }}
                    style={{
                      top: activeTable.top + activeTable.height + 3,
                      left: activeTable.left,
                      width: activeTable.width,
                    }}
                    title={isEn ? 'Add new row' : 'Yeni satır ekle'}
                    className="absolute z-20 h-4 rounded-md border border-transparent bg-[var(--kalem-hover)]/60 hover:bg-[var(--vsc-hover)] hover:border-[var(--vsc-border)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Plus size={11} />
                  </button>

                  {/* Kalem-style Quick Add Column Strip (Right) */}
                  <button
                    type="button"
                    data-table-quick-add="col"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      appendTableColumnAtEnd(editor);
                      window.requestAnimationFrame(() => syncActiveTableOverlay(editor));
                    }}
                    style={{
                      top: activeTable.top,
                      left: activeTable.left + activeTable.width + 2,
                      height: activeTable.height,
                    }}
                    title={isEn ? 'Add new column' : 'Yeni sütun ekle'}
                    className="absolute z-20 w-4 rounded-md border border-transparent bg-[var(--kalem-hover)]/60 hover:bg-[var(--vsc-hover)] hover:border-[var(--vsc-border)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Plus size={11} />
                  </button>
                </>
              )}

              <EditorContent editor={editor} />
            </div>
          </div>
        </div>
      ) : (
        /* VS Code Monospace Raw Markdown Source View (no Ink Overlay on raw source) */
        <div
          ref={sourceContainerRef}
          className="flex-1 flex flex-col p-6 overflow-hidden relative"
        >
          <div className="text-[11px] font-mono-code text-[var(--text-muted)] mb-2 flex items-center justify-between">
            <span>
              {isEn
                ? 'YAML Frontmatter + Markdown Source'
                : 'YAML Frontmatter + Markdown Kaynağı'}
            </span>
            <span>{note.path}</span>
          </div>
          <textarea
            ref={sourceTextareaRef}
            readOnly={readOnly}
            value={rawText}
            onChange={(e) => {
              if (readOnly) return;
              setRawText(e.target.value);
              scheduleRawSave(e.target.value);
            }}
            spellCheck={false}
            className="flex-1 w-full p-5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] font-mono-code text-[13.5px] leading-relaxed text-[var(--text-primary)] outline-none focus:border-[var(--accent)] resize-none"
          />
        </div>
      )}

      {/* Pure Kalem Floating Selection Bubble Toolbar */}
      {!readOnly && mode === 'rich' && bubble && editor && (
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
                  const href = normalizeLinkInputHref(raw);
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
              <LinkTypeIcon
                href={linkUrlInput.trim() || 'https://'}
                size={13}
                className="text-[var(--accent)] shrink-0 ml-0.5"
              />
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
                placeholder={isEn ? 'https://… or #section' : 'https://… veya #başlık'}
                className="w-48 px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] focus:border-[var(--accent)] text-xs text-[var(--text-primary)] outline-none"
              />
              <button
                type="submit"
                className="p-1 rounded text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer transition"
                title={isEn ? 'Apply Link' : 'Linki Uygula'}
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
                  title={isEn ? 'Remove Link' : 'Linki Kaldır'}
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
                title={isEn ? 'Cancel' : 'İptal'}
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
                title={isEn ? 'Heading 1 (⌘⌥1)' : 'Başlık 1 (⌘⌥1)'}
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
                title={isEn ? 'Heading 2 (⌘⌥2)' : 'Başlık 2 (⌘⌥2)'}
              >
                H2
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
                className={`px-1.5 py-1 rounded font-semibold cursor-pointer ${
                  editor.isActive('heading', { level: 3 })
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                }`}
                title={isEn ? 'Heading 3 (⌘⌥3)' : 'Başlık 3 (⌘⌥3)'}
              >
                H3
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
                title={isEn ? 'Bold (⌘B)' : 'Kalın (⌘B)'}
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
                title={isEn ? 'Italic (⌘I)' : 'İtalik (⌘I)'}
              >
                <Italic size={13} />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleUnderline().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('underline')
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                }`}
                title={isEn ? 'Underline (⌘U)' : 'Altı Çizili (⌘U)'}
              >
                <Underline size={13} />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleStrike().run()}
                className={`p-1.5 rounded cursor-pointer ${
                  editor.isActive('strike')
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                }`}
                title={isEn ? 'Strikethrough (⌘⇧S)' : 'Üstü Çizili (⌘⇧S)'}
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
                title={isEn ? 'Inline Code (⌘E)' : 'Satır İçi Kod (⌘E)'}
              >
                <Code size={13} />
              </button>
              {/* Kalem Text & Background Color Picker Button (Icon-only) */}
              <div className="relative">
                {(() => {
                  const activeTextColor =
                    (editor.getAttributes('textColor')?.color as KalemColorId | undefined) ||
                    'default';
                  const activeBgColor =
                    (editor.getAttributes('textBg')?.bg as KalemColorId | undefined) ||
                    'default';
                  const fgDef = KALEM_COLORS.find((c) => c.id === activeTextColor);
                  const bgDef = KALEM_COLORS.find((c) => c.id === activeBgColor);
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
                        title={isEn ? 'Text & Background Color' : 'Metin ve Arka Plan Rengi'}
                        aria-label={isEn ? 'Text & Background Color' : 'Metin ve Arka Plan Rengi'}
                      >
                        A
                      </button>

                      {bubbleColorOpen && (
                        <div
                          style={{ boxShadow: 'var(--shadow-lg)' }}
                          className="absolute left-1/2 -translate-x-1/2 top-full mt-2 w-56 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-2.5 z-50"
                        >
                          <KalemColorPickerContent
                            activeTextColor={activeTextColor}
                            activeBgColor={activeBgColor}
                            onPickText={(c) => {
                              lastColorRef.current = { kind: 'text', color: c };
                              editor.chain().focus().setTextColor(c).run();
                              setBubbleColorOpen(false);
                            }}
                            onPickBg={(bg) => {
                              lastColorRef.current = { kind: 'bg', color: bg };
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
                title={isEn ? 'Add Link (⌘K)' : 'Link Ekle (⌘K)'}
                aria-label={isEn ? 'Add Link (⌘K)' : 'Link Ekle (⌘K)'}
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
                title={isEn ? 'Turn into Page' : 'Sayfa Haline Getir'}
                aria-label={isEn ? 'Turn into Page' : 'Sayfa Haline Getir'}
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

      {/* Kalem-style Marquee Selection Rectangle */}
      {marqueeRect &&
        createPortal(
          <div
            className="fixed z-[140] pointer-events-none rounded-[4px]"
            style={{
              left: marqueeRect.left,
              top: marqueeRect.top,
              width: marqueeRect.width,
              height: marqueeRect.height,
              backgroundColor: 'color-mix(in srgb, var(--accent) 12%, transparent)',
              border: '1px solid color-mix(in srgb, var(--accent) 75%, transparent)',
            }}
          />,
          document.body
        )}

      {/* Floating Multi-Block Action Bar */}
      {mode === 'rich' &&
        selectedBlockIndices.length > 0 &&
        !marqueeRect &&
        !(blockMenuOpen && selectedBlockIndices.length === 1) && (
        <div
          data-multi-toolbar="true"
          style={{ boxShadow: 'var(--shadow-lg)' }}
          className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[145] flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-xs select-none"
        >
          {/* Batch Turn Into Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setMultiTurnIntoOpen((v) => !v);
                setMultiColorOpen(false);
              }}
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md transition cursor-pointer outline-none ${
                multiTurnIntoOpen
                  ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
              }`}
              title={
                isEn
                  ? 'Turn selected blocks into…'
                  : 'Seçili blokları dönüştür…'
              }
            >
              <RefreshCw size={13} />
              <span>{isEn ? 'Turn into' : 'Dönüştür'}</span>
              <ChevronDown size={11} className="opacity-65" />
            </button>

            {multiTurnIntoOpen && (
              <div
                style={{ boxShadow: 'var(--shadow-lg)' }}
                className="absolute bottom-full left-0 mb-2 w-52 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-xs z-50"
              >
                {(
                  [
                    {
                      label: isEn ? 'Text' : 'Metin',
                      shortcut: '⌘⌥0',
                      Icon: Type,
                      run: (ed: NonNullable<typeof editor>) =>
                        ed.chain().focus().setParagraph().run(),
                    },
                    {
                      label: isEn ? 'Heading 1' : 'Başlık 1',
                      shortcut: '⌘⌥1',
                      Icon: Heading1,
                      run: (ed: NonNullable<typeof editor>) =>
                        ed.chain().focus().toggleHeading({ level: 1 }).run(),
                    },
                    {
                      label: isEn ? 'Heading 2' : 'Başlık 2',
                      shortcut: '⌘⌥2',
                      Icon: Heading2,
                      run: (ed: NonNullable<typeof editor>) =>
                        ed.chain().focus().toggleHeading({ level: 2 }).run(),
                    },
                    {
                      label: isEn ? 'Heading 3' : 'Başlık 3',
                      shortcut: '⌘⌥3',
                      Icon: Heading3,
                      run: (ed: NonNullable<typeof editor>) =>
                        ed.chain().focus().toggleHeading({ level: 3 }).run(),
                    },
                    {
                      label: isEn ? 'To-do list' : 'Yapılacaklar',
                      shortcut: '⌘⌥4',
                      Icon: CheckSquare,
                      run: (ed: NonNullable<typeof editor>) =>
                        ed.chain().focus().toggleTaskList().run(),
                    },
                    {
                      label: isEn ? 'Bulleted list' : 'Madde Listesi',
                      shortcut: '⌘⌥5',
                      Icon: List,
                      run: (ed: NonNullable<typeof editor>) =>
                        ed.chain().focus().toggleBulletList().run(),
                    },
                    {
                      label: isEn ? 'Numbered list' : 'Numaralı Liste',
                      shortcut: '⌘⌥6',
                      Icon: ListOrdered,
                      run: (ed: NonNullable<typeof editor>) =>
                        ed.chain().focus().toggleOrderedList().run(),
                    },
                    {
                      label: isEn ? 'Toggle list' : 'Toggle Bloğu',
                      shortcut: '⌘⌥7',
                      Icon: ChevronRightSquare,
                      run: (ed: NonNullable<typeof editor>) =>
                        ed.chain().focus().turnIntoToggle().run(),
                    },
                    {
                      label: isEn ? 'Code block' : 'Kod Bloğu',
                      shortcut: '⌘⌥8',
                      Icon: Code,
                      run: (ed: NonNullable<typeof editor>) =>
                        ed.chain().focus().toggleCodeBlock().run(),
                    },
                    {
                      label: isEn ? 'Quote' : 'Alıntı',
                      shortcut: '⌘⌥9',
                      Icon: Quote,
                      run: (ed: NonNullable<typeof editor>) =>
                        ed.chain().focus().toggleBlockquote().run(),
                    },
                    {
                      label: 'Callout',
                      shortcut: '',
                      Icon: Flame,
                      run: (ed: NonNullable<typeof editor>) =>
                        ed
                          .chain()
                          .focus()
                          .setCallout({ calloutType: 'note', title: '' })
                          .run(),
                    },
                  ] as const
                ).map(({ label, shortcut, Icon, run }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => applyTurnIntoToSelectedBlocks(run)}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] text-[var(--text-primary)] cursor-pointer outline-none"
                  >
                    <span className="flex items-center gap-2">
                      <Icon size={13} className="text-[var(--text-secondary)]" />
                      {label}
                    </span>
                    {shortcut && (
                      <span className="text-[10px] opacity-55 font-mono">
                        {shortcut}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Batch Color Picker */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setMultiColorOpen((v) => !v);
                setMultiTurnIntoOpen(false);
              }}
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md transition cursor-pointer outline-none ${
                multiColorOpen
                  ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
              }`}
              title={
                isEn
                  ? 'Change color of selected blocks'
                  : 'Seçili blokların rengini değiştir'
              }
            >
              <Palette size={13} />
              <span>{isEn ? 'Color' : 'Renk'}</span>
            </button>

            {multiColorOpen && (
              <div
                style={{ boxShadow: 'var(--shadow-lg)' }}
                className="absolute bottom-full left-0 mb-2 w-56 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-2.5 z-50"
              >
                <KalemColorPickerContent
                  activeTextColor="default"
                  activeBgColor="default"
                  onPickText={(c) => handleApplyColorToSelectedBlocks('color', c)}
                  onPickBg={(bg) => handleApplyColorToSelectedBlocks('bg', bg)}
                />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleDuplicateSelectedBlocks}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
            title={isEn ? 'Duplicate selected blocks (⌘D)' : 'Seçili blokları çoğalt (⌘D)'}
          >
            <Copy size={13} />
            <span>{isEn ? 'Duplicate' : 'Çoğalt'}</span>
          </button>

          <button
            type="button"
            onClick={handleDeleteSelectedBlocks}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[var(--crimson)] hover:bg-[var(--crimson-soft)] transition cursor-pointer outline-none"
            title={isEn ? 'Delete selected blocks (Backspace)' : 'Seçili blokları sil (Backspace)'}
          >
            <Trash2 size={13} />
            <span>{isEn ? 'Delete' : 'Sil'}</span>
          </button>

          <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />

          <button
            type="button"
            onClick={clearBlockSelection}
            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
            title={isEn ? 'Clear selection (Esc)' : 'Seçimi temizle (Esc)'}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Floating Inline Base Records Action Bar (when marquee selects inner items without touching Base header) */}
      {mode === 'rich' &&
        selectedInlineRecords.length > 0 &&
        selectedBlockIndices.length === 0 &&
        !marqueeRect && (
        <div
          data-multi-toolbar="true"
          style={{ boxShadow: 'var(--shadow-lg)' }}
          className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[145] flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-xs select-none"
        >
          <span className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] font-semibold text-[11.5px]">
            {isEn
              ? `${selectedInlineRecords.length} ${selectedInlineRecords.length === 1 ? 'item' : 'items'} selected`
              : `${selectedInlineRecords.length} öğe seçildi`}
          </span>
          <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />

          <button
            type="button"
            onClick={handleOpenSelectedInlineRecords}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
            title={isEn ? 'Open selected items (Enter)' : 'Seçili öğeleri aç (Enter)'}
          >
            <ExternalLink size={13} />
            <span>{isEn ? 'Open' : 'Aç'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopySelectedInlineRecordLinks()}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
            title={isEn ? 'Copy links (⌘C)' : 'Bağlantıları kopyala (⌘C)'}
          >
            {copiedInlineLinks ? (
              <Check size={13} className="text-[var(--sage)]" />
            ) : (
              <Copy size={13} />
            )}
            <span>
              {copiedInlineLinks
                ? isEn
                  ? 'Copied'
                  : 'Kopyalandı'
                : isEn
                  ? 'Copy links'
                  : 'Bağlantı kopyala'}
            </span>
          </button>

          {!readOnly &&
            onDeleteNote &&
            selectedInlineRecords.some((r) => !r.isMember) && (
            <button
              type="button"
              onClick={() => void handleDeleteSelectedInlineRecords()}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[var(--crimson)] hover:bg-[var(--crimson-soft)] transition cursor-pointer outline-none"
              title={isEn ? 'Delete selected items (Backspace)' : 'Seçili öğeleri sil (Backspace)'}
            >
              <Trash2 size={13} />
              <span>{isEn ? 'Delete' : 'Sil'}</span>
            </button>
          )}

          <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />

          <button
            type="button"
            onClick={clearBlockSelection}
            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer outline-none"
            title={isEn ? 'Clear selection (Esc)' : 'Seçimi temizle (Esc)'}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Floating Pasted URL Action Bar (Keep Link / Bookmark / Embed) */}
      {pastedUrlMenu && editor && (
        <div
          ref={pastedUrlMenuRef}
          onMouseDown={(e) => e.preventDefault()}
          style={{
            top: Math.max(12, pastedUrlMenu.top),
            left: pastedUrlMenu.left,
            boxShadow: 'var(--shadow-lg)',
          }}
          className="fixed z-50 inline-flex items-center gap-1 p-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)]"
        >
          <button
            type="button"
            onClick={() => setPastedUrlMenu(null)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-xs text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
          >
            <Link2 size={12} />
            <span>{isEn ? 'Link' : 'Bağlantı'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const target = pastedUrlMenu;
              setPastedUrlMenu(null);
              editor
                .chain()
                .focus()
                .deleteRange({ from: target.from, to: target.to })
                .insertBookmarkBlock({ url: target.url })
                .run();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-xs text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer transition"
          >
            <Bookmark size={12} />
            <span>{isEn ? 'Bookmark' : 'Yer İmi'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const target = pastedUrlMenu;
              setPastedUrlMenu(null);
              const chain = editor
                .chain()
                .focus()
                .deleteRange({ from: target.from, to: target.to });
              if (target.embedKind === 'image') {
                chain.insertImageBlock({ src: target.url, alt: '' }).run();
              } else if (target.embedKind === 'pdf') {
                chain
                  .insertFileAttachment({
                    src: target.url,
                    name: target.url.split('/').pop()?.split('?')[0] || 'document.pdf',
                    display: 'embed',
                  })
                  .run();
              } else if (target.embedKind === 'video' || target.embedKind === 'audio') {
                chain
                  .insertMediaBlock({
                    src: target.url,
                    mediaType: target.embedKind,
                  })
                  .run();
              } else {
                chain.insertEmbedBlock({ url: target.url }).run();
              }
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-xs font-medium cursor-pointer transition ${
              pastedUrlMenu.recognizedEmbed
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90'
                : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Globe size={12} />
            <span>
              {pastedUrlMenu.recognizedEmbed
                ? isEn
                  ? `Embed ${pastedUrlMenu.providerLabel}`
                  : `${pastedUrlMenu.providerLabel} Göm`
                : isEn
                  ? 'Embed'
                  : 'Göm'}
            </span>
          </button>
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

      <GoogleDrivePickerModal
        open={showDrivePicker}
        onClose={() => setShowDrivePicker(false)}
        onImported={(res) => {
          if (!editor) return;
          editor
            .chain()
            .focus()
            .insertBookmarkBlock({
              url: res.url,
              title: res.isFolder ? `📁 ${res.name}` : res.name,
            })
            .run();
        }}
      />

      {/* Floating [[Wikilink]] Autocomplete Popup */}
      {trigger?.type === 'wikilink' && editor && (
        <WikilinkPopup
          notes={allNotes}
          bases={allEmbeddableBases}
          members={members}
          canvases={canvases}
          allowInlineBase
          isEmbedSyntax={
            trigger.rangeFrom > 0 &&
            editor.state.doc.textBetween(
              trigger.rangeFrom - 1,
              trigger.rangeFrom,
              '',
              ''
            ) === '!'
          }
          headings={(() => {
            const out: { level: number; text: string }[] = [];
            editor.state.doc.descendants((n) => {
              if (n.type.name === 'heading') {
                const text = n.textContent.trim();
                if (text) out.push({ level: Number(n.attrs.level) || 1, text });
              }
            });
            return out;
          })()}
          query={trigger.query}
          position={trigger.position}
          selectedIndex={selectedIndex}
          onHoverIndex={setSelectedIndex}
          onSelect={(choice, opts) => applyWikilinkChoice(editor, choice, opts)}
        />
      )}

      {/* Floating @Mention Autocomplete Popup */}
      {trigger?.type === 'mention' && editor && (
        <MentionPopup
          members={members}
          bases={allEmbeddableBases}
          notes={allNotes}
          allowInlineBase
          query={trigger.query}
          position={trigger.position}
          selectedIndex={selectedIndex}
          onHoverIndex={setSelectedIndex}
          onSelect={(choice, opts) => applyMentionChoice(editor, choice, opts)}
        />
      )}

      {/* Floating #Tag Autocomplete Popup */}
      {trigger?.type === 'tag' && editor && (
        <TagPopup
          notes={allNotes}
          query={trigger.query}
          position={trigger.position}
          selectedIndex={selectedIndex}
          onHoverIndex={setSelectedIndex}
          onSelect={(choice) => applyTagChoice(editor, choice)}
        />
      )}
    </div>
  );
};

const KalemColorPickerContent: React.FC<{
  activeTextColor: KalemColorId;
  activeBgColor: KalemColorId;
  onPickText: (color: KalemColorId) => void;
  onPickBg: (bg: KalemColorId) => void;
}> = ({ activeTextColor, activeBgColor, onPickText, onPickBg }) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  return (
    <div className="space-y-2.5 select-none">
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
          {isEn ? 'Text Color' : 'Metin Rengi'}
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {KALEM_COLORS.map((c) => {
            const active = activeTextColor === c.id;
            return (
              <button
                key={`fg:${c.id}`}
                type="button"
                onClick={() => onPickText(c.id)}
                title={isEn ? c.labelEn : c.labelTr}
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
          {isEn ? 'Background Color' : 'Arka Plan Rengi'}
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {KALEM_COLORS.map((c) => {
            const active = activeBgColor === c.id;
            return (
              <button
                key={`bg:${c.id}`}
                type="button"
                onClick={() => onPickBg(c.id)}
                title={isEn ? c.labelEn : c.labelTr}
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
                  <Ban size={11} className="text-[var(--text-muted)]" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

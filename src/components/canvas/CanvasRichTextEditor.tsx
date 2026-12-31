import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EditorContent, useEditor } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Highlight from '@tiptap/extension-highlight';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { classifyHrefKind, normalizeLinkInputHref } from '@shared/linkKind';
import { KalemLink } from '@/components/editor/extensions/KalemLink';
import { LinkTypeIcon } from '@/components/common/LinkTypeIcon';
import { openExternalHref } from '@/lib/vaultClient';
import { WikilinkNode } from '@/components/editor/extensions/WikilinkNode';
import { CalloutNode } from '@/components/editor/extensions/CalloutNode';
import { ToggleNode } from '@/components/editor/extensions/ToggleNode';
import { MentionNode } from '@/components/editor/extensions/MentionNode';
import { ImageBlockNode } from '@/components/editor/extensions/ImageBlockNode';
import { MediaBlockNode } from '@/components/editor/extensions/MediaBlockNode';
import { FileAttachmentNode } from '@/components/editor/extensions/FileAttachmentNode';
import { BookmarkNode } from '@/components/editor/extensions/BookmarkNode';
import { EmbedBlockNode } from '@/components/editor/extensions/EmbedBlockNode';
import { isPdfSource } from '@/lib/embeds';
import { CodeBlockNode } from '@/components/editor/extensions/CodeBlockNode';
import {
  KalemShortcutsExtension,
  UnderlineMark,
} from '@/components/editor/extensions/KalemShortcuts';
import {
  InlineTagExtension,
  INLINE_TAG_REGEX,
  isValidInlineTag,
} from '@/components/editor/extensions/InlineTagExtension';
import {
  BlockColorExtension,
  KALEM_COLORS,
  TextBgMark,
  TextColorMark,
  type KalemColorId,
} from '@/components/editor/extensions/ColorSystem';
import {
  SlashMenu,
  filterSlashCommands,
  type SlashCommandItem,
} from '@/components/editor/SlashMenu';
import { handleBackspaceAfterProtectedBlock } from '@/components/editor/blockOps';
import {
  WikilinkPopup,
  TREE_DRAG_MIME,
  getWikilinkChoices,
  resolveTreeItemDropWikilinkAttrs,
  resolveWikilinkInsertAttrs,
  type DroppedTreeItemPayload,
  type WikilinkChoice,
} from '@/components/editor/WikilinkPopup';
import {
  MentionPopup,
  getMentionChoices,
  type MentionChoice,
} from '@/components/editor/MentionPopup';
import { TagPopup, getTagChoices } from '@/components/editor/TagPopup';
import { useWorkspace } from '@/context/WorkspaceContext';
import { extractClipboardFiles, uploadImageFileToAsset } from '@/lib/clipboardImage';
import { useI18n } from '@/lib/i18n';
import {
  resolveBaseByTarget,
  resolveCanvasByTarget,
  resolveNoteByTarget,
} from '@shared/frontmatter';
import {
  convertPastedKalemMarkdownToHtml,
  markdownToHtml,
  tiptapDocToMarkdown,
} from '@/lib/markdown';
import { useDismissable } from '@/hooks/useDismissable';
import {
  Ban,
  Bold,
  Check,
  Code,
  FilePlus2,
  Italic,
  Link2,
  Strikethrough,
  Unlink,
  X,
} from 'lucide-react';

interface TriggerState {
  type: 'slash' | 'wikilink' | 'mention' | 'tag';
  query: string;
  rangeFrom: number;
  rangeTo: number;
  position: { top: number; left: number };
}

interface CanvasRichTextProps {
  value: string;
  isEditing: boolean;
  centered?: boolean;
  autoGrow?: boolean;
  placeholder?: string;
  searchHighlight?: string;
  onChange: (nextMarkdown: string) => void;
  onContentHeightChange?: (height: number) => void;
  onExitEdit: () => void;
  onTurnIntoPage?: (title: string) => void;
}

const CanvasActiveRichEditor: React.FC<{
  value: string;
  centered: boolean;
  autoGrow: boolean;
  placeholder: string;
  onChange: (nextMarkdown: string) => void;
  onContentHeightChange?: (height: number) => void;
  onExitEdit: () => void;
  onTurnIntoPage?: (title: string) => void;
}> = ({
  value,
  centered,
  autoGrow,
  placeholder,
  onChange,
  onContentHeightChange,
  onExitEdit,
  onTurnIntoPage,
}) => {
  const {
    notes,
    bases,
    members,
    canvases = [],
    onOpenNote,
    onOpenBase,
    onOpenCanvas,
    onCreateRecord,
    onOpenMembers,
    onOpenMemberPage,
    pickAssetFile,
    saveAsset,
  } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [bubble, setBubble] = useState<{ top: number; left: number } | null>(null);
  const [colorOpen, setColorOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [trigger, setTrigger] = useState<TriggerState | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const triggerPopupRef = useRef<HTMLDivElement | null>(null);
  const linkOpenRef = useRef(false);
  const linkRangeRef = useRef<{ from: number; to: number } | null>(null);
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);
  const triggerRef = useRef<TriggerState | null>(null);
  const selectedIndexRef = useRef(0);
  const notesRef = useRef(notes);
  const basesRef = useRef(bases);
  const membersRef = useRef(members);
  const canvasesRef = useRef(canvases);
  const contentHeightCbRef = useRef(onContentHeightChange);
  contentHeightCbRef.current = onContentHeightChange;

  linkOpenRef.current = linkOpen;
  triggerRef.current = trigger;
  selectedIndexRef.current = selectedIndex;
  notesRef.current = notes;
  basesRef.current = bases;
  membersRef.current = members;
  canvasesRef.current = canvases;

  const closeBubble = useCallback(() => {
    setColorOpen(false);
    setLinkOpen(false);
    setLinkUrl('');
    linkRangeRef.current = null;
    setBubble(null);
  }, []);

  useDismissable(Boolean(bubble), closeBubble, bubbleRef);
  useDismissable(Boolean(trigger), () => setTrigger(null), triggerPopupRef);

  const navigateTarget = useCallback(
    (target: string) => {
      if (onTurnIntoPage) {
        onTurnIntoPage(target);
        return;
      }
      const foundBase = resolveBaseByTarget(basesRef.current, target);
      if (foundBase) {
        onOpenBase(foundBase.id);
        return;
      }
      const foundCanvas = resolveCanvasByTarget(canvasesRef.current, target);
      if (foundCanvas) {
        onOpenCanvas?.(foundCanvas.id);
        return;
      }
      const foundNote = resolveNoteByTarget(notesRef.current, target);
      if (foundNote) onOpenNote(foundNote.id);
    },
    [onTurnIntoPage, onOpenBase, onOpenCanvas, onOpenNote]
  );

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
          ed.chain()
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
      item.run(ed);
    },
    [pickAssetFile]
  );

  const applyMentionChoice = useCallback(
    (ed: ReturnType<typeof useEditor>, choice: MentionChoice) => {
      const active = triggerRef.current;
      if (!ed || !active) return;
      if (choice.kind === 'base' || choice.kind === 'page') {
        ed.chain()
          .focus()
          .deleteRange({ from: active.rangeFrom, to: active.rangeTo })
          .insertWikilink({
            target: choice.id,
            label: choice.kind === 'base' ? choice.label : choice.id,
          })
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
    (
      ed: ReturnType<typeof useEditor>,
      choice: WikilinkChoice,
      options?: { embedInline?: boolean }
    ) => {
      const active = triggerRef.current;
      if (!ed || !active) return;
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
      ed.chain()
        .focus()
        .deleteRange({ from: active.rangeFrom, to: deleteTo })
        .insertWikilink(resolveWikilinkInsertAttrs(choice))
        .run();
      if (choice.isNew && onCreateRecord && choice.target.trim()) {
        void onCreateRecord('', choice.target.trim(), {}, { openPeek: false }).then(
          (created) => {
            if (created && options?.embedInline) {
              onOpenNote(created.id);
            }
          }
        );
      } else if (options?.embedInline && !choice.isHeading && choice.target.trim()) {
        navigateTarget(choice.target);
      }
      setTrigger(null);
      setSelectedIndex(0);
    },
    [onCreateRecord, onOpenNote, navigateTarget]
  );

  const applyWikilinkChoiceRef = useRef(applyWikilinkChoice);
  applyWikilinkChoiceRef.current = applyWikilinkChoice;

  const applyTagChoice = useCallback(
    (ed: ReturnType<typeof useEditor>, tag: string) => {
      const active = triggerRef.current;
      if (!ed || !active) return;
      ed.chain()
        .focus()
        .deleteRange({ from: active.rangeFrom, to: active.rangeTo })
        .insertContent(`#${tag} `)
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
      UnderlineMark,
      KalemShortcutsExtension.configure({
        onOpenLinkPopover: () => {
          const ed = editorRef.current;
          if (!ed || ed.isDestroyed) return false;
          const { from, to } = ed.state.selection;
          if (from === to && !ed.isActive('link')) return false;
          linkRangeRef.current = { from, to };
          const existingHref = (ed.getAttributes('link')?.href as string | undefined) || '';
          setLinkUrl(existingHref);
          setLinkOpen(true);
          return true;
        },
        isPopupOpen: () => Boolean(triggerRef.current),
      }),
      Placeholder.configure({ placeholder }),
      KalemLink.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { class: 'terracota-link' },
      }),
      Highlight.configure({ multicolor: false }),
      TextColorMark,
      TextBgMark,
      BlockColorExtension,
      InlineTagExtension,
      WikilinkNode.configure({ onNavigate: navigateTarget }),
      CalloutNode,
      ToggleNode,
      MentionNode,
      ImageBlockNode,
      MediaBlockNode,
      FileAttachmentNode,
      BookmarkNode,
      EmbedBlockNode,
      TaskList,
      TaskItem.configure({ nested: true }),
    ],
    content: markdownToHtml(value || ''),
    autofocus: 'end',
    editorProps: {
      attributes: {
        class: `outline-none w-full h-full text-[13px] leading-snug text-[var(--text-primary)] ${
          centered ? 'text-center font-medium' : ''
        }`,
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
        if (!treeRaw) return false;
        try {
          const payload = JSON.parse(treeRaw) as DroppedTreeItemPayload;
          const attrs = resolveTreeItemDropWikilinkAttrs(
            payload,
            notesRef.current,
            basesRef.current,
            canvasesRef.current,
            locale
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
        return false;
      },
      handlePaste: (_view, event) => {
        const imgs = extractClipboardFiles(event.clipboardData, { imagesOnly: true });
        if (imgs.length > 0) {
          event.preventDefault();
          imgs.forEach((file) => {
            void (async () => {
              if (!editor || editor.isDestroyed) return;
              const saved = await uploadImageFileToAsset(file, saveAsset, 'pasted');
              editor
                .chain()
                .focus()
                .insertImageBlock({ src: saved.relativePath, alt: saved.fileName })
                .run();
            })();
          });
          return true;
        }
        const plainText = event.clipboardData?.getData('text/plain') || '';
        const htmlText = event.clipboardData?.getData('text/html') || '';
        if (
          editor &&
          !editor.isDestroyed &&
          plainText &&
          !editor.isActive('codeBlock') &&
          !htmlText.includes('data-type="wikilink"') &&
          !htmlText.includes('data-type="mention"')
        ) {
          const linkHtml = convertPastedKalemMarkdownToHtml(plainText, { flatLists: false });
          if (linkHtml) {
            event.preventDefault();
            editor.chain().focus().insertContent(linkHtml).run();
            return true;
          }
        }
        return false;
      },
      handleClick: (_view, _pos, event) => {
        const targetEl = event.target as HTMLElement | null;
        const mentionEl = targetEl?.closest?.('[data-type="mention"]') as HTMLElement | null;
        if (mentionEl) {
          const kind = mentionEl.getAttribute('data-mention-kind');
          const id = mentionEl.getAttribute('data-mention-id');
          if (kind === 'member' && id) {
            event.preventDefault();
            const label = mentionEl.getAttribute('data-mention-label') || undefined;
            const found = membersRef.current.find(
              (m) => m.handle.toLowerCase() === id.toLowerCase()
            );
            if (onOpenMemberPage) {
              void onOpenMemberPage(found ? found.id : id, {
                fallbackLabel: label,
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
        const anchorEl = targetEl?.closest?.('a[href]') as HTMLAnchorElement | null;
        if (
          anchorEl &&
          !event.altKey &&
          !event.shiftKey &&
          window.getSelection()?.isCollapsed !== false
        ) {
          const href = (anchorEl.getAttribute('href') || '').trim();
          const kind = classifyHrefKind(href);
          if (kind === 'page' || kind === 'base' || (kind === 'toc' && !href.startsWith('#'))) {
            event.preventDefault();
            navigateTarget(href);
            return true;
          }
          if (openExternalHref(href)) {
            event.preventDefault();
            return true;
          }
        }
        return false;
      },
      handleKeyDown: (view, event) => {
        const active = triggerRef.current;
        if (active) {
          const listLen =
            active.type === 'slash'
              ? filterSlashCommands(active.query).length
              : active.type === 'mention'
                ? getMentionChoices(
                    membersRef.current,
                    basesRef.current,
                    active.query,
                    locale,
                    notesRef.current
                  ).length
                : active.type === 'tag'
                  ? getTagChoices(notesRef.current, active.query).length
                  : getWikilinkChoices(
                      notesRef.current,
                      basesRef.current,
                      active.query,
                      locale,
                      [],
                      membersRef.current,
                      canvasesRef.current
                    ).length;

          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setSelectedIndex((prev) => (listLen > 0 ? (prev + 1) % listLen : 0));
            return true;
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            setSelectedIndex((prev) =>
              listLen > 0 ? (prev - 1 + listLen) % listLen : 0
            );
            return true;
          }
          if (event.key === 'Enter' || event.key === 'Tab') {
            if (listLen > 0 && editor) {
              event.preventDefault();
              const idx = Math.min(selectedIndexRef.current, listLen - 1);
              if (active.type === 'slash') {
                const items = filterSlashCommands(active.query);
                if (items[idx]) void applySlashCommand(editor, items[idx]);
              } else if (active.type === 'mention') {
                const choices = getMentionChoices(
                  membersRef.current,
                  basesRef.current,
                  active.query,
                  locale,
                  notesRef.current
                );
                if (choices[idx]) applyMentionChoice(editor, choices[idx]);
              } else if (active.type === 'tag') {
                const tags = getTagChoices(notesRef.current, active.query);
                if (tags[idx]) applyTagChoice(editor, tags[idx].tag);
              } else {
                const choices = getWikilinkChoices(
                  notesRef.current,
                  basesRef.current,
                  active.query,
                  locale,
                  [],
                  membersRef.current,
                  canvasesRef.current
                );
                if (choices[idx]) {
                  applyWikilinkChoiceRef.current(editor, choices[idx], {
                    embedInline: event.shiftKey || event.altKey,
                  });
                }
              }
              return true;
            }
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            setTrigger(null);
            return true;
          }
          return false;
        }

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

        if (
          event.key === 'Escape' ||
          ((event.metaKey || event.ctrlKey) && event.key === 'Enter')
        ) {
          event.preventDefault();
          closeBubble();
          onExitEdit();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const { selection } = ed.state;
      if (selection.empty && !ed.isActive('codeBlock') && !ed.isActive('code')) {
        const $from = selection.$from;
        const textBefore = $from.parent.textBetween(
          0,
          $from.parentOffset,
          undefined,
          '\ufffc'
        );
        const wikiMatch = textBefore.match(/\[\[([^\[\]\n]*)$/);
        const mentionMatch = textBefore.match(
          /(?:^|[\s([{"'“‘])@([^\s@\[\]\n][^@\[\]\n]{0,38})?$/
        );
        const slashMatch = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_-]*)$/);
        // #tag trigger: matches `#` or `#word` (while `# ` still triggers H1 heading!)
        const tagMatch = textBefore.match(/(?:^|[\s([{"'“‘])#([a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_/-]*)$/);

        if (wikiMatch) {
          const query = wikiMatch[1];
          const coords = ed.view.coordsAtPos(selection.from);
          setTrigger({
            type: 'wikilink',
            query,
            rangeFrom: selection.from - query.length - 2,
            rangeTo: selection.from,
            position: { top: coords.bottom, left: coords.left },
          });
          setSelectedIndex(0);
        } else if (mentionMatch) {
          const query = mentionMatch[1] ?? '';
          const coords = ed.view.coordsAtPos(selection.from);
          setTrigger({
            type: 'mention',
            query,
            rangeFrom: selection.from - query.length - 1,
            rangeTo: selection.from,
            position: { top: coords.bottom, left: coords.left },
          });
          setSelectedIndex(0);
        } else if (slashMatch) {
          const query = slashMatch[1];
          const coords = ed.view.coordsAtPos(selection.from);
          setTrigger({
            type: 'slash',
            query,
            rangeFrom: selection.from - query.length - 1,
            rangeTo: selection.from,
            position: { top: coords.bottom, left: coords.left },
          });
          setSelectedIndex(0);
        } else if (tagMatch) {
          const query = tagMatch[1];
          const coords = ed.view.coordsAtPos(selection.from);
          setTrigger({
            type: 'tag',
            query,
            rangeFrom: selection.from - query.length - 1,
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

      onChange(tiptapDocToMarkdown(ed.state.doc));
      if (autoGrow && contentHeightCbRef.current) {
        const dom = ed.view.dom as HTMLElement;
        contentHeightCbRef.current(Math.ceil(dom.scrollHeight));
      }
    },
    onBlur: ({ event }) => {
      if (linkOpenRef.current) return;
      const related = event?.relatedTarget as HTMLElement | null;
      if (
        (related && bubbleRef.current?.contains(related)) ||
        (related && triggerPopupRef.current?.contains(related))
      ) {
        return;
      }
      window.setTimeout(() => {
        if (linkOpenRef.current) return;
        const active = document.activeElement as HTMLElement | null;
        if (active && bubbleRef.current?.contains(active)) return;
        setBubble(null);
      }, 80);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      if (linkOpenRef.current) return;
      const { selection } = ed.state;
      if (
        !(selection instanceof TextSelection) ||
        selection.empty ||
        !ed.view.hasFocus()
      ) {
        setBubble(null);
        setColorOpen(false);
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
          top: Math.max(48, fromCoords.top - 46),
          left: Math.min(Math.max(180, midX), window.innerWidth - 180),
        });
      } catch {
        setBubble(null);
      }
    },
  });
  editorRef.current = editor;

  useEffect(() => {
    const onEditHistory = (event: Event) => {
      const custom = event as CustomEvent<{
        direction: 'undo' | 'redo';
      }>;
      if (custom.defaultPrevented) return;
      if (!editor || editor.isDestroyed || !editor.isFocused) return;
      const dir = custom.detail?.direction;
      if (dir !== 'undo' && dir !== 'redo') return;
      const handled =
        dir === 'undo' ? editor.commands.undo() : editor.commands.redo();
      if (handled) {
        custom.preventDefault();
        return;
      }
      // Keep focus inside the card editor when TipTap history is exhausted
      custom.preventDefault();
    };
    window.addEventListener('kalemlique:edit-history', onEditHistory);
    return () => {
      window.removeEventListener('kalemlique:edit-history', onEditHistory);
    };
  }, [editor]);

  useEffect(() => {
    return () => {
      setBubble(null);
      setTrigger(null);
    };
  }, []);

  const applyLink = () => {
    if (!editor) return;
    const raw = linkUrl.trim();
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
  };

  useEffect(() => {
    if (!autoGrow || !editor || !contentHeightCbRef.current) return;
    const dom = editor.view.dom as HTMLElement;
    const report = () => {
      contentHeightCbRef.current?.(Math.ceil(dom.scrollHeight));
    };
    report();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(report);
    ro.observe(dom);
    return () => ro.disconnect();
  }, [autoGrow, editor]);

  return (
    <div
      className={`terracota-canvas-richtext w-full text-[13px] leading-snug text-[var(--text-primary)] ${
        centered ? 'font-medium' : ''
      } ${
        autoGrow
          ? 'overflow-y-hidden'
          : centered
            ? 'h-full overflow-y-auto flex flex-col items-center justify-center text-center'
            : 'h-full overflow-y-auto'
      } cursor-text select-text`}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <EditorContent
        editor={editor}
        className={autoGrow || centered ? 'w-full max-h-full' : 'w-full h-full'}
      />

      {/* Portaled Slash (/), Mention (@), Wikilink ([[), and Tag (#) Popups */}
      {trigger &&
        editor &&
        createPortal(
          <div
            ref={triggerPopupRef}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {trigger.type === 'slash' && (
              <SlashMenu
                query={trigger.query}
                position={trigger.position}
                selectedIndex={selectedIndex}
                onHoverIndex={setSelectedIndex}
                onSelect={(item) => void applySlashCommand(editor, item)}
              />
            )}
            {trigger.type === 'wikilink' && (
              <WikilinkPopup
                notes={notes}
                bases={bases}
                members={members}
                canvases={canvases}
                query={trigger.query}
                position={trigger.position}
                selectedIndex={selectedIndex}
                onHoverIndex={setSelectedIndex}
                onSelect={(choice, opts) => applyWikilinkChoice(editor, choice, opts)}
              />
            )}
            {trigger.type === 'mention' && (
              <MentionPopup
                members={members}
                bases={bases}
                notes={notes}
                query={trigger.query}
                position={trigger.position}
                selectedIndex={selectedIndex}
                onHoverIndex={setSelectedIndex}
                onSelect={(choice) => applyMentionChoice(editor, choice)}
              />
            )}
            {trigger.type === 'tag' && (
              <TagPopup
                notes={notes}
                query={trigger.query}
                position={trigger.position}
                selectedIndex={selectedIndex}
                onHoverIndex={setSelectedIndex}
                onSelect={(choice) => applyTagChoice(editor, choice.tag)}
                zIndexClass="z-[185]"
              />
            )}
          </div>,
          document.body
        )}

      {/* Identical Kalem Floating Selection Bubble Toolbar (portaled above canvas zoom) */}
      {bubble &&
        editor &&
        createPortal(
          <div
            ref={bubbleRef}
            className="fixed z-[180] -translate-x-1/2 flex items-center gap-0.5 px-1.5 py-1 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] text-xs select-none"
            style={{
              top: bubble.top,
              left: bubble.left,
              boxShadow: 'var(--shadow-lg)',
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => {
              e.stopPropagation();
              if (!linkOpen) e.preventDefault();
            }}
          >
            {linkOpen ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  applyLink();
                }}
                className="flex items-center gap-1 px-1"
              >
                <LinkTypeIcon
                  href={linkUrl.trim() || 'https://'}
                  size={12}
                  className="text-[var(--accent)] shrink-0"
                />
                <input
                  autoFocus
                  type="text"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setLinkOpen(false);
                      setLinkUrl('');
                      editor.commands.focus();
                    }
                  }}
                  placeholder={isEn ? 'https://… or #section' : 'https://… veya #başlık'}
                  className="w-44 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none py-0.5"
                />
                <button
                  type="submit"
                  className="p-1 rounded text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer transition"
                  title={isEn ? 'Apply link' : 'Bağlantıyı uygula'}
                >
                  <Check size={12} />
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
                    title={isEn ? 'Remove link' : 'Bağlantıyı kaldır'}
                  >
                    <Unlink size={12} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setLinkOpen(false);
                    setLinkUrl('');
                    editor.commands.focus();
                  }}
                  className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer transition"
                  title={isEn ? 'Cancel' : 'İptal'}
                >
                  <X size={12} />
                </button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                  className={`px-1.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    editor.isActive('heading', { level: 1 })
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                  }`}
                  title={isEn ? 'Heading 1' : 'Başlık 1'}
                >
                  H1
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                  className={`px-1.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                    editor.isActive('heading', { level: 2 })
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                  }`}
                  title={isEn ? 'Heading 2' : 'Başlık 2'}
                >
                  H2
                </button>
                <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleBold().run()}
                  className={`p-1.5 rounded cursor-pointer ${
                    editor.isActive('bold')
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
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
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                  }`}
                  title={isEn ? 'Italic (⌘I)' : 'İtalik (⌘I)'}
                >
                  <Italic size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().toggleStrike().run()}
                  className={`p-1.5 rounded cursor-pointer ${
                    editor.isActive('strike')
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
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
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                  }`}
                  title={isEn ? 'Inline Code (⌘E)' : 'Satır İçi Kod (⌘E)'}
                >
                  <Code size={13} />
                </button>

                {/* Kalem Text & Background Color Picker ("A") */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setColorOpen((v) => !v)}
                    className={`px-1.5 py-1 rounded flex items-center gap-0.5 cursor-pointer transition ${
                      colorOpen ||
                      editor.isActive('textColor') ||
                      editor.isActive('textBg')
                        ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                    }`}
                    title={isEn ? 'Text & background color' : 'Yazı ve arka plan rengi'}
                  >
                    <span
                      className="text-[12px] font-bold leading-none px-1 py-0.5 rounded-[3px]"
                      style={{
                        color:
                          KALEM_COLORS.find(
                            (c) =>
                              c.id ===
                              (editor.getAttributes('textColor')?.color || 'default')
                          )?.textVar || 'var(--text-primary)',
                        backgroundColor:
                          KALEM_COLORS.find(
                            (c) =>
                              c.id ===
                              (editor.getAttributes('textBg')?.bg || 'default')
                          )?.bgVar || 'transparent',
                      }}
                    >
                      A
                    </span>
                  </button>

                  {colorOpen && (
                    <div
                      style={{ boxShadow: 'var(--shadow-lg)' }}
                      className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 w-56 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-2.5 z-50 space-y-2.5"
                    >
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5 px-0.5">
                          {isEn ? 'Text Color' : 'Yazı Rengi'}
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {KALEM_COLORS.map((c) => {
                            const active =
                              (editor.getAttributes('textColor')?.color || 'default') ===
                              c.id;
                            return (
                              <button
                                key={`fg-${c.id}`}
                                type="button"
                                title={isEn ? c.labelEn : c.labelTr}
                                onClick={() => {
                                  editor.chain().focus().setTextColor(c.id as KalemColorId).run();
                                  setColorOpen(false);
                                }}
                                className={`h-7 rounded-md border flex items-center justify-center text-[12px] font-semibold transition cursor-pointer outline-none ${
                                  active
                                    ? 'border-[var(--accent)] ring-1 ring-[var(--accent)] bg-[var(--vsc-hover)]'
                                    : 'border-[var(--vsc-border)] hover:border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)]'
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
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5 px-0.5">
                          {isEn ? 'Background' : 'Arka Plan'}
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {KALEM_COLORS.map((c) => {
                            const active =
                              (editor.getAttributes('textBg')?.bg || 'default') === c.id;
                            return (
                              <button
                                key={`bg-${c.id}`}
                                type="button"
                                title={isEn ? c.labelEn : c.labelTr}
                                onClick={() => {
                                  editor.chain().focus().setTextBg(c.id as KalemColorId).run();
                                  setColorOpen(false);
                                }}
                                className={`h-7 rounded-md border flex items-center justify-center text-[11px] font-semibold transition cursor-pointer outline-none ${
                                  active
                                    ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                                    : 'border-[var(--vsc-border)] hover:border-[var(--vsc-border-strong)]'
                                }`}
                                style={{
                                  backgroundColor:
                                    c.id === 'default'
                                      ? 'var(--vsc-sidebar-bg)'
                                      : c.bgVar,
                                  color: 'var(--text-primary)',
                                }}
                              >
                                {c.id === 'default' ? (
                                  <Ban size={11} className="text-[var(--text-muted)]" />
                                ) : (
                                  'A'
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <span className="w-px h-4 bg-[var(--vsc-border)] mx-0.5" />

                {/* Add / Edit Link */}
                <button
                  type="button"
                  onClick={() => {
                    const { from, to } = editor.state.selection;
                    linkRangeRef.current = { from, to };
                    const existingHref = String(editor.getAttributes('link')?.href || '');
                    setLinkUrl(existingHref);
                    setColorOpen(false);
                    setLinkOpen(true);
                  }}
                  className={`p-1.5 rounded cursor-pointer transition ${
                    editor.isActive('link')
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                  }`}
                  title={isEn ? 'Add Link (⌘K)' : 'Link Ekle (⌘K)'}
                >
                  <Link2 size={13} />
                </button>

                {/* Turn into Page */}
                {onTurnIntoPage && (
                  <button
                    type="button"
                    onClick={() => {
                      const { from, to } = editor.state.selection;
                      const selectedText = editor.state.doc
                        .textBetween(from, to)
                        .trim();
                      if (!selectedText) return;
                      editor
                        .chain()
                        .focus()
                        .deleteRange({ from, to })
                        .insertWikilink({ target: selectedText, label: selectedText })
                        .run();
                      closeBubble();
                      onExitEdit();
                      onTurnIntoPage(selectedText);
                    }}
                    className="p-1.5 rounded text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer transition"
                    title={isEn ? 'Turn into Page' : 'Sayfa Haline Getir'}
                  >
                    <FilePlus2 size={13} />
                  </button>
                )}
              </>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};

function highlightInlineTagsInHtml(html: string): string {
  // Style bare #tags in text segments (outside HTML tags and code blocks) as italic tags
  const parts = html.split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>|<[^>]+>)/gi);
  return parts
    .map((part) => {
      if (part.startsWith('<')) return part;
      return part.replace(INLINE_TAG_REGEX, (full, prefix: string, hashTag: string, tagName: string) => {
        if (!isValidInlineTag(tagName)) return full;
        return `${prefix}<span class="terracota-inline-tag" data-tag="${tagName.toLowerCase()}">${hashTag}</span>`;
      });
    })
    .join('');
}

function highlightSearchInHtml(html: string, query: string): string {
  const needle = query.trim();
  if (!needle) return html;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(${escaped})`, 'gi');
  const parts = html.split(/(<[^>]+>)/g);
  return parts
    .map((part) => {
      if (part.startsWith('<')) return part;
      return part.replace(
        re,
        '<mark class="bg-amber-300/65 dark:bg-amber-400/40 text-inherit rounded-[2px] px-[1px]">$1</mark>'
      );
    })
    .join('');
}

export const CanvasRichText: React.FC<CanvasRichTextProps> = ({
  value,
  isEditing,
  centered = false,
  autoGrow = false,
  placeholder,
  searchHighlight = '',
  onChange,
  onContentHeightChange,
  onExitEdit,
  onTurnIntoPage,
}) => {
  const {
    members,
    onOpenNote,
    onOpenBase,
    onOpenCanvas,
    onCreateRecord,
    onOpenMembers,
    onOpenMemberPage,
    resolveAssetUrl,
  } = useWorkspace();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const effectivePlaceholder = placeholder ?? (isEn ? 'Write text...' : 'Metin yaz...');

  const renderedHtml = useMemo(() => {
    if (!value || !value.trim()) return '';
    const tagged = highlightInlineTagsInHtml(markdownToHtml(value));
    const withResolvedImages = tagged.replace(
      /<img\b([^>]*?)\bsrc=(["'])([^"']+)\2([^>]*)>/gi,
      (full, before, quote, rawSrc, after) => {
        if (/^(?:https?:|data:|blob:|kalem-asset:|terracota-asset:|\/)/i.test(rawSrc)) {
          return full;
        }
        const decoded = rawSrc.replace(/&amp;/g, '&');
        const resolved = resolveAssetUrl(decoded);
        return `<img${before}src=${quote}${resolved}${quote}${after}>`;
      }
    );
    return searchHighlight.trim()
      ? highlightSearchInHtml(withResolvedImages, searchHighlight)
      : withResolvedImages;
  }, [value, searchHighlight, resolveAssetUrl]);

  if (isEditing) {
    return (
      <CanvasActiveRichEditor
        value={value}
        centered={centered}
        autoGrow={autoGrow}
        placeholder={effectivePlaceholder}
        onChange={onChange}
        onContentHeightChange={onContentHeightChange}
        onExitEdit={onExitEdit}
        onTurnIntoPage={onTurnIntoPage}
      />
    );
  }

  if (!renderedHtml) {
    return (
      <div
        className={`terracota-sticky-placeholder w-full h-full text-[13px] leading-snug text-[var(--text-muted)] italic ${
          centered ? 'flex items-center justify-center text-center' : ''
        }`}
      >
        {effectivePlaceholder}
      </div>
    );
  }

  return (
    <div
      onWheel={(e) => {
        if (e.ctrlKey || e.metaKey) return;
        const el = e.currentTarget;
        const canScrollY = el.scrollHeight > el.clientHeight + 2;
        if (!canScrollY) return;
        const atTop = el.scrollTop <= 0 && e.deltaY < 0;
        const atBottom =
          el.scrollTop + el.clientHeight >= el.scrollHeight - 1 && e.deltaY > 0;
        if (!atTop && !atBottom) {
          e.stopPropagation();
        }
      }}
      className={`terracota-canvas-richtext w-full h-full overflow-y-auto overflow-x-hidden text-[13px] leading-snug text-[var(--text-primary)] ${
        centered ? 'flex flex-col items-center justify-center text-center font-medium' : ''
      }`}
      onClick={(e) => {
        const el = e.target as HTMLElement | null;
        const wiki = el?.closest?.('[data-type="wikilink"]') as HTMLElement | null;
        if (wiki) {
          const target = wiki.getAttribute('data-target');
          if (target && onTurnIntoPage) {
            e.stopPropagation();
            onTurnIntoPage(target);
          }
          return;
        }
        const mention = el?.closest?.('[data-type="mention"]') as HTMLElement | null;
        if (mention) {
          const kind = mention.getAttribute('data-mention-kind');
          const id = mention.getAttribute('data-mention-id');
          if (kind === 'member' && id) {
            const label = mention.getAttribute('data-mention-label') || undefined;
            const m = members.find((x) => x.handle.toLowerCase() === id.toLowerCase());
            e.stopPropagation();
            if (onOpenMemberPage) {
              void onOpenMemberPage(m ? m.id : id, { fallbackLabel: label });
            } else if (m) {
              if (m.noteId) onOpenNote(m.noteId);
              else onOpenMembers?.(m.id);
            }
          } else if (kind === 'base' && id) {
            e.stopPropagation();
            onOpenBase(id);
          }
          return;
        }
        const anchorEl = el?.closest?.('a[href]') as HTMLAnchorElement | null;
        if (anchorEl) {
          const href = (anchorEl.getAttribute('href') || '').trim();
          const kind = classifyHrefKind(href);
          if (
            (kind === 'page' || kind === 'base' || (kind === 'toc' && !href.startsWith('#'))) &&
            onTurnIntoPage
          ) {
            e.preventDefault();
            e.stopPropagation();
            onTurnIntoPage(href);
            return;
          }
          if (openExternalHref(href)) {
            e.preventDefault();
            e.stopPropagation();
          }
        }
      }}
      dangerouslySetInnerHTML={{ __html: renderedHtml }}
    />
  );
};

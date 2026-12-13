import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EditorContent, useEditor } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Link from '@tiptap/extension-link';
import Highlight from '@tiptap/extension-highlight';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { WikilinkNode } from '@/components/editor/extensions/WikilinkNode';
import { CalloutNode } from '@/components/editor/extensions/CalloutNode';
import { ToggleNode } from '@/components/editor/extensions/ToggleNode';
import { MentionNode } from '@/components/editor/extensions/MentionNode';
import { ImageBlockNode } from '@/components/editor/extensions/ImageBlockNode';
import { FileAttachmentNode } from '@/components/editor/extensions/FileAttachmentNode';
import { CodeBlockNode } from '@/components/editor/extensions/CodeBlockNode';
import {
  BlockColorExtension,
  NOTION_COLORS,
  TextBgMark,
  TextColorMark,
  type NotionColorId,
} from '@/components/editor/extensions/ColorSystem';
import {
  SlashMenu,
  filterSlashCommands,
  type SlashCommandItem,
} from '@/components/editor/SlashMenu';
import {
  WikilinkPopup,
  getWikilinkChoices,
  type WikilinkChoice,
} from '@/components/editor/WikilinkPopup';
import {
  MentionPopup,
  getMentionChoices,
  type MentionChoice,
} from '@/components/editor/MentionPopup';
import { useWorkspace } from '@/context/WorkspaceContext';
import { markdownToHtml, tiptapDocToMarkdown } from '@/lib/markdown';
import { useDismissable } from '@/hooks/useDismissable';
import {
  Bold,
  Check,
  Code,
  FilePlus2,
  Hash,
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
  placeholder?: string;
  onChange: (nextMarkdown: string) => void;
  onExitEdit: () => void;
  onTurnIntoPage?: (title: string) => void;
}

const CanvasActiveRichEditor: React.FC<{
  value: string;
  centered: boolean;
  placeholder: string;
  onChange: (nextMarkdown: string) => void;
  onExitEdit: () => void;
  onTurnIntoPage?: (title: string) => void;
}> = ({ value, centered, placeholder, onChange, onExitEdit, onTurnIntoPage }) => {
  const { notes, bases, members, onOpenNote, onOpenBase, pickAssetFile, saveAsset } =
    useWorkspace();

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
  const triggerRef = useRef<TriggerState | null>(null);
  const selectedIndexRef = useRef(0);
  const notesRef = useRef(notes);
  const basesRef = useRef(bases);
  const membersRef = useRef(members);

  linkOpenRef.current = linkOpen;
  triggerRef.current = trigger;
  selectedIndexRef.current = selectedIndex;
  notesRef.current = notes;
  basesRef.current = bases;
  membersRef.current = members;

  // All existing Vault tags for #tag autocomplete
  const allVaultTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes) {
      for (const t of n.tags) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'tr'));
  }, [notes]);

  const allVaultTagsRef = useRef(allVaultTags);
  allVaultTagsRef.current = allVaultTags;

  const getTagChoices = useCallback((query: string) => {
    const q = query.trim().toLowerCase();
    const matched = allVaultTagsRef.current.filter(
      (t) => !q || t.tag.toLowerCase().includes(q)
    );
    const list = matched.slice(0, 8).map((t) => ({
      tag: t.tag,
      count: t.count,
      isNew: false,
    }));
    if (q && !matched.some((t) => t.tag.toLowerCase() === q)) {
      list.push({ tag: q, count: 0, isNew: true });
    }
    return list;
  }, []);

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
      const lower = target.toLowerCase();
      const foundBase = basesRef.current.find(
        (b) => b.id.toLowerCase() === lower || b.name.toLowerCase() === lower
      );
      if (foundBase) {
        onOpenBase(foundBase.id);
        return;
      }
      const foundNote = notesRef.current.find(
        (n) =>
          n.name.toLowerCase() === lower ||
          n.title.toLowerCase() === lower ||
          n.id.replace(/\.md$/i, '').toLowerCase() === lower
      );
      if (foundNote) onOpenNote(foundNote.id);
    },
    [onTurnIntoPage, onOpenBase, onOpenNote]
  );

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
          ed.chain()
            .focus()
            .insertImageBlock({ src: picked.relativePath, alt: picked.fileName })
            .run();
        }
        return;
      }
      if (item.id === 'file') {
        const picked = await pickAssetFile({ kind: 'any' });
        if (picked) {
          ed.chain()
            .focus()
            .insertFileAttachment({ src: picked.relativePath, name: picked.fileName })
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
      Placeholder.configure({ placeholder }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { class: 'terracota-link' },
      }),
      Highlight.configure({ multicolor: false }),
      TextColorMark,
      TextBgMark,
      BlockColorExtension,
      WikilinkNode.configure({ onNavigate: navigateTarget }),
      CalloutNode,
      ToggleNode,
      MentionNode,
      ImageBlockNode,
      FileAttachmentNode,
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
      handlePaste: (_view, event) => {
        const files = event.clipboardData?.files;
        if (!files || files.length === 0) return false;
        const imgs = Array.from(files).filter((f) => f.type.startsWith('image/'));
        if (imgs.length === 0) return false;
        event.preventDefault();
        imgs.forEach((file) => {
          const reader = new FileReader();
          reader.onload = async () => {
            if (typeof reader.result !== 'string' || !editor) return;
            const saved = await saveAsset({
              fileName: file.name || `pasted-${Date.now()}.png`,
              base64Data: reader.result,
            });
            editor
              .chain()
              .focus()
              .insertImageBlock({ src: saved.relativePath, alt: saved.fileName })
              .run();
          };
          reader.readAsDataURL(file);
        });
        return true;
      },
      handleClick: (_view, _pos, event) => {
        const targetEl = event.target as HTMLElement | null;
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
      handleKeyDown: (_view, event) => {
        const active = triggerRef.current;
        if (active) {
          const listLen =
            active.type === 'slash'
              ? filterSlashCommands(active.query).length
              : active.type === 'mention'
                ? getMentionChoices(membersRef.current, basesRef.current, active.query).length
                : active.type === 'tag'
                  ? getTagChoices(active.query).length
                  : getWikilinkChoices(notesRef.current, basesRef.current, active.query).length;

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
                  active.query
                );
                if (choices[idx]) applyMentionChoice(editor, choices[idx]);
              } else if (active.type === 'tag') {
                const tags = getTagChoices(active.query);
                if (tags[idx]) applyTagChoice(editor, tags[idx].tag);
              } else {
                const choices = getWikilinkChoices(
                  notesRef.current,
                  basesRef.current,
                  active.query
                );
                if (choices[idx]) applyWikilinkChoice(editor, choices[idx]);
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

        if (event.key === 'Escape') {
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
      if (selection.empty) {
        const $from = selection.$from;
        const textBefore = $from.parent.textBetween(
          0,
          $from.parentOffset,
          undefined,
          '\ufffc'
        );
        const wikiMatch = textBefore.match(/\[\[([^\[\]\n]*)$/);
        const mentionMatch = textBefore.match(/(?:^|\s)@([a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_-]*)$/);
        const slashMatch = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_-]*)$/);
        // #tag trigger: matches `#word` (not `# ` heading shortcut!)
        const tagMatch = textBefore.match(/(?:^|\s)#([a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_-]+)$/);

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
          const query = mentionMatch[1];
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
      const href = /^(https?:\/\/|mailto:)/i.test(raw) ? raw : `https://${raw}`;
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

  const tagChoices = useMemo(
    () => (trigger?.type === 'tag' ? getTagChoices(trigger.query) : []),
    [trigger, getTagChoices]
  );

  return (
    <div
      className="terracota-canvas-richtext terracota-editor w-full h-full overflow-y-auto cursor-text select-text"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <EditorContent editor={editor} className="w-full h-full" />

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
                query={trigger.query}
                position={trigger.position}
                selectedIndex={selectedIndex}
                onHoverIndex={setSelectedIndex}
                onSelect={(choice) => applyWikilinkChoice(editor, choice)}
              />
            )}
            {trigger.type === 'mention' && (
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
            {trigger.type === 'tag' && tagChoices.length > 0 && (
              <div
                style={{
                  top: Math.max(12, Math.min(trigger.position.top + 8, window.innerHeight - 240)),
                  left: Math.max(12, Math.min(trigger.position.left, window.innerWidth - 230)),
                  boxShadow: 'var(--shadow-lg)',
                }}
                onMouseDown={(e) => e.preventDefault()}
                className="fixed z-[185] w-52 max-h-56 overflow-y-auto rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-xs select-none"
              >
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Etiket (#tag)
                </div>
                {tagChoices.map((item, idx) => (
                  <button
                    key={item.tag}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => applyTagChoice(editor, item.tag)}
                    className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-left cursor-pointer transition outline-none ${
                      idx === selectedIndex
                        ? 'bg-[var(--vsc-hover)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Hash size={11} className="text-[var(--accent)] shrink-0" />
                      <span className="truncate">{item.tag}</span>
                    </span>
                    <span className="text-[10px] font-mono-code text-[var(--text-muted)] shrink-0">
                      {item.isNew ? 'Yeni' : item.count}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>,
          document.body
        )}

      {/* Identical Notion Floating Selection Bubble Toolbar (portaled above canvas zoom) */}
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
                <Link2 size={12} className="text-[var(--text-muted)] shrink-0" />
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
                  placeholder="https://..."
                  className="w-44 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none py-0.5"
                />
                <button
                  type="submit"
                  className="p-1 rounded text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer transition"
                  title="Bağlantıyı uygula"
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
                    title="Bağlantıyı kaldır"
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
                  title="İptal"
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
                  title="Başlık 1"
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
                  title="Başlık 2"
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
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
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
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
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
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                  }`}
                  title="Satır İçi Kod"
                >
                  <Code size={13} />
                </button>

                {/* Notion Text & Background Color Picker ("A") */}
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
                    title="Yazı ve arka plan rengi"
                  >
                    <span
                      className="text-[12px] font-bold leading-none px-1 py-0.5 rounded-[3px]"
                      style={{
                        color:
                          NOTION_COLORS.find(
                            (c) =>
                              c.id ===
                              (editor.getAttributes('textColor')?.color || 'default')
                          )?.textVar || 'var(--text-primary)',
                        backgroundColor:
                          NOTION_COLORS.find(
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
                          Yazı Rengi
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {NOTION_COLORS.map((c) => {
                            const active =
                              (editor.getAttributes('textColor')?.color || 'default') ===
                              c.id;
                            return (
                              <button
                                key={`fg-${c.id}`}
                                type="button"
                                title={c.labelTr}
                                onClick={() => {
                                  editor.chain().focus().setTextColor(c.id as NotionColorId).run();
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
                          Arka Plan
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {NOTION_COLORS.map((c) => {
                            const active =
                              (editor.getAttributes('textBg')?.bg || 'default') === c.id;
                            return (
                              <button
                                key={`bg-${c.id}`}
                                type="button"
                                title={c.labelTr}
                                onClick={() => {
                                  editor.chain().focus().setTextBg(c.id as NotionColorId).run();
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
                                {c.id === 'default' ? '∅' : 'A'}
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
                  title="Link Ekle"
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
                    title="Sayfa Haline Getir"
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
  // Style bare #tags in text segments (outside HTML tags) as clean accent pills
  return html.replace(/(<[^>]+>)|((?:^|[\s(>])#[a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_-]{2,40})/g, (m, tag, hashTag) => {
    if (tag) return tag;
    const match = String(hashTag).match(/^([\s(>]*)(#.+)$/);
    if (!match) return m;
    return `${match[1]}<span class="terracota-inline-tag">${match[2]}</span>`;
  });
}

export const CanvasRichText: React.FC<CanvasRichTextProps> = ({
  value,
  isEditing,
  centered = false,
  placeholder = 'Metin yaz...',
  onChange,
  onExitEdit,
  onTurnIntoPage,
}) => {
  const { members, onOpenNote, onOpenBase } = useWorkspace();

  const renderedHtml = useMemo(
    () => (value && value.trim() ? highlightInlineTagsInHtml(markdownToHtml(value)) : ''),
    [value]
  );

  if (isEditing) {
    return (
      <CanvasActiveRichEditor
        value={value}
        centered={centered}
        placeholder={placeholder}
        onChange={onChange}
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
        {placeholder}
      </div>
    );
  }

  return (
    <div
      className={`terracota-canvas-richtext w-full h-full overflow-hidden text-[13px] leading-snug text-[var(--text-primary)] ${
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
            const m = members.find((x) => x.handle === id.toLowerCase());
            if (m) {
              e.stopPropagation();
              onOpenNote(m.id);
            }
          } else if (kind === 'base' && id) {
            e.stopPropagation();
            onOpenBase(id);
          }
        }
      }}
      dangerouslySetInnerHTML={{ __html: renderedHtml }}
    />
  );
};

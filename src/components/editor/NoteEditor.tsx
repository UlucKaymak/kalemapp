import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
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
import { SlashMenu, filterSlashCommands, type SlashCommandItem } from './SlashMenu';
import {
  WikilinkPopup,
  getWikilinkChoices,
  type WikilinkChoice,
} from './WikilinkPopup';
import { PropertiesBar } from './PropertiesBar';
import {
  Bold,
  Code,
  Code2,
  Eye,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Smile,
  Strikethrough,
  Trash2,
  Check,
  Sparkles,
} from 'lucide-react';

interface NoteEditorProps {
  note: NoteDocument;
  allNotes: NoteSummary[];
  onSave: (noteId: string, content: string, frontmatter: NoteFrontmatter) => Promise<void>;
  onSaveRaw: (noteId: string, raw: string) => Promise<void>;
  onRename: (noteId: string, newTitle: string) => Promise<void>;
  onDelete: (noteId: string) => Promise<void>;
  onNavigateWikilink: (target: string) => void;
  onSelectTag?: (tag: string) => void;
}

const EMOJI_PRESETS = ['🏺', '📝', '✨', '🌿', '🔥', '📚', '🧠', '☀️', '🎨', '🗂️', '⚡', '🧭', '🕸️', '🏔️', '☕', '🎯'];

const COVER_PRESETS = [
  { id: '', label: 'Kapak Yok' },
  { id: 'terracotta', label: 'Terracotta' },
  { id: 'kiln', label: 'Fırın Kili' },
  { id: 'sage', label: 'Adaçayı' },
  { id: 'desert', label: 'Çöl Kumu' },
  { id: 'mediterranean', label: 'Akdeniz' },
];

interface TriggerState {
  type: 'slash' | 'wikilink';
  query: string;
  rangeFrom: number;
  rangeTo: number;
  position: { top: number; left: number };
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  note,
  allNotes,
  onSave,
  onSaveRaw,
  onRename,
  onDelete,
  onNavigateWikilink,
  onSelectTag,
}) => {
  const [mode, setMode] = useState<'rich' | 'source'>('rich');
  const [titleInput, setTitleInput] = useState(note.title);
  const [frontmatter, setFrontmatter] = useState<NoteFrontmatter>(note.frontmatter);
  const [rawText, setRawText] = useState(note.raw);
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showCoverPicker, setShowCoverPicker] = useState(false);

  const [trigger, setTrigger] = useState<TriggerState | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const noteIdRef = useRef(note.id);
  const frontmatterRef = useRef(frontmatter);
  const saveTimerRef = useRef<number | null>(null);
  const triggerRef = useRef<TriggerState | null>(null);
  const selectedIndexRef = useRef(0);
  const allNotesRef = useRef(allNotes);
  const suppressEditorChangeRef = useRef(false);

  frontmatterRef.current = frontmatter;
  triggerRef.current = trigger;
  selectedIndexRef.current = selectedIndex;
  allNotesRef.current = allNotes;

  const scheduleRichSave = useCallback(
    (nextContent: string, nextFm: NoteFrontmatter) => {
      setSaveState('saving');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const targetId = noteIdRef.current;
      saveTimerRef.current = window.setTimeout(async () => {
        await onSave(targetId, nextContent, nextFm);
        setSaveState('saved');
      }, 360);
    },
    [onSave]
  );

  const scheduleRawSave = useCallback(
    (nextRaw: string) => {
      setSaveState('saving');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const targetId = noteIdRef.current;
      saveTimerRef.current = window.setTimeout(async () => {
        await onSaveRaw(targetId, nextRaw);
        setSaveState('saved');
      }, 400);
    },
    [onSaveRaw]
  );

  const applySlashCommand = useCallback((ed: ReturnType<typeof useEditor>, item: SlashCommandItem) => {
    const active = triggerRef.current;
    if (!ed || !active) return;
    ed.chain().focus().deleteRange({ from: active.rangeFrom, to: active.rangeTo }).run();
    item.run(ed);
    setTrigger(null);
    setSelectedIndex(0);
  }, []);

  const applyWikilinkChoice = useCallback((ed: ReturnType<typeof useEditor>, choice: WikilinkChoice) => {
    const active = triggerRef.current;
    if (!ed || !active) return;
    ed.chain()
      .focus()
      .deleteRange({ from: active.rangeFrom, to: active.rangeTo })
      .insertWikilink({ target: choice.target, label: choice.target })
      .run();
    setTrigger(null);
    setSelectedIndex(0);
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Placeholder.configure({
        placeholder: 'Yazmaya başla... Blok eklemek için "/", not bağlamak için "[[" yaz.',
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Link.configure({ openOnClick: false }),
      Highlight,
      WikilinkNode.configure({ onNavigate: onNavigateWikilink }),
      CalloutNode,
      ToggleNode,
    ],
    content: markdownToHtml(note.content),
    editorProps: {
      handleKeyDown: (_view, event) => {
        const active = triggerRef.current;
        if (!active) return false;

        const listLength =
          active.type === 'slash'
            ? filterSlashCommands(active.query).length
            : getWikilinkChoices(allNotesRef.current, active.query).length;

        if (event.key === 'ArrowDown') {
          event.preventDefault();
          if (listLength > 0) {
            setSelectedIndex((prev) => (prev + 1) % listLength);
          }
          return true;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          if (listLength > 0) {
            setSelectedIndex((prev) => (prev - 1 + listLength) % listLength);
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
          event.preventDefault();
          if (active.type === 'slash') {
            const cmds = filterSlashCommands(active.query);
            const chosen = cmds[selectedIndexRef.current] || cmds[0];
            if (chosen && editor) applySlashCommand(editor, chosen);
          } else {
            const choices = getWikilinkChoices(allNotesRef.current, active.query);
            const chosen = choices[selectedIndexRef.current] || choices[0];
            if (chosen && editor) applyWikilinkChoice(editor, chosen);
          }
          return true;
        }
        return false;
      },
      handleClick: (_view, _pos, event) => {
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
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      if (suppressEditorChangeRef.current) return;

      // Detect `/` slash command or `[[` wikilink trigger near cursor
      const { selection } = ed.state;
      if (selection.empty) {
        const $from = selection.$from;
        const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
        const wikiMatch = textBefore.match(/\[\[([^\[\]\n]*)$/);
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

  // Sync editor whenever user switches to a different note
  useEffect(() => {
    noteIdRef.current = note.id;
    setTitleInput(note.title);
    setFrontmatter(note.frontmatter);
    setRawText(note.raw);
    setTrigger(null);
    setShowEmojiPicker(false);
    setShowCoverPicker(false);
    setSaveState('saved');

    if (editor) {
      suppressEditorChangeRef.current = true;
      editor.commands.setContent(markdownToHtml(note.content), false);
      suppressEditorChangeRef.current = false;
    }
  }, [note.id, editor]);

  // Also refresh content when switching from source mode back to rich mode
  const switchMode = async (nextMode: 'rich' | 'source') => {
    if (nextMode === mode) return;
    if (nextMode === 'source' && editor) {
      const md = tiptapDocToMarkdown(editor.state.doc);
      setRawText(serializeFrontmatter(frontmatter, md));
    } else if (nextMode === 'rich' && editor) {
      await onSaveRaw(note.id, rawText);
      const parsed = parseFrontmatter(rawText);
      setFrontmatter(parsed.frontmatter);
      suppressEditorChangeRef.current = true;
      editor.commands.setContent(markdownToHtml(parsed.content), false);
      suppressEditorChangeRef.current = false;
    }
    setMode(nextMode);
  };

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

  const wordCount = editor
    ? editor.getText().trim().split(/\s+/).filter(Boolean).length
    : note.wordCount;

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[var(--bg-canvas)]">
      {/* Compact Editor Action Toolbar */}
      <div className="flex items-center justify-between gap-3 px-5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 backdrop-blur-sm shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          {mode === 'rich' && editor && (
            <div className="flex items-center gap-0.5 bg-[var(--bg-sidebar)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBold().run()}
                className={`p-1.5 rounded-md cursor-pointer transition ${
                  editor.isActive('bold')
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
                title="Kalın (Cmd+B)"
              >
                <Bold size={13} />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleItalic().run()}
                className={`p-1.5 rounded-md cursor-pointer transition ${
                  editor.isActive('italic')
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
                title="İtalik (Cmd+I)"
              >
                <Italic size={13} />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleStrike().run()}
                className={`p-1.5 rounded-md cursor-pointer transition ${
                  editor.isActive('strike')
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
                title="Üstü Çizili"
              >
                <Strikethrough size={13} />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleCode().run()}
                className={`p-1.5 rounded-md cursor-pointer transition ${
                  editor.isActive('code')
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
                title="Satır İçi Kod"
              >
                <Code size={13} />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleHighlight().run()}
                className={`p-1.5 rounded-md cursor-pointer transition ${
                  editor.isActive('highlight')
                    ? 'bg-[var(--ochre)] text-white'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
                title="Vurgula (==metin==)"
              >
                <Highlighter size={13} />
              </button>
            </div>
          )}

          <span className="text-[11px] text-[var(--text-muted)] hidden md:inline ml-2 truncate">
            {note.path}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
            {saveState === 'saving' ? (
              <>
                <Sparkles size={11} className="text-[var(--accent)] animate-pulse" />
                Kaydediliyor…
              </>
            ) : (
              <>
                <Check size={11} className="text-[var(--sage)]" />
                {wordCount} kelime
              </>
            )}
          </span>

          {/* Rich / Source Switcher */}
          <div className="flex items-center bg-[var(--bg-sidebar)] p-0.5 rounded-lg border border-[var(--border-subtle)] text-xs">
            <button
              type="button"
              onClick={() => switchMode('rich')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition cursor-pointer ${
                mode === 'rich'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Eye size={12} />
              Blok
            </button>
            <button
              type="button"
              onClick={() => switchMode('source')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition cursor-pointer ${
                mode === 'source'
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Code2 size={12} />
              Markdown
            </button>
          </div>

          <button
            type="button"
            onClick={() => onDelete(note.id)}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--crimson)] hover:bg-[var(--crimson-soft)] transition cursor-pointer"
            title="Notu sil"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* Main Scrollable Document Canvas */}
      <div className="flex-1 overflow-y-auto">
        {mode === 'rich' ? (
          <div>
            {/* Optional Cover Banner */}
            {frontmatter.cover && (
              <div
                className={`h-36 w-full relative cover-${frontmatter.cover}`}
              >
                <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg-canvas)]/35 to-transparent" />
              </div>
            )}

            <div className="max-w-3xl mx-auto px-8 sm:px-12 pt-8 pb-24">
              {/* Hover controls: Icon & Cover */}
              <div className="flex items-center gap-2 mb-3 text-xs text-[var(--text-muted)] relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowEmojiPicker((v) => !v);
                    setShowCoverPicker(false);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition cursor-pointer"
                >
                  <Smile size={13} />
                  {frontmatter.icon ? 'İkonu Değiştir' : 'İkon Ekle'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowCoverPicker((v) => !v);
                    setShowEmojiPicker(false);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition cursor-pointer"
                >
                  <ImageIcon size={13} />
                  {frontmatter.cover ? 'Kapağı Değiştir' : 'Kapak Ekle'}
                </button>

                {showEmojiPicker && (
                  <div
                    className="absolute left-0 top-8 z-30 p-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] grid grid-cols-8 gap-1"
                    style={{ boxShadow: 'var(--shadow-md)' }}
                  >
                    {EMOJI_PRESETS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          handleFrontmatterChange({ ...frontmatter, icon: emoji });
                          setShowEmojiPicker(false);
                        }}
                        className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center text-base cursor-pointer"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}

                {showCoverPicker && (
                  <div
                    className="absolute left-24 top-8 z-30 p-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex flex-wrap gap-1.5 w-64"
                    style={{ boxShadow: 'var(--shadow-md)' }}
                  >
                    {COVER_PRESETS.map((cov) => (
                      <button
                        key={cov.id || 'none'}
                        type="button"
                        onClick={() => {
                          const next = { ...frontmatter };
                          if (cov.id) next.cover = cov.id;
                          else delete next.cover;
                          handleFrontmatterChange(next);
                          setShowCoverPicker(false);
                        }}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] hover:border-[var(--accent)] text-xs text-[var(--text-primary)] cursor-pointer"
                      >
                        {cov.id && (
                          <span className={`w-3.5 h-3.5 rounded-full cover-${cov.id}`} />
                        )}
                        {cov.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Page Icon + Editable Serif Display Title */}
              <div className="flex items-start gap-3 mb-5">
                {frontmatter.icon && (
                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker((v) => !v)}
                    className="text-4xl leading-none mt-1 hover:scale-110 transition cursor-pointer select-none"
                    title="İkonu değiştir"
                  >
                    {frontmatter.icon}
                  </button>
                )}
                <input
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  onBlur={commitTitleRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                      editor?.commands.focus('start');
                    }
                  }}
                  placeholder="Adsız Not"
                  className="font-serif-display text-4xl sm:text-[42px] leading-tight tracking-tight bg-transparent border-none outline-none w-full text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
              </div>

              {/* Notion-style Frontmatter Properties */}
              <PropertiesBar
                frontmatter={frontmatter}
                onChange={handleFrontmatterChange}
                onSelectTag={onSelectTag}
              />

              {/* TipTap Hybrid Block Canvas */}
              <div className="terracota-editor">
                <EditorContent editor={editor} />
              </div>
            </div>
          </div>
        ) : (
          /* Raw Markdown + YAML Frontmatter Source Mode */
          <div className="max-w-4xl mx-auto px-8 py-6 h-full flex flex-col">
            <div className="text-xs text-[var(--text-muted)] mb-2 flex items-center justify-between">
              <span>Ham YAML Frontmatter & Markdown Kaynağı (.md)</span>
              <span className="font-mono-code">{note.path}</span>
            </div>
            <textarea
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                scheduleRawSave(e.target.value);
              }}
              spellCheck={false}
              className="flex-1 w-full min-h-[520px] p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-mono-code text-sm leading-relaxed text-[var(--text-primary)] outline-none focus:border-[var(--accent)] resize-none"
            />
          </div>
        )}
      </div>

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
          query={trigger.query}
          position={trigger.position}
          selectedIndex={selectedIndex}
          onHoverIndex={setSelectedIndex}
          onSelect={(choice) => applyWikilinkChoice(editor, choice)}
        />
      )}
    </div>
  );
};

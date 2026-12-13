import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  DatabaseConfig,
  NoteDocument,
  NoteFrontmatter,
  ThemeMode,
  VaultIndex,
} from '@shared/types';
import { getVaultClient } from '@/lib/vaultClient';
import { Sidebar } from '@/components/sidebar/Sidebar';
import { NoteEditor } from '@/components/editor/NoteEditor';
import { InspectorPanel } from '@/components/inspector/InspectorPanel';
import { GraphView } from '@/components/graph/GraphView';
import { DatabaseView } from '@/components/database/DatabaseView';
import { CommandPalette } from '@/components/search/CommandPalette';
import {
  Network,
  PanelLeft,
  PanelRight,
  FilePlus,
  X,
} from 'lucide-react';

type ActiveView = 'note' | 'database' | 'graph';

interface PromptModalState {
  type: 'folder' | 'database';
  parentFolder: string;
}

export const App: React.FC = () => {
  const client = useMemo(() => getVaultClient(), []);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('terracota_theme');
    return saved === 'light' || saved === 'dark' ? saved : 'dark';
  });

  const [vault, setVault] = useState<VaultIndex | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>('note');
  const [activeNote, setActiveNote] = useState<NoteDocument | null>(null);
  const [activeDatabaseId, setActiveDatabaseId] = useState<string | null>(null);
  const [graphLocalMode, setGraphLocalMode] = useState(false);

  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);

  const [modal, setModal] = useState<PromptModalState | null>(null);
  const [modalInput, setModalInput] = useState('');
  const [modalIcon, setModalIcon] = useState('🗂️');

  // Apply theme attribute to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('terracota_theme', theme);
  }, [theme]);

  const refreshVault = useCallback(
    async (preferredNoteId?: string) => {
      const index = await client.scanVault();
      setVault(index);

      const targetNoteId = preferredNoteId ?? activeNote?.id;
      if (targetNoteId) {
        const doc = await client.readNote(targetNoteId);
        if (doc) {
          setActiveNote(doc);
          return index;
        }
      }

      if (!activeNote && index.notes.length > 0) {
        const welcome =
          index.notes.find((n) => n.name.toLowerCase().includes('hoş geldin')) ||
          index.notes[0];
        const doc = await client.readNote(welcome.id);
        if (doc) setActiveNote(doc);
      }

      return index;
    },
    [client, activeNote]
  );

  // Initial load + external file watcher subscription
  useEffect(() => {
    let mounted = true;
    (async () => {
      const index = await client.scanVault();
      if (!mounted) return;
      setVault(index);
      if (index.notes.length > 0) {
        const welcome =
          index.notes.find((n) => n.name.toLowerCase().includes('hoş geldin')) ||
          index.notes[0];
        const doc = await client.readNote(welcome.id);
        if (mounted && doc) setActiveNote(doc);
      }
    })();

    const unsubscribe = client.onVaultChanged(async () => {
      const index = await client.scanVault();
      if (!mounted) return;
      setVault(index);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [client]);

  const openNote = useCallback(
    async (noteId: string) => {
      const doc = await client.readNote(noteId);
      if (doc) {
        setActiveNote(doc);
        setActiveView('note');
      }
    },
    [client]
  );

  const openDatabase = useCallback((dbId: string) => {
    setActiveDatabaseId(dbId);
    setActiveView('database');
  }, []);

  const handleCreateNote = useCallback(
    async (folder = '', title = 'Yeni Not', frontmatter?: NoteFrontmatter) => {
      const created = await client.createNote({
        folder,
        title,
        frontmatter: {
          icon: '📝',
          ...frontmatter,
        },
        content: '',
      });
      const index = await client.scanVault();
      setVault(index);
      setActiveNote(created);
      setActiveView('note');
    },
    [client]
  );

  // Global keyboard shortcuts (Cmd+K, Cmd+N, Cmd+G)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (!meta) return;

      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setGraphLocalMode(false);
        setActiveView((v) => (v === 'graph' ? 'note' : 'graph'));
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleCreateNote('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCreateNote]);

  const handleSaveNote = useCallback(
    async (noteId: string, content: string, frontmatter: NoteFrontmatter) => {
      const updated = await client.writeNote(noteId, { content, frontmatter });
      setActiveNote((prev) => (prev && prev.id === noteId ? updated : prev));
      const index = await client.scanVault();
      setVault(index);
    },
    [client]
  );

  const handleSaveNoteRaw = useCallback(
    async (noteId: string, raw: string) => {
      const updated = await client.writeNoteRaw(noteId, raw);
      setActiveNote((prev) => (prev && prev.id === noteId ? updated : prev));
      const index = await client.scanVault();
      setVault(index);
    },
    [client]
  );

  const handleRenameNote = useCallback(
    async (noteId: string, newTitle: string) => {
      const renamed = await client.renameNote(noteId, newTitle);
      if (renamed) {
        setActiveNote(renamed);
        const index = await client.scanVault();
        setVault(index);
      }
    },
    [client]
  );

  const handleDeleteNote = useCallback(
    async (noteId: string) => {
      await client.deleteNote(noteId);
      const index = await client.scanVault();
      setVault(index);
      if (activeNote?.id === noteId) {
        if (index.notes.length > 0) {
          const next = await client.readNote(index.notes[0].id);
          setActiveNote(next);
        } else {
          setActiveNote(null);
        }
      }
    },
    [client, activeNote]
  );

  const handleNavigateWikilink = useCallback(
    async (target: string) => {
      if (!vault) return;
      const lower = target.toLowerCase();
      const found = vault.notes.find(
        (n) =>
          n.name.toLowerCase() === lower ||
          n.title.toLowerCase() === lower ||
          n.id.replace(/\.md$/i, '').toLowerCase() === lower
      );

      if (found) {
        await openNote(found.id);
      } else {
        // Create the linked note automatically just like Obsidian!
        await handleCreateNote('', target, { icon: '✨' });
      }
    },
    [vault, openNote, handleCreateNote]
  );

  const handleUpdateRecordFrontmatter = useCallback(
    async (noteId: string, patch: Partial<NoteFrontmatter>) => {
      const existing = await client.readNote(noteId);
      if (!existing) return;
      const nextFm: NoteFrontmatter = { ...existing.frontmatter, ...patch };
      const updated = await client.writeNote(noteId, {
        content: existing.content,
        frontmatter: nextFm,
      });
      if (activeNote?.id === noteId) {
        setActiveNote(updated);
      }
      const index = await client.scanVault();
      setVault(index);
    },
    [client, activeNote]
  );

  const handleCreateDatabaseRecord = useCallback(
    async (folder: string, title: string, frontmatter: NoteFrontmatter) => {
      await client.createNote({
        folder,
        title,
        frontmatter,
        content: '',
      });
      const index = await client.scanVault();
      setVault(index);
    },
    [client]
  );

  const handleUpdateDatabaseConfig = useCallback(
    async (config: DatabaseConfig) => {
      await client.updateDatabaseConfig(config);
      const index = await client.scanVault();
      setVault(index);
    },
    [client]
  );

  const handleSwitchVault = useCallback(async () => {
    const newIndex = await client.selectVaultFolder();
    if (newIndex) {
      setVault(newIndex);
      setActiveTagFilter(null);
      if (newIndex.notes.length > 0) {
        const first = await client.readNote(newIndex.notes[0].id);
        setActiveNote(first);
        setActiveView('note');
      } else {
        setActiveNote(null);
      }
    }
  }, [client]);

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = modalInput.trim();
    if (!trimmed || !modal) return;

    if (modal.type === 'folder') {
      await client.createFolder(modal.parentFolder, trimmed);
      const index = await client.scanVault();
      setVault(index);
    } else {
      const db = await client.createDatabase({
        parentFolder: modal.parentFolder,
        name: trimmed,
        icon: modalIcon,
      });
      const index = await client.scanVault();
      setVault(index);
      setActiveDatabaseId(db.id);
      setActiveView('database');
    }

    setModal(null);
    setModalInput('');
  };

  const activeDatabase = useMemo(
    () => vault?.databases.find((d) => d.id === activeDatabaseId) || null,
    [vault, activeDatabaseId]
  );

  const activeBacklinks = useMemo(() => {
    if (!vault || !activeNote) return [];
    return vault.backlinks[activeNote.id] || [];
  }, [vault, activeNote]);

  if (!vault) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[var(--accent)] text-white flex items-center justify-center font-serif-display text-2xl shadow-md">
            T
          </div>
          <span className="text-xs tracking-wide text-[var(--text-muted)]">
            Terracota Vault yükleniyor…
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Left Navigation Sidebar */}
      {sidebarOpen && (
        <Sidebar
          vaultName={vault.vaultName}
          vaultPath={vault.vaultPath}
          tree={vault.tree}
          notes={vault.notes}
          databases={vault.databases}
          allTags={vault.allTags}
          activeView={activeView}
          activeNoteId={activeNote?.id ?? null}
          activeDatabaseId={activeDatabaseId}
          activeTagFilter={activeTagFilter}
          theme={theme}
          onSelectNote={openNote}
          onSelectDatabase={openDatabase}
          onOpenGraph={() => {
            setGraphLocalMode(false);
            setActiveView('graph');
          }}
          onOpenSearch={() => setSearchOpen(true)}
          onCreateNote={(folder) => handleCreateNote(folder || '')}
          onCreateFolder={(parentFolder) => {
            setModal({ type: 'folder', parentFolder: parentFolder || '' });
            setModalInput('');
          }}
          onCreateDatabase={() => {
            setModal({ type: 'database', parentFolder: '' });
            setModalInput('');
            setModalIcon('🗂️');
          }}
          onSelectTagFilter={setActiveTagFilter}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onSwitchVault={handleSwitchVault}
        />
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Top Frameless Window Header Bar */}
        <header
          className={`titlebar-drag h-11 shrink-0 flex items-center justify-between px-4 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] ${
            !sidebarOpen ? 'pl-20' : ''
          }`}
        >
          <div className="titlebar-no-drag flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
              title="Kenar çubuğunu aç/kapat"
            >
              <PanelLeft size={15} />
            </button>

            <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] truncate">
              {activeView === 'note' && activeNote && (
                <>
                  {activeNote.folder && (
                    <>
                      <span className="text-[var(--text-muted)]">{activeNote.folder}</span>
                      <span className="text-[var(--text-muted)]">/</span>
                    </>
                  )}
                  <span className="font-medium text-[var(--text-primary)] truncate flex items-center gap-1.5">
                    {activeNote.icon && <span>{activeNote.icon}</span>}
                    {activeNote.title}
                  </span>
                </>
              )}
              {activeView === 'database' && activeDatabase && (
                <span className="font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                  <span>{activeDatabase.icon}</span>
                  {activeDatabase.name}
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)]">
                    Veritabanı
                  </span>
                </span>
              )}
              {activeView === 'graph' && (
                <span className="font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                  <Network size={13} className="text-[var(--accent)]" />
                  Graph View
                </span>
              )}
            </div>
          </div>

          <div className="titlebar-no-drag flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleCreateNote('')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-[var(--bg-hover)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
              title="Yeni Not (Cmd+N)"
            >
              <FilePlus size={13} />
              <span className="hidden sm:inline">Yeni Not</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setGraphLocalMode(false);
                setActiveView((v) => (v === 'graph' ? 'note' : 'graph'));
              }}
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                activeView === 'graph'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
              title="Graph View (Cmd+G)"
            >
              <Network size={15} />
            </button>

            {activeView === 'note' && (
              <button
                type="button"
                onClick={() => setInspectorOpen((v) => !v)}
                className={`p-1.5 rounded-lg transition cursor-pointer hidden xl:flex ${
                  inspectorOpen
                    ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'
                }`}
                title="Sağ paneli (Backlinks & Outline) aç/kapat"
              >
                <PanelRight size={15} />
              </button>
            )}
          </div>
        </header>

        {/* Active Workspace Pane */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {activeView === 'note' && activeNote && (
            <>
              <NoteEditor
                note={activeNote}
                allNotes={vault.notes}
                onSave={handleSaveNote}
                onSaveRaw={handleSaveNoteRaw}
                onRename={handleRenameNote}
                onDelete={handleDeleteNote}
                onNavigateWikilink={handleNavigateWikilink}
                onSelectTag={(tag) => setActiveTagFilter(tag)}
              />
              {inspectorOpen && (
                <InspectorPanel
                  note={activeNote}
                  allNotes={vault.notes}
                  backlinks={activeBacklinks}
                  onOpenNote={openNote}
                  onNavigateWikilink={handleNavigateWikilink}
                  onOpenLocalGraph={() => {
                    setGraphLocalMode(true);
                    setActiveView('graph');
                  }}
                />
              )}
            </>
          )}

          {activeView === 'note' && !activeNote && (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
              <span className="text-5xl mb-4">🏺</span>
              <h2 className="font-serif-display text-3xl mb-2">
                Terracota Çalışma Alanı Boş
              </h2>
              <p className="text-sm text-[var(--text-muted)] mb-5 max-w-md">
                İlk yerel Markdown notunu oluşturarak fikirlerini, görevlerini ve bilgi ağını inşa etmeye başla.
              </p>
              <button
                type="button"
                onClick={() => handleCreateNote('', 'İlk Notum')}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium transition cursor-pointer"
              >
                + Yeni Not Oluştur
              </button>
            </div>
          )}

          {activeView === 'database' && activeDatabase && (
            <DatabaseView
              database={activeDatabase}
              notes={vault.notes}
              onOpenNote={openNote}
              onUpdateNoteFrontmatter={handleUpdateRecordFrontmatter}
              onCreateRecord={handleCreateDatabaseRecord}
              onUpdateDatabaseConfig={handleUpdateDatabaseConfig}
            />
          )}

          {activeView === 'graph' && (
            <GraphView
              notes={vault.notes}
              activeNoteId={activeNote?.id ?? null}
              initialLocalMode={graphLocalMode}
              theme={theme}
              onOpenNote={openNote}
              onSelectTagFilter={(tag) => {
                setActiveTagFilter(tag);
                setSidebarOpen(true);
              }}
            />
          )}
        </div>
      </div>

      {/* Cmd+K Command Palette */}
      <CommandPalette
        open={searchOpen}
        notes={vault.notes}
        databases={vault.databases}
        theme={theme}
        onClose={() => setSearchOpen(false)}
        onSelectNote={openNote}
        onSelectDatabase={openDatabase}
        onCreateNoteWithTitle={(title) => handleCreateNote('', title)}
        onCreateDatabase={() => {
          setModal({ type: 'database', parentFolder: '' });
          setModalInput('');
          setModalIcon('🗂️');
        }}
        onOpenGraph={() => {
          setGraphLocalMode(false);
          setActiveView('graph');
        }}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onSwitchVault={handleSwitchVault}
      />

      {/* Inline Create Folder / Create Database Modal */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] px-4"
          onMouseDown={() => setModal(null)}
        >
          <form
            onSubmit={handleModalSubmit}
            onMouseDown={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-serif-display text-2xl text-[var(--text-primary)]">
                {modal.type === 'folder' ? 'Yeni Klasör Oluştur' : 'Yeni Veritabanı Oluştur'}
              </h3>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {modal.type === 'database' && (
              <div className="mb-3">
                <label className="block text-xs text-[var(--text-muted)] mb-1.5">
                  İkon Seç
                </label>
                <div className="flex gap-1.5 flex-wrap">
                  {['🗂️', '🏺', '🚀', '📚', '✅', '🎯', '💡', '📅'].map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setModalIcon(ic)}
                      className={`w-9 h-9 rounded-lg border text-base flex items-center justify-center cursor-pointer transition ${
                        modalIcon === ic
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {ic}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <label className="block text-xs text-[var(--text-muted)] mb-1.5">
              {modal.type === 'folder' ? 'Klasör Adı' : 'Veritabanı Adı'}
            </label>
            <input
              autoFocus
              type="text"
              value={modalInput}
              onChange={(e) => setModalInput(e.target.value)}
              placeholder={
                modal.type === 'folder' ? 'Örn: Araştırmalar' : 'Örn: Okuma Listesi'
              }
              className="w-full px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] mb-4"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="px-3.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                İptal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer"
              >
                Oluştur
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

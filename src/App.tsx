import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DatabaseConfig,
  NoteDocument,
  NoteFrontmatter,
  ThemeMode,
  VaultIndex,
  VaultKind,
} from '@shared/types';
import { getVaultClient } from '@/lib/vaultClient';
import { WorkspaceProvider } from '@/context/WorkspaceContext';
import { useDismissable } from '@/hooks/useDismissable';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ActivityBar, type ActivityPanel } from '@/components/vscode/ActivityBar';
import { SideBar, type EditorTab } from '@/components/vscode/SideBar';
import { TitleBar } from '@/components/vscode/TitleBar';
import { TabBar } from '@/components/vscode/TabBar';
import { StatusBar } from '@/components/vscode/StatusBar';
import { NoteEditor } from '@/components/editor/NoteEditor';
import { SidePeekPanel } from '@/components/editor/SidePeekPanel';
import { InspectorPanel } from '@/components/inspector/InspectorPanel';
import { GraphView } from '@/components/graph/GraphView';
import { BaseView } from '@/components/database/BaseView';
import { CommandPalette } from '@/components/search/CommandPalette';
import {
  FilePlus,
  Network,
  Database,
  Search,
  SquarePen,
  TableProperties,
  X,
} from 'lucide-react';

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

  // VS Code Shell Layout State
  const [activePanel, setActivePanel] = useState<ActivityPanel>('explorer');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(262);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [vaultKind, setVaultKind] = useState<VaultKind>('personal');
  const [showStatusBar, setShowStatusBar] = useState<boolean>(() => {
    return localStorage.getItem('terracota_show_status_bar') === 'true';
  });

  useEffect(() => {
    localStorage.setItem('terracota_show_status_bar', String(showStatusBar));
  }, [showStatusBar]);

  // Multi-Tab Workspace State (VS Code style)
  const [openTabs, setOpenTabs] = useState<EditorTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [loadedNotes, setLoadedNotes] = useState<Record<string, NoteDocument>>({});
  const [peekNoteId, setPeekNoteId] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<'rich' | 'source'>('rich');
  const [graphLocalMode, setGraphLocalMode] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [modal, setModal] = useState<PromptModalState | null>(null);
  const [modalInput, setModalInput] = useState('');
  const [modalIcon, setModalIcon] = useState('🗂️');
  const closeModal = useCallback(() => setModal(null), []);
  useDismissable(modal !== null, closeModal);

  // Local-first "Who am I?" user identity & read @mention tracking
  const [currentUserHandle, setCurrentUserHandle] = useState<string>(() => {
    return localStorage.getItem('terracota_current_user') || '';
  });
  const [readMentionIds, setReadMentionIds] = useState<Set<string>>(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem('terracota_read_mentions') || '[]'
      ) as string[];
      return new Set(saved);
    } catch {
      return new Set();
    }
  });

  useEffect(() => {
    if (currentUserHandle) {
      localStorage.setItem('terracota_current_user', currentUserHandle);
    }
  }, [currentUserHandle]);

  useEffect(() => {
    if (!currentUserHandle && vault && vault.members.length > 0) {
      setCurrentUserHandle(vault.members[0].handle);
    }
  }, [vault, currentUserHandle]);

  const markMentionRead = useCallback((mentionId: string) => {
    setReadMentionIds((prev) => {
      if (prev.has(mentionId)) return prev;
      const next = new Set(prev);
      next.add(mentionId);
      localStorage.setItem('terracota_read_mentions', JSON.stringify(Array.from(next)));
      return next;
    });
  }, []);

  const markAllMentionsRead = useCallback(() => {
    if (!vault || !currentUserHandle) return;
    const list = vault.mentions[currentUserHandle] || [];
    setReadMentionIds((prev) => {
      const next = new Set(prev);
      for (const m of list) next.add(m.id);
      localStorage.setItem('terracota_read_mentions', JSON.stringify(Array.from(next)));
      return next;
    });
  }, [vault, currentUserHandle]);

  const isResizingRef = useRef(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('terracota_theme', theme);
  }, [theme]);

  // Resizable VS Code Sidebar Sash handlers
  const handleStartResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isResizingRef.current = true;
    const startX = e.clientX;
    const startWidth = sidebarWidth;

    const onMove = (ev: MouseEvent) => {
      if (!isResizingRef.current) return;
      const next = Math.min(Math.max(startWidth + (ev.clientX - startX), 200), 460);
      setSidebarWidth(next);
    };

    const onUp = () => {
      isResizingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [sidebarWidth]);

  // Open a Note in a VS Code Tab
  const openNote = useCallback(
    async (noteId: string) => {
      const doc = await client.readNote(noteId);
      if (!doc) return;
      setLoadedNotes((prev) => ({ ...prev, [doc.id]: doc }));
      const tabId = `note:${doc.id}`;
      setOpenTabs((prev) => {
        if (prev.some((t) => t.id === tabId)) {
          return prev.map((t) =>
            t.id === tabId ? { ...t, title: doc.title, icon: doc.icon } : t
          );
        }
        return [
          ...prev,
          { id: tabId, kind: 'note', title: doc.title, icon: doc.icon },
        ];
      });
      setActiveTabId(tabId);
    },
    [client]
  );

  // Open a Note in Notion Side Peek (right drawer, without leaving current page/Base)
  const openPeekNote = useCallback(
    async (noteId: string) => {
      const doc = await client.readNote(noteId);
      if (!doc) return;
      setLoadedNotes((prev) => ({ ...prev, [doc.id]: doc }));
      setPeekNoteId(doc.id);
    },
    [client]
  );

  // Open a Database in a VS Code Tab
  const openDatabase = useCallback(
    (dbId: string, dbMeta?: DatabaseConfig) => {
      const db = dbMeta || vault?.databases.find((d) => d.id === dbId);
      const tabId = `db:${dbId}`;
      setOpenTabs((prev) => {
        if (prev.some((t) => t.id === tabId)) return prev;
        return [
          ...prev,
          {
            id: tabId,
            kind: 'database',
            title: db?.name || dbId,
            icon: db?.icon || '🗂️',
          },
        ];
      });
      setActiveTabId(tabId);
    },
    [vault]
  );

  // Open Graph View in a VS Code Tab
  const openGraphTab = useCallback((local = false) => {
    setGraphLocalMode(local);
    const tabId = 'graph:main';
    setOpenTabs((prev) => {
      if (prev.some((t) => t.id === tabId)) return prev;
      return [...prev, { id: tabId, kind: 'graph', title: 'Graph View' }];
    });
    setActiveTabId(tabId);
  }, []);

  // Close a VS Code Tab
  const closeTab = useCallback(
    (tabId: string) => {
      setOpenTabs((prev) => {
        const idx = prev.findIndex((t) => t.id === tabId);
        if (idx === -1) return prev;
        const next = prev.filter((t) => t.id !== tabId);
        if (activeTabId === tabId) {
          const fallback = next[Math.min(idx, next.length - 1)] || null;
          setActiveTabId(fallback ? fallback.id : null);
        }
        return next;
      });
    },
    [activeTabId]
  );

  // Initial Vault load + Chokidar watcher
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [index, info] = await Promise.all([
        client.scanVault(),
        client.getVaultInfo().catch(() => null),
      ]);
      if (!mounted) return;
      if (info?.vaultKind) setVaultKind(info.vaultKind);
      setVault(index);
      if (index.notes.length > 0) {
        const welcome =
          index.notes.find((n) => n.name.toLowerCase().includes('hoş geldin')) ||
          index.notes[0];
        const doc = await client.readNote(welcome.id);
        if (mounted && doc) {
          setLoadedNotes({ [doc.id]: doc });
          const tabId = `note:${doc.id}`;
          setOpenTabs([
            { id: tabId, kind: 'note', title: doc.title, icon: doc.icon },
          ]);
          setActiveTabId(tabId);
        }
      }
    })();

    const unsubscribe = client.onVaultChanged(async () => {
      const index = await client.scanVault();
      if (!mounted) return;
      setVault(index);

      // Refresh any currently loaded open notes whose mtime changed on disk (external edit / Git pull)
      setLoadedNotes((prev) => {
        const idsToCheck = Object.keys(prev);
        for (const id of idsToCheck) {
          const summary = index.notes.find((n) => n.id === id);
          if (summary && summary.updatedAt > prev[id].updatedAt) {
            void client.readNote(id).then((fresh) => {
              if (!mounted || !fresh) return;
              setLoadedNotes((curr) =>
                curr[id] && fresh.updatedAt > curr[id].updatedAt
                  ? { ...curr, [id]: fresh }
                  : curr
              );
            });
          }
        }
        return prev;
      });
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [client]);

  const handleCreateNote = useCallback(
    async (folder = '', title = 'Adsız', frontmatter?: NoteFrontmatter) => {
      const created = await client.createNote({
        folder,
        title,
        frontmatter: frontmatter ? { ...frontmatter } : {},
        content: '',
      });
      const index = await client.scanVault();
      setVault(index);
      setLoadedNotes((prev) => ({ ...prev, [created.id]: created }));
      const tabId = `note:${created.id}`;
      setOpenTabs((prev) => [
        ...prev,
        { id: tabId, kind: 'note', title: created.title, icon: created.icon },
      ]);
      setActiveTabId(tabId);
      setEditorMode('rich');
    },
    [client]
  );

  // Global VS Code Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (!meta) return;
      const key = e.key.toLowerCase();

      if (key === 'k' || key === 'o' || (key === 'p' && !e.shiftKey)) {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (key === 'p' && e.shiftKey) {
        e.preventDefault();
        setSearchOpen(true);
      } else if (key === 'b' && e.shiftKey) {
        e.preventDefault();
        setShowStatusBar((v) => !v);
      } else if (key === 'b' && !e.shiftKey) {
        // Only toggle sidebar if not focused inside editor text formatting
        const activeEl = document.activeElement;
        const inEditor = activeEl?.closest('.ProseMirror');
        if (!inEditor) {
          e.preventDefault();
          setSidebarOpen((v) => !v);
        }
      } else if (key === 'f' && e.shiftKey) {
        e.preventDefault();
        setActivePanel('search');
        setSidebarOpen(true);
      } else if (key === 'g') {
        e.preventDefault();
        openGraphTab(false);
      } else if (key === 'n') {
        e.preventDefault();
        handleCreateNote('');
      } else if (key === 'w') {
        if (activeTabId) {
          e.preventDefault();
          closeTab(activeTabId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCreateNote, openGraphTab, closeTab, activeTabId]);

  const handleSaveNote = useCallback(
    async (noteId: string, content: string, frontmatter: NoteFrontmatter) => {
      const updated = await client.writeNote(noteId, { content, frontmatter });
      setLoadedNotes((prev) => ({ ...prev, [noteId]: updated }));
      setOpenTabs((prev) =>
        prev.map((t) =>
          t.id === `note:${noteId}`
            ? { ...t, title: updated.title, icon: updated.icon }
            : t
        )
      );
      const index = await client.scanVault();
      setVault(index);
    },
    [client]
  );

  const handleSaveNoteRaw = useCallback(
    async (noteId: string, raw: string) => {
      const updated = await client.writeNoteRaw(noteId, raw);
      setLoadedNotes((prev) => ({ ...prev, [noteId]: updated }));
      setOpenTabs((prev) =>
        prev.map((t) =>
          t.id === `note:${noteId}`
            ? { ...t, title: updated.title, icon: updated.icon }
            : t
        )
      );
      const index = await client.scanVault();
      setVault(index);
    },
    [client]
  );

  const handleRenameNote = useCallback(
    async (noteId: string, newTitle: string) => {
      const renamed = await client.renameNote(noteId, newTitle);
      if (!renamed) return;
      setLoadedNotes((prev) => {
        const next = { ...prev };
        delete next[noteId];
        next[renamed.id] = renamed;
        return next;
      });
      const oldTabId = `note:${noteId}`;
      const newTabId = `note:${renamed.id}`;
      setOpenTabs((prev) =>
        prev.map((t) =>
          t.id === oldTabId
            ? { ...t, id: newTabId, title: renamed.title, icon: renamed.icon }
            : t
        )
      );
      if (activeTabId === oldTabId) setActiveTabId(newTabId);
      setPeekNoteId((curr) => (curr === noteId ? renamed.id : curr));
      const index = await client.scanVault();
      setVault(index);
    },
    [client, activeTabId]
  );

  const handleMoveNote = useCallback(
    async (noteId: string, targetFolder: string) => {
      const moved = await client.moveNote(noteId, targetFolder);
      if (!moved || moved.id === noteId) return;
      setLoadedNotes((prev) => {
        const next = { ...prev };
        delete next[noteId];
        next[moved.id] = moved;
        return next;
      });
      const oldTabId = `note:${noteId}`;
      const newTabId = `note:${moved.id}`;
      setOpenTabs((prev) =>
        prev.map((t) =>
          t.id === oldTabId
            ? { ...t, id: newTabId, title: moved.title, icon: moved.icon }
            : t
        )
      );
      if (activeTabId === oldTabId) setActiveTabId(newTabId);
      setPeekNoteId((curr) => (curr === noteId ? moved.id : curr));
      const index = await client.scanVault();
      setVault(index);
    },
    [client, activeTabId]
  );

  const handleDuplicateNote = useCallback(
    async (noteId: string) => {
      const existing = await client.readNote(noteId);
      if (!existing) return;
      const created = await client.createNote({
        folder: existing.folder,
        title: `${existing.title} (Kopya)`,
        frontmatter: { ...existing.frontmatter, title: `${existing.title} (Kopya)` },
        content: existing.content,
      });
      const index = await client.scanVault();
      setVault(index);
      setLoadedNotes((prev) => ({ ...prev, [created.id]: created }));
      const tabId = `note:${created.id}`;
      setOpenTabs((prev) => [
        ...prev,
        { id: tabId, kind: 'note', title: created.title, icon: created.icon },
      ]);
      setActiveTabId(tabId);
    },
    [client]
  );

  const handleDeleteNote = useCallback(
    async (noteId: string) => {
      await client.deleteNote(noteId);
      closeTab(`note:${noteId}`);
      setPeekNoteId((curr) => (curr === noteId ? null : curr));
      setLoadedNotes((prev) => {
        const next = { ...prev };
        delete next[noteId];
        return next;
      });
      const index = await client.scanVault();
      setVault(index);
    },
    [client, closeTab]
  );

  const handleDeleteFolder = useCallback(
    async (folderPath: string) => {
      await client.deleteFolder(folderPath);
      setOpenTabs((prev) =>
        prev.filter(
          (t) =>
            t.id !== `db:${folderPath}` &&
            !t.id.startsWith(`note:${folderPath}/`)
        )
      );
      if (
        activeTabId === `db:${folderPath}` ||
        activeTabId?.startsWith(`note:${folderPath}/`)
      ) {
        setActiveTabId(null);
      }
      setPeekNoteId((curr) => (curr?.startsWith(`${folderPath}/`) ? null : curr));
      const index = await client.scanVault();
      setVault(index);
    },
    [client, activeTabId]
  );

  const handleNavigateWikilink = useCallback(
    async (target: string) => {
      if (!vault) return;
      const lower = target.toLowerCase();
      const foundBase = vault.bases.find(
        (b) => b.id.toLowerCase() === lower || b.name.toLowerCase() === lower
      );
      if (foundBase) {
        openDatabase(foundBase.id, foundBase);
        return;
      }

      const found = vault.notes.find(
        (n) =>
          n.name.toLowerCase() === lower ||
          n.title.toLowerCase() === lower ||
          n.id.replace(/\.md$/i, '').toLowerCase() === lower
      );
      if (found) {
        await openNote(found.id);
      } else {
        await handleCreateNote('', target);
      }
    },
    [vault, openDatabase, openNote, handleCreateNote]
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
      setLoadedNotes((prev) => (prev[noteId] ? { ...prev, [noteId]: updated } : prev));
      const index = await client.scanVault();
      setVault(index);
    },
    [client]
  );

  const handleCreateDatabaseRecord = useCallback(
    async (folder: string, title: string, frontmatter: NoteFrontmatter) => {
      const created = await client.createNote({
        folder,
        title,
        frontmatter,
        content: '',
      });
      const index = await client.scanVault();
      setVault(index);
      setLoadedNotes((prev) => ({ ...prev, [created.id]: created }));
      setPeekNoteId(created.id);
    },
    [client]
  );

  const handleUpdateDatabaseConfig = useCallback(
    async (config: DatabaseConfig) => {
      await client.updateDatabaseConfig(config);
      setOpenTabs((prev) =>
        prev.map((t) =>
          t.id === `db:${config.id}`
            ? { ...t, title: config.name, icon: config.icon }
            : t
        )
      );
      const index = await client.scanVault();
      setVault(index);
    },
    [client]
  );

  const handleSwitchVault = useCallback(async () => {
    const newIndex = await client.selectVaultFolder();
    if (!newIndex) return;
    setVault(newIndex);
    setOpenTabs([]);
    setLoadedNotes({});
    setActiveTabId(null);
    setPeekNoteId(null);
    if (newIndex.notes.length > 0) {
      const first = await client.readNote(newIndex.notes[0].id);
      if (first) {
        setLoadedNotes({ [first.id]: first });
        const tabId = `note:${first.id}`;
        setOpenTabs([
          { id: tabId, kind: 'note', title: first.title, icon: first.icon },
        ]);
        setActiveTabId(tabId);
      }
    }
  }, [client]);

  const handleSelectActivityPanel = (panel: ActivityPanel) => {
    if (sidebarOpen && activePanel === panel) {
      setSidebarOpen(false);
    } else {
      setActivePanel(panel);
      setSidebarOpen(true);
    }
  };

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
      openDatabase(db.id, db);
    }

    setModal(null);
    setModalInput('');
  };

  // Derive active tab context
  const activeTab = useMemo(
    () => openTabs.find((t) => t.id === activeTabId) || null,
    [openTabs, activeTabId]
  );

  const activeNoteId =
    activeTab?.kind === 'note' ? activeTab.id.replace(/^note:/, '') : null;
  const activeNote = activeNoteId ? loadedNotes[activeNoteId] || null : null;
  const peekNote = peekNoteId ? loadedNotes[peekNoteId] || null : null;

  const activeDatabaseId =
    activeTab?.kind === 'database' ? activeTab.id.replace(/^db:/, '') : null;
  const activeDatabase = useMemo(
    () => vault?.databases.find((d) => d.id === activeDatabaseId) || null,
    [vault, activeDatabaseId]
  );

  const activeBacklinks = useMemo(() => {
    if (!vault || !activeNote) return [];
    return vault.backlinks[activeNote.id] || [];
  }, [vault, activeNote]);

  const myMentions = useMemo(() => {
    if (!vault || !currentUserHandle) return [];
    return vault.mentions[currentUserHandle] || [];
  }, [vault, currentUserHandle]);

  const unreadMentionsCount = useMemo(
    () => myMentions.filter((m) => !readMentionIds.has(m.id)).length,
    [myMentions, readMentionIds]
  );

  // Live broken [[Wikilink]] diagnostic count for optional Status Bar / Problems
  const brokenLinkCount = useMemo(() => {
    if (!vault) return 0;
    const validTargets = new Set<string>();
    for (const n of vault.notes) {
      validTargets.add(n.name.toLowerCase());
      validTargets.add(n.title.toLowerCase());
      validTargets.add(n.id.replace(/\.md$/i, '').toLowerCase());
    }
    for (const b of vault.bases) {
      validTargets.add(b.name.toLowerCase());
      validTargets.add(b.id.toLowerCase());
    }
    let broken = 0;
    for (const n of vault.notes) {
      for (const link of n.outgoingLinks) {
        if (!validTargets.has(link.toLowerCase())) broken += 1;
      }
    }
    return broken;
  }, [vault]);

  const handleCreateBaseInline = useCallback(
    async (options: { name: string; icon?: string }) => {
      const created = await client.createDatabase(options);
      const index = await client.scanVault();
      setVault(index);
      return created;
    },
    [client]
  );

  const workspaceCtxValue = useMemo(
    () => ({
      bases: vault?.bases || [],
      notes: vault?.notes || [],
      members: vault?.members || [],
      currentUserHandle,
      onOpenNote: openNote,
      onPeekNote: openPeekNote,
      onOpenBase: (baseId: string) => openDatabase(baseId),
      onUpdateNoteFrontmatter: handleUpdateRecordFrontmatter,
      onCreateRecord: handleCreateDatabaseRecord,
      onUpdateBaseConfig: handleUpdateDatabaseConfig,
      onCreateBase: handleCreateBaseInline,
      resolveAssetUrl: (rel: string) => client.resolveAssetUrl(rel),
      openAsset: (rel: string) => client.openAsset(rel),
      pickAssetFile: (opts?: { kind?: 'image' | 'any' }) =>
        client.pickAssetFile(opts),
      saveAsset: (payload: { fileName: string; base64Data: string }) =>
        client.saveAsset(payload),
    }),
    [
      vault,
      currentUserHandle,
      openNote,
      openPeekNote,
      openDatabase,
      handleUpdateRecordFrontmatter,
      handleCreateDatabaseRecord,
      handleUpdateDatabaseConfig,
      handleCreateBaseInline,
      client,
    ]
  );

  // VS Code Breadcrumbs segments
  const breadcrumbSegments = useMemo(() => {
    if (!vault || !activeTab) return [];
    if (activeTab.kind === 'note' && activeNote) {
      return [vault.vaultName, ...activeNote.path.split('/')];
    }
    if (activeTab.kind === 'database' && activeDatabase) {
      return [vault.vaultName, ...activeDatabase.id.split('/'), 'Base'];
    }
    if (activeTab.kind === 'graph') {
      return [vault.vaultName, 'Graph View'];
    }
    return [];
  }, [vault, activeTab, activeNote, activeDatabase]);

  if (!vault) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[var(--vsc-editor-bg)] text-[var(--text-secondary)]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center font-bold text-lg">
            T
          </div>
          <span className="text-xs text-[var(--text-muted)]">
            Terracota Vault açılıyor…
          </span>
        </div>
      </div>
    );
  }

  return (
    <WorkspaceProvider value={workspaceCtxValue}>
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[var(--vsc-editor-bg)] text-[var(--text-primary)]">
      {/* 1. VS Code Top Title Bar with Command Center */}
      <TitleBar
        vaultName={vault.vaultName}
        sidebarOpen={sidebarOpen}
        inspectorOpen={inspectorOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onToggleInspector={() => setInspectorOpen((v) => !v)}
        onOpenCommandPalette={() => setSearchOpen(true)}
      />

      {/* 2. VS Code Workbench Body: ActivityBar | SideBar | Editor Area | Auxiliary Inspector */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <ActivityBar
          activePanel={activePanel}
          sidebarOpen={sidebarOpen}
          isGraphActive={activeTab?.kind === 'graph'}
          unreadMentionsCount={unreadMentionsCount}
          theme={theme}
          onSelectPanel={handleSelectActivityPanel}
          onOpenGraph={() => openGraphTab(false)}
          onOpenCommandPalette={() => setSearchOpen(true)}
          onSwitchVault={handleSwitchVault}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        />

        {sidebarOpen && (
          <SideBar
            width={sidebarWidth}
            activePanel={activePanel}
            vaultName={vault.vaultName}
            tree={vault.tree}
            notes={vault.notes}
            databases={vault.databases}
            allTags={vault.allTags}
            members={vault.members}
            currentUserHandle={currentUserHandle}
            myMentions={myMentions}
            readMentionIds={readMentionIds}
            openTabs={openTabs}
            activeTabId={activeTabId}
            activeNote={activeNote}
            activeBacklinks={activeBacklinks}
            onSelectNote={openNote}
            onSelectDatabase={(dbId) => openDatabase(dbId)}
            onSelectTab={setActiveTabId}
            onCloseTab={closeTab}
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
            onRenameNote={handleRenameNote}
            onMoveNote={handleMoveNote}
            onDuplicateNote={handleDuplicateNote}
            onDeleteNote={handleDeleteNote}
            onDeleteFolder={handleDeleteFolder}
            onRevealInFileManager={(relPath) => client.revealInFileManager(relPath)}
            platform={client.platform}
            onNavigateWikilink={handleNavigateWikilink}
            onOpenLocalGraph={() => openGraphTab(true)}
            onSelectCurrentUser={setCurrentUserHandle}
            onMarkMentionRead={markMentionRead}
            onMarkAllMentionsRead={markAllMentionsRead}
            onStartResize={handleStartResize}
          />
        )}

        {/* Main Editor Group (VS Code TabBar + Pure Notion Page / Database / Graph) */}
        <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[var(--vsc-editor-bg)]">
          <TabBar
            tabs={openTabs}
            activeTabId={activeTabId}
            breadcrumbSegments={breadcrumbSegments}
            editorMode={editorMode}
            isNoteActive={activeTab?.kind === 'note'}
            onSelectTab={setActiveTabId}
            onCloseTab={closeTab}
            onNewNote={() => handleCreateNote('')}
            onToggleEditorMode={() =>
              setEditorMode((m) => (m === 'rich' ? 'source' : 'rich'))
            }
          />

          <div className="flex-1 flex min-h-0 overflow-hidden">
            <ErrorBoundary
              compact
              fallbackTitle="Aktif görünüm yüklenirken hata oluştu"
              key={activeTabId || 'empty'}
            >
            {activeTab?.kind === 'note' && activeNote && (
              <NoteEditor
                note={activeNote}
                allNotes={vault.notes}
                mode={editorMode}
                onSave={handleSaveNote}
                onSaveRaw={handleSaveNoteRaw}
                onRename={handleRenameNote}
                onDelete={handleDeleteNote}
                onNavigateWikilink={handleNavigateWikilink}
                onSelectTag={() => {
                  setActivePanel('tags');
                  setSidebarOpen(true);
                }}
              />
            )}

            {activeTab?.kind === 'database' && activeDatabase && (
              <BaseView
                base={activeDatabase}
                allBases={vault.bases}
                allNotes={vault.notes}
                onOpenNote={openPeekNote}
                onUpdateNoteFrontmatter={handleUpdateRecordFrontmatter}
                onCreateRecord={handleCreateDatabaseRecord}
                onUpdateBaseConfig={handleUpdateDatabaseConfig}
              />
            )}

            {activeTab?.kind === 'graph' && (
              <GraphView
                notes={vault.notes}
                activeNoteId={activeNoteId}
                initialLocalMode={graphLocalMode}
                theme={theme}
                onOpenNote={openNote}
                onSelectTagFilter={() => {
                  setActivePanel('tags');
                  setSidebarOpen(true);
                }}
              />
            )}

            {/* Minimalist Obsidian-style Empty Tab Actions */}
            {!activeTab && (
              <div className="flex-1 flex flex-col items-center justify-center p-8 select-none">
                <div className="flex flex-col gap-2.5 w-[216px]">
                  <button
                    type="button"
                    onClick={() => handleCreateNote('', 'Adsız')}
                    className="w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-full border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[14px] text-[var(--text-primary)] transition cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <SquarePen size={16} strokeWidth={1.7} className="text-[var(--text-secondary)]" />
                      <span>Yeni not</span>
                    </span>
                    <kbd className="text-[11px] font-mono-code px-2 py-0.5 rounded-full bg-[var(--vsc-subtle)] text-[var(--text-secondary)]">
                      ⌘ N
                    </kbd>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setModal({ type: 'database', parentFolder: '' });
                      setModalInput('');
                      setModalIcon('🗂️');
                    }}
                    className="w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-full border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[14px] text-[var(--text-primary)] transition cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <TableProperties size={16} strokeWidth={1.7} className="text-[var(--text-secondary)]" />
                      <span>Yeni base</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openGraphTab(false)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-full border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[14px] text-[var(--text-primary)] transition cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <Network size={16} strokeWidth={1.7} className="text-[var(--text-secondary)]" />
                      <span>Graph view</span>
                    </span>
                    <kbd className="text-[11px] font-mono-code px-2 py-0.5 rounded-full bg-[var(--vsc-subtle)] text-[var(--text-secondary)]">
                      ⌘ G
                    </kbd>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSearchOpen(true)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-full border border-[var(--vsc-border-strong)]/80 bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[14px] text-[var(--text-primary)] transition cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <Search size={16} strokeWidth={1.7} className="text-[var(--text-secondary)]" />
                      <span>Dosyaya git</span>
                    </span>
                    <kbd className="text-[11px] font-mono-code px-2 py-0.5 rounded-full bg-[var(--vsc-subtle)] text-[var(--text-secondary)]">
                      ⌘ O
                    </kbd>
                  </button>
                </div>
              </div>
            )}
            </ErrorBoundary>
          </div>
        </main>

        {/* Notion Side Peek Panel (opens Base records right alongside your page/Base) */}
        {peekNote && (
          <SidePeekPanel
            note={peekNote}
            allNotes={vault.notes}
            onClose={() => setPeekNoteId(null)}
            onExpandFull={(id) => {
              setPeekNoteId(null);
              openNote(id);
            }}
            onSave={handleSaveNote}
            onSaveRaw={handleSaveNoteRaw}
            onRename={handleRenameNote}
            onDelete={handleDeleteNote}
            onNavigateWikilink={handleNavigateWikilink}
            onSelectTag={() => {
              setActivePanel('tags');
              setSidebarOpen(true);
            }}
          />
        )}

        {/* Optional VS Code Right Auxiliary Panel (Backlinks & Outline) */}
        {!peekNote && inspectorOpen && activeTab?.kind === 'note' && activeNote && (
          <InspectorPanel
            note={activeNote}
            allNotes={vault.notes}
            backlinks={activeBacklinks}
            onOpenNote={openNote}
            onNavigateWikilink={handleNavigateWikilink}
            onOpenLocalGraph={() => openGraphTab(true)}
          />
        )}
      </div>

      {/* Optional VS Code Status Bar (⌘⇧B or Command Palette) */}
      {showStatusBar && (
        <StatusBar
          vaultName={vault.vaultName}
          vaultKind={vaultKind}
          noteCount={vault.notes.length}
          baseCount={vault.bases.length}
          brokenLinkCount={brokenLinkCount}
          activeWordCount={activeTab?.kind === 'note' ? activeNote?.wordCount : undefined}
          activeViewLabel={
            activeTab?.kind === 'note'
              ? editorMode === 'rich'
                ? 'Rich Markdown'
                : 'Raw YAML/MD'
              : activeTab?.kind === 'database'
                ? 'Base'
                : activeTab?.kind === 'graph'
                  ? 'Graph View'
                  : undefined
          }
          onSwitchVault={handleSwitchVault}
          onHide={() => setShowStatusBar(false)}
        />
      )}

      {/* VS Code Quick Open / Command Palette (⌘K / ⌘P / ⌘⇧P) */}
      <CommandPalette
        open={searchOpen}
        notes={vault.notes}
        databases={vault.databases}
        theme={theme}
        showStatusBar={showStatusBar}
        onClose={() => setSearchOpen(false)}
        onSelectNote={openNote}
        onSelectDatabase={(dbId) => openDatabase(dbId)}
        onCreateNoteWithTitle={(title) => handleCreateNote('', title)}
        onCreateDatabase={() => {
          setModal({ type: 'database', parentFolder: '' });
          setModalInput('');
          setModalIcon('🗂️');
        }}
        onOpenGraph={() => openGraphTab(false)}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onToggleStatusBar={() => setShowStatusBar((v) => !v)}
        onSwitchVault={handleSwitchVault}
      />

      {/* Create Folder / Database Modal */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] px-4"
          onMouseDown={() => setModal(null)}
        >
          <form
            onSubmit={handleModalSubmit}
            onMouseDown={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-5"
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                {modal.type === 'folder' ? 'Yeni Klasör Oluştur' : 'Yeni Base Oluştur'}
              </h3>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] cursor-pointer"
              >
                <X size={15} />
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
                      className={`w-8 h-8 rounded border text-base flex items-center justify-center cursor-pointer transition ${
                        modalIcon === ic
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--vsc-border)] hover:bg-[var(--vsc-hover)]'
                      }`}
                    >
                      {ic}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <label className="block text-xs text-[var(--text-muted)] mb-1.5">
              {modal.type === 'folder' ? 'Klasör Adı' : 'Base Adı'}
            </label>
            <input
              autoFocus
              type="text"
              value={modalInput}
              onChange={(e) => setModalInput(e.target.value)}
              placeholder={
                modal.type === 'folder' ? 'Örn: Araştırmalar' : 'Örn: Okuma Listesi'
              }
              className="w-full px-3 py-2 rounded border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] mb-4"
            />

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="px-3 py-1.5 rounded text-xs text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
              >
                İptal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-semibold cursor-pointer"
              >
                Oluştur
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
    </WorkspaceProvider>
  );
};

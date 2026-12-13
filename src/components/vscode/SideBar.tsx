import React, { useCallback, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  BacklinkEntry,
  DatabaseConfig,
  MemberProfile,
  MentionEntry,
  NoteDocument,
  NoteSummary,
  TagCount,
  VaultProfile,
  VaultTreeNode,
} from '@shared/types';
import type { ActivityPanel } from './ActivityBar';
import { useDismissable } from '@/hooks/useDismissable';
import { useI18n } from '@/lib/i18n';
import { AppIcon } from '@/components/common/AppIcon';
import {
  ArrowDownLeft,
  ArrowUpRight,
  AtSign,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Database,
  ExternalLink,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Hash,
  LayoutDashboard,
  Network,
  Pencil,
  Plus,
  Search,
  TableProperties,
  Trash2,
  Users,
  X,
} from 'lucide-react';

export interface EditorTab {
  id: string;
  kind: 'note' | 'database' | 'canvas' | 'graph' | 'settings';
  title: string;
  icon?: string;
}

interface SideBarProps {
  width: number;
  activePanel: ActivityPanel;
  vaultName: string;
  vaultPath?: string;
  vaultProfiles?: VaultProfile[];
  tree: VaultTreeNode[];
  notes: NoteSummary[];
  databases: DatabaseConfig[];
  allTags: TagCount[];
  members: MemberProfile[];
  currentUserHandle: string;
  myMentions: MentionEntry[];
  readMentionIds: Set<string>;
  openTabs: EditorTab[];
  activeTabId: string | null;
  activeNote: NoteDocument | null;
  activeBacklinks: BacklinkEntry[];
  onSelectNote: (noteId: string) => void;
  onSelectDatabase: (dbId: string) => void;
  onSelectCanvas?: (canvasId: string) => void;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onCreateNote: (folder?: string) => void;
  onCreateFolder: (parentFolder?: string) => void;
  onCreateDatabase: () => void;
  onCreateCanvas?: (folder?: string) => void;
  onRenameNote: (noteId: string, newTitle: string) => Promise<void>;
  onRenameCanvas?: (canvasId: string, newName: string) => Promise<void>;
  onMoveNote: (noteId: string, targetFolder: string) => Promise<void>;
  onDuplicateNote: (noteId: string) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onDeleteCanvas?: (canvasId: string) => Promise<void>;
  onDeleteFolder: (folderPath: string) => Promise<void>;
  onRevealInFileManager: (relativePath: string) => Promise<boolean>;
  platform: string;
  onNavigateWikilink: (target: string) => void;
  onOpenLocalGraph: () => void;
  onSelectCurrentUser: (handle: string) => void;
  onMarkMentionRead: (mentionId: string) => void;
  onMarkAllMentionsRead: () => void;
  onSwitchVault?: () => void;
  onOpenVaultProfile?: (path: string) => void;
  onOpenSettings?: (section?: 'workbench' | 'vaults' | 'shortcuts') => void;
  onStartResize: (e: React.MouseEvent) => void;
}

export const SideBar: React.FC<SideBarProps> = ({
  width,
  activePanel,
  vaultName,
  vaultPath = '',
  vaultProfiles = [],
  tree,
  notes,
  databases,
  allTags,
  members,
  currentUserHandle,
  myMentions,
  readMentionIds,
  openTabs,
  activeTabId,
  activeNote,
  activeBacklinks,
  onSelectNote,
  onSelectDatabase,
  onSelectCanvas,
  onSelectTab,
  onCloseTab,
  onCreateNote,
  onCreateFolder,
  onCreateDatabase,
  onCreateCanvas,
  onRenameNote,
  onRenameCanvas,
  onMoveNote,
  onDuplicateNote,
  onDeleteNote,
  onDeleteCanvas,
  onDeleteFolder,
  onRevealInFileManager,
  platform,
  onNavigateWikilink,
  onOpenLocalGraph,
  onSelectCurrentUser,
  onMarkMentionRead,
  onMarkAllMentionsRead,
  onSwitchVault,
  onOpenVaultProfile,
  onOpenSettings,
  onStartResize,
}) => {
  const [vaultMenuOpen, setVaultMenuOpen] = useState(false);
  const vaultMenuRef = useRef<HTMLDivElement | null>(null);
  const closeVaultMenu = useCallback(() => setVaultMenuOpen(false), []);
  useDismissable(vaultMenuOpen, closeVaultMenu, vaultMenuRef);
  const activeProfile = vaultProfiles.find((p) => p.path === vaultPath);
  const displayVaultName = activeProfile?.name || vaultName;
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    Görevler: true,
    Projeler: true,
    Üyeler: true,
    Günlükler: true,
  });

  // VS Code Explorer collapsible accordion sections
  const [secOpenEditors, setSecOpenEditors] = useState(true);
  const [secVault, setSecVault] = useState(true);
  const [secBacklinks, setSecBacklinks] = useState(true);

  // Search panel state
  const { t } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');

  // Tags panel state
  const [expandedTag, setExpandedTag] = useState<string | null>(null);

  // Right-click Context Menu & Inline Rename state
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    node: VaultTreeNode;
  } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [dropTargetFolder, setDropTargetFolder] = useState<string | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);

  const closeContextMenu = useCallback(() => setContextMenu(null), []);
  useDismissable(Boolean(contextMenu), closeContextMenu, contextMenuRef);

  const startInlineRename = (node: VaultTreeNode) => {
    setContextMenu(null);
    setRenamingId(node.id);
    setRenameDraft(node.name);
  };

  const commitInlineRename = async (node: VaultTreeNode) => {
    const trimmed = renameDraft.trim();
    setRenamingId(null);
    if (!trimmed || trimmed === node.name) return;
    if (node.type === 'note') {
      await onRenameNote(node.id, trimmed);
    } else if (node.type === 'canvas') {
      await onRenameCanvas?.(node.id, trimmed);
    }
  };

  const toggleFolder = (folderId: string) => {
    setExpandedFolders((prev) => ({ ...prev, [folderId]: !prev[folderId] }));
  };

  const collapseAllFolders = () => {
    setExpandedFolders({});
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return notes.filter((n) => {
      const hay = `${n.title} ${n.name} ${n.folder} ${n.excerpt} ${n.tags.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [notes, searchQuery]);

  const activeMember = useMemo(
    () => members.find((m) => m.handle === currentUserHandle) || null,
    [members, currentUserHandle]
  );

  const myAssignedTasks = useMemo(() => {
    if (!currentUserHandle) return [];
    const nameLower = activeMember?.name.toLowerCase() || '';
    return notes.filter((n) => {
      const assignee = String(n.frontmatter.assignee || '').toLowerCase();
      const lead = String(n.frontmatter.lead || '').toLowerCase();
      const match =
        assignee === currentUserHandle ||
        (nameLower && assignee === nameLower) ||
        lead === currentUserHandle ||
        (nameLower && lead === nameLower);
      return match && !n.frontmatter.done;
    });
  }, [notes, currentUserHandle, activeMember]);

  const panelTitle =
    activePanel === 'explorer'
      ? 'GEZGİN'
      : activePanel === 'search'
        ? 'ARA'
        : activePanel === 'inbox'
          ? 'MENTION & GÖREVLERİM'
          : activePanel === 'tags'
            ? 'ETİKETLER'
            : 'BASES';

  const renderTreeNode = (node: VaultTreeNode, depth = 0) => {
    if (node.type === 'folder') {
      const isOpen = expandedFolders[node.id] ?? false;
      const isActiveDb = activeTabId === `db:${node.id}`;

      return (
        <div key={node.id}>
          <div
            onClick={() => {
              if (node.isDatabase) {
                onSelectDatabase(node.id);
              } else {
                toggleFolder(node.id);
              }
            }}
            onDragOver={(e) => {
              if (!draggedNoteId) return;
              e.preventDefault();
              setDropTargetFolder(node.path);
            }}
            onDragLeave={() => {
              setDropTargetFolder((curr) => (curr === node.path ? null : curr));
            }}
            onDrop={async (e) => {
              e.preventDefault();
              const noteId = draggedNoteId || e.dataTransfer.getData('text/plain');
              setDropTargetFolder(null);
              setDraggedNoteId(null);
              if (noteId) {
                setExpandedFolders((prev) => ({ ...prev, [node.id]: true }));
                await onMoveNote(noteId, node.path);
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setContextMenu({ x: e.clientX, y: e.clientY, node });
            }}
            className={`group flex items-center gap-1 h-[24px] pr-2 text-[13px] cursor-pointer select-none transition-colors ${
              dropTargetFolder === node.path
                ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--accent)]'
                : isActiveDb
                  ? 'bg-[var(--vsc-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
            }`}
            style={{ paddingLeft: `${8 + depth * 12}px` }}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleFolder(node.id);
              }}
              className="w-4 h-4 flex items-center justify-center shrink-0 text-[var(--text-muted)] cursor-pointer"
            >
              <ChevronRight
                size={13}
                className="transition-transform duration-100"
                style={{ transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)' }}
              />
            </button>

            {node.isDatabase ? (
              <AppIcon
                icon={node.icon}
                fallback="database"
                size={13}
                className="text-[var(--text-secondary)] mr-0.5"
              />
            ) : isOpen ? (
              <FolderOpen size={14} className="shrink-0 text-[var(--accent)] mr-0.5" />
            ) : (
              <Folder size={14} className="shrink-0 text-[var(--text-muted)] mr-0.5" />
            )}

            <span className="truncate flex-1 leading-none">{node.name}</span>

            {(node.isBase || node.isDatabase) && (
              <span className="text-[9px] font-mono-code px-1 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-semibold">
                BASE
              </span>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setExpandedFolders((prev) => ({ ...prev, [node.id]: true }));
                onCreateNote(node.path);
              }}
              className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[var(--vsc-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              title="Klasöre yeni sayfa ekle"
            >
              <FilePlus size={12} />
            </button>
          </div>

          {isOpen && node.children && node.children.length > 0 && (
            <div className="relative">
              {/* VS Code vertical tree indent guide */}
              <div
                className="absolute top-0 bottom-0 w-px bg-[var(--vsc-tree-indent)] pointer-events-none"
                style={{ left: `${15 + depth * 12}px` }}
              />
              {node.children.map((child) => renderTreeNode(child, depth + 1))}
            </div>
          )}
        </div>
      );
    }

    const isCanvas = node.type === 'canvas';
    const isActive = isCanvas
      ? activeTabId === `canvas:${node.id}`
      : activeTabId === `note:${node.id}`;
    const isRenaming = renamingId === node.id;

    if (isRenaming) {
      return (
        <div
          key={node.id}
          className="flex items-center gap-1.5 h-[26px] pr-2 bg-[var(--vsc-active)]"
          style={{ paddingLeft: `${22 + depth * 12}px` }}
        >
          <span className="shrink-0 w-4 flex items-center justify-center text-[12px] leading-none">
            {isCanvas ? (
              <LayoutDashboard size={13} className="text-[var(--accent)]" />
            ) : (
              <AppIcon
                icon={node.icon}
                fallback="file-text"
                size={13}
                className="text-[var(--text-muted)]"
              />
            )}
          </span>
          <input
            autoFocus
            type="text"
            value={renameDraft}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setRenameDraft(e.target.value)}
            onBlur={() => commitInlineRename(node)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitInlineRename(node);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setRenamingId(null);
              }
            }}
            className="flex-1 min-w-0 h-[20px] px-1.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--accent)] text-[12.5px] text-[var(--text-primary)] outline-none"
          />
        </div>
      );
    }

    return (
      <button
        key={node.id}
        type="button"
        draggable={!isCanvas}
        onDragStart={(e) => {
          if (isCanvas) return;
          setDraggedNoteId(node.id);
          e.dataTransfer.setData('text/plain', node.id);
          e.dataTransfer.effectAllowed = 'copyMove';
        }}
        onDragEnd={() => {
          setDraggedNoteId(null);
          setDropTargetFolder(null);
        }}
        onClick={() => (isCanvas ? onSelectCanvas?.(node.id) : onSelectNote(node.id))}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setContextMenu({ x: e.clientX, y: e.clientY, node });
        }}
        className={`w-full flex items-center gap-1.5 h-[24px] pr-2 text-[13px] text-left cursor-pointer select-none transition-colors outline-none ${
          draggedNoteId === node.id ? 'opacity-45' : ''
        } ${
          isActive
            ? 'bg-[var(--vsc-active)] text-[var(--text-primary)] font-medium'
            : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
        }`}
        style={{ paddingLeft: `${22 + depth * 12}px` }}
      >
        <span className="shrink-0 w-4 flex items-center justify-center text-[12px] leading-none">
          {isCanvas ? (
            <LayoutDashboard size={13} className="text-[var(--accent)]" />
          ) : (
            <AppIcon
              icon={node.icon}
              fallback="file-text"
              size={13}
              className="text-[var(--text-muted)]"
            />
          )}
        </span>
        <span className="truncate flex-1 leading-none">{node.name}</span>
        {isCanvas && (
          <span className="text-[9px] font-mono-code px-1 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
            CANVAS
          </span>
        )}
      </button>
    );
  };

  return (
    <aside
      style={{ width }}
      className="relative shrink-0 h-full flex flex-col border-r border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] select-none overflow-hidden"
    >
      {/* Top VS Code Sidebar Header */}
      <div className="h-9 px-4 flex items-center justify-between shrink-0 text-[11px] font-semibold tracking-[0.06em] text-[var(--text-secondary)]">
        <span>{panelTitle}</span>
        {activePanel === 'explorer' && (
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onCreateNote('')}
              className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              title="Yeni Sayfa (⌘N)"
            >
              <FilePlus size={14} />
            </button>
            <button
              type="button"
              onClick={() => onCreateFolder('')}
              className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              title="Yeni Klasör"
            >
              <FolderPlus size={14} />
            </button>
            <button
              type="button"
              onClick={onCreateDatabase}
              className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              title="Yeni Base Oluştur"
            >
              <Database size={14} />
            </button>
            {onCreateCanvas && (
              <button
                type="button"
                onClick={() => onCreateCanvas('')}
                className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title="Yeni Canvas (Obsidian / Miro)"
              >
                <LayoutDashboard size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={collapseAllFolders}
              className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              title="Tüm Klasörleri Daralt"
            >
              <ChevronsDownUp size={14} />
            </button>
          </div>
        )}
      </div>

      {/* ================= EXPLORER PANEL ================= */}
      {activePanel === 'explorer' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Section 1: OPEN EDITORS */}
          {openTabs.length > 0 && (
            <div className="border-t border-[var(--vsc-border)] shrink-0">
              <button
                type="button"
                onClick={() => setSecOpenEditors((v) => !v)}
                className="w-full h-[22px] px-1.5 flex items-center gap-1 text-[11px] font-bold tracking-wider uppercase text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
              >
                <ChevronRight
                  size={13}
                  className="transition-transform duration-100"
                  style={{ transform: secOpenEditors ? 'rotate(90deg)' : 'rotate(0deg)' }}
                />
                <span>AÇIK SEKMELER</span>
                <span className="ml-auto mr-2 text-[10px] font-mono-code text-[var(--text-muted)]">
                  {openTabs.length}
                </span>
              </button>
              {secOpenEditors && (
                <div className="max-h-36 overflow-y-auto py-0.5">
                  {openTabs.map((tab) => {
                    const active = tab.id === activeTabId;
                    return (
                      <div
                        key={tab.id}
                        onClick={() => onSelectTab(tab.id)}
                        className={`group flex items-center gap-1.5 h-[23px] pl-5 pr-2 text-[12.5px] cursor-pointer ${
                          active
                            ? 'bg-[var(--vsc-active)] text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCloseTab(tab.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 hover:bg-[var(--vsc-subtle)] rounded p-0.5 text-[var(--text-muted)] cursor-pointer"
                          title="Sekmeyi kapat"
                        >
                          <X size={11} />
                        </button>
                        <span className="leading-none shrink-0 flex items-center">
                          {tab.kind === 'graph' ? (
                            <Network size={12} className="text-[var(--accent)]" />
                          ) : tab.kind === 'canvas' ? (
                            <LayoutDashboard size={12} className="text-[var(--accent)]" />
                          ) : (
                            <AppIcon
                              icon={tab.icon}
                              fallback={tab.kind === 'database' ? 'database' : 'file-text'}
                              size={12}
                              className="text-[var(--text-muted)]"
                            />
                          )}
                        </span>
                        <span className="truncate flex-1">{tab.title}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Section 2: VAULT FILE TREE (Flex-1 primary section) */}
          <div className="border-t border-[var(--vsc-border)] flex-1 flex flex-col min-h-0">
            <button
              type="button"
              onClick={() => setSecVault((v) => !v)}
              onDragOver={(e) => {
                if (!draggedNoteId) return;
                e.preventDefault();
                setDropTargetFolder('__ROOT__');
              }}
              onDragLeave={() => {
                setDropTargetFolder((curr) => (curr === '__ROOT__' ? null : curr));
              }}
              onDrop={async (e) => {
                e.preventDefault();
                const noteId = draggedNoteId || e.dataTransfer.getData('text/plain');
                setDropTargetFolder(null);
                setDraggedNoteId(null);
                if (noteId) {
                  await onMoveNote(noteId, '');
                }
              }}
              className={`w-full h-[22px] px-1.5 flex items-center gap-1 text-[11px] font-bold tracking-wider uppercase cursor-pointer shrink-0 transition-colors ${
                dropTargetFolder === '__ROOT__'
                  ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
              }`}
              title="Kök klasöre taşımak için notu buraya sürükle"
            >
              <ChevronRight
                size={13}
                className="transition-transform duration-100"
                style={{ transform: secVault ? 'rotate(90deg)' : 'rotate(0deg)' }}
              />
              <span className="truncate">{vaultName}</span>
            </button>
            {secVault && (
              <div className="flex-1 overflow-y-auto py-1">
                {tree.map((node) => renderTreeNode(node))}
              </div>
            )}
          </div>

          {/* Section 3: BACKLINKS & LINKS (VS Code bottom collapsible accordion) */}
          <div className="border-t border-[var(--vsc-border)] shrink-0">
            <div className="w-full h-[22px] px-1.5 flex items-center gap-1 text-[11px] font-bold tracking-wider uppercase text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]">
              <button
                type="button"
                onClick={() => setSecBacklinks((v) => !v)}
                className="flex items-center gap-1 flex-1 text-left cursor-pointer"
              >
                <ChevronRight
                  size={13}
                  className="transition-transform duration-100"
                  style={{ transform: secBacklinks ? 'rotate(90deg)' : 'rotate(0deg)' }}
                />
                <span>BAĞLANTILAR</span>
                <span className="text-[10px] font-mono-code text-[var(--text-muted)] ml-1">
                  ({activeBacklinks.length})
                </span>
              </button>
              {activeNote && (
                <button
                  type="button"
                  onClick={onOpenLocalGraph}
                  className="p-0.5 rounded hover:bg-[var(--vsc-subtle)] text-[var(--accent)] cursor-pointer mr-1"
                  title="Yerel Graph Görünümünü Aç"
                >
                  <Network size={12} />
                </button>
              )}
            </div>
            {secBacklinks && (
              <div className="max-h-44 overflow-y-auto px-2 py-1.5 space-y-1">
                {!activeNote ? (
                  <div className="px-2 text-[11px] text-[var(--text-muted)] italic">
                    Bir sayfa seçili değil.
                  </div>
                ) : (
                  <>
                    {activeBacklinks.length === 0 && activeNote.outgoingLinks.length === 0 && (
                      <div className="px-2 text-[11px] text-[var(--text-muted)] italic">
                        Henüz bağlantı yok. <code className="font-mono-code">[[Not]]</code> ile bağla.
                      </div>
                    )}
                    {activeBacklinks.map((b) => (
                      <button
                        key={b.sourceId}
                        type="button"
                        onClick={() => onSelectNote(b.sourceId)}
                        className="w-full text-left px-2 py-1 rounded hover:bg-[var(--vsc-hover)] transition cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5 text-[12px] text-[var(--text-primary)]">
                          <ArrowDownLeft size={11} className="text-[var(--accent)] shrink-0" />
                          <span className="truncate font-medium">{b.sourceTitle}</span>
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate pl-4">
                          {b.context}
                        </div>
                      </button>
                    ))}
                    {activeNote.outgoingLinks.map((target) => (
                      <button
                        key={target}
                        type="button"
                        onClick={() => onNavigateWikilink(target)}
                        className="w-full text-left px-2 py-1 rounded hover:bg-[var(--vsc-hover)] transition cursor-pointer flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]"
                      >
                        <ArrowUpRight size={11} className="text-[var(--sage)] shrink-0" />
                        <span className="truncate">{target}</span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= SEARCH PANEL ================= */}
      {activePanel === 'search' && (
        <div className="flex-1 flex flex-col min-h-0 px-3 pb-3">
          <div className="relative mb-2">
            <Search
              size={13}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              autoFocus
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tüm notlarda ara..."
              className="w-full pl-8 pr-7 py-1.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border-strong)] focus:border-[var(--accent)] text-xs text-[var(--text-primary)] outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="text-[11px] text-[var(--text-muted)] mb-2">
            {searchQuery
              ? `${searchResults.length} sonuç bulundu`
              : 'Aramak için yazmaya başla'}
          </div>

          <div className="flex-1 overflow-y-auto space-y-1">
            {searchResults.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => onSelectNote(n.id)}
                className="w-full text-left p-2 rounded hover:bg-[var(--vsc-hover)] transition cursor-pointer border border-transparent hover:border-[var(--vsc-border)]"
              >
                <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                  <AppIcon
                    icon={n.icon}
                    fallback="file-text"
                    size={13}
                    className="text-[var(--text-muted)]"
                  />
                  <span className="truncate">{n.title}</span>
                </div>
                <div className="text-[10.5px] font-mono-code text-[var(--text-muted)] truncate mt-0.5">
                  {n.path}
                </div>
                {n.excerpt && (
                  <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2 mt-1 leading-snug">
                    {n.excerpt}
                  </p>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ================= @INBOX PANEL ================= */}
      {activePanel === 'inbox' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Active Local Identity Selector */}
          <div className="px-3 pb-2.5 border-b border-[var(--vsc-border)] space-y-1.5">
            <label className="block text-[10.5px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
              Yerel Profil (Ben Kimim?)
            </label>
            <select
              value={currentUserHandle}
              onChange={(e) => onSelectCurrentUser(e.target.value)}
              className="w-full px-2 py-1.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border-strong)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer"
            >
              {members.length === 0 && <option value="">Üye bulunamadı</option>}
              {members.map((m) => (
                <option key={m.id} value={m.handle}>
                  {m.name} (@{m.handle})
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[var(--vsc-border)]">
            {/* Section A: Mentions */}
            <div className="p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <AtSign size={12} className="text-[var(--accent)]" />
                  Mention&apos;lar ({myMentions.length})
                </span>
                {myMentions.some((m) => !readMentionIds.has(m.id)) && (
                  <button
                    type="button"
                    onClick={onMarkAllMentionsRead}
                    className="inline-flex items-center gap-1 text-[10.5px] text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    <CheckCheck size={11} />
                    Tümünü oku
                  </button>
                )}
              </div>

              {myMentions.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] italic">
                  Henüz @{currentUserHandle || 'profil'} için mention yok.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {myMentions.map((m) => {
                    const unread = !readMentionIds.has(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          onMarkMentionRead(m.id);
                          onSelectNote(m.sourceId);
                        }}
                        className={`w-full text-left p-2 rounded border transition cursor-pointer ${
                          unread
                            ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                            : 'bg-[var(--vsc-editor-bg)]/50 border-[var(--vsc-border)] hover:border-[var(--vsc-border-strong)]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] mb-0.5">
                          {unread && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" />
                          )}
                          <AppIcon
                            icon={m.sourceIcon}
                            fallback="file-text"
                            size={12}
                            className="text-[var(--text-muted)]"
                          />
                          <span className="truncate">{m.sourceTitle}</span>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2 leading-snug">
                          {m.context}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Section B: Assigned Open Tasks */}
            <div className="p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <CheckCircle2 size={12} className="text-[var(--sage)]" />
                  Bana Atananlar ({myAssignedTasks.length})
                </span>
              </div>

              {myAssignedTasks.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] italic">
                  Sana atanmış açık görev yok.
                </div>
              ) : (
                <div className="space-y-1">
                  {myAssignedTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectNote(t.id)}
                      className="w-full text-left px-2 py-1.5 rounded hover:bg-[var(--vsc-hover)] transition cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                        <AppIcon
                          icon={t.icon}
                          fallback="file-text"
                          size={12}
                          className="text-[var(--text-muted)]"
                        />
                        <span className="truncate flex-1">{t.title}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 pl-5 text-[10.5px] text-[var(--text-muted)]">
                        {t.frontmatter.status && (
                          <span className="text-[var(--accent)]">
                            {String(t.frontmatter.status)}
                          </span>
                        )}
                        {t.frontmatter.dueDate && (
                          <span className="font-mono-code">
                            {String(t.frontmatter.dueDate)}
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= TAGS PANEL ================= */}
      {activePanel === 'tags' && (
        <div className="flex-1 overflow-y-auto py-1">
          {allTags.length === 0 ? (
            <div className="px-4 py-6 text-xs text-[var(--text-muted)] italic">
              Henüz etiket yok. Notlarda #etiket kullan.
            </div>
          ) : (
            allTags.map((item) => {
              const isOpen = expandedTag === item.tag;
              const taggedNotes = isOpen
                ? notes.filter((n) => n.tags.includes(item.tag))
                : [];
              return (
                <div key={item.tag}>
                  <button
                    type="button"
                    onClick={() => setExpandedTag(isOpen ? null : item.tag)}
                    className="w-full h-[26px] px-3 flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <ChevronRight
                      size={13}
                      className="transition-transform duration-100 text-[var(--text-muted)]"
                      style={{ transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)' }}
                    />
                    <Hash size={12} className="text-[var(--accent)]" />
                    <span className="truncate flex-1 text-left">{item.tag}</span>
                    <span className="text-[10px] font-mono-code px-1.5 py-0.5 rounded-full bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
                      {item.count}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="pl-6 py-0.5 space-y-0.5">
                      {taggedNotes.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => onSelectNote(n.id)}
                          className="w-full h-[23px] px-2 flex items-center gap-1.5 text-[12.5px] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] rounded cursor-pointer text-left"
                        >
                          <AppIcon
                            icon={n.icon}
                            fallback="file-text"
                            size={12}
                            className="text-[var(--text-muted)]"
                          />
                          <span className="truncate">{n.title}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ================= DATABASES PANEL ================= */}
      {activePanel === 'databases' && (
        <div className="flex-1 flex flex-col min-h-0 px-3 pb-3">
          <button
            type="button"
            onClick={onCreateDatabase}
            className="w-full mb-3 py-1.5 px-3 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <Plus size={13} />
            Yeni Base
          </button>

          <div className="flex-1 overflow-y-auto space-y-1.5">
            {databases.map((db) => {
              const count = notes.filter((n) => n.folder === db.id).length;
              const isActive = activeTabId === `db:${db.id}`;
              return (
                <button
                  key={db.id}
                  type="button"
                  onClick={() => onSelectDatabase(db.id)}
                  className={`w-full text-left p-2.5 rounded border transition cursor-pointer ${
                    isActive
                      ? 'bg-[var(--vsc-active)] border-[var(--accent-border)]'
                      : 'bg-[var(--vsc-editor-bg)]/50 border-[var(--vsc-border)] hover:border-[var(--vsc-border-strong)]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                    <AppIcon
                      icon={db.icon}
                      fallback="database"
                      size={14}
                      className="text-[var(--text-secondary)]"
                    />
                    <span className="truncate flex-1">{db.name}</span>
                    <TableProperties size={13} className="text-[var(--text-muted)]" />
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-1">
                    {count} not · {db.views?.length || 1} görünüm
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= OBSIDIAN-STYLE BOTTOM VAULT SWITCHER FOOTER ================= */}
      <div
        ref={vaultMenuRef}
        className="relative shrink-0 h-[40px] px-2 border-t border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] flex items-center justify-between gap-1 select-none"
      >
        <button
          type="button"
          onClick={() => setVaultMenuOpen((v) => !v)}
          title={t('vaultSwitcher.switchTooltip')}
          aria-expanded={vaultMenuOpen}
          aria-haspopup="menu"
          className="w-full min-w-0 flex items-center gap-2 px-1.5 py-1.5 rounded-md hover:bg-[var(--vsc-hover)] transition cursor-pointer text-left"
        >
          <ChevronsUpDown size={14} className="text-[var(--text-muted)] shrink-0" />
          <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
            {displayVaultName}
          </span>
        </button>

        {/* Upward Obsidian-style Vault Switcher Popover */}
        {vaultMenuOpen && (
          <div
            role="menu"
            style={{ boxShadow: 'var(--shadow-lg)' }}
            className="absolute left-2 right-2 bottom-[44px] z-50 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1.5 text-[12px]"
          >
            <div className="max-h-56 overflow-y-auto space-y-0.5">
              {vaultProfiles.map((prof) => {
                const isCurrent = prof.path === vaultPath;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setVaultMenuOpen(false);
                      if (!isCurrent) onOpenVaultProfile?.(prof.path);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left transition cursor-pointer ${
                      isCurrent
                        ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {prof.kind === 'team' ? (
                        <Users size={13} className="text-[var(--accent)] shrink-0" />
                      ) : (
                        <HardDrive size={13} className="text-[var(--text-muted)] shrink-0" />
                      )}
                      <span className="truncate">{prof.name}</span>
                    </span>
                    {isCurrent && (
                      <Check size={12} className="text-[var(--accent)] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="my-1.5 border-t border-[var(--vsc-border)]" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setVaultMenuOpen(false);
                onOpenSettings?.('vaults');
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
            >
              <Pencil size={13} className="text-[var(--text-secondary)] shrink-0" />
              <span className="truncate">{t('vaultSwitcher.edit')}</span>
            </button>
          </div>
        )}
      </div>

      {/* VS Code Vertical Resize Sash */}
      <div
        onMouseDown={onStartResize}
        className="absolute top-0 right-0 bottom-0 w-[4px] cursor-col-resize hover:bg-[var(--accent)]/60 transition-colors z-30"
        title="Genişliği ayarla"
      />

      {/* Right-Click Context Menu Portal (Rename / Reveal / Delete) */}
      {contextMenu &&
        createPortal(
          <div
            ref={contextMenuRef}
            style={{
              top: Math.min(contextMenu.y, window.innerHeight - 170),
              left: Math.min(contextMenu.x, window.innerWidth - 210),
              boxShadow: 'var(--shadow-lg)',
            }}
            className="fixed z-[120] w-48 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-xs select-none"
          >
            {contextMenu.node.type === 'folder' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const targetPath = contextMenu.node.path;
                    setExpandedFolders((prev) => ({ ...prev, [targetPath]: true }));
                    setContextMenu(null);
                    onCreateNote(targetPath);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                >
                  <FilePlus size={13} className="text-[var(--text-secondary)]" />
                  <span>{t('sidebar.newNote')}</span>
                </button>
                {onCreateCanvas && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetPath = contextMenu.node.path;
                      setExpandedFolders((prev) => ({ ...prev, [targetPath]: true }));
                      setContextMenu(null);
                      onCreateCanvas(targetPath);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                  >
                    <LayoutDashboard size={13} className="text-[var(--text-secondary)]" />
                    <span>Yeni Canvas</span>
                  </button>
                )}
              </>
            )}

            {(contextMenu.node.type === 'note' || contextMenu.node.type === 'canvas') && (
              <>
                <button
                  type="button"
                  onClick={() => startInlineRename(contextMenu.node)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                >
                  <Pencil size={13} className="text-[var(--text-secondary)]" />
                  <span>{t('common.rename')}</span>
                </button>
                {contextMenu.node.type === 'note' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const targetId = contextMenu.node.id;
                      setContextMenu(null);
                      await onDuplicateNote(targetId);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                  >
                    <Copy size={13} className="text-[var(--text-secondary)]" />
                    <span>{t('common.duplicate')}</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={async () => {
                const targetPath = contextMenu.node.path;
                setContextMenu(null);
                await onRevealInFileManager(targetPath);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
            >
              <ExternalLink size={13} className="text-[var(--text-secondary)]" />
              <span>
                {platform === 'darwin'
                  ? t('sidebar.revealMac')
                  : platform === 'win32'
                    ? t('sidebar.revealWin')
                    : t('sidebar.revealLinux')}
              </span>
            </button>

            <div className="my-1 border-t border-[var(--vsc-border)]" />

            <button
              type="button"
              onClick={async () => {
                const target = contextMenu.node;
                setContextMenu(null);
                if (target.type === 'note') {
                  await onDeleteNote(target.id);
                } else if (target.type === 'canvas') {
                  await onDeleteCanvas?.(target.id);
                } else {
                  await onDeleteFolder(target.path);
                }
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--crimson)] hover:bg-[var(--crimson-soft)] cursor-pointer outline-none"
            >
              <Trash2 size={13} />
              <span>{t('common.delete')}</span>
            </button>
          </div>,
          document.body
        )}
    </aside>
  );
};

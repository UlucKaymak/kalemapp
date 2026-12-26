import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  BaseConfig,
  CanvasSummary,
  DatabaseConfig,
  MemberProfile,
  MentionEntry,
  NoteSummary,
  TagCount,
  TeamspacePeer,
  VaultKind,
  VaultProfile,
  VaultTreeNode,
} from '@shared/types';
import { MEMBERS_BASE_ID } from '@shared/membersBase';
import { PRIVATE_FOLDER_NAME, isPrivateVaultPath } from '@shared/teamspace';
import { isExternalFileDrag } from '@/lib/externalDrop';
import type { ActivityPanel } from './ActivityBar';
import { useDismissable } from '@/hooks/useDismissable';
import { useI18n } from '@/lib/i18n';
import { AppIcon, getNoteFallbackIcon } from '@/components/common/AppIcon';
import { AppSelect } from '@/components/common/AppFormControls';
import { KalemLogo } from '@/components/common/KalemLogo';
import { MemberAvatar } from '@/components/common/MemberAvatar';
import { noteMatchesBase } from '@shared/baseEngine';
import { stripInlineLinksToPlainText } from '@shared/frontmatter';
import { buildNoteSearchIndex, queryNoteSearchIndex } from '@/lib/searchEngine';
import { getPermissionMeta } from '@/lib/memberUtils';
import { ButtonsPanel } from '@/components/buttons/ButtonsPanel';
import type { ActionButtonConfig, ButtonAction } from '@/lib/actionButtons';
import {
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
  File as FileIcon,
  FileCode,
  FilePlus,
  FileText,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Hash,
  Image as ImageIcon,
  LayoutDashboard,
  Lock,
  Music,
  Network,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings,
  Star,
  TableProperties,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

export interface EditorTab {
  id: string;
  kind: 'note' | 'database' | 'canvas' | 'file' | 'graph' | 'members' | 'settings' | 'home';
  title: string;
  icon?: string;
  pinned?: boolean;
}

interface SideBarProps {
  width: number;
  activePanel: ActivityPanel;
  vaultName: string;
  vaultPath?: string;
  vaultKind?: VaultKind;
  canManageMembers?: boolean;
  canEditContent?: boolean;
  vaultProfiles?: VaultProfile[];
  resolveAssetUrl?: (rel: string) => string;
  tree: VaultTreeNode[];
  notes: NoteSummary[];
  canvases?: CanvasSummary[];
  databases: DatabaseConfig[];
  membersBase?: BaseConfig;
  allTags: TagCount[];
  members: MemberProfile[];
  onlinePeers?: TeamspacePeer[];
  currentUserId?: string;
  currentUserHandle: string;
  myMentions: MentionEntry[];
  readMentionIds: Set<string>;
  openTabs: EditorTab[];
  activeTabId: string | null;
  favoriteNoteIds?: string[];
  onToggleFavoriteNote?: (noteId: string) => void;
  onReorderFavoriteNotes?: (nextIds: string[]) => void;
  onSelectNote: (noteId: string, e?: React.MouseEvent) => void;
  onSelectDatabase: (dbId: string) => void;
  onSelectCanvas?: (canvasId: string) => void;
  onSelectFile?: (node: VaultTreeNode) => void;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onCreateNote: (folder?: string) => void;
  onCreateFolder: (parentFolder?: string) => void;
  onCreateDatabase: (parentFolder?: string) => void;
  onCreateCanvas?: (folder?: string) => void;
  onOpenImport?: () => void;
  onRenameNote: (noteId: string, newTitle: string) => Promise<void>;
  onRenameCanvas?: (canvasId: string, newName: string) => Promise<void>;
  onRenameDatabase?: (baseId: string, newName: string) => Promise<void>;
  onRenameFile?: (filePath: string, newName: string) => Promise<void>;
  onRenameFolder?: (folderPath: string, newName: string) => Promise<void>;
  onMoveNote: (noteId: string, targetFolder: string) => Promise<void>;
  onMoveDatabase?: (baseId: string, targetFolder: string) => Promise<void>;
  onMoveCanvas?: (canvasId: string, targetFolder: string) => Promise<void>;
  onMoveFile?: (filePath: string, targetFolder: string) => Promise<void>;
  onMoveFolder?: (folderPath: string, targetFolder: string) => Promise<void>;
  onImportExternalDrop?: (
    dataTransfer: DataTransfer,
    targetFolder: string
  ) => Promise<void>;
  onDuplicateNote: (noteId: string) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onDeleteCanvas?: (canvasId: string) => Promise<void>;
  onDeleteDatabase?: (baseId: string) => Promise<void>;
  onDeleteFile?: (filePath: string) => Promise<void>;
  onDeleteFolder: (folderPath: string) => Promise<void>;
  onRevealInFileManager: (relativePath: string) => Promise<boolean>;
  platform: string;
  onSelectCurrentUser: (handle: string) => void;
  onMarkMentionRead: (mentionId: string) => void;
  onMarkAllMentionsRead: () => void;
  onSwitchVault?: () => void;
  onOpenVaultProfile?: (path: string) => void;
  onOpenSettings?: (
    section?: 'workbench' | 'interface' | 'templates' | 'vaults' | 'team' | 'shortcuts'
  ) => void;
  onOpenMembers?: (highlightMemberId?: string) => void;
  onQuickInviteMember?: (email: string) => Promise<void>;
  showNewPageButton?: boolean;
  showNewCanvasButton?: boolean;
  showNewBaseButton?: boolean;
  showNewFolderButton?: boolean;
  showOpenEditors?: boolean;
  compactDensity?: boolean;
  revealRequest?: { id: string; kind?: EditorTab['kind']; seq: number } | null;
  onNewPageAction?: (anchorEl: HTMLElement) => void;
  actionButtons?: ActionButtonConfig[];
  runningButtonId?: string | null;
  onRunActionButton?: (button: ActionButtonConfig) => void;
  onCreateActionButton?: (presetActionType?: ButtonAction['type']) => void;
  onEditActionButton?: (button: ActionButtonConfig) => void;
  onDuplicateActionButton?: (button: ActionButtonConfig) => void;
  onDeleteActionButton?: (buttonId: string) => void;
  onStartResize: (e: React.MouseEvent) => void;
}

export const SideBar: React.FC<SideBarProps> = ({
  width,
  activePanel,
  vaultName,
  vaultPath = '',
  vaultKind = 'personal',
  canManageMembers = true,
  canEditContent = true,
  vaultProfiles = [],
  resolveAssetUrl,
  tree,
  notes,
  canvases = [],
  databases,
  membersBase,
  allTags,
  members,
  onlinePeers = [],
  currentUserId = '',
  currentUserHandle,
  myMentions,
  readMentionIds,
  openTabs,
  activeTabId,
  favoriteNoteIds = [],
  onToggleFavoriteNote,
  onReorderFavoriteNotes,
  onSelectNote,
  onSelectDatabase,
  onSelectCanvas,
  onSelectFile,
  onSelectTab,
  onCloseTab,
  onCreateNote,
  onCreateFolder,
  onCreateDatabase,
  onCreateCanvas,
  onOpenImport,
  onRenameNote,
  onRenameCanvas,
  onRenameDatabase,
  onRenameFile,
  onRenameFolder,
  onMoveNote,
  onMoveDatabase,
  onMoveCanvas,
  onMoveFile,
  onMoveFolder,
  onImportExternalDrop,
  onDuplicateNote,
  onDeleteNote,
  onDeleteCanvas,
  onDeleteDatabase,
  onDeleteFile,
  onDeleteFolder,
  onRevealInFileManager,
  platform,
  onSelectCurrentUser,
  onMarkMentionRead,
  onMarkAllMentionsRead,
  onSwitchVault,
  onOpenVaultProfile,
  onOpenSettings,
  onOpenMembers,
  onQuickInviteMember,
  showNewPageButton = true,
  showNewCanvasButton = true,
  showNewBaseButton = true,
  showNewFolderButton = true,
  showOpenEditors = true,
  compactDensity = false,
  revealRequest,
  onNewPageAction,
  actionButtons = [],
  runningButtonId = null,
  onRunActionButton,
  onCreateActionButton,
  onEditActionButton,
  onDuplicateActionButton,
  onDeleteActionButton,
  onStartResize,
}) => {
  const [vaultMenuOpen, setVaultMenuOpen] = useState(false);
  const vaultMenuRef = useRef<HTMLDivElement | null>(null);
  const closeVaultMenu = useCallback(() => setVaultMenuOpen(false), []);
  useDismissable(vaultMenuOpen, closeVaultMenu, vaultMenuRef);
  const activeProfile = vaultProfiles.find((p) => p.path === vaultPath);
  const displayVaultName = activeProfile?.name || vaultName;
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    Rehber: true,
    Guide: true,
  });

  // VS Code Explorer collapsible accordion sections
  const [secFavorites, setSecFavorites] = useState(true);
  const [expandedFavFolders, setExpandedFavFolders] = useState<Record<string, boolean>>({});
  const [draggedFavoriteId, setDraggedFavoriteId] = useState<string | null>(null);
  const [favoriteDropTargetId, setFavoriteDropTargetId] = useState<string | null>(null);

  const noteById = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);

  const treeNodeById = useMemo(() => {
    const map = new Map<string, VaultTreeNode>();
    const walk = (nodes: VaultTreeNode[]) => {
      for (const n of nodes) {
        map.set(n.id, n);
        if (n.children) walk(n.children);
      }
    };
    walk(tree);
    return map;
  }, [tree]);

  const revealFolderInTree = useCallback((folderPath: string) => {
    const parts = folderPath.split('/').filter(Boolean);
    setExpandedFolders((prev) => {
      const next = { ...prev };
      let acc = '';
      for (const p of parts) {
        acc = acc ? `${acc}/${p}` : p;
        next[acc] = true;
      }
      return next;
    });
  }, []);
  const [secOpenEditors, setSecOpenEditors] = useState(true);
  const [secVault, setSecVault] = useState(true);
  const [secPrivate, setSecPrivate] = useState(true);
  const [secMembers, setSecMembers] = useState(true);

  // Search panel state
  const { t, locale } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');

  // Tags panel state
  const [expandedTag, setExpandedTag] = useState<string | null>(null);

  // Right-click Context Menu & Inline Rename state (`node: null` = Explorer empty area / root folder)
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    node: VaultTreeNode | null;
    fromFavorites?: boolean;
  } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [draggedItem, setDraggedItem] = useState<{
    type: 'note' | 'base' | 'canvas' | 'file' | 'folder';
    id: string;
    path: string;
  } | null>(null);
  const [dropTargetFolder, setDropTargetFolder] = useState<string | null>(null);
  const [externalDragOverTarget, setExternalDragOverTarget] = useState<string | null>(null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(() => new Set());
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(null);
  const [highlightedRevealId, setHighlightedRevealId] = useState<string | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);

  const TREE_DRAG_MIME = 'application/x-kalem-tree-item';

  const canImportExternalInto = (
    e: React.DragEvent,
    targetFolder: string
  ): boolean => {
    if (!onImportExternalDrop) return false;
    if (!isExternalFileDrag(e.dataTransfer)) return false;
    if (vaultKind === 'team' && !canEditContent) {
      return isPrivateVaultPath(targetFolder);
    }
    return true;
  };

  const canDropDraggedItemInto = (targetFolder: string): boolean => {
    if (!draggedItem) return false;
    const currentParent = draggedItem.path.includes('/')
      ? draggedItem.path.slice(0, draggedItem.path.lastIndexOf('/'))
      : '';
    if (targetFolder === currentParent) return false;
    if (draggedItem.type === 'folder') {
      if (targetFolder === draggedItem.path) return false;
      if (targetFolder.startsWith(`${draggedItem.path}/`)) return false;
    }
    return true;
  };

  const resolveDroppedItem = (
    e: React.DragEvent
  ): { type: 'note' | 'base' | 'canvas' | 'file' | 'folder'; id: string; path: string } | null => {
    if (draggedItem) return draggedItem;
    const raw = e.dataTransfer.getData(TREE_DRAG_MIME);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.id === 'string' && typeof parsed.type === 'string') {
          return parsed;
        }
      } catch {
        // ignore malformed drag payload
      }
    }
    const plain = e.dataTransfer.getData('text/plain');
    if (plain) {
      return { type: 'note', id: plain, path: plain };
    }
    return null;
  };

  const handleDropIntoFolder = async (
    e: React.DragEvent,
    targetFolder: string,
    onDropped?: () => void
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (isExternalFileDrag(e.dataTransfer)) {
      setDropTargetFolder(null);
      setExternalDragOverTarget(null);
      setDraggedItem(null);
      if (!canImportExternalInto(e, targetFolder)) return;
      onDropped?.();
      await onImportExternalDrop?.(e.dataTransfer, targetFolder);
      return;
    }
    const item = resolveDroppedItem(e);
    setDropTargetFolder(null);
    setExternalDragOverTarget(null);
    setDraggedItem(null);
    if (!item) return;

    if (item.type === 'folder') {
      if (
        targetFolder === item.path ||
        targetFolder.startsWith(`${item.path}/`)
      ) {
        return;
      }
      onDropped?.();
      await onMoveFolder?.(item.path, targetFolder);
    } else if (item.type === 'base') {
      onDropped?.();
      await onMoveDatabase?.(item.id, targetFolder);
    } else if (item.type === 'canvas') {
      onDropped?.();
      await onMoveCanvas?.(item.id, targetFolder);
    } else if (item.type === 'file') {
      onDropped?.();
      await onMoveFile?.(item.path, targetFolder);
    } else {
      onDropped?.();
      await onMoveNote(item.id, targetFolder);
    }
  };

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
    } else if (node.type === 'base') {
      await onRenameDatabase?.(node.id, trimmed);
    } else if (node.type === 'file') {
      await onRenameFile?.(node.path, trimmed);
    } else if (node.type === 'folder') {
      const wasOpen = Boolean(expandedFolders[node.id]);
      const lastSlash = node.path.lastIndexOf('/');
      const parentPrefix = lastSlash >= 0 ? node.path.slice(0, lastSlash) : '';
      const predictedNext = parentPrefix ? `${parentPrefix}/${trimmed}` : trimmed;
      await onRenameFolder?.(node.path, trimmed);
      if (wasOpen) {
        setExpandedFolders((prev) => {
          const next = { ...prev };
          delete next[node.id];
          next[predictedNext] = true;
          return next;
        });
      }
    }
  };

  const toggleFolder = (folderId: string) => {
    setExpandedFolders((prev) => ({ ...prev, [folderId]: !prev[folderId] }));
  };

  const collapseAllFolders = () => {
    setExpandedFolders({});
  };

  const visibleTreeNodes = useMemo(() => {
    const out: VaultTreeNode[] = [];
    const walk = (nodes: VaultTreeNode[]) => {
      for (const n of nodes) {
        out.push(n);
        if (n.type === 'folder' && (expandedFolders[n.id] ?? false) && n.children) {
          walk(n.children);
        }
      }
    };
    walk(tree);
    return out;
  }, [tree, expandedFolders]);

  useEffect(() => {
    if (selectedNodeIds.size === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedNodeIds(new Set());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedNodeIds.size]);

  const revealScrollTimerRef = useRef<number | null>(null);
  const revealClearTimerRef = useRef<number | null>(null);

  const revealInVaultBrowser = useCallback(
    (idOrPath: string) => {
      const rawId = idOrPath.replace(/^(note|db|canvas|file):/, '');
      let foundNode: VaultTreeNode | null = treeNodeById.get(rawId) || null;
      const ancestors: string[] = [];

      const findWithAncestors = (nodes: VaultTreeNode[], trail: string[]): boolean => {
        for (const n of nodes) {
          const matches = n.id === rawId || n.path === rawId;
          if (matches) {
            foundNode = n;
            ancestors.push(...trail);
            return true;
          }
          if (n.children && findWithAncestors(n.children, [...trail, n.id])) {
            return true;
          }
        }
        return false;
      };
      findWithAncestors(tree, []);

      if (!foundNode) return;
      const targetId = foundNode.id;
      if (isPrivateVaultPath(foundNode.path)) {
        setSecPrivate(true);
      } else {
        setSecVault(true);
      }
      if (ancestors.length > 0) {
        setExpandedFolders((prev) => {
          const next = { ...prev };
          for (const ancId of ancestors) {
            next[ancId] = true;
          }
          return next;
        });
      }
      setSelectedNodeIds(new Set([targetId]));
      setSelectionAnchorId(targetId);
      setHighlightedRevealId(targetId);

      if (revealScrollTimerRef.current) window.clearTimeout(revealScrollTimerRef.current);
      if (revealClearTimerRef.current) window.clearTimeout(revealClearTimerRef.current);
      revealScrollTimerRef.current = window.setTimeout(() => {
        const el = document.querySelector<HTMLElement>(
          `[data-tree-node-id="${CSS.escape(targetId)}"]`
        );
        el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 60);
      revealClearTimerRef.current = window.setTimeout(() => {
        setHighlightedRevealId((curr) => (curr === targetId ? null : curr));
      }, 1800);
    },
    [tree, treeNodeById]
  );

  useEffect(() => {
    if (!revealRequest) return;
    revealInVaultBrowser(revealRequest.id);
  }, [revealRequest, revealInVaultBrowser]);

  useEffect(() => {
    return () => {
      if (revealScrollTimerRef.current) window.clearTimeout(revealScrollTimerRef.current);
      if (revealClearTimerRef.current) window.clearTimeout(revealClearTimerRef.current);
    };
  }, []);

  const handleTreeItemMultiSelectClick = useCallback(
    (e: React.MouseEvent, node: VaultTreeNode): boolean => {
      if (e.metaKey || e.ctrlKey) {
        e.preventDefault();
        e.stopPropagation();
        setSelectedNodeIds((prev) => {
          const next = new Set(prev);
          if (next.has(node.id)) {
            next.delete(node.id);
          } else {
            next.add(node.id);
          }
          return next;
        });
        setSelectionAnchorId(node.id);
        return true;
      }
      if (e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        const anchorId =
          selectionAnchorId ||
          (activeTabId?.startsWith('file:') ? undefined : activeTabId) ||
          node.id;
        const idxA = visibleTreeNodes.findIndex((n) => n.id === anchorId);
        const idxB = visibleTreeNodes.findIndex((n) => n.id === node.id);
        if (idxA >= 0 && idxB >= 0) {
          const start = Math.min(idxA, idxB);
          const end = Math.max(idxA, idxB);
          const rangeIds = visibleTreeNodes.slice(start, end + 1).map((n) => n.id);
          setSelectedNodeIds((prev) => {
            const next = new Set(prev);
            for (const id of rangeIds) next.add(id);
            return next;
          });
        } else {
          setSelectedNodeIds(new Set([node.id]));
        }
        if (!selectionAnchorId) setSelectionAnchorId(node.id);
        return true;
      }
      if (selectedNodeIds.size > 0) {
        setSelectedNodeIds(new Set());
      }
      setSelectionAnchorId(node.id);
      return false;
    },
    [activeTabId, selectionAnchorId, selectedNodeIds.size, visibleTreeNodes]
  );

  const noteSearchIndex = useMemo(() => buildNoteSearchIndex(notes), [notes]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    const qLower = q.toLowerCase();

    type SearchResultItem =
      | { kind: 'note'; id: string; title: string; path: string; icon?: string; excerpt?: string; note: NoteSummary }
      | { kind: 'base'; id: string; title: string; path: string; icon?: string; excerpt?: string }
      | { kind: 'canvas'; id: string; title: string; path: string; excerpt?: string };

    const items: SearchResultItem[] = [];

    for (const db of databases) {
      const propText = (db.properties || [])
        .map((p) => [p.label, p.key, ...(p.options || []).map((o) => o.value)].join(' '))
        .join(' ');
      const viewText = (db.views || []).map((v) => v.name).join(' ');
      const haystack = [db.name, db.filePath || db.id, db.description || '', db.sourceFolder || '', propText, viewText]
        .join('\n')
        .toLowerCase();
      if (haystack.includes(qLower)) {
        items.push({
          kind: 'base',
          id: db.id,
          title: db.name,
          path: db.filePath || db.id,
          icon: db.icon,
          excerpt: db.description || undefined,
        });
      }
    }

    for (const c of canvases) {
      const haystack = [c.name, c.path, c.folder, c.searchText || '']
        .join('\n')
        .toLowerCase();
      if (haystack.includes(qLower)) {
        let matchExcerpt: string | undefined;
        if (c.searchText) {
          const idx = c.searchText.toLowerCase().indexOf(qLower);
          if (idx >= 0) {
            const start = Math.max(0, idx - 30);
            const end = Math.min(c.searchText.length, idx + q.length + 70);
            matchExcerpt = (start > 0 ? '…' : '') + c.searchText.slice(start, end).trim() + (end < c.searchText.length ? '…' : '');
          }
        }
        items.push({
          kind: 'canvas',
          id: c.id,
          title: c.name,
          path: c.path,
          excerpt: matchExcerpt,
        });
      }
    }

    for (const n of queryNoteSearchIndex(noteSearchIndex, notes, q)) {
      items.push({
        kind: 'note',
        id: n.id,
        title: stripInlineLinksToPlainText(n.title),
        path: n.path,
        icon: n.icon,
        excerpt: n.excerpt || undefined,
        note: n,
      });
    }

    return items;
  }, [noteSearchIndex, notes, databases, canvases, searchQuery]);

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

  const isEn = locale === 'en';
  const panelTitle =
    activePanel === 'explorer'
      ? isEn
        ? 'EXPLORER'
        : 'GEZGİN'
      : activePanel === 'search'
        ? isEn
          ? 'SEARCH'
          : 'ARA'
        : activePanel === 'inbox'
          ? isEn
            ? 'TEAM & INBOX'
            : 'EKİP & GELEN KUTUSU'
          : activePanel === 'tags'
            ? isEn
              ? 'TAGS'
              : 'ETİKETLER'
            : activePanel === 'buttons'
              ? isEn
                ? 'BUTTONS'
                : 'BUTONLAR'
              : 'BASES';

  const renderTreeNode = (node: VaultTreeNode, depth = 0) => {
    if (node.type === 'folder') {
      const isOpen = expandedFolders[node.id] ?? false;
      const isActiveDb = activeTabId === `db:${node.id}`;
      const isPrivateRoot =
        vaultKind === 'team' &&
        node.path.toLowerCase() === PRIVATE_FOLDER_NAME.toLowerCase();

      return (
        <div
          key={node.id}
          onDragOver={(e) => {
            const isExt = canImportExternalInto(e, node.path);
            if (!isExt && !canDropDraggedItemInto(node.path)) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = isExt ? 'copy' : 'move';
            if (dropTargetFolder !== node.path) {
              setDropTargetFolder(node.path);
            }
            if (isExt && externalDragOverTarget !== node.path) {
              setExternalDragOverTarget(node.path);
            }
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
            setDropTargetFolder((curr) => (curr === node.path ? null : curr));
            setExternalDragOverTarget((curr) => (curr === node.path ? null : curr));
          }}
          onDrop={async (e) => {
            const isExt = canImportExternalInto(e, node.path);
            if (!isExt && !canDropDraggedItemInto(node.path)) return;
            await handleDropIntoFolder(e, node.path, () => {
              setExpandedFolders((prev) => ({ ...prev, [node.id]: true }));
            });
          }}
          className={
            dropTargetFolder === node.path
              ? 'rounded-sm bg-[var(--accent-soft)]/50 ring-1 ring-inset ring-[var(--accent)]'
              : undefined
          }
        >
          <div
            data-tree-node-id={node.id}
            draggable={!isPrivateRoot && renamingId !== node.id}
            onDragStart={(e) => {
              if (isPrivateRoot || renamingId === node.id) return;
              e.stopPropagation();
              const payload = {
                type: 'folder' as const,
                id: node.id,
                path: node.path,
              };
              setDraggedItem(payload);
              e.dataTransfer.setData(TREE_DRAG_MIME, JSON.stringify(payload));
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragEnd={() => {
              setDraggedItem(null);
              setDropTargetFolder(null);
            }}
            onClick={(e) => {
              if (handleTreeItemMultiSelectClick(e, node)) return;
              if (node.isDatabase) {
                onSelectDatabase(node.id);
              } else {
                toggleFolder(node.id);
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!(selectedNodeIds.has(node.id) && selectedNodeIds.size > 1)) {
                setSelectedNodeIds(new Set());
              }
              setContextMenu({ x: e.clientX, y: e.clientY, node });
            }}
            className={`group flex items-center gap-1 ${
              compactDensity ? 'h-[21px]' : 'h-[24px]'
            } pr-2 text-[13px] cursor-pointer select-none transition-colors ${
              draggedItem?.type === 'folder' && draggedItem.id === node.id
                ? 'opacity-45'
                : ''
            } ${
              dropTargetFolder === node.path
                ? 'text-[var(--text-primary)]'
                : selectedNodeIds.has(node.id)
                  ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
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
              <AppIcon
                icon="ms:folder_open"
                fallback="folder"
                size={14}
                className="text-[var(--accent)] mr-0.5"
              />
            ) : (
              <AppIcon
                icon="ms:folder"
                fallback="folder"
                size={14}
                className="text-[var(--text-muted)] mr-0.5"
              />
            )}

            {renamingId === node.id ? (
              <input
                autoFocus
                type="text"
                value={renameDraft}
                onClick={(e) => e.stopPropagation()}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setRenameDraft(e.target.value)}
                onBlur={() => commitInlineRename(node)}
                onKeyDown={(e) => {
                  e.stopPropagation();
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
            ) : (
              <span className="truncate flex-1 leading-none">{node.name}</span>
            )}

            {(node.isBase || node.isDatabase) && (
              <span className="text-[9px] font-mono-code px-1 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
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
              title={isEn ? 'New page in folder' : 'Klasöre yeni sayfa ekle'}
            >
              <FilePlus size={12} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setExpandedFolders((prev) => ({ ...prev, [node.id]: true }));
                onCreateFolder(node.path);
              }}
              className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[var(--vsc-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              title={isEn ? 'New subfolder' : 'Alt klasör ekle'}
            >
              <FolderPlus size={12} />
            </button>
            {favoriteNoteIds.includes(node.id) && (
              <span
                className="shrink-0 text-[var(--accent)]"
                title={isEn ? 'Favorite' : 'Favori'}
              >
                <Star size={10.5} fill="currentColor" />
              </span>
            )}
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
    const isBaseFile = node.type === 'base';
    const isSystemMembersBase = node.id === MEMBERS_BASE_ID;
    const isGenericFile = node.type === 'file';
    const isExternalFile = isGenericFile && node.fileKind === 'external';
    const isActive = isSystemMembersBase
      ? activeTabId === 'members:main'
      : isBaseFile
        ? activeTabId === `db:${node.id}`
        : isCanvas
          ? activeTabId === `canvas:${node.id}`
          : isGenericFile
            ? activeTabId === `file:${node.id}`
            : activeTabId === `note:${node.id}`;
    const isRenaming = renamingId === node.id;

    const openInFmText =
      platform === 'darwin'
        ? isEn
          ? 'Open in Finder'
          : "Finder'da Aç"
        : platform === 'win32'
          ? isEn
            ? 'Open in Explorer'
            : "Explorer'da Aç"
          : isEn
            ? 'Open in File Manager'
            : 'Dosya Yöneticisinde Aç';

    const renderFileTypeIcon = () => {
      if (node.fileKind === 'pdf') {
        return <FileText size={13} className="text-[var(--accent)]" />;
      }
      if (node.fileKind === 'text') {
        return <FileCode size={13} className="text-[var(--text-secondary)]" />;
      }
      if (node.fileKind === 'image') {
        return <ImageIcon size={13} className="text-[var(--accent)]" />;
      }
      if (node.fileKind === 'video') {
        return <Film size={13} className="text-[var(--accent)]" />;
      }
      if (node.fileKind === 'audio') {
        return <Music size={13} className="text-[var(--accent)]" />;
      }
      return <FileIcon size={13} className="text-[var(--text-muted)]" />;
    };

    if (isRenaming) {
      return (
        <div
          key={node.id}
          className="flex items-center gap-1.5 h-[26px] pr-2 bg-[var(--vsc-active)]"
          style={{ paddingLeft: `${22 + depth * 12}px` }}
        >
          <span className="shrink-0 w-4 flex items-center justify-center text-[12px] leading-none">
            {isBaseFile ? (
              <AppIcon
                icon={node.icon}
                fallback="database"
                size={13}
                className="text-[var(--accent)]"
              />
            ) : isCanvas ? (
              <AppIcon
                icon="ms:dashboard"
                fallback="layers"
                size={13}
                className="text-[var(--accent)]"
              />
            ) : isGenericFile ? (
              renderFileTypeIcon()
            ) : (
              <AppIcon
                icon={node.icon}
                fallback={node.type === 'note' ? getNoteFallbackIcon(noteById.get(node.id)) : 'file-text'}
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
        data-tree-node-id={node.id}
        type="button"
        draggable={!isSystemMembersBase}
        onDragStart={(e) => {
          e.stopPropagation();
          const itemType: 'note' | 'base' | 'canvas' | 'file' = isBaseFile
            ? 'base'
            : isCanvas
              ? 'canvas'
              : isGenericFile
                ? 'file'
                : 'note';
          const payload = {
            type: itemType,
            id: node.id,
            path: node.path,
            name: node.name,
          };
          setDraggedItem(payload);
          e.dataTransfer.setData(TREE_DRAG_MIME, JSON.stringify(payload));
          if (itemType === 'note') {
            e.dataTransfer.setData('text/plain', node.id);
          }
          e.dataTransfer.effectAllowed = 'copyMove';
        }}
        onDragEnd={() => {
          setDraggedItem(null);
          setDropTargetFolder(null);
        }}
        onClick={(e) => {
          if (handleTreeItemMultiSelectClick(e, node)) return;
          if (isBaseFile) {
            onSelectDatabase(node.id);
          } else if (isCanvas) {
            onSelectCanvas?.(node.id);
          } else if (isGenericFile) {
            onSelectFile?.(node);
          } else {
            onSelectNote(node.id, e);
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!(selectedNodeIds.has(node.id) && selectedNodeIds.size > 1)) {
            setSelectedNodeIds(new Set());
          }
          setContextMenu({ x: e.clientX, y: e.clientY, node });
        }}
        className={`group w-full flex items-center gap-2 ${
          compactDensity ? 'h-[24px]' : 'h-[28px]'
        } pr-2.5 text-[13.5px] text-left cursor-pointer select-none transition-colors outline-none ${
          draggedItem?.id === node.id ? 'opacity-45' : ''
        } ${
          highlightedRevealId === node.id
            ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--accent)] font-medium'
            : selectedNodeIds.has(node.id)
              ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
              : isActive
                ? 'bg-[var(--vsc-active)] text-[var(--text-primary)] font-medium'
                : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
        }`}
        style={{ paddingLeft: `${22 + depth * 12}px` }}
      >
        <span className="shrink-0 w-4 flex items-center justify-center text-[12px] leading-none">
          {isBaseFile ? (
            <AppIcon
              icon={node.icon}
              fallback="database"
              size={13}
              className="text-[var(--accent)]"
            />
          ) : isCanvas ? (
            <AppIcon
              icon="ms:dashboard"
              fallback="layers"
              size={13}
              className="text-[var(--accent)]"
            />
          ) : isGenericFile ? (
            renderFileTypeIcon()
          ) : (
            <AppIcon
              icon={node.icon}
              fallback={node.type === 'note' ? getNoteFallbackIcon(noteById.get(node.id)) : 'file-text'}
              size={14}
              className="text-[var(--text-muted)]"
            />
          )}
        </span>
        <span className="truncate flex-1 leading-none">{node.name}</span>
        {isBaseFile && (
          <span className="text-[9px] font-mono-code px-1 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
            BASE
          </span>
        )}
        {isCanvas && (
          <span className="text-[9px] font-mono-code px-1 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
            CANVAS
          </span>
        )}
        {isGenericFile && isExternalFile && (
          <span
            role="button"
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation();
              void onRevealInFileManager(node.path);
            }}
            title={openInFmText}
            className="text-[9px] font-mono-code px-1 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] shrink-0"
          >
            {openInFmText}
          </span>
        )}
        {isGenericFile && !isExternalFile && node.fileExt && (
          <span className="text-[9px] font-mono-code px-1 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)] uppercase shrink-0">
            {node.fileExt}
          </span>
        )}
        {favoriteNoteIds.includes(node.id) && (
          <span
            className="shrink-0 text-[var(--accent)]"
            title={isEn ? 'Favorite' : 'Favori'}
          >
            <Star size={10.5} fill="currentColor" />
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
            {canEditContent && showNewPageButton && (
              <button
                type="button"
                onClick={(e) =>
                  onNewPageAction ? onNewPageAction(e.currentTarget) : onCreateNote('')
                }
                className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title={t('tab.newPage')}
              >
                <FilePlus size={14} />
              </button>
            )}
            {canEditContent && showNewFolderButton && (
              <button
                type="button"
                onClick={() => onCreateFolder('')}
                className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title={isEn ? 'New Folder' : 'Yeni Klasör'}
              >
                <FolderPlus size={14} />
              </button>
            )}
            {canEditContent && showNewBaseButton && (
              <button
                type="button"
                onClick={() => onCreateDatabase()}
                className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title={isEn ? 'Create New Base (.base)' : 'Yeni Base Oluştur (.base)'}
              >
                <Database size={14} />
              </button>
            )}
            {canEditContent && showNewCanvasButton && onCreateCanvas && (
              <button
                type="button"
                onClick={() => onCreateCanvas('')}
                className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title={isEn ? 'New Canvas (.canvas)' : 'Yeni Canvas (.canvas)'}
              >
                <LayoutDashboard size={14} />
              </button>
            )}
            {canEditContent && onOpenImport && (
              <button
                type="button"
                onClick={onOpenImport}
                className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title={isEn ? 'Import files (CSV, PDF, MD, HTML, DOCX)' : 'Dosya içe aktar (CSV, PDF, MD, HTML, DOCX)'}
              >
                <Upload size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={collapseAllFolders}
              className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              title={isEn ? 'Collapse All Folders' : 'Tüm Klasörleri Daralt'}
            >
              <ChevronsDownUp size={14} />
            </button>
          </div>
        )}
      </div>

      {/* ================= EXPLORER PANEL ================= */}
      {activePanel === 'explorer' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Section 0: FAVORITES (collapsible panel like OPEN EDITORS) */}
          {(() => {
            const favoriteItems = favoriteNoteIds
              .map((id) => {
                const treeNode = treeNodeById.get(id);
                const note = notes.find((n) => n.id === id);
                const db = databases.find((d) => d.id === id);
                if (!treeNode && !note && !db) return null;
                const kind: 'note' | 'base' | 'canvas' | 'file' | 'folder' = treeNode
                  ? treeNode.type
                  : db
                    ? 'base'
                    : 'note';
                const label =
                  kind === 'note'
                    ? stripInlineLinksToPlainText(note?.title || treeNode?.name || id)
                    : kind === 'base'
                      ? db?.name || treeNode?.name || id
                      : treeNode?.name || id;
                const path = treeNode?.path || note?.path || db?.filePath || id;
                const icon =
                  kind === 'canvas'
                    ? 'ms:dashboard'
                    : treeNode?.icon || note?.icon || db?.icon;
                const isFavActive =
                  kind === 'note'
                    ? activeTabId === `note:${id}`
                    : kind === 'base'
                      ? activeTabId === `db:${id}`
                      : kind === 'canvas'
                        ? activeTabId === `canvas:${id}`
                        : kind === 'file'
                          ? activeTabId === `file:${id}`
                          : Boolean(treeNode?.isDatabase) && activeTabId === `db:${id}`;
                return {
                  id,
                  kind,
                  label,
                  path,
                  icon,
                  isFavActive,
                  isDatabaseFolder: Boolean(treeNode?.isDatabase),
                  fileExt: treeNode?.fileExt,
                  treeNode,
                };
              })
              .filter((item): item is NonNullable<typeof item> => Boolean(item));
            if (favoriteItems.length === 0) return null;
            return (
              <div className="border-t border-[var(--vsc-border)] shrink-0">
                <button
                  type="button"
                  onClick={() => setSecFavorites((v) => !v)}
                  className="w-full h-[22px] px-1.5 flex items-center gap-1 text-[11px] font-bold tracking-wider uppercase text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] cursor-pointer"
                >
                  <ChevronRight
                    size={13}
                    className="transition-transform duration-100 shrink-0"
                    style={{ transform: secFavorites ? 'rotate(90deg)' : 'rotate(0deg)' }}
                  />
                  <Star size={10.5} fill="currentColor" className="text-[var(--accent)] shrink-0" />
                  <span className="truncate">
                    {isEn ? 'FAVORITES' : 'FAVORİLER'}
                  </span>
                  <span className="ml-auto mr-2 text-[10px] font-mono-code text-[var(--text-muted)]">
                    {favoriteItems.length}
                  </span>
                </button>
                {secFavorites && (
                  <div className="max-h-60 overflow-y-auto py-0.5">
                    {(() => {
                      const renderFavFolderChildren = (
                        nodes: VaultTreeNode[],
                        depth: number
                      ): React.ReactNode =>
                        nodes.map((child) => {
                          const isChildFolder = child.type === 'folder';
                          const isChildDbFolder = Boolean(child.isDatabase);
                          const isChildExpanded = Boolean(expandedFavFolders[child.id]);
                          const isChildBase = child.type === 'base' || isChildDbFolder;
                          const isChildCanvas = child.type === 'canvas';
                          const isChildFile = child.type === 'file';
                          const isChildActive = isChildBase
                            ? activeTabId === `db:${child.id}`
                            : isChildCanvas
                              ? activeTabId === `canvas:${child.id}`
                              : isChildFile
                                ? activeTabId === `file:${child.id}`
                                : child.type === 'note' && activeTabId === `note:${child.id}`;
                          const padLeft = 18 + depth * 12;

                          return (
                            <React.Fragment key={`fav-child-${child.id}`}>
                              <div
                                draggable={!isChildFolder}
                                onDragStart={(e) => {
                                  if (isChildFolder) return;
                                  e.stopPropagation();
                                  const itemType: 'note' | 'base' | 'canvas' | 'file' =
                                    isChildBase
                                      ? 'base'
                                      : isChildCanvas
                                        ? 'canvas'
                                        : isChildFile
                                          ? 'file'
                                          : 'note';
                                  const payload = {
                                    type: itemType,
                                    id: child.id,
                                    path: child.path,
                                    name: child.name,
                                  };
                                  e.dataTransfer.setData(
                                    TREE_DRAG_MIME,
                                    JSON.stringify(payload)
                                  );
                                  if (itemType === 'note') {
                                    e.dataTransfer.setData('text/plain', child.id);
                                  }
                                  e.dataTransfer.effectAllowed = 'copyMove';
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isChildFolder && !isChildDbFolder) {
                                    setExpandedFavFolders((prev) => ({
                                      ...prev,
                                      [child.id]: !prev[child.id],
                                    }));
                                  } else if (isChildBase) {
                                    onSelectDatabase(child.id);
                                  } else if (isChildCanvas) {
                                    onSelectCanvas?.(child.id);
                                  } else if (isChildFile) {
                                    onSelectFile?.(child);
                                  } else {
                                    onSelectNote(child.id, e);
                                  }
                                }}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setContextMenu({
                                    x: e.clientX,
                                    y: e.clientY,
                                    node: child,
                                    fromFavorites: true,
                                  });
                                }}
                                title={child.path}
                                style={{ paddingLeft: `${padLeft}px` }}
                                className={`flex items-center gap-1.5 h-[22px] pr-2 text-[12px] cursor-pointer ${
                                  isChildActive
                                    ? 'bg-[var(--vsc-active)] text-[var(--text-primary)]'
                                    : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                                }`}
                              >
                                {isChildFolder && !isChildDbFolder ? (
                                  <ChevronRight
                                    size={11}
                                    className="text-[var(--text-muted)] shrink-0 transition-transform duration-100"
                                    style={{
                                      transform: isChildExpanded
                                        ? 'rotate(90deg)'
                                        : 'rotate(0deg)',
                                    }}
                                  />
                                ) : (
                                  <span className="w-[11px] shrink-0" />
                                )}
                                <span className="leading-none shrink-0 flex items-center">
                                  {isChildFolder && !child.icon && !isChildDbFolder ? (
                                    isChildExpanded ? (
                                      <FolderOpen
                                        size={12}
                                        className="text-[var(--text-muted)]"
                                      />
                                    ) : (
                                      <Folder
                                        size={12}
                                        className="text-[var(--text-muted)]"
                                      />
                                    )
                                  ) : (
                                    <AppIcon
                                      icon={child.icon}
                                      fallback={
                                        isChildBase
                                          ? 'database'
                                          : isChildCanvas
                                            ? 'layers'
                                            : isChildFolder
                                              ? 'folder'
                                              : 'file-text'
                                      }
                                      size={12}
                                      className={
                                        isChildBase || isChildCanvas
                                          ? 'text-[var(--accent)]'
                                          : 'text-[var(--text-muted)]'
                                      }
                                    />
                                  )}
                                </span>
                                <span className="truncate flex-1">
                                  {isChildCanvas
                                    ? child.name.replace(/\.canvas$/i, '')
                                    : child.name}
                                </span>
                              </div>
                              {isChildFolder &&
                                !isChildDbFolder &&
                                isChildExpanded &&
                                child.children &&
                                child.children.length > 0 &&
                                renderFavFolderChildren(child.children, depth + 1)}
                            </React.Fragment>
                          );
                        });

                      return favoriteItems.map((fav) => {
                        const isDropTarget =
                          favoriteDropTargetId === fav.id &&
                          draggedFavoriteId !== null &&
                          draggedFavoriteId !== fav.id;
                        const isExpandableFolder =
                          fav.kind === 'folder' && !fav.isDatabaseFolder;
                        const isFavFolderExpanded =
                          isExpandableFolder && Boolean(expandedFavFolders[fav.id]);
                        return (
                          <React.Fragment key={fav.id}>
                            <div
                              draggable={Boolean(onReorderFavoriteNotes)}
                              onDragStart={(e) => {
                                if (!onReorderFavoriteNotes) return;
                                setDraggedFavoriteId(fav.id);
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', fav.id);
                              }}
                              onDragOver={(e) => {
                                if (!draggedFavoriteId || draggedFavoriteId === fav.id) return;
                                e.preventDefault();
                                e.dataTransfer.dropEffect = 'move';
                                if (favoriteDropTargetId !== fav.id) {
                                  setFavoriteDropTargetId(fav.id);
                                }
                              }}
                              onDragLeave={() => {
                                if (favoriteDropTargetId === fav.id) {
                                  setFavoriteDropTargetId(null);
                                }
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                const sourceId = draggedFavoriteId;
                                setDraggedFavoriteId(null);
                                setFavoriteDropTargetId(null);
                                if (
                                  !sourceId ||
                                  sourceId === fav.id ||
                                  !onReorderFavoriteNotes
                                ) {
                                  return;
                                }
                                const next = favoriteNoteIds.filter((id) => id !== sourceId);
                                const targetIdx = next.indexOf(fav.id);
                                if (targetIdx >= 0) {
                                  next.splice(targetIdx, 0, sourceId);
                                  onReorderFavoriteNotes(next);
                                }
                              }}
                              onDragEnd={() => {
                                setDraggedFavoriteId(null);
                                setFavoriteDropTargetId(null);
                              }}
                              onClick={(e) => {
                                if (fav.kind === 'note') {
                                  onSelectNote(fav.id, e);
                                } else if (fav.kind === 'base') {
                                  onSelectDatabase(fav.id);
                                } else if (fav.kind === 'canvas') {
                                  onSelectCanvas?.(fav.id);
                                } else if (fav.kind === 'file') {
                                  if (fav.treeNode) onSelectFile?.(fav.treeNode);
                                } else if (fav.kind === 'folder') {
                                  if (fav.isDatabaseFolder) {
                                    onSelectDatabase(fav.id);
                                  } else {
                                    setExpandedFavFolders((prev) => ({
                                      ...prev,
                                      [fav.id]: !prev[fav.id],
                                    }));
                                  }
                                }
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const targetNode: VaultTreeNode = fav.treeNode ?? {
                                  id: fav.id,
                                  name: fav.label,
                                  path: fav.path,
                                  type: fav.kind,
                                  isDatabase: fav.isDatabaseFolder,
                                };
                                setContextMenu({
                                  x: e.clientX,
                                  y: e.clientY,
                                  node: targetNode,
                                  fromFavorites: true,
                                });
                              }}
                              title={fav.path}
                              className={`group flex items-center gap-1.5 h-[23px] pl-3 pr-2 text-[12.5px] cursor-pointer ${
                                fav.isFavActive
                                  ? 'bg-[var(--vsc-active)] text-[var(--text-primary)]'
                                  : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                              } ${isDropTarget ? 'border-t-2 border-[var(--accent)]' : ''}`}
                            >
                              {isExpandableFolder ? (
                                <ChevronRight
                                  size={12}
                                  className="text-[var(--text-muted)] shrink-0 transition-transform duration-100"
                                  style={{
                                    transform: isFavFolderExpanded
                                      ? 'rotate(90deg)'
                                      : 'rotate(0deg)',
                                  }}
                                />
                              ) : onToggleFavoriteNote ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleFavoriteNote(fav.id);
                                  }}
                                  className="opacity-0 group-hover:opacity-100 hover:bg-[var(--vsc-subtle)] rounded p-0.5 text-[var(--text-muted)] cursor-pointer shrink-0"
                                  title={isEn ? 'Remove from favorites' : 'Favorilerden çıkar'}
                                >
                                  <X size={11} />
                                </button>
                              ) : (
                                <span className="w-3 shrink-0" />
                              )}
                              <span className="leading-none shrink-0 flex items-center">
                                {fav.kind === 'folder' && !fav.icon ? (
                                  isFavFolderExpanded ? (
                                    <FolderOpen
                                      size={12}
                                      className="text-[var(--text-muted)]"
                                    />
                                  ) : (
                                    <Folder
                                      size={12}
                                      className="text-[var(--text-muted)]"
                                    />
                                  )
                                ) : (
                                  <AppIcon
                                    icon={fav.icon}
                                    fallback={
                                      fav.kind === 'base'
                                        ? 'database'
                                        : fav.kind === 'canvas'
                                          ? 'layers'
                                          : fav.kind === 'folder'
                                            ? 'folder'
                                            : 'file-text'
                                    }
                                    size={12}
                                    className={
                                      fav.kind === 'base' || fav.kind === 'canvas'
                                        ? 'text-[var(--accent)]'
                                        : 'text-[var(--text-muted)]'
                                    }
                                  />
                                )}
                              </span>
                              <span className="truncate flex-1">{fav.label}</span>
                              {isExpandableFolder && onToggleFavoriteNote && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleFavoriteNote(fav.id);
                                  }}
                                  className="opacity-0 group-hover:opacity-100 hover:bg-[var(--vsc-subtle)] rounded p-0.5 text-[var(--text-muted)] cursor-pointer shrink-0"
                                  title={isEn ? 'Remove from favorites' : 'Favorilerden çıkar'}
                                >
                                  <X size={11} />
                                </button>
                              )}
                              {fav.kind === 'base' && (
                                <span className="text-[8.5px] font-mono-code px-1 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)] shrink-0">
                                  BASE
                                </span>
                              )}
                              {fav.kind === 'canvas' && (
                                <span className="text-[8.5px] font-mono-code px-1 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)] shrink-0">
                                  CANVAS
                                </span>
                              )}
                              {fav.kind === 'file' && fav.fileExt && (
                                <span className="text-[8.5px] font-mono-code px-1 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)] uppercase shrink-0">
                                  {fav.fileExt}
                                </span>
                              )}
                            </div>
                            {isFavFolderExpanded &&
                              fav.treeNode?.children &&
                              fav.treeNode.children.length > 0 &&
                              renderFavFolderChildren(fav.treeNode.children, 1)}
                          </React.Fragment>
                        );
                      });
                    })()}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Section 1: OPEN EDITORS */}
          {showOpenEditors && openTabs.length > 0 && (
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
                <span>{isEn ? 'OPEN EDITORS' : 'AÇIK SEKMELER'}</span>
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
                          title={isEn ? 'Close tab' : 'Sekmeyi kapat'}
                        >
                          <X size={11} />
                        </button>
                        <span className="leading-none shrink-0 flex items-center">
                          {tab.kind === 'home' ? (
                            <KalemLogo size={12} variant="mark" className="text-[var(--accent)]" />
                          ) : tab.kind === 'graph' ? (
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
                        <span className="truncate flex-1">
                          {stripInlineLinksToPlainText(tab.title)}
                        </span>
                        {tab.pinned && (
                          <Pin
                            size={10}
                            className="text-[var(--accent)] shrink-0"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Section 2: VAULT FILE TREE (Flex-1 primary section) */}
          <div
            data-explorer-drop-zone="true"
            className="border-t border-[var(--vsc-border)] flex-1 flex flex-col min-h-0"
          >
            <button
              type="button"
              onClick={() => setSecVault((v) => !v)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setContextMenu({ x: e.clientX, y: e.clientY, node: null });
              }}
              onDragOver={(e) => {
                const isExt = canImportExternalInto(e, '');
                if (!isExt && !canDropDraggedItemInto('')) return;
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = isExt ? 'copy' : 'move';
                setDropTargetFolder('__ROOT__');
                if (isExt) setExternalDragOverTarget('__ROOT__');
              }}
              onDragLeave={() => {
                setDropTargetFolder((curr) => (curr === '__ROOT__' ? null : curr));
                setExternalDragOverTarget((curr) => (curr === '__ROOT__' ? null : curr));
              }}
              onDrop={async (e) => {
                const isExt = canImportExternalInto(e, '');
                if (!isExt && !canDropDraggedItemInto('')) return;
                await handleDropIntoFolder(e, '');
              }}
              className={`w-full h-[22px] px-1.5 flex items-center gap-1 text-[11px] font-bold tracking-wider uppercase cursor-pointer shrink-0 transition-colors ${
                dropTargetFolder === '__ROOT__'
                  ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
              }`}
              title={
                isEn
                  ? 'Drag a Vault item or external file/folder here to move or import to root'
                  : 'Kök klasöre taşımak veya dışarıdan içe aktarmak için öğeyi buraya sürükle'
              }
            >
              <ChevronRight
                size={13}
                className="transition-transform duration-100"
                style={{ transform: secVault ? 'rotate(90deg)' : 'rotate(0deg)' }}
              />
              <span className="truncate">{vaultName}</span>
            </button>
            {secVault && (
              <div
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenu({ x: e.clientX, y: e.clientY, node: null });
                }}
                onDragOver={(e) => {
                  const isExt = canImportExternalInto(e, '');
                  if (!isExt && !canDropDraggedItemInto('')) return;
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = isExt ? 'copy' : 'move';
                  setDropTargetFolder('__ROOT__');
                  if (isExt) setExternalDragOverTarget('__ROOT__');
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                  setDropTargetFolder((curr) => (curr === '__ROOT__' ? null : curr));
                  setExternalDragOverTarget((curr) => (curr === '__ROOT__' ? null : curr));
                }}
                onDrop={async (e) => {
                  const isExt = canImportExternalInto(e, '');
                  if (!isExt && !canDropDraggedItemInto('')) return;
                  await handleDropIntoFolder(e, '');
                }}
                className={`flex-1 overflow-y-auto py-1 transition-colors ${
                  externalDragOverTarget === '__ROOT__'
                    ? 'bg-[var(--accent-soft)]/30 ring-1 ring-inset ring-[var(--accent)]'
                    : ''
                }`}
              >
                {(() => {
                  const visibleTree =
                    vaultKind === 'team'
                      ? tree.filter(
                          (n) =>
                            !(
                              n.type === 'folder' &&
                              n.name.toLowerCase() === PRIVATE_FOLDER_NAME.toLowerCase()
                            )
                        )
                      : tree;
                  const hasMembersBaseNode = visibleTree.some(
                    (n) => n.id === MEMBERS_BASE_ID
                  );
                  const explorerNodes: VaultTreeNode[] =
                    vaultKind === 'team' && !hasMembersBaseNode
                      ? [
                          {
                            id: MEMBERS_BASE_ID,
                            name:
                              membersBase?.name ||
                              (isEn ? 'Members' : 'Üyeler'),
                            path: MEMBERS_BASE_ID,
                            type: 'base',
                            icon: membersBase?.icon || 'ms:group',
                            isDatabase: true,
                          },
                          ...visibleTree,
                        ]
                      : visibleTree;
                  return explorerNodes.map((node) => renderTreeNode(node));
                })()}
              </div>
            )}
          </div>

          {/* Section 2.5: PRIVATE FOLDER (Local-only inside Teamspaces) */}
          {vaultKind === 'team' && (() => {
            const privateFolderNode =
              tree.find(
                (n) =>
                  n.type === 'folder' &&
                  n.name.toLowerCase() === PRIVATE_FOLDER_NAME.toLowerCase()
              ) || null;
            const privateChildren = privateFolderNode?.children || [];
            return (
              <div
                data-explorer-drop-zone="true"
                onDragOver={(e) => {
                  const isExt = canImportExternalInto(e, PRIVATE_FOLDER_NAME);
                  if (!isExt && !canDropDraggedItemInto(PRIVATE_FOLDER_NAME)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = isExt ? 'copy' : 'move';
                  setDropTargetFolder(PRIVATE_FOLDER_NAME);
                  if (isExt) setExternalDragOverTarget(PRIVATE_FOLDER_NAME);
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                  setDropTargetFolder((curr) =>
                    curr === PRIVATE_FOLDER_NAME ? null : curr
                  );
                  setExternalDragOverTarget((curr) =>
                    curr === PRIVATE_FOLDER_NAME ? null : curr
                  );
                }}
                onDrop={async (e) => {
                  const isExt = canImportExternalInto(e, PRIVATE_FOLDER_NAME);
                  if (!isExt && !canDropDraggedItemInto(PRIVATE_FOLDER_NAME)) return;
                  await handleDropIntoFolder(e, PRIVATE_FOLDER_NAME, () => {
                    setSecPrivate(true);
                  });
                }}
                className={`border-t border-[var(--vsc-border)] shrink-0 transition-colors ${
                  externalDragOverTarget === PRIVATE_FOLDER_NAME
                    ? 'bg-[var(--accent-soft)]/30 ring-1 ring-inset ring-[var(--accent)]'
                    : ''
                }`}
              >
                <div
                  className={`w-full h-[24px] px-1.5 flex items-center gap-1 text-[11px] font-bold tracking-wider uppercase transition-colors ${
                    dropTargetFolder === PRIVATE_FOLDER_NAME
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]'
                  }`}
                  title={
                    isEn
                      ? 'Local-only Private folder (never synced with teammates). Drag a note or external file/folder here to keep it private.'
                      : 'Sadece bu cihazda kalan Özel klasör (ekiple senkronize edilmez). Notu veya dışarıdan dosya/klasörü gizli olarak buraya sürükle.'
                  }
                >
                  <button
                    type="button"
                    onClick={() => setSecPrivate((v) => !v)}
                    className="flex items-center gap-1 flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <ChevronRight
                      size={13}
                      className="transition-transform duration-100 shrink-0"
                      style={{
                        transform: secPrivate ? 'rotate(90deg)' : 'rotate(0deg)',
                      }}
                    />
                    <Lock size={11} className="text-[var(--text-muted)] shrink-0" />
                    <span className="truncate">
                      {isEn ? 'PRIVATE' : 'ÖZEL'}
                    </span>
                    <span className="text-[9.5px] font-normal normal-case tracking-normal text-[var(--text-muted)] ml-1">
                      {isEn ? 'Local' : 'Yerel'}
                    </span>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSecPrivate(true);
                        onCreateNote(PRIVATE_FOLDER_NAME);
                      }}
                      title={isEn ? 'New private page' : 'Yeni özel sayfa'}
                      className="p-0.5 rounded hover:bg-[var(--vsc-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                </div>

                {secPrivate && (
                  <div className="max-h-44 overflow-y-auto py-1">
                    {privateChildren.length === 0 ? (
                      <div className="px-3 py-1">
                        <button
                          type="button"
                          onClick={() => onCreateNote(PRIVATE_FOLDER_NAME)}
                          className="w-full px-2 py-1 rounded border border-dashed border-[var(--vsc-border-strong)] hover:border-[var(--accent)] text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1.5 transition cursor-pointer"
                        >
                          <FilePlus size={11} />
                          <span>
                            {isEn ? 'New private page' : 'Yeni özel sayfa'}
                          </span>
                        </button>
                      </div>
                    ) : (
                      privateChildren.map((child) => renderTreeNode(child, 0))
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Section 3: TEAM MEMBERS (Only inside Team Vaults) */}
          {vaultKind === 'team' && (() => {
            const activeTeamMembers = members.filter((m) => m.status !== 'archived');
            const peerByUserId = new Map<string, TeamspacePeer>();
            for (const p of onlinePeers) {
              if (p.userId) peerByUserId.set(p.userId, p);
            }
            const enrichedMembers = activeTeamMembers
              .map((m) => {
                const isMe = Boolean(
                  (currentUserId && m.userId && currentUserId === m.userId) ||
                    (currentUserHandle &&
                      currentUserHandle.toLowerCase() === m.handle.toLowerCase())
                );
                const peer = m.userId ? peerByUserId.get(m.userId) : undefined;
                const isOnline = Boolean(peer) || isMe;
                return { member: m, isMe, peer, isOnline };
              })
              .sort((a, b) => {
                if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
                return a.member.name.localeCompare(b.member.name);
              });
            const onlineCount = enrichedMembers.filter((e) => e.isOnline).length;

            return (
              <div className="border-t border-[var(--vsc-border)] shrink-0">
                <div className="w-full h-[24px] px-1.5 flex items-center gap-1 text-[11px] font-bold tracking-wider uppercase text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)]">
                  <button
                    type="button"
                    onClick={() => setSecMembers((v) => !v)}
                    className="flex items-center gap-1 flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <ChevronRight
                      size={13}
                      className="transition-transform duration-100 shrink-0"
                      style={{
                        transform: secMembers ? 'rotate(90deg)' : 'rotate(0deg)',
                      }}
                    />
                    <Users size={11.5} className="text-[var(--accent)] shrink-0" />
                    <span className="truncate">
                      {isEn ? 'MEMBERS' : 'ÜYELER'}
                    </span>
                    <span className="text-[10px] font-mono-code text-[var(--text-muted)] ml-1">
                      {onlineCount}/{activeTeamMembers.length}
                    </span>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {canManageMembers && onOpenMembers && (
                      <button
                        type="button"
                        onClick={() => onOpenMembers('__invite__')}
                        title={isEn ? 'Invite member' : 'Üye davet et'}
                        className="p-0.5 rounded hover:bg-[var(--vsc-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Plus size={12} />
                      </button>
                    )}
                    {onOpenMembers && (
                      <button
                        type="button"
                        onClick={() => onOpenMembers()}
                        title={isEn ? 'Manage all members' : 'Üyeleri yönet'}
                        className="p-0.5 rounded hover:bg-[var(--vsc-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Settings size={11} />
                      </button>
                    )}
                  </div>
                </div>

                {secMembers && (
                  <div className="max-h-52 overflow-y-auto px-2 py-1.5 space-y-1">
                    {enrichedMembers.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => onOpenMembers?.('__invite__')}
                        className="w-full px-2 py-1.5 rounded border border-dashed border-[var(--vsc-border-strong)] hover:border-[var(--accent)] text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <UserPlus size={11} />
                        <span>{isEn ? 'Invite member' : 'Üye davet et'}</span>
                      </button>
                    ) : (
                      enrichedMembers.map(({ member: m, isMe, peer, isOnline }) => {
                        const perm = getPermissionMeta(m.permission);
                        const targetDocId = peer?.activeNoteId?.trim() || '';
                        const canJumpToActive = isOnline && Boolean(targetDocId);
                        const activeDocLabel = targetDocId
                          ? notes.find((n) => n.id === targetDocId)?.title ||
                            targetDocId.split('/').pop()?.replace(/\.(md|canvas)$/i, '') ||
                            targetDocId
                          : '';

                        const handleMemberClick = () => {
                          if (!isOnline || !targetDocId) return;
                          if (targetDocId.toLowerCase().endsWith('.canvas')) {
                            onSelectCanvas?.(targetDocId);
                          } else {
                            onSelectNote(targetDocId);
                          }
                        };

                        return (
                          <div
                            key={m.id}
                            role={canJumpToActive ? 'button' : undefined}
                            tabIndex={canJumpToActive ? 0 : undefined}
                            onClick={canJumpToActive ? handleMemberClick : undefined}
                            onKeyDown={
                              canJumpToActive
                                ? (e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      handleMemberClick();
                                    }
                                  }
                                : undefined
                            }
                            title={
                              isOnline
                                ? activeDocLabel
                                  ? isEn
                                    ? `Online · ${activeDocLabel} — Click to go`
                                    : `Çevrimiçi · ${activeDocLabel} — Gitmek için tıkla`
                                  : isEn
                                    ? 'Online'
                                    : 'Çevrimiçi'
                                : isEn
                                  ? 'Offline'
                                  : 'Çevrimdışı'
                            }
                            className={`w-full text-left px-1.5 py-1 rounded flex items-center gap-2 transition select-none ${
                              isOnline
                                ? canJumpToActive
                                  ? 'hover:bg-[var(--vsc-hover)] cursor-pointer'
                                  : 'cursor-default'
                                : 'opacity-45 grayscale cursor-default'
                            }`}
                          >
                            <span className="relative inline-flex shrink-0">
                              <MemberAvatar
                                member={m}
                                resolveAssetUrl={resolveAssetUrl}
                                size="sm"
                                ring={isMe}
                              />
                              <span
                                className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-[1.5px] ring-[var(--vsc-sidebar-bg)] ${
                                  isOnline
                                    ? 'bg-[var(--sage)]'
                                    : 'bg-[var(--text-muted)]/60'
                                }`}
                              />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`text-[12px] truncate ${
                                    isOnline
                                      ? 'text-[var(--text-primary)]'
                                      : 'text-[var(--text-muted)]'
                                  }`}
                                >
                                  {m.name}
                                </span>
                                {isMe && (
                                  <span className="px-1 rounded text-[9px] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold shrink-0">
                                    {isEn ? 'You' : 'Ben'}
                                  </span>
                                )}
                              </div>
                            </div>
                            <span
                              className="px-1.5 py-0.2 rounded text-[9.5px] font-medium shrink-0"
                              style={{
                                backgroundColor: perm.badgeBg,
                                color: perm.badgeFg,
                              }}
                            >
                              {isEn ? perm.labelEn : perm.labelTr}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })()}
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
              placeholder={
                isEn
                  ? 'Search notes, bases & canvases...'
                  : 'Notlar, Base ve Canvaslarda ara...'
              }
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
              ? isEn
                ? `${searchResults.length} ${searchResults.length === 1 ? 'result' : 'results'} found`
                : `${searchResults.length} sonuç bulundu`
              : isEn
                ? 'Start typing to search'
                : 'Aramak için yazmaya başla'}
          </div>

          <div className="flex-1 overflow-y-auto space-y-1">
            {searchResults.map((item) => (
              <button
                key={`${item.kind}:${item.id}`}
                type="button"
                onClick={(e) => {
                  if (item.kind === 'base') {
                    onSelectDatabase(item.id);
                  } else if (item.kind === 'canvas') {
                    onSelectCanvas?.(item.id);
                  } else {
                    onSelectNote(item.id, e);
                  }
                }}
                className="w-full text-left p-2 rounded hover:bg-[var(--vsc-hover)] transition cursor-pointer border border-transparent hover:border-[var(--vsc-border)]"
              >
                <div className="flex items-center justify-between gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <AppIcon
                      icon={
                        item.kind === 'base'
                          ? item.icon || 'database'
                          : item.kind === 'canvas'
                            ? 'layers'
                            : item.icon
                      }
                      fallback={
                        item.kind === 'base'
                          ? 'database'
                          : item.kind === 'canvas'
                            ? 'layers'
                            : getNoteFallbackIcon(item.note)
                      }
                      size={13}
                      className="text-[var(--text-muted)] shrink-0"
                    />
                    <span className="truncate">{item.title}</span>
                  </div>
                  {item.kind !== 'note' && (
                    <span className="text-[9.5px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--vsc-subtle)] text-[var(--text-muted)] shrink-0">
                      {item.kind === 'base' ? 'Base' : 'Canvas'}
                    </span>
                  )}
                </div>
                <div className="text-[10.5px] font-mono-code text-[var(--text-muted)] truncate mt-0.5">
                  {item.path}
                </div>
                {item.excerpt && (
                  <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2 mt-1 leading-snug">
                    {item.excerpt}
                  </p>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ================= @INBOX & TEAM PANEL ================= */}
      {activePanel === 'inbox' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Active Local Identity Selector & Team Settings Shortcut */}
          <div className="px-3 pb-2.5 border-b border-[var(--vsc-border)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-[10.5px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                {isEn ? 'Local Identity (Who am I?)' : 'Yerel Profil (Ben Kimim?)'}
              </label>
              <div className="flex items-center gap-1">
                {canManageMembers && onOpenMembers && (
                  <button
                    type="button"
                    onClick={() => onOpenMembers('__invite__')}
                    title={isEn ? 'Invite member' : 'Üye davet et'}
                    className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
                  >
                    <UserPlus size={12} />
                  </button>
                )}
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={() => onOpenSettings('team')}
                    title={isEn ? 'Team & Identity Settings' : 'Ekip & Kimlik Ayarları'}
                    className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
                  >
                    <Settings size={12} />
                  </button>
                )}
              </div>
            </div>

            {members.length > 0 ? (
              <AppSelect
                value={currentUserHandle}
                onChange={onSelectCurrentUser}
                placeholder={isEn ? 'Select profile…' : 'Profil seç…'}
                searchPlaceholder={isEn ? 'Search member...' : 'Üye ara...'}
                emptyText={isEn ? 'No members found' : 'Üye bulunamadı'}
                className="w-full"
                options={[
                  {
                    value: '',
                    label: isEn ? 'Not selected' : 'Seçilmedi',
                  },
                  ...members
                    .filter((m) => m.status !== 'archived')
                    .map((m) => ({
                      value: m.handle,
                      label: m.name,
                      description: `@${m.handle}`,
                    })),
                ]}
              />
            ) : (
              <div className="rounded-md border border-dashed border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)]/50 p-2.5 space-y-2">
                <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                  {isEn
                    ? 'No team members yet. Add yourself to use @mentions, Inbox, and auto author tracking.'
                    : 'Henüz kayıtlı üye yok. @mention, Gelen Kutusu ve otomatik yazarlık için kendini ekle.'}
                </p>
                {canManageMembers && onOpenMembers && (
                  <button
                    type="button"
                    onClick={() => onOpenMembers('__invite__')}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[11px] font-medium cursor-pointer transition"
                  >
                    <UserPlus size={11} />
                    <span>{isEn ? 'Invite Member' : 'Üye Davet Et'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[var(--vsc-border)]">
            {/* Section A: Mentions */}
            <div className="p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <AtSign size={12} className="text-[var(--accent)]" />
                  {isEn ? `Mentions (${myMentions.length})` : `Mention'lar (${myMentions.length})`}
                </span>
                {myMentions.some((m) => !readMentionIds.has(m.id)) && (
                  <button
                    type="button"
                    onClick={onMarkAllMentionsRead}
                    className="inline-flex items-center gap-1 text-[10.5px] text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    <CheckCheck size={11} />
                    {isEn ? 'Mark all read' : 'Tümünü oku'}
                  </button>
                )}
              </div>

              {myMentions.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] italic">
                  {isEn
                    ? `No mentions for @${currentUserHandle || 'profile'} yet.`
                    : `Henüz @${currentUserHandle || 'profil'} için mention yok.`}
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
                  {isEn
                    ? `Assigned to Me (${myAssignedTasks.length})`
                    : `Bana Atananlar (${myAssignedTasks.length})`}
                </span>
              </div>

              {myAssignedTasks.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] italic">
                  {isEn ? 'No open tasks assigned to you.' : 'Sana atanmış açık görev yok.'}
                </div>
              ) : (
                <div className="space-y-1">
                  {myAssignedTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={(e) => onSelectNote(t.id, e)}
                      className="w-full text-left px-2 py-1.5 rounded hover:bg-[var(--vsc-hover)] transition cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                        <AppIcon
                          icon={t.icon}
                          fallback={getNoteFallbackIcon(t)}
                          size={12}
                          className="text-[var(--text-muted)]"
                        />
                        <span className="truncate flex-1">
                          {stripInlineLinksToPlainText(t.title)}
                        </span>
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

            {/* Section C: Team Directory */}
            <div className="p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Users size={12} className="text-[var(--accent)]" />
                  {isEn ? `Team (${members.length})` : `Ekip (${members.length})`}
                </span>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={() => onOpenSettings('team')}
                    className="text-[10.5px] text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    {isEn ? 'Manage' : 'Yönet'}
                  </button>
                )}
              </div>

              {members.filter((m) => m.status !== 'archived').length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] italic">
                  {isEn ? 'No members listed.' : 'Listelenecek üye yok.'}
                </div>
              ) : (
                <div className="space-y-1">
                  {members
                    .filter((m) => m.status !== 'archived')
                    .map((m) => {
                      const isMe =
                        currentUserHandle.toLowerCase() === m.handle.toLowerCase();
                      const perm = getPermissionMeta(m.permission);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            onOpenMembers
                              ? onOpenMembers(m.id)
                              : m.noteId
                                ? onSelectNote(m.noteId)
                                : undefined
                          }
                          className="w-full text-left px-2 py-1.5 rounded hover:bg-[var(--vsc-hover)] transition cursor-pointer flex items-center gap-2"
                        >
                          <MemberAvatar
                            member={m}
                            resolveAssetUrl={resolveAssetUrl}
                            size="sm"
                            ring={isMe}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                                {m.name}
                              </span>
                              {isMe && (
                                <span className="px-1 rounded text-[9px] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold shrink-0">
                                  {isEn ? 'You' : 'Ben'}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)] truncate">
                              @{m.handle}
                              {m.role ? ` · ${m.role}` : ''}
                            </div>
                          </div>
                          <span
                            className="px-1.5 py-0.2 rounded text-[9.5px] font-medium shrink-0"
                            style={{
                              backgroundColor: perm.badgeBg,
                              color: perm.badgeFg,
                            }}
                          >
                            {isEn ? perm.labelEn : perm.labelTr}
                          </span>
                        </button>
                      );
                    })}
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
              {isEn
                ? 'No tags yet. Use #tag in your notes.'
                : 'Henüz etiket yok. Notlarda #etiket kullan.'}
            </div>
          ) : (
            allTags.map((item) => {
              const isOpen = expandedTag === item.tag;
              const targetTagLower = item.tag.toLowerCase();
              const taggedNotes = isOpen
                ? notes.filter((n) => n.tags.some((t) => t.toLowerCase() === targetTagLower))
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
                    <span className="truncate flex-1 text-left">
                      {stripInlineLinksToPlainText(item.tag)}
                    </span>
                    <span className="text-[10px] font-mono-code px-1.5 py-0.5 rounded-[3px] bg-[var(--vsc-subtle)] text-[var(--text-muted)]">
                      {item.count}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="pl-6 py-0.5 space-y-0.5">
                      {taggedNotes.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={(e) => onSelectNote(n.id, e)}
                          className="w-full h-[23px] px-2 flex items-center gap-1.5 text-[12.5px] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] rounded cursor-pointer text-left"
                        >
                          <AppIcon
                            icon={n.icon}
                            fallback="file-text"
                            size={12}
                            className="text-[var(--text-muted)]"
                          />
                          <span className="truncate">
                            {stripInlineLinksToPlainText(n.title)}
                          </span>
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
          {canEditContent && (
            <button
              type="button"
              onClick={() => onCreateDatabase()}
              className="w-full mb-3 py-1.5 px-3 rounded bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Plus size={13} />
              {isEn ? 'New Base' : 'Yeni Base'}
            </button>
          )}

          <div className="flex-1 overflow-y-auto space-y-1.5">
            {vaultKind === 'team' && onOpenMembers && (
              <button
                type="button"
                onClick={() => onOpenMembers()}
                className={`w-full text-left p-2.5 rounded border transition cursor-pointer ${
                  activeTabId === 'members:main'
                    ? 'bg-[var(--vsc-active)] border-[var(--accent-border)]'
                    : 'bg-[var(--vsc-editor-bg)]/50 border-[var(--vsc-border)] hover:border-[var(--vsc-border-strong)]'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <Users size={14} className="text-[var(--accent)] shrink-0" />
                  <span className="truncate flex-1">
                    {isEn ? 'Members' : 'Üyeler'}
                  </span>
                  <span className="text-[9.5px] font-mono-code px-1 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-semibold">
                    TEAM
                  </span>
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-1">
                  {members.filter((m) => m.status !== 'archived').length}{' '}
                  {isEn ? 'members · Vault Base' : 'üye · Vault Base'}
                </div>
              </button>
            )}
            {databases.map((db) => {
              const count = notes.filter((n) => noteMatchesBase(n, db)).length;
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
                    {onToggleFavoriteNote && (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavoriteNote(db.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            onToggleFavoriteNote(db.id);
                          }
                        }}
                        title={
                          favoriteNoteIds.includes(db.id)
                            ? isEn
                              ? 'Remove from Favorites'
                              : 'Favorilerden Çıkar'
                            : isEn
                              ? 'Add to Favorites'
                              : 'Favorilere Ekle'
                        }
                        className={`p-0.5 rounded hover:bg-[var(--vsc-subtle)] transition cursor-pointer ${
                          favoriteNoteIds.includes(db.id)
                            ? 'text-[var(--accent)]'
                            : 'text-[var(--text-muted)] opacity-60 hover:opacity-100'
                        }`}
                      >
                        <Star
                          size={12}
                          fill={favoriteNoteIds.includes(db.id) ? 'currentColor' : 'none'}
                        />
                      </span>
                    )}
                    {db.filePath ? (
                      <span className="text-[9.5px] font-mono-code px-1 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-medium">
                        .base
                      </span>
                    ) : (
                      <TableProperties size={13} className="text-[var(--text-muted)]" />
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-1">
                    {isEn
                      ? `${count} ${count === 1 ? 'note' : 'notes'} · ${db.views?.length || 1} ${(db.views?.length || 1) === 1 ? 'view' : 'views'}`
                      : `${count} not · ${db.views?.length || 1} görünüm`}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= BUTTONS PANEL ================= */}
      {activePanel === 'buttons' && (
        <ButtonsPanel
          buttons={actionButtons}
          locale={locale}
          canEditContent={canEditContent}
          runningButtonId={runningButtonId}
          onRunButton={(btn) => onRunActionButton?.(btn)}
          onCreateButton={(preset) => onCreateActionButton?.(preset)}
          onEditButton={(btn) => onEditActionButton?.(btn)}
          onDuplicateButton={(btn) => onDuplicateActionButton?.(btn)}
          onDeleteButton={(id) => onDeleteActionButton?.(id)}
        />
      )}

      {/* ================= VAULT-STYLE BOTTOM VAULT SWITCHER FOOTER ================= */}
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

        {/* Upward Vault-style Vault Switcher Popover */}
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
        title={isEn ? 'Resize sidebar' : 'Genişliği ayarla'}
      />

      {/* Right-Click Context Menu Portal (Root / Folder / Base / Note / Canvas) */}
      {contextMenu &&
        createPortal(
          <div
            ref={contextMenuRef}
            style={{
              top: Math.min(contextMenu.y, Math.max(12, window.innerHeight - 290)),
              left: Math.min(contextMenu.x, Math.max(12, window.innerWidth - 220)),
              boxShadow: 'var(--shadow-lg)',
            }}
            className="fixed z-[120] w-52 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-xs select-none"
          >
            {contextMenu.node === null ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    onCreateFolder('');
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                >
                  <FolderPlus size={13} className="text-[var(--text-secondary)]" />
                  <span>{isEn ? 'New Folder' : 'Yeni Klasör'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    onCreateNote('');
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                >
                  <FilePlus size={13} className="text-[var(--text-secondary)]" />
                  <span>{t('sidebar.newNote')} (.md)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    onCreateDatabase('');
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                >
                  <Database size={13} className="text-[var(--text-secondary)]" />
                  <span>{isEn ? 'New Base (.base)' : 'Yeni Base (.base)'}</span>
                </button>
                {onCreateCanvas && (
                  <button
                    type="button"
                    onClick={() => {
                      setContextMenu(null);
                      onCreateCanvas('');
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                  >
                    <LayoutDashboard size={13} className="text-[var(--text-secondary)]" />
                    <span>{isEn ? 'New Canvas (.canvas)' : 'Yeni Canvas (.canvas)'}</span>
                  </button>
                )}
                <div className="my-1 border-t border-[var(--vsc-border)]" />
                <button
                  type="button"
                  onClick={async () => {
                    setContextMenu(null);
                    await onRevealInFileManager('');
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
              </>
            ) : !contextMenu.fromFavorites &&
              contextMenu.node &&
              selectedNodeIds.size > 1 &&
              selectedNodeIds.has(contextMenu.node.id) ? (
              <>
                <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)] border-b border-[var(--vsc-border)] mb-1">
                  {isEn
                    ? `${selectedNodeIds.size} items selected`
                    : `${selectedNodeIds.size} öğe seçili`}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    setSelectedNodeIds(new Set());
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                >
                  <X size={13} className="text-[var(--text-secondary)]" />
                  <span>{isEn ? 'Clear Selection' : 'Seçimi Temizle'}</span>
                </button>
                <div className="my-1 border-t border-[var(--vsc-border)]" />
                <button
                  type="button"
                  onClick={async () => {
                    const targets = Array.from(selectedNodeIds)
                      .map((id) => treeNodeById.get(id))
                      .filter(
                        (n): n is VaultTreeNode =>
                          Boolean(n) &&
                          n!.id !== MEMBERS_BASE_ID &&
                          n!.path !== PRIVATE_FOLDER_NAME
                      );
                    setContextMenu(null);
                    setSelectedNodeIds(new Set());
                    for (const target of targets) {
                      if (target.type === 'note') {
                        await onDeleteNote(target.id);
                      } else if (target.type === 'canvas') {
                        await onDeleteCanvas?.(target.id);
                      } else if (target.type === 'base') {
                        await onDeleteDatabase?.(target.id);
                      } else if (target.type === 'file') {
                        await onDeleteFile?.(target.path);
                      } else if (target.type === 'folder') {
                        await onDeleteFolder(target.path);
                      }
                    }
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-[var(--crimson-soft)] text-[var(--crimson)] hover:bg-[var(--crimson)]/20 cursor-pointer outline-none transition"
                >
                  <Trash2 size={13} />
                  <span>
                    {isEn
                      ? `Delete Selected (${selectedNodeIds.size})`
                      : `Seçilileri Sil (${selectedNodeIds.size})`}
                  </span>
                </button>
              </>
            ) : (
              (() => {
                const ctxNode = contextMenu.node;
                const isSystemMembersBase = ctxNode.id === MEMBERS_BASE_ID;
                const matchedBase =
                  ctxNode.type === 'base'
                    ? isSystemMembersBase
                      ? membersBase
                      : databases.find((b) => b.id === ctxNode.id)
                    : undefined;
                const baseFolderTarget =
                  ctxNode.type === 'base' && !isSystemMembersBase
                    ? matchedBase?.sourceFolder ||
                      ctxNode.path.replace(/\.base$/i, '')
                    : '';

                return (
                  <>
                    {ctxNode.type === 'folder' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const targetPath = ctxNode.path;
                            setExpandedFolders((prev) => ({
                              ...prev,
                              [ctxNode.id]: true,
                              [targetPath]: true,
                            }));
                            setContextMenu(null);
                            onCreateFolder(targetPath);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                        >
                          <FolderPlus size={13} className="text-[var(--text-secondary)]" />
                          <span>{isEn ? 'New Folder' : 'Yeni Klasör'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const targetPath = ctxNode.path;
                            setExpandedFolders((prev) => ({
                              ...prev,
                              [ctxNode.id]: true,
                              [targetPath]: true,
                            }));
                            setContextMenu(null);
                            onCreateNote(targetPath);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                        >
                          <FilePlus size={13} className="text-[var(--text-secondary)]" />
                          <span>{t('sidebar.newNote')} (.md)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const targetPath = ctxNode.path;
                            setExpandedFolders((prev) => ({
                              ...prev,
                              [ctxNode.id]: true,
                              [targetPath]: true,
                            }));
                            setContextMenu(null);
                            onCreateDatabase(targetPath);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                        >
                          <Database size={13} className="text-[var(--text-secondary)]" />
                          <span>{isEn ? 'New Base (.base)' : 'Yeni Base (.base)'}</span>
                        </button>
                        {onCreateCanvas && (
                          <button
                            type="button"
                            onClick={() => {
                              const targetPath = ctxNode.path;
                              setExpandedFolders((prev) => ({
                                ...prev,
                                [ctxNode.id]: true,
                                [targetPath]: true,
                              }));
                              setContextMenu(null);
                              onCreateCanvas(targetPath);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                          >
                            <LayoutDashboard
                              size={13}
                              className="text-[var(--text-secondary)]"
                            />
                            <span>{isEn ? 'New Canvas (.canvas)' : 'Yeni Canvas (.canvas)'}</span>
                          </button>
                        )}
                        <div className="my-1 border-t border-[var(--vsc-border)]" />
                      </>
                    )}

                    {ctxNode.type === 'base' && baseFolderTarget && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setExpandedFolders((prev) => ({
                              ...prev,
                              [baseFolderTarget]: true,
                            }));
                            setContextMenu(null);
                            onCreateNote(baseFolderTarget);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                        >
                          <FilePlus size={13} className="text-[var(--text-secondary)]" />
                          <span>
                            {isEn ? 'New Page in Base' : "Base'e Yeni Sayfa"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setExpandedFolders((prev) => ({
                              ...prev,
                              [baseFolderTarget]: true,
                            }));
                            setContextMenu(null);
                            onCreateFolder(baseFolderTarget);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                        >
                          <FolderPlus size={13} className="text-[var(--text-secondary)]" />
                          <span>
                            {isEn ? 'New Folder in Base' : "Base'e Yeni Klasör"}
                          </span>
                        </button>
                        <div className="my-1 border-t border-[var(--vsc-border)]" />
                      </>
                    )}

                    {(ctxNode.type === 'folder' ||
                      ctxNode.type === 'note' ||
                      ctxNode.type === 'canvas' ||
                      ctxNode.type === 'base') && (
                      <>
                        {!isSystemMembersBase && (
                          <button
                            type="button"
                            onClick={() => startInlineRename(ctxNode)}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                          >
                            <Pencil size={13} className="text-[var(--text-secondary)]" />
                            <span>{t('common.rename')}</span>
                          </button>
                        )}
                        {onToggleFavoriteNote &&
                          (() => {
                            const isFav = favoriteNoteIds.includes(ctxNode.id);
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  const targetId = ctxNode.id;
                                  setContextMenu(null);
                                  onToggleFavoriteNote(targetId);
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                              >
                                <Star
                                  size={13}
                                  fill={isFav ? 'currentColor' : 'none'}
                                  className={
                                    isFav
                                      ? 'text-[var(--accent)]'
                                      : 'text-[var(--text-secondary)]'
                                  }
                                />
                                <span>
                                  {isFav
                                    ? isEn
                                      ? 'Remove from Favorites'
                                      : 'Favorilerden Çıkar'
                                    : isEn
                                      ? 'Add to Favorites'
                                      : 'Favorilere Ekle'}
                                </span>
                              </button>
                            );
                          })()}
                        {ctxNode.type === 'note' && (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                const targetId = ctxNode.id;
                                setContextMenu(null);
                                await onDuplicateNote(targetId);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                            >
                              <Copy size={13} className="text-[var(--text-secondary)]" />
                              <span>{t('common.duplicate')}</span>
                            </button>
                          </>
                        )}
                      </>
                    )}

                    {contextMenu.fromFavorites && (
                      <button
                        type="button"
                        onClick={() => {
                          const targetId = ctxNode.id || ctxNode.path;
                          setContextMenu(null);
                          revealInVaultBrowser(targetId);
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                      >
                        <FolderOpen size={13} className="text-[var(--text-secondary)]" />
                        <span>
                          {isEn ? 'Show in Vault Browser' : "Vault Browser'da Göster"}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={async () => {
                        const targetPath = ctxNode.path;
                        setContextMenu(null);
                        await onRevealInFileManager(targetPath);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] cursor-pointer outline-none"
                    >
                      <ExternalLink size={13} className="text-[var(--text-secondary)]" />
                      <span>
                        {ctxNode.type === 'file' && ctxNode.fileKind === 'external'
                          ? platform === 'darwin'
                            ? isEn
                              ? 'Open in Finder'
                              : "Finder'da Aç"
                            : platform === 'win32'
                              ? isEn
                                ? 'Open in Explorer'
                                : "Explorer'da Aç"
                              : isEn
                                ? 'Open in File Manager'
                                : 'Dosya Yöneticisinde Aç'
                          : platform === 'darwin'
                            ? t('sidebar.revealMac')
                            : platform === 'win32'
                              ? t('sidebar.revealWin')
                              : t('sidebar.revealLinux')}
                      </span>
                    </button>

                    {!isSystemMembersBase && (
                      <>
                        <div className="my-1 border-t border-[var(--vsc-border)]" />

                        <button
                          type="button"
                          onClick={async () => {
                            setContextMenu(null);
                            if (ctxNode.type === 'note') {
                              await onDeleteNote(ctxNode.id);
                            } else if (ctxNode.type === 'canvas') {
                              await onDeleteCanvas?.(ctxNode.id);
                            } else if (ctxNode.type === 'base') {
                              await onDeleteDatabase?.(ctxNode.id);
                            } else if (ctxNode.type === 'file') {
                              await onDeleteFile?.(ctxNode.path);
                            } else {
                              await onDeleteFolder(ctxNode.path);
                            }
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-[var(--crimson-soft)] text-[var(--crimson)] hover:bg-[var(--crimson)]/20 cursor-pointer outline-none transition"
                        >
                          <Trash2 size={13} />
                          <span>{t('common.delete')}</span>
                        </button>
                      </>
                    )}
                  </>
                );
              })()
            )}
          </div>,
          document.body
        )}
    </aside>
  );
};

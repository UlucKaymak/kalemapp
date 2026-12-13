import React, { useState } from 'react';
import type {
  DatabaseConfig,
  NoteSummary,
  TagCount,
  ThemeMode,
  VaultTreeNode,
} from '@shared/types';
import {
  ChevronRight,
  Database,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Hash,
  Moon,
  Network,
  Search,
  Sun,
  TableProperties,
  X,
  FolderSync,
} from 'lucide-react';

interface SidebarProps {
  vaultName: string;
  vaultPath: string;
  tree: VaultTreeNode[];
  notes: NoteSummary[];
  databases: DatabaseConfig[];
  allTags: TagCount[];
  activeView: 'note' | 'database' | 'graph';
  activeNoteId: string | null;
  activeDatabaseId: string | null;
  activeTagFilter: string | null;
  theme: ThemeMode;
  onSelectNote: (noteId: string) => void;
  onSelectDatabase: (dbId: string) => void;
  onOpenGraph: () => void;
  onOpenSearch: () => void;
  onCreateNote: (folder?: string) => void;
  onCreateFolder: (parentFolder?: string) => void;
  onCreateDatabase: () => void;
  onSelectTagFilter: (tag: string | null) => void;
  onToggleTheme: () => void;
  onSwitchVault: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  vaultName,
  vaultPath,
  tree,
  notes,
  databases,
  allTags,
  activeView,
  activeNoteId,
  activeDatabaseId,
  activeTagFilter,
  theme,
  onSelectNote,
  onSelectDatabase,
  onOpenGraph,
  onOpenSearch,
  onCreateNote,
  onCreateFolder,
  onCreateDatabase,
  onSelectTagFilter,
  onToggleTheme,
  onSwitchVault,
}) => {
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    Projeler: true,
    Günlükler: true,
  });

  const toggleFolder = (folderId: string) => {
    setExpandedFolders((prev) => ({ ...prev, [folderId]: !prev[folderId] }));
  };

  const filteredNotesByTag = activeTagFilter
    ? notes.filter((n) => n.tags.includes(activeTagFilter))
    : null;

  const renderTreeNode = (node: VaultTreeNode, depth = 0) => {
    if (node.type === 'folder') {
      const isOpen = expandedFolders[node.id] ?? false;
      const isActiveDb = activeView === 'database' && activeDatabaseId === node.id;

      return (
        <div key={node.id}>
          <div
            className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[13px] cursor-pointer transition select-none ${
              isActiveDb
                ? 'bg-[var(--bg-active)] text-[var(--accent)] font-medium'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            onClick={() => {
              if (node.isDatabase) {
                onSelectDatabase(node.id);
              } else {
                toggleFolder(node.id);
              }
            }}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleFolder(node.id);
              }}
              className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer text-[var(--text-muted)]"
            >
              <ChevronRight
                size={13}
                className="transition-transform duration-150"
                style={{ transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)' }}
              />
            </button>

            {node.isDatabase ? (
              <span className="text-sm leading-none shrink-0">{node.icon || '🗂️'}</span>
            ) : isOpen ? (
              <FolderOpen size={14} className="shrink-0 text-[var(--accent)]" />
            ) : (
              <Folder size={14} className="shrink-0 text-[var(--text-muted)]" />
            )}

            <span className="truncate flex-1">{node.name}</span>

            {node.isDatabase && (
              <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-semibold">
                DB
              </span>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setExpandedFolders((prev) => ({ ...prev, [node.id]: true }));
                onCreateNote(node.path);
              }}
              className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
              title="Bu klasöre yeni not ekle"
            >
              <FilePlus size={12} />
            </button>
          </div>

          {isOpen && node.children && node.children.length > 0 && (
            <div className="mt-0.5">
              {node.children.map((child) => renderTreeNode(child, depth + 1))}
            </div>
          )}
        </div>
      );
    }

    const isActive = activeView === 'note' && activeNoteId === node.id;
    return (
      <button
        key={node.id}
        type="button"
        onClick={() => onSelectNote(node.id)}
        className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[13px] text-left transition cursor-pointer ${
          isActive
            ? 'bg-[var(--bg-active)] text-[var(--accent)] font-medium'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
        style={{ paddingLeft: `${24 + depth * 14}px` }}
      >
        <span className="shrink-0 text-sm leading-none flex items-center justify-center w-4">
          {node.icon ? node.icon : <FileText size={13} className="opacity-70" />}
        </span>
        <span className="truncate flex-1">{node.name}</span>
      </button>
    );
  };

  return (
    <aside className="w-[264px] shrink-0 h-full flex flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] select-none">
      {/* macOS traffic light drag padding + Vault Header */}
      <div className="titlebar-drag pt-9 pb-2.5 px-3.5 border-b border-[var(--border-subtle)]">
        <div className="titlebar-no-drag flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onSwitchVault}
            title={`Vault değiştir (${vaultPath})`}
            className="flex items-center gap-2 min-w-0 px-1.5 py-1 rounded-lg hover:bg-[var(--bg-hover)] transition cursor-pointer text-left flex-1"
          >
            <div className="w-6 h-6 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center text-xs font-bold shadow-xs shrink-0">
              T
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                {vaultName}
              </div>
              <div className="text-[10px] text-[var(--text-muted)] truncate">
                Terracota Vault
              </div>
            </div>
            <FolderSync size={13} className="text-[var(--text-muted)] shrink-0" />
          </button>
        </div>

        {/* Cmd+K Search Trigger */}
        <button
          type="button"
          onClick={onOpenSearch}
          className="titlebar-no-drag mt-2.5 w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/80 hover:border-[var(--accent-border)] text-xs text-[var(--text-muted)] transition cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Search size={13} />
            Hızlı Ara...
          </span>
          <kbd className="text-[10px] font-mono-code px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Primary Workspace Views */}
      <div className="px-2.5 pt-2.5 pb-1.5 space-y-0.5">
        <button
          type="button"
          onClick={onOpenGraph}
          className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] transition cursor-pointer ${
            activeView === 'graph'
              ? 'bg-[var(--bg-active)] text-[var(--accent)] font-medium'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Network size={15} />
          <span>Graph View</span>
          <span className="ml-auto text-[10px] font-mono-code text-[var(--text-muted)]">
            ⌘G
          </span>
        </button>

        {databases.length > 0 && (
          <div className="pt-2">
            <div className="px-2.5 pb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <span className="flex items-center gap-1">
                <Database size={10} />
                Veritabanları
              </span>
              <button
                type="button"
                onClick={onCreateDatabase}
                className="hover:text-[var(--accent)] cursor-pointer transition"
                title="Yeni Veritabanı"
              >
                +
              </button>
            </div>
            {databases.map((db) => {
              const isActive = activeView === 'database' && activeDatabaseId === db.id;
              return (
                <button
                  key={db.id}
                  type="button"
                  onClick={() => onSelectDatabase(db.id)}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[13px] transition cursor-pointer ${
                    isActive
                      ? 'bg-[var(--bg-active)] text-[var(--accent)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="text-sm leading-none">{db.icon}</span>
                  <span className="truncate flex-1 text-left">{db.name}</span>
                  <TableProperties size={12} className="opacity-50 shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Vault Tree or Tag Filtered List */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2">
        {activeTagFilter ? (
          <div>
            <div className="flex items-center justify-between px-2 pb-2 mb-1 border-b border-[var(--border-subtle)]">
              <span className="text-xs font-semibold text-[var(--accent)] flex items-center gap-1">
                <Hash size={12} />
                {activeTagFilter}
              </span>
              <button
                type="button"
                onClick={() => onSelectTagFilter(null)}
                className="p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] cursor-pointer"
                title="Filtreyi temizle"
              >
                <X size={13} />
              </button>
            </div>
            <div className="space-y-0.5">
              {filteredNotesByTag?.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onSelectNote(n.id)}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[13px] text-left transition cursor-pointer ${
                    activeView === 'note' && activeNoteId === n.id
                      ? 'bg-[var(--bg-active)] text-[var(--accent)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <span>{n.icon || '📄'}</span>
                  <span className="truncate">{n.title}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <div className="px-2 pb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Notlar & Klasörler
              </span>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => onCreateNote('')}
                  className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  title="Yeni Not (Cmd+N)"
                >
                  <FilePlus size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => onCreateFolder('')}
                  className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  title="Yeni Klasör"
                >
                  <FolderPlus size={13} />
                </button>
                <button
                  type="button"
                  onClick={onCreateDatabase}
                  className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  title="Yeni Veritabanı"
                >
                  <Database size={13} />
                </button>
              </div>
            </div>

            <div className="space-y-0.5">{tree.map((node) => renderTreeNode(node))}</div>

            {/* Tags Section */}
            {allTags.length > 0 && (
              <div className="mt-5 pt-3 border-t border-[var(--border-subtle)]/80">
                <div className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Etiketler
                </div>
                <div className="flex flex-wrap gap-1.5 px-1.5">
                  {allTags.slice(0, 18).map((item) => (
                    <button
                      key={item.tag}
                      type="button"
                      onClick={() => onSelectTagFilter(item.tag)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition cursor-pointer"
                    >
                      <span>#{item.tag}</span>
                      <span className="text-[10px] opacity-60">{item.count}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer: Vault Stats & Theme Toggle */}
      <div className="px-3.5 py-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
        <span>
          {notes.length} not · {allTags.length} etiket
        </span>
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] transition cursor-pointer"
          title="Temayı değiştir"
        >
          {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
          <span>{theme === 'dark' ? 'Açık' : 'Koyu'}</span>
        </button>
      </div>
    </aside>
  );
};

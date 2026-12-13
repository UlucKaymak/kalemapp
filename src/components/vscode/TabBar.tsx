import React, { useState } from 'react';
import type { EditorTab } from './SideBar';
import { useI18n } from '@/lib/i18n';
import { AppIcon } from '@/components/common/AppIcon';
import {
  ChevronRight,
  Code2,
  Columns2,
  Eye,
  FilePlus,
  LayoutDashboard,
  Network,
  Settings,
  X,
} from 'lucide-react';

interface TabBarProps {
  tabs: EditorTab[];
  activeTabId: string | null;
  breadcrumbSegments: string[];
  editorMode?: 'rich' | 'source';
  isNoteActive: boolean;
  isSplitOpen?: boolean;
  isGroupFocused?: boolean;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onReorderTabs?: (fromTabId: string, toTabId: string) => void;
  onToggleSplit?: () => void;
  onCloseGroup?: () => void;
  onNewNote: () => void;
  onToggleEditorMode?: () => void;
}

export const TabBar: React.FC<TabBarProps> = ({
  tabs,
  activeTabId,
  breadcrumbSegments,
  editorMode = 'rich',
  isNoteActive,
  isSplitOpen = false,
  isGroupFocused = true,
  onSelectTab,
  onCloseTab,
  onReorderTabs,
  onToggleSplit,
  onCloseGroup,
  onNewNote,
  onToggleEditorMode,
}) => {
  const { t } = useI18n();
  const [draggingTabId, setDraggingTabId] = useState<string | null>(null);
  const [dragOverTabId, setDragOverTabId] = useState<string | null>(null);

  return (
    <div className="shrink-0 select-none">
      {/* VS Code Editor Tabs Strip */}
      <div className="h-[35px] flex items-center justify-between bg-[var(--vsc-tabbar-bg)] border-b border-[var(--vsc-border)] overflow-hidden">
        <div className="flex items-stretch h-full overflow-x-auto flex-1">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTabId;
            const isDragTarget =
              dragOverTabId === tab.id && draggingTabId && draggingTabId !== tab.id;
            return (
              <div
                key={tab.id}
                draggable={Boolean(onReorderTabs)}
                onDragStart={(e) => {
                  setDraggingTabId(tab.id);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', tab.id);
                }}
                onDragOver={(e) => {
                  if (!draggingTabId || draggingTabId === tab.id) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverTabId !== tab.id) setDragOverTabId(tab.id);
                }}
                onDragLeave={() => {
                  if (dragOverTabId === tab.id) setDragOverTabId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const fromId = draggingTabId || e.dataTransfer.getData('text/plain');
                  if (fromId && fromId !== tab.id && onReorderTabs) {
                    onReorderTabs(fromId, tab.id);
                  }
                  setDraggingTabId(null);
                  setDragOverTabId(null);
                }}
                onDragEnd={() => {
                  setDraggingTabId(null);
                  setDragOverTabId(null);
                }}
                onClick={() => onSelectTab(tab.id)}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    onCloseTab(tab.id);
                  }
                }}
                className={`group relative flex items-center gap-2 px-3 min-w-[120px] max-w-[210px] border-r border-[var(--vsc-border)] text-[12.5px] cursor-pointer transition-colors shrink-0 ${
                  isActive
                    ? 'bg-[var(--vsc-tab-active-bg)] text-[var(--text-primary)]'
                    : 'bg-[var(--vsc-tab-inactive-bg)] text-[var(--text-muted)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-secondary)]'
                } ${draggingTabId === tab.id ? 'opacity-50' : ''}`}
              >
                {/* Drop position indicator */}
                {isDragTarget && (
                  <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-[var(--accent)] z-20" />
                )}

                {/* Signature VS Code Active Tab Top Accent Border */}
                {isActive && (
                  <span
                    className={`absolute top-0 left-0 right-0 h-[2px] ${
                      isGroupFocused
                        ? 'bg-[var(--accent)]'
                        : 'bg-[var(--vsc-border-strong)]'
                    }`}
                  />
                )}

                <span className="leading-none shrink-0 flex items-center">
                  {tab.kind === 'graph' ? (
                    <Network size={13} className="text-[var(--accent)]" />
                  ) : tab.kind === 'canvas' ? (
                    <LayoutDashboard size={13} className="text-[var(--accent)]" />
                  ) : tab.kind === 'settings' ? (
                    <Settings size={13} className="text-[var(--text-secondary)]" />
                  ) : tab.kind === 'database' ? (
                    <AppIcon
                      icon={tab.icon}
                      fallback="database"
                      size={13}
                      className="text-[var(--accent)]"
                    />
                  ) : (
                    <AppIcon
                      icon={tab.icon}
                      fallback="file-text"
                      size={13}
                      className="text-[var(--text-muted)]"
                    />
                  )}
                </span>

                <span className="truncate flex-1">{tab.title}</span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  className={`p-0.5 rounded hover:bg-[var(--vsc-subtle)] transition cursor-pointer ${
                    isActive
                      ? 'opacity-70 hover:opacity-100'
                      : 'opacity-0 group-hover:opacity-70 hover:!opacity-100'
                  }`}
                  title={t('tab.close')}
                >
                  <X size={12} />
                </button>
              </div>
            );
          })}
        </div>

        {/* Right-side VS Code Editor Group Actions */}
        <div className="flex items-center gap-1 px-2 shrink-0 border-l border-[var(--vsc-border)] h-full bg-[var(--vsc-tabbar-bg)]">
          {isNoteActive && onToggleEditorMode && (
            <button
              type="button"
              onClick={onToggleEditorMode}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
              title={editorMode === 'rich' ? t('tab.toSource') : t('tab.toRich')}
            >
              {editorMode === 'rich' ? (
                <>
                  <Code2 size={13} />
                  <span>{t('tab.markdown')}</span>
                </>
              ) : (
                <>
                  <Eye size={13} className="text-[var(--accent)]" />
                  <span>{t('tab.preview')}</span>
                </>
              )}
            </button>
          )}
          {onToggleSplit && tabs.length > 0 && (
            <button
              type="button"
              onClick={onToggleSplit}
              className={`p-1.5 rounded transition cursor-pointer ${
                isSplitOpen
                  ? 'text-[var(--text-primary)] bg-[var(--vsc-hover)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
              }`}
              title={t('tab.splitEditor')}
            >
              <Columns2 size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={onNewNote}
            className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
            title={t('tab.newPage')}
          >
            <FilePlus size={14} />
          </button>
          {onCloseGroup && (
            <button
              type="button"
              onClick={onCloseGroup}
              className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
              title={t('split.close')}
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* VS Code Breadcrumbs Bar */}
      {breadcrumbSegments.length > 0 && (
        <div className="h-[24px] px-4 flex items-center gap-1 text-[11.5px] text-[var(--text-muted)] bg-[var(--vsc-editor-bg)] border-b border-[var(--vsc-border)]/60 overflow-x-auto">
          {breadcrumbSegments.map((seg, i) => (
            <React.Fragment key={`${seg}-${i}`}>
              {i > 0 && <ChevronRight size={11} className="opacity-50 shrink-0" />}
              <span
                className={
                  i === breadcrumbSegments.length - 1
                    ? 'text-[var(--text-secondary)] font-medium truncate'
                    : 'truncate hover:text-[var(--text-primary)]'
                }
              >
                {seg}
              </span>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
};

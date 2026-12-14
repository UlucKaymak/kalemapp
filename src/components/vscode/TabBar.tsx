import React, { useState } from 'react';
import type { EditorTab } from './SideBar';
import { useI18n } from '@/lib/i18n';
import { AppIcon } from '@/components/common/AppIcon';
import { KalemLogo } from '@/components/common/KalemLogo';
import {
  ChevronRight,
  Code2,
  Columns2,
  Database,
  Eye,
  FilePlus,
  FolderPlus,
  LayoutDashboard,
  PenTool,
  Plus,
  X,
} from 'lucide-react';
import type {
  TabBarActionsVisibility,
  TabBarNewButtonStyle,
} from '@/lib/interfacePrefs';

export type EditorGroupId = 'primary' | 'split';

export interface TabDragPayload {
  tabId: string;
  fromGroup: EditorGroupId;
}

export const TAB_DRAG_MIME = 'application/x-terracota-tab';

interface TabBarProps {
  groupId: EditorGroupId;
  tabs: EditorTab[];
  activeTabId: string | null;
  breadcrumbSegments: string[];
  editorMode?: 'rich' | 'source';
  isNoteActive: boolean;
  canDraw?: boolean;
  isDrawActive?: boolean;
  hasInkStrokes?: boolean;
  isSplitOpen?: boolean;
  isGroupFocused?: boolean;
  draggingTab?: TabDragPayload | null;
  onDragTabStart?: (payload: TabDragPayload) => void;
  onDragTabEnd?: () => void;
  onDropTab?: (
    payload: TabDragPayload,
    toGroup: EditorGroupId,
    targetTabId?: string,
    placeAfter?: boolean
  ) => void;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onToggleDraw?: () => void;
  onToggleSplit?: () => void;
  onCloseGroup?: () => void;
  onNewNote: (anchorEl?: HTMLElement) => void;
  onNewCanvas?: () => void;
  onNewBase?: () => void;
  onNewFolder?: () => void;
  onToggleEditorMode?: () => void;
  showNewPageButton?: boolean;
  showNewCanvasButton?: boolean;
  showNewBaseButton?: boolean;
  showNewFolderButton?: boolean;
  newButtonStyle?: TabBarNewButtonStyle;
  showBreadcrumbs?: boolean;
  actionsVisibility?: TabBarActionsVisibility;
  compactDensity?: boolean;
}

export function readTabDragPayload(
  e: React.DragEvent,
  fallback?: TabDragPayload | null
): TabDragPayload | null {
  try {
    const raw = e.dataTransfer.getData(TAB_DRAG_MIME);
    if (raw) {
      const parsed = JSON.parse(raw) as TabDragPayload;
      if (parsed && parsed.tabId && (parsed.fromGroup === 'primary' || parsed.fromGroup === 'split')) {
        return parsed;
      }
    }
  } catch {
    // ignore malformed drag payloads
  }
  return fallback || null;
}

export const TabBar: React.FC<TabBarProps> = ({
  groupId,
  tabs,
  activeTabId,
  breadcrumbSegments,
  editorMode = 'rich',
  isNoteActive,
  canDraw = false,
  isDrawActive = false,
  hasInkStrokes = false,
  isSplitOpen = false,
  isGroupFocused = true,
  draggingTab = null,
  onDragTabStart,
  onDragTabEnd,
  onDropTab,
  onSelectTab,
  onCloseTab,
  onToggleDraw,
  onToggleSplit,
  onCloseGroup,
  onNewNote,
  onNewCanvas,
  onNewBase,
  onNewFolder,
  onToggleEditorMode,
  showNewPageButton = true,
  showNewCanvasButton = false,
  showNewBaseButton = false,
  showNewFolderButton = false,
  newButtonStyle = 'rightActions',
  showBreadcrumbs = true,
  actionsVisibility = 'all',
  compactDensity = false,
}) => {
  const { t, locale } = useI18n();
  const [dropTarget, setDropTarget] = useState<{
    tabId: string;
    side: 'before' | 'after';
  } | null>(null);
  const [stripDropActive, setStripDropActive] = useState(false);

  const isDraggingAnyTab = Boolean(draggingTab);
  const showAfterTabsPlus =
    showNewPageButton &&
    (newButtonStyle === 'afterTabs' || newButtonStyle === 'both');
  const showRightNewButton =
    showNewPageButton &&
    (newButtonStyle === 'rightActions' || newButtonStyle === 'both');
  const hasExtraNewButtons =
    (showNewCanvasButton && Boolean(onNewCanvas)) ||
    (showNewBaseButton && Boolean(onNewBase)) ||
    (showNewFolderButton && Boolean(onNewFolder));

  return (
    <div className="shrink-0 select-none">
      {/* VS Code Editor Tabs Strip */}
      <div
        className={`${
          compactDensity ? 'h-[31px]' : 'h-[35px]'
        } flex items-center justify-between bg-[var(--vsc-tabbar-bg)] border-b border-[var(--vsc-border)] overflow-hidden`}
      >
        <div
          className={`flex items-stretch h-full overflow-x-auto flex-1 transition-colors ${
            stripDropActive ? 'bg-[var(--accent-soft)]/50' : ''
          }`}
          onDragOver={(e) => {
            if (!isDraggingAnyTab || !onDropTab) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (!dropTarget) setStripDropActive(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setStripDropActive(false);
              setDropTarget(null);
            }
          }}
          onDrop={(e) => {
            if (!onDropTab) return;
            const payload = readTabDragPayload(e, draggingTab);
            if (!payload) return;
            e.preventDefault();
            e.stopPropagation();
            onDropTab(payload, groupId);
            setStripDropActive(false);
            setDropTarget(null);
            onDragTabEnd?.();
          }}
        >
          {tabs.map((tab) => {
            const isActive = tab.id === activeTabId;
            const isBeingDragged =
              draggingTab?.tabId === tab.id && draggingTab?.fromGroup === groupId;
            const isDropBefore =
              dropTarget?.tabId === tab.id &&
              dropTarget.side === 'before' &&
              !isBeingDragged;
            const isDropAfter =
              dropTarget?.tabId === tab.id &&
              dropTarget.side === 'after' &&
              !isBeingDragged;

            return (
              <div
                key={tab.id}
                draggable={Boolean(onDropTab)}
                onDragStart={(e) => {
                  const payload: TabDragPayload = { tabId: tab.id, fromGroup: groupId };
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData(TAB_DRAG_MIME, JSON.stringify(payload));
                  onDragTabStart?.(payload);
                }}
                onDragOver={(e) => {
                  if (!isDraggingAnyTab || !onDropTab) return;
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = 'move';
                  setStripDropActive(false);
                  if (isBeingDragged) {
                    if (dropTarget) setDropTarget(null);
                    return;
                  }
                  const rect = e.currentTarget.getBoundingClientRect();
                  const side: 'before' | 'after' =
                    e.clientX - rect.left >= rect.width / 2 ? 'after' : 'before';
                  if (dropTarget?.tabId !== tab.id || dropTarget.side !== side) {
                    setDropTarget({ tabId: tab.id, side });
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    if (dropTarget?.tabId === tab.id) setDropTarget(null);
                  }
                }}
                onDrop={(e) => {
                  if (!onDropTab) return;
                  const payload = readTabDragPayload(e, draggingTab);
                  if (!payload) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  const placeAfter = e.clientX - rect.left >= rect.width / 2;
                  onDropTab(payload, groupId, tab.id, placeAfter);
                  setDropTarget(null);
                  setStripDropActive(false);
                  onDragTabEnd?.();
                }}
                onDragEnd={() => {
                  setDropTarget(null);
                  setStripDropActive(false);
                  onDragTabEnd?.();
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
                } ${isBeingDragged ? 'opacity-45' : ''}`}
              >
                {/* Drop position indicators (left / right edge) */}
                {isDropBefore && (
                  <span className="absolute left-0 top-0 bottom-0 w-[2.5px] bg-[var(--accent)] z-20 pointer-events-none" />
                )}
                {isDropAfter && (
                  <span className="absolute right-0 top-0 bottom-0 w-[2.5px] bg-[var(--accent)] z-20 pointer-events-none" />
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
                  {tab.kind === 'home' ? (
                    <KalemLogo
                      size={13}
                      variant="mark"
                      className="text-[var(--accent)]"
                    />
                  ) : tab.kind === 'graph' ? (
                    <AppIcon
                      icon="ms:hub"
                      fallback="network"
                      size={13}
                      className="text-[var(--accent)]"
                    />
                  ) : tab.kind === 'canvas' ? (
                    <AppIcon
                      icon="ms:dashboard"
                      fallback="layers"
                      size={13}
                      className="text-[var(--accent)]"
                    />
                  ) : tab.kind === 'members' ? (
                    <AppIcon
                      icon="ms:group"
                      fallback="users"
                      size={13}
                      className="text-[var(--accent)]"
                    />
                  ) : tab.kind === 'settings' ? (
                    <AppIcon
                      icon="ms:settings"
                      fallback="sparkles"
                      size={13}
                      className="text-[var(--text-secondary)]"
                    />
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

          {/* Trailing drop cue when hovering empty strip space */}
          {stripDropActive && (
            <div className="w-[2.5px] h-full bg-[var(--accent)] shrink-0 pointer-events-none" />
          )}

          {/* Optional Browser/Obsidian-style (+) button right after tabs */}
          {showAfterTabsPlus && (
            <button
              type="button"
              onClick={(e) => onNewNote(e.currentTarget)}
              className="px-2.5 h-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer shrink-0 outline-none"
              title={t('tab.newPage')}
            >
              <Plus size={14} />
            </button>
          )}
        </div>

        {/* Right-side VS Code Editor Group Actions */}
        {(actionsVisibility !== 'minimal' ||
          showRightNewButton ||
          hasExtraNewButtons ||
          onCloseGroup) && (
          <div className="flex items-center gap-1 px-2 shrink-0 border-l border-[var(--vsc-border)] h-full bg-[var(--vsc-tabbar-bg)]">
            {actionsVisibility === 'all' && canDraw && onToggleDraw && (
              <button
                type="button"
                onClick={onToggleDraw}
                className={`relative p-1.5 rounded transition cursor-pointer ${
                  isDrawActive
                    ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
                }`}
                title={isDrawActive ? t('tab.penModeExit') : t('tab.penMode')}
              >
                <PenTool size={13.5} />
                {hasInkStrokes && !isDrawActive && (
                  <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                )}
              </button>
            )}
            {actionsVisibility === 'all' && isNoteActive && onToggleEditorMode && (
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
            {actionsVisibility !== 'minimal' && onToggleSplit && tabs.length > 0 && (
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
            {showRightNewButton && (
              <button
                type="button"
                onClick={(e) => onNewNote(e.currentTarget)}
                className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
                title={t('tab.newPage')}
              >
                <FilePlus size={14} />
              </button>
            )}
            {showNewCanvasButton && onNewCanvas && (
              <button
                type="button"
                onClick={onNewCanvas}
                className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
                title={locale === 'en' ? 'New Canvas' : 'Yeni Canvas'}
              >
                <LayoutDashboard size={14} />
              </button>
            )}
            {showNewBaseButton && onNewBase && (
              <button
                type="button"
                onClick={onNewBase}
                className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
                title={locale === 'en' ? 'New Base' : 'Yeni Base'}
              >
                <Database size={14} />
              </button>
            )}
            {showNewFolderButton && onNewFolder && (
              <button
                type="button"
                onClick={onNewFolder}
                className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
                title={locale === 'en' ? 'New Folder' : 'Yeni Klasör'}
              >
                <FolderPlus size={14} />
              </button>
            )}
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
        )}
      </div>

      {/* VS Code Breadcrumbs Bar */}
      {showBreadcrumbs && breadcrumbSegments.length > 0 && (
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

import React from 'react';
import {
  Database,
  FilePlus,
  FolderPlus,
  LayoutDashboard,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Search,
  Settings,
  Users,
} from 'lucide-react';
import type { MemberProfile, TeamspacePeer, VaultKind } from '@shared/types';
import { KalemLogo } from '@/components/common/KalemLogo';
import { MemberAvatar } from '@/components/common/MemberAvatar';
import { useI18n } from '@/lib/i18n';
import type { TitleBarSearchStyle } from '@/lib/interfacePrefs';

interface TitleBarProps {
  vaultName: string;
  vaultKind?: VaultKind;
  members?: MemberProfile[];
  onlinePeers?: TeamspacePeer[];
  currentUserHandle?: string;
  resolveAssetUrl?: (rel: string) => string;
  sidebarOpen: boolean;
  bottomPanelOpen: boolean;
  inspectorOpen: boolean;
  showNewPageButton?: boolean;
  showNewCanvasButton?: boolean;
  showNewBaseButton?: boolean;
  showNewFolderButton?: boolean;
  searchStyle?: TitleBarSearchStyle;
  showSettingsButton?: boolean;
  onNewPage?: (anchorEl: HTMLElement) => void;
  onNewCanvas?: () => void;
  onNewBase?: () => void;
  onNewFolder?: () => void;
  onOpenMembers?: () => void;
  onOpenSettings?: () => void;
  onToggleSidebar: () => void;
  onToggleBottomPanel: () => void;
  onToggleInspector: () => void;
  onOpenCommandPalette: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  vaultName,
  vaultKind = 'personal',
  members = [],
  onlinePeers = [],
  currentUserHandle = '',
  resolveAssetUrl,
  sidebarOpen,
  bottomPanelOpen,
  inspectorOpen,
  showNewPageButton = false,
  showNewCanvasButton = false,
  showNewBaseButton = false,
  showNewFolderButton = false,
  searchStyle = 'full',
  showSettingsButton = false,
  onNewPage,
  onNewCanvas,
  onNewBase,
  onNewFolder,
  onOpenMembers,
  onOpenSettings,
  onToggleSidebar,
  onToggleBottomPanel,
  onToggleInspector,
  onOpenCommandPalette,
}) => {
  const { t, locale } = useI18n();
  const hasQuickButtons =
    (showNewPageButton && Boolean(onNewPage)) ||
    (showNewCanvasButton && Boolean(onNewCanvas)) ||
    (showNewBaseButton && Boolean(onNewBase)) ||
    (showNewFolderButton && Boolean(onNewFolder));

  return (
    <header className="titlebar-drag h-[36px] shrink-0 flex items-center justify-between px-3 border-b border-[var(--vsc-border)] bg-[var(--vsc-titlebar-bg)] select-none z-30">
      {/* Left: clearance for macOS traffic lights + Kalem brand mark + optional Quick-Create Buttons */}
      <div className="flex items-center gap-1.5 pl-[68px] min-w-[140px]">
        <KalemLogo size={16} />
        <span className="text-[12px] font-semibold tracking-tight text-[var(--text-secondary)] truncate">
          Kalemlique
        </span>
        {hasQuickButtons && (
          <div className="titlebar-no-drag ml-2 flex items-center gap-0.5 px-1 py-0.5 rounded-md bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border-strong)]/70">
            {showNewPageButton && onNewPage && (
              <button
                type="button"
                onClick={(e) => onNewPage(e.currentTarget)}
                className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
                title={t('tab.newPage')}
              >
                <FilePlus size={12.5} />
              </button>
            )}
            {showNewCanvasButton && onNewCanvas && (
              <button
                type="button"
                onClick={onNewCanvas}
                className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
                title={locale === 'en' ? 'New Canvas' : 'Yeni Canvas'}
              >
                <LayoutDashboard size={12.5} />
              </button>
            )}
            {showNewBaseButton && onNewBase && (
              <button
                type="button"
                onClick={onNewBase}
                className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
                title={locale === 'en' ? 'New Base' : 'Yeni Base'}
              >
                <Database size={12.5} />
              </button>
            )}
            {showNewFolderButton && onNewFolder && (
              <button
                type="button"
                onClick={onNewFolder}
                className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
                title={locale === 'en' ? 'New Folder' : 'Yeni Klasör'}
              >
                <FolderPlus size={12.5} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Center: VS Code Command Center Search Pill */}
      {searchStyle !== 'hidden' ? (
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className={`titlebar-no-drag flex items-center justify-center gap-2 h-[24px] px-3 rounded-md bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)]/70 text-[12px] text-[var(--text-secondary)] transition cursor-pointer ${
            searchStyle === 'compact' ? 'max-w-[240px]' : 'w-full max-w-[440px]'
          }`}
        >
          <Search size={12} className="text-[var(--text-muted)] shrink-0" />
          <span className="truncate">{vaultName}</span>
          {searchStyle === 'full' && (
            <span className="text-[11px] text-[var(--text-muted)] hidden sm:inline">
              — {t('titlebar.searchPlaceholder')}
            </span>
          )}
          <kbd className="text-[10px] font-mono-code text-[var(--text-muted)] ml-1">
            ⌘P
          </kbd>
        </button>
      ) : (
        <div />
      )}

      {/* Right: Team Members Avatar Stack (Team Vaults) + VS Code Layout Toggles */}
      <div className="titlebar-no-drag flex items-center justify-end gap-1 min-w-[140px]">
        {vaultKind === 'team' && onOpenMembers && (() => {
          const activeMembers = members.filter((m) => m.status !== 'archived');
          const onlineIds = new Set(onlinePeers.map((p) => p.userId));
          const visible = activeMembers.slice(0, 4);
          const overflow = activeMembers.length - visible.length;
          const onlineNames = onlinePeers.map((p) => p.displayName).filter(Boolean);
          return (
            <button
              type="button"
              onClick={onOpenMembers}
              title={
                locale === 'en'
                  ? `Team Members (${activeMembers.length})${onlineNames.length > 0 ? ` · Online: ${onlineNames.join(', ')}` : ''} — Click to manage`
                  : `Ekip Üyeleri (${activeMembers.length})${onlineNames.length > 0 ? ` · Çevrimiçi: ${onlineNames.join(', ')}` : ''} — Yönetmek için tıkla`
              }
              className="mr-1 inline-flex items-center gap-1.5 h-[24px] px-2 rounded-md border border-[var(--vsc-border-strong)]/70 bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
            >
              {visible.length > 0 ? (
                <>
                  <span className="flex items-center -space-x-1.5">
                    {visible.map((m) => {
                      const isOnline = Boolean(m.userId && onlineIds.has(m.userId));
                      return (
                        <span key={m.id} className="relative inline-flex">
                          <MemberAvatar
                            member={m}
                            resolveAssetUrl={resolveAssetUrl}
                            size="xs"
                            className={
                              currentUserHandle.toLowerCase() === m.handle.toLowerCase()
                                ? 'ring-[1.5px] ring-[var(--accent)]'
                                : 'ring-[1.5px] ring-[var(--vsc-sidebar-bg)]'
                            }
                          />
                          {isOnline && (
                            <span className="absolute -bottom-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-[var(--sage)] ring-1 ring-[var(--vsc-sidebar-bg)]" />
                          )}
                        </span>
                      );
                    })}
                  </span>
                  {overflow > 0 && (
                    <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
                      +{overflow}
                    </span>
                  )}
                </>
              ) : (
                <>
                  <Users size={12.5} className="shrink-0" />
                  <span className="text-[11.5px] font-medium">
                    {locale === 'en' ? 'Members' : 'Üyeler'}
                  </span>
                </>
              )}
            </button>
          );
        })()}
        {showSettingsButton && onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)] transition cursor-pointer"
            title={t('settings.title')}
          >
            <Settings size={14} />
          </button>
        )}
        <button
          type="button"
          onClick={onToggleSidebar}
          className={`p-1 rounded transition cursor-pointer ${
            sidebarOpen
              ? 'text-[var(--text-primary)] bg-[var(--vsc-hover)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
          }`}
          title={t('titlebar.toggleSidebar')}
        >
          <PanelLeft size={15} />
        </button>
        <button
          type="button"
          onClick={onToggleBottomPanel}
          className={`p-1 rounded transition cursor-pointer ${
            bottomPanelOpen
              ? 'text-[var(--text-primary)] bg-[var(--vsc-hover)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
          }`}
          title={t('titlebar.toggleBottomPanel')}
        >
          <PanelBottom size={15} />
        </button>
        <button
          type="button"
          onClick={onToggleInspector}
          className={`p-1 rounded transition cursor-pointer hidden xl:flex ${
            inspectorOpen
              ? 'text-[var(--text-primary)] bg-[var(--vsc-hover)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--vsc-hover)]'
          }`}
          title={t('titlebar.toggleInspector')}
        >
          <PanelRight size={15} />
        </button>
      </div>
    </header>
  );
};

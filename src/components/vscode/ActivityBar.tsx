import React, { useCallback, useRef, useState } from 'react';
import type { ThemeMode, VaultKind } from '@shared/types';
import { useDismissable } from '@/hooks/useDismissable';
import { useI18n } from '@/lib/i18n';
import {
  AtSign,
  Command,
  Database,
  FilePlus,
  Files,
  FolderPlus,
  Hash,
  Keyboard,
  LayoutDashboard,
  Moon,
  Network,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  Users,
} from 'lucide-react';

export type ActivityPanel = 'explorer' | 'search' | 'inbox' | 'tags' | 'databases';

interface ActivityBarProps {
  activePanel: ActivityPanel;
  sidebarOpen: boolean;
  vaultKind?: VaultKind;
  isGraphActive: boolean;
  isMembersActive?: boolean;
  isSettingsActive?: boolean;
  memberCount?: number;
  showStatusBar?: boolean;
  bottomPanelOpen?: boolean;
  showNewPageButton?: boolean;
  showNewCanvasButton?: boolean;
  showNewBaseButton?: boolean;
  showNewFolderButton?: boolean;
  unreadMentionsCount: number;
  theme: ThemeMode;
  onSelectPanel: (panel: ActivityPanel) => void;
  onOpenGraph: () => void;
  onOpenMembers?: () => void;
  onNewPage?: (anchorEl: HTMLElement) => void;
  onNewCanvas?: () => void;
  onNewBase?: () => void;
  onNewFolder?: () => void;
  onOpenSettings?: (section?: 'workbench' | 'interface' | 'vaults' | 'shortcuts') => void;
  onOpenCommandPalette: () => void;
  onToggleStatusBar?: () => void;
  onToggleBottomPanel?: () => void;
  onSwitchVault: () => void;
  onToggleTheme: () => void;
}

export const ActivityBar: React.FC<ActivityBarProps> = ({
  activePanel,
  sidebarOpen,
  vaultKind = 'personal',
  isGraphActive,
  isMembersActive = false,
  isSettingsActive = false,
  memberCount = 0,
  showStatusBar = false,
  bottomPanelOpen = false,
  showNewPageButton = false,
  showNewCanvasButton = false,
  showNewBaseButton = false,
  showNewFolderButton = false,
  unreadMentionsCount,
  theme,
  onSelectPanel,
  onOpenGraph,
  onOpenMembers,
  onNewPage,
  onNewCanvas,
  onNewBase,
  onNewFolder,
  onOpenSettings,
  onOpenCommandPalette,
  onToggleStatusBar,
  onToggleBottomPanel,
  onSwitchVault,
  onToggleTheme,
}) => {
  const { t, locale } = useI18n();
  void showStatusBar;
  void bottomPanelOpen;
  void onToggleStatusBar;
  void onToggleBottomPanel;
  void onSwitchVault;
  const [manageOpen, setManageOpen] = useState(false);
  const manageMenuRef = useRef<HTMLDivElement | null>(null);
  const closeManage = useCallback(() => setManageOpen(false), []);
  useDismissable(manageOpen, closeManage, manageMenuRef);

  const navItems: {
    id: ActivityPanel;
    label: string;
    icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
    badge?: number;
  }[] = [
    { id: 'explorer', label: t('activity.explorer'), icon: Files },
    { id: 'search', label: t('activity.search'), icon: Search },
    ...(vaultKind === 'team'
      ? [
          {
            id: 'inbox' as const,
            label: t('activity.inbox'),
            icon: AtSign,
            badge: unreadMentionsCount,
          },
        ]
      : []),
    { id: 'tags', label: t('activity.tags'), icon: Hash },
    { id: 'databases', label: t('activity.bases'), icon: Database },
  ];

  const runAndClose = (fn?: () => void) => {
    setManageOpen(false);
    fn?.();
  };

  return (
    <nav
      aria-label="Activity Bar"
      className="relative w-12 shrink-0 h-full flex flex-col items-center justify-between py-2 border-r border-[var(--vsc-border)] bg-[var(--vsc-activity-bg)] select-none z-20"
    >
      {/* Top Activity Icons */}
      <div className="flex flex-col items-center w-full gap-0.5">
        {((showNewPageButton && onNewPage) ||
          (showNewCanvasButton && onNewCanvas) ||
          (showNewBaseButton && onNewBase) ||
          (showNewFolderButton && onNewFolder)) && (
          <>
            <div className="flex flex-col items-center gap-1 mb-1">
              {showNewPageButton && onNewPage && (
                <button
                  type="button"
                  onClick={(e) => onNewPage(e.currentTarget)}
                  title={t('tab.newPage')}
                  className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent)] hover:text-[var(--accent-fg)] flex items-center justify-center transition cursor-pointer outline-none"
                >
                  <FilePlus size={15} strokeWidth={1.9} />
                </button>
              )}
              {showNewCanvasButton && onNewCanvas && (
                <button
                  type="button"
                  onClick={onNewCanvas}
                  title={locale === 'en' ? 'New Canvas' : 'Yeni Canvas'}
                  className="w-8 h-8 rounded-lg hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition cursor-pointer outline-none"
                >
                  <LayoutDashboard size={15} strokeWidth={1.8} />
                </button>
              )}
              {showNewBaseButton && onNewBase && (
                <button
                  type="button"
                  onClick={onNewBase}
                  title={locale === 'en' ? 'New Base' : 'Yeni Base'}
                  className="w-8 h-8 rounded-lg hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition cursor-pointer outline-none"
                >
                  <Database size={15} strokeWidth={1.8} />
                </button>
              )}
              {showNewFolderButton && onNewFolder && (
                <button
                  type="button"
                  onClick={onNewFolder}
                  title={locale === 'en' ? 'New Folder' : 'Yeni Klasör'}
                  className="w-8 h-8 rounded-lg hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition cursor-pointer outline-none"
                >
                  <FolderPlus size={15} strokeWidth={1.8} />
                </button>
              )}
            </div>
            <div className="w-6 h-px bg-[var(--vsc-border)] mb-1" />
          </>
        )}
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = sidebarOpen && activePanel === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectPanel(item.id)}
              title={item.label}
              className={`relative w-full h-11 flex items-center justify-center transition cursor-pointer ${
                isActive
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isActive && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] bg-[var(--accent)] rounded-r" />
              )}
              <Icon size={20} strokeWidth={1.7} />
              {item.badge !== undefined && item.badge > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-[9.5px] font-bold flex items-center justify-center leading-none">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </button>
          );
        })}

        <div className="w-6 h-px bg-[var(--vsc-border)] my-1.5" />

        {/* Graph View Quick Launch */}
        <button
          type="button"
          onClick={onOpenGraph}
          title={t('activity.graph')}
          className={`relative w-full h-11 flex items-center justify-center transition cursor-pointer ${
            isGraphActive
              ? 'text-[var(--accent)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          {isGraphActive && (
            <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] bg-[var(--accent)] rounded-r" />
          )}
          <Network size={20} strokeWidth={1.7} />
        </button>

        {/* Team Members Quick Launch (Team Vaults only) */}
        {vaultKind === 'team' && onOpenMembers && (
          <button
            type="button"
            onClick={onOpenMembers}
            title={
              locale === 'en'
                ? `Team Members (${memberCount})`
                : `Ekip Üyeleri (${memberCount})`
            }
            className={`relative w-full h-11 flex items-center justify-center transition cursor-pointer ${
              isMembersActive
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {isMembersActive && (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] bg-[var(--accent)] rounded-r" />
            )}
            <Users size={19} strokeWidth={1.7} />
            {memberCount > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)] text-[9px] font-mono-code font-semibold text-[var(--text-secondary)] flex items-center justify-center leading-none">
                {memberCount > 99 ? '99+' : memberCount}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Bottom VS Code Utility Icons: Theme + Manage Gear Menu */}
      <div className="relative flex flex-col items-center w-full gap-0.5" ref={manageMenuRef}>
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? t('activity.switchLight') : t('activity.switchDark')}
          className="w-full h-10 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
        >
          {theme === 'dark' ? (
            <Sun size={18} strokeWidth={1.7} />
          ) : (
            <Moon size={18} strokeWidth={1.7} />
          )}
        </button>

        <button
          type="button"
          onClick={() => setManageOpen((v) => !v)}
          title={t('activity.manage')}
          aria-expanded={manageOpen}
          aria-haspopup="menu"
          className={`relative w-full h-11 flex items-center justify-center transition cursor-pointer ${
            manageOpen || isSettingsActive
              ? 'text-[var(--text-primary)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          {(manageOpen || isSettingsActive) && (
            <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] bg-[var(--accent)] rounded-r" />
          )}
          <Settings size={19} strokeWidth={1.7} />
        </button>

        {/* Clean Simplified Settings Popover Menu */}
        {manageOpen && (
          <div
            role="menu"
            style={{ boxShadow: 'var(--shadow-lg)' }}
            className="absolute left-[52px] bottom-1 z-50 w-52 rounded-lg border border-[var(--vsc-border-strong)] bg-[var(--vsc-elevated)] p-1 text-[12px] text-[var(--text-primary)]"
          >
            <MenuItem
              icon={<Settings size={13} />}
              label={t('menu.settings')}
              shortcut="⌘,"
              onClick={() => runAndClose(() => onOpenSettings?.('workbench'))}
            />
            <MenuItem
              icon={<SlidersHorizontal size={13} />}
              label={locale === 'en' ? 'Interface Layout' : 'Arayüz Düzenleme'}
              onClick={() => runAndClose(() => onOpenSettings?.('interface'))}
            />
            <MenuItem
              icon={<Keyboard size={13} />}
              label={t('menu.shortcuts')}
              onClick={() => runAndClose(() => onOpenSettings?.('shortcuts'))}
            />
            <div className="my-1 border-t border-[var(--vsc-border)]" />
            <MenuItem
              icon={<Command size={13} />}
              label={t('menu.commandPalette')}
              shortcut="⌘⇧P"
              onClick={() => runAndClose(onOpenCommandPalette)}
            />
          </div>
        )}
      </div>
    </nav>
  );
};

const MenuItem: React.FC<{
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  onClick: () => void;
}> = ({ icon, label, shortcut, onClick }) => (
  <button
    type="button"
    role="menuitem"
    onClick={onClick}
    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-left text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] transition cursor-pointer group"
  >
    <span className="flex items-center gap-2 min-w-0">
      <span className="opacity-75 group-hover:opacity-100 shrink-0">{icon}</span>
      <span className="truncate">{label}</span>
    </span>
    {shortcut && (
      <kbd className="text-[10.5px] font-mono-code opacity-60 group-hover:opacity-90 shrink-0">
        {shortcut}
      </kbd>
    )}
  </button>
);

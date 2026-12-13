import React from 'react';
import {
  FilePlus,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Search,
  Settings,
} from 'lucide-react';
import { KalemLogo } from '@/components/common/KalemLogo';
import { useI18n } from '@/lib/i18n';
import type { TitleBarSearchStyle } from '@/lib/interfacePrefs';

interface TitleBarProps {
  vaultName: string;
  sidebarOpen: boolean;
  bottomPanelOpen: boolean;
  inspectorOpen: boolean;
  showNewPageButton?: boolean;
  searchStyle?: TitleBarSearchStyle;
  showSettingsButton?: boolean;
  onNewPage?: (anchorEl: HTMLElement) => void;
  onOpenSettings?: () => void;
  onToggleSidebar: () => void;
  onToggleBottomPanel: () => void;
  onToggleInspector: () => void;
  onOpenCommandPalette: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  vaultName,
  sidebarOpen,
  bottomPanelOpen,
  inspectorOpen,
  showNewPageButton = false,
  searchStyle = 'full',
  showSettingsButton = false,
  onNewPage,
  onOpenSettings,
  onToggleSidebar,
  onToggleBottomPanel,
  onToggleInspector,
  onOpenCommandPalette,
}) => {
  const { t } = useI18n();
  return (
    <header className="titlebar-drag h-[36px] shrink-0 flex items-center justify-between px-3 border-b border-[var(--vsc-border)] bg-[var(--vsc-titlebar-bg)] select-none z-30">
      {/* Left: clearance for macOS traffic lights + Kalem brand mark */}
      <div className="flex items-center gap-1.5 pl-[68px] min-w-[140px]">
        <KalemLogo size={16} />
        <span className="text-[12px] font-semibold tracking-tight text-[var(--text-secondary)] truncate">
          Kalem
        </span>
        {showNewPageButton && onNewPage && (
          <button
            type="button"
            onClick={(e) => onNewPage(e.currentTarget)}
            className="titlebar-no-drag ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] border border-[var(--vsc-border-strong)]/70 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
            title={t('tab.newPage')}
          >
            <FilePlus size={12} className="text-[var(--accent)]" />
            <span>Yeni</span>
          </button>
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

      {/* Right: VS Code Layout Toggles (Left / Bottom / Right + Settings if ActivityBar hidden) */}
      <div className="titlebar-no-drag flex items-center justify-end gap-1 min-w-[140px]">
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

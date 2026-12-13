import React from 'react';
import { PanelBottom, PanelLeft, PanelRight, Search } from 'lucide-react';
import { KalemLogo } from '@/components/common/KalemLogo';
import { useI18n } from '@/lib/i18n';

interface TitleBarProps {
  vaultName: string;
  sidebarOpen: boolean;
  bottomPanelOpen: boolean;
  inspectorOpen: boolean;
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
      </div>

      {/* Center: VS Code Command Center Search Pill */}
      <button
        type="button"
        onClick={onOpenCommandPalette}
        className="titlebar-no-drag flex items-center justify-center gap-2 h-[24px] w-full max-w-[440px] px-3 rounded-md bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-subtle)] border border-[var(--vsc-border-strong)]/70 text-[12px] text-[var(--text-secondary)] transition cursor-pointer"
      >
        <Search size={12} className="text-[var(--text-muted)] shrink-0" />
        <span className="truncate">{vaultName}</span>
        <span className="text-[11px] text-[var(--text-muted)] hidden sm:inline">
          — {t('titlebar.searchPlaceholder')}
        </span>
        <kbd className="text-[10px] font-mono-code text-[var(--text-muted)] ml-1">
          ⌘P
        </kbd>
      </button>

      {/* Right: VS Code Layout Toggles (Left / Bottom / Right) */}
      <div className="titlebar-no-drag flex items-center justify-end gap-1 min-w-[140px]">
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

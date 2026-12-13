import React from 'react';
import type { ThemeMode } from '@shared/types';
import {
  AtSign,
  Files,
  Search,
  Hash,
  Database,
  Network,
  Command,
  FolderSync,
  Settings,
  Sun,
  Moon,
} from 'lucide-react';

export type ActivityPanel = 'explorer' | 'search' | 'inbox' | 'tags' | 'databases';

interface ActivityBarProps {
  activePanel: ActivityPanel;
  sidebarOpen: boolean;
  isGraphActive: boolean;
  isSettingsActive?: boolean;
  unreadMentionsCount: number;
  theme: ThemeMode;
  onSelectPanel: (panel: ActivityPanel) => void;
  onOpenGraph: () => void;
  onOpenSettings?: () => void;
  onOpenCommandPalette: () => void;
  onSwitchVault: () => void;
  onToggleTheme: () => void;
}

export const ActivityBar: React.FC<ActivityBarProps> = ({
  activePanel,
  sidebarOpen,
  isGraphActive,
  isSettingsActive = false,
  unreadMentionsCount,
  theme,
  onSelectPanel,
  onOpenGraph,
  onOpenSettings,
  onOpenCommandPalette,
  onSwitchVault,
  onToggleTheme,
}) => {
  const navItems: {
    id: ActivityPanel;
    label: string;
    icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
    badge?: number;
  }[] = [
    { id: 'explorer', label: 'Gezgin (Explorer)', icon: Files },
    { id: 'search', label: 'Vault İçi Arama', icon: Search },
    {
      id: 'inbox',
      label: '@Mention & Görevlerim (Inbox)',
      icon: AtSign,
      badge: unreadMentionsCount,
    },
    { id: 'tags', label: 'Etiketler (#tags)', icon: Hash },
    { id: 'databases', label: 'Bases (Tabanlar)', icon: Database },
  ];

  return (
    <nav
      aria-label="Activity Bar"
      className="w-12 shrink-0 h-full flex flex-col items-center justify-between py-2 border-r border-[var(--vsc-border)] bg-[var(--vsc-activity-bg)] select-none z-20"
    >
      {/* Top Activity Icons */}
      <div className="flex flex-col items-center w-full gap-0.5">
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
          title="Graph View (⌘G)"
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
      </div>

      {/* Bottom Utility Icons */}
      <div className="flex flex-col items-center w-full gap-0.5">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          title="Komut Paleti (⌘K)"
          className="w-full h-10 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
        >
          <Command size={18} strokeWidth={1.7} />
        </button>

        <button
          type="button"
          onClick={onSwitchVault}
          title="Vault Klasörü Değiştir"
          className="w-full h-10 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
        >
          <FolderSync size={18} strokeWidth={1.7} />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Açık Temaya Geç' : 'Koyu Temaya Geç'}
          className="w-full h-10 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
        >
          {theme === 'dark' ? (
            <Sun size={18} strokeWidth={1.7} />
          ) : (
            <Moon size={18} strokeWidth={1.7} />
          )}
        </button>

        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            title="Ayarlar (⌘,)"
            className={`relative w-full h-10 flex items-center justify-center transition cursor-pointer ${
              isSettingsActive
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {isSettingsActive && (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] bg-[var(--accent)] rounded-r" />
            )}
            <Settings size={18} strokeWidth={1.7} />
          </button>
        )}
      </div>
    </nav>
  );
};

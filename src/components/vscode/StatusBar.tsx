import React from 'react';
import type { ThemeMode } from '@shared/types';
import { Folder, Network, Sparkles } from 'lucide-react';

interface StatusBarProps {
  vaultName: string;
  noteCount: number;
  tagCount: number;
  wordCount?: number;
  backlinkCount?: number;
  modeLabel: string;
  theme: ThemeMode;
  onSwitchVault: () => void;
  onOpenGraph: () => void;
  onToggleTheme: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  vaultName,
  noteCount,
  tagCount,
  wordCount,
  backlinkCount,
  modeLabel,
  theme,
  onSwitchVault,
  onOpenGraph,
  onToggleTheme,
}) => {
  return (
    <footer className="h-[22px] shrink-0 flex items-center justify-between text-[11px] bg-[var(--vsc-statusbar-bg)] text-[var(--vsc-statusbar-fg)] border-t border-[var(--vsc-border)] select-none z-30">
      {/* Left side: Terracotta Vault Pill + Workspace stats */}
      <div className="flex items-center h-full">
        <button
          type="button"
          onClick={onSwitchVault}
          className="h-full px-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-medium flex items-center gap-1.5 transition cursor-pointer"
          title="Yerel Vault Klasörünü Değiştir"
        >
          <Folder size={11} />
          <span>{vaultName}</span>
        </button>

        <button
          type="button"
          onClick={onOpenGraph}
          className="h-full px-2.5 hover:bg-[var(--vsc-hover)] flex items-center gap-1.5 text-[var(--text-secondary)] transition cursor-pointer"
          title="Graph View Aç"
        >
          <Network size={11} />
          <span>{noteCount} sayfa</span>
          <span className="opacity-50">·</span>
          <span>{tagCount} etiket</span>
        </button>

        {typeof backlinkCount === 'number' && (
          <span className="px-2 text-[var(--text-muted)] hidden sm:inline">
            {backlinkCount} geri bağlantı
          </span>
        )}
      </div>

      {/* Right side: Word count, mode, encoding, theme */}
      <div className="flex items-center h-full">
        {typeof wordCount === 'number' && (
          <span className="px-2.5 text-[var(--text-secondary)]">
            {wordCount} kelime · ~{Math.max(1, Math.ceil(wordCount / 200))} dk
          </span>
        )}
        <span className="px-2.5 text-[var(--text-muted)] hidden md:inline">
          UTF-8
        </span>
        <span className="px-2.5 text-[var(--text-secondary)] flex items-center gap-1">
          <Sparkles size={10} className="text-[var(--accent)]" />
          {modeLabel}
        </span>
        <button
          type="button"
          onClick={onToggleTheme}
          className="h-full px-2.5 hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] transition cursor-pointer"
          title="Tema Değiştir"
        >
          {theme === 'dark' ? 'Terracotta Dark' : 'Terracotta Light'}
        </button>
      </div>
    </footer>
  );
};

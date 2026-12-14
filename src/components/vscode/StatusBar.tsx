import React from 'react';
import type { VaultKind } from '@shared/types';
import { useI18n } from '@/lib/i18n';
import {
  AlertTriangle,
  Database,
  FileText,
  HardDrive,
  Users,
  X,
} from 'lucide-react';

interface StatusBarProps {
  vaultName: string;
  vaultKind: VaultKind;
  noteCount: number;
  baseCount: number;
  brokenLinkCount: number;
  activeWordCount?: number;
  activeViewLabel?: string;
  onSwitchVault: () => void;
  onOpenProblems?: () => void;
  onHide: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  vaultName,
  vaultKind,
  noteCount,
  baseCount,
  brokenLinkCount,
  activeWordCount,
  activeViewLabel,
  onSwitchVault,
  onOpenProblems,
  onHide,
}) => {
  const { t } = useI18n();
  const readingMinutes =
    activeWordCount !== undefined ? Math.max(1, Math.ceil(activeWordCount / 200)) : null;

  return (
    <footer
      aria-label="Status Bar"
      className="h-[22px] shrink-0 w-full flex items-center justify-between px-2 border-t border-[var(--vsc-border)] bg-[var(--vsc-activity-bg)] text-[11px] text-[var(--text-muted)] select-none z-20"
    >
      {/* Left VS Code Status Items */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onSwitchVault}
          title={
            vaultKind === 'team'
              ? t('status.teamVaultTooltip')
              : t('status.personalVaultTooltip')
          }
          className="inline-flex items-center gap-1 px-1.5 h-[22px] hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer truncate"
        >
          {vaultKind === 'team' ? <Users size={11} /> : <HardDrive size={11} />}
          <span className="font-medium truncate max-w-[160px]">{vaultName}</span>
          <span className="text-[10px] opacity-70">
            ({vaultKind === 'team' ? t('common.team') : t('common.personal')})
          </span>
        </button>

        <span className="inline-flex items-center gap-1" title={t('status.totalNotes')}>
          <FileText size={11} />
          <span>{noteCount}</span>
        </span>

        <span className="inline-flex items-center gap-1" title={t('status.totalBases')}>
          <Database size={11} />
          <span>{baseCount}</span>
        </span>

        <button
          type="button"
          onClick={onOpenProblems}
          className={`inline-flex items-center gap-1 px-1 h-[22px] hover:bg-[var(--vsc-hover)] transition cursor-pointer ${
            brokenLinkCount > 0 ? 'text-[var(--ochre)]' : ''
          }`}
          title={
            brokenLinkCount > 0
              ? t('status.brokenLinks', { count: brokenLinkCount })
              : t('status.noBrokenLinks')
          }
        >
          <AlertTriangle size={11} />
          <span>{brokenLinkCount}</span>
        </button>
      </div>

      {/* Right VS Code Status Items */}
      <div className="flex items-center gap-3 shrink-0">
        {activeWordCount !== undefined && readingMinutes !== null && (
          <span title={t('status.wordCountTooltip')}>
            {t('status.wordCount', { words: activeWordCount, min: readingMinutes })}
          </span>
        )}
        {activeViewLabel && <span>{activeViewLabel}</span>}
        <span className="opacity-75">UTF-8</span>
        <button
          type="button"
          onClick={onHide}
          title={t('status.hide')}
          className="inline-flex items-center justify-center w-4 h-4 rounded hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] transition cursor-pointer"
        >
          <X size={10} />
        </button>
      </div>
    </footer>
  );
};

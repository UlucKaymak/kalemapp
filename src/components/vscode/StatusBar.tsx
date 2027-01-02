import React from 'react';
import type { TeamspaceSyncStatus, VaultKind } from '@shared/types';
import { formatTeamspaceRev } from '@shared/teamspace';
import { useI18n } from '@/lib/i18n';
import { useContextMenu } from '@/context/ContextMenuContext';
import { ALL_STATUS_BAR_ITEMS, type StatusBarItemKey } from '@/lib/interfacePrefs';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Cloud,
  CloudOff,
  Database,
  FileText,
  HardDrive,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';

interface StatusBarProps {
  vaultName: string;
  vaultKind: VaultKind;
  teamspaceStatus?: TeamspaceSyncStatus | null;
  noteCount: number;
  baseCount: number;
  brokenLinkCount: number;
  breadcrumbSegments?: string[];
  showBreadcrumbs?: boolean;
  visibleItems?: StatusBarItemKey[];
  onToggleItem?: (item: StatusBarItemKey) => void;
  onResetItems?: () => void;
  activeWordCount?: number;
  activeViewLabel?: string;
  onSwitchVault: () => void;
  onSyncTeamspaceNow?: () => void;
  onOpenProblems?: () => void;
  onHide: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  vaultName,
  vaultKind,
  teamspaceStatus,
  noteCount,
  baseCount,
  brokenLinkCount,
  breadcrumbSegments = [],
  showBreadcrumbs = true,
  visibleItems,
  onToggleItem,
  onResetItems,
  activeWordCount,
  activeViewLabel,
  onSwitchVault,
  onSyncTeamspaceNow,
  onOpenProblems,
  onHide,
}) => {
  const { t, locale } = useI18n();
  const { openContextMenu } = useContextMenu();
  const isEn = locale === 'en';
  const readingMinutes =
    activeWordCount !== undefined ? Math.max(1, Math.ceil(activeWordCount / 200)) : null;
  const activeSet = new Set<StatusBarItemKey>(visibleItems ?? ALL_STATUS_BAR_ITEMS);
  const showItem = (key: StatusBarItemKey) =>
    key === 'breadcrumbs'
      ? (visibleItems ? activeSet.has('breadcrumbs') : showBreadcrumbs)
      : activeSet.has(key);

  const itemLabels: Record<StatusBarItemKey, string> = {
    vault: isEn ? 'Vault & Mode' : 'Vault ve Mod',
    sync: isEn ? 'Teamspace Sync' : 'Teamspace Senkron',
    counts: isEn ? 'Note & Base Counts' : 'Not ve Base Sayısı',
    brokenLinks: isEn ? 'Broken Links' : 'Kırık Bağlantılar',
    breadcrumbs: isEn ? 'Breadcrumbs Path' : 'Dosya Yolu (Breadcrumbs)',
    wordCount: isEn ? 'Word Count & Reading Time' : 'Kelime Sayısı ve Okuma Süresi',
    viewLabel: isEn ? 'Active View Label' : 'Aktif Görünüm Etiketi',
    encoding: isEn ? 'Encoding (UTF-8)' : 'Kodlama (UTF-8)',
  };

  const openFooterMenu = (e: React.MouseEvent) => {
    if (!onToggleItem) return;
    openContextMenu(
      e,
      [
        ...ALL_STATUS_BAR_ITEMS.map((key) => ({
          id: `sb-item-${key}`,
          label: itemLabels[key],
          icon: showItem(key) ? (
            <Check size={13} className="text-[var(--accent)]" />
          ) : (
            <span className="w-[13px] inline-block" />
          ),
          onClick: () => onToggleItem(key),
        })),
        { id: 'sb-div-1', divider: true },
        ...(onResetItems
          ? [
              {
                id: 'sb-reset',
                label: isEn ? 'Reset to Defaults' : 'Varsayılana Sıfırla',
                icon: <RotateCcw size={13} />,
                onClick: onResetItems,
              },
            ]
          : []),
        {
          id: 'sb-hide',
          label: isEn ? 'Hide Status Bar' : 'Alt Çubuğu Gizle',
          icon: <X size={13} />,
          onClick: onHide,
        },
      ],
      isEn ? 'Customize Footer' : 'Alt Çubuğu Özelleştir'
    );
  };

  return (
    <footer
      aria-label="Status Bar"
      onContextMenu={openFooterMenu}
      className="h-[22px] shrink-0 w-full flex items-center justify-between px-2.5 border-t border-[var(--vsc-border)] bg-[var(--vsc-statusbar-bg)] text-[11px] text-[var(--text-muted)] select-none z-[var(--z-chrome)]"
    >
      {/* Left VS Code Status Items */}
      <div className="flex items-center gap-2.5 shrink-0">
        {showItem('vault') && (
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
        )}

        {showItem('sync') && vaultKind === 'team' && teamspaceStatus?.spaceId && (
          <button
            type="button"
            onClick={() => onSyncTeamspaceNow?.()}
            title={
              teamspaceStatus.error
                ? `${isEn ? 'Sync error' : 'Senkron hatası'}: ${teamspaceStatus.error}`
                : teamspaceStatus.wsConnected
                  ? isEn
                    ? `Live WebSocket connected (${teamspaceStatus.host || ''}) · Click to sync`
                    : `Canlı WebSocket bağlı (${teamspaceStatus.host || ''}) · Senkronize etmek için tıklayın`
                  : isEn
                    ? 'Teamspace connected · Click to sync now'
                    : 'Teamspace bağlı · Şimdi senkronize edin'
            }
            className={`inline-flex items-center gap-1.5 px-1.5 h-[22px] hover:bg-[var(--vsc-hover)] transition cursor-pointer ${
              teamspaceStatus.error
                ? 'text-[var(--crimson)]'
                : teamspaceStatus.wsConnected
                  ? 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {teamspaceStatus.syncing ? (
              <RefreshCw size={10.5} className="animate-spin text-[var(--accent)]" />
            ) : teamspaceStatus.error ? (
              <CloudOff size={10.5} />
            ) : (
              <>
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    teamspaceStatus.wsConnected
                      ? 'bg-[var(--sage)]'
                      : 'bg-[var(--ochre)]'
                  }`}
                />
                <Cloud size={10.5} />
              </>
            )}
            <span>
              {teamspaceStatus.syncing
                ? isEn
                  ? 'Syncing…'
                  : 'Senkron…'
                : teamspaceStatus.error
                  ? isEn
                    ? 'Offline'
                    : 'Çevrimdışı'
                  : `${teamspaceStatus.wsConnected ? (isEn ? 'Live' : 'Canlı') : 'Sync'} · ${formatTeamspaceRev(teamspaceStatus.rev)}`}
            </span>
            {(teamspaceStatus.peers?.length || 0) > 1 && (
              <span className="text-[10px] text-[var(--sage)] font-medium">
                · {teamspaceStatus.peers!.length} {isEn ? 'online' : 'çevrimiçi'}
              </span>
            )}
            {(teamspaceStatus.conflictCount || 0) > 0 && (
              <span className="text-[10px] text-[var(--ochre)] font-medium">
                · {teamspaceStatus.conflictCount} {isEn ? 'conflict' : 'çakışma'}
              </span>
            )}
          </button>
        )}

        {showItem('counts') && (
          <>
            <span className="inline-flex items-center gap-1" title={t('status.totalNotes')}>
              <FileText size={11} />
              <span>{noteCount}</span>
            </span>

            <span className="inline-flex items-center gap-1" title={t('status.totalBases')}>
              <Database size={11} />
              <span>{baseCount}</span>
            </span>
          </>
        )}

        {showItem('brokenLinks') && (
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
        )}
      </div>

      {/* Center Breadcrumbs Path */}
      {showItem('breadcrumbs') && breadcrumbSegments.length > 0 && (
        <div
          aria-label="Breadcrumbs"
          title={breadcrumbSegments.join(' › ')}
          className="flex-1 min-w-0 flex items-center gap-1 pl-2.5 pr-2 mx-1.5 border-l border-[var(--vsc-border)] overflow-hidden text-[11px] text-[var(--text-muted)]"
        >
          {breadcrumbSegments.map((seg, i) => (
            <React.Fragment key={`${seg}-${i}`}>
              {i > 0 && <ChevronRight size={10} className="opacity-50 shrink-0" />}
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

      {/* Right VS Code Status Items */}
      <div className="flex items-center gap-3 shrink-0 ml-auto">
        {showItem('wordCount') && activeWordCount !== undefined && readingMinutes !== null && (
          <span title={t('status.wordCountTooltip')}>
            {t('status.wordCount', { words: activeWordCount, min: readingMinutes })}
          </span>
        )}
        {showItem('viewLabel') && activeViewLabel && <span>{activeViewLabel}</span>}
        {showItem('encoding') && <span className="opacity-75">UTF-8</span>}
        {onToggleItem && (
          <button
            type="button"
            onClick={openFooterMenu}
            title={isEn ? 'Customize Footer' : 'Alt Çubuğu Özelleştir'}
            className="inline-flex items-center justify-center w-4 h-4 rounded hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <SlidersHorizontal size={10} />
          </button>
        )}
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

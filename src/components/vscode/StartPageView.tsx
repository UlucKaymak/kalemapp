import React, { useEffect, useMemo, useState } from 'react';
import type {
  JoinTeamspaceResult,
  NoteSummary,
  TeamspaceSyncStatus,
  VaultKind,
} from '@shared/types';
import type { CmdNAction } from '@/lib/interfacePrefs';
import type { NoteTemplate } from '@/lib/noteTemplates';
import type { SettingsCategory } from '@/components/vscode/SettingsView';
import { useI18n } from '@/lib/i18n';
import { AppIcon } from '@/components/common/AppIcon';
import { KalemLogo } from '@/components/common/KalemLogo';
import { JoinTeamspaceModal } from '@/components/common/JoinTeamspaceModal';
import {
  ArrowUpRight,
  Clock,
  FolderOpen,
  HardDrive,
  LayoutDashboard,
  Link2,
  Network,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  SquarePen,
  TableProperties,
  Users,
} from 'lucide-react';

interface StartPageViewProps {
  notes: NoteSummary[];
  quickTemplates: NoteTemplate[];
  cmdNAction: CmdNAction;
  vaultName?: string;
  vaultKind?: VaultKind;
  teamName?: string;
  memberCount?: number;
  teamspaceStatus?: TeamspaceSyncStatus | null;
  compact?: boolean;
  shortcutsEnabled?: boolean;
  onNewNote: () => void;
  onNewBase: () => void;
  onNewCanvas: () => void;
  onOpenGraph: () => void;
  onQuickOpen: () => void;
  onOpenFile: () => void;
  onOpenNote: (noteId: string) => void;
  onCreateFromTemplate: (templateId: string) => void;
  onOpenMembers?: () => void;
  onJoinTeamspaceById?: (
    input: string,
    inviteCode?: string
  ) => Promise<JoinTeamspaceResult>;
  onOpenSettings: (section?: SettingsCategory) => void;
}

function formatRelativeTime(timestamp: number, isEn: boolean): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return isEn ? 'Just now' : 'Az önce';
  if (diffMin < 60) return isEn ? `${diffMin}m ago` : `${diffMin} dk önce`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return isEn ? `${diffHr}h ago` : `${diffHr} sa önce`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return isEn ? 'Yesterday' : 'Dün';
  if (diffDay < 7) return isEn ? `${diffDay}d ago` : `${diffDay} gün önce`;
  return new Date(timestamp).toLocaleDateString(isEn ? 'en-US' : 'tr-TR', {
    month: 'short',
    day: 'numeric',
  });
}

export const StartPageView: React.FC<StartPageViewProps> = ({
  notes,
  quickTemplates,
  cmdNAction,
  vaultName,
  vaultKind = 'personal',
  teamName,
  memberCount = 0,
  teamspaceStatus = null,
  compact = false,
  shortcutsEnabled = true,
  onNewNote,
  onNewBase,
  onNewCanvas,
  onOpenGraph,
  onQuickOpen,
  onOpenFile,
  onOpenNote,
  onCreateFromTemplate,
  onOpenMembers,
  onJoinTeamspaceById,
  onOpenSettings,
}) => {
  const { t, locale } = useI18n();
  const isEn = locale === 'en';
  const [joinModalOpen, setJoinModalOpen] = useState(false);

  // Quick-launch shortcuts on Start Screen: 1 = New Page, 2 = New Canvas, 3 = New Base
  useEffect(() => {
    if (!shortcutsEnabled || joinModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey ||
        e.repeat ||
        e.isComposing
      ) {
        return;
      }
      const target =
        (e.target as HTMLElement | null) ||
        (document.activeElement as HTMLElement | null);
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('[role="dialog"], [role="menu"], .ProseMirror'))
      ) {
        return;
      }

      if (e.key === '1' || e.code === 'Digit1' || e.code === 'Numpad1') {
        e.preventDefault();
        onNewNote();
      } else if (e.key === '2' || e.code === 'Digit2' || e.code === 'Numpad2') {
        e.preventDefault();
        onNewCanvas();
      } else if (e.key === '3' || e.code === 'Digit3' || e.code === 'Numpad3') {
        e.preventDefault();
        onNewBase();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutsEnabled, joinModalOpen, onNewNote, onNewCanvas, onNewBase]);

  const recentNotes = useMemo(() => {
    return [...notes]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, compact ? 3 : 4);
  }, [notes, compact]);

  const cmdNLabel = useMemo(() => {
    if (cmdNAction === 'home') return isEn ? 'Start Page' : 'Başlangıç';
    if (cmdNAction === 'canvas') return isEn ? 'New Canvas' : 'Yeni Canvas';
    return isEn ? 'New Note' : 'Yeni Not';
  }, [cmdNAction, isEn]);

  const isTeam = vaultKind === 'team';
  const onlineCount = teamspaceStatus?.peers?.length || 0;
  const isLiveConnected = Boolean(teamspaceStatus?.spaceId && teamspaceStatus.wsConnected);
  const workspaceTitle = (isTeam && teamName?.trim()) || vaultName || 'Kalemlique';

  return (
    <div className="relative flex-1 h-full min-w-0 overflow-y-auto select-none bg-[var(--vsc-editor-bg)]">
      <div
        className={`relative min-h-full w-full mx-auto flex flex-col justify-center ${
          compact ? 'max-w-[520px] px-5 py-8' : 'max-w-[660px] px-7 py-10'
        }`}
      >
        {/* Corporate Brand & Active Workspace Header */}
        <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
          <button
            type="button"
            onClick={() => onOpenSettings('about')}
            title={isEn ? 'About Kalemlique' : 'Kalemlique Hakkında'}
            className="group flex items-center gap-2.5 text-left cursor-pointer focus:outline-none"
          >
            <KalemLogo size={compact ? 26 : 30} />
            <div className="min-w-0">
              <div className="text-[14.5px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors leading-tight">
                Kalemlique
              </div>
              <div className="text-[11px] text-[var(--text-muted)] leading-tight mt-0.5">
                {isEn
                  ? 'Local-First Collaborative Workspace'
                  : 'Local-First Collaborative Workspace'}
              </div>
            </div>
          </button>

          {vaultName && (
            <button
              type="button"
              onClick={() => onOpenSettings('vaults')}
              title={
                isEn
                  ? 'Manage Vaults & Teamspaces'
                  : 'Vault ve Teamspace ayarlarını yönetin'
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/80 hover:bg-[var(--vsc-elevated)] hover:border-[var(--vsc-border-strong)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer max-w-[240px]"
            >
              {isTeam ? (
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    isLiveConnected
                      ? 'bg-[var(--sage)]'
                      : teamspaceStatus?.spaceId
                        ? 'bg-[var(--ochre)]'
                        : 'bg-[var(--accent)]'
                  }`}
                />
              ) : (
                <HardDrive size={11} className="text-[var(--text-muted)] shrink-0" />
              )}
              <span className="font-medium truncate">{workspaceTitle}</span>
              <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                ·{' '}
                {isTeam
                  ? isLiveConnected
                    ? isEn
                      ? 'Live'
                      : 'Canlı'
                    : 'Teamspace'
                  : isEn
                    ? 'Local'
                    : 'Yerel'}
              </span>
            </button>
          )}
        </div>

        {/* Spotlight Quick-Open Bar */}
        <button
          type="button"
          onClick={onQuickOpen}
          className="group w-full flex items-center justify-between gap-3 px-4 py-2.5 mb-5 rounded-md border border-[var(--vsc-border-strong)]/70 bg-[var(--vsc-sidebar-bg)]/85 hover:bg-[var(--vsc-elevated)] hover:border-[var(--vsc-border-strong)] transition-all cursor-pointer text-left"
          style={{ boxShadow: 'var(--shadow-sm)' }}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Search
              size={15}
              strokeWidth={1.8}
              className="text-[var(--text-muted)] group-hover:text-[var(--accent)] transition-colors shrink-0"
            />
            <span className="text-[13px] text-[var(--text-muted)] group-hover:text-[var(--text-secondary)] truncate transition-colors">
              {isEn
                ? 'Search notes, bases, or jump to any file…'
                : "Notlarda, Base'lerde ara veya bir dosyaya git…"}
            </span>
          </span>
          <kbd className="shrink-0 text-[11px] font-mono-code px-2 py-0.5 rounded-md bg-[var(--vsc-subtle)] border border-[var(--vsc-border)] text-[var(--text-secondary)]">
            ⌘ P
          </kbd>
        </button>

        {/* Primary Creation Bento Grid */}
        <div
          className={`grid gap-2.5 ${
            compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-3'
          }`}
        >
          {/* New Note Card */}
          <button
            type="button"
            onClick={onNewNote}
            className="group relative flex flex-col justify-between p-4 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/75 hover:bg-[var(--vsc-elevated)] hover:border-[var(--accent)]/45 transition-all cursor-pointer text-left"
          >
            <div className="flex items-start justify-between gap-2 mb-3">
              <span className="w-9 h-9 rounded-md flex items-center justify-center bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]/50 group-hover:scale-[1.03] transition-transform">
                <SquarePen size={17} strokeWidth={1.8} />
              </span>
              <kbd className="text-[10.5px] font-mono-code min-w-[22px] text-center px-1.5 py-0.5 rounded-md bg-[var(--vsc-subtle)] text-[var(--text-secondary)] border border-[var(--vsc-border)] group-hover:border-[var(--accent)]/40 group-hover:text-[var(--accent)] transition-colors">
                1
              </kbd>
            </div>
            <div>
              <div className="text-[13.5px] font-semibold text-[var(--text-primary)] flex items-center justify-between gap-1">
                <span>{t('empty.newNote')}</span>
                <ArrowUpRight
                  size={13}
                  className="text-[var(--text-muted)] opacity-0 -translate-x-0.5 group-hover:opacity-100 group-hover:translate-x-0 transition-all"
                />
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5 line-clamp-1">
                {isEn ? 'Markdown page & blocks' : 'Markdown sayfa ve bloklar'}
              </div>
            </div>
          </button>

          {/* New Canvas Card */}
          <button
            type="button"
            onClick={onNewCanvas}
            className="group relative flex flex-col justify-between p-4 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/75 hover:bg-[var(--vsc-elevated)] hover:border-[var(--accent)]/45 transition-all cursor-pointer text-left"
          >
            <div className="flex items-start justify-between gap-2 mb-3">
              <span className="w-9 h-9 rounded-md flex items-center justify-center bg-[var(--vsc-subtle)]/90 text-[var(--text-secondary)] group-hover:text-[var(--accent)] group-hover:bg-[var(--accent-soft)] border border-[var(--vsc-border)] transition-colors">
                <LayoutDashboard size={17} strokeWidth={1.8} />
              </span>
              <kbd className="text-[10.5px] font-mono-code min-w-[22px] text-center px-1.5 py-0.5 rounded-md bg-[var(--vsc-subtle)] text-[var(--text-secondary)] border border-[var(--vsc-border)] group-hover:border-[var(--accent)]/40 group-hover:text-[var(--accent)] transition-colors">
                2
              </kbd>
            </div>
            <div>
              <div className="text-[13.5px] font-semibold text-[var(--text-primary)] flex items-center justify-between gap-1">
                <span>{t('empty.newCanvas')}</span>
                <ArrowUpRight
                  size={13}
                  className="text-[var(--text-muted)] opacity-0 -translate-x-0.5 group-hover:opacity-100 group-hover:translate-x-0 transition-all"
                />
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5 line-clamp-1">
                {isEn ? 'Infinite visual board' : 'Sonsuz görsel pano'}
              </div>
            </div>
          </button>

          {/* New Base Card */}
          <button
            type="button"
            onClick={onNewBase}
            className="group relative flex flex-col justify-between p-4 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/75 hover:bg-[var(--vsc-elevated)] hover:border-[var(--accent)]/45 transition-all cursor-pointer text-left"
          >
            <div className="flex items-start justify-between gap-2 mb-3">
              <span className="w-9 h-9 rounded-md flex items-center justify-center bg-[var(--vsc-subtle)]/90 text-[var(--text-secondary)] group-hover:text-[var(--accent)] group-hover:bg-[var(--accent-soft)] border border-[var(--vsc-border)] transition-colors">
                <TableProperties size={17} strokeWidth={1.8} />
              </span>
              <kbd className="text-[10.5px] font-mono-code min-w-[22px] text-center px-1.5 py-0.5 rounded-md bg-[var(--vsc-subtle)] text-[var(--text-secondary)] border border-[var(--vsc-border)] group-hover:border-[var(--accent)]/40 group-hover:text-[var(--accent)] transition-colors">
                3
              </kbd>
            </div>
            <div>
              <div className="text-[13.5px] font-semibold text-[var(--text-primary)] flex items-center justify-between gap-1">
                <span>{t('empty.newBase')}</span>
                <ArrowUpRight
                  size={13}
                  className="text-[var(--text-muted)] opacity-0 -translate-x-0.5 group-hover:opacity-100 group-hover:translate-x-0 transition-all"
                />
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5 line-clamp-1">
                {isEn ? 'Table, board & views' : 'Tablo, pano ve görünümler'}
              </div>
            </div>
          </button>
        </div>

        {/* Local-First Collaboration Bar */}
        <div className="mt-4 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60 px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded-md bg-[var(--accent-soft)]/80 text-[var(--accent)] border border-[var(--accent-border)]/40 flex items-center justify-center shrink-0">
              {isTeam ? <Users size={13.5} /> : <ShieldCheck size={13.5} />}
            </span>
            <div className="min-w-0">
              <div className="text-[12px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5 flex-wrap">
                <span className="truncate">
                  {isTeam
                    ? workspaceTitle
                    : isEn
                      ? 'Local-First Teamspaces'
                      : 'Yerel Öncelikli Teamspaces'}
                </span>
                {isTeam && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                      isLiveConnected
                        ? 'bg-[var(--sage)]/15 text-[var(--sage)]'
                        : 'bg-[var(--vsc-subtle)] text-[var(--text-muted)]'
                    }`}
                  >
                    {isLiveConnected
                      ? isEn
                        ? `Live CRDT${onlineCount > 0 ? ` · ${onlineCount} online` : ''}`
                        : `Canlı CRDT${onlineCount > 0 ? ` · ${onlineCount} çevrimiçi` : ''}`
                      : isEn
                        ? `${memberCount} member${memberCount === 1 ? '' : 's'}`
                        : `${memberCount} üye`}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] truncate">
                {isTeam
                  ? isEn
                    ? 'Disk-native files synchronized with Yjs CRDT, Ed25519 identity & RBAC.'
                    : 'Disk tabanlı dosyalar; Yjs CRDT, Ed25519 kimlik ve RBAC ile senkronize.'
                  : isEn
                    ? 'Real-time CRDT collaboration & self-hostable sync — your files stay on disk.'
                    : 'Gerçek zamanlı CRDT ekip iş birliği ve self-host senkronizasyon — verileriniz diskte kalır.'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isTeam ? (
              <>
                {onOpenMembers && (
                  <button
                    type="button"
                    onClick={onOpenMembers}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11px] font-medium text-[var(--text-primary)] transition cursor-pointer"
                  >
                    <Users size={11.5} />
                    <span>{isEn ? 'Members' : 'Üyeler'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenSettings('vaults')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--vsc-border)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
                >
                  <span>{isEn ? 'Manage' : 'Yönet'}</span>
                </button>
              </>
            ) : (
              <>
                {onJoinTeamspaceById && (
                  <button
                    type="button"
                    onClick={() => setJoinModalOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--accent)]/45 bg-[var(--accent-soft)]/50 hover:bg-[var(--accent-soft)] text-[11px] font-medium text-[var(--accent)] transition cursor-pointer"
                  >
                    <Link2 size={11} />
                    <span>{isEn ? 'Join Teamspace' : 'Teamspace’e Katıl'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenSettings('vaults')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
                >
                  <span>{isEn ? 'Vaults' : 'Vaultlar'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Templates Strip */}
        {quickTemplates.length > 0 && (
          <div className="mt-6">
            <div className="flex items-center justify-between mb-2.5 px-0.5">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                {isEn ? 'Templates' : 'Şablonlar'}
              </span>
              <button
                type="button"
                onClick={() => onOpenSettings('templates')}
                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
              >
                {isEn ? 'Manage' : 'Yönet'}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {quickTemplates.slice(0, 6).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onCreateFromTemplate(tpl.id)}
                  className="group inline-flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60 hover:bg-[var(--vsc-elevated)] hover:border-[var(--accent)]/45 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer"
                >
                  <span className="w-5 h-5 rounded-md flex items-center justify-center bg-[var(--accent-soft)] text-[var(--accent)] shrink-0">
                    <AppIcon
                      icon={tpl.icon}
                      fallback="file-text"
                      size={12}
                    />
                  </span>
                  <span className="truncate max-w-[170px] font-medium">
                    {tpl.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Recent Notes */}
        {recentNotes.length > 0 && (
          <div className="mt-6">
            <div className="flex items-center justify-between mb-2 px-0.5">
              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                <Clock size={11} />
                <span>{isEn ? 'Recent Notes' : 'Son Notlar'}</span>
              </span>
              <button
                type="button"
                onClick={onOpenGraph}
                className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
              >
                <Network size={11} />
                <span>{t('empty.graphView')}</span>
                <kbd className="text-[10px] font-mono-code px-1 py-0.2 rounded bg-[var(--vsc-subtle)] text-[var(--text-secondary)]">
                  ⌘G
                </kbd>
              </button>
            </div>
            <div
              className={`grid gap-1.5 ${
                compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
              }`}
            >
              {recentNotes.map((note) => (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => onOpenNote(note.id)}
                  className="group flex items-center gap-2.5 px-3 py-2 rounded-md border border-transparent hover:border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/45 hover:bg-[var(--vsc-hover)] transition-all cursor-pointer text-left min-w-0"
                >
                  <span className="w-6 h-6 rounded-md flex items-center justify-center bg-[var(--vsc-subtle)]/75 text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] shrink-0">
                    <AppIcon icon={note.icon} fallback="file-text" size={13} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                      {note.title}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate flex items-center gap-1.5">
                      {note.folder && (
                        <>
                          <span className="truncate">{note.folder}</span>
                          <span>·</span>
                        </>
                      )}
                      <span className="shrink-0">
                        {formatRelativeTime(note.updatedAt, isEn)}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Quiet Footer Utility Bar */}
        <div className="mt-7 pt-3.5 border-t border-[var(--vsc-border)]/70 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[var(--text-muted)]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenGraph}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] transition cursor-pointer"
            >
              <Network size={12.5} />
              <span>{t('empty.graphView')}</span>
              <kbd className="text-[10px] font-mono-code text-[var(--text-muted)] ml-0.5">
                ⌘G
              </kbd>
            </button>
            <button
              type="button"
              onClick={onOpenFile}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] transition cursor-pointer"
            >
              <FolderOpen size={12.5} />
              <span>{isEn ? 'Open file' : 'Dosya aç'}</span>
              <kbd className="text-[10px] font-mono-code text-[var(--text-muted)] ml-0.5">
                ⌘O
              </kbd>
            </button>
            <button
              type="button"
              onClick={() => onOpenSettings('workbench')}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] transition cursor-pointer"
            >
              <Settings size={12.5} />
              <span>{t('settings.title')}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onOpenSettings('interface')}
            title={
              isEn
                ? 'Change what ⌘N opens in Settings'
                : '⌘N kısayolunun ne açacağını Ayarlardan değiştirin'
            }
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <SlidersHorizontal size={11.5} />
            <span className="font-mono-code text-[10.5px]">⌘N</span>
            <span>→ {cmdNLabel}</span>
          </button>
        </div>
      </div>

      {onJoinTeamspaceById && (
        <JoinTeamspaceModal
          open={joinModalOpen}
          locale={locale}
          onClose={() => setJoinModalOpen(false)}
          onJoinTeamspaceById={onJoinTeamspaceById}
        />
      )}
    </div>
  );
};

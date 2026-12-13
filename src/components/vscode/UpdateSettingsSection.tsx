import React, { useMemo, useState } from 'react';
import type {
  AppBuildInfo,
  ResolvedLocale,
  UpdateApplyOptions,
  UpdateApplyResult,
  UpdateCheckResult,
  UpdateProgressEvent,
} from '@shared/types';
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  RefreshCw,
  RotateCw,
  Terminal,
} from 'lucide-react';

interface UpdateSettingsSectionProps {
  locale: ResolvedLocale;
  buildInfo: AppBuildInfo | null;
  updateCheck: UpdateCheckResult | null;
  checkingUpdates: boolean;
  applyingUpdate: boolean;
  updateProgress: UpdateProgressEvent | null;
  updateLogs: string[];
  lastApplyResult: UpdateApplyResult | null;
  autoCheckUpdates: boolean;
  onToggleAutoCheckUpdates: () => void;
  onCheckForUpdates: () => void | Promise<unknown>;
  onApplyUpdate: (options?: UpdateApplyOptions) => void | Promise<unknown>;
  onRelaunchApp: () => void | Promise<unknown>;
  onOpenExternalUrl: (url: string) => void | Promise<unknown>;
}

function formatShortDate(iso: string, locale: ResolvedLocale): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(locale === 'en' ? 'en-US' : 'tr-TR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(val >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export const UpdateSettingsSection: React.FC<UpdateSettingsSectionProps> = ({
  locale,
  buildInfo,
  updateCheck,
  checkingUpdates,
  applyingUpdate,
  updateProgress,
  updateLogs,
  lastApplyResult,
  autoCheckUpdates,
  onToggleAutoCheckUpdates,
  onCheckForUpdates,
  onApplyUpdate,
  onRelaunchApp,
  onOpenExternalUrl,
}) => {
  const isEn = locale === 'en';
  const [copiedSha, setCopiedSha] = useState(false);
  const [stashLocalChanges, setStashLocalChanges] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  const effectiveInfo = updateCheck?.current ?? buildInfo;
  const repoUrl = effectiveInfo?.repoUrl || 'https://github.com/UlucKaymak/kalemapp';
  const commitUrl =
    effectiveInfo && effectiveInfo.commitHash && effectiveInfo.commitHash !== 'unknown'
      ? `${repoUrl}/commit/${effectiveInfo.commitHash}`
      : repoUrl;

  const copyCommitHash = async () => {
    const sha = effectiveInfo?.commitHash;
    if (!sha || sha === 'unknown') return;
    try {
      await navigator.clipboard.writeText(sha);
      setCopiedSha(true);
      window.setTimeout(() => setCopiedSha(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const canApplyGitUpdate =
    effectiveInfo?.updateMode === 'git' &&
    (updateCheck?.status === 'update-available' ||
      (updateCheck?.status === 'diverged' && (updateCheck?.behindBy ?? 0) > 0));

  const recommendedAsset = updateCheck?.latestRelease?.recommendedAsset ?? null;
  const isDirtyBlocked = lastApplyResult?.error === 'DIRTY_WORKTREE';
  const readyToRestart = Boolean(lastApplyResult?.ok && lastApplyResult.requiresRestart);

  const stageLabel = useMemo(() => {
    const stage = updateProgress?.stage;
    if (!stage || stage === 'idle') return '';
    const map: Record<string, { tr: string; en: string }> = {
      checking: { tr: 'Git durumu denetleniyor…', en: 'Checking Git status…' },
      stashing: { tr: 'Yerel değişiklikler saklanıyor…', en: 'Stashing local changes…' },
      fetching: { tr: "GitHub'dan son commit'ler alınıyor…", en: 'Fetching from GitHub…' },
      pulling: { tr: 'Yeni değişiklikler çekiliyor…', en: 'Pulling changes…' },
      installing: { tr: 'Bağımlılıklar güncelleniyor…', en: 'Installing dependencies…' },
      building: { tr: 'Kalem yeniden derleniyor…', en: 'Rebuilding Kalem…' },
      downloading: { tr: 'Güncelleme paketi indiriliyor…', en: 'Downloading release…' },
      ready: { tr: 'Güncelleme tamamlandı', en: 'Update ready' },
      error: { tr: 'Güncelleme başarısız oldu', en: 'Update failed' },
    };
    return (map[stage]?.[locale] || updateProgress?.message || '');
  }, [locale, updateProgress]);

  const statusMeta = useMemo(() => {
    if (readyToRestart) {
      return {
        tone: 'success' as const,
        title: isEn ? 'Update installed — restart required' : 'Güncelleme kuruldu — yeniden başlatma gerekli',
        subtitle: isEn
          ? `Updated to commit ${lastApplyResult?.newShortHash || ''}. Restart Kalem to load the new build.`
          : `${lastApplyResult?.newShortHash || ''} commit'ine güncellendi. Yeni sürümü yüklemek için Kalem'i yeniden başlatın.`,
      };
    }
    if (checkingUpdates) {
      return {
        tone: 'neutral' as const,
        title: isEn ? 'Checking GitHub for updates…' : "GitHub'da güncellemeler denetleniyor…",
        subtitle: `${effectiveInfo?.repoOwner || 'UlucKaymak'}/${effectiveInfo?.repoName || 'kalemapp'} · ${effectiveInfo?.branch || 'main'}`,
      };
    }
    if (!updateCheck) {
      return {
        tone: 'neutral' as const,
        title: isEn ? 'GitHub Self-Update System' : 'GitHub Otomatik Güncelleme Sistemi',
        subtitle: isEn
          ? 'Check GitHub to compare your current commit against the latest branch updates.'
          : "Mevcut commit'inizi GitHub üzerindeki en güncel sürümle karşılaştırmak için denetleyin.",
      };
    }
    if (updateCheck.status === 'up-to-date') {
      return {
        tone: 'success' as const,
        title: isEn ? 'Kalem is up to date' : 'Kalem güncel',
        subtitle: isEn
          ? `Your build matches GitHub ${updateCheck.branch} (${updateCheck.latestCommit?.shortHash || effectiveInfo?.shortHash || '—'}).`
          : `Mevcut derleme GitHub ${updateCheck.branch} dalıyla eşleşiyor (${updateCheck.latestCommit?.shortHash || effectiveInfo?.shortHash || '—'}).`,
      };
    }
    if (updateCheck.status === 'update-available') {
      const count = updateCheck.behindBy || updateCheck.incomingCommits.length || 1;
      return {
        tone: 'accent' as const,
        title: isEn
          ? `Update available (${count} new ${count === 1 ? 'commit' : 'commits'})`
          : `Yeni güncelleme mevcut (${count} yeni commit)`,
        subtitle: updateCheck.latestCommit
          ? `${updateCheck.latestCommit.shortHash} — ${updateCheck.latestCommit.message}`
          : updateCheck.latestRelease?.tagName || '',
      };
    }
    if (updateCheck.status === 'ahead') {
      return {
        tone: 'neutral' as const,
        title: isEn
          ? `Ahead of GitHub by ${updateCheck.aheadBy} ${updateCheck.aheadBy === 1 ? 'commit' : 'commits'}`
          : `GitHub'dan ${updateCheck.aheadBy} commit ileridesiniz`,
        subtitle: isEn
          ? 'Your local workspace has newer commits that have not been pushed yet.'
          : 'Yerel çalışma alanınızda henüz GitHub’a gönderilmemiş yeni commit’ler var.',
      };
    }
    if (updateCheck.status === 'diverged') {
      return {
        tone: 'warning' as const,
        title: isEn
          ? `Branch diverged (+${updateCheck.aheadBy} local / -${updateCheck.behindBy} remote)`
          : `Dal ayrıştı (+${updateCheck.aheadBy} yerel / -${updateCheck.behindBy} uzak)`,
        subtitle: isEn
          ? 'Both your local repo and GitHub have different commits. Fast-forward pull may require manual merge.'
          : 'Hem yerelde hem GitHub’da farklı commit’ler bulunuyor. Hızlı güncelleme için manuel birleştirme gerekebilir.',
      };
    }
    return {
      tone: 'error' as const,
      title: isEn ? 'Could not check for updates' : 'Güncellemeler denetlenemedi',
      subtitle: updateCheck.error || (isEn ? 'Network or GitHub API error.' : 'Ağ veya GitHub API hatası.'),
    };
  }, [readyToRestart, lastApplyResult, checkingUpdates, updateCheck, effectiveInfo, isEn]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--vsc-border)] pb-2">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
          <RefreshCw size={14} className="text-[var(--accent)]" />
          <span>{isEn ? 'GitHub Updates & Build Info' : 'GitHub Güncellemeleri & Derleme Bilgisi'}</span>
        </h2>
        <button
          type="button"
          onClick={() => onOpenExternalUrl(repoUrl)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
        >
          <span>{effectiveInfo ? `${effectiveInfo.repoOwner}/${effectiveInfo.repoName}` : 'GitHub'}</span>
          <ExternalLink size={11} />
        </button>
      </div>

      {/* Status & Self-Update Action Card */}
      <div
        className={`p-4 rounded-lg border space-y-3.5 ${
          statusMeta.tone === 'accent'
            ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)]/35'
            : statusMeta.tone === 'success'
              ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
              : statusMeta.tone === 'warning'
                ? 'border-amber-500/40 bg-amber-500/[0.06]'
                : statusMeta.tone === 'error'
                  ? 'border-rose-500/40 bg-rose-500/[0.06]'
                  : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/70'
        }`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="mt-0.5 shrink-0">
              {checkingUpdates || applyingUpdate ? (
                <Loader2 size={16} className="animate-spin text-[var(--accent)]" />
              ) : statusMeta.tone === 'success' ? (
                <CheckCircle2 size={16} className="text-emerald-500" />
              ) : statusMeta.tone === 'accent' ? (
                <ArrowUpCircle size={16} className="text-[var(--accent)]" />
              ) : statusMeta.tone === 'warning' || statusMeta.tone === 'error' ? (
                <AlertTriangle
                  size={16}
                  className={statusMeta.tone === 'error' ? 'text-rose-500' : 'text-amber-500'}
                />
              ) : (
                <RefreshCw size={15} className="text-[var(--text-muted)]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                {statusMeta.title}
              </div>
              {statusMeta.subtitle && (
                <div className="text-[11.5px] text-[var(--text-secondary)] mt-0.5 break-words">
                  {statusMeta.subtitle}
                </div>
              )}
              {updateCheck?.checkedAt && !checkingUpdates && (
                <div className="text-[10.5px] text-[var(--text-muted)] mt-1">
                  {isEn ? 'Last checked:' : 'Son kontrol:'}{' '}
                  {formatShortDate(new Date(updateCheck.checkedAt).toISOString(), locale)}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            {readyToRestart ? (
              <button
                type="button"
                onClick={() => onRelaunchApp()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium hover:opacity-90 transition cursor-pointer"
              >
                <RotateCw size={13} />
                <span>{isEn ? 'Restart Kalem Now' : "Kalem'i Şimdi Yeniden Başlat"}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={checkingUpdates || applyingUpdate}
                  onClick={() => onCheckForUpdates()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-xs font-medium text-[var(--text-primary)] disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
                >
                  <RefreshCw size={12} className={checkingUpdates ? 'animate-spin' : ''} />
                  <span>{isEn ? 'Check for Updates' : 'Güncellemeleri Denetle'}</span>
                </button>

                {canApplyGitUpdate && (
                  <button
                    type="button"
                    disabled={applyingUpdate || checkingUpdates}
                    onClick={() => onApplyUpdate({ stashLocalChanges })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
                  >
                    <Download size={12} />
                    <span>
                      {isEn ? 'Update & Rebuild' : "GitHub'dan Güncelle"}
                    </span>
                  </button>
                )}

                {effectiveInfo?.updateMode === 'release' &&
                  updateCheck?.status === 'update-available' && (
                    <button
                      type="button"
                      disabled={applyingUpdate || checkingUpdates}
                      onClick={() =>
                        recommendedAsset
                          ? onApplyUpdate({
                              assetUrl: recommendedAsset.downloadUrl,
                              assetName: recommendedAsset.name,
                            })
                          : onOpenExternalUrl(
                              updateCheck.latestRelease?.htmlUrl || `${repoUrl}/releases`
                            )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
                    >
                      <Download size={12} />
                      <span>
                        {recommendedAsset
                          ? isEn
                            ? `Download (${formatBytes(recommendedAsset.size)})`
                            : `İndir (${formatBytes(recommendedAsset.size)})`
                          : isEn
                            ? 'Open on GitHub'
                            : "GitHub'da Aç"}
                      </span>
                    </button>
                  )}
              </>
            )}
          </div>
        </div>

        {/* Dirty worktree warning + safe auto-stash option in Git mode */}
        {effectiveInfo?.updateMode === 'git' &&
          (effectiveInfo.dirty || isDirtyBlocked) &&
          !readyToRestart && (
            <div className="p-2.5 rounded-md border border-amber-500/35 bg-amber-500/[0.08] space-y-2">
              <div className="flex items-start gap-2 text-[11.5px] text-[var(--text-primary)]">
                <AlertTriangle size={14} className="text-amber-500 shrink-0 mt-0.5" />
                <span>
                  {isEn
                    ? 'You have uncommitted local changes in this workspace. Commit them first or enable automatic stash before pulling from GitHub.'
                    : 'Bu çalışma alanında commit edilmemiş yerel değişiklikler bulunuyor. GitHub’dan güncellemeden önce commit edebilir veya otomatik saklama (git stash) seçeneğini açabilirsiniz.'}
                </span>
              </div>
              <label className="inline-flex items-center gap-2 text-[11.5px] text-[var(--text-secondary)] cursor-pointer select-none pl-5">
                <input
                  type="checkbox"
                  checked={stashLocalChanges}
                  onChange={(e) => setStashLocalChanges(e.target.checked)}
                  className="accent-[var(--accent)] rounded cursor-pointer"
                />
                <span>
                  {isEn
                    ? 'Automatically stash local changes before updating (git stash)'
                    : 'Güncellemeden önce yerel değişiklikleri otomatik sakla (git stash)'}
                </span>
              </label>
            </div>
          )}

        {/* Apply error message (non-dirty) */}
        {lastApplyResult && !lastApplyResult.ok && !isDirtyBlocked && (
          <div className="p-2.5 rounded-md border border-rose-500/35 bg-rose-500/[0.08] text-[11.5px] text-[var(--text-primary)] font-mono break-words">
            {lastApplyResult.error}
          </div>
        )}

        {/* Live Progress Bar */}
        {(applyingUpdate || (updateProgress && updateProgress.stage !== 'idle')) && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[var(--text-secondary)] truncate">{stageLabel}</span>
              {typeof updateProgress?.percent === 'number' && (
                <span className="font-mono text-[var(--text-muted)] shrink-0">
                  {updateProgress.percent}%
                </span>
              )}
            </div>
            <div className="w-full h-1.5 rounded-full bg-[var(--vsc-border)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                style={{ width: `${Math.max(6, updateProgress?.percent ?? 15)}%` }}
              />
            </div>
          </div>
        )}

        {/* Expandable Update Logs */}
        {updateLogs.length > 0 && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowLogs((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Terminal size={11} />
              <span>
                {showLogs
                  ? isEn
                    ? 'Hide update log'
                    : 'Güncelleme günlüğünü gizle'
                  : isEn
                    ? `Show update log (${updateLogs.length} lines)`
                    : `Güncelleme günlüğünü göster (${updateLogs.length} satır)`}
              </span>
            </button>
            {showLogs && (
              <pre className="mt-2 p-2.5 rounded-md bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[10.5px] font-mono text-[var(--text-secondary)] max-h-40 overflow-y-auto whitespace-pre-wrap break-all">
                {updateLogs.join('\n')}
              </pre>
            )}
          </div>
        )}
      </div>

      {/* Incoming Commits from GitHub */}
      {updateCheck && updateCheck.incomingCommits.length > 0 && (
        <div className="space-y-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {isEn
              ? `Incoming Commits from GitHub (${updateCheck.incomingCommits.length})`
              : `GitHub'dan Gelen Yeni Commit'ler (${updateCheck.incomingCommits.length})`}
          </div>
          <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50 divide-y divide-[var(--vsc-border)] overflow-hidden">
            {updateCheck.incomingCommits.map((commit) => (
              <div
                key={commit.hash}
                className="px-3 py-2 flex items-start justify-between gap-3 hover:bg-[var(--vsc-hover)]/40 transition"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] font-medium text-[var(--text-primary)] truncate">
                    {commit.message}
                  </div>
                  <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5 flex items-center gap-2">
                    <span>{commit.author}</span>
                    {commit.date && (
                      <>
                        <span>·</span>
                        <span>{formatShortDate(commit.date, locale)}</span>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenExternalUrl(commit.url)}
                  title={commit.hash}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border-strong)] font-mono text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)]/60 transition shrink-0 cursor-pointer"
                >
                  <span>{commit.shortHash}</span>
                  <ExternalLink size={9} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Current Build & Commit Metadata Card */}
      <div className="space-y-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {isEn ? 'Current Build & Commit' : 'Mevcut Derleme & Commit'}
        </div>
        <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/70 divide-y divide-[var(--vsc-border)] text-[12px]">
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
            <span className="text-[var(--text-muted)]">
              {isEn ? 'Commit ID' : 'Commit ID'}
            </span>
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                title={effectiveInfo?.commitHash || ''}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border-strong)] font-mono text-[11.5px] text-[var(--text-primary)]"
              >
                <GitCommitHorizontal size={12} className="text-[var(--accent)]" />
                <span>{effectiveInfo?.shortHash || '—'}</span>
              </span>
              {effectiveInfo?.commitHash && effectiveInfo.commitHash !== 'unknown' && (
                <>
                  <button
                    type="button"
                    onClick={copyCommitHash}
                    title={isEn ? 'Copy full commit SHA' : 'Tam commit SHA kopyala'}
                    className="p-1.5 rounded border border-[var(--vsc-border)] hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
                  >
                    {copiedSha ? (
                      <Check size={12} className="text-emerald-500" />
                    ) : (
                      <Copy size={12} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenExternalUrl(commitUrl)}
                    title={isEn ? 'View commit on GitHub' : "Commit'i GitHub'da görüntüle"}
                    className="p-1.5 rounded border border-[var(--vsc-border)] hover:bg-[var(--vsc-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
                  >
                    <ExternalLink size={12} />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
            <span className="text-[var(--text-muted)]">
              {isEn ? 'Version & Branch' : 'Sürüm & Dal (Branch)'}
            </span>
            <div className="flex items-center gap-2 font-mono text-[11.5px] text-[var(--text-primary)]">
              <span>v{effectiveInfo?.version || '0.1.0'}</span>
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[11px] text-[var(--text-secondary)]">
                <GitBranch size={11} />
                <span>{effectiveInfo?.branch || 'main'}</span>
              </span>
              {effectiveInfo?.dirty && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[10.5px] font-sans font-medium">
                  {isEn ? 'modified' : 'değiştirildi'}
                </span>
              )}
            </div>
          </div>

          {effectiveInfo?.commitMessage && (
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
              <span className="text-[var(--text-muted)] shrink-0">
                {isEn ? 'Last Commit' : 'Son Commit'}
              </span>
              <span className="text-[var(--text-secondary)] truncate text-right">
                {effectiveInfo.commitMessage}
              </span>
            </div>
          )}

          {effectiveInfo?.commitDate && (
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
              <span className="text-[var(--text-muted)]">
                {isEn ? 'Commit Date' : 'Commit Tarihi'}
              </span>
              <span className="text-[var(--text-secondary)]">
                {formatShortDate(effectiveInfo.commitDate, locale)}
              </span>
            </div>
          )}

          <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
            <span className="text-[var(--text-muted)]">
              {isEn ? 'Update Channel' : 'Güncelleme Kanalı'}
            </span>
            <span className="text-[11.5px] text-[var(--text-secondary)]">
              {effectiveInfo?.updateMode === 'git'
                ? isEn
                  ? 'GitHub Source Sync (git pull + auto rebuild)'
                  : 'GitHub Kaynak Senkronizasyonu (git pull + otomatik derleme)'
                : isEn
                  ? 'GitHub Releases'
                  : 'GitHub Sürümleri (Releases)'}
            </span>
          </div>
        </div>
      </div>

      {/* Automatic Update Check Preference */}
      <div className="flex items-center justify-between gap-4 p-3 rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/70">
        <div className="min-w-0">
          <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
            {isEn
              ? 'Check for GitHub updates on startup'
              : 'Açılışta GitHub güncellemelerini otomatik kontrol et'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {isEn
              ? 'Silently checks GitHub when Kalem launches and shows a badge in Settings when new commits arrive.'
              : 'Kalem açıldığında GitHub’ı sessizce kontrol eder ve yeni commit varsa Ayarlar’da bildirim rozeti gösterir.'}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={autoCheckUpdates}
          onClick={onToggleAutoCheckUpdates}
          className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer shrink-0 ${
            autoCheckUpdates ? 'bg-[var(--accent)]' : 'bg-[var(--vsc-border-strong)]'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
              autoCheckUpdates ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
    </div>
  );
};

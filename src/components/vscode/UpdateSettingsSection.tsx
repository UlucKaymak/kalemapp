import React, { useEffect, useMemo, useState } from 'react';
import { getVaultClient } from '@/lib/vaultClient';
import { AppCheckbox } from '@/components/common/AppFormControls';
import type {
  AppBuildInfo,
  ResolvedLocale,
  UpdateApplyOptions,
  UpdateApplyResult,
  UpdateChannel,
  UpdateCheckResult,
  UpdateProgressEvent,
} from '@shared/types';
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FlaskConical,
  GitBranch,
  GitCommitHorizontal,
  KeyRound,
  Loader2,
  Package,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Tag,
  Terminal,
} from 'lucide-react';

interface UpdateSettingsSectionProps {
  locale: ResolvedLocale;
  buildInfo: AppBuildInfo | null;
  updateChannel: UpdateChannel;
  updateCheck: UpdateCheckResult | null;
  checkingUpdates: boolean;
  applyingUpdate: boolean;
  updateProgress: UpdateProgressEvent | null;
  updateLogs: string[];
  lastApplyResult: UpdateApplyResult | null;
  autoCheckUpdates: boolean;
  onChangeUpdateChannel: (channel: UpdateChannel) => void;
  onToggleAutoCheckUpdates: () => void;
  onCheckForUpdates: (channel?: UpdateChannel) => void | Promise<unknown>;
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
  updateChannel,
  updateCheck,
  checkingUpdates,
  applyingUpdate,
  updateProgress,
  updateLogs,
  lastApplyResult,
  autoCheckUpdates,
  onChangeUpdateChannel,
  onToggleAutoCheckUpdates,
  onCheckForUpdates,
  onApplyUpdate,
  onRelaunchApp,
  onOpenExternalUrl,
}) => {
  const isEn = locale === 'en';
  const [copiedSha, setCopiedSha] = useState(false);
  const [copiedXattr, setCopiedXattr] = useState(false);
  const [stashLocalChanges, setStashLocalChanges] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [tokenPanelOpen, setTokenPanelOpen] = useState(false);
  const [hasSavedToken, setHasSavedToken] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const [tokenStatus, setTokenStatus] = useState<'idle' | 'saved' | 'cleared'>('idle');
  const [secretAvail, setSecretAvail] = useState(false);

  useEffect(() => {
    let active = true;
    const client = getVaultClient();
    Promise.all([
      client.isSecretStorageAvailable().catch(() => false),
      client.getSecret('kalem_github_updater_token').catch(() => null),
    ]).then(([avail, existing]) => {
      if (!active) return;
      setSecretAvail(avail);
      setHasSavedToken(Boolean(existing));
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveToken = async () => {
    const clean = tokenInput.trim();
    if (!clean) return;
    const ok = await getVaultClient().setSecret('kalem_github_updater_token', clean);
    if (ok) {
      setHasSavedToken(true);
      setTokenInput('');
      setTokenStatus('saved');
      window.setTimeout(() => setTokenStatus('idle'), 2000);
      void onCheckForUpdates(activeChannel);
    }
  };

  const handleClearToken = async () => {
    await getVaultClient().deleteSecret('kalem_github_updater_token');
    setHasSavedToken(false);
    setTokenInput('');
    setTokenStatus('cleared');
    window.setTimeout(() => setTokenStatus('idle'), 2000);
  };

  const effectiveInfo = updateCheck?.current ?? buildInfo;
  const activeChannel: UpdateChannel =
    updateChannel === 'dev' && !effectiveInfo?.canUseDevChannel ? 'stable' : updateChannel;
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

  const canApplyDevGitUpdate =
    activeChannel === 'dev' &&
    Boolean(effectiveInfo?.canUseDevChannel) &&
    (updateCheck?.status === 'update-available' ||
      (updateCheck?.status === 'diverged' && (updateCheck?.behindBy ?? 0) > 0));

  const latestRelease = updateCheck?.latestRelease ?? null;
  const recommendedAsset = latestRelease?.recommendedAsset ?? null;
  const [showChangelog, setShowChangelog] = useState(false);
  const isDirtyBlocked = lastApplyResult?.error === 'DIRTY_WORKTREE';
  const isWrongBranchBlocked = Boolean(
    lastApplyResult?.error?.startsWith('NOT_ON_MAIN_BRANCH:')
  );
  const autoRestarting = Boolean(lastApplyResult?.ok && lastApplyResult.autoRestarting);
  const readyToRestart = Boolean(
    lastApplyResult?.ok && lastApplyResult.requiresRestart && !lastApplyResult.autoRestarting
  );

  const channelOptions = useMemo(() => {
    const list: {
      id: UpdateChannel;
      label: string;
      badge: string;
      desc: string;
      Icon: React.ComponentType<{ size?: number; className?: string }>;
    }[] = [
      {
        id: 'stable',
        label: isEn ? 'Stable' : 'Kararlı (Stable)',
        badge: isEn ? 'Recommended' : 'Önerilen',
        desc: isEn
          ? 'Official tested GitHub Releases only (v0.1.0).'
          : 'Yalnızca test edilmiş resmi GitHub sürümleri (v0.1.0).',
        Icon: ShieldCheck,
      },
      {
        id: 'beta',
        label: isEn ? 'Beta' : 'Beta (Ön İzleme)',
        badge: 'Pre-release',
        desc: isEn
          ? 'Early access beta releases (v0.1.1-beta) plus stable releases.'
          : 'Erken erişim beta sürümleri (v0.1.1-beta) ve kararlı sürümler.',
        Icon: FlaskConical,
      },
    ];
    if (effectiveInfo?.canUseDevChannel) {
      list.push({
        id: 'dev',
        label: isEn ? 'Dev (main)' : 'Geliştirici (main)',
        badge: 'main',
        desc: isEn
          ? 'Source workspace only: pulls exclusively from origin/main and rebuilds.'
          : 'Yalnızca kaynak kod: sadece origin/main commit’lerini çeker ve derler.',
        Icon: GitBranch,
      });
    }
    return list;
  }, [effectiveInfo?.canUseDevChannel, isEn]);

  const stageLabel = useMemo(() => {
    const stage = updateProgress?.stage;
    if (!stage || stage === 'idle') return '';
    const map: Record<string, { tr: string; en: string }> = {
      checking: { tr: 'Git durumu denetleniyor…', en: 'Checking Git status…' },
      stashing: { tr: 'Yerel değişiklikler saklanıyor…', en: 'Stashing local changes…' },
      fetching: { tr: "GitHub origin/main commit'leri alınıyor…", en: 'Fetching origin/main from GitHub…' },
      pulling: { tr: 'origin/main değişiklikleri çekiliyor…', en: 'Pulling origin/main…' },
      installing: { tr: 'Uygulama dosyaları yerinde güncelleniyor…', en: 'Updating app files in place…' },
      extracting: { tr: 'Uygulama paketi doğrulanıyor ve açılıyor…', en: 'Extracting & verifying app bundle…' },
      building: { tr: 'Kalemlique yeniden derleniyor…', en: 'Rebuilding Kalemlique…' },
      downloading: { tr: 'Güncelleme dosyaları indiriliyor…', en: 'Downloading update files…' },
      restarting: {
        tr: 'Güncelleme kuruldu — Kalemlique yeniden başlatılıyor…',
        en: 'Update installed — restarting Kalemlique…',
      },
      ready: { tr: 'Güncelleme tamamlandı', en: 'Update ready' },
      error: { tr: 'Güncelleme başarısız oldu', en: 'Update failed' },
    };
    return map[stage]?.[locale] || updateProgress?.message || '';
  }, [locale, updateProgress]);

  const statusMeta = useMemo(() => {
    if (autoRestarting) {
      return {
        tone: 'success' as const,
        title: isEn
          ? 'Update installed — restarting Kalemlique…'
          : 'Güncelleme kuruldu — Kalemlique yeniden başlatılıyor…',
        subtitle: isEn
          ? `Applying ${lastApplyResult?.installedVersion || 'the new release'} in place. Kalemlique will reopen automatically.`
          : `${lastApplyResult?.installedVersion || 'Yeni sürüm'} doğrudan mevcut uygulamanın üzerine kuruluyor. Kalemlique otomatik olarak yeniden açılacak.`,
      };
    }
    if (readyToRestart) {
      return {
        tone: 'success' as const,
        title: isEn
          ? 'Update installed — restart required'
          : 'Güncelleme kuruldu — yeniden başlatma gerekli',
        subtitle: isEn
          ? `Updated to commit ${lastApplyResult?.newShortHash || ''}. Restart Kalemlique to load the new build.`
          : `${lastApplyResult?.newShortHash || ''} commit'ine güncellendi. Yeni sürümü yüklemek için Kalemlique'i yeniden başlatın.`,
      };
    }
    if (checkingUpdates) {
      return {
        tone: 'neutral' as const,
        title: isEn ? 'Checking GitHub for updates…' : "GitHub'da güncellemeler denetleniyor…",
        subtitle:
          activeChannel === 'dev'
            ? `${effectiveInfo?.repoOwner || 'UlucKaymak'}/${effectiveInfo?.repoName || 'kalemapp'} · origin/main`
            : `${effectiveInfo?.repoOwner || 'UlucKaymak'}/${effectiveInfo?.repoName || 'kalemapp'} · ${activeChannel.toUpperCase()} Releases`,
      };
    }
    if (!updateCheck || updateCheck.channel !== activeChannel) {
      return {
        tone: 'neutral' as const,
        title: isEn ? 'GitHub Release & Update System' : 'GitHub Sürüm & Güncelleme Sistemi',
        subtitle:
          activeChannel === 'dev'
            ? isEn
              ? 'Compares your local workspace strictly against origin/main.'
              : 'Yerel çalışma alanını yalnızca origin/main dalıyla karşılaştırır.'
            : activeChannel === 'beta'
              ? isEn
                ? 'Checks GitHub Releases including pre-release Beta builds.'
                : 'Pre-release Beta sürümleri dahil GitHub Releases yayınlarını kontrol eder.'
              : isEn
                ? 'Checks official Stable GitHub Releases only.'
                : 'Yalnızca resmi kararlı (Stable) GitHub Releases yayınlarını kontrol eder.',
      };
    }
    if (updateCheck.status === 'no-release') {
      return {
        tone: 'neutral' as const,
        title:
          activeChannel === 'beta'
            ? isEn
              ? 'No Beta or Stable release published yet'
              : 'Henüz Beta veya Kararlı sürüm yayınlanmadı'
            : isEn
              ? 'No Stable release published yet'
              : 'Henüz Kararlı (Stable) sürüm yayınlanmadı',
        subtitle:
          activeChannel === 'beta'
            ? isEn
              ? 'Push a tag like v0.1.1-beta to publish a Beta release on GitHub.'
              : 'Beta sürümü yayınlamak için v0.1.1-beta gibi bir tag oluşturup GitHub’a gönderin.'
            : isEn
              ? 'Push a tag like v0.1.0 to publish a Stable release, or switch to Beta for pre-releases.'
              : 'Kararlı sürüm için v0.1.0 gibi bir tag yayınlayın veya ön izlemeler için Beta kanalına geçin.',
      };
    }
    if (updateCheck.status === 'up-to-date') {
      if (updateCheck.mode === 'release' && updateCheck.latestRelease) {
        return {
          tone: 'success' as const,
          title: isEn ? 'Kalemlique is up to date' : 'Kalemlique güncel',
          subtitle: isEn
            ? `Running v${effectiveInfo?.version || '0.1.0'} (latest ${activeChannel} release: ${updateCheck.latestRelease.tagName}).`
            : `v${effectiveInfo?.version || '0.1.0'} kullanılıyor (en güncel ${activeChannel === 'beta' ? 'Beta' : 'Kararlı'} sürüm: ${updateCheck.latestRelease.tagName}).`,
        };
      }
      return {
        tone: 'success' as const,
        title: isEn ? 'Kalemlique is up to date' : 'Kalemlique güncel',
        subtitle: isEn
          ? `Your build matches GitHub origin/main (${updateCheck.latestCommit?.shortHash || effectiveInfo?.shortHash || '—'}).`
          : `Mevcut derleme GitHub origin/main ile eşleşiyor (${updateCheck.latestCommit?.shortHash || effectiveInfo?.shortHash || '—'}).`,
      };
    }
    if (updateCheck.status === 'update-available') {
      if (updateCheck.mode === 'release' && updateCheck.latestRelease) {
        const rel = updateCheck.latestRelease;
        return {
          tone: 'accent' as const,
          title: rel.prerelease
            ? isEn
              ? `Beta update available: ${rel.tagName}`
              : `Yeni Beta güncellemesi mevcut: ${rel.tagName}`
            : isEn
              ? `New release available: ${rel.tagName}`
              : `Yeni kararlı sürüm mevcut: ${rel.tagName}`,
          subtitle: rel.name !== rel.tagName ? rel.name : formatShortDate(rel.publishedAt, locale),
        };
      }
      const count = updateCheck.behindBy || updateCheck.incomingCommits.length || 1;
      return {
        tone: 'accent' as const,
        title: isEn
          ? `origin/main has ${count} new ${count === 1 ? 'commit' : 'commits'}`
          : `origin/main dalında ${count} yeni commit var`,
        subtitle: updateCheck.latestCommit
          ? `${updateCheck.latestCommit.shortHash} — ${updateCheck.latestCommit.message}`
          : '',
      };
    }
    if (updateCheck.status === 'ahead') {
      return {
        tone: 'neutral' as const,
        title: isEn
          ? `Ahead of origin/main by ${updateCheck.aheadBy} ${updateCheck.aheadBy === 1 ? 'commit' : 'commits'}`
          : `origin/main dalından ${updateCheck.aheadBy} commit ileridesiniz`,
        subtitle: isEn
          ? 'Your local workspace has newer commits that have not been pushed yet.'
          : 'Yerel çalışma alanınızda henüz GitHub’a gönderilmemiş yeni commit’ler var.',
      };
    }
    if (updateCheck.status === 'diverged') {
      return {
        tone: 'warning' as const,
        title: isEn
          ? `Branch diverged from origin/main (+${updateCheck.aheadBy} local / -${updateCheck.behindBy} remote)`
          : `Dal origin/main ile ayrıştı (+${updateCheck.aheadBy} yerel / -${updateCheck.behindBy} uzak)`,
        subtitle: isEn
          ? 'Both your local repo and origin/main have different commits. Fast-forward pull may require manual merge.'
          : 'Hem yerelde hem origin/main üzerinde farklı commit’ler bulunuyor. Hızlı güncelleme için manuel birleştirme gerekebilir.',
      };
    }
    return {
      tone: 'error' as const,
      title: isEn ? 'Could not check for updates' : 'Güncellemeler denetlenemedi',
      subtitle:
        updateCheck.error || (isEn ? 'Network or GitHub API error.' : 'Ağ veya GitHub API hatası.'),
    };
  }, [
    autoRestarting,
    readyToRestart,
    lastApplyResult,
    checkingUpdates,
    updateCheck,
    activeChannel,
    effectiveInfo,
    isEn,
    locale,
  ]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5">
          <RefreshCw size={14} className="text-[var(--accent)]" />
          <span>
            {isEn ? 'GitHub Updates & Build Info' : 'GitHub Güncellemeleri & Derleme Bilgisi'}
          </span>
        </h2>
        <button
          type="button"
          onClick={() => onOpenExternalUrl(`${repoUrl}/releases`)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-sidebar-bg)] hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
        >
          <Tag size={11} />
          <span>{isEn ? 'GitHub Releases' : 'GitHub Sürümleri'}</span>
          <ExternalLink size={11} />
        </button>
      </div>

      {/* Update Channel Selector (Stable / Beta / Dev main) */}
      <div className="space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {isEn ? 'Update Channel' : 'Güncelleme Kanalı'}
        </div>
        <div
          className={`grid grid-cols-1 gap-2.5 ${
            channelOptions.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
          }`}
        >
          {channelOptions.map((opt) => {
            const Icon = opt.Icon;
            const selected = activeChannel === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={applyingUpdate}
                onClick={() => onChangeUpdateChannel(opt.id)}
                className={`p-3 rounded-lg border text-left transition cursor-pointer disabled:opacity-60 ${
                  selected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                    : 'border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/60 hover:border-[var(--vsc-border-strong)] hover:bg-[var(--vsc-hover)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)]">
                    <Icon
                      size={13}
                      className={selected ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}
                    />
                    <span>{opt.label}</span>
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                      selected
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] text-[var(--text-muted)]'
                    }`}
                  >
                    {opt.badge}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1.5 leading-snug">
                  {opt.desc}
                </p>
              </button>
            );
          })}
        </div>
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
                  : 'border-transparent bg-transparent'
        }`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="mt-0.5 shrink-0">
              {checkingUpdates || applyingUpdate || autoRestarting ? (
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
                <Package size={15} className="text-[var(--text-muted)]" />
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
              {updateCheck?.checkedAt &&
                updateCheck.channel === activeChannel &&
                !checkingUpdates && (
                  <div className="text-[10.5px] text-[var(--text-muted)] mt-1">
                    {isEn ? 'Last checked:' : 'Son kontrol:'}{' '}
                    {formatShortDate(new Date(updateCheck.checkedAt).toISOString(), locale)}
                  </div>
                )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            {autoRestarting ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500/15 text-emerald-500 text-xs font-medium">
                <Loader2 size={13} className="animate-spin" />
                <span>{isEn ? 'Restarting…' : 'Yeniden başlatılıyor…'}</span>
              </span>
            ) : readyToRestart ? (
              <button
                type="button"
                onClick={() => onRelaunchApp()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium hover:opacity-90 transition cursor-pointer"
              >
                <RotateCw size={13} />
                <span>{isEn ? 'Restart Kalemlique Now' : "Kalemlique'i Şimdi Yeniden Başlat"}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={checkingUpdates || applyingUpdate}
                  onClick={() => onCheckForUpdates(activeChannel)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-xs font-medium text-[var(--text-primary)] disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
                >
                  <RefreshCw size={12} className={checkingUpdates ? 'animate-spin' : ''} />
                  <span>{isEn ? 'Check for Updates' : 'Güncellemeleri Denetle'}</span>
                </button>

                {canApplyDevGitUpdate && (
                  <button
                    type="button"
                    disabled={applyingUpdate || checkingUpdates}
                    onClick={() => onApplyUpdate({ channel: 'dev', stashLocalChanges })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
                  >
                    <Download size={12} />
                    <span>{isEn ? 'Pull main & Rebuild' : "main'i Çek ve Derle"}</span>
                  </button>
                )}

                {activeChannel !== 'dev' &&
                  updateCheck?.channel === activeChannel &&
                  updateCheck?.status === 'update-available' &&
                  latestRelease && (
                    <button
                      type="button"
                      disabled={applyingUpdate || checkingUpdates}
                      onClick={() =>
                        recommendedAsset
                          ? onApplyUpdate({
                              channel: activeChannel,
                              assetUrl: recommendedAsset.downloadUrl,
                              assetApiUrl: recommendedAsset.apiUrl,
                              assetName: recommendedAsset.name,
                              targetVersion: latestRelease.tagName,
                            })
                          : onOpenExternalUrl(latestRelease.htmlUrl)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
                    >
                      <Download size={12} />
                      <span>
                        {recommendedAsset
                          ? effectiveInfo?.isPackaged
                            ? isEn
                              ? `Update & Restart (${latestRelease.tagName}${recommendedAsset.size > 0 ? ` · ${formatBytes(recommendedAsset.size)}` : ''})`
                              : `${latestRelease.tagName} Güncelle ve Yeniden Başlat${recommendedAsset.size > 0 ? ` (${formatBytes(recommendedAsset.size)})` : ''}`
                            : isEn
                              ? `Download ${latestRelease.tagName}${recommendedAsset.size > 0 ? ` (${formatBytes(recommendedAsset.size)})` : ''}`
                              : `${latestRelease.tagName} İndir${recommendedAsset.size > 0 ? ` (${formatBytes(recommendedAsset.size)})` : ''}`
                          : isEn
                            ? 'Open Release on GitHub'
                            : "Sürümü GitHub'da Aç"}
                      </span>
                    </button>
                  )}
              </>
            )}
          </div>
        </div>

        {/* Non-main branch protection notice in Dev mode */}
        {activeChannel === 'dev' &&
          (isWrongBranchBlocked ||
            (effectiveInfo?.branch && effectiveInfo.branch !== 'main')) &&
          !readyToRestart && (
            <div className="p-2.5 rounded-md border border-amber-500/35 bg-amber-500/[0.08] flex items-start gap-2 text-[11.5px] text-[var(--text-primary)]">
              <AlertTriangle size={14} className="text-amber-500 shrink-0 mt-0.5" />
              <span>
                {isEn
                  ? `Dev self-update pulls strictly from main. You are currently on "${effectiveInfo?.branch}" — switch to main before pulling.`
                  : `Geliştirici güncellemesi güvenlik gereği yalnızca main dalından çeker. Şu an "${effectiveInfo?.branch}" dalındasınız; çekmeden önce main dalına geçin.`}
              </span>
            </div>
          )}

        {/* Dirty worktree warning + safe auto-stash option in Dev mode */}
        {activeChannel === 'dev' &&
          effectiveInfo?.canUseDevChannel &&
          (effectiveInfo.dirty || isDirtyBlocked) &&
          !readyToRestart && (
            <div className="p-2.5 rounded-md border border-amber-500/35 bg-amber-500/[0.08] space-y-2">
              <div className="flex items-start gap-2 text-[11.5px] text-[var(--text-primary)]">
                <AlertTriangle size={14} className="text-amber-500 shrink-0 mt-0.5" />
                <span>
                  {isEn
                    ? 'You have uncommitted local changes in this workspace. Commit them first or enable automatic stash before pulling origin/main.'
                    : 'Bu çalışma alanında commit edilmemiş yerel değişiklikler bulunuyor. origin/main çekmeden önce commit edebilir veya otomatik saklama (git stash) seçeneğini açabilirsiniz.'}
                </span>
              </div>
              <AppCheckbox
                checked={stashLocalChanges}
                onChange={setStashLocalChanges}
                boxClassName="mt-0.5"
                className="text-[11.5px] text-[var(--text-secondary)] pl-5"
              >
                <span>
                  {isEn
                    ? 'Automatically stash local changes before updating (git stash)'
                    : 'Güncellemeden önce yerel değişiklikleri otomatik sakla (git stash)'}
                </span>
              </AppCheckbox>
            </div>
          )}

        {/* Post-download macOS unsigned install hint */}
        {lastApplyResult?.ok &&
          lastApplyResult.mode === 'release' &&
          lastApplyResult.downloadedFilePath && (
            <div className="p-2.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)]/80 space-y-1.5 text-[11.5px]">
              <div className="font-medium text-[var(--text-primary)]">
                {isEn
                  ? 'Installer downloaded and opened.'
                  : 'Kurulum paketi indirildi ve açıldı.'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {isEn
                  ? 'On macOS (unsigned build), after dragging Kalemlique to Applications, run once in Terminal if macOS warns:'
                  : 'macOS (imzasız sürüm) üzerinde Kalemlique’i Applications klasörüne taşıdıktan sonra uyarı çıkarsa Terminal’de bir kez çalıştırın:'}
              </div>
              <div className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[var(--vsc-sidebar-bg)] border border-[var(--vsc-border)] font-mono text-[11px] text-[var(--text-secondary)]">
                <span className="truncate">xattr -cr /Applications/Kalemlique.app</span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText('xattr -cr /Applications/Kalemlique.app');
                      setCopiedXattr(true);
                      window.setTimeout(() => setCopiedXattr(false), 1500);
                    } catch {
                      // ignore
                    }
                  }}
                  className="p-1 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                  title={isEn ? 'Copy command' : 'Komutu kopyala'}
                >
                  {copiedXattr ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
                </button>
              </div>
            </div>
          )}

        {/* Apply error message (non-dirty, non-branch) */}
        {lastApplyResult && !lastApplyResult.ok && !isDirtyBlocked && !isWrongBranchBlocked && (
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

      {/* Release Notes & Assets Card (Stable / Beta channels) */}
      {activeChannel !== 'dev' &&
        updateCheck?.channel === activeChannel &&
        latestRelease && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {isEn ? 'Latest Release Details' : 'En Son Sürüm Detayları'}
              </div>
              <button
                type="button"
                onClick={() => onOpenExternalUrl(latestRelease.htmlUrl)}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
              >
                <span>{latestRelease.tagName}</span>
                <ExternalLink size={10} />
              </button>
            </div>
            <div className="py-2 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                    {latestRelease.name}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                      latestRelease.prerelease
                        ? 'bg-amber-500/15 text-amber-500'
                        : 'bg-emerald-500/15 text-emerald-500'
                    }`}
                  >
                    {latestRelease.prerelease ? 'Beta' : 'Stable'}
                  </span>
                </div>
                {latestRelease.publishedAt && (
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {formatShortDate(latestRelease.publishedAt, locale)}
                  </span>
                )}
              </div>

              {latestRelease.notes && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setShowChangelog((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)]/50 hover:bg-[var(--vsc-hover)] text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer outline-none"
                  >
                    {showChangelog ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    <span>{isEn ? 'Changelog' : 'Değişiklik Notları'}</span>
                  </button>
                  {showChangelog && (
                    <pre className="text-[11.5px] font-sans text-[var(--text-secondary)] whitespace-pre-wrap break-words leading-relaxed max-h-56 overflow-y-auto p-2.5 rounded-md bg-[var(--vsc-editor-bg)]/80 border border-[var(--vsc-border)]">
                      {latestRelease.notes.trim()}
                    </pre>
                  )}
                </div>
              )}

              {latestRelease.assets.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {isEn ? 'Installers & Packages' : 'Kurulum Paketleri'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {latestRelease.assets.map((asset) => {
                      const isRec = recommendedAsset?.name === asset.name;
                      return (
                        <button
                          key={asset.name}
                          type="button"
                          disabled={applyingUpdate}
                          onClick={() =>
                            onApplyUpdate({
                              channel: activeChannel,
                              assetUrl: asset.downloadUrl,
                              assetApiUrl: asset.apiUrl,
                              assetName: asset.name,
                              targetVersion: latestRelease.tagName,
                              manualDownloadOnly: !isRec,
                            })
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] transition cursor-pointer disabled:opacity-50 ${
                            isRec
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50 text-[var(--text-primary)] font-medium'
                              : 'border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[var(--text-secondary)] hover:bg-[var(--vsc-hover)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <Download size={11} />
                          <span>{asset.name}</span>
                          {asset.size > 0 && (
                            <span className="text-[10px] text-[var(--text-muted)]">
                              ({formatBytes(asset.size)})
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

      {/* Incoming Commits from origin/main (Dev channel only) */}
      {activeChannel === 'dev' &&
        updateCheck?.channel === 'dev' &&
        updateCheck.incomingCommits.length > 0 && (
          <div className="space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {isEn
                ? `Incoming Commits on origin/main (${updateCheck.incomingCommits.length})`
                : `origin/main Üzerindeki Yeni Commit'ler (${updateCheck.incomingCommits.length})`}
            </div>
            <div className="space-y-1 overflow-hidden">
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
        <div className="space-y-1 text-[13px]">
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-4">
            <span className="text-[var(--text-muted)]">Commit ID</span>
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
        </div>
      </div>

      {/* Automatic Update Check Preference */}
      <div className="flex items-center justify-between gap-4 py-2.5">
        <div className="min-w-0">
          <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
            {isEn
              ? 'Check for GitHub updates on startup'
              : 'Açılışta GitHub güncellemelerini otomatik kontrol et'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {isEn
              ? 'Silently checks your selected release channel when Kalemlique launches.'
              : 'Kalemlique açıldığında seçili güncelleme kanalını sessizce kontrol eder.'}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={autoCheckUpdates}
          onClick={onToggleAutoCheckUpdates}
          className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer shrink-0 ${
            autoCheckUpdates ? 'bg-[var(--accent)]' : 'bg-[var(--vsc-border-strong)]'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
              autoCheckUpdates ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
      {/* Optional GitHub Token for Private Repos / Rate-Limit Protection */}
      {secretAvail && (
        <div className="py-2 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[12.5px] font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                <KeyRound size={13} className="text-[var(--accent)]" />
                <span>
                  {isEn
                    ? 'GitHub Access Token (Optional)'
                    : 'GitHub Erişim Anahtarı / Token (Opsiyonel)'}
                </span>
                {hasSavedToken && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 text-[10px] font-medium">
                    {isEn ? 'Saved in Keychain' : 'Keychain’de kayıtlı'}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                {isEn
                  ? 'Needed for private repositories or to avoid shared-IP GitHub API rate limits. Encrypted in OS Keychain.'
                  : 'Özel (private) repolar veya paylaşımlı IP hız limitini aşmak için kullanılır. İşletim sistemi anahtarlığında şifrelenir.'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setTokenPanelOpen((v) => !v)}
              className="px-2.5 py-1 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] hover:bg-[var(--vsc-hover)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer shrink-0"
            >
              {tokenPanelOpen
                ? isEn
                  ? 'Close'
                  : 'Kapat'
                : hasSavedToken
                  ? isEn
                    ? 'Manage'
                    : 'Yönet'
                  : isEn
                    ? 'Configure'
                    : 'Ayarla'}
            </button>
          </div>

          {tokenPanelOpen && (
            <div className="flex items-center gap-2 pt-1">
              <input
                type="password"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="ghp_... / github_pat_..."
                className="flex-1 px-2.5 py-1.5 rounded-md border border-[var(--vsc-border-strong)] bg-[var(--vsc-editor-bg)] text-xs font-mono text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                disabled={!tokenInput.trim()}
                onClick={handleSaveToken}
                className="px-3 py-1.5 rounded-md bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {tokenStatus === 'saved'
                  ? isEn
                    ? 'Saved!'
                    : 'Kaydedildi!'
                  : isEn
                    ? 'Save & Check'
                    : 'Kaydet & Denetle'}
              </button>
              {hasSavedToken && (
                <button
                  type="button"
                  onClick={handleClearToken}
                  className="px-2.5 py-1.5 rounded-md border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 text-xs cursor-pointer shrink-0"
                >
                  {tokenStatus === 'cleared'
                    ? isEn
                      ? 'Removed'
                      : 'Silindi'
                    : isEn
                      ? 'Remove'
                      : 'Kaldır'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

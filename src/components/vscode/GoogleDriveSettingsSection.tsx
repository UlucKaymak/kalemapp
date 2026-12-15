import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  FolderOpen,
  HardDrive,
  Link2,
  Loader2,
  Unlink,
} from 'lucide-react';
import type { GoogleDriveConnectionStatus, ResolvedLocale } from '@shared/types';
import { getVaultClient } from '@/lib/vaultClient';
import {
  GoogleDrivePickerModal,
  type GoogleDriveImportOutput,
} from '@/components/common/GoogleDrivePickerModal';

interface GoogleDriveSettingsSectionProps {
  locale: ResolvedLocale;
}

export const GoogleDriveSettingsSection: React.FC<
  GoogleDriveSettingsSectionProps
> = ({ locale }) => {
  const isEn = locale === 'en';
  const [status, setStatus] = useState<GoogleDriveConnectionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [importedMsg, setImportedMsg] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    const api = getVaultClient().googleDrive;
    if (!api) {
      setLoading(false);
      return;
    }
    try {
      const next = await api.getStatus();
      setStatus(next);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('No handler registered')) {
        setError(
          isEn
            ? 'Please restart Kalemlique to activate Google Drive IPC.'
            : 'Google Drive modülünün aktif olması için Kalemlique uygulamasını kapatıp yeniden açın.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, [isEn]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleConnect = async () => {
    const api = getVaultClient().googleDrive;
    if (!api) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api.connect();
      setStatus(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    const api = getVaultClient().googleDrive;
    if (!api) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api.disconnect();
      setStatus(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleImported = (result: GoogleDriveImportOutput) => {
    const name =
      result.kind === 'note'
        ? `${result.title}.md`
        : result.kind === 'link'
          ? result.name
          : result.fileName;
    setImportedMsg(
      isEn
        ? `Imported "${name}" into your Vault.`
        : `"${name}" Vault içine aktarıldı.`
    );
    setTimeout(() => setImportedMsg(null), 5000);
  };

  return (
    <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-4 space-y-4">
      <div className="flex items-start gap-2.5 border-b border-[var(--vsc-border)] pb-3">
        <div className="mt-0.5 p-1.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)]">
          <HardDrive size={16} />
        </div>
        <div className="min-w-0">
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">
            Google Drive (Shared Drives)
          </h3>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {isEn
              ? 'Browse team Shared Drives and import files or Google Docs directly into your Vault.'
              : "Ekip Ortak Drive'larınıza göz atın ve dosyaları veya Google Docs belgelerini doğrudan Vault'a aktarın."}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] py-2">
          <Loader2 size={14} className="animate-spin" />
          <span>{isEn ? 'Checking connection...' : 'Bağlantı kontrol ediliyor...'}</span>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                {isEn ? 'Google Drive Account' : 'Google Drive Hesabı'}
              </span>
              {status?.connected ? (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 font-medium">
                  <CheckCircle2 size={11} />
                  {isEn ? 'Connected' : 'Bağlı'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-[var(--vsc-hover)] text-[var(--text-muted)]">
                  {isEn ? 'Not connected' : 'Bağlı değil'}
                </span>
              )}
            </div>
            {status?.connected && status.email && (
              <p className="text-xs text-[var(--text-secondary)]">{status.email}</p>
            )}
            <p className="text-[11px] text-[var(--text-muted)]">
              {isEn
                ? 'Read-only access to My Drive & Shared Drives. Use `/drive` in any note.'
                : "Drive'ım ve Ortak Drive'lara salt-okunur erişim. Herhangi bir notta `/drive` yazarak da açabilirsiniz."}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {status?.connected ? (
              <>
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 text-xs font-medium transition cursor-pointer"
                >
                  <FolderOpen size={13} />
                  <span>
                    {isEn ? 'Browse Shared Drives' : "Ortak Drive'dan Dosya Al"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDisconnect}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-red-500/30 text-red-400 hover:bg-red-500/10 text-xs font-medium transition cursor-pointer disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Unlink size={13} />
                  )}
                  <span>{isEn ? 'Disconnect' : 'Bağlantıyı Kes'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handleConnect}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 text-xs font-medium transition cursor-pointer disabled:opacity-45"
              >
                {busy ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Link2 size={13} />
                )}
                <span>{isEn ? 'Connect Google Drive' : 'Google Drive Bağla'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {importedMsg && (
        <div className="rounded border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
          {importedMsg}
        </div>
      )}

      {error && (
        <div className="rounded border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
          {error}
        </div>
      )}

      <GoogleDrivePickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onImported={handleImported}
      />
    </div>
  );
};

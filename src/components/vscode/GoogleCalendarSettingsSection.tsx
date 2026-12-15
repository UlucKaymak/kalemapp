import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  Unlink,
} from 'lucide-react';
import type { GoogleCalendarConnectionStatus, ResolvedLocale } from '@shared/types';
import { getVaultClient, openExternalHref } from '@/lib/vaultClient';

interface GoogleCalendarSettingsSectionProps {
  locale: ResolvedLocale;
  embedded?: boolean;
}

export const GoogleCalendarSettingsSection: React.FC<
  GoogleCalendarSettingsSectionProps
> = ({ locale, embedded = false }) => {
  const isEn = locale === 'en';
  const [status, setStatus] = useState<GoogleCalendarConnectionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [clientIdInput, setClientIdInput] = useState('');
  const [clientSecretInput, setClientSecretInput] = useState('');
  const [savedBanner, setSavedBanner] = useState(false);
  const [vaultCalendarName, setVaultCalendarName] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    const api = getVaultClient().googleCalendar;
    if (!api) {
      setLoading(false);
      return;
    }
    try {
      const next = await api.getStatus();
      setStatus(next);
      if (next.clientId) setClientIdInput(next.clientId);
      if (!next.hasCustomClientId && !next.hasDefaultClientId) {
        setShowSetup(true);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('No handler registered')) {
        setError(
          isEn
            ? 'Electron main process needs a restart to activate Google Calendar IPC. Please quit and reopen Kalemlique (or restart `npm run dev`).'
            : 'Google Calendar modülünün aktif olması için uygulamanın yeniden başlatılması gerekiyor. Lütfen Kalemlique uygulamasını kapatıp yeniden açın.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSaveClientConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const api = getVaultClient().googleCalendar;
    if (!api) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api.saveClientConfig({
        clientId: clientIdInput.trim(),
        clientSecret: clientSecretInput.trim() || undefined,
      });
      setStatus(next);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 2500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('No handler registered')) {
        setError(
          isEn
            ? 'Electron main process needs a restart to activate Google Calendar IPC. Please quit and reopen Kalemlique (or restart `npm run dev`).'
            : 'Google Calendar modülünün aktif olması için uygulamanın yeniden başlatılması gerekiyor. Lütfen Kalemlique uygulamasını kapatıp yeniden açın.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = async () => {
    const api = getVaultClient().googleCalendar;
    if (!api) return;
    setBusy(true);
    setError(null);
    try {
      if (clientIdInput.trim() && !status?.hasCustomClientId && !status?.hasDefaultClientId) {
        await api.saveClientConfig({
          clientId: clientIdInput.trim(),
          clientSecret: clientSecretInput.trim() || undefined,
        });
      }
      const next = await api.connect();
      setStatus(next);
      if (next.connected) {
        const vaultInfo = await getVaultClient().getVaultInfo().catch(() => null);
        const vaultName = vaultInfo?.vaultName?.trim() || 'Kalemlique';
        const cal = await api.ensureVaultCalendar({ vaultName }).catch(() => null);
        if (cal) setVaultCalendarName(cal.summary);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('No handler registered')) {
        setError(
          isEn
            ? 'Electron main process needs a restart to activate Google Calendar IPC. Please quit and reopen Kalemlique (or restart `npm run dev`).'
            : 'Google Calendar modülünün aktif olması için uygulamanın yeniden başlatılması gerekiyor. Lütfen Kalemlique uygulamasını kapatıp yeniden açın.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    const api = getVaultClient().googleCalendar;
    if (!api) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api.disconnect();
      setStatus(next);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('No handler registered')) {
        setError(
          isEn
            ? 'Electron main process needs a restart to activate Google Calendar IPC. Please quit and reopen Kalemlique (or restart `npm run dev`).'
            : 'Google Calendar modülünün aktif olması için uygulamanın yeniden başlatılması gerekiyor. Lütfen Kalemlique uygulamasını kapatıp yeniden açın.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const canConnect = Boolean(
    status?.hasCustomClientId || status?.hasDefaultClientId || clientIdInput.trim()
  );

  return (
    <div className="space-y-4">
      {!embedded && (
        <div className="border-b border-[var(--vsc-border)] pb-3">
          <div className="flex items-center gap-2">
            <Calendar size={18} className="text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {isEn ? 'Google Calendar Sync' : 'Google Calendar Senkronizasyonu'}
            </h2>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {isEn
              ? 'Connect your own Google account for free two-way sync with any Base Calendar view (works in personal vaults and teamspaces).'
              : 'Herhangi bir Base Takvim görünümüyle ücretsiz iki yönlü senkronizasyon için kendi Google hesabınızı bağlayın (kişisel kasalarda ve takım alanlarında çalışır).'}
          </p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] py-4">
          <Loader2 size={14} className="animate-spin" />
          <span>{isEn ? 'Checking connection...' : 'Bağlantı kontrol ediliyor...'}</span>
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] p-4 space-y-4">
          {embedded && (
            <div className="flex items-start gap-2.5 border-b border-[var(--vsc-border)] pb-3">
              <div className="mt-0.5 p-1.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)]">
                <Calendar size={16} />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Google Calendar
                </h3>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {isEn
                    ? 'Free two-way sync with any Base Calendar view (personal vaults & teamspaces).'
                    : 'Base Takvim görünümleriyle ücretsiz iki yönlü senkronizasyon (kişisel kasalar ve takım alanları).'}
                </p>
              </div>
            </div>
          )}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {isEn ? 'Google Account' : 'Google Hesabı'}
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
                <p className="text-xs text-[var(--text-secondary)]">
                  {status.email}
                  {vaultCalendarName ? ` · ${vaultCalendarName}` : ''}
                </p>
              )}
              <p className="text-[11px] text-[var(--text-muted)]">
                {isEn
                  ? 'Tokens are stored locally and encrypted in your OS Keychain.'
                  : 'Oturum anahtarları yerel olarak işletim sistemi anahtarlığında şifreli saklanır.'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {status?.connected ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDisconnect}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-red-500/30 text-red-400 hover:bg-red-500/10 text-xs font-medium transition cursor-pointer disabled:opacity-50"
                >
                  {busy ? <Loader2 size={13} className="animate-spin" /> : <Unlink size={13} />}
                  <span>{isEn ? 'Disconnect' : 'Bağlantıyı Kes'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy || !canConnect}
                  onClick={handleConnect}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 text-xs font-medium transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {busy ? <Loader2 size={13} className="animate-spin" /> : <Link2 size={13} />}
                  <span>{isEn ? 'Connect Google Calendar' : 'Google Calendar Bağla'}</span>
                </button>
              )}
            </div>
          </div>

          {error && (
            <div className="rounded border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </div>
          )}

          {/* Free Desktop OAuth Client ID Setup */}
          <div className="border-t border-[var(--vsc-border)] pt-3">
            <button
              type="button"
              onClick={() => setShowSetup((v) => !v)}
              className="flex items-center justify-between w-full text-left text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <KeyRound size={13} />
                {isEn
                  ? 'Google OAuth Client ID (Free Setup)'
                  : 'Google OAuth Client ID (Ücretsiz Kurulum)'}
              </span>
              {showSetup ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            {showSetup && (
              <form onSubmit={handleSaveClientConfig} className="mt-3 space-y-3">
                <div className="rounded bg-[var(--vsc-editor-bg)] border border-[var(--vsc-border)] p-3 text-[11.5px] text-[var(--text-secondary)] space-y-1.5">
                  <p className="font-medium text-[var(--text-primary)]">
                    {isEn
                      ? 'How to get a free Google OAuth Client ID (takes ~2 min):'
                      : 'Ücretsiz Google OAuth Client ID nasıl alınır (~2 dk):'}
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-[var(--text-muted)]">
                    <li>
                      {isEn
                        ? 'Open Google Cloud Console → Create/select a project → Enable "Google Calendar API".'
                        : 'Google Cloud Console’u açın → Proje oluşturun/seçin → "Google Calendar API"yi etkinleştirin.'}
                    </li>
                    <li>
                      {isEn
                        ? 'Go to Credentials → Create Credentials → OAuth client ID → Application type: "Desktop app".'
                        : 'Credentials → Create Credentials → OAuth client ID → Uygulama türü: "Desktop app" seçin.'}
                    </li>
                    <li>
                      {isEn
                        ? 'Paste the Client ID (and Client Secret if shown) below and save.'
                        : 'Oluşan Client ID (ve varsa Client Secret) bilgisini aşağıya yapıştırıp kaydedin.'}
                    </li>
                  </ol>
                  <button
                    type="button"
                    onClick={() =>
                      openExternalHref(
                        'https://console.cloud.google.com/apis/credentials'
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--accent)] hover:underline cursor-pointer mt-1"
                  >
                    <ExternalLink size={11} />
                    <span>Google Cloud Console</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      Client ID
                    </label>
                    <input
                      type="text"
                      value={clientIdInput}
                      onChange={(e) => setClientIdInput(e.target.value)}
                      placeholder="123456789-xxx.apps.googleusercontent.com"
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      Client Secret ({isEn ? 'optional' : 'isteğe bağlı'})
                    </label>
                    <input
                      type="password"
                      value={clientSecretInput}
                      onChange={(e) => setClientSecretInput(e.target.value)}
                      placeholder="GOCSPX-..."
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-3 py-1.5 rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] transition cursor-pointer disabled:opacity-50"
                  >
                    {isEn ? 'Save Client Config' : 'Ayarları Kaydet'}
                  </button>
                  {savedBanner && (
                    <span className="text-[11px] text-emerald-500">
                      {isEn ? 'Saved!' : 'Kaydedildi!'}
                    </span>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Link2,
  Loader2,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import type {
  BaseConfig,
  BaseGoogleCalendarSyncConfig,
  BasePropertyDef,
  GoogleCalendarConnectionStatus,
  GoogleCalendarInfo,
  GoogleCalendarSyncMeta,
  GoogleCalendarSyncResult,
  NoteFrontmatter,
  NoteSummary,
} from '@shared/types';
import { executeGoogleCalendarTwoWaySync } from '@shared/googleCalendarSync';
import { getVaultClient } from '@/lib/vaultClient';
import { useI18n } from '@/lib/i18n';

interface GoogleCalendarSyncPopoverProps {
  base: BaseConfig;
  records: NoteSummary[];
  dateProps: BasePropertyDef[];
  activeDateKey: string;
  readOnly?: boolean;
  onCreateRecord: (
    overrides?: Partial<NoteFrontmatter>,
    customTitle?: string
  ) => Promise<void>;
  onUpdateNoteFrontmatter: (
    noteId: string,
    patch: Partial<NoteFrontmatter>
  ) => Promise<void>;
  onUpdateBaseConfig?: (config: BaseConfig) => Promise<void>;
  onClose: () => void;
  onSyncCompleted?: (result: GoogleCalendarSyncResult) => void;
}

export const GoogleCalendarSyncPopover: React.FC<
  GoogleCalendarSyncPopoverProps
> = ({
  base,
  records,
  dateProps,
  activeDateKey,
  readOnly = false,
  onCreateRecord,
  onUpdateNoteFrontmatter,
  onUpdateBaseConfig,
  onClose,
  onSyncCompleted,
}) => {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const gcalApi = getVaultClient().googleCalendar;

  const [status, setStatus] = useState<GoogleCalendarConnectionStatus | null>(null);
  const [calendars, setCalendars] = useState<GoogleCalendarInfo[]>([]);
  const [syncMeta, setSyncMeta] = useState<GoogleCalendarSyncMeta>({});
  const [selectedCalendarId, setSelectedCalendarId] = useState<string>(
    base.googleCalendarSync?.calendarId || ''
  );
  const [selectedDateProp, setSelectedDateProp] = useState<string>(
    base.googleCalendarSync?.dateProperty || activeDateKey || 'dueDate'
  );
  const [autoSync, setAutoSync] = useState<boolean>(
    Boolean(base.googleCalendarSync?.autoSync)
  );
  const [clientIdInput, setClientIdInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<GoogleCalendarSyncResult | null>(null);

  const loadState = useCallback(async () => {
    if (!gcalApi) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [st, meta] = await Promise.all([
        gcalApi.getStatus(),
        gcalApi.getSyncMeta(base.id),
      ]);
      setStatus(st);
      setSyncMeta(meta);
      if (st.clientId) setClientIdInput(st.clientId);

      if (st.connected) {
        const cals = await gcalApi.listCalendars();
        setCalendars(cals);
        if (!selectedCalendarId) {
          const primary = cals.find((c) => c.primary) || cals[0];
          if (primary) setSelectedCalendarId(primary.id);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [gcalApi, base.id, selectedCalendarId]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const handleSaveClientAndConnect = async () => {
    if (!gcalApi) return;
    setConnecting(true);
    setError(null);
    try {
      if (clientIdInput.trim() && !status?.hasCustomClientId && !status?.hasDefaultClientId) {
        await gcalApi.saveClientConfig({ clientId: clientIdInput.trim() });
      }
      const next = await gcalApi.connect();
      setStatus(next);
      if (next.connected) {
        const cals = await gcalApi.listCalendars();
        setCalendars(cals);
        const primary = cals.find((c) => c.primary) || cals[0];
        if (primary && !selectedCalendarId) setSelectedCalendarId(primary.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setConnecting(false);
    }
  };

  const persistBaseSyncConfig = async (
    nextCalendarId: string,
    nextDateProp: string,
    nextAutoSync: boolean
  ) => {
    if (!onUpdateBaseConfig || !nextCalendarId) return;
    const calName = calendars.find((c) => c.id === nextCalendarId)?.summary;
    const nextSyncConfig: BaseGoogleCalendarSyncConfig = {
      enabled: true,
      calendarId: nextCalendarId,
      ...(calName ? { calendarName: calName } : {}),
      dateProperty: nextDateProp,
      eventIdProperty: base.googleCalendarSync?.eventIdProperty || 'google_event_id',
      autoSync: nextAutoSync,
    };
    await onUpdateBaseConfig({
      ...base,
      googleCalendarSync: nextSyncConfig,
    });
  };

  const handleSyncNow = async () => {
    if (!gcalApi || !selectedCalendarId || readOnly) return;
    setSyncing(true);
    setError(null);
    setLastResult(null);
    try {
      const calName = calendars.find((c) => c.id === selectedCalendarId)?.summary;
      const syncConfig: BaseGoogleCalendarSyncConfig = {
        enabled: true,
        calendarId: selectedCalendarId,
        ...(calName ? { calendarName: calName } : {}),
        dateProperty: selectedDateProp,
        eventIdProperty: base.googleCalendarSync?.eventIdProperty || 'google_event_id',
        autoSync,
      };

      await persistBaseSyncConfig(selectedCalendarId, selectedDateProp, autoSync);

      const result = await executeGoogleCalendarTwoWaySync({
        base,
        notes: records,
        syncConfig,
        lastSyncedAt: syncMeta.lastSyncedAt,
        listEvents: (p) => gcalApi.listEvents(p),
        createEvent: (p) => gcalApi.createEvent(p),
        updateEvent: (p) => gcalApi.updateEvent(p),
        createNote: async (title, frontmatter) => {
          await onCreateRecord(frontmatter, title);
        },
        updateNoteFrontmatter: (noteId, patch) =>
          onUpdateNoteFrontmatter(noteId, patch),
      });

      const updatedMeta = await gcalApi.setSyncMeta(base.id, {
        lastSyncedAt: result.syncedAt,
        calendarId: selectedCalendarId,
      });
      setSyncMeta(updatedMeta);
      setLastResult(result);
      onSyncCompleted?.(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnectCalendarFromBase = async () => {
    if (!onUpdateBaseConfig) return;
    const next = { ...base };
    delete next.googleCalendarSync;
    await onUpdateBaseConfig(next);
    onClose();
  };

  return (
    <div className="w-[340px] rounded-lg border border-[var(--vsc-border)] bg-[var(--vsc-sidebar-bg)] shadow-xl p-3.5 space-y-3 text-xs z-50">
      <div className="flex items-center justify-between border-b border-[var(--vsc-border)] pb-2">
        <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
          <Calendar size={14} className="text-[var(--accent)]" />
          <span>Google Calendar Sync</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-0.5 rounded hover:bg-[var(--vsc-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-[var(--text-muted)] py-3">
          <Loader2 size={13} className="animate-spin" />
          <span>{isEn ? 'Loading...' : 'Yükleniyor...'}</span>
        </div>
      ) : !gcalApi ? (
        <p className="text-[var(--text-muted)]">
          {isEn
            ? 'Google Calendar integration requires the desktop app.'
            : 'Google Calendar entegrasyonu masaüstü uygulamasında çalışır.'}
        </p>
      ) : !status?.connected ? (
        <div className="space-y-3">
          <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
            {isEn
              ? 'Connect your Google account to sync events two-way with this Base.'
              : 'Bu Base ile etkinlikleri iki yönlü senkronize etmek için Google hesabınızı bağlayın.'}
          </p>

          {!status?.hasCustomClientId && !status?.hasDefaultClientId && (
            <div className="space-y-1.5">
              <label className="block text-[11px] text-[var(--text-muted)]">
                Google Desktop OAuth Client ID
              </label>
              <input
                type="text"
                value={clientIdInput}
                onChange={(e) => setClientIdInput(e.target.value)}
                placeholder="123456-xxx.apps.googleusercontent.com"
                className="w-full px-2 py-1.5 text-[11.5px] rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <p className="text-[10.5px] text-[var(--text-muted)]">
                {isEn
                  ? 'You can also configure this in Settings → Google Calendar.'
                  : 'Bunu Ayarlar → Google Calendar bölümünden de ayarlayabilirsiniz.'}
              </p>
            </div>
          )}

          <button
            type="button"
            disabled={
              connecting ||
              (!status?.hasCustomClientId &&
                !status?.hasDefaultClientId &&
                !clientIdInput.trim())
            }
            onClick={handleSaveClientAndConnect}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 font-medium transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {connecting ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Link2 size={13} />
            )}
            <span>
              {isEn ? 'Connect Google Account' : 'Google Hesabını Bağla'}
            </span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-[11px] bg-[var(--vsc-editor-bg)] px-2.5 py-1.5 rounded border border-[var(--vsc-border)]">
            <span className="inline-flex items-center gap-1.5 text-emerald-500 font-medium truncate">
              <CheckCircle2 size={12} />
              <span className="truncate">{status.email || 'Google'}</span>
            </span>
            <span className="text-[var(--text-muted)] flex items-center gap-1">
              <Settings size={11} />
              {isEn ? 'Two-way' : 'İki yönlü'}
            </span>
          </div>

          <div className="space-y-2">
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                {isEn ? 'Target Google Calendar' : 'Hedef Google Takvimi'}
              </label>
              <select
                value={selectedCalendarId}
                onChange={(e) => setSelectedCalendarId(e.target.value)}
                className="w-full px-2 py-1.5 text-xs rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                {calendars.map((cal) => (
                  <option key={cal.id} value={cal.id}>
                    {cal.summary}
                    {cal.primary ? (isEn ? ' (Primary)' : ' (Ana)') : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                {isEn ? 'Base Date Property' : 'Base Tarih Alanı'}
              </label>
              <select
                value={selectedDateProp}
                onChange={(e) => setSelectedDateProp(e.target.value)}
                className="w-full px-2 py-1.5 text-xs rounded border border-[var(--vsc-border)] bg-[var(--vsc-editor-bg)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                {dateProps.length > 0 ? (
                  dateProps.map((dp) => (
                    <option key={dp.key} value={dp.key}>
                      {dp.label} ({dp.key})
                    </option>
                  ))
                ) : (
                  <option value="dueDate">dueDate</option>
                )}
              </select>
            </div>

            <label className="flex items-center gap-2 text-[11.5px] text-[var(--text-secondary)] cursor-pointer select-none pt-0.5">
              <input
                type="checkbox"
                checked={autoSync}
                onChange={(e) => setAutoSync(e.target.checked)}
                className="rounded border-[var(--vsc-border)] accent-[var(--accent)]"
              />
              <span>
                {isEn
                  ? 'Auto-sync when opening Calendar view'
                  : 'Takvim görünümü açıldığında otomatik eşitle'}
              </span>
            </label>
          </div>

          {syncMeta.lastSyncedAt && (
            <p className="text-[10.5px] text-[var(--text-muted)]">
              {isEn ? 'Last synced: ' : 'Son eşitleme: '}
              {new Date(syncMeta.lastSyncedAt).toLocaleString(
                isEn ? 'en-US' : 'tr-TR',
                { dateStyle: 'short', timeStyle: 'short' }
              )}
            </p>
          )}

          {lastResult && (
            <div className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-400">
              {isEn
                ? `Synced: +${lastResult.pulledCreated} pulled, ~${lastResult.pulledUpdated} updated, ↑${lastResult.pushedCreated + lastResult.pushedUpdated} pushed.`
                : `Eşitlendi: +${lastResult.pulledCreated} çekildi, ~${lastResult.pulledUpdated} güncellendi, ↑${lastResult.pushedCreated + lastResult.pushedUpdated} gönderildi.`}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={syncing || !selectedCalendarId || readOnly}
              onClick={handleSyncNow}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 font-medium transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
              <span>
                {syncing
                  ? isEn
                    ? 'Syncing...'
                    : 'Eşitleniyor...'
                  : isEn
                    ? 'Sync Now'
                    : 'Şimdi Eşitle'}
              </span>
            </button>

            {base.googleCalendarSync?.enabled && onUpdateBaseConfig && (
              <button
                type="button"
                onClick={handleDisconnectCalendarFromBase}
                className="px-2.5 py-1.5 rounded border border-[var(--vsc-border)] hover:border-red-500/40 text-[var(--text-muted)] hover:text-red-400 transition cursor-pointer"
                title={isEn ? 'Unlink calendar from this Base' : 'Bu Base ile bağlantıyı kaldır'}
              >
                {isEn ? 'Unlink' : 'Kaldır'}
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-400">
          {error}
        </div>
      )}
    </div>
  );
};

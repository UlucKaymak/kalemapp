import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { shell } from 'electron';
import type {
  GoogleCalendarConnectionStatus,
  GoogleCalendarEvent,
  GoogleCalendarEventInput,
  GoogleCalendarInfo,
  GoogleCalendarSyncMeta,
} from '../shared/types';

const TOKENS_SECRET_KEY = 'kalemlique_gcal_tokens';
const CLIENT_CONFIG_SECRET_KEY = 'kalemlique_gcal_client_config';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v2/userinfo';
const GOOGLE_CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

export interface SecretStoreAdapter {
  read: (key: string) => Promise<string | null>;
  write: (key: string, value: string) => Promise<boolean>;
  del: (key: string) => Promise<boolean>;
}

interface StoredClientConfig {
  clientId: string;
  clientSecret?: string;
}

interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  email?: string;
}

function base64UrlEncode(buf: Buffer): string {
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = base64UrlEncode(crypto.randomBytes(32));
  const challenge = base64UrlEncode(
    crypto.createHash('sha256').update(verifier).digest()
  );
  return { verifier, challenge };
}

declare const __KALEM_GOOGLE_CLIENT_ID__: string | undefined;
declare const __KALEM_GOOGLE_CLIENT_SECRET__: string | undefined;

function getDefaultClientConfig(): StoredClientConfig | null {
  const buildClientId =
    typeof __KALEM_GOOGLE_CLIENT_ID__ === 'string'
      ? __KALEM_GOOGLE_CLIENT_ID__
      : '';
  const buildClientSecret =
    typeof __KALEM_GOOGLE_CLIENT_SECRET__ === 'string'
      ? __KALEM_GOOGLE_CLIENT_SECRET__
      : '';
  const clientId = (
    process.env.KALEMLIQUE_GOOGLE_CLIENT_ID || buildClientId
  ).trim();
  const clientSecret = (
    process.env.KALEMLIQUE_GOOGLE_CLIENT_SECRET || buildClientSecret
  ).trim();
  if (!clientId) return null;
  return {
    clientId,
    ...(clientSecret ? { clientSecret } : {}),
  };
}

function normalizeGoogleApiEvent(
  calendarId: string,
  raw: Record<string, unknown>
): GoogleCalendarEvent {
  const startObj = (raw.start || {}) as Record<string, unknown>;
  const endObj = (raw.end || {}) as Record<string, unknown>;
  const allDay = typeof startObj.date === 'string' && !startObj.dateTime;
  const start = String(startObj.date || startObj.dateTime || '');
  const end =
    typeof endObj.date === 'string'
      ? endObj.date
      : typeof endObj.dateTime === 'string'
        ? endObj.dateTime
        : undefined;

  return {
    id: String(raw.id || ''),
    calendarId,
    summary: typeof raw.summary === 'string' ? raw.summary : '(Untitled Event)',
    ...(typeof raw.description === 'string' ? { description: raw.description } : {}),
    start,
    ...(end ? { end } : {}),
    allDay,
    ...(typeof raw.updated === 'string' ? { updated: raw.updated } : {}),
    ...(raw.status === 'confirmed' ||
    raw.status === 'tentative' ||
    raw.status === 'cancelled'
      ? { status: raw.status }
      : {}),
    ...(typeof raw.htmlLink === 'string' ? { htmlLink: raw.htmlLink } : {}),
    ...(typeof raw.location === 'string' ? { location: raw.location } : {}),
    ...(typeof raw.recurringEventId === 'string' && raw.recurringEventId.trim()
      ? { recurringEventId: raw.recurringEventId.trim() }
      : {}),
  };
}

function toGoogleEventPayload(
  input: Partial<GoogleCalendarEventInput>
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (typeof input.summary === 'string') payload.summary = input.summary;
  if (typeof input.description === 'string') payload.description = input.description;
  if (typeof input.location === 'string') payload.location = input.location;

  if (typeof input.start === 'string' && input.start.trim()) {
    const isAllDay =
      input.allDay === true || /^\d{4}-\d{2}-\d{2}$/.test(input.start.trim());
    if (isAllDay) {
      const startDate = input.start.trim().slice(0, 10);
      payload.start = { date: startDate };
      const endDate =
        typeof input.end === 'string' && input.end.trim()
          ? input.end.trim().slice(0, 10)
          : startDate;
      payload.end = { date: endDate };
    } else {
      payload.start = { dateTime: input.start.trim() };
      if (typeof input.end === 'string' && input.end.trim()) {
        payload.end = { dateTime: input.end.trim() };
      }
    }
  }
  return payload;
}

export class GoogleCalendarService {
  private secrets: SecretStoreAdapter;
  private syncMetaPath: string;
  private lastError: string | undefined;

  constructor(opts: { secrets: SecretStoreAdapter; userDataPath: string }) {
    this.secrets = opts.secrets;
    this.syncMetaPath = path.join(opts.userDataPath, 'gcal-sync-meta.json');
  }

  private async getCustomClientConfig(): Promise<StoredClientConfig | null> {
    const raw = await this.secrets.read(CLIENT_CONFIG_SECRET_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<StoredClientConfig>;
      if (typeof parsed.clientId === 'string' && parsed.clientId.trim()) {
        return {
          clientId: parsed.clientId.trim(),
          ...(typeof parsed.clientSecret === 'string' && parsed.clientSecret.trim()
            ? { clientSecret: parsed.clientSecret.trim() }
            : {}),
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private async resolveEffectiveClientConfig(): Promise<StoredClientConfig | null> {
    return (await this.getCustomClientConfig()) || getDefaultClientConfig();
  }

  private async readTokens(): Promise<StoredTokens | null> {
    const raw = await this.secrets.read(TOKENS_SECRET_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<StoredTokens>;
      if (typeof parsed.accessToken === 'string' && parsed.accessToken) {
        return {
          accessToken: parsed.accessToken,
          refreshToken: parsed.refreshToken,
          expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : 0,
          email: parsed.email,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private async writeTokens(tokens: StoredTokens): Promise<void> {
    await this.secrets.write(TOKENS_SECRET_KEY, JSON.stringify(tokens));
  }

  async getStatus(): Promise<GoogleCalendarConnectionStatus> {
    const custom = await this.getCustomClientConfig();
    const def = getDefaultClientConfig();
    const tokens = await this.readTokens();
    return {
      connected: Boolean(tokens?.accessToken || tokens?.refreshToken),
      ...(tokens?.email ? { email: tokens.email } : {}),
      hasCustomClientId: Boolean(custom?.clientId),
      hasDefaultClientId: Boolean(def?.clientId),
      ...(custom?.clientId ? { clientId: custom.clientId } : {}),
      ...(this.lastError ? { lastError: this.lastError } : {}),
    };
  }

  async saveClientConfig(config: {
    clientId: string;
    clientSecret?: string;
  }): Promise<GoogleCalendarConnectionStatus> {
    const trimmedId = (config.clientId || '').trim();
    const trimmedSecret = (config.clientSecret || '').trim();
    if (!trimmedId) {
      await this.secrets.del(CLIENT_CONFIG_SECRET_KEY);
    } else {
      await this.secrets.write(
        CLIENT_CONFIG_SECRET_KEY,
        JSON.stringify({
          clientId: trimmedId,
          ...(trimmedSecret ? { clientSecret: trimmedSecret } : {}),
        })
      );
    }
    this.lastError = undefined;
    return this.getStatus();
  }

  async disconnect(): Promise<GoogleCalendarConnectionStatus> {
    await this.secrets.del(TOKENS_SECRET_KEY);
    this.lastError = undefined;
    return this.getStatus();
  }

  async connect(): Promise<GoogleCalendarConnectionStatus> {
    const clientConfig = await this.resolveEffectiveClientConfig();
    if (!clientConfig) {
      const errMsg =
        'Google OAuth Client ID is not configured. Please enter a free Google Desktop OAuth Client ID in Settings.';
      this.lastError = errMsg;
      throw new Error(errMsg);
    }

    const { verifier, challenge } = createPkcePair();
    const state = base64UrlEncode(crypto.randomBytes(16));

    const authCode = await new Promise<string>((resolve, reject) => {
      let settled = false;
      const server = http.createServer((req, res) => {
        try {
          const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
          if (reqUrl.pathname !== '/oauth2callback') {
            res.writeHead(404);
            res.end('Not found');
            return;
          }

          const returnedState = reqUrl.searchParams.get('state');
          const code = reqUrl.searchParams.get('code');
          const err = reqUrl.searchParams.get('error');

          if (err) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              '<html><body style="font-family:sans-serif;padding:32px;text-align:center;"><h2>Google Calendar Bağlantısı İptal Edildi</h2><p>Bu pencereyi kapatabilirsiniz.</p></body></html>'
            );
            if (!settled) {
              settled = true;
              cleanup();
              reject(new Error(`Google OAuth error: ${err}`));
            }
            return;
          }

          if (!code || returnedState !== state) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              '<html><body style="font-family:sans-serif;padding:32px;text-align:center;"><h2>Geçersiz OAuth Yanıtı</h2><p>Lütfen tekrar deneyin.</p></body></html>'
            );
            if (!settled) {
              settled = true;
              cleanup();
              reject(new Error('Invalid OAuth state or missing authorization code.'));
            }
            return;
          }

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            '<html><body style="font-family:sans-serif;padding:32px;text-align:center;background:#1e1c1a;color:#f5efe6;"><h2>Google Calendar Bağlandı!</h2><p>Kalemlique uygulamasına dönebilirsiniz. Bu sekmeyi kapatabilirsiniz.</p></body></html>'
          );
          if (!settled) {
            settled = true;
            cleanup();
            resolve(code);
          }
        } catch (err) {
          if (!settled) {
            settled = true;
            cleanup();
            reject(err instanceof Error ? err : new Error(String(err)));
          }
        }
      });

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          cleanup();
          reject(new Error('Google OAuth timed out after 3 minutes.'));
        }
      }, 180_000);

      const cleanup = () => {
        clearTimeout(timeout);
        try {
          server.close();
        } catch {
          // ignore
        }
      };

      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (!addr || typeof addr === 'string') {
          settled = true;
          cleanup();
          reject(new Error('Could not bind local OAuth callback server.'));
          return;
        }
        const redirectUri = `http://127.0.0.1:${addr.port}/oauth2callback`;
        const authUrl = new URL(GOOGLE_AUTH_ENDPOINT);
        authUrl.searchParams.set('client_id', clientConfig.clientId);
        authUrl.searchParams.set('redirect_uri', redirectUri);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('scope', GOOGLE_SCOPES);
        authUrl.searchParams.set('access_type', 'offline');
        authUrl.searchParams.set('prompt', 'consent');
        authUrl.searchParams.set('code_challenge', challenge);
        authUrl.searchParams.set('code_challenge_method', 'S256');
        authUrl.searchParams.set('state', state);

        // Save redirectUri on server instance via closure by wrapping token exchange
        (server as unknown as { __redirectUri?: string }).__redirectUri = redirectUri;
        void shell.openExternal(authUrl.toString());
      });

      // Attach redirectUri getter to resolve flow
      server.on('listening', () => {
        const addr = server.address();
        if (addr && typeof addr !== 'string') {
          this.pendingRedirectUri = `http://127.0.0.1:${addr.port}/oauth2callback`;
        }
      });
    });

    const redirectUri = this.pendingRedirectUri || 'http://127.0.0.1/oauth2callback';
    const tokenParams = new URLSearchParams({
      code: authCode,
      client_id: clientConfig.clientId,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    });
    if (clientConfig.clientSecret) {
      tokenParams.set('client_secret', clientConfig.clientSecret);
    }

    const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams.toString(),
    });
    const tokenData = (await tokenRes.json()) as Record<string, unknown>;
    if (!tokenRes.ok || typeof tokenData.access_token !== 'string') {
      const msg =
        typeof tokenData.error_description === 'string'
          ? tokenData.error_description
          : typeof tokenData.error === 'string'
            ? tokenData.error
            : `Token exchange failed (${tokenRes.status})`;
      this.lastError = msg;
      throw new Error(msg);
    }

    const accessToken = tokenData.access_token;
    const refreshToken =
      typeof tokenData.refresh_token === 'string' ? tokenData.refresh_token : undefined;
    const expiresIn =
      typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3600;

    let email: string | undefined;
    try {
      const userRes = await fetch(GOOGLE_USERINFO_ENDPOINT, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (userRes.ok) {
        const userJson = (await userRes.json()) as Record<string, unknown>;
        if (typeof userJson.email === 'string') {
          email = userJson.email;
        }
      }
    } catch {
      // Non-fatal
    }

    await this.writeTokens({
      accessToken,
      refreshToken,
      expiresAt: Date.now() + expiresIn * 1000,
      email,
    });
    this.lastError = undefined;
    return this.getStatus();
  }

  private pendingRedirectUri: string | null = null;

  private async getValidAccessToken(): Promise<string> {
    const tokens = await this.readTokens();
    if (!tokens) {
      throw new Error('Google Calendar is not connected.');
    }
    if (Date.now() < tokens.expiresAt - 60_000) {
      return tokens.accessToken;
    }
    if (!tokens.refreshToken) {
      throw new Error('Google session expired. Please reconnect Google Calendar.');
    }
    const clientConfig = await this.resolveEffectiveClientConfig();
    if (!clientConfig) {
      throw new Error('Google OAuth Client ID is missing.');
    }

    const params = new URLSearchParams({
      client_id: clientConfig.clientId,
      refresh_token: tokens.refreshToken,
      grant_type: 'refresh_token',
    });
    if (clientConfig.clientSecret) {
      params.set('client_secret', clientConfig.clientSecret);
    }

    const res = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok || typeof data.access_token !== 'string') {
      const msg =
        typeof data.error_description === 'string'
          ? data.error_description
          : 'Failed to refresh Google access token.';
      this.lastError = msg;
      throw new Error(msg);
    }

    const expiresIn = typeof data.expires_in === 'number' ? data.expires_in : 3600;
    await this.writeTokens({
      accessToken: data.access_token,
      refreshToken:
        typeof data.refresh_token === 'string'
          ? data.refresh_token
          : tokens.refreshToken,
      expiresAt: Date.now() + expiresIn * 1000,
      email: tokens.email,
    });
    this.lastError = undefined;
    return data.access_token;
  }

  private async apiFetch<T>(
    endpointPath: string,
    init: RequestInit = {}
  ): Promise<T> {
    const token = await this.getValidAccessToken();
    const res = await fetch(`${GOOGLE_CALENDAR_API_BASE}${endpointPath}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    });
    if (res.status === 204) {
      return undefined as T;
    }
    const text = await res.text();
    const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    if (!res.ok) {
      const errObj = parsed.error as Record<string, unknown> | undefined;
      const msg =
        (typeof errObj?.message === 'string' && errObj.message) ||
        `Google Calendar API error (${res.status})`;
      this.lastError = msg;
      throw new Error(msg);
    }
    return parsed as T;
  }

  async listCalendars(): Promise<GoogleCalendarInfo[]> {
    const data = await this.apiFetch<{ items?: Array<Record<string, unknown>> }>(
      '/users/me/calendarList?minAccessRole=writer'
    );
    const items = Array.isArray(data.items) ? data.items : [];
    return items.map((item) => ({
      id: String(item.id || ''),
      summary: String(item.summaryOverride || item.summary || item.id || 'Calendar'),
      primary: Boolean(item.primary),
      ...(typeof item.backgroundColor === 'string'
        ? { backgroundColor: item.backgroundColor }
        : {}),
      ...(typeof item.accessRole === 'string'
        ? { accessRole: item.accessRole }
        : {}),
    }));
  }

  async createCalendar(params: {
    summary: string;
    description?: string;
  }): Promise<GoogleCalendarInfo> {
    const summary = params.summary.trim() || 'Kalemlique';
    const created = await this.apiFetch<Record<string, unknown>>('/calendars', {
      method: 'POST',
      body: JSON.stringify({
        summary,
        ...(params.description ? { description: params.description } : {}),
      }),
    });
    return {
      id: String(created.id || ''),
      summary: String(created.summary || summary),
      primary: false,
      ...(typeof created.backgroundColor === 'string'
        ? { backgroundColor: created.backgroundColor }
        : {}),
      accessRole: 'owner',
    };
  }

  async ensureVaultCalendar(params: {
    vaultName: string;
  }): Promise<GoogleCalendarInfo> {
    const targetName = (params.vaultName || '').trim() || 'Kalemlique';
    const calendars = await this.listCalendars();
    const existing = calendars.find(
      (c) => !c.primary && c.summary.trim().toLowerCase() === targetName.toLowerCase()
    );
    if (existing) return existing;
    return this.createCalendar({
      summary: targetName,
      description: `Synced with Kalemlique Vault: ${targetName}`,
    });
  }

  async listEvents(params: {
    calendarId: string;
    timeMin?: string;
    timeMax?: string;
  }): Promise<GoogleCalendarEvent[]> {
    const all: GoogleCalendarEvent[] = [];
    let pageToken: string | undefined;

    do {
      const qs = new URLSearchParams({
        singleEvents: 'true',
        maxResults: '250',
        showDeleted: 'true',
      });
      if (params.timeMin) qs.set('timeMin', params.timeMin);
      if (params.timeMax) qs.set('timeMax', params.timeMax);
      if (pageToken) qs.set('pageToken', pageToken);

      const encodedId = encodeURIComponent(params.calendarId);
      const data = await this.apiFetch<{
        items?: Array<Record<string, unknown>>;
        nextPageToken?: string;
      }>(`/calendars/${encodedId}/events?${qs.toString()}`);

      const items = Array.isArray(data.items) ? data.items : [];
      for (const item of items) {
        all.push(normalizeGoogleApiEvent(params.calendarId, item));
      }
      pageToken =
        typeof data.nextPageToken === 'string' ? data.nextPageToken : undefined;
    } while (pageToken);

    return all;
  }

  async createEvent(params: {
    calendarId: string;
    event: GoogleCalendarEventInput;
  }): Promise<GoogleCalendarEvent> {
    const encodedId = encodeURIComponent(params.calendarId);
    const created = await this.apiFetch<Record<string, unknown>>(
      `/calendars/${encodedId}/events`,
      {
        method: 'POST',
        body: JSON.stringify(toGoogleEventPayload(params.event)),
      }
    );
    return normalizeGoogleApiEvent(params.calendarId, created);
  }

  async updateEvent(params: {
    calendarId: string;
    eventId: string;
    event: Partial<GoogleCalendarEventInput>;
  }): Promise<GoogleCalendarEvent> {
    const encodedCal = encodeURIComponent(params.calendarId);
    const encodedEvent = encodeURIComponent(params.eventId);
    const updated = await this.apiFetch<Record<string, unknown>>(
      `/calendars/${encodedCal}/events/${encodedEvent}`,
      {
        method: 'PATCH',
        body: JSON.stringify(toGoogleEventPayload(params.event)),
      }
    );
    return normalizeGoogleApiEvent(params.calendarId, updated);
  }

  async deleteEvent(params: {
    calendarId: string;
    eventId: string;
  }): Promise<boolean> {
    const encodedCal = encodeURIComponent(params.calendarId);
    const encodedEvent = encodeURIComponent(params.eventId);
    await this.apiFetch<void>(`/calendars/${encodedCal}/events/${encodedEvent}`, {
      method: 'DELETE',
    });
    return true;
  }

  private async readAllSyncMeta(): Promise<Record<string, GoogleCalendarSyncMeta>> {
    try {
      const raw = await fs.readFile(this.syncMetaPath, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  async getSyncMeta(baseId: string): Promise<GoogleCalendarSyncMeta> {
    const all = await this.readAllSyncMeta();
    return all[baseId] || {};
  }

  async setSyncMeta(
    baseId: string,
    meta: GoogleCalendarSyncMeta
  ): Promise<GoogleCalendarSyncMeta> {
    const all = await this.readAllSyncMeta();
    all[baseId] = { ...(all[baseId] || {}), ...meta };
    await fs.mkdir(path.dirname(this.syncMetaPath), { recursive: true });
    await fs.writeFile(this.syncMetaPath, JSON.stringify(all, null, 2), 'utf8');
    return all[baseId];
  }
}

import crypto from 'node:crypto';
import http from 'node:http';
import { shell } from 'electron';
import type {
  GoogleDriveConnectionStatus,
  GoogleDriveDownloadedFile,
  GoogleDriveFileItem,
  GoogleSharedDriveInfo,
} from '../shared/types';
import type { SecretStoreAdapter } from './googleCalendarService';

const DRIVE_TOKENS_SECRET_KEY = 'kalemlique_gdrive_tokens';
const CLIENT_CONFIG_SECRET_KEY = 'kalemlique_gcal_client_config';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v2/userinfo';
const GOOGLE_DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

declare const __KALEM_GOOGLE_CLIENT_ID__: string | undefined;
declare const __KALEM_GOOGLE_CLIENT_SECRET__: string | undefined;

interface StoredClientConfig {
  clientId: string;
  clientSecret?: string;
}

interface StoredDriveTokens {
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

function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'drive-file';
}

export class GoogleDriveService {
  private secrets: SecretStoreAdapter;
  private lastError: string | undefined;
  private pendingRedirectUri: string | null = null;

  constructor(opts: { secrets: SecretStoreAdapter }) {
    this.secrets = opts.secrets;
  }

  private async resolveClientConfig(): Promise<StoredClientConfig> {
    const raw = await this.secrets.read(CLIENT_CONFIG_SECRET_KEY);
    if (raw) {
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
      } catch {
        // fall through
      }
    }
    const buildClientId =
      typeof __KALEM_GOOGLE_CLIENT_ID__ === 'string'
        ? __KALEM_GOOGLE_CLIENT_ID__
        : '';
    const buildClientSecret =
      typeof __KALEM_GOOGLE_CLIENT_SECRET__ === 'string'
        ? __KALEM_GOOGLE_CLIENT_SECRET__
        : '';
    return {
      clientId: (
        process.env.KALEMLIQUE_GOOGLE_CLIENT_ID || buildClientId
      ).trim(),
      clientSecret: (
        process.env.KALEMLIQUE_GOOGLE_CLIENT_SECRET || buildClientSecret
      ).trim(),
    };
  }

  private async readTokens(): Promise<StoredDriveTokens | null> {
    const raw = await this.secrets.read(DRIVE_TOKENS_SECRET_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<StoredDriveTokens>;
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

  private async writeTokens(tokens: StoredDriveTokens): Promise<void> {
    await this.secrets.write(DRIVE_TOKENS_SECRET_KEY, JSON.stringify(tokens));
  }

  async getStatus(): Promise<GoogleDriveConnectionStatus> {
    const tokens = await this.readTokens();
    return {
      connected: Boolean(tokens?.accessToken || tokens?.refreshToken),
      ...(tokens?.email ? { email: tokens.email } : {}),
      ...(this.lastError ? { lastError: this.lastError } : {}),
    };
  }

  async disconnect(): Promise<GoogleDriveConnectionStatus> {
    await this.secrets.del(DRIVE_TOKENS_SECRET_KEY);
    this.lastError = undefined;
    return this.getStatus();
  }

  async connect(): Promise<GoogleDriveConnectionStatus> {
    const clientConfig = await this.resolveClientConfig();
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
              '<html><body style="font-family:sans-serif;padding:32px;text-align:center;"><h2>Google Drive Bağlantısı İptal Edildi</h2><p>Bu pencereyi kapatabilirsiniz.</p></body></html>'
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
            '<html><body style="font-family:sans-serif;padding:32px;text-align:center;background:#1e1c1a;color:#f5efe6;"><h2>Google Drive Bağlandı!</h2><p>Kalemlique uygulamasına dönebilirsiniz. Bu sekmeyi kapatabilirsiniz.</p></body></html>'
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
          reject(new Error('Google Drive OAuth timed out after 3 minutes.'));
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
        this.pendingRedirectUri = redirectUri;
        const authUrl = new URL(GOOGLE_AUTH_ENDPOINT);
        authUrl.searchParams.set('client_id', clientConfig.clientId);
        authUrl.searchParams.set('redirect_uri', redirectUri);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('scope', GOOGLE_DRIVE_SCOPES);
        authUrl.searchParams.set('access_type', 'offline');
        authUrl.searchParams.set('prompt', 'consent');
        authUrl.searchParams.set('code_challenge', challenge);
        authUrl.searchParams.set('code_challenge_method', 'S256');
        authUrl.searchParams.set('state', state);

        void shell.openExternal(authUrl.toString());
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

  private async getValidAccessToken(): Promise<string> {
    const tokens = await this.readTokens();
    if (!tokens) {
      throw new Error('Google Drive is not connected.');
    }
    if (Date.now() < tokens.expiresAt - 60_000) {
      return tokens.accessToken;
    }
    if (!tokens.refreshToken) {
      throw new Error('Google Drive session expired. Please reconnect.');
    }
    const clientConfig = await this.resolveClientConfig();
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
          : 'Failed to refresh Google Drive access token.';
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

  private async apiFetchJson<T>(endpointPath: string): Promise<T> {
    const token = await this.getValidAccessToken();
    const res = await fetch(`${GOOGLE_DRIVE_API_BASE}${endpointPath}`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const text = await res.text();
    const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    if (!res.ok) {
      const errObj = parsed.error as Record<string, unknown> | undefined;
      const msg =
        (typeof errObj?.message === 'string' && errObj.message) ||
        `Google Drive API error (${res.status})`;
      this.lastError = msg;
      throw new Error(msg);
    }
    return parsed as T;
  }

  async listSharedDrives(): Promise<GoogleSharedDriveInfo[]> {
    const data = await this.apiFetchJson<{
      drives?: Array<Record<string, unknown>>;
    }>('/drives?pageSize=50');
    const drives = Array.isArray(data.drives) ? data.drives : [];
    return drives.map((d) => ({
      id: String(d.id || ''),
      name: String(d.name || 'Shared Drive'),
    }));
  }

  async listFiles(params: {
    driveId?: string;
    folderId?: string;
    sharedWithMe?: boolean;
    query?: string;
  }): Promise<GoogleDriveFileItem[]> {
    const qs = new URLSearchParams({
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      pageSize: '100',
      orderBy: 'folder,modifiedTime desc',
      fields:
        'files(id,name,mimeType,size,modifiedTime,webViewLink,driveId)',
    });

    const qParts: string[] = ['trashed = false'];
    if (params.query && params.query.trim()) {
      const escaped = params.query.trim().replace(/'/g, "\\'");
      qParts.push(`name contains '${escaped}'`);
    } else if (params.folderId) {
      qParts.push(`'${params.folderId}' in parents`);
    } else if (params.sharedWithMe) {
      qParts.push('sharedWithMe = true');
    } else if (params.driveId) {
      qParts.push(`'${params.driveId}' in parents`);
    } else {
      qParts.push(`'root' in parents`);
    }

    qs.set('q', qParts.join(' and '));

    if (params.driveId) {
      qs.set('corpora', 'drive');
      qs.set('driveId', params.driveId);
    } else {
      qs.set('corpora', 'allDrives');
    }

    const data = await this.apiFetchJson<{
      files?: Array<Record<string, unknown>>;
    }>(`/files?${qs.toString()}`);

    const files = Array.isArray(data.files) ? data.files : [];
    return files.map((f) => {
      const mimeType = String(f.mimeType || 'application/octet-stream');
      return {
        id: String(f.id || ''),
        name: String(f.name || 'Untitled'),
        mimeType,
        isFolder: mimeType === 'application/vnd.google-apps.folder',
        ...(typeof f.size === 'string' && Number.isFinite(Number(f.size))
          ? { size: Number(f.size) }
          : {}),
        ...(typeof f.modifiedTime === 'string'
          ? { modifiedTime: f.modifiedTime }
          : {}),
        ...(typeof f.webViewLink === 'string'
          ? { webViewLink: f.webViewLink }
          : {}),
        ...(typeof f.driveId === 'string' ? { driveId: f.driveId } : {}),
      };
    });
  }

  async downloadFile(params: {
    fileId: string;
    fileName: string;
    mimeType: string;
  }): Promise<GoogleDriveDownloadedFile> {
    const token = await this.getValidAccessToken();
    const encodedId = encodeURIComponent(params.fileId);
    const cleanName = sanitizeFileName(params.fileName);

    // Google Docs -> export as Markdown (fallback to plain text)
    if (params.mimeType === 'application/vnd.google-apps.document') {
      let res = await fetch(
        `${GOOGLE_DRIVE_API_BASE}/files/${encodedId}/export?mimeType=${encodeURIComponent('text/markdown')}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) {
        res = await fetch(
          `${GOOGLE_DRIVE_API_BASE}/files/${encodedId}/export?mimeType=${encodeURIComponent('text/plain')}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
      }
      if (!res.ok) {
        throw new Error(`Failed to export Google Doc (${res.status})`);
      }
      const content = await res.text();
      return {
        kind: 'markdown',
        fileName: cleanName.replace(/\.md$/i, '') + '.md',
        mimeType: 'text/markdown',
        content,
      };
    }

    // Google Sheets -> export as CSV
    if (params.mimeType === 'application/vnd.google-apps.spreadsheet') {
      const res = await fetch(
        `${GOOGLE_DRIVE_API_BASE}/files/${encodedId}/export?mimeType=${encodeURIComponent('text/csv')}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) {
        throw new Error(`Failed to export Google Sheet (${res.status})`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      return {
        kind: 'binary',
        fileName: cleanName.replace(/\.csv$/i, '') + '.csv',
        mimeType: 'text/csv',
        base64Data: buf.toString('base64'),
      };
    }

    // Google Slides -> export as PDF
    if (params.mimeType === 'application/vnd.google-apps.presentation') {
      const res = await fetch(
        `${GOOGLE_DRIVE_API_BASE}/files/${encodedId}/export?mimeType=${encodeURIComponent('application/pdf')}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) {
        throw new Error(`Failed to export Google Slides (${res.status})`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      return {
        kind: 'binary',
        fileName: cleanName.replace(/\.pdf$/i, '') + '.pdf',
        mimeType: 'application/pdf',
        base64Data: buf.toString('base64'),
      };
    }

    // Standard binary file (PDF, image, DOCX, ZIP, etc.)
    const res = await fetch(
      `${GOOGLE_DRIVE_API_BASE}/files/${encodedId}?alt=media&supportsAllDrives=true`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) {
      throw new Error(`Failed to download Drive file (${res.status})`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    return {
      kind: 'binary',
      fileName: cleanName,
      mimeType: params.mimeType,
      base64Data: buf.toString('base64'),
    };
  }
}

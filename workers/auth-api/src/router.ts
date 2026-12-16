import {
  deriveUserDiscriminator,
  deriveUserIdFromPublicKey,
  generateNonce,
  generateReadableId,
  generateSecureId,
  generateSessionToken,
  sha256Hex,
  verifyEd25519Signature,
} from './crypto';
import type {
  SyncAssetManifest,
  SyncAssetPutOperation,
  SyncAssetRecord,
  SyncPushOperation,
  SyncPushResponse,
  SyncSnapshotResponse,
} from './teamspaceRoom';

export interface TeamspaceRoomStub {
  getSnapshot(): Promise<SyncSnapshotResponse>;
  getChangesSince(sinceRev: number): Promise<SyncSnapshotResponse>;
  pushChanges(
    actorUserId: string,
    operations: SyncPushOperation[]
  ): Promise<SyncPushResponse>;
  notifyMembersChanged(
    actorUserId: string,
    options?: { updatedUserId?: string; permission?: string; removedUserId?: string }
  ): Promise<void>;
  notifySpaceClosed?(actorUserId: string, closedAt: number): Promise<void>;
  destroySpace?(actorUserId: string): Promise<void>;
  listAssets?(): Promise<SyncAssetManifest[]>;
  getAsset?(assetPath: string): Promise<SyncAssetRecord | null>;
  putAsset?(
    actorUserId: string,
    op: SyncAssetPutOperation
  ): Promise<{ rev: number; asset: SyncAssetManifest }>;
  fetch(request: Request): Promise<Response>;
}

export interface TeamspaceRoomNamespace {
  getByName(name: string): TeamspaceRoomStub;
}

export interface ServerlessEnv {
  DB: D1Database;
  TEAMSPACE_ROOM?: TeamspaceRoomNamespace;
  PUBLIC_HOST?: string;
  APP_NAME?: string;
}

interface IdentityRow {
  user_id: string;
  public_key: string;
  username: string;
  display_name: string;
  color: string;
  avatar_url: string | null;
  created_at: number;
  updated_at: number;
}

interface ChallengeRow {
  id: string;
  public_key: string;
  nonce: string;
  expires_at: number;
  consumed_at: number | null;
  created_at: number;
}

interface TeamspaceRow {
  space_id: string;
  local_id: string;
  name: string;
  owner_user_id: string;
  join_policy: string;
  closed_at?: number | null;
  closed_by_user_id?: string | null;
  created_at: number;
  updated_at: number;
}

interface TeamspaceMemberJoinRow {
  space_id: string;
  user_id: string;
  permission: string;
  status: string;
  invited_by_user_id: string | null;
  joined_at: number;
  updated_at: number;
  username: string;
  display_name: string;
  color: string;
  avatar_url: string | null;
}

interface InviteRow {
  code: string;
  space_id: string;
  permission: string;
  max_uses: number;
  uses: number;
  created_by_user_id: string;
  expires_at: number;
  revoked_at: number | null;
  created_at: number;
}

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB for batch sync pushes
const VALID_PERMISSIONS = new Set(['owner', 'admin', 'editor', 'viewer']);
const VALID_STATUSES = new Set(['active', 'pending', 'archived']);
const VALID_JOIN_POLICIES = new Set(['invite_only', 'request_approval']);
const COLOR_PALETTE = ['terracotta', 'sage', 'ochre', 'blue', 'plum', 'rose', 'slate'];

function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(),
    },
  });
}

function errorJson(message: string, status = 400, code?: string): Response {
  return json({ ok: false, error: message, ...(code ? { code } : {}) }, status);
}

function sanitizeUsername(raw: string): string {
  return raw
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '');
}

function buildAuthMessage(challengeId: string, nonce: string): string {
  return `kalemlique:auth:v1:${challengeId}:${nonce}`;
}

function sanitizeAvatarValue(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 220_000) {
    throw new Error('Avatar image is too large (max ~160 KB).');
  }
  if (/^(https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif);base64,)/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function mapIdentity(row: IdentityRow, host: string) {
  const discriminator = deriveUserDiscriminator(row.user_id);
  return {
    userId: row.user_id,
    discriminator,
    tag: `${row.username}#${discriminator}`,
    qualifiedId: `@${row.username}:${host}`,
    publicKey: row.public_key,
    username: row.username,
    displayName: row.display_name,
    color: row.color,
    avatar: row.avatar_url || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMember(row: TeamspaceMemberJoinRow, host: string) {
  const discriminator = deriveUserDiscriminator(row.user_id);
  return {
    userId: row.user_id,
    discriminator,
    tag: `${row.username}#${discriminator}`,
    qualifiedId: `@${row.username}:${host}`,
    handle: row.username,
    name: row.display_name,
    color: row.color,
    avatar: row.avatar_url || undefined,
    permission: row.permission,
    status: row.status,
    joinedAt: row.joined_at,
    updatedAt: row.updated_at,
  };
}

async function readJsonBody<T>(request: Request): Promise<T> {
  const lenHeader = request.headers.get('content-length');
  if (lenHeader && Number(lenHeader) > MAX_BODY_BYTES) {
    throw new Error('Request payload too large.');
  }
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new Error('Request payload too large.');
  }
  if (!text.trim()) return {} as T;
  return JSON.parse(text) as T;
}

async function allocateUniqueUsername(
  db: D1Database,
  seed: string,
  forUserId: string
): Promise<string> {
  const base = sanitizeUsername(seed) || 'user';
  const myTag = deriveUserDiscriminator(forUserId);
  let candidate = base.length >= 2 ? base : `${base}user`;
  let suffix = 2;
  while (true) {
    const existing = await db
      .prepare('SELECT user_id FROM identities WHERE LOWER(username) = ?')
      .bind(candidate.toLowerCase())
      .all<{ user_id: string }>();
    const hasExactTagCollision = (existing.results || []).some(
      (row) => row.user_id !== forUserId && deriveUserDiscriminator(row.user_id) === myTag
    );
    if (!hasExactTagCollision) return candidate;
    candidate = `${base}${suffix}`;
    suffix += 1;
  }
}

async function authenticateRequest(
  request: Request,
  env: ServerlessEnv
): Promise<{ identity: IdentityRow; sessionId: string } | null> {
  let token = '';
  const authHeader = request.headers.get('Authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (match) {
    token = match[1].trim();
  } else {
    // Allow token query param for WebSocket upgrades
    const url = new URL(request.url);
    token = (url.searchParams.get('token') || '').trim();
  }
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT s.id AS session_id, i.*
     FROM identity_sessions s
     INNER JOIN identities i ON i.user_id = s.user_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
     LIMIT 1`
  )
    .bind(tokenHash, now)
    .first<IdentityRow & { session_id: string }>();

  if (!row) return null;
  return { identity: row, sessionId: row.session_id };
}

function canManageMembers(permission: string): boolean {
  return permission === 'owner' || permission === 'admin';
}

function canEditContent(permission: string): boolean {
  return permission === 'owner' || permission === 'admin' || permission === 'editor';
}

function resolvePublicHost(request: Request, env: ServerlessEnv): string {
  if (env.PUBLIC_HOST?.trim()) return env.PUBLIC_HOST.trim().toLowerCase();
  return new URL(request.url).host.toLowerCase();
}

function resolvePublicOrigin(request: Request, env: ServerlessEnv): string {
  const host = resolvePublicHost(request, env);
  const isLocal = /^(127\.0\.0\.1|localhost|\[?::1\]?)(:\d+)?$/i.test(host);
  return `${isLocal ? 'http' : 'https'}://${host}`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderTeamspaceJoinPage(params: {
  appName: string;
  spaceId: string;
  spaceName: string | null;
  inviteCode: string | null;
  deepLink: string;
  valid: boolean;
}): Response {
  const title = params.spaceName
    ? `${params.spaceName} — ${params.appName}`
    : `Teamspace Invite — ${params.appName}`;
  const safeAppName = escapeHtml(params.appName);
  const safeSpaceName = params.spaceName ? escapeHtml(params.spaceName) : null;
  const safeSpaceId = escapeHtml(params.spaceId);
  const safeInviteCode = params.inviteCode ? escapeHtml(params.inviteCode) : null;
  const safeDeepLink = escapeHtml(params.deepLink);

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      --bg: #181615;
      --card: #221f1d;
      --border: #3a3330;
      --text: #f3ece7;
      --muted: #b0a39b;
      --accent: #c96a4b;
      --accent-hover: #d87a5b;
      --code-bg: #151312;
      --sage: #6fb288;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: radial-gradient(circle at top, #2a221e 0%, var(--bg) 65%);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
    }
    .card {
      width: 100%;
      max-width: 500px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 28px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 600;
      color: var(--accent);
      background: rgba(201, 106, 75, 0.14);
      border: 1px solid rgba(201, 106, 75, 0.32);
      border-radius: 999px;
      padding: 4px 10px;
      margin-bottom: 14px;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 22px;
      line-height: 1.25;
      letter-spacing: -0.02em;
    }
    p.sub {
      margin: 0 0 20px;
      font-size: 13.5px;
      line-height: 1.5;
      color: var(--muted);
    }
    .cta {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      padding: 12px 16px;
      border-radius: 10px;
      background: var(--accent);
      color: #fff;
      font-weight: 600;
      font-size: 14px;
      text-decoration: none;
      transition: background 150ms ease;
      margin-bottom: 18px;
    }
    .cta:hover { background: var(--accent-hover); }
    .field {
      margin-bottom: 12px;
    }
    .label {
      display: block;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
      margin-bottom: 5px;
    }
    .copy-row {
      display: flex;
      align-items: center;
      gap: 8px;
      background: var(--code-bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px 10px;
    }
    .copy-row code {
      flex: 1;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace;
      font-size: 12px;
      color: var(--text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .copy-btn {
      border: 1px solid var(--border);
      background: #2b2724;
      color: var(--text);
      border-radius: 6px;
      padding: 5px 10px;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      flex-shrink: 0;
    }
    .copy-btn:hover { border-color: var(--accent); }
    .copy-btn.copied { color: var(--sage); border-color: var(--sage); }
    .hint {
      margin-top: 18px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
      font-size: 12px;
      line-height: 1.55;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="badge">${safeAppName} Teamspace</div>
    ${
      params.valid
        ? `<h1>${safeSpaceName || 'Join Teamspace'}</h1>
    <p class="sub">
      Bu Teamspace davetine katılmak için ${safeAppName} masaüstü uygulamasını açın veya aşağıdaki bilgileri kopyalayın.
    </p>
    <a class="cta" href="${safeDeepLink}">${safeAppName}'de Aç / Open in ${safeAppName}</a>
    <div class="field">
      <span class="label">Teamspace ID</span>
      <div class="copy-row">
        <code>${safeSpaceId}</code>
        <button type="button" class="copy-btn" data-copy="${safeSpaceId}">Copy</button>
      </div>
    </div>
    ${
      safeInviteCode
        ? `<div class="field">
      <span class="label">Invite Code / Davet Kodu</span>
      <div class="copy-row">
        <code>${safeInviteCode}</code>
        <button type="button" class="copy-btn" data-copy="${safeInviteCode}">Copy</button>
      </div>
    </div>`
        : ''
    }
    <div class="hint">
      Uygulama otomatik açılmazsa <strong>${safeAppName} → Ayarlar → Vaultlar → Teamspace ID ile Katıl</strong> penceresine bu linki veya Teamspace ID + Davet Kodunu yapıştırabilirsiniz.
    </div>`
        : `<h1>Invalid Invite Link</h1>
    <p class="sub">
      Bu davet linki geçerli bir Teamspace ID içermiyor. Lütfen Teamspace yöneticisinden yeni bir davet linki isteyin.
    </p>`
    }
  </main>
  <script>
    document.querySelectorAll('[data-copy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var text = btn.getAttribute('data-copy') || '';
        if (!text || !navigator.clipboard) return;
        navigator.clipboard.writeText(text).then(function () {
          var prev = btn.textContent;
          btn.textContent = 'Copied!';
          btn.classList.add('copied');
          setTimeout(function () {
            btn.textContent = prev;
            btn.classList.remove('copied');
          }, 1600);
        });
      });
    });
  </script>
</body>
</html>`;

  return new Response(html, {
    status: params.valid ? 200 : 400,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

export async function handleServerlessRequest(
  request: Request,
  env: ServerlessEnv
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();
  const host = resolvePublicHost(request, env);

  try {
    // Health & Matrix-style Homeserver Discovery
    if (method === 'GET' && path === '/health') {
      return json({
        ok: true,
        service: 'kalemlique-teamspace-server',
        protocol: 'kalemlique-v1',
        auth: ['ed25519'],
        host,
      });
    }

    if (method === 'GET' && path === '/.well-known/kalemlique/server') {
      return json({
        ok: true,
        server: host,
        protocol: 'kalemlique-v1',
        auth: ['ed25519'],
        sync: env.TEAMSPACE_ROOM ? ['durable-object-ws', 'http-delta'] : ['http-metadata'],
      });
    }

    // Browser-friendly Teamspace Invite Landing Page: GET /join/:spaceId?code=inv_...
    if (method === 'GET' && (path === '/join' || path.startsWith('/join/'))) {
      const rawSpaceSegment = path.startsWith('/join/') ? path.slice('/join/'.length) : '';
      let decodedSpaceId = '';
      try {
        decodedSpaceId = decodeURIComponent(
          rawSpaceSegment || url.searchParams.get('space') || url.searchParams.get('spaceId') || ''
        ).trim();
      } catch {
        decodedSpaceId = '';
      }
      const rawCode = (
        url.searchParams.get('code') ||
        url.searchParams.get('invite') ||
        ''
      ).trim();
      const validSpace = /^!spc_[a-z0-9_-]{4,48}:[a-z0-9.:\[\]-]+$/i.test(decodedSpaceId);
      const validCode = /^inv_[a-z0-9_-]{4,64}$/i.test(rawCode) ? rawCode : null;

      let spaceName: string | null = null;
      if (validSpace) {
        const spaceRow = await env.DB.prepare(
          'SELECT name FROM teamspaces WHERE space_id = ? LIMIT 1'
        )
          .bind(decodedSpaceId)
          .first<{ name: string }>()
          .catch(() => null);
        if (spaceRow?.name) {
          spaceName = spaceRow.name;
        }
      }

      const deepLink = validSpace
        ? `kalemlique://join/${encodeURIComponent(decodedSpaceId)}${
            validCode ? `?code=${encodeURIComponent(validCode)}` : ''
          }`
        : 'kalemlique://';

      return renderTeamspaceJoinPage({
        appName: env.APP_NAME?.trim() || 'Kalemlique',
        spaceId: decodedSpaceId,
        spaceName,
        inviteCode: validCode,
        deepLink,
        valid: validSpace,
      });
    }

    // ------------------------------------------------------------------
    // 1. Ed25519 Passwordless, Zero-Email Authentication
    // ------------------------------------------------------------------
    if (method === 'POST' && path === '/v1/auth/challenge') {
      const body = await readJsonBody<{ publicKey?: string }>(request);
      const publicKey = String(body.publicKey || '').trim();
      try {
        await deriveUserIdFromPublicKey(publicKey);
      } catch {
        return errorJson('Invalid Ed25519 public key.', 400, 'INVALID_PUBLIC_KEY');
      }

      const now = Date.now();
      const challengeId = generateSecureId('chl', 10);
      const nonce = generateNonce(24);
      const expiresAt = now + CHALLENGE_TTL_MS;

      await env.DB.prepare(
        `INSERT INTO auth_challenges (id, public_key, nonce, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
        .bind(challengeId, publicKey, nonce, expiresAt, now)
        .run();

      return json({
        ok: true,
        challengeId,
        nonce,
        expiresAt,
        message: buildAuthMessage(challengeId, nonce),
      });
    }

    if (method === 'POST' && path === '/v1/auth/verify') {
      const body = await readJsonBody<{
        challengeId?: string;
        publicKey?: string;
        signature?: string;
        username?: string;
        displayName?: string;
        color?: string;
        avatar?: string;
        deviceName?: string;
      }>(request);

      const challengeId = String(body.challengeId || '').trim();
      const publicKey = String(body.publicKey || '').trim();
      const signature = String(body.signature || '').trim();
      if (!challengeId || !publicKey || !signature) {
        return errorJson(
          'challengeId, publicKey and signature are required.',
          400,
          'MISSING_FIELDS'
        );
      }

      const now = Date.now();
      const challenge = await env.DB.prepare(
        `SELECT * FROM auth_challenges
         WHERE id = ? AND public_key = ? AND consumed_at IS NULL
         LIMIT 1`
      )
        .bind(challengeId, publicKey)
        .first<ChallengeRow>();

      if (!challenge || challenge.expires_at < now) {
        return errorJson('Authentication challenge expired.', 401, 'CHALLENGE_EXPIRED');
      }

      const message = buildAuthMessage(challenge.id, challenge.nonce);
      const valid = await verifyEd25519Signature(publicKey, signature, message);
      if (!valid) {
        return errorJson('Invalid Ed25519 signature.', 401, 'INVALID_SIGNATURE');
      }

      // Single-use challenge consumption
      await env.DB.prepare('UPDATE auth_challenges SET consumed_at = ? WHERE id = ?')
        .bind(now, challenge.id)
        .run();

      const userId = await deriveUserIdFromPublicKey(publicKey);
      let identity = await env.DB.prepare(
        'SELECT * FROM identities WHERE user_id = ? LIMIT 1'
      )
        .bind(userId)
        .first<IdentityRow>();
      let isNewUser = false;

      if (!identity) {
        isNewUser = true;
        const displayName =
          String(body.displayName || '').trim().slice(0, 64) || 'Kalemlique User';
        const username = await allocateUniqueUsername(
          env.DB,
          String(body.username || displayName || userId.slice(4)),
          userId
        );
        const color =
          String(body.color || '').trim().slice(0, 24) ||
          COLOR_PALETTE[Math.abs(userId.charCodeAt(4)) % COLOR_PALETTE.length];
        const avatarUrl =
          body.avatar !== undefined ? sanitizeAvatarValue(body.avatar) : null;

        await env.DB.prepare(
          `INSERT INTO identities (user_id, public_key, username, display_name, color, avatar_url, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(userId, publicKey, username, displayName, color, avatarUrl, now, now)
          .run();

        identity = {
          user_id: userId,
          public_key: publicKey,
          username,
          display_name: displayName,
          color,
          avatar_url: avatarUrl,
          created_at: now,
          updated_at: now,
        };
      } else {
        // Sync client profile metadata if provided on reconnect
        const nextDisplay = body.displayName?.trim()
          ? body.displayName.trim().slice(0, 64)
          : identity.display_name;
        const nextColor = body.color?.trim()
          ? body.color.trim().slice(0, 24)
          : identity.color;
        const nextAvatar =
          body.avatar !== undefined
            ? sanitizeAvatarValue(body.avatar)
            : identity.avatar_url;
        if (
          nextDisplay !== identity.display_name ||
          nextColor !== identity.color ||
          nextAvatar !== identity.avatar_url
        ) {
          await env.DB.prepare(
            'UPDATE identities SET display_name = ?, color = ?, avatar_url = ?, updated_at = ? WHERE user_id = ?'
          )
            .bind(nextDisplay, nextColor, nextAvatar, now, identity.user_id)
            .run();
          identity = {
            ...identity,
            display_name: nextDisplay,
            color: nextColor,
            avatar_url: nextAvatar,
            updated_at: now,
          };
        }
      }

      const sessionToken = generateSessionToken();
      const tokenHash = await sha256Hex(sessionToken);
      const sessionId = generateSecureId('ses', 8);
      const expiresAt = now + SESSION_TTL_MS;

      await env.DB.prepare(
        `INSERT INTO identity_sessions (id, user_id, token_hash, device_name, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
        .bind(
          sessionId,
          identity.user_id,
          tokenHash,
          typeof body.deviceName === 'string' ? body.deviceName.slice(0, 80) : null,
          expiresAt,
          now
        )
        .run();

      return json({
        ok: true,
        token: sessionToken,
        expiresAt,
        isNewUser,
        host,
        identity: mapIdentity(identity, host),
      });
    }

    if (method === 'GET' && path === '/v1/users/check-username') {
      const candidate = sanitizeUsername(url.searchParams.get('username') || '');
      if (!candidate || candidate.length < 2) {
        return json({ ok: true, available: false, reason: 'too_short' });
      }
      const auth = await authenticateRequest(request, env);
      const existing = await env.DB.prepare(
        'SELECT user_id FROM identities WHERE username = ? LIMIT 1'
      )
        .bind(candidate)
        .first<{ user_id: string }>();
      const available =
        !existing || (auth !== null && existing.user_id === auth.identity.user_id);
      return json({ ok: true, available, normalized: candidate });
    }

    // ------------------------------------------------------------------
    // All routes below require a valid Ed25519-backed Bearer session
    // ------------------------------------------------------------------
    const auth = await authenticateRequest(request, env);
    if (!auth) {
      return errorJson('Authentication required.', 401, 'UNAUTHORIZED');
    }

    if (method === 'GET' && path === '/v1/auth/me') {
      const spacesRes = await env.DB.prepare(
        `SELECT t.*, m.permission AS my_permission, m.status AS my_status
         FROM teamspaces t
         INNER JOIN teamspace_members m ON m.space_id = t.space_id
         WHERE m.user_id = ? AND m.status != 'archived'
         ORDER BY t.updated_at DESC`
      )
        .bind(auth.identity.user_id)
        .all<TeamspaceRow & { my_permission: string; my_status: string }>();

      return json({
        ok: true,
        host,
        identity: mapIdentity(auth.identity, host),
        spaces: (spacesRes.results || []).map((s) => ({
          spaceId: s.space_id,
          localId: s.local_id,
          name: s.name,
          ownerUserId: s.owner_user_id,
          joinPolicy: s.join_policy,
          myPermission: s.my_permission,
          myStatus: s.my_status,
          closedAt: s.closed_at ?? null,
          createdAt: s.created_at,
          updatedAt: s.updated_at,
        })),
      });
    }

    if (method === 'POST' && path === '/v1/auth/logout') {
      await env.DB.prepare('UPDATE identity_sessions SET revoked_at = ? WHERE id = ?')
        .bind(Date.now(), auth.sessionId)
        .run();
      return json({ ok: true });
    }

    if (method === 'PATCH' && path === '/v1/users/me') {
      const body = await readJsonBody<{
        displayName?: string;
        username?: string;
        color?: string;
        avatar?: string;
      }>(request);

      const nextDisplayName =
        body.displayName !== undefined
          ? String(body.displayName).trim().slice(0, 64) || auth.identity.display_name
          : auth.identity.display_name;

      let nextUsername = auth.identity.username;
      if (body.username !== undefined) {
        const clean = sanitizeUsername(String(body.username));
        if (!clean || clean.length < 2) {
          return errorJson(
            'Username must be at least 2 English letters/numbers without spaces.',
            400,
            'INVALID_USERNAME'
          );
        }
        const myTag = deriveUserDiscriminator(auth.identity.user_id);
        const existing = await env.DB.prepare(
          'SELECT user_id FROM identities WHERE LOWER(username) = ?'
        )
          .bind(clean.toLowerCase())
          .all<{ user_id: string }>();
        const collision = (existing.results || []).find(
          (row) =>
            row.user_id !== auth.identity.user_id &&
            deriveUserDiscriminator(row.user_id) === myTag
        );
        if (collision) {
          return errorJson(`User tag "${clean}#${myTag}" is already taken.`, 409, 'USERNAME_TAKEN');
        }
        nextUsername = clean;
      }

      const nextColor =
        body.color !== undefined && String(body.color).trim()
          ? String(body.color).trim().slice(0, 24)
          : auth.identity.color;
      const nextAvatar =
        body.avatar !== undefined
          ? sanitizeAvatarValue(body.avatar)
          : auth.identity.avatar_url;
      const now = Date.now();

      await env.DB.prepare(
        `UPDATE identities
         SET display_name = ?, username = ?, color = ?, avatar_url = ?, updated_at = ?
         WHERE user_id = ?`
      )
        .bind(
          nextDisplayName,
          nextUsername,
          nextColor,
          nextAvatar,
          now,
          auth.identity.user_id
        )
        .run();

      const updated: IdentityRow = {
        ...auth.identity,
        display_name: nextDisplayName,
        username: nextUsername,
        color: nextColor,
        avatar_url: nextAvatar,
        updated_at: now,
      };
      return json({ ok: true, identity: mapIdentity(updated, host) });
    }

    // ------------------------------------------------------------------
    // 2. Matrix-Style Teamspaces (!spc_<12hex>:<host>)
    // ------------------------------------------------------------------
    if (method === 'POST' && path === '/v1/spaces') {
      const body = await readJsonBody<{
        name?: string;
        joinPolicy?: string;
      }>(request);

      const name = String(body.name || '').trim().slice(0, 80) || 'Team Vault';
      const joinPolicy = VALID_JOIN_POLICIES.has(String(body.joinPolicy || ''))
        ? String(body.joinPolicy)
        : 'request_approval';

      // Generate a unique human-readable Teamspace ID (e.g. !spc_amber-fox-482:<host>)
      let localId = generateReadableId('spc', 3);
      let spaceId = `!${localId}:${host}`;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const collision = await env.DB.prepare(
          'SELECT 1 AS hit FROM teamspaces WHERE space_id = ? LIMIT 1'
        )
          .bind(spaceId)
          .first<{ hit: number }>();
        if (!collision) break;
        localId = generateReadableId('spc', attempt >= 3 ? 4 : 3);
        spaceId = `!${localId}:${host}`;
      }
      const now = Date.now();

      await env.DB.prepare(
        `INSERT INTO teamspaces (space_id, local_id, name, owner_user_id, join_policy, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(spaceId, localId, name, auth.identity.user_id, joinPolicy, now, now)
        .run();

      await env.DB.prepare(
        `INSERT INTO teamspace_members (space_id, user_id, permission, status, joined_at, updated_at)
         VALUES (?, ?, 'owner', 'active', ?, ?)`
      )
        .bind(spaceId, auth.identity.user_id, now, now)
        .run();

      return json({
        ok: true,
        space: {
          spaceId,
          localId,
          name,
          ownerUserId: auth.identity.user_id,
          joinPolicy,
          myPermission: 'owner',
          myStatus: 'active',
          createdAt: now,
          updatedAt: now,
        },
      });
    }

    if (method === 'GET' && path === '/v1/spaces') {
      const spacesRes = await env.DB.prepare(
        `SELECT t.*, m.permission AS my_permission, m.status AS my_status
         FROM teamspaces t
         INNER JOIN teamspace_members m ON m.space_id = t.space_id
         WHERE m.user_id = ? AND m.status != 'archived'
         ORDER BY t.updated_at DESC`
      )
        .bind(auth.identity.user_id)
        .all<TeamspaceRow & { my_permission: string; my_status: string }>();

      return json({
        ok: true,
        spaces: (spacesRes.results || []).map((s) => ({
          spaceId: s.space_id,
          localId: s.local_id,
          name: s.name,
          ownerUserId: s.owner_user_id,
          joinPolicy: s.join_policy,
          myPermission: s.my_permission,
          myStatus: s.my_status,
          closedAt: s.closed_at ?? null,
          createdAt: s.created_at,
          updatedAt: s.updated_at,
        })),
      });
    }

    // POST /v1/spaces/join — join by Teamspace ID + optional inviteCode
    if (method === 'POST' && path === '/v1/spaces/join') {
      const body = await readJsonBody<{
        spaceId?: string;
        inviteCode?: string;
      }>(request);

      const spaceId = String(body.spaceId || '').trim();
      const inviteCode = String(body.inviteCode || '').trim();
      if (!spaceId) {
        return errorJson('Teamspace ID is required.', 400, 'MISSING_SPACE_ID');
      }

      const space = await env.DB.prepare(
        'SELECT * FROM teamspaces WHERE space_id = ? LIMIT 1'
      )
        .bind(spaceId)
        .first<TeamspaceRow>();
      if (!space) {
        return errorJson('Teamspace not found on this server.', 404, 'SPACE_NOT_FOUND');
      }
      if (space.closed_at) {
        return errorJson(
          'This Teamspace has been closed by its owner.',
          410,
          'SPACE_CLOSED'
        );
      }

      const now = Date.now();
      const existingMember = await env.DB.prepare(
        'SELECT * FROM teamspace_members WHERE space_id = ? AND user_id = ? LIMIT 1'
      )
        .bind(spaceId, auth.identity.user_id)
        .first<{
          space_id: string;
          user_id: string;
          permission: string;
          status: string;
        }>();

      if (
        existingMember &&
        (existingMember.status === 'active' || existingMember.status === 'invited')
      ) {
        if (existingMember.status === 'invited') {
          await env.DB.prepare(
            `UPDATE teamspace_members
             SET status = 'active', joined_at = ?, updated_at = ?
             WHERE space_id = ? AND user_id = ?`
          )
            .bind(now, now, spaceId, auth.identity.user_id)
            .run();
          await env.TEAMSPACE_ROOM?.getByName(spaceId).notifyMembersChanged(
            auth.identity.user_id
          );
        }
        return json({
          ok: true,
          status: 'active',
          permission: existingMember.permission,
          space: {
            spaceId: space.space_id,
            localId: space.local_id,
            name: space.name,
            ownerUserId: space.owner_user_id,
            joinPolicy: space.join_policy,
            myPermission: existingMember.permission,
            myStatus: 'active',
            createdAt: space.created_at,
            updatedAt: space.updated_at,
          },
        });
      }

      // Check invite code if provided
      if (inviteCode) {
        const invite = await env.DB.prepare(
          `SELECT * FROM teamspace_invites
           WHERE code = ? AND space_id = ? AND revoked_at IS NULL
           LIMIT 1`
        )
          .bind(inviteCode, spaceId)
          .first<InviteRow>();

        if (!invite || invite.expires_at < now) {
          return errorJson('Invite code is invalid or expired.', 404, 'INVITE_INVALID');
        }
        if (invite.max_uses > 0 && invite.uses >= invite.max_uses) {
          return errorJson('Invite code has reached its usage limit.', 410, 'INVITE_EXHAUSTED');
        }

        await env.DB.prepare(
          'UPDATE teamspace_invites SET uses = uses + 1 WHERE code = ?'
        )
          .bind(invite.code)
          .run();

        if (existingMember) {
          await env.DB.prepare(
            `UPDATE teamspace_members
             SET permission = ?, status = 'active', updated_at = ?
             WHERE space_id = ? AND user_id = ?`
          )
            .bind(invite.permission, now, spaceId, auth.identity.user_id)
            .run();
        } else {
          await env.DB.prepare(
            `INSERT INTO teamspace_members (space_id, user_id, permission, status, invited_by_user_id, joined_at, updated_at)
             VALUES (?, ?, ?, 'active', ?, ?, ?)`
          )
            .bind(
              spaceId,
              auth.identity.user_id,
              invite.permission,
              invite.created_by_user_id,
              now,
              now
            )
            .run();
        }

        await env.TEAMSPACE_ROOM?.getByName(spaceId).notifyMembersChanged(
          auth.identity.user_id
        );

        return json({
          ok: true,
          status: 'active',
          permission: invite.permission,
          space: {
            spaceId: space.space_id,
            localId: space.local_id,
            name: space.name,
            ownerUserId: space.owner_user_id,
            joinPolicy: space.join_policy,
            myPermission: invite.permission,
            myStatus: 'active',
            createdAt: space.created_at,
            updatedAt: space.updated_at,
          },
        });
      }

      // No invite code: allow pending join request if policy permits
      if (space.join_policy === 'invite_only') {
        return errorJson(
          'This Teamspace requires an invite code.',
          403,
          'INVITE_REQUIRED'
        );
      }

      if (!existingMember) {
        await env.DB.prepare(
          `INSERT INTO teamspace_members (space_id, user_id, permission, status, joined_at, updated_at)
           VALUES (?, ?, 'viewer', 'pending', ?, ?)`
        )
          .bind(spaceId, auth.identity.user_id, now, now)
          .run();
      } else if (existingMember.status !== 'pending') {
        await env.DB.prepare(
          `UPDATE teamspace_members SET status = 'pending', updated_at = ? WHERE space_id = ? AND user_id = ?`
        )
          .bind(now, spaceId, auth.identity.user_id)
          .run();
      }

      await env.TEAMSPACE_ROOM?.getByName(spaceId).notifyMembersChanged(
        auth.identity.user_id
      );

      return json({
        ok: true,
        status: 'pending',
        permission: 'viewer',
        space: {
          spaceId: space.space_id,
          localId: space.local_id,
          name: space.name,
          ownerUserId: space.owner_user_id,
          joinPolicy: space.join_policy,
          myPermission: 'viewer',
          myStatus: 'pending',
          createdAt: space.created_at,
          updatedAt: space.updated_at,
        },
      });
    }

    // ------------------------------------------------------------------
    // 3. Per-Teamspace Routes (/v1/spaces/:spaceId/...)
    // ------------------------------------------------------------------
    const spaceMatch = /^\/v1\/spaces\/([^/]+)(?:\/(.*))?$/.exec(path);
    if (spaceMatch) {
      const spaceId = decodeURIComponent(spaceMatch[1]);
      const subPath = (spaceMatch[2] || '').replace(/\/+$/, '');

      const space = await env.DB.prepare(
        'SELECT * FROM teamspaces WHERE space_id = ? LIMIT 1'
      )
        .bind(spaceId)
        .first<TeamspaceRow>();
      if (!space) {
        return errorJson('Teamspace not found.', 404, 'SPACE_NOT_FOUND');
      }

      const myMembership = await env.DB.prepare(
        'SELECT * FROM teamspace_members WHERE space_id = ? AND user_id = ? LIMIT 1'
      )
        .bind(spaceId, auth.identity.user_id)
        .first<{
          space_id: string;
          user_id: string;
          permission: string;
          status: string;
        }>();

      const memberSubMatch = /^members\/([^/]+)$/.exec(subPath);
      const isInvitedSelfDecline =
        method === 'DELETE' &&
        Boolean(memberSubMatch) &&
        decodeURIComponent(memberSubMatch![1]) === auth.identity.user_id &&
        myMembership?.status === 'invited';

      if (!myMembership || (myMembership.status !== 'active' && !isInvitedSelfDecline)) {
        return errorJson(
          myMembership?.status === 'pending'
            ? 'Your join request is awaiting approval.'
            : 'You are not an active member of this Teamspace.',
          403,
          myMembership?.status === 'pending' ? 'MEMBERSHIP_PENDING' : 'FORBIDDEN'
        );
      }

      // GET /v1/spaces/:spaceId — details + member list + active invites (if manager)
      if (method === 'GET' && subPath === '') {
        const membersRes = await env.DB.prepare(
          `SELECT m.*, i.username, i.display_name, i.color, i.avatar_url
           FROM teamspace_members m
           INNER JOIN identities i ON i.user_id = m.user_id
           WHERE m.space_id = ?
           ORDER BY m.joined_at ASC`
        )
          .bind(spaceId)
          .all<TeamspaceMemberJoinRow>();

        return json({
          ok: true,
          space: {
            spaceId: space.space_id,
            localId: space.local_id,
            name: space.name,
            ownerUserId: space.owner_user_id,
            joinPolicy: space.join_policy,
            myPermission: myMembership.permission,
            myStatus: myMembership.status,
            closedAt: space.closed_at ?? null,
            createdAt: space.created_at,
            updatedAt: space.updated_at,
          },
          members: (membersRes.results || []).map((r) => mapMember(r, host)),
        });
      }

      // PATCH /v1/spaces/:spaceId — update Teamspace name / joinPolicy
      if (method === 'PATCH' && subPath === '') {
        if (space.closed_at) {
          return errorJson('This Teamspace is closed.', 410, 'SPACE_CLOSED');
        }
        if (!canManageMembers(myMembership.permission)) {
          return errorJson(
            'Only owners or admins can update Teamspace settings.',
            403,
            'FORBIDDEN'
          );
        }
        const body = await readJsonBody<{ name?: string; joinPolicy?: string }>(request);
        const nextName =
          typeof body.name === 'string' && body.name.trim()
            ? body.name.trim().slice(0, 80)
            : space.name;
        const nextPolicy =
          body.joinPolicy && VALID_JOIN_POLICIES.has(body.joinPolicy)
            ? body.joinPolicy
            : space.join_policy;
        const now = Date.now();
        await env.DB.prepare(
          'UPDATE teamspaces SET name = ?, join_policy = ?, updated_at = ? WHERE space_id = ?'
        )
          .bind(nextName, nextPolicy, now, spaceId)
          .run();
        await env.TEAMSPACE_ROOM?.getByName(spaceId).notifyMembersChanged(
          auth.identity.user_id
        );
        return json({
          ok: true,
          space: {
            spaceId: space.space_id,
            localId: space.local_id,
            name: nextName,
            ownerUserId: space.owner_user_id,
            joinPolicy: nextPolicy,
            myPermission: myMembership.permission,
            myStatus: myMembership.status,
            closedAt: space.closed_at ?? null,
            createdAt: space.created_at,
            updatedAt: now,
          },
        });
      }

      // DELETE /v1/spaces/:spaceId — Owner closes the Teamspace; permanently deletes once all members leave
      if (method === 'DELETE' && subPath === '') {
        if (myMembership.permission !== 'owner') {
          return errorJson('Only an Owner can delete a Teamspace.', 403, 'FORBIDDEN');
        }
        const now = Date.now();
        await env.DB.prepare(
          'DELETE FROM teamspace_members WHERE space_id = ? AND user_id = ?'
        )
          .bind(spaceId, auth.identity.user_id)
          .run();
        await env.DB.prepare(
          "DELETE FROM teamspace_members WHERE space_id = ? AND status IN ('invited', 'pending')"
        )
          .bind(spaceId)
          .run();
        await env.DB.prepare(
          'UPDATE teamspace_invites SET revoked_at = ? WHERE space_id = ? AND revoked_at IS NULL'
        )
          .bind(now, spaceId)
          .run();

        const remainingMember = await env.DB.prepare(
          "SELECT user_id FROM teamspace_members WHERE space_id = ? AND status = 'active' LIMIT 1"
        )
          .bind(spaceId)
          .first<{ user_id: string }>();

        if (!remainingMember) {
          await env.TEAMSPACE_ROOM?.getByName(spaceId).destroySpace?.(
            auth.identity.user_id
          );
          await env.DB.prepare('DELETE FROM teamspace_invites WHERE space_id = ?')
            .bind(spaceId)
            .run();
          await env.DB.prepare('DELETE FROM teamspace_members WHERE space_id = ?')
            .bind(spaceId)
            .run();
          await env.DB.prepare('DELETE FROM teamspaces WHERE space_id = ?')
            .bind(spaceId)
            .run();
          return json({ ok: true, deleted: true, closed: false, spaceId });
        }

        await env.DB.prepare(
          'UPDATE teamspaces SET closed_at = ?, closed_by_user_id = ?, updated_at = ? WHERE space_id = ?'
        )
          .bind(now, auth.identity.user_id, now, spaceId)
          .run();
        await env.TEAMSPACE_ROOM?.getByName(spaceId).notifySpaceClosed?.(
          auth.identity.user_id,
          now
        );
        return json({ ok: true, deleted: false, closed: true, closedAt: now, spaceId });
      }

      // GET /v1/spaces/:spaceId/invites — list active invites
      if (method === 'GET' && subPath === 'invites') {
        if (!canManageMembers(myMembership.permission)) {
          return errorJson('Only owners or admins can view invites.', 403, 'FORBIDDEN');
        }
        const now = Date.now();
        const origin = resolvePublicOrigin(request, env);
        const res = await env.DB.prepare(
          `SELECT * FROM teamspace_invites
           WHERE space_id = ? AND revoked_at IS NULL AND expires_at > ?
           ORDER BY created_at DESC`
        )
          .bind(spaceId, now)
          .all<InviteRow>();
        const list = (res.results || [])
          .filter((inv) => inv.max_uses <= 0 || inv.uses < inv.max_uses)
          .slice(0, 1)
          .map((inv) => ({
            code: inv.code,
            spaceId: inv.space_id,
            permission: inv.permission,
            maxUses: inv.max_uses,
            uses: inv.uses,
            expiresAt: inv.expires_at,
            createdAt: inv.created_at,
            joinLink: `${origin}/join/${encodeURIComponent(spaceId)}?code=${encodeURIComponent(inv.code)}`,
            appJoinLink: `kalemlique://join/${encodeURIComponent(spaceId)}?code=${encodeURIComponent(inv.code)}`,
          }));
        return json({ ok: true, invites: list });
      }

      // DELETE /v1/spaces/:spaceId/invites/:code — revoke an active invite
      const inviteSubMatch = /^invites\/([^/]+)$/.exec(subPath);
      if (inviteSubMatch && method === 'DELETE') {
        if (!canManageMembers(myMembership.permission)) {
          return errorJson('Only owners or admins can revoke invites.', 403, 'FORBIDDEN');
        }
        const targetCode = decodeURIComponent(inviteSubMatch[1]);
        await env.DB.prepare(
          'UPDATE teamspace_invites SET revoked_at = ? WHERE code = ? AND space_id = ?'
        )
          .bind(Date.now(), targetCode, spaceId)
          .run();
        return json({ ok: true, revoked: true, code: targetCode });
      }

      // POST /v1/spaces/:spaceId/invites — create shareable invite code (zero email!)
      if (method === 'POST' && subPath === 'invites') {
        if (space.closed_at) {
          return errorJson('This Teamspace is closed.', 410, 'SPACE_CLOSED');
        }
        if (!canManageMembers(myMembership.permission)) {
          return errorJson('Only owners or admins can create invites.', 403, 'FORBIDDEN');
        }
        const body = await readJsonBody<{
          permission?: string;
          maxUses?: number;
          expiresInDays?: number;
        }>(request);

        const permission = VALID_PERMISSIONS.has(String(body.permission || ''))
          ? String(body.permission)
          : 'editor';
        if (permission === 'owner' && myMembership.permission !== 'owner') {
          return errorJson('Only an Owner can create an Owner invite.', 403, 'FORBIDDEN');
        }
        const maxUses =
          typeof body.maxUses === 'number' && Number.isFinite(body.maxUses)
            ? Math.max(0, Math.min(1000, Math.floor(body.maxUses)))
            : 1;
        const ttlMs =
          typeof body.expiresInDays === 'number' && body.expiresInDays > 0
            ? Math.min(90, body.expiresInDays) * 24 * 60 * 60 * 1000
            : INVITE_TTL_MS;

        const now = Date.now();
        const code = generateReadableId('inv', 4);
        const expiresAt = now + ttlMs;

        // Keep only a single active invite code per Teamspace
        await env.DB.prepare(
          'UPDATE teamspace_invites SET revoked_at = ? WHERE space_id = ? AND revoked_at IS NULL'
        )
          .bind(now, spaceId)
          .run();

        await env.DB.prepare(
          `INSERT INTO teamspace_invites (code, space_id, permission, max_uses, uses, created_by_user_id, expires_at, created_at)
           VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
        )
          .bind(
            code,
            spaceId,
            permission,
            maxUses,
            auth.identity.user_id,
            expiresAt,
            now
          )
          .run();

        const appJoinLink = `kalemlique://join/${encodeURIComponent(spaceId)}?code=${encodeURIComponent(code)}`;
        const webJoinLink = `${resolvePublicOrigin(request, env)}/join/${encodeURIComponent(spaceId)}?code=${encodeURIComponent(code)}`;

        return json({
          ok: true,
          invite: {
            code,
            spaceId,
            permission,
            maxUses,
            uses: 0,
            expiresAt,
            createdAt: now,
            joinLink: webJoinLink,
            appJoinLink,
          },
        });
      }

      // POST /v1/spaces/:spaceId/members — pre-authorize/add an existing User ID directly
      if (method === 'POST' && subPath === 'members') {
        if (space.closed_at) {
          return errorJson('This Teamspace is closed.', 410, 'SPACE_CLOSED');
        }
        if (!canManageMembers(myMembership.permission)) {
          return errorJson('Only owners or admins can add members.', 403, 'FORBIDDEN');
        }
        const body = await readJsonBody<{
          userId?: string;
          permission?: string;
        }>(request);
        const rawLookup = String(body.userId || '').trim();
        const cleanedLookup = rawLookup.replace(/^@/, '');
        const tagMatch = /^([a-z0-9_-]{2,48})#(\d{4})$/i.exec(cleanedLookup);
        const normalizedHandle = (tagMatch ? tagMatch[1] : cleanedLookup).toLowerCase();
        const requestedTag = tagMatch ? tagMatch[2] : null;
        const permission = VALID_PERMISSIONS.has(String(body.permission || ''))
          ? String(body.permission)
          : 'editor';
        if (!rawLookup) {
          return errorJson('User tag (username#1234) is required.', 400, 'MISSING_USER_ID');
        }
        if (permission === 'owner' && myMembership.permission !== 'owner') {
          return errorJson('Only an Owner can assign Owner role.', 403, 'FORBIDDEN');
        }
        let targetIdentity: IdentityRow | null = null;
        if (requestedTag) {
          const candidates = await env.DB.prepare(
            'SELECT * FROM identities WHERE LOWER(username) = ?'
          )
            .bind(normalizedHandle)
            .all<IdentityRow>();
          targetIdentity =
            (candidates.results || []).find(
              (row) => deriveUserDiscriminator(row.user_id) === requestedTag
            ) || null;
        } else {
          targetIdentity = await env.DB.prepare(
            'SELECT * FROM identities WHERE user_id = ? OR LOWER(username) = ? LIMIT 1'
          )
            .bind(rawLookup, normalizedHandle)
            .first<IdentityRow>();
        }
        if (!targetIdentity) {
          return errorJson(
            'User ID or @username not found on this server yet. Share an invite code instead.',
            404,
            'USER_NOT_FOUND'
          );
        }
        const targetUserId = targetIdentity.user_id;
        const now = Date.now();
        await env.DB.prepare(
          `INSERT INTO teamspace_members (space_id, user_id, permission, status, invited_by_user_id, joined_at, updated_at)
           VALUES (?, ?, ?, 'invited', ?, ?, ?)
           ON CONFLICT(space_id, user_id) DO UPDATE SET
             permission = excluded.permission,
             status = CASE WHEN teamspace_members.status = 'active' THEN 'active' ELSE 'invited' END,
             updated_at = excluded.updated_at`
        )
          .bind(
            spaceId,
            targetUserId,
            permission,
            auth.identity.user_id,
            now,
            now
          )
          .run();

        await env.TEAMSPACE_ROOM?.getByName(spaceId).notifyMembersChanged(
          auth.identity.user_id
        );

        return json({
          ok: true,
          member: {
            userId: targetIdentity.user_id,
            qualifiedId: `@${targetIdentity.username}:${host}`,
            handle: targetIdentity.username,
            name: targetIdentity.display_name,
            color: targetIdentity.color,
            permission,
            status: 'invited',
            joinedAt: now,
          },
        });
      }

      // PATCH /v1/spaces/:spaceId/members/:userId — update role / approve pending
      if (memberSubMatch && method === 'PATCH') {
        if (!canManageMembers(myMembership.permission)) {
          return errorJson('Only owners or admins can update members.', 403, 'FORBIDDEN');
        }
        const targetUserId = decodeURIComponent(memberSubMatch[1]);
        const target = await env.DB.prepare(
          'SELECT * FROM teamspace_members WHERE space_id = ? AND user_id = ? LIMIT 1'
        )
          .bind(spaceId, targetUserId)
          .first<{ permission: string; status: string }>();
        if (!target) {
          return errorJson('Member not found.', 404, 'MEMBER_NOT_FOUND');
        }
        if (target.permission === 'owner' && myMembership.permission !== 'owner') {
          return errorJson('Only an Owner can modify an Owner.', 403, 'FORBIDDEN');
        }

        const body = await readJsonBody<{ permission?: string; status?: string }>(
          request
        );
        const nextPerm =
          body.permission && VALID_PERMISSIONS.has(body.permission)
            ? body.permission
            : target.permission;
        const nextStatus =
          body.status && VALID_STATUSES.has(body.status)
            ? body.status
            : target.status;

        if (nextPerm === 'owner' && myMembership.permission !== 'owner') {
          return errorJson('Only an Owner can assign Owner role.', 403, 'FORBIDDEN');
        }
        // Protect last active owner
        if (
          target.permission === 'owner' &&
          target.status === 'active' &&
          (nextPerm !== 'owner' || nextStatus !== 'active')
        ) {
          const otherOwner = await env.DB.prepare(
            `SELECT user_id FROM teamspace_members
             WHERE space_id = ? AND user_id != ? AND permission = 'owner' AND status = 'active'
             LIMIT 1`
          )
            .bind(spaceId, targetUserId)
            .first<{ user_id: string }>();
          if (!otherOwner) {
            return errorJson('At least one active Owner is required.', 400, 'LAST_OWNER');
          }
        }

        await env.DB.prepare(
          `UPDATE teamspace_members SET permission = ?, status = ?, updated_at = ?
           WHERE space_id = ? AND user_id = ?`
        )
          .bind(nextPerm, nextStatus, Date.now(), spaceId, targetUserId)
          .run();

        await env.TEAMSPACE_ROOM?.getByName(spaceId).notifyMembersChanged(
          auth.identity.user_id,
          { updatedUserId: targetUserId, permission: nextPerm }
        );
        return json({ ok: true, userId: targetUserId, permission: nextPerm, status: nextStatus });
      }

      // DELETE /v1/spaces/:spaceId/members/:userId — remove member or leave self
      if (memberSubMatch && method === 'DELETE') {
        const targetUserId = decodeURIComponent(memberSubMatch[1]);
        const isSelf = targetUserId === auth.identity.user_id;
        if (!isSelf && !canManageMembers(myMembership.permission)) {
          return errorJson('Only owners or admins can remove members.', 403, 'FORBIDDEN');
        }
        const target = await env.DB.prepare(
          'SELECT * FROM teamspace_members WHERE space_id = ? AND user_id = ? LIMIT 1'
        )
          .bind(spaceId, targetUserId)
          .first<{ permission: string; status: string }>();
        if (!target) {
          return errorJson('Member not found.', 404, 'MEMBER_NOT_FOUND');
        }
        if (!isSelf && target.permission === 'owner' && myMembership.permission !== 'owner') {
          return errorJson('Only an Owner can remove an Owner.', 403, 'FORBIDDEN');
        }
        if (!space.closed_at && target.permission === 'owner' && target.status === 'active') {
          const otherOwner = await env.DB.prepare(
            `SELECT user_id FROM teamspace_members
             WHERE space_id = ? AND user_id != ? AND permission = 'owner' AND status = 'active'
             LIMIT 1`
          )
            .bind(spaceId, targetUserId)
            .first<{ user_id: string }>();
          if (!otherOwner) {
            return errorJson(
              'At least one active Owner is required. Transfer ownership first.',
              400,
              'LAST_OWNER'
            );
          }
        }

        await env.DB.prepare(
          'DELETE FROM teamspace_members WHERE space_id = ? AND user_id = ?'
        )
          .bind(spaceId, targetUserId)
          .run();

        if (space.closed_at) {
          const remaining = await env.DB.prepare(
            "SELECT user_id FROM teamspace_members WHERE space_id = ? AND status = 'active' LIMIT 1"
          )
            .bind(spaceId)
            .first<{ user_id: string }>();
          if (!remaining) {
            await env.TEAMSPACE_ROOM?.getByName(spaceId).destroySpace?.(
              auth.identity.user_id
            );
            await env.DB.prepare('DELETE FROM teamspace_invites WHERE space_id = ?')
              .bind(spaceId)
              .run();
            await env.DB.prepare('DELETE FROM teamspace_members WHERE space_id = ?')
              .bind(spaceId)
              .run();
            await env.DB.prepare('DELETE FROM teamspaces WHERE space_id = ?')
              .bind(spaceId)
              .run();
            return json({
              ok: true,
              removed: true,
              userId: targetUserId,
              selfLeft: isSelf,
              spaceDeleted: true,
            });
          }
        }

        await env.TEAMSPACE_ROOM?.getByName(spaceId).notifyMembersChanged(
          auth.identity.user_id,
          { removedUserId: targetUserId }
        );
        return json({ ok: true, removed: true, userId: targetUserId, selfLeft: isSelf });
      }

      // Durable Object Sync Endpoints
      if (!env.TEAMSPACE_ROOM) {
        return errorJson('Teamspace sync room is not configured on this server.', 501);
      }
      const room = env.TEAMSPACE_ROOM.getByName(spaceId);

      // GET /v1/spaces/:spaceId/snapshot
      if (method === 'GET' && subPath === 'snapshot') {
        const snapshot = await room.getSnapshot();
        return json({ ok: true, spaceId, ...snapshot });
      }

      // GET /v1/spaces/:spaceId/changes?since=<rev>
      if (method === 'GET' && subPath === 'changes') {
        const since = Math.max(0, Number(url.searchParams.get('since') || '0') || 0);
        const delta = await room.getChangesSince(since);
        return json({ ok: true, spaceId, ...delta });
      }

      // POST /v1/spaces/:spaceId/push
      if (method === 'POST' && subPath === 'push') {
        if (space.closed_at) {
          return errorJson('This Teamspace is closed (read-only).', 410, 'SPACE_CLOSED');
        }
        if (!canEditContent(myMembership.permission)) {
          return errorJson('Viewers cannot push changes.', 403, 'READ_ONLY');
        }
        const body = await readJsonBody<{ operations?: SyncPushOperation[] }>(request);
        const operations = Array.isArray(body.operations) ? body.operations : [];
        const result = await room.pushChanges(auth.identity.user_id, operations);
        return json({ ok: true, spaceId, ...result });
      }

      // GET /v1/spaces/:spaceId/assets — list binary asset manifests
      if (method === 'GET' && subPath === 'assets') {
        if (!room.listAssets) {
          return json({ ok: true, spaceId, assets: [] });
        }
        const assets = await room.listAssets();
        return json({ ok: true, spaceId, assets });
      }

      // PUT /v1/spaces/:spaceId/assets — upload or delete a binary asset (_assets/...)
      if (method === 'PUT' && subPath === 'assets') {
        if (!canEditContent(myMembership.permission)) {
          return errorJson('Viewers cannot upload assets.', 403, 'READ_ONLY');
        }
        if (!room.putAsset) {
          return errorJson('Asset sync is not supported on this server.', 501);
        }
        const body = await readJsonBody<SyncAssetPutOperation>(request);
        const result = await room.putAsset(auth.identity.user_id, body);
        return json({ ok: true, spaceId, ...result });
      }

      // GET /v1/spaces/:spaceId/assets/:assetPath — fetch single binary asset
      const assetSubMatch = /^assets\/(.+)$/.exec(subPath);
      if (assetSubMatch && method === 'GET') {
        if (!room.getAsset) {
          return errorJson('Asset sync is not supported on this server.', 501);
        }
        const decodedAssetPath = decodeURIComponent(assetSubMatch[1]);
        const asset = await room.getAsset(decodedAssetPath);
        if (!asset) {
          return errorJson('Asset not found.', 404, 'ASSET_NOT_FOUND');
        }
        return json({ ok: true, spaceId, asset });
      }

      // GET /v1/spaces/:spaceId/ws — live WebSocket sync, Yjs CRDT & presence
      if (method === 'GET' && subPath === 'ws') {
        const wsUrl = new URL(request.url);
        wsUrl.searchParams.set('userId', auth.identity.user_id);
        wsUrl.searchParams.set('displayName', auth.identity.display_name);
        wsUrl.searchParams.set('color', auth.identity.color);
        wsUrl.searchParams.set('permission', myMembership.permission);
        return room.fetch(new Request(wsUrl.toString(), request));
      }
    }

    return errorJson('Not found.', 404, 'NOT_FOUND');
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'request.failed',
        path,
        message: err instanceof Error ? err.message : String(err),
      })
    );
    return errorJson(
      err instanceof Error ? err.message : 'Internal server error.',
      500,
      'INTERNAL_ERROR'
    );
  }
}

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * ONE_DAY_MS;

/**
 * Weekly maintenance job (triggered every Monday 00:00 UTC via Cloudflare Cron):
 * removes expired/consumed auth challenges, old revoked/expired sessions,
 * expired/exhausted invite codes, and any closed Teamspaces that no longer have active members.
 */
export async function runWeeklyCleanup(
  env: ServerlessEnv,
  now = Date.now()
): Promise<void> {
  const challengeCutoff = now - ONE_DAY_MS;
  const staleCutoff = now - SEVEN_DAYS_MS;

  await env.DB.prepare(
    'DELETE FROM auth_challenges WHERE consumed_at IS NOT NULL OR expires_at < ?'
  )
    .bind(challengeCutoff)
    .run();

  await env.DB.prepare(
    'DELETE FROM identity_sessions WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)'
  )
    .bind(staleCutoff, staleCutoff)
    .run();

  await env.DB.prepare(
    'DELETE FROM teamspace_invites WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?) OR (max_uses > 0 AND uses >= max_uses)'
  )
    .bind(staleCutoff, staleCutoff)
    .run();

  // Clean up legacy email-auth tables if present
  try {
    await env.DB.prepare(
      'DELETE FROM otp_codes WHERE consumed_at IS NOT NULL OR expires_at < ?'
    )
      .bind(challengeCutoff)
      .run();
    await env.DB.prepare(
      'DELETE FROM sessions WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)'
    )
      .bind(staleCutoff, staleCutoff)
      .run();
    await env.DB.prepare(
      "DELETE FROM vault_invites WHERE expires_at < ? OR status != 'pending'"
    )
      .bind(staleCutoff)
      .run();
  } catch {
    // Legacy tables may not exist in fresh Ed25519-only deployments
  }

  // Sweep any closed Teamspaces that no longer have active members
  try {
    const emptyClosed = await env.DB.prepare(
      `SELECT t.space_id FROM teamspaces t
       WHERE t.closed_at IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM teamspace_members m
           WHERE m.space_id = t.space_id AND m.status = 'active'
         )`
    ).all<{ space_id: string }>();

    for (const row of emptyClosed.results || []) {
      await env.TEAMSPACE_ROOM?.getByName(row.space_id).destroySpace?.('system:cron');
      await env.DB.prepare('DELETE FROM teamspace_invites WHERE space_id = ?')
        .bind(row.space_id)
        .run();
      await env.DB.prepare('DELETE FROM teamspace_members WHERE space_id = ?')
        .bind(row.space_id)
        .run();
      await env.DB.prepare('DELETE FROM teamspaces WHERE space_id = ?')
        .bind(row.space_id)
        .run();
    }
  } catch {
    // Non-fatal if closed_at migration hasn't run yet
  }
}

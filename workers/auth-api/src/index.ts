import {
  generateOtpCode,
  generateSecureId,
  generateSessionToken,
  hashOtpCode,
  sha256Hex,
  timingSafeEqualHex,
} from './crypto';
import { sendOtpEmail, sendVaultInviteEmail, type EmailEnv } from './email';

export interface AuthApiEnv extends EmailEnv {
  DB: D1Database;
  SESSION_SECRET?: string;
}

interface UserRow {
  id: string;
  email: string;
  username: string;
  display_name: string;
  color: string;
  avatar_url: string | null;
  email_verified: number;
  created_at: number;
  updated_at: number;
}

interface OtpRow {
  id: string;
  email: string;
  code_hash: string;
  attempts: number;
  expires_at: number;
  consumed_at: number | null;
  created_at: number;
}

interface InviteRow {
  id: string;
  token: string;
  vault_id: string;
  vault_name: string;
  email: string;
  permission: string;
  invited_by_user_id: string;
  invited_by_name: string;
  message: string | null;
  status: string;
  expires_at: number;
  created_at: number;
  accepted_at: number | null;
}

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 30 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 32 * 1024;
const VALID_PERMISSIONS = new Set(['owner', 'admin', 'editor', 'viewer']);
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

function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim());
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

function deriveDisplayName(email: string): string {
  const local = email.split('@')[0] || 'user';
  const words = local
    .replace(/[._+-]+/g, ' ')
    .replace(/\d+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return local;
  return words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

function mapUser(row: UserRow) {
  return {
    userId: row.id,
    email: row.email,
    username: row.username,
    displayName: row.display_name,
    color: row.color,
    avatar: row.avatar_url || undefined,
    emailVerified: Boolean(row.email_verified),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapInvite(row: InviteRow) {
  return {
    id: row.id,
    token: row.token,
    vaultId: row.vault_id,
    vaultName: row.vault_name,
    email: row.email,
    permission: row.permission,
    invitedByUserId: row.invited_by_user_id,
    invitedByName: row.invited_by_name,
    message: row.message || undefined,
    status: row.status,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    acceptedAt: row.accepted_at || undefined,
  };
}

async function readJsonBody<T>(request: Request): Promise<T | null> {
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

function getOtpSecret(env: AuthApiEnv): string {
  const configured = env.SESSION_SECRET?.trim();
  if (configured) return configured;
  if (env.DEV_MODE === 'true') return 'kalemlique-local-dev-secret-do-not-use-in-prod';
  throw new Error('Server SESSION_SECRET is not configured.');
}

async function authenticateRequest(
  request: Request,
  env: AuthApiEnv
): Promise<{ user: UserRow; sessionId: string } | null> {
  const authHeader = request.headers.get('Authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return null;

  const tokenHash = await sha256Hex(match[1].trim());
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT s.id AS session_id, u.*
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
     LIMIT 1`
  )
    .bind(tokenHash, now)
    .first<UserRow & { session_id: string }>();

  if (!row) return null;
  return { user: row, sessionId: row.session_id };
}

async function allocateUniqueUsername(
  db: D1Database,
  seed: string
): Promise<string> {
  const base = sanitizeUsername(seed) || 'user';
  let candidate = base;
  let suffix = 2;
  while (true) {
    const existing = await db
      .prepare('SELECT id FROM users WHERE username = ? LIMIT 1')
      .bind(candidate)
      .first<{ id: string }>();
    if (!existing) return candidate;
    candidate = `${base}${suffix}`;
    suffix += 1;
  }
}

export async function handleAuthRequest(
  request: Request,
  env: AuthApiEnv
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  try {
    if (method === 'GET' && path === '/health') {
      return json({
        ok: true,
        service: 'kalemlique-auth-api',
        devMode: env.DEV_MODE === 'true',
      });
    }

    // 1. POST /auth/request-otp
    if (method === 'POST' && path === '/auth/request-otp') {
      const body = await readJsonBody<{ email?: string; locale?: 'tr' | 'en' }>(request);
      const email = String(body?.email || '').trim().toLowerCase();
      const locale: 'tr' | 'en' = body?.locale === 'en' ? 'en' : 'tr';
      if (!isValidEmail(email)) {
        return errorJson('Please enter a valid email address.', 400, 'INVALID_EMAIL');
      }

      const now = Date.now();
      const recent = await env.DB.prepare(
        'SELECT created_at FROM otp_codes WHERE email = ? ORDER BY created_at DESC LIMIT 1'
      )
        .bind(email)
        .first<{ created_at: number }>();

      if (recent && now - recent.created_at < OTP_COOLDOWN_MS && env.DEV_MODE !== 'true') {
        const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - recent.created_at)) / 1000);
        return errorJson(
          `Please wait ${waitSec}s before requesting another code.`,
          429,
          'RATE_LIMITED'
        );
      }

      const code = generateOtpCode();
      const secret = getOtpSecret(env);
      const codeHash = await hashOtpCode(email, code, secret);
      const otpId = generateSecureId('otp', 8);

      await env.DB.prepare(
        `INSERT INTO otp_codes (id, email, code_hash, attempts, expires_at, created_at)
         VALUES (?, ?, ?, 0, ?, ?)`
      )
        .bind(otpId, email, codeHash, now + OTP_TTL_MS, now)
        .run();

      const delivery = await sendOtpEmail(env, { email, code, locale });

      console.log(
        JSON.stringify({
          level: 'info',
          event: 'auth.otp_sent',
          emailHash: (await sha256Hex(email)).slice(0, 12),
          delivery: delivery.delivery,
        })
      );

      return json({
        ok: true,
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
        delivery: delivery.delivery,
        ...(env.DEV_MODE === 'true' && delivery.delivery === 'dev-preview'
          ? { devOtp: code }
          : {}),
      });
    }

    // 2. POST /auth/verify-otp
    if (method === 'POST' && path === '/auth/verify-otp') {
      const body = await readJsonBody<{
        email?: string;
        code?: string;
        deviceName?: string;
      }>(request);
      const email = String(body?.email || '').trim().toLowerCase();
      const code = String(body?.code || '').replace(/\s+/g, '');
      if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
        return errorJson('Invalid email or 6-digit verification code.', 400, 'INVALID_CODE');
      }

      const now = Date.now();
      const latestOtp = await env.DB.prepare(
        `SELECT * FROM otp_codes
         WHERE email = ? AND consumed_at IS NULL
         ORDER BY created_at DESC LIMIT 1`
      )
        .bind(email)
        .first<OtpRow>();

      if (!latestOtp || latestOtp.expires_at < now) {
        return errorJson('Verification code expired. Please request a new one.', 401, 'OTP_EXPIRED');
      }
      if (latestOtp.attempts >= OTP_MAX_ATTEMPTS) {
        return errorJson('Too many attempts. Please request a new code.', 429, 'OTP_LOCKED');
      }

      const secret = getOtpSecret(env);
      const expectedHash = await hashOtpCode(email, code, secret);
      const valid = timingSafeEqualHex(latestOtp.code_hash, expectedHash);

      if (!valid) {
        await env.DB.prepare('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?')
          .bind(latestOtp.id)
          .run();
        return errorJson('Incorrect verification code.', 401, 'OTP_MISMATCH');
      }

      // Mark OTP consumed (single-use)
      await env.DB.prepare('UPDATE otp_codes SET consumed_at = ? WHERE id = ?')
        .bind(now, latestOtp.id)
        .run();

      // Lookup or create verified user
      let user = await env.DB.prepare('SELECT * FROM users WHERE email = ? LIMIT 1')
        .bind(email)
        .first<UserRow>();
      let isNewUser = false;

      if (!user) {
        isNewUser = true;
        const userId = generateSecureId('usr', 8);
        const displayName = deriveDisplayName(email);
        const username = await allocateUniqueUsername(env.DB, email.split('@')[0] || displayName);
        const color =
          COLOR_PALETTE[Math.abs(userId.charCodeAt(4)) % COLOR_PALETTE.length];

        await env.DB.prepare(
          `INSERT INTO users (id, email, username, display_name, color, email_verified, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
        )
          .bind(userId, email, username, displayName, color, now, now)
          .run();

        user = {
          id: userId,
          email,
          username,
          display_name: displayName,
          color,
          avatar_url: null,
          email_verified: 1,
          created_at: now,
          updated_at: now,
        };
      }

      // Create 30-day session
      const sessionToken = generateSessionToken();
      const tokenHash = await sha256Hex(sessionToken);
      const sessionId = generateSecureId('ses', 8);
      const expiresAt = now + SESSION_TTL_MS;

      await env.DB.prepare(
        `INSERT INTO sessions (id, user_id, token_hash, device_name, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
        .bind(
          sessionId,
          user.id,
          tokenHash,
          typeof body?.deviceName === 'string' ? body.deviceName.slice(0, 80) : null,
          expiresAt,
          now
        )
        .run();

      const pendingInvites = await env.DB.prepare(
        `SELECT * FROM vault_invites
         WHERE email = ? AND status = 'pending' AND expires_at > ?
         ORDER BY created_at DESC`
      )
        .bind(user.email, now)
        .all<InviteRow>();

      return json({
        ok: true,
        token: sessionToken,
        expiresAt,
        isNewUser,
        user: mapUser(user),
        pendingInvites: (pendingInvites.results || []).map(mapInvite),
      });
    }

    // 3. GET /users/check-username?username=...
    if (method === 'GET' && path === '/users/check-username') {
      const candidate = sanitizeUsername(url.searchParams.get('username') || '');
      if (!candidate || candidate.length < 2) {
        return json({ ok: true, available: false, reason: 'too_short' });
      }
      const auth = await authenticateRequest(request, env);
      const existing = await env.DB.prepare(
        'SELECT id FROM users WHERE username = ? LIMIT 1'
      )
        .bind(candidate)
        .first<{ id: string }>();
      const available = !existing || (auth !== null && existing.id === auth.user.id);
      return json({ ok: true, available, normalized: candidate });
    }

    // All routes below require a valid Bearer session
    const auth = await authenticateRequest(request, env);
    if (!auth) {
      return errorJson('Authentication required.', 401, 'UNAUTHORIZED');
    }

    // 4. GET /auth/me
    if (method === 'GET' && path === '/auth/me') {
      const now = Date.now();
      const pendingInvites = await env.DB.prepare(
        `SELECT * FROM vault_invites
         WHERE email = ? AND status = 'pending' AND expires_at > ?
         ORDER BY created_at DESC`
      )
        .bind(auth.user.email, now)
        .all<InviteRow>();

      return json({
        ok: true,
        user: mapUser(auth.user),
        pendingInvites: (pendingInvites.results || []).map(mapInvite),
      });
    }

    // 5. POST /auth/logout
    if (method === 'POST' && path === '/auth/logout') {
      await env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?')
        .bind(Date.now(), auth.sessionId)
        .run();
      return json({ ok: true });
    }

    // 6. PATCH /users/me
    if (method === 'PATCH' && path === '/users/me') {
      const body = await readJsonBody<{
        displayName?: string;
        username?: string;
        color?: string;
        avatar?: string;
      }>(request);

      const nextDisplayName =
        body?.displayName !== undefined
          ? String(body.displayName).trim() || auth.user.display_name
          : auth.user.display_name;

      let nextUsername = auth.user.username;
      if (body?.username !== undefined) {
        const clean = sanitizeUsername(String(body.username));
        if (!clean || clean.length < 2) {
          return errorJson(
            'Username must be at least 2 English letters/numbers without spaces.',
            400,
            'INVALID_USERNAME'
          );
        }
        const collision = await env.DB.prepare(
          'SELECT id FROM users WHERE username = ? AND id != ? LIMIT 1'
        )
          .bind(clean, auth.user.id)
          .first<{ id: string }>();
        if (collision) {
          return errorJson(`Username "@${clean}" is already taken.`, 409, 'USERNAME_TAKEN');
        }
        nextUsername = clean;
      }

      const nextColor =
        body?.color !== undefined && String(body.color).trim()
          ? String(body.color).trim().slice(0, 24)
          : auth.user.color;
      const nextAvatar =
        body?.avatar !== undefined
          ? String(body.avatar).trim() || null
          : auth.user.avatar_url;
      const now = Date.now();

      await env.DB.prepare(
        `UPDATE users
         SET display_name = ?, username = ?, color = ?, avatar_url = ?, updated_at = ?
         WHERE id = ?`
      )
        .bind(nextDisplayName, nextUsername, nextColor, nextAvatar, now, auth.user.id)
        .run();

      const updated: UserRow = {
        ...auth.user,
        display_name: nextDisplayName,
        username: nextUsername,
        color: nextColor,
        avatar_url: nextAvatar,
        updated_at: now,
      };
      return json({ ok: true, user: mapUser(updated) });
    }

    // 7. POST /invites
    if (method === 'POST' && path === '/invites') {
      const body = await readJsonBody<{
        vaultId?: string;
        vaultName?: string;
        email?: string;
        permission?: string;
        message?: string;
        inviteToken?: string;
        locale?: 'tr' | 'en';
      }>(request);

      const email = String(body?.email || '').trim().toLowerCase();
      const vaultName = String(body?.vaultName || '').trim() || 'Team Vault';
      const vaultId = String(body?.vaultId || vaultName).trim();
      const permission = VALID_PERMISSIONS.has(String(body?.permission || ''))
        ? String(body?.permission)
        : 'editor';
      const locale: 'tr' | 'en' = body?.locale === 'en' ? 'en' : 'tr';

      if (!isValidEmail(email)) {
        return errorJson('Please enter a valid email address.', 400, 'INVALID_EMAIL');
      }

      const now = Date.now();
      const id = generateSecureId('v_inv', 8);
      const token =
        typeof body?.inviteToken === 'string' && /^inv_[a-z0-9_-]{6,}$/i.test(body.inviteToken.trim())
          ? body.inviteToken.trim()
          : generateSecureId('inv', 6);
      const message = typeof body?.message === 'string' && body.message.trim()
        ? body.message.trim().slice(0, 500)
        : null;

      await env.DB.prepare(
        `INSERT INTO vault_invites
          (id, token, vault_id, vault_name, email, permission, invited_by_user_id, invited_by_name, message, status, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
      )
        .bind(
          id,
          token,
          vaultId,
          vaultName,
          email,
          permission,
          auth.user.id,
          auth.user.display_name,
          message,
          now + INVITE_TTL_MS,
          now
        )
        .run();

      const delivery = await sendVaultInviteEmail(env, {
        email,
        vaultName,
        permission,
        inviterName: auth.user.display_name,
        inviteToken: token,
        message: message || undefined,
        locale,
      });

      return json({
        ok: true,
        delivery: delivery.delivery,
        invite: {
          id,
          token,
          vaultId,
          vaultName,
          email,
          permission,
          invitedByUserId: auth.user.id,
          invitedByName: auth.user.display_name,
          message: message || undefined,
          status: 'pending',
          expiresAt: now + INVITE_TTL_MS,
          createdAt: now,
        },
      });
    }

    // 8. POST /invites/accept
    if (method === 'POST' && path === '/invites/accept') {
      const body = await readJsonBody<{ token?: string }>(request);
      const token = String(body?.token || '').trim();
      if (!token) {
        return errorJson('Invite code is required.', 400, 'MISSING_TOKEN');
      }

      const now = Date.now();
      const row = await env.DB.prepare(
        `SELECT * FROM vault_invites WHERE token = ? AND status = 'pending' LIMIT 1`
      )
        .bind(token)
        .first<InviteRow>();

      if (!row || row.expires_at < now) {
        return errorJson('Invite code is invalid or expired.', 404, 'INVITE_INVALID');
      }

      await env.DB.prepare(
        `UPDATE vault_invites SET status = 'accepted', accepted_at = ? WHERE id = ?`
      )
        .bind(now, row.id)
        .run();

      return json({
        ok: true,
        invite: mapInvite({ ...row, status: 'accepted', accepted_at: now }),
      });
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

export default {
  async fetch(
    request: Request,
    env: AuthApiEnv,
    _ctx: ExecutionContext
  ): Promise<Response> {
    return handleAuthRequest(request, env);
  },
};

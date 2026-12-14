import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUTH_API_URL,
  normalizeAuthApiUrl,
} from '../electron/authService';
import {
  handleAuthRequest,
  type AuthApiEnv,
} from '../workers/auth-api/src/index';

interface MockD1User {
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

interface MockD1Otp {
  id: string;
  email: string;
  code_hash: string;
  attempts: number;
  expires_at: number;
  consumed_at: number | null;
  created_at: number;
}

interface MockD1Session {
  id: string;
  user_id: string;
  token_hash: string;
  device_name: string | null;
  expires_at: number;
  revoked_at: number | null;
  created_at: number;
}

interface MockD1Invite {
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

/**
 * Lightweight in-memory Cloudflare D1 stub that supports all prepared statements
 * issued by workers/auth-api/src/index.ts.
 */
function createMockD1() {
  const users: MockD1User[] = [];
  const otps: MockD1Otp[] = [];
  const sessions: MockD1Session[] = [];
  const invites: MockD1Invite[] = [];

  const db = {
    users,
    otps,
    sessions,
    invites,
    prepare(sql: string) {
      const normalizedSql = sql.replace(/\s+/g, ' ').trim();
      let params: unknown[] = [];

      const statement = {
        bind(...args: unknown[]) {
          params = args;
          return statement;
        },
        async first<T = unknown>(): Promise<T | null> {
          if (
            normalizedSql.startsWith(
              'SELECT created_at FROM otp_codes WHERE email = ?'
            )
          ) {
            const email = String(params[0]);
            const latest = otps
              .filter((o) => o.email === email)
              .sort((a, b) => b.created_at - a.created_at)[0];
            return (latest ? { created_at: latest.created_at } : null) as T | null;
          }

          if (
            normalizedSql.startsWith(
              'SELECT * FROM otp_codes WHERE email = ? AND consumed_at IS NULL'
            )
          ) {
            const email = String(params[0]);
            const latest = otps
              .filter((o) => o.email === email && o.consumed_at === null)
              .sort((a, b) => b.created_at - a.created_at)[0];
            return (latest ? { ...latest } : null) as T | null;
          }

          if (normalizedSql === 'SELECT * FROM users WHERE email = ? LIMIT 1') {
            const email = String(params[0]);
            const found = users.find((u) => u.email === email);
            return (found ? { ...found } : null) as T | null;
          }

          if (normalizedSql === 'SELECT id FROM users WHERE username = ? LIMIT 1') {
            const username = String(params[0]);
            const found = users.find((u) => u.username === username);
            return (found ? { id: found.id } : null) as T | null;
          }

          if (
            normalizedSql ===
            'SELECT id FROM users WHERE username = ? AND id != ? LIMIT 1'
          ) {
            const username = String(params[0]);
            const userId = String(params[1]);
            const found = users.find(
              (u) => u.username === username && u.id !== userId
            );
            return (found ? { id: found.id } : null) as T | null;
          }

          if (normalizedSql.startsWith('SELECT s.id AS session_id, u.* FROM sessions s')) {
            const tokenHash = String(params[0]);
            const now = Number(params[1]);
            const session = sessions.find(
              (s) =>
                s.token_hash === tokenHash &&
                s.revoked_at === null &&
                s.expires_at > now
            );
            if (!session) return null;
            const user = users.find((u) => u.id === session.user_id);
            if (!user) return null;
            return { ...user, session_id: session.id } as T;
          }

          if (
            normalizedSql ===
            "SELECT * FROM vault_invites WHERE token = ? AND status = 'pending' LIMIT 1"
          ) {
            const token = String(params[0]);
            const found = invites.find(
              (i) => i.token === token && i.status === 'pending'
            );
            return (found ? { ...found } : null) as T | null;
          }

          throw new Error(`Unhandled mock D1 first() SQL: ${normalizedSql}`);
        },
        async all<T = unknown>(): Promise<{ results: T[] }> {
          if (
            normalizedSql.startsWith(
              "SELECT * FROM vault_invites WHERE email = ? AND status = 'pending' AND expires_at > ?"
            )
          ) {
            const email = String(params[0]);
            const now = Number(params[1]);
            const list = invites
              .filter(
                (i) => i.email === email && i.status === 'pending' && i.expires_at > now
              )
              .sort((a, b) => b.created_at - a.created_at);
            return { results: list.map((i) => ({ ...i })) as T[] };
          }
          throw new Error(`Unhandled mock D1 all() SQL: ${normalizedSql}`);
        },
        async run(): Promise<{ success: boolean }> {
          if (normalizedSql.startsWith('INSERT INTO otp_codes')) {
            otps.push({
              id: String(params[0]),
              email: String(params[1]),
              code_hash: String(params[2]),
              attempts: 0,
              expires_at: Number(params[3]),
              consumed_at: null,
              created_at: Number(params[4]),
            });
            return { success: true };
          }

          if (normalizedSql === 'UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?') {
            const id = String(params[0]);
            const row = otps.find((o) => o.id === id);
            if (row) row.attempts += 1;
            return { success: true };
          }

          if (normalizedSql === 'UPDATE otp_codes SET consumed_at = ? WHERE id = ?') {
            const consumedAt = Number(params[0]);
            const id = String(params[1]);
            const row = otps.find((o) => o.id === id);
            if (row) row.consumed_at = consumedAt;
            return { success: true };
          }

          if (normalizedSql.startsWith('INSERT INTO users')) {
            users.push({
              id: String(params[0]),
              email: String(params[1]),
              username: String(params[2]),
              display_name: String(params[3]),
              color: String(params[4]),
              avatar_url: null,
              email_verified: 1,
              created_at: Number(params[5]),
              updated_at: Number(params[6]),
            });
            return { success: true };
          }

          if (normalizedSql.startsWith('INSERT INTO sessions')) {
            sessions.push({
              id: String(params[0]),
              user_id: String(params[1]),
              token_hash: String(params[2]),
              device_name: params[3] ? String(params[3]) : null,
              expires_at: Number(params[4]),
              revoked_at: null,
              created_at: Number(params[5]),
            });
            return { success: true };
          }

          if (normalizedSql === 'UPDATE sessions SET revoked_at = ? WHERE id = ?') {
            const revokedAt = Number(params[0]);
            const id = String(params[1]);
            const row = sessions.find((s) => s.id === id);
            if (row) row.revoked_at = revokedAt;
            return { success: true };
          }

          if (normalizedSql.startsWith('UPDATE users SET display_name = ?')) {
            const id = String(params[5]);
            const row = users.find((u) => u.id === id);
            if (row) {
              row.display_name = String(params[0]);
              row.username = String(params[1]);
              row.color = String(params[2]);
              row.avatar_url = params[3] ? String(params[3]) : null;
              row.updated_at = Number(params[4]);
            }
            return { success: true };
          }

          if (normalizedSql.startsWith('INSERT INTO vault_invites')) {
            invites.push({
              id: String(params[0]),
              token: String(params[1]),
              vault_id: String(params[2]),
              vault_name: String(params[3]),
              email: String(params[4]),
              permission: String(params[5]),
              invited_by_user_id: String(params[6]),
              invited_by_name: String(params[7]),
              message: params[8] ? String(params[8]) : null,
              status: 'pending',
              expires_at: Number(params[9]),
              created_at: Number(params[10]),
              accepted_at: null,
            });
            return { success: true };
          }

          if (
            normalizedSql ===
            "UPDATE vault_invites SET status = 'accepted', accepted_at = ? WHERE id = ?"
          ) {
            const acceptedAt = Number(params[0]);
            const id = String(params[1]);
            const row = invites.find((i) => i.id === id);
            if (row) {
              row.status = 'accepted';
              row.accepted_at = acceptedAt;
            }
            return { success: true };
          }

          throw new Error(`Unhandled mock D1 run() SQL: ${normalizedSql}`);
        },
      };
      return statement;
    },
  };

  return db;
}

function makeRequest(
  path: string,
  options: { method?: string; body?: unknown; token?: string } = {}
): Request {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  return new Request(`https://auth.kalemlique.test${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

describe('Auth API URL validation (electron/authService)', () => {
  it('accepts HTTPS URLs and local dev http://127.0.0.1 / localhost', () => {
    expect(normalizeAuthApiUrl('')).toEqual({ ok: true, url: DEFAULT_AUTH_API_URL });
    expect(normalizeAuthApiUrl('http://127.0.0.1:8787/')).toEqual({
      ok: true,
      url: 'http://127.0.0.1:8787',
    });
    expect(normalizeAuthApiUrl('http://localhost:8787')).toEqual({
      ok: true,
      url: 'http://localhost:8787',
    });
    expect(normalizeAuthApiUrl('https://auth.kalemlique.workers.dev/')).toEqual({
      ok: true,
      url: 'https://auth.kalemlique.workers.dev',
    });
  });

  it('rejects insecure remote HTTP or non-HTTP protocols', () => {
    expect(normalizeAuthApiUrl('http://auth.example.com').ok).toBe(false);
    expect(normalizeAuthApiUrl('file:///etc/passwd').ok).toBe(false);
    expect(normalizeAuthApiUrl('not a url').ok).toBe(false);
  });
});

describe('Cloudflare Workers Email OTP Auth API', () => {
  it('runs complete Email OTP sign-in, profile update, username uniqueness, invites, and logout', async () => {
    const mockDb = createMockD1();
    const env = {
      DB: mockDb as unknown as AuthApiEnv['DB'],
      DEV_MODE: 'true',
      SESSION_SECRET: 'unit-test-secret-key',
    } as AuthApiEnv;

    // 1. Health check
    const healthRes = await handleAuthRequest(makeRequest('/health'), env);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toMatchObject({
      ok: true,
      service: 'kalemlique-auth-api',
    });

    // 2. Invalid email rejected
    const badEmailRes = await handleAuthRequest(
      makeRequest('/auth/request-otp', {
        method: 'POST',
        body: { email: 'invalid-email' },
      }),
      env
    );
    expect(badEmailRes.status).toBe(400);

    // 3. Request OTP for Owner (uluc@team.com)
    const otpRes = await handleAuthRequest(
      makeRequest('/auth/request-otp', {
        method: 'POST',
        body: { email: 'Uluc@Team.com', locale: 'tr' },
      }),
      env
    );
    expect(otpRes.status).toBe(200);
    const otpData = (await otpRes.json()) as {
      ok: boolean;
      delivery: string;
      devOtp: string;
    };
    expect(otpData.ok).toBe(true);
    expect(otpData.delivery).toBe('dev-preview');
    expect(otpData.devOtp).toMatch(/^\d{6}$/);

    // 4. Wrong OTP fails with 401 and increments attempt counter
    const wrongOtpRes = await handleAuthRequest(
      makeRequest('/auth/verify-otp', {
        method: 'POST',
        body: {
          email: 'uluc@team.com',
          code: otpData.devOtp === '000000' ? '999999' : '000000',
        },
      }),
      env
    );
    expect(wrongOtpRes.status).toBe(401);
    expect(mockDb.otps[0].attempts).toBe(1);

    // 5. Correct OTP creates verified user + session token
    const verifyRes = await handleAuthRequest(
      makeRequest('/auth/verify-otp', {
        method: 'POST',
        body: { email: 'uluc@team.com', code: otpData.devOtp, deviceName: 'MacBook' },
      }),
      env
    );
    expect(verifyRes.status).toBe(200);
    const verifyData = (await verifyRes.json()) as {
      ok: boolean;
      token: string;
      isNewUser: boolean;
      user: {
        userId: string;
        email: string;
        username: string;
        displayName: string;
        emailVerified: boolean;
      };
    };
    expect(verifyData.ok).toBe(true);
    expect(verifyData.isNewUser).toBe(true);
    expect(verifyData.user.userId).toMatch(/^usr_/);
    expect(verifyData.user.email).toBe('uluc@team.com');
    expect(verifyData.user.username).toBe('uluc');
    expect(verifyData.user.emailVerified).toBe(true);

    // 6. Replaying same OTP fails (single-use)
    const replayRes = await handleAuthRequest(
      makeRequest('/auth/verify-otp', {
        method: 'POST',
        body: { email: 'uluc@team.com', code: otpData.devOtp },
      }),
      env
    );
    expect(replayRes.status).toBe(401);

    // 7. Update profile (displayName, cursor color, ASCII username)
    const patchRes = await handleAuthRequest(
      makeRequest('/users/me', {
        method: 'PATCH',
        token: verifyData.token,
        body: {
          displayName: 'Uluç Kaymak',
          username: 'Uluç Kaymak',
          color: '#2563eb',
        },
      }),
      env
    );
    expect(patchRes.status).toBe(200);
    const patchData = (await patchRes.json()) as {
      user: { displayName: string; username: string; color: string };
    };
    expect(patchData.user.displayName).toBe('Uluç Kaymak');
    expect(patchData.user.username).toBe('uluckaymak');
    expect(patchData.user.color).toBe('#2563eb');

    // 8. Owner invites a teammate via POST /invites
    const inviteRes = await handleAuthRequest(
      makeRequest('/invites', {
        method: 'POST',
        token: verifyData.token,
        body: {
          vaultId: 'DesignTeam',
          vaultName: 'Design Team',
          email: 'selin@team.com',
          permission: 'editor',
          inviteToken: 'inv_design1234',
          locale: 'tr',
        },
      }),
      env
    );
    expect(inviteRes.status).toBe(200);
    const inviteData = (await inviteRes.json()) as {
      ok: boolean;
      delivery: string;
      invite: { token: string; email: string; permission: string };
    };
    expect(inviteData.ok).toBe(true);
    expect(inviteData.invite.token).toBe('inv_design1234');

    // 9. Teammate signs in with Email OTP and sees pending invite automatically!
    const selinOtpRes = await handleAuthRequest(
      makeRequest('/auth/request-otp', {
        method: 'POST',
        body: { email: 'selin@team.com' },
      }),
      env
    );
    const { devOtp: selinOtp } = (await selinOtpRes.json()) as { devOtp: string };
    const selinVerifyRes = await handleAuthRequest(
      makeRequest('/auth/verify-otp', {
        method: 'POST',
        body: { email: 'selin@team.com', code: selinOtp },
      }),
      env
    );
    const selinVerify = (await selinVerifyRes.json()) as {
      token: string;
      pendingInvites: Array<{ token: string; vaultName: string }>;
    };
    expect(selinVerify.pendingInvites).toHaveLength(1);
    expect(selinVerify.pendingInvites[0].token).toBe('inv_design1234');
    expect(selinVerify.pendingInvites[0].vaultName).toBe('Design Team');

    // 10. Teammate checks global username collision against owner's @uluckaymak
    const checkRes = await handleAuthRequest(
      makeRequest('/users/check-username?username=uluckaymak', {
        token: selinVerify.token,
      }),
      env
    );
    expect((await checkRes.json()) as { available: boolean }).toMatchObject({
      available: false,
    });

    const collisionPatch = await handleAuthRequest(
      makeRequest('/users/me', {
        method: 'PATCH',
        token: selinVerify.token,
        body: { username: 'uluckaymak' },
      }),
      env
    );
    expect(collisionPatch.status).toBe(409);

    // 11. Teammate accepts invite -> disappears from pendingInvites on GET /auth/me
    const acceptRes = await handleAuthRequest(
      makeRequest('/invites/accept', {
        method: 'POST',
        token: selinVerify.token,
        body: { token: 'inv_design1234' },
      }),
      env
    );
    expect(acceptRes.status).toBe(200);

    const meAfterAccept = await handleAuthRequest(
      makeRequest('/auth/me', { token: selinVerify.token }),
      env
    );
    const meData = (await meAfterAccept.json()) as { pendingInvites: unknown[] };
    expect(meData.pendingInvites).toHaveLength(0);

    // 12. Logout revokes Bearer session token
    const logoutRes = await handleAuthRequest(
      makeRequest('/auth/logout', { method: 'POST', token: selinVerify.token }),
      env
    );
    expect(logoutRes.status).toBe(200);

    const afterLogoutMe = await handleAuthRequest(
      makeRequest('/auth/me', { token: selinVerify.token }),
      env
    );
    expect(afterLogoutMe.status).toBe(401);
  });

  it('locks OTP after 5 wrong attempts', async () => {
    const mockDb = createMockD1();
    const env = {
      DB: mockDb as unknown as AuthApiEnv['DB'],
      DEV_MODE: 'true',
      SESSION_SECRET: 'unit-test-secret-key',
    } as AuthApiEnv;

    const otpRes = await handleAuthRequest(
      makeRequest('/auth/request-otp', {
        method: 'POST',
        body: { email: 'lock@team.com' },
      }),
      env
    );
    const { devOtp } = (await otpRes.json()) as { devOtp: string };
    const wrongCode = devOtp === '111111' ? '222222' : '111111';

    for (let i = 0; i < 5; i++) {
      const res = await handleAuthRequest(
        makeRequest('/auth/verify-otp', {
          method: 'POST',
          body: { email: 'lock@team.com', code: wrongCode },
        }),
        env
      );
      expect(res.status).toBe(401);
    }

    // 6th attempt — even with the correct code — must be rejected with 429 OTP_LOCKED
    const lockedRes = await handleAuthRequest(
      makeRequest('/auth/verify-otp', {
        method: 'POST',
        body: { email: 'lock@team.com', code: devOtp },
      }),
      env
    );
    expect(lockedRes.status).toBe(429);
  });

  it('sends OTP emails via native Cloudflare Email Sending binding when env.EMAIL is present', async () => {
    const mockDb = createMockD1();
    const sentMessages: Array<{
      from: string | { email: string; name?: string };
      to: string | string[];
      subject: string;
      text?: string;
      html?: string;
    }> = [];

    const env = {
      DB: mockDb as unknown as AuthApiEnv['DB'],
      EMAIL: {
        async send(message) {
          sentMessages.push(message);
          return { messageId: 'cf_msg_123' };
        },
      },
      EMAIL_FROM: 'Kalemlique <noreply@mail.uluckaymak.com>',
      DEV_MODE: 'false',
      SESSION_SECRET: 'prod-test-secret',
    } as AuthApiEnv;

    const otpRes = await handleAuthRequest(
      makeRequest('/auth/request-otp', {
        method: 'POST',
        body: { email: 'uluckaymak@gmail.com', locale: 'tr' },
      }),
      env
    );
    expect(otpRes.status).toBe(200);
    const data = (await otpRes.json()) as {
      ok: boolean;
      delivery: string;
      devOtp?: string;
    };
    expect(data.ok).toBe(true);
    expect(data.delivery).toBe('cloudflare-email');
    expect(data.devOtp).toBeUndefined();
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0].from).toEqual({
      email: 'noreply@mail.uluckaymak.com',
      name: 'Kalemlique',
    });
    expect(sentMessages[0].to).toBe('uluckaymak@gmail.com');
    expect(sentMessages[0].subject).toMatch(/^\d{6} — Kalemlique/);
  });
});

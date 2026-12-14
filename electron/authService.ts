import type {
  AuthOtpRequestResult,
  AuthProfileUpdatePayload,
  AuthProfileUpdateResult,
  AuthUser,
  AuthUsernameCheckResult,
  CloudVaultInvite,
  MemberPermissionRole,
  ResolvedLocale,
} from '../shared/types';

export const AUTH_SESSION_TOKEN_SECRET_KEY = 'kalemlique_auth_session_token';
export const DEFAULT_AUTH_API_URL = 'https://kalemlique-auth-api.uluckaymak.workers.dev';
const DEFAULT_TIMEOUT_MS = 8500;

export function normalizeAuthApiUrl(
  raw: string
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: true, url: DEFAULT_AUTH_API_URL };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Please enter a valid Auth API URL.' };
  }
  const host = parsed.hostname.toLowerCase();
  const isLocalHost =
    host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
  if (parsed.protocol === 'https:') {
    return { ok: true, url: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '') };
  }
  if (parsed.protocol === 'http:' && isLocalHost) {
    return { ok: true, url: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '') };
  }
  return {
    ok: false,
    error: 'Auth API URL must use HTTPS (or http://127.0.0.1 / localhost for local dev).',
  };
}

interface JsonFetchResult<T> {
  ok: boolean;
  status: number;
  offline?: boolean;
  data?: T;
  error?: string;
}

async function fetchJson<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<JsonFetchResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    });
    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    if (text) {
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        parsed = {};
      }
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: parsed as T,
        error:
          typeof parsed.error === 'string' && parsed.error.trim()
            ? parsed.error
            : `Auth API error (${res.status})`,
      };
    }
    return { ok: true, status: res.status, data: parsed as T };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      status: 0,
      offline: true,
      error:
        msg.includes('abort') || msg.includes('AbortError')
          ? 'Auth server timed out.'
          : 'Could not reach Auth server. Check the server URL or start local wrangler dev.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function requestAuthOtpRemote(
  apiUrl: string,
  email: string,
  locale: ResolvedLocale = 'tr'
): Promise<AuthOtpRequestResult> {
  const res = await fetchJson<{
    ok?: boolean;
    expiresInSeconds?: number;
    delivery?: 'cloudflare-email' | 'resend' | 'dev-preview';
    devOtp?: string;
    error?: string;
  }>(`${apiUrl}/auth/request-otp`, {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase(), locale }),
  });

  if (!res.ok) {
    return { ok: false, error: res.error || 'Could not send verification code.' };
  }
  return {
    ok: true,
    expiresInSeconds: res.data?.expiresInSeconds,
    delivery: res.data?.delivery,
    devOtp: res.data?.devOtp,
  };
}

export async function verifyAuthOtpRemote(
  apiUrl: string,
  email: string,
  code: string,
  deviceName?: string
): Promise<{
  ok: boolean;
  token?: string;
  expiresAt?: number;
  isNewUser?: boolean;
  user?: AuthUser;
  pendingInvites?: CloudVaultInvite[];
  error?: string;
}> {
  const res = await fetchJson<{
    ok?: boolean;
    token?: string;
    expiresAt?: number;
    isNewUser?: boolean;
    user?: AuthUser;
    pendingInvites?: CloudVaultInvite[];
    error?: string;
  }>(`${apiUrl}/auth/verify-otp`, {
    method: 'POST',
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      code: code.replace(/\s+/g, ''),
      deviceName,
    }),
  });

  if (!res.ok || !res.data?.token || !res.data?.user) {
    return { ok: false, error: res.error || 'Verification failed.' };
  }
  return {
    ok: true,
    token: res.data.token,
    expiresAt: res.data.expiresAt,
    isNewUser: Boolean(res.data.isNewUser),
    user: res.data.user,
    pendingInvites: Array.isArray(res.data.pendingInvites)
      ? res.data.pendingInvites
      : [],
  };
}

export async function fetchAuthMeRemote(
  apiUrl: string,
  token: string
): Promise<{
  ok: boolean;
  unauthorized?: boolean;
  offline?: boolean;
  user?: AuthUser;
  pendingInvites?: CloudVaultInvite[];
  error?: string;
}> {
  const res = await fetchJson<{
    ok?: boolean;
    user?: AuthUser;
    pendingInvites?: CloudVaultInvite[];
    error?: string;
  }>(`${apiUrl}/auth/me`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (res.offline) {
    return { ok: false, offline: true, error: res.error };
  }
  if (res.status === 401) {
    return { ok: false, unauthorized: true, error: res.error };
  }
  if (!res.ok || !res.data?.user) {
    return { ok: false, error: res.error || 'Failed to fetch user session.' };
  }
  return {
    ok: true,
    user: res.data.user,
    pendingInvites: Array.isArray(res.data.pendingInvites)
      ? res.data.pendingInvites
      : [],
  };
}

export async function updateAuthProfileRemote(
  apiUrl: string,
  token: string,
  payload: AuthProfileUpdatePayload
): Promise<AuthProfileUpdateResult> {
  const res = await fetchJson<{
    ok?: boolean;
    user?: AuthUser;
    error?: string;
    code?: string;
  }>(`${apiUrl}/users/me`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.data?.user) {
    return {
      ok: false,
      error: res.error || 'Could not update profile.',
      code: res.data?.code,
    };
  }
  return { ok: true, user: res.data.user };
}

export async function checkAuthUsernameRemote(
  apiUrl: string,
  username: string,
  token?: string | null
): Promise<AuthUsernameCheckResult> {
  const res = await fetchJson<{
    ok?: boolean;
    available?: boolean;
    normalized?: string;
    reason?: string;
    error?: string;
  }>(`${apiUrl}/users/check-username?username=${encodeURIComponent(username)}`, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!res.ok) {
    return {
      ok: false,
      available: false,
      error: res.error || 'Could not check username.',
    };
  }
  return {
    ok: true,
    available: Boolean(res.data?.available),
    normalized: res.data?.normalized,
    reason: res.data?.reason,
  };
}

export async function logoutAuthRemote(
  apiUrl: string,
  token: string
): Promise<boolean> {
  const res = await fetchJson<{ ok?: boolean }>(`${apiUrl}/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.ok;
}

export async function createCloudInviteRemote(
  apiUrl: string,
  token: string,
  payload: {
    vaultId: string;
    vaultName: string;
    email: string;
    permission: MemberPermissionRole;
    message?: string;
    inviteToken?: string;
    locale?: ResolvedLocale;
  }
): Promise<{
  ok: boolean;
  delivery?: 'cloudflare-email' | 'resend' | 'dev-preview';
  invite?: CloudVaultInvite;
  error?: string;
}> {
  const res = await fetchJson<{
    ok?: boolean;
    delivery?: 'cloudflare-email' | 'resend' | 'dev-preview';
    invite?: CloudVaultInvite;
    error?: string;
  }>(`${apiUrl}/invites`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    return { ok: false, error: res.error || 'Could not send cloud invite.' };
  }
  return {
    ok: true,
    delivery: res.data?.delivery,
    invite: res.data?.invite,
  };
}

export async function acceptCloudInviteRemote(
  apiUrl: string,
  token: string,
  inviteToken: string
): Promise<{
  ok: boolean;
  invite?: CloudVaultInvite;
  error?: string;
}> {
  const res = await fetchJson<{
    ok?: boolean;
    invite?: CloudVaultInvite;
    error?: string;
  }>(`${apiUrl}/invites/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ token: inviteToken.trim() }),
  });

  if (!res.ok) {
    return { ok: false, error: res.error || 'Could not accept invite.' };
  }
  return { ok: true, invite: res.data?.invite };
}

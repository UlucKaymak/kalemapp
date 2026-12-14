export interface ParsedTeamspaceAddress {
  spaceId: string; // e.g. "!spc_9f3a8c21b40e:kalemlique-auth-api.uluckaymak.workers.dev"
  localId: string; // e.g. "spc_9f3a8c21b40e"
  host: string; // e.g. "kalemlique-auth-api.uluckaymak.workers.dev" or "127.0.0.1:8787"
  apiUrl: string; // e.g. "https://kalemlique-auth-api.uluckaymak.workers.dev"
  wsUrl: string; // e.g. "wss://kalemlique-auth-api.uluckaymak.workers.dev"
  inviteCode?: string;
}

export const DEFAULT_HOMESERVER_HOST =
  'kalemlique-auth-api.uluckaymak.workers.dev';
export const DEFAULT_HOMESERVER_URL = `https://${DEFAULT_HOMESERVER_HOST}`;

export function isLocalHostName(host: string): boolean {
  const lower = host.toLowerCase();
  const hostname = lower.startsWith('[')
    ? lower.slice(0, lower.indexOf(']') + 1)
    : lower.split(':')[0];
  return (
    hostname === '127.0.0.1' ||
    hostname === 'localhost' ||
    hostname === '::1' ||
    hostname === '[::1]' ||
    hostname.endsWith('.local') ||
    /^192\.168\.\d+\.\d+$/.test(hostname) ||
    /^10\.\d+\.\d+\.\d+$/.test(hostname) ||
    /^100\.\d+\.\d+\.\d+$/.test(hostname) // Tailscale CGNAT
  );
}

export function normalizeHomeserverHost(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.host.toLowerCase();
    } catch {
      return null;
    }
  }
  const clean = trimmed.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!/^[a-z0-9.-]+(?::\d{1,5})?$/.test(clean) && !/^\[[0-9a-f:]+\](?::\d{1,5})?$/.test(clean)) {
    return null;
  }
  return clean;
}

export function hostToApiUrl(host: string): string {
  const scheme = isLocalHostName(host) ? 'http' : 'https';
  return `${scheme}://${host}`;
}

export function hostToWsUrl(host: string): string {
  const scheme = isLocalHostName(host) ? 'ws' : 'wss';
  return `${scheme}://${host}`;
}

/**
 * Parses any of:
 * - "!spc_9f3a8c21b40e:kalemlique-auth-api.uluckaymak.workers.dev"
 * - "kalemlique://join/!spc_9f3a8c21b40e:kalemlique-auth-api.uluckaymak.workers.dev?code=inv_abc123"
 * - "https://kalemlique-auth-api.uluckaymak.workers.dev/join/!spc_9f3a8c21b40e:kalemlique-auth-api.uluckaymak.workers.dev?code=inv_abc123"
 * - "!spc_9f3a8c21b40e:host inv_abc123"
 */
export function parseTeamspaceAddress(raw: string): ParsedTeamspaceAddress | null {
  const input = raw.trim();
  if (!input) return null;

  let candidate = input;
  let inviteCode: string | undefined;

  if (/^kalemlique:\/\/join(?:\/|\?|$)/i.test(input)) {
    try {
      const url = new URL(input);
      const pathPart = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      const spaceParam = url.searchParams.get('space') || url.searchParams.get('spaceId');
      candidate = pathPart || (spaceParam ? spaceParam.trim() : '');
      const codeParam = url.searchParams.get('code') || url.searchParams.get('invite');
      if (codeParam?.trim()) {
        inviteCode = codeParam.trim();
      }
    } catch {
      return null;
    }
  } else if (/^https?:\/\/[^/\s]+\/join(?:\/|\?|$)/i.test(input)) {
    try {
      const url = new URL(input);
      const pathPart = decodeURIComponent(url.pathname.replace(/^\/join\/?/i, '')).replace(
        /^\/+/,
        ''
      );
      const spaceParam = url.searchParams.get('space') || url.searchParams.get('spaceId');
      candidate = pathPart || (spaceParam ? spaceParam.trim() : '');
      const codeParam = url.searchParams.get('code') || url.searchParams.get('invite');
      if (codeParam?.trim()) {
        inviteCode = codeParam.trim();
      }
    } catch {
      return null;
    }
  } else if (/\s+/.test(input)) {
    const parts = input.split(/\s+/).filter(Boolean);
    candidate = parts[0];
    if (parts[1] && /^inv_[a-z0-9_-]{4,}$/i.test(parts[1])) {
      inviteCode = parts[1];
    }
  }

  const match = /^!(spc_[a-z0-9_-]{6,32}):(.+)$/i.exec(candidate);
  if (!match) return null;

  const localId = match[1].toLowerCase();
  const host = normalizeHomeserverHost(match[2]);
  if (!host) return null;

  return {
    spaceId: `!${localId}:${host}`,
    localId,
    host,
    apiUrl: hostToApiUrl(host),
    wsUrl: hostToWsUrl(host),
    inviteCode,
  };
}

export function formatTeamspaceJoinLink(
  spaceId: string,
  inviteCode?: string
): string {
  const base = `kalemlique://join/${encodeURIComponent(spaceId)}`;
  return inviteCode?.trim()
    ? `${base}?code=${encodeURIComponent(inviteCode.trim())}`
    : base;
}

export function formatTeamspaceWebJoinLink(
  spaceId: string,
  inviteCode?: string
): string {
  const parsed = parseTeamspaceAddress(spaceId);
  const apiUrl = parsed ? parsed.apiUrl : DEFAULT_HOMESERVER_URL;
  const normalizedSpaceId = parsed ? parsed.spaceId : spaceId;
  const base = `${apiUrl}/join/${encodeURIComponent(normalizedSpaceId)}`;
  return inviteCode?.trim()
    ? `${base}?code=${encodeURIComponent(inviteCode.trim())}`
    : base;
}

export function buildEd25519AuthMessage(
  challengeId: string,
  nonce: string
): string {
  return `kalemlique:auth:v1:${challengeId}:${nonce}`;
}

export function isSyncableVaultPath(relativePath: string): boolean {
  const norm = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm || norm.includes('..')) return false;
  if (norm === '.kalem/members.json' || norm === '.kalem/members.base') {
    return true;
  }
  if (/^\.kalem\/ink\/[^/]+\.json$/i.test(norm)) {
    return true;
  }
  if (norm.startsWith('.')) return false;
  if (norm.includes('/.')) return false;
  if (norm.startsWith('_assets/')) return false;
  return /\.(md|markdown|base|canvas|json)$/i.test(norm);
}

export function isSyncableAssetPath(relativePath: string): boolean {
  const norm = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm || norm.length > 260 || norm.includes('..')) return false;
  if (!norm.startsWith('_assets/')) return false;
  if (norm.includes('/.')) return false;
  return /^_assets\/[a-z0-9._/@ -]+$/i.test(norm);
}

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

const READABLE_ADJECTIVES = [
  'amber', 'bright', 'calm', 'cedar', 'clear', 'coral', 'crisp', 'dusk',
  'ember', 'fern', 'fine', 'fresh', 'gentle', 'gilded', 'golden', 'grand',
  'green', 'happy', 'ivory', 'jade', 'keen', 'kind', 'light', 'lively',
  'lunar', 'maple', 'mellow', 'mint', 'misty', 'mossy', 'noble', 'nordic',
  'ochre', 'olive', 'opal', 'pale', 'peach', 'pine', 'plain', 'plush',
  'pure', 'quiet', 'rapid', 'rosy', 'ruby', 'sage', 'sandy', 'serene',
  'silver', 'sleek', 'smart', 'smooth', 'soft', 'solar', 'solid', 'still',
  'sunny', 'swift', 'terra', 'tidal', 'velvet', 'vivid', 'warm', 'wild',
] as const;

const READABLE_NOUNS = [
  'acorn', 'arch', 'atlas', 'badge', 'bay', 'beam', 'birch', 'bird',
  'bloom', 'brook', 'cairn', 'canvas', 'canyon', 'chalk', 'clay', 'cloud',
  'comet', 'cove', 'crane', 'crest', 'dawn', 'delta', 'dune', 'falcon',
  'field', 'finch', 'fjord', 'flame', 'flint', 'flora', 'folio', 'forest',
  'fox', 'garden', 'glade', 'grove', 'harbor', 'haven', 'heron', 'hill',
  'ink', 'island', 'lark', 'leaf', 'linen', 'lodge', 'meadow', 'mesa',
  'mill', 'moon', 'nest', 'oak', 'oasis', 'otter', 'owl', 'paper',
  'peak', 'pebble', 'pen', 'plume', 'pond', 'quill', 'reed', 'ridge',
] as const;

/**
 * Generates a memorable human-readable ID such as `spc_amber-fox-482` or `inv_warm-clay-3912`.
 */
export function generateHumanReadableId(prefix: string, digits = 3): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const adj = READABLE_ADJECTIVES[bytes[0] % READABLE_ADJECTIVES.length];
  const noun = READABLE_NOUNS[bytes[1] % READABLE_NOUNS.length];
  const mod = Math.pow(10, Math.max(2, Math.min(6, digits)));
  const rawNum = ((bytes[2] << 8) | bytes[3]) % mod;
  const numStr = String(rawNum).padStart(digits, '0');
  const cleanPrefix = prefix.trim().replace(/_+$/, '');
  return cleanPrefix ? `${cleanPrefix}_${adj}-${noun}-${numStr}` : `${adj}-${noun}-${numStr}`;
}

/**
 * Returns a short copyable display slug (e.g. `amber-fox-482`) for default-host spaces,
 * or the full `!spc_<id>:<host>` address for custom self-hosted servers.
 */
export function formatShortTeamspaceId(spaceId: string): string {
  const parsed = parseTeamspaceAddress(spaceId);
  if (!parsed) return spaceId;
  if (parsed.host === DEFAULT_HOMESERVER_HOST) {
    return parsed.localId.replace(/^spc_/, '');
  }
  return parsed.spaceId;
}

export function normalizeInviteCodeInput(raw?: string | null): string | undefined {
  const trimmed = (raw || '').trim();
  if (!trimmed) return undefined;
  if (/^[a-z]+-[a-z]+-\d{2,6}$/i.test(trimmed)) {
    return `inv_${trimmed.toLowerCase()}`;
  }
  return trimmed;
}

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
    if (parts[1]) {
      if (/^inv_[a-z0-9_-]{4,64}$/i.test(parts[1])) {
        inviteCode = parts[1].toLowerCase();
      } else if (/^[a-z]+-[a-z]+-\d{2,6}$/i.test(parts[1])) {
        inviteCode = `inv_${parts[1].toLowerCase()}`;
      }
    }
  }

  // Full Matrix-style address: !spc_<slug-or-hex>:<host>
  const fullMatch = /^!(spc_[a-z0-9_-]{4,48}):(.+)$/i.exec(candidate);
  if (fullMatch) {
    const localId = fullMatch[1].toLowerCase();
    const host = normalizeHomeserverHost(fullMatch[2]);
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

  // Short human-readable form on default homeserver: "amber-fox-482", "spc_amber-fox-482", or "!spc_amber-fox-482"
  const shortMatch =
    /^!?(?:spc_)?([a-z]+-[a-z]+-\d{2,6})$/i.exec(candidate) ||
    /^!?(spc_[a-z0-9_-]{6,48})$/i.exec(candidate);
  if (shortMatch) {
    const rawSlug = shortMatch[1].toLowerCase();
    const localId = rawSlug.startsWith('spc_') ? rawSlug : `spc_${rawSlug}`;
    const host = DEFAULT_HOMESERVER_HOST;
    return {
      spaceId: `!${localId}:${host}`,
      localId,
      host,
      apiUrl: hostToApiUrl(host),
      wsUrl: hostToWsUrl(host),
      inviteCode,
    };
  }

  return null;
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

export const PRIVATE_FOLDER_NAME = 'Private';

/**
 * Returns true if a vault-relative path belongs to the strictly local-only `Private/` folder.
 * Private files are never synced to Teamspaces and never overwritten/deleted by remote sync.
 */
export function isPrivateVaultPath(relativePath: string): boolean {
  const norm = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm) return false;
  const lower = norm.toLowerCase();
  return lower === 'private' || lower.startsWith('private/');
}

/**
 * Deterministic 4-digit Discord-style discriminator (`0001`–`9999`) derived from an immutable userId.
 * Works identically offline, in the desktop client, and on the homeserver without needing publicKey everywhere.
 */
export function deriveUserDiscriminator(userId: string): string {
  const clean = (userId || '').trim();
  if (!clean) return '0000';
  let hash = 2166136261; // FNV-1a 32-bit offset basis
  for (let i = 0; i < clean.length; i += 1) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return String((hash % 9999) + 1).padStart(4, '0');
}

/**
 * Formats a Discord-style user tag such as `uluc#4829`.
 */
export function formatDiscordUserTag(
  username: string,
  userId?: string | null
): string {
  const handle = (username || '').trim().replace(/^@/, '').toLowerCase() || 'user';
  if (!userId?.trim()) return handle;
  return `${handle}#${deriveUserDiscriminator(userId)}`;
}

/**
 * Parses a Discord-style user tag (`uluc#4829`, `@uluc#4829`) or plain handle (`@uluc`).
 */
export function parseDiscordUserTag(
  raw: string
): { username: string; discriminator?: string } | null {
  const trimmed = raw.trim().replace(/^@/, '');
  if (!trimmed) return null;
  const tagMatch = /^([a-z0-9_-]{2,48})#(\d{4})$/i.exec(trimmed);
  if (tagMatch) {
    return {
      username: tagMatch[1].toLowerCase(),
      discriminator: tagMatch[2],
    };
  }
  const plainMatch = /^([a-z0-9_-]{2,48})$/i.exec(trimmed);
  if (plainMatch) {
    return { username: plainMatch[1].toLowerCase() };
  }
  return null;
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
  if (isPrivateVaultPath(norm)) return false;
  if (
    norm === '.kalem/members.json' ||
    norm === '.kalem/members.base' ||
    norm === '.kalem/base-records.json'
  ) {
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

/**
 * Formats a monotonic Teamspace revision number for UI display,
 * wrapping back to `rev #1` once it reaches 1000 (1–999 cycle).
 */
export function formatTeamspaceRev(rev: number): string {
  if (!Number.isFinite(rev) || rev <= 0) return 'rev #0';
  const wrapped = ((Math.floor(rev) - 1) % 999) + 1;
  return `rev #${wrapped}`;
}

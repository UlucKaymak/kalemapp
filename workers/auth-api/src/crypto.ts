const HEX_ALPHABET = '0123456789abcdef';

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    out += HEX_ALPHABET[b >>> 4] + HEX_ALPHABET[b & 0x0f];
  }
  return out;
}

export function base64UrlToBytes(input: string): Uint8Array {
  const padded = input
    .trim()
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(input.trim().length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateSecureId(prefix: string, byteLength = 12): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return `${prefix}_${bytesToHex(bytes)}`;
}

export function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `klm_sess_${bytesToHex(bytes)}`;
}

export function generateNonce(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

/**
 * Generates a cryptographically secure, unbiased 6-digit numeric OTP ("000000"-"999999").
 */
export function generateOtpCode(): string {
  const max = 1_000_000;
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buf = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return String(value % max).padStart(6, '0');
}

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

export function generateReadableId(prefix: string, digits = 3): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const adj = READABLE_ADJECTIVES[bytes[0] % READABLE_ADJECTIVES.length];
  const noun = READABLE_NOUNS[bytes[1] % READABLE_NOUNS.length];
  const mod = Math.pow(10, Math.max(2, Math.min(6, digits)));
  const rawNum = ((bytes[2] << 8) | bytes[3]) % mod;
  const numStr = String(rawNum).padStart(digits, '0');
  return `${prefix}_${adj}-${noun}-${numStr}`;
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', data as BufferSource);
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Deterministic immutable User ID derived from a raw 32-byte Ed25519 public key (base64url).
 */
export async function deriveUserIdFromPublicKey(
  publicKeyBase64Url: string
): Promise<string> {
  const raw = base64UrlToBytes(publicKeyBase64Url);
  if (raw.length !== 32) {
    throw new Error('Ed25519 public key must be 32 raw bytes.');
  }
  const hash = await sha256Hex(raw);
  return `usr_${hash.slice(0, 16)}`;
}

/**
 * Deterministic 4-digit Discord-style discriminator (`0001`–`9999`) derived from userId.
 */
export function deriveUserDiscriminator(userId: string): string {
  const clean = (userId || '').trim();
  if (!clean) return '0000';
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i += 1) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return String((hash % 9999) + 1).padStart(4, '0');
}

/**
 * Verifies an Ed25519 signature over a UTF-8 message using Web Crypto.
 * Expects raw 32-byte public key (base64url) and 64-byte signature (base64url).
 */
export async function verifyEd25519Signature(
  publicKeyBase64Url: string,
  signatureBase64Url: string,
  message: string
): Promise<boolean> {
  try {
    const pubBytes = base64UrlToBytes(publicKeyBase64Url);
    const sigBytes = base64UrlToBytes(signatureBase64Url);
    if (pubBytes.length !== 32 || sigBytes.length !== 64) {
      return false;
    }
    const key = await crypto.subtle.importKey(
      'raw',
      pubBytes as BufferSource,
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    const msgBytes = new TextEncoder().encode(message);
    return await crypto.subtle.verify(
      'Ed25519',
      key,
      sigBytes as BufferSource,
      msgBytes as BufferSource
    );
  } catch {
    return false;
  }
}

export async function hashOtpCode(
  email: string,
  code: string,
  secret: string
): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const message = `${email.trim().toLowerCase()}:${code.trim()}`;
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return bytesToHex(new Uint8Array(sig));
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  entropyToMnemonic,
  generateMnemonic,
  mnemonicToEntropy,
  validateMnemonic,
} from '@scure/bip39';
import { wordlist as BIP39_ENGLISH_WORDLIST } from '@scure/bip39/wordlists/english.js';
import type {
  LocalUserProfile,
  MemberPermissionRole,
  MemberProfile,
  MemberStatus,
  ServerlessTeamspaceSummary,
  TeamspaceInviteCodeResult,
  TeamspaceInviteInfo,
} from '../shared/types';
import {
  buildEd25519AuthMessage,
  isPrivateVaultPath,
  isSyncableAssetPath,
  isSyncableVaultPath,
} from '../shared/teamspace';

export const ED25519_SEED_SECRET_KEY = 'kalemlique_ed25519_seed_v1';
export const ED25519_MNEMONIC_SECRET_KEY = 'kalemlique_ed25519_mnemonic_v1';
export const HOMESERVER_TOKENS_SECRET_KEY = 'kalemlique_hs_tokens_v1';

const DEFAULT_TIMEOUT_MS = 10_000;
const PKCS8_ED25519_PREFIX = Buffer.from(
  '302e020100300506032b657004220420',
  'hex'
);

export interface DerivedEd25519Identity {
  seed: Buffer;
  publicKey: string; // raw 32-byte base64url
  userId: string; // deterministic "usr_<16hex>"
  privateKeyObject: crypto.KeyObject;
}

export function generateEd25519Seed(): Buffer {
  return crypto.randomBytes(32);
}

export function deriveEd25519FromSeed(seed: Buffer): DerivedEd25519Identity {
  if (seed.length !== 32) {
    throw new Error('Ed25519 seed must be exactly 32 bytes.');
  }
  const pkcs8Der = Buffer.concat([PKCS8_ED25519_PREFIX, seed]);
  const privateKeyObject = crypto.createPrivateKey({
    key: pkcs8Der,
    format: 'der',
    type: 'pkcs8',
  });
  const publicKeyObject = crypto.createPublicKey(privateKeyObject);
  const spkiDer = publicKeyObject.export({ format: 'der', type: 'spki' });
  const rawPublicKey = spkiDer.subarray(spkiDer.length - 32);
  const publicKey = rawPublicKey.toString('base64url');
  const hash = crypto.createHash('sha256').update(rawPublicKey).digest('hex');
  return {
    seed,
    publicKey,
    userId: `usr_${hash.slice(0, 16)}`,
    privateKeyObject,
  };
}

export function signEd25519Message(seed: Buffer, message: string): string {
  const { privateKeyObject } = deriveEd25519FromSeed(seed);
  const sig = crypto.sign(null, Buffer.from(message, 'utf8'), privateKeyObject);
  return sig.toString('base64url');
}

export function encodeRecoveryKey(seed: Buffer): string {
  if (seed.length !== 32) throw new Error('Invalid seed length.');
  return `klm_key_${seed.toString('base64url')}`;
}

export function decodeRecoveryKey(raw: string): Buffer | null {
  const trimmed = raw.trim();
  const match = /^klm_key_([A-Za-z0-9_-]{40,50})$/.exec(trimmed);
  if (!match) return null;
  try {
    const buf = Buffer.from(match[1], 'base64url');
    return buf.length === 32 ? buf : null;
  } catch {
    return null;
  }
}

export function normalizeSeedPhrase(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[,;\n\r\t]+/g, ' ')
    .replace(/\s+/g, ' ');
}

export function isValidSeedPhrase(raw: string): boolean {
  const norm = normalizeSeedPhrase(raw);
  if (!norm) return false;
  const words = norm.split(' ');
  if (words.length !== 12 && words.length !== 24) return false;
  return validateMnemonic(norm, BIP39_ENGLISH_WORDLIST);
}

/**
 * Deterministically derives a 32-byte Ed25519 private seed from a validated 12-word
 * (domain-separated SHA-256) or 24-word (exact 256-bit entropy) BIP-39 mnemonic.
 */
export function deriveEd25519SeedFromPhrase(phrase: string): Buffer | null {
  const norm = normalizeSeedPhrase(phrase);
  if (!isValidSeedPhrase(norm)) return null;
  const words = norm.split(' ');
  if (words.length === 12) {
    return crypto
      .createHash('sha256')
      .update(`kalemlique:bip39:ed25519:v1:${norm}`, 'utf8')
      .digest();
  }
  if (words.length === 24) {
    const entropy = mnemonicToEntropy(norm, BIP39_ENGLISH_WORDLIST);
    return Buffer.from(entropy);
  }
  return null;
}

/**
 * Generates a fresh 12-word BIP-39 English seed phrase and its derived 32-byte Ed25519 seed.
 */
export function generateSeedPhrase12(): { phrase: string; seed: Buffer } {
  const phrase = generateMnemonic(BIP39_ENGLISH_WORDLIST, 128);
  const seed = deriveEd25519SeedFromPhrase(phrase);
  if (!seed) {
    throw new Error('Failed to derive Ed25519 seed from generated BIP-39 phrase.');
  }
  return { phrase, seed };
}

/**
 * Losslessly encodes an existing legacy 32-byte Ed25519 seed as a 24-word BIP-39 phrase.
 */
export function encodeSeedAsPhrase24(seed: Buffer): string {
  if (seed.length !== 32) throw new Error('Invalid seed length.');
  return entropyToMnemonic(new Uint8Array(seed), BIP39_ENGLISH_WORDLIST);
}

/**
 * Accepts a 12-word BIP-39 phrase, a 24-word BIP-39 phrase, or a legacy `klm_key_...` recovery key.
 */
export function decodeRecoveryInput(
  raw: string
): { seed: Buffer; mnemonic: string; wordCount: 12 | 24 } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const legacySeed = decodeRecoveryKey(trimmed);
  if (legacySeed) {
    return {
      seed: legacySeed,
      mnemonic: encodeSeedAsPhrase24(legacySeed),
      wordCount: 24,
    };
  }

  const norm = normalizeSeedPhrase(trimmed);
  const words = norm.split(' ');
  if ((words.length === 12 || words.length === 24) && validateMnemonic(norm, BIP39_ENGLISH_WORDLIST)) {
    const seed = deriveEd25519SeedFromPhrase(norm);
    if (!seed) return null;
    return {
      seed,
      mnemonic: norm,
      wordCount: words.length as 12 | 24,
    };
  }

  return null;
}

interface JsonResponse<T> {
  ok: boolean;
  status: number;
  offline?: boolean;
  data?: T;
  error?: string;
}

async function hsFetchJson<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<JsonResponse<T>> {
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
            : `Homeserver error (${res.status})`,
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
          ? 'Homeserver request timed out.'
          : 'Could not reach Teamspace Homeserver.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function authenticateEd25519WithHomeserver(
  apiUrl: string,
  seed: Buffer,
  profile: LocalUserProfile,
  deviceName: string
): Promise<{
  ok: boolean;
  token?: string;
  identity?: {
    userId: string;
    qualifiedId: string;
    username: string;
    displayName: string;
    color: string;
    avatar?: string;
  };
  error?: string;
}> {
  const derived = deriveEd25519FromSeed(seed);
  const chalRes = await hsFetchJson<{
    ok?: boolean;
    challengeId?: string;
    nonce?: string;
  }>(`${apiUrl}/v1/auth/challenge`, {
    method: 'POST',
    body: JSON.stringify({ publicKey: derived.publicKey }),
  });
  if (!chalRes.ok || !chalRes.data?.challengeId || !chalRes.data?.nonce) {
    return { ok: false, error: chalRes.error || 'Could not request auth challenge.' };
  }

  const message = buildEd25519AuthMessage(
    chalRes.data.challengeId,
    chalRes.data.nonce
  );
  const signature = signEd25519Message(seed, message);

  const verifyRes = await hsFetchJson<{
    ok?: boolean;
    token?: string;
    identity?: {
      userId: string;
      qualifiedId: string;
      username: string;
      displayName: string;
      color: string;
      avatar?: string;
    };
  }>(`${apiUrl}/v1/auth/verify`, {
    method: 'POST',
    body: JSON.stringify({
      challengeId: chalRes.data.challengeId,
      publicKey: derived.publicKey,
      signature,
      username: profile.username,
      displayName: profile.displayName,
      color: profile.color,
      avatar: profile.avatar,
      deviceName,
    }),
  });

  if (!verifyRes.ok || !verifyRes.data?.token) {
    return { ok: false, error: verifyRes.error || 'Ed25519 verification failed.' };
  }
  return {
    ok: true,
    token: verifyRes.data.token,
    identity: verifyRes.data.identity,
  };
}

export async function updateRemoteIdentityProfile(
  apiUrl: string,
  token: string,
  payload: {
    displayName?: string;
    username?: string;
    color?: string;
    avatar?: string;
  }
): Promise<{ ok: boolean; error?: string }> {
  const res = await hsFetchJson<{ ok?: boolean }>(`${apiUrl}/v1/users/me`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, error: res.error };
}

export async function createRemoteTeamspace(
  apiUrl: string,
  token: string,
  payload: { name: string; joinPolicy?: 'invite_only' | 'request_approval' }
): Promise<{ ok: boolean; space?: ServerlessTeamspaceSummary; error?: string }> {
  const res = await hsFetchJson<{
    ok?: boolean;
    space?: ServerlessTeamspaceSummary;
  }>(`${apiUrl}/v1/spaces`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  if (!res.ok || !res.data?.space) {
    return { ok: false, error: res.error || 'Could not create Teamspace.' };
  }
  return { ok: true, space: res.data.space };
}

export async function listRemoteTeamspaces(
  apiUrl: string,
  token: string
): Promise<{
  ok: boolean;
  spaces: ServerlessTeamspaceSummary[];
  error?: string;
}> {
  const res = await hsFetchJson<{
    ok?: boolean;
    spaces?: ServerlessTeamspaceSummary[];
  }>(`${apiUrl}/v1/spaces`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    return { ok: false, spaces: [], error: res.error };
  }
  return {
    ok: true,
    spaces: Array.isArray(res.data?.spaces) ? res.data.spaces : [],
  };
}

export async function joinRemoteTeamspace(
  apiUrl: string,
  token: string,
  spaceId: string,
  inviteCode?: string
): Promise<{
  ok: boolean;
  status?: 'active' | 'pending';
  space?: ServerlessTeamspaceSummary;
  error?: string;
}> {
  const res = await hsFetchJson<{
    ok?: boolean;
    status?: 'active' | 'pending';
    space?: ServerlessTeamspaceSummary;
  }>(`${apiUrl}/v1/spaces/join`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ spaceId, inviteCode: inviteCode || undefined }),
  });
  if (!res.ok) {
    return { ok: false, error: res.error || 'Could not join Teamspace.' };
  }
  return { ok: true, status: res.data?.status, space: res.data?.space };
}

export async function createRemoteTeamspaceInvite(
  apiUrl: string,
  token: string,
  spaceId: string,
  options: { permission?: MemberPermissionRole; maxUses?: number }
): Promise<TeamspaceInviteCodeResult> {
  const res = await hsFetchJson<{
    ok?: boolean;
    invite?: {
      code: string;
      spaceId: string;
      permission: MemberPermissionRole;
      maxUses: number;
      expiresAt: number;
      joinLink: string;
      appJoinLink?: string;
    };
  }>(`${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}/invites`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(options),
  });
  if (!res.ok || !res.data?.invite) {
    return { ok: false, error: res.error || 'Could not create invite code.' };
  }
  return { ok: true, ...res.data.invite };
}

export async function addRemoteTeamspaceMemberById(
  apiUrl: string,
  token: string,
  spaceId: string,
  userId: string,
  permission: MemberPermissionRole
): Promise<{ ok: boolean; error?: string }> {
  const res = await hsFetchJson<{ ok?: boolean }>(
    `${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}/members`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ userId, permission }),
    }
  );
  return { ok: res.ok, error: res.error };
}

export interface RemoteSpaceMember {
  userId: string;
  qualifiedId: string;
  handle: string;
  name: string;
  color: string;
  avatar?: string;
  permission: MemberPermissionRole;
  status: MemberStatus;
  joinedAt: number;
}

export async function fetchRemoteSpaceDetails(
  apiUrl: string,
  token: string,
  spaceId: string
): Promise<{
  ok: boolean;
  space?: ServerlessTeamspaceSummary;
  members?: RemoteSpaceMember[];
  error?: string;
}> {
  const res = await hsFetchJson<{
    ok?: boolean;
    space?: ServerlessTeamspaceSummary;
    members?: RemoteSpaceMember[];
  }>(`${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, space: res.data?.space, members: res.data?.members || [] };
}

export async function updateRemoteSpaceMember(
  apiUrl: string,
  token: string,
  spaceId: string,
  targetUserId: string,
  patch: { permission?: MemberPermissionRole; status?: MemberStatus }
): Promise<{ ok: boolean; error?: string }> {
  const res = await hsFetchJson<{ ok?: boolean }>(
    `${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}/members/${encodeURIComponent(targetUserId)}`,
    {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(patch),
    }
  );
  return { ok: res.ok, error: res.error };
}

export async function deleteRemoteSpaceMember(
  apiUrl: string,
  token: string,
  spaceId: string,
  targetUserId: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await hsFetchJson<{ ok?: boolean }>(
    `${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}/members/${encodeURIComponent(targetUserId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  return { ok: res.ok, error: res.error };
}

export async function deleteRemoteTeamspace(
  apiUrl: string,
  token: string,
  spaceId: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await hsFetchJson<{ ok?: boolean; deleted?: boolean }>(
    `${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  return { ok: res.ok, error: res.error };
}

/**
 * Guards against ever sending a root, home, Desktop, Documents, Downloads, or ancestor directory to OS Trash.
 */
export function isSafeTrashableVaultPath(
  targetPath: string,
  protectedPaths: string[]
): boolean {
  if (!targetPath || !targetPath.trim()) return false;
  const resolved = path.resolve(targetPath);
  const root = path.parse(resolved).root;
  if (resolved === root) return false;
  for (const p of protectedPaths) {
    if (!p) continue;
    const prot = path.resolve(p);
    if (resolved === prot || prot.startsWith(resolved + path.sep)) {
      return false;
    }
  }
  return true;
}

export async function listRemoteTeamspaceInvites(
  apiUrl: string,
  token: string,
  spaceId: string
): Promise<{ ok: boolean; invites: TeamspaceInviteInfo[]; error?: string }> {
  const res = await hsFetchJson<{
    ok?: boolean;
    invites?: TeamspaceInviteInfo[];
  }>(`${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}/invites`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { ok: false, invites: [], error: res.error };
  return { ok: true, invites: Array.isArray(res.data?.invites) ? res.data.invites : [] };
}

export async function revokeRemoteTeamspaceInvite(
  apiUrl: string,
  token: string,
  spaceId: string,
  code: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await hsFetchJson<{ ok?: boolean }>(
    `${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}/invites/${encodeURIComponent(code)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  return { ok: res.ok, error: res.error };
}

export async function updateRemoteTeamspaceSettings(
  apiUrl: string,
  token: string,
  spaceId: string,
  patch: {
    name?: string;
    joinPolicy?: 'invite_only' | 'request_approval' | 'open';
  }
): Promise<{ ok: boolean; space?: ServerlessTeamspaceSummary; error?: string }> {
  const res = await hsFetchJson<{
    ok?: boolean;
    space?: ServerlessTeamspaceSummary;
  }>(`${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(patch),
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, space: res.data?.space };
}

export interface RemoteAssetManifest {
  path: string;
  mime: string;
  hash: string;
  size: number;
  rev: number;
  updatedBy: string;
  updatedAt: number;
  deleted: boolean;
}

export interface RemoteAssetRecord extends RemoteAssetManifest {
  dataBase64: string;
}

export async function fetchRemoteAssetsManifest(
  apiUrl: string,
  token: string,
  spaceId: string
): Promise<{ ok: boolean; assets: RemoteAssetManifest[]; error?: string }> {
  const res = await hsFetchJson<{
    ok?: boolean;
    assets?: RemoteAssetManifest[];
  }>(`${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}/assets`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { ok: false, assets: [], error: res.error };
  return { ok: true, assets: Array.isArray(res.data?.assets) ? res.data.assets : [] };
}

export async function fetchRemoteAsset(
  apiUrl: string,
  token: string,
  spaceId: string,
  assetPath: string
): Promise<{ ok: boolean; asset?: RemoteAssetRecord; error?: string }> {
  const res = await hsFetchJson<{
    ok?: boolean;
    asset?: RemoteAssetRecord;
  }>(
    `${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}/assets/${encodeURIComponent(assetPath)}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok || !res.data?.asset) return { ok: false, error: res.error };
  return { ok: true, asset: res.data.asset };
}

export async function uploadRemoteAsset(
  apiUrl: string,
  token: string,
  spaceId: string,
  op: { path: string; mime?: string; dataBase64?: string; deleted?: boolean }
): Promise<{ ok: boolean; rev?: number; asset?: RemoteAssetManifest; error?: string }> {
  const res = await hsFetchJson<{
    ok?: boolean;
    rev?: number;
    asset?: RemoteAssetManifest;
  }>(`${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}/assets`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(op),
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, rev: res.data?.rev, asset: res.data?.asset };
}

export interface RemoteSyncedFile {
  path: string;
  content: string;
  hash: string;
  rev: number;
  updatedBy: string;
  updatedAt: number;
  deleted: boolean;
  source?: 'yjs' | 'ws' | 'http';
}

export async function fetchRemoteSnapshot(
  apiUrl: string,
  token: string,
  spaceId: string
): Promise<{ ok: boolean; rev: number; files: RemoteSyncedFile[]; error?: string }> {
  const res = await hsFetchJson<{
    ok?: boolean;
    rev?: number;
    files?: RemoteSyncedFile[];
  }>(`${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}/snapshot`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { ok: false, rev: 0, files: [], error: res.error };
  return {
    ok: true,
    rev: res.data?.rev || 0,
    files: Array.isArray(res.data?.files) ? res.data.files : [],
  };
}

export async function fetchRemoteChanges(
  apiUrl: string,
  token: string,
  spaceId: string,
  sinceRev: number
): Promise<{ ok: boolean; rev: number; files: RemoteSyncedFile[]; error?: string }> {
  const res = await hsFetchJson<{
    ok?: boolean;
    rev?: number;
    files?: RemoteSyncedFile[];
  }>(
    `${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}/changes?since=${sinceRev}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) return { ok: false, rev: sinceRev, files: [], error: res.error };
  return {
    ok: true,
    rev: res.data?.rev ?? sinceRev,
    files: Array.isArray(res.data?.files) ? res.data.files : [],
  };
}

export async function pushRemoteFiles(
  apiUrl: string,
  token: string,
  spaceId: string,
  operations: Array<{
    path: string;
    content?: string;
    deleted?: boolean;
    source?: 'yjs' | 'ws' | 'http';
  }>
): Promise<{ ok: boolean; rev?: number; appliedCount?: number; error?: string }> {
  if (operations.length === 0) return { ok: true, appliedCount: 0 };
  const res = await hsFetchJson<{
    ok?: boolean;
    rev?: number;
    applied?: unknown[];
  }>(`${apiUrl}/v1/spaces/${encodeURIComponent(spaceId)}/push`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ operations }),
  });
  if (!res.ok) return { ok: false, error: res.error };
  return {
    ok: true,
    rev: res.data?.rev,
    appliedCount: Array.isArray(res.data?.applied) ? res.data.applied.length : 0,
  };
}

/**
 * Recursively collects all syncable text files in a Vault (notes, bases, canvases, members files).
 */
export async function collectVaultSyncFiles(
  vaultPath: string
): Promise<Array<{ path: string; content: string }>> {
  const out: Array<{ path: string; content: string }> = [];

  async function walk(absDir: string, relPrefix: string) {
    let entries;
    try {
      entries = await fs.readdir(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const entryNameNfc = entry.name.normalize('NFC');
      const rel = relPrefix ? `${relPrefix}/${entryNameNfc}` : entryNameNfc;
      const abs = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        if (
          entry.name === 'node_modules' ||
          entry.name === '.git' ||
          entry.name === '_assets' ||
          isPrivateVaultPath(rel)
        ) {
          continue;
        }
        if (entry.name.startsWith('.') && entry.name !== '.kalem') {
          continue;
        }
        await walk(abs, rel);
      } else if (entry.isFile()) {
        if (!isSyncableVaultPath(rel)) continue;
        try {
          const stat = await fs.stat(abs);
          if (stat.size > 500 * 1024) continue;
          const content = await fs.readFile(abs, 'utf8');
          out.push({ path: rel, content });
        } catch {
          // ignore unreadable files
        }
      }
    }
  }

  await walk(vaultPath, '');
  return out;
}

export interface VaultSyncState {
  version: 1;
  lastSyncedHashes: Record<string, string>;
  lastAssetHashes: Record<string, string>;
  pendingPushes: Record<string, { deleted: boolean }>;
  updatedAt: number;
}

export function sha256Utf8(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function getSyncStatePath(vaultPath: string): string {
  return path.join(vaultPath, '.kalem', 'sync-state.json');
}

function normalizeRecordKeysNfc<T>(raw: unknown): Record<string, T> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(raw as Record<string, T>)) {
    out[k.replace(/\\/g, '/').replace(/^\/+/, '').normalize('NFC')] = v;
  }
  return out;
}

export async function readVaultSyncState(vaultPath: string): Promise<VaultSyncState> {
  try {
    const raw = await fs.readFile(getSyncStatePath(vaultPath), 'utf8');
    const parsed = JSON.parse(raw) as Partial<VaultSyncState>;
    return {
      version: 1,
      lastSyncedHashes: normalizeRecordKeysNfc<string>(parsed.lastSyncedHashes),
      lastAssetHashes: normalizeRecordKeysNfc<string>(parsed.lastAssetHashes),
      pendingPushes: normalizeRecordKeysNfc<{ deleted: boolean }>(parsed.pendingPushes),
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
  } catch {
    return {
      version: 1,
      lastSyncedHashes: {},
      lastAssetHashes: {},
      pendingPushes: {},
      updatedAt: 0,
    };
  }
}

export async function writeVaultSyncState(
  vaultPath: string,
  state: VaultSyncState
): Promise<void> {
  const filePath = getSyncStatePath(vaultPath);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(
    filePath,
    JSON.stringify({ ...state, version: 1, updatedAt: Date.now() }, null, 2),
    'utf8'
  );
}

export function isConflictCopyPath(relPath: string): boolean {
  return /\s+\(Conflict \d{4}-\d{2}-\d{2} \d{2}-\d{2}\)(?:\.[^./]+)?$/i.test(relPath);
}

function buildConflictFilePath(relPath: string): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}-${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  const ext = path.posix.extname(relPath);
  const stem = ext ? relPath.slice(0, -ext.length) : relPath;
  return `${stem} (Conflict ${stamp})${ext}`;
}

function guessMimeFromExt(relPath: string): string {
  const ext = path.extname(relPath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.pdf') return 'application/pdf';
  return 'application/octet-stream';
}

const MAX_LOCAL_ASSET_BYTES = 2 * 1024 * 1024;

export async function collectVaultAssetFiles(
  vaultPath: string
): Promise<Array<{ path: string; mime: string; dataBase64: string; hash: string }>> {
  const assetsRoot = path.join(vaultPath, '_assets');
  const out: Array<{ path: string; mime: string; dataBase64: string; hash: string }> = [];

  async function walk(absDir: string, relPrefix: string) {
    let entries;
    try {
      entries = await fs.readdir(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const rel = `${relPrefix}/${entry.name}`;
      const abs = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.startsWith('.')) continue;
        await walk(abs, rel);
      } else if (entry.isFile()) {
        if (!isSyncableAssetPath(rel)) continue;
        try {
          const stat = await fs.stat(abs);
          if (stat.size <= 0 || stat.size > MAX_LOCAL_ASSET_BYTES) continue;
          const buf = await fs.readFile(abs);
          const dataBase64 = buf.toString('base64');
          out.push({
            path: rel,
            mime: guessMimeFromExt(rel),
            dataBase64,
            hash: sha256Utf8(dataBase64),
          });
        } catch {
          // ignore unreadable asset
        }
      }
    }
  }

  await walk(assetsRoot, '_assets');
  return out;
}

/**
 * Bi-directionally syncs `_assets/` binary files (images/attachments <= 2 MB) with TeamspaceRoom.
 */
export async function syncVaultAssets(params: {
  vaultPath: string;
  apiUrl: string;
  token: string;
  spaceId: string;
  lastAssetHashes: Record<string, string>;
  canEdit: boolean;
}): Promise<{ changed: number; rev?: number; assetHashes: Record<string, string> }> {
  const { vaultPath, apiUrl, token, spaceId, canEdit } = params;
  const assetHashes = { ...params.lastAssetHashes };
  let changed = 0;
  let latestRev: number | undefined;

  const manifestRes = await fetchRemoteAssetsManifest(apiUrl, token, spaceId);
  if (!manifestRes.ok) {
    return { changed: 0, assetHashes };
  }

  const rootResolved = path.resolve(vaultPath);
  const localAssets = await collectVaultAssetFiles(vaultPath);
  const localByPath = new Map(localAssets.map((a) => [a.path, a]));
  const remoteByPath = new Map(manifestRes.assets.map((a) => [a.path, a]));

  // 1. Pull missing or updated remote assets
  for (const remote of manifestRes.assets) {
    if (!isSyncableAssetPath(remote.path)) continue;
    const abs = path.resolve(rootResolved, remote.path);
    if (!abs.startsWith(rootResolved + path.sep)) continue;

    if (remote.deleted) {
      if (localByPath.has(remote.path)) {
        await fs.unlink(abs).catch(() => {});
        localByPath.delete(remote.path);
        changed += 1;
      }
      delete assetHashes[remote.path];
      continue;
    }

    const local = localByPath.get(remote.path);
    if (!local) {
      if (canEdit && assetHashes[remote.path] === remote.hash) {
        const del = await uploadRemoteAsset(apiUrl, token, spaceId, {
          path: remote.path,
          deleted: true,
        });
        if (del.ok) {
          delete assetHashes[remote.path];
          if (typeof del.rev === 'number') latestRev = Math.max(latestRev || 0, del.rev);
        }
        continue;
      }
      const fetched = await fetchRemoteAsset(apiUrl, token, spaceId, remote.path);
      if (fetched.ok && fetched.asset?.dataBase64) {
        await fs.mkdir(path.dirname(abs), { recursive: true });
        await fs.writeFile(abs, Buffer.from(fetched.asset.dataBase64, 'base64'));
        assetHashes[remote.path] = remote.hash;
        changed += 1;
      }
    } else if (local.hash !== remote.hash && assetHashes[remote.path] !== remote.hash) {
      const fetched = await fetchRemoteAsset(apiUrl, token, spaceId, remote.path);
      if (fetched.ok && fetched.asset?.dataBase64) {
        await fs.mkdir(path.dirname(abs), { recursive: true });
        await fs.writeFile(abs, Buffer.from(fetched.asset.dataBase64, 'base64'));
        assetHashes[remote.path] = remote.hash;
        changed += 1;
      }
    } else {
      assetHashes[remote.path] = remote.hash;
    }
  }

  // 2. Push local assets missing or updated on remote (Editors+ only)
  if (canEdit) {
    for (const local of localAssets) {
      const remote = remoteByPath.get(local.path);
      if (!remote || remote.deleted || remote.hash !== local.hash) {
        const up = await uploadRemoteAsset(apiUrl, token, spaceId, {
          path: local.path,
          mime: local.mime,
          dataBase64: local.dataBase64,
        });
        if (up.ok) {
          assetHashes[local.path] = local.hash;
          if (typeof up.rev === 'number') latestRev = Math.max(latestRev || 0, up.rev);
        }
      }
    }
  }

  return { changed, rev: latestRev, assetHashes };
}

/**
 * Safely writes/deletes remote synced files into a local Vault directory.
 * If both local and remote changed since `lastSyncedHashes`, saves a non-destructive
 * conflict copy of the local file before applying the remote content.
 */
function stripFrontmatterBody(raw: string): string {
  const m = raw.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  return (m ? raw.slice(m[0].length) : raw).trim();
}

export async function applyRemoteSyncFiles(
  vaultPath: string,
  files: RemoteSyncedFile[],
  lastSyncedHashes?: Record<string, string>,
  options?: { skipConflictPaths?: Set<string>; fromLiveWs?: boolean }
): Promise<{
  changed: number;
  conflicts: string[];
  updatedHashes: Record<string, string>;
}> {
  const rootResolved = path.resolve(vaultPath);
  const updatedHashes = normalizeRecordKeysNfc<string>(lastSyncedHashes);
  const conflicts: string[] = [];
  let changed = 0;

  for (const file of files) {
    const filePath = file.path.replace(/\\/g, '/').replace(/^\/+/, '').normalize('NFC');
    if (!isSyncableVaultPath(filePath)) continue;
    const abs = path.resolve(rootResolved, filePath);
    if (!abs.startsWith(rootResolved + path.sep)) continue;

    const existing = await fs.readFile(abs, 'utf8').catch(() => null);
    const localHash = existing !== null ? sha256Utf8(existing) : null;
    const baseHash = updatedHashes[filePath];
    const isMarkdownNote = /\.(md|markdown)$/i.test(filePath);
    // Never fork duplicate "(Conflict ...)" pages for:
    // - live Yjs-managed notes or Markdown notes synced over live WebSocket (CRDT merges them!)
    // - remote deletes/renames of Markdown notes (prevents ghost duplicates of renamed pages!)
    // - internal .kalem metadata or files that are already conflict copies.
    const skipConflict =
      file.source === 'yjs' ||
      Boolean(options?.skipConflictPaths?.has(filePath)) ||
      (isMarkdownNote && (Boolean(options?.fromLiveWs) || file.deleted)) ||
      filePath.startsWith('.kalem/') ||
      isConflictCopyPath(filePath);

    if (file.deleted) {
      if (existing !== null) {
        // Preserve local unsynced edits only for non-Markdown files modified locally before remote delete
        if (baseHash && localHash && localHash !== baseHash && !skipConflict) {
          const conflictRel = buildConflictFilePath(filePath);
          const conflictAbs = path.resolve(rootResolved, conflictRel);
          if (conflictAbs.startsWith(rootResolved + path.sep)) {
            await fs.mkdir(path.dirname(conflictAbs), { recursive: true });
            await fs.writeFile(conflictAbs, existing, 'utf8');
            conflicts.push(conflictRel);
          }
        }
        try {
          await fs.unlink(abs);
          changed += 1;
        } catch {
          // already deleted
        }
      }
      delete updatedHashes[filePath];
      continue;
    }

    try {
      const remoteHash = file.hash || sha256Utf8(file.content);
      if (existing === file.content) {
        updatedHashes[filePath] = remoteHash;
        continue;
      }

      // Skip conflict copy if two Markdown files have identical body and only differ in frontmatter metadata (e.g. last_edited_by)
      const sameMarkdownBody =
        isMarkdownNote &&
        existing !== null &&
        stripFrontmatterBody(existing) === stripFrontmatterBody(file.content);

      // Non-destructive conflict protection for genuinely offline-diverged non-Yjs files
      if (
        existing !== null &&
        baseHash &&
        localHash &&
        localHash !== baseHash &&
        localHash !== remoteHash &&
        !skipConflict &&
        !sameMarkdownBody
      ) {
        const conflictRel = buildConflictFilePath(filePath);
        const conflictAbs = path.resolve(rootResolved, conflictRel);
        if (conflictAbs.startsWith(rootResolved + path.sep)) {
          await fs.mkdir(path.dirname(conflictAbs), { recursive: true });
          await fs.writeFile(conflictAbs, existing, 'utf8');
          conflicts.push(conflictRel);
        }
      }

      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, file.content, 'utf8');
      updatedHashes[filePath] = remoteHash;
      changed += 1;
    } catch {
      // ignore individual file errors
    }
  }

  return { changed, conflicts, updatedHashes };
}

/**
 * Merges remote D1 Teamspace member roster (with live avatars, cursor colors, roles) into local .kalem/members.json.
 * Removed remote members (with a userId no longer on server) are NOT resurrected.
 */
export async function mergeRemoteMembersIntoLocalVault(
  vaultPath: string,
  remoteMembers: RemoteSpaceMember[]
): Promise<boolean> {
  if (remoteMembers.length === 0) return false;
  const membersAbs = path.join(vaultPath, '.kalem', 'members.json');
  let localMembers: MemberProfile[] = [];
  try {
    const raw = await fs.readFile(membersAbs, 'utf8');
    const parsed = JSON.parse(raw) as { members?: MemberProfile[] };
    if (Array.isArray(parsed.members)) localMembers = parsed.members;
  } catch {
    localMembers = [];
  }

  const byUserId = new Map<string, MemberProfile>();
  for (const m of localMembers) {
    if (m.userId) byUserId.set(m.userId, m);
  }

  const merged: MemberProfile[] = remoteMembers.map((rm) => {
    const prev = byUserId.get(rm.userId);
    return {
      id: prev?.id || `mem_${rm.userId.replace(/^usr_/, '').slice(0, 12)}`,
      userId: rm.userId,
      handle: rm.handle,
      name: rm.name,
      permission: rm.permission,
      customRoleId: prev?.customRoleId,
      permissionOverrides: prev?.permissionOverrides,
      color: rm.color || prev?.color || 'terracotta',
      avatar: rm.avatar ?? prev?.avatar,
      status: rm.status,
      joinedAt: rm.joinedAt || prev?.joinedAt || Date.now(),
      customFields: prev?.customFields,
    };
  });

  // Preserve ONLY local-only email invites that have no Ed25519 userId yet
  for (const lm of localMembers) {
    if (!lm.userId && lm.status === 'invited') {
      merged.push(lm);
    }
  }

  const nextJson = JSON.stringify(
    { version: 1, members: merged, updatedAt: Date.now() },
    null,
    2
  );
  const existingRaw = await fs.readFile(membersAbs, 'utf8').catch(() => '');
  if (existingRaw === nextJson) return false;

  await fs.mkdir(path.dirname(membersAbs), { recursive: true });
  await fs.writeFile(membersAbs, nextJson, 'utf8');
  return true;
}

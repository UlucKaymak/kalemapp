import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  LocalUserProfile,
  MemberPermissionRole,
  MemberProfile,
  MemberStatus,
  ServerlessTeamspaceSummary,
  TeamspaceInviteCodeResult,
} from '../shared/types';
import {
  buildEd25519AuthMessage,
  isSyncableVaultPath,
} from '../shared/teamspace';

export const ED25519_SEED_SECRET_KEY = 'kalemlique_ed25519_seed_v1';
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

export interface RemoteSyncedFile {
  path: string;
  content: string;
  hash: string;
  rev: number;
  updatedBy: string;
  updatedAt: number;
  deleted: boolean;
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
  operations: Array<{ path: string; content?: string; deleted?: boolean }>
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
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const abs = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '_assets') {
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

/**
 * Safely writes/deletes remote synced files into a local Vault directory.
 */
export async function applyRemoteSyncFiles(
  vaultPath: string,
  files: RemoteSyncedFile[]
): Promise<number> {
  const rootResolved = path.resolve(vaultPath);
  let changed = 0;

  for (const file of files) {
    if (!isSyncableVaultPath(file.path)) continue;
    const abs = path.resolve(rootResolved, file.path);
    if (!abs.startsWith(rootResolved + path.sep)) continue;

    if (file.deleted) {
      try {
        await fs.unlink(abs);
        changed += 1;
      } catch {
        // already deleted
      }
      continue;
    }

    try {
      const existing = await fs.readFile(abs, 'utf8').catch(() => null);
      if (existing === file.content) continue;
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, file.content, 'utf8');
      changed += 1;
    } catch {
      // ignore individual file errors
    }
  }

  return changed;
}

/**
 * Merges remote D1 Teamspace member roster (with live avatars, cursor colors, roles) into local .kalem/members.json.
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
      color: rm.color || prev?.color || 'terracotta',
      avatar: rm.avatar ?? prev?.avatar,
      status: rm.status,
      joinedAt: rm.joinedAt || prev?.joinedAt || Date.now(),
      customFields: prev?.customFields,
    };
  });

  // Preserve any local-only archived/invited entries not in remote roster
  const remoteIds = new Set(remoteMembers.map((r) => r.userId));
  for (const lm of localMembers) {
    if (lm.userId && !remoteIds.has(lm.userId)) {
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

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUTH_API_URL,
  normalizeAuthApiUrl,
} from '../electron/authService';
import {
  applyRemoteSyncFiles,
  collectVaultSyncFiles,
  decodeRecoveryInput,
  decodeRecoveryKey,
  deriveEd25519FromSeed,
  deriveEd25519SeedFromPhrase,
  encodeRecoveryKey,
  encodeSeedAsPhrase24,
  generateEd25519Seed,
  generateSeedPhrase12,
  isValidSeedPhrase,
  mergeRemoteMembersIntoLocalVault,
  sha256Utf8,
  signEd25519Message,
} from '../electron/teamspaceService';
import {
  buildEd25519AuthMessage,
  deriveUserDiscriminator,
  formatDiscordUserTag,
  formatShortTeamspaceId,
  formatTeamspaceJoinLink,
  formatTeamspaceWebJoinLink,
  generateHumanReadableId,
  isPrivateVaultPath,
  isSyncableAssetPath,
  isSyncableVaultPath,
  parseDiscordUserTag,
  parseTeamspaceAddress,
} from '../shared/teamspace';
import { extractDeepLinksFromArgv } from '../electron/openWith';
import {
  handleServerlessRequest,
  type ServerlessEnv,
  type TeamspaceRoomStub,
} from '../workers/auth-api/src/router';
import { sha256Hex } from '../workers/auth-api/src/crypto';
import type {
  SyncAssetManifest,
  SyncAssetPutOperation,
  SyncAssetRecord,
  SyncedFileRecord,
  SyncPushOperation,
} from '../workers/auth-api/src/teamspaceRoom';

interface MockIdentity {
  user_id: string;
  public_key: string;
  username: string;
  display_name: string;
  color: string;
  avatar_url: string | null;
  created_at: number;
  updated_at: number;
}

interface MockChallenge {
  id: string;
  public_key: string;
  nonce: string;
  expires_at: number;
  consumed_at: number | null;
  created_at: number;
}

interface MockSession {
  id: string;
  user_id: string;
  token_hash: string;
  device_name: string | null;
  expires_at: number;
  revoked_at: number | null;
  created_at: number;
}

interface MockSpace {
  space_id: string;
  local_id: string;
  name: string;
  owner_user_id: string;
  join_policy: string;
  created_at: number;
  updated_at: number;
}

interface MockMember {
  space_id: string;
  user_id: string;
  permission: string;
  status: string;
  invited_by_user_id: string | null;
  joined_at: number;
  updated_at: number;
}

interface MockInvite {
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

function createMockTeamspaceEnv(): {
  env: ServerlessEnv;
  rooms: Map<string, { rev: number; files: Map<string, SyncedFileRecord> }>;
} {
  const identities: MockIdentity[] = [];
  const challenges: MockChallenge[] = [];
  const sessions: MockSession[] = [];
  const spaces: MockSpace[] = [];
  const members: MockMember[] = [];
  const invites: MockInvite[] = [];
  const rooms = new Map<
    string,
    {
      rev: number;
      files: Map<string, SyncedFileRecord>;
      assets: Map<string, SyncAssetRecord>;
    }
  >();

  const getRoom = (spaceId: string): TeamspaceRoomStub => {
    if (!rooms.has(spaceId)) {
      rooms.set(spaceId, { rev: 0, files: new Map(), assets: new Map() });
    }
    const state = rooms.get(spaceId)!;
    return {
      async getSnapshot() {
        return {
          rev: state.rev,
          files: Array.from(state.files.values()).filter((f) => !f.deleted),
        };
      },
      async getChangesSince(sinceRev: number) {
        return {
          rev: state.rev,
          files: Array.from(state.files.values()).filter((f) => f.rev > sinceRev),
        };
      },
      async pushChanges(actorUserId: string, operations: SyncPushOperation[]) {
        const applied: Array<{
          path: string;
          rev: number;
          hash: string;
          deleted: boolean;
        }> = [];
        for (const op of operations) {
          const deleted = Boolean(op.deleted);
          const content = deleted ? '' : String(op.content ?? '');
          const hash = deleted ? 'deleted' : await sha256Hex(content);
          state.rev += 1;
          state.files.set(op.path, {
            path: op.path,
            content,
            hash,
            rev: state.rev,
            updatedBy: actorUserId,
            updatedAt: Date.now(),
            deleted,
          });
          applied.push({ path: op.path, rev: state.rev, hash, deleted });
        }
        return { rev: state.rev, applied };
      },
      async notifyMembersChanged() {},
      async notifySpaceClosed() {},
      async destroySpace() {},
      async listAssets(): Promise<SyncAssetManifest[]> {
        return Array.from(state.assets.values()).map(({ dataBase64: _b, ...m }) => m);
      },
      async getAsset(assetPath: string): Promise<SyncAssetRecord | null> {
        const a = state.assets.get(assetPath);
        return a && !a.deleted ? a : null;
      },
      async putAsset(actorUserId: string, op: SyncAssetPutOperation) {
        const deleted = Boolean(op.deleted);
        const dataBase64 = deleted ? '' : String(op.dataBase64 || '');
        const hash = deleted ? 'deleted' : await sha256Hex(dataBase64);
        state.rev += 1;
        const rec: SyncAssetRecord = {
          path: op.path,
          mime: op.mime || 'application/octet-stream',
          dataBase64,
          hash,
          size: Math.floor((dataBase64.length * 3) / 4),
          rev: state.rev,
          updatedBy: actorUserId,
          updatedAt: Date.now(),
          deleted,
        };
        state.assets.set(op.path, rec);
        const { dataBase64: _b, ...manifest } = rec;
        return { rev: state.rev, asset: manifest };
      },
      async fetch() {
        return new Response('ws mock', { status: 200 });
      },
    };
  };

  const db = {
    prepare(sql: string) {
      const s = sql.replace(/\s+/g, ' ').trim();
      let p: unknown[] = [];
      const stmt = {
        bind(...args: unknown[]) {
          p = args;
          return stmt;
        },
        async first<T = unknown>(): Promise<T | null> {
          if (s.startsWith('SELECT * FROM auth_challenges WHERE id = ?')) {
            const row = challenges.find(
              (c) =>
                c.id === String(p[0]) &&
                c.public_key === String(p[1]) &&
                c.consumed_at === null
            );
            return (row ? { ...row } : null) as T | null;
          }
          if (s === 'SELECT * FROM identities WHERE user_id = ? LIMIT 1') {
            const row = identities.find((i) => i.user_id === String(p[0]));
            return (row ? { ...row } : null) as T | null;
          }
          if (
            s ===
            'SELECT * FROM identities WHERE user_id = ? OR LOWER(username) = ? LIMIT 1'
          ) {
            const row = identities.find(
              (i) =>
                i.user_id === String(p[0]) ||
                i.username.toLowerCase() === String(p[1]).toLowerCase()
            );
            return (row ? { ...row } : null) as T | null;
          }
          if (s === 'SELECT user_id FROM identities WHERE username = ? LIMIT 1') {
            const row = identities.find((i) => i.username === String(p[0]));
            return (row ? { user_id: row.user_id } : null) as T | null;
          }
          if (
            s ===
            'SELECT user_id FROM identities WHERE username = ? AND user_id != ? LIMIT 1'
          ) {
            const row = identities.find(
              (i) => i.username === String(p[0]) && i.user_id !== String(p[1])
            );
            return (row ? { user_id: row.user_id } : null) as T | null;
          }
          if (s.startsWith('SELECT s.id AS session_id, i.* FROM identity_sessions s')) {
            const sess = sessions.find(
              (x) =>
                x.token_hash === String(p[0]) &&
                x.revoked_at === null &&
                x.expires_at > Number(p[1])
            );
            if (!sess) return null;
            const id = identities.find((i) => i.user_id === sess.user_id);
            return (id ? { ...id, session_id: sess.id } : null) as T | null;
          }
          if (
            s === 'SELECT * FROM teamspaces WHERE space_id = ? LIMIT 1' ||
            s === 'SELECT name FROM teamspaces WHERE space_id = ? LIMIT 1' ||
            s === 'SELECT 1 AS hit FROM teamspaces WHERE space_id = ? LIMIT 1'
          ) {
            const row = spaces.find((x) => x.space_id === String(p[0]));
            if (!row) return null;
            return (
              s.startsWith('SELECT 1 AS hit') ? { hit: 1 } : { ...row }
            ) as T | null;
          }
          if (
            s ===
            'SELECT * FROM teamspace_members WHERE space_id = ? AND user_id = ? LIMIT 1'
          ) {
            const row = members.find(
              (x) => x.space_id === String(p[0]) && x.user_id === String(p[1])
            );
            return (row ? { ...row } : null) as T | null;
          }
          if (
            s.startsWith(
              'SELECT * FROM teamspace_invites WHERE code = ? AND space_id = ?'
            )
          ) {
            const row = invites.find(
              (x) =>
                x.code === String(p[0]) &&
                x.space_id === String(p[1]) &&
                x.revoked_at === null
            );
            return (row ? { ...row } : null) as T | null;
          }
          if (
            s ===
            "SELECT user_id FROM teamspace_members WHERE space_id = ? AND status = 'active' LIMIT 1"
          ) {
            const row = members.find(
              (x) => x.space_id === String(p[0]) && x.status === 'active'
            );
            return (row ? { user_id: row.user_id } : null) as T | null;
          }
          if (
            s.startsWith(
              "SELECT user_id FROM teamspace_members WHERE space_id = ? AND user_id != ? AND permission = 'owner'"
            )
          ) {
            const row = members.find(
              (x) =>
                x.space_id === String(p[0]) &&
                x.user_id !== String(p[1]) &&
                x.permission === 'owner' &&
                x.status === 'active'
            );
            return (row ? { user_id: row.user_id } : null) as T | null;
          }
          throw new Error(`Unhandled first SQL: ${s}`);
        },
        async all<T = unknown>(): Promise<{ results: T[] }> {
          if (s.startsWith('SELECT t.*, m.permission AS my_permission')) {
            const uid = String(p[0]);
            const rows = members
              .filter((m) => m.user_id === uid && m.status !== 'archived')
              .map((m) => {
                const sp = spaces.find((x) => x.space_id === m.space_id)!;
                return { ...sp, my_permission: m.permission, my_status: m.status };
              });
            return { results: rows as T[] };
          }
          if (s.startsWith('SELECT m.*, i.username, i.display_name')) {
            const sid = String(p[0]);
            const rows = members
              .filter((m) => m.space_id === sid)
              .map((m) => {
                const id = identities.find((i) => i.user_id === m.user_id)!;
                return {
                  ...m,
                  username: id.username,
                  display_name: id.display_name,
                  color: id.color,
                  avatar_url: id.avatar_url,
                };
              });
            return { results: rows as T[] };
          }
          if (
            s === 'SELECT * FROM identities WHERE LOWER(username) = ?' ||
            s === 'SELECT user_id FROM identities WHERE LOWER(username) = ?'
          ) {
            const handle = String(p[0]).toLowerCase();
            const rows = identities.filter(
              (i) => i.username.toLowerCase() === handle
            );
            return { results: rows as T[] };
          }
          if (s.startsWith('SELECT * FROM teamspace_invites WHERE space_id = ?')) {
            const sid = String(p[0]);
            const nowTs = Number(p[1]);
            const rows = invites.filter(
              (inv) =>
                inv.space_id === sid &&
                inv.revoked_at === null &&
                inv.expires_at > nowTs
            );
            return { results: rows as T[] };
          }
          throw new Error(`Unhandled all SQL: ${s}`);
        },
        async run() {
          if (s.startsWith('INSERT INTO auth_challenges')) {
            challenges.push({
              id: String(p[0]),
              public_key: String(p[1]),
              nonce: String(p[2]),
              expires_at: Number(p[3]),
              consumed_at: null,
              created_at: Number(p[4]),
            });
            return { success: true };
          }
          if (s === 'UPDATE auth_challenges SET consumed_at = ? WHERE id = ?') {
            const c = challenges.find((x) => x.id === String(p[1]));
            if (c) c.consumed_at = Number(p[0]);
            return { success: true };
          }
          if (s.startsWith('INSERT INTO identities')) {
            identities.push({
              user_id: String(p[0]),
              public_key: String(p[1]),
              username: String(p[2]),
              display_name: String(p[3]),
              color: String(p[4]),
              avatar_url: p[5] ? String(p[5]) : null,
              created_at: Number(p[6]),
              updated_at: Number(p[7]),
            });
            return { success: true };
          }
          if (s.startsWith('UPDATE identities SET display_name = ?, color = ?')) {
            const id = identities.find((x) => x.user_id === String(p[4]));
            if (id) {
              id.display_name = String(p[0]);
              id.color = String(p[1]);
              id.avatar_url = p[2] ? String(p[2]) : null;
              id.updated_at = Number(p[3]);
            }
            return { success: true };
          }
          if (s.startsWith('UPDATE identities SET display_name = ?, username = ?')) {
            const id = identities.find((x) => x.user_id === String(p[5]));
            if (id) {
              id.display_name = String(p[0]);
              id.username = String(p[1]);
              id.color = String(p[2]);
              id.avatar_url = p[3] ? String(p[3]) : null;
              id.updated_at = Number(p[4]);
            }
            return { success: true };
          }
          if (s.startsWith('INSERT INTO identity_sessions')) {
            sessions.push({
              id: String(p[0]),
              user_id: String(p[1]),
              token_hash: String(p[2]),
              device_name: p[3] ? String(p[3]) : null,
              expires_at: Number(p[4]),
              revoked_at: null,
              created_at: Number(p[5]),
            });
            return { success: true };
          }
          if (s === 'UPDATE identity_sessions SET revoked_at = ? WHERE id = ?') {
            const sess = sessions.find((x) => x.id === String(p[1]));
            if (sess) sess.revoked_at = Number(p[0]);
            return { success: true };
          }
          if (s.startsWith('INSERT INTO teamspaces')) {
            spaces.push({
              space_id: String(p[0]),
              local_id: String(p[1]),
              name: String(p[2]),
              owner_user_id: String(p[3]),
              join_policy: String(p[4]),
              created_at: Number(p[5]),
              updated_at: Number(p[6]),
            });
            return { success: true };
          }
          if (s.startsWith('INSERT INTO teamspace_members')) {
            const spaceId = String(p[0]);
            const userId = String(p[1]);
            const existingIdx = members.findIndex(
              (m) => m.space_id === spaceId && m.user_id === userId
            );
            const hasExplicitPerm = s.includes("VALUES (?, ?, 'owner'");
            const hasPending = s.includes("'pending'");
            const hasInvited = s.includes("VALUES (?, ?, ?, 'invited'");
            const perm = hasExplicitPerm
              ? 'owner'
              : hasPending
                ? 'viewer'
                : String(p[2]);
            const status = hasPending
              ? 'pending'
              : hasInvited
                ? existingIdx !== -1 && members[existingIdx].status === 'active'
                  ? 'active'
                  : 'invited'
                : 'active';
            const rec: MockMember = {
              space_id: spaceId,
              user_id: userId,
              permission: perm,
              status,
              invited_by_user_id:
                !hasExplicitPerm && !hasPending ? String(p[3]) : null,
              joined_at: Date.now(),
              updated_at: Date.now(),
            };
            if (existingIdx !== -1) members[existingIdx] = rec;
            else members.push(rec);
            return { success: true };
          }
          if (s.startsWith('UPDATE teamspace_members SET permission = ?')) {
            const m = members.find(
              (x) =>
                x.space_id === String(p[p.length - 2]) &&
                x.user_id === String(p[p.length - 1])
            );
            if (m) {
              m.permission = String(p[0]);
              if (s.includes("status = 'active'")) m.status = 'active';
              else m.status = String(p[1]);
            }
            return { success: true };
          }
          if (s.startsWith('INSERT INTO teamspace_invites')) {
            invites.push({
              code: String(p[0]),
              space_id: String(p[1]),
              permission: String(p[2]),
              max_uses: Number(p[3]),
              uses: 0,
              created_by_user_id: String(p[4]),
              expires_at: Number(p[5]),
              revoked_at: null,
              created_at: Number(p[6]),
            });
            return { success: true };
          }
          if (s === 'UPDATE teamspace_invites SET uses = uses + 1 WHERE code = ?') {
            const inv = invites.find((x) => x.code === String(p[0]));
            if (inv) inv.uses += 1;
            return { success: true };
          }
          if (s === 'UPDATE teamspace_invites SET revoked_at = ? WHERE code = ? AND space_id = ?') {
            const inv = invites.find(
              (x) => x.code === String(p[1]) && x.space_id === String(p[2])
            );
            if (inv) inv.revoked_at = Number(p[0]);
            return { success: true };
          }
          if (s === 'UPDATE teamspaces SET name = ?, join_policy = ?, updated_at = ? WHERE space_id = ?') {
            const sp = spaces.find((x) => x.space_id === String(p[3]));
            if (sp) {
              sp.name = String(p[0]);
              sp.join_policy = String(p[1]);
              sp.updated_at = Number(p[2]);
            }
            return { success: true };
          }
          if (
            s ===
            'UPDATE teamspaces SET closed_at = ?, closed_by_user_id = ?, updated_at = ? WHERE space_id = ?'
          ) {
            const sp = spaces.find((x) => x.space_id === String(p[3])) as
              | (MockSpace & { closed_at?: number | null; closed_by_user_id?: string | null })
              | undefined;
            if (sp) {
              sp.closed_at = Number(p[0]);
              sp.closed_by_user_id = String(p[1]);
              sp.updated_at = Number(p[2]);
            }
            return { success: true };
          }
          if (
            s ===
            'UPDATE teamspace_invites SET revoked_at = ? WHERE space_id = ? AND revoked_at IS NULL'
          ) {
            for (const inv of invites) {
              if (inv.space_id === String(p[1]) && inv.revoked_at === null) {
                inv.revoked_at = Number(p[0]);
              }
            }
            return { success: true };
          }
          if (s === 'DELETE FROM teamspace_invites WHERE space_id = ?') {
            for (let i = invites.length - 1; i >= 0; i--) {
              if (invites[i].space_id === String(p[0])) invites.splice(i, 1);
            }
            return { success: true };
          }
          if (s === 'DELETE FROM teamspace_members WHERE space_id = ?') {
            for (let i = members.length - 1; i >= 0; i--) {
              if (members[i].space_id === String(p[0])) members.splice(i, 1);
            }
            return { success: true };
          }
          if (
            s ===
            "DELETE FROM teamspace_members WHERE space_id = ? AND status IN ('invited', 'pending')"
          ) {
            for (let i = members.length - 1; i >= 0; i--) {
              if (
                members[i].space_id === String(p[0]) &&
                (members[i].status === 'invited' || members[i].status === 'pending')
              ) {
                members.splice(i, 1);
              }
            }
            return { success: true };
          }
          if (s === 'DELETE FROM teamspaces WHERE space_id = ?') {
            const idx = spaces.findIndex((x) => x.space_id === String(p[0]));
            if (idx !== -1) spaces.splice(idx, 1);
            return { success: true };
          }
          if (s === 'DELETE FROM teamspace_members WHERE space_id = ? AND user_id = ?') {
            const idx = members.findIndex(
              (x) => x.space_id === String(p[0]) && x.user_id === String(p[1])
            );
            if (idx !== -1) members.splice(idx, 1);
            return { success: true };
          }
          throw new Error(`Unhandled run SQL: ${s}`);
        },
      };
      return stmt;
    },
  };

  const env: ServerlessEnv = {
    DB: db as unknown as ServerlessEnv['DB'],
    TEAMSPACE_ROOM: { getByName: getRoom },
    PUBLIC_HOST: 'kalemlique-auth-api.uluckaymak.workers.dev',
  };
  return { env, rooms };
}

function makeReq(
  path: string,
  options: { method?: string; body?: unknown; token?: string } = {}
): Request {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  return new Request(
    `https://kalemlique-auth-api.uluckaymak.workers.dev${path}`,
    {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    }
  );
}

async function signInWithSeed(
  env: ServerlessEnv,
  seed: Buffer,
  profile: { displayName: string; username: string; color?: string; avatar?: string }
) {
  const derived = deriveEd25519FromSeed(seed);
  const chalRes = await handleServerlessRequest(
    makeReq('/v1/auth/challenge', {
      method: 'POST',
      body: { publicKey: derived.publicKey },
    }),
    env
  );
  const chal = (await chalRes.json()) as { challengeId: string; nonce: string };
  const sig = signEd25519Message(
    seed,
    buildEd25519AuthMessage(chal.challengeId, chal.nonce)
  );
  const verRes = await handleServerlessRequest(
    makeReq('/v1/auth/verify', {
      method: 'POST',
      body: {
        challengeId: chal.challengeId,
        publicKey: derived.publicKey,
        signature: sig,
        ...profile,
      },
    }),
    env
  );
  expect(verRes.status).toBe(200);
  return (await verRes.json()) as {
    token: string;
    identity: {
      userId: string;
      qualifiedId: string;
      username: string;
      displayName: string;
      avatar?: string;
    };
  };
}

describe('Ed25519 Recovery Key & Matrix-Style Teamspace ID Parsing', () => {
  it('encodes and decodes Ed25519 recovery keys deterministically', () => {
    const seed = generateEd25519Seed();
    const key = encodeRecoveryKey(seed);
    expect(key).toMatch(/^klm_key_/);
    const decoded = decodeRecoveryKey(key);
    expect(decoded).not.toBeNull();
    expect(deriveEd25519FromSeed(decoded!).userId).toBe(
      deriveEd25519FromSeed(seed).userId
    );
    expect(decodeRecoveryKey('invalid_key')).toBeNull();
  });

  it('parses Matrix-style !spc_<id>:<host> IDs and join links', () => {
    const direct = parseTeamspaceAddress(
      '!spc_9f3a8c21b40e:kalemlique-auth-api.uluckaymak.workers.dev'
    );
    expect(direct).toMatchObject({
      spaceId: '!spc_9f3a8c21b40e:kalemlique-auth-api.uluckaymak.workers.dev',
      localId: 'spc_9f3a8c21b40e',
      host: 'kalemlique-auth-api.uluckaymak.workers.dev',
      apiUrl: 'https://kalemlique-auth-api.uluckaymak.workers.dev',
      wsUrl: 'wss://kalemlique-auth-api.uluckaymak.workers.dev',
    });

    const link = formatTeamspaceJoinLink(direct!.spaceId, 'inv_abc12345');
    const parsedLink = parseTeamspaceAddress(link);
    expect(parsedLink?.spaceId).toBe(direct!.spaceId);
    expect(parsedLink?.inviteCode).toBe('inv_abc12345');

    const webLink = formatTeamspaceWebJoinLink(direct!.spaceId, 'inv_abc12345');
    expect(webLink).toBe(
      `https://kalemlique-auth-api.uluckaymak.workers.dev/join/${encodeURIComponent(direct!.spaceId)}?code=inv_abc12345`
    );
    const parsedWebLink = parseTeamspaceAddress(webLink);
    expect(parsedWebLink?.spaceId).toBe(direct!.spaceId);
    expect(parsedWebLink?.inviteCode).toBe('inv_abc12345');

    expect(
      extractDeepLinksFromArgv(['/Applications/Kalemlique.app/Contents/MacOS/Kalemlique', link], true)
    ).toEqual([link]);
    expect(
      extractDeepLinksFromArgv(['electron', '.', '--flag', link], false)
    ).toEqual([link]);

    const local = parseTeamspaceAddress('!spc_1234567890ab:127.0.0.1:8787');
    expect(local?.apiUrl).toBe('http://127.0.0.1:8787');
    expect(local?.wsUrl).toBe('ws://127.0.0.1:8787');

    // Human-readable adjective-noun IDs & short form support
    const readableSpc = generateHumanReadableId('spc', 3);
    expect(readableSpc).toMatch(/^spc_[a-z]+-[a-z]+-\d{3}$/);
    const readableInv = generateHumanReadableId('inv', 4);
    expect(readableInv).toMatch(/^inv_[a-z]+-[a-z]+-\d{4}$/);

    const shortParsed = parseTeamspaceAddress('amber-fox-482 warm-clay-3912');
    expect(shortParsed).toMatchObject({
      spaceId: '!spc_amber-fox-482:kalemlique-auth-api.uluckaymak.workers.dev',
      localId: 'spc_amber-fox-482',
      inviteCode: 'inv_warm-clay-3912',
    });
    expect(formatShortTeamspaceId(shortParsed!.spaceId)).toBe('amber-fox-482');
    expect(formatShortTeamspaceId('!spc_amber-fox-482:127.0.0.1:8787')).toBe(
      '!spc_amber-fox-482:127.0.0.1:8787'
    );
  });

  it('validates Auth / Homeserver URLs safely', () => {
    expect(normalizeAuthApiUrl('')).toEqual({ ok: true, url: DEFAULT_AUTH_API_URL });
    expect(normalizeAuthApiUrl('http://127.0.0.1:8787/').ok).toBe(true);
    expect(normalizeAuthApiUrl('http://remote.example.com').ok).toBe(false);
  });
});

describe('Serverless Ed25519 + Matrix-Style Teamspace Sync API', () => {
  it('runs zero-email Ed25519 sign-in, avatar sync, space creation, invite code join, file sync, and viewer read-only enforcement', async () => {
    const { env } = createMockTeamspaceEnv();
    const ownerSeed = generateEd25519Seed();
    const viewerSeed = generateEd25519Seed();
    const sampleAvatar = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';

    // 1. Owner signs in via Ed25519 with profile photo (zero email!)
    const ownerAuth = await signInWithSeed(env, ownerSeed, {
      displayName: 'Uluç Kaymak',
      username: 'uluckaymak',
      color: '#2563eb',
      avatar: sampleAvatar,
    });
    expect(ownerAuth.identity.userId).toBe(deriveEd25519FromSeed(ownerSeed).userId);
    expect(ownerAuth.identity.avatar).toBe(sampleAvatar);

    // 2. Owner creates a serverless Matrix-style Teamspace (!spc_...:host)
    const createRes = await handleServerlessRequest(
      makeReq('/v1/spaces', {
        method: 'POST',
        token: ownerAuth.token,
        body: { name: 'Product HQ', joinPolicy: 'request_approval' },
      }),
      env
    );
    expect(createRes.status).toBe(200);
    const { space } = (await createRes.json()) as {
      space: { spaceId: string; name: string };
    };
    expect(space.spaceId).toMatch(
      /^!spc_[a-z]+-[a-z]+-\d{3,4}:kalemlique-auth-api\.uluckaymak\.workers\.dev$/
    );

    // 3. Owner pushes a Markdown note to the Durable Object TeamspaceRoom
    const pushRes = await handleServerlessRequest(
      makeReq(`/v1/spaces/${encodeURIComponent(space.spaceId)}/push`, {
        method: 'POST',
        token: ownerAuth.token,
        body: {
          operations: [
            { path: 'Roadmap.md', content: '# Product Roadmap\n\n- Launch v1' },
          ],
        },
      }),
      env
    );
    expect(pushRes.status).toBe(200);
    const pushData = (await pushRes.json()) as { rev: number };
    expect(pushData.rev).toBe(1);

    // 4. Owner creates a zero-email single-use Viewer invite code
    const invRes = await handleServerlessRequest(
      makeReq(`/v1/spaces/${encodeURIComponent(space.spaceId)}/invites`, {
        method: 'POST',
        token: ownerAuth.token,
        body: { permission: 'viewer', maxUses: 1 },
      }),
      env
    );
    expect(invRes.status).toBe(200);
    const { invite } = (await invRes.json()) as {
      invite: { code: string; joinLink: string; appJoinLink: string };
    };
    expect(invite.code).toMatch(/^inv_[a-z]+-[a-z]+-\d{4}$/);
    expect(invite.joinLink).toMatch(
      /^https:\/\/kalemlique-auth-api\.uluckaymak\.workers\.dev\/join\//
    );
    expect(invite.appJoinLink).toMatch(/^kalemlique:\/\/join\//);

    // 4b. Browser-friendly HTTPS /join landing page renders cleanly without invalid-address error
    const landingRes = await handleServerlessRequest(
      new Request(invite.joinLink, { method: 'GET' }),
      env
    );
    expect(landingRes.status).toBe(200);
    expect(landingRes.headers.get('Content-Type')).toContain('text/html');
    const landingHtml = await landingRes.text();
    expect(landingHtml).toContain('Product HQ');
    expect(landingHtml).toContain(invite.appJoinLink);
    expect(landingHtml).toContain(invite.code);

    // 5. Viewer joins by Teamspace ID + invite code
    const viewerAuth = await signInWithSeed(env, viewerSeed, {
      displayName: 'Selin Arslan',
      username: 'selinarslan',
      color: 'sage',
    });
    const joinRes = await handleServerlessRequest(
      makeReq('/v1/spaces/join', {
        method: 'POST',
        token: viewerAuth.token,
        body: { spaceId: space.spaceId, inviteCode: invite.code },
      }),
      env
    );
    expect(joinRes.status).toBe(200);
    expect(await joinRes.json()).toMatchObject({
      ok: true,
      status: 'active',
      permission: 'viewer',
    });

    // 6. Viewer pulls snapshot & sees Owner's note + Owner's profile photo in members roster
    const snapRes = await handleServerlessRequest(
      makeReq(`/v1/spaces/${encodeURIComponent(space.spaceId)}/snapshot`, {
        token: viewerAuth.token,
      }),
      env
    );
    const snap = (await snapRes.json()) as {
      rev: number;
      files: Array<{ path: string; content: string }>;
    };
    expect(snap.rev).toBe(1);
    expect(snap.files[0].path).toBe('Roadmap.md');

    const detailsRes = await handleServerlessRequest(
      makeReq(`/v1/spaces/${encodeURIComponent(space.spaceId)}`, {
        token: viewerAuth.token,
      }),
      env
    );
    const details = (await detailsRes.json()) as {
      members: Array<{ userId: string; avatar?: string }>;
    };
    const ownerMember = details.members.find(
      (m) => m.userId === ownerAuth.identity.userId
    );
    expect(ownerMember?.avatar).toBe(sampleAvatar);

    // 7. Viewer attempting to push edits is blocked with 403 READ_ONLY
    const viewerPush = await handleServerlessRequest(
      makeReq(`/v1/spaces/${encodeURIComponent(space.spaceId)}/push`, {
        method: 'POST',
        token: viewerAuth.token,
        body: { operations: [{ path: 'Roadmap.md', content: 'hacked' }] },
      }),
      env
    );
    expect(viewerPush.status).toBe(403);

    // 8. Binary asset sync (_assets/) + Viewer 403 protection
    const samplePngB64 = Buffer.from('fake-png-bytes').toString('base64');
    const assetPut = await handleServerlessRequest(
      makeReq(`/v1/spaces/${encodeURIComponent(space.spaceId)}/assets`, {
        method: 'PUT',
        token: ownerAuth.token,
        body: { path: '_assets/diagram.png', mime: 'image/png', dataBase64: samplePngB64 },
      }),
      env
    );
    expect(assetPut.status).toBe(200);
    const assetList = await handleServerlessRequest(
      makeReq(`/v1/spaces/${encodeURIComponent(space.spaceId)}/assets`, {
        token: viewerAuth.token,
      }),
      env
    );
    expect(assetList.status).toBe(200);
    const listData = (await assetList.json()) as { assets: Array<{ path: string }> };
    expect(listData.assets.map((a) => a.path)).toContain('_assets/diagram.png');

    const assetGet = await handleServerlessRequest(
      makeReq(
        `/v1/spaces/${encodeURIComponent(space.spaceId)}/assets/${encodeURIComponent('_assets/diagram.png')}`,
        { token: viewerAuth.token }
      ),
      env
    );
    expect(assetGet.status).toBe(200);
    expect(((await assetGet.json()) as { asset: { dataBase64: string } }).asset.dataBase64).toBe(
      samplePngB64
    );

    const viewerAssetPut = await handleServerlessRequest(
      makeReq(`/v1/spaces/${encodeURIComponent(space.spaceId)}/assets`, {
        method: 'PUT',
        token: viewerAuth.token,
        body: { path: '_assets/evil.png', mime: 'image/png', dataBase64: samplePngB64 },
      }),
      env
    );
    expect(viewerAssetPut.status).toBe(403);

    // 9. Invite listing & revocation + Teamspace settings update
    const secondInvRes = await handleServerlessRequest(
      makeReq(`/v1/spaces/${encodeURIComponent(space.spaceId)}/invites`, {
        method: 'POST',
        token: ownerAuth.token,
        body: { permission: 'editor', maxUses: 5 },
      }),
      env
    );
    const { invite: secondInv } = (await secondInvRes.json()) as {
      invite: { code: string };
    };
    const listInvRes = await handleServerlessRequest(
      makeReq(`/v1/spaces/${encodeURIComponent(space.spaceId)}/invites`, {
        token: ownerAuth.token,
      }),
      env
    );
    expect(listInvRes.status).toBe(200);
    const invListData = (await listInvRes.json()) as { invites: Array<{ code: string }> };
    expect(invListData.invites.some((x) => x.code === secondInv.code)).toBe(true);

    const revokeRes = await handleServerlessRequest(
      makeReq(
        `/v1/spaces/${encodeURIComponent(space.spaceId)}/invites/${encodeURIComponent(secondInv.code)}`,
        { method: 'DELETE', token: ownerAuth.token }
      ),
      env
    );
    expect(revokeRes.status).toBe(200);

    const patchSpaceRes = await handleServerlessRequest(
      makeReq(`/v1/spaces/${encodeURIComponent(space.spaceId)}`, {
        method: 'PATCH',
        token: ownerAuth.token,
        body: { name: 'Product HQ v2', joinPolicy: 'invite_only' },
      }),
      env
    );
    expect(patchSpaceRes.status).toBe(200);
    expect(await patchSpaceRes.json()).toMatchObject({
      ok: true,
      space: { name: 'Product HQ v2', joinPolicy: 'invite_only' },
    });

    // 10. Last owner cannot leave; removing viewer revokes server access immediately
    const ownerSelfLeave = await handleServerlessRequest(
      makeReq(
        `/v1/spaces/${encodeURIComponent(space.spaceId)}/members/${encodeURIComponent(ownerAuth.identity.userId)}`,
        { method: 'DELETE', token: ownerAuth.token }
      ),
      env
    );
    expect(ownerSelfLeave.status).toBe(400);

    const removeViewer = await handleServerlessRequest(
      makeReq(
        `/v1/spaces/${encodeURIComponent(space.spaceId)}/members/${encodeURIComponent(viewerAuth.identity.userId)}`,
        { method: 'DELETE', token: ownerAuth.token }
      ),
      env
    );
    expect(removeViewer.status).toBe(200);

    const removedSnap = await handleServerlessRequest(
      makeReq(`/v1/spaces/${encodeURIComponent(space.spaceId)}/snapshot`, {
        token: viewerAuth.token,
      }),
      env
    );
    expect(removedSnap.status).toBe(403);

    // 11. Pending join request -> Owner approves -> GET /v1/spaces surfaces it as active for Saved Vaults
    await handleServerlessRequest(
      makeReq(`/v1/spaces/${encodeURIComponent(space.spaceId)}`, {
        method: 'PATCH',
        token: ownerAuth.token,
        body: { joinPolicy: 'request_approval' },
      }),
      env
    );
    const pendingUserAuth = await signInWithSeed(env, generateEd25519Seed(), {
      displayName: 'Deniz Kaya',
      username: 'denizkaya',
      color: 'blue',
    });
    const reqJoin = await handleServerlessRequest(
      makeReq('/v1/spaces/join', {
        method: 'POST',
        token: pendingUserAuth.token,
        body: { spaceId: space.spaceId },
      }),
      env
    );
    expect(reqJoin.status).toBe(200);
    expect(await reqJoin.json()).toMatchObject({ ok: true, status: 'pending' });

    const beforeApprove = (await (
      await handleServerlessRequest(
        makeReq('/v1/spaces', { token: pendingUserAuth.token }),
        env
      )
    ).json()) as { spaces: Array<{ spaceId: string; myStatus: string }> };
    expect(beforeApprove.spaces[0]).toMatchObject({
      spaceId: space.spaceId,
      myStatus: 'pending',
    });

    const approveRes = await handleServerlessRequest(
      makeReq(
        `/v1/spaces/${encodeURIComponent(space.spaceId)}/members/${encodeURIComponent(pendingUserAuth.identity.userId)}`,
        {
          method: 'PATCH',
          token: ownerAuth.token,
          body: { status: 'active', permission: 'editor' },
        }
      ),
      env
    );
    expect(approveRes.status).toBe(200);

    const afterApprove = (await (
      await handleServerlessRequest(
        makeReq('/v1/spaces', { token: pendingUserAuth.token }),
        env
      )
    ).json()) as {
      spaces: Array<{ spaceId: string; myStatus: string; myPermission: string }>;
    };
    expect(afterApprove.spaces[0]).toMatchObject({
      spaceId: space.spaceId,
      myStatus: 'active',
      myPermission: 'editor',
    });
  });

  it('preserves local edits via conflict copies, syncs ink/asset paths, and drops deleted remote members', async () => {
    expect(isSyncableVaultPath('.kalem/ink/a1b2c3d4.json')).toBe(true);
    expect(isSyncableAssetPath('_assets/cover.png')).toBe(true);
    expect(isSyncableAssetPath('../secret.png')).toBe(false);

    const tmpVault = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-sync-conflict-'));
    try {
      const notePath = path.join(tmpVault, 'Spec.md');
      const baseContent = '# Spec\n\nOriginal';
      const localEdited = '# Spec\n\nLocal offline edit';
      const remoteEdited = '# Spec\n\nRemote teammate edit';
      await fs.writeFile(notePath, localEdited, 'utf8');

      const applied = await applyRemoteSyncFiles(
        tmpVault,
        [
          {
            path: 'Spec.md',
            content: remoteEdited,
            hash: sha256Utf8(remoteEdited),
            rev: 2,
            updatedBy: 'usr_other',
            updatedAt: Date.now(),
            deleted: false,
          },
        ],
        { 'Spec.md': sha256Utf8(baseContent) }
      );
      expect(applied.changed).toBe(1);
      expect(applied.conflicts.length).toBe(1);
      expect(await fs.readFile(notePath, 'utf8')).toBe(remoteEdited);
      expect(
        await fs.readFile(path.join(tmpVault, applied.conflicts[0]), 'utf8')
      ).toBe(localEdited);

      // Deleted remote member with userId must NOT be resurrected locally
      await fs.mkdir(path.join(tmpVault, '.kalem'), { recursive: true });
      await fs.writeFile(
        path.join(tmpVault, '.kalem', 'members.json'),
        JSON.stringify({
          version: 1,
          members: [
            {
              id: 'mem_1',
              userId: 'usr_owner',
              handle: 'owner',
              name: 'Owner',
              permission: 'owner',
              color: 'terracotta',
              status: 'active',
              joinedAt: 1,
            },
            {
              id: 'mem_2',
              userId: 'usr_removed',
              handle: 'removed',
              name: 'Removed',
              permission: 'viewer',
              color: 'sage',
              status: 'active',
              joinedAt: 2,
            },
          ],
          updatedAt: 1,
        }),
        'utf8'
      );
      await mergeRemoteMembersIntoLocalVault(tmpVault, [
        {
          userId: 'usr_owner',
          handle: 'owner',
          name: 'Owner',
          permission: 'owner',
          color: 'terracotta',
          status: 'active',
          joinedAt: 1,
        },
      ]);
      const merged = JSON.parse(
        await fs.readFile(path.join(tmpVault, '.kalem', 'members.json'), 'utf8')
      ) as { members: Array<{ userId?: string }> };
      expect(merged.members.map((m) => m.userId)).toEqual(['usr_owner']);
    } finally {
      await fs.rm(tmpVault, { recursive: true, force: true });
    }
  });

  it('generates 12-word BIP-39 seed phrases, validates checksums, derives deterministic Discord tags, and supports 24-word/legacy restore', () => {
    const gen = generateSeedPhrase12();
    const words = gen.phrase.split(' ');
    expect(words).toHaveLength(12);
    expect(isValidSeedPhrase(gen.phrase)).toBe(true);
    expect(gen.seed.length).toBe(32);

    // Deterministic re-derivation from same 12 words (case/whitespace insensitive)
    const derived1 = deriveEd25519FromSeed(gen.seed);
    const redecoded = decodeRecoveryInput(`  ${gen.phrase.toUpperCase().replace(/ /g, '   ')}  `);
    expect(redecoded).not.toBeNull();
    expect(redecoded?.wordCount).toBe(12);
    const derived2 = deriveEd25519FromSeed(redecoded!.seed);
    expect(derived2.userId).toBe(derived1.userId);
    expect(derived2.publicKey).toBe(derived1.publicKey);

    // Deterministic Discord discriminator & tag formatting/parsing
    const disc = deriveUserDiscriminator(derived1.userId);
    expect(disc).toMatch(/^\d{4}$/);
    const tag = formatDiscordUserTag('Uluc', derived1.userId);
    expect(tag).toBe(`uluc#${disc}`);
    expect(parseDiscordUserTag(tag)).toEqual({ username: 'uluc', discriminator: disc });
    expect(parseDiscordUserTag(`@${tag}`)).toEqual({ username: 'uluc', discriminator: disc });

    // Invalid checksum / wrong word count must be rejected
    expect(isValidSeedPhrase('abandon abandon abandon abandon')).toBe(false);
    expect(
      decodeRecoveryInput(
        'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon'
      )
    ).toBeNull();
    expect(deriveEd25519SeedFromPhrase('not a valid bip39 phrase at all')).toBeNull();

    // Lossless 24-word BIP-39 & legacy klm_key_... round-trip
    const legacySeed = generateEd25519Seed();
    const phrase24 = encodeSeedAsPhrase24(legacySeed);
    expect(phrase24.split(' ')).toHaveLength(24);
    expect(isValidSeedPhrase(phrase24)).toBe(true);
    const restored24 = decodeRecoveryInput(phrase24);
    expect(restored24?.wordCount).toBe(24);
    expect(restored24?.seed.equals(legacySeed)).toBe(true);

    const legacyKey = encodeRecoveryKey(legacySeed);
    const restoredLegacy = decodeRecoveryInput(legacyKey);
    expect(restoredLegacy?.seed.equals(legacySeed)).toBe(true);
  });

  it('adds teammates by Discord tag (username#4829) and rejects mismatched discriminator on homeserver', async () => {
    const { env } = createMockTeamspaceEnv();

    const ownerGen = generateSeedPhrase12();
    const ownerAuth = await signInWithSeed(env, ownerGen.seed, {
      displayName: 'Owner',
      username: 'owner',
    });
    const mateGen = generateSeedPhrase12();
    const mateAuth = await signInWithSeed(env, mateGen.seed, {
      displayName: 'Deniz',
      username: 'deniz',
    });
    const mateTag = formatDiscordUserTag('deniz', mateAuth.identity.userId);
    const wrongDisc =
      deriveUserDiscriminator(mateAuth.identity.userId) === '0001' ? '0002' : '0001';

    const createRes = await handleServerlessRequest(
      new Request('https://team.kalemlique.test/v1/spaces', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ownerAuth.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Tag Test Space' }),
      }),
      env
    );
    const created = (await createRes.json()) as { space: { spaceId: string } };

    // Wrong discriminator -> 404
    const wrongRes = await handleServerlessRequest(
      new Request(
        `https://team.kalemlique.test/v1/spaces/${encodeURIComponent(created.space.spaceId)}/members`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ownerAuth.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ userId: `deniz#${wrongDisc}`, permission: 'editor' }),
        }
      ),
      env
    );
    expect(wrongRes.status).toBe(404);

    // Exact Discord tag -> 200
    const okRes = await handleServerlessRequest(
      new Request(
        `https://team.kalemlique.test/v1/spaces/${encodeURIComponent(created.space.spaceId)}/members`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ownerAuth.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ userId: mateTag, permission: 'editor' }),
        }
      ),
      env
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as {
      ok: boolean;
      member: { userId: string; status: string };
    };
    expect(okJson.ok).toBe(true);
    expect(okJson.member.userId).toBe(mateAuth.identity.userId);
    expect(okJson.member.status).toBe('invited');

    // Invited user sees the space in GET /v1/spaces with myStatus === 'invited'
    const mateSpacesRes = await handleServerlessRequest(
      new Request('https://team.kalemlique.test/v1/spaces', {
        headers: { Authorization: `Bearer ${mateAuth.token}` },
      }),
      env
    );
    expect(mateSpacesRes.status).toBe(200);
    const mateSpaces = (await mateSpacesRes.json()) as {
      spaces: Array<{ spaceId: string; myStatus: string }>;
    };
    expect(
      mateSpaces.spaces.find((s) => s.spaceId === created.space.spaceId)?.myStatus
    ).toBe('invited');

    // Invited user can decline their invite
    const declineRes = await handleServerlessRequest(
      new Request(
        `https://team.kalemlique.test/v1/spaces/${encodeURIComponent(created.space.spaceId)}/members/${encodeURIComponent(mateAuth.identity.userId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${mateAuth.token}` },
        }
      ),
      env
    );
    expect(declineRes.status).toBe(200);
  });

  it('marks Teamspace as closed when Owner deletes it while members remain, and deletes permanently when last member leaves', async () => {
    const { env } = createMockTeamspaceEnv();
    const ownerGen = generateSeedPhrase12();
    const ownerAuth = await signInWithSeed(env, ownerGen.seed, {
      displayName: 'Owner Close',
      username: 'owner_close',
    });
    const mateGen = generateSeedPhrase12();
    const mateAuth = await signInWithSeed(env, mateGen.seed, {
      displayName: 'Mate Close',
      username: 'mate_close',
    });

    const created = await (
      await handleServerlessRequest(
        new Request('https://team.kalemlique.test/v1/spaces', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ownerAuth.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ name: 'Closing Space', joinPolicy: 'open' }),
        }),
        env
      )
    ).json();

    // Owner creates an invite code and Mate joins as active member
    const inviteRes = await (
      await handleServerlessRequest(
        new Request(
          `https://team.kalemlique.test/v1/spaces/${encodeURIComponent(created.space.spaceId)}/invites`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${ownerAuth.token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ permission: 'editor', maxUses: 1 }),
          }
        ),
        env
      )
    ).json();

    const joinRes = await handleServerlessRequest(
      new Request('https://team.kalemlique.test/v1/spaces/join', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mateAuth.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          spaceId: created.space.spaceId,
          inviteCode: inviteRes.invite.code,
        }),
      }),
      env
    );
    expect(joinRes.status).toBe(200);

    // Owner deletes while Mate is still active -> enters closed state (not deleted yet)
    const ownerDeleteRes = await handleServerlessRequest(
      new Request(
        `https://team.kalemlique.test/v1/spaces/${encodeURIComponent(created.space.spaceId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${ownerAuth.token}` },
        }
      ),
      env
    );
    expect(ownerDeleteRes.status).toBe(200);
    const ownerDeleteJson = (await ownerDeleteRes.json()) as {
      ok: boolean;
      deleted: boolean;
      closed: boolean;
    };
    expect(ownerDeleteJson.closed).toBe(true);
    expect(ownerDeleteJson.deleted).toBe(false);

    // Closed space blocks new pushes
    const pushRes = await handleServerlessRequest(
      new Request(
        `https://team.kalemlique.test/v1/spaces/${encodeURIComponent(created.space.spaceId)}/push`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${mateAuth.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ operations: [] }),
        }
      ),
      env
    );
    expect(pushRes.status).toBe(410);

    // Last member (Mate) leaves -> space is permanently deleted
    const mateLeaveRes = await handleServerlessRequest(
      new Request(
        `https://team.kalemlique.test/v1/spaces/${encodeURIComponent(created.space.spaceId)}/members/${encodeURIComponent(mateAuth.identity.userId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${mateAuth.token}` },
        }
      ),
      env
    );
    expect(mateLeaveRes.status).toBe(200);
    const mateLeaveJson = (await mateLeaveRes.json()) as {
      ok: boolean;
      spaceDeleted?: boolean;
    };
    expect(mateLeaveJson.spaceDeleted).toBe(true);

    // Subsequent fetch returns 404 SPACE_NOT_FOUND
    const afterRes = await handleServerlessRequest(
      new Request(
        `https://team.kalemlique.test/v1/spaces/${encodeURIComponent(created.space.spaceId)}`,
        {
          headers: { Authorization: `Bearer ${mateAuth.token}` },
        }
      ),
      env
    );
    expect(afterRes.status).toBe(404);
  });

  it('strictly excludes Private/ folder from Teamspace sync collection and remote apply', async () => {
    expect(isPrivateVaultPath('Private')).toBe(true);
    expect(isPrivateVaultPath('Private/Secret.md')).toBe(true);
    expect(isPrivateVaultPath('private/nested/Draft.md')).toBe(true);
    expect(isPrivateVaultPath('Shared/PrivateNote.md')).toBe(false);

    expect(isSyncableVaultPath('Private/Secret.md')).toBe(false);
    expect(isSyncableVaultPath('private/Board.canvas')).toBe(false);
    expect(isSyncableVaultPath('Shared/Public.md')).toBe(true);

    const tmpVault = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-private-sync-'));
    try {
      await fs.mkdir(path.join(tmpVault, 'Private'), { recursive: true });
      await fs.writeFile(path.join(tmpVault, 'Private', 'Diary.md'), '# Only Mine', 'utf8');
      await fs.writeFile(path.join(tmpVault, 'Shared.md'), '# Team Note', 'utf8');

      const collected = await collectVaultSyncFiles(tmpVault);
      expect(collected.map((f) => f.path)).toEqual(['Shared.md']);

      // Remote sync attempting to overwrite or delete Private/Diary.md must be ignored
      const applied = await applyRemoteSyncFiles(tmpVault, [
        {
          path: 'Private/Diary.md',
          content: '# Hacked',
          hash: sha256Utf8('# Hacked'),
          rev: 5,
          updatedBy: 'usr_other',
          updatedAt: Date.now(),
          deleted: false,
        },
        {
          path: 'Private/Diary.md',
          content: '',
          hash: '',
          rev: 6,
          updatedBy: 'usr_other',
          updatedAt: Date.now(),
          deleted: true,
        },
      ]);
      expect(applied.changed).toBe(0);
      expect(await fs.readFile(path.join(tmpVault, 'Private', 'Diary.md'), 'utf8')).toBe(
        '# Only Mine'
      );
    } finally {
      await fs.rm(tmpVault, { recursive: true, force: true });
    }
  });
});

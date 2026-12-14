import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUTH_API_URL,
  normalizeAuthApiUrl,
} from '../electron/authService';
import {
  decodeRecoveryKey,
  deriveEd25519FromSeed,
  encodeRecoveryKey,
  generateEd25519Seed,
  signEd25519Message,
} from '../electron/teamspaceService';
import {
  buildEd25519AuthMessage,
  formatTeamspaceJoinLink,
  formatTeamspaceWebJoinLink,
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
    { rev: number; files: Map<string, SyncedFileRecord> }
  >();

  const getRoom = (spaceId: string): TeamspaceRoomStub => {
    if (!rooms.has(spaceId)) {
      rooms.set(spaceId, { rev: 0, files: new Map() });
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
            s === 'SELECT name FROM teamspaces WHERE space_id = ? LIMIT 1'
          ) {
            const row = spaces.find((x) => x.space_id === String(p[0]));
            return (row ? { ...row } : null) as T | null;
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
            const perm = hasExplicitPerm
              ? 'owner'
              : hasPending
                ? 'viewer'
                : String(p[2]);
            const status = hasPending ? 'pending' : 'active';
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
      /^!spc_[a-f0-9]+:kalemlique-auth-api\.uluckaymak\.workers\.dev$/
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
    expect(invite.code).toMatch(/^inv_/);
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
  });
});

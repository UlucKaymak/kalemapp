import { DurableObject } from 'cloudflare:workers';
import * as Y from 'yjs';
import { sha256Hex } from './crypto';

export interface SyncedFileRecord {
  path: string;
  content: string;
  hash: string;
  rev: number;
  updatedBy: string;
  updatedAt: number;
  deleted: boolean;
  source?: 'yjs' | 'ws' | 'http';
}

export interface SyncPushOperation {
  path: string;
  content?: string;
  deleted?: boolean;
  /** 'yjs' when pushed as a canonical Markdown snapshot from an active Yjs editing session */
  source?: 'yjs' | 'ws' | 'http';
}

export interface SyncSnapshotResponse {
  rev: number;
  files: SyncedFileRecord[];
}

export interface SyncPushResponse {
  rev: number;
  applied: Array<{ path: string; rev: number; hash: string; deleted: boolean }>;
}

export interface SyncAssetManifest {
  path: string;
  mime: string;
  hash: string;
  size: number;
  rev: number;
  updatedBy: string;
  updatedAt: number;
  deleted: boolean;
}

export interface SyncAssetRecord extends SyncAssetManifest {
  dataBase64: string;
}

export interface SyncAssetPutOperation {
  path: string;
  mime?: string;
  dataBase64?: string;
  deleted?: boolean;
}

interface StoredAssetManifestRow {
  path: string;
  mime: string;
  hash: string;
  size: number;
  rev: number;
  updated_by: string;
  updated_at: number;
  deleted: number;
  [key: string]: SqlStorageValue;
}

interface StoredAssetRow extends StoredAssetManifestRow {
  data_base64: string;
}

interface StoredFileRow {
  path: string;
  content: string;
  hash: string;
  rev: number;
  updated_by: string;
  updated_at: number;
  deleted: number;
  [key: string]: SqlStorageValue;
}

interface StoredYjsRow {
  path: string;
  base_hash: string;
  state_b64: string;
  updated_at: number;
  [key: string]: SqlStorageValue;
}

interface PeerAttachment {
  userId: string;
  displayName: string;
  color: string;
  permission?: string;
  activeNoteId?: string;
  yjsPath?: string;
}

const MAX_ASSET_BASE64_LEN = 2_800_000; // ~2 MB raw binary limit
const MAX_INLINE_BROADCAST_BYTES = 262_144; // 256 KB inline WS broadcast cap
const MAX_YJS_UPDATE_B64_LEN = 360_000; // ~270 KB single delta cap
const MAX_YJS_DOC_B64_LEN = 1_400_000; // ~1 MB merged Yjs doc state cap

function canEditPermission(permission?: string): boolean {
  // Default true for legacy connections without explicit permission query param
  if (!permission) return true;
  return permission === 'owner' || permission === 'admin' || permission === 'editor';
}

function stripMarkdownFrontmatter(raw: string): string {
  const m = raw.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  return (m ? raw.slice(m[0].length) : raw).trim();
}

function isYjsStateEffectivelyEmpty(stateB64: string): boolean {
  try {
    const bytes = base64ToUint8Array(stateB64);
    if (bytes.length <= 2) return true;
    const temp = new Y.Doc();
    try {
      Y.applyUpdate(temp, bytes);
      const frag = temp.getXmlFragment('default');
      if (frag.length === 0) return true;
      const serialized = frag
        .toString()
        .replace(/<paragraph><\/paragraph>/g, '')
        .trim();
      return serialized.length === 0;
    } finally {
      temp.destroy();
    }
  } catch {
    return true;
  }
}

function normalizeSyncPath(p: unknown): string {
  return String(p || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .normalize('NFC');
}

function isPrivatePath(p: string): boolean {
  const lower = normalizeSyncPath(p).toLowerCase();
  return lower === 'private' || lower.startsWith('private/');
}

function isSafeSyncPath(p: string): boolean {
  const clean = normalizeSyncPath(p);
  if (!clean || clean.length > 260 || clean.includes('..')) return false;
  if (isPrivatePath(clean)) return false;
  if (clean === '.kalem/members.json' || clean === '.kalem/members.base') {
    return true;
  }
  if (/^\.kalem\/ink\/[^/]+\.json$/i.test(clean)) {
    return true;
  }
  if (clean.startsWith('.') || clean.includes('/.')) return false;
  return /\.(md|markdown|base|canvas|json)$/i.test(clean);
}

function isSafeAssetPath(p: string): boolean {
  const clean = p.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.length > 260 || clean.includes('..')) return false;
  if (!clean.startsWith('_assets/')) return false;
  if (clean.includes('/.')) return false;
  return /^_assets\/[a-z0-9._/@ -]+$/i.test(clean);
}

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    bin += String.fromCharCode(...slice);
  }
  return btoa(bin);
}

/**
 * One SQLite-backed Durable Object per Teamspace (`!spc_<id>:<host>`).
 * Designed for Cloudflare Workers Free Plan ($0):
 * - Uses WebSocket Hibernation + `setWebSocketAutoResponse('ping', 'pong')` (0 wakeups / 0 GB-s idle cost).
 * - Pushes & broadcasts changed files inline over WebSocket (0 receiver HTTP requests; outgoing WS is free).
 * - Hosts live Yjs CRDT collaborative note sessions & zero-storage Awareness cursors over the same single socket.
 */
export class TeamspaceRoom extends DurableObject {
  constructor(ctx: DurableObjectState, env: Record<string, unknown>) {
    super(ctx, env);
    // Zero-cost edge ping/pong keepalive without waking the Durable Object
    if (typeof WebSocketRequestResponsePair !== 'undefined' && this.ctx.setWebSocketAutoResponse) {
      this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    }
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS files (
          path TEXT PRIMARY KEY,
          content TEXT NOT NULL,
          hash TEXT NOT NULL,
          rev INTEGER NOT NULL,
          updated_by TEXT NOT NULL,
          updated_at INTEGER NOT NULL,
          deleted INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_files_rev ON files (rev);
        CREATE TABLE IF NOT EXISTS meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS assets (
          path TEXT PRIMARY KEY,
          mime TEXT NOT NULL,
          data_base64 TEXT NOT NULL,
          hash TEXT NOT NULL,
          size INTEGER NOT NULL,
          rev INTEGER NOT NULL,
          updated_by TEXT NOT NULL,
          updated_at INTEGER NOT NULL,
          deleted INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_assets_rev ON assets (rev);
        CREATE TABLE IF NOT EXISTS yjs_docs (
          path TEXT PRIMARY KEY,
          base_hash TEXT NOT NULL,
          state_b64 TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `);
      // One-time cleanup of poisoned/wiped yjs_docs cache rows left over from pre-v0.6.4 clients
      // (canonical Markdown files in `files` table are untouched and re-seed cleanly on next open).
      const resetDone = this.ctx.storage.sql
        .exec<{ value: string }>("SELECT value FROM meta WHERE key = 'yjs_docs_reset_v2'")
        .toArray()[0];
      if (!resetDone) {
        this.ctx.storage.sql.exec('DELETE FROM yjs_docs');
        this.ctx.storage.sql.exec(
          "INSERT OR REPLACE INTO meta (key, value) VALUES ('yjs_docs_reset_v2', '1')"
        );
      }
    });
  }

  private getCurrentRev(): number {
    const row = this.ctx.storage.sql
      .exec<{ value: string }>("SELECT value FROM meta WHERE key = 'rev'")
      .toArray()[0];
    return row ? Number(row.value) || 0 : 0;
  }

  private setCurrentRev(rev: number): void {
    this.ctx.storage.sql.exec(
      "INSERT INTO meta (key, value) VALUES ('rev', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      String(rev)
    );
  }

  private mapRow(row: StoredFileRow): SyncedFileRecord {
    return {
      path: row.path,
      content: row.content,
      hash: row.hash,
      rev: row.rev,
      updatedBy: row.updated_by,
      updatedAt: row.updated_at,
      deleted: Boolean(row.deleted),
    };
  }

  private broadcast(event: Record<string, unknown>, exclude?: WebSocket): void {
    const payload = JSON.stringify(event);
    for (const ws of this.ctx.getWebSockets()) {
      if (exclude && ws === exclude) continue;
      try {
        ws.send(payload);
      } catch {
        // ignore broken socket; close handler cleans up
      }
    }
  }

  private broadcastToYjsPath(
    yjsPath: string,
    event: Record<string, unknown>,
    exclude?: WebSocket
  ): void {
    const payload = JSON.stringify(event);
    for (const ws of this.ctx.getWebSockets()) {
      if (exclude && ws === exclude) continue;
      const att = ws.deserializeAttachment() as PeerAttachment | null;
      if (att?.yjsPath !== yjsPath) continue;
      try {
        ws.send(payload);
      } catch {
        // ignore broken socket
      }
    }
  }

  private hasActiveYjsPeers(yjsPath: string, exclude?: WebSocket): boolean {
    for (const ws of this.ctx.getWebSockets()) {
      if (exclude && ws === exclude) continue;
      const att = ws.deserializeAttachment() as PeerAttachment | null;
      if (att?.yjsPath === yjsPath) return true;
    }
    return false;
  }

  private listPresence(): PeerAttachment[] {
    const map = new Map<string, PeerAttachment>();
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as PeerAttachment | null;
      if (att?.userId) {
        map.set(att.userId, {
          userId: att.userId,
          displayName: att.displayName,
          color: att.color,
          activeNoteId: att.activeNoteId,
        });
      }
    }
    return Array.from(map.values());
  }

  async getSnapshot(): Promise<SyncSnapshotResponse> {
    const rev = this.getCurrentRev();
    const rows = this.ctx.storage.sql
      .exec<StoredFileRow>(
        'SELECT path, content, hash, rev, updated_by, updated_at, deleted FROM files WHERE deleted = 0 ORDER BY path ASC'
      )
      .toArray();
    return { rev, files: rows.map((r) => this.mapRow(r)) };
  }

  async getChangesSince(sinceRev: number): Promise<SyncSnapshotResponse> {
    const rev = this.getCurrentRev();
    const rows = this.ctx.storage.sql
      .exec<StoredFileRow>(
        'SELECT path, content, hash, rev, updated_by, updated_at, deleted FROM files WHERE rev > ? ORDER BY rev ASC',
        sinceRev
      )
      .toArray();
    return { rev, files: rows.map((r) => this.mapRow(r)) };
  }

  private async applyPushOperations(
    actorUserId: string,
    operations: SyncPushOperation[],
    excludeWs?: WebSocket,
    defaultSource: 'ws' | 'http' = 'http'
  ): Promise<SyncPushResponse> {
    let rev = this.getCurrentRev();
    const now = Date.now();
    const applied: SyncPushResponse['applied'] = [];
    const appliedRecords: SyncedFileRecord[] = [];
    let inlineChars = 0;

    for (const op of operations.slice(0, 120)) {
      const cleanPath = normalizeSyncPath(op.path);
      if (!isSafeSyncPath(cleanPath)) continue;

      const deleted = Boolean(op.deleted);
      const content = deleted ? '' : String(op.content ?? '');
      if (content.length > 512 * 1024) {
        throw new Error(`File "${cleanPath}" exceeds 512 KB sync limit.`);
      }
      const hash = deleted ? 'deleted' : await sha256Hex(content);
      const source = op.source || defaultSource;

      // Skip no-op writes if content hash & deleted flag already match
      const existing = this.ctx.storage.sql
        .exec<{ hash: string; deleted: number }>(
          'SELECT hash, deleted FROM files WHERE path = ?',
          cleanPath
        )
        .toArray()[0];
      if (
        existing &&
        existing.hash === hash &&
        Boolean(existing.deleted) === deleted
      ) {
        continue;
      }

      rev += 1;
      this.ctx.storage.sql.exec(
        `INSERT INTO files (path, content, hash, rev, updated_by, updated_at, deleted)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(path) DO UPDATE SET
           content = excluded.content,
           hash = excluded.hash,
           rev = excluded.rev,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at,
           deleted = excluded.deleted`,
        cleanPath,
        content,
        hash,
        rev,
        actorUserId,
        now,
        deleted ? 1 : 0
      );

      // Keep yjs_docs consistent with canonical Markdown writes
      if (deleted) {
        this.ctx.storage.sql.exec('DELETE FROM yjs_docs WHERE path = ?', cleanPath);
      } else if (source === 'yjs') {
        this.ctx.storage.sql.exec(
          'UPDATE yjs_docs SET base_hash = ?, updated_at = ? WHERE path = ?',
          hash,
          now,
          cleanPath
        );
      } else if (!this.hasActiveYjsPeers(cleanPath)) {
        // Non-Yjs edit while nobody has a live Yjs room open -> clear stale Yjs cache so next open re-seeds cleanly
        this.ctx.storage.sql.exec('DELETE FROM yjs_docs WHERE path = ?', cleanPath);
      }

      applied.push({ path: cleanPath, rev, hash, deleted });
      const record: SyncedFileRecord = {
        path: cleanPath,
        content,
        hash,
        rev,
        updatedBy: actorUserId,
        updatedAt: now,
        deleted,
        source,
      };
      appliedRecords.push(record);
      inlineChars += content.length + cleanPath.length + 128;
    }

    if (applied.length > 0) {
      this.setCurrentRev(rev);
      if (inlineChars <= MAX_INLINE_BROADCAST_BYTES) {
        // Inline broadcast: receiving clients write straight to disk with 0 HTTP requests!
        this.broadcast(
          {
            type: 'sync:files',
            rev,
            actorUserId,
            files: appliedRecords,
          },
          excludeWs
        );
      } else {
        // Large batch fallback: clients pull delta via HTTP /changes
        this.broadcast(
          {
            type: 'sync:changed',
            rev,
            actorUserId,
            paths: applied.map((a) => a.path),
          },
          excludeWs
        );
      }
    }

    return { rev, applied };
  }

  async pushChanges(
    actorUserId: string,
    operations: SyncPushOperation[]
  ): Promise<SyncPushResponse> {
    return this.applyPushOperations(actorUserId, operations, undefined, 'http');
  }

  async notifyMembersChanged(
    actorUserId: string,
    options?: { updatedUserId?: string; permission?: string; removedUserId?: string }
  ): Promise<void> {
    if (options?.removedUserId) {
      for (const ws of this.ctx.getWebSockets()) {
        const att = ws.deserializeAttachment() as PeerAttachment | null;
        if (att?.userId === options.removedUserId) {
          try {
            ws.close(4003, 'Removed from teamspace');
          } catch {
            // ignore
          }
        }
      }
    } else if (options?.updatedUserId && options?.permission) {
      for (const ws of this.ctx.getWebSockets()) {
        const att = ws.deserializeAttachment() as PeerAttachment | null;
        if (att?.userId === options.updatedUserId) {
          ws.serializeAttachment({ ...att, permission: options.permission });
        }
      }
    }

    this.broadcast({
      type: 'members:changed',
      actorUserId,
      at: Date.now(),
    });
  }

  async notifySpaceClosed(actorUserId: string, closedAt: number): Promise<void> {
    this.broadcast({
      type: 'space:closed',
      actorUserId,
      closedAt,
      at: Date.now(),
    });
  }

  /**
   * Permanently wipes all synced files, assets, Yjs docs, and metadata from this Durable Object
   * and notifies + disconnects all active WebSocket peers.
   */
  async destroySpace(actorUserId: string): Promise<void> {
    const notice = JSON.stringify({
      type: 'space:deleted',
      actorUserId,
      at: Date.now(),
    });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(notice);
      } catch {
        // ignore
      }
      try {
        ws.close(4010, 'Teamspace deleted');
      } catch {
        // ignore
      }
    }
    this.ctx.storage.sql.exec(`
      DELETE FROM files;
      DELETE FROM assets;
      DELETE FROM yjs_docs;
      DELETE FROM meta;
    `);
  }

  private mapAssetManifest(row: StoredAssetManifestRow): SyncAssetManifest {
    return {
      path: row.path,
      mime: row.mime,
      hash: row.hash,
      size: row.size,
      rev: row.rev,
      updatedBy: row.updated_by,
      updatedAt: row.updated_at,
      deleted: Boolean(row.deleted),
    };
  }

  async listAssets(): Promise<SyncAssetManifest[]> {
    const rows = this.ctx.storage.sql
      .exec<StoredAssetManifestRow>(
        'SELECT path, mime, hash, size, rev, updated_by, updated_at, deleted FROM assets ORDER BY path ASC'
      )
      .toArray();
    return rows.map((r) => this.mapAssetManifest(r));
  }

  async getAsset(assetPath: string): Promise<SyncAssetRecord | null> {
    const cleanPath = String(assetPath || '')
      .replace(/\\/g, '/')
      .replace(/^\/+/, '');
    if (!isSafeAssetPath(cleanPath)) return null;
    const row = this.ctx.storage.sql
      .exec<StoredAssetRow>(
        'SELECT path, mime, data_base64, hash, size, rev, updated_by, updated_at, deleted FROM assets WHERE path = ? LIMIT 1',
        cleanPath
      )
      .toArray()[0];
    if (!row || row.deleted) return null;
    return {
      ...this.mapAssetManifest(row),
      dataBase64: row.data_base64,
    };
  }

  async putAsset(
    actorUserId: string,
    op: SyncAssetPutOperation
  ): Promise<{ rev: number; asset: SyncAssetManifest }> {
    const cleanPath = String(op.path || '')
      .replace(/\\/g, '/')
      .replace(/^\/+/, '');
    if (!isSafeAssetPath(cleanPath)) {
      throw new Error(`Invalid asset path "${cleanPath}".`);
    }
    const deleted = Boolean(op.deleted);
    const dataBase64 = deleted ? '' : String(op.dataBase64 || '').trim();
    if (!deleted && !dataBase64) {
      throw new Error(`Asset "${cleanPath}" is missing base64 data.`);
    }
    if (dataBase64.length > MAX_ASSET_BASE64_LEN) {
      throw new Error(`Asset "${cleanPath}" exceeds 2 MB sync limit.`);
    }
    const mime = String(op.mime || 'application/octet-stream').slice(0, 100);
    const size = deleted ? 0 : Math.floor((dataBase64.length * 3) / 4);
    const hash = deleted ? 'deleted' : await sha256Hex(dataBase64);

    const existing = this.ctx.storage.sql
      .exec<StoredAssetManifestRow>(
        'SELECT path, mime, hash, size, rev, updated_by, updated_at, deleted FROM assets WHERE path = ? LIMIT 1',
        cleanPath
      )
      .toArray()[0];
    if (existing && existing.hash === hash && Boolean(existing.deleted) === deleted) {
      return { rev: this.getCurrentRev(), asset: this.mapAssetManifest(existing) };
    }

    const rev = this.getCurrentRev() + 1;
    const now = Date.now();
    this.ctx.storage.sql.exec(
      `INSERT INTO assets (path, mime, data_base64, hash, size, rev, updated_by, updated_at, deleted)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(path) DO UPDATE SET
         mime = excluded.mime,
         data_base64 = excluded.data_base64,
         hash = excluded.hash,
         size = excluded.size,
         rev = excluded.rev,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at,
         deleted = excluded.deleted`,
      cleanPath,
      mime,
      dataBase64,
      hash,
      size,
      rev,
      actorUserId,
      now,
      deleted ? 1 : 0
    );
    this.setCurrentRev(rev);
    this.broadcast({
      type: 'asset:changed',
      rev,
      actorUserId,
      path: cleanPath,
      deleted,
    });
    return {
      rev,
      asset: {
        path: cleanPath,
        mime,
        hash,
        size,
        rev,
        updatedBy: actorUserId,
        updatedAt: now,
        deleted,
      },
    };
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade.', { status: 426 });
    }

    const url = new URL(request.url);
    const attachment: PeerAttachment = {
      userId: url.searchParams.get('userId') || 'unknown',
      displayName: url.searchParams.get('displayName') || 'Member',
      color: url.searchParams.get('color') || 'terracotta',
      permission: url.searchParams.get('permission') || undefined,
    };

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(attachment);

    // Send initial state + current peers
    server.send(
      JSON.stringify({
        type: 'welcome',
        rev: this.getCurrentRev(),
        peers: this.listPresence(),
      })
    );
    this.broadcast({ type: 'presence:list', peers: this.listPresence() }, server);

    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer
  ): Promise<void> {
    if (typeof message !== 'string') return;
    if (message === 'ping') {
      ws.send('pong');
      return;
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(message) as Record<string, unknown>;
    } catch {
      return;
    }

    const att = (ws.deserializeAttachment() as PeerAttachment | null) || {
      userId: 'unknown',
      displayName: 'Member',
      color: 'terracotta',
    };

    if (parsed.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', rev: this.getCurrentRev() }));
      return;
    }

    if (parsed.type === 'presence:update') {
      const updated: PeerAttachment = {
        ...att,
        displayName:
          typeof parsed.displayName === 'string' && parsed.displayName.trim()
            ? parsed.displayName.trim().slice(0, 64)
            : att.displayName,
        color:
          typeof parsed.color === 'string' && parsed.color.trim()
            ? parsed.color.trim().slice(0, 24)
            : att.color,
        activeNoteId:
          typeof parsed.activeNoteId === 'string' &&
          parsed.activeNoteId.trim() &&
          !isPrivatePath(parsed.activeNoteId)
            ? parsed.activeNoteId.slice(0, 260)
            : undefined,
      };
      ws.serializeAttachment(updated);
      this.broadcast({ type: 'presence:list', peers: this.listPresence() });
      return;
    }

    // Direct WebSocket file push (20 incoming WS msgs = 1 DO request; 0 receiver HTTP requests!)
    if (parsed.type === 'sync:push') {
      const requestId = typeof parsed.requestId === 'string' ? parsed.requestId : undefined;
      if (!canEditPermission(att.permission)) {
        ws.send(
          JSON.stringify({
            type: 'sync:ack',
            requestId,
            ok: false,
            error: 'Viewers cannot push changes.',
          })
        );
        return;
      }
      const ops = Array.isArray(parsed.operations)
        ? (parsed.operations as SyncPushOperation[])
        : [];
      try {
        const res = await this.applyPushOperations(att.userId, ops, ws, 'ws');
        ws.send(
          JSON.stringify({
            type: 'sync:ack',
            requestId,
            ok: true,
            rev: res.rev,
            applied: res.applied,
          })
        );
      } catch (err) {
        ws.send(
          JSON.stringify({
            type: 'sync:ack',
            requestId,
            ok: false,
            error: err instanceof Error ? err.message : 'Push failed.',
          })
        );
      }
      return;
    }

    // --- Yjs CRDT Live Collaborative Editing ---
    if (parsed.type === 'yjs:join') {
      const cleanPath = normalizeSyncPath(parsed.path);
      if (!isSafeSyncPath(cleanPath)) return;

      const prevYjsPath = att.yjsPath;
      if (prevYjsPath && prevYjsPath !== cleanPath) {
        this.broadcastToYjsPath(
          prevYjsPath,
          { type: 'yjs:peer-left', path: prevYjsPath, userId: att.userId },
          ws
        );
      }

      ws.serializeAttachment({
        ...att,
        activeNoteId: cleanPath,
        yjsPath: cleanPath,
      });
      this.broadcast({ type: 'presence:list', peers: this.listPresence() });

      const yjsRow = this.ctx.storage.sql
        .exec<StoredYjsRow>(
          'SELECT path, base_hash, state_b64, updated_at FROM yjs_docs WHERE path = ? LIMIT 1',
          cleanPath
        )
        .toArray()[0];
      const fileRow = this.ctx.storage.sql
        .exec<{ hash: string; deleted: number; content: string }>(
          'SELECT hash, deleted, content FROM files WHERE path = ? LIMIT 1',
          cleanPath
        )
        .toArray()[0];
      const activeFileHash = fileRow && !fileRow.deleted ? fileRow.hash : '';
      const activeFileHasBody = Boolean(
        fileRow && !fileRow.deleted && stripMarkdownFrontmatter(fileRow.content).length > 0
      );
      const otherPeersInDoc = this.hasActiveYjsPeers(cleanPath, ws);

      // Never serve an empty/corrupted yjs_docs cache when the canonical Markdown file has real body text!
      const yjsEmptyAgainstNonEmptyFile = Boolean(
        yjsRow &&
          !otherPeersInDoc &&
          activeFileHasBody &&
          isYjsStateEffectivelyEmpty(yjsRow.state_b64)
      );

      if (
        yjsRow &&
        !yjsEmptyAgainstNonEmptyFile &&
        (otherPeersInDoc || !activeFileHash || yjsRow.base_hash === activeFileHash)
      ) {
        ws.send(
          JSON.stringify({
            type: 'yjs:sync',
            path: cleanPath,
            state: yjsRow.state_b64,
            baseHash: yjsRow.base_hash,
          })
        );
      } else {
        // Delete stale or empty yjs_docs row before requesting a fresh seed so INSERT OR IGNORE succeeds!
        if (yjsRow) {
          this.ctx.storage.sql.exec('DELETE FROM yjs_docs WHERE path = ?', cleanPath);
        }
        ws.send(
          JSON.stringify({
            type: 'yjs:seed-needed',
            path: cleanPath,
            baseHash: activeFileHash || String(parsed.baseHash || ''),
          })
        );
      }
      return;
    }

    if (parsed.type === 'yjs:leave') {
      const targetPath = normalizeSyncPath(parsed.path) || att.yjsPath;
      if (att.yjsPath && (!targetPath || targetPath === att.yjsPath)) {
        const leftPath = att.yjsPath;
        ws.serializeAttachment({ ...att, yjsPath: undefined });
        this.broadcastToYjsPath(
          leftPath,
          { type: 'yjs:peer-left', path: leftPath, userId: att.userId },
          ws
        );
      }
      return;
    }

    if (parsed.type === 'yjs:seed') {
      if (!canEditPermission(att.permission)) return;
      const cleanPath = normalizeSyncPath(parsed.path);
      const stateB64 = typeof parsed.state === 'string' ? parsed.state : '';
      const baseHash = typeof parsed.baseHash === 'string' ? parsed.baseHash.slice(0, 128) : '';
      if (!isSafeSyncPath(cleanPath) || !stateB64 || stateB64.length > MAX_YJS_DOC_B64_LEN) {
        return;
      }

      const now = Date.now();
      // Atomic single-winner seed: if a concurrent peer seeded 1ms earlier, existing state wins!
      this.ctx.storage.sql.exec(
        `INSERT OR IGNORE INTO yjs_docs (path, base_hash, state_b64, updated_at)
         VALUES (?, ?, ?, ?)`,
        cleanPath,
        baseHash,
        stateB64,
        now
      );

      const authoritative = this.ctx.storage.sql
        .exec<StoredYjsRow>(
          'SELECT path, base_hash, state_b64, updated_at FROM yjs_docs WHERE path = ? LIMIT 1',
          cleanPath
        )
        .toArray()[0];
      if (!authoritative) return;

      if (authoritative.state_b64 === stateB64) {
        // Our seed won -> notify any other peers already joined on this path
        this.broadcastToYjsPath(
          cleanPath,
          {
            type: 'yjs:sync',
            path: cleanPath,
            state: authoritative.state_b64,
            baseHash: authoritative.base_hash,
          },
          ws
        );
      } else {
        // Another peer won the race -> send canonical state back so we never duplicate content
        ws.send(
          JSON.stringify({
            type: 'yjs:sync',
            path: cleanPath,
            state: authoritative.state_b64,
            baseHash: authoritative.base_hash,
          })
        );
      }
      return;
    }

    if (parsed.type === 'yjs:update') {
      if (!canEditPermission(att.permission)) return;
      const cleanPath = normalizeSyncPath(parsed.path);
      const updateB64 = typeof parsed.update === 'string' ? parsed.update : '';
      if (!isSafeSyncPath(cleanPath) || !updateB64 || updateB64.length > MAX_YJS_UPDATE_B64_LEN) {
        return;
      }

      try {
        const updateBytes = base64ToUint8Array(updateB64);
        const existing = this.ctx.storage.sql
          .exec<StoredYjsRow>(
            'SELECT path, base_hash, state_b64, updated_at FROM yjs_docs WHERE path = ? LIMIT 1',
            cleanPath
          )
          .toArray()[0];

        let mergedB64 = updateB64;
        let baseHash = existing?.base_hash || '';
        if (existing?.state_b64) {
          const prevBytes = base64ToUint8Array(existing.state_b64);
          const merged = Y.mergeUpdates([prevBytes, updateBytes]);
          mergedB64 = uint8ArrayToBase64(merged);
        }
        if (mergedB64.length > MAX_YJS_DOC_B64_LEN) {
          // Compact via fresh Y.Doc if update history grew large
          const tempDoc = new Y.Doc();
          Y.applyUpdate(tempDoc, base64ToUint8Array(mergedB64));
          mergedB64 = uint8ArrayToBase64(Y.encodeStateAsUpdate(tempDoc));
          tempDoc.destroy();
        }

        const now = Date.now();
        this.ctx.storage.sql.exec(
          `INSERT INTO yjs_docs (path, base_hash, state_b64, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(path) DO UPDATE SET
             state_b64 = excluded.state_b64,
             updated_at = excluded.updated_at`,
          cleanPath,
          baseHash,
          mergedB64,
          now
        );

        this.broadcastToYjsPath(
          cleanPath,
          {
            type: 'yjs:update',
            path: cleanPath,
            update: updateB64,
            actorUserId: att.userId,
          },
          ws
        );
      } catch {
        // Ignore malformed Yjs binary frames
      }
      return;
    }

    // Live cursors & selection awareness — pure in-memory relay (0 SQLite writes!)
    if (parsed.type === 'yjs:awareness') {
      const cleanPath = normalizeSyncPath(parsed.path);
      const updateB64 = typeof parsed.update === 'string' ? parsed.update : '';
      if (!isSafeSyncPath(cleanPath) || !updateB64 || updateB64.length > 32_768) {
        return;
      }
      this.broadcastToYjsPath(
        cleanPath,
        {
          type: 'yjs:awareness',
          path: cleanPath,
          update: updateB64,
          userId: att.userId,
        },
        ws
      );
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as PeerAttachment | null;
    try {
      ws.close();
    } catch {
      // ignore
    }
    if (att?.yjsPath) {
      this.broadcastToYjsPath(
        att.yjsPath,
        { type: 'yjs:peer-left', path: att.yjsPath, userId: att.userId },
        ws
      );
    }
    this.broadcast({ type: 'presence:list', peers: this.listPresence() }, ws);
  }
}

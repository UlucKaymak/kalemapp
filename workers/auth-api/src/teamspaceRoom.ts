import { DurableObject } from 'cloudflare:workers';
import { sha256Hex } from './crypto';

export interface SyncedFileRecord {
  path: string;
  content: string;
  hash: string;
  rev: number;
  updatedBy: string;
  updatedAt: number;
  deleted: boolean;
}

export interface SyncPushOperation {
  path: string;
  content?: string;
  deleted?: boolean;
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

const MAX_ASSET_BASE64_LEN = 2_800_000; // ~2 MB raw binary limit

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

interface PeerAttachment {
  userId: string;
  displayName: string;
  color: string;
  activeNoteId?: string;
}

function isSafeSyncPath(p: string): boolean {
  const clean = p.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.length > 260 || clean.includes('..')) return false;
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

/**
 * One SQLite-backed Durable Object per Teamspace (`!spc_<id>:<host>`).
 * Stores all synced text/markdown/base/canvas/member files with monotonic revisions
 * and broadcasts real-time updates + live cursor/presence via WebSocket Hibernation.
 */
export class TeamspaceRoom extends DurableObject {
  constructor(ctx: DurableObjectState, env: Record<string, unknown>) {
    super(ctx, env);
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
      `);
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

  private listPresence(): PeerAttachment[] {
    const map = new Map<string, PeerAttachment>();
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as PeerAttachment | null;
      if (att?.userId) {
        map.set(att.userId, att);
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

  async pushChanges(
    actorUserId: string,
    operations: SyncPushOperation[]
  ): Promise<SyncPushResponse> {
    let rev = this.getCurrentRev();
    const now = Date.now();
    const applied: SyncPushResponse['applied'] = [];

    for (const op of operations.slice(0, 120)) {
      const cleanPath = String(op.path || '')
        .replace(/\\/g, '/')
        .replace(/^\/+/, '');
      if (!isSafeSyncPath(cleanPath)) continue;

      const deleted = Boolean(op.deleted);
      const content = deleted ? '' : String(op.content ?? '');
      if (content.length > 512 * 1024) {
        throw new Error(`File "${cleanPath}" exceeds 512 KB sync limit.`);
      }
      const hash = deleted ? 'deleted' : await sha256Hex(content);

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
      applied.push({ path: cleanPath, rev, hash, deleted });
    }

    if (applied.length > 0) {
      this.setCurrentRev(rev);
      this.broadcast({
        type: 'sync:changed',
        rev,
        actorUserId,
        paths: applied.map((a) => a.path),
      });
    }

    return { rev, applied };
  }

  async notifyMembersChanged(actorUserId: string): Promise<void> {
    this.broadcast({
      type: 'members:changed',
      actorUserId,
      at: Date.now(),
    });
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
      type: 'sync:changed',
      rev,
      actorUserId,
      paths: [cleanPath],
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
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(message) as Record<string, unknown>;
    } catch {
      return;
    }

    if (parsed.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', rev: this.getCurrentRev() }));
      return;
    }

    if (parsed.type === 'presence:update') {
      const current = (ws.deserializeAttachment() as PeerAttachment | null) || {
        userId: 'unknown',
        displayName: 'Member',
        color: 'terracotta',
      };
      const updated: PeerAttachment = {
        ...current,
        displayName:
          typeof parsed.displayName === 'string' && parsed.displayName.trim()
            ? parsed.displayName.trim().slice(0, 64)
            : current.displayName,
        color:
          typeof parsed.color === 'string' && parsed.color.trim()
            ? parsed.color.trim().slice(0, 24)
            : current.color,
        activeNoteId:
          typeof parsed.activeNoteId === 'string'
            ? parsed.activeNoteId.slice(0, 260)
            : undefined,
      };
      ws.serializeAttachment(updated);
      this.broadcast({ type: 'presence:list', peers: this.listPresence() });
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close();
    } catch {
      // ignore
    }
    this.broadcast({ type: 'presence:list', peers: this.listPresence() }, ws);
  }
}

import * as Y from 'yjs';
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';
import type { KalemAPI, TeamspaceYjsIncomingEvent } from '@shared/types';
import { resolveCollaboratorHex } from './yjsCollabProvider';

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    bin += String.fromCharCode(...slice);
  }
  return btoa(bin);
}

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export interface CanvasRemotePeer {
  clientId: number;
  userId: string;
  name: string;
  color: string;
  cursor: { x: number; y: number } | null;
  selectedNodeIds: string[];
  tool?: string;
  updatedAt: number;
}

export interface CanvasPresenceProviderOptions {
  client: KalemAPI;
  canvasPath: string;
  user: {
    userId: string;
    name: string;
    color: string;
  };
  onPeersChange: (peers: CanvasRemotePeer[]) => void;
  throttleMs?: number;
}

/**
 * Lightweight, zero-SQLite-write multiuser Canvas presence provider.
 * Uses the existing Teamspace WebSocket (`yjs:join` / `yjs:awareness` / `yjs:leave`)
 * to broadcast live world-space cursors and card selections between peers on the same `.canvas`.
 */
export class CanvasPresenceProvider {
  public readonly doc: Y.Doc;
  public readonly awareness: Awareness;

  private readonly client: KalemAPI;
  private readonly canvasPath: string;
  private readonly onPeersChange: (peers: CanvasRemotePeer[]) => void;
  private readonly throttleMs: number;

  private unsubscribeEvent: (() => void) | null = null;
  private broadcastTimer: ReturnType<typeof setTimeout> | null = null;
  private lastBroadcastAt = 0;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private knownRemoteClientIds = new Set<number>();
  private lastCursor: { x: number; y: number } | null = null;
  private joined = false;
  private joining = false;
  private destroyed = false;

  constructor(options: CanvasPresenceProviderOptions) {
    this.client = options.client;
    this.canvasPath = options.canvasPath.replace(/\\/g, '/').replace(/^\/+/, '');
    this.onPeersChange = options.onPeersChange;
    this.throttleMs = options.throttleMs ?? 55;

    this.doc = new Y.Doc();
    this.awareness = new Awareness(this.doc);
    this.awareness.setLocalState({
      user: {
        userId: options.user.userId,
        name: options.user.name,
        color: resolveCollaboratorHex(options.user.color),
      },
      cursor: null,
      selectedNodeIds: [],
      tool: 'select',
      updatedAt: Date.now(),
    });

    this.awareness.on('change', this.handleAwarenessChange);
    this.awareness.on('update', this.handleAwarenessUpdate);

    if (this.client.onTeamspaceYjsEvent) {
      this.unsubscribeEvent = this.client.onTeamspaceYjsEvent(
        this.handleIncomingEvent
      );
    }

    void this.joinRoom();

    // Keep awareness fresh so peers joining or idling never drift stale
    this.heartbeatTimer = globalThis.setInterval(() => {
      if (this.destroyed) return;
      if (!this.joined) {
        void this.joinRoom();
        return;
      }
      this.emitPeers();
      if (this.knownRemoteClientIds.size > 0) {
        this.sendAwarenessNow();
      }
    }, 12_000);
  }

  private async joinRoom(): Promise<void> {
    if (this.destroyed || this.joining || !this.client.sendTeamspaceYjs) return;
    this.joining = true;
    try {
      const ok = await this.client.sendTeamspaceYjs({
        type: 'yjs:join',
        path: this.canvasPath,
      });
      this.joined = Boolean(ok);
      if (ok && !this.destroyed) {
        this.sendAwarenessNow();
      }
    } finally {
      this.joining = false;
    }
  }

  public setCursor(cursor: { x: number; y: number } | null): void {
    if (this.destroyed) return;
    if (cursor && this.lastCursor) {
      const dist = Math.hypot(
        cursor.x - this.lastCursor.x,
        cursor.y - this.lastCursor.y
      );
      if (dist < 1.2) return;
    } else if (!cursor && !this.lastCursor) {
      return;
    }

    const nextCursor = cursor
      ? { x: Math.round(cursor.x * 10) / 10, y: Math.round(cursor.y * 10) / 10 }
      : null;
    this.lastCursor = nextCursor;

    const current = this.awareness.getLocalState() || {};
    this.awareness.setLocalState({
      ...current,
      cursor: nextCursor,
      updatedAt: Date.now(),
    });
  }

  public setSelection(selectedNodeIds: string[], tool?: string): void {
    if (this.destroyed) return;
    const current = this.awareness.getLocalState() || {};
    const prevIds = Array.isArray(current.selectedNodeIds)
      ? (current.selectedNodeIds as string[])
      : [];
    const sameSelection =
      prevIds.length === selectedNodeIds.length &&
      prevIds.every((id, idx) => id === selectedNodeIds[idx]);
    if (sameSelection && (!tool || current.tool === tool)) return;

    this.awareness.setLocalState({
      ...current,
      selectedNodeIds: [...selectedNodeIds],
      tool: tool ?? current.tool,
      updatedAt: Date.now(),
    });
  }

  public getRemotePeers(): CanvasRemotePeer[] {
    const out: CanvasRemotePeer[] = [];
    this.awareness.getStates().forEach((state, clientId) => {
      if (clientId === this.doc.clientID) return;
      if (!state || typeof state !== 'object') return;
      const user = state.user as
        | { userId?: string; name?: string; color?: string }
        | undefined;
      if (!user || !user.userId) return;

      const rawCursor = state.cursor as { x?: number; y?: number } | null | undefined;
      const cursor =
        rawCursor &&
        typeof rawCursor.x === 'number' &&
        typeof rawCursor.y === 'number' &&
        Number.isFinite(rawCursor.x) &&
        Number.isFinite(rawCursor.y)
          ? { x: rawCursor.x, y: rawCursor.y }
          : null;

      const selectedNodeIds = Array.isArray(state.selectedNodeIds)
        ? (state.selectedNodeIds as unknown[]).filter(
            (id): id is string => typeof id === 'string'
          )
        : [];

      out.push({
        clientId,
        userId: user.userId,
        name: user.name || 'Üye',
        color: resolveCollaboratorHex(user.color),
        cursor,
        selectedNodeIds,
        tool: typeof state.tool === 'string' ? state.tool : undefined,
        updatedAt: typeof state.updatedAt === 'number' ? state.updatedAt : Date.now(),
      });
    });

    out.sort((a, b) => a.clientId - b.clientId);
    return out;
  }

  private emitPeers(): void {
    if (this.destroyed) return;
    this.onPeersChange(this.getRemotePeers());
  }

  private handleAwarenessChange = (): void => {
    this.emitPeers();
  };

  private handleAwarenessUpdate = (
    changes: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown
  ): void => {
    if (this.destroyed) return;

    if (origin === 'remote') {
      let sawNewPeer = false;
      for (const id of changes.added) {
        if (id !== this.doc.clientID && !this.knownRemoteClientIds.has(id)) {
          this.knownRemoteClientIds.add(id);
          sawNewPeer = true;
        }
      }
      for (const id of changes.removed) {
        this.knownRemoteClientIds.delete(id);
      }
      // When a new peer joins the canvas, immediately introduce our cursor/presence to them
      if (sawNewPeer) {
        this.scheduleAwarenessBroadcast(true);
      }
      return;
    }

    this.scheduleAwarenessBroadcast(false);
  };

  private scheduleAwarenessBroadcast(immediate: boolean): void {
    if (this.destroyed) return;
    const elapsed = Date.now() - this.lastBroadcastAt;

    if (immediate || elapsed >= this.throttleMs) {
      if (this.broadcastTimer !== null) {
        globalThis.clearTimeout(this.broadcastTimer);
        this.broadcastTimer = null;
      }
      this.sendAwarenessNow();
      return;
    }

    if (this.broadcastTimer !== null) return;
    const delay = Math.max(10, this.throttleMs - elapsed);
    this.broadcastTimer = globalThis.setTimeout(() => {
      this.broadcastTimer = null;
      this.sendAwarenessNow();
    }, delay);
  }

  private sendAwarenessNow(): void {
    if (this.destroyed || !this.client.sendTeamspaceYjs) return;
    if (!this.joined) {
      void this.joinRoom();
      return;
    }
    this.lastBroadcastAt = Date.now();
    try {
      const encoded = encodeAwarenessUpdate(this.awareness, [this.doc.clientID]);
      void this.client
        .sendTeamspaceYjs({
          type: 'yjs:awareness',
          path: this.canvasPath,
          update: uint8ArrayToBase64(encoded),
        })
        .then((ok) => {
          if (ok === false && !this.destroyed) {
            this.joined = false;
          }
        });
    } catch {
      // ignore encoding errors during teardown
    }
  }

  private handleIncomingEvent = (event: TeamspaceYjsIncomingEvent): void => {
    if (this.destroyed) return;

    if (event.type === 'yjs:ws-reconnected') {
      this.joined = false;
      void this.joinRoom();
      return;
    }

    if (!('path' in event)) return;
    const cleanEventPath = String(event.path || '')
      .replace(/\\/g, '/')
      .replace(/^\/+/, '');
    if (cleanEventPath !== this.canvasPath) return;

    if (event.type === 'yjs:awareness') {
      try {
        const bytes = base64ToUint8Array(event.update);
        applyAwarenessUpdate(this.awareness, bytes, 'remote');
      } catch {
        // ignore malformed awareness
      }
      return;
    }

    if (event.type === 'yjs:peer-left') {
      const staleClientIds: number[] = [];
      this.awareness.getStates().forEach((state, clientId) => {
        if (clientId === this.doc.clientID) return;
        const u = state?.user as { userId?: string } | undefined;
        if (u?.userId === event.userId) {
          staleClientIds.push(clientId);
          this.knownRemoteClientIds.delete(clientId);
        }
      });
      if (staleClientIds.length > 0) {
        removeAwarenessStates(this.awareness, staleClientIds, 'remote');
      }
      this.emitPeers();
    }
  };

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    if (this.broadcastTimer !== null) {
      globalThis.clearTimeout(this.broadcastTimer);
      this.broadcastTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      globalThis.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    this.unsubscribeEvent?.();
    this.unsubscribeEvent = null;

    // Clear our local cursor before leaving so peers don't keep a stale pointer
    try {
      removeAwarenessStates(this.awareness, [this.doc.clientID], 'local');
    } catch {
      // ignore
    }

    void this.client.sendTeamspaceYjs?.({
      type: 'yjs:leave',
      path: this.canvasPath,
    });

    this.awareness.off('change', this.handleAwarenessChange);
    this.awareness.off('update', this.handleAwarenessUpdate);
    this.awareness.destroy();
    this.doc.destroy();
  }
}

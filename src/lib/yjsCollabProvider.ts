import * as Y from 'yjs';
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';
import type { KalemAPI, TeamspaceYjsIncomingEvent } from '@shared/types';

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

const MEMBER_COLOR_HEX: Record<string, string> = {
  terracotta: '#D97757',
  sage: '#5E9B7B',
  amber: '#D99B38',
  slate: '#5A78A0',
  plum: '#9B6B9E',
  rose: '#C96678',
  teal: '#3E9B9B',
  indigo: '#6366F1',
};

export function resolveCollaboratorHex(color?: string): string {
  if (!color) return '#D97757';
  if (/^#[0-9a-f]{3,8}$/i.test(color.trim())) return color.trim();
  return MEMBER_COLOR_HEX[color.trim().toLowerCase()] || '#D97757';
}

export interface TeamspaceYjsProviderOptions {
  client: KalemAPI;
  notePath: string;
  user: {
    userId: string;
    name: string;
    color: string;
  };
  readOnly?: boolean;
  /**
   * Called once when the server indicates no canonical Yjs state exists yet (or offline fallback).
   * Should populate the TipTap editor / Y.Doc from canonical Markdown if the Y.Doc is empty.
   */
  onSeedNeeded: () => void;
  /** Called when a remote Yjs update or initial sync is applied */
  onRemoteUpdate?: (kind?: 'sync' | 'update') => void;
}

/**
 * Lightweight, Cloudflare Free-Tier optimized Yjs + Awareness provider over
 * Kalemlique's single Electron Teamspace WebSocket.
 *
 * - Batches local Yjs updates every 100ms (~8-10 WS msgs/sec max while typing; at 20:1 DO ratio = <0.5 req/s).
 * - Throttles Awareness cursor broadcasts every 120ms (relayed in-memory on DO with 0 SQLite writes).
 * - Atomic single-winner seeding guarantees 2 peers opening a note never duplicate content.
 */
export class TeamspaceYjsProvider {
  public readonly doc: Y.Doc;
  public readonly awareness: Awareness;

  private readonly client: KalemAPI;
  private readonly notePath: string;
  private readonly readOnly: boolean;
  private readonly onSeedNeeded: () => void;
  private readonly onRemoteUpdate?: (kind?: 'sync' | 'update') => void;

  private unsubscribeEvent: (() => void) | null = null;
  private pendingLocalUpdates: Uint8Array[] = [];
  private updateFlushTimer: number | null = null;
  private awarenessTimer: number | null = null;
  private offlineSeedTimer: number | null = null;
  private initialized = false;
  private destroyed = false;
  private _serverConfirmed = false;
  private _applyingRemote = false;
  private serverStateVector: Uint8Array | null = null;
  private needsVectorCatchup = false;
  private hasUnsyncedLocalClock = false;
  private hasUnconfirmedLocalSeed = false;
  private hasLocalEdits = false;
  private pendingSeedBaseHash: string | null = null;
  private suppressNextSeedUpdate = false;

  constructor(options: TeamspaceYjsProviderOptions) {
    this.client = options.client;
    this.notePath = options.notePath
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .normalize('NFC');
    this.readOnly = Boolean(options.readOnly);
    this.onSeedNeeded = options.onSeedNeeded;
    this.onRemoteUpdate = options.onRemoteUpdate;

    this.doc = new Y.Doc();
    this.awareness = new Awareness(this.doc);
    this.awareness.setLocalStateField('user', {
      userId: options.user.userId,
      name: options.user.name,
      color: resolveCollaboratorHex(options.user.color),
    });

    this.doc.on('update', this.handleLocalDocUpdate);
    this.awareness.on('update', this.handleLocalAwarenessUpdate);

    if (this.client.onTeamspaceYjsEvent) {
      this.unsubscribeEvent = this.client.onTeamspaceYjsEvent(
        this.handleIncomingEvent
      );
    }

    // Join the live Yjs room for this note
    void this.joinRoom();
  }

  private scheduleOfflineSeedFallback(delayMs: number): void {
    if (this.destroyed || this.initialized || this.offlineSeedTimer !== null) return;
    this.offlineSeedTimer = window.setTimeout(() => {
      this.offlineSeedTimer = null;
      if (!this.initialized && !this.destroyed) {
        this.initialized = true;
        this.onSeedNeeded();
      }
    }, delayMs);
  }

  private async joinRoom(): Promise<void> {
    if (this.destroyed) return;
    if (!this.client.sendTeamspaceYjs) {
      this.scheduleOfflineSeedFallback(50);
      return;
    }
    let sent = false;
    try {
      sent = Boolean(
        await this.client.sendTeamspaceYjs({
          type: 'yjs:join',
          path: this.notePath,
        })
      );
    } catch {
      sent = false;
    }
    if (this.destroyed) return;
    // If WS is disconnected, fall back quickly to local Markdown; if WS is live, give
    // Cloudflare Durable Object enough time (including cold start) before falling back.
    this.scheduleOfflineSeedFallback(sent ? 2500 : 350);
    if (sent) {
      // Broadcast our presence/cursor once joined
      this.scheduleAwarenessBroadcast();
    }
  }

  private handleLocalDocUpdate = (update: Uint8Array, origin: unknown): void => {
    if (this.destroyed || this.readOnly) return;
    if (
      this.suppressNextSeedUpdate ||
      this._applyingRemote ||
      origin === 'remote' ||
      origin === 'remote-sync' ||
      origin === 'seed'
    ) {
      return;
    }
    this.hasLocalEdits = true;
    this.pendingLocalUpdates.push(update);
    if (!this._serverConfirmed) {
      // Wait for yjs:sync / yjs:seed-needed before flushing so we never create a Yjs clock gap
      this.needsVectorCatchup = true;
      return;
    }
    if (this.updateFlushTimer === null) {
      this.updateFlushTimer = window.setTimeout(() => {
        this.updateFlushTimer = null;
        void this.flushLocalUpdates();
      }, 100);
    }
  };

  /** Runs a seed callback without broadcasting intermediate deltas, then sends atomic yjs:seed if requested by server. */
  public runSeedTransaction(populateFn: () => void): void {
    if (this.destroyed) return;
    const frag = this.doc.getXmlFragment('default');
    if (frag.length === 0) {
      this.suppressNextSeedUpdate = true;
      try {
        populateFn();
      } finally {
        this.suppressNextSeedUpdate = false;
      }
      if (frag.length > 0 || Y.encodeStateVector(this.doc).length > 1) {
        this.hasUnconfirmedLocalSeed = true;
      }
    }
    if (this.pendingSeedBaseHash !== null) {
      const baseHash = this.pendingSeedBaseHash;
      this.pendingSeedBaseHash = null;
      this.needsVectorCatchup = false;
      if (!this.readOnly) {
        try {
          const stateBytes = Y.encodeStateAsUpdate(this.doc);
          this.serverStateVector = Y.encodeStateVectorFromUpdate(stateBytes);
          void this.client.sendTeamspaceYjs?.({
            type: 'yjs:seed',
            path: this.notePath,
            baseHash,
            state: uint8ArrayToBase64(stateBytes),
          });
        } catch {
          // ignore
        }
      }
    }
  }

  public get serverConfirmed(): boolean {
    return this._serverConfirmed;
  }

  public get isInitialized(): boolean {
    return this.initialized;
  }

  public get isApplyingRemote(): boolean {
    return this._applyingRemote;
  }

  public get needsSeed(): boolean {
    return (
      this.pendingSeedBaseHash !== null ||
      (this.initialized &&
        !this._serverConfirmed &&
        this.doc.getXmlFragment('default').length === 0)
    );
  }

  /** Replaces local Y.Doc content from external disk sync without broadcasting (offline fallback only). */
  public runExternalReplace(replaceFn: () => void): void {
    if (this.destroyed || this._serverConfirmed || !this.initialized) return;
    this.suppressNextSeedUpdate = true;
    try {
      replaceFn();
    } finally {
      this.suppressNextSeedUpdate = false;
    }
    this.hasUnconfirmedLocalSeed = true;
  }

  private async flushLocalUpdates(): Promise<void> {
    if (this.destroyed || this.readOnly || !this._serverConfirmed) return;
    const hasChanges =
      this.pendingLocalUpdates.length > 0 ||
      (this.needsVectorCatchup && this.hasLocalEdits);
    if (!hasChanges) return;

    const chunks = this.pendingLocalUpdates;
    this.pendingLocalUpdates = [];

    // Use state-vector diff when catching up after join/reconnect/replaced-seed so NO local clock is ever skipped!
    let payloadBytes: Uint8Array;
    if (this.needsVectorCatchup || this.hasUnsyncedLocalClock) {
      payloadBytes = this.serverStateVector
        ? Y.encodeStateAsUpdate(this.doc, this.serverStateVector)
        : Y.encodeStateAsUpdate(this.doc);
      if (payloadBytes.length <= 2 && chunks.length === 0) {
        this.needsVectorCatchup = false;
        this.hasLocalEdits = false;
        return;
      }
    } else {
      if (chunks.length === 0) return;
      payloadBytes = chunks.length === 1 ? chunks[0] : Y.mergeUpdates(chunks);
    }

    const ok = await this.client.sendTeamspaceYjs?.({
      type: 'yjs:update',
      path: this.notePath,
      update: uint8ArrayToBase64(payloadBytes),
    });
    if (ok) {
      if (!this.destroyed) {
        this.serverStateVector = Y.encodeStateVector(this.doc);
        this.needsVectorCatchup = false;
        this.hasUnsyncedLocalClock = false;
        if (this.pendingLocalUpdates.length === 0) {
          this.hasLocalEdits = false;
        }
      }
    } else if (!this.destroyed) {
      this.needsVectorCatchup = true;
      if (chunks.length > 0) {
        this.pendingLocalUpdates.unshift(...chunks);
      }
    }
  }

  private handleLocalAwarenessUpdate = (
    _changes: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown
  ): void => {
    if (this.destroyed || origin === 'remote') return;
    this.scheduleAwarenessBroadcast();
  };

  private scheduleAwarenessBroadcast(): void {
    if (this.destroyed || this.awarenessTimer !== null) return;
    this.awarenessTimer = window.setTimeout(() => {
      this.awarenessTimer = null;
      if (this.destroyed) return;
      try {
        const encoded = encodeAwarenessUpdate(this.awareness, [this.doc.clientID]);
        void this.client.sendTeamspaceYjs?.({
          type: 'yjs:awareness',
          path: this.notePath,
          update: uint8ArrayToBase64(encoded),
        });
      } catch {
        // ignore encoding errors on teardown
      }
    }, 120);
  }

  private handleIncomingEvent = (event: TeamspaceYjsIncomingEvent): void => {
    if (this.destroyed) return;

    if (event.type === 'yjs:ws-reconnected') {
      this.hasUnsyncedLocalClock = true;
      if (this.pendingLocalUpdates.length > 0 || this.hasLocalEdits) {
        this.needsVectorCatchup = true;
      }
      void this.joinRoom();
      return;
    }

    const eventPath = event.path
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .normalize('NFC');
    if (eventPath !== this.notePath) return;

    if (event.type === 'yjs:sync') {
      if (this.offlineSeedTimer !== null) {
        window.clearTimeout(this.offlineSeedTimer);
        this.offlineSeedTimer = null;
      }
      this._serverConfirmed = true;
      this.pendingSeedBaseHash = null;
      this.initialized = true;
      try {
        const bytes = base64ToUint8Array(event.state);
        const nextServerVector = Y.encodeStateVectorFromUpdate(bytes);
        this.serverStateVector = nextServerVector;
        const serverSVMap = Y.decodeStateVector(nextServerVector);
        const serverHasOurClient = serverSVMap.has(this.doc.clientID);

        this._applyingRemote = true;
        try {
          const frag = this.doc.getXmlFragment('default');
          // Guard against CRDT content duplication: ONLY if our local Y.Doc was populated
          // by an unconfirmed local seed (lost concurrent yjs:seed race or offline fallback)
          // and the server does not include our clientID, clear that unconfirmed seed first.
          // Never clear content that came from a previous yjs:sync on WS reconnect!
          if (!serverHasOurClient && this.hasUnconfirmedLocalSeed) {
            if (frag.length > 0) {
              this.doc.transact(() => {
                frag.delete(0, frag.length);
              }, 'remote-sync');
              this.hasUnsyncedLocalClock = true;
            }
            if (!this.hasLocalEdits) {
              this.pendingLocalUpdates = [];
              this.needsVectorCatchup = false;
            } else {
              this.needsVectorCatchup = true;
            }
          } else {
            this.needsVectorCatchup =
              this.pendingLocalUpdates.length > 0 || this.hasLocalEdits;
          }

          Y.applyUpdate(this.doc, bytes, 'remote-sync');
        } finally {
          this._applyingRemote = false;
        }
        this.hasUnconfirmedLocalSeed = false;
        this.onRemoteUpdate?.('sync');
      } catch {
        // ignore malformed frame
      }
      if (!this.readOnly && this.pendingLocalUpdates.length > 0) {
        void this.flushLocalUpdates();
      }
      // Share our cursor after sync
      this.scheduleAwarenessBroadcast();
      return;
    }

    if (event.type === 'yjs:seed-needed') {
      if (this.offlineSeedTimer !== null) {
        window.clearTimeout(this.offlineSeedTimer);
        this.offlineSeedTimer = null;
      }
      this._serverConfirmed = true;
      this.pendingSeedBaseHash = event.baseHash || '';
      this.initialized = true;
      this.onSeedNeeded();
      return;
    }

    if (event.type === 'yjs:update') {
      this._serverConfirmed = true;
      this.initialized = true;
      try {
        const bytes = base64ToUint8Array(event.update);
        this._applyingRemote = true;
        try {
          Y.applyUpdate(this.doc, bytes, 'remote');
        } finally {
          this._applyingRemote = false;
        }
        this.onRemoteUpdate?.('update');
      } catch {
        // ignore malformed frame
      }
      return;
    }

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
        }
      });
      if (staleClientIds.length > 0) {
        removeAwarenessStates(this.awareness, staleClientIds, 'remote');
      }
    }
  };

  public destroy(): void {
    if (this.destroyed) return;
    if (
      !this.readOnly &&
      (this.pendingLocalUpdates.length > 0 ||
        (this.needsVectorCatchup && this.hasLocalEdits))
    ) {
      void this.flushLocalUpdates();
    }
    this.destroyed = true;

    if (this.updateFlushTimer !== null) {
      window.clearTimeout(this.updateFlushTimer);
      this.updateFlushTimer = null;
    }
    if (this.awarenessTimer !== null) {
      window.clearTimeout(this.awarenessTimer);
      this.awarenessTimer = null;
    }
    if (this.offlineSeedTimer !== null) {
      window.clearTimeout(this.offlineSeedTimer);
      this.offlineSeedTimer = null;
    }

    this.unsubscribeEvent?.();
    this.unsubscribeEvent = null;

    void this.client.sendTeamspaceYjs?.({
      type: 'yjs:leave',
      path: this.notePath,
    });

    this.doc.off('update', this.handleLocalDocUpdate);
    this.awareness.off('update', this.handleLocalAwarenessUpdate);
    this.awareness.destroy();
    this.doc.destroy();
  }
}

import { describe, expect, it } from 'vitest';
import type {
  KalemAPI,
  TeamspaceYjsIncomingEvent,
  TeamspaceYjsOutgoingMessage,
} from '../shared/types';
import {
  CanvasPresenceProvider,
  type CanvasRemotePeer,
} from '../src/lib/canvasPresenceProvider';

interface MockPeerSocket {
  userId: string;
  yjsPath?: string;
  listeners: Set<(event: TeamspaceYjsIncomingEvent) => void>;
}

function createMockTeamspaceBus() {
  const sockets = new Set<MockPeerSocket>();

  function createClient(userId: string): {
    client: KalemAPI;
    socket: MockPeerSocket;
    emit: (ev: TeamspaceYjsIncomingEvent) => void;
  } {
    const socket: MockPeerSocket = {
      userId,
      listeners: new Set(),
    };
    sockets.add(socket);

    const emit = (ev: TeamspaceYjsIncomingEvent) => {
      for (const fn of socket.listeners) {
        fn(ev);
      }
    };

    const client = {
      sendTeamspaceYjs: async (msg: TeamspaceYjsOutgoingMessage) => {
        if (msg.type === 'yjs:join') {
          socket.yjsPath = msg.path;
          return true;
        }
        if (msg.type === 'yjs:leave') {
          const leftPath = socket.yjsPath;
          if (leftPath && (!msg.path || msg.path === leftPath)) {
            socket.yjsPath = undefined;
            for (const other of sockets) {
              if (other === socket || other.yjsPath !== leftPath) continue;
              for (const fn of other.listeners) {
                fn({ type: 'yjs:peer-left', path: leftPath, userId });
              }
            }
          }
          return true;
        }
        if (msg.type === 'yjs:awareness') {
          for (const other of sockets) {
            if (other === socket || other.yjsPath !== msg.path) continue;
            for (const fn of other.listeners) {
              fn({
                type: 'yjs:awareness',
                path: msg.path,
                update: msg.update,
                userId,
              });
            }
          }
          return true;
        }
        return true;
      },
      onTeamspaceYjsEvent: (cb: (event: TeamspaceYjsIncomingEvent) => void) => {
        socket.listeners.add(cb);
        return () => {
          socket.listeners.delete(cb);
        };
      },
    } as unknown as KalemAPI;

    return { client, socket, emit };
  }

  return { createClient };
}

const flush = () => new Promise((r) => setTimeout(r, 25));

describe('CanvasPresenceProvider (Live Multiuser Cursors & Selections)', () => {
  it('syncs world-space cursors and selections between peers on the same canvas', async () => {
    const bus = createMockTeamspaceBus();
    const aliceConn = bus.createClient('user-alice');
    const bobConn = bus.createClient('user-bob');

    let aliceRemote: CanvasRemotePeer[] = [];
    let bobRemote: CanvasRemotePeer[] = [];

    const alice = new CanvasPresenceProvider({
      client: aliceConn.client,
      canvasPath: 'Mimari.canvas',
      user: { userId: 'user-alice', name: 'Alice', color: 'terracotta' },
      throttleMs: 5,
      onPeersChange: (p) => {
        aliceRemote = p;
      },
    });

    await flush();

    // Alice moves cursor BEFORE Bob joins
    alice.setCursor({ x: 320, y: 180 });
    alice.setSelection(['node-1', 'node-2'], 'select');
    await flush();

    // Bob joins the same canvas later -> should immediately discover Alice via reciprocal intro
    const bob = new CanvasPresenceProvider({
      client: bobConn.client,
      canvasPath: 'Mimari.canvas',
      user: { userId: 'user-bob', name: 'Bob', color: 'sage' },
      throttleMs: 5,
      onPeersChange: (p) => {
        bobRemote = p;
      },
    });

    await flush();

    expect(aliceRemote).toHaveLength(1);
    expect(aliceRemote[0]).toMatchObject({
      userId: 'user-bob',
      name: 'Bob',
      color: '#5E9B7B',
      cursor: null,
    });

    expect(bobRemote).toHaveLength(1);
    expect(bobRemote[0]).toMatchObject({
      userId: 'user-alice',
      name: 'Alice',
      color: '#D97757',
      cursor: { x: 320, y: 180 },
      selectedNodeIds: ['node-1', 'node-2'],
    });

    // Bob moves cursor -> Alice receives exact coordinates
    bob.setCursor({ x: -125.4, y: 492.8 });
    await flush();
    expect(aliceRemote[0].cursor).toEqual({ x: -125.4, y: 492.8 });

    // Bob leaves viewport -> cursor becomes null
    bob.setCursor(null);
    await flush();
    expect(aliceRemote[0].cursor).toBeNull();

    // Bob closes canvas -> Alice immediately removes Bob
    bob.destroy();
    await flush();
    expect(aliceRemote).toHaveLength(0);

    alice.destroy();
  });

  it('ignores events for different canvases and rejoins on WebSocket reconnect', async () => {
    const bus = createMockTeamspaceBus();
    const aliceConn = bus.createClient('user-alice');
    const charlieConn = bus.createClient('user-charlie');

    let aliceRemote: CanvasRemotePeer[] = [];

    const alice = new CanvasPresenceProvider({
      client: aliceConn.client,
      canvasPath: 'BoardA.canvas',
      user: { userId: 'user-alice', name: 'Alice', color: 'indigo' },
      throttleMs: 5,
      onPeersChange: (p) => {
        aliceRemote = p;
      },
    });

    const charlie = new CanvasPresenceProvider({
      client: charlieConn.client,
      canvasPath: 'BoardB.canvas',
      user: { userId: 'user-charlie', name: 'Charlie', color: 'amber' },
      throttleMs: 5,
      onPeersChange: () => {},
    });

    await flush();
    charlie.setCursor({ x: 100, y: 100 });
    await flush();
    expect(aliceRemote).toHaveLength(0);

    // Simulate WS reconnect on Alice -> should re-join BoardA.canvas cleanly
    aliceConn.socket.yjsPath = undefined;
    aliceConn.emit({ type: 'yjs:ws-reconnected' });
    await flush();
    expect(aliceConn.socket.yjsPath).toBe('BoardA.canvas');

    alice.destroy();
    charlie.destroy();
  });
});

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import * as Y from 'yjs';
import type {
  KalemAPI,
  TeamspaceYjsIncomingEvent,
  TeamspaceYjsOutgoingMessage,
} from '../shared/types';
import {
  resolveCollaboratorHex,
  TeamspaceYjsProvider,
} from '../src/lib/yjsCollabProvider';
import { formatEditedAgo, formatEditedTooltip } from '../src/lib/timeFormat';
import { isSafeTrashableVaultPath } from '../electron/teamspaceService';

function createMockCollabClient() {
  const sent: TeamspaceYjsOutgoingMessage[] = [];
  const listeners = new Set<(ev: TeamspaceYjsIncomingEvent) => void>();

  const client = {
    sendTeamspaceYjs: vi.fn(async (msg: TeamspaceYjsOutgoingMessage) => {
      sent.push(msg);
      return true;
    }),
    onTeamspaceYjsEvent: vi.fn((cb: (ev: TeamspaceYjsIncomingEvent) => void) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    }),
  } as unknown as KalemAPI;

  const emit = (ev: TeamspaceYjsIncomingEvent) => {
    for (const cb of listeners) cb(ev);
  };

  return { client, sent, emit };
}

describe('Free-Tier Realtime Yjs Collaboration Provider', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Provide minimal window timers in node vitest environment
    if (typeof (globalThis as unknown as { window?: unknown }).window === 'undefined') {
      (globalThis as unknown as { window: unknown }).window = globalThis;
    }
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves named member palette colors and raw hex values cleanly', () => {
    expect(resolveCollaboratorHex('terracotta')).toBe('#D97757');
    expect(resolveCollaboratorHex('sage')).toBe('#5E9B7B');
    expect(resolveCollaboratorHex('#112233')).toBe('#112233');
    expect(resolveCollaboratorHex(undefined)).toBe('#D97757');
  });

  it('performs atomic single-winner seed without broadcasting intermediate deltas', async () => {
    const { client, sent, emit } = createMockCollabClient();
    let seeded = false;

    const provider = new TeamspaceYjsProvider({
      client,
      notePath: 'Notes/Roadmap.md',
      user: { userId: 'usr_a', name: 'Alice', color: 'terracotta' },
      onSeedNeeded: () => {
        seeded = true;
        provider.runSeedTransaction(() => {
          const text = provider.doc.getText('content');
          text.insert(0, 'Initial Roadmap');
        });
      },
    });

    // Joined immediately on mount
    expect(sent[0]).toEqual({ type: 'yjs:join', path: 'Notes/Roadmap.md' });

    // Server asks for seed
    emit({ type: 'yjs:seed-needed', path: 'Notes/Roadmap.md', baseHash: 'abc123' });
    expect(seeded).toBe(true);

    // Must send yjs:seed and MUST NOT send a duplicate yjs:update
    const seedMsg = sent.find((m) => m.type === 'yjs:seed');
    expect(seedMsg).toBeDefined();
    expect(seedMsg?.type === 'yjs:seed' && seedMsg.baseHash).toBe('abc123');

    vi.advanceTimersByTime(300);
    expect(sent.filter((m) => m.type === 'yjs:update').length).toBe(0);

    provider.destroy();
    expect(sent[sent.length - 1]).toEqual({
      type: 'yjs:leave',
      path: 'Notes/Roadmap.md',
    });
  });

  it('batches rapid local keystrokes every 100ms and converges two concurrent peers cleanly', async () => {
    const peerA = createMockCollabClient();
    const peerB = createMockCollabClient();

    // Wire a miniature in-memory DO relay between peerA and peerB
    const relay = (
      from: 'A' | 'B',
      msg: TeamspaceYjsOutgoingMessage
    ) => {
      const target = from === 'A' ? peerB : peerA;
      if (msg.type === 'yjs:update') {
        target.emit({
          type: 'yjs:update',
          path: msg.path,
          update: msg.update,
          actorUserId: from === 'A' ? 'usr_a' : 'usr_b',
        });
      } else if (msg.type === 'yjs:awareness') {
        target.emit({
          type: 'yjs:awareness',
          path: msg.path,
          update: msg.update,
          userId: from === 'A' ? 'usr_a' : 'usr_b',
        });
      }
    };

    const origSendA = peerA.client.sendTeamspaceYjs!;
    peerA.client.sendTeamspaceYjs = vi.fn(async (msg) => {
      await origSendA(msg);
      relay('A', msg);
      return true;
    });
    const origSendB = peerB.client.sendTeamspaceYjs!;
    peerB.client.sendTeamspaceYjs = vi.fn(async (msg) => {
      await origSendB(msg);
      relay('B', msg);
      return true;
    });

    const provA = new TeamspaceYjsProvider({
      client: peerA.client,
      notePath: 'Spec.md',
      user: { userId: 'usr_a', name: 'Alice', color: 'terracotta' },
      onSeedNeeded: () => {
        provA.runSeedTransaction(() => {});
      },
    });
    const provB = new TeamspaceYjsProvider({
      client: peerB.client,
      notePath: 'Spec.md',
      user: { userId: 'usr_b', name: 'Bob', color: 'sage' },
      onSeedNeeded: () => {},
    });

    // Server confirms both peers (Peer A seeds, Peer B receives sync; simulate Peer B having a pre-sync local clock 0 edit too!)
    peerA.emit({ type: 'yjs:seed-needed', path: 'Spec.md', baseHash: 'h0' });
    const seedMsg = peerA.sent.find((m) => m.type === 'yjs:seed');
    expect(seedMsg && seedMsg.type === 'yjs:seed').toBe(true);
    peerB.emit({
      type: 'yjs:sync',
      path: 'Spec.md',
      state: seedMsg && seedMsg.type === 'yjs:seed' ? seedMsg.state : '',
    });

    // Peer A types 5 separate characters rapidly within 100ms
    const textA = provA.doc.getText('body');
    textA.insert(0, 'H');
    textA.insert(1, 'e');
    textA.insert(2, 'l');
    textA.insert(3, 'l');
    textA.insert(4, 'o');

    // Peer B concurrently inserts text at the same time
    const textB = provB.doc.getText('body');
    textB.insert(0, 'World ');

    // Advance past 100ms batch flush -> only ONE merged yjs:update per peer!
    await vi.advanceTimersByTimeAsync(120);

    expect(peerA.sent.filter((m) => m.type === 'yjs:update').length).toBe(1);
    expect(peerB.sent.filter((m) => m.type === 'yjs:update').length).toBe(1);

    // Both peers converge to the EXACT same merged string with zero data loss
    const finalA = provA.doc.getText('body').toString();
    const finalB = provB.doc.getText('body').toString();
    expect(finalA).toBe(finalB);
    expect(finalA).toContain('Hello');
    expect(finalA).toContain('World ');

    // Awareness cursor propagated & cleared on peer-left
    await vi.advanceTimersByTimeAsync(150);
    expect(provA.awareness.getStates().size).toBe(2);
    peerA.emit({ type: 'yjs:peer-left', path: 'Spec.md', userId: 'usr_b' });
    expect(provA.awareness.getStates().size).toBe(1);

    provA.destroy();
    provB.destroy();
  });

  it('blocks outgoing updates in readOnly viewer mode while still receiving live updates and re-joining on reconnect', () => {
    const { client, sent, emit } = createMockCollabClient();
    let remoteCount = 0;

    const viewer = new TeamspaceYjsProvider({
      client,
      notePath: 'Readonly.md',
      user: { userId: 'usr_v', name: 'Viewer', color: 'slate' },
      readOnly: true,
      onSeedNeeded: () => {},
      onRemoteUpdate: () => {
        remoteCount += 1;
      },
    });

    // Local write attempt must NOT emit yjs:update
    viewer.doc.getText('body').insert(0, 'blocked');
    vi.advanceTimersByTime(200);
    expect(sent.filter((m) => m.type === 'yjs:update').length).toBe(0);

    // Remote editor state sync still applies cleanly
    const remoteDoc = new Y.Doc();
    remoteDoc.getText('body').insert(0, 'Live from editor');
    const stateB64 = Buffer.from(Y.encodeStateAsUpdate(remoteDoc)).toString('base64');
    emit({ type: 'yjs:sync', path: 'Readonly.md', state: stateB64 });

    expect(remoteCount).toBe(1);
    expect(viewer.doc.getText('body').toString()).toContain('Live from editor');

    // WebSocket reconnect triggers automatic yjs:join
    const joinsBefore = sent.filter((m) => m.type === 'yjs:join').length;
    emit({ type: 'yjs:ws-reconnected' });
    const joinsAfter = sent.filter((m) => m.type === 'yjs:join').length;
    expect(joinsAfter).toBe(joinsBefore + 1);

    remoteDoc.destroy();
    viewer.destroy();
  });

  it('formats Notion-style "Edited X ago" labels and tooltips accurately in EN and TR', () => {
    const now = new Date('2026-12-14T15:00:00Z').getTime();

    expect(formatEditedAgo(now - 15_000, now, 'en')).toBe('Edited just now');
    expect(formatEditedAgo(now - 15_000, now, 'tr')).toBe('Az önce düzenlendi');

    expect(formatEditedAgo(now - 5 * 60_000, now, 'en')).toBe('Edited 5m ago');
    expect(formatEditedAgo(now - 5 * 60_000, now, 'tr')).toBe('5 dk önce düzenlendi');

    expect(formatEditedAgo(now - 15 * 3600_000, now, 'en')).toBe('Edited 15h ago');
    expect(formatEditedAgo(now - 15 * 3600_000, now, 'tr')).toBe('15 sa önce düzenlendi');

    expect(formatEditedAgo(now - 3 * 86400_000, now, 'en')).toBe('Edited 3d ago');
    expect(formatEditedAgo(now - 3 * 86400_000, now, 'tr')).toBe('3 gün önce düzenlendi');

    // Older than 7 days falls back to short calendar date
    const tenDaysAgo = now - 10 * 86400_000;
    expect(formatEditedAgo(tenDaysAgo, now, 'en')).toMatch(/^Edited /);
    expect(formatEditedAgo(tenDaysAgo, now, 'tr')).toMatch(/^Düzenleme: /);

    // Tooltip includes optional last editor handle
    expect(formatEditedTooltip(now, 'en', 'uluc')).toContain('@uluc');
    expect(formatEditedTooltip(now, 'tr', '@uluc')).toContain('Son düzenleme:');
    expect(formatEditedTooltip(now, 'tr', '@uluc')).toContain('@uluc');
  });

  it('guards protected directories in isSafeTrashableVaultPath', () => {
    const protectedDirs = [
      '/Users/alice',
      '/Users/alice/Documents',
      '/Users/alice/Desktop',
      '/Users/alice/Downloads',
      '/Users/alice/Documents/ActiveVault',
    ];
    expect(isSafeTrashableVaultPath('/', protectedDirs)).toBe(false);
    expect(isSafeTrashableVaultPath('/Users', protectedDirs)).toBe(false);
    expect(isSafeTrashableVaultPath('/Users/alice', protectedDirs)).toBe(false);
    expect(isSafeTrashableVaultPath('/Users/alice/Documents', protectedDirs)).toBe(false);
    expect(isSafeTrashableVaultPath('/Users/alice/Desktop', protectedDirs)).toBe(false);
    expect(isSafeTrashableVaultPath('/Users/alice/Documents/ActiveVault', protectedDirs)).toBe(false);
    expect(isSafeTrashableVaultPath('/Users/alice/Documents/OldVault', protectedDirs)).toBe(true);
    expect(isSafeTrashableVaultPath('/Users/alice/Desktop/Acme', protectedDirs)).toBe(true);
  });
});

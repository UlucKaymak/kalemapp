import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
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
import {
  applyRemoteSyncFiles,
  isSafeTrashableVaultPath,
  sha256Utf8,
} from '../electron/teamspaceService';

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

  it('never doubles content or emits yjs:update across repeated page enter/exit cycles', async () => {
    // Authoritative server doc with one paragraph in XmlFragment('default')
    const serverDoc = new Y.Doc();
    const serverFrag = serverDoc.getXmlFragment('default');
    const p = new Y.XmlElement('paragraph');
    p.insert(0, [new Y.XmlText('Merhaba Kalemlique')]);
    serverFrag.insert(0, [p]);

    for (let cycle = 0; cycle < 5; cycle += 1) {
      const { client, sent, emit } = createMockCollabClient();
      const provider = new TeamspaceYjsProvider({
        client,
        notePath: 'Notlar/Plan.md',
        user: { userId: `usr_${cycle}`, name: `User ${cycle}`, color: 'terracotta' },
        onSeedNeeded: () => {},
      });

      // Even if something tries to call runExternalReplace before yjs:sync, it must be ignored!
      provider.runExternalReplace(() => {
        const dup = new Y.XmlElement('paragraph');
        dup.insert(0, [new Y.XmlText('Merhaba Kalemlique')]);
        provider.doc.getXmlFragment('default').insert(0, [dup]);
      });

      const serverStateB64 = Buffer.from(Y.encodeStateAsUpdate(serverDoc)).toString('base64');
      emit({ type: 'yjs:sync', path: 'Notlar/Plan.md', state: serverStateB64 });

      const frag = provider.doc.getXmlFragment('default');
      expect(frag.length).toBe(1);
      expect(frag.toString()).toBe('<paragraph>Merhaba Kalemlique</paragraph>');

      // Exit page -> MUST NOT send any yjs:update
      provider.destroy();
      const updates = sent.filter((m) => m.type === 'yjs:update');
      expect(updates.length).toBe(0);
    }

    serverDoc.destroy();
  });

  it('replaces unconfirmed local seed cleanly on late yjs:sync (offline fallback & concurrent seed race) without doubling', async () => {
    // Authoritative server state seeded by Peer A
    const serverDoc = new Y.Doc();
    const pA = new Y.XmlElement('paragraph');
    pA.insert(0, [new Y.XmlText('Ortak Sayfa')]);
    serverDoc.getXmlFragment('default').insert(0, [pA]);
    const serverStateB64 = Buffer.from(Y.encodeStateAsUpdate(serverDoc)).toString('base64');

    // Peer B joins, receives yjs:seed-needed concurrently, populates its own local doc, then loses race and gets yjs:sync
    const peerB = createMockCollabClient();
    const provB = new TeamspaceYjsProvider({
      client: peerB.client,
      notePath: 'Ortak.md',
      user: { userId: 'usr_b', name: 'Bob', color: 'sage' },
      onSeedNeeded: () => {
        provB.runSeedTransaction(() => {
          const pB = new Y.XmlElement('paragraph');
          pB.insert(0, [new Y.XmlText('Ortak Sayfa')]);
          provB.doc.getXmlFragment('default').insert(0, [pB]);
        });
      },
    });

    peerB.emit({ type: 'yjs:seed-needed', path: 'Ortak.md', baseHash: 'h1' });
    expect(provB.doc.getXmlFragment('default').length).toBe(1);

    // Server replies with Peer A's authoritative state because Peer A won the seed race
    peerB.emit({ type: 'yjs:sync', path: 'Ortak.md', state: serverStateB64 });

    // Peer B must have 1x content, NOT 2x!
    expect(provB.doc.getXmlFragment('default').length).toBe(1);
    expect(provB.doc.getXmlFragment('default').toString()).toBe(
      '<paragraph>Ortak Sayfa</paragraph>'
    );

    // Now Peer B actually types a second paragraph -> must sync cleanly onto serverDoc with ZERO doubling or clock gap!
    const p2 = new Y.XmlElement('paragraph');
    p2.insert(0, [new Y.XmlText('Yeni Satır')]);
    provB.doc.getXmlFragment('default').insert(1, [p2]);

    await vi.advanceTimersByTimeAsync(150);
    const updateMsgs = peerB.sent.filter((m) => m.type === 'yjs:update');
    expect(updateMsgs.length).toBe(1);
    const updateBytes = Buffer.from(
      updateMsgs[0].type === 'yjs:update' ? updateMsgs[0].update : '',
      'base64'
    );
    Y.applyUpdate(serverDoc, updateBytes);

    expect(serverDoc.getXmlFragment('default').length).toBe(2);
    expect(serverDoc.getXmlFragment('default').toString()).toBe(
      '<paragraph>Ortak Sayfa</paragraph><paragraph>Yeni Satır</paragraph>'
    );

    provB.destroy();
    serverDoc.destroy();
  });

  it('sets isApplyingRemote synchronously during yjs:sync and yjs:update so editors never schedule spurious disk saves', () => {
    const { client, emit } = createMockCollabClient();
    const observedFlags: boolean[] = [];

    const provider = new TeamspaceYjsProvider({
      client,
      notePath: 'SyncFlag.md',
      user: { userId: 'usr_a', name: 'Alice', color: 'terracotta' },
      onSeedNeeded: () => {},
    });

    provider.doc.on('update', () => {
      observedFlags.push(provider.isApplyingRemote);
    });

    const remoteDoc = new Y.Doc();
    remoteDoc.getText('body').insert(0, 'Hello');
    emit({
      type: 'yjs:sync',
      path: 'SyncFlag.md',
      state: Buffer.from(Y.encodeStateAsUpdate(remoteDoc)).toString('base64'),
    });
    expect(provider.isApplyingRemote).toBe(false);

    const delta = Y.encodeStateAsUpdate(remoteDoc, Y.encodeStateVector(provider.doc));
    remoteDoc.getText('body').insert(5, ' World');
    const delta2 = Y.encodeStateAsUpdate(remoteDoc, Y.encodeStateVector(provider.doc));
    emit({
      type: 'yjs:update',
      path: 'SyncFlag.md',
      update: Buffer.from(delta2).toString('base64'),
    });

    expect(delta.length).toBeGreaterThan(0);
    expect(observedFlags).toEqual([true, true]);
    expect(provider.isApplyingRemote).toBe(false);

    remoteDoc.destroy();
    provider.destroy();
  });

  it('never forks duplicate (Conflict ...) pages for Yjs-managed notes or Turkish NFC/NFD paths', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-sync-test-'));
    try {
      const nfcName = 'Görevler.md'.normalize('NFC');
      const nfdName = 'Görevler.md'.normalize('NFD');
      const absFile = path.join(tmpDir, nfcName);

      const initial = '---\nlast_edited_by: alice\n---\nMerhaba';
      const localEdited = '---\nlast_edited_by: bob\n---\nMerhaba';
      const remoteYjs = '---\nlast_edited_by: alice\n---\nMerhaba dünya';

      await fs.writeFile(absFile, localEdited, 'utf8');
      const baseHashes = { [nfdName]: sha256Utf8(initial) };

      // 1. Incoming Yjs canonical snapshot -> must NOT create a (Conflict ...) duplicate file
      const resYjs = await applyRemoteSyncFiles(
        tmpDir,
        [
          {
            path: nfcName,
            content: remoteYjs,
            hash: sha256Utf8(remoteYjs),
            rev: 2,
            updatedBy: 'usr_a',
            updatedAt: Date.now(),
            deleted: false,
            source: 'yjs',
          },
        ],
        baseHashes
      );
      expect(resYjs.conflicts).toEqual([]);
      expect(resYjs.updatedHashes[nfcName]).toBe(sha256Utf8(remoteYjs));

      // 2. Incoming update while path is in skipConflictPaths (active Yjs session) -> must NOT create conflict copy
      await fs.writeFile(absFile, localEdited, 'utf8');
      const resActive = await applyRemoteSyncFiles(
        tmpDir,
        [
          {
            path: nfcName,
            content: remoteYjs + '!',
            hash: sha256Utf8(remoteYjs + '!'),
            rev: 3,
            updatedBy: 'usr_a',
            updatedAt: Date.now(),
            deleted: false,
          },
        ],
        resYjs.updatedHashes,
        { skipConflictPaths: new Set([nfcName]) }
      );
      expect(resActive.conflicts).toEqual([]);

      const filesOnDisk = await fs.readdir(tmpDir);
      expect(filesOnDisk.length).toBe(1);

      // 3. Live WS push (even without source:'yjs' or skipConflictPaths) & remote delete/rename must NEVER fork Conflict pages
      await fs.writeFile(absFile, localEdited, 'utf8');
      const resLiveWs = await applyRemoteSyncFiles(
        tmpDir,
        [
          {
            path: nfcName,
            content: remoteYjs + '!!',
            hash: sha256Utf8(remoteYjs + '!!'),
            rev: 4,
            updatedBy: 'usr_a',
            updatedAt: Date.now(),
            deleted: false,
          },
        ],
        resActive.updatedHashes,
        { fromLiveWs: true }
      );
      expect(resLiveWs.conflicts).toEqual([]);

      // 4. Remote delete (e.g. peer renamed page) must NOT leave behind a ghost Conflict duplicate
      await fs.writeFile(absFile, localEdited, 'utf8');
      const resDel = await applyRemoteSyncFiles(
        tmpDir,
        [
          {
            path: nfcName,
            content: '',
            hash: 'deleted',
            rev: 5,
            updatedBy: 'usr_a',
            updatedAt: Date.now(),
            deleted: true,
          },
        ],
        resLiveWs.updatedHashes
      );
      expect(resDel.conflicts).toEqual([]);
      expect((await fs.readdir(tmpDir)).length).toBe(0);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('normalizes Turkish NFD/NFC paths and preserves content on WebSocket reconnect yjs:sync', () => {
    const nfdPath = 'Kalemlique için yapılacaklar.md'.normalize('NFD');
    const nfcPath = 'Kalemlique için yapılacaklar.md'.normalize('NFC');
    const { client, emit } = createMockCollabClient();

    const provider = new TeamspaceYjsProvider({
      client,
      notePath: nfdPath,
      user: { userId: 'usr_a', name: 'Alice', color: 'terracotta' },
      onSeedNeeded: () => {},
    });

    const serverDoc = new Y.Doc();
    const p = new Y.XmlElement('paragraph');
    p.insert(0, [new Y.XmlText('İçerik korunmalı')]);
    serverDoc.getXmlFragment('default').insert(0, [p]);
    const stateB64 = Buffer.from(Y.encodeStateAsUpdate(serverDoc)).toString('base64');

    // First sync with NFC path matches NFD notePath
    emit({ type: 'yjs:sync', path: nfcPath, state: stateB64 });
    expect(provider.doc.getXmlFragment('default').toString()).toBe(
      '<paragraph>İçerik korunmalı</paragraph>'
    );

    // Reconnect sends yjs:sync again -> must NOT wipe or double the document!
    emit({ type: 'yjs:ws-reconnected' });
    emit({ type: 'yjs:sync', path: nfcPath, state: stateB64 });
    expect(provider.doc.getXmlFragment('default').length).toBe(1);
    expect(provider.doc.getXmlFragment('default').toString()).toBe(
      '<paragraph>İçerik korunmalı</paragraph>'
    );

    provider.destroy();
    serverDoc.destroy();
  });
});

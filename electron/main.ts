import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  net,
  protocol,
  safeStorage,
  session,
  shell,
  systemPreferences,
} from 'electron';
import chokidar, { type FSWatcher } from 'chokidar';
import WsClient from 'ws';
import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { slugifyHandle } from '../shared/frontmatter';
import { buildApplicationMenu } from './appMenu';
import { GoogleCalendarService } from './googleCalendarService';
import { GoogleDriveService } from './googleDriveService';
import {
  loadCachedAppIcon,
  persistAndApplyOsAppIcon,
  resetOsAppIcon,
} from './osAppIcon';
import {
  acceptCloudInviteRemote,
  AUTH_SESSION_TOKEN_SECRET_KEY,
  checkAuthUsernameRemote,
  createCloudInviteRemote,
  DEFAULT_AUTH_API_URL,
  fetchAuthMeRemote,
  logoutAuthRemote,
  normalizeAuthApiUrl,
  requestAuthOtpRemote,
  updateAuthProfileRemote,
  verifyAuthOtpRemote,
} from './authService';
import {
  addRemoteTeamspaceMemberById,
  applyRemoteSyncFiles,
  authenticateEd25519WithHomeserver,
  collectVaultSyncFiles,
  createRemoteTeamspace,
  createRemoteTeamspaceInvite,
  decodeRecoveryInput,
  deleteRemoteSpaceMember,
  deleteRemoteTeamspace,
  deriveEd25519FromSeed,
  ED25519_MNEMONIC_SECRET_KEY,
  ED25519_SEED_SECRET_KEY,
  encodeSeedAsPhrase24,
  fetchRemoteChanges,
  fetchRemoteSnapshot,
  fetchRemoteSpaceDetails,
  generateSeedPhrase12,
  HOMESERVER_TOKENS_SECRET_KEY,
  isConflictCopyPath,
  isSafeTrashableVaultPath,
  joinRemoteTeamspace,
  listRemoteTeamspaceInvites,
  listRemoteTeamspaces,
  mergeRemoteMembersIntoLocalVault,
  pushRemoteFiles,
  readVaultSyncState,
  type RemoteSyncedFile,
  revokeRemoteTeamspaceInvite,
  sha256Utf8,
  syncVaultAssets,
  updateRemoteIdentityProfile,
  updateRemoteSpaceMember,
  updateRemoteTeamspaceSettings,
  writeVaultSyncState,
} from './teamspaceService';
import {
  DEFAULT_HOMESERVER_URL,
  deriveUserDiscriminator,
  hostToWsUrl,
  isPrivateVaultPath,
  parseTeamspaceAddress,
} from '../shared/teamspace';
import {
  applyGitHubUpdate,
  checkForGitHubUpdates,
  getAppBuildInfo,
  GITHUB_TOKEN_SECRET_KEY,
  launchPreparedInPlaceUpdate,
  type PreparedInPlaceUpdate,
} from './updaterService';
import type {
  AuthProfileUpdatePayload,
  AuthState,
  AuthUser,
  CreateMemberPayload,
  DatabaseConfig,
  DeviceIdentityInfo,
  EmbeddedBuildMeta,
  ExternalOpenTarget,
  InviteMemberPayload,
  JoinTeamspaceResult,
  LocalUserProfile,
  MemberPermissionRole,
  NoteFrontmatter,
  ResolvedLocale,
  SaveUserProfilePayload,
  ServerlessTeamspaceSummary,
  TeamConfig,
  TeamspacePeer,
  TeamspaceSyncStatus,
  TeamspaceYjsIncomingEvent,
  TeamspaceYjsOutgoingMessage,
  TitleBarOverlayConfig,
  UpdateApplyOptions,
  UpdateChannel,
  UpdateMemberPayload,
  VaultKind,
  VaultProfile,
  WindowMenuCommand,
} from '../shared/types';
import {
  importFilesIntoVault,
  type ImportFileKind,
} from './importers';
import {
  classifyOpenTargetPath,
  extractDeepLinksFromArgv,
  extractOpenPathsFromArgv,
  fromExternalId,
  isExternalId,
  readExternalCanvas,
  readExternalNote,
  resolveContainingVault,
  toExternalId,
  writeExternalCanvas,
  writeExternalNote,
  writeExternalNoteRaw,
} from './openWith';
import {
  acceptTeamInvite,
  clearVaultCache,
  createCanvas,
  createDatabase,
  createFolder,
  createMember,
  createNote,
  createUnresolvedBaseRecord,
  deleteCanvas,
  deleteDatabase,
  deleteFolder,
  deleteMember,
  deleteNote,
  deleteUnresolvedBaseRecord,
  ensureBootstrapOwner,
  ensureStarterVault,
  getInkSidecarRelPath,
  importExternalPaths,
  inviteMemberByEmail,
  listMembers,
  materializeBaseRecord,
  moveCanvas,
  moveDatabase,
  moveFolder,
  moveNote,
  ACTION_BUTTONS_REL_PATH,
  readActionButtonsFile,
  readCanvas,
  readInk,
  readNote,
  readTeamConfig,
  renameCanvas,
  renameDatabase,
  renameFolder,
  renameNote,
  requestJoinTeam,
  resolveSafeAssetAbsPath,
  saveAssetBuffer,
  cleanupUnusedAssets,
  scanVault,
  syncUserProfileToVaultMembers,
  updateDatabaseConfig,
  updateMember,
  updateUnresolvedBaseRecord,
  writeCanvas,
  deleteVaultFile,
  moveVaultFile,
  readVaultTextFile,
  renameVaultFile,
  writeVaultTextFile,
  writeActionButtonsFile,
  writeInk,
  writeMembersBase,
  writeNote,
  writeNoteRaw,
  writeTeamConfig,
} from './vaultService';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'kalem-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
  {
    scheme: 'terracota-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let activeVaultPath = '';
let activeVaultKind: VaultKind = 'personal';
let activeLocale: ResolvedLocale = 'en';
let vaultWatcher: FSWatcher | null = null;
let watchDebounceTimer: NodeJS.Timeout | null = null;
let suppressWatcherUntil = 0;
let teamspaceSyncTimer: NodeJS.Timeout | null = null;
let teamspacePushTimer: NodeJS.Timeout | null = null;
let teamspaceSyncInFlight = false;
let teamspaceSyncQueued: {
  pushAllLocal?: boolean;
  includeMembers?: boolean;
  includeAssets?: boolean;
} | null = null;
let teamspaceLastError: string | undefined;
let teamspaceWs: WsClient | null = null;
let teamspaceWsSpaceId = '';
let teamspaceWsConnected = false;
let teamspaceWsReconnectTimer: NodeJS.Timeout | null = null;
let teamspaceWsPingTimer: NodeJS.Timeout | null = null;
let teamspaceWsRetryAttempt = 0;
let teamspacePeers: TeamspacePeer[] = [];
let teamspaceConflictCount = 0;
let teamspaceActiveNoteId: string | undefined;
let approvedSpacesSyncInFlight = false;
let lastApprovedSpacesCheckAt = 0;
let lastFullReconcileAt = 0;
let wsPushSeq = 0;
const pendingSyncPushes = new Map<string, { deleted: boolean; source?: 'yjs' }>();
const activeYjsPaths = new Set<string>();
const recentlyLeftYjsPaths = new Map<string, number>();
let syncStateLockChain: Promise<void> = Promise.resolve();

function getYjsManagedPaths(): Set<string> {
  const now = Date.now();
  const out = new Set<string>(activeYjsPaths);
  for (const [p, leftAt] of recentlyLeftYjsPaths.entries()) {
    if (now - leftAt <= 15_000) {
      out.add(p);
    } else {
      recentlyLeftYjsPaths.delete(p);
    }
  }
  return out;
}

function withSyncStateLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = syncStateLockChain.then(fn, fn);
  syncStateLockChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function normalizeTeamspacePath(relPath: string): string {
  return relPath.replace(/\\/g, '/').replace(/^\/+/, '').normalize('NFC');
}
const pendingWsPushAcks = new Map<
  string,
  {
    vaultPath: string;
    ops: Array<{ path: string; content?: string; deleted?: boolean; source?: 'yjs' | 'ws' }>;
    timer: NodeJS.Timeout;
  }
>();
let rendererReadyForOpenTargets = false;
const pendingOsPaths: string[] = [];
const pendingDeepLinks: string[] = [];
const authorizedExternalFiles = new Set<string>();

interface AppConfig {
  vaultPath?: string;
  vaultKind?: VaultKind;
  recentVaults?: VaultProfile[];
  dismissedSpaceIds?: string[];
  authApiUrl?: string;
  cachedAuthUser?: AuthUser | null;
}

function getConfigPath(): string {
  return path.join(app.getPath('userData'), 'kalem-config.json');
}

function getLegacyConfigPaths(): string[] {
  return [
    path.join(app.getPath('appData'), 'Kalem', 'kalem-config.json'),
    path.join(app.getPath('appData'), 'kalem', 'kalem-config.json'),
    path.join(app.getPath('userData'), 'terracota-config.json'),
    path.join(app.getPath('appData'), 'Terracota', 'terracota-config.json'),
    path.join(app.getPath('appData'), 'terracota', 'terracota-config.json'),
  ];
}

function getSecretsPath(): string {
  return path.join(app.getPath('userData'), 'kalem-secrets.json');
}

function getUserProfilePath(): string {
  return path.join(app.getPath('userData'), 'user-profile.json');
}

async function readStoredLocalUserProfile(): Promise<LocalUserProfile | null> {
  const profilePath = getUserProfilePath();
  const legacyProfilePaths = [
    path.join(app.getPath('appData'), 'Kalem', 'user-profile.json'),
    path.join(app.getPath('appData'), 'kalem', 'user-profile.json'),
  ];
  for (const candidatePath of [profilePath, ...legacyProfilePaths]) {
    try {
      const raw = await fs.readFile(candidatePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LocalUserProfile>;
      if (parsed.userId && parsed.displayName?.trim() && parsed.username?.trim()) {
        return {
          userId: parsed.userId,
          username: slugifyHandle(parsed.username) || 'user',
          displayName: parsed.displayName.trim(),
          email:
            typeof parsed.email === 'string' && parsed.email.trim()
              ? parsed.email.trim()
              : undefined,
          title:
            typeof parsed.title === 'string' && parsed.title.trim()
              ? parsed.title.trim()
              : undefined,
          color:
            typeof parsed.color === 'string' && parsed.color.trim()
              ? parsed.color.trim()
              : 'terracotta',
          avatar:
            typeof parsed.avatar === 'string' && parsed.avatar.trim()
              ? parsed.avatar.trim()
              : undefined,
          createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
          updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
        };
      }
    } catch {
      // try next
    }
  }
  return null;
}

async function getOrCreateLocalUserProfile(): Promise<LocalUserProfile> {
  const stored = await readStoredLocalUserProfile();
  if (stored) return stored;
  const now = Date.now();
  return {
    userId: '',
    username: 'kalemquill',
    displayName: 'Kalem Quill',
    color: 'terracotta',
    createdAt: now,
    updatedAt: now,
  };
}

async function saveLocalUserProfile(
  payload: SaveUserProfilePayload
): Promise<LocalUserProfile> {
  const { seed } = await getOrCreateEd25519Seed();
  const derived = deriveEd25519FromSeed(seed);
  const current = await readStoredLocalUserProfile();
  const displayName = payload.displayName.trim() || current?.displayName || 'Kalem Quill';
  const username =
    slugifyHandle(payload.username?.trim() || displayName) || current?.username || 'kalemquill';
  const now = Date.now();
  const next: LocalUserProfile = {
    userId: derived.userId,
    username,
    displayName,
    email:
      payload.email !== undefined
        ? payload.email.trim() || undefined
        : current?.email,
    title:
      payload.title !== undefined
        ? payload.title.trim() || undefined
        : current?.title,
    color:
      payload.color !== undefined && payload.color.trim()
        ? payload.color.trim()
        : current?.color || 'terracotta',
    avatar:
      payload.avatar !== undefined
        ? payload.avatar.trim() || undefined
        : current?.avatar,
    createdAt: current?.createdAt || now,
    updatedAt: now,
  };
  const profilePath = getUserProfilePath();
  await fs.mkdir(path.dirname(profilePath), { recursive: true });
  await fs.writeFile(profilePath, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

function getLegacySecretsPaths(): string[] {
  return [
    path.join(app.getPath('appData'), 'Kalem', 'kalem-secrets.json'),
    path.join(app.getPath('appData'), 'kalem', 'kalem-secrets.json'),
    path.join(app.getPath('userData'), 'terracota-secrets.json'),
    path.join(app.getPath('appData'), 'Terracota', 'terracota-secrets.json'),
    path.join(app.getPath('appData'), 'terracota', 'terracota-secrets.json'),
  ];
}

async function loadConfig(): Promise<AppConfig> {
  for (const cfgPath of [getConfigPath(), ...getLegacyConfigPaths()]) {
    try {
      const raw = await fs.readFile(cfgPath, 'utf8');
      return JSON.parse(raw) as AppConfig;
    } catch {
      // try next
    }
  }
  return {};
}

async function saveConfig(config: AppConfig): Promise<void> {
  await fs.mkdir(path.dirname(getConfigPath()), { recursive: true });
  await fs.writeFile(getConfigPath(), JSON.stringify(config, null, 2), 'utf8');
}

async function recordVaultProfile(
  vaultPath: string,
  kind?: VaultKind,
  options?: { setAsActive?: boolean; preferredName?: string }
): Promise<VaultProfile[]> {
  const cfg = await loadConfig();
  const existing = Array.isArray(cfg.recentVaults) ? cfg.recentVaults : [];
  const prev = existing.find((p) => p.path === vaultPath);
  const resolvedKind: VaultKind = kind ?? prev?.kind ?? 'personal';
  const setAsActive = options?.setAsActive !== false;
  const profile: VaultProfile = {
    id: `${resolvedKind}:${vaultPath}`,
    name:
      prev?.name ||
      options?.preferredName?.trim() ||
      path.basename(vaultPath) ||
      'Kalemlique Vault',
    kind: resolvedKind,
    path: vaultPath,
    ...(prev?.teamId ? { teamId: prev.teamId } : {}),
    ...(prev?.favoriteNoteIds && prev.favoriteNoteIds.length > 0
      ? { favoriteNoteIds: prev.favoriteNoteIds }
      : prev?.pinnedNoteIds && prev.pinnedNoteIds.length > 0
        ? { favoriteNoteIds: prev.pinnedNoteIds }
        : prev?.homeNoteId
          ? { favoriteNoteIds: [prev.homeNoteId] }
          : {}),
    lastOpenedAt: setAsActive ? Date.now() : prev?.lastOpenedAt || Date.now(),
  };
  const nextRecent = setAsActive
    ? [profile, ...existing.filter((p) => p.path !== vaultPath)].slice(0, 20)
    : existing.some((p) => p.path === vaultPath)
      ? existing.map((p) => (p.path === vaultPath ? profile : p))
      : [...existing, profile].slice(0, 20);

  await saveConfig({
    ...cfg,
    ...(setAsActive ? { vaultPath, vaultKind: resolvedKind } : {}),
    recentVaults: nextRecent,
  });

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('vault:profiles-changed', nextRecent);
  }
  return nextRecent;
}

async function loadSecretsMap(): Promise<Record<string, string>> {
  for (const secPath of [getSecretsPath(), ...getLegacySecretsPaths()]) {
    try {
      const raw = await fs.readFile(secPath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      // try next
    }
  }
  return {};
}

async function saveSecretsMap(map: Record<string, string>): Promise<void> {
  await fs.mkdir(path.dirname(getSecretsPath()), { recursive: true });
  await fs.writeFile(getSecretsPath(), JSON.stringify(map, null, 2), 'utf8');
}

async function readSecretValue(key: string): Promise<string | null> {
  if (!key || !safeStorage.isEncryptionAvailable()) return null;
  const map = await loadSecretsMap();
  const encrypted = map[key];
  if (!encrypted) return null;
  try {
    return safeStorage.decryptString(Buffer.from(encrypted, 'base64'));
  } catch {
    return null;
  }
}

async function writeSecretValue(key: string, value: string): Promise<boolean> {
  if (!key || !safeStorage.isEncryptionAvailable()) return false;
  const encrypted = safeStorage.encryptString(value).toString('base64');
  const map = await loadSecretsMap();
  map[key] = encrypted;
  await saveSecretsMap(map);
  return true;
}

async function deleteSecretValue(key: string): Promise<boolean> {
  if (!key) return false;
  const map = await loadSecretsMap();
  if (!(key in map)) return true;
  delete map[key];
  await saveSecretsMap(map);
  return true;
}

async function getResolvedAuthApiUrl(): Promise<string> {
  const envUrl = process.env.KALEMLIQUE_AUTH_URL?.trim();
  if (envUrl) {
    const parsed = normalizeAuthApiUrl(envUrl);
    if (parsed.ok) return parsed.url;
  }
  const cfg = await loadConfig();
  if (cfg.authApiUrl) {
    const parsed = normalizeAuthApiUrl(cfg.authApiUrl);
    if (parsed.ok) return parsed.url;
  }
  return DEFAULT_HOMESERVER_URL || DEFAULT_AUTH_API_URL;
}

function getFallbackSeedFilePath(): string {
  return path.join(app.getPath('userData'), 'device-ed25519.key');
}

function getFallbackMnemonicFilePath(): string {
  return path.join(app.getPath('userData'), 'device-ed25519.mnemonic');
}

async function saveEd25519Seed(seed: Buffer, mnemonic?: string): Promise<boolean> {
  if (safeStorage.isEncryptionAvailable()) {
    await writeSecretValue(ED25519_SEED_SECRET_KEY, seed.toString('base64url'));
    if (mnemonic) {
      await writeSecretValue(ED25519_MNEMONIC_SECRET_KEY, mnemonic);
    } else {
      await deleteSecretValue(ED25519_MNEMONIC_SECRET_KEY);
    }
    return true;
  }
  const fallbackPath = getFallbackSeedFilePath();
  await fs.mkdir(path.dirname(fallbackPath), { recursive: true });
  await fs.writeFile(fallbackPath, seed.toString('base64url'), {
    encoding: 'utf8',
    mode: 0o600,
  });
  const mnemonicPath = getFallbackMnemonicFilePath();
  if (mnemonic) {
    await fs.writeFile(mnemonicPath, mnemonic, {
      encoding: 'utf8',
      mode: 0o600,
    });
  } else {
    await fs.unlink(mnemonicPath).catch(() => {});
  }
  return true;
}

async function getOrCreateEd25519Seed(): Promise<{
  seed: Buffer;
  mnemonic: string;
  wordCount: 12 | 24;
  keychainProtected: boolean;
}> {
  const keychainProtected = safeStorage.isEncryptionAvailable();

  // 1. Prefer stored BIP-39 Seed Phrase (12 words for all new/restored identities)
  const storedMnemonic = keychainProtected
    ? await readSecretValue(ED25519_MNEMONIC_SECRET_KEY)
    : await fs.readFile(getFallbackMnemonicFilePath(), 'utf8').catch(() => null);
  if (storedMnemonic) {
    const decoded = decodeRecoveryInput(storedMnemonic);
    if (decoded) {
      return {
        seed: decoded.seed,
        mnemonic: decoded.mnemonic,
        wordCount: decoded.wordCount,
        keychainProtected,
      };
    }
  }

  // 2. Check for legacy raw 32-byte seed without a stored mnemonic
  const storedRawSeed = keychainProtected
    ? await readSecretValue(ED25519_SEED_SECRET_KEY)
    : await fs.readFile(getFallbackSeedFilePath(), 'utf8').catch(() => null);
  if (storedRawSeed) {
    const buf = Buffer.from(storedRawSeed.trim(), 'base64url');
    if (buf.length === 32) {
      // If completely unconnected to any homeserver or Teamspace, upgrade seamlessly to a 12-word phrase
      const tokens = await loadHomeserverTokens();
      const cfg = await loadConfig();
      const hasTeamVault = Array.isArray(cfg.recentVaults)
        ? cfg.recentVaults.some((v) => v.kind === 'team')
        : false;
      if (Object.keys(tokens).length === 0 && !hasTeamVault) {
        const fresh = generateSeedPhrase12();
        await saveEd25519Seed(fresh.seed, fresh.phrase);
        return {
          seed: fresh.seed,
          mnemonic: fresh.phrase,
          wordCount: 12,
          keychainProtected,
        };
      }
      // Existing connected Teamspace identity -> preserve seed losslessly as 24-word BIP-39
      const phrase24 = encodeSeedAsPhrase24(buf);
      return {
        seed: buf,
        mnemonic: phrase24,
        wordCount: 24,
        keychainProtected,
      };
    }
  }

  // 3. Brand new device -> generate fresh 12-word BIP-39 Seed Phrase
  const fresh = generateSeedPhrase12();
  await saveEd25519Seed(fresh.seed, fresh.phrase);
  return {
    seed: fresh.seed,
    mnemonic: fresh.phrase,
    wordCount: 12,
    keychainProtected,
  };
}

async function loadHomeserverTokens(): Promise<Record<string, string>> {
  const raw = await readSecretValue(HOMESERVER_TOKENS_SECRET_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function saveHomeserverTokens(map: Record<string, string>): Promise<void> {
  await writeSecretValue(HOMESERVER_TOKENS_SECRET_KEY, JSON.stringify(map));
}

async function ensureEd25519Profile(): Promise<{
  profile: LocalUserProfile;
  hasStoredProfile: boolean;
  seed: Buffer;
  mnemonic: string;
  wordCount: 12 | 24;
  publicKey: string;
  keychainProtected: boolean;
}> {
  const { seed, mnemonic, wordCount, keychainProtected } = await getOrCreateEd25519Seed();
  const derived = deriveEd25519FromSeed(seed);
  const stored = await readStoredLocalUserProfile();
  if (!stored) {
    const now = Date.now();
    return {
      profile: {
        userId: derived.userId,
        username: 'kalemquill',
        displayName: 'Kalem Quill',
        color: 'terracotta',
        createdAt: now,
        updatedAt: now,
      },
      hasStoredProfile: false,
      seed,
      mnemonic,
      wordCount,
      publicKey: derived.publicKey,
      keychainProtected,
    };
  }
  if (stored.userId !== derived.userId) {
    const prevId = stored.userId;
    const updated: LocalUserProfile = {
      ...stored,
      userId: derived.userId,
      updatedAt: Date.now(),
    };
    const profilePath = getUserProfilePath();
    await fs.mkdir(path.dirname(profilePath), { recursive: true });
    await fs.writeFile(profilePath, JSON.stringify(updated, null, 2), 'utf8');
    if (activeVaultPath) {
      try {
        suppressWatchBriefly();
        await syncUserProfileToVaultMembers(activeVaultPath, updated, prevId);
      } catch {
        // non-fatal
      }
    }
    return {
      profile: updated,
      hasStoredProfile: true,
      seed,
      mnemonic,
      wordCount,
      publicKey: derived.publicKey,
      keychainProtected,
    };
  }
  return {
    profile: stored,
    hasStoredProfile: true,
    seed,
    mnemonic,
    wordCount,
    publicKey: derived.publicKey,
    keychainProtected,
  };
}

async function ensureHomeserverToken(
  apiUrl: string,
  forceRefresh = false
): Promise<{ ok: boolean; token?: string; error?: string }> {
  const cleanUrl = apiUrl.replace(/\/+$/, '');
  const tokens = await loadHomeserverTokens();
  if (!forceRefresh && tokens[cleanUrl]) {
    return { ok: true, token: tokens[cleanUrl] };
  }
  const { profile, seed } = await ensureEd25519Profile();
  const deviceName = `${os.hostname()} (${process.platform})`;
  const authRes = await authenticateEd25519WithHomeserver(
    cleanUrl,
    seed,
    profile,
    deviceName
  );
  if (!authRes.ok || !authRes.token) {
    return { ok: false, error: authRes.error || 'Could not authenticate with homeserver.' };
  }
  tokens[cleanUrl] = authRes.token;
  await saveHomeserverTokens(tokens);
  return { ok: true, token: authRes.token };
}

async function getActiveSpaceContext(): Promise<{
  spaceId: string;
  apiUrl: string;
  host: string;
  teamConfig: TeamConfig;
} | null> {
  if (!activeVaultPath || activeVaultKind !== 'team') return null;
  const teamConfig = await readTeamConfig(activeVaultPath, activeLocale);
  if (!teamConfig.enabled || !teamConfig.spaceId) return null;
  const parsed = parseTeamspaceAddress(teamConfig.spaceId);
  if (!parsed) return null;
  return {
    spaceId: parsed.spaceId,
    apiUrl: teamConfig.homeserverUrl || parsed.apiUrl,
    host: parsed.host,
    teamConfig,
  };
}

function emitTeamspaceStatus(status: TeamspaceSyncStatus): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('teamspace:status-changed', status);
  }
}

function emitTeamspaceYjsEvent(event: TeamspaceYjsIncomingEvent): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('teamspace:yjs-event', event);
  }
}

function clearPendingWsPushAcks(requeue = false): void {
  for (const [, entry] of pendingWsPushAcks.entries()) {
    clearTimeout(entry.timer);
    if (requeue) {
      for (const op of entry.ops) {
        if (!pendingSyncPushes.has(op.path)) {
          pendingSyncPushes.set(op.path, {
            deleted: Boolean(op.deleted),
            source: op.source === 'yjs' ? 'yjs' : undefined,
          });
        }
      }
    }
  }
  pendingWsPushAcks.clear();
}

function disconnectTeamspaceWebSocket(): void {
  if (teamspaceWsReconnectTimer) {
    clearTimeout(teamspaceWsReconnectTimer);
    teamspaceWsReconnectTimer = null;
  }
  if (teamspaceWsPingTimer) {
    clearInterval(teamspaceWsPingTimer);
    teamspaceWsPingTimer = null;
  }
  clearPendingWsPushAcks(true);
  activeYjsPaths.clear();
  recentlyLeftYjsPaths.clear();
  teamspaceWsConnected = false;
  teamspaceWsSpaceId = '';
  teamspacePeers = [];
  if (teamspaceWs) {
    try {
      teamspaceWs.close();
    } catch {
      // ignore
    }
    teamspaceWs = null;
  }
}

/**
 * Applies inline files pushed over WebSocket directly to local disk with ZERO HTTP calls.
 */
async function applyInlineWsFiles(
  rev: number,
  files: RemoteSyncedFile[]
): Promise<void> {
  if (!activeVaultPath || activeVaultKind !== 'team' || files.length === 0) return;
  const targetVault = activeVaultPath;
  try {
    const applied = await withSyncStateLock(async () => {
      const syncState = await readVaultSyncState(targetVault);
      const nextHashes = { ...syncState.lastSyncedHashes };
      const yjsManaged = getYjsManagedPaths();
      // Skip overwriting a local Markdown file that has an in-flight local push queued on this client
      const filesToApply: RemoteSyncedFile[] = [];
      for (const f of files) {
        const cleanPath = normalizeTeamspacePath(f.path);
        const isMdOrYjs =
          /\.(md|markdown)$/i.test(cleanPath) ||
          f.source === 'yjs' ||
          yjsManaged.has(cleanPath);
        if (!f.deleted && isMdOrYjs && pendingSyncPushes.has(cleanPath)) {
          nextHashes[cleanPath] = f.hash || sha256Utf8(f.content);
          continue;
        }
        filesToApply.push(f);
      }
      suppressWatchBriefly(700);
      const res = await applyRemoteSyncFiles(targetVault, filesToApply, nextHashes, {
        skipConflictPaths: yjsManaged,
        fromLiveWs: true,
      });
      if (res.conflicts.length > 0) {
        teamspaceConflictCount += res.conflicts.length;
        // Keep any local conflict backup strictly local — NEVER auto-push conflict copies back to teammates!
      }
      await writeVaultSyncState(targetVault, {
        ...syncState,
        lastSyncedHashes: res.updatedHashes,
        updatedAt: Date.now(),
      });
      return res;
    });

    const now = Date.now();
    const cur = await getActiveSpaceContext();
    if (cur && activeVaultPath && path.resolve(activeVaultPath) === path.resolve(targetVault)) {
      const nextRev = Math.max(cur.teamConfig.lastSyncedRev || 0, rev);
      suppressWatchBriefly(400);
      await writeTeamConfig(
        targetVault,
        { lastSyncedRev: nextRev, lastSyncedAt: now },
        activeLocale
      );
      emitTeamspaceStatus({
        connected: true,
        wsConnected: teamspaceWsConnected,
        spaceId: cur.spaceId,
        host: cur.host,
        rev: nextRev,
        syncing: teamspaceSyncInFlight,
        lastSyncedAt: now,
        conflictCount: teamspaceConflictCount,
        peers: teamspacePeers,
        error: teamspaceLastError,
      });
    }

    if (applied.changed > 0 && mainWindow && !mainWindow.isDestroyed()) {
      clearVaultCache(targetVault);
      mainWindow.webContents.send(
        'vault:changed',
        files.map((f) => f.path)
      );
    }
  } catch {
    // Fallback to HTTP pull if inline apply fails
    void syncActiveTeamspace({ includeMembers: false, includeAssets: false });
  }
}

async function handleWsPushAck(msg: Record<string, unknown>): Promise<void> {
  const requestId = typeof msg.requestId === 'string' ? msg.requestId : '';
  const pending = requestId ? pendingWsPushAcks.get(requestId) : undefined;
  if (!pending) return;
  pendingWsPushAcks.delete(requestId);
  clearTimeout(pending.timer);

  if (!msg.ok) {
    // Re-queue and fall back to HTTP sync (e.g. token refresh or permission update)
    for (const op of pending.ops) {
      if (!pendingSyncPushes.has(op.path)) {
        pendingSyncPushes.set(op.path, {
          deleted: Boolean(op.deleted),
          source: op.source === 'yjs' ? 'yjs' : undefined,
        });
      }
    }
    void syncActiveTeamspace({ includeMembers: false, includeAssets: false });
    return;
  }

  try {
    await withSyncStateLock(async () => {
      const syncState = await readVaultSyncState(pending.vaultPath);
      const nextHashes = { ...syncState.lastSyncedHashes };
      const nextPending = { ...syncState.pendingPushes };
      for (const op of pending.ops) {
        const cleanPath = normalizeTeamspacePath(op.path);
        if (op.deleted) {
          delete nextHashes[cleanPath];
        } else if (typeof op.content === 'string') {
          nextHashes[cleanPath] = sha256Utf8(op.content);
        }
        if (!pendingSyncPushes.has(cleanPath)) {
          delete nextPending[cleanPath];
        }
      }
      await writeVaultSyncState(pending.vaultPath, {
        ...syncState,
        lastSyncedHashes: nextHashes,
        pendingPushes: nextPending,
        updatedAt: Date.now(),
      });
    });

    const cur = await getActiveSpaceContext();
    if (cur && activeVaultPath && path.resolve(activeVaultPath) === path.resolve(pending.vaultPath)) {
      const serverRev = typeof msg.rev === 'number' ? msg.rev : cur.teamConfig.lastSyncedRev || 0;
      const nextRev = Math.max(cur.teamConfig.lastSyncedRev || 0, serverRev);
      const now = Date.now();
      suppressWatchBriefly(400);
      await writeTeamConfig(
        pending.vaultPath,
        { lastSyncedRev: nextRev, lastSyncedAt: now },
        activeLocale
      );
      teamspaceLastError = undefined;
      emitTeamspaceStatus({
        connected: true,
        wsConnected: teamspaceWsConnected,
        spaceId: cur.spaceId,
        host: cur.host,
        rev: nextRev,
        syncing: teamspaceSyncInFlight,
        lastSyncedAt: now,
        conflictCount: teamspaceConflictCount,
        peers: teamspacePeers,
      });
    }
  } catch {
    // non-fatal
  }
}

/**
 * Fast-path realtime push: sends queued file edits straight over the open WebSocket
 * (0 HTTP requests, ~150ms end-to-end latency, 20 incoming WS msgs = 1 DO request).
 * Falls back cleanly to HTTP `syncActiveTeamspace()` if WS is disconnected or batch is large.
 */
async function flushTeamspacePushes(): Promise<void> {
  if (activeVaultKind !== 'team' || !activeVaultPath) return;
  if (pendingSyncPushes.size === 0) return;

  if (
    !teamspaceWs ||
    !teamspaceWsConnected ||
    teamspaceWs.readyState !== 1 ||
    teamspaceSyncInFlight
  ) {
    void syncActiveTeamspace({ includeMembers: false, includeAssets: false });
    return;
  }

  const targetVault = activeVaultPath;
  const queuedEntries = Array.from(pendingSyncPushes.entries());
  pendingSyncPushes.clear();

  const ops: Array<{
    path: string;
    content?: string;
    deleted?: boolean;
    source?: 'yjs' | 'ws';
  }> = [];
  let totalBytes = 0;

  for (const [relPath, meta] of queuedEntries) {
    if (meta.deleted) {
      ops.push({ path: relPath, deleted: true, source: 'ws' });
      totalBytes += relPath.length + 32;
    } else {
      try {
        const abs = resolveSafeAssetAbsPath(targetVault, relPath);
        const content = await fs.readFile(abs, 'utf8');
        ops.push({
          path: relPath,
          content,
          source: meta.source === 'yjs' ? 'yjs' : 'ws',
        });
        totalBytes += content.length + relPath.length + 64;
      } catch {
        ops.push({ path: relPath, deleted: true, source: 'ws' });
      }
    }
  }

  if (ops.length === 0) return;

  // Large batch -> fall back to HTTP POST /push
  if (totalBytes > 240_000 || !teamspaceWs || teamspaceWs.readyState !== 1) {
    for (const [relPath, meta] of queuedEntries) {
      if (!pendingSyncPushes.has(relPath)) pendingSyncPushes.set(relPath, meta);
    }
    void syncActiveTeamspace({ includeMembers: false, includeAssets: false });
    return;
  }

  const requestId = `ws_${Date.now()}_${++wsPushSeq}`;
  const timer = setTimeout(() => {
    const expired = pendingWsPushAcks.get(requestId);
    if (!expired) return;
    pendingWsPushAcks.delete(requestId);
    for (const op of expired.ops) {
      if (!pendingSyncPushes.has(op.path)) {
        pendingSyncPushes.set(op.path, {
          deleted: Boolean(op.deleted),
          source: op.source === 'yjs' ? 'yjs' : undefined,
        });
      }
    }
    void syncActiveTeamspace({ includeMembers: false, includeAssets: false });
  }, 5_000);

  pendingWsPushAcks.set(requestId, { vaultPath: targetVault, ops, timer });
  try {
    teamspaceWs.send(
      JSON.stringify({
        type: 'sync:push',
        requestId,
        operations: ops,
      })
    );
  } catch {
    clearTimeout(timer);
    pendingWsPushAcks.delete(requestId);
    for (const [relPath, meta] of queuedEntries) {
      if (!pendingSyncPushes.has(relPath)) pendingSyncPushes.set(relPath, meta);
    }
    void syncActiveTeamspace({ includeMembers: false, includeAssets: false });
  }
}

async function connectTeamspaceWebSocket(): Promise<void> {
  const ctx = await getActiveSpaceContext();
  if (!ctx) {
    disconnectTeamspaceWebSocket();
    return;
  }
  if (
    teamspaceWs &&
    teamspaceWsSpaceId === ctx.spaceId &&
    (teamspaceWsConnected || teamspaceWs.readyState === WsClient.CONNECTING)
  ) {
    return;
  }
  if (teamspaceWs && teamspaceWsSpaceId !== ctx.spaceId) {
    disconnectTeamspaceWebSocket();
  }

  const tokenRes = await ensureHomeserverToken(ctx.apiUrl);
  if (!tokenRes.ok || !tokenRes.token) return;

  const wsEndpoint = `${hostToWsUrl(ctx.host)}/v1/spaces/${encodeURIComponent(ctx.spaceId)}/ws?token=${encodeURIComponent(tokenRes.token)}`;
  const targetSpaceId = ctx.spaceId;
  const targetHost = ctx.host;
  try {
    const ws = new WsClient(wsEndpoint);
    teamspaceWs = ws;
    teamspaceWsSpaceId = targetSpaceId;

    ws.on('open', () => {
      if (teamspaceWs !== ws) return;
      teamspaceWsConnected = true;
      teamspaceWsRetryAttempt = 0;

      // Zero-cost edge keepalive: Cloudflare Hibernation auto-responds 'pong' with 0 DO wakeups / 0 requests
      if (teamspaceWsPingTimer) clearInterval(teamspaceWsPingTimer);
      teamspaceWsPingTimer = setInterval(() => {
        if (teamspaceWs === ws && ws.readyState === WsClient.OPEN) {
          try {
            ws.send('ping');
          } catch {
            // ignore
          }
        }
      }, 25_000);

      if (teamspaceActiveNoteId) {
        try {
          ws.send(
            JSON.stringify({
              type: 'presence:update',
              activeNoteId: teamspaceActiveNoteId,
            })
          );
        } catch {
          // ignore
        }
      }

      // Notify open Yjs editors to re-join their live room
      emitTeamspaceYjsEvent({ type: 'yjs:ws-reconnected' });

      // Flush any offline edits queued while disconnected
      if (pendingSyncPushes.size > 0) {
        void flushTeamspacePushes();
      }

      void getActiveSpaceContext().then((cur) => {
        if (!cur) return;
        emitTeamspaceStatus({
          connected: true,
          wsConnected: true,
          spaceId: cur.spaceId,
          host: cur.host,
          rev: cur.teamConfig.lastSyncedRev || 0,
          syncing: teamspaceSyncInFlight,
          lastSyncedAt: cur.teamConfig.lastSyncedAt,
          conflictCount: teamspaceConflictCount,
          peers: teamspacePeers,
          error: teamspaceLastError,
        });
      });
    });

    ws.on('message', (data) => {
      if (teamspaceWs !== ws) return;
      const rawData = typeof data === 'string' ? data : data.toString('utf8');
      if (rawData === 'pong' || !rawData) return;

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData) as Record<string, unknown>;
      } catch {
        return;
      }

      if (Array.isArray(msg.peers)) {
        teamspacePeers = (msg.peers as TeamspacePeer[]).filter(
          (p) => p && typeof p.userId === 'string'
        );
        void getActiveSpaceContext().then((cur) => {
          if (!cur) return;
          emitTeamspaceStatus({
            connected: true,
            wsConnected: teamspaceWsConnected,
            spaceId: cur.spaceId,
            host: cur.host,
            rev: cur.teamConfig.lastSyncedRev || 0,
            syncing: teamspaceSyncInFlight,
            lastSyncedAt: cur.teamConfig.lastSyncedAt,
            conflictCount: teamspaceConflictCount,
            peers: teamspacePeers,
            error: teamspaceLastError,
          });
        });
      }

      // Fast-path inline file sync (0 HTTP requests!)
      if (msg.type === 'sync:files' && Array.isArray(msg.files)) {
        const rev = typeof msg.rev === 'number' ? msg.rev : 0;
        void applyInlineWsFiles(rev, msg.files as RemoteSyncedFile[]);
        return;
      }

      // Direct WS push acknowledgment
      if (msg.type === 'sync:ack') {
        void handleWsPushAck(msg);
        return;
      }

      // Live Yjs CRDT & awareness cursor frames -> forward directly to renderer
      if (
        msg.type === 'yjs:sync' ||
        msg.type === 'yjs:seed-needed' ||
        msg.type === 'yjs:update' ||
        msg.type === 'yjs:awareness' ||
        msg.type === 'yjs:peer-left'
      ) {
        emitTeamspaceYjsEvent(msg as unknown as TeamspaceYjsIncomingEvent);
        return;
      }

      if (msg.type === 'sync:changed') {
        void syncActiveTeamspace({ includeMembers: false, includeAssets: false });
        return;
      }

      if (msg.type === 'members:changed') {
        void syncActiveTeamspace({ includeMembers: true, includeAssets: false });
        return;
      }

      if (msg.type === 'asset:changed') {
        void syncActiveTeamspace({ includeMembers: false, includeAssets: true });
        return;
      }

      if (msg.type === 'space:closed') {
        const closedAt =
          typeof msg.closedAt === 'number' ? msg.closedAt : Date.now();
        if (activeVaultPath) {
          suppressWatchBriefly(800);
          void writeTeamConfig(
            activeVaultPath,
            { closedAt },
            activeLocale
          )
            .then(() => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                clearVaultCache(activeVaultPath);
                mainWindow.webContents.send('vault:changed');
              }
            })
            .catch(() => {});
        }
        emitTeamspaceStatus({
          connected: true,
          wsConnected: true,
          rev: 0,
          syncing: false,
          closed: true,
          error:
            activeLocale === 'en'
              ? 'This Teamspace was closed by its owner and will be deleted once all members leave.'
              : 'Bu Teamspace sahibi tarafından kapatıldı; tüm üyeler ayrıldığında silinecek.',
        });
        return;
      }

      if (msg.type === 'space:deleted') {
        const deletedVault = activeVaultPath;
        disconnectTeamspaceWebSocket();
        pendingSyncPushes.clear();
        if (deletedVault) {
          suppressWatchBriefly(800);
          void writeTeamConfig(
            deletedVault,
            {
              spaceId: undefined,
              homeserverUrl: undefined,
              lastSyncedRev: undefined,
              lastSyncedAt: undefined,
            },
            activeLocale
          )
            .then(() => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                clearVaultCache(deletedVault);
                mainWindow.webContents.send('vault:changed');
              }
            })
            .catch(() => {});
        }
        emitTeamspaceStatus({
          connected: false,
          wsConnected: false,
          rev: 0,
          syncing: false,
          peers: [],
          error:
            activeLocale === 'en'
              ? 'This Teamspace was permanently deleted by an Owner. Your local files were kept offline.'
              : 'Bu Teamspace sahip (Owner) tarafından sunucudan kalıcı olarak silindi. Yerel dosyalarınız çevrimdışı korundu.',
        });
        return;
      }

      if (msg.type === 'welcome' && typeof msg.rev === 'number') {
        const serverRev = msg.rev;
        void getActiveSpaceContext().then((cur) => {
          if (!cur) return;
          const localRev = cur.teamConfig.lastSyncedRev || 0;
          if (serverRev > localRev || localRev === 0 || pendingSyncPushes.size > 0) {
            void syncActiveTeamspace({ includeMembers: true, includeAssets: true });
          }
        });
      }
    });

    const handleDrop = () => {
      if (teamspaceWs !== ws) return;
      if (teamspaceWsPingTimer) {
        clearInterval(teamspaceWsPingTimer);
        teamspaceWsPingTimer = null;
      }
      clearPendingWsPushAcks(true);
      teamspaceWs = null;
      teamspaceWsConnected = false;
      teamspacePeers = [];
      emitTeamspaceStatus({
        connected: Boolean(teamspaceLastError === undefined),
        wsConnected: false,
        spaceId: targetSpaceId,
        host: targetHost,
        rev: ctx.teamConfig.lastSyncedRev || 0,
        syncing: teamspaceSyncInFlight,
        lastSyncedAt: ctx.teamConfig.lastSyncedAt,
        conflictCount: teamspaceConflictCount,
        peers: [],
        error: teamspaceLastError,
      });
      const delayMs = Math.min(15_000, 1000 * Math.pow(2, teamspaceWsRetryAttempt));
      teamspaceWsRetryAttempt = Math.min(4, teamspaceWsRetryAttempt + 1);
      if (teamspaceWsReconnectTimer) clearTimeout(teamspaceWsReconnectTimer);
      teamspaceWsReconnectTimer = setTimeout(() => {
        teamspaceWsReconnectTimer = null;
        void connectTeamspaceWebSocket();
      }, delayMs);
    };

    ws.on('close', handleDrop);
    ws.on('error', () => {
      try {
        ws.close();
      } catch {
        // ignore
      }
    });
  } catch {
    teamspaceWsConnected = false;
  }
}

async function syncActiveTeamspace(options?: {
  pushAllLocal?: boolean;
  includeMembers?: boolean;
  includeAssets?: boolean;
}): Promise<TeamspaceSyncStatus> {
  const ctx = await getActiveSpaceContext();
  if (!ctx) {
    disconnectTeamspaceWebSocket();
    const disconnected: TeamspaceSyncStatus = {
      connected: false,
      wsConnected: false,
      rev: 0,
      syncing: false,
      peers: [],
    };
    emitTeamspaceStatus(disconnected);
    return disconnected;
  }
  if (teamspaceSyncInFlight) {
    // Never drop concurrent notifications — queue a follow-up pass with merged flags!
    teamspaceSyncQueued = {
      pushAllLocal: Boolean(teamspaceSyncQueued?.pushAllLocal || options?.pushAllLocal),
      includeMembers: Boolean(
        teamspaceSyncQueued?.includeMembers || options?.includeMembers !== false
      ),
      includeAssets: Boolean(
        teamspaceSyncQueued?.includeAssets || options?.includeAssets !== false
      ),
    };
    return {
      connected: true,
      wsConnected: teamspaceWsConnected,
      spaceId: ctx.spaceId,
      host: ctx.host,
      rev: ctx.teamConfig.lastSyncedRev || 0,
      syncing: true,
      lastSyncedAt: ctx.teamConfig.lastSyncedAt,
      conflictCount: teamspaceConflictCount,
      peers: teamspacePeers,
      error: teamspaceLastError,
    };
  }

  const includeMembers = options?.includeMembers ?? true;
  const includeAssets = options?.includeAssets ?? true;

  teamspaceSyncInFlight = true;
  let currentRev = ctx.teamConfig.lastSyncedRev || 0;
  emitTeamspaceStatus({
    connected: true,
    wsConnected: teamspaceWsConnected,
    spaceId: ctx.spaceId,
    host: ctx.host,
    rev: currentRev,
    syncing: true,
    lastSyncedAt: ctx.teamConfig.lastSyncedAt,
    conflictCount: teamspaceConflictCount,
    peers: teamspacePeers,
    error: teamspaceLastError,
  });

  try {
    let tokenRes = await ensureHomeserverToken(ctx.apiUrl);
    if (!tokenRes.ok || !tokenRes.token) {
      teamspaceLastError = tokenRes.error;
      const errStatus: TeamspaceSyncStatus = {
        connected: false,
        wsConnected: false,
        spaceId: ctx.spaceId,
        host: ctx.host,
        rev: currentRev,
        syncing: false,
        lastSyncedAt: ctx.teamConfig.lastSyncedAt,
        conflictCount: teamspaceConflictCount,
        peers: [],
        error: tokenRes.error,
      };
      emitTeamspaceStatus(errStatus);
      return errStatus;
    }

    const syncState = await readVaultSyncState(activeVaultPath);
    // Merge persisted offline queue into in-memory pendingSyncPushes
    for (const [relPath, meta] of Object.entries(syncState.pendingPushes)) {
      if (!pendingSyncPushes.has(relPath)) {
        pendingSyncPushes.set(relPath, meta);
      }
    }

    // 1. Pull remote changes since currentRev (retry once on 401 with fresh Ed25519 token)
    let changesRes =
      currentRev === 0
        ? await fetchRemoteSnapshot(ctx.apiUrl, tokenRes.token, ctx.spaceId)
        : await fetchRemoteChanges(ctx.apiUrl, tokenRes.token, ctx.spaceId, currentRev);

    if (!changesRes.ok && changesRes.error?.includes('401')) {
      tokenRes = await ensureHomeserverToken(ctx.apiUrl, true);
      if (tokenRes.ok && tokenRes.token) {
        changesRes =
          currentRev === 0
            ? await fetchRemoteSnapshot(ctx.apiUrl, tokenRes.token, ctx.spaceId)
            : await fetchRemoteChanges(ctx.apiUrl, tokenRes.token, ctx.spaceId, currentRev);
      }
    }

    let localFilesTouched = 0;
    const touchedPaths: string[] = [];
    let nextHashes = { ...syncState.lastSyncedHashes };
    if (changesRes.ok) {
      const filesToApply = [...changesRes.files];
      if (currentRev === 0) {
        const remotePathSet = new Set(
          changesRes.files.map((f) => normalizeTeamspacePath(f.path))
        );
        for (const prevPath of Object.keys(nextHashes)) {
          const normPrev = normalizeTeamspacePath(prevPath);
          if (!remotePathSet.has(normPrev) && !pendingSyncPushes.has(normPrev)) {
            filesToApply.push({
              path: normPrev,
              content: '',
              hash: 'deleted',
              rev: changesRes.rev,
              updatedBy: '',
              updatedAt: Date.now(),
              deleted: true,
            });
          }
        }
      }
      if (filesToApply.length > 0) {
        suppressWatchBriefly(900);
        const applied = await applyRemoteSyncFiles(
          activeVaultPath,
          filesToApply,
          nextHashes,
          { skipConflictPaths: getYjsManagedPaths() }
        );
        localFilesTouched += applied.changed;
        if (applied.changed > 0) {
          for (const f of filesToApply) touchedPaths.push(f.path);
        }
        nextHashes = applied.updatedHashes;
        if (applied.conflicts.length > 0) {
          teamspaceConflictCount += applied.conflicts.length;
          // Keep local conflict backups strictly local — never replicate conflict copies across the team!
        }
      }
      if (changesRes.rev > currentRev) {
        currentRev = changesRes.rev;
      }
    }

    // 2. Merge remote member roster & space metadata (only when requested to save Free-Tier quota)
    let canEdit = true;
    let remoteSpacePatch: Partial<TeamConfig> = {};
    if (tokenRes.token && includeMembers) {
      const details = await fetchRemoteSpaceDetails(ctx.apiUrl, tokenRes.token, ctx.spaceId);
      if (details.ok) {
        if (details.space) {
          canEdit = details.space.myPermission !== 'viewer';
          if (details.space.joinPolicy && details.space.joinPolicy !== ctx.teamConfig.joinPolicy) {
            remoteSpacePatch.joinPolicy = details.space.joinPolicy;
          }
          if (details.space.name && details.space.name !== ctx.teamConfig.teamName) {
            remoteSpacePatch.teamName = details.space.name;
          }
          if (
            details.space.closedAt !== undefined &&
            details.space.closedAt !== (ctx.teamConfig.closedAt ?? null)
          ) {
            remoteSpacePatch.closedAt = details.space.closedAt ?? null;
          }
          if (details.space.closedAt) {
            canEdit = false;
          }
        }
        if (details.members && details.members.length > 0) {
          suppressWatchBriefly(900);
          const membersChanged = await mergeRemoteMembersIntoLocalVault(
            activeVaultPath,
            details.members
          );
          if (membersChanged) {
            localFilesTouched += 1;
            touchedPaths.push('.kalem/members.json');
          }
        }
      }
    }

    // 2b. Detect offline local edits (only on full/reconcile passes, not fast text syncs)
    if (
      canEdit &&
      includeMembers &&
      !options?.pushAllLocal &&
      Object.keys(nextHashes).length > 0
    ) {
      const localFiles = await collectVaultSyncFiles(activeVaultPath);
      for (const f of localFiles) {
        if (isConflictCopyPath(f.path)) continue;
        const localHash = sha256Utf8(f.content);
        if (nextHashes[f.path] !== localHash && !pendingSyncPushes.has(f.path)) {
          pendingSyncPushes.set(f.path, { deleted: false });
        }
      }
    }

    // 3. Push any queued or full local files (Editors+ only)
    const remainingPending: Record<string, { deleted: boolean }> = {};
    if (tokenRes.token && canEdit && (options?.pushAllLocal || pendingSyncPushes.size > 0)) {
      const ops: Array<{
        path: string;
        content?: string;
        deleted?: boolean;
        source?: 'yjs' | 'ws' | 'http';
      }> = [];
      const queuedEntries = Array.from(pendingSyncPushes.entries());
      if (options?.pushAllLocal) {
        const allLocal = await collectVaultSyncFiles(activeVaultPath);
        for (const f of allLocal) ops.push({ path: f.path, content: f.content });
        pendingSyncPushes.clear();
      } else {
        pendingSyncPushes.clear();
        for (const [relPath, meta] of queuedEntries) {
          if (meta.deleted) {
            ops.push({ path: relPath, deleted: true });
          } else {
            try {
              const abs = resolveSafeAssetAbsPath(activeVaultPath, relPath);
              const content = await fs.readFile(abs, 'utf8');
              ops.push({
                path: relPath,
                content,
                source: meta.source === 'yjs' ? 'yjs' : 'http',
              });
            } catch {
              ops.push({ path: relPath, deleted: true });
            }
          }
        }
      }
      if (ops.length > 0) {
        const pushRes = await pushRemoteFiles(ctx.apiUrl, tokenRes.token, ctx.spaceId, ops);
        if (pushRes.ok) {
          if (typeof pushRes.rev === 'number' && pushRes.rev > currentRev) {
            currentRev = pushRes.rev;
          }
          for (const op of ops) {
            if (op.deleted) {
              delete nextHashes[op.path];
            } else if (typeof op.content === 'string') {
              nextHashes[op.path] = sha256Utf8(op.content);
            }
          }
        } else {
          // Re-queue failed pushes persistently for next retry
          for (const op of ops) {
            pendingSyncPushes.set(op.path, {
              deleted: Boolean(op.deleted),
              source: op.source === 'yjs' ? 'yjs' : undefined,
            });
            remainingPending[op.path] = { deleted: Boolean(op.deleted) };
          }
        }
      }
    }

    // 4. Bi-directionally sync binary assets (`_assets/` <= 2 MB) only when requested
    let nextAssetHashes = { ...syncState.lastAssetHashes };
    if (tokenRes.token && includeAssets) {
      suppressWatchBriefly(900);
      const assetRes = await syncVaultAssets({
        vaultPath: activeVaultPath,
        apiUrl: ctx.apiUrl,
        token: tokenRes.token,
        spaceId: ctx.spaceId,
        lastAssetHashes: nextAssetHashes,
        canEdit,
      });
      nextAssetHashes = assetRes.assetHashes;
      localFilesTouched += assetRes.changed;
      if (typeof assetRes.rev === 'number' && assetRes.rev > currentRev) {
        currentRev = assetRes.rev;
      }
    }

    await withSyncStateLock(async () => {
      const latest = await readVaultSyncState(activeVaultPath);
      const mergedHashes = { ...latest.lastSyncedHashes, ...nextHashes };
      if (changesRes.ok) {
        for (const f of changesRes.files) {
          if (f.deleted) delete mergedHashes[normalizeTeamspacePath(f.path)];
        }
      }
      await writeVaultSyncState(activeVaultPath, {
        version: 1,
        lastSyncedHashes: mergedHashes,
        lastAssetHashes: { ...latest.lastAssetHashes, ...nextAssetHashes },
        pendingPushes: remainingPending,
        updatedAt: Date.now(),
      });
    });

    const now = Date.now();
    if (includeMembers && includeAssets) {
      lastFullReconcileAt = now;
    }
    suppressWatchBriefly(500);
    await writeTeamConfig(
      activeVaultPath,
      { ...remoteSpacePatch, lastSyncedRev: currentRev, lastSyncedAt: now },
      activeLocale
    );
    teamspaceLastError = undefined;

    if (localFilesTouched > 0 && mainWindow && !mainWindow.isDestroyed()) {
      clearVaultCache(activeVaultPath);
      mainWindow.webContents.send('vault:changed', touchedPaths);
    }

    void connectTeamspaceWebSocket();

    const okStatus: TeamspaceSyncStatus = {
      connected: true,
      wsConnected: teamspaceWsConnected,
      spaceId: ctx.spaceId,
      host: ctx.host,
      rev: currentRev,
      syncing: false,
      lastSyncedAt: now,
      conflictCount: teamspaceConflictCount,
      peers: teamspacePeers,
    };
    emitTeamspaceStatus(okStatus);
    return okStatus;
  } catch (err) {
    teamspaceLastError = err instanceof Error ? err.message : String(err);
    const errStatus: TeamspaceSyncStatus = {
      connected: false,
      wsConnected: teamspaceWsConnected,
      spaceId: ctx.spaceId,
      host: ctx.host,
      rev: currentRev,
      syncing: false,
      lastSyncedAt: ctx.teamConfig.lastSyncedAt,
      conflictCount: teamspaceConflictCount,
      peers: teamspacePeers,
      error: teamspaceLastError,
    };
    emitTeamspaceStatus(errStatus);
    return errStatus;
  } finally {
    teamspaceSyncInFlight = false;
    if (teamspaceSyncQueued) {
      const next = teamspaceSyncQueued;
      teamspaceSyncQueued = null;
      void syncActiveTeamspace(next);
    }
  }
}

function scheduleTeamspaceFilePush(
  relPath: string,
  deleted = false,
  source?: 'yjs'
): void {
  if (!relPath || activeVaultKind !== 'team') return;
  const cleanRel = normalizeTeamspacePath(relPath);
  if (isPrivateVaultPath(cleanRel)) return;
  pendingSyncPushes.set(cleanRel, { deleted, source });
  // Persist queued path immediately under mutex so offline edits survive restarts without clobbering lastSyncedHashes
  const targetVault = activeVaultPath;
  if (targetVault) {
    void withSyncStateLock(async () => {
      const state = await readVaultSyncState(targetVault);
      state.pendingPushes[cleanRel] = { deleted };
      await writeVaultSyncState(targetVault, state);
    }).catch(() => {});
  }
  if (teamspacePushTimer) clearTimeout(teamspacePushTimer);
  teamspacePushTimer = setTimeout(() => {
    teamspacePushTimer = null;
    void flushTeamspacePushes();
  }, 150);
}

async function materializeApprovedTeamspaceVault(
  apiUrl: string,
  token: string,
  space: ServerlessTeamspaceSummary,
  options?: { switchToIt?: boolean }
): Promise<string> {
  const cfg = await loadConfig();
  let targetVaultPath: string | null = null;
  for (const prof of cfg.recentVaults || []) {
    try {
      const tc = await readTeamConfig(prof.path, activeLocale);
      if (tc.spaceId === space.spaceId) {
        await fs.access(prof.path);
        targetVaultPath = prof.path;
        break;
      }
    } catch {
      // ignore missing/unreadable vault
    }
  }

  const parsed = parseTeamspaceAddress(space.spaceId);
  const localId = parsed?.localId || space.localId || 'space';

  if (!targetVaultPath) {
    const safeFolder =
      space.name
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
        .replace(/\s+/g, ' ')
        .trim() || localId;
    const baseDir = path.join(app.getPath('documents'), 'Kalemlique Teamspaces');
    targetVaultPath = path.join(baseDir, `${safeFolder} (${localId.slice(-6)})`);
    await fs.mkdir(targetVaultPath, { recursive: true });
  }

  if (path.resolve(targetVaultPath) === path.resolve(activeVaultPath)) {
    suppressWatchBriefly(1200);
  }
  await writeTeamConfig(
    targetVaultPath,
    {
      enabled: true,
      teamName: space.name,
      spaceId: space.spaceId,
      homeserverUrl: apiUrl,
      joinPolicy: space.joinPolicy,
    },
    activeLocale
  );

  // Pull initial snapshot + member roster from Durable Object & D1
  const [snap, details] = await Promise.all([
    fetchRemoteSnapshot(apiUrl, token, space.spaceId),
    fetchRemoteSpaceDetails(apiUrl, token, space.spaceId),
  ]);
  const syncState = await readVaultSyncState(targetVaultPath);
  let nextHashes = { ...syncState.lastSyncedHashes };
  if (snap.ok && snap.files.length > 0) {
    const applied = await applyRemoteSyncFiles(targetVaultPath, snap.files, nextHashes);
    nextHashes = applied.updatedHashes;
  }
  if (details.ok && details.members && details.members.length > 0) {
    await mergeRemoteMembersIntoLocalVault(targetVaultPath, details.members);
  }
  await writeVaultSyncState(targetVaultPath, {
    ...syncState,
    lastSyncedHashes: nextHashes,
    updatedAt: Date.now(),
  });
  await writeTeamConfig(
    targetVaultPath,
    { lastSyncedRev: snap.ok ? snap.rev : 0, lastSyncedAt: Date.now() },
    activeLocale
  );

  await recordVaultProfile(targetVaultPath, 'team', {
    setAsActive: Boolean(options?.switchToIt),
    preferredName: space.name,
  });

  return targetVaultPath;
}

async function syncApprovedTeamspacesToSavedVaults(options?: {
  force?: boolean;
}): Promise<boolean> {
  if (approvedSpacesSyncInFlight) return false;
  const now = Date.now();
  if (!options?.force && now - lastApprovedSpacesCheckAt < 4_000) {
    return false;
  }
  approvedSpacesSyncInFlight = true;
  lastApprovedSpacesCheckAt = now;

  let addedAny = false;
  try {
    const cfg = await loadConfig();
    const dismissed = new Set(cfg.dismissedSpaceIds || []);
    const existingSpaceIds = new Set<string>();
    for (const prof of cfg.recentVaults || []) {
      try {
        const tc = await readTeamConfig(prof.path, activeLocale);
        if (tc.spaceId) existingSpaceIds.add(tc.spaceId);
      } catch {
        // ignore
      }
    }

    const defaultHs = await getResolvedAuthApiUrl();
    const storedTokens = await loadHomeserverTokens();
    const serverUrls = Array.from(
      new Set([defaultHs, ...Object.keys(storedTokens)].filter(Boolean))
    );

    for (const apiUrl of serverUrls) {
      const tokenRes = await ensureHomeserverToken(apiUrl);
      if (!tokenRes.ok || !tokenRes.token) continue;
      let listRes = await listRemoteTeamspaces(apiUrl, tokenRes.token);
      if (!listRes.ok && listRes.error?.includes('401')) {
        const fresh = await ensureHomeserverToken(apiUrl, true);
        if (fresh.ok && fresh.token) {
          listRes = await listRemoteTeamspaces(apiUrl, fresh.token);
        }
      }
      if (!listRes.ok) continue;

      for (const space of listRes.spaces) {
        if (space.myStatus !== 'active') continue;
        if (dismissed.has(space.spaceId)) continue;
        if (existingSpaceIds.has(space.spaceId)) continue;
        await materializeApprovedTeamspaceVault(apiUrl, tokenRes.token, space, {
          switchToIt: false,
        });
        existingSpaceIds.add(space.spaceId);
        addedAny = true;
      }
    }
  } catch {
    // offline safe
  } finally {
    approvedSpacesSyncInFlight = false;
  }
  return addedAny;
}

function startTeamspaceBackgroundSync(): void {
  if (teamspaceSyncTimer) {
    clearInterval(teamspaceSyncTimer);
    teamspaceSyncTimer = null;
  }
  void connectTeamspaceWebSocket();
  void syncApprovedTeamspacesToSavedVaults();
  // Zero-waste polling loop: when WS is connected, skip 20s HTTP polling completely and only
  // run a light safety-net reconcile every 5 minutes (saves ~95% of Cloudflare Free Tier quota!).
  // When WS is disconnected, reconnect and fallback-poll every 15s until live socket returns.
  teamspaceSyncTimer = setInterval(() => {
    const now = Date.now();
    if (activeVaultKind === 'team' && activeVaultPath) {
      if (!teamspaceWsConnected) {
        void connectTeamspaceWebSocket();
        if (!teamspaceSyncInFlight) {
          void syncActiveTeamspace({ includeMembers: false, includeAssets: false });
        }
      } else if (now - lastFullReconcileAt >= 300_000 && !teamspaceSyncInFlight) {
        void syncApprovedTeamspacesToSavedVaults();
        void syncActiveTeamspace({ includeMembers: true, includeAssets: true });
      }
    } else if (now - lastApprovedSpacesCheckAt >= 300_000) {
      void syncApprovedTeamspacesToSavedVaults();
    }
  }, 15_000);
}

async function syncAuthUserIntoLocalProfile(authUser: AuthUser): Promise<LocalUserProfile> {
  const prev = await getOrCreateLocalUserProfile();
  const previousUserId = prev.userId;
  const next: LocalUserProfile = {
    userId: authUser.userId,
    username: slugifyHandle(authUser.username) || prev.username,
    displayName: authUser.displayName.trim() || prev.displayName,
    email: authUser.email,
    title: prev.title,
    color: authUser.color || prev.color || 'terracotta',
    avatar: authUser.avatar ?? prev.avatar,
    createdAt: authUser.createdAt || prev.createdAt,
    updatedAt: authUser.updatedAt || Date.now(),
  };
  const profilePath = getUserProfilePath();
  await fs.mkdir(path.dirname(profilePath), { recursive: true });
  await fs.writeFile(profilePath, JSON.stringify(next, null, 2), 'utf8');

  const cfg = await loadConfig();
  await saveConfig({ ...cfg, cachedAuthUser: authUser });

  if (activeVaultPath) {
    try {
      suppressWatchBriefly();
      await syncUserProfileToVaultMembers(activeVaultPath, next, previousUserId);
    } catch {
      // non-fatal
    }
  }
  return next;
}

function appendMainLog(
  level: 'info' | 'warn' | 'error',
  scope: string,
  message: string,
  err?: unknown
): void {
  const detail =
    err instanceof Error
      ? `${err.name}: ${err.message}${err.stack ? `\n${err.stack}` : ''}`
      : err !== undefined
        ? String(err)
        : '';
  const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] [${scope}] ${message}${detail ? ` — ${detail}` : ''}\n`;
  if (level === 'error') {
    console.error(line.trimEnd());
  } else if (level === 'warn') {
    console.warn(line.trimEnd());
  }
  try {
    const logDir = path.join(app.getPath('userData'), 'logs');
    fsSync.mkdirSync(logDir, { recursive: true });
    const logFile = path.join(logDir, 'main.log');
    try {
      const stat = fsSync.statSync(logFile);
      if (stat.size > 512 * 1024) {
        fsSync.renameSync(logFile, path.join(logDir, 'main.prev.log'));
      }
    } catch {
      // file does not exist yet
    }
    fsSync.appendFileSync(logFile, line, 'utf8');
  } catch {
    // never throw from logger
  }
}

function suppressWatchBriefly(ms = 350) {
  suppressWatcherUntil = Date.now() + ms;
}

async function startWatcher(vaultPath: string) {
  if (vaultWatcher) {
    await vaultWatcher.close().catch((err) => {
      appendMainLog('warn', 'vaultWatcher', 'Failed to close previous watcher', err);
    });
    vaultWatcher = null;
  }

  try {
    vaultWatcher = chokidar.watch(vaultPath, {
      ignored: /(^|[\/\\])\.(?!(kalem-base|terracota-(base|db))\.json)|node_modules/,
      ignoreInitial: true,
      persistent: true,
      depth: 10,
    });
  } catch (err) {
    appendMainLog('error', 'vaultWatcher', `Failed to start watcher for ${vaultPath}`, err);
    vaultWatcher = null;
    return;
  }

  const emitChange = () => {
    if (Date.now() < suppressWatcherUntil) return;
    if (watchDebounceTimer) clearTimeout(watchDebounceTimer);
    watchDebounceTimer = setTimeout(() => {
      mainWindow?.webContents.send('vault:changed');
    }, 180);
  };

  vaultWatcher
    .on('add', emitChange)
    .on('change', emitChange)
    .on('unlink', emitChange)
    .on('addDir', emitChange)
    .on('unlinkDir', emitChange)
    .on('error', (err) => {
      appendMainLog('error', 'vaultWatcher', 'Watcher emitted error', err);
    });
}

async function initVault() {
  const cfg = await loadConfig();
  const defaultVault = path.join(app.getPath('documents'), 'Kalemlique Vault');
  activeVaultPath = cfg.vaultPath || defaultVault;
  activeLocale = app.getLocale().toLowerCase().startsWith('tr') ? 'tr' : 'en';
  const teamCfg = await readTeamConfig(activeVaultPath, activeLocale);
  activeVaultKind = teamCfg.enabled ? 'team' : cfg.vaultKind || 'personal';

  try {
    await ensureStarterVault(activeVaultPath, activeLocale);
  } catch (err) {
    if (!cfg.vaultPath) {
      const fallbackVault = path.join(app.getPath('userData'), 'Kalemlique Vault');
      appendMainLog(
        'warn',
        'initVault',
        `Failed to initialize default vault at ${activeVaultPath}; falling back to ${fallbackVault}`,
        err
      );
      activeVaultPath = fallbackVault;
      await ensureStarterVault(activeVaultPath, activeLocale);
    } else {
      throw err;
    }
  }
  await recordVaultProfile(activeVaultPath, activeVaultKind);
  await startWatcher(activeVaultPath);
}

function installEmbedRefererSupport() {
  // Packaged Electron apps load from `file://`, which omits the HTTP `Referer` header on
  // third-party iframe subFrames and triggers YouTube Error 153 ("Video player configuration error").
  session.defaultSession.webRequest.onBeforeSendHeaders(
    {
      urls: [
        'https://www.youtube.com/embed/*',
        'https://www.youtube-nocookie.com/embed/*',
        'https://youtube.com/embed/*',
        'https://youtube-nocookie.com/embed/*',
      ],
    },
    (details, callback) => {
      const headers = { ...details.requestHeaders };
      const hasReferer = Object.keys(headers).some(
        (k) => k.toLowerCase() === 'referer' && Boolean(headers[k])
      );
      if (!hasReferer) {
        headers.Referer = 'https://kalemlique.app/';
      }
      callback({ requestHeaders: headers });
    }
  );
}

function installProductionCSP() {
  if (process.env.VITE_DEV_SERVER_URL) return;
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: kalem-asset: terracota-asset: https:",
    "media-src 'self' data: blob: kalem-asset: terracota-asset: https:",
    "frame-src 'self' blob: kalem-asset: terracota-asset: https:",
    "object-src 'self' blob: kalem-asset: terracota-asset:",
    "connect-src 'self' data: blob: kalem-asset: terracota-asset: https: wss:",
    "worker-src 'self' blob:",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    // Only apply Kalemlique's strict CSP to Kalemlique's own top-level document,
    // never overwrite third-party embedded iframe responses (YouTube, Figma, Spotify, etc.).
    if (
      details.resourceType !== 'mainFrame' &&
      !details.url.startsWith('file://')
    ) {
      callback({ responseHeaders: details.responseHeaders });
      return;
    }
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });
}

function resolveDefaultAppIcon() {
  const candidates = [
    path.join(__dirname, '../public/icon.png'),
    path.join(__dirname, '../dist/icon.png'),
    path.join(__dirname, '../build/icon.png'),
    path.join(app.getAppPath(), 'public/icon.png'),
    path.join(app.getAppPath(), 'dist/icon.png'),
    path.join(app.getAppPath(), 'build/icon.png'),
  ];
  for (const iconPath of candidates) {
    try {
      const img = nativeImage.createFromPath(iconPath);
      if (!img.isEmpty()) return img;
    } catch {
      // try next
    }
  }
  return undefined;
}

function resolveAppIcon() {
  try {
    const cached = loadCachedAppIcon(app.getPath('userData'));
    if (cached) return cached;
  } catch {
    // fallback to bundled static icon
  }
  return resolveDefaultAppIcon();
}

function createWindow() {
  const appIcon = resolveAppIcon();
  const isMac = process.platform === 'darwin';
  const isWin = process.platform === 'win32';
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 960,
    minHeight: 620,
    title: 'Kalemlique',
    icon: appIcon,
    backgroundColor: '#111111',
    titleBarStyle: isMac ? 'hiddenInset' : isWin ? 'hidden' : 'default',
    trafficLightPosition: isMac ? { x: 12, y: 11 } : undefined,
    titleBarOverlay: isWin
      ? {
          color: '#111111',
          symbolColor: '#cccccc',
          height: 35,
        }
      : undefined,
    autoHideMenuBar: isWin,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      plugins: true,
    },
  });

  if (isWin) {
    mainWindow.setMenuBarVisibility(false);
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Configure multi-language spellchecker (English + Turkish when available) and right-click spelling suggestions
  try {
    const ses = mainWindow.webContents.session;
    ses.setSpellCheckerEnabled(true);
    const available = ses.availableSpellCheckerLanguages || [];
    const preferred = ['en-US', 'en', 'tr'].filter((lang) =>
      available.includes(lang)
    );
    if (preferred.length > 0) {
      ses.setSpellCheckerLanguages(preferred);
    }
  } catch {
    // non-fatal (e.g., macOS native spellchecker manages languages automatically)
  }

  mainWindow.webContents.on('context-menu', (_event, params) => {
    const hasMisspelling = Boolean(params.misspelledWord);
    if (!hasMisspelling && !params.isEditable) return;
    const isEn = activeLocale === 'en';
    const template: Electron.MenuItemConstructorOptions[] = [];

    if (hasMisspelling) {
      if (params.dictionarySuggestions.length > 0) {
        for (const suggestion of params.dictionarySuggestions.slice(0, 6)) {
          template.push({
            label: suggestion,
            click: () => {
              mainWindow?.webContents.replaceMisspelling(suggestion);
            },
          });
        }
      } else {
        template.push({
          label: isEn ? 'No spelling suggestions' : 'Yazım önerisi yok',
          enabled: false,
        });
      }
      template.push({ type: 'separator' });
      template.push({
        label: isEn
          ? `Add "${params.misspelledWord}" to Dictionary`
          : `"${params.misspelledWord}" Sözlüğe Ekle`,
        click: () => {
          mainWindow?.webContents.session.addWordToSpellCheckerDictionary(
            params.misspelledWord
          );
        },
      });
    }

    if (params.isEditable) {
      if (template.length > 0) template.push({ type: 'separator' });
      template.push(
        { label: isEn ? 'Cut' : 'Kes', role: 'cut', enabled: params.editFlags.canCut },
        { label: isEn ? 'Copy' : 'Kopyala', role: 'copy', enabled: params.editFlags.canCopy },
        { label: isEn ? 'Paste' : 'Yapıştır', role: 'paste', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { label: isEn ? 'Select All' : 'Tümünü Seç', role: 'selectAll' }
      );
    }

    if (template.length > 0 && mainWindow && !mainWindow.isDestroyed()) {
      Menu.buildFromTemplate(template).popup({ window: mainWindow });
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const isAllowed =
      (devUrl && targetUrl.startsWith(devUrl)) ||
      targetUrl.startsWith('file://');
    if (!isAllowed) {
      event.preventDefault();
      if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
        shell.openExternal(targetUrl);
      }
    }
  });

  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    appendMainLog(
      'error',
      'renderer',
      `Renderer process gone: reason=${details.reason} exitCode=${details.exitCode}`
    );
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    rendererReadyForOpenTargets = false;
  });
}

function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

async function resolveAndOpenOsPath(
  rawPath: string
): Promise<ExternalOpenTarget | null> {
  if (!rawPath) return null;
  const absPath = path.resolve(rawPath);
  let stat: import('node:fs').Stats;
  try {
    stat = await fs.stat(absPath);
  } catch {
    return null;
  }

  // Case 1: Directory opened via Open With / Dock drop -> switch active Vault
  if (stat.isDirectory()) {
    const resolvedDir = absPath;
    if (path.resolve(activeVaultPath) !== resolvedDir) {
      clearVaultCache(activeVaultPath);
      activeVaultPath = resolvedDir;
      activeVaultKind = 'personal';
      await ensureStarterVault(activeVaultPath, activeLocale);
      await recordVaultProfile(activeVaultPath, activeVaultKind);
      await startWatcher(activeVaultPath);
      return { kind: 'vault', id: resolvedDir, vaultSwitched: true };
    }
    return { kind: 'vault', id: resolvedDir, vaultSwitched: false };
  }

  if (!stat.isFile()) return null;

  const kind = classifyOpenTargetPath(absPath);
  if (!kind) return null;

  const cfg = await loadConfig();
  const recentPaths = (cfg.recentVaults || []).map((p) => p.path);
  const match = resolveContainingVault(absPath, activeVaultPath, recentPaths);

  // Case 2: File lives inside active Vault or a saved recent Vault
  if (match) {
    let vaultSwitched = false;
    if (!match.isActive) {
      const profile = (cfg.recentVaults || []).find(
        (p) => path.resolve(p.path) === match.vaultPath
      );
      clearVaultCache(activeVaultPath);
      activeVaultPath = match.vaultPath;
      activeVaultKind = profile?.kind || 'personal';
      await recordVaultProfile(activeVaultPath, activeVaultKind);
      await startWatcher(activeVaultPath);
      vaultSwitched = true;
    }

    return {
      kind,
      id: match.relativePosix,
      vaultSwitched,
    };
  }

  // Case 3: Standalone .base file outside any known Vault -> open its parent folder as Vault
  if (kind === 'base') {
    const parentDir = path.dirname(absPath);
    clearVaultCache(activeVaultPath);
    activeVaultPath = parentDir;
    activeVaultKind = 'personal';
    await recordVaultProfile(activeVaultPath, activeVaultKind);
    await startWatcher(activeVaultPath);
    return {
      kind: 'base',
      id: path.basename(absPath),
      vaultSwitched: true,
    };
  }

  // Case 4: Standalone .md / .markdown / .canvas file outside any known Vault
  // Authorize this exact path and open it directly in its own editor tab without disturbing active Vault.
  authorizedExternalFiles.add(absPath);
  return {
    kind,
    id: toExternalId(absPath),
    externalPath: absPath,
  };
}

async function handleIncomingOsPath(rawPath: string): Promise<void> {
  if (!rawPath) return;
  const absPath = path.resolve(rawPath);

  if (!app.isReady() || !rendererReadyForOpenTargets || !mainWindow || mainWindow.isDestroyed()) {
    if (!pendingOsPaths.includes(absPath)) {
      pendingOsPaths.push(absPath);
    }
    if (app.isReady() && (!mainWindow || mainWindow.isDestroyed())) {
      createWindow();
    }
    return;
  }

  focusMainWindow();
  const target = await resolveAndOpenOsPath(absPath);
  if (target && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app:open-target', target);
  }
}

function resolveDeepLinkTarget(rawUrl: string): ExternalOpenTarget | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  const parsed = parseTeamspaceAddress(trimmed);
  if (!parsed) return null;
  return {
    kind: 'teamspace-join',
    id: parsed.spaceId,
    joinUrl: trimmed,
    spaceId: parsed.spaceId,
    inviteCode: parsed.inviteCode,
  };
}

function handleIncomingDeepLink(rawUrl: string): void {
  const target = resolveDeepLinkTarget(rawUrl);
  if (!target) return;

  if (!app.isReady() || !rendererReadyForOpenTargets || !mainWindow || mainWindow.isDestroyed()) {
    if (!pendingDeepLinks.includes(rawUrl)) {
      pendingDeepLinks.push(rawUrl);
    }
    if (app.isReady() && (!mainWindow || mainWindow.isDestroyed())) {
      createWindow();
    }
    return;
  }

  focusMainWindow();
  mainWindow.webContents.send('app:open-target', target);
}

function registerIpcHandlers() {
  let activeShowHiddenFolders = false;

  ipcMain.handle('vault:get-info', async () => ({
    vaultPath: activeVaultPath,
    vaultName: path.basename(activeVaultPath),
    vaultKind: activeVaultKind,
  }));

  ipcMain.handle('vault:get-profiles', async () => {
    await syncApprovedTeamspacesToSavedVaults();
    const cfg = await loadConfig();
    return Array.isArray(cfg.recentVaults) ? cfg.recentVaults : [];
  });

function resetTeamspaceSessionForVaultSwitch(): void {
  if (teamspacePushTimer) {
    clearTimeout(teamspacePushTimer);
    teamspacePushTimer = null;
  }
  teamspaceSyncQueued = null;
  disconnectTeamspaceWebSocket();
  pendingSyncPushes.clear();
  activeYjsPaths.clear();
  recentlyLeftYjsPaths.clear();
  teamspaceConflictCount = 0;
}

  ipcMain.handle('vault:open-profile', async (_event, targetPath: string) => {
    if (!targetPath) return null;
    const cfg = await loadConfig();
    const list = Array.isArray(cfg.recentVaults) ? cfg.recentVaults : [];
    const match = list.find((p) => p.path === targetPath);

    let resolvedTargetPath = targetPath;
    let folderExists = true;
    try {
      await fs.access(resolvedTargetPath);
    } catch {
      folderExists = false;
    }

    if (!folderExists) {
      const defaultVaultPath = path.join(app.getPath('documents'), 'Kalemlique Vault');
      const isDefaultVault =
        path.resolve(resolvedTargetPath) === path.resolve(defaultVaultPath);

      if (isDefaultVault) {
        // Default personal vault was removed/never created — recreate cleanly
        await fs.mkdir(resolvedTargetPath, { recursive: true });
      } else if (mainWindow && !mainWindow.isDestroyed()) {
        const isEn = activeLocale === 'en';
        const { response } = await dialog.showMessageBox(mainWindow, {
          type: 'warning',
          title: isEn ? 'Vault Folder Not Found' : 'Vault Klasörü Bulunamadı',
          message: isEn
            ? `The folder "${path.basename(resolvedTargetPath)}" no longer exists at this location.`
            : `"${path.basename(resolvedTargetPath)}" klasörü bu konumda artık bulunamıyor.`,
          detail: resolvedTargetPath,
          buttons: isEn
            ? ['Recreate Folder', 'Locate Folder…', 'Cancel']
            : ['Klasörü Yeniden Oluştur', 'Yeni Konum Seç…', 'İptal'],
          defaultId: 0,
          cancelId: 2,
        });

        if (response === 0) {
          await fs.mkdir(resolvedTargetPath, { recursive: true });
        } else if (response === 1) {
          const picked = await dialog.showOpenDialog(mainWindow, {
            title: isEn ? 'Locate Vault Folder' : 'Vault Klasörünü Seç',
            properties: ['openDirectory', 'createDirectory'],
          });
          if (picked.canceled || picked.filePaths.length === 0) return null;
          resolvedTargetPath = picked.filePaths[0];
          // Update the stale profile path in config so future switches work immediately
          const updatedProfiles = list.map((p) =>
            p.path === targetPath
              ? {
                  ...p,
                  id: `${p.kind}:${resolvedTargetPath}`,
                  path: resolvedTargetPath,
                }
              : p
          );
          await saveConfig({ ...cfg, recentVaults: updatedProfiles });
        } else {
          return null;
        }
      } else {
        await fs.mkdir(resolvedTargetPath, { recursive: true });
      }
    }

    clearVaultCache(activeVaultPath);
    resetTeamspaceSessionForVaultSwitch();
    activeVaultPath = resolvedTargetPath;
    const teamCfg = await readTeamConfig(activeVaultPath, activeLocale);
    activeVaultKind = teamCfg.enabled ? 'team' : match?.kind || 'personal';
    await ensureStarterVault(activeVaultPath, activeLocale);
    await recordVaultProfile(activeVaultPath, activeVaultKind);
    await startWatcher(activeVaultPath);
    if (activeVaultKind === 'team' && teamCfg.spaceId) {
      void syncActiveTeamspace({ includeMembers: true, includeAssets: true });
    } else {
      emitTeamspaceStatus({ connected: false, wsConnected: false, rev: 0, syncing: false, peers: [] });
    }
    return scanVault(activeVaultPath, activeLocale, {
      showHiddenFolders: activeShowHiddenFolders,
    });
  });

  ipcMain.handle(
    'vault:update-profile',
    async (
      _event,
      payload: {
        path: string;
        newPath?: string;
        name?: string;
        kind?: VaultKind;
        favoriteNoteIds?: string[];
      }
    ) => {
      const cfg = await loadConfig();
      const list = Array.isArray(cfg.recentVaults) ? cfg.recentVaults : [];
      const resolvedNewPath = payload.newPath?.trim() || payload.path;
      const next = list.map((p) => {
        if (p.path !== payload.path) return p;
        const nextKind = payload.kind ?? p.kind;
        const nextName = payload.name?.trim() || p.name;
        const prevFavorites = Array.isArray(p.favoriteNoteIds)
          ? p.favoriteNoteIds
          : Array.isArray(p.pinnedNoteIds)
            ? p.pinnedNoteIds
            : p.homeNoteId
              ? [p.homeNoteId]
              : [];
        const nextFavorites =
          payload.favoriteNoteIds !== undefined
            ? Array.from(
                new Set(
                  payload.favoriteNoteIds
                    .map((id) => (typeof id === 'string' ? id.trim() : ''))
                    .filter(Boolean)
                )
              )
            : prevFavorites;
        const updated: VaultProfile = {
          ...p,
          id: `${nextKind}:${resolvedNewPath}`,
          name: nextName,
          path: resolvedNewPath,
          kind: nextKind,
        };
        delete updated.homeNoteId;
        delete updated.pinnedNoteIds;
        if (nextFavorites.length > 0) updated.favoriteNoteIds = nextFavorites;
        else delete updated.favoriteNoteIds;
        return updated;
      });
      // Deduplicate by path if user pointed two profiles to the same folder
      const deduped = next.filter(
        (p, idx, arr) => arr.findIndex((x) => x.path === p.path) === idx
      );
      if (payload.path === activeVaultPath && payload.kind) {
        activeVaultKind = payload.kind;
      }
      if (payload.kind) {
        try {
          await writeTeamConfig(
            resolvedNewPath,
            { enabled: payload.kind === 'team' },
            activeLocale
          );
          if (payload.kind === 'team') {
            const profile = await getOrCreateLocalUserProfile();
            await ensureBootstrapOwner(resolvedNewPath, profile);
          }
        } catch {
          // non-fatal if target vault folder is temporarily unreachable
        }
      }
      await saveConfig({
        ...cfg,
        vaultKind: activeVaultKind,
        recentVaults: deduped,
      });
      return deduped;
    }
  );

  ipcMain.handle('vault:pick-folder-path', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: activeLocale === 'en' ? 'Choose Vault Folder' : 'Vault Klasörü Seç',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle(
    'vault:remove-profile',
    async (_event, targetPath: string, options?: { deleteFromDisk?: boolean }) => {
      const cfg = await loadConfig();
      const list = Array.isArray(cfg.recentVaults) ? cfg.recentVaults : [];
      const isKnownProfile = list.some((p) => p.path === targetPath);
      const next = list.filter((p) => p.path !== targetPath);
      const dismissed = new Set(cfg.dismissedSpaceIds || []);
      try {
        const tc = await readTeamConfig(targetPath, activeLocale);
        if (tc.spaceId) dismissed.add(tc.spaceId);
      } catch {
        // ignore
      }

      if (
        options?.deleteFromDisk &&
        isKnownProfile &&
        path.resolve(targetPath) !== path.resolve(activeVaultPath)
      ) {
        const protectedDirs = [
          os.homedir(),
          app.getPath('documents'),
          app.getPath('desktop'),
          app.getPath('downloads'),
          app.getPath('userData'),
          activeVaultPath,
        ];
        if (isSafeTrashableVaultPath(targetPath, protectedDirs)) {
          try {
            await shell.trashItem(path.resolve(targetPath));
          } catch {
            // ignore if folder was already removed from disk
          }
        }
      }

      await saveConfig({
        ...cfg,
        recentVaults: next,
        dismissedSpaceIds: Array.from(dismissed),
      });
      return next;
    }
  );

  ipcMain.handle('vault:select-folder', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title:
        activeLocale === 'en'
          ? 'Choose Kalemlique Vault Folder'
          : 'Kalemlique Vault Klasörü Seç',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;

    clearVaultCache(activeVaultPath);
    resetTeamspaceSessionForVaultSwitch();
    activeVaultPath = result.filePaths[0];
    const teamCfg = await readTeamConfig(activeVaultPath, activeLocale);
    activeVaultKind = teamCfg.enabled ? 'team' : 'personal';
    await ensureStarterVault(activeVaultPath, activeLocale);
    await recordVaultProfile(activeVaultPath, activeVaultKind);
    await startWatcher(activeVaultPath);
    if (activeVaultKind === 'team' && teamCfg.spaceId) {
      void syncActiveTeamspace({ includeMembers: true, includeAssets: true });
    } else {
      emitTeamspaceStatus({ connected: false, wsConnected: false, rev: 0, syncing: false, peers: [] });
    }
    return scanVault(activeVaultPath, activeLocale, {
      showHiddenFolders: activeShowHiddenFolders,
    });
  });

  ipcMain.handle(
    'vault:scan',
    async (_event, options?: { showHiddenFolders?: boolean }) => {
      if (options?.showHiddenFolders !== undefined) {
        activeShowHiddenFolders = Boolean(options.showHiddenFolders);
      }
      return scanVault(activeVaultPath, activeLocale, {
        showHiddenFolders: activeShowHiddenFolders,
      });
    }
  );

  ipcMain.handle('vault:import-documents', async (_event, kind: ImportFileKind) => {
    const filterMap: Record<ImportFileKind, { name: string; extensions: string[] }> = {
      csv: { name: 'CSV', extensions: ['csv'] },
      pdf: { name: 'PDF', extensions: ['pdf'] },
      markdown: { name: 'Text & Markdown', extensions: ['md', 'markdown', 'txt'] },
      html: { name: 'HTML', extensions: ['html', 'htm'] },
      docx: { name: 'Word Document', extensions: ['docx'] },
    };
    const filter = filterMap[kind];
    const openOpts: Electron.OpenDialogOptions = {
      properties: ['openFile', 'multiSelections'],
      filters: [filter],
    };
    const res = mainWindow
      ? await dialog.showOpenDialog(mainWindow, openOpts)
      : await dialog.showOpenDialog(openOpts);
    if (res.canceled || res.filePaths.length === 0) {
      return { canceled: true, createdNoteIds: [], createdBaseIds: [], errors: [] };
    }
    return importFilesIntoVault(activeVaultPath, kind, res.filePaths);
  });

  ipcMain.handle('note:read', async (_event, noteId: string) => {
    if (isExternalId(noteId)) {
      const absPath = fromExternalId(noteId);
      if (!absPath || !authorizedExternalFiles.has(absPath)) return null;
      return readExternalNote(absPath);
    }
    return readNote(activeVaultPath, noteId);
  });

  ipcMain.handle(
    'note:write',
    async (
      _event,
      noteId: string,
      payload: { content: string; frontmatter: NoteFrontmatter; source?: 'yjs' }
    ) => {
      if (isExternalId(noteId)) {
        const absPath = fromExternalId(noteId);
        if (!absPath || !authorizedExternalFiles.has(absPath)) {
          throw new Error('Unauthorized external file path.');
        }
        return writeExternalNote(absPath, payload.content, payload.frontmatter);
      }
      suppressWatchBriefly();
      const doc = await writeNote(activeVaultPath, noteId, payload);
      scheduleTeamspaceFilePush(doc.id, false, payload.source);
      scheduleAssetCleanup(activeVaultPath);
      return doc;
    }
  );

  ipcMain.handle('note:write-raw', async (_event, noteId: string, raw: string) => {
    if (isExternalId(noteId)) {
      const absPath = fromExternalId(noteId);
      if (!absPath || !authorizedExternalFiles.has(absPath)) {
        throw new Error('Unauthorized external file path.');
      }
      return writeExternalNoteRaw(absPath, raw);
    }
    suppressWatchBriefly();
    const doc = await writeNoteRaw(activeVaultPath, noteId, raw);
    scheduleTeamspaceFilePush(doc.id, false);
    scheduleAssetCleanup(activeVaultPath);
    return doc;
  });

  ipcMain.handle(
    'note:create',
    async (
      _event,
      options: {
        folder?: string;
        title: string;
        content?: string;
        frontmatter?: NoteFrontmatter;
      }
    ) => {
      suppressWatchBriefly();
      const created = await createNote(activeVaultPath, options, activeLocale);
      scheduleTeamspaceFilePush(created.id, false);
      return created;
    }
  );

  ipcMain.handle(
    'note:rename',
    async (_event, noteId: string, newTitle: string) => {
      suppressWatchBriefly();
      const renamed = await renameNote(activeVaultPath, noteId, newTitle);
      if (renamed) {
        if (renamed.id !== noteId) scheduleTeamspaceFilePush(noteId, true);
        scheduleTeamspaceFilePush(renamed.id, false);
      }
      return renamed;
    }
  );

  ipcMain.handle(
    'note:move',
    async (_event, noteId: string, targetFolder: string) => {
      suppressWatchBriefly();
      const moved = await moveNote(activeVaultPath, noteId, targetFolder);
      if (moved) {
        if (moved.id !== noteId) scheduleTeamspaceFilePush(noteId, true);
        scheduleTeamspaceFilePush(moved.id, false);
      }
      return moved;
    }
  );

  ipcMain.handle('note:delete', async (_event, noteId: string) => {
    suppressWatchBriefly();
    if (noteId.startsWith('unresolved:base:')) {
      return deleteUnresolvedBaseRecord(activeVaultPath, noteId);
    }
    try {
      const absPath = resolveSafeAssetAbsPath(activeVaultPath, noteId);
      await shell.trashItem(absPath);
      scheduleTeamspaceFilePush(noteId, true);
      scheduleAssetCleanup(activeVaultPath);
      return true;
    } catch {
      const ok = await deleteNote(activeVaultPath, noteId);
      if (ok) {
        scheduleTeamspaceFilePush(noteId, true);
        scheduleAssetCleanup(activeVaultPath);
      }
      return ok;
    }
  });

  ipcMain.handle(
    'base-record:create-unresolved',
    async (
      _event,
      payload: {
        folder: string;
        title: string;
        frontmatter?: import('../shared/types').NoteFrontmatter;
        baseId?: string;
        icon?: string;
        cover?: string;
      }
    ) => {
      suppressWatchBriefly();
      return createUnresolvedBaseRecord(activeVaultPath, payload);
    }
  );

  ipcMain.handle(
    'base-record:update-unresolved',
    async (
      _event,
      recordId: string,
      patch: {
        title?: string;
        folder?: string;
        icon?: string;
        cover?: string;
        frontmatter?: import('../shared/types').NoteFrontmatter;
        mergeFrontmatter?: boolean;
      }
    ) => {
      suppressWatchBriefly();
      return updateUnresolvedBaseRecord(activeVaultPath, recordId, patch);
    }
  );

  ipcMain.handle(
    'base-record:delete-unresolved',
    async (_event, recordId: string) => {
      suppressWatchBriefly();
      return deleteUnresolvedBaseRecord(activeVaultPath, recordId);
    }
  );

  ipcMain.handle(
    'base-record:materialize',
    async (_event, recordId: string) => {
      suppressWatchBriefly();
      const created = await materializeBaseRecord(activeVaultPath, recordId);
      if (created) {
        scheduleTeamspaceFilePush(created.id, false);
      }
      return created;
    }
  );

  ipcMain.handle(
    'folder:create',
    async (_event, parentFolder: string, name: string) => {
      suppressWatchBriefly();
      return createFolder(activeVaultPath, parentFolder, name);
    }
  );

  ipcMain.handle(
    'folder:rename',
    async (_event, folderPath: string, newName: string) => {
      suppressWatchBriefly();
      const prevFiles =
        activeVaultKind === 'team'
          ? (await collectVaultSyncFiles(activeVaultPath)).filter((f) =>
              f.path.startsWith(`${normalizeTeamspacePath(folderPath)}/`)
            )
          : [];
      const res = await renameFolder(activeVaultPath, folderPath, newName);
      if (res && res.oldPath !== res.newPath && activeVaultKind === 'team') {
        const oldPrefix = `${normalizeTeamspacePath(res.oldPath)}/`;
        const newPrefix = `${normalizeTeamspacePath(res.newPath)}/`;
        for (const f of prevFiles) {
          scheduleTeamspaceFilePush(f.path, true);
          if (f.path.startsWith(oldPrefix)) {
            scheduleTeamspaceFilePush(
              `${newPrefix}${f.path.slice(oldPrefix.length)}`,
              false
            );
          }
        }
      }
      return res;
    }
  );

  ipcMain.handle(
    'folder:move',
    async (_event, folderPath: string, targetFolder: string) => {
      suppressWatchBriefly();
      const prevFiles =
        activeVaultKind === 'team'
          ? (await collectVaultSyncFiles(activeVaultPath)).filter((f) =>
              f.path.startsWith(`${normalizeTeamspacePath(folderPath)}/`)
            )
          : [];
      const res = await moveFolder(activeVaultPath, folderPath, targetFolder);
      if (res && res.oldPath !== res.newPath && activeVaultKind === 'team') {
        const oldPrefix = `${normalizeTeamspacePath(res.oldPath)}/`;
        const newPrefix = `${normalizeTeamspacePath(res.newPath)}/`;
        for (const f of prevFiles) {
          scheduleTeamspaceFilePush(f.path, true);
          if (f.path.startsWith(oldPrefix)) {
            scheduleTeamspaceFilePush(
              `${newPrefix}${f.path.slice(oldPrefix.length)}`,
              false
            );
          }
        }
      }
      return res;
    }
  );

  ipcMain.handle('folder:delete', async (_event, folderPath: string) => {
    suppressWatchBriefly();
    const normFolder = normalizeTeamspacePath(folderPath).replace(/\/+$/, '');
    const affectedFiles =
      activeVaultKind === 'team' && normFolder
        ? (await collectVaultSyncFiles(activeVaultPath)).filter(
            (f) => f.path === normFolder || f.path.startsWith(`${normFolder}/`)
          )
        : [];
    let ok = false;
    try {
      const absPath = resolveSafeAssetAbsPath(activeVaultPath, folderPath);
      await shell.trashItem(absPath);
      ok = true;
    } catch {
      ok = await deleteFolder(activeVaultPath, folderPath);
    }
    if (ok && affectedFiles.length > 0) {
      for (const f of affectedFiles) {
        scheduleTeamspaceFilePush(f.path, true);
      }
    }
    if (ok) {
      scheduleAssetCleanup(activeVaultPath);
    }
    return ok;
  });

  ipcMain.handle(
    'vault:import-external',
    async (_event, sourcePaths: string[], targetFolder = '') => {
      suppressWatchBriefly();
      const result = await importExternalPaths(
        activeVaultPath,
        Array.isArray(sourcePaths) ? sourcePaths : [],
        typeof targetFolder === 'string' ? targetFolder : ''
      );
      const totalImported =
        result.importedNotes.length +
        result.importedCanvases.length +
        result.importedBases.length +
        result.importedFolders.length +
        result.importedAssets.length;
      if (
        totalImported > 0 &&
        activeVaultKind === 'team' &&
        !isPrivateVaultPath(targetFolder || '')
      ) {
        void syncActiveTeamspace({
          includeMembers: false,
          includeAssets: result.importedAssets.length > 0,
        });
      }
      return result;
    }
  );

  ipcMain.handle('fs:reveal', async (_event, relativePath: string) => {
    try {
      if (isExternalId(relativePath)) {
        const absPath = fromExternalId(relativePath);
        if (!absPath || !authorizedExternalFiles.has(absPath)) return false;
        shell.showItemInFolder(absPath);
        return true;
      }
      const absPath = resolveSafeAssetAbsPath(activeVaultPath, relativePath);
      shell.showItemInFolder(absPath);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('file:read-text', async (_event, relativePath: string) => {
    return readVaultTextFile(activeVaultPath, relativePath);
  });

  ipcMain.handle('file:read-binary', async (_event, relativePath: string) => {
    try {
      if (!activeVaultPath || !relativePath) return null;
      const absPath = resolveSafeAssetAbsPath(activeVaultPath, relativePath);
      const buf = await fs.readFile(absPath);
      return new Uint8Array(buf);
    } catch {
      return null;
    }
  });

  ipcMain.handle(
    'file:write-text',
    async (_event, relativePath: string, content: string) => {
      suppressWatchBriefly();
      const ok = await writeVaultTextFile(activeVaultPath, relativePath, content);
      if (ok) scheduleTeamspaceFilePush(relativePath, false);
      return ok;
    }
  );

  ipcMain.handle(
    'file:rename',
    async (_event, relativePath: string, newName: string) => {
      suppressWatchBriefly();
      const res = await renameVaultFile(activeVaultPath, relativePath, newName);
      if (res && res.oldPath !== res.newPath) {
        scheduleTeamspaceFilePush(res.oldPath, true);
        scheduleTeamspaceFilePush(res.newPath, false);
      }
      return res;
    }
  );

  ipcMain.handle(
    'file:move',
    async (_event, relativePath: string, targetFolder: string) => {
      suppressWatchBriefly();
      const res = await moveVaultFile(activeVaultPath, relativePath, targetFolder);
      if (res && res.oldPath !== res.newPath) {
        scheduleTeamspaceFilePush(res.oldPath, true);
        scheduleTeamspaceFilePush(res.newPath, false);
      }
      return res;
    }
  );

  ipcMain.handle('file:delete', async (_event, relativePath: string) => {
    suppressWatchBriefly();
    const ok = await deleteVaultFile(activeVaultPath, relativePath);
    if (ok) {
      scheduleTeamspaceFilePush(relativePath, true);
      if (activeVaultKind === 'team' && normalizeTeamspacePath(relativePath).startsWith('_assets/')) {
        void syncActiveTeamspace({ includeMembers: false, includeAssets: true });
      }
      scheduleAssetCleanup(activeVaultPath);
    }
    return ok;
  });

  ipcMain.handle(
    'db:create',
    async (
      _event,
      options: {
        parentFolder?: string;
        name: string;
        icon?: string;
        description?: string;
        sourceFolder?: string;
        properties?: import('../shared/types').BasePropertyDef[];
      }
    ) => {
      suppressWatchBriefly();
      const created = await createDatabase(activeVaultPath, options, activeLocale);
      const syncPath = created.filePath || created.id;
      if (syncPath.endsWith('.base')) {
        scheduleTeamspaceFilePush(syncPath, false);
      }
      return created;
    }
  );

  ipcMain.handle('db:update-config', async (_event, config: DatabaseConfig) => {
    suppressWatchBriefly();
    const updated = await updateDatabaseConfig(activeVaultPath, config);
    const syncPath = updated.filePath || updated.id;
    if (syncPath.endsWith('.base')) {
      scheduleTeamspaceFilePush(syncPath, false);
    }
    return updated;
  });

  ipcMain.handle('db:rename', async (_event, baseId: string, newName: string) => {
    suppressWatchBriefly();
    const renamed = await renameDatabase(activeVaultPath, baseId, newName, activeLocale);
    if (renamed) {
      const nextPath = renamed.filePath || renamed.id;
      if (baseId.endsWith('.base') && nextPath !== baseId) {
        scheduleTeamspaceFilePush(baseId, true);
      }
      if (nextPath.endsWith('.base')) {
        scheduleTeamspaceFilePush(nextPath, false);
      }
    }
    return renamed;
  });

  ipcMain.handle(
    'db:move',
    async (_event, baseId: string, targetFolder: string) => {
      suppressWatchBriefly();
      const moved = await moveDatabase(
        activeVaultPath,
        baseId,
        targetFolder,
        activeLocale
      );
      if (moved) {
        const nextPath = moved.filePath || moved.id;
        if (baseId.endsWith('.base') && nextPath !== baseId) {
          scheduleTeamspaceFilePush(baseId, true);
        }
        if (nextPath.endsWith('.base')) {
          scheduleTeamspaceFilePush(nextPath, false);
        }
      }
      return moved;
    }
  );

  ipcMain.handle('db:delete', async (_event, baseId: string) => {
    suppressWatchBriefly();
    const ok = await deleteDatabase(activeVaultPath, baseId);
    if (ok) {
      if (baseId.endsWith('.base')) {
        scheduleTeamspaceFilePush(baseId, true);
      }
      scheduleAssetCleanup(activeVaultPath);
    }
    return ok;
  });

  ipcMain.handle('canvas:read', async (_event, canvasId: string) => {
    if (isExternalId(canvasId)) {
      const absPath = fromExternalId(canvasId);
      if (!absPath || !authorizedExternalFiles.has(absPath)) return null;
      return readExternalCanvas(absPath);
    }
    return readCanvas(activeVaultPath, canvasId);
  });

  ipcMain.handle(
    'canvas:write',
    async (_event, canvasId: string, data: import('../shared/types').CanvasData) => {
      if (isExternalId(canvasId)) {
        const absPath = fromExternalId(canvasId);
        if (!absPath || !authorizedExternalFiles.has(absPath)) {
          throw new Error('Unauthorized external file path.');
        }
        return writeExternalCanvas(absPath, data);
      }
      suppressWatchBriefly();
      const doc = await writeCanvas(activeVaultPath, canvasId, data);
      scheduleTeamspaceFilePush(doc.id, false);
      return doc;
    }
  );

  ipcMain.handle(
    'canvas:create',
    async (
      _event,
      options: {
        folder?: string;
        name: string;
        initialData?: import('../shared/types').CanvasData;
      }
    ) => {
      suppressWatchBriefly();
      const created = await createCanvas(activeVaultPath, options, activeLocale);
      scheduleTeamspaceFilePush(created.id, false);
      return created;
    }
  );

  ipcMain.handle(
    'canvas:rename',
    async (_event, canvasId: string, newName: string) => {
      suppressWatchBriefly();
      const renamed = await renameCanvas(activeVaultPath, canvasId, newName);
      if (renamed) {
        if (renamed.id !== canvasId) scheduleTeamspaceFilePush(canvasId, true);
        scheduleTeamspaceFilePush(renamed.id, false);
      }
      return renamed;
    }
  );

  ipcMain.handle(
    'canvas:move',
    async (_event, canvasId: string, targetFolder: string) => {
      suppressWatchBriefly();
      const moved = await moveCanvas(activeVaultPath, canvasId, targetFolder);
      if (moved) {
        if (moved.id !== canvasId) scheduleTeamspaceFilePush(canvasId, true);
        scheduleTeamspaceFilePush(moved.id, false);
      }
      return moved;
    }
  );

  ipcMain.handle('canvas:delete', async (_event, canvasId: string) => {
    suppressWatchBriefly();
    try {
      const absPath = resolveSafeAssetAbsPath(activeVaultPath, canvasId);
      await shell.trashItem(absPath);
      scheduleTeamspaceFilePush(canvasId, true);
      scheduleAssetCleanup(activeVaultPath);
      return true;
    } catch {
      const ok = await deleteCanvas(activeVaultPath, canvasId);
      if (ok) {
        scheduleTeamspaceFilePush(canvasId, true);
        scheduleAssetCleanup(activeVaultPath);
      }
      return ok;
    }
  });

  ipcMain.handle('ink:read', async (_event, docKey: string) =>
    readInk(activeVaultPath, docKey)
  );

  ipcMain.handle(
    'ink:write',
    async (_event, docKey: string, strokes: import('../shared/types').CanvasStroke[]) => {
      const result = await writeInk(activeVaultPath, docKey, strokes);
      scheduleTeamspaceFilePush(getInkSidecarRelPath(docKey), strokes.length === 0);
      return result;
    }
  );

  ipcMain.handle('buttons:read', async () =>
    readActionButtonsFile(activeVaultPath)
  );

  ipcMain.handle('buttons:write', async (_event, buttons: unknown[]) => {
    const ok = await writeActionButtonsFile(activeVaultPath, buttons);
    if (ok) scheduleTeamspaceFilePush(ACTION_BUTTONS_REL_PATH, false);
    return ok;
  });

  const resolveAuthorizedVaultPath = async (targetPath?: string): Promise<string> => {
    const trimmed = targetPath?.trim();
    if (!trimmed || path.resolve(trimmed) === path.resolve(activeVaultPath)) {
      return activeVaultPath;
    }
    const cfg = await loadConfig();
    const known = (cfg.recentVaults || []).some(
      (p) => path.resolve(p.path) === path.resolve(trimmed)
    );
    if (!known) {
      throw new Error('Unauthorized vault path.');
    }
    return trimmed;
  };

  ipcMain.handle('user:get-profile', async () => {
    const { profile, hasStoredProfile } = await ensureEd25519Profile();
    return hasStoredProfile ? profile : null;
  });

  ipcMain.handle('user:pick-avatar', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: activeLocale === 'en' ? 'Choose Profile Photo' : 'Profil Fotoğrafı Seç',
      properties: ['openFile'],
      filters: [
        {
          name: 'Images',
          extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'],
        },
      ],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    try {
      const img = nativeImage.createFromPath(res.filePaths[0]);
      if (img.isEmpty()) return null;
      const size = img.getSize();
      const side = Math.min(size.width, size.height);
      const cropped =
        side > 0
          ? img.crop({
              x: Math.floor((size.width - side) / 2),
              y: Math.floor((size.height - side) / 2),
              width: side,
              height: side,
            })
          : img;
      const resized = cropped.resize({ width: 192, height: 192, quality: 'good' });
      const jpegBuf = resized.toJPEG(85);
      return `data:image/jpeg;base64,${jpegBuf.toString('base64')}`;
    } catch {
      return null;
    }
  });

  ipcMain.handle(
    'user:save-profile',
    async (_event, payload: SaveUserProfilePayload) => {
      const saved = await saveLocalUserProfile(payload);
      try {
        suppressWatchBriefly();
        await syncUserProfileToVaultMembers(activeVaultPath, saved);
        scheduleTeamspaceFilePush('.kalem/members.json', false);
      } catch {
        // non-fatal
      }

      // Sync updated profile (displayName, username, color, avatar) to connected homeservers
      try {
        const tokens = await loadHomeserverTokens();
        const hosts = Object.entries(tokens);
        const defaultHs = await getResolvedAuthApiUrl();
        if (!tokens[defaultHs]) {
          const authRes = await ensureHomeserverToken(defaultHs);
          if (authRes.ok && authRes.token) {
            hosts.push([defaultHs, authRes.token]);
          }
        }
        await Promise.all(
          hosts.map(([hsUrl, tok]) =>
            updateRemoteIdentityProfile(hsUrl, tok, {
              displayName: saved.displayName,
              username: saved.username,
              color: saved.color,
              avatar: saved.avatar ?? '',
            }).catch(() => null)
          )
        );
      } catch {
        // offline safe
      }
      return saved;
    }
  );

  ipcMain.handle('identity:get-info', async (): Promise<DeviceIdentityInfo> => {
    const { profile, publicKey, keychainProtected, wordCount } =
      await ensureEd25519Profile();
    const defaultHomeserver = await getResolvedAuthApiUrl();
    const tokens = await loadHomeserverTokens();
    return {
      userId: profile.userId,
      discriminator: deriveUserDiscriminator(profile.userId),
      publicKey,
      defaultHomeserver,
      keychainProtected,
      connectedHosts: Object.keys(tokens),
      recoveryWordCount: wordCount,
    };
  });

  ipcMain.handle('identity:export-recovery-key', async () => {
    const { mnemonic } = await getOrCreateEd25519Seed();
    return mnemonic;
  });

  ipcMain.handle(
    'identity:import-recovery-key',
    async (_event, recoveryKey: string) => {
      const decoded = decodeRecoveryInput(recoveryKey || '');
      if (!decoded) {
        return {
          ok: false,
          error:
            activeLocale === 'en'
              ? 'Invalid recovery phrase. Enter a valid 12-word (or 24-word) BIP-39 seed phrase.'
              : 'Geçersiz kurtarma kelimeleri. Geçerli bir 12 (veya 24) kelimelik BIP-39 seed phrase girin.',
        };
      }
      const { seed, mnemonic, wordCount } = decoded;
      const prev = await getOrCreateLocalUserProfile();
      await saveEd25519Seed(seed, mnemonic);
      // Clear cached tokens from old keypair
      await saveHomeserverTokens({});

      const derived = deriveEd25519FromSeed(seed);
      const nextProfile: LocalUserProfile = {
        ...prev,
        userId: derived.userId,
        updatedAt: Date.now(),
      };
      const defaultHs = await getResolvedAuthApiUrl();
      // Authenticate with default homeserver to pull existing username/displayName/avatar if registered
      const authRes = await authenticateEd25519WithHomeserver(
        defaultHs,
        seed,
        nextProfile,
        `${os.hostname()} (${process.platform})`
      );
      if (authRes.ok && authRes.token) {
        await saveHomeserverTokens({ [defaultHs]: authRes.token });
        if (authRes.identity) {
          nextProfile.username = authRes.identity.username || nextProfile.username;
          nextProfile.displayName =
            authRes.identity.displayName || nextProfile.displayName;
          nextProfile.color = authRes.identity.color || nextProfile.color;
          nextProfile.avatar = authRes.identity.avatar ?? nextProfile.avatar;
        }
      }

      const profilePath = getUserProfilePath();
      await fs.mkdir(path.dirname(profilePath), { recursive: true });
      await fs.writeFile(profilePath, JSON.stringify(nextProfile, null, 2), 'utf8');
      if (activeVaultPath) {
        try {
          suppressWatchBriefly();
          await syncUserProfileToVaultMembers(activeVaultPath, nextProfile);
        } catch {
          // non-fatal
        }
      }

      void syncApprovedTeamspacesToSavedVaults({ force: true });

      return {
        ok: true,
        profile: nextProfile,
        identity: {
          userId: derived.userId,
          discriminator: deriveUserDiscriminator(derived.userId),
          publicKey: derived.publicKey,
          defaultHomeserver: defaultHs,
          keychainProtected: safeStorage.isEncryptionAvailable(),
          connectedHosts: authRes.ok ? [defaultHs] : [],
          recoveryWordCount: wordCount,
        },
      };
    }
  );

  ipcMain.handle('identity:set-default-homeserver', async (_event, rawUrl: string) => {
    const parsed = normalizeAuthApiUrl(rawUrl || '');
    if (!parsed.ok) {
      return {
        ok: false,
        url: await getResolvedAuthApiUrl(),
        error: parsed.error,
      };
    }
    const cfg = await loadConfig();
    await saveConfig({ ...cfg, authApiUrl: parsed.url });
    return { ok: true, url: parsed.url };
  });

  ipcMain.handle(
    'teamspace:publish',
    async (
      _event,
      options?: {
        name?: string;
        homeserverUrl?: string;
        joinPolicy?: 'invite_only' | 'request_approval';
      }
    ) => {
      if (!activeVaultPath) {
        return { ok: false, error: 'No active vault.' };
      }
      const apiUrl = options?.homeserverUrl
        ? (() => {
            const p = normalizeAuthApiUrl(options.homeserverUrl);
            return p.ok ? p.url : null;
          })()
        : await getResolvedAuthApiUrl();
      if (!apiUrl) {
        return { ok: false, error: 'Invalid homeserver URL.' };
      }

      const { profile } = await ensureEd25519Profile();
      const tokenRes = await ensureHomeserverToken(apiUrl);
      if (!tokenRes.ok || !tokenRes.token) {
        return { ok: false, error: tokenRes.error || 'Homeserver auth failed.' };
      }

      const existingCfg = await readTeamConfig(activeVaultPath, activeLocale);
      const name =
        options?.name?.trim() ||
        existingCfg.teamName?.trim() ||
        path.basename(activeVaultPath) ||
        'Team Vault';

      const createRes = await createRemoteTeamspace(apiUrl, tokenRes.token, {
        name,
        joinPolicy: options?.joinPolicy || 'request_approval',
      });
      if (!createRes.ok || !createRes.space) {
        return { ok: false, error: createRes.error || 'Could not create Teamspace.' };
      }

      suppressWatchBriefly(900);
      const savedCfg = await writeTeamConfig(
        activeVaultPath,
        {
          enabled: true,
          teamName: name,
          spaceId: createRes.space.spaceId,
          homeserverUrl: apiUrl,
          joinPolicy: createRes.space.joinPolicy,
          lastSyncedRev: 0,
        },
        activeLocale
      );
      activeVaultKind = 'team';
      await recordVaultProfile(activeVaultPath, 'team');
      await ensureBootstrapOwner(activeVaultPath, profile);

      // Push initial Vault snapshot to Durable Object
      await syncActiveTeamspace({ pushAllLocal: true });
      startTeamspaceBackgroundSync();

      return {
        ok: true,
        space: createRes.space,
        teamConfig: await readTeamConfig(activeVaultPath, activeLocale),
      };
    }
  );

  ipcMain.handle(
    'teamspace:join-by-id',
    async (
      _event,
      rawInput: string,
      explicitInviteCode?: string
    ): Promise<JoinTeamspaceResult> => {
      const parsed = parseTeamspaceAddress(rawInput || '');
      if (!parsed) {
        return {
          ok: false,
          error:
            activeLocale === 'en'
              ? 'Invalid Teamspace ID. Expected format: !spc_...:<server>'
              : 'Geçersiz Teamspace ID. Beklenen biçim: !spc_...:<sunucu>',
        };
      }
      const inviteCode = explicitInviteCode?.trim() || parsed.inviteCode;
      const tokenRes = await ensureHomeserverToken(parsed.apiUrl);
      if (!tokenRes.ok || !tokenRes.token) {
        return { ok: false, error: tokenRes.error || 'Could not authenticate with server.' };
      }

      const joinRes = await joinRemoteTeamspace(
        parsed.apiUrl,
        tokenRes.token,
        parsed.spaceId,
        inviteCode
      );
      if (!joinRes.ok || !joinRes.space) {
        return { ok: false, error: joinRes.error || 'Could not join Teamspace.' };
      }

      if (joinRes.status === 'pending') {
        // Clear any prior dismissal so once approved, it appears automatically in Saved Vaults
        const cfg = await loadConfig();
        if (cfg.dismissedSpaceIds?.includes(parsed.spaceId)) {
          await saveConfig({
            ...cfg,
            dismissedSpaceIds: cfg.dismissedSpaceIds.filter((id) => id !== parsed.spaceId),
          });
        }
        return {
          ok: true,
          status: 'pending',
          space: joinRes.space,
        };
      }

      // Clear any prior dismissal and materialize + activate the joined Teamspace
      const cfgBefore = await loadConfig();
      if (cfgBefore.dismissedSpaceIds?.includes(parsed.spaceId)) {
        await saveConfig({
          ...cfgBefore,
          dismissedSpaceIds: cfgBefore.dismissedSpaceIds.filter((id) => id !== parsed.spaceId),
        });
      }

      const targetVaultPath = await materializeApprovedTeamspaceVault(
        parsed.apiUrl,
        tokenRes.token,
        joinRes.space,
        { switchToIt: true }
      );

      // Switch active vault to the newly joined Teamspace
      activeVaultPath = targetVaultPath;
      activeVaultKind = 'team';
      await startWatcher(activeVaultPath);
      startTeamspaceBackgroundSync();
      clearVaultCache(activeVaultPath);
      const vaultIndex = await scanVault(activeVaultPath, activeLocale, {
        showHiddenFolders: activeShowHiddenFolders,
      });

      return {
        ok: true,
        status: 'active',
        space: joinRes.space,
        vaultPath: activeVaultPath,
        vaultIndex,
      };
    }
  );

  ipcMain.handle(
    'teamspace:create-invite',
    async (
      _event,
      options?: { permission?: MemberPermissionRole; maxUses?: number }
    ) => {
      const ctx = await getActiveSpaceContext();
      if (!ctx) {
        return {
          ok: false,
          error:
            activeLocale === 'en'
              ? 'Publish this Team Vault first to generate a Teamspace ID and invite code.'
              : 'Davet kodu üretmek için önce bu Ekip Vault için bir Teamspace ID oluştur.',
        };
      }
      const tokenRes = await ensureHomeserverToken(ctx.apiUrl);
      if (!tokenRes.ok || !tokenRes.token) {
        return { ok: false, error: tokenRes.error };
      }
      return createRemoteTeamspaceInvite(ctx.apiUrl, tokenRes.token, ctx.spaceId, {
        permission: options?.permission || 'editor',
        maxUses: options?.maxUses ?? 1,
      });
    }
  );

  ipcMain.handle(
    'teamspace:add-member-by-id',
    async (_event, userId: string, permission?: MemberPermissionRole) => {
      const ctx = await getActiveSpaceContext();
      if (!ctx) {
        return {
          ok: false,
          error:
            activeLocale === 'en'
              ? 'Publish this Team Vault as a Teamspace first.'
              : 'Önce bu Ekip Vault için bir Teamspace ID oluştur.',
        };
      }
      const tokenRes = await ensureHomeserverToken(ctx.apiUrl);
      if (!tokenRes.ok || !tokenRes.token) {
        return { ok: false, error: tokenRes.error };
      }
      const res = await addRemoteTeamspaceMemberById(
        ctx.apiUrl,
        tokenRes.token,
        ctx.spaceId,
        userId.trim(),
        permission || 'editor'
      );
      if (res.ok) {
        await syncActiveTeamspace();
      }
      return res;
    }
  );

  ipcMain.handle('teamspace:list-invites', async () => {
    const ctx = await getActiveSpaceContext();
    if (!ctx) return { ok: false, invites: [], error: 'Not connected to a Teamspace.' };
    const tokenRes = await ensureHomeserverToken(ctx.apiUrl);
    if (!tokenRes.ok || !tokenRes.token) {
      return { ok: false, invites: [], error: tokenRes.error };
    }
    return listRemoteTeamspaceInvites(ctx.apiUrl, tokenRes.token, ctx.spaceId);
  });

  ipcMain.handle('teamspace:list-pending-invites', async () => {
    const pending: ServerlessTeamspaceSummary[] = [];
    try {
      const defaultHs = await getResolvedAuthApiUrl();
      const storedTokens = await loadHomeserverTokens();
      const serverUrls = Array.from(
        new Set([defaultHs, ...Object.keys(storedTokens)].filter(Boolean))
      );
      const seenSpaceIds = new Set<string>();
      for (const apiUrl of serverUrls) {
        const tokenRes = await ensureHomeserverToken(apiUrl);
        if (!tokenRes.ok || !tokenRes.token) continue;
        let listRes = await listRemoteTeamspaces(apiUrl, tokenRes.token);
        if (!listRes.ok && listRes.error?.includes('401')) {
          const fresh = await ensureHomeserverToken(apiUrl, true);
          if (fresh.ok && fresh.token) {
            listRes = await listRemoteTeamspaces(apiUrl, fresh.token);
          }
        }
        if (!listRes.ok) continue;
        for (const space of listRes.spaces) {
          if (space.myStatus !== 'invited') continue;
          if (seenSpaceIds.has(space.spaceId)) continue;
          seenSpaceIds.add(space.spaceId);
          pending.push(space);
        }
      }
    } catch {
      // offline safe
    }
    return pending;
  });

  ipcMain.handle(
    'teamspace:decline-invite',
    async (_event, spaceId: string): Promise<{ ok: boolean; error?: string }> => {
      const parsed = parseTeamspaceAddress(spaceId);
      if (!parsed) return { ok: false, error: 'Invalid Teamspace ID.' };
      const { profile } = await ensureEd25519Profile();
      const tokenRes = await ensureHomeserverToken(parsed.apiUrl);
      if (!tokenRes.ok || !tokenRes.token) {
        return { ok: false, error: tokenRes.error };
      }
      return deleteRemoteSpaceMember(
        parsed.apiUrl,
        tokenRes.token,
        parsed.spaceId,
        profile.userId
      );
    }
  );

  ipcMain.handle('teamspace:revoke-invite', async (_event, code: string) => {
    const ctx = await getActiveSpaceContext();
    if (!ctx) return { ok: false, error: 'Not connected to a Teamspace.' };
    const tokenRes = await ensureHomeserverToken(ctx.apiUrl);
    if (!tokenRes.ok || !tokenRes.token) {
      return { ok: false, error: tokenRes.error };
    }
    return revokeRemoteTeamspaceInvite(ctx.apiUrl, tokenRes.token, ctx.spaceId, code);
  });

  ipcMain.handle(
    'teamspace:update-settings',
    async (
      _event,
      patch: { name?: string; joinPolicy?: 'invite_only' | 'request_approval' | 'open' }
    ) => {
      const ctx = await getActiveSpaceContext();
      if (!ctx) return { ok: false, error: 'Not connected to a Teamspace.' };
      const tokenRes = await ensureHomeserverToken(ctx.apiUrl);
      if (!tokenRes.ok || !tokenRes.token) {
        return { ok: false, error: tokenRes.error };
      }
      const res = await updateRemoteTeamspaceSettings(
        ctx.apiUrl,
        tokenRes.token,
        ctx.spaceId,
        patch
      );
      if (!res.ok) return res;
      suppressWatchBriefly();
      const teamConfig = await writeTeamConfig(
        activeVaultPath,
        {
          ...(patch.name ? { teamName: patch.name } : {}),
          ...(patch.joinPolicy ? { joinPolicy: patch.joinPolicy } : {}),
        },
        activeLocale
      );
      return { ok: true, space: res.space, teamConfig };
    }
  );

  ipcMain.handle('teamspace:leave', async () => {
    const ctx = await getActiveSpaceContext();
    if (!ctx) return { ok: false, error: 'Not connected to a Teamspace.' };
    const { profile } = await ensureEd25519Profile();
    const tokenRes = await ensureHomeserverToken(ctx.apiUrl);
    if (!tokenRes.ok || !tokenRes.token) {
      return { ok: false, error: tokenRes.error };
    }
    const res = await deleteRemoteSpaceMember(
      ctx.apiUrl,
      tokenRes.token,
      ctx.spaceId,
      profile.userId
    );
    if (!res.ok) return res;
    disconnectTeamspaceWebSocket();
    pendingSyncPushes.clear();
    suppressWatchBriefly();
    await writeTeamConfig(
      activeVaultPath,
      {
        spaceId: undefined,
        homeserverUrl: undefined,
        lastSyncedRev: undefined,
        lastSyncedAt: undefined,
      },
      activeLocale
    );
    emitTeamspaceStatus({ connected: false, wsConnected: false, rev: 0, syncing: false, peers: [] });
    return { ok: true };
  });

  ipcMain.handle(
    'teamspace:delete-remote',
    async (
      _event,
      options?: { deleteLocalFolder?: boolean }
    ): Promise<{ ok: boolean; switchedVault?: import('../shared/types').VaultIndex | null; error?: string }> => {
      const ctx = await getActiveSpaceContext();
      if (!ctx) return { ok: false, error: 'Not connected to a Teamspace.' };
      const tokenRes = await ensureHomeserverToken(ctx.apiUrl);
      if (!tokenRes.ok || !tokenRes.token) {
        return { ok: false, error: tokenRes.error };
      }

      const res = await deleteRemoteTeamspace(ctx.apiUrl, tokenRes.token, ctx.spaceId);
      if (!res.ok) return res;

      const deletedVaultPath = activeVaultPath;
      resetTeamspaceSessionForVaultSwitch();

      if (options?.deleteLocalFolder) {
        const cfg = await loadConfig();
        const remaining = (cfg.recentVaults || []).filter(
          (p) => path.resolve(p.path) !== path.resolve(deletedVaultPath)
        );
        const dismissed = Array.from(new Set([...(cfg.dismissedSpaceIds || []), ctx.spaceId]));

        let fallbackPath = remaining[0]?.path || path.join(app.getPath('documents'), 'Kalemlique Vault');
        await fs.mkdir(fallbackPath, { recursive: true });

        if (vaultWatcher) {
          await vaultWatcher.close().catch(() => {});
          vaultWatcher = null;
        }
        clearVaultCache(deletedVaultPath);

        activeVaultPath = fallbackPath;
        const nextTeamCfg = await readTeamConfig(activeVaultPath, activeLocale);
        activeVaultKind = nextTeamCfg.enabled
          ? 'team'
          : remaining[0]?.kind || 'personal';
        await ensureStarterVault(activeVaultPath, activeLocale);
        await saveConfig({
          ...cfg,
          vaultPath: activeVaultPath,
          vaultKind: activeVaultKind,
          recentVaults: remaining,
          dismissedSpaceIds: dismissed,
        });
        await recordVaultProfile(activeVaultPath, activeVaultKind);
        await startWatcher(activeVaultPath);

        const protectedDirs = [
          os.homedir(),
          app.getPath('documents'),
          app.getPath('desktop'),
          app.getPath('downloads'),
          app.getPath('userData'),
          activeVaultPath,
        ];
        if (isSafeTrashableVaultPath(deletedVaultPath, protectedDirs)) {
          try {
            await shell.trashItem(path.resolve(deletedVaultPath));
          } catch {
            // non-fatal if OS could not trash folder
          }
        }

        if (activeVaultKind === 'team' && nextTeamCfg.spaceId) {
          void syncActiveTeamspace({ includeMembers: true, includeAssets: true });
        } else {
          emitTeamspaceStatus({ connected: false, wsConnected: false, rev: 0, syncing: false, peers: [] });
        }
        const switchedVault = await scanVault(activeVaultPath, activeLocale, {
          showHiddenFolders: activeShowHiddenFolders,
        });
        return { ok: true, switchedVault };
      }

      suppressWatchBriefly(800);
      await writeTeamConfig(
        deletedVaultPath,
        {
          enabled: false,
          spaceId: undefined,
          homeserverUrl: undefined,
          closedAt: null,
          lastSyncedRev: undefined,
          lastSyncedAt: undefined,
        },
        activeLocale
      );
      activeVaultKind = 'personal';
      const cfg = await loadConfig();
      const dismissed = Array.from(
        new Set([...(cfg.dismissedSpaceIds || []), ctx.spaceId])
      );
      await saveConfig({
        ...cfg,
        vaultKind: 'personal',
        dismissedSpaceIds: dismissed,
      });
      await recordVaultProfile(deletedVaultPath, 'personal');
      clearVaultCache(deletedVaultPath);
      emitTeamspaceStatus({ connected: false, wsConnected: false, rev: 0, syncing: false, peers: [] });
      const switchedVault = await scanVault(deletedVaultPath, activeLocale, {
        showHiddenFolders: activeShowHiddenFolders,
      });
      return { ok: true, switchedVault };
    }
  );

  ipcMain.handle('teamspace:set-presence', async (_event, activeNoteId?: string) => {
    const safeNoteId =
      activeNoteId && !isPrivateVaultPath(activeNoteId) ? activeNoteId : undefined;
    teamspaceActiveNoteId = safeNoteId;
    if (teamspaceWs && teamspaceWsConnected) {
      try {
        teamspaceWs.send(
          JSON.stringify({
            type: 'presence:update',
            activeNoteId: safeNoteId || '',
          })
        );
      } catch {
        // ignore
      }
    }
  });

  ipcMain.handle(
    'teamspace:yjs-send',
    async (_event, message: TeamspaceYjsOutgoingMessage): Promise<boolean> => {
      const cleanPath =
        'path' in message && typeof message.path === 'string'
          ? normalizeTeamspacePath(message.path)
          : '';
      if (cleanPath && isPrivateVaultPath(cleanPath)) {
        return false;
      }
      if (message.type === 'yjs:join' && cleanPath) {
        activeYjsPaths.add(cleanPath);
        recentlyLeftYjsPaths.delete(cleanPath);
      } else if (message.type === 'yjs:leave' && cleanPath) {
        activeYjsPaths.delete(cleanPath);
        recentlyLeftYjsPaths.set(cleanPath, Date.now());
      }
      if (!teamspaceWs || !teamspaceWsConnected || teamspaceWs.readyState !== 1) {
        return false;
      }
      try {
        const normalizedMsg = cleanPath ? { ...message, path: cleanPath } : message;
        teamspaceWs.send(JSON.stringify(normalizedMsg));
        return true;
      } catch {
        return false;
      }
    }
  );

  ipcMain.handle('teamspace:sync-now', async () =>
    syncActiveTeamspace({ includeMembers: true, includeAssets: true })
  );

  ipcMain.handle('teamspace:sync-status', async (): Promise<TeamspaceSyncStatus> => {
    const ctx = await getActiveSpaceContext();
    if (!ctx) {
      return { connected: false, wsConnected: false, rev: 0, syncing: false, peers: [] };
    }
    return {
      connected: true,
      wsConnected: teamspaceWsConnected,
      spaceId: ctx.spaceId,
      host: ctx.host,
      rev: ctx.teamConfig.lastSyncedRev || 0,
      syncing: teamspaceSyncInFlight,
      lastSyncedAt: ctx.teamConfig.lastSyncedAt,
      conflictCount: teamspaceConflictCount,
      peers: teamspacePeers,
      error: teamspaceLastError,
    };
  });

  ipcMain.handle('auth:get-state', async (): Promise<AuthState> => {
    const apiUrl = await getResolvedAuthApiUrl();
    const token = await readSecretValue(AUTH_SESSION_TOKEN_SECRET_KEY);
    if (!token) {
      return {
        authenticated: false,
        user: null,
        apiUrl,
        pendingInvites: [],
      };
    }

    const res = await fetchAuthMeRemote(apiUrl, token);
    if (res.ok && res.user) {
      await syncAuthUserIntoLocalProfile(res.user);
      return {
        authenticated: true,
        user: res.user,
        apiUrl,
        pendingInvites: res.pendingInvites || [],
        offline: false,
      };
    }
    if (res.unauthorized) {
      await deleteSecretValue(AUTH_SESSION_TOKEN_SECRET_KEY);
      const cfg = await loadConfig();
      await saveConfig({ ...cfg, cachedAuthUser: null });
      return {
        authenticated: false,
        user: null,
        apiUrl,
        pendingInvites: [],
      };
    }

    // Offline / server unreachable: keep cached verified identity if present
    const cfg = await loadConfig();
    if (cfg.cachedAuthUser) {
      return {
        authenticated: true,
        user: cfg.cachedAuthUser,
        apiUrl,
        pendingInvites: [],
        offline: true,
      };
    }
    return {
      authenticated: false,
      user: null,
      apiUrl,
      pendingInvites: [],
      offline: true,
    };
  });

  ipcMain.handle('auth:set-api-url', async (_event, rawUrl: string) => {
    const parsed = normalizeAuthApiUrl(rawUrl || '');
    if (!parsed.ok) {
      return {
        ok: false,
        apiUrl: await getResolvedAuthApiUrl(),
        error: parsed.error,
      };
    }
    const cfg = await loadConfig();
    await saveConfig({ ...cfg, authApiUrl: parsed.url });
    return { ok: true, apiUrl: parsed.url };
  });

  ipcMain.handle(
    'auth:request-otp',
    async (_event, email: string, locale?: ResolvedLocale) => {
      const apiUrl = await getResolvedAuthApiUrl();
      return requestAuthOtpRemote(apiUrl, email, locale || activeLocale);
    }
  );

  ipcMain.handle(
    'auth:verify-otp',
    async (_event, email: string, code: string) => {
      const apiUrl = await getResolvedAuthApiUrl();
      const deviceName = `${os.hostname()} (${process.platform})`;
      const res = await verifyAuthOtpRemote(apiUrl, email, code, deviceName);
      if (!res.ok || !res.token || !res.user) {
        return { ok: false, error: res.error || 'Verification failed.' };
      }

      const stored = await writeSecretValue(AUTH_SESSION_TOKEN_SECRET_KEY, res.token);
      if (!stored) {
        return {
          ok: false,
          error:
            'OS Keychain encryption is unavailable on this machine; session could not be stored securely.',
        };
      }

      await syncAuthUserIntoLocalProfile(res.user);
      return {
        ok: true,
        user: res.user,
        isNewUser: res.isNewUser,
        pendingInvites: res.pendingInvites || [],
      };
    }
  );

  ipcMain.handle(
    'auth:update-profile',
    async (_event, payload: AuthProfileUpdatePayload) => {
      const apiUrl = await getResolvedAuthApiUrl();
      const token = await readSecretValue(AUTH_SESSION_TOKEN_SECRET_KEY);
      if (!token) {
        return { ok: false, error: 'Please sign in first.', code: 'UNAUTHORIZED' };
      }
      const res = await updateAuthProfileRemote(apiUrl, token, payload);
      if (res.ok && res.user) {
        await syncAuthUserIntoLocalProfile(res.user);
      }
      return res;
    }
  );

  ipcMain.handle('auth:check-username', async (_event, username: string) => {
    const apiUrl = await getResolvedAuthApiUrl();
    const token = await readSecretValue(AUTH_SESSION_TOKEN_SECRET_KEY);
    return checkAuthUsernameRemote(apiUrl, username, token);
  });

  ipcMain.handle('auth:logout', async () => {
    const apiUrl = await getResolvedAuthApiUrl();
    const token = await readSecretValue(AUTH_SESSION_TOKEN_SECRET_KEY);
    if (token) {
      try {
        await logoutAuthRemote(apiUrl, token);
      } catch {
        // non-fatal if offline
      }
    }
    await deleteSecretValue(AUTH_SESSION_TOKEN_SECRET_KEY);
    const cfg = await loadConfig();
    await saveConfig({ ...cfg, cachedAuthUser: null });
    return true;
  });

  ipcMain.handle('auth:accept-cloud-invite', async (_event, inviteToken: string) => {
    const apiUrl = await getResolvedAuthApiUrl();
    const token = await readSecretValue(AUTH_SESSION_TOKEN_SECRET_KEY);
    if (!token) {
      return { ok: false, error: 'Please sign in first.' };
    }
    const cloudRes = await acceptCloudInviteRemote(apiUrl, token, inviteToken);
    if (!cloudRes.ok) {
      return { ok: false, error: cloudRes.error };
    }
    let member = null;
    if (activeVaultPath) {
      try {
        suppressWatchBriefly();
        const profile = await getOrCreateLocalUserProfile();
        member = await acceptTeamInvite(activeVaultPath, profile, inviteToken);
      } catch {
        member = null;
      }
    }
    return { ok: true, invite: cloudRes.invite, member };
  });

  ipcMain.handle('team:get-config', async () =>
    readTeamConfig(activeVaultPath, activeLocale)
  );

  ipcMain.handle(
    'team:save-config',
    async (_event, patch: Partial<TeamConfig>) => {
      suppressWatchBriefly();
      const saved = await writeTeamConfig(activeVaultPath, patch, activeLocale);
      if (typeof patch.enabled === 'boolean') {
        activeVaultKind = saved.enabled ? 'team' : 'personal';
        await recordVaultProfile(activeVaultPath, activeVaultKind);
        if (saved.enabled) {
          try {
            const profile = await getOrCreateLocalUserProfile();
            await ensureBootstrapOwner(activeVaultPath, profile);
          } catch {
            // non-fatal
          }
          void connectTeamspaceWebSocket();
        } else {
          disconnectTeamspaceWebSocket();
        }
      }
      if (patch.teamName !== undefined || patch.joinPolicy !== undefined) {
        const ctx = await getActiveSpaceContext();
        if (ctx) {
          const tokenRes = await ensureHomeserverToken(ctx.apiUrl);
          if (tokenRes.ok && tokenRes.token) {
            void updateRemoteTeamspaceSettings(ctx.apiUrl, tokenRes.token, ctx.spaceId, {
              ...(patch.teamName !== undefined ? { name: patch.teamName } : {}),
              ...(patch.joinPolicy !== undefined ? { joinPolicy: patch.joinPolicy } : {}),
            });
          }
        }
      }
      return saved;
    }
  );

  ipcMain.handle('team:request-join', async () => {
    suppressWatchBriefly();
    const profile = await getOrCreateLocalUserProfile();
    return requestJoinTeam(activeVaultPath, profile);
  });

  ipcMain.handle(
    'team:save-members-base',
    async (_event, config: DatabaseConfig) => {
      suppressWatchBriefly();
      return writeMembersBase(activeVaultPath, config, activeLocale);
    }
  );

  ipcMain.handle('team:list-members', async (_event, targetVaultPath?: string) => {
    const resolved = await resolveAuthorizedVaultPath(targetVaultPath);
    try {
      await fs.access(resolved);
    } catch {
      return [];
    }
    return listMembers(resolved);
  });

  ipcMain.handle(
    'team:create-member',
    async (_event, payload: CreateMemberPayload) => {
      const resolved = await resolveAuthorizedVaultPath(payload.vaultPath);
      if (path.resolve(resolved) === path.resolve(activeVaultPath)) {
        suppressWatchBriefly();
      }
      return createMember(resolved, payload, activeLocale);
    }
  );

  ipcMain.handle(
    'team:invite-member',
    async (_event, payload: InviteMemberPayload) => {
      const resolved = await resolveAuthorizedVaultPath(payload.vaultPath);
      if (path.resolve(resolved) === path.resolve(activeVaultPath)) {
        suppressWatchBriefly();
      }
      const inviter = await getOrCreateLocalUserProfile();
      const invited = await inviteMemberByEmail(resolved, payload, inviter);

      // If signed in to Auth API, also dispatch real server-side invite email (Resend / dev-preview)
      const token = await readSecretValue(AUTH_SESSION_TOKEN_SECRET_KEY);
      if (token && invited.inviteToken) {
        try {
          const apiUrl = await getResolvedAuthApiUrl();
          const teamCfg = await readTeamConfig(resolved, activeLocale);
          const vaultName =
            teamCfg.teamName?.trim() || path.basename(resolved) || 'Team Vault';
          const cloudRes = await createCloudInviteRemote(apiUrl, token, {
            vaultId: path.basename(resolved),
            vaultName,
            email: payload.email,
            permission: invited.permission,
            message: payload.message,
            inviteToken: invited.inviteToken,
            locale: activeLocale,
          });
          if (cloudRes.ok && cloudRes.delivery) {
            return { ...invited, emailDelivery: cloudRes.delivery };
          }
        } catch {
          // fall back silently to local invite
        }
      }
      return { ...invited, emailDelivery: 'local' as const };
    }
  );

  ipcMain.handle(
    'team:accept-invite',
    async (_event, inviteToken?: string) => {
      suppressWatchBriefly();
      const profile = await getOrCreateLocalUserProfile();
      const activated = await acceptTeamInvite(activeVaultPath, profile, inviteToken);
      if (inviteToken) {
        const token = await readSecretValue(AUTH_SESSION_TOKEN_SECRET_KEY);
        if (token) {
          try {
            const apiUrl = await getResolvedAuthApiUrl();
            await acceptCloudInviteRemote(apiUrl, token, inviteToken);
          } catch {
            // non-fatal
          }
        }
      }
      return activated;
    }
  );

  ipcMain.handle(
    'team:update-member',
    async (_event, payload: UpdateMemberPayload) => {
      const resolved = await resolveAuthorizedVaultPath(payload.vaultPath);
      if (path.resolve(resolved) === path.resolve(activeVaultPath)) {
        suppressWatchBriefly();
      }
      const updated = await updateMember(resolved, payload);
      if (updated && path.resolve(resolved) === path.resolve(activeVaultPath)) {
        scheduleTeamspaceFilePush('.kalem/members.json', false);
        // Mirror permission/status updates to remote Teamspace D1 if connected
        const ctx = await getActiveSpaceContext();
        if (ctx && updated.userId && (payload.permission || payload.status)) {
          const tokenRes = await ensureHomeserverToken(ctx.apiUrl);
          if (tokenRes.ok && tokenRes.token) {
            void updateRemoteSpaceMember(
              ctx.apiUrl,
              tokenRes.token,
              ctx.spaceId,
              updated.userId,
              {
                permission: payload.permission,
                status: payload.status,
              }
            );
          }
        }
      }
      return updated;
    }
  );

  ipcMain.handle(
    'team:delete-member',
    async (_event, memberId: string, targetVaultPath?: string) => {
      const resolved = await resolveAuthorizedVaultPath(targetVaultPath);
      const isActive = path.resolve(resolved) === path.resolve(activeVaultPath);
      let targetUserId: string | undefined;
      if (isActive) {
        const existing = await listMembers(resolved);
        targetUserId = existing.find((m) => m.id === memberId)?.userId;
        suppressWatchBriefly();
      }
      const deleted = await deleteMember(resolved, memberId);
      if (deleted && isActive) {
        scheduleTeamspaceFilePush('.kalem/members.json', false);
        const ctx = await getActiveSpaceContext();
        if (ctx && targetUserId) {
          const tokenRes = await ensureHomeserverToken(ctx.apiUrl);
          if (tokenRes.ok && tokenRes.token) {
            await deleteRemoteSpaceMember(
              ctx.apiUrl,
              tokenRes.token,
              ctx.spaceId,
              targetUserId
            );
          }
        }
      }
      return deleted;
    }
  );

  ipcMain.handle(
    'asset:save',
    async (_event, payload: { fileName: string; base64Data: string; contextPath?: string }) => {
      suppressWatchBriefly();
      const cleanBase64 = payload.base64Data.includes(',')
        ? payload.base64Data.split(',')[1]
        : payload.base64Data;
      const buf = Buffer.from(cleanBase64, 'base64');
      const saved = await saveAssetBuffer(
        activeVaultPath,
        payload.fileName,
        buf,
        payload.contextPath
      );
      if (activeVaultKind === 'team') {
        void syncActiveTeamspace({ includeMembers: false, includeAssets: true });
      }
      return {
        ...saved,
        url: `kalem-asset://vault/${encodeURI(saved.relativePath)}`,
      };
    }
  );

  ipcMain.handle('vault:cleanup-assets', async () => {
    if (!activeVaultPath) return { deletedCount: 0, freedBytes: 0 };
    suppressWatchBriefly();
    return cleanupUnusedAssets(activeVaultPath);
  });

  let assetCleanupTimer: NodeJS.Timeout | null = null;
  const scheduleAssetCleanup = (vaultDir: string) => {
    if (!vaultDir) return;
    if (assetCleanupTimer) clearTimeout(assetCleanupTimer);
    assetCleanupTimer = setTimeout(() => {
      assetCleanupTimer = null;
      if (activeVaultPath === vaultDir) {
        void cleanupUnusedAssets(vaultDir);
      }
    }, 1500);
  };

  ipcMain.handle(
    'asset:pick',
    async (_event, options?: { kind?: 'image' | 'media' | 'pdf' | 'any' }) => {
      if (!mainWindow) return null;
      const kind = options?.kind || 'any';
      const filters =
        kind === 'image'
          ? [
              {
                name: activeLocale === 'en' ? 'Images' : 'Görseller',
                extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif'],
              },
            ]
          : kind === 'media'
            ? [
                {
                  name:
                    activeLocale === 'en'
                      ? 'Media (Image, Video, Audio)'
                      : 'Medya (Görsel, Video, Ses)',
                  extensions: [
                    'png',
                    'jpg',
                    'jpeg',
                    'gif',
                    'webp',
                    'svg',
                    'avif',
                    'mp4',
                    'webm',
                    'mov',
                    'm4v',
                    'ogv',
                    'mp3',
                    'wav',
                    'ogg',
                    'm4a',
                    'flac',
                    'aac',
                    'opus',
                  ],
                },
                {
                  name: activeLocale === 'en' ? 'Images' : 'Görseller',
                  extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif'],
                },
                {
                  name: activeLocale === 'en' ? 'Videos' : 'Videolar',
                  extensions: ['mp4', 'webm', 'mov', 'm4v', 'ogv'],
                },
                {
                  name: activeLocale === 'en' ? 'Audio' : 'Ses Dosyaları',
                  extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus'],
                },
              ]
            : kind === 'pdf'
              ? [
                  {
                    name: 'PDF',
                    extensions: ['pdf'],
                  },
                ]
              : undefined;
      const title =
        activeLocale === 'en'
          ? kind === 'image'
            ? 'Choose Image'
            : kind === 'media'
              ? 'Choose Media (Image, Video, Audio)'
              : kind === 'pdf'
                ? 'Choose PDF'
                : 'Attach File'
          : kind === 'image'
            ? 'Görsel Seç'
            : kind === 'media'
              ? 'Medya Seç (Görsel, Video, Ses)'
              : kind === 'pdf'
                ? 'PDF Seç'
                : 'Dosya Ekle';
      const res = await dialog.showOpenDialog(mainWindow, {
        title,
        properties: ['openFile'],
        filters,
      });
      if (res.canceled || res.filePaths.length === 0) return null;
      const pickedPath = res.filePaths[0];
      const buf = await fs.readFile(pickedPath);
      suppressWatchBriefly();
      const saved = await saveAssetBuffer(
        activeVaultPath,
        path.basename(pickedPath),
        buf
      );
      if (activeVaultKind === 'team') {
        void syncActiveTeamspace({ includeMembers: false, includeAssets: true });
      }
      return {
        ...saved,
        url: `kalem-asset://vault/${encodeURI(saved.relativePath)}`,
      };
    }
  );

  ipcMain.handle('asset:open', async (_event, relativePath: string) => {
    try {
      const absPath = resolveSafeAssetAbsPath(activeVaultPath, relativePath);
      const errMsg = await shell.openPath(absPath);
      return errMsg === '';
    } catch {
      return false;
    }
  });

  ipcMain.handle('link:fetch-preview', async (_event, rawUrl: string) => {
    const fallback = (urlStr: string) => {
      try {
        const u = new URL(urlStr);
        const host = u.hostname.replace(/^www\./, '');
        return {
          url: u.toString(),
          title: host,
          siteName: host,
          favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(u.hostname)}&sz=64`,
        };
      } catch {
        return { url: rawUrl, title: rawUrl };
      }
    };

    try {
      const parsed = new URL(String(rawUrl || '').trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return fallback(rawUrl);
      }
      const host = parsed.hostname.toLowerCase();
      // SSRF guard: block loopback and private RFC1918/link-local addresses
      if (
        host === 'localhost' ||
        host.endsWith('.local') ||
        host === '::1' ||
        /^127\./.test(host) ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^169\.254\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host)
      ) {
        return fallback(parsed.toString());
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const res = await fetch(parsed.toString(), {
          method: 'GET',
          redirect: 'follow',
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (compatible; KalemliqueBookmarkBot/1.0)',
            Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          },
        });
        const finalUrl = res.url || parsed.toString();
        const finalParsed = new URL(finalUrl);
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || !contentType.includes('text/html')) {
          return fallback(finalUrl);
        }

        // Read at most 256 KB to extract <head> metadata safely
        const reader = res.body?.getReader();
        let html = '';
        if (reader) {
          const decoder = new TextDecoder('utf-8');
          let bytes = 0;
          while (bytes < 262144) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              bytes += value.byteLength;
              html += decoder.decode(value, { stream: true });
              if (html.toLowerCase().includes('</head>')) break;
            }
          }
          try {
            await reader.cancel();
          } catch {
            // ignore
          }
        } else {
          html = (await res.text()).slice(0, 262144);
        }

        const decodeEntities = (s: string) =>
          s
            .replace(/&amp;/gi, '&')
            .replace(/&quot;/gi, '"')
            .replace(/&#39;|&apos;/gi, "'")
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
            .replace(/\s+/g, ' ')
            .trim();

        const getMeta = (keys: string[]): string => {
          const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
          for (const key of keys) {
            const target = key.toLowerCase();
            for (const tag of metaTags) {
              const nameMatch = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i);
              if (!nameMatch || nameMatch[1].toLowerCase() !== target) continue;
              const contentMatch = tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i);
              if (contentMatch && contentMatch[1].trim()) {
                return decodeEntities(contentMatch[1]);
              }
            }
          }
          return '';
        };

        const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const title =
          getMeta(['og:title', 'twitter:title']) ||
          (titleTagMatch ? decodeEntities(titleTagMatch[1]) : '') ||
          finalParsed.hostname.replace(/^www\./, '');
        const description = getMeta([
          'og:description',
          'twitter:description',
          'description',
        ]);
        const siteName =
          getMeta(['og:site_name']) || finalParsed.hostname.replace(/^www\./, '');
        const rawImage = getMeta([
          'og:image',
          'og:image:secure_url',
          'twitter:image',
        ]);

        const resolveMaybeRelative = (href: string): string | undefined => {
          if (!href) return undefined;
          try {
            const u = new URL(href, finalUrl);
            if (u.protocol === 'http:' || u.protocol === 'https:') {
              return u.toString();
            }
          } catch {
            // ignore
          }
          return undefined;
        };

        let faviconHref = '';
        const linkTags = html.match(/<link\b[^>]*>/gi) || [];
        for (const tag of linkTags) {
          const relMatch = tag.match(/\brel\s*=\s*["']([^"']+)["']/i);
          if (!relMatch || !/\bicon\b/i.test(relMatch[1])) continue;
          const hrefMatch = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
          if (hrefMatch && hrefMatch[1].trim()) {
            faviconHref = hrefMatch[1].trim();
            break;
          }
        }

        return {
          url: finalUrl,
          title: title.slice(0, 200),
          description: description ? description.slice(0, 320) : undefined,
          image: resolveMaybeRelative(rawImage),
          favicon:
            resolveMaybeRelative(faviconHref) ||
            `https://www.google.com/s2/favicons?domain=${encodeURIComponent(finalParsed.hostname)}&sz=64`,
          siteName: siteName.slice(0, 80),
        };
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return fallback(rawUrl);
    }
  });

  // Encrypted Secret Store (OS Keychain / DPAPI via electron.safeStorage)
  ipcMain.handle('secrets:available', async () =>
    safeStorage.isEncryptionAvailable()
  );

  // Google Calendar OAuth & REST API v3 Service
  const googleCalendarService = new GoogleCalendarService({
    secrets: {
      read: readSecretValue,
      write: writeSecretValue,
      del: deleteSecretValue,
    },
    userDataPath: app.getPath('userData'),
  });

  ipcMain.handle('gcal:status', async () => googleCalendarService.getStatus());
  ipcMain.handle(
    'gcal:save-client-config',
    async (_event, config: { clientId: string; clientSecret?: string }) =>
      googleCalendarService.saveClientConfig(config)
  );
  ipcMain.handle('gcal:connect', async () => googleCalendarService.connect());
  ipcMain.handle('gcal:disconnect', async () =>
    googleCalendarService.disconnect()
  );
  ipcMain.handle('gcal:list-calendars', async () =>
    googleCalendarService.listCalendars()
  );
  ipcMain.handle(
    'gcal:create-calendar',
    async (_event, params: { summary: string; description?: string }) =>
      googleCalendarService.createCalendar(params)
  );
  ipcMain.handle(
    'gcal:ensure-vault-calendar',
    async (_event, params: { vaultName: string }) =>
      googleCalendarService.ensureVaultCalendar(params)
  );
  ipcMain.handle(
    'gcal:list-events',
    async (
      _event,
      params: { calendarId: string; timeMin?: string; timeMax?: string }
    ) => googleCalendarService.listEvents(params)
  );
  ipcMain.handle(
    'gcal:create-event',
    async (_event, params: { calendarId: string; event: any }) =>
      googleCalendarService.createEvent(params)
  );
  ipcMain.handle(
    'gcal:update-event',
    async (
      _event,
      params: { calendarId: string; eventId: string; event: any }
    ) => googleCalendarService.updateEvent(params)
  );
  ipcMain.handle(
    'gcal:delete-event',
    async (_event, params: { calendarId: string; eventId: string }) =>
      googleCalendarService.deleteEvent(params)
  );
  ipcMain.handle('gcal:get-sync-meta', async (_event, baseId: string) =>
    googleCalendarService.getSyncMeta(baseId)
  );
  ipcMain.handle(
    'gcal:set-sync-meta',
    async (
      _event,
      baseId: string,
      meta: { lastSyncedAt?: string; calendarId?: string }
    ) => googleCalendarService.setSyncMeta(baseId, meta)
  );

  // Google Drive (Shared Drives) OAuth & REST API v3 Service
  const googleDriveService = new GoogleDriveService({
    secrets: {
      read: readSecretValue,
      write: writeSecretValue,
      del: deleteSecretValue,
    },
  });

  ipcMain.handle('gdrive:status', async () => googleDriveService.getStatus());
  ipcMain.handle('gdrive:connect', async () => googleDriveService.connect());
  ipcMain.handle('gdrive:disconnect', async () =>
    googleDriveService.disconnect()
  );
  ipcMain.handle('gdrive:list-drives', async () =>
    googleDriveService.listSharedDrives()
  );
  ipcMain.handle(
    'gdrive:list-files',
    async (
      _event,
      params: {
        driveId?: string;
        folderId?: string;
        sharedWithMe?: boolean;
        query?: string;
      }
    ) => googleDriveService.listFiles(params)
  );
  ipcMain.handle(
    'gdrive:download-file',
    async (
      _event,
      params: { fileId: string; fileName: string; mimeType: string }
    ) => googleDriveService.downloadFile(params)
  );

  ipcMain.handle('secrets:set', async (_event, key: string, value: string) => {
    if (!key || !safeStorage.isEncryptionAvailable()) return false;
    const encrypted = safeStorage.encryptString(value).toString('base64');
    const map = await loadSecretsMap();
    map[key] = encrypted;
    await saveSecretsMap(map);
    return true;
  });

  ipcMain.handle('secrets:get', async (_event, key: string) => {
    if (!key || !safeStorage.isEncryptionAvailable()) return null;
    const map = await loadSecretsMap();
    const encrypted = map[key];
    if (!encrypted) return null;
    try {
      return safeStorage.decryptString(Buffer.from(encrypted, 'base64'));
    } catch {
      return null;
    }
  });

  ipcMain.handle('secrets:delete', async (_event, key: string) => {
    if (!key) return false;
    const map = await loadSecretsMap();
    if (!(key in map)) return true;
    delete map[key];
    await saveSecretsMap(map);
    return true;
  });

  // OS System Accent Color Detection (macOS / Windows)
  ipcMain.handle('system:accent-color', async () => readSystemAccentColor());

  // Native OS Emoji Picker (macOS Character Viewer / Windows Emoji Panel)
  ipcMain.handle('system:show-emoji-panel', () => {
    if (app.isEmojiPanelSupported()) {
      app.showEmojiPanel();
      return true;
    }
    return false;
  });

  // Sync Native Application Menu Language (TR / EN)
  ipcMain.handle('app:set-locale', async (_event, locale: ResolvedLocale) => {
    const resolved: ResolvedLocale = locale === 'tr' ? 'tr' : 'en';
    activeLocale = resolved;
    Menu.setApplicationMenu(
      buildApplicationMenu({
        getMainWindow: () => mainWindow,
        getActiveVaultPath: () => activeVaultPath,
        locale: resolved,
      })
    );
    if (process.platform === 'win32' && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setMenuBarVisibility(false);
    }
  });

  // Sync Windows custom TitleBarOverlay colors with active theme
  ipcMain.handle(
    'window:set-titlebar-overlay',
    (_event, options: TitleBarOverlayConfig) => {
      if (process.platform !== 'win32') return;
      if (!mainWindow || mainWindow.isDestroyed()) return;
      try {
        if (typeof mainWindow.setTitleBarOverlay === 'function') {
          mainWindow.setTitleBarOverlay({
            color: options.color,
            symbolColor: options.symbolColor,
            height: options.height ?? 35,
          });
        }
        if (options.color && /^#[0-9a-fA-F]{6}$/.test(options.color)) {
          mainWindow.setBackgroundColor(options.color);
        }
      } catch {
        // Ignore on unsupported window states
      }
    }
  );

  // Sync live OS Taskbar / Dock app icon + persistent macOS bundle / Windows shortcut icon
  ipcMain.handle(
    'app:set-icon',
    async (
      _event,
      pngDataUrl: string,
      options?: { syncOsBundle?: boolean }
    ): Promise<boolean> => {
      if (
        typeof pngDataUrl !== 'string' ||
        !pngDataUrl.startsWith('data:image/png;base64,') ||
        pngDataUrl.length > 2 * 1024 * 1024
      ) {
        return false;
      }
      try {
        const base64 = pngDataUrl.slice('data:image/png;base64,'.length);
        const pngBuf = Buffer.from(base64, 'base64');
        const img = nativeImage.createFromBuffer(pngBuf);
        if (img.isEmpty()) return false;
        const syncOsBundle = options?.syncOsBundle !== false;

        // 1. Persist cached icon for instant boot + schedule macOS bundle sync
        await persistAndApplyOsAppIcon(app.getPath('userData'), pngBuf, {
          syncOsBundle,
        }).catch(() => null);

        // 2. Immediately update runtime Dock / Taskbar / Window icon
        if (process.platform === 'darwin') {
          app.dock?.setIcon(img);
        } else if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setIcon(img);
        }
        return true;
      } catch {
        return false;
      }
    }
  );

  // Reset cached + persistent macOS/Windows OS icon back to the bundled default icon
  ipcMain.handle('app:reset-os-icon', async (): Promise<boolean> => {
    try {
      await resetOsAppIcon(app.getPath('userData'));
      const defImg = resolveDefaultAppIcon();
      if (defImg) {
        if (process.platform === 'darwin') {
          app.dock?.setIcon(defImg);
        } else if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setIcon(defImg);
        }
      }
      return true;
    } catch {
      return false;
    }
  });

  // Execute native menu roles/commands from custom VS Code-style Windows MenuBar
  ipcMain.handle(
    'window:menu-command',
    (_event, command: WindowMenuCommand): boolean => {
      if (!mainWindow || mainWindow.isDestroyed()) return false;
      const wc = mainWindow.webContents;
      switch (command) {
        case 'undo':
          wc.undo();
          return true;
        case 'redo':
          wc.redo();
          return true;
        case 'cut':
          wc.cut();
          return true;
        case 'copy':
          wc.copy();
          return true;
        case 'paste':
          wc.paste();
          return true;
        case 'paste-plain':
          wc.pasteAndMatchStyle();
          return true;
        case 'delete':
          wc.delete();
          return true;
        case 'select-all':
          wc.selectAll();
          return true;
        case 'reveal-vault':
          if (activeVaultPath) {
            shell.showItemInFolder(activeVaultPath);
            return true;
          }
          return false;
        case 'reset-zoom':
          wc.setZoomLevel(0);
          return true;
        case 'zoom-in':
          wc.setZoomLevel(Math.min(wc.getZoomLevel() + 0.5, 5));
          return true;
        case 'zoom-out':
          wc.setZoomLevel(Math.max(wc.getZoomLevel() - 0.5, -5));
          return true;
        case 'toggle-fullscreen':
          mainWindow.setFullScreen(!mainWindow.isFullScreen());
          return true;
        case 'reload':
          if (!app.isPackaged) {
            wc.reload();
            return true;
          }
          return false;
        case 'toggle-devtools':
          if (!app.isPackaged) {
            wc.toggleDevTools();
            return true;
          }
          return false;
        case 'minimize':
          mainWindow.minimize();
          return true;
        case 'toggle-maximize':
          if (mainWindow.isMaximized()) {
            mainWindow.unmaximize();
          } else {
            mainWindow.maximize();
          }
          return true;
        case 'close':
          mainWindow.close();
          return true;
        case 'quit':
          app.quit();
          return true;
        default:
          return false;
      }
    }
  );

  ipcMain.handle('app:get-user-data-path', () => app.getPath('userData'));

  ipcMain.handle('app:open-user-data-folder', async () => {
    try {
      const dir = app.getPath('userData');
      await fs.mkdir(dir, { recursive: true });
      const errMsg = await shell.openPath(dir);
      return errMsg === '';
    } catch {
      return false;
    }
  });

  ipcMain.handle('app:consume-pending-open-targets', async () => {
    rendererReadyForOpenTargets = true;
    const targets: ExternalOpenTarget[] = [];
    while (pendingOsPaths.length > 0) {
      const nextPath = pendingOsPaths.shift();
      if (!nextPath) continue;
      const target = await resolveAndOpenOsPath(nextPath);
      if (target) targets.push(target);
    }
    while (pendingDeepLinks.length > 0) {
      const nextUrl = pendingDeepLinks.shift();
      if (!nextUrl) continue;
      const target = resolveDeepLinkTarget(nextUrl);
      if (target) targets.push(target);
    }
    return targets;
  });

  ipcMain.handle('app:open-file-dialog', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: activeLocale === 'en' ? 'Open File in Kalemlique' : "Kalemlique'de Dosya Aç",
      properties: ['openFile'],
      filters: [
        {
          name: 'Kalemlique Files',
          extensions: ['md', 'markdown', 'mdown', 'mkd', 'canvas', 'base'],
        },
        { name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd'] },
        { name: 'Canvas', extensions: ['canvas'] },
        { name: 'Base', extensions: ['base'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return resolveAndOpenOsPath(result.filePaths[0]);
  });

  const getEmbeddedMeta = (): EmbeddedBuildMeta | undefined => {
    try {
      return typeof __KALEM_BUILD_INFO__ !== 'undefined'
        ? __KALEM_BUILD_INFO__
        : undefined;
    } catch {
      return undefined;
    }
  };

  ipcMain.handle('app:get-build-info', async () =>
    getAppBuildInfo({
      appRoot: app.getAppPath(),
      isPackaged: app.isPackaged,
      appVersion: app.getVersion(),
      embedded: getEmbeddedMeta(),
    })
  );

  const readSavedGitHubToken = async (): Promise<string | null> => {
    try {
      if (!safeStorage.isEncryptionAvailable()) return null;
      const map = await loadSecretsMap();
      const encrypted = map[GITHUB_TOKEN_SECRET_KEY];
      if (!encrypted) return null;
      return safeStorage.decryptString(Buffer.from(encrypted, 'base64'));
    } catch {
      return null;
    }
  };

  ipcMain.handle('updater:check', async (_event, channel?: UpdateChannel) =>
    checkForGitHubUpdates({
      appRoot: app.getAppPath(),
      isPackaged: app.isPackaged,
      appVersion: app.getVersion(),
      channel,
      githubToken: await readSavedGitHubToken(),
      embedded: getEmbeddedMeta(),
    })
  );

  ipcMain.handle(
    'updater:apply',
    async (_event, applyOptions?: UpdateApplyOptions) => {
      let pendingInPlaceUpdate: PreparedInPlaceUpdate | null = null;
      const result = await applyGitHubUpdate({
        appRoot: app.getAppPath(),
        isPackaged: app.isPackaged,
        appVersion: app.getVersion(),
        downloadsDir: path.join(app.getPath('downloads'), 'Kalemlique Updates'),
        tempDir: app.getPath('temp'),
        execPath: process.execPath,
        resourcesPath: process.resourcesPath,
        appImagePath: process.env.APPIMAGE,
        githubToken: await readSavedGitHubToken(),
        embedded: getEmbeddedMeta(),
        applyOptions,
        onProgress: (progress) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('updater:progress', progress);
          }
        },
        onScheduleInPlaceRestart: (prepared) => {
          pendingInPlaceUpdate = prepared;
        },
      });

      if (result.ok && result.mode === 'release') {
        if (result.installedInPlace && pendingInPlaceUpdate) {
          const toRun = pendingInPlaceUpdate;
          setTimeout(() => {
            void (async () => {
              disconnectTeamspaceWebSocket();
              if (vaultWatcher) {
                await vaultWatcher.close().catch(() => {});
                vaultWatcher = null;
              }
              launchPreparedInPlaceUpdate(toRun);
              setTimeout(() => {
                app.exit(0);
              }, 150);
            })();
          }, 650);
        } else if (result.downloadedFilePath) {
          await shell.openPath(result.downloadedFilePath);
        } else if (result.openedReleaseUrl) {
          const info = await getAppBuildInfo({
            appRoot: app.getAppPath(),
            isPackaged: app.isPackaged,
            appVersion: app.getVersion(),
            embedded: getEmbeddedMeta(),
          });
          await shell.openExternal(`${info.repoUrl}/releases`);
        }
      }

      return result;
    }
  );

  ipcMain.handle('updater:relaunch', async () => {
    if (vaultWatcher) {
      await vaultWatcher.close();
      vaultWatcher = null;
    }
    if (process.env.KALEM_DEV_RUNNER === '1') {
      app.exit(42);
      return;
    }
    app.relaunch();
    app.exit(0);
  });

  ipcMain.handle('app:open-external-url', async (_event, rawUrl: string) => {
    if (!rawUrl) return false;
    if (/^file:\/\//i.test(rawUrl)) {
      try {
        const localPath = fileURLToPath(rawUrl);
        const err = await shell.openPath(localPath);
        return !err;
      } catch {
        return false;
      }
    }
    if (!/^(https?:\/\/|mailto:)/i.test(rawUrl)) return false;
    try {
      await shell.openExternal(rawUrl);
      return true;
    } catch {
      return false;
    }
  });
}

function normalizeElectronAccentHex(raw: string | undefined): string | null {
  if (!raw) return null;
  const clean = raw.trim().replace(/^#/, '');
  // Electron getAccentColor returns RRGGBBAA (8 chars) or RRGGBB (6 chars)
  if (/^[0-9a-fA-F]{6,8}$/.test(clean)) {
    return `#${clean.slice(0, 6).toLowerCase()}`;
  }
  return null;
}

function readSystemAccentColor(): string | null {
  try {
    if (typeof systemPreferences.getAccentColor === 'function') {
      return normalizeElectronAccentHex(systemPreferences.getAccentColor());
    }
  } catch {
    // Unsupported platform (e.g. Linux without portal)
  }
  return null;
}

function subscribeSystemAccentChanges() {
  const broadcastAccent = (raw?: string) => {
    const hex = normalizeElectronAccentHex(raw) ?? readSystemAccentColor();
    if (hex) {
      mainWindow?.webContents.send('system:accent-changed', hex);
    }
  };

  try {
    systemPreferences.on('accent-color-changed', (_event, newColor) => {
      broadcastAccent(newColor);
    });
  } catch {
    // Not supported on this OS
  }

  if (process.platform === 'darwin') {
    try {
      systemPreferences.subscribeNotification(
        'AppleColorPreferencesChangedNotification',
        () => {
          setTimeout(() => broadcastAccent(), 80);
        }
      );
    } catch {
      // Ignore if notification subscription unavailable
    }
  }
}

app.setName('Kalemlique');

process.on('uncaughtException', (err) => {
  appendMainLog('error', 'uncaughtException', 'Unhandled main-process exception', err);
});

process.on('unhandledRejection', (reason) => {
  appendMainLog('error', 'unhandledRejection', 'Unhandled main-process promise rejection', reason);
});

app.on('child-process-gone', (_event, details) => {
  appendMainLog(
    'error',
    'child-process-gone',
    `Child process gone: type=${details.type} reason=${details.reason} exitCode=${details.exitCode} name=${details.name || ''}`
  );
});

// Register custom `kalemlique://` URL protocol so invite links launch/focus Kalemlique
try {
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('kalemlique', process.execPath, [
      path.resolve(process.argv[1]),
    ]);
  } else {
    app.setAsDefaultProtocolClient('kalemlique');
  }
} catch {
  // Best-effort protocol registration
}

// Register macOS "Open With" / Dock drop & custom URL scheme listeners BEFORE app.whenReady()
// so cold-launch file/link open events are never missed.
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  void handleIncomingOsPath(filePath);
});

app.on('open-url', (event, url) => {
  event.preventDefault();
  handleIncomingDeepLink(url);
});

// Queue any CLI / Windows / Linux "Open With" file paths or deep links passed at launch
for (const p of extractOpenPathsFromArgv(process.argv, app.isPackaged)) {
  if (!pendingOsPaths.includes(p)) {
    pendingOsPaths.push(p);
  }
}
for (const link of extractDeepLinksFromArgv(process.argv, app.isPackaged)) {
  if (!pendingDeepLinks.includes(link)) {
    pendingDeepLinks.push(link);
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    focusMainWindow();
    const paths = extractOpenPathsFromArgv(commandLine, app.isPackaged);
    for (const p of paths) {
      void handleIncomingOsPath(p);
    }
    const links = extractDeepLinksFromArgv(commandLine, app.isPackaged);
    for (const link of links) {
      handleIncomingDeepLink(link);
    }
  });

  app.whenReady().then(async () => {
    appendMainLog(
      'info',
      'startup',
      `Booting Kalemlique v${app.getVersion()} (${process.platform}/${process.arch})`
    );
    await initVault();
    installProductionCSP();
    installEmbedRefererSupport();

    if (process.platform === 'darwin' && app.dock) {
      const dockIcon = resolveAppIcon();
      if (dockIcon) app.dock.setIcon(dockIcon);
    }

    const embeddedBuild =
      typeof __KALEM_BUILD_INFO__ !== 'undefined' ? __KALEM_BUILD_INFO__ : undefined;
    app.setAboutPanelOptions({
      applicationName: 'Kalemlique',
      applicationVersion: app.getVersion(),
      version: embeddedBuild?.shortHash || '',
      copyright: 'Kalemlique — Local-First Collaborative Workspace',
    });

    Menu.setApplicationMenu(
      buildApplicationMenu({
        getMainWindow: () => mainWindow,
        getActiveVaultPath: () => activeVaultPath,
        locale: activeLocale,
      })
    );

    const handleAssetProtocol = async (request: Request) => {
      const corsHeaders: Record<string, string> = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range, Content-Type',
        'Access-Control-Expose-Headers':
          'Accept-Ranges, Content-Length, Content-Range',
      };
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      try {
        const url = new URL(request.url);
        const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
        const absPath = resolveSafeAssetAbsPath(activeVaultPath, rel);
        const range = request.headers.get('range');
        const upstream = await net.fetch(pathToFileURL(absPath).toString(), {
          headers: range ? { range } : undefined,
        });
        const headers = new Headers(upstream.headers);
        for (const [k, v] of Object.entries(corsHeaders)) {
          headers.set(k, v);
        }
        return new Response(upstream.body, {
          status: upstream.status,
          statusText: upstream.statusText,
          headers,
        });
      } catch {
        return new Response('Not found', { status: 404, headers: corsHeaders });
      }
    };
    protocol.handle('kalem-asset', handleAssetProtocol);
    protocol.handle('terracota-asset', handleAssetProtocol);

    registerIpcHandlers();
    subscribeSystemAccentChanges();
    startTeamspaceBackgroundSync();
    createWindow();
    appendMainLog('info', 'startup', 'Main window created');

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  })
  .catch((err) => {
    appendMainLog('error', 'startup', 'Fatal error during app.whenReady()', err);
    const detail = err instanceof Error ? err.stack || err.message : String(err);
    dialog.showErrorBox(
      'Kalemlique Startup Error',
      `Kalemlique failed to start.\n\n${detail}\n\nLog: ${path.join(app.getPath('userData'), 'logs', 'main.log')}`
    );
    app.exit(1);
  });
}

app.on('window-all-closed', async () => {
  disconnectTeamspaceWebSocket();
  if (teamspaceSyncTimer) {
    clearInterval(teamspaceSyncTimer);
    teamspaceSyncTimer = null;
  }
  if (vaultWatcher) {
    await vaultWatcher.close().catch(() => {});
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

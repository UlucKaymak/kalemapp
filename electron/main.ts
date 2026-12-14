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
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { slugifyHandle } from '../shared/frontmatter';
import { buildApplicationMenu } from './appMenu';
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
  applyGitHubUpdate,
  checkForGitHubUpdates,
  getAppBuildInfo,
  GITHUB_TOKEN_SECRET_KEY,
} from './updaterService';
import type {
  AuthProfileUpdatePayload,
  AuthState,
  AuthUser,
  CreateMemberPayload,
  DatabaseConfig,
  EmbeddedBuildMeta,
  ExternalOpenTarget,
  InviteMemberPayload,
  LocalUserProfile,
  NoteFrontmatter,
  ResolvedLocale,
  SaveUserProfilePayload,
  TeamConfig,
  UpdateApplyOptions,
  UpdateChannel,
  UpdateMemberPayload,
  VaultKind,
  VaultProfile,
} from '../shared/types';
import {
  classifyOpenTargetPath,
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
  deleteCanvas,
  deleteDatabase,
  deleteFolder,
  deleteMember,
  deleteNote,
  ensureBootstrapOwner,
  ensureStarterVault,
  inviteMemberByEmail,
  listMembers,
  moveNote,
  readCanvas,
  readInk,
  readNote,
  readTeamConfig,
  renameCanvas,
  renameDatabase,
  renameNote,
  requestJoinTeam,
  resolveSafeAssetAbsPath,
  saveAssetBuffer,
  scanVault,
  syncUserProfileToVaultMembers,
  updateDatabaseConfig,
  updateMember,
  writeCanvas,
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
    },
  },
  {
    scheme: 'terracota-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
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
let rendererReadyForOpenTargets = false;
const pendingOsPaths: string[] = [];
const authorizedExternalFiles = new Set<string>();

interface AppConfig {
  vaultPath?: string;
  vaultKind?: VaultKind;
  recentVaults?: VaultProfile[];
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

async function getOrCreateLocalUserProfile(): Promise<LocalUserProfile> {
  const profilePath = getUserProfilePath();
  const legacyProfilePaths = [
    path.join(app.getPath('appData'), 'Kalem', 'user-profile.json'),
    path.join(app.getPath('appData'), 'kalem', 'user-profile.json'),
  ];
  for (const candidatePath of [profilePath, ...legacyProfilePaths]) {
    try {
      const raw = await fs.readFile(candidatePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LocalUserProfile>;
      if (parsed.userId && parsed.displayName && parsed.username) {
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

  let osName = 'user';
  try {
    osName = os.userInfo().username || 'user';
  } catch {
    osName = 'user';
  }
  const cleanHandle = slugifyHandle(osName) || 'user';
  const displayName =
    osName
      .replace(/[._-]+/g, ' ')
      .trim()
      .replace(/\b\w/g, (ch) => ch.toUpperCase()) || 'Kalemlique User';
  const now = Date.now();
  const initial: LocalUserProfile = {
    userId: `usr_${crypto.randomBytes(6).toString('hex')}`,
    username: cleanHandle,
    displayName,
    color: 'terracotta',
    createdAt: now,
    updatedAt: now,
  };
  try {
    await fs.mkdir(path.dirname(profilePath), { recursive: true });
    await fs.writeFile(profilePath, JSON.stringify(initial, null, 2), 'utf8');
  } catch {
    // non-fatal
  }
  return initial;
}

async function saveLocalUserProfile(
  payload: SaveUserProfilePayload
): Promise<LocalUserProfile> {
  const current = await getOrCreateLocalUserProfile();
  const displayName = payload.displayName.trim() || current.displayName;
  const username =
    slugifyHandle(payload.username?.trim() || displayName) || current.username;
  const next: LocalUserProfile = {
    userId: current.userId,
    username,
    displayName,
    email:
      payload.email !== undefined
        ? payload.email.trim() || undefined
        : current.email,
    title:
      payload.title !== undefined
        ? payload.title.trim() || undefined
        : current.title,
    color:
      payload.color !== undefined && payload.color.trim()
        ? payload.color.trim()
        : current.color,
    avatar:
      payload.avatar !== undefined
        ? payload.avatar.trim() || undefined
        : current.avatar,
    createdAt: current.createdAt,
    updatedAt: Date.now(),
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
  kind?: VaultKind
): Promise<void> {
  const cfg = await loadConfig();
  const existing = Array.isArray(cfg.recentVaults) ? cfg.recentVaults : [];
  const prev = existing.find((p) => p.path === vaultPath);
  const resolvedKind: VaultKind = kind ?? prev?.kind ?? 'personal';
  const profile: VaultProfile = {
    id: `${resolvedKind}:${vaultPath}`,
    name: prev?.name || path.basename(vaultPath) || 'Kalemlique Vault',
    kind: resolvedKind,
    path: vaultPath,
    lastOpenedAt: Date.now(),
  };
  const nextRecent = [
    profile,
    ...existing.filter((p) => p.path !== vaultPath),
  ].slice(0, 20);

  await saveConfig({
    ...cfg,
    vaultPath,
    vaultKind: resolvedKind,
    recentVaults: nextRecent,
  });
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
  return DEFAULT_AUTH_API_URL;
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

function suppressWatchBriefly(ms = 350) {
  suppressWatcherUntil = Date.now() + ms;
}

async function startWatcher(vaultPath: string) {
  if (vaultWatcher) {
    await vaultWatcher.close();
    vaultWatcher = null;
  }

  vaultWatcher = chokidar.watch(vaultPath, {
    ignored: /(^|[\/\\])\.(?!(kalem-base|terracota-(base|db))\.json)|node_modules/,
    ignoreInitial: true,
    persistent: true,
    depth: 10,
  });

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
    .on('unlinkDir', emitChange);
}

async function initVault() {
  const cfg = await loadConfig();
  const defaultVault = path.join(app.getPath('documents'), 'Kalemlique Vault');
  activeVaultPath = cfg.vaultPath || defaultVault;
  activeLocale = app.getLocale().toLowerCase().startsWith('tr') ? 'tr' : 'en';
  const teamCfg = await readTeamConfig(activeVaultPath, activeLocale);
  activeVaultKind = teamCfg.enabled ? 'team' : cfg.vaultKind || 'personal';

  await ensureStarterVault(activeVaultPath, activeLocale);
  await recordVaultProfile(activeVaultPath, activeVaultKind);
  await startWatcher(activeVaultPath);
}

function installProductionCSP() {
  if (process.env.VITE_DEV_SERVER_URL) return;
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: kalem-asset: terracota-asset: https:",
    "connect-src 'self' https: wss:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });
}

function resolveAppIcon() {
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

function createWindow() {
  const appIcon = resolveAppIcon();
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 960,
    minHeight: 620,
    title: 'Kalemlique',
    icon: appIcon,
    backgroundColor: '#111111',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 12, y: 11 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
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

function registerIpcHandlers() {
  ipcMain.handle('vault:get-info', async () => ({
    vaultPath: activeVaultPath,
    vaultName: path.basename(activeVaultPath),
    vaultKind: activeVaultKind,
  }));

  ipcMain.handle('vault:get-profiles', async () => {
    const cfg = await loadConfig();
    return Array.isArray(cfg.recentVaults) ? cfg.recentVaults : [];
  });

  ipcMain.handle('vault:open-profile', async (_event, targetPath: string) => {
    if (!targetPath) return null;
    try {
      await fs.access(targetPath);
    } catch {
      return null;
    }
    const cfg = await loadConfig();
    const match = (cfg.recentVaults || []).find((p) => p.path === targetPath);
    clearVaultCache(activeVaultPath);
    activeVaultPath = targetPath;
    const teamCfg = await readTeamConfig(activeVaultPath, activeLocale);
    activeVaultKind = teamCfg.enabled ? 'team' : match?.kind || 'personal';
    await ensureStarterVault(activeVaultPath, activeLocale);
    await recordVaultProfile(activeVaultPath, activeVaultKind);
    await startWatcher(activeVaultPath);
    return scanVault(activeVaultPath);
  });

  ipcMain.handle(
    'vault:update-profile',
    async (
      _event,
      payload: { path: string; newPath?: string; name?: string; kind?: VaultKind }
    ) => {
      const cfg = await loadConfig();
      const list = Array.isArray(cfg.recentVaults) ? cfg.recentVaults : [];
      const resolvedNewPath = payload.newPath?.trim() || payload.path;
      const next = list.map((p) => {
        if (p.path !== payload.path) return p;
        const nextKind = payload.kind ?? p.kind;
        const nextName = payload.name?.trim() || p.name;
        return {
          ...p,
          id: `${nextKind}:${resolvedNewPath}`,
          name: nextName,
          path: resolvedNewPath,
          kind: nextKind,
        };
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
      title: 'Vault Klasörü Seç',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('vault:remove-profile', async (_event, targetPath: string) => {
    const cfg = await loadConfig();
    const list = Array.isArray(cfg.recentVaults) ? cfg.recentVaults : [];
    const next = list.filter((p) => p.path !== targetPath);
    await saveConfig({
      ...cfg,
      recentVaults: next,
    });
    return next;
  });

  ipcMain.handle('vault:select-folder', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Kalemlique Vault Klasörü Seç',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;

    clearVaultCache(activeVaultPath);
    activeVaultPath = result.filePaths[0];
    const teamCfg = await readTeamConfig(activeVaultPath, activeLocale);
    activeVaultKind = teamCfg.enabled ? 'team' : 'personal';
    await ensureStarterVault(activeVaultPath, activeLocale);
    await recordVaultProfile(activeVaultPath, activeVaultKind);
    await startWatcher(activeVaultPath);
    return scanVault(activeVaultPath);
  });

  ipcMain.handle('vault:scan', async () => scanVault(activeVaultPath));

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
      payload: { content: string; frontmatter: NoteFrontmatter }
    ) => {
      if (isExternalId(noteId)) {
        const absPath = fromExternalId(noteId);
        if (!absPath || !authorizedExternalFiles.has(absPath)) {
          throw new Error('Unauthorized external file path.');
        }
        return writeExternalNote(absPath, payload.content, payload.frontmatter);
      }
      suppressWatchBriefly();
      return writeNote(activeVaultPath, noteId, payload);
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
    return writeNoteRaw(activeVaultPath, noteId, raw);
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
      return createNote(activeVaultPath, options);
    }
  );

  ipcMain.handle(
    'note:rename',
    async (_event, noteId: string, newTitle: string) => {
      suppressWatchBriefly();
      return renameNote(activeVaultPath, noteId, newTitle);
    }
  );

  ipcMain.handle(
    'note:move',
    async (_event, noteId: string, targetFolder: string) => {
      suppressWatchBriefly();
      return moveNote(activeVaultPath, noteId, targetFolder);
    }
  );

  ipcMain.handle('note:delete', async (_event, noteId: string) => {
    suppressWatchBriefly();
    try {
      const absPath = resolveSafeAssetAbsPath(activeVaultPath, noteId);
      await shell.trashItem(absPath);
      return true;
    } catch {
      return deleteNote(activeVaultPath, noteId);
    }
  });

  ipcMain.handle(
    'folder:create',
    async (_event, parentFolder: string, name: string) => {
      suppressWatchBriefly();
      return createFolder(activeVaultPath, parentFolder, name);
    }
  );

  ipcMain.handle('folder:delete', async (_event, folderPath: string) => {
    suppressWatchBriefly();
    try {
      const absPath = resolveSafeAssetAbsPath(activeVaultPath, folderPath);
      await shell.trashItem(absPath);
      return true;
    } catch {
      return deleteFolder(activeVaultPath, folderPath);
    }
  });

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
      }
    ) => {
      suppressWatchBriefly();
      return createDatabase(activeVaultPath, options);
    }
  );

  ipcMain.handle('db:update-config', async (_event, config: DatabaseConfig) => {
    suppressWatchBriefly();
    return updateDatabaseConfig(activeVaultPath, config);
  });

  ipcMain.handle('db:rename', async (_event, baseId: string, newName: string) => {
    suppressWatchBriefly();
    return renameDatabase(activeVaultPath, baseId, newName);
  });

  ipcMain.handle('db:delete', async (_event, baseId: string) => {
    suppressWatchBriefly();
    return deleteDatabase(activeVaultPath, baseId);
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
      return writeCanvas(activeVaultPath, canvasId, data);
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
      return createCanvas(activeVaultPath, options);
    }
  );

  ipcMain.handle(
    'canvas:rename',
    async (_event, canvasId: string, newName: string) => {
      suppressWatchBriefly();
      return renameCanvas(activeVaultPath, canvasId, newName);
    }
  );

  ipcMain.handle('canvas:delete', async (_event, canvasId: string) => {
    suppressWatchBriefly();
    try {
      const absPath = resolveSafeAssetAbsPath(activeVaultPath, canvasId);
      await shell.trashItem(absPath);
      return true;
    } catch {
      return deleteCanvas(activeVaultPath, canvasId);
    }
  });

  ipcMain.handle('ink:read', async (_event, docKey: string) =>
    readInk(activeVaultPath, docKey)
  );

  ipcMain.handle(
    'ink:write',
    async (_event, docKey: string, strokes: import('../shared/types').CanvasStroke[]) => {
      return writeInk(activeVaultPath, docKey, strokes);
    }
  );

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

  ipcMain.handle('user:get-profile', async () => getOrCreateLocalUserProfile());

  ipcMain.handle(
    'user:save-profile',
    async (_event, payload: SaveUserProfilePayload) => {
      const saved = await saveLocalUserProfile(payload);
      try {
        suppressWatchBriefly();
        await syncUserProfileToVaultMembers(activeVaultPath, saved);
      } catch {
        // non-fatal
      }
      return saved;
    }
  );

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
      return updateMember(resolved, payload);
    }
  );

  ipcMain.handle(
    'team:delete-member',
    async (_event, memberId: string, targetVaultPath?: string) => {
      const resolved = await resolveAuthorizedVaultPath(targetVaultPath);
      if (path.resolve(resolved) === path.resolve(activeVaultPath)) {
        suppressWatchBriefly();
      }
      return deleteMember(resolved, memberId);
    }
  );

  ipcMain.handle(
    'asset:save',
    async (_event, payload: { fileName: string; base64Data: string }) => {
      suppressWatchBriefly();
      const cleanBase64 = payload.base64Data.includes(',')
        ? payload.base64Data.split(',')[1]
        : payload.base64Data;
      const buf = Buffer.from(cleanBase64, 'base64');
      const saved = await saveAssetBuffer(activeVaultPath, payload.fileName, buf);
      return {
        ...saved,
        url: `kalem-asset://vault/${encodeURI(saved.relativePath)}`,
      };
    }
  );

  ipcMain.handle(
    'asset:pick',
    async (_event, options?: { kind?: 'image' | 'any' }) => {
      if (!mainWindow) return null;
      const filters =
        options?.kind === 'image'
          ? [
              {
                name: 'Görseller',
                extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'],
              },
            ]
          : undefined;
      const res = await dialog.showOpenDialog(mainWindow, {
        title: options?.kind === 'image' ? 'Görsel Seç' : 'Dosya Ekle',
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

  // Encrypted Secret Store (OS Keychain / DPAPI via electron.safeStorage)
  ipcMain.handle('secrets:available', async () =>
    safeStorage.isEncryptionAvailable()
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
    const resolved: ResolvedLocale = locale === 'en' ? 'en' : 'tr';
    activeLocale = resolved;
    Menu.setApplicationMenu(
      buildApplicationMenu({
        getMainWindow: () => mainWindow,
        getActiveVaultPath: () => activeVaultPath,
        locale: resolved,
      })
    );
  });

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
      const result = await applyGitHubUpdate({
        appRoot: app.getAppPath(),
        isPackaged: app.isPackaged,
        appVersion: app.getVersion(),
        downloadsDir: path.join(app.getPath('downloads'), 'Kalemlique Updates'),
        githubToken: await readSavedGitHubToken(),
        embedded: getEmbeddedMeta(),
        applyOptions,
        onProgress: (progress) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('updater:progress', progress);
          }
        },
      });

      if (result.ok && result.mode === 'release') {
        if (result.downloadedFilePath) {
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
    if (!rawUrl || !/^(https?:\/\/|mailto:)/i.test(rawUrl)) return false;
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

// Register macOS "Open With" / Dock drop listener BEFORE app.whenReady()
// so cold-launch file open events are never missed.
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  void handleIncomingOsPath(filePath);
});

// Queue any CLI / Windows / Linux "Open With" file paths passed at launch
for (const p of extractOpenPathsFromArgv(process.argv, app.isPackaged)) {
  if (!pendingOsPaths.includes(p)) {
    pendingOsPaths.push(p);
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
  });

  app.whenReady().then(async () => {
    await initVault();
    installProductionCSP();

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
      copyright: 'Kalemlique — Local-First Spatial Workspace',
    });

    Menu.setApplicationMenu(
      buildApplicationMenu({
        getMainWindow: () => mainWindow,
        getActiveVaultPath: () => activeVaultPath,
        locale: activeLocale,
      })
    );

    const handleAssetProtocol = (request: Request) => {
      try {
        const url = new URL(request.url);
        const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
        const absPath = resolveSafeAssetAbsPath(activeVaultPath, rel);
        return net.fetch(pathToFileURL(absPath).toString());
      } catch {
        return new Response('Not found', { status: 404 });
      }
    };
    protocol.handle('kalem-asset', handleAssetProtocol);
    protocol.handle('terracota-asset', handleAssetProtocol);

    registerIpcHandlers();
    subscribeSystemAccentChanges();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });
}

app.on('window-all-closed', async () => {
  if (vaultWatcher) {
    await vaultWatcher.close();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

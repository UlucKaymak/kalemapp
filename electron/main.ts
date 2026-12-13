import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import chokidar, { type FSWatcher } from 'chokidar';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseConfig, NoteFrontmatter } from '../shared/types';
import {
  createDatabase,
  createFolder,
  createNote,
  deleteFolder,
  deleteNote,
  ensureStarterVault,
  readNote,
  renameNote,
  scanVault,
  updateDatabaseConfig,
  writeNote,
  writeNoteRaw,
} from './vaultService';

let mainWindow: BrowserWindow | null = null;
let activeVaultPath = '';
let vaultWatcher: FSWatcher | null = null;
let watchDebounceTimer: NodeJS.Timeout | null = null;
let suppressWatcherUntil = 0;

interface AppConfig {
  vaultPath?: string;
}

function getConfigPath(): string {
  return path.join(app.getPath('userData'), 'terracota-config.json');
}

async function loadConfig(): Promise<AppConfig> {
  try {
    const raw = await fs.readFile(getConfigPath(), 'utf8');
    return JSON.parse(raw) as AppConfig;
  } catch {
    return {};
  }
}

async function saveConfig(config: AppConfig): Promise<void> {
  await fs.mkdir(path.dirname(getConfigPath()), { recursive: true });
  await fs.writeFile(getConfigPath(), JSON.stringify(config, null, 2), 'utf8');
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
    ignored: /(^|[\/\\])\.(?!terracota-(base|db)\.json)|node_modules/,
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
  const defaultVault = path.join(app.getPath('documents'), 'Terracota Vault');
  activeVaultPath = cfg.vaultPath || defaultVault;

  await ensureStarterVault(activeVaultPath);
  await saveConfig({ vaultPath: activeVaultPath });
  await startWatcher(activeVaultPath);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 960,
    minHeight: 620,
    title: 'Terracota',
    backgroundColor: '#181818',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 12, y: 11 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers() {
  ipcMain.handle('vault:get-info', async () => ({
    vaultPath: activeVaultPath,
    vaultName: path.basename(activeVaultPath),
  }));

  ipcMain.handle('vault:select-folder', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Terracota Vault Klasörü Seç',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;

    activeVaultPath = result.filePaths[0];
    await ensureStarterVault(activeVaultPath);
    await saveConfig({ vaultPath: activeVaultPath });
    await startWatcher(activeVaultPath);
    return scanVault(activeVaultPath);
  });

  ipcMain.handle('vault:scan', async () => scanVault(activeVaultPath));

  ipcMain.handle('note:read', async (_event, noteId: string) =>
    readNote(activeVaultPath, noteId)
  );

  ipcMain.handle(
    'note:write',
    async (
      _event,
      noteId: string,
      payload: { content: string; frontmatter: NoteFrontmatter }
    ) => {
      suppressWatchBriefly();
      return writeNote(activeVaultPath, noteId, payload);
    }
  );

  ipcMain.handle('note:write-raw', async (_event, noteId: string, raw: string) => {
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

  ipcMain.handle('note:delete', async (_event, noteId: string) => {
    suppressWatchBriefly();
    return deleteNote(activeVaultPath, noteId);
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
    return deleteFolder(activeVaultPath, folderPath);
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
}

app.whenReady().then(async () => {
  await initVault();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', async () => {
  if (vaultWatcher) {
    await vaultWatcher.close();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

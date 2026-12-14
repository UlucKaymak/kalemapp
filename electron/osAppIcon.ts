import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { app, nativeImage, shell, type NativeImage } from 'electron';
import { buildIcoBuffer, resolveMacAppBundlePath } from '../shared/icoEncoder';

const execFileAsync = promisify(execFile);

interface OsIconState {
  enabled: boolean;
  hash?: string;
  pngPath?: string;
  icoPath?: string;
  updatedAt?: number;
}

const ICON_DIR_NAME = 'app-icon';
const STATE_FILE_NAME = 'state.json';
const PNG_FILE_NAME = 'kalem-icon.png';
const ICO_PREFIX = 'kalem-icon-';

let lastAppliedOsHash: string | null = null;
let pendingOsTimer: ReturnType<typeof setTimeout> | null = null;
let osApplyQueue: Promise<void> = Promise.resolve();

function getIconDir(userDataPath: string): string {
  return path.join(userDataPath, ICON_DIR_NAME);
}

function getStateFile(userDataPath: string): string {
  return path.join(getIconDir(userDataPath), STATE_FILE_NAME);
}

function readStateSync(userDataPath: string): OsIconState | null {
  try {
    const raw = fs.readFileSync(getStateFile(userDataPath), 'utf8');
    const parsed = JSON.parse(raw) as OsIconState;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

async function writeState(userDataPath: string, state: OsIconState): Promise<void> {
  const dir = getIconDir(userDataPath);
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(getStateFile(userDataPath), JSON.stringify(state, null, 2), 'utf8');
}

/**
 * Synchronously loads the last cached accent-tinted app icon from `userData/app-icon/`
 * during app boot so the macOS Dock and Windows Taskbar never flash the stale default color.
 */
export function loadCachedAppIcon(userDataPath: string): NativeImage | undefined {
  const state = readStateSync(userDataPath);
  if (!state || state.enabled === false) return undefined;
  const candidate =
    process.platform === 'win32' && state.icoPath && fs.existsSync(state.icoPath)
      ? state.icoPath
      : state.pngPath && fs.existsSync(state.pngPath)
        ? state.pngPath
        : path.join(getIconDir(userDataPath), PNG_FILE_NAME);
  try {
    if (!fs.existsSync(candidate)) return undefined;
    const img = nativeImage.createFromPath(candidate);
    if (!img.isEmpty()) return img;
  } catch {
    // ignore corrupt cache
  }
  return undefined;
}

/**
 * Builds a multi-resolution Windows `.ico` (16, 32, 48, 256px) from a high-res PNG buffer
 * using Electron's nativeImage resizer.
 */
function createMultiSizeIcoFromPng(pngBuffer: Buffer): Buffer {
  const baseImg = nativeImage.createFromBuffer(pngBuffer);
  if (baseImg.isEmpty()) {
    throw new Error('Invalid PNG buffer for ICO conversion');
  }
  const sizes = [16, 32, 48, 256];
  const entries = sizes.map((size) => ({
    size,
    png: baseImg.resize({ width: size, height: size, quality: 'best' }).toPNG(),
  }));
  return Buffer.from(buildIcoBuffer(entries));
}

/**
 * Applies a custom Finder / Dock / Spotlight icon to the packaged `.app` bundle on macOS
 * using Apple's official `NSWorkspace.setIcon(_:forFile:)` via JXA.
 * Never mutates files inside `Contents/`, so code signature & Gatekeeper remain 100% intact.
 */
async function applyMacBundleIcon(pngPath: string): Promise<boolean> {
  if (process.platform !== 'darwin' || !app.isPackaged) return false;
  const bundlePath = resolveMacAppBundlePath(process.execPath);
  if (!bundlePath) return false;

  const jxaScript = [
    'ObjC.import("AppKit");',
    'function run(argv) {',
    '  var iconPath = argv[0];',
    '  var appPath = argv[1];',
    '  var ws = $.NSWorkspace.sharedWorkspace;',
    '  var img = $.NSImage.alloc.initWithContentsOfFile(iconPath);',
    '  if (!img || img.isNil()) return "ERR_IMG";',
    '  var ok = ws.setIconForFileOptions(img, appPath, 0);',
    '  ws.noteFileSystemChanged(appPath);',
    '  return ok ? "OK" : "ERR_SET";',
    '}',
  ].join('\n');

  try {
    const { stdout } = await execFileAsync(
      'osascript',
      ['-l', 'JavaScript', '-e', jxaScript, '--', pngPath, bundlePath],
      { timeout: 8000 }
    );
    return stdout.trim() === 'OK';
  } catch (err) {
    console.warn('[kalem] macOS bundle icon sync skipped:', err);
    return false;
  }
}

/**
 * Clears the custom macOS bundle icon so `.app` reverts cleanly to its built-in `icon.icns`.
 */
async function resetMacBundleIcon(): Promise<boolean> {
  if (process.platform !== 'darwin' || !app.isPackaged) return false;
  const bundlePath = resolveMacAppBundlePath(process.execPath);
  if (!bundlePath) return false;

  const jxaScript = [
    'ObjC.import("AppKit");',
    'function run(argv) {',
    '  var appPath = argv[0];',
    '  var ws = $.NSWorkspace.sharedWorkspace;',
    '  var ok = ws.setIconForFileOptions($(), appPath, 0);',
    '  ws.noteFileSystemChanged(appPath);',
    '  return ok ? "OK" : "ERR_RESET";',
    '}',
  ].join('\n');

  try {
    const { stdout } = await execFileAsync(
      'osascript',
      ['-l', 'JavaScript', '-e', jxaScript, '--', bundlePath],
      { timeout: 8000 }
    );
    return stdout.trim() === 'OK';
  } catch (err) {
    console.warn('[kalem] macOS bundle icon reset skipped:', err);
    return false;
  }
}

/**
 * Collects writable Windows `.lnk` shortcut paths pointing to Kalemlique
 * across Start Menu, Desktop, and User Pinned Taskbar.
 */
async function collectWindowsKalemShortcuts(): Promise<
  { lnkPath: string; target: string }[]
> {
  if (process.platform !== 'win32') return [];
  const appData = process.env.APPDATA || '';
  const userProfile = process.env.USERPROFILE || '';
  const searchDirs = [
    appData ? path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs') : '',
    appData
      ? path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Kalemlique')
      : '',
    appData
      ? path.join(
          appData,
          'Microsoft',
          'Internet Explorer',
          'Quick Launch',
          'User Pinned',
          'TaskBar'
        )
      : '',
    userProfile ? path.join(userProfile, 'Desktop') : '',
  ].filter(Boolean);

  const execLower = process.execPath.toLowerCase();
  const found: { lnkPath: string; target: string }[] = [];

  for (const dir of searchDirs) {
    try {
      const entries = await fsp.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.lnk')) continue;
        const full = path.join(dir, entry.name);
        try {
          const details = shell.readShortcutLink(full);
          const targetLower = (details.target || '').toLowerCase();
          if (
            targetLower === execLower ||
            entry.name.toLowerCase().includes('kalemlique')
          ) {
            found.push({ lnkPath: full, target: details.target || process.execPath });
          }
        } catch {
          // ignore unreadable shortcuts
        }
      }
    } catch {
      // directory may not exist
    }
  }

  return found;
}

async function notifyWindowsShellIconChange(): Promise<void> {
  if (process.platform !== 'win32') return;
  const psCommand =
    'Add-Type -Namespace K -Name S -MemberDefinition "[DllImport(\\"shell32.dll\\")] public static extern void SHChangeNotify(int e, int f, IntPtr i1, IntPtr i2);"; [K.S]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)';
  try {
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psCommand],
      { timeout: 6000 }
    );
  } catch {
    // non-fatal
  }
}

async function applyWindowsShortcutIcons(icoPath: string): Promise<boolean> {
  if (process.platform !== 'win32' || !app.isPackaged) return false;
  const shortcuts = await collectWindowsKalemShortcuts();
  if (shortcuts.length === 0) return false;
  let updatedAny = false;
  for (const { lnkPath, target } of shortcuts) {
    try {
      const ok = shell.writeShortcutLink(lnkPath, 'update', {
        target,
        icon: icoPath,
        iconIndex: 0,
      });
      if (ok) updatedAny = true;
    } catch {
      // continue updating remaining shortcuts
    }
  }
  if (updatedAny) {
    await notifyWindowsShellIconChange();
  }
  return updatedAny;
}

async function resetWindowsShortcutIcons(): Promise<boolean> {
  if (process.platform !== 'win32' || !app.isPackaged) return false;
  const shortcuts = await collectWindowsKalemShortcuts();
  if (shortcuts.length === 0) return false;
  let updatedAny = false;
  for (const { lnkPath, target } of shortcuts) {
    try {
      const ok = shell.writeShortcutLink(lnkPath, 'update', {
        target,
        icon: process.execPath,
        iconIndex: 0,
      });
      if (ok) updatedAny = true;
    } catch {
      // ignore
    }
  }
  if (updatedAny) {
    await notifyWindowsShellIconChange();
  }
  return updatedAny;
}

/**
 * Saves the accent-tinted PNG (and multi-size `.ico` on Windows) into `userData/app-icon/`
 * for instant boot restoration, and (when `syncOsBundle` is enabled on packaged builds)
 * updates the persistent OS icon on macOS (`NSWorkspace.setIcon`) and Windows (`.lnk` shortcuts).
 */
export async function persistAndApplyOsAppIcon(
  userDataPath: string,
  pngBuffer: Buffer,
  options: { syncOsBundle: boolean }
): Promise<{ pngPath: string; icoPath?: string; hash: string }> {
  const hash = crypto.createHash('sha256').update(pngBuffer).digest('hex').slice(0, 10);
  const dir = getIconDir(userDataPath);
  await fsp.mkdir(dir, { recursive: true });

  const pngPath = path.join(dir, PNG_FILE_NAME);
  await fsp.writeFile(pngPath, pngBuffer);

  let icoPath: string | undefined;
  if (process.platform === 'win32') {
    const icoName = `${ICO_PREFIX}${hash}.ico`;
    icoPath = path.join(dir, icoName);
    if (!fs.existsSync(icoPath)) {
      const icoBuf = createMultiSizeIcoFromPng(pngBuffer);
      await fsp.writeFile(icoPath, icoBuf);
      // Clean up stale `.ico` files from previous accent colors
      try {
        const files = await fsp.readdir(dir);
        for (const f of files) {
          if (f.startsWith(ICO_PREFIX) && f.endsWith('.ico') && f !== icoName) {
            await fsp.unlink(path.join(dir, f)).catch(() => {});
          }
        }
      } catch {
        // non-fatal
      }
    }
  }

  await writeState(userDataPath, {
    enabled: options.syncOsBundle,
    hash,
    pngPath,
    icoPath,
    updatedAt: Date.now(),
  });

  if (options.syncOsBundle && app.isPackaged && hash !== lastAppliedOsHash) {
    // Debounce OS bundle/shortcut icon writes (e.g. while dragging the custom color picker)
    if (pendingOsTimer) clearTimeout(pendingOsTimer);
    const targetPng = pngPath;
    const targetIco = icoPath;
    const targetHash = hash;
    pendingOsTimer = setTimeout(() => {
      pendingOsTimer = null;
      osApplyQueue = osApplyQueue
        .then(async () => {
          if (process.platform === 'darwin') {
            const ok = await applyMacBundleIcon(targetPng);
            if (ok) lastAppliedOsHash = targetHash;
          } else if (process.platform === 'win32' && targetIco) {
            const ok = await applyWindowsShortcutIcons(targetIco);
            if (ok) lastAppliedOsHash = targetHash;
          }
        })
        .catch(() => {});
    }, 350);
  }

  return { pngPath, icoPath, hash };
}

/**
 * Clears the cached icon and restores the original static OS app icon on macOS & Windows.
 */
export async function resetOsAppIcon(userDataPath: string): Promise<boolean> {
  if (pendingOsTimer) {
    clearTimeout(pendingOsTimer);
    pendingOsTimer = null;
  }
  lastAppliedOsHash = null;

  await writeState(userDataPath, {
    enabled: false,
    updatedAt: Date.now(),
  });

  const dir = getIconDir(userDataPath);
  try {
    const files = await fsp.readdir(dir);
    for (const f of files) {
      if (f === PNG_FILE_NAME || (f.startsWith(ICO_PREFIX) && f.endsWith('.ico'))) {
        await fsp.unlink(path.join(dir, f)).catch(() => {});
      }
    }
  } catch {
    // ignore
  }

  await (osApplyQueue = osApplyQueue
    .then(async () => {
      if (process.platform === 'darwin') {
        await resetMacBundleIcon();
      } else if (process.platform === 'win32') {
        await resetWindowsShortcutIcons();
      }
    })
    .catch(() => {}));

  return true;
}

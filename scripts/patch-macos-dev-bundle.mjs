import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const APP_NAME = 'Kalem';
const LSREGISTER_BIN =
  '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * On macOS, the bold application title in the top menu bar during `npm run dev`
 * comes from `Electron.app/Contents/Info.plist` (CFBundleName / CFBundleDisplayName),
 * NOT from `app.setName()` or the Electron Menu template.
 * This idempotently patches the local dev Electron.app bundle to identify as Kalem
 * and use Kalem's `.icns` icon. Safe no-op on non-macOS platforms.
 */
export async function patchMacOsDevBundle() {
  if (process.platform !== 'darwin') return;

  const electronApp = path.join(rootDir, 'node_modules/electron/dist/Electron.app');
  const plistPath = path.join(electronApp, 'Contents/Info.plist');
  if (!(await exists(plistPath))) return;

  try {
    let changed = false;

    for (const key of ['CFBundleName', 'CFBundleDisplayName']) {
      let current = '';
      try {
        const { stdout } = await execFileAsync('plutil', [
          '-extract',
          key,
          'raw',
          '-o',
          '-',
          plistPath,
        ]);
        current = stdout.trim();
      } catch {
        // key missing
      }
      if (current !== APP_NAME) {
        await execFileAsync('plutil', [
          '-replace',
          key,
          '-string',
          APP_NAME,
          plistPath,
        ]);
        changed = true;
      }
    }

    const srcIcns = path.join(rootDir, 'build/icon.icns');
    const dstIcns = path.join(electronApp, 'Contents/Resources/electron.icns');
    if (await exists(srcIcns)) {
      const [srcBuf, dstBuf] = await Promise.all([
        fs.readFile(srcIcns),
        fs.readFile(dstIcns).catch(() => null),
      ]);
      if (!dstBuf || !srcBuf.equals(dstBuf)) {
        await fs.copyFile(srcIcns, dstIcns);
        changed = true;
      }
    }

    if (changed) {
      const now = new Date();
      await fs.utimes(electronApp, now, now).catch(() => {});
      if (await exists(LSREGISTER_BIN)) {
        await execFileAsync(LSREGISTER_BIN, ['-f', electronApp]).catch(() => {});
      }
      console.log(`[kalem] Patched macOS dev Electron.app bundle name & icon -> ${APP_NAME}`);
    }
  } catch (err) {
    console.warn('[kalem] Could not patch macOS dev Electron.app bundle:', err?.message || err);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  patchMacOsDevBundle();
}

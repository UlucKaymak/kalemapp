import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const APP_NAME = 'Kalem';
const BUNDLE_ID = 'app.kalem.desktop';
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
 * On macOS during `npm run dev`:
 * - The bold top menu bar title comes from `Info.plist` (`CFBundleName`).
 * - Cmd+Tab (Application Switcher) and Dock hover labels come from the `.app`
 *   bundle filename on disk (`Kalem.app`) and localized `InfoPlist.strings`.
 *
 * This idempotently renames `node_modules/electron/dist/Electron.app` -> `Kalem.app`,
 * updates `node_modules/electron/path.txt`, patches `Info.plist` + `InfoPlist.strings`,
 * and installs `build/icon.icns`. Safe no-op on non-macOS platforms.
 */
export async function patchMacOsDevBundle() {
  if (process.platform !== 'darwin') return;

  const electronDir = path.join(rootDir, 'node_modules/electron');
  const distDir = path.join(electronDir, 'dist');
  const oldApp = path.join(distDir, 'Electron.app');
  const kalemApp = path.join(distDir, `${APP_NAME}.app`);
  const pathTxt = path.join(electronDir, 'path.txt');

  try {
    let changed = false;

    const kalemBinary = path.join(kalemApp, 'Contents/MacOS/Electron');
    const oldBinary = path.join(oldApp, 'Contents/MacOS/Electron');
    const installScript = path.join(electronDir, 'install.js');

    // 0. Self-heal if the Electron app bundle was moved or deleted from node_modules/electron/dist
    if (!(await exists(kalemBinary)) && !(await exists(oldBinary)) && (await exists(installScript))) {
      console.log('[kalem] Electron app bundle missing — restoring via electron/install.js…');
      await execFileAsync(process.execPath, [installScript], { cwd: electronDir });
      changed = true;
    }

    // 1. Rename Electron.app -> Kalem.app so macOS Cmd+Tab & Dock show "Kalem"
    if (await exists(oldBinary)) {
      if (await exists(kalemApp)) {
        await fs.rm(kalemApp, { recursive: true, force: true });
      }
      await fs.rename(oldApp, kalemApp);
      changed = true;
    }

    const plistPath = path.join(kalemApp, 'Contents/Info.plist');
    if (!(await exists(plistPath))) return;

    // 2. Point electron CLI (path.txt) to Kalem.app/Contents/MacOS/Electron
    const expectedPathTxt = `${APP_NAME}.app/Contents/MacOS/Electron`;
    const currentPathTxt = (await fs.readFile(pathTxt, 'utf8').catch(() => '')).trim();
    if (currentPathTxt !== expectedPathTxt) {
      await fs.writeFile(pathTxt, expectedPathTxt, 'utf8');
      changed = true;
    }

    // 3. Patch Info.plist metadata
    const stringEntries = [
      ['CFBundleName', APP_NAME],
      ['CFBundleDisplayName', APP_NAME],
      ['CFBundleIdentifier', BUNDLE_ID],
    ];
    for (const [key, value] of stringEntries) {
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
      if (current !== value) {
        await execFileAsync('plutil', [
          '-replace',
          key,
          '-string',
          value,
          plistPath,
        ]);
        changed = true;
      }
    }

    // 3b. Register CFBundleDocumentTypes so macOS Finder "Open With -> Kalem" works
    const docTypes = [
      {
        CFBundleTypeName: 'Markdown Document',
        CFBundleTypeRole: 'Editor',
        LSHandlerRank: 'Alternate',
        CFBundleTypeExtensions: ['md', 'markdown', 'mdown', 'mkd'],
        LSItemContentTypes: ['net.daringfireball.markdown', 'public.plain-text'],
      },
      {
        CFBundleTypeName: 'Kalem Canvas',
        CFBundleTypeRole: 'Editor',
        LSHandlerRank: 'Alternate',
        CFBundleTypeExtensions: ['canvas'],
        LSItemContentTypes: ['public.json'],
      },
      {
        CFBundleTypeName: 'Kalem Base',
        CFBundleTypeRole: 'Editor',
        LSHandlerRank: 'Alternate',
        CFBundleTypeExtensions: ['base'],
        LSItemContentTypes: ['public.yaml'],
      },
      {
        CFBundleTypeName: 'Kalem Vault Folder',
        CFBundleTypeRole: 'Editor',
        LSHandlerRank: 'Alternate',
        LSItemContentTypes: ['public.folder'],
      },
    ];
    const desiredDocTypesJson = JSON.stringify(docTypes);
    let currentDocTypesJson = '';
    try {
      const { stdout } = await execFileAsync('plutil', [
        '-extract',
        'CFBundleDocumentTypes',
        'json',
        '-o',
        '-',
        plistPath,
      ]);
      currentDocTypesJson = JSON.stringify(JSON.parse(stdout));
    } catch {
      // missing or non-matching
    }
    if (currentDocTypesJson !== desiredDocTypesJson) {
      await execFileAsync('plutil', [
        '-replace',
        'CFBundleDocumentTypes',
        '-json',
        desiredDocTypesJson,
        plistPath,
      ]);
      changed = true;
    }

    // 4. Write localized InfoPlist.strings (for Finder/Dock/Cmd+Tab consistency)
    const stringsContent = `"CFBundleDisplayName" = "${APP_NAME}";\n"CFBundleName" = "${APP_NAME}";\n`;
    for (const lproj of ['Base.lproj', 'en.lproj', 'tr.lproj']) {
      const lprojDir = path.join(kalemApp, 'Contents/Resources', lproj);
      const stringsFile = path.join(lprojDir, 'InfoPlist.strings');
      const existing = await fs.readFile(stringsFile, 'utf8').catch(() => '');
      if (existing !== stringsContent) {
        await fs.mkdir(lprojDir, { recursive: true });
        await fs.writeFile(stringsFile, stringsContent, 'utf8');
        changed = true;
      }
    }

    // 5. Install Kalem Clay Tablet .icns icon
    const srcIcns = path.join(rootDir, 'build/icon.icns');
    const dstIcns = path.join(kalemApp, 'Contents/Resources/electron.icns');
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
      await fs.utimes(kalemApp, now, now).catch(() => {});
      if (await exists(LSREGISTER_BIN)) {
        await execFileAsync(LSREGISTER_BIN, ['-f', kalemApp]).catch(() => {});
      }
      console.log(`[kalem] Patched macOS dev bundle -> ${APP_NAME}.app`);
    }
  } catch (err) {
    console.warn('[kalem] Could not patch macOS dev bundle:', err?.message || err);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  patchMacOsDevBundle();
}

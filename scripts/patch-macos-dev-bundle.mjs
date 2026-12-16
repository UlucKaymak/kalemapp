import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const APP_NAME = 'Kalemlique';
const BUNDLE_ID = 'app.kalemlique.desktop';
const LEGACY_APP_NAMES = ['Electron', 'Kalem'];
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
  if (process.platform !== 'darwin' || process.env.CI) return;

  const electronDir = path.join(rootDir, 'node_modules/electron');
  const distDir = path.join(electronDir, 'dist');
  const targetApp = path.join(distDir, `${APP_NAME}.app`);
  const pathTxt = path.join(electronDir, 'path.txt');

  try {
    let changed = false;

    const targetBinary = path.join(targetApp, 'Contents/MacOS/Electron');
    const findLegacyApp = async () => {
      for (const name of LEGACY_APP_NAMES) {
        const candidate = path.join(distDir, `${name}.app`);
        if (await exists(path.join(candidate, 'Contents/MacOS/Electron'))) {
          return candidate;
        }
      }
      return null;
    };
    const installScript = path.join(electronDir, 'install.js');

    // 0. Self-heal if the Electron app bundle was moved or deleted from node_modules/electron/dist
    let legacyApp = await findLegacyApp();
    if (!(await exists(targetBinary)) && !legacyApp && (await exists(installScript))) {
      console.log('[kalemlique] Electron app bundle missing — restoring via electron/install.js…');
      await execFileAsync(process.execPath, [installScript], { cwd: electronDir });
      legacyApp = await findLegacyApp();
      changed = true;
    }

    // 1. Rename Electron.app / Kalem.app -> Kalemlique.app so macOS Cmd+Tab & Dock show "Kalemlique"
    if (legacyApp) {
      if (await exists(targetApp)) {
        await fs.rm(targetApp, { recursive: true, force: true });
      }
      await fs.rename(legacyApp, targetApp);
      changed = true;
    }

    const plistPath = path.join(targetApp, 'Contents/Info.plist');
    if (!(await exists(plistPath))) return;

    // 2. Point electron CLI (path.txt) to Kalemlique.app/Contents/MacOS/Electron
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

    // 3b. Register CFBundleDocumentTypes so macOS Finder "Open With -> Kalemlique" works
    const docTypes = [
      {
        CFBundleTypeName: 'Markdown Document',
        CFBundleTypeRole: 'Editor',
        LSHandlerRank: 'Alternate',
        CFBundleTypeExtensions: ['md', 'markdown', 'mdown', 'mkd'],
        LSItemContentTypes: ['net.daringfireball.markdown', 'public.plain-text'],
      },
      {
        CFBundleTypeName: 'Kalemlique Canvas',
        CFBundleTypeRole: 'Editor',
        LSHandlerRank: 'Alternate',
        CFBundleTypeExtensions: ['canvas'],
        LSItemContentTypes: ['public.json'],
      },
      {
        CFBundleTypeName: 'Kalemlique Base',
        CFBundleTypeRole: 'Editor',
        LSHandlerRank: 'Alternate',
        CFBundleTypeExtensions: ['base'],
        LSItemContentTypes: ['public.yaml'],
      },
      {
        CFBundleTypeName: 'Kalemlique Vault Folder',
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

    // 3c. Register CFBundleURLTypes so `kalemlique://` deep links launch/focus Kalemlique
    const urlTypes = [
      {
        CFBundleURLName: `${BUNDLE_ID}.url`,
        CFBundleTypeRole: 'Editor',
        CFBundleURLSchemes: ['kalemlique'],
      },
    ];
    const desiredUrlTypesJson = JSON.stringify(urlTypes);
    let currentUrlTypesJson = '';
    try {
      const { stdout } = await execFileAsync('plutil', [
        '-extract',
        'CFBundleURLTypes',
        'json',
        '-o',
        '-',
        plistPath,
      ]);
      currentUrlTypesJson = JSON.stringify(JSON.parse(stdout));
    } catch {
      // missing or non-matching
    }
    if (currentUrlTypesJson !== desiredUrlTypesJson) {
      await execFileAsync('plutil', [
        '-replace',
        'CFBundleURLTypes',
        '-json',
        desiredUrlTypesJson,
        plistPath,
      ]);
      changed = true;
    }

    // 4. Write localized InfoPlist.strings (for Finder/Dock/Cmd+Tab consistency)
    const stringsContent = `"CFBundleDisplayName" = "${APP_NAME}";\n"CFBundleName" = "${APP_NAME}";\n`;
    for (const lproj of ['Base.lproj', 'en.lproj', 'tr.lproj']) {
      const lprojDir = path.join(targetApp, 'Contents/Resources', lproj);
      const stringsFile = path.join(lprojDir, 'InfoPlist.strings');
      const existing = await fs.readFile(stringsFile, 'utf8').catch(() => '');
      if (existing !== stringsContent) {
        await fs.mkdir(lprojDir, { recursive: true });
        await fs.writeFile(stringsFile, stringsContent, 'utf8');
        changed = true;
      }
    }

    // 5. Install Kalemlique Clay Tablet .icns icon
    const srcIcns = path.join(rootDir, 'build/icon.icns');
    const dstIcns = path.join(targetApp, 'Contents/Resources/electron.icns');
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
      await fs.utimes(targetApp, now, now).catch(() => {});
      if (await exists(LSREGISTER_BIN)) {
        await execFileAsync(LSREGISTER_BIN, ['-f', targetApp]).catch(() => {});
      }
      console.log(`[kalemlique] Patched macOS dev bundle -> ${APP_NAME}.app`);
    }
  } catch (err) {
    console.warn('[kalemlique] Could not patch macOS dev bundle:', err?.message || err);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  patchMacOsDevBundle();
}

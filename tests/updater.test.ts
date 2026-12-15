import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  buildLinuxAppImageSwapScript,
  buildMacSwapScript,
  buildPosixAsarSwapScript,
  buildWindowsAsarSwapScript,
  buildWindowsSilentUpdateScript,
  canSelfUpdateInPlace,
  compareSemver,
  getAppBuildInfo,
  inferDefaultChannel,
  isAsarUpdateAsset,
  isPrereleaseTag,
  isTrustedGitHubDownloadUrl,
  parseGitHubRepoUrl,
  parseGitLsRemoteTags,
  parseReleasesAtomFeed,
  pickRecommendedReleaseAsset,
  resolveEffectiveChannel,
  resolveInstalledAsarPath,
  resolveMacAppBundlePath,
  resolveWindowsPowerShellPath,
  selectReleaseForChannel,
  shouldRunNpmInstall,
  verifyAsarBundleFile,
  withUtf8Bom,
  type GitHubReleaseApiItem,
} from '../electron/updaterService';

describe('GitHub Release Channel & Self-Updater Service', () => {
  it('parses HTTPS and SSH GitHub remote URLs cleanly', () => {
    expect(parseGitHubRepoUrl('https://github.com/UlucKaymak/kalemapp.git')).toEqual({
      owner: 'UlucKaymak',
      name: 'kalemapp',
      url: 'https://github.com/UlucKaymak/kalemapp',
    });

    expect(parseGitHubRepoUrl('git@github.com:UlucKaymak/kalemapp.git')).toEqual({
      owner: 'UlucKaymak',
      name: 'kalemapp',
      url: 'https://github.com/UlucKaymak/kalemapp',
    });

    expect(parseGitHubRepoUrl('')).toEqual({
      owner: 'UlucKaymak',
      name: 'kalemapp',
      url: 'https://github.com/UlucKaymak/kalemapp',
    });
  });

  it('compares SemVer 2.0 versions including prerelease tags accurately', () => {
    expect(compareSemver('v0.2.0', '0.1.0')).toBe(1);
    expect(compareSemver('0.1.0', 'v0.1.0')).toBe(0);
    expect(compareSemver('0.1.0', '0.1.1')).toBe(-1);
    expect(compareSemver('0.1.0', '0.1.0-beta')).toBe(1);
    expect(compareSemver('0.1.1-beta', '0.1.0')).toBe(1);
    expect(compareSemver('0.2.0', '0.2.0-beta.1')).toBe(1); // stable > prerelease
    expect(compareSemver('0.2.0-beta.2', '0.2.0-beta.1')).toBe(1);
    expect(compareSemver('0.2.0-beta.10', '0.2.0-beta.2')).toBe(1); // numeric identifier order
    expect(compareSemver('0.2.0-rc.1', '0.2.0-beta.9')).toBe(1);
    expect(compareSemver('1.0.0-beta.1', '0.9.9')).toBe(1);
    expect(compareSemver('not-a-version', '0.1.0')).toBe(0);
  });

  it('infers default channel and restricts dev channel to source workspaces', () => {
    expect(isPrereleaseTag('0.2.0-beta.1')).toBe(true);
    expect(isPrereleaseTag('v0.2.0')).toBe(false);
    expect(inferDefaultChannel('0.2.0-beta.1')).toBe('beta');
    expect(inferDefaultChannel('0.2.0')).toBe('stable');

    expect(
      resolveEffectiveChannel('dev', { canUseDevChannel: false, defaultChannel: 'stable' })
    ).toBe('stable');
    expect(
      resolveEffectiveChannel('dev', { canUseDevChannel: true, defaultChannel: 'stable' })
    ).toBe('dev');
    expect(
      resolveEffectiveChannel('beta', { canUseDevChannel: false, defaultChannel: 'stable' })
    ).toBe('beta');
    expect(
      resolveEffectiveChannel(undefined, { canUseDevChannel: true, defaultChannel: 'beta' })
    ).toBe('beta');
  });

  it('filters GitHub Releases properly for Stable vs Beta channels', () => {
    const releases: GitHubReleaseApiItem[] = [
      {
        tag_name: 'v0.3.0-beta.1',
        name: 'Kalem 0.3.0 Beta 1',
        draft: true,
        prerelease: true,
        published_at: '2026-12-15T00:00:00Z',
        html_url: 'https://github.com/UlucKaymak/kalemapp/releases/tag/v0.3.0-beta.1',
        assets: [],
      },
      {
        tag_name: 'v0.2.0-beta.2',
        name: 'Kalem 0.2.0 Beta 2',
        draft: false,
        prerelease: true,
        published_at: '2026-12-14T12:00:00Z',
        html_url: 'https://github.com/UlucKaymak/kalemapp/releases/tag/v0.2.0-beta.2',
        body: 'Beta features',
        assets: [
          {
            name: 'Kalem-0.2.0-beta.2-arm64.dmg',
            browser_download_url: 'https://github.com/UlucKaymak/kalemapp/releases/download/v0.2.0-beta.2/Kalem.dmg',
            size: 42_000_000,
          },
        ],
      },
      {
        tag_name: 'v0.2.0-beta.1',
        name: 'Kalem 0.2.0 Beta 1',
        draft: false,
        prerelease: true,
        published_at: '2026-12-13T12:00:00Z',
        html_url: 'https://github.com/UlucKaymak/kalemapp/releases/tag/v0.2.0-beta.1',
        assets: [],
      },
      {
        tag_name: 'v0.1.5',
        name: 'Kalem 0.1.5',
        draft: false,
        prerelease: false,
        published_at: '2026-12-10T12:00:00Z',
        html_url: 'https://github.com/UlucKaymak/kalemapp/releases/tag/v0.1.5',
        body: 'Stable bugfixes',
        assets: [],
      },
    ];

    // Stable ignores drafts and prereleases
    const stableChoice = selectReleaseForChannel(releases, 'stable', 'darwin', 'arm64');
    expect(stableChoice?.tagName).toBe('v0.1.5');
    expect(stableChoice?.prerelease).toBe(false);

    // Beta ignores drafts, picks highest semver (v0.2.0-beta.2 > v0.2.0-beta.1 > v0.1.5)
    const betaChoice = selectReleaseForChannel(releases, 'beta', 'darwin', 'arm64');
    expect(betaChoice?.tagName).toBe('v0.2.0-beta.2');
    expect(betaChoice?.prerelease).toBe(true);
    expect(betaChoice?.recommendedAsset?.name).toBe('Kalem-0.2.0-beta.2-arm64.dmg');

    // If a newer stable v0.2.0 arrives, Beta users also receive v0.2.0
    const withNewStable: GitHubReleaseApiItem[] = [
      ...releases,
      {
        tag_name: 'v0.2.0',
        name: 'Kalem 0.2.0',
        draft: false,
        prerelease: false,
        published_at: '2026-12-15T10:00:00Z',
        html_url: 'https://github.com/UlucKaymak/kalemapp/releases/tag/v0.2.0',
        assets: [],
      },
    ];
    expect(selectReleaseForChannel(withNewStable, 'beta')?.tagName).toBe('v0.2.0');
    expect(selectReleaseForChannel(withNewStable, 'stable')?.tagName).toBe('v0.2.0');
  });

  it('picks the best release asset per platform and architecture', () => {
    const assets = [
      { name: 'Kalem-0.2.0-arm64.dmg.blockmap', downloadUrl: 'https://github.com/a', size: 100 },
      { name: 'Kalem-0.2.0-arm64.dmg', downloadUrl: 'https://github.com/b', size: 50_000_000 },
      { name: 'Kalem-0.2.0-x64.dmg', downloadUrl: 'https://github.com/c', size: 51_000_000 },
      { name: 'Kalem-Setup-0.2.0.exe', downloadUrl: 'https://github.com/d', size: 48_000_000 },
      { name: 'Kalem-0.2.0-x86_64.AppImage', downloadUrl: 'https://github.com/e', size: 55_000_000 },
    ];

    expect(pickRecommendedReleaseAsset(assets, 'darwin', 'arm64')?.name).toBe(
      'Kalem-0.2.0-arm64.dmg'
    );
    expect(pickRecommendedReleaseAsset(assets, 'darwin', 'x64')?.name).toBe(
      'Kalem-0.2.0-x64.dmg'
    );
    expect(pickRecommendedReleaseAsset(assets, 'win32', 'x64')?.name).toBe(
      'Kalem-Setup-0.2.0.exe'
    );
    expect(pickRecommendedReleaseAsset(assets, 'linux', 'x64')?.name).toBe(
      'Kalem-0.2.0-x86_64.AppImage'
    );
  });

  it('detects when npm install is needed after pulling commits', () => {
    expect(shouldRunNpmInstall(['src/App.tsx', 'electron/main.ts'])).toBe(false);
    expect(shouldRunNpmInstall(['src/App.tsx', 'package.json'])).toBe(true);
    expect(shouldRunNpmInstall(['package-lock.json'])).toBe(true);
  });

  it('parses public releases.atom feed and git ls-remote tags as fallbacks', () => {
    const atomXml = `<?xml version="1.0" encoding="UTF-8"?>
      <feed>
        <entry>
          <title>Kalem v0.1.1-beta</title>
          <link rel="alternate" href="https://github.com/UlucKaymak/kalemapp/releases/tag/v0.1.1-beta"/>
          <updated>2026-12-14T01:00:00Z</updated>
        </entry>
        <entry>
          <title>Kalem v0.1.0</title>
          <link rel="alternate" href="https://github.com/UlucKaymak/kalemapp/releases/tag/v0.1.0"/>
          <updated>2026-12-13T01:00:00Z</updated>
        </entry>
      </feed>`;
    const fromAtom = parseReleasesAtomFeed(atomXml, 'https://github.com/UlucKaymak/kalemapp');
    expect(selectReleaseForChannel(fromAtom, 'stable')?.tagName).toBe('v0.1.0');
    expect(selectReleaseForChannel(fromAtom, 'beta')?.tagName).toBe('v0.1.1-beta');

    const lsRemote = `
      aaaa1111 refs/tags/v0.1.0
      bbbb2222 refs/tags/v0.1.1-beta
      cccc3333 refs/tags/v0.1.1-beta^{}
    `;
    const fromGit = parseGitLsRemoteTags(lsRemote, 'https://github.com/UlucKaymak/kalemapp');
    expect(selectReleaseForChannel(fromGit, 'stable')?.tagName).toBe('v0.1.0');
    expect(selectReleaseForChannel(fromGit, 'beta')?.tagName).toBe('v0.1.1-beta');
  });

  it('enforces HTTPS GitHub download URL allowlist', () => {
    expect(
      isTrustedGitHubDownloadUrl(
        'https://github.com/UlucKaymak/kalemapp/releases/download/v0.2.0/Kalem.dmg'
      )
    ).toBe(true);
    expect(
      isTrustedGitHubDownloadUrl('https://objects.githubusercontent.com/github-production-release-asset/123')
    ).toBe(true);
    expect(isTrustedGitHubDownloadUrl('http://github.com/UlucKaymak/kalemapp/file.dmg')).toBe(
      false
    );
    expect(isTrustedGitHubDownloadUrl('https://evil.example.com/Kalem.dmg')).toBe(false);
  });

  it('resolves live git commit info in source workspace and embedded info when packaged', async () => {
    const repoRoot = path.resolve(__dirname, '..');
    const liveInfo = await getAppBuildInfo({
      appRoot: repoRoot,
      isPackaged: false,
      appVersion: '0.1.0',
    });

    expect(liveInfo.updateMode).toBe('git');
    expect(liveInfo.canUseDevChannel).toBe(true);
    expect(liveInfo.defaultChannel).toBe('stable');
    expect(liveInfo.commitHash).toMatch(/^[0-9a-f]{40}$/i);
    expect(liveInfo.shortHash).toBe(liveInfo.commitHash.slice(0, 7));
    expect(liveInfo.repoOwner).toBe('UlucKaymak');
    expect(liveInfo.repoName).toBe('kalemapp');

    const packagedInfo = await getAppBuildInfo({
      appRoot: repoRoot,
      isPackaged: true,
      appVersion: '0.2.0-beta.1',
      embedded: {
        version: '0.2.0-beta.1',
        commitHash: '1234567890abcdef1234567890abcdef12345678',
        shortHash: '1234567',
        branch: 'main',
        commitDate: '2026-12-14T00:00:00Z',
        commitMessage: 'release build',
        dirty: false,
        repoOwner: 'UlucKaymak',
        repoName: 'kalemapp',
        repoUrl: 'https://github.com/UlucKaymak/kalemapp',
        buildTime: '2026-12-14T00:00:00Z',
      },
    });

    expect(packagedInfo.updateMode).toBe('release');
    expect(packagedInfo.canUseDevChannel).toBe(false);
    expect(packagedInfo.defaultChannel).toBe('beta');
    expect(packagedInfo.shortHash).toBe('1234567');
  });

  it('prefers macOS .zip over .dmg for silent in-place self-updates when both exist', () => {
    const assets = [
      { name: 'Kalemlique-0.5.0-mac-arm64.dmg', downloadUrl: 'https://github.com/dmg', size: 128_000_000 },
      { name: 'Kalemlique-0.5.0-mac-arm64.zip', downloadUrl: 'https://github.com/zip', size: 123_000_000 },
      { name: 'Kalemlique-0.5.0-mac-x64.zip', downloadUrl: 'https://github.com/x64zip', size: 125_000_000 },
    ];
    expect(pickRecommendedReleaseAsset(assets, 'darwin', 'arm64')?.name).toBe(
      'Kalemlique-0.5.0-mac-arm64.zip'
    );
    expect(pickRecommendedReleaseAsset(assets, 'darwin', 'x64')?.name).toBe(
      'Kalemlique-0.5.0-mac-x64.zip'
    );
  });

  it('resolves macOS .app bundle paths and evaluates in-place self-update eligibility', () => {
    expect(
      resolveMacAppBundlePath('/Applications/Kalemlique.app/Contents/MacOS/Kalemlique')
    ).toBe('/Applications/Kalemlique.app');
    expect(
      resolveMacAppBundlePath('/Users/test/My Apps/Kalem.app/Contents/MacOS/Kalem')
    ).toBe('/Users/test/My Apps/Kalem.app');
    expect(resolveMacAppBundlePath('/usr/local/bin/node')).toBeNull();

    // Unpackaged dev builds must never overwrite node_modules/electron in place
    expect(
      canSelfUpdateInPlace({
        isPackaged: false,
        platform: 'darwin',
        execPath: '/Applications/Kalemlique.app/Contents/MacOS/Kalemlique',
        assetName: 'Kalemlique-0.5.0-mac-arm64.zip',
      })
    ).toBe(false);

    // Packaged macOS (.zip or .dmg)
    expect(
      canSelfUpdateInPlace({
        isPackaged: true,
        platform: 'darwin',
        execPath: '/Applications/Kalemlique.app/Contents/MacOS/Kalemlique',
        assetName: 'Kalemlique-0.5.0-mac-arm64.zip',
      })
    ).toBe(true);
    expect(
      canSelfUpdateInPlace({
        isPackaged: true,
        platform: 'darwin',
        execPath: '/Applications/Kalemlique.app/Contents/MacOS/Kalemlique',
        assetName: 'Kalemlique-0.5.0-mac-arm64.dmg',
      })
    ).toBe(true);
    expect(
      canSelfUpdateInPlace({
        isPackaged: true,
        platform: 'darwin',
        execPath: '/Applications/Kalemlique.app/Contents/MacOS/Kalemlique',
        assetName: 'Kalemlique-0.5.0-mac-arm64.zip',
        manualDownloadOnly: true,
      })
    ).toBe(false);

    // Packaged Windows (.exe NSIS silent)
    expect(
      canSelfUpdateInPlace({
        isPackaged: true,
        platform: 'win32',
        execPath: 'C:\\Program Files\\Kalemlique\\Kalemlique.exe',
        assetName: 'Kalemlique-0.5.0-win-x64.exe',
      })
    ).toBe(true);

    // Packaged Linux AppImage
    expect(
      canSelfUpdateInPlace({
        isPackaged: true,
        platform: 'linux',
        execPath: '/tmp/.mount_Kalem/kalemlique',
        appImagePath: '/home/user/Apps/Kalemlique.AppImage',
        assetName: 'Kalemlique-0.5.0-linux-x64.AppImage',
      })
    ).toBe(true);
    expect(
      canSelfUpdateInPlace({
        isPackaged: true,
        platform: 'linux',
        execPath: '/usr/bin/kalemlique',
        assetName: 'Kalemlique-0.5.0-linux-x64.deb',
      })
    ).toBe(false);
  });

  it('generates safe atomic swap and auto-relaunch scripts for macOS, Windows, and Linux', () => {
    const macScript = buildMacSwapScript({
      pid: 4242,
      targetAppPath: "/Applications/Uluc's Apps/Kalemlique.app",
      stagedAppPath: "/Applications/Uluc's Apps/.Kalemlique-update-1.app",
      backupAppPath: "/Applications/Uluc's Apps/.Kalemlique-backup-1.app",
      stageDir: '/tmp/kalemlique-updater/upd-1',
    });
    expect(macScript).toContain('OLD_PID=4242');
    expect(macScript).toContain(`'/Applications/Uluc'\\''s Apps/Kalemlique.app'`);
    expect(macScript).toContain('mv "$TARGET_APP" "$BACKUP_APP"');
    expect(macScript).toContain('mv "$STAGED_APP" "$TARGET_APP"');
    expect(macScript).toContain('xattr -cr "$TARGET_APP"');
    expect(macScript).toContain('open -n "$TARGET_APP"');

    const winScript = buildWindowsSilentUpdateScript({
      pid: 5150,
      installerPath: 'C:\\Temp\\Kalemlique-0.5.0-win-x64.exe',
      installDir: 'C:\\Program Files\\Kalemlique',
      execPath: 'C:\\Program Files\\Kalemlique\\Kalemlique.exe',
      stageDir: 'C:\\Temp\\upd-1',
    });
    expect(winScript).toContain('$oldPid = 5150');
    expect(winScript).toContain('"/S /D=$installDir"');
    expect(winScript).toContain('Start-Process -FilePath $execPath');

    const linuxScript = buildLinuxAppImageSwapScript({
      pid: 9001,
      targetAppImagePath: '/home/user/Kalemlique.AppImage',
      stagedAppImagePath: '/home/user/.kalemlique-update-1.AppImage',
      stageDir: '/tmp/upd-1',
    });
    expect(linuxScript).toContain('OLD_PID=9001');
    expect(linuxScript).toContain('mv -f "$STAGED" "$TARGET"');
    expect(linuxScript).toContain('"$TARGET" >/dev/null 2>&1 &');
  });

  it('prefers lightweight app.asar.gz over full setup installers on macOS/Windows/unpacked Linux and keeps AppImage on Linux AppImage', () => {
    const assets = [
      { name: 'Kalemlique-0.6.3-app.asar.gz', downloadUrl: 'https://github.com/asar', size: 4_200_000 },
      { name: 'Kalemlique-0.6.3-mac-arm64.zip', downloadUrl: 'https://github.com/zip', size: 120_000_000 },
      { name: 'Kalemlique-0.6.3-win-x64.exe', downloadUrl: 'https://github.com/exe', size: 95_000_000 },
      { name: 'Kalemlique-0.6.3-linux-x86_64.AppImage', downloadUrl: 'https://github.com/appimage', size: 110_000_000 },
    ];

    expect(isAsarUpdateAsset('Kalemlique-0.6.3-app.asar.gz')).toBe(true);
    expect(isAsarUpdateAsset('Kalemlique-0.6.3-win-x64.exe')).toBe(false);

    expect(pickRecommendedReleaseAsset(assets, 'darwin', 'arm64')?.name).toBe(
      'Kalemlique-0.6.3-app.asar.gz'
    );
    expect(pickRecommendedReleaseAsset(assets, 'win32', 'x64')?.name).toBe(
      'Kalemlique-0.6.3-app.asar.gz'
    );
    expect(pickRecommendedReleaseAsset(assets, 'linux', 'x64', { isAppImage: false })?.name).toBe(
      'Kalemlique-0.6.3-app.asar.gz'
    );
    expect(pickRecommendedReleaseAsset(assets, 'linux', 'x64', { isAppImage: true })?.name).toBe(
      'Kalemlique-0.6.3-linux-x86_64.AppImage'
    );
  });

  it('resolves installed app.asar paths and generates direct file-swap scripts (no setup installer)', async () => {
    expect(
      resolveInstalledAsarPath({
        platform: 'darwin',
        execPath: '/Applications/Kalemlique.app/Contents/MacOS/Kalemlique',
      })
    ).toBe('/Applications/Kalemlique.app/Contents/Resources/app.asar');

    expect(
      resolveInstalledAsarPath({
        platform: 'win32',
        execPath: 'C:\\Users\\uluc\\AppData\\Local\\Programs\\kalemlique\\Kalemlique.exe',
      })
    ).toBe('C:\\Users\\uluc\\AppData\\Local\\Programs\\kalemlique\\resources\\app.asar');

    expect(
      resolveInstalledAsarPath({
        platform: 'linux',
        execPath: '/tmp/.mount/kalemlique',
        appImagePath: '/home/uluc/Kalemlique.AppImage',
      })
    ).toBeNull();

    expect(
      canSelfUpdateInPlace({
        isPackaged: true,
        platform: 'win32',
        execPath: 'C:\\Users\\uluc\\AppData\\Local\\Programs\\kalemlique\\Kalemlique.exe',
        assetName: 'Kalemlique-0.6.3-app.asar.gz',
      })
    ).toBe(true);

    const winAsarScript = buildWindowsAsarSwapScript({
      pid: 7777,
      targetAsarPath: 'C:\\Users\\uluc\\AppData\\Local\\Programs\\kalemlique\\resources\\app.asar',
      stagedAsarPath: 'C:\\Users\\uluc\\AppData\\Local\\Programs\\kalemlique\\resources\\.app-update.asar',
      backupAsarPath: 'C:\\Users\\uluc\\AppData\\Local\\Programs\\kalemlique\\resources\\.app-backup.asar',
      execPath: 'C:\\Users\\uluc\\AppData\\Local\\Programs\\kalemlique\\Kalemlique.exe',
      stageDir: 'C:\\Temp\\upd-asar',
    });
    expect(winAsarScript).toContain('$oldPid = 7777');
    expect(winAsarScript).toContain('Move-Item -LiteralPath $stagedAsar -Destination $targetAsar -Force');
    expect(winAsarScript).not.toContain('/S /D=');

    const macAsarScript = buildPosixAsarSwapScript({
      pid: 8888,
      targetAsarPath: '/Applications/Kalemlique.app/Contents/Resources/app.asar',
      stagedAsarPath: '/Applications/Kalemlique.app/Contents/Resources/.app-update.asar',
      backupAsarPath: '/Applications/Kalemlique.app/Contents/Resources/.app-backup.asar',
      stageDir: '/tmp/upd-asar',
      appBundlePath: '/Applications/Kalemlique.app',
      targetVersion: 'v0.6.3',
    });
    expect(macAsarScript).toContain('mv -f "$STAGED_ASAR" "$TARGET_ASAR"');
    expect(macAsarScript).toContain('CFBundleShortVersionString 0.6.3');
    expect(macAsarScript).toContain('open -n "$APP_BUNDLE"');

    // Verify ASAR binary header integrity checker accepts valid Kalemlique ASAR and rejects corrupt files
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kalem-asar-test-'));
    try {
      const jsonStr = JSON.stringify({
        files: {
          'package.json': { size: 10, offset: '0' },
          'dist-electron': { files: {} },
          dist: { files: {} },
        },
      });
      const jsonBuf = Buffer.from(jsonStr, 'utf8');
      const alignedLen = Math.ceil(jsonBuf.length / 4) * 4;
      const prefix = Buffer.alloc(16);
      prefix.writeUInt32LE(4, 0);
      prefix.writeUInt32LE(alignedLen + 8, 4);
      prefix.writeUInt32LE(alignedLen + 4, 8);
      prefix.writeUInt32LE(jsonBuf.length, 12);
      const validAsar = path.join(tmpDir, 'valid.asar');
      await fs.writeFile(
        validAsar,
        Buffer.concat([prefix, jsonBuf, Buffer.alloc(alignedLen - jsonBuf.length + 2048)])
      );
      await expect(verifyAsarBundleFile(validAsar)).resolves.toBeUndefined();

      const badAsar = path.join(tmpDir, 'corrupt.asar');
      await fs.writeFile(badAsar, Buffer.alloc(2048, 0xff));
      await expect(verifyAsarBundleFile(badAsar)).rejects.toThrow();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('prefers newer embedded app.asar version over older Info.plist appVersion in packaged builds', async () => {
    const info = await getAppBuildInfo({
      appRoot: path.resolve(__dirname, '..'),
      isPackaged: true,
      appVersion: '0.6.0',
      embedded: {
        version: '0.6.3',
        commitHash: 'abcdef1234567890abcdef1234567890abcdef12',
        shortHash: 'abcdef1',
        branch: 'main',
        commitDate: '2026-12-14T16:00:00Z',
        commitMessage: 'asar update',
        dirty: false,
        repoOwner: 'UlucKaymak',
        repoName: 'kalemapp',
        repoUrl: 'https://github.com/UlucKaymak/kalemapp',
        buildTime: '2026-12-14T16:00:00Z',
      },
    });
    expect(info.version).toBe('0.6.3');
  });

  it('writes Windows PowerShell scripts with UTF-8 BOM, Copy-Item fallback, and safe relaunch options', () => {
    expect(withUtf8Bom('Write-Host "hi"').startsWith('\uFEFF')).toBe(true);
    expect(withUtf8Bom('\uFEFFalready').startsWith('\uFEFF\uFEFF')).toBe(false);
    expect(resolveWindowsPowerShellPath().toLowerCase()).toContain('powershell.exe');

    const nonElevatedSwap = buildWindowsAsarSwapScript({
      pid: 1234,
      targetAsarPath: 'C:\\Users\\Uluç Kaymak\\AppData\\Local\\Programs\\Kalemlique\\resources\\app.asar',
      stagedAsarPath: 'C:\\Users\\Uluç Kaymak\\AppData\\Local\\Programs\\Kalemlique\\resources\\.app-update.stage',
      backupAsarPath: 'C:\\Users\\Uluç Kaymak\\AppData\\Local\\Programs\\Kalemlique\\resources\\.app-backup.bak',
      execPath: 'C:\\Users\\Uluç Kaymak\\AppData\\Local\\Programs\\Kalemlique\\Kalemlique.exe',
      stageDir: 'C:\\Users\\Uluç Kaymak\\AppData\\Local\\Temp\\kalemlique-updater\\upd-1',
    });
    expect(nonElevatedSwap).toContain('Copy-Item -LiteralPath $stagedAsar -Destination $targetAsar -Force');
    expect(nonElevatedSwap).toContain('Start-Process -FilePath $execPath -WorkingDirectory $execDir');
    expect(nonElevatedSwap).toContain('Test-Path -LiteralPath $execPath');

    const elevatedInnerSwap = buildWindowsAsarSwapScript({
      pid: 1234,
      targetAsarPath: 'C:\\Program Files\\Kalemlique\\resources\\app.asar',
      stagedAsarPath: 'C:\\Users\\Uluç Kaymak\\AppData\\Local\\Temp\\kalemlique-updater\\upd-1\\app-update.stage',
      backupAsarPath: 'C:\\Program Files\\Kalemlique\\resources\\.app-backup.bak',
      execPath: 'C:\\Program Files\\Kalemlique\\Kalemlique.exe',
      stageDir: 'C:\\Users\\Uluç Kaymak\\AppData\\Local\\Temp\\kalemlique-updater\\upd-1',
      relaunchOnExit: false,
      cleanupStageDir: false,
    });
    expect(elevatedInnerSwap).not.toContain('Start-Process -FilePath $execPath');
    expect(elevatedInnerSwap).not.toContain('Remove-Item -LiteralPath $stageDir');
  });
});

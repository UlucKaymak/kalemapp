import { describe, expect, it } from 'vitest';
import path from 'node:path';
import {
  compareSemver,
  getAppBuildInfo,
  isTrustedGitHubDownloadUrl,
  parseGitHubRepoUrl,
  pickRecommendedReleaseAsset,
  shouldRunNpmInstall,
} from '../electron/updaterService';

describe('GitHub Self-Updater Service', () => {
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

  it('compares semantic versions accurately', () => {
    expect(compareSemver('v0.2.0', '0.1.0')).toBe(1);
    expect(compareSemver('0.1.0', 'v0.1.0')).toBe(0);
    expect(compareSemver('0.1.0', '0.1.1')).toBe(-1);
    expect(compareSemver('1.0.0-beta.1', '0.9.9')).toBe(1);
    expect(compareSemver('not-a-version', '0.1.0')).toBe(0);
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
    expect(liveInfo.commitHash).toMatch(/^[0-9a-f]{40}$/i);
    expect(liveInfo.shortHash).toBe(liveInfo.commitHash.slice(0, 7));
    expect(liveInfo.repoOwner).toBe('UlucKaymak');
    expect(liveInfo.repoName).toBe('kalemapp');

    const packagedInfo = await getAppBuildInfo({
      appRoot: repoRoot,
      isPackaged: true,
      appVersion: '0.1.0',
      embedded: {
        version: '0.1.0',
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
    expect(packagedInfo.shortHash).toBe('1234567');
  });
});

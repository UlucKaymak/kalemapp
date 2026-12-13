import { describe, expect, it } from 'vitest';
import path from 'node:path';
import {
  compareSemver,
  getAppBuildInfo,
  inferDefaultChannel,
  isPrereleaseTag,
  isTrustedGitHubDownloadUrl,
  parseGitHubRepoUrl,
  parseGitLsRemoteTags,
  parseReleasesAtomFeed,
  pickRecommendedReleaseAsset,
  resolveEffectiveChannel,
  selectReleaseForChannel,
  shouldRunNpmInstall,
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
});

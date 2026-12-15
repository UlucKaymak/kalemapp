import { execFile, spawn } from 'node:child_process';
import { constants as fsConstants, createReadStream, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { createGunzip } from 'node:zlib';
import type {
  AppBuildInfo,
  EmbeddedBuildMeta,
  GitHubCommitSummary,
  GitHubReleaseAsset,
  GitHubReleaseInfo,
  UpdateApplyOptions,
  UpdateApplyResult,
  UpdateChannel,
  UpdateCheckResult,
  UpdateProgressEvent,
} from '../shared/types';

const execFileAsync = promisify(execFile);

const DEFAULT_REPO_OWNER = 'UlucKaymak';
const DEFAULT_REPO_NAME = 'kalemapp';
export const DEV_TRACKING_BRANCH = 'main';
export const GITHUB_TOKEN_SECRET_KEY = 'kalem_github_updater_token';

let updateLock = false;

export function parseGitHubRepoUrl(remoteUrl?: string | null): {
  owner: string;
  name: string;
  url: string;
} {
  if (remoteUrl) {
    const match = remoteUrl
      .trim()
      .match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i);
    if (match) {
      const owner = match[1];
      const name = match[2];
      return {
        owner,
        name,
        url: `https://github.com/${owner}/${name}`,
      };
    }
  }
  return {
    owner: DEFAULT_REPO_OWNER,
    name: DEFAULT_REPO_NAME,
    url: `https://github.com/${DEFAULT_REPO_OWNER}/${DEFAULT_REPO_NAME}`,
  };
}

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

export function parseSemver(raw: string): ParsedSemver | null {
  const clean = raw.trim().replace(/^v/i, '').split('+')[0];
  if (!clean) return null;
  const dashIdx = clean.indexOf('-');
  const corePart = dashIdx >= 0 ? clean.slice(0, dashIdx) : clean;
  const prePart = dashIdx >= 0 ? clean.slice(dashIdx + 1) : '';
  const parts = corePart.split('.');
  if (parts.length < 2 || parts.length > 3) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0)) return null;
  const prerelease = prePart
    ? prePart
        .split('.')
        .map((id) => id.trim())
        .filter(Boolean)
    : [];
  return {
    major: nums[0] ?? 0,
    minor: nums[1] ?? 0,
    patch: nums[2] ?? 0,
    prerelease,
  };
}

/**
 * Full SemVer 2.0 comparison including pre-release precedence:
 * 0.2.1-beta > 0.2.0 > 0.2.0-beta > 0.1.0
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  const aHasPre = pa.prerelease.length > 0;
  const bHasPre = pb.prerelease.length > 0;
  if (!aHasPre && !bHasPre) return 0;
  if (!aHasPre && bHasPre) return 1; // stable > prerelease
  if (aHasPre && !bHasPre) return -1;

  const maxLen = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < maxLen; i++) {
    const idA = pa.prerelease[i];
    const idB = pb.prerelease[i];
    if (idA === undefined) return -1;
    if (idB === undefined) return 1;
    if (idA === idB) continue;

    const numA = /^\d+$/.test(idA) ? Number(idA) : null;
    const numB = /^\d+$/.test(idB) ? Number(idB) : null;
    if (numA !== null && numB !== null) {
      return numA > numB ? 1 : -1;
    }
    if (numA !== null && numB === null) return -1;
    if (numA === null && numB !== null) return 1;
    return idA > idB ? 1 : -1;
  }
  return 0;
}

export function isPrereleaseTag(tagOrVersion: string): boolean {
  const parsed = parseSemver(tagOrVersion);
  return Boolean(parsed && parsed.prerelease.length > 0);
}

export function inferDefaultChannel(version: string): UpdateChannel {
  return isPrereleaseTag(version) ? 'beta' : 'stable';
}

export function resolveEffectiveChannel(
  requested: UpdateChannel | undefined,
  info: Pick<AppBuildInfo, 'canUseDevChannel' | 'defaultChannel'>
): UpdateChannel {
  if (requested === 'dev') {
    return info.canUseDevChannel ? 'dev' : 'stable';
  }
  if (requested === 'beta' || requested === 'stable') {
    return requested;
  }
  return info.defaultChannel;
}

export function isAsarUpdateAsset(assetName: string): boolean {
  const lower = (assetName || '').toLowerCase();
  return lower.endsWith('.asar.gz') || lower.endsWith('.asar');
}

export function pickRecommendedReleaseAsset(
  assets: GitHubReleaseAsset[],
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
  options?: { isAppImage?: boolean }
): GitHubReleaseAsset | null {
  if (!assets.length) return null;

  const allowAsar = !(platform === 'linux' && Boolean(options?.isAppImage));
  const lower = assets.map((asset) => ({
    asset,
    name: asset.name.toLowerCase(),
  }));

  const archHints =
    arch === 'arm64'
      ? ['arm64', 'aarch64', 'apple-silicon']
      : ['x64', 'amd64', 'x86_64', 'intel'];

  const scoreAsset = (name: string): number => {
    if (name.endsWith('.blockmap') || name.endsWith('.sha256') || name.endsWith('.yml')) {
      return -1;
    }

    // Top priority: lightweight pure-JS app.asar.gz in-place file update (no setup installer!)
    if (allowAsar && isAsarUpdateAsset(name)) {
      return name.endsWith('.asar.gz') ? 210 : 200;
    }

    let score = 0;
    if (platform === 'darwin') {
      // Prefer macOS .zip archive for silent, zero-UI in-place self-updates (ditto -xk),
      // while keeping .dmg fully supported as an in-place fallback.
      if (name.endsWith('.zip') && (name.includes('mac') || name.includes('darwin'))) {
        score += 110;
      } else if (name.endsWith('.dmg')) {
        score += 100;
      } else {
        return -1;
      }
    } else if (platform === 'win32') {
      if (name.endsWith('.exe')) score += 100;
      else if (name.endsWith('.msi')) score += 90;
      else if (name.endsWith('.zip') && name.includes('win')) score += 60;
      else return -1;
    } else {
      if (name.endsWith('.appimage')) score += 100;
      else if (name.endsWith('.deb')) score += 85;
      else if (name.endsWith('.tar.gz')) score += 60;
      else return -1;
    }

    if (archHints.some((hint) => name.includes(hint))) score += 25;
    if (name.includes('universal')) score += 15;
    return score;
  };

  let best: { asset: GitHubReleaseAsset; score: number } | null = null;
  for (const item of lower) {
    const score = scoreAsset(item.name);
    if (score > 0 && (!best || score > best.score)) {
      best = { asset: item.asset, score };
    }
  }
  return best ? best.asset : null;
}

export interface GitHubReleaseApiItem {
  tag_name: string;
  name?: string;
  draft?: boolean;
  prerelease?: boolean;
  target_commitish?: string;
  published_at?: string;
  html_url: string;
  body?: string;
  assets?: Array<{
    name: string;
    url?: string;
    browser_download_url: string;
    size: number;
  }>;
}

export function selectReleaseForChannel(
  releases: GitHubReleaseApiItem[],
  channel: 'stable' | 'beta',
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
  options?: { isAppImage?: boolean }
): GitHubReleaseInfo | null {
  const eligible = releases.filter((rel) => {
    if (!rel || rel.draft) return false;
    const isPre = Boolean(rel.prerelease) || isPrereleaseTag(rel.tag_name);
    if (channel === 'stable' && isPre) return false;
    return true;
  });

  if (eligible.length === 0) return null;

  eligible.sort((a, b) => {
    const semverDiff = compareSemver(b.tag_name, a.tag_name);
    if (semverDiff !== 0) return semverDiff;
    const dateA = a.published_at ? Date.parse(a.published_at) : 0;
    const dateB = b.published_at ? Date.parse(b.published_at) : 0;
    return dateB - dateA;
  });

  const best = eligible[0];
  const assets: GitHubReleaseAsset[] = (best.assets || []).map((a) => ({
    name: a.name,
    downloadUrl: a.browser_download_url,
    apiUrl: a.url,
    size: a.size,
  }));

  return {
    tagName: best.tag_name,
    name: best.name || best.tag_name,
    prerelease: Boolean(best.prerelease) || isPrereleaseTag(best.tag_name),
    targetCommitish: best.target_commitish,
    publishedAt: best.published_at || '',
    htmlUrl: best.html_url,
    notes: best.body || '',
    assets,
    recommendedAsset: pickRecommendedReleaseAsset(assets, platform, arch, options),
  };
}

/**
 * Parses GitHub's public /releases.atom feed as a zero-rate-limit fallback
 * when api.github.com returns 403 on shared egress IPs (e.g. iCloud Private Relay).
 */
export function parseReleasesAtomFeed(
  xml: string,
  repoUrl: string
): GitHubReleaseApiItem[] {
  const entries: GitHubReleaseApiItem[] = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
  let match: RegExpExecArray | null;
  while ((match = entryRegex.exec(xml)) !== null) {
    const block = match[1];
    const linkMatch = block.match(/<link[^>]+href="([^"]+)"/i);
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const updatedMatch = block.match(/<updated>([\s\S]*?)<\/updated>/i);
    const href = linkMatch?.[1] || '';
    const tagMatch = href.match(/\/releases\/tag\/([^/?#]+)/i);
    const tagName = tagMatch ? decodeURIComponent(tagMatch[1]) : '';
    if (!tagName) continue;
    const rawTitle = (titleMatch?.[1] || tagName).trim();
    entries.push({
      tag_name: tagName,
      name: rawTitle || tagName,
      draft: false,
      prerelease: isPrereleaseTag(tagName),
      published_at: updatedMatch?.[1]?.trim() || '',
      html_url: href.startsWith('http') ? href : `${repoUrl}/releases/tag/${encodeURIComponent(tagName)}`,
      body: '',
      assets: [],
    });
  }
  return entries;
}

/**
 * Parses `git ls-remote --tags origin` output into GitHubReleaseApiItem[]
 * as a local-git fallback for private repos when no GitHub API token is configured.
 */
export function parseGitLsRemoteTags(
  rawOutput: string,
  repoUrl: string
): GitHubReleaseApiItem[] {
  const tagSet = new Set<string>();
  for (const line of rawOutput.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 2) continue;
    const ref = parts[1];
    if (!ref.startsWith('refs/tags/')) continue;
    const tag = ref.replace(/^refs\/tags\//, '').replace(/\^\{\}$/, '');
    if (parseSemver(tag)) {
      tagSet.add(tag);
    }
  }
  return Array.from(tagSet).map((tag) => ({
    tag_name: tag,
    name: `Kalemlique ${tag}`,
    draft: false,
    prerelease: isPrereleaseTag(tag),
    published_at: '',
    html_url: `${repoUrl}/releases/tag/${encodeURIComponent(tag)}`,
    body: '',
    assets: [],
  }));
}

export function shouldRunNpmInstall(changedFiles: string[]): boolean {
  return changedFiles.some((file) => {
    const base = path.posix.basename(file.replace(/\\/g, '/'));
    return base === 'package.json' || base === 'package-lock.json';
  });
}

export function isTrustedGitHubDownloadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'github.com' ||
      host === 'api.github.com' ||
      host === 'objects.githubusercontent.com' ||
      host === 'release-assets.githubusercontent.com' ||
      host.endsWith('.githubusercontent.com')
    );
  } catch {
    return false;
  }
}

async function runGit(cwd: string, args: string[], timeoutMs = 20000): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    timeout: timeoutMs,
    maxBuffer: 1024 * 1024 * 4,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
    },
  });
  return stdout.trim();
}

async function runCommandStreaming(
  cmd: string,
  args: string[],
  cwd: string,
  onLine?: (line: string) => void,
  timeoutMs = 180000
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let finished = false;

    const timer = setTimeout(() => {
      if (!finished) {
        child.kill('SIGTERM');
        reject(new Error(`Command timed out: ${cmd} ${args.join(' ')}`));
      }
    }, timeoutMs);

    const handleChunk = (chunk: Buffer, isErr: boolean) => {
      const text = chunk.toString('utf8');
      if (isErr) stderr += text;
      else stdout += text;
      if (onLine) {
        for (const rawLine of text.split(/\r?\n/)) {
          const line = rawLine.trim();
          if (line) onLine(line);
        }
      }
    };

    child.stdout.on('data', (d: Buffer) => handleChunk(d, false));
    child.stderr.on('data', (d: Buffer) => handleChunk(d, true));

    child.on('error', (err) => {
      finished = true;
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      finished = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
      } else {
        const detail = (stderr || stdout || `Exit code ${code}`).trim();
        reject(new Error(detail.slice(-800)));
      }
    });
  });
}

async function detectGitRepoRoot(appRoot: string, isPackaged: boolean): Promise<string | null> {
  if (isPackaged) return null;
  try {
    const dotGit = path.join(appRoot, '.git');
    await fs.access(dotGit);
    const inside = await runGit(appRoot, ['rev-parse', '--is-inside-work-tree'], 4000);
    if (inside === 'true') {
      const top = await runGit(appRoot, ['rev-parse', '--show-toplevel'], 4000);
      return top || appRoot;
    }
  } catch {
    // not a git repo
  }
  return null;
}

export async function getAppBuildInfo(options: {
  appRoot: string;
  isPackaged: boolean;
  appVersion: string;
  embedded?: EmbeddedBuildMeta;
}): Promise<AppBuildInfo> {
  const embedded: EmbeddedBuildMeta = options.embedded ?? {
    version: options.appVersion || '0.1.0',
    commitHash: 'unknown',
    shortHash: 'unknown',
    branch: DEV_TRACKING_BRANCH,
    commitDate: '',
    commitMessage: '',
    dirty: false,
    repoOwner: DEFAULT_REPO_OWNER,
    repoName: DEFAULT_REPO_NAME,
    repoUrl: `https://github.com/${DEFAULT_REPO_OWNER}/${DEFAULT_REPO_NAME}`,
    buildTime: new Date().toISOString(),
  };

  // When running a packaged app updated via in-place app.asar swap, embedded.version
  // inside dist-electron/main.cjs is always the true running version (even if macOS Info.plist lags).
  const rawAppVer = options.appVersion || '';
  const rawEmbVer = embedded.version || '';
  const version =
    options.isPackaged &&
    rawEmbVer &&
    parseSemver(rawEmbVer) &&
    (!rawAppVer || compareSemver(rawEmbVer, rawAppVer) > 0)
      ? rawEmbVer
      : rawAppVer || rawEmbVer || '0.1.0';
  const defaultChannel = inferDefaultChannel(version);
  const gitRoot = await detectGitRepoRoot(options.appRoot, options.isPackaged);
  if (!gitRoot) {
    return {
      ...embedded,
      version,
      updateMode: 'release',
      canUseDevChannel: false,
      defaultChannel,
      isPackaged: options.isPackaged,
    };
  }

  try {
    const [commitHash, shortHash, branchRaw, commitDate, commitMessage, statusOut, remoteUrl] =
      await Promise.all([
        runGit(gitRoot, ['rev-parse', 'HEAD'], 4000).catch(() => embedded.commitHash),
        runGit(gitRoot, ['rev-parse', '--short=7', 'HEAD'], 4000).catch(() => embedded.shortHash),
        runGit(gitRoot, ['rev-parse', '--abbrev-ref', 'HEAD'], 4000).catch(() => embedded.branch),
        runGit(gitRoot, ['log', '-1', '--format=%cI'], 4000).catch(() => embedded.commitDate),
        runGit(gitRoot, ['log', '-1', '--format=%s'], 4000).catch(() => embedded.commitMessage),
        runGit(gitRoot, ['status', '--porcelain'], 4000).catch(() => ''),
        runGit(gitRoot, ['remote', 'get-url', 'origin'], 4000).catch(() => embedded.repoUrl),
      ]);

    const repo = parseGitHubRepoUrl(remoteUrl);
    const branch = branchRaw && branchRaw !== 'HEAD' ? branchRaw : embedded.branch || DEV_TRACKING_BRANCH;

    return {
      ...embedded,
      version,
      commitHash: commitHash || embedded.commitHash,
      shortHash:
        shortHash ||
        (commitHash && commitHash !== 'unknown' ? commitHash.slice(0, 7) : embedded.shortHash),
      branch,
      commitDate: commitDate || embedded.commitDate,
      commitMessage: commitMessage || embedded.commitMessage,
      dirty: Boolean(statusOut),
      repoOwner: repo.owner,
      repoName: repo.name,
      repoUrl: repo.url,
      updateMode: 'git',
      canUseDevChannel: true,
      defaultChannel,
      isPackaged: options.isPackaged,
    };
  } catch {
    return {
      ...embedded,
      version,
      updateMode: 'git',
      canUseDevChannel: true,
      defaultChannel,
      isPackaged: options.isPackaged,
    };
  }
}

async function fetchGitHubJson<T>(
  url: string,
  version: string,
  githubToken?: string | null
): Promise<{ ok: boolean; status: number; data?: T }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': `Kalemlique-Desktop/${version}`,
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const token = githubToken?.trim() || process.env.GITHUB_TOKEN?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(url, {
      signal: controller.signal,
      headers,
    });
    if (!res.ok) {
      return { ok: false, status: res.status };
    }
    const data = (await res.json()) as T;
    return { ok: true, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPublicReleasesFallback(
  repoUrl: string,
  version: string
): Promise<GitHubReleaseApiItem[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const atomRes = await fetch(`${repoUrl}/releases.atom`, {
      signal: controller.signal,
      headers: { 'User-Agent': `Kalemlique-Desktop/${version}` },
    });
    if (!atomRes.ok) return null;
    const xml = await atomRes.text();
    const releases = parseReleasesAtomFeed(xml, repoUrl);
    if (releases.length === 0) return [];

    // Populate downloadable assets for the top 5 releases via GitHub's public expanded_assets HTML fragment
    await Promise.all(
      releases.slice(0, 5).map(async (rel) => {
        try {
          const assetsRes = await fetch(
            `${repoUrl}/releases/expanded_assets/${encodeURIComponent(rel.tag_name)}`,
            { headers: { 'User-Agent': `Kalemlique-Desktop/${version}` } }
          );
          if (!assetsRes.ok) return;
          const html = await assetsRes.text();
          const hrefRegex = /href="(\/[^"]+\/releases\/download\/[^"]+)"/gi;
          const seen = new Set<string>();
          const assets: NonNullable<GitHubReleaseApiItem['assets']> = [];
          let m: RegExpExecArray | null;
          while ((m = hrefRegex.exec(html)) !== null) {
            const relPath = m[1];
            if (seen.has(relPath)) continue;
            seen.add(relPath);
            const name = decodeURIComponent(relPath.split('/').pop() || '');
            if (!name) continue;
            assets.push({
              name,
              browser_download_url: `https://github.com${relPath}`,
              size: 0,
            });
          }
          rel.assets = assets;
        } catch {
          // ignore per-release asset lookup failures
        }
      })
    );

    // Filter out raw git tags that don't have published Release assets yet (e.g. CI build still running)
    const withAssets = releases.filter((r) => (r.assets?.length || 0) > 0);
    return withAssets.length > 0 ? withAssets : releases;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface GitHubCommitApiResponse {
  sha: string;
  html_url: string;
  commit?: {
    message?: string;
    author?: { name?: string; date?: string };
    committer?: { name?: string; date?: string };
  };
  author?: { login?: string };
}

interface GitHubCompareApiResponse {
  status: 'identical' | 'ahead' | 'behind' | 'diverged';
  ahead_by: number;
  behind_by: number;
  commits?: GitHubCommitApiResponse[];
}

function mapGitHubCommit(raw: GitHubCommitApiResponse): GitHubCommitSummary {
  const fullMessage = raw.commit?.message || '';
  const firstLine = fullMessage.split(/\r?\n/)[0] || '';
  return {
    hash: raw.sha,
    shortHash: raw.sha.slice(0, 7),
    message: firstLine,
    author:
      raw.commit?.author?.name ||
      raw.author?.login ||
      raw.commit?.committer?.name ||
      'GitHub',
    date: raw.commit?.author?.date || raw.commit?.committer?.date || '',
    url: raw.html_url,
  };
}

async function checkDevChannelViaLocalGit(
  gitRoot: string,
  current: AppBuildInfo,
  targetBranch: string,
  checkedAt: number
): Promise<UpdateCheckResult> {
  await runGit(gitRoot, ['fetch', '--quiet', 'origin', targetBranch], 20000);
  const remoteRef = `origin/${targetBranch}`;
  const [counts, remoteMeta] = await Promise.all([
    runGit(gitRoot, ['rev-list', '--left-right', '--count', `HEAD...${remoteRef}`], 5000),
    runGit(
      gitRoot,
      ['log', '-1', remoteRef, '--format=%H%x1f%h%x1f%s%x1f%an%x1f%cI'],
      5000
    ),
  ]);

  const [leftStr, rightStr] = counts.split(/\s+/);
  const aheadBy = Number(leftStr) || 0;
  const behindBy = Number(rightStr) || 0;

  const [rHash, rShort, rMsg, rAuthor, rDate] = remoteMeta.split('\x1f');
  const latestCommit: GitHubCommitSummary | null = rHash
    ? {
        hash: rHash,
        shortHash: rShort || rHash.slice(0, 7),
        message: rMsg || '',
        author: rAuthor || 'GitHub',
        date: rDate || '',
        url: `${current.repoUrl}/commit/${rHash}`,
      }
    : null;

  let status: UpdateCheckResult['status'] = 'up-to-date';
  if (behindBy > 0 && aheadBy > 0) status = 'diverged';
  else if (behindBy > 0) status = 'update-available';
  else if (aheadBy > 0) status = 'ahead';

  let incomingCommits: GitHubCommitSummary[] = [];
  if (behindBy > 0) {
    const rawLog = await runGit(
      gitRoot,
      [
        'log',
        `HEAD..${remoteRef}`,
        '--max-count=20',
        '--format=%H%x1f%h%x1f%s%x1f%an%x1f%cI',
      ],
      5000
    );
    incomingCommits = rawLog
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [hash, shortHash, message, author, date] = line.split('\x1f');
        return {
          hash,
          shortHash,
          message,
          author,
          date,
          url: `${current.repoUrl}/commit/${hash}`,
        };
      });
  }

  return {
    status,
    channel: 'dev',
    mode: 'git',
    repoUrl: current.repoUrl,
    branch: targetBranch,
    current,
    latestCommit,
    latestRelease: null,
    behindBy,
    aheadBy,
    incomingCommits,
    checkedAt,
  };
}

export async function checkForGitHubUpdates(options: {
  appRoot: string;
  isPackaged: boolean;
  appVersion: string;
  channel?: UpdateChannel;
  githubToken?: string | null;
  embedded?: EmbeddedBuildMeta;
}): Promise<UpdateCheckResult> {
  const current = await getAppBuildInfo(options);
  const channel = resolveEffectiveChannel(options.channel, current);
  const checkedAt = Date.now();
  const apiBase = `https://api.github.com/repos/${current.repoOwner}/${current.repoName}`;

  try {
    // 1. STABLE or BETA channel -> GitHub Releases only (never pulls random commits)
    if (channel === 'stable' || channel === 'beta') {
      const releasesRes = await fetchGitHubJson<GitHubReleaseApiItem[]>(
        `${apiBase}/releases?per_page=30`,
        current.version,
        options.githubToken
      );

      let releaseList: GitHubReleaseApiItem[] | null = null;
      if (releasesRes.ok && Array.isArray(releasesRes.data)) {
        releaseList = releasesRes.data;
      } else {
        // Fallback 1: Public GitHub Releases Atom feed + expanded assets (zero API rate limit!)
        const publicFallback = await fetchPublicReleasesFallback(
          current.repoUrl,
          current.version
        );
        if (publicFallback !== null) {
          releaseList = publicFallback;
        } else if (current.canUseDevChannel) {
          // Fallback 2: Local Git credentials (works even on Private repos without a PAT!)
          const gitRoot = await detectGitRepoRoot(options.appRoot, options.isPackaged);
          if (gitRoot) {
            try {
              const rawTags = await runGit(gitRoot, ['ls-remote', '--tags', 'origin'], 15000);
              releaseList = parseGitLsRemoteTags(rawTags, current.repoUrl);
            } catch {
              // ignore git fallback failure and report original API error
            }
          }
        }
      }

      if (releaseList === null) {
        const reason =
          releasesRes.status === 404
            ? 'Repository is private or unreachable. Add a GitHub Token in Updates settings or make the repo public.'
            : releasesRes.status === 403
              ? 'GitHub API rate limit reached (or private repo). Add a GitHub Token in Updates settings to authenticate.'
              : `GitHub Releases API returned HTTP ${releasesRes.status}`;
        throw new Error(reason);
      }

      const latestRelease = selectReleaseForChannel(
        releaseList,
        channel,
        process.platform,
        process.arch,
        { isAppImage: Boolean(process.env.APPIMAGE) }
      );
      if (!latestRelease) {
        return {
          status: 'no-release',
          channel,
          mode: 'release',
          repoUrl: current.repoUrl,
          branch: DEV_TRACKING_BRANCH,
          current,
          latestCommit: null,
          latestRelease: null,
          behindBy: 0,
          aheadBy: 0,
          incomingCommits: [],
          checkedAt,
        };
      }

      const cmp = compareSemver(latestRelease.tagName, current.version);
      return {
        status: cmp > 0 ? 'update-available' : 'up-to-date',
        channel,
        mode: 'release',
        repoUrl: current.repoUrl,
        branch: DEV_TRACKING_BRANCH,
        current,
        latestCommit: null,
        latestRelease,
        behindBy: cmp > 0 ? 1 : 0,
        aheadBy: 0,
        incomingCommits: [],
        checkedAt,
      };
    }

    // 2. DEV channel (local Git workspace only) -> Strictly tracks origin/main
    const targetBranch = DEV_TRACKING_BRANCH;
    const commitRes = await fetchGitHubJson<GitHubCommitApiResponse>(
      `${apiBase}/commits/${encodeURIComponent(targetBranch)}`,
      current.version,
      options.githubToken
    );

    if (!commitRes.ok || !commitRes.data) {
      // Fallback directly to authenticated local git fetch origin main
      const gitRoot = await detectGitRepoRoot(options.appRoot, options.isPackaged);
      if (gitRoot) {
        return await checkDevChannelViaLocalGit(gitRoot, current, targetBranch, checkedAt);
      }
      throw new Error(
        commitRes.status === 403
          ? 'GitHub API rate limit reached. Try again shortly or add a GitHub Token.'
          : `GitHub API returned HTTP ${commitRes.status}`
      );
    }

    const latestCommit = mapGitHubCommit(commitRes.data);
    if (current.commitHash === latestCommit.hash) {
      return {
        status: 'up-to-date',
        channel: 'dev',
        mode: 'git',
        repoUrl: current.repoUrl,
        branch: targetBranch,
        current,
        latestCommit,
        latestRelease: null,
        behindBy: 0,
        aheadBy: 0,
        incomingCommits: [],
        checkedAt,
      };
    }

    const hasValidSha = /^[0-9a-f]{7,40}$/i.test(current.commitHash);
    if (hasValidSha) {
      const compareRes = await fetchGitHubJson<GitHubCompareApiResponse>(
        `${apiBase}/compare/${encodeURIComponent(current.commitHash)}...${encodeURIComponent(targetBranch)}`,
        current.version,
        options.githubToken
      ).catch(() => ({ ok: false, status: 404, data: undefined }));

      if (compareRes.ok && compareRes.data) {
        const behindBy = compareRes.data.ahead_by || 0;
        const aheadBy = compareRes.data.behind_by || 0;
        const incomingCommits = (compareRes.data.commits || [])
          .map(mapGitHubCommit)
          .reverse()
          .slice(0, 20);
        const status: UpdateCheckResult['status'] =
          compareRes.data.status === 'identical'
            ? 'up-to-date'
            : compareRes.data.status === 'ahead'
              ? 'update-available'
              : compareRes.data.status === 'behind'
                ? 'ahead'
                : 'diverged';
        return {
          status,
          channel: 'dev',
          mode: 'git',
          repoUrl: current.repoUrl,
          branch: targetBranch,
          current,
          latestCommit,
          latestRelease: null,
          behindBy,
          aheadBy,
          incomingCommits,
          checkedAt,
        };
      }
    }

    const gitRoot = await detectGitRepoRoot(options.appRoot, options.isPackaged);
    if (gitRoot) {
      return await checkDevChannelViaLocalGit(gitRoot, current, targetBranch, checkedAt);
    }

    return {
      status: 'update-available',
      channel: 'dev',
      mode: 'git',
      repoUrl: current.repoUrl,
      branch: targetBranch,
      current,
      latestCommit,
      latestRelease: null,
      behindBy: 1,
      aheadBy: 0,
      incomingCommits: [latestCommit],
      checkedAt,
    };
  } catch (err) {
    return {
      status: 'error',
      channel,
      mode: channel === 'dev' ? 'git' : 'release',
      repoUrl: current.repoUrl,
      branch: DEV_TRACKING_BRANCH,
      current,
      latestCommit: null,
      latestRelease: null,
      behindBy: 0,
      aheadBy: 0,
      incomingCommits: [],
      checkedAt,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export interface PreparedInPlaceUpdate {
  platform: NodeJS.Platform;
  command: string;
  args: string[];
  scriptPath: string;
  stageDir: string;
  targetPath: string;
}

export function shellQuotePosix(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function psQuoteSingle(value: string): string {
  return `'${value.replace(/'/g, `''`)}'`;
}

/**
 * Resolves the enclosing `.app` bundle path on macOS from `process.execPath`,
 * e.g. `/Applications/Kalemlique.app/Contents/MacOS/Kalemlique` -> `/Applications/Kalemlique.app`.
 */
export function resolveMacAppBundlePath(execPath: string): string | null {
  if (!execPath) return null;
  const normalized = path.posix.normalize(execPath.replace(/\\/g, '/'));
  const marker = '/Contents/MacOS/';
  const idx = normalized.indexOf(marker);
  if (idx <= 0) return null;
  const bundle = normalized.slice(0, idx);
  if (!bundle.toLowerCase().endsWith('.app')) return null;
  return bundle;
}

/**
 * Resolves the installed `resources/app.asar` path for lightweight, zero-installer in-place updates.
 * Returns null for Linux AppImages (whose internal SquashFS is read-only).
 */
export function resolveInstalledAsarPath(options: {
  platform?: NodeJS.Platform;
  execPath?: string;
  resourcesPath?: string;
  appImagePath?: string;
}): string | null {
  const platform = options.platform ?? process.platform;
  if (platform === 'linux' && options.appImagePath) {
    return null;
  }
  if (options.resourcesPath) {
    return platform === 'win32'
      ? path.win32.join(options.resourcesPath, 'app.asar')
      : path.posix.join(options.resourcesPath.replace(/\\/g, '/'), 'app.asar');
  }
  if (!options.execPath) return null;
  if (platform === 'darwin') {
    const bundle = resolveMacAppBundlePath(options.execPath);
    return bundle ? path.posix.join(bundle, 'Contents', 'Resources', 'app.asar') : null;
  }
  if (platform === 'win32') {
    return path.win32.join(path.win32.dirname(options.execPath), 'resources', 'app.asar');
  }
  return path.posix.join(
    path.posix.dirname(options.execPath.replace(/\\/g, '/')),
    'resources',
    'app.asar'
  );
}

export function canSelfUpdateInPlace(options: {
  isPackaged: boolean;
  platform?: NodeJS.Platform;
  execPath?: string;
  resourcesPath?: string;
  appImagePath?: string;
  assetName: string;
  manualDownloadOnly?: boolean;
}): boolean {
  if (!options.isPackaged || options.manualDownloadOnly) return false;
  const platform = options.platform ?? process.platform;
  const lower = (options.assetName || '').toLowerCase();

  // Lightweight pure-JS app.asar / app.asar.gz in-place file replacement (no setup installer!)
  if (isAsarUpdateAsset(lower)) {
    return Boolean(
      resolveInstalledAsarPath({
        platform,
        execPath: options.execPath,
        resourcesPath: options.resourcesPath,
        appImagePath: options.appImagePath,
      })
    );
  }

  if (platform === 'darwin') {
    if (!resolveMacAppBundlePath(options.execPath || '')) return false;
    return lower.endsWith('.zip') || lower.endsWith('.dmg');
  }
  if (platform === 'win32') {
    return Boolean(options.execPath) && lower.endsWith('.exe');
  }
  if (platform === 'linux') {
    return Boolean(options.appImagePath) && lower.endsWith('.appimage');
  }
  return false;
}

/**
 * Verifies that a decompressed file is a genuine, uncorrupted Kalemlique Electron ASAR archive
 * containing package.json, dist-electron, and dist before swapping the installed app.asar.
 */
export async function verifyAsarBundleFile(asarPath: string): Promise<void> {
  const stat = await fs.stat(asarPath);
  if (stat.size < 1024) {
    throw new Error('Downloaded app.asar update is too small or truncated.');
  }
  const fh = await fs.open(asarPath, 'r');
  try {
    const prefix = Buffer.alloc(16);
    const { bytesRead } = await fh.read(prefix, 0, 16, 0);
    if (bytesRead < 16) {
      throw new Error('Downloaded app.asar update has an incomplete header.');
    }
    const sizePicklePayload = prefix.readUInt32LE(0);
    const headerSize = prefix.readUInt32LE(4);
    const jsonSize = prefix.readUInt32LE(12);
    if (
      sizePicklePayload !== 4 ||
      headerSize < 8 ||
      headerSize >= stat.size ||
      jsonSize < 2 ||
      jsonSize > headerSize ||
      jsonSize > 32 * 1024 * 1024
    ) {
      throw new Error('Downloaded update file is not a valid Electron ASAR archive.');
    }
    const headerBuf = Buffer.alloc(jsonSize);
    const headerRead = await fh.read(headerBuf, 0, jsonSize, 16);
    if (headerRead.bytesRead < jsonSize) {
      throw new Error('Downloaded app.asar header could not be read completely.');
    }
    let parsed: { files?: Record<string, unknown> };
    try {
      parsed = JSON.parse(headerBuf.toString('utf8')) as {
        files?: Record<string, unknown>;
      };
    } catch {
      throw new Error('Downloaded app.asar contains invalid JSON metadata.');
    }
    if (
      !parsed ||
      typeof parsed.files !== 'object' ||
      !parsed.files ||
      !parsed.files['package.json'] ||
      !parsed.files['dist-electron'] ||
      !parsed.files['dist']
    ) {
      throw new Error(
        'Downloaded app.asar is missing required Kalemlique files (package.json, dist-electron, dist).'
      );
    }
  } finally {
    await fh.close();
  }
}

export function buildPosixAsarSwapScript(params: {
  pid: number;
  targetAsarPath: string;
  stagedAsarPath: string;
  backupAsarPath: string;
  stageDir: string;
  appBundlePath?: string | null;
  execPath?: string;
  targetVersion?: string;
}): string {
  const {
    pid,
    targetAsarPath,
    stagedAsarPath,
    backupAsarPath,
    stageDir,
    appBundlePath,
    execPath,
    targetVersion,
  } = params;
  const cleanVer = (targetVersion || '').trim().replace(/^v/i, '');
  const lines = [
    '#!/bin/sh',
    'set -u',
    `OLD_PID=${Math.max(0, Math.floor(pid))}`,
    `TARGET_ASAR=${shellQuotePosix(targetAsarPath)}`,
    `STAGED_ASAR=${shellQuotePosix(stagedAsarPath)}`,
    `BACKUP_ASAR=${shellQuotePosix(backupAsarPath)}`,
    `STAGE_DIR=${shellQuotePosix(stageDir)}`,
    '',
    '# Wait up to 25 seconds for the running app process to exit cleanly',
    'i=0',
    'while [ "$OLD_PID" -gt 0 ] && kill -0 "$OLD_PID" 2>/dev/null; do',
    '  i=$((i + 1))',
    '  if [ "$i" -ge 125 ]; then',
    '    break',
    '  fi',
    '  sleep 0.2',
    'done',
    'sleep 0.25',
    '',
    'rm -f "$BACKUP_ASAR" 2>/dev/null || true',
    'if mv -f "$TARGET_ASAR" "$BACKUP_ASAR"; then',
    '  if mv -f "$STAGED_ASAR" "$TARGET_ASAR"; then',
  ];

  if (appBundlePath) {
    lines.push(`    APP_BUNDLE=${shellQuotePosix(appBundlePath)}`);
    if (cleanVer && /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/.test(cleanVer)) {
      lines.push(
        `    /usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString ${cleanVer}" "$APP_BUNDLE/Contents/Info.plist" >/dev/null 2>&1 || true`,
        `    /usr/libexec/PlistBuddy -c "Set :CFBundleVersion ${cleanVer}" "$APP_BUNDLE/Contents/Info.plist" >/dev/null 2>&1 || true`
      );
    }
    lines.push(
      '    xattr -cr "$APP_BUNDLE" 2>/dev/null || true',
      '    rm -f "$BACKUP_ASAR" 2>/dev/null || true',
      '    rm -rf "$STAGE_DIR" 2>/dev/null || true',
      '    open -n "$APP_BUNDLE" >/dev/null 2>&1 || open "$APP_BUNDLE" >/dev/null 2>&1 || true'
    );
  } else {
    lines.push(
      '    rm -f "$BACKUP_ASAR" 2>/dev/null || true',
      '    rm -rf "$STAGE_DIR" 2>/dev/null || true'
    );
    if (execPath) {
      lines.push(`    ${shellQuotePosix(execPath)} >/dev/null 2>&1 &`);
    }
  }

  lines.push(
    '    exit 0',
    '  else',
    '    mv -f "$BACKUP_ASAR" "$TARGET_ASAR" 2>/dev/null || true',
    '    rm -f "$STAGED_ASAR" 2>/dev/null || true',
    '    rm -rf "$STAGE_DIR" 2>/dev/null || true',
    '    exit 1',
    '  fi',
    'else',
    '  rm -f "$STAGED_ASAR" 2>/dev/null || true',
    '  rm -rf "$STAGE_DIR" 2>/dev/null || true',
    '  exit 1',
    'fi',
    ''
  );
  return lines.join('\n');
}

export function resolveWindowsPowerShellPath(): string {
  const sysRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  return path.win32.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

export function withUtf8Bom(content: string): string {
  return content.startsWith('\uFEFF') ? content : `\uFEFF${content}`;
}

export function buildWindowsAsarSwapScript(params: {
  pid: number;
  targetAsarPath: string;
  stagedAsarPath: string;
  backupAsarPath: string;
  execPath: string;
  stageDir: string;
  relaunchOnExit?: boolean;
  cleanupStageDir?: boolean;
}): string {
  const {
    pid,
    targetAsarPath,
    stagedAsarPath,
    backupAsarPath,
    execPath,
    stageDir,
    relaunchOnExit = true,
    cleanupStageDir = true,
  } = params;
  const logPath = path.win32.join(path.win32.dirname(stageDir), 'last-update.log');
  const lines = [
    `$oldPid = ${Math.max(0, Math.floor(pid))}`,
    `$targetAsar = ${psQuoteSingle(targetAsarPath)}`,
    `$stagedAsar = ${psQuoteSingle(stagedAsarPath)}`,
    `$backupAsar = ${psQuoteSingle(backupAsarPath)}`,
    `$execPath = ${psQuoteSingle(execPath)}`,
    `$stageDir = ${psQuoteSingle(stageDir)}`,
    `$logPath = ${psQuoteSingle(logPath)}`,
    '',
    'function Write-UpdateLog([string]$msg) {',
    '  try {',
    '    $ts = (Get-Date).ToString("o")',
    '    Add-Content -LiteralPath $logPath -Value "[$ts] $msg" -Encoding UTF8',
    '  } catch {}',
    '}',
    '',
    'Write-UpdateLog "ASAR swap started (oldPid=$oldPid, target=$targetAsar)"',
    'if ($oldPid -gt 0) {',
    '  try { Wait-Process -Id $oldPid -Timeout 30 -ErrorAction SilentlyContinue } catch {}',
    '}',
    'Start-Sleep -Milliseconds 400',
    '',
    '# Direct in-place app.asar file swap (no setup installer!) with retry for Windows file locks',
    '$swapped = $false',
    '$lastErr = ""',
    'for ($attempt = 0; $attempt -lt 40; $attempt++) {',
    '  try {',
    '    if (Test-Path -LiteralPath $backupAsar) {',
    '      Remove-Item -LiteralPath $backupAsar -Force -ErrorAction SilentlyContinue',
    '    }',
    '    if (Test-Path -LiteralPath $targetAsar) {',
    '      Move-Item -LiteralPath $targetAsar -Destination $backupAsar -Force',
    '    }',
    '    try {',
    '      Move-Item -LiteralPath $stagedAsar -Destination $targetAsar -Force',
    '    } catch {',
    '      Copy-Item -LiteralPath $stagedAsar -Destination $targetAsar -Force',
    '      Remove-Item -LiteralPath $stagedAsar -Force -ErrorAction SilentlyContinue',
    '    }',
    '    $swapped = $true',
    '    break',
    '  } catch {',
    '    $lastErr = $_.Exception.Message',
    '    if ((Test-Path -LiteralPath $backupAsar) -and -not (Test-Path -LiteralPath $targetAsar)) {',
    '      try { Move-Item -LiteralPath $backupAsar -Destination $targetAsar -Force } catch {}',
    '    }',
    '    Start-Sleep -Milliseconds 250',
    '  }',
    '}',
    '',
    'if ($swapped) {',
    '  Write-UpdateLog "ASAR swap succeeded"',
    '  Remove-Item -LiteralPath $backupAsar -Force -ErrorAction SilentlyContinue',
    '} else {',
    '  Write-UpdateLog "ASAR swap failed: $lastErr"',
    '  if ((Test-Path -LiteralPath $backupAsar) -and -not (Test-Path -LiteralPath $targetAsar)) {',
    '    try { Move-Item -LiteralPath $backupAsar -Destination $targetAsar -Force } catch {}',
    '  }',
    '}',
    '',
  ];

  if (relaunchOnExit) {
    lines.push(
      'if (Test-Path -LiteralPath $execPath) {',
      '  Write-UpdateLog "Relaunching $execPath"',
      '  $execDir = Split-Path -Parent $execPath',
      '  Start-Process -FilePath $execPath -WorkingDirectory $execDir',
      '} else {',
      '  Write-UpdateLog "Executable not found for relaunch: $execPath"',
      '}'
    );
  }
  if (cleanupStageDir) {
    lines.push(
      'try { Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue } catch {}'
    );
  }
  lines.push('');
  return lines.join('\r\n');
}

export function buildMacSwapScript(params: {
  pid: number;
  targetAppPath: string;
  stagedAppPath: string;
  backupAppPath: string;
  stageDir: string;
}): string {
  const { pid, targetAppPath, stagedAppPath, backupAppPath, stageDir } = params;
  return [
    '#!/bin/sh',
    'set -u',
    `OLD_PID=${Math.max(0, Math.floor(pid))}`,
    `TARGET_APP=${shellQuotePosix(targetAppPath)}`,
    `STAGED_APP=${shellQuotePosix(stagedAppPath)}`,
    `BACKUP_APP=${shellQuotePosix(backupAppPath)}`,
    `STAGE_DIR=${shellQuotePosix(stageDir)}`,
    '',
    '# Wait up to 25 seconds for the running app process to exit cleanly',
    'i=0',
    'while [ "$OLD_PID" -gt 0 ] && kill -0 "$OLD_PID" 2>/dev/null; do',
    '  i=$((i + 1))',
    '  if [ "$i" -ge 125 ]; then',
    '    break',
    '  fi',
    '  sleep 0.2',
    'done',
    'sleep 0.3',
    '',
    'rm -rf "$BACKUP_APP" 2>/dev/null || true',
    'if mv "$TARGET_APP" "$BACKUP_APP"; then',
    '  if mv "$STAGED_APP" "$TARGET_APP"; then',
    '    xattr -cr "$TARGET_APP" 2>/dev/null || true',
    '    rm -rf "$BACKUP_APP" "$STAGE_DIR" 2>/dev/null || true',
    '    open -n "$TARGET_APP" >/dev/null 2>&1 || open "$TARGET_APP" >/dev/null 2>&1 || true',
    '    exit 0',
    '  else',
    '    mv "$BACKUP_APP" "$TARGET_APP" 2>/dev/null || true',
    '    rm -rf "$STAGED_APP" "$STAGE_DIR" 2>/dev/null || true',
    '    exit 1',
    '  fi',
    'else',
    '  rm -rf "$STAGED_APP" "$STAGE_DIR" 2>/dev/null || true',
    '  exit 1',
    'fi',
    '',
  ].join('\n');
}

export function buildWindowsSilentUpdateScript(params: {
  pid: number;
  installerPath: string;
  installDir: string;
  execPath: string;
  stageDir: string;
}): string {
  const { pid, installerPath, installDir, execPath, stageDir } = params;
  const logPath = path.win32.join(path.win32.dirname(stageDir), 'last-update.log');
  return [
    `$oldPid = ${Math.max(0, Math.floor(pid))}`,
    `$installer = ${psQuoteSingle(installerPath)}`,
    `$installDir = ${psQuoteSingle(installDir)}`,
    `$execPath = ${psQuoteSingle(execPath)}`,
    `$stageDir = ${psQuoteSingle(stageDir)}`,
    `$logPath = ${psQuoteSingle(logPath)}`,
    '',
    'function Write-UpdateLog([string]$msg) {',
    '  try {',
    '    $ts = (Get-Date).ToString("o")',
    '    Add-Content -LiteralPath $logPath -Value "[$ts] $msg" -Encoding UTF8',
    '  } catch {}',
    '}',
    '',
    'Write-UpdateLog "Silent NSIS update started (oldPid=$oldPid, installer=$installer)"',
    'if ($oldPid -gt 0) {',
    '  try { Wait-Process -Id $oldPid -Timeout 30 -ErrorAction SilentlyContinue } catch {}',
    '}',
    'Start-Sleep -Milliseconds 400',
    '',
    '# NSIS silent in-place upgrade into existing installation directory (no setup wizard)',
    '$argLine = "/S /D=$installDir"',
    'try {',
    '  $proc = Start-Process -FilePath $installer -ArgumentList $argLine -PassThru -Wait -WindowStyle Hidden',
    '  Write-UpdateLog "NSIS installer exited with code $($proc.ExitCode)"',
    '} catch {',
    '  Write-UpdateLog "NSIS installer failed: $($_.Exception.Message)"',
    '}',
    'Start-Sleep -Milliseconds 500',
    '',
    'if (Test-Path -LiteralPath $execPath) {',
    '  Write-UpdateLog "Relaunching $execPath"',
    '  $execDir = Split-Path -Parent $execPath',
    '  Start-Process -FilePath $execPath -WorkingDirectory $execDir',
    '} else {',
    '  Write-UpdateLog "Executable not found for relaunch: $execPath"',
    '}',
    'try { Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue } catch {}',
    '',
  ].join('\r\n');
}

export function buildLinuxAppImageSwapScript(params: {
  pid: number;
  targetAppImagePath: string;
  stagedAppImagePath: string;
  stageDir: string;
}): string {
  const { pid, targetAppImagePath, stagedAppImagePath, stageDir } = params;
  return [
    '#!/bin/sh',
    'set -u',
    `OLD_PID=${Math.max(0, Math.floor(pid))}`,
    `TARGET=${shellQuotePosix(targetAppImagePath)}`,
    `STAGED=${shellQuotePosix(stagedAppImagePath)}`,
    `STAGE_DIR=${shellQuotePosix(stageDir)}`,
    '',
    'i=0',
    'while [ "$OLD_PID" -gt 0 ] && kill -0 "$OLD_PID" 2>/dev/null; do',
    '  i=$((i + 1))',
    '  if [ "$i" -ge 125 ]; then',
    '    break',
    '  fi',
    '  sleep 0.2',
    'done',
    'sleep 0.3',
    '',
    'chmod +x "$STAGED" 2>/dev/null || true',
    'if mv -f "$STAGED" "$TARGET"; then',
    '  chmod +x "$TARGET" 2>/dev/null || true',
    '  rm -rf "$STAGE_DIR" 2>/dev/null || true',
    '  "$TARGET" >/dev/null 2>&1 &',
    '  exit 0',
    'else',
    '  rm -rf "$STAGED" "$STAGE_DIR" 2>/dev/null || true',
    '  exit 1',
    'fi',
    '',
  ].join('\n');
}

async function findExtractedAppBundle(dir: string): Promise<string | null> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (entry.isDirectory() && entry.name.toLowerCase().endsWith('.app')) {
      const candidate = path.join(dir, entry.name);
      const plist = path.join(candidate, 'Contents', 'Info.plist');
      try {
        await fs.access(plist);
        return candidate;
      } catch {
        // invalid bundle
      }
    }
  }
  return null;
}

async function prepareMacInPlaceUpdate(params: {
  archivePath: string;
  stageDir: string;
  execPath: string;
  emit: (stage: UpdateProgressEvent['stage'], message: string, percent?: number) => void;
}): Promise<PreparedInPlaceUpdate> {
  const targetAppPath = resolveMacAppBundlePath(params.execPath);
  if (!targetAppPath) {
    throw new Error('Could not resolve macOS .app bundle path for in-place update.');
  }

  const parentDir = path.dirname(targetAppPath);
  try {
    await fs.access(parentDir, fsConstants.W_OK);
  } catch {
    throw new Error(
      `No write permission to ${parentDir}. Move Kalemlique.app to a writable Applications folder or update manually.`
    );
  }

  const extractDir = path.join(params.stageDir, 'extracted');
  await fs.mkdir(extractDir, { recursive: true });
  let extractedAppPath: string | null = null;

  if (params.archivePath.toLowerCase().endsWith('.zip')) {
    params.emit('extracting', 'Extracting update archive…', 70);
    await execFileAsync('ditto', ['-xk', params.archivePath, extractDir], {
      timeout: 180000,
    });
    extractedAppPath = await findExtractedAppBundle(extractDir);
  } else if (params.archivePath.toLowerCase().endsWith('.dmg')) {
    params.emit('extracting', 'Mounting disk image…', 68);
    const mountDir = path.join(params.stageDir, 'dmg-mount');
    await fs.mkdir(mountDir, { recursive: true });
    let mounted = false;
    try {
      await execFileAsync(
        'hdiutil',
        ['attach', '-nobrowse', '-readonly', '-mountpoint', mountDir, params.archivePath],
        { timeout: 120000 }
      );
      mounted = true;
      const dmgApp = await findExtractedAppBundle(mountDir);
      if (!dmgApp) {
        throw new Error('No valid .app bundle found inside the downloaded DMG.');
      }
      params.emit('extracting', 'Extracting application bundle from DMG…', 76);
      const copied = path.join(extractDir, path.basename(dmgApp));
      await execFileAsync('ditto', [dmgApp, copied], { timeout: 180000 });
      extractedAppPath = copied;
    } finally {
      if (mounted) {
        await execFileAsync('hdiutil', ['detach', mountDir, '-force'], {
          timeout: 30000,
        }).catch(() => {});
      }
    }
  }

  if (!extractedAppPath) {
    throw new Error('Downloaded update archive did not contain a valid Kalemlique.app bundle.');
  }

  // Strip quarantine flag on the extracted app bundle before swapping
  await execFileAsync('xattr', ['-cr', extractedAppPath], { timeout: 30000 }).catch(() => {});

  const stamp = Date.now();
  const baseName = path.basename(targetAppPath, '.app');
  const stagedAppPath = path.join(parentDir, `.${baseName}-update-${stamp}.app`);
  const backupAppPath = path.join(parentDir, `.${baseName}-backup-${stamp}.app`);

  params.emit('installing', 'Staging updated app bundle…', 88);
  await fs.rm(stagedAppPath, { recursive: true, force: true }).catch(() => {});
  await execFileAsync('ditto', [extractedAppPath, stagedAppPath], { timeout: 180000 });
  await execFileAsync('xattr', ['-cr', stagedAppPath], { timeout: 30000 }).catch(() => {});

  const scriptPath = path.join(params.stageDir, 'apply-update.sh');
  const scriptContent = buildMacSwapScript({
    pid: process.pid,
    targetAppPath,
    stagedAppPath,
    backupAppPath,
    stageDir: params.stageDir,
  });
  await fs.writeFile(scriptPath, scriptContent, { encoding: 'utf8', mode: 0o755 });

  return {
    platform: 'darwin',
    command: '/bin/sh',
    args: [scriptPath],
    scriptPath,
    stageDir: params.stageDir,
    targetPath: targetAppPath,
  };
}

async function prepareWindowsInPlaceUpdate(params: {
  installerPath: string;
  stageDir: string;
  execPath: string;
  emit: (stage: UpdateProgressEvent['stage'], message: string, percent?: number) => void;
}): Promise<PreparedInPlaceUpdate> {
  const installDir = path.dirname(params.execPath);
  params.emit('installing', 'Preparing silent in-place Windows update…', 88);
  const scriptPath = path.join(params.stageDir, 'apply-update.ps1');
  const scriptContent = buildWindowsSilentUpdateScript({
    pid: process.pid,
    installerPath: params.installerPath,
    installDir,
    execPath: params.execPath,
    stageDir: params.stageDir,
  });
  await fs.writeFile(scriptPath, withUtf8Bom(scriptContent), 'utf8');

  return {
    platform: 'win32',
    command: resolveWindowsPowerShellPath(),
    args: [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-WindowStyle',
      'Hidden',
      '-File',
      scriptPath,
    ],
    scriptPath,
    stageDir: params.stageDir,
    targetPath: params.execPath,
  };
}

async function prepareLinuxAppImageInPlaceUpdate(params: {
  downloadedPath: string;
  stageDir: string;
  appImagePath: string;
  emit: (stage: UpdateProgressEvent['stage'], message: string, percent?: number) => void;
}): Promise<PreparedInPlaceUpdate> {
  const parentDir = path.dirname(params.appImagePath);
  await fs.access(parentDir, fsConstants.W_OK);

  params.emit('installing', 'Staging AppImage update…', 88);
  const stagedPath = path.join(
    parentDir,
    `.kalemlique-update-${Date.now()}.AppImage`
  );
  await fs.copyFile(params.downloadedPath, stagedPath);
  await fs.chmod(stagedPath, 0o755);

  const scriptPath = path.join(params.stageDir, 'apply-update.sh');
  const scriptContent = buildLinuxAppImageSwapScript({
    pid: process.pid,
    targetAppImagePath: params.appImagePath,
    stagedAppImagePath: stagedPath,
    stageDir: params.stageDir,
  });
  await fs.writeFile(scriptPath, scriptContent, { encoding: 'utf8', mode: 0o755 });

  return {
    platform: 'linux',
    command: '/bin/sh',
    args: [scriptPath],
    scriptPath,
    stageDir: params.stageDir,
    targetPath: params.appImagePath,
  };
}

async function prepareAsarInPlaceUpdate(params: {
  downloadedPath: string;
  stageDir: string;
  execPath: string;
  resourcesPath?: string;
  appImagePath?: string;
  targetVersion?: string;
  emit: (stage: UpdateProgressEvent['stage'], message: string, percent?: number) => void;
}): Promise<PreparedInPlaceUpdate> {
  const targetAsarPath = resolveInstalledAsarPath({
    platform: process.platform,
    execPath: params.execPath,
    resourcesPath: params.resourcesPath,
    appImagePath: params.appImagePath,
  });
  if (!targetAsarPath) {
    throw new Error('Could not resolve installed resources/app.asar path for in-place update.');
  }

  const resourcesDir = path.dirname(targetAsarPath);
  const stamp = Date.now();
  // IMPORTANT: Never use a `.asar` extension for temporary/staged files inside Electron's
  // main process — Electron's built-in ASAR fs patch treats any `.asar` path as a virtual
  // archive and throws `Invalid package .../app.asar` on fs.stat/open/copyFile!
  const tempExtractedAsar = path.join(params.stageDir, 'app-update.stage');

  if (params.downloadedPath.toLowerCase().endsWith('.asar.gz')) {
    params.emit('extracting', 'Extracting app bundle (app.asar)…', 72);
    await pipeline(
      createReadStream(params.downloadedPath),
      createGunzip(),
      createWriteStream(tempExtractedAsar)
    );
  } else {
    params.emit('extracting', 'Preparing app bundle (app.asar)…', 72);
    await fs.copyFile(params.downloadedPath, tempExtractedAsar);
  }

  params.emit('installing', 'Verifying app.asar integrity…', 82);
  await verifyAsarBundleFile(tempExtractedAsar);

  let resourcesWritable = false;
  const writeProbePath = path.join(
    resourcesDir,
    `.kalem-write-probe-${process.pid}-${Date.now()}`
  );
  try {
    await fs.access(resourcesDir, fsConstants.W_OK);
    await fs.writeFile(writeProbePath, '', 'utf8');
    await fs.unlink(writeProbePath).catch(() => {});
    resourcesWritable = true;
  } catch {
    await fs.unlink(writeProbePath).catch(() => {});
    resourcesWritable = false;
  }

  if (process.platform === 'win32') {
    // Stage next to resources/app.asar if writable (instant same-volume atomic Move-Item),
    // otherwise stage in temp and elevate ONLY the tiny file swap script if installed in Program Files.
    let stagedAsarPath = tempExtractedAsar;
    if (resourcesWritable) {
      const candidateStage = path.join(resourcesDir, `.app-update-${stamp}.stage`);
      params.emit('installing', 'Staging updated app files in place…', 90);
      try {
        await fs.copyFile(tempExtractedAsar, candidateStage);
        stagedAsarPath = candidateStage;
      } catch (copyErr) {
        const code = (copyErr as NodeJS.ErrnoException)?.code;
        if (code === 'EPERM' || code === 'EACCES') {
          resourcesWritable = false;
          stagedAsarPath = tempExtractedAsar;
        } else {
          throw copyErr;
        }
      }
    }
    const backupAsarPath = path.join(resourcesDir, `.app-backup-${stamp}.bak`);

    const swapScriptPath = path.join(params.stageDir, 'apply-asar-update.ps1');
    const swapScript = buildWindowsAsarSwapScript({
      pid: process.pid,
      targetAsarPath,
      stagedAsarPath,
      backupAsarPath,
      execPath: params.execPath,
      stageDir: params.stageDir,
      relaunchOnExit: resourcesWritable,
      cleanupStageDir: resourcesWritable,
    });
    await fs.writeFile(swapScriptPath, withUtf8Bom(swapScript), 'utf8');

    const psExe = resolveWindowsPowerShellPath();

    if (!resourcesWritable) {
      const elevateScriptPath = path.join(params.stageDir, 'elevate-asar-update.ps1');
      const logPath = path.win32.join(path.win32.dirname(params.stageDir), 'last-update.log');
      const elevateScript = [
        `$swapScript = ${psQuoteSingle(swapScriptPath)}`,
        `$execPath = ${psQuoteSingle(params.execPath)}`,
        `$stageDir = ${psQuoteSingle(params.stageDir)}`,
        `$psExe = ${psQuoteSingle(psExe)}`,
        `$logPath = ${psQuoteSingle(logPath)}`,
        '',
        'function Write-UpdateLog([string]$msg) {',
        '  try {',
        '    $ts = (Get-Date).ToString("o")',
        '    Add-Content -LiteralPath $logPath -Value "[$ts] $msg" -Encoding UTF8',
        '  } catch {}',
        '}',
        '',
        'if (-not (Test-Path -LiteralPath $psExe)) { $psExe = "powershell.exe" }',
        'Write-UpdateLog "Requesting elevation for ASAR swap: $swapScript"',
        'try {',
        '  $argLine = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$swapScript`""',
        '  $elevProc = Start-Process -FilePath $psExe -Verb RunAs -WindowStyle Hidden -PassThru -Wait -ArgumentList $argLine',
        '  Write-UpdateLog "Elevated swap exited with code $($elevProc.ExitCode)"',
        '} catch {',
        '  Write-UpdateLog "Elevation failed or cancelled: $($_.Exception.Message)"',
        '}',
        'if (Test-Path -LiteralPath $execPath) {',
        '  Write-UpdateLog "Relaunching $execPath as current user"',
        '  $execDir = Split-Path -Parent $execPath',
        '  Start-Process -FilePath $execPath -WorkingDirectory $execDir',
        '}',
        'try { Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue } catch {}',
        '',
      ].join('\r\n');
      await fs.writeFile(elevateScriptPath, withUtf8Bom(elevateScript), 'utf8');
      return {
        platform: 'win32',
        command: psExe,
        args: [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-WindowStyle',
          'Hidden',
          '-File',
          elevateScriptPath,
        ],
        scriptPath: elevateScriptPath,
        stageDir: params.stageDir,
        targetPath: targetAsarPath,
      };
    }

    return {
      platform: 'win32',
      command: psExe,
      args: [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-WindowStyle',
        'Hidden',
        '-File',
        swapScriptPath,
      ],
      scriptPath: swapScriptPath,
      stageDir: params.stageDir,
      targetPath: targetAsarPath,
    };
  }

  if (!resourcesWritable) {
    throw new Error(
      `No write permission to ${resourcesDir}. Move Kalemlique to a writable folder or update manually.`
    );
  }

  params.emit('installing', 'Staging updated app files in place…', 90);
  const stagedAsarPath = path.join(resourcesDir, `.app-update-${stamp}.stage`);
  const backupAsarPath = path.join(resourcesDir, `.app-backup-${stamp}.bak`);
  await fs.copyFile(tempExtractedAsar, stagedAsarPath);

  const appBundlePath =
    process.platform === 'darwin' ? resolveMacAppBundlePath(params.execPath) : null;
  const scriptPath = path.join(params.stageDir, 'apply-asar-update.sh');
  const scriptContent = buildPosixAsarSwapScript({
    pid: process.pid,
    targetAsarPath,
    stagedAsarPath,
    backupAsarPath,
    stageDir: params.stageDir,
    appBundlePath,
    execPath: params.execPath,
    targetVersion: params.targetVersion,
  });
  await fs.writeFile(scriptPath, scriptContent, { encoding: 'utf8', mode: 0o755 });

  return {
    platform: process.platform,
    command: '/bin/sh',
    args: [scriptPath],
    scriptPath,
    stageDir: params.stageDir,
    targetPath: targetAsarPath,
  };
}

export function launchPreparedInPlaceUpdate(prepared: PreparedInPlaceUpdate): void {
  const spawnCmd = (cmd: string) => {
    const child = spawn(cmd, prepared.args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.on('error', (err) => {
      if (prepared.platform === 'win32' && cmd !== 'powershell.exe') {
        try {
          const fallback = spawn('powershell.exe', prepared.args, {
            detached: true,
            stdio: 'ignore',
            windowsHide: true,
          });
          fallback.on('error', () => {});
          fallback.unref();
        } catch {
          // ignore
        }
      } else {
        void err;
      }
    });
    child.unref();
  };
  spawnCmd(prepared.command);
}

export async function applyGitHubUpdate(options: {
  appRoot: string;
  isPackaged: boolean;
  appVersion: string;
  downloadsDir: string;
  tempDir?: string;
  execPath?: string;
  resourcesPath?: string;
  appImagePath?: string;
  githubToken?: string | null;
  embedded?: EmbeddedBuildMeta;
  applyOptions?: UpdateApplyOptions;
  onProgress?: (event: UpdateProgressEvent) => void;
  onScheduleInPlaceRestart?: (prepared: PreparedInPlaceUpdate) => void;
}): Promise<UpdateApplyResult> {
  if (updateLock) {
    return {
      ok: false,
      mode: options.applyOptions?.channel === 'dev' ? 'git' : 'release',
      error: 'An update is already in progress.',
      logs: [],
    };
  }

  updateLock = true;
  const logs: string[] = [];
  const emit = (stage: UpdateProgressEvent['stage'], message: string, percent?: number) => {
    logs.push(message);
    options.onProgress?.({ stage, message, percent, log: message });
  };

  try {
    const info = await getAppBuildInfo(options);
    const channel = resolveEffectiveChannel(options.applyOptions?.channel, info);

    if (channel === 'dev' && info.canUseDevChannel) {
      const gitRoot = await detectGitRepoRoot(options.appRoot, options.isPackaged);
      if (!gitRoot) {
        throw new Error('Git repository root could not be resolved.');
      }

      if (info.branch !== DEV_TRACKING_BRANCH) {
        return {
          ok: false,
          mode: 'git',
          error: `NOT_ON_MAIN_BRANCH:${info.branch}`,
          logs,
        };
      }

      emit('checking', 'Checking local Git status…', 8);
      const statusOut = await runGit(gitRoot, ['status', '--porcelain'], 5000);
      let stashed = false;

      if (statusOut) {
        if (!options.applyOptions?.stashLocalChanges) {
          return {
            ok: false,
            mode: 'git',
            error: 'DIRTY_WORKTREE',
            logs,
          };
        }
        const stashLabel = `kalem-auto-update-${new Date().toISOString().replace(/[:.]/g, '-')}`;
        emit('stashing', `Stashing local changes (${stashLabel})…`, 18);
        await runGit(
          gitRoot,
          ['stash', 'push', '--include-untracked', '-m', stashLabel],
          20000
        );
        stashed = true;
      }

      const previousCommit = await runGit(gitRoot, ['rev-parse', 'HEAD'], 5000);

      emit('fetching', `Fetching latest commits from origin/${DEV_TRACKING_BRANCH}…`, 32);
      await runCommandStreaming(
        'git',
        ['fetch', 'origin', DEV_TRACKING_BRANCH],
        gitRoot,
        (line) => emit('fetching', line, 36),
        60000
      );

      emit('pulling', `Pulling origin/${DEV_TRACKING_BRANCH} (fast-forward)…`, 50);
      await runCommandStreaming(
        'git',
        ['pull', '--ff-only', 'origin', DEV_TRACKING_BRANCH],
        gitRoot,
        (line) => emit('pulling', line, 55),
        60000
      );

      const newCommit = await runGit(gitRoot, ['rev-parse', 'HEAD'], 5000);
      const newShortHash = await runGit(gitRoot, ['rev-parse', '--short=7', 'HEAD'], 5000);

      const changedRaw =
        previousCommit !== newCommit
          ? await runGit(gitRoot, ['diff', '--name-only', previousCommit, newCommit], 8000).catch(
              () => ''
            )
          : '';
      const changedFiles = changedRaw.split(/\r?\n/).filter(Boolean);

      const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';

      if (shouldRunNpmInstall(changedFiles)) {
        emit('installing', 'Dependencies changed — running npm install…', 68);
        await runCommandStreaming(
          npmBin,
          ['install', '--no-audit', '--no-fund'],
          gitRoot,
          (line) => emit('installing', line, 74),
          180000
        );
      }

      emit('building', 'Rebuilding Kalemlique (Electron + Renderer)…', 84);
      await runCommandStreaming(
        npmBin,
        ['run', 'build'],
        gitRoot,
        (line) => emit('building', line, 92),
        180000
      );

      emit('ready', `Updated to commit ${newShortHash}. Ready to restart.`, 100);
      return {
        ok: true,
        mode: 'git',
        requiresRestart: true,
        previousCommit,
        newCommit,
        newShortHash,
        stashed,
        logs,
      };
    }

    // Stable / Beta Release Mode
    const token = options.githubToken?.trim() || process.env.GITHUB_TOKEN?.trim();
    const assetUrl =
      token && options.applyOptions?.assetApiUrl
        ? options.applyOptions.assetApiUrl
        : options.applyOptions?.assetUrl;
    const assetName = options.applyOptions?.assetName;
    if (!assetUrl || !assetName) {
      return {
        ok: true,
        mode: 'release',
        openedReleaseUrl: true,
        logs,
      };
    }

    if (!isTrustedGitHubDownloadUrl(assetUrl)) {
      throw new Error('Untrusted download URL. Only official GitHub URLs are permitted.');
    }

    emit('downloading', `Downloading ${assetName}…`, 5);
    const headers: Record<string, string> = {
      'User-Agent': `Kalemlique-Desktop/${info.version}`,
    };
    if (token && assetUrl.includes('api.github.com')) {
      headers.Authorization = `Bearer ${token}`;
      headers.Accept = 'application/octet-stream';
    }

    const res = await fetch(assetUrl, { headers });
    if (!res.ok || !res.body) {
      throw new Error(`Failed to download update asset (HTTP ${res.status})`);
    }

    const totalBytes = Number(res.headers.get('content-length') || '0');
    const safeName = path.basename(assetName).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
    const inPlaceEligible = canSelfUpdateInPlace({
      isPackaged: options.isPackaged,
      platform: process.platform,
      execPath: options.execPath ?? process.execPath,
      resourcesPath: options.resourcesPath ?? process.resourcesPath,
      appImagePath: options.appImagePath ?? process.env.APPIMAGE,
      assetName: safeName,
      manualDownloadOnly: options.applyOptions?.manualDownloadOnly,
    });

    const stageDir = inPlaceEligible
      ? path.join(options.tempDir || os.tmpdir(), 'kalemlique-updater', `upd-${Date.now()}`)
      : options.downloadsDir;
    await fs.mkdir(stageDir, { recursive: true });
    const downloadFileName =
      inPlaceEligible && safeName.toLowerCase().endsWith('.asar')
        ? `${safeName}.download`
        : safeName;
    const targetPath = path.join(stageDir, downloadFileName);

    const fileStream = createWriteStream(targetPath);
    const reader = res.body.getReader();
    let downloaded = 0;
    let lastReportedPct = 5;
    const downloadMaxPct = inPlaceEligible ? 65 : 99;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          fileStream.write(Buffer.from(value));
          downloaded += value.byteLength;
          if (totalBytes > 0) {
            const pct = Math.min(
              downloadMaxPct,
              Math.max(5, Math.round(5 + (downloaded / totalBytes) * (downloadMaxPct - 5)))
            );
            if (pct - lastReportedPct >= 5) {
              lastReportedPct = pct;
              const rawPct = Math.min(100, Math.round((downloaded / totalBytes) * 100));
              emit('downloading', `Downloading ${safeName} (${rawPct}%)…`, pct);
            }
          }
        }
      }
      await new Promise<void>((resolve, reject) => {
        fileStream.end(() => resolve());
        fileStream.on('error', reject);
      });
    } catch (err) {
      fileStream.destroy();
      await fs.rm(targetPath, { force: true }).catch(() => {});
      if (inPlaceEligible) {
        await fs.rm(stageDir, { recursive: true, force: true }).catch(() => {});
      }
      throw err;
    }

    if (inPlaceEligible) {
      try {
        let prepared: PreparedInPlaceUpdate;
        if (isAsarUpdateAsset(safeName)) {
          prepared = await prepareAsarInPlaceUpdate({
            downloadedPath: targetPath,
            stageDir,
            execPath: options.execPath ?? process.execPath,
            resourcesPath: options.resourcesPath ?? process.resourcesPath,
            appImagePath: options.appImagePath ?? process.env.APPIMAGE,
            targetVersion: options.applyOptions?.targetVersion,
            emit,
          });
        } else if (process.platform === 'darwin') {
          prepared = await prepareMacInPlaceUpdate({
            archivePath: targetPath,
            stageDir,
            execPath: options.execPath ?? process.execPath,
            emit,
          });
        } else if (process.platform === 'win32') {
          prepared = await prepareWindowsInPlaceUpdate({
            installerPath: targetPath,
            stageDir,
            execPath: options.execPath ?? process.execPath,
            emit,
          });
        } else {
          prepared = await prepareLinuxAppImageInPlaceUpdate({
            downloadedPath: targetPath,
            stageDir,
            appImagePath: (options.appImagePath ?? process.env.APPIMAGE) as string,
            emit,
          });
        }

        const installedVersion = options.applyOptions?.targetVersion;
        emit(
          'restarting',
          installedVersion
            ? `Update ${installedVersion} installed. Restarting Kalemlique…`
            : 'Update installed. Restarting Kalemlique…',
          100
        );
        options.onScheduleInPlaceRestart?.(prepared);

        return {
          ok: true,
          mode: 'release',
          installedInPlace: true,
          autoRestarting: true,
          requiresRestart: true,
          installedVersion,
          logs,
        };
      } catch (installErr) {
        await fs.rm(stageDir, { recursive: true, force: true }).catch(() => {});
        throw installErr;
      }
    }

    emit('ready', `Downloaded ${safeName}.`, 100);
    return {
      ok: true,
      mode: 'release',
      downloadedFilePath: targetPath,
      requiresRestart: false,
      logs,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emit('error', message);
    return {
      ok: false,
      mode: options.applyOptions?.channel === 'dev' ? 'git' : 'release',
      error: message,
      logs,
    };
  } finally {
    updateLock = false;
  }
}

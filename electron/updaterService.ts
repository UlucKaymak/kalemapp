import { execFile, spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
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

export function pickRecommendedReleaseAsset(
  assets: GitHubReleaseAsset[],
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): GitHubReleaseAsset | null {
  if (!assets.length) return null;

  const lower = assets.map((asset) => ({
    asset,
    name: asset.name.toLowerCase(),
  }));

  const archHints =
    arch === 'arm64'
      ? ['arm64', 'aarch64', 'apple-silicon']
      : ['x64', 'amd64', 'x86_64', 'intel'];

  const scoreAsset = (name: string): number => {
    let score = 0;
    if (platform === 'darwin') {
      if (name.endsWith('.dmg')) score += 100;
      else if (name.endsWith('.zip') && (name.includes('mac') || name.includes('darwin')))
        score += 70;
      else return -1;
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
    if (name.endsWith('.blockmap') || name.endsWith('.sha256') || name.endsWith('.yml')) {
      return -1;
    }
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
  arch: string = process.arch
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
    recommendedAsset: pickRecommendedReleaseAsset(assets, platform, arch),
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

  const version = options.appVersion || embedded.version || '0.1.0';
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

    // Populate downloadable assets for the top 3 releases via GitHub's public expanded_assets HTML fragment
    await Promise.all(
      releases.slice(0, 3).map(async (rel) => {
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

    return releases;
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

      const latestRelease = selectReleaseForChannel(releaseList, channel);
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

export async function applyGitHubUpdate(options: {
  appRoot: string;
  isPackaged: boolean;
  appVersion: string;
  downloadsDir: string;
  githubToken?: string | null;
  embedded?: EmbeddedBuildMeta;
  applyOptions?: UpdateApplyOptions;
  onProgress?: (event: UpdateProgressEvent) => void;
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
    await fs.mkdir(options.downloadsDir, { recursive: true });
    const targetPath = path.join(options.downloadsDir, safeName);

    const fileStream = createWriteStream(targetPath);
    const reader = res.body.getReader();
    let downloaded = 0;
    let lastReportedPct = 5;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          fileStream.write(Buffer.from(value));
          downloaded += value.byteLength;
          if (totalBytes > 0) {
            const pct = Math.min(99, Math.max(5, Math.round((downloaded / totalBytes) * 100)));
            if (pct - lastReportedPct >= 5) {
              lastReportedPct = pct;
              emit('downloading', `Downloading ${safeName} (${pct}%)…`, pct);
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
      throw err;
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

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
  UpdateCheckResult,
  UpdateProgressEvent,
} from '../shared/types';

const execFileAsync = promisify(execFile);

const DEFAULT_REPO_OWNER = 'UlucKaymak';
const DEFAULT_REPO_NAME = 'kalemapp';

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

export function parseSemverTuple(raw: string): [number, number, number] | null {
  const clean = raw.trim().replace(/^v/i, '').split(/[-+]/)[0];
  const parts = clean.split('.');
  if (parts.length < 2 || parts.length > 3) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0)) return null;
  return [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0];
}

export function compareSemver(a: string, b: string): number {
  const ta = parseSemverTuple(a);
  const tb = parseSemverTuple(b);
  if (!ta || !tb) return 0;
  for (let i = 0; i < 3; i++) {
    if (ta[i] > tb[i]) return 1;
    if (ta[i] < tb[i]) return -1;
  }
  return 0;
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
    branch: 'main',
    commitDate: '',
    commitMessage: '',
    dirty: false,
    repoOwner: DEFAULT_REPO_OWNER,
    repoName: DEFAULT_REPO_NAME,
    repoUrl: `https://github.com/${DEFAULT_REPO_OWNER}/${DEFAULT_REPO_NAME}`,
    buildTime: new Date().toISOString(),
  };

  const gitRoot = await detectGitRepoRoot(options.appRoot, options.isPackaged);
  if (!gitRoot) {
    return {
      ...embedded,
      version: embedded.version || options.appVersion || '0.1.0',
      updateMode: 'release',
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
    const branch = branchRaw && branchRaw !== 'HEAD' ? branchRaw : embedded.branch || 'main';

    return {
      ...embedded,
      version: options.appVersion || embedded.version || '0.1.0',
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
      isPackaged: options.isPackaged,
    };
  } catch {
    return {
      ...embedded,
      version: options.appVersion || embedded.version || '0.1.0',
      updateMode: 'git',
      isPackaged: options.isPackaged,
    };
  }
}

async function fetchGitHubJson<T>(url: string, version: string): Promise<{ ok: boolean; status: number; data?: T }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Kalem-Desktop/${version}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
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

interface GitHubReleaseApiResponse {
  tag_name: string;
  name?: string;
  published_at?: string;
  html_url: string;
  body?: string;
  assets?: Array<{
    name: string;
    browser_download_url: string;
    size: number;
  }>;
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

export async function checkForGitHubUpdates(options: {
  appRoot: string;
  isPackaged: boolean;
  appVersion: string;
  embedded?: EmbeddedBuildMeta;
}): Promise<UpdateCheckResult> {
  const current = await getAppBuildInfo(options);
  const checkedAt = Date.now();
  const apiBase = `https://api.github.com/repos/${current.repoOwner}/${current.repoName}`;

  try {
    const [commitRes, releaseRes] = await Promise.all([
      fetchGitHubJson<GitHubCommitApiResponse>(
        `${apiBase}/commits/${encodeURIComponent(current.branch)}`,
        current.version
      ),
      fetchGitHubJson<GitHubReleaseApiResponse>(
        `${apiBase}/releases/latest`,
        current.version
      ).catch(() => ({ ok: false, status: 404, data: undefined })),
    ]);

    if (!commitRes.ok || !commitRes.data) {
      throw new Error(
        commitRes.status === 403
          ? 'GitHub API rate limit reached. Try again shortly.'
          : `GitHub API returned HTTP ${commitRes.status}`
      );
    }

    const latestCommit = mapGitHubCommit(commitRes.data);
    let latestRelease: GitHubReleaseInfo | null = null;
    if (releaseRes.ok && releaseRes.data) {
      const assets: GitHubReleaseAsset[] = (releaseRes.data.assets || []).map((a) => ({
        name: a.name,
        downloadUrl: a.browser_download_url,
        size: a.size,
      }));
      latestRelease = {
        tagName: releaseRes.data.tag_name,
        name: releaseRes.data.name || releaseRes.data.tag_name,
        publishedAt: releaseRes.data.published_at || '',
        htmlUrl: releaseRes.data.html_url,
        notes: releaseRes.data.body || '',
        assets,
        recommendedAsset: pickRecommendedReleaseAsset(assets),
      };
    }

    if (current.commitHash === latestCommit.hash) {
      const releaseNewer =
        current.updateMode === 'release' &&
        latestRelease &&
        compareSemver(latestRelease.tagName, current.version) > 0;
      return {
        status: releaseNewer ? 'update-available' : 'up-to-date',
        mode: current.updateMode,
        repoUrl: current.repoUrl,
        branch: current.branch,
        current,
        latestCommit,
        latestRelease,
        behindBy: 0,
        aheadBy: 0,
        incomingCommits: [],
        checkedAt,
      };
    }

    let behindBy = 0;
    let aheadBy = 0;
    let incomingCommits: GitHubCommitSummary[] = [];
    let status: UpdateCheckResult['status'] = 'update-available';

    const hasValidSha = /^[0-9a-f]{7,40}$/i.test(current.commitHash);
    if (hasValidSha) {
      const compareRes = await fetchGitHubJson<GitHubCompareApiResponse>(
        `${apiBase}/compare/${encodeURIComponent(current.commitHash)}...${encodeURIComponent(current.branch)}`,
        current.version
      ).catch(() => ({ ok: false, status: 404, data: undefined }));

      if (compareRes.ok && compareRes.data) {
        // compare/BASE...HEAD where BASE=local, HEAD=remote
        behindBy = compareRes.data.ahead_by || 0;
        aheadBy = compareRes.data.behind_by || 0;
        incomingCommits = (compareRes.data.commits || [])
          .map(mapGitHubCommit)
          .reverse()
          .slice(0, 20);

        if (compareRes.data.status === 'identical') {
          status = 'up-to-date';
        } else if (compareRes.data.status === 'ahead') {
          status = 'update-available';
        } else if (compareRes.data.status === 'behind') {
          status = 'ahead';
        } else {
          status = 'diverged';
        }
      } else if (current.updateMode === 'git') {
        // Local HEAD may contain unpushed commits unknown to GitHub API -> use local git fetch + rev-list
        const gitRoot = await detectGitRepoRoot(options.appRoot, options.isPackaged);
        if (gitRoot) {
          try {
            await runGit(gitRoot, ['fetch', '--quiet', 'origin', current.branch], 20000);
            const counts = await runGit(
              gitRoot,
              ['rev-list', '--left-right', '--count', `HEAD...origin/${current.branch}`],
              5000
            );
            const [leftStr, rightStr] = counts.split(/\s+/);
            aheadBy = Number(leftStr) || 0;
            behindBy = Number(rightStr) || 0;
            if (behindBy > 0 && aheadBy > 0) status = 'diverged';
            else if (behindBy > 0) status = 'update-available';
            else if (aheadBy > 0) status = 'ahead';
            else status = 'up-to-date';

            if (behindBy > 0) {
              const rawLog = await runGit(
                gitRoot,
                [
                  'log',
                  `HEAD..origin/${current.branch}`,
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
          } catch {
            // fallback to latest commit comparison
            behindBy = 1;
            incomingCommits = [latestCommit];
            status = 'update-available';
          }
        }
      } else {
        // Packaged mode without matching compare SHA
        const releaseNewer =
          latestRelease && compareSemver(latestRelease.tagName, current.version) > 0;
        if (releaseNewer) {
          status = 'update-available';
          behindBy = 1;
        } else {
          status = 'update-available';
          behindBy = 1;
          incomingCommits = [latestCommit];
        }
      }
    } else {
      behindBy = 1;
      incomingCommits = [latestCommit];
      status = 'update-available';
    }

    return {
      status,
      mode: current.updateMode,
      repoUrl: current.repoUrl,
      branch: current.branch,
      current,
      latestCommit,
      latestRelease,
      behindBy,
      aheadBy,
      incomingCommits,
      checkedAt,
    };
  } catch (err) {
    return {
      status: 'error',
      mode: current.updateMode,
      repoUrl: current.repoUrl,
      branch: current.branch,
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
  embedded?: EmbeddedBuildMeta;
  applyOptions?: UpdateApplyOptions;
  onProgress?: (event: UpdateProgressEvent) => void;
}): Promise<UpdateApplyResult> {
  if (updateLock) {
    return {
      ok: false,
      mode: options.isPackaged ? 'release' : 'git',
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

    if (info.updateMode === 'git') {
      const gitRoot = await detectGitRepoRoot(options.appRoot, options.isPackaged);
      if (!gitRoot) {
        throw new Error('Git repository root could not be resolved.');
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

      emit('fetching', `Fetching latest commits from origin/${info.branch}…`, 32);
      await runCommandStreaming(
        'git',
        ['fetch', 'origin', info.branch],
        gitRoot,
        (line) => emit('fetching', line, 36),
        60000
      );

      emit('pulling', `Pulling origin/${info.branch} (fast-forward)…`, 50);
      await runCommandStreaming(
        'git',
        ['pull', '--ff-only', 'origin', info.branch],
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

      emit('building', 'Rebuilding Kalem (Electron + Renderer)…', 84);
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

    // Release / Packaged Mode
    const assetUrl = options.applyOptions?.assetUrl;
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
    const res = await fetch(assetUrl, {
      headers: {
        'User-Agent': `Kalem-Desktop/${info.version}`,
      },
    });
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
      mode: options.isPackaged ? 'release' : 'git',
      error: message,
      logs,
    };
  } finally {
    updateLock = false;
  }
}

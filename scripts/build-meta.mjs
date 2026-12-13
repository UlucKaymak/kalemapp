import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const DEFAULT_REPO_OWNER = 'UlucKaymak';
const DEFAULT_REPO_NAME = 'kalemapp';

function runGit(args) {
  try {
    return execFileSync('git', args, {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

export function parseGitHubRepoFromRemote(remoteUrl) {
  if (!remoteUrl) {
    return {
      owner: DEFAULT_REPO_OWNER,
      name: DEFAULT_REPO_NAME,
      url: `https://github.com/${DEFAULT_REPO_OWNER}/${DEFAULT_REPO_NAME}`,
    };
  }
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
  return {
    owner: DEFAULT_REPO_OWNER,
    name: DEFAULT_REPO_NAME,
    url: `https://github.com/${DEFAULT_REPO_OWNER}/${DEFAULT_REPO_NAME}`,
  };
}

export function readBuildMeta() {
  let version = '0.1.0';
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')
    );
    if (pkg?.version) version = String(pkg.version);
  } catch {
    // fallback
  }

  const commitHash = runGit(['rev-parse', 'HEAD']) || 'unknown';
  const shortHash =
    runGit(['rev-parse', '--short=7', 'HEAD']) ||
    (commitHash !== 'unknown' ? commitHash.slice(0, 7) : 'unknown');
  const branch = runGit(['rev-parse', '--abbrev-ref', 'HEAD']) || 'main';
  const commitDate = runGit(['log', '-1', '--format=%cI']) || '';
  const commitMessage = runGit(['log', '-1', '--format=%s']) || '';
  const dirty = Boolean(runGit(['status', '--porcelain']));
  const remoteUrl = runGit(['remote', 'get-url', 'origin']);
  const repo = parseGitHubRepoFromRemote(remoteUrl);

  return {
    version,
    commitHash,
    shortHash,
    branch: branch === 'HEAD' ? 'main' : branch,
    commitDate,
    commitMessage,
    dirty,
    repoOwner: repo.owner,
    repoName: repo.name,
    repoUrl: repo.url,
    buildTime: new Date().toISOString(),
  };
}

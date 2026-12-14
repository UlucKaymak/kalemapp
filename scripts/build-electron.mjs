import * as esbuild from 'esbuild';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBuildMeta } from './build-meta.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function resolveNodeIncludeDir() {
  const candidates = [
    path.resolve(path.dirname(process.execPath), '../include/node'),
    '/opt/homebrew/include/node',
    '/usr/local/include/node',
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'node_api.h'))) {
      return dir;
    }
  }
  return null;
}

function buildMacosForceTouchAddon() {
  if (process.platform !== 'darwin') return;

  const srcFile = path.resolve(rootDir, 'electron/native/macos_force_touch.mm');
  const outFile = path.resolve(rootDir, 'dist-electron/macos-force-touch.node');
  if (!fs.existsSync(srcFile)) return;

  const nodeIncludeDir = resolveNodeIncludeDir();
  if (!nodeIncludeDir) {
    console.warn('[kalem] Skipping macOS Force Touch native addon (node_api.h not found).');
    return;
  }

  fs.mkdirSync(path.dirname(outFile), { recursive: true });

  const baseArgs = [
    '-std=c++17',
    '-O2',
    '-fobjc-arc',
    '-ObjC++',
    '-dynamiclib',
    '-undefined',
    'dynamic_lookup',
    '-mmacosx-version-min=11.0',
    `-I${nodeIncludeDir}`,
    srcFile,
    '-framework',
    'Cocoa',
    '-o',
    outFile,
  ];

  // Build universal arm64 + x86_64 binary so macOS CI builds for both architectures work seamlessly
  try {
    execFileSync('clang++', ['-arch', 'arm64', '-arch', 'x86_64', ...baseArgs], {
      stdio: 'pipe',
    });
    return;
  } catch {
    // Fallback to host architecture if cross-arch SDK slices are unavailable
  }

  try {
    execFileSync('clang++', baseArgs, { stdio: 'inherit' });
  } catch (err) {
    console.warn('[kalem] Warning: failed to build macOS Force Touch native addon:', err?.message || err);
  }
}

export async function buildElectron() {
  const buildMeta = readBuildMeta();
  const sharedConfig = {
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    sourcemap: true,
    external: ['electron', 'chokidar'],
    alias: {
      '@shared': path.resolve(rootDir, 'shared'),
    },
    define: {
      __KALEM_BUILD_INFO__: JSON.stringify(buildMeta),
    },
  };

  await Promise.all([
    esbuild.build({
      ...sharedConfig,
      entryPoints: [path.resolve(rootDir, 'electron/main.ts')],
      outfile: path.resolve(rootDir, 'dist-electron/main.cjs'),
    }),
    esbuild.build({
      ...sharedConfig,
      entryPoints: [path.resolve(rootDir, 'electron/preload.ts')],
      outfile: path.resolve(rootDir, 'dist-electron/preload.cjs'),
    }),
  ]);

  buildMacosForceTouchAddon();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  buildElectron()
    .then(() => console.log('[kalem] Electron main & preload built successfully.'))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

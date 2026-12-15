import * as esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBuildMeta } from './build-meta.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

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
      __KALEM_GOOGLE_CLIENT_ID__: JSON.stringify(
        (process.env.KALEMLIQUE_GOOGLE_CLIENT_ID || '').trim()
      ),
      __KALEM_GOOGLE_CLIENT_SECRET__: JSON.stringify(
        (process.env.KALEMLIQUE_GOOGLE_CLIENT_SECRET || '').trim()
      ),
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
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  buildElectron()
    .then(() => console.log('[kalem] Electron main & preload built successfully.'))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

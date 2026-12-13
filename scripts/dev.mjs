import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import { buildElectron } from './build-electron.mjs';
import { patchMacOsDevBundle } from './patch-macos-dev-bundle.mjs';

async function startDev() {
  await patchMacOsDevBundle();
  await buildElectron();

  const viteServer = await createServer({
    configFile: './vite.config.ts',
  });
  await viteServer.listen();
  const address = viteServer.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 5173;
  const devUrl = `http://localhost:${port}`;
  console.log(`[kalem] Renderer dev server running at ${devUrl}`);

  const electronBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const launchElectron = () => {
    const electronProc = spawn(electronBin, ['electron', '.'], {
      stdio: 'inherit',
      env: {
        ...process.env,
        VITE_DEV_SERVER_URL: devUrl,
        KALEM_DEV_RUNNER: '1',
      },
    });

    electronProc.on('close', async (code) => {
      if (code === 42) {
        console.log('[kalem] Restarting Electron after GitHub update…');
        try {
          await buildElectron();
        } catch (err) {
          console.error('[kalem] Rebuild failed on restart:', err);
        }
        launchElectron();
        return;
      }
      await viteServer.close();
      process.exit(0);
    });
  };

  launchElectron();
}

startDev().catch((err) => {
  console.error(err);
  process.exit(1);
});

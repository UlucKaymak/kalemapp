import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import { buildElectron } from './build-electron.mjs';

async function startDev() {
  await buildElectron();

  const viteServer = await createServer({
    configFile: './vite.config.ts',
  });
  await viteServer.listen();
  const address = viteServer.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 5173;
  const devUrl = `http://localhost:${port}`;
  console.log(`[terracota] Renderer dev server running at ${devUrl}`);

  const electronBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const electronProc = spawn(electronBin, ['electron', '.'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: devUrl,
    },
  });

  electronProc.on('close', async () => {
    await viteServer.close();
    process.exit(0);
  });
}

startDev().catch((err) => {
  console.error(err);
  process.exit(1);
});

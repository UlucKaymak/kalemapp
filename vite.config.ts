import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { readBuildMeta } from './scripts/build-meta.mjs';

const MACOS_ACCENT_MAP: Record<string, string> = {
  '-1': '#8e8e93', // Graphite
  '0': '#ff3b30',  // Red
  '1': '#ff9500',  // Orange
  '2': '#ffcc00',  // Yellow
  '3': '#34c759',  // Green
  '4': '#007aff',  // Blue
  '5': '#af52de',  // Purple
  '6': '#f74f9e',  // Pink
};

function devSystemAccentPlugin(): Plugin {
  const handleAccent = (_req: unknown, res: { setHeader: (k: string, v: string) => void; end: (b: string) => void }) => {
    if (process.platform !== 'darwin') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ hex: null }));
      return;
    }
    execFile('defaults', ['read', '-g', 'AppleAccentColor'], (err, stdout) => {
      const code = err ? '' : stdout.trim();
      const hex = MACOS_ACCENT_MAP[code] || '#007aff';
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ hex }));
    });
  };
  return {
    name: 'kalem-dev-system-accent',
    configureServer(server) {
      server.middlewares.use('/__kalem/system-accent', handleAccent);
      server.middlewares.use('/__terracota/system-accent', handleAccent);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), devSystemAccentPlugin()],
  define: {
    __KALEM_BUILD_INFO__: JSON.stringify(readBuildMeta()),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@shared': path.resolve(__dirname, 'shared'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});

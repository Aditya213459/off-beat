import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Dev: Vite proxies API + Socket.IO to the game server (port 3001) so the
// browser only ever talks to relative URLs on the preview origin.
// Production: the built client is served by the same Node process (see
// server/index.ts), so one port handles everything.
const env = loadEnv('development', process.cwd(), 'PORT');
const backend = 'http://127.0.0.1:' + (process.env.PORT || env.PORT || '3001');
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': backend,
      '/socket.io': { target: backend, ws: true },
    },
  },
  preview: { proxy: { '/api': backend, '/socket.io': { target: backend, ws: true } } },
  build: { chunkSizeWarningLimit: 1200 },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev: web ở :5173, proxy /api, /agent, /mcp sang App Server (Node) ở :3001.
const target = process.env.VITE_PROXY_TARGET || 'http://localhost:3001';
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: { '/api': target, '/agent': target, '/mcp': target },
  },
});

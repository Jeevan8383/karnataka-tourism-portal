import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Development: Vite serves the frontend on 5173 and proxies /api to the
// Node.js backend on 4000 (run `npm run server` in a second terminal).
// Demo/production: `npm run build` + `npm start` — the backend serves the
// built frontend and the API together on http://127.0.0.1:4000
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:4000' },
  },
  preview: { host: '127.0.0.1', port: 5173 },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base:
    process.env.CADENCE_DESKTOP_BUILD === '1' || process.env.CADENCE_MOBILE_BUILD === '1'
      ? './'
      : '/',
  plugins: [react(), tailwindcss()],
  resolve: {
    dedupe: ['react', 'react-dom'],
  },
  optimizeDeps: {
    exclude: ['@cadence/shared'],
  },
  server: {
    host: true,
    port: 5173,
    watch: {
      awaitWriteFinish: {
        stabilityThreshold: 120,
        pollInterval: 50,
      },
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
});

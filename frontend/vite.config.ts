import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: loadEnv(mode, '.', 'IOMS_').IOMS_API_ORIGIN ?? 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
}));

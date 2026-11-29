import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 4100,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4101',
        changeOrigin: true,
      },
      '/robots.txt': {
        target: 'http://127.0.0.1:4101',
        changeOrigin: true,
      },
      '/sitemap.xml': {
        target: 'http://127.0.0.1:4101',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4100,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4101',
        changeOrigin: true,
      },
      '/robots.txt': {
        target: 'http://127.0.0.1:4101',
        changeOrigin: true,
      },
      '/sitemap.xml': {
        target: 'http://127.0.0.1:4101',
        changeOrigin: true,
      },
    },
  },
});

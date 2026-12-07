import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Multi-page static site, everything self-hosted (no CDN). Relative base so it runs from any folder or link.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    assetsDir: 'build',
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
        explore: resolve(__dirname, 'explore.html'),
        gallery: resolve(__dirname, 'gallery.html'),
        contact: resolve(__dirname, 'contact.html'),
        design: resolve(__dirname, 'design.html'),
      },
    },
  },
  server: { host: '127.0.0.1', port: 8861, strictPort: true },
});

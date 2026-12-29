import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { licenseInventory } from './scripts/license-inventory.mjs';

export default defineConfig({
  base: './',
  plugins: [react(), licenseInventory()],
  server: {
    port: 3000,
    strictPort: true,
  },
  build: {
    outDir: 'build',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          // The YouTube adapter injects a remote script at module evaluation.
          // Do not pull its side effects back into the eager vendor chunk.
          if (id.includes('/videojs-youtube/')) return 'vendor-youtube';
          if (id.includes('@mediapipe')) return 'vendor-pitch-vision';
          if (id.includes('react')) return 'vendor-react';
          if (id.includes('@mui')) return 'vendor-mui';
          if (id.includes('video.js')) return 'vendor-videojs';
          if (id.includes('recharts')) return 'vendor-recharts';
          if (id.includes('@dnd-kit')) return 'vendor-dnd';
          return 'vendor';
        },
      },
    },
  },
});

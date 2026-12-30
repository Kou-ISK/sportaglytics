import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { licenseInventory } from './scripts/license-inventory.mjs';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    licenseInventory(),
    {
      name: 'launcher-media-boundary',
      // A dynamic import in source is insufficient. CSS and shared
      // dependencies can pull the engine back into a static chunk.
      generateBundle(_, bundle) {
        const seen = new Set<string>();
        const check = (name: string) => {
          if (seen.has(name)) return;
          seen.add(name);
          const chunk = bundle[name];
          if (chunk?.type !== 'chunk') return;
          if (
            chunk.moduleIds.some((id) =>
              /\/node_modules\/(?:video\.js|videojs-youtube)\//.test(id),
            )
          ) {
            this.error('The initial document must not load the media engine');
          }
          chunk.imports.forEach(check);
        };
        for (const chunk of Object.values(bundle)) {
          if (chunk.type === 'chunk' && chunk.isEntry) check(chunk.fileName);
        }
      },
    },
  ],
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
          // Keep the dynamic entry together with its library and CSS.
          if (id.endsWith('/shared/videojs/videoJsEngine.ts'))
            return 'vendor-videojs';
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

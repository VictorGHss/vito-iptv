import legacy from '@vitejs/plugin-legacy';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    legacy({
      targets: ['Chrome >= 60', 'Android >= 7', 'iOS >= 15'],
      modernPolyfills: true,
      renderModernChunks: true,
    }),
  ],
  build: {
    outDir: 'dist',
    cssTarget: 'chrome61',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/hls.js/')) return 'vendor-hls';
          if (id.includes('/@noriginmedia/')) return 'vendor-spatial';
          if (id.includes('/@tanstack/react-virtual/') || id.includes('/@tanstack/virtual-core/')) {
            return 'vendor-virtual';
          }
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['../../packages/core/test/**/*.test.ts', 'src/**/*.test.ts'],
  },
});

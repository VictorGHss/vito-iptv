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
  },
  test: {
    environment: 'node',
    include: ['../../packages/core/test/**/*.test.ts', 'src/**/*.test.ts'],
  },
});

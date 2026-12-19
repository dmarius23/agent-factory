import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The page is built into the package, next to the local program that serves it. Nothing is loaded from outside.
export default defineConfig({
  root: 'src/dashboard/page',
  base: '/',
  plugins: [react()],
  build: {
    outDir: '../../../dist/dashboard/page',
    emptyOutDir: true,
    sourcemap: false,
  },
});

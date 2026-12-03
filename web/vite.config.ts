import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // mock API membaca kontrak di docs/03-specs/api/ (di luar root web/); izinkan hanya folder itu
    fs: { allow: ['.', '../docs/03-specs/api'] },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});

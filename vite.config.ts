import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { serviceWorker } from './scripts/sw.ts';

export default defineConfig({
  // Percorsi relativi: funziona sia su <utente>.github.io/<repo>/ sia in locale.
  base: './',
  // serviceWorker: genera sw.js alla build, per giocare anche senza rete.
  plugins: [react(), serviceWorker()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
  },
});

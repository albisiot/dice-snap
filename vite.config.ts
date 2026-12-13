import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { serviceWorker } from './scripts/sw.ts';

export default defineConfig({
  // Percorsi relativi: funziona sia su <utente>.github.io/<repo>/ sia in locale.
  base: './',
  // serviceWorker: genera sw.js alla build, per giocare anche senza rete.
  plugins: [react(), serviceWorker()],
  // Un solo file JS (motore, catalogo e schermate): il service worker lo salva tutto per giocare offline.
  // Supera di poco i 500 kB dell'avviso predefinito; sopra gli 800 kB conviene dividerlo.
  build: { chunkSizeWarningLimit: 800 },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
  },
});

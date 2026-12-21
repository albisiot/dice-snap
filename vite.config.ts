import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { serviceWorker } from './scripts/sw.ts';

export default defineConfig({
  // Percorsi relativi: funziona sia su <utente>.github.io/<repo>/ sia in locale.
  base: './',
  // serviceWorker: genera sw.js alla build, per giocare anche senza rete.
  plugins: [react(), serviceWorker()],
  // File JS: React a parte, il gioco (motore, catalogo e schermate principali), e EDITOR e Guida caricati
  // quando servono (src/ui/later.tsx). Il service worker li salva tutti per giocare offline.
  // Il gioco supera i 500 kB dell'avviso predefinito; se passa gli 800 kB conviene dividerlo ancora.
  build: {
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ }],
        },
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
  },
});

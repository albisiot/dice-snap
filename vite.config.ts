import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { serviceWorker } from './scripts/sw.ts';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  // Percorsi relativi: funziona sia su <utente>.github.io/<repo>/ sia in locale.
  base: './',
  // serviceWorker: genera sw.js alla build, per giocare anche senza rete.
  plugins: [react(), serviceWorker()],
  // Un numero nuovo a ogni build. La pagina lo manda al bot nel worker: se una pagina rimasta aperta durante
  // una pubblicazione avvia il worker nuovo, i numeri non coincidono e il bot pensa sulla pagina (botJob.ts).
  define: { __ALEA_BUILD__: JSON.stringify(Date.now().toString(36)) },
  // File JS: React a parte, il motore con il catalogo, le schermate principali, e EDITOR e Guida caricati
  // quando servono (src/ui/later.tsx). Il service worker li salva tutti per giocare offline.
  // Il bot pensa in un Web Worker (src/ui/botClient.ts): il suo file, assets/bot-worker.js, è un secondo
  // ingresso della build con un nome fisso. Così la build mette il motore in un file comune alla pagina e
  // al worker, invece di copiarlo dentro il worker (circa 400 kB in più).
  // Il motore resta sotto i 500 kB dell'avviso predefinito; se li supera conviene dividerlo ancora.
  build: {
    rolldownOptions: {
      input: { index: here('./index.html'), 'bot-worker': here('./src/ui/botWorker.ts') },
      output: {
        entryFileNames: (chunk) => (chunk.name === 'bot-worker' ? 'assets/bot-worker.js' : 'assets/[name]-[hash].js'),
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

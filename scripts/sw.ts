// Service worker per giocare senza rete. Lo genera la build (plugin di Vite
// qui sotto): conosce l'elenco esatto dei file del sito e un'impronta del loro
// contenuto, così ogni pubblicazione sostituisce la copia salvata.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** Testo di sw.js. files: percorsi relativi alla cartella del sito; './'
 *  è la pagina stessa. */
export function swSource(version: string, files: string[]): string {
  return `// Generato dalla build di ALEA: non modificare a mano.
const CACHE = ${JSON.stringify('alea-' + version)};
const FILES = ${JSON.stringify(files)};
const HOME = new URL('./', self.location).href;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('alea-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Pagina: prima la rete (così una nuova versione arriva subito), la copia
// salvata se la rete manca o tarda. Il resto: prima la copia salvata.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(new Promise((resolve) => {
      let done = false;
      const fallback = () => {
        if (done) return;
        done = true;
        caches.match(HOME, { ignoreVary: true }).then((hit) => resolve(hit || Response.error()));
      };
      const timer = setTimeout(fallback, 4000);
      fetch(req).then((res) => {
        clearTimeout(timer);
        if (!done) { done = true; resolve(res); }
      }, () => { clearTimeout(timer); fallback(); });
    }));
    return;
  }
  e.respondWith(
    // ignoreVary: alcuni server rispondono «Vary: Origin» e gli script del sito si chiedono con
    // crossorigin; senza, la copia salvata non verrebbe trovata proprio quando manca la rete.
    caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    })),
  );
});
`;
}

function listFiles(dir: string, base = ''): string[] {
  let out: string[] = [];
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of names.sort()) {
    const full = join(dir, name);
    const rel = base ? `${base}/${name}` : name;
    if (statSync(full).isDirectory()) out = out.concat(listFiles(full, rel));
    else out.push(rel);
  }
  return out;
}

/** Elenco dei file da salvare: la pagina come './', il bundle, la cartella public. */
export function precacheList(bundleFiles: string[], publicFiles: string[]): string[] {
  const files = ['./'];
  for (const f of [...bundleFiles, ...publicFiles]) {
    if (f === 'index.html' || f === 'sw.js' || f.endsWith('.map')) continue;
    if (!files.includes(f)) files.push(f);
  }
  return files;
}

export function serviceWorker(): Plugin {
  let publicDir = '';
  return {
    name: 'alea-service-worker',
    apply: 'build',
    enforce: 'post',
    configResolved(c) {
      publicDir = c.publicDir;
    },
    generateBundle(_opts, bundle) {
      const hash = createHash('sha256');
      const names = Object.keys(bundle).sort();
      for (const name of names) {
        const item = bundle[name];
        hash.update(name);
        hash.update(item.type === 'chunk' ? item.code : item.source);
      }
      const pub = publicDir ? listFiles(publicDir) : [];
      for (const f of pub) {
        hash.update(f);
        hash.update(readFileSync(join(publicDir, f)));
      }
      const files = precacheList(names, pub);
      hash.update(swSource('', files)); // anche il service worker stesso: se cambia, cambia versione
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: swSource(hash.digest('hex').slice(0, 12), files),
      });
    },
  };
}

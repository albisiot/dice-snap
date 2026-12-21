// Service worker per giocare senza rete. Lo genera la build (plugin di Vite
// qui sotto): conosce l'elenco esatto dei file del sito e un'impronta del loro
// contenuto, così ogni pubblicazione sostituisce la copia salvata, scaricando
// solo i file cambiati.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** Testo di sw.js. files: percorsi relativi alla cartella del sito; './'
 *  è la pagina stessa. sums: l'impronta SHA-256 del contenuto dei file (la
 *  pagina no), per riusare quelli rimasti uguali dalla versione precedente. */
export function swSource(version: string, files: string[], sums: Record<string, string> = {}): string {
  return `// Generato dalla build di ALEA: non modificare a mano.
const CACHE = ${JSON.stringify('alea-' + version)};
const FILES = ${JSON.stringify(files)};
const SUMS = ${JSON.stringify(sums)};
const HOME = new URL('./', self.location).href;

// Un file che una versione precedente ha già salvato, con la stessa impronta, si copia da lì:
// a ogni pubblicazione si scarica solo quello che è cambiato. L'impronta si ricontrolla sul
// contenuto salvato, quindi un file con lo stesso nome ma diverso arriva comunque dalla rete.
async function saved(url, sum) {
  if (!sum || !self.crypto || !self.crypto.subtle) return null;
  const old = await caches.match(url, { ignoreVary: true });
  if (!old || !old.ok) return null;
  const digest = await self.crypto.subtle.digest('SHA-256', await old.clone().arrayBuffer());
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return hex === sum ? old : null;
}

async function precache() {
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(FILES.map(async (f) => {
      const url = new URL(f, self.location).href;
      const kept = await saved(url, SUMS[f]).catch(() => null);
      if (kept) return cache.put(url, kept);
      const res = await fetch(new Request(url, { cache: 'reload' }));
      if (!res.ok) throw new Error('File non arrivato: ' + f);
      return cache.put(url, res);
    }));
  } catch (err) {
    // O tutti i file o nessuno: una copia a metà non deve restare. Si riproverà alla prossima visita.
    await caches.delete(CACHE);
    throw err;
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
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

const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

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
    // order post: dopo le ultime modifiche di Vite ai file (per esempio i precaricamenti dentro
    // index-*.js), così le impronte sono quelle dei file pubblicati.
    generateBundle: {
      order: 'post',
      handler(_opts, bundle) {
        const hash = createHash('sha256');
        // Impronta di ogni file, che sw.js confronta con quella del file già salvato.
        const sums: Record<string, string> = {};
        const names = Object.keys(bundle).sort();
        for (const name of names) {
          const item = bundle[name];
          const data = item.type === 'chunk' ? item.code : item.source;
          hash.update(name);
          hash.update(data);
          sums[name] = sha256(data);
        }
        const pub = publicDir ? listFiles(publicDir) : [];
        for (const f of pub) {
          const data = readFileSync(join(publicDir, f));
          hash.update(f);
          hash.update(data);
          sums[f] ??= sha256(data); // a parità di nome vince il file della build, come in dist
        }
        const files = precacheList(names, pub);
        const fileSums = Object.fromEntries(files.filter((f) => f in sums).map((f) => [f, sums[f]]));
        hash.update(swSource('', files, fileSums)); // anche il service worker stesso: se cambia, cambia versione
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: swSource(hash.digest('hex').slice(0, 12), files, fileSums),
        });
      },
    },
  };
}

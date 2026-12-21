// Il service worker a una nuova pubblicazione: i file rimasti uguali si copiano dalla copia salvata,
// gli altri (e la pagina) si scaricano. Si fa girare il vero sw.js generato, con cache e rete finte.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { swSource } from '../scripts/sw';

const BASE = 'https://alea.test/gioco/';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

class FakeCache {
  entries = new Map<string, Response>();
  async put(url: string, res: Response) {
    this.entries.set(url, res);
  }
  async match(url: string) {
    return this.entries.get(url)?.clone();
  }
  async text(f: string) {
    return this.entries.get(BASE + f)?.clone().text();
  }
}

/** Le copie salvate del browser (CacheStorage), con dentro le cache per nome. */
function fakeCaches() {
  const store = new Map<string, FakeCache>();
  const api = {
    open: async (name: string) => {
      if (!store.has(name)) store.set(name, new FakeCache());
      return store.get(name)!;
    },
    match: async (url: string) => {
      for (const c of store.values()) {
        const hit = await c.match(url);
        if (hit) return hit;
      }
      return undefined;
    },
    keys: async () => [...store.keys()],
    delete: async (name: string) => store.delete(name),
  };
  return { store, api };
}

/** Una versione del sito: il suo sw.js, con l'elenco dei file e le loro impronte (la pagina senza). */
function version(name: string, site: Record<string, string>) {
  const files = Object.keys(site);
  const sums = Object.fromEntries(files.filter((f) => f !== './').map((f) => [f, sha(site[f])]));
  return { cache: 'alea-' + name, site, src: swSource(name, files, sums) };
}

/** Installa sw.js: la rete risponde con i file di site. Restituisce quello che ha scaricato. */
async function install(v: ReturnType<typeof version>, caches: ReturnType<typeof fakeCaches>['api'], missing: string[] = []) {
  const fetched: string[] = [];
  const listeners: Record<string, (e: unknown) => void> = {};
  const self = {
    location: new URL('sw.js', BASE),
    crypto: globalThis.crypto,
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] = fn),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const fetch = async (req: Request) => {
    const f = req.url === BASE ? './' : req.url.slice(BASE.length);
    fetched.push(f);
    return missing.includes(f) || !(f in v.site) ? new Response('', { status: 404 }) : new Response(v.site[f]);
  };
  new Function('self', 'caches', 'fetch', v.src)(self, caches, fetch);
  let done: Promise<unknown> = Promise.resolve();
  listeners.install({ waitUntil: (p: Promise<unknown>) => (done = p) });
  await done;
  return fetched.sort();
}

const V1 = {
  './': '<html>1</html>',
  'assets/react-AAA.js': 'react',
  'assets/bot-BBB.js': 'motore',
  'assets/index-CCC.js': 'pagina 1',
  'assets/bot-worker.js': 'worker 1',
  'favicon.svg': '<svg/>',
};

describe('service worker: aggiornamento a una nuova pubblicazione', () => {
  it('la prima volta scarica tutto', async () => {
    const { store, api } = fakeCaches();
    const v1 = version('v1', V1);
    expect(await install(v1, api)).toEqual(Object.keys(V1).sort());
    expect(await store.get('alea-v1')!.text('assets/bot-BBB.js')).toBe('motore');
  });

  it('dopo scarica solo i file cambiati, la pagina e i file nuovi', async () => {
    const { store, api } = fakeCaches();
    await install(version('v1', V1), api);
    const v2 = version('v2', {
      './': '<html>2</html>',
      'assets/react-AAA.js': 'react',
      'assets/bot-BBB.js': 'motore',
      'assets/index-DDD.js': 'pagina 2',
      'assets/bot-worker.js': 'worker 2', // stesso nome, contenuto diverso
      'favicon.svg': '<svg/>',
    });
    expect(await install(v2, api)).toEqual(['./', 'assets/bot-worker.js', 'assets/index-DDD.js']);
    const c2 = store.get('alea-v2')!;
    expect([...c2.entries.keys()].sort()).toEqual(Object.keys(v2.site).map((f) => BASE + (f === './' ? '' : f)).sort());
    expect(await c2.text('assets/react-AAA.js')).toBe('react');
    expect(await c2.text('assets/bot-worker.js')).toBe('worker 2');
  });

  it('un file salvato che non corrisponde più alla sua impronta si riscarica', async () => {
    const { store, api } = fakeCaches();
    await install(version('v1', V1), api);
    // La copia salvata del motore si è rovinata.
    await store.get('alea-v1')!.put(BASE + 'assets/bot-BBB.js', new Response('motore rovinato'));
    const v2 = version('v2', { ...V1, './': '<html>2</html>' });
    expect(await install(v2, api)).toEqual(['./', 'assets/bot-BBB.js']);
    expect(await store.get('alea-v2')!.text('assets/bot-BBB.js')).toBe('motore');
  });

  it('se un file non arriva, la nuova copia non resta a metà', async () => {
    const { store, api } = fakeCaches();
    await install(version('v1', V1), api);
    const v2 = version('v2', { ...V1, 'assets/index-DDD.js': 'pagina 2' });
    await expect(install(v2, api, ['assets/index-DDD.js'])).rejects.toThrow();
    expect([...store.keys()]).toEqual(['alea-v1']);
  });
});

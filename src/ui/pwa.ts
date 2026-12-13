// App installabile e gioco senza rete: registra il service worker (solo nel
// sito pubblicato) e tiene a portata la richiesta di installazione del browser.
import { useSyncExternalStore } from 'react';

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

let deferred: InstallPrompt | null = null;
let installed = false;
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

/** iPhone e iPad (anche quelli che si presentano come Mac): lì si installa
 *  solo a mano, da Condividi → Aggiungi alla schermata Home. */
export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

export function setupPwa() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPrompt;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    notify();
  });
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        /* senza service worker si gioca lo stesso, solo non offline */
      });
    });
  }
}

export async function promptInstall() {
  const ev = deferred;
  if (!ev) return;
  deferred = null;
  notify();
  await ev.prompt();
  await ev.userChoice.catch(() => null);
}

type InstallState = 'prompt' | 'ios' | 'none';
const snapshot = (): InstallState => {
  if (installed || isStandalone()) return 'none';
  if (deferred) return 'prompt';
  return isIOS() ? 'ios' : 'none';
};

/** 'prompt': il browser permette di installare con un tocco;
 *  'ios': spiegare come aggiungerla a mano; 'none': niente da mostrare. */
export function useInstallState(): InstallState {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    snapshot,
    () => 'none',
  );
}

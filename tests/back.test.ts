// Il tasto Indietro: chiude quello che è aperto, dall'ultimo, e la cronologia del browser resta in ordine.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackStack } from '../src/ui/back';

/** Una cronologia finta: go() risponde dopo un po', come nel browser. */
class FakeHistory {
  entries: unknown[] = [null];
  at = 0;
  left = false;
  moved: (state: unknown) => void = () => undefined;
  get state() {
    return this.entries[this.at];
  }
  pushState(state: unknown) {
    this.entries = [...this.entries.slice(0, this.at + 1), state];
    this.at++;
  }
  go(n = 0) {
    setTimeout(() => {
      if (this.at + n < 0) {
        this.left = true;
        return;
      }
      if (this.at + n >= this.entries.length) return;
      this.at += n;
      this.moved(this.state);
    }, 5);
  }
}

function setup(entries: unknown[] = [null]) {
  const h = new FakeHistory();
  h.entries = entries;
  h.at = entries.length - 1;
  const s = new BackStack(h as unknown as History);
  h.moved = (st) => s.moved(st);
  return { h, s };
}
/** Una schermata o una finestra che si chiude davvero, e lo annota. */
function open(s: BackStack, name: string, level: number, log: string[]) {
  let close: () => void = () => undefined;
  const off = s.add(() => {
    log.push(name);
    close();
  }, level);
  close = off;
  return off;
}
const settle = () => vi.advanceTimersByTimeAsync(300);

describe('tasto Indietro', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('chiude prima la finestra, poi la schermata, poi esce', async () => {
    const { h, s } = setup();
    const log: string[] = [];
    open(s, 'partita', 0, log);
    await settle();
    open(s, 'dettagli', 2, log);
    await settle();
    expect(h.at).toBe(2);
    h.go(-1);
    await settle();
    expect(log).toEqual(['dettagli']);
    h.go(-1);
    await settle();
    expect(log).toEqual(['dettagli', 'partita']);
    expect([h.at, h.left]).toEqual([0, false]);
    h.go(-1);
    await settle();
    expect(h.left).toBe(true);
  });

  it('chiudere con un bottone toglie la voce in più, senza chiudere altro', async () => {
    const { h, s } = setup();
    const log: string[] = [];
    open(s, 'mazzi', 0, log);
    await settle();
    const off = open(s, 'finestra', 2, log);
    await settle();
    off();
    await settle();
    expect([h.at, log]).toEqual([1, []]);
    h.go(-1);
    await settle();
    expect(log).toEqual(['mazzi']);
  });

  it('una finestra che prende il posto di un’altra non aggiunge voci', async () => {
    const { h, s } = setup();
    const log: string[] = [];
    const off = open(s, 'menu', 2, log);
    await settle();
    off();
    open(s, 'guida', 2, log);
    await settle();
    expect([h.at, h.entries.length]).toEqual([1, 2]);
    h.go(-1);
    await settle();
    expect(log).toEqual(['guida']);
  });

  it('una finestra resta sopra una schermata aperta dopo di lei', async () => {
    const { h, s } = setup();
    const log: string[] = [];
    open(s, 'finestra', 2, log);
    open(s, 'schermata', 0, log);
    await settle();
    h.go(-1);
    await settle();
    expect(log).toEqual(['finestra']);
  });

  it('se si sceglie di non uscire, il tasto Indietro continua a funzionare', async () => {
    const { h, s } = setup();
    const log: string[] = [];
    open(s, 'mazzi', 0, log);
    let sure = false;
    let close: () => void = () => undefined;
    close = s.add(() => {
      log.push('chiede');
      if (sure) close();
    }, 1);
    await settle();
    h.go(-1);
    await settle();
    expect([log, h.at]).toEqual([['chiede'], 2]);
    sure = true;
    h.go(-1);
    await settle();
    expect([log, h.at]).toEqual([['chiede', 'chiede'], 1]);
    h.go(-1);
    await settle();
    expect(log).toEqual(['chiede', 'chiede', 'mazzi']);
  });

  it('una schermata che ne chiude due insieme (EDITOR) lascia la cronologia in ordine', async () => {
    const { h, s } = setup();
    const offs: (() => void)[] = [];
    offs.push(s.add(() => offs.forEach((f) => f()), 0));
    offs.push(s.add(() => offs.forEach((f) => f()), 1));
    await settle();
    expect(h.at).toBe(2);
    h.go(-1);
    await settle();
    expect(h.at).toBe(0);
  });

  it('dopo una ricarica della pagina le voci rimaste si tolgono', async () => {
    const { h } = setup([null, { alea: 1 }, { alea: 2 }]);
    await settle();
    expect(h.at).toBe(0);
  });

  it('il tasto Avanti non riapre niente e la cronologia torna com’era', async () => {
    const { h, s } = setup();
    const log: string[] = [];
    open(s, 'carte', 0, log);
    await settle();
    h.go(-1);
    await settle();
    h.go(1);
    await settle();
    expect([h.at, log]).toEqual([0, ['carte']]);
  });

  it('se il browser non risponde, dopo un attimo riprende a funzionare', async () => {
    const { h, s } = setup();
    const log: string[] = [];
    const off = open(s, 'a', 0, log);
    await settle();
    const go = h.go.bind(h);
    h.go = () => undefined;
    off();
    await vi.advanceTimersByTimeAsync(1500);
    h.go = go;
    open(s, 'b', 0, log);
    await settle();
    h.go(-1);
    await settle();
    expect(log).toEqual(['b']);
  });
});

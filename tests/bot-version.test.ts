// La pagina e il bot nel worker di build diverse (il sito pubblicato mentre l'app era aperta): il bot pensa
// sulla pagina, con le stesse giocate, e la pagina non usa più quel worker.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyOverrides, CARDS, OFFICIAL_OVERRIDES, STARTER_DECK } from '../src/data/catalog';
import { THREATS } from '../src/data/threats';
import { chooseBotPlays } from '../src/engine/bot';
import { botRunner, type BotRequest } from '../src/engine/botJob';
import { newMatch, replay } from '../src/engine/match';

/** Un Web Worker finto che risponde come botWorker.ts, ma con la build che gli si dà. */
function fakeWorker(build: string) {
  const log = { made: 0, plans: 0, terminated: 0 };
  class FakeWorker {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onerror: unknown = null;
    onmessageerror: unknown = null;
    private run = botRunner(build);
    constructor() {
      log.made++;
    }
    postMessage(req: BotRequest) {
      if (req.type === 'plan') log.plans++;
      const reply = this.run(structuredClone(req));
      if (reply) setTimeout(() => this.onmessage?.({ data: reply }), 0);
    }
    terminate() {
      log.terminated++;
      this.onmessage = null;
    }
  }
  vi.stubGlobal('Worker', FakeWorker);
  return log;
}

/** botClient.ts ricaricato da capo: il worker si crea alla prima richiesta e poi resta quello. */
async function freshClient() {
  vi.resetModules();
  return import('../src/ui/botClient');
}

function firstTurn() {
  const { cards } = applyOverrides(CARDS, OFFICIAL_OVERRIDES);
  const rec = newMatch(cards, THREATS, STARTER_DECK, 'hard', 7);
  return { rec, g: replay(rec) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('pagina e bot nel worker della stessa build', () => {
  it('stessa build: il bot pensa nel worker', async () => {
    const log = fakeWorker(__ALEA_BUILD__);
    const { askBot } = await freshClient();
    const { rec, g } = firstTurn();
    await expect(askBot(rec, g, 1, 'normal')).resolves.toEqual(chooseBotPlays(g, 1, 'normal'));
    expect(log).toEqual({ made: 1, plans: 1, terminated: 0 });
  });

  it('build diversa: il bot pensa sulla pagina, con le stesse giocate, e il worker si chiude', async () => {
    const log = fakeWorker('un-altra-build');
    const { askBot } = await freshClient();
    const { rec, g } = firstTurn();
    await expect(askBot(rec, g, 1, 'normal')).resolves.toEqual(chooseBotPlays(g, 1, 'normal'));
    await expect(askBot(rec, g, 1, 'hard')).resolves.toEqual(chooseBotPlays(g, 1, 'hard'));
    expect(log.made).toBe(1);
    expect(log.terminated).toBe(1);
    // Dopo la risposta 'stale' la pagina non manda più richieste al worker.
    expect(log.plans).toBe(1);
  });
});

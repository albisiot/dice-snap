// Il bot che pensa mentre scegli: la stessa giocata di sempre, chiesta una volta sola, e mai sulla pagina.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARDS, STARTER_DECK } from '../src/data/catalog';
import { THREATS } from '../src/data/threats';
import { chooseBotPlays, type BotPlan } from '../src/engine/bot';
import { botRunner, type BotRequest } from '../src/engine/botJob';
import { newMatch, replay } from '../src/engine/match';

/** Un worker finto, con il bot vero: conta le richieste e risponde quando glielo si dice. */
class FakeWorker {
  static last: FakeWorker;
  static broken = false;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { preventDefault: () => void }) => void) | null = null;
  run: ReturnType<typeof botRunner> | null = null;
  asked: Extract<BotRequest, { type: 'plan' }>[] = [];
  constructor() {
    FakeWorker.last = this;
  }
  postMessage(req: BotRequest) {
    if (req.type === 'db') {
      this.run = botRunner(req.build);
      this.run(req);
    } else if (req.type === 'plan') this.asked.push(structuredClone(req));
  }
  answer() {
    for (const req of this.asked.splice(0)) this.onmessage?.({ data: this.run!(req) });
  }
  terminate() {}
}

let client: typeof import('../src/ui/botClient');
const start = (seed: number) => {
  const rec = newMatch(CARDS, THREATS, STARTER_DECK, 'normal', seed);
  return { rec, g: replay(rec) };
};

describe('il bot pensa mentre scegli', () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.stubGlobal('Worker', FakeWorker);
    client = await import('../src/ui/botClient');
  });
  afterEach(() => void vi.unstubAllGlobals());

  it('a «Fine turno» la giocata è già pronta: la stessa, senza chiederla di nuovo', async () => {
    const { rec, g } = start(3);
    client.thinkAhead(rec, g, 1, 'normal');
    client.thinkAhead(rec, g, 1, 'normal');
    expect(FakeWorker.last.asked).toHaveLength(1);
    FakeWorker.last.answer();
    await expect(client.askBot(rec, g, 1, 'normal')).resolves.toEqual(chooseBotPlays(g, 1, 'normal'));
    expect(FakeWorker.last.asked).toHaveLength(0);
  });

  it('se deve vedere la tua giocata, ripensa sapendola', async () => {
    const { rec, g } = start(4);
    client.thinkAhead(rec, g, 1, 'normal');
    const known: BotPlan = chooseBotPlays(g, 0, 'normal');
    const plan = client.askBot(rec, g, 1, 'normal', known);
    expect(FakeWorker.last.asked.map((r) => !!r.known)).toEqual([false, true]);
    FakeWorker.last.answer();
    await expect(plan).resolves.toEqual(chooseBotPlays(g, 1, 'normal', known));
  });

  it('se il worker si ferma, la giocata si pensa sulla pagina solo quando serve', async () => {
    const { rec, g } = start(5);
    client.thinkAhead(rec, g, 1, 'normal');
    FakeWorker.last.onerror?.({ preventDefault: () => undefined });
    await expect(client.askBot(rec, g, 1, 'normal')).resolves.toEqual(chooseBotPlays(g, 1, 'normal'));
  });

  it('un altro stato della partita è un altro pensiero', () => {
    const { rec, g } = start(6);
    client.thinkAhead(rec, g, 1, 'normal');
    client.thinkAhead(rec, replay(rec), 1, 'normal');
    expect(FakeWorker.last.asked).toHaveLength(2);
  });
});

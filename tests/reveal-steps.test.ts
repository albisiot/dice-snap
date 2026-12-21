import { describe, expect, it } from 'vitest';
import { freshRuntime } from '../src/engine/core';
import { resolveTurn } from '../src/engine/game';
import type { Frame, G } from '../src/engine/types';
import { buildView } from '../src/engine/view';
import { revealFx } from '../src/ui/revealFx';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

/** Lo svelamento: un passo per ogni effetto, con chi lo fa, che cosa dice e se ha fatto qualcosa. */
const GIVE = mk('XG', 1, 2, [{ template: 'give', params: { target: 'own_random_here', amount: 2 } }]);
const KILL = mk('XK', 1, 2, [{ template: 'eliminate', params: { target: 'foe_strongest_here', maxPres: 5 } }]);
const END = mk('XE', 1, 2, [{ template: 'give', params: { target: 'own_weakest_here', amount: 1 }, on: 'endTurn' }]);
// Si dà +2 e, quando guadagna, dà +1 alle altre sue carte qui: la reazione scatta dentro il suo «All'arrivo».
const SELF = mk('XS', 1, 2, [
  { template: 'give', params: { target: 'self', amount: 2 } },
  { template: 'give', params: { target: 'own_all_here', amount: 1 }, on: 'self_gained', limit: 'turn' },
]);
const DISC = mk('XD', 1, 2, [{ template: 'discard_own', params: { n: 1, which: 'random' } }]);
const POIS = mk('XP', 1, 2, [{ template: 'poison', params: { which: 'random', amount: 1 } }]);
const DICE = mk('XN', 1, 2, [{ template: 'charge_next', params: { n: 1 } }]);
const SEE = mk('XV', 1, 2, [{ template: 'reveal', params: { what: 'foe_hand_one' } }]);
const db = dbWith([GIVE, KILL, END, SELF, DISC, POIS, DICE, SEE]);

function record(g: G, fn: () => void): Frame[] {
  g.rt.frames = [];
  fn();
  const f = g.rt.frames;
  g.rt.frames = null;
  return f;
}

const viewOf = (g: G, f: Frame, viewer: 0 | 1 = 0) => buildView({ s: f.state, db: g.db, decide: g.decide, rt: freshRuntime(true) }, viewer);
const fxFrames = (frames: Frame[], code: string) => frames.filter((f) => f.fx?.code === code);
/** Le animazioni del passo dell'effetto di `code`, viste da `viewer`. */
function stepFx(g: G, frames: Frame[], code: string, viewer: 0 | 1 = 0) {
  const i = frames.findIndex((f) => f.fx?.code === code);
  expect(i).toBeGreaterThan(0);
  return revealFx(viewOf(g, frames[i - 1], viewer), viewOf(g, frames[i], viewer), frames[i], frames[i - 1].state);
}
const badgesOf = (fx: ReturnType<typeof revealFx>, uid: number) => fx.units.get(uid)?.badges.map((b) => b.t) ?? [];

describe('svelamento passo per passo', () => {
  it("prima la carta arriva, poi il suo «All'arrivo» fa il suo passo e si vede chi ne ha guadagnato", () => {
    const g = game(db);
    const friend = place(g, 0, 0, 'N01');
    const p = playFromHand(g, 0, 'XG', 0);
    const frames = record(g, () => resolveTurn(g, [[p], []]));
    const arrived = frames.findIndex((f) => f.text === 'A: XG nel rione 1');
    const step = frames.findIndex((f) => f.fx?.code === 'XG');
    expect(arrived).toBeGreaterThanOrEqual(0);
    expect(step).toBeGreaterThan(arrived);
    expect(frames[arrived].state.units.some((u) => u.code === 'XG')).toBe(true);
    const fx = frames[step].fx!;
    expect(fx.did).toBe(true);
    expect(fx.label).toBe("All'arrivo");
    expect(fx.moment).toBe('arrive');
    expect(fx.body).toContain('+2');
    const anim = revealFx(viewOf(g, frames[step - 1]), viewOf(g, frames[step]), frames[step]);
    expect(anim.units.get(friend.uid)?.main).toBe('up');
    expect(anim.units.get(friend.uid)?.badges.map((b) => b.t)).toContain('+2');
    expect(anim.units.get(fx.uid)?.src).toBe(true);
  });

  it("un «All'arrivo» che non trova niente da fare si vede lo stesso, segnato «non ha fatto niente»", () => {
    const g = game(db);
    const p = playFromHand(g, 0, 'XG', 1);
    const frames = record(g, () => resolveTurn(g, [[p], []]));
    const steps = fxFrames(frames, 'XG');
    expect(steps).toHaveLength(1);
    expect(steps[0].fx!.did).toBe(false);
    const i = frames.indexOf(steps[0]);
    const anim = revealFx(viewOf(g, frames[i - 1]), viewOf(g, frames[i]), frames[i]);
    expect(anim.units.get(steps[0].fx!.uid)?.badges.map((b) => b.k)).toContain('nothing');
  });

  it('una carta eliminata resta un attimo come «fantasma» con il segno ✖', () => {
    const g = game(db);
    const foe = place(g, 1, 0, 'N13');
    const p = playFromHand(g, 0, 'XK', 0);
    const frames = record(g, () => resolveTurn(g, [[p], []]));
    const step = frames.findIndex((f) => f.fx?.code === 'XK');
    expect(frames[step].fx!.did).toBe(true);
    expect(frames[step].evs?.some((e) => e.type === 'eliminated' && e.uid === foe.uid)).toBe(true);
    const anim = revealFx(viewOf(g, frames[step - 1]), viewOf(g, frames[step]), frames[step]);
    const ghost = anim.ghosts.find((x) => x.u.uid === foe.uid);
    expect(ghost?.fx.main).toBe('elim');
    expect(anim.totals.get('0:1')).toBeLessThan(0);
  });

  it("gli effetti «A fine turno» che non fanno niente non allungano lo svelamento; quelli che fanno qualcosa sì", () => {
    const g = game(db);
    place(g, 0, 0, 'XE');
    let frames = record(g, () => resolveTurn(g, [[], []]));
    expect(fxFrames(frames, 'XE')).toHaveLength(0);
    const g2 = game(db);
    place(g2, 0, 0, 'XE');
    place(g2, 0, 0, 'N01');
    frames = record(g2, () => resolveTurn(g2, [[], []]));
    const steps = fxFrames(frames, 'XE');
    expect(steps).toHaveLength(1);
    expect(steps[0].fx!.label).toBe('A fine turno');
    expect(steps[0].fx!.did).toBe(true);
  });

  it("un effetto con una reazione scattata dentro di lui non si ripete se dopo non fa altro", () => {
    const g = game(db);
    place(g, 0, 0, 'N01');
    const p = playFromHand(g, 0, 'XS', 0);
    const frames = record(g, () => resolveTurn(g, [[p], []]));
    const steps = fxFrames(frames, 'XS');
    expect(steps.map((f) => f.fx!.label)).toEqual(["All'arrivo", 'Quando guadagna Influenza (una volta per turno)']);
  });

  it('una carta scartata dalla tua mano resta un attimo al suo posto con 🗑', () => {
    const g = game(db);
    const kept = hand(g, 0, 'N02');
    const p = playFromHand(g, 0, 'XD', 0);
    g.s.sides[0].hand = g.s.sides[0].hand.filter((h) => h.hid === kept.hid || h.hid === p.hid);
    const frames = record(g, () => resolveTurn(g, [[p], []]));
    const fx = stepFx(g, frames, 'XD');
    expect(fx.handGhosts).toHaveLength(1);
    expect(fx.handGhosts[0].h.hid).toBe(kept.hid);
    expect(fx.handGhosts[0].fx.badges[0].t).toBe('🗑 Scartata');
  });

  it("il veleno si vede sulla carta in mano di chi lo subisce; chi lo dà vede solo «Mano avv.»", () => {
    const g = game(db);
    g.s.sides[1].hand = [];
    const target = hand(g, 1, 'N13');
    const p = playFromHand(g, 0, 'XP', 0);
    const frames = record(g, () => resolveTurn(g, [[p], []]));
    const mine = stepFx(g, frames, 'XP', 0);
    const src = frames.find((f) => f.fx?.code === 'XP')!.fx!.uid;
    expect(badgesOf(mine, src)).toContain('✋ Mano avv.');
    expect(mine.foeHandTouched).toBe(true);
    const theirs = stepFx(g, frames, 'XP', 1);
    expect(theirs.hand.get(target.hid)?.main).toBe('hmark');
    expect(theirs.hand.get(target.hid)?.badges.map((b) => b.t)).toContain('☠ Veleno');
  });

  it("i Dadi del prossimo turno compaiono accanto ai Dadi, e la carta ha «Scatta dopo»", () => {
    const g = game(db);
    const p = playFromHand(g, 0, 'XN', 0);
    const frames = record(g, () => resolveTurn(g, [[p], []]));
    const fx = stepFx(g, frames, 'XN');
    expect(fx.diceNext).toBe(1);
    expect(badgesOf(fx, frames.find((f) => f.fx?.code === 'XN')!.fx!.uid)).toContain('⏳ Scatta dopo');
  });

  it('vedere una carta della mano avversaria fa lampeggiare «Visti»', () => {
    const g = game(db);
    const p = playFromHand(g, 0, 'XV', 0);
    const frames = record(g, () => resolveTurn(g, [[p], []]));
    const fx = stepFx(g, frames, 'XV');
    expect(fx.seen).toBe(1);
    expect(badgesOf(fx, frames.find((f) => f.fx?.code === 'XV')!.fx!.uid)).toContain('👁 Visti +1');
  });

  it('registrare lo svelamento non cambia la partita', () => {
    const run = (rec: boolean) => {
      const g = game(db, { seed: 7 });
      place(g, 0, 0, 'N01');
      place(g, 1, 0, 'N13');
      place(g, 0, 2, 'XE');
      const plays = [playFromHand(g, 0, 'XG', 0), playFromHand(g, 0, 'XK', 0)];
      const go = () => resolveTurn(g, [plays, []]);
      if (rec) record(g, go);
      else go();
      return JSON.stringify(g.s);
    };
    expect(run(true)).toBe(run(false));
  });
});

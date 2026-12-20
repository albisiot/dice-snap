import { describe, expect, it } from 'vitest';
import { freshRuntime } from '../src/engine/core';
import { resolveTurn } from '../src/engine/game';
import type { Frame, G } from '../src/engine/types';
import { buildView } from '../src/engine/view';
import { revealFx } from '../src/ui/revealFx';
import { dbWith, game, mk, place, playFromHand } from './helpers';

/** Lo svelamento: un passo per ogni effetto, con chi lo fa, che cosa dice e se ha fatto qualcosa. */
const GIVE = mk('XG', 1, 2, [{ template: 'give', params: { target: 'own_random_here', amount: 2 } }]);
const KILL = mk('XK', 1, 2, [{ template: 'eliminate', params: { target: 'foe_strongest_here', maxPres: 5 } }]);
const END = mk('XE', 1, 2, [{ template: 'give', params: { target: 'own_weakest_here', amount: 1 }, on: 'endTurn' }]);
const db = dbWith([GIVE, KILL, END]);

function record(g: G, fn: () => void): Frame[] {
  g.rt.frames = [];
  fn();
  const f = g.rt.frames;
  g.rt.frames = null;
  return f;
}

const viewOf = (g: G, f: Frame) => buildView({ s: f.state, db: g.db, decide: g.decide, rt: freshRuntime(true) }, 0);
const fxFrames = (frames: Frame[], code: string) => frames.filter((f) => f.fx?.code === code);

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

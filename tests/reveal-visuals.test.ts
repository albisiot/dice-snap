import { describe, expect, it } from 'vitest';
import { freshRuntime } from '../src/engine/core';
import { playTurn, resolveTurn } from '../src/engine/game';
import type { Frame, G, State } from '../src/engine/types';
import { buildView } from '../src/engine/view';
import { frameMs, revealFx, shownFrames } from '../src/ui/revealFx';
import { dbWith, game, mk, place, playFromHand } from './helpers';

/** Che cosa accendere a ogni passo: scintille, onde sui rioni, targhe e carte che si girano, passi vuoti da saltare. */
const KILL = mk('XK', 1, 2, [{ template: 'eliminate', params: { target: 'foe_strongest_here', maxPres: 5 } }]);
const SELF = mk('XS', 1, 2, [{ template: 'give', params: { target: 'self', amount: 2 } }]);
const GIVE = mk('XG', 1, 2, [{ template: 'give', params: { target: 'own_random_here', amount: 2 } }]);
const END = mk('XE', 1, 2, [{ template: 'give', params: { target: 'own_weakest_here', amount: 1 }, on: 'endTurn' }]);
const MUTE = mk('XM', 1, 2, [{ template: 'silence', params: { target: 'foe_strongest_here' } }]);
const db = dbWith([KILL, SELF, GIVE, END, MUTE]);

function record(g: G, fn: () => void): Frame[] {
  g.rt.frames = [];
  fn();
  const f = g.rt.frames;
  g.rt.frames = null;
  return f;
}
const viewer = (g: G, v: 0 | 1 = 0) => (s: State) => buildView({ s, db: g.db, decide: g.decide, rt: freshRuntime(true) }, v);
const step = (g: G, frames: Frame[], i: number, v: 0 | 1 = 0) => revealFx(viewer(g, v)(frames[i - 1].state), viewer(g, v)(frames[i].state), frames[i], frames[i - 1].state);
const at = (frames: Frame[], code: string) => frames.findIndex((f) => f.fx?.code === code);

describe('scintille', () => {
  it('colpiscono la carta che riceve l’effetto, non quella che lo fa', () => {
    const g = game(db);
    const friend = place(g, 0, 0, 'N01');
    const other = place(g, 0, 1, 'N02');
    const p = playFromHand(g, 0, 'XG', 0);
    const frames = record(g, () => resolveTurn(g, [[p], []]));
    const i = at(frames, 'XG');
    const fx = step(g, frames, i);
    expect(fx.units.get(friend.uid)?.hit).toBe(true);
    expect(fx.units.get(frames[i].fx!.uid)?.hit).toBeUndefined();
    expect(fx.units.get(other.uid)).toBeUndefined();
  });

  it('arrivano anche a una carta eliminata, che resta un attimo al suo posto', () => {
    const g = game(db);
    const foe = place(g, 1, 0, 'N13');
    const p = playFromHand(g, 0, 'XK', 0);
    const frames = record(g, () => resolveTurn(g, [[p], []]));
    const ghost = step(g, frames, at(frames, 'XK')).ghosts.find((x) => x.u.uid === foe.uid);
    expect(ghost?.fx.main).toBe('elim');
    expect(ghost?.fx.hit).toBe(true);
  });

  it('chi fa l’effetto su sé stesso, o chi viene solo giocato, non ne riceve', () => {
    const g = game(db);
    const p = playFromHand(g, 0, 'XS', 0);
    const frames = record(g, () => resolveTurn(g, [[p], []]));
    for (let i = 1; i < frames.length; i++) for (const f of step(g, frames, i).units.values()) expect(f.hit).toBeUndefined();
  });
});

describe('rioni e targhe', () => {
  it('l’onda parte quando un rione passa in testa a qualcuno, una volta sola', () => {
    const g = game(db);
    const plays = [playFromHand(g, 0, 'N01', 0), playFromHand(g, 0, 'N02', 0)];
    const frames = record(g, () => resolveTurn(g, [plays, []]));
    const waves = frames.slice(1).flatMap((_, i) => [...step(g, frames, i + 1).leads]);
    expect(waves).toEqual([[0, 0]]);
  });

  it('la targa si gira nel rione dove si scopre l’Imprevisto', () => {
    const g = game(db);
    const frames = record(g, () => playTurn(g, [[], []]));
    const turned = frames.slice(1).flatMap((_, i) => [...step(g, frames, i + 1).turned]);
    expect(turned).toEqual([1]);
  });
});

describe('carte che si girano', () => {
  it('una carta coperta che si scopre si gira: non è stata trasformata', () => {
    const g = game(db);
    const u = place(g, 1, 0, 'N13');
    u.data.covered = 1;
    const before = structuredClone(g.s);
    delete u.data.covered;
    const frame: Frame = { text: '', state: structuredClone(g.s), evs: [] };
    const f = revealFx(viewer(g)(before), viewer(g)(frame.state), frame, before).units.get(u.uid);
    expect(f?.main).toBe('played');
    expect(f?.badges.map((b) => b.t)).toEqual(['👁 Scoperta']);
  });
});

describe('passi vuoti', () => {
  it('il «Fine del turno» in cui non cambia niente si salta, senza toccare gli altri passi', () => {
    const g = game(db);
    const p = playFromHand(g, 0, 'N01', 0);
    const frames = record(g, () => playTurn(g, [[p], []]));
    expect(frames.filter((f) => f.text === 'Fine del turno')).toHaveLength(1);
    const shown = shownFrames(frames, viewer(g));
    expect(shown).toEqual(frames.filter((f) => f.text !== 'Fine del turno'));
    // Chi guarda vede comunque lo stesso tabellone finale.
    expect(shown.at(-1)).toBe(frames.at(-1));
  });

  it('se in quel passo cambia qualcosa, si vede', () => {
    const g = game(db);
    place(g, 1, 0, 'N13');
    const prev = structuredClone(g.s);
    g.s.units[0].bonus += 3;
    const frames: Frame[] = [
      { text: 'inizio', state: prev, evs: [] },
      { text: 'Fine del turno', state: structuredClone(g.s), evs: [] },
    ];
    expect(shownFrames(frames, viewer(g))).toHaveLength(2);
  });

  it('gli effetti a fine turno restano un passo a sé', () => {
    const g = game(db);
    place(g, 0, 0, 'XE');
    place(g, 0, 0, 'N01');
    const frames = record(g, () => resolveTurn(g, [[], []]));
    const shown = shownFrames(frames, viewer(g));
    expect(shown.some((f) => f.fx?.code === 'XE')).toBe(true);
    expect(frameMs(shown[1], null)).toBeGreaterThan(0);
  });
});

describe('senza effetto', () => {
  it('la carta resta segnata come silenziata anche nei passi dopo', () => {
    const g = game(db);
    const foe = place(g, 1, 0, 'XG');
    const p = playFromHand(g, 0, 'XM', 0);
    const frames = record(g, () => playTurn(g, [[p], []]));
    const i = at(frames, 'XM');
    expect(step(g, frames, i).units.get(foe.uid)?.main).toBe('mute');
    const last = viewer(g)(frames.at(-1)!.state).zones[0].units[1].find((u) => u.uid === foe.uid);
    expect(last?.silenced).toBe(true);
  });
});

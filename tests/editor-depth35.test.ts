// Influenza a condizione: «Dà / Toglie Influenza» con «Per quanto: a condizione».
import { describe, expect, it } from 'vitest';
import { changePresence, cloneG, computeBoard, eliminate, silence } from '../src/engine/core';
import { specError, specText, validateEffects } from '../src/engine/effects/compile';
import { whileText } from '../src/engine/effects/helpers';
import { TEMPLATES } from '../src/engine/effects/templates';
import { playTurn } from '../src/engine/game';
import type { EffectSpec } from '../src/engine/types';
import { buildView, renderLog } from '../src/engine/view';
import { splitFields } from '../src/ui/editorGroups';
import { fromSpec, whyNot } from '../src/ui/editorSpecs';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, more: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...more });
const keep = (template: 'give' | 'take', params: Record<string, number | string>, more: Partial<EffectSpec> = {}) => e(template, { keep: 'while', ...params }, more);
const body = (s: EffectSpec) => specText(s).body;
type Game = ReturnType<typeof game>;
const pres = (g: Game, uid: number) => computeBoard(g).pres.get(uid);
/** FX giocata nel rione 1 con l'effetto indicato: chi la gioca ha già N01 lì. */
function setup(fx: EffectSpec[], more = [mk('BIG', 1, 9)], before?: (g: Game) => void) {
  expect(validateEffects(fx)).toBeNull();
  const g = game(dbWith([mk('FX', 1, 1, fx), ...more]));
  const ally = place(g, 0, 0, 'N01');
  before?.(g);
  playTurn(g, [[playFromHand(g, 0, 'FX', 0)], []]);
  return { g, ally, src: g.s.units.find((u) => u.code === 'FX')! };
}
const WIN = { target: 'own_random_here', amount: 3, cond: 'winning_here' };

describe('Influenza a condizione', () => {
  it('si accende e si spegne da sola', () => {
    const { g, ally } = setup([keep('give', WIN)]);
    expect(pres(g, ally.uid)).toBe(4);
    expect(ally.bonus).toBe(0);
    const foe = place(g, 1, 0, 'BIG');
    expect(pres(g, ally.uid)).toBe(1);
    eliminate(g, foe, 0);
    expect(pres(g, ally.uid)).toBe(4);
  });

  it('per dire chi sta vincendo non conta sé stessa', () => {
    const { g, ally } = setup([keep('give', WIN)]);
    place(g, 1, 0, 'N13').base = 4; // 2 contro 4: con il +3 sarebbero 5
    expect(pres(g, ally.uid)).toBe(1);
  });

  it('si può dare anche quando la condizione non è ancora vera', () => {
    let foe = 0;
    const { g, ally } = setup([keep('give', WIN)], undefined, (x) => void (foe = place(x, 1, 0, 'BIG').uid));
    expect(pres(g, ally.uid)).toBe(1);
    eliminate(g, g.s.units.find((u) => u.uid === foe)!, 0);
    expect(pres(g, ally.uid)).toBe(4);
  });

  it('senza condizione vale finché questa carta è in gioco e ha il suo effetto', () => {
    const { g, ally, src } = setup([keep('give', { target: 'own_random_here', amount: 2 })]);
    expect(pres(g, ally.uid)).toBe(3);
    const copy = cloneG(g);
    const same = copy.s.units.find((u) => u.uid === src.uid)!;
    silence(copy, same, 1);
    expect(same.silenced).toBe(true);
    expect(pres(copy, ally.uid)).toBe(1);
    expect(pres(g, ally.uid)).toBe(3);
    eliminate(g, src, 1);
    expect(pres(g, ally.uid)).toBe(1);
  });

  it('segue la carta che la riceve, ma il rione guardato resta quello di chi la dà', () => {
    const { g, ally } = setup([keep('give', WIN)]);
    ally.zone = 2;
    place(g, 1, 2, 'BIG');
    expect(pres(g, ally.uid)).toBe(4);
    place(g, 1, 0, 'BIG');
    expect(pres(g, ally.uid)).toBe(1);
  });

  it('toglie Influenza a una carta avversaria: lo Scudo resta, e finita la condizione l\'Influenza torna', () => {
    let foe = 0;
    const { g, src } = setup([keep('take', { target: 'foe_strongest_here', amount: 3 })], undefined, (x) => {
      const u = place(x, 1, 0, 'BIG');
      u.data.shield = 1;
      foe = u.uid;
    });
    expect(pres(g, foe)).toBe(6);
    expect(g.s.units.find((u) => u.uid === foe)!.data.shield).toBe(1);
    eliminate(g, src, 1);
    expect(pres(g, foe)).toBe(9);
  });

  it('una reazione che scatta più volte si somma, e non fa scattare «quando guadagna Influenza»', () => {
    const watch = mk('WATCH', 1, 1, [e('give', { target: 'self', amount: 5 }, { on: 'self_gained' })]);
    const src = mk('FX', 1, 1, [keep('give', { target: 'own_weakest_here', amount: 1, cond: 'winning_here' }, { on: 'own_play_here' })]);
    const g = game(dbWith([watch, src]));
    place(g, 0, 0, 'FX').base = 9;
    const w = place(g, 0, 0, 'WATCH');
    for (const c of ['N02', 'N03']) {
      const u = playFromHand(g, 0, c, 0);
      playTurn(g, [[u], []]);
      g.s.units.find((x) => x.code === c)!.base = 7;
    }
    expect(w.bonus).toBe(0);
    expect(g.s.units.flatMap((u) => u.held ?? []).reduce((a, h) => a + h.n, 0)).toBe(2);
    changePresence(g, w, 1, 0);
    expect(w.bonus).toBe(6);
  });

  it('due condizioni, al contrario e con un confronto', () => {
    const { g, ally } = setup([keep('give', { target: 'own_random_here', amount: 3, cond: 'count_cmp', qk: 'own_here', qc: 'gt', qw: 'foe_here', cond2: 'losing_here', cnot2: 'yes' })]);
    expect(pres(g, ally.uid)).toBe(4); // 1 altra carta mia contro 0
    place(g, 1, 0, 'N13');
    expect(pres(g, ally.uid)).toBe(1); // 1 contro 1
    place(g, 0, 0, 'N02');
    expect(pres(g, ally.uid)).toBe(4);
    place(g, 1, 0, 'BIG').base = 30;
    expect(pres(g, ally.uid)).toBe(1);
  });

  it('«Attiva» si può usare anche prima che la condizione sia vera; «per sempre» no', () => {
    const at = (p: Record<string, number | string>) => {
      const g = game(dbWith([mk('FX', 1, 1, [e('give', { ...WIN, ...p }, { on: 'activate', onCost: 0 })]), mk('BIG', 1, 9)]));
      place(g, 0, 0, 'N01');
      place(g, 0, 0, 'FX');
      place(g, 1, 0, 'BIG');
      playTurn(g, [[], []]); // si attiva dal turno dopo l'arrivo
      return buildView(g, 0).zones[0].units[0].find((u) => u.code === 'FX')!.canActivate;
    };
    expect(at({ keep: 'while' })).toBe(true);
    expect(at({})).toBe(false);
  });
});

describe('Testi e scelte', () => {
  it('il testo dice quando conta', () => {
    expect(body(keep('give', WIN))).toBe("Finché questa carta è in gioco e stai vincendo questo rione, +3 Influenza a un'altra tua carta a caso qui.");
    expect(body(keep('take', { target: 'foe_strongest_here', amount: 2 }))).toBe('Finché questa carta è in gioco, −2 Influenza alla carta avversaria più forte qui.');
    expect(whileText('front_line')).toBe('finché questa carta è in gioco ed è in prima linea');
    expect(whileText('self_affine')).toBe('finché questa carta è in gioco e ha affinità qui');
    expect(whileText('turn4&winning_here&hand_full')).toBe('dal turno 4 in poi, finché questa carta è in gioco, stai vincendo questo rione e hai la mano piena');
    expect(whileText('winning_here/hand_full')).toBe('finché questa carta è in gioco, quando stai vincendo questo rione oppure quando hai la mano piena');
    // Senza il campo nuovo le carte di prima hanno lo stesso testo.
    expect(body(e('give', WIN))).toBe("Se stai vincendo questo rione, +3 Influenza a un'altra tua carta a caso qui.");
  });

  it('non vale dove questa carta non resta in gioco, né con la carta colpita o il dado', () => {
    for (const on of ['discard', 'draw', 'self_eliminated', 'self_exiled']) expect(specError(keep('give', { target: 'own_random_any', amount: 1 }, { on })), on).toContain('mentre questa carta è in gioco');
    expect(specError(keep('give', { target: 'own_random_any', amount: 1 }), 'event')).toContain('Evento');
    expect(specError(keep('give', { target: 'self', amount: 1, cond: 'roll_in' }))).toContain('dado');
    expect(specError(keep('give', { target: 'self', amount: 1, cond: 'prev_foe' }))).toContain('colpita');
    // Nell'EDITOR la scelta si vede spenta, con il motivo.
    const list = [fromSpec(e('give', { target: 'own_random_any', amount: 1 }, { on: 'discard' }))];
    expect(whyNot(list, 0, { params: { ...list[0].params, keep: 'while' } })).toContain('in gioco');
  });

  it('il campo è fra i principali, subito dopo la quantità', () => {
    for (const id of ['give', 'take']) {
      const main = splitFields(TEMPLATES[id], { target: 'self', amount: 1, amtOf: 'n', keep: 'ever', cond: 'always' }).main.map((d) => d.key);
      expect(main).toContain('keep');
      expect(main.indexOf('keep')).toBeGreaterThan(main.indexOf('amount'));
      expect(main.indexOf('keep')).toBeLessThan(main.indexOf('cond'));
    }
  });

  it('la partita mostra chi la dà e se adesso conta', () => {
    const { g, ally } = setup([keep('give', WIN)]);
    const seen = (viewer: 0 | 1) => buildView(g, viewer).zones[0].units[0].find((u) => u.uid === ally.uid)!.held;
    expect(seen(0)).toEqual([{ what: '+3 Influenza', on: true, from: 'FX', mine: true, until: 'finché FX è in gioco e stai vincendo questo rione' }]);
    place(g, 1, 0, 'BIG');
    expect(seen(1)[0]).toMatchObject({ on: false, mine: false });
    expect(renderLog(g, 0).join('\n')).toContain('N01: +3 Influenza finché vale la condizione di FX.');
  });
});

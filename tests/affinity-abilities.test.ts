// Affinità e abilità negli effetti delle carte: abilità cambiate, filtri, condizioni, Imprevisti che chiedono altro, inneschi.
import { describe, expect, it } from 'vitest';
import { THREATS } from '../src/data/threats';
import { affinityOf, computeBoard, freshRuntime, statOf } from '../src/engine/core';
import { cardTexts, specText, validateEffects } from '../src/engine/effects/compile';
import { condConflict } from '../src/engine/effects/helpers';
import { playTurn, resolveTurn, startTurn } from '../src/engine/game';
import type { CardDef, EffectSpec, Frame, G, Side, Threat } from '../src/engine/types';
import { buildView } from '../src/engine/view';
import { revealFx } from '../src/ui/revealFx';
import { dbWith, game, mk, place, playFromHand } from './helpers';

type Params = Record<string, number | string>;
const e = (template: string, params: Params = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const self = (n: number, p: Params = {}): Params => ({ target: 'self', amount: n, ...p });

// Rione 1 (scoperto dal turno 1): chiede Forza e Combattimento. Le carte «vaniglia» hanno 5 in tutto.
const STRONG = mk('ST', 1, 2, [], { str: 8, cmb: 9 });
const HALF = mk('HA', 1, 2, [], { str: 8 });

function play(effects: EffectSpec[], setup?: (g: G) => void, zone = 0, stats: Partial<CardDef['stats']> = {}, others: CardDef[] = [], threats?: Threat[]) {
  const g = game(dbWith([mk('FX', 1, 3, effects, stats), STRONG, HALF, ...others], threats));
  setup?.(g);
  resolveTurn(g, [[playFromHand(g, 0, 'FX', zone)], []]);
  return g;
}
const unit = (g: G, code: string, side: Side = 0) => g.s.units.find((u) => u.code === code && u.side === side)!;
const pres = (g: G, code: string, side: Side = 0) => computeBoard(g).pres.get(unit(g, code, side).uid);

describe('cambiare un’abilità', () => {
  it('arrivata a 8, dà l’affinità con l’Imprevisto che la chiede', () => {
    expect(pres(play([e('ability', self(2, { ab: 'str' }))]), 'FX')).toBe(3); // 7: non basta
    expect(pres(play([e('ability', self(3, { ab: 'str' }))]), 'FX')).toBe(4); // 8
    expect(pres(play([e('ability', self(3, { ab: 'asked' }))]), 'FX')).toBe(5); // Forza e Combattimento
    expect(pres(play([e('ability', self(3, { ab: 'mag' }))]), 'FX')).toBe(3); // qui non la chiede
  });

  it('toglierla fa perdere l’affinità', () => {
    const g = play([e('ability', { target: 'foe_strongest_here', ab: 'str', dir: 'down', amount: 1 })], (x) => void place(x, 1, 0, 'HA'));
    expect(statOf(g, unit(g, 'HA', 1), 'str')).toBe(7);
    expect(pres(g, 'HA', 1)).toBe(2);
  });

  it('resta fra 1 e 10, e oltre il limite non si accumula', () => {
    const up = e('ability', self(9, { ab: 'str' }));
    const g = play([up, up, e('ability', self(3, { ab: 'str', dir: 'down' }))]);
    expect(statOf(g, unit(g, 'FX'), 'str')).toBe(7);
    const low = play([e('ability', self(9, { ab: 'str', dir: 'down' }))]);
    expect(statOf(low, unit(low, 'FX'), 'str')).toBe(1);
  });

  it('in un rione coperto conta quando l’Imprevisto si scopre; «ogni abilità chiesta» lì non fa niente', () => {
    const g = play([e('ability', self(3, { ab: 'int' }))], undefined, 1);
    expect(pres(g, 'FX')).toBe(3);
    startTurn(g); // turno 2: Intelletto e Magia
    expect(pres(g, 'FX')).toBe(4);
    const h = play([e('ability', self(3, { ab: 'asked' }))], undefined, 1);
    startTurn(h);
    expect(pres(h, 'FX')).toBe(3);
  });

  it('«Se lo fai» si può rivolgere alla stessa carta, e una pedina non ha abilità', () => {
    const fx = [e('ability', { target: 'own_random_here', ab: 'str', amount: 3 }), e('give', { target: 'prev_unit', amount: 5 }, { link: 'then' })];
    expect(validateEffects(fx)).toBeNull();
    expect(pres(play(fx, (g) => void place(g, 0, 0, 'N01')), 'N01')).toBe(1 + 1 + 5);
    const tok = play([e('tokens', { n: 1, pres: 1, where: 'here', side: 'own', name: 'Gregario' }), ...fx]);
    const t = tok.s.units.find((u) => !u.code)!;
    expect(computeBoard(tok).pres.get(t.uid)).toBe(1);
  });
});

describe('filtri, condizioni e conteggi', () => {
  it('«con affinità» e «senza affinità» come bersaglio, per i «Sempre» e per gli inneschi', () => {
    const table = (g: G) => {
      place(g, 0, 0, 'HA');
      place(g, 0, 0, 'N01');
    };
    const give = (tf: string) => play([e('give', { target: 'own_all_here', amount: 2, tf })], table);
    expect([pres(give('affine'), 'HA'), pres(give('affine'), 'N01')]).toEqual([5, 1]);
    expect([pres(give('plain'), 'HA'), pres(give('plain'), 'N01')]).toEqual([3, 3]);
    const buff = play([e('o_buff', { scope: 'here', amount: 1, tf: 'affine' })], table);
    expect([pres(buff, 'HA'), pres(buff, 'N01')]).toEqual([4, 1]);
    const count = play([e('give', self(1, { each: 'pick', kw: 'own', kz: 'here', kf: 'affine' }))], table);
    expect(pres(count, 'FX')).toBe(4);

    const react = [e('give', self(1), { on: 'own_play_here', ef: 'affine' })];
    const g = game(dbWith([mk('FX', 1, 3, react), HALF]));
    place(g, 0, 0, 'FX');
    resolveTurn(g, [[playFromHand(g, 0, 'N05', 0), playFromHand(g, 0, 'HA', 0)], []]);
    expect(pres(g, 'FX')).toBe(4);
  });

  it('«se questa carta ha affinità qui» e «per ogni punto di affinità»', () => {
    const at = (p: Params, stats: Partial<CardDef['stats']>, zone = 0) => pres(play([e('give', self(4, p))], undefined, zone, stats), 'FX')! - 3;
    expect(at({ cond: 'self_affine' }, { str: 8 })).toBe(4 + 1);
    expect(at({ cond: 'self_affine' }, {})).toBe(0);
    expect(at({ cond: 'self_affine' }, { str: 8 }, 1)).toBe(0);
    expect(at({ cond: 'self_plain' }, {})).toBe(4);
    expect(at({ cond: 'self_plain' }, { str: 8 })).toBe(1);
    expect(at({ each: 'affinity_self' }, { str: 8, cmb: 8 })).toBe(8 + 2);
    expect(at({ cond: 'count_cmp', qk: 'affinity_self', qc: 'ge', qn: 2 }, { str: 8 })).toBe(1);
    expect(pres(play([e('o_per', { count: 'affinity_self', amount: 2, cap: 9 })], undefined, 0, { str: 8, cmb: 8 }), 'FX')).toBe(3 + 2 + 4);
    expect(condConflict('self_affine', 'self_plain')).toMatch(/non possono/);
  });
});

describe('«Sempre»: l’affinità vale doppio o non conta', () => {
  const both = (g: G) => {
    place(g, 0, 0, 'ST');
    place(g, 1, 0, 'ST');
  };
  it('per le carte scelte', () => {
    const aff = (who: string, mode: string, extra: EffectSpec[] = []) => {
      const g = play([e('o_affinity', { who, mode }), ...extra], both);
      return [affinityOf(g, unit(g, 'ST')), affinityOf(g, unit(g, 'ST', 1))];
    };
    expect(aff('own_here', 'double')).toEqual([4, 2]);
    expect(aff('foe_here', 'none')).toEqual([2, 0]);
    expect(aff('own_all', 'none')).toEqual([0, 2]);
    // Due «doppio» non fanno ×4; «non conta» vince.
    expect(aff('own_here', 'double', [e('o_affinity', { who: 'own_all', mode: 'double' })])).toEqual([4, 2]);
    expect(aff('own_here', 'double', [e('o_affinity', { who: 'own_all', mode: 'none' })])).toEqual([0, 2]);
  });

  it('con la regola di un Imprevisto che la raddoppia già, resta doppia', () => {
    const threats = THREATS.map((t) => ({ ...t, effects: t.id === 'T02' ? [{ template: 't_affinity', params: { mode: 'double' } }] : undefined })) as Threat[];
    const g = play([e('o_affinity', { who: 'own_here', mode: 'double' })], both, 0, {}, [], threats);
    expect([affinityOf(g, unit(g, 'ST')), affinityOf(g, unit(g, 'ST', 1))]).toEqual([4, 4]);
  });

  it('con una condizione che dipende dai totali il calcolo non gira in tondo', () => {
    const g = play([e('o_affinity', { who: 'own_here', mode: 'double', cond: 'winning_here' })], (x) => void place(x, 0, 0, 'ST'));
    expect(affinityOf(g, unit(g, 'ST'))).toBe(4);
    const h = play([e('o_affinity', { who: 'own_here', mode: 'double', cond: 'losing_here' })], (x) => void place(x, 0, 0, 'ST'));
    expect(affinityOf(h, unit(h, 'ST'))).toBe(2);
  });

  it('smette quando la carta perde l’effetto', () => {
    const g = play([e('o_affinity', { who: 'foe_here', mode: 'none' })], both);
    unit(g, 'FX').silenced = true;
    expect(affinityOf(g, unit(g, 'ST', 1))).toBe(2);
  });
});

describe('cambiare le abilità chieste da un Imprevisto', () => {
  const asks = (g: G, z = 0) => g.s.threats[z].abilities;

  it('chiede anche, chiede solo, non chiede più', () => {
    const before = JSON.stringify(THREATS);
    expect(asks(play([e('threat_ask', { mode: 'add', ab: 'mag' })]))).toEqual(['str', 'cmb', 'mag']);
    expect(asks(play([e('threat_ask', { mode: 'add', ab: 'str' })]))).toEqual(['str', 'cmb']);
    expect(asks(play([e('threat_ask', { mode: 'only', ab: 'mag' })]))).toEqual(['mag']);
    expect(asks(play([e('threat_ask', { mode: 'drop', ab: 'str' })]))).toEqual(['cmb']);
    expect(asks(play([e('threat_ask', { mode: 'add', ab: 'best' })], undefined, 0, { stl: 9 }))).toEqual(['str', 'cmb', 'stl']);
    const many = play(['mag', 'psy', 'tec'].map((ab) => e('threat_ask', { mode: 'add', ab })));
    expect(asks(many)).toEqual(['str', 'cmb', 'mag', 'psy']);
    // L'Imprevisto del catalogo resta com'era.
    expect(JSON.stringify(THREATS)).toBe(before);
  });

  it('la carta con quell’abilità prende l’affinità', () => {
    expect(pres(play([e('threat_ask', { mode: 'add', ab: 'best' })], undefined, 0, { stl: 9 }), 'FX')).toBe(4);
  });

  it('solo se è scoperto', () => {
    const g = play([e('threat_ask', { mode: 'only', ab: 'mag' })], undefined, 1);
    expect(asks(g, 1)).toEqual(['int', 'mag']);
    const all = play([e('threat_ask', { where: 'all', mode: 'only', ab: 'tec' })], undefined, 1);
    expect([asks(all, 0), asks(all, 1)]).toEqual([['tec'], ['int', 'mag']]);
    const other = play([e('threat_ask', { where: 'other', mode: 'only', ab: 'tec' })], undefined, 1);
    expect(asks(other, 0)).toEqual(['tec']);
  });
});

describe('«Quando si scopre un Imprevisto»', () => {
  it('scatta ai turni 2 e 3, oppure solo per il suo rione', () => {
    const any = mk('FX', 1, 3, [e('give', self(1), { on: 'threat_revealed' })]);
    const here = mk('HE', 1, 3, [e('give', self(1), { on: 'threat_here' })]);
    const g = game(dbWith([any, here]));
    place(g, 0, 0, 'FX');
    place(g, 1, 2, 'HE');
    const seen: (number | undefined)[][] = [];
    while (g.s.phase !== 'over') {
      seen.push([pres(g, 'FX'), pres(g, 'HE', 1)]);
      playTurn(g, [[], []]);
    }
    expect(seen).toEqual([[3, 3], [4, 3], [5, 4], [5, 4], [5, 4], [5, 4]]);
  });

  it('l’Imprevisto è già scoperto quando la reazione guarda l’affinità', () => {
    const g = game(dbWith([mk('FX', 1, 3, [e('give', self(4, { cond: 'self_affine' }), { on: 'threat_here' })], { mag: 9 })]));
    place(g, 0, 1, 'FX');
    playTurn(g, [[], []]);
    expect(pres(g, 'FX')).toBe(3 + 1 + 4);
  });
});

describe('testi, vista e svelamento', () => {
  it('i testi si leggono come frasi', () => {
    const t = (template: string, params: Params, extra: Partial<EffectSpec> = {}) => {
      const x = specText(e(template, params, extra));
      return `${x.label}: ${x.body}`;
    };
    expect(t('ability', { target: 'own_random_here', ab: 'str', amount: 3 })).toBe("All'arrivo: +3 Forza a un'altra tua carta a caso qui.");
    expect(t('ability', { target: 'foe_strongest_here', ab: 'mag', dir: 'down', amount: 2 })).toBe("All'arrivo: −2 Magia alla carta avversaria più forte qui.");
    expect(t('ability', { target: 'own_all_here', ab: 'asked', amount: 1 })).toBe("All'arrivo: +1 alle tue altre carte qui in ogni abilità chiesta dall'Imprevisto del loro rione.");
    expect(t('o_buff', { scope: 'here', amount: 1, tf: 'affine' })).toBe('Sempre: Le tue altre carte con affinità qui hanno +1 Influenza.');
    expect(t('o_affinity', { who: 'own_here' })).toBe("Sempre: L'affinità delle tue carte qui vale doppio (fino a +6).");
    expect(t('threat_ask', { mode: 'add', ab: 'best' })).toBe("All'arrivo: L'Imprevisto di questo rione chiede anche l'abilità più alta di questa carta, se è scoperto.");
    expect(t('draw', { n: 1 }, { on: 'threat_revealed' })).toBe('Quando si scopre un Imprevisto: Peschi una carta.');
    // Un Evento può cambiare le abilità delle tue carte, ma non le sue.
    const ev = (target: string) => [e('ability', { target, ab: 'str', amount: 3 })];
    expect(validateEffects(ev('own_random_here'), 'event')).toBeNull();
    expect(validateEffects(ev('self'), 'event')).toMatch(/questa carta/);
    expect(cardTexts({ ...mk('EV', 1, 0, ev('own_random_here')), kind: 'event' })[0].body).toBe('+3 Forza a una tua carta a caso qui.');
  });

  it('l’abilità cambiata si vede nel dettaglio e sulla carta, non su una carta coperta', () => {
    const g = game(dbWith([mk('FX', 1, 3, [e('ability', self(3, { ab: 'str' }))])]));
    const p = playFromHand(g, 0, 'FX', 0);
    g.rt.frames = [];
    resolveTurn(g, [[p], []]);
    const frames = g.rt.frames!;
    const view = (f: Frame, viewer: Side) => buildView({ s: f.state, db: g.db, decide: g.decide, rt: freshRuntime(true) }, viewer);
    const i = frames.findIndex((f) => f.fx?.code === 'FX');
    const uid = unit(g, 'FX').uid;
    const fx = revealFx(view(frames[i - 1], 0), view(frames[i], 0), frames[i], frames[i - 1].state);
    expect(fx.units.get(uid)!.badges.map((b) => b.t)).toEqual(['+1', 'FOR +3']);
    expect(buildView(g, 0).zones[0].units[0][0].abil).toEqual({ str: 3 });
    // Due abilità insieme: un segno solo.
    const h = game(dbWith([mk('FX', 1, 3, [e('ability', self(3, { ab: 'asked' }))])]));
    const q = playFromHand(h, 0, 'FX', 0);
    h.rt.frames = [];
    resolveTurn(h, [[q], []]);
    const fr = h.rt.frames!;
    const j = fr.findIndex((f) => f.fx?.code === 'FX');
    const two = revealFx(view(fr[j - 1], 0), view(fr[j], 0), fr[j], fr[j - 1].state);
    expect(two.units.get(unit(h, 'FX').uid)!.badges.map((b) => b.t)).toEqual(['+2', 'ABIL +3']);
    unit(g, 'FX').data.covered = 1;
    expect(buildView(g, 1).zones[0].units[0][0].abil).toEqual({});
  });
});

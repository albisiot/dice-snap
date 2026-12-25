// Le ultime carte del gruppo «Condizioni, conteggi, filtri»: carte non ancora svelate, filtro «Costo N o N+1»,
// filtri «con il nome di una carta» e «della stessa squadra di una carta» (con il campo Squadra), condizioni sul
// Costo della carta colpita prima con «Altrimenti», «Ogni giocatore» con un conteggio per ciascuno.
import { describe, expect, it } from 'vitest';
import { applyOverrides } from '../src/data/catalog';
import { checkCustomCard, customRefs } from '../src/data/custom';
import { addToHand, computeBoard, presenceOf } from '../src/engine/core';
import { cardPlainText, validateEffects, validateSpec } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import { resolveTurn } from '../src/engine/game';
import type { CardDef, EffectSpec, G, Unit } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));
const team = (c: CardDef, t: string): CardDef => ({ ...c, team: t });

const MORE: CardDef[] = [
  mk('D1', 1, 2),
  mk('D3', 3, 5),
  mk('D4', 4, 6),
  mk('D5', 5, 1),
  mk('AR', 2, 2, [e('give', { target: 'self', amount: 3 })]),
  team(mk('G1', 1, 2), 'Guardiani'),
  team(mk('G2', 2, 3), 'guardiani '),
  team(mk('G3', 3, 4), 'Guardiani'),
  team(mk('R1', 1, 1), 'Ronda'),
];
// Registra i nomi delle carte di prova per i testi.
dbWith(MORE);

/** Una partita con FX (Costo 1, Influenza 4) solo da giocare, mani vuote. */
function table(fx: EffectSpec[], seed = 1): G {
  const g = game(dbWith([...MORE, mk('FX', 1, 4, fx)]), { seed });
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const fxUnit = (g: G) => g.s.units.find((u) => u.code === 'FX')!;
const pres = (g: G, u: Unit) => presenceOf(g, u);

describe('Le carte non ancora svelate', () => {
  const fx = [e('next_card', { who: 'foe', mode: 'silence', scope: 'here', span: 'now' })];

  it('testo', () => {
    expect(text(fx)).toBe("All'arrivo: Le carte che l'avversario gioca qui in questo turno e non sono ancora svelate entrano senza effetto.");
  });

  it("se ti sveli per primo, le carte dell'avversario qui entrano senza effetto (solo in questo turno)", () => {
    const g = table(fx);
    place(g, 0, 0, 'D4'); // conduci un rione: ti sveli per primo
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], [playFromHand(g, 1, 'AR', 1)]]);
    expect(g.s.firstThisTurn).toBe(0);
    const ar = g.s.units.find((u) => u.code === 'AR')!;
    expect(ar.silenced).toBe(true);
    expect(pres(g, ar)).toBe(2);
    // Il turno dopo non vale più.
    resolveTurn(g, [[], [playFromHand(g, 1, 'AR', 1)]]);
    const ar2 = g.s.units.filter((u) => u.code === 'AR')[1];
    expect(ar2.silenced).toBeFalsy();
    expect(pres(g, ar2)).toBe(5);
  });

  it("se l'avversario si svela prima, le sue carte sono già svelate", () => {
    const g = table(fx);
    place(g, 1, 0, 'D4');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], [playFromHand(g, 1, 'AR', 1)]]);
    expect(g.s.firstThisTurn).toBe(1);
    expect(pres(g, g.s.units.find((u) => u.code === 'AR')!)).toBe(5);
  });
});

describe('Filtro «con Costo N o N+1»', () => {
  it('mette in gioco dalla mano una carta da 3 o 4 in un altro rione', () => {
    const fx = [e('put_from', { src: 'hand', which: 'first', hf: 'cost_pair', hn: 3, where: 'other' })];
    expect(text(fx)).toMatch(/fra quelle con Costo 3 o 4/);
    const g = table(fx);
    addToHand(g, 0, 'D1');
    addToHand(g, 0, 'D5');
    addToHand(g, 0, 'D4');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    const d4 = g.s.units.find((u) => u.code === 'D4')!;
    expect(d4.zone).not.toBe(1);
    expect(g.s.sides[0].hand.map((h) => h.code)).toEqual(['D1', 'D5']);
  });

  it('anche sui bersagli', () => {
    const fx = [e('give', { target: 'own_all', amount: 1, tf: 'cost_pair', tn: 3 })];
    expect(text(fx)).toBe("All'arrivo: +1 Influenza a tutte le tue altre carte con Costo 3 o 4.");
    const g = table(fx);
    const units = ['D1', 'D3', 'D4', 'D5'].map((c, i) => place(g, 0, i % 3, c));
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    expect(units.map((u) => pres(g, u))).toEqual([2, 6, 7, 1]);
  });
});

describe('Filtro «con il nome di una carta precisa»', () => {
  const fx = [e('o_buff', { scope: 'all', filter: 'all', amount: 3, tf: 'named', tfc: 'D1' })];

  it('compare la scelta della carta solo con quel filtro', () => {
    const d = TEMPLATES.o_buff.params.find((x) => x.key === 'tfc')!;
    expect(d.type).toBe('card');
    expect(d.showIf!({ tf: 'named' })).toBe(true);
    expect(d.showIf!({ tf: 'team_of' })).toBe(true);
    expect(d.showIf!({ tf: 'cost_le' })).toBe(false);
    expect(validateSpec(e('o_buff', { tf: 'named', tfc: 'C01' }))).toBeNull();
    expect(validateSpec(e('o_buff', { tf: 'named', tfc: 'NOPE' }))).not.toBeNull();
  });

  it('+3 alle tue carte «D1»', () => {
    expect(text(fx)).toMatch(/^Sempre: Le tue altre carte che si chiamano «D1» .*hanno \+3 Influenza\.$/);
    const g = table(fx);
    place(g, 0, 1, 'FX');
    const a = place(g, 0, 0, 'D1');
    const b = place(g, 0, 2, 'D1');
    const c = place(g, 0, 2, 'D3');
    const f = place(g, 1, 0, 'D1');
    const p = computeBoard(g).pres;
    expect([a, b, c, f].map((u) => p.get(u.uid))).toEqual([5, 5, 5, 2]);
  });

  it('anche per le carte in mano e nel mazzo', () => {
    const fx2 = [e('hand_boost', { which: 'all', hf: 'named', hfc: 'D3', amount: 2 })];
    expect(text(fx2)).toBe("All'arrivo: +2 Influenza alle carte che si chiamano «D3» nella tua mano.");
    const g = table(fx2);
    const h1 = addToHand(g, 0, 'D3')!;
    const h2 = addToHand(g, 0, 'D1')!;
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    expect([h1.presMod, h2.presMod]).toEqual([2, 0]);
  });
});

describe('Squadre', () => {
  it('«della stessa squadra di…»: maiuscole e spazi non contano', () => {
    const fx = [e('give', { target: 'own_all', amount: 2, tf: 'team_of', tfc: 'G1' })];
    expect(text(fx)).toBe("All'arrivo: +2 Influenza a tutte le tue altre carte della stessa squadra di «G1».");
    const g = table(fx);
    const units = ['G2', 'G3', 'R1', 'D1'].map((c, i) => place(g, 0, i % 3, c));
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    expect(units.map((u) => pres(g, u))).toEqual([5, 6, 1, 2]);
  });

  it('aggiunge alla mano carte a caso della squadra, da tutto il catalogo', () => {
    const fx = [e('create', { n: 2, filter: 'team', code: 'G1' })];
    expect(text(fx)).toBe("All'arrivo: Aggiunge alla tua mano 2 carte a caso della stessa squadra di «G1».");
    for (const seed of [1, 2, 3, 4]) {
      const g = table(fx, seed);
      resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
      const got = g.s.sides[0].hand.map((h) => h.code);
      expect(got).toHaveLength(2);
      for (const c of got) expect(['G1', 'G2', 'G3']).toContain(c);
    }
  });

  it('una carta senza squadra non ne ha nessuna in comune', () => {
    const g = table([e('create', { n: 2, filter: 'team', code: 'D1' })]);
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    expect(g.s.sides[0].hand).toHaveLength(0);
  });

  it('il campo Squadra: carte create e modifiche al catalogo', () => {
    const base = { code: 'X01', name: 'Prova', epithet: '', faction: 'neutral', rarity: 1, family: 'body', talents: [], cost: 1, presence: 1, effects: [], lore: '' };
    expect(checkCustomCard({ ...base, team: '  Guardiani   della  Galassia ' }).card?.team).toBe('Guardiani della Galassia');
    expect(checkCustomCard(base).card?.team).toBeUndefined();
    expect(checkCustomCard({ ...base, team: 'x'.repeat(25) }).error).toMatch(/Squadra/);
    const c01 = mk('C01', 1, 1);
    expect(applyOverrides([c01], { C01: { team: 'Ronda' } }).cards[0].team).toBe('Ronda');
    expect(applyOverrides([team(c01, 'Ronda')], { C01: { team: '' } }).cards[0].team).toBeUndefined();
    const bad = applyOverrides([c01], { C01: { team: 'x'.repeat(30) } });
    expect(bad.errors[0]).toMatch(/squadra/);
  });
});

describe('Filtro con una carta sulle reazioni', () => {
  const fx = [e('give', { target: 'self', amount: 1 }, { on: 'own_play_any', ef: 'named', ec: 'D1' })];

  it('testo e controlli', () => {
    expect(text(fx)).toMatch(/^Quando giochi un'altra carta che si chiama «D1»: /);
    expect(validateSpec({ ...fx[0], ec: 'C01' })).toBeNull();
    expect(validateSpec({ ...fx[0], ec: undefined })).toMatch(/Scegli la carta/);
    expect(validateSpec({ ...fx[0], ef: 'cost_le', en: 2, ec: 'C01' })).not.toBeNull();
    expect(customRefs([{ ...fx[0], ec: 'X07' }])).toEqual(['X07']);
  });

  it('scatta solo per quella carta', () => {
    const g = table(fx);
    const u = place(g, 0, 1, 'FX');
    resolveTurn(g, [[playFromHand(g, 0, 'D3', 1)], []]);
    expect(pres(g, u)).toBe(4);
    resolveTurn(g, [[playFromHand(g, 0, 'D1', 1)], []]);
    expect(pres(g, u)).toBe(5);
  });
});

describe('Il Costo della carta colpita prima, con «Altrimenti»', () => {
  const fx: EffectSpec[] = [
    e('deck_remove', { side: 'own', which: 'top', k: 1, how: 'exile' }),
    e('charge_next', { n: 2, cond: 'count_cmp', qk: 'prev_cost', qc: 'ge', qn: 4 }, { link: 'then' }),
    e('give', { target: 'self', amount: 4 }, { link: 'else' }),
  ];

  it('testo e controlli', () => {
    expect(validateEffects(fx)).toBeNull();
    expect(cardPlainText(mk('X', 1, 1, fx))).toBe(
      "All'arrivo: Esilia la carta in cima al tuo mazzo. Se il Costo della carta colpita dall'effetto prima è almeno 4, +2 Dadi nel prossimo turno. Altrimenti, +4 Influenza a questa carta.",
    );
    // Senza «Se lo fai» la condizione sulla carta colpita non ha senso.
    expect(validateEffects([fx[0], { ...fx[1], link: undefined }])).not.toBeNull();
  });

  it('Costo 4 o più: Dadi; altrimenti Influenza', () => {
    const hi = table(fx);
    hi.s.sides[0].deck = ['D5', 'D1'];
    resolveTurn(hi, [[playFromHand(hi, 0, 'FX', 1)], []]);
    expect(hi.s.sides[0].exiled).toContain('D5');
    expect(hi.s.sides[0].chargeNext[hi.s.turn + 1]).toBe(2);
    expect(pres(hi, fxUnit(hi))).toBe(4);

    const lo = table(fx);
    lo.s.sides[0].deck = ['D3', 'D5'];
    resolveTurn(lo, [[playFromHand(lo, 0, 'FX', 1)], []]);
    expect(lo.s.sides[0].chargeNext[lo.s.turn + 1] ?? 0).toBe(0);
    expect(pres(lo, fxUnit(lo))).toBe(8);
  });
});

describe('Ogni giocatore, con un conteggio per ciascuno', () => {
  const fx = [e('hand_cost', { which: 'random', side: 'each', delta: -1, each: 'diff_costs' })];

  it('testo', () => {
    expect(text(fx)).toBe(
      "All'arrivo: Ogni giocatore: una carta a caso nella sua mano costa 1 in meno, una volta per ogni Costo diverso fra le sue carte in gioco.",
    );
    expect(text([e('hand_cost', { which: 'random', side: 'each', delta: -1 })])).toBe("All'arrivo: Ogni giocatore: una carta a caso nella sua mano costa 1 in meno.");
  });

  it('ognuno conta le sue carte', () => {
    const g = table(fx);
    place(g, 0, 0, 'D3');
    place(g, 0, 2, 'D4'); // tu: Costi 1 (questa), 3, 4 → 3
    place(g, 1, 0, 'D4'); // avversario: Costo 4 → 1
    const mine = addToHand(g, 0, 'D5')!;
    const theirs = addToHand(g, 1, 'D5')!;
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    expect(mine.costMod).toBe(-3);
    expect(theirs.costMod).toBe(-1);
  });
});

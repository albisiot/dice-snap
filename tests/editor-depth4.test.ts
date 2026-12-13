// Regole finché è in gioco, protezioni estese, carte coperte, azioni sulle carte in mano.
import { describe, expect, it } from 'vitest';
import { addToken, canMoveInto, changePresence, computeBoard, eliminate, moveUnit } from '../src/engine/core';
import { isHiddenFor } from '../src/engine/deciders';
import { playCost, resolveTurn, validatePlays } from '../src/engine/game';
import { cardPlainText, specText, validateEffects } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import { CARDS } from '../src/data/cards';
import type { CardDef, EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });

const MORE = [mk('D1', 1, 2), mk('D2', 2, 3), mk('D3', 3, 5), mk('D4', 4, 6), mk('D5', 5, 9)];

function table(fx: EffectSpec[], extra: CardDef[] = []) {
  const db = dbWith([mk('FX', 1, 3, fx), mk('CHEAP', 1, 6), ...MORE, ...extra]);
  const g = game(db);
  g.s.sides[0].deck = ['D3', 'D1'];
  g.s.sides[1].deck = ['D1', 'D2'];
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G, code: string, zone = 1, side: Side = 0) => {
  const p = playFromHand(g, side, code, zone);
  resolveTurn(g, side === 0 ? [[p], []] : [[], [p]]);
};
const unitOf = (g: G, code: string, side: Side = 0) => g.s.units.find((x) => x.code === code && x.side === side);
const presOf = (g: G, code: string, side: Side = 0) => {
  const u = unitOf(g, code, side);
  return u ? computeBoard(g).pres.get(u.uid) : undefined;
};

describe('regole finché è in gioco', () => {
  it('qui nessuno può più giocare carte (neanche tu)', () => {
    const g = table([e('o_rule', { mode: 'no_play_here' })]);
    place(g, 0, 1, 'FX');
    const mine = hand(g, 0, 'D1');
    const theirs = hand(g, 1, 'D1');
    g.s.sides[0].charge = g.s.sides[1].charge = 9;
    expect(validatePlays(g, 0, [{ hid: mine.hid, zone: 1 }])).toMatch(/impedisce/);
    expect(validatePlays(g, 1, [{ hid: theirs.hid, zone: 1 }])).toMatch(/impedisce/);
    expect(validatePlays(g, 0, [{ hid: mine.hid, zone: 0 }])).toBeNull();
  });

  it('le carte entrano in gioco solo dalla mano (anche le pedine)', () => {
    const g = table([e('o_rule', { mode: 'no_enter', who: 'foe' })]);
    place(g, 0, 1, 'FX');
    expect(addToken(g, 1, 0, 'Esca', 0)).toBeNull();
    // per te vale ancora
    expect(addToken(g, 0, 0, 'Esca', 0)).not.toBeNull();
    // giocare dalla mano si può
    play(g, 'D2', 2, 1);
    expect(unitOf(g, 'D2', 1)).toBeDefined();
  });

  it('i tuoi Costi non salgono, quelli avversari non scendono', () => {
    const g = table([e('o_rule', { mode: 'cost_lock' })]);
    place(g, 0, 1, 'FX');
    const mine = hand(g, 0, 'D3');
    const theirs = hand(g, 1, 'D3');
    mine.costMod = 2;
    theirs.costMod = -2;
    expect(playCost(g, 0, mine, 0)).toBe(3);
    expect(playCost(g, 1, theirs, 0)).toBe(3);
    // gli sconti per te e i rincari per l'avversario valgono ancora
    mine.costMod = -1;
    theirs.costMod = 1;
    expect(playCost(g, 0, mine, 0)).toBe(2);
    expect(playCost(g, 1, theirs, 0)).toBe(4);
  });

  it("le carte avversarie qui non si spostano, neanche dall'avversario", () => {
    const g = table([e('o_rule', { mode: 'pin_foe_here' })]);
    place(g, 0, 1, 'FX');
    const foe = place(g, 1, 1, 'CHEAP');
    const far = place(g, 1, 0, 'D1');
    expect(canMoveInto(g, foe, 2, 1)).toBe(false);
    expect(moveUnit(g, foe, 2, 0)).toBe(false);
    expect(canMoveInto(g, far, 2, 1)).toBe(true);
  });

  it('i testi', () => {
    expect(specText(e('o_rule', { mode: 'no_play_here' })).body).toBe('Nessuno può più giocare carte qui.');
    const who = TEMPLATES.o_rule.params.find((d) => d.key === 'who')!;
    expect(who.showIf!({ mode: 'no_enter' })).toBe(true);
    expect(who.showIf!({ mode: 'cost_lock' })).toBe(false);
  });
});

describe('protezioni estese', () => {
  it('le carte qui, di chiunque, non possono essere eliminate (neanche da te)', () => {
    const g = table([e('o_protect', { who: 'all_here', from: 'eliminate', by: 'any' })]);
    place(g, 0, 1, 'FX');
    const own = place(g, 0, 1, 'D1');
    const foe = place(g, 1, 1, 'CHEAP');
    const far = place(g, 1, 0, 'D2');
    expect(eliminate(g, own, 0)).toBe(false);
    expect(eliminate(g, foe, 0)).toBe(false);
    expect(eliminate(g, far, 0)).toBe(true);
  });

  it('solo le tue carte con il filtro (Costo 1 o meno)', () => {
    const g = table([e('o_protect', { who: 'own_all', from: 'loss', pf: 'cost_le', pn: 1 })]);
    place(g, 0, 1, 'FX');
    const cheap = place(g, 0, 0, 'D1');
    const costly = place(g, 0, 2, 'D4');
    changePresence(g, cheap, -2, 1);
    changePresence(g, costly, -2, 1);
    expect(presOf(g, 'D1')).toBe(2);
    expect(presOf(g, 'D4')).toBe(4);
    expect(specText(e('o_protect', { who: 'own_all', from: 'loss', pf: 'cost_le', pn: 1 })).body).toBe(
      "Le tue carte con Costo 1 o meno non possono perdere Influenza per effetti dell'avversario.",
    );
  });

  it('la prima linea', () => {
    expect(specText(e('o_protect', { who: 'own_front', from: 'loss', by: 'any' })).body).toBe('Le tue carte in prima linea non possono perdere Influenza.');
    const pf = TEMPLATES.o_protect.params.find((d) => d.key === 'pf')!;
    expect(pf.showIf!({ who: 'self' })).toBe(false);
    expect(pf.showIf!({ who: 'own_all' })).toBe(true);
  });
});

describe('carte coperte', () => {
  it('le carte giocate nel prossimo turno restano coperte per l’avversario', () => {
    const g = table([e('next_card', { who: 'own', mode: 'cover', scope: 'anywhere', span: 'next' })]);
    play(g, 'FX');
    play(g, 'D3', 0);
    const u = unitOf(g, 'D3')!;
    expect(isHiddenFor(g, u, 1)).toBe(true);
    expect(isHiddenFor(g, u, 0)).toBe(false);
    expect(isHiddenFor(g, unitOf(g, 'FX')!, 1)).toBe(false);
  });
});

describe('carte in mano', () => {
  it('quante e quali: le 2 più costose', () => {
    const g = table([e('hand_boost', { which: 'costly', k: 2, amount: 2 })]);
    const a = hand(g, 0, 'D1');
    const b = hand(g, 0, 'D4');
    const c = hand(g, 0, 'D5');
    play(g, 'FX');
    expect([a.presMod, b.presMod, c.presMod]).toEqual([0, 2, 2]);
  });

  it('in meno, dalla mano avversaria, con un filtro', () => {
    const g = table([e('hand_boost', { which: 'all', amount: 1, dir: 'down', side: 'foe', hf: 'cost_ge', hn: 3 })]);
    const a = hand(g, 1, 'D1');
    const b = hand(g, 1, 'D3');
    play(g, 'FX');
    expect([a.presMod, b.presMod]).toEqual([0, -1]);
    expect(specText(e('hand_boost', { which: 'all', amount: 1, dir: 'down', side: 'foe', hf: 'cost_ge', hn: 3 })).body).toBe(
      "−1 Influenza alle carte con Costo 3 o più nella mano dell'avversario.",
    );
  });

  it('Influenza N alle carte della mano', () => {
    const g = table([e('set_cost', { which: 'all', mode: 'pres', n: 4, hf: 'pres_le', hn: 3 })]);
    const a = hand(g, 0, 'D1');
    const b = hand(g, 0, 'D5');
    play(g, 'FX');
    expect(2 + a.presMod).toBe(4);
    expect(b.presMod).toBe(0);
  });

  it('bloccate per il prossimo turno', () => {
    const g = table([e('hand_lock', { which: 'strong', k: 1, side: 'foe' })]);
    const weak = hand(g, 1, 'D1');
    const strong = hand(g, 1, 'D5');
    play(g, 'FX');
    expect(strong.lockedTurn).toBe(g.s.turn + 1);
    g.s.turn++;
    g.s.sides[1].charge = 9;
    expect(validatePlays(g, 1, [{ hid: strong.hid, zone: 0 }])).toMatch(/bloccata/);
    expect(validatePlays(g, 1, [{ hid: weak.hid, zone: 0 }])).toBeNull();
    g.s.turn++;
    expect(validatePlays(g, 1, [{ hid: strong.hid, zone: 0 }])).toBeNull();
    expect(specText(e('hand_lock', { which: 'strong', k: 2, side: 'foe' })).body).toBe(
      "Le 2 carte con più Influenza nella mano dell'avversario non si possono giocare nel prossimo turno.",
    );
  });

  it('le carte vecchie restano uguali', () => {
    for (const code of ['C37', 'V21', 'B21']) {
      const c = CARDS.find((x) => x.code === code);
      if (c) expect(validateEffects(c.effects), code).toBeNull();
    }
    expect(specText(e('hand_boost', { which: 'random', amount: 2 })).body).toBe('+2 Influenza a una carta a caso nella tua mano.');
    expect(specText(e('hand_cost', { which: 'all', delta: -1 })).body).toBe('Le carte nella tua mano costano 1 in meno.');
  });
});

describe('catalogo', () => {
  it('le 10 carte nuove sono valide', () => {
    for (const code of ['C42', 'C43', 'C44', 'B42', 'B43', 'B44', 'B45', 'V43', 'V44', 'V45']) {
      const c = CARDS.find((x) => x.code === code);
      expect(c, code).toBeDefined();
      expect(validateEffects(c!.effects), code).toBeNull();
    }
    expect(cardPlainText(CARDS.find((c) => c.code === 'B43')!)).toBe('Sempre: Nessuno può più giocare carte qui.');
  });
});

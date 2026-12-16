// «Testo delle carte»: carte del mazzo senza testo, testo sostituito in mano e in gioco, «Ha i Sempre di…»,
// testi presi dal mazzo o dal catalogo (con un N che cresce) e alternative fatte a caso o una per turno.
import { describe, expect, it } from 'vitest';
import { computeBoard, drawCard, fxOf, presenceOf, transform } from '../src/engine/core';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { resolveTurn } from '../src/engine/game';
import { buildView } from '../src/engine/view';
import type { CardDef, EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));
const KNOWN = new Set(['AR', 'D2', 'BF']);

const MORE: CardDef[] = [
  mk('D2', 2, 3),
  mk('D3', 3, 5),
  mk('AR', 2, 2, [e('give', { target: 'self', amount: 3 })]),
  mk('A2', 2, 1, [e('give', { target: 'self', amount: 2 })]),
  mk('BF', 3, 2, [e('o_buff', {})]),
  mk('B4', 4, 1, [e('o_buff', {})]),
];
dbWith(MORE);

/** Una partita con FX (Costo 1, Influenza 4) solo da giocare, mani vuote. */
function table(fx: EffectSpec[], seed = 1): G {
  const g = game(dbWith([...MORE, mk('FX', 1, 4, fx)]), { seed });
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G, zone = 1) => resolveTurn(g, [[playFromHand(g, 0, 'FX', zone)], []]);
const fxUnit = (g: G) => g.s.units.find((u) => u.code === 'FX')!;
const unit = (g: G, code: string) => g.s.units.find((u) => u.code === code)!;
const hand = (g: G, side: Side) => g.s.sides[side].hand;
/** Gioca la carta che è già in mano (con i suoi segni), con Dadi a volontà. */
function playHeld(g: G, side: Side, code: string, zone: number) {
  g.s.sides[side].charge = 99;
  return { hid: g.s.sides[side].hand.find((h) => h.code === code)!.hid, zone };
}

describe('Carte del mazzo senza testo', () => {
  it('toglie il testo alle carte del mazzo: pescate e giocate, entrano senza effetto', () => {
    const f = [e('deck_buff', { which: 'all', df: 'ongoing', what: 'mute' })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toBe("All'arrivo: Toglie il testo a tutte le carte con un effetto «Sempre» del tuo mazzo: quando vengono giocate, entrano senza effetto.");
    const g = table(f);
    g.s.sides[0].deck = ['BF', 'AR'];
    play(g);
    expect(drawCard(g, 0)!.muted).toBe(true); // BF: ha un «Sempre»
    expect(drawCard(g, 0)!.muted).toBeFalsy(); // AR: no
    resolveTurn(g, [[playHeld(g, 0, 'BF', 1)], []]);
    expect(unit(g, 'BF').silenced).toBe(true);
    expect(presenceOf(g, fxUnit(g))).toBe(4); // il «+1 alle tue altre carte qui» non vale
  });

  it('le carte messe in gioco dal mazzo restano senza effetto', () => {
    const g = table([e('deck_buff', { which: 'all', what: 'mute' }), e('summon', { from: 'deck_top', where: 'here' })]);
    g.s.sides[0].deck = ['AR'];
    play(g);
    expect(unit(g, 'AR').silenced).toBe(true);
  });
});

describe('Testo sostituito in mano', () => {
  it('con quello di una carta precisa: giocata, fa il suo «All\'arrivo»', () => {
    const f = [e('hand_text', { which: 'all', side: 'own', into: 'card', code: 'AR' })];
    expect(validateEffects(f, undefined, KNOWN)).toBeNull();
    expect(text(f)).toBe("All'arrivo: Sostituisce il testo delle carte nella tua mano con quello di «AR».");
    const g = table(f);
    g.s.sides[0].hand = [{ hid: 900, code: 'D2', costMod: 0, presMod: 0, drawnTurn: 0 }];
    play(g);
    expect(hand(g, 0)[0].textOf).toBe('AR');
    expect(buildView(g, 0).hand[0].textOf).toBe('AR');
    resolveTurn(g, [[playHeld(g, 0, 'D2', 0)], []]);
    const d2 = unit(g, 'D2');
    expect(d2.text).toBe('AR');
    expect(presenceOf(g, d2)).toBe(6); // 3 + 3 dell'«All'arrivo» di AR
  });

  it('con quello di una carta a caso dello stesso Costo (una per ognuna)', () => {
    const g = table([e('hand_text', { which: 'all', side: 'own', into: 'same_cost' })]);
    g.s.sides[0].hand = [
      { hid: 900, code: 'D2', costMod: 0, presMod: 0, drawnTurn: 0 },
      { hid: 901, code: 'D3', costMod: 0, presMod: 0, drawnTurn: 0 },
    ];
    play(g);
    const [a, b] = hand(g, 0);
    expect(a.textOf).not.toBe('D2');
    expect(g.db.cards[a.textOf!].cost).toBe(2);
    expect(g.db.cards[b.textOf!].cost).toBe(3);
  });

  it("nella mano dell'avversario, con quello di questa carta", () => {
    const f = [e('hand_text', { which: 'random', side: 'foe', into: 'self' })];
    expect(text(f)).toBe("All'arrivo: Sostituisce il testo di una carta a caso nella mano dell'avversario con quello di questa carta.");
    const g = table(f);
    g.s.sides[1].hand = [{ hid: 900, code: 'D2', costMod: 0, presMod: 0, drawnTurn: 0 }];
    play(g);
    expect(hand(g, 1)[0].textOf).toBe('FX');
  });

  it('una carta senza effetto torna ad averne uno', () => {
    const g = table([e('hand_text', { which: 'all', side: 'own', into: 'card', code: 'AR' })]);
    g.s.sides[0].hand = [{ hid: 900, code: 'D2', costMod: 0, presMod: 0, drawnTurn: 0, muted: true }];
    play(g);
    expect(hand(g, 0)[0].muted).toBeFalsy();
  });
});

describe('Testo sostituito in gioco', () => {
  it('le tue altre carte qui prendono il testo di questa carta', () => {
    const f = [e('set_text', { target: 'own_all_here', into: 'self' }), e('o_buff', {})];
    expect(text(f)).toBe(
      "All'arrivo: Sostituisce il testo delle tue altre carte qui con quello di questa carta (senza rifarne l'«All'arrivo»). Sempre: Le tue altre carte qui hanno +1 Influenza.",
    );
    const g = table(f);
    const d2 = place(g, 0, 1, 'D2');
    play(g);
    expect(d2.text).toBe('FX');
    // Ognuna dà +1 all'altra.
    expect([presenceOf(g, d2), presenceOf(g, fxUnit(g))]).toEqual([4, 5]);
    expect(buildView(g, 0).zones[1].units[0].find((u) => u.uid === d2.uid)?.textOf).toBe('FX');
  });

  it("con quello di un'altra carta: niente «All'arrivo», e trasformata torna al suo", () => {
    const g = table([e('set_text', { target: 'foe_strongest_here', into: 'card', code: 'BF' })]);
    const foe = place(g, 1, 1, 'D3');
    const mate = place(g, 1, 1, 'D2');
    play(g);
    expect(foe.text).toBe('BF');
    expect(fxOf(g, foe)?.ongoing).toBeTruthy();
    expect(presenceOf(g, mate)).toBe(4); // il «+1» di BF ora vale per l'avversario
    transform(g, foe, 'D2', null);
    expect(foe.text).toBeUndefined();
  });
});

describe('«Ha i Sempre di…»', () => {
  it('delle tue altre carte qui, con un filtro', () => {
    const f = [e('o_borrow', { who: 'own_here', tf: 'cost_le', tn: 3 })];
    expect(text(f)).toBe("Sempre: Ha anche gli effetti «Sempre» sull'Influenza delle tue altre carte qui con Costo 3 o meno.");
    const g = table(f);
    const bf = place(g, 0, 1, 'BF'); // Costo 3: conta
    const b4 = place(g, 0, 1, 'B4'); // Costo 4: no
    play(g);
    // BF dà +1 a FX e B4; B4 dà +1 a FX e BF; FX (con il «Sempre» di BF) dà +1 a BF e B4.
    expect([presenceOf(g, fxUnit(g)), presenceOf(g, bf), presenceOf(g, b4)]).toEqual([6, 4, 3]);
  });

  it('delle carte avversarie: il loro «+1 alle altre carte qui» vale per le tue', () => {
    const g = table([e('o_borrow', { who: 'foe_all' })]);
    place(g, 1, 0, 'BF');
    const d2 = place(g, 0, 1, 'D2');
    play(g);
    expect(presenceOf(g, d2)).toBe(4);
  });

  it('due carte che prendono i «Sempre» una dall\'altra non vanno in giro', () => {
    const g = table([e('o_borrow', { who: 'own_here' })]);
    place(g, 0, 1, 'FX');
    play(g);
    expect(() => computeBoard(g)).not.toThrow();
  });
});

describe('Testi presi dal mazzo o dal catalogo', () => {
  it('dal mazzo, con Costo N che cresce', () => {
    const f = [e('copy_fx', { source: 'deck_random', sf: 'cost_eq', sn: 0, sg: 'hand' })];
    expect(text(f)).toBe(
      "All'arrivo: Ottiene anche il testo di una carta a caso del tuo mazzo con Costo N (N: 1 per ogni carta nella tua mano), senza rifarne l'«All'arrivo».",
    );
    const g = table(f);
    g.s.sides[0].deck = ['AR', 'BF', 'B4'];
    g.s.sides[0].hand = [
      { hid: 900, code: 'N01', costMod: 0, presMod: 0, drawnTurn: 0 },
      { hid: 901, code: 'N02', costMod: 0, presMod: 0, drawnTurn: 0 },
    ];
    play(g);
    expect(fxUnit(g).extra).toEqual(['AR']);
  });

  it("dal catalogo: gli «All'arrivo» di più carte a caso", () => {
    const f = [e('copy_fx', { source: 'catalog_random', sk: 2, sf: 'arrive', mode: 'arrive' })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toBe("All'arrivo: Fa scattare come suoi gli «All'arrivo» di 2 carte a caso del catalogo con un «All'arrivo».");
    const g = table(f);
    play(g);
    expect(presenceOf(g, fxUnit(g))).toBe(4 + 3 + 2); // AR e A2, le sole con un «All'arrivo»
  });

  it('dal catalogo: il testo di carte a caso con un «Sempre»', () => {
    const g = table([e('copy_fx', { source: 'catalog_random', sk: 3, sf: 'ongoing' })]);
    play(g);
    expect([...fxUnit(g).extra!].sort()).toEqual(['B4', 'BF']);
  });
});

describe('Alternative a caso o una per turno', () => {
  it('«Oppure, a caso»: se ne fa una sola', () => {
    const f = [e('give', { target: 'self', amount: 3 }), e('give', { target: 'self', amount: 1 }, { link: 'rand' })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toBe("All'arrivo: A caso, uno fra: +3 Influenza a questa carta; oppure +1 Influenza a questa carta.");
    const seen = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const g = table(f, seed);
      play(g);
      seen.add(presenceOf(g, fxUnit(g)));
    }
    expect([...seen].sort()).toEqual([5, 7]);
  });

  it('«A giro»: al turno 1 il primo, al turno 2 il secondo…', () => {
    const f = [
      e('give', { target: 'self', amount: 3 }),
      e('give', { target: 'self', amount: 1 }, { link: 'turn' }),
      e('give', { target: 'self', amount: 5 }, { link: 'turn' }),
    ];
    expect(text(f)).toBe(
      "All'arrivo: Uno diverso per turno, in ordine (dal turno 1): +3 Influenza a questa carta; poi +1 Influenza a questa carta; poi +5 Influenza a questa carta.",
    );
    const at = (turn: number) => {
      const g = table(f);
      g.s.turn = turn;
      play(g);
      return presenceOf(g, fxUnit(g));
    };
    expect([at(1), at(2), at(3), at(4)]).toEqual([7, 5, 9, 7]);
  });

  it('le alternative di un gruppo si legano tutte allo stesso modo', () => {
    const f = [e('give', { target: 'self', amount: 3 }), e('draw', { n: 1 }, { link: 'rand' }), e('give', { target: 'self', amount: 1 }, { link: 'or' })];
    expect(validateEffects(f)).toMatch(/stesso modo/);
  });
});

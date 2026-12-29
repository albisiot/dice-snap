// Pezzo J: mazzo e pesca. Chi pesca, pescare tutte le carte con un filtro, azioni «Alla pesca», scambi col
// mazzo, valori del mazzo rimescolati o scambiati, carte dalla mano al mazzo, mazzi copiati o scambiati,
// una carta che si pesca a un turno preciso.
import { describe, expect, it } from 'vitest';
import { addToHand, changeDeckCard, deckModAt, drawCard } from '../src/engine/core';
import { cardPlainText, validateEffects, validateSpec } from '../src/engine/effects/compile';
import { DRAW_ACTIONS, TEMPLATES } from '../src/engine/effects/templates';
import { playTurn, resolveTurn } from '../src/engine/game';
import type { CardDef, EffectSpec, G } from '../src/engine/types';
import { DECK_A, DECK_B, dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const dr = (template: string, params: Record<string, number | string> = {}) => e(template, params, { on: 'draw' });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));

const MORE: CardDef[] = [mk('D1', 1, 2), mk('D2', 2, 3), mk('D3', 3, 5), mk('D4', 4, 6), mk('D5', 5, 1)];

/** Una partita con FX solo da giocare (non nel mazzo), mani vuote. */
function table(fx: EffectSpec[], seed = 1): G {
  const g = game(dbWith([...MORE, mk('FX', 1, 2, fx)]), { seed });
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G, zone = 1) => resolveTurn(g, [[playFromHand(g, 0, 'FX', zone)], []]);
const handCodes = (g: G, side: 0 | 1) => g.s.sides[side].hand.map((h) => h.code);

describe('Pesca carte: chi pesca', () => {
  it('l’avversario o ogni giocatore', () => {
    expect(text([e('draw', { n: 2, who: 'foe' })])).toBe("All'arrivo: L'avversario pesca 2 carte.");
    expect(text([e('draw', { n: 1, who: 'both' })])).toBe("All'arrivo: Ogni giocatore pesca una carta.");
    expect(text([e('draw', { n: 1 })])).toBe("All'arrivo: Peschi una carta.");
    const base = table([]);
    play(base);
    const foe = table([e('draw', { n: 2, who: 'foe' })]);
    play(foe);
    expect(foe.s.sides[1].hand.length).toBe(base.s.sides[1].hand.length + 2);
    expect(foe.s.sides[0].hand.length).toBe(base.s.sides[0].hand.length);
    const both = table([e('draw', { n: 1, who: 'both' })]);
    play(both);
    expect(both.s.sides[0].hand.length).toBe(base.s.sides[0].hand.length + 1);
    expect(both.s.sides[1].hand.length).toBe(base.s.sides[1].hand.length + 1);
  });
});

describe('Pesca carte scelte da un mazzo', () => {
  it('tutte le carte con un filtro, fino alla mano piena (prima quelle in cima)', () => {
    const fx = [e('deck_draw', { side: 'own', which: 'all', df: 'cost_eq', dn: 1 })];
    expect(text(fx)).toBe("All'arrivo: Peschi tutte le carte con Costo 1 del tuo mazzo.");
    const g = table(fx);
    const top = g.s.sides[0].deck.slice(0, 7);
    play(g);
    expect(handCodes(g, 0).sort()).toEqual(top.sort());
  });

  it('fino a 6 carte', () => {
    expect(validateSpec(e('deck_draw', { side: 'own', which: 'top', k: 6 }))).toBeNull();
    expect(validateSpec(e('deck_draw', { side: 'own', which: 'top', k: 7 }))).not.toBeNull();
  });
});

describe('Alla pesca', () => {
  it('le azioni su mano, mazzi, Dadi e Imprevisti, e quelle sul tabellone che non dipendono da «qui»', () => {
    for (const id of DRAW_ACTIONS) {
      expect(TEMPLATES[id]?.act, id).toBeTruthy();
      expect(validateSpec(dr(id, id === 'summon' ? { where: 'random' } : {})), id).toBeNull();
    }
    expect(validateSpec(dr('summon', { where: 'others' }))).toMatch(/alla pesca questa carta non è in un rione/);
    expect(validateSpec(dr('give', { target: 'self' }))).toMatch(/alla pesca/);
    expect(validateSpec(dr('give', { target: 'own_random_here' }))).toMatch(/alla pesca questa carta non è in un rione, quindi «qui» non vale/);
    expect(validateSpec(dr('give', { target: 'own_random_any' }))).toBeNull();
    expect(validateSpec(dr('fuse'))).toMatch(/alla pesca questa carta non è in gioco/);
  });

  it('+1 alle carte in mano quando la peschi, senza scrivere nel registro', () => {
    const fx = [dr('hand_boost', { which: 'all', amount: 1, dir: 'up', side: 'own' })];
    expect(text(fx)).toBe('Alla pesca: +1 Influenza alle carte nella tua mano.');
    const g = table(fx);
    addToHand(g, 0, 'D1');
    addToHand(g, 0, 'D2');
    g.s.sides[0].deck.unshift('FX');
    const logs = g.s.log.length;
    drawCard(g, 0);
    expect(g.s.sides[0].hand.map((h) => [h.code, h.presMod])).toEqual([
      ['D1', 1],
      ['D2', 1],
      ['FX', 1],
    ]);
    expect(g.s.log.length).toBe(logs);
  });

  it('catene di pescate: al massimo 3 di fila', () => {
    const g = table([dr('draw', { n: 1 })]);
    g.s.sides[0].deck.unshift('FX', 'FX', 'FX', 'FX', 'FX', 'FX');
    drawCard(g, 0);
    expect(handCodes(g, 0)).toEqual(['FX', 'FX', 'FX', 'FX']);
  });

  it('«ruba» alla pesca: l’Influenza va alla carta in mano', () => {
    const g = table([dr('deck_buff', { side: 'foe', which: 'top', k: 1, what: 'steal', n: 1 })]);
    g.s.sides[0].deck.unshift('FX');
    drawCard(g, 0);
    expect(g.s.sides[0].hand[0].presMod).toBe(1);
    expect(deckModAt(g, 1, 0).p).toBe(-1);
  });

  it('l’avversario scarta quando la peschi; anche a inizio partita (mano iniziale)', () => {
    const fx = [dr('discard_foe', { n: 1, which: 'random' })];
    const g = table(fx);
    addToHand(g, 1, 'D1');
    g.s.sides[0].deck.unshift('FX');
    drawCard(g, 0);
    expect(g.s.sides[1].hand).toHaveLength(0);
    // FX in cima al mazzo: scatta già con la mano iniziale.
    const db = dbWith([...MORE, mk('FX', 1, 2, [dr('charge_next', { n: 1 })])]);
    for (let seed = 1; seed <= 6; seed++) {
      const h = game(db, { decks: [['FX', ...DECK_A.slice(1)], DECK_B], seed });
      const inHand = h.s.sides[0].hand.some((x) => x.code === 'FX');
      if (inHand) expect(h.s.sides[0].chargeNext[1] ?? h.s.sides[0].chargeNext[2]).toBe(1);
    }
  });
});

describe('Scambi col mazzo', () => {
  it('l’ultima carta che hai giocato con una del mazzo che costa uguale o di più', () => {
    const fx = [e('swap_cards', { mode: 'deck_last', pick: 'ge' })];
    expect(text(fx)).toBe(
      "All'arrivo: L'ultima altra carta che hai giocato torna nel tuo mazzo e al suo posto entra una carta a caso del mazzo che costa uguale o di più, senza il suo «All'arrivo».",
    );
    for (let seed = 1; seed <= 5; seed++) {
      const g = table(fx, seed);
      place(g, 0, 0, 'D2').data.played = 1;
      place(g, 0, 2, 'D3').data.played = 1;
      g.s.sides[0].deck = ['N01', 'D4', 'N02', 'D5'];
      play(g);
      const z2 = g.s.units.filter((u) => u.side === 0 && u.zone === 2).map((u) => u.code);
      expect(z2).toHaveLength(1);
      expect(['D4', 'D5']).toContain(z2[0]);
      expect(g.s.sides[0].deck).toContain('D3');
      expect(g.s.units.some((u) => u.code === 'D2')).toBe(true);
    }
  });

  it('questa carta con la prima del mazzo: testo di prima, e la carta entra con le sue modifiche', () => {
    const fx = [e('swap_cards', { mode: 'deck_here' })];
    expect(text(fx)).toBe("All'arrivo: Torna nel tuo mazzo e al suo posto entra la prima carta del mazzo, senza il suo «All'arrivo».");
    const g = table(fx);
    g.s.sides[0].deck.unshift('D4');
    changeDeckCard(g, 0, 0, 0, 3);
    play(g);
    const u = g.s.units.find((x) => x.side === 0 && x.zone === 1)!;
    expect(u.code).toBe('D4');
    expect(u.base).toBe(6 + 3);
    expect(g.s.sides[0].deck).toContain('FX');
  });

  it('la prossima carta che giochi torna nel mazzo e al suo posto entra una carta del mazzo', () => {
    const fx = [e('next_card', { who: 'own', mode: 'deck_swap', scope: 'anywhere', span: 'next' })];
    expect(text(fx)).toBe(
      "All'arrivo: La prossima carta che giochi torna nel mazzo dopo l'arrivo e al suo posto entra una carta a caso del mazzo, senza il suo «All'arrivo».",
    );
    const g = table(fx);
    playTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    g.s.sides[0].hand = [];
    playTurn(g, [[playFromHand(g, 0, 'D2', 0)], []]);
    const z0 = g.s.units.filter((u) => u.side === 0 && u.zone === 0);
    expect(z0).toHaveLength(1);
    expect(z0[0].code).not.toBe('D2');
    expect(g.s.sides[0].deck).toContain('D2');
    // Una volta sola: FX resta dov'era.
    expect(g.s.units.some((u) => u.code === 'FX' && u.zone === 1)).toBe(true);
  });
});

describe('Costo e Influenza nel mazzo', () => {
  it('scambia Costo e Influenza di ogni carta (Costo fino a 9)', () => {
    const fx = [e('deck_values', { how: 'swap' })];
    expect(text(fx)).toBe("All'arrivo: Scambia Costo e Influenza di tutte le carte del tuo mazzo.");
    const g = table(fx);
    g.s.sides[0].deck = ['D1', 'D4', 'D5'];
    changeDeckCard(g, 0, 1, 0, 6);
    play(g);
    const sd = g.s.sides[0];
    const vals = sd.deck.map((c, i) => [c, deckModAt(g, 0, i).c, deckModAt(g, 0, i).p]);
    expect(vals).toEqual([
      ['D1', 1, -1],
      ['D4', 5, -2],
      ['D5', -4, 4],
    ]);
  });

  it('rimescola i Costi: gli stessi valori, in altro ordine', () => {
    const fx = [e('deck_values', { how: 'shuffle_cost' })];
    expect(text(fx)).toBe("All'arrivo: Rimescola i Costi di tutte le carte del tuo mazzo.");
    expect(text([e('deck_values', { how: 'shuffle_pres', which: 'random', k: 3, side: 'foe' })])).toBe(
      "All'arrivo: Rimescola l'Influenza di 3 carte a caso del mazzo dell'avversario.",
    );
    let moved = false;
    for (let seed = 1; seed <= 8; seed++) {
      const g = table(fx, seed);
      g.s.sides[0].deck = ['D1', 'D2', 'D3', 'D4', 'D5'];
      play(g);
      const cost = (c: string) => ({ D1: 1, D2: 2, D3: 3, D4: 4, D5: 5 })[c]!;
      const now = g.s.sides[0].deck.map((c, i) => cost(c) + deckModAt(g, 0, i).c);
      expect(now.slice().sort()).toEqual([1, 2, 3, 4, 5]);
      g.s.sides[0].deck.forEach((_, i) => expect(deckModAt(g, 0, i).p).toBe(0));
      if (now.some((v, i) => v !== i + 1)) moved = true;
    }
    expect(moved).toBe(true);
  });
});

describe('Dalla mano al mazzo', () => {
  it('la prima carta arrivata in mano va in cima, con +3', () => {
    const fx = [e('hand_to_deck', { which: 'first', where: 'top', n: 3 })];
    expect(text(fx)).toBe("All'arrivo: Mette la carta più a sinistra nella tua mano in cima al tuo mazzo, con +3 Influenza.");
    const g = table(fx);
    addToHand(g, 0, 'D1', { created: true });
    addToHand(g, 0, 'D2');
    play(g);
    const sd = g.s.sides[0];
    expect(sd.hand.some((h) => h.code === 'D1')).toBe(false);
    // In cima, poi pescata a inizio turno 2: è tornata in mano con +3.
    const d1 = sd.hand.find((h) => h.code === 'D1');
    if (d1) expect(d1.presMod).toBe(3);
    else {
      expect(sd.deck[0]).toBe('D1');
      expect(deckModAt(g, 0, 0).p).toBe(3);
    }
  });

  it('legata: rimetti una carta, se lo fai crea una carta e +3 all’ultima arrivata', () => {
    const fx = [
      e('hand_to_deck', { which: 'first', where: 'top', n: 3 }),
      { ...e('create', { filter: 'any', n: 1 }), link: 'then' as const },
      { ...e('hand_boost', { which: 'last', amount: 3, dir: 'up', side: 'own' }), link: 'then' as const },
    ];
    expect(validateEffects(fx)).toBeNull();
    const g = table(fx);
    addToHand(g, 0, 'D1');
    g.s.pool = ['D3'];
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    const d3 = g.s.sides[0].hand.find((h) => h.code === 'D3');
    expect(d3?.presMod).toBe(3);
  });
});

describe('Mazzi copiati o scambiati', () => {
  it('il tuo mazzo diventa una copia del mazzo iniziale avversario, con Costo −1', () => {
    const fx = [e('deck_swap', { mode: 'copy_start', costMod: -1 })];
    expect(text(fx)).toBe(
      "All'arrivo: Il tuo mazzo diventa una copia mescolata del mazzo con cui l'avversario ha cominciato la partita, e le sue carte costano 1 in meno.",
    );
    const g = table(fx);
    play(g);
    const sd = g.s.sides[0];
    // 12 carte, meno quella pescata a inizio turno 2.
    expect(sd.deck.length + sd.hand.filter((h) => DECK_B.includes(h.code)).length).toBe(12);
    expect([...sd.deck, ...sd.hand.map((h) => h.code)].filter((c) => DECK_B.includes(c)).sort()).toEqual(DECK_B.slice().sort());
    sd.deck.forEach((_, i) => expect(deckModAt(g, 0, i).c).toBe(-1));
    expect(sd.createdDeck).toHaveLength(sd.deck.length);
  });

  it('scambi i mazzi, con le loro modifiche', () => {
    const fx = [e('deck_swap', { mode: 'swap' })];
    expect(text(fx)).toBe("All'arrivo: Scambi il tuo mazzo con quello dell'avversario.");
    const g = table(fx);
    changeDeckCard(g, 1, 1, 0, 4);
    const mine = g.s.sides[0].deck.slice();
    const theirs = g.s.sides[1].deck.slice();
    play(g);
    expect(g.s.sides[0].deck).toEqual(theirs);
    expect(g.s.sides[1].deck).toEqual(mine);
    expect(deckModAt(g, 0, 1).p).toBe(4);
    expect(deckModAt(g, 1, 1).p).toBe(0);
  });
});

describe('Una carta che si pesca a un turno preciso', () => {
  it('non esce prima del turno 3, e al turno 3 esce per prima', () => {
    const fx = [e('gs_effect', { mode: 'draw_turn', at: 3 })];
    expect(text(fx)).toBe("Inizio partita: Peschi questa carta all'inizio del turno 3, non prima.");
    const db = dbWith([...MORE, mk('FX', 1, 2, fx)]);
    for (let seed = 1; seed <= 8; seed++) {
      const g = game(db, { decks: [['FX', ...DECK_A.slice(1)], DECK_B], seed });
      const has = () => g.s.sides[0].hand.some((h) => h.code === 'FX');
      expect(has()).toBe(false);
      // Anche pescando di più al turno 1 non esce.
      drawCard(g, 0);
      drawCard(g, 0);
      expect(has()).toBe(false);
      g.s.sides[0].hand = [];
      playTurn(g, [[], []]);
      expect(g.s.turn).toBe(2);
      expect(has()).toBe(false);
      playTurn(g, [[], []]);
      expect(g.s.turn).toBe(3);
      expect(has()).toBe(true);
    }
  });
});

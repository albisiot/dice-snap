// Pezzo I: azioni a inizio partita, trasformare carte di un mazzo, Dadi per sempre da un turno, la mano iniziale.
import { describe, expect, it } from 'vitest';
import { changeDeckCard, deckModAt } from '../src/engine/core';
import { cardPlainText, validateEffects, validateSpec } from '../src/engine/effects/compile';
import { GS_ACTIONS, TEMPLATES } from '../src/engine/effects/templates';
import { resolveTurn } from '../src/engine/game';
import type { CardDef, EffectSpec, G } from '../src/engine/types';
import { DECK_A, DECK_B, dbWith, game, mk, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const gs = (template: string, params: Record<string, number | string> = {}) => e(template, params, { on: 'gameStart' });

const MORE: CardDef[] = [mk('D1', 1, 2), mk('D2', 2, 3), mk('D3', 3, 5), mk('D4', 4, 6), mk('D5', 5, 1)];

/** Una partita con FX nel mazzo del lato A (al posto della prima carta vaniglia). */
function withFx(fx: EffectSpec[], seed = 1): G {
  const db = dbWith([...MORE, mk('FX', 1, 2, fx)]);
  return game(db, { decks: [['FX', ...DECK_A.slice(1)], DECK_B], seed });
}
/** Una partita con FX solo da giocare (non nel mazzo). */
function table(fx: EffectSpec[]): G {
  const g = game(dbWith([...MORE, mk('FX', 1, 2, fx)]));
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G) => resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
/** Tutte le copie di un codice fra mano e mazzo del lato A. */
const owned = (g: G, code: string) => g.s.sides[0].deck.filter((c) => c === code).length + g.s.sides[0].hand.filter((h) => h.code === code).length;

describe('Inizio partita: azioni', () => {
  it('solo le azioni su mano, mazzi, Dadi e Imprevisti', () => {
    for (const id of GS_ACTIONS) {
      expect(TEMPLATES[id]?.act, id).toBeTruthy();
      // «Mette in gioco» vuole un rione che non dipenda da questa carta (a inizio partita non è in un rione).
      expect(validateSpec(gs(id, id === 'summon' ? { where: 'random' } : {}))).toBeNull();
    }
    expect(validateSpec(gs('summon', { where: 'here' }))).toMatch(/inizio partita questa carta non è in un rione/);
    expect(validateSpec(gs('give'))).toMatch(/inizio partita/);
    expect(validateSpec(gs('eliminate'))).toMatch(/inizio partita/);
  });

  it('testo e Evento', () => {
    const fx = [gs('create', { filter: 'card', code: 'D3' })];
    expect(cardPlainText(mk('X', 1, 1, fx))).toBe('Inizio partita: Aggiunge alla tua mano «D3».');
    expect(validateEffects([e('draw', { n: 1 }), gs('deck_add', { what: 'pool', n: 2, side: 'own', where: 'shuffle' })], 'event')).toBeNull();
  });

  it('una carta precisa nella mano iniziale', () => {
    const g = withFx([gs('create', { filter: 'card', code: 'D3' })]);
    const d3 = g.s.sides[0].hand.filter((h) => h.code === 'D3');
    expect(d3).toHaveLength(1);
    expect(d3[0].created).toBe(true);
    // 3 carte della mano iniziale, 1 del primo turno, più quella creata.
    expect(g.s.sides[0].hand).toHaveLength(5);
  });

  it('mescola fino a 6 carte nel mazzo', () => {
    const g = withFx([gs('deck_add', { what: 'card', code: 'D1', n: 6, side: 'own', where: 'shuffle' })]);
    expect(owned(g, 'D1')).toBe(6);
    expect(g.s.sides[0].deck.length + g.s.sides[0].hand.length).toBe(12 + 6);
  });

  it('cambia le carte senza effetto del mazzo', () => {
    const g = withFx([gs('deck_buff', { side: 'own', which: 'all', df: 'no_fx', what: 'pres_up', n: 2 })]);
    const sd = g.s.sides[0];
    for (const h of sd.hand) expect(h.presMod, h.code).toBe(h.code === 'FX' ? 0 : 2);
    sd.deck.forEach((c, i) => expect(deckModAt(g, 0, i).p, c).toBe(c === 'FX' ? 0 : 2));
  });

  it('«ruba» a inizio partita: l’Influenza va a questa carta nel mazzo', () => {
    // La carta in cima al mazzo avversario ha 1 di Influenza: se ne ruba 1.
    const g = withFx([gs('deck_buff', { side: 'foe', which: 'top', k: 1, what: 'steal', n: 2 })]);
    const sd = g.s.sides[0];
    const h = sd.hand.find((x) => x.code === 'FX');
    if (h) expect(h.presMod).toBe(1);
    else expect(deckModAt(g, 0, sd.deck.indexOf('FX')).p).toBe(1);
  });

  it('vede gli Imprevisti e non scrive nel registro', () => {
    const g = withFx([gs('reveal', { what: 'threats' }), gs('deck_xform', { side: 'own', which: 'random', k: 2, into: 'self' })]);
    expect(g.s.peeked[0]).toEqual([true, true, true]);
    expect(g.s.sides[0].seen.length).toBeGreaterThanOrEqual(3);
    expect(owned(g, 'FX')).toBe(3);
    expect(g.s.log.some((l) => l.text.includes('trasforma'))).toBe(false);
  });

  it('legati: «se lo fai» a inizio partita', () => {
    const fx = [gs('deck_remove', { side: 'foe', which: 'top', k: 1, how: 'exile' }), { ...gs('charge_perm', { n: 1 }), link: 'then' as const }];
    expect(validateEffects(fx)).toBeNull();
    const g = withFx(fx);
    expect(g.s.sides[1].exiled).toHaveLength(1);
    expect(g.s.sides[0].chargePerm).toBe(1);
    expect(g.s.sides[0].charge).toBe(2);
  });
});

describe('Trasforma carte di un mazzo', () => {
  it('in copie di questa carta (mai questa stessa)', () => {
    const g = table([e('deck_xform', { side: 'own', which: 'random', k: 3, into: 'self' })]);
    const before = g.s.sides[0].deck.length;
    play(g);
    expect(g.s.sides[0].deck.length).toBe(before);
    expect(g.s.sides[0].deck.filter((c) => c === 'FX')).toHaveLength(3);
    expect(g.s.sides[0].createdDeck.filter((c) => c === 'FX')).toHaveLength(3);
    expect(cardPlainText(mk('X', 1, 1, [e('deck_xform', { side: 'own', which: 'random', k: 3, into: 'self' })]))).toBe(
      "All'arrivo: Trasforma 3 carte a caso del tuo mazzo in copie di questa carta.",
    );
  });

  it('in carte della riserva che costano di più, tenendo le modifiche', () => {
    const g = table([e('deck_xform', { side: 'own', which: 'top', k: 1, into: 'up', xn: 2 })]);
    g.s.pool = ['D1', 'D2', 'D3', 'D4'];
    changeDeckCard(g, 0, 0, 0, 5);
    play(g);
    expect(['D3', 'D4']).toContain(g.s.sides[0].deck[0]);
    expect(deckModAt(g, 0, 0).p).toBe(5);
  });

  it('a inizio partita non trasforma sé stessa', () => {
    // FX costa 1 come tutte le vaniglia: «tutte le carte con Costo 1» le prende tutte tranne FX.
    const g = withFx([gs('deck_xform', { side: 'own', which: 'all', df: 'cost_le', dn: 1, into: 'card', code: 'D2' })]);
    expect(owned(g, 'FX')).toBe(1);
    expect(owned(g, 'D2')).toBe(11);
  });

  it('di Costo N: senza carte adatte nella riserva non cambia niente', () => {
    const g = table([e('deck_xform', { side: 'own', which: 'all', into: 'cost', xn: 2 })]);
    g.s.pool = ['D1', 'D3'];
    const before = g.s.sides[0].deck.slice();
    play(g);
    expect(g.s.sides[0].deck).toEqual(before);
  });

  it('una carta precisa nel mazzo avversario, con filtro', () => {
    const g = table([e('deck_xform', { side: 'foe', which: 'all', df: 'cost_eq', dn: 1, into: 'card', code: 'D5' })]);
    play(g);
    expect(new Set(g.s.sides[1].deck)).toEqual(new Set(['D5']));
    expect(cardPlainText(mk('X', 1, 1, [e('deck_xform', { side: 'foe', which: 'all', df: 'cost_eq', dn: 1, into: 'card', code: 'D5' })]))).toBe(
      "All'arrivo: Trasforma tutte le carte con Costo 1 del mazzo dell'avversario in copie di «D5».",
    );
  });

  it('le altre copie dello stesso codice tengono la loro modifica', () => {
    const g = table([e('deck_xform', { side: 'own', which: 'top', k: 1, into: 'card', code: 'D1' })]);
    const sd = g.s.sides[0];
    sd.deck = ['N01', 'D1', 'N02', 'N03'];
    sd.deckMods = {};
    changeDeckCard(g, 0, 1, 0, 7);
    play(g);
    expect(sd.deck.slice(0, 2)).toEqual(['D1', 'D1']);
    expect(deckModAt(g, 0, 0).p).toBe(0);
    expect(deckModAt(g, 0, 1).p).toBe(7);
  });
});

describe('Dadi per sempre da un turno e mano iniziale', () => {
  it('«Dal turno 3, +1 Dado in ogni turno»', () => {
    const fx = [e('gs_effect', { mode: 'perm_from', n: 1, from: 3 })];
    expect(cardPlainText(mk('X', 1, 1, fx))).toMatch(/^Inizio partita: Dal turno 3, \+1 \S+ in ogni turno\.$/);
    const g = withFx(fx);
    const next = g.s.sides[0].chargeNext;
    expect(next[2]).toBeUndefined();
    expect(next[3]).toBe(1);
    expect(next[9]).toBe(1);
    expect(g.s.sides[0].charge).toBe(1);
  });

  it('ricorda la mano iniziale e ne crea le copie', () => {
    const g = table([e('create', { filter: 'opening' })]);
    const opening = g.s.sides[0].opening!;
    expect(opening).toHaveLength(3);
    play(g);
    expect(g.s.sides[0].hand.map((h) => h.code)).toEqual(opening);
    expect(g.s.sides[0].hand.every((h) => h.created)).toBe(true);
    expect(cardPlainText(mk('X', 1, 1, [e('create', { filter: 'opening', costMod: -1 })]))).toBe(
      "All'arrivo: Aggiunge alla tua mano una copia di ogni carta della tua mano iniziale (costano 1 in meno).",
    );
  });
});

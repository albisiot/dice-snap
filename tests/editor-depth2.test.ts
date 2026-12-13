// «Per ogni» su tutte le azioni, azioni sui mazzi, carta precisa, effetti legati.
import { describe, expect, it } from 'vitest';
import { computeBoard, deckModAt, drawCard } from '../src/engine/core';
import { resolveTurn } from '../src/engine/game';
import { cardPlainText, specText, validateEffects, validateSpec } from '../src/engine/effects/compile';
import { TEMPLATE_LIST, TEMPLATES } from '../src/engine/effects/templates';
import { CARDS } from '../src/data/cards';
import type { EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });

/** Carte per i mazzi: Costo e Influenza diversi. */
const DECKS = [
  mk('D1', 1, 2),
  mk('D2', 2, 3),
  mk('D3', 3, 5),
  mk('D4', 4, 6),
  mk('D5', 5, 9),
  mk('E1', 1, 4),
  mk('E2', 3, 7),
  mk('E3', 6, 10),
];

function table(fx: EffectSpec[]) {
  const db = dbWith([mk('FX', 1, 3, fx), mk('CHEAP', 1, 6), mk('COSTLY', 4, 4), ...DECKS]);
  const g = game(db);
  g.s.sides[0].deck = ['D3', 'D1', 'D5', 'D2', 'D4'];
  g.s.sides[1].deck = ['E2', 'E1', 'E3'];
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  place(g, 0, 1, 'N01');
  place(g, 1, 1, 'CHEAP');
  return g;
}
const playFx = (g: G, zone = 1, side: Side = 0) => {
  const p = playFromHand(g, side, 'FX', zone);
  resolveTurn(g, side === 0 ? [[p], []] : [[], [p]]);
};
const presOf = (g: G, code: string, side: Side = 0) => {
  const b = computeBoard(g);
  const u = g.s.units.find((x) => (x.code ?? x.name) === code && x.side === side);
  return u ? b.pres.get(u.uid) : undefined;
};
const handCodes = (g: G, side: Side = 0) => g.s.sides[side].hand.map((h) => h.code);

describe('«per ogni» su tutte le azioni', () => {
  it('ogni azione senza un suo conteggio può ripetersi', () => {
    const acts = TEMPLATE_LIST.filter((t) => t.act && !t.params.some((d) => d.key === 'count'));
    expect(acts.length).toBeGreaterThan(50);
    for (const t of acts) expect(t.params.some((d) => d.key === 'each'), t.id).toBe(true);
    expect(TEMPLATES.gain_per.params.some((d) => d.key === 'each')).toBe(false);
    const max = TEMPLATES.give.params.find((d) => d.key === 'eachMax')!;
    expect(max.showIf!({ each: 'none' })).toBe(false);
    expect(max.showIf!({ each: 'hand' })).toBe(true);
  });

  it('si ripete una volta per ogni carta, con il massimo', () => {
    let g = table([e('give', { target: 'self', amount: 2, each: 'hand' })]);
    hand(g, 0, 'N05');
    hand(g, 0, 'N06');
    hand(g, 0, 'N07');
    playFx(g);
    expect(presOf(g, 'FX')).toBe(3 + 6);
    g = table([e('give', { target: 'self', amount: 2, each: 'hand', eachMax: 2 })]);
    hand(g, 0, 'N05');
    hand(g, 0, 'N06');
    hand(g, 0, 'N07');
    playFx(g);
    expect(presOf(g, 'FX')).toBe(3 + 4);
  });

  it('il testo dice quante volte, anche con la condizione', () => {
    expect(specText(e('draw', { n: 1, each: 'zones_led' })).body).toBe('Peschi una carta, una volta per ogni rione che conduci.');
    expect(specText(e('give', { target: 'self', amount: 1, each: 'played_turn', eachMax: 3, cond: 'winning_here' })).body).toBe(
      'Se stai vincendo questo rione, +1 Influenza a questa carta, una volta per ogni altra carta che hai giocato in questo turno (al massimo 3 volte).',
    );
  });

  it('conteggi nuovi: carte avversarie in mano, mazzo, prima linea', () => {
    let g = table([e('gain_per', { count: 'foe_hand', amount: 1 })]);
    hand(g, 1, 'N05');
    hand(g, 1, 'N06');
    playFx(g);
    expect(presOf(g, 'FX')).toBe(5);
    g = table([e('gain_per', { count: 'deck', amount: 1 })]);
    playFx(g);
    expect(presOf(g, 'FX')).toBe(3 + 5);
  });
});

describe('azioni sui mazzi', () => {
  it('+3 Influenza alla carta in cima: la porta con sé quando la peschi', () => {
    const spec = e('deck_buff', { side: 'own', which: 'top', what: 'pres_up', n: 3 });
    expect(specText(spec).body).toBe('+3 Influenza alla carta in cima al tuo mazzo.');
    const g = table([spec]);
    playFx(g);
    expect(deckModAt(g, 0, 0).p).toBe(3);
    const h = drawCard(g, 0)!;
    expect(h.code).toBe('D3');
    expect(h.presMod).toBe(3);
    expect(g.s.sides[0].deckMods?.D3).toBeUndefined();
  });

  it('−1 Costo alle carte con Costo 4 o più del tuo mazzo, poi Costo a N', () => {
    const g = table([e('deck_buff', { side: 'own', which: 'all', df: 'cost_ge', dn: 4, what: 'cost_down', n: 1 })]);
    playFx(g);
    const sd = g.s.sides[0];
    const mod = (code: string) => deckModAt(g, 0, sd.deck.indexOf(code)).c;
    expect(mod('D5')).toBe(-1);
    expect(mod('D4')).toBe(-1);
    expect(mod('D2')).toBe(0);
    expect(specText(e('deck_buff', { side: 'own', which: 'all', df: 'cost_ge', dn: 4, what: 'cost_down', n: 1 })).body).toBe(
      '−1 Costo a tutte le carte con Costo 4 o più del tuo mazzo.',
    );
    expect(specText(e('deck_buff', { side: 'foe', which: 'cheapest', what: 'set_pres', n: 3 })).body).toBe(
      "Porta a 3 l'Influenza della carta più economica del mazzo dell'avversario.",
    );
  });

  it("ruba Influenza alla carta in cima al mazzo dell'avversario", () => {
    const g = table([e('deck_buff', { side: 'foe', which: 'top', what: 'steal', n: 2 })]);
    playFx(g);
    expect(presOf(g, 'FX')).toBe(5);
    expect(deckModAt(g, 1, g.s.sides[1].deck.indexOf('E2')).p).toBe(-2);
  });

  it('pesca la carta più economica; prende in mano dal mazzo avversario', () => {
    let g = table([e('deck_draw', { side: 'own', which: 'cheapest' })]);
    playFx(g);
    expect(handCodes(g)).toContain('D1');
    expect(g.s.sides[0].deck).not.toContain('D1');
    g = table([e('deck_draw', { side: 'foe', which: 'costliest' })]);
    playFx(g);
    expect(handCodes(g)).toContain('E3');
    expect(g.s.sides[1].deck).not.toContain('E3');
    expect(specText(e('deck_draw', { side: 'foe', which: 'costliest' })).body).toBe("Prendi in mano la carta più costosa del mazzo dell'avversario.");
    expect(specText(e('deck_draw', { side: 'own', which: 'top', k: 2, df: 'cost_le', dn: 2 })).body).toBe('Peschi le prime 2 carte con Costo 2 o meno del tuo mazzo.');
  });

  it('esilia, scarta e sposta carte nel mazzo', () => {
    let g = table([e('deck_remove', { side: 'foe', which: 'cheapest', how: 'exile' })]);
    playFx(g);
    expect(g.s.sides[1].exiled).toContain('E1');
    expect(g.s.sides[1].deck).not.toContain('E1');
    g = table([e('deck_remove', { side: 'own', which: 'costliest', how: 'top' })]);
    playFx(g);
    expect(g.s.sides[0].deck[0]).toBe('D5');
    g = table([e('deck_remove', { side: 'own', which: 'top', how: 'bottom' })]);
    playFx(g);
    expect(g.s.sides[0].deck.at(-1)).toBe('D3');
    g = table([e('deck_remove', { side: 'foe', which: 'top', k: 2, how: 'discard' })]);
    playFx(g);
    expect(g.s.sides[1].discard).toEqual(expect.arrayContaining(['E2', 'E1']));
  });

  it('copia in mano la carta più costosa del mazzo avversario', () => {
    const g = table([e('deck_copy', { side: 'foe', which: 'costliest', costMod: -1 })]);
    playFx(g);
    const h = g.s.sides[0].hand.find((x) => x.code === 'E3');
    expect(h?.created).toBe(true);
    expect(h?.costMod).toBe(-1);
    expect(g.s.sides[1].deck).toContain('E3');
  });

  it('mette in gioco dal mazzo con le modifiche; recluta dal mazzo avversario', () => {
    let g = table([e('deck_buff', { side: 'own', which: 'top', what: 'pres_up', n: 4 }), e('summon', { from: 'deck_top', where: 'here' })]);
    playFx(g);
    expect(presOf(g, 'D3')).toBe(5 + 4);
    g = table([e('summon', { from: 'foe_deck_cheapest', where: 'here' })]);
    playFx(g);
    expect(g.s.units.find((u) => u.code === 'E1')?.side).toBe(0);
  });
});

describe('carta precisa invece che a caso', () => {
  it('crea in mano, mette nel mazzo, mette in gioco, trasforma', () => {
    let g = table([e('create', { n: 2, filter: 'card', code: 'COSTLY' })]);
    playFx(g);
    expect(g.s.sides[0].hand.filter((h) => h.code === 'COSTLY' && h.created).length).toBe(2);
    g = table([e('deck_add', { what: 'card', code: 'COSTLY', n: 1, side: 'foe', where: 'top' })]);
    playFx(g);
    expect(g.s.sides[1].createdDeck).toContain('COSTLY');
    g = table([e('summon', { from: 'card', code: 'COSTLY', where: 'here' })]);
    playFx(g);
    expect(g.s.units.find((u) => u.code === 'COSTLY')?.data.created).toBe(1);
    g = table([e('transform', { target: 'self', into: 'card', code: 'COSTLY' })]);
    playFx(g);
    expect(g.s.units.some((u) => u.code === 'COSTLY' && u.side === 0)).toBe(true);
  });

  it('il testo usa il nome della carta; un codice sconosciuto è rifiutato', () => {
    const v = CARDS.find((c) => c.code === 'V36')!;
    expect(specText(e('create', { n: 1, filter: 'card', code: 'V36' })).body).toBe(`Aggiunge alla tua mano «${v.name}».`);
    expect(specText(e('deck_add', { what: 'card', code: 'V36', n: 2, side: 'foe', where: 'shuffle' })).body).toBe(
      `Mescola 2 copie di «${v.name}» nel mazzo dell'avversario.`,
    );
    expect(validateSpec(e('create', { filter: 'card', code: 'V36' }))).toBeNull();
    expect(validateSpec(e('create', { filter: 'card', code: 'ZZZ' }))).toMatch(/Carta sconosciuta/);
    const code = TEMPLATES.create.params.find((d) => d.key === 'code')!;
    expect(code.showIf!({ filter: 'any' })).toBe(false);
    expect(code.showIf!({ filter: 'card' })).toBe(true);
  });
});

describe('effetti legati', () => {
  it('se lo fai: +2 per ogni carta eliminata', () => {
    const fx = [e('eliminate', { target: 'own_all_here' }), e('gain_per', { count: 'prev_hits', amount: 2 }, { link: 'then' })];
    let g = table(fx);
    place(g, 0, 1, 'N02');
    playFx(g);
    expect(presOf(g, 'FX')).toBe(3 + 4);
    // nessuna carta da eliminare: il «se lo fai» non scatta
    g = table(fx);
    g.s.units = g.s.units.filter((u) => u.code !== 'N01');
    playFx(g);
    expect(presOf(g, 'FX')).toBe(3);
    expect(cardPlainText({ ...CARDS[0], effects: fx })).toBe(
      "All'arrivo: Elimina le tue altre carte qui. Se lo fai, +2 Influenza per ogni carta colpita dall'effetto prima.",
    );
  });

  it('altrimenti: scatta solo se quello prima non ha fatto niente', () => {
    const fx = [e('draw', { n: 1, cond: 'no_foe_here' }), e('give', { target: 'self', amount: 3 }, { link: 'else' })];
    let g = table(fx);
    playFx(g);
    expect(presOf(g, 'FX')).toBe(6);
    g = table(fx);
    g.s.units = g.s.units.filter((u) => u.code !== 'CHEAP');
    playFx(g);
    expect(presOf(g, 'FX')).toBe(3);
    expect(cardPlainText({ ...CARDS[0], effects: fx })).toBe(
      "All'arrivo: Se qui non ci sono carte avversarie, peschi una carta. Altrimenti, +3 Influenza a questa carta.",
    );
  });

  it('oppure: chi gioca sceglie uno dei due', () => {
    const fx = [e('give', { target: 'self', amount: 5 }), e('draw', { n: 2 }, { link: 'or' })];
    let g = table(fx);
    g.decide = [() => 1, () => 1];
    playFx(g);
    expect(presOf(g, 'FX')).toBe(3);
    g = table(fx);
    g.decide = [() => 0, () => 0];
    playFx(g);
    expect(presOf(g, 'FX')).toBe(8);
    expect(cardPlainText({ ...CARDS[0], effects: fx })).toBe("All'arrivo: Scegli: +5 Influenza a questa carta; oppure peschi 2 carte.");
  });

  it('il bot sceglie da solo fra le due strade', () => {
    const g = table([e('take', { target: 'foe_strongest_here', amount: 1 }), e('eliminate', { target: 'foe_strongest_here' }, { link: 'or' })]);
    playFx(g);
    expect(g.s.units.some((u) => u.code === 'CHEAP')).toBe(false);
  });

  it('controlli: niente legame sul primo effetto, stesso momento, solo azioni', () => {
    expect(validateEffects([e('draw', { n: 1 }, { link: 'then' })])).toMatch(/primo effetto/);
    expect(validateEffects([e('draw', { n: 1 }), e('give', { target: 'self', amount: 1 }, { link: 'then', on: 'endTurn' })])).toMatch(/stesso momento/);
    expect(validateEffects([e('o_cond', { amount: 2 }), e('give', { target: 'self', amount: 1 }, { link: 'then' })])).toMatch(/solo due azioni/);
    expect(validateEffects([e('draw', { n: 1 }, { on: 'activate', onCost: 1 }), e('give', { target: 'self', amount: 1 }, { on: 'activate', onCost: 1, link: 'then' })])).toBeNull();
    expect(validateSpec(e('draw', { n: 1 }, { link: 'poi' as never }))).toMatch(/Legame sconosciuto/);
  });

  it('nessun effetto di catalogo cambia', () => {
    for (const c of CARDS) expect(validateEffects(c.effects), c.code).toBeNull();
  });
});

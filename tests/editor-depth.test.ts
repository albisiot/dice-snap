import { describe, expect, it } from 'vitest';
import { computeBoard } from '../src/engine/core';
import { canActivateNow, resolveTurn } from '../src/engine/game';
import { cardPlainText, specText, validateSpec } from '../src/engine/effects/compile';
import { cond, selectTargets } from '../src/engine/effects/helpers';
import { TEMPLATE_LIST, TEMPLATES, triggerLabel } from '../src/engine/effects/templates';
import { CARDS } from '../src/data/cards';
import { CONFIG } from '../src/engine/config';
import type { EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });

/** A: N01 (1) nel rione 2. B nel rione 2: CHEAP (Costo 1, 6) e COSTLY (Costo 4, 4); nel rione 1: MID (Costo 2, 3). */
function table(fx: EffectSpec[], more: ReturnType<typeof mk>[] = []) {
  const db = dbWith([mk('FX', 1, 3, fx), mk('CHEAP', 1, 6), mk('COSTLY', 4, 4), mk('MID', 2, 3), ...more]);
  const g = game(db);
  place(g, 0, 1, 'N01');
  place(g, 1, 1, 'CHEAP');
  place(g, 1, 1, 'COSTLY');
  place(g, 1, 0, 'MID');
  return g;
}
const playFx = (g: G, zone = 1, side: Side = 0, code = 'FX') => {
  const p = playFromHand(g, side, code, zone);
  resolveTurn(g, side === 0 ? [[p], []] : [[], [p]]);
};
const presOf = (g: G, code: string, side: Side) => {
  const b = computeBoard(g);
  const u = g.s.units.find((x) => (x.code ?? x.name) === code && x.side === side);
  return u ? b.pres.get(u.uid) : undefined;
};
const alive = (g: G, code: string) => g.s.units.some((u) => u.code === code);
const zoneOf = (g: G, code: string) => g.s.units.find((u) => u.code === code)?.zone;

describe('testi', () => {
  it('niente più «a la», «di la», «a le»: le preposizioni sono articolate', () => {
    const bad = /\b(a|di|da|su|in) (il|lo|la|i|gli|le)\b|\b(a|di|da|su) l'/;
    for (const c of CARDS) expect(cardPlainText(c), c.code).not.toMatch(bad);
    expect(specText(e('take', { target: 'foe_strongest_here', amount: 2 })).body).toBe('−2 Influenza alla carta avversaria più forte qui.');
    expect(specText(e('give', { target: 'own_all_here', amount: 1 })).body).toBe('+1 Influenza alle tue altre carte qui.');
    expect(specText(e('double', { target: 'own_strongest_here' })).body).toBe("Raddoppia l'Influenza della tua altra carta più forte qui.");
  });

  it('dopo «Se …,» il testo continua in minuscolo', () => {
    expect(specText(e('silence', { target: 'foe_strongest_here', cond: 'winning_here' })).body).toBe(
      "Se stai vincendo questo rione, la carta avversaria più forte qui perde l'effetto.",
    );
    expect(specText(e('discard_foe', { n: 1, which: 'random', cond: 'turn4' })).body).toMatch(/^Dal turno 4 in poi, l'avversario scarta/);
  });
});

describe('filtri sui bersagli', () => {
  it('ogni modello con un bersaglio ha il filtro; il numero compare solo quando serve', () => {
    const withTarget = TEMPLATE_LIST.filter((t) => t.act && t.params.some((d) => d.key === 'target'));
    expect(withTarget.length).toBeGreaterThanOrEqual(18);
    for (const t of withTarget) expect(t.params.some((d) => d.key === 'tf'), t.id).toBe(true);
    const tn = TEMPLATES.give.params.find((d) => d.key === 'tn')!;
    expect(tn.showIf!({ tf: 'none' })).toBe(false);
    expect(tn.showIf!({ tf: 'cost_le' })).toBe(true);
    expect(tn.showIf!({ tf: 'front' })).toBe(false);
  });

  it('Costo N o meno: elimina solo le carte economiche', () => {
    const g = table([e('eliminate', { target: 'foe_all_here', tf: 'cost_le', tn: 2 })]);
    playFx(g);
    expect(alive(g, 'CHEAP')).toBe(false);
    expect(alive(g, 'COSTLY')).toBe(true);
    expect(specText(e('eliminate', { target: 'foe_all_here', tf: 'cost_le', tn: 2 })).body).toBe('Elimina tutte le carte avversarie qui con Costo 2 o meno.');
  });

  it('il filtro vale prima di scegliere la più forte', () => {
    const g = table([e('take', { target: 'foe_strongest_here', amount: 2, tf: 'cost_ge', tn: 3 })]);
    playFx(g);
    expect(presOf(g, 'CHEAP', 1)).toBe(6);
    expect(presOf(g, 'COSTLY', 1)).toBe(2);
  });

  it('prima linea, carte create, Influenza minima', () => {
    let g = table([e('give', { target: 'own_all_here', amount: 2, tf: 'front' })]);
    place(g, 0, 1, 'N02');
    place(g, 0, 1, 'N03'); // terza: seconda linea
    playFx(g);
    expect([presOf(g, 'N01', 0), presOf(g, 'N02', 0), presOf(g, 'N03', 0)]).toEqual([3, 3, 1]);

    g = table([e('give', { target: 'own_all_here', amount: 2, tf: 'created' })]);
    const made = place(g, 0, 1, 'N02');
    made.data.created = 1;
    playFx(g);
    expect([presOf(g, 'N01', 0), presOf(g, 'N02', 0)]).toEqual([1, 3]);

    g = table([e('eliminate', { target: 'foe_all', tf: 'pres_ge', tn: 5 })]);
    playFx(g);
    expect([alive(g, 'CHEAP'), alive(g, 'COSTLY'), alive(g, 'MID')]).toEqual([false, true, true]);
  });

  it('«quella carta» con filtro: la reazione agisce solo sulle carte giuste', () => {
    const fx = [e('give', { target: 'event_unit', amount: 2, tf: 'cost_le', tn: 1 }, { on: 'own_play_here' })];
    expect(specText(fx[0]).body).toBe('+2 Influenza a quella carta, se ha Costo 1 o meno.');
    const g = table(fx, [mk('C3', 3, 2)]);
    place(g, 0, 1, 'FX');
    const p1 = playFromHand(g, 0, 'N05', 1);
    const p2 = playFromHand(g, 0, 'C3', 1);
    resolveTurn(g, [[p1, p2], []]);
    expect(presOf(g, 'N05', 0)).toBe(3);
    expect(presOf(g, 'C3', 0)).toBe(2);
  });

  it('o_buff e o_debuff con filtro', () => {
    const g = table([e('o_debuff', { scope: 'here', amount: 2, tf: 'cost_ge', tn: 3 })]);
    playFx(g);
    expect([presOf(g, 'CHEAP', 1), presOf(g, 'COSTLY', 1)]).toEqual([6, 2]);
    expect(specText(e('o_debuff', { scope: 'here', amount: 2, tf: 'cost_ge', tn: 3 })).body).toBe('Le carte avversarie con Costo 3 o più qui hanno −2 Influenza.');
  });
});

describe('filtro sulla carta degli inneschi', () => {
  it('«Quando l’avversario gioca qui una carta con Costo 4 o più»', () => {
    const spec = e('draw', { n: 1 }, { on: 'foe_play_here', ef: 'cost_ge', en: 4 });
    expect(validateSpec(spec)).toBeNull();
    expect(specText(spec).label).toBe("Quando l'avversario gioca qui una carta con Costo 4 o più");
    const g = table([spec], [mk('BIG4', 4, 5)]);
    place(g, 0, 1, 'FX');
    const before = g.s.sides[0].hand.length;
    resolveTurn(g, [[], [playFromHand(g, 1, 'N20', 1)]]);
    expect(g.s.sides[0].hand.length).toBe(before);
    resolveTurn(g, [[], [playFromHand(g, 1, 'BIG4', 1)]]);
    expect(g.s.sides[0].hand.length).toBe(before + 1);
  });

  it('il filtro vale anche per le carte pescate (dal Costo scritto)', () => {
    expect(triggerLabel('own_draw', 'cost_le', 2)).toBe('Quando peschi una carta con Costo 2 o meno');
  });

  it('controlli: niente filtro sugli inneschi senza carta, niente filtri sconosciuti', () => {
    expect(validateSpec(e('draw', { n: 1 }, { on: 'self_moved', ef: 'cost_le', en: 2 }))).toMatch(/solo per le reazioni/);
    expect(validateSpec(e('draw', { n: 1 }, { on: 'own_play_here', ef: 'boh', en: 2 }))).toMatch(/sconosciuto/);
    expect(validateSpec(e('draw', { n: 1 }, { on: 'own_play_here', ef: 'cost_le', en: 40 }))).toMatch(/da 0 a 12/);
    expect(validateSpec(e('draw', { n: 1 }, { on: 'own_play_here' }))).toBeNull();
  });
});

describe('condizione su ogni effetto', () => {
  it('i modelli d’azione, «Sempre» e «Fine partita» senza condizione ora ce l’hanno', () => {
    // «Spostabile» ha una sua condizione («Spostabile (se è in prima linea)»).
    for (const id of ['double', 'create', 'transform', 'copy_fx', 'fuse', 'o_buff', 'o_debuff', 'o_lock', 'ge_mode', 'move_own', 'movable'])
      expect(TEMPLATES[id].params.some((d) => d.key === 'cond'), id).toBe(true);
    for (const id of ['o_nullify', 'o_cap', 'survive', 'untouchable', 'h_cost_per']) expect(TEMPLATES[id].params.some((d) => d.key === 'cond'), id).toBe(true);
    for (const id of ['large', 'objective', 'gs_effect']) expect(TEMPLATES[id].params.some((d) => d.key === 'cond'), id).toBe(false);
  });

  it('All’arrivo: raddoppia solo se qui non ci sono carte avversarie', () => {
    let g = table([e('double', { target: 'self', cond: 'no_foe_here' })]);
    playFx(g, 1);
    expect(presOf(g, 'FX', 0)).toBe(3);
    g = table([e('double', { target: 'self', cond: 'no_foe_here' })]);
    playFx(g, 2);
    expect(presOf(g, 'FX', 0)).toBe(6);
    expect(specText(e('double', { target: 'self', cond: 'no_foe_here' })).body).toBe("Se qui non ci sono carte avversarie, raddoppia l'Influenza di questa carta.");
  });

  it('Sempre: il rinforzo vale solo mentre la condizione è vera', () => {
    const g = table([e('o_buff', { scope: 'here', amount: 3, filter: 'all', cond: 'only_card' })]);
    playFx(g, 2);
    place(g, 0, 2, 'N02');
    expect(presOf(g, 'N02', 0)).toBe(1); // non è più la tua unica carta qui
    const g2 = table([e('o_buff', { scope: 'here', amount: 3, filter: 'all', cond: 'foe_more_here' })]);
    playFx(g2, 1); // qui: A ha N01 + FX, B ha CHEAP + COSTLY → non di più
    expect(presOf(g2, 'N01', 0)).toBe(1);
    place(g2, 1, 1, 'N20');
    expect(presOf(g2, 'N01', 0)).toBe(4);
  });

  it('Attiva con condizione: si può attivare solo quando è vera', () => {
    const g = table([e('draw', { n: 1, cond: 'hand_empty' }, { on: 'activate', onCost: 0, onEach: true })]);
    const u = place(g, 0, 1, 'FX');
    u.arrivedTurn = g.s.turn - 1;
    expect(canActivateNow(g, u)).toBe(false);
    g.s.sides[0].hand = [];
    expect(canActivateNow(g, u)).toBe(true);
  });

  it('le condizioni nuove', () => {
    const g = table([]);
    const u = place(g, 0, 2, 'FX');
    const sd = g.s.sides[0];
    sd.hand = [];
    expect([cond(g, u, 'hand_empty'), cond(g, u, 'hand_max1'), cond(g, u, 'hand_full')]).toEqual([true, true, false]);
    while (sd.hand.length < CONFIG.handLimit) hand(g, 0, 'N02');
    expect(cond(g, u, 'hand_full')).toBe(true);
    expect(cond(g, u, 'foe_hand_more')).toBe(false);
    sd.spent = 3;
    sd.leftover = 0;
    expect(cond(g, u, 'spent_all')).toBe(true);
    sd.leftover = 1;
    expect(cond(g, u, 'spent_all')).toBe(false);
    sd.playedZones = [2];
    expect([cond(g, u, 'played_alone'), cond(g, u, 'played_3')]).toEqual([true, false]);
    sd.playedZones = [0, 1, 2];
    expect(cond(g, u, 'played_3')).toBe(true);
    expect(cond(g, u, 'empty_zone')).toBe(true); // nel rione 1 A non ha carte
    g.s.turn = 2;
    expect([cond(g, u, 'turn_even'), cond(g, u, 'turn_odd')]).toEqual([true, false]);
    u.bonus = 2;
    expect(cond(g, u, 'self_boosted')).toBe(true);
    expect(cond(g, u, 'created_here')).toBe(false);
    place(g, 0, 2, 'N03').data.created = 1;
    expect(cond(g, u, 'created_here')).toBe(true);
    expect(cond(g, u, 'discarded_any')).toBe(false);
    sd.discarded = 1;
    expect(cond(g, u, 'discarded_any')).toBe(true);
  });
});

describe('nuovi bersagli', () => {
  it('più economica, più costosa, ultima arrivata, negli altri rioni, di chiunque', () => {
    const g = table([]);
    const fx = place(g, 0, 1, 'FX');
    const names = (key: string) => selectTargets(g, fx, key).map((u) => u.code);
    expect(names('foe_cheapest_here')).toEqual(['CHEAP']);
    expect(names('foe_costliest_here')).toEqual(['COSTLY']);
    expect(names('foe_costliest_any')).toEqual(['COSTLY']);
    expect(names('foe_last')).toEqual(['MID']);
    expect(names('foe_all_others')).toEqual(['MID']);
    expect(names('foe_strongest_else')).toEqual(['MID']);
    expect(names('any_weakest_here')).toEqual(['N01']);
    expect(names('all_any').sort()).toEqual(['CHEAP', 'COSTLY', 'MID', 'N01']);
    expect(names('own_last')).toEqual(['N01']);
    place(g, 0, 0, 'N02');
    expect(names('own_weakest_else')).toEqual(['N02']);
    expect(names('foe_all_here|cost_le:1')).toEqual(['CHEAP']);
  });

  it('elimina anche le tue altre carte qui', () => {
    const g = table([e('eliminate', { target: 'own_all_here' })]);
    playFx(g);
    expect(alive(g, 'N01')).toBe(false);
    expect(alive(g, 'CHEAP')).toBe(true);
  });
});

describe('destinazioni', () => {
  it('Si sposta: al centro, a sinistra, a destra, dove hai meno Influenza, dove ci sono meno carte', () => {
    const at = (dest: string, from: number, setup?: (g: G) => void) => {
      const g = table([e('move_self', { dest })]);
      setup?.(g);
      playFx(g, from);
      return zoneOf(g, 'FX');
    };
    expect(at('center', 0)).toBe(1);
    expect(at('left', 1)).toBe(0);
    expect(at('right', 1)).toBe(2);
    expect(at('right', 2)).toBe(2); // niente rione a destra: resta
    expect(at('weakest', 1, (g) => place(g, 0, 0, 'N02'))).toBe(2);
    expect(at('emptiest', 0)).toBe(2);
  });

  it('Sposta una carta avversaria nel rione alla sua destra', () => {
    const g = table([e('move_foe', { target: 'foe_strongest_here', dest: 'right' })]);
    playFx(g);
    expect(zoneOf(g, 'CHEAP')).toBe(2);
    expect(specText(e('move_foe', { target: 'foe_strongest_here', dest: 'right' })).body).toBe('Sposta la carta avversaria più forte qui di un rione a destra.');
  });
});

describe('compatibilità', () => {
  it('le carte del catalogo restano valide e i vecchi effetti senza filtro funzionano come prima', () => {
    for (const c of CARDS) for (const s of c.effects) expect(validateSpec(s), `${c.code} ${s.template}`).toBeNull();
    expect(validateSpec(e('eliminate', { target: 'foe_weakest_here' }))).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { cloneG, computeBoard, discardFromHand, drawCard, findUnit } from '../src/engine/core';
import { cardPlainText, fitParams, specText, validateEffects, validateSpec, withDefaults } from '../src/engine/effects/compile';
import { DRAW_ACTIONS, GS_ACTIONS, OFF_MOMENTS, OFF_NEVER, OFF_ZONES, ON_MOMENTS, TEMPLATE_LIST, TEMPLATES } from '../src/engine/effects/templates';
import { forcedModes, playTurn, resolveTurn, startTurn, validatePlays, zoneBlock, playCost } from '../src/engine/game';
import { buildView } from '../src/engine/view';
import type { EffectSpec, Play } from '../src/engine/types';
import { DECK_A, dbWith, game, hand, mk, place, playFromHand } from './helpers';

const none: [Play[], Play[]] = [[], []];
const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });

/** Gioca una carta con l'effetto dato nel rione 1, con qualche carta intorno, e restituisce la partita. */
function run(effects: EffectSpec[], opts: { zone?: number; setup?: (g: ReturnType<typeof game>) => void } = {}) {
  const db = dbWith([mk('FX', 1, 3, effects), mk('BIG', 1, 6), mk('MID', 1, 4)]);
  const g = game(db);
  place(g, 0, 1, 'N01');
  place(g, 1, 1, 'BIG');
  place(g, 1, 1, 'N13');
  place(g, 1, 0, 'MID');
  opts.setup?.(g);
  const p = playFromHand(g, 0, 'FX', opts.zone ?? 1);
  resolveTurn(g, [[p], []]);
  return g;
}

const pres = (g: ReturnType<typeof game>, name: string, side = 1) => {
  const b = computeBoard(g);
  const u = g.s.units.find((x) => x.name === name && x.side === side);
  return u ? b.pres.get(u.uid) : undefined;
};

describe('ogni modello funziona in una partita vera', () => {
  for (const t of TEMPLATE_LIST) {
    it(`${t.id} — valori predefiniti`, () => {
      const spec = e(t.id, {});
      expect(validateSpec(spec)).toBeNull();
      const effects = t.id === 'objective' || !t.act ? [spec] : [spec];
      const g = run(effects);
      // Finisce la partita senza errori.
      while (g.s.phase !== 'over') playTurn(g, none);
      expect(g.s.result).not.toBeNull();
      expect(specText(spec).body).not.toMatch(/undefined|NaN/);
    });
    if (t.act) {
      it(`${t.id} — in tutti i momenti alternativi`, () => {
        for (const m of ON_MOMENTS) {
          // «Mette in gioco» a inizio partita e alla pesca vuole un rione che non dipenda da questa carta.
          const loose = t.id === 'summon' && (m.v === 'gameStart' || m.v === 'draw');
          const off = OFF_MOMENTS.includes(m.v);
          const first = e(t.id, loose ? { where: 'random' } : {}, { on: m.v, onCost: m.v === 'activate' ? 1 : undefined, ...(m.v === 'hidden' ? { hw: 'own_play', hp: 'both' } : {}) });
          // Fuori dal tabellone «qui» e «questa carta» non valgono: si parte dalla prima scelta che va bene.
          const spec = off ? fitParams(first) : first;
          // A inizio partita solo le azioni su mano, mazzi, Dadi e Imprevisti.
          if (m.v === 'gameStart' && !GS_ACTIONS.includes(t.id)) {
            expect(validateSpec(spec)).toMatch(/inizio partita/);
            continue;
          }
          // Alcune azioni hanno bisogno della carta in gioco: in mano, nel mazzo e negli scarti non valgono mai.
          if (off && OFF_NEVER.includes(t.id) && !OFF_ZONES.includes(t.id) && !(m.v === 'draw' && DRAW_ACTIONS.includes(t.id))) {
            expect(validateSpec(spec)).toMatch(/questa carta non è in gioco/);
            continue;
          }
          expect(validateSpec(spec)).toBeNull();
          const db = dbWith([mk('FX', 1, 3, [spec]), mk('BIG', 1, 6)]);
          const g = game(db);
          place(g, 1, 1, 'BIG');
          const p = playFromHand(g, 0, 'FX', 1);
          playTurn(g, [[p], []]);
          const u = g.s.units.find((x) => x.code === 'FX');
          let guard = 0;
          while (g.s.phase !== 'over' && guard++ < 10) {
            const acts = u && m.v === 'activate' && findUnit(g, u.uid) ? [u.uid] : [];
            g.s.sides[0].charge = 9;
            g.s.sides[0].hand = g.s.sides[0].hand.slice(0, 5);
            const q = playFromHand(g, 0, 'N25', 2);
            const ok = !validatePlays(g, 0, [q], acts);
            playTurn(g, [ok ? [q] : [], []], [ok ? acts : [], []]);
            g.s.sides[0].hand = g.s.sides[0].hand.filter((h) => h.code !== 'N25');
            // Fuori dal tabellone: una copia pescata, una scartata e una che resta in mano.
            if (off && (g.s.phase as string) !== 'over') {
              g.s.sides[0].deck.unshift('FX');
              drawCard(g, 0);
              const h = g.s.sides[0].hand.find((x) => x.code === 'FX');
              if (h && m.v === 'discard') discardFromHand(g, 0, h.hid, 0);
              expect(g.s.units.every((x) => x.zone >= 0 && x.zone <= 2)).toBe(true);
            }
          }
          expect(g.s.phase).toBe('over');
        }
      });
    }
  }
});

describe('effetti principali', () => {
  it('Dà e Toglie Influenza', () => {
    let g = run([e('give', { target: 'own_all_here', amount: 2 })]);
    expect(pres(g, 'N01', 0)).toBe(3);
    g = run([e('take', { target: 'foe_strongest_here', amount: 2 })]);
    expect(pres(g, 'BIG')).toBe(4);
  });

  it('Elimina rispetta il limite di Influenza', () => {
    let g = run([e('eliminate', { target: 'foe_strongest_here', maxPres: 0 })]);
    expect(pres(g, 'BIG')).toBeUndefined();
    g = run([e('eliminate', { target: 'foe_strongest_here', maxPres: 3 })]);
    expect(pres(g, 'BIG')).toBe(6);
    expect(pres(g, 'N13')).toBeUndefined();
    expect(g.s.sides[1].eliminated).toContain('N13');
  });

  it('Sposta, Rimanda in mano, Porta dalla tua parte, Toglie l’effetto', () => {
    let g = run([e('move_foe', { target: 'foe_strongest_here', dest: 'random' })]);
    expect(g.s.units.find((u) => u.code === 'BIG')!.zone).not.toBe(1);
    g = run([e('bounce', { target: 'foe_strongest_here' })]);
    expect(g.s.sides[1].hand.some((h) => h.code === 'BIG')).toBe(true);
    g = run([e('steal', { target: 'foe_weakest_here', maxPres: 0 })]);
    expect(g.s.units.find((u) => u.code === 'N13')!.side).toBe(0);
    g = run([e('silence', { target: 'foe_strongest_here' })]);
    expect(g.s.units.find((u) => u.code === 'BIG')!.silenced).toBe(true);
  });

  it('Pesca, Dadi del prossimo turno, Dadi per sempre', () => {
    let g = run([e('draw', { n: 2 })]);
    expect(g.s.sides[0].hand.length).toBe(4 + 2);
    g = run([e('charge_next', { n: 2 })]);
    playTurn(g, none);
    // resolveTurn già fatto nel turno 1; playTurn ha risolto il 2 e iniziato il 3.
    g = run([e('charge_next', { n: 2 })]);
    g.s.phase === 'plan' && g.s.turn === 1;
    const g2 = run([e('charge_perm', { n: 1 })]);
    expect(g2.s.sides[0].chargePerm).toBe(1);
  });

  it('Pedine: occupano un posto e hanno solo nome e Influenza', () => {
    const g = run([e('tokens', { n: 2, pres: 3, where: 'others', side: 'own', name: 'Gregario' })]);
    const toks = g.s.units.filter((u) => !u.code);
    expect(toks.length).toBe(4);
    expect(toks.every((u) => u.zone !== 1 && u.base === 3)).toBe(true);
  });

  it('Sempre: Rinforza le tue carte, Indebolisce le avversarie, a una condizione, per ogni…', () => {
    let g = run([e('o_buff', { scope: 'here', amount: 2, filter: 'all' })]);
    expect(pres(g, 'N01', 0)).toBe(3);
    g = run([e('o_debuff', { scope: 'here', amount: 1 })]);
    expect(pres(g, 'BIG')).toBe(5);
    g = run([e('o_cond', { amount: 4, cond: 'foe_here' })]);
    expect(pres(g, 'FX', 0)).toBe(7);
    g = run([e('o_per', { count: 'foe_here', amount: 2, cap: 3 })]);
    expect(pres(g, 'FX', 0)).toBe(6);
  });

  it('I «Sempre» leggono solo le Influenze base (due carte non si inseguono)', () => {
    const db = dbWith([mk('W1', 1, 1, [e('o_cond', { amount: 5, cond: 'winning_here' })])]);
    const g = game(db);
    place(g, 0, 0, 'W1');
    place(g, 1, 0, 'W1');
    const b = computeBoard(g);
    expect(b.totals[0]).toEqual([1, 1]);
  });

  it('Protegge da perdite ed eliminazione', () => {
    const db = dbWith([
      mk('SHD', 1, 1, [e('o_protect', { who: 'own_here', from: 'all' })]),
      mk('KIL', 1, 1, [e('eliminate', { target: 'foe_strongest_here' })]),
      mk('HIT', 1, 1, [e('take', { target: 'foe_all_here', amount: 3 })]),
      mk('BIG', 1, 6),
    ]);
    const g = game(db);
    place(g, 0, 0, 'SHD');
    place(g, 0, 0, 'BIG');
    const p1 = playFromHand(g, 1, 'KIL', 0);
    const p2 = playFromHand(g, 1, 'HIT', 0);
    resolveTurn(g, [[], [p1, p2]]);
    expect(g.s.units.filter((u) => u.side === 0).length).toBe(2);
    expect(pres(g, 'BIG', 0)).toBe(6);
  });

  it('Chiude il rione all’avversario e Sconto sulle carte', () => {
    const db = dbWith([mk('LCK', 1, 1, [e('o_lock', { maxCost: 0, moves: 'no' })]), mk('CHP', 1, 1, [e('o_cost', { side: 'own', delta: -1, scope: 'all' })]), mk('X3', 3, 5)]);
    const g = game(db);
    place(g, 1, 0, 'LCK');
    expect(zoneBlock(g, 0, 0, 'N01')).toMatch(/impedisce/);
    expect(zoneBlock(g, 0, 1, 'N01')).toBeNull();
    place(g, 0, 2, 'CHP');
    const h = hand(g, 0, 'X3');
    expect(playCost(g, 0, h, 1)).toBe(2);
  });

  it('Cambia la prossima carta: Influenza 0 per la prossima carta avversaria qui', () => {
    const db = dbWith([mk('ZER', 1, 1, [e('next_card', { who: 'foe', mode: 'zero', scope: 'here', span: 'next' })]), mk('BIG', 1, 6)]);
    const g = game(db);
    const p = playFromHand(g, 0, 'ZER', 0);
    playTurn(g, [[p], []]);
    const q = playFromHand(g, 1, 'BIG', 0);
    resolveTurn(g, [[], [q]]);
    expect(pres(g, 'BIG')).toBe(0);
  });

  it('Obiettivo con ricompensa, una volta per partita, e «solo dopo l’obiettivo»', () => {
    const db = dbWith([
      mk('OBJ', 1, 1, [
        e('objective', { goal: 'units_n', n: 3, reward: 'charge_perm', amount: 1 }),
        e('o_cond', { amount: 5, cond: 'always' }, { after: 'objective' }),
      ]),
    ]);
    const g = game(db);
    const p = playFromHand(g, 0, 'OBJ', 0);
    resolveTurn(g, [[p], []]);
    expect(g.s.sides[0].objDone).toEqual([]);
    expect(pres(g, 'OBJ', 0)).toBe(1);
    place(g, 0, 1, 'N01');
    place(g, 0, 2, 'N02');
    playTurn(g, none);
    expect(g.s.sides[0].objDone).toEqual(['OBJ']);
    expect(g.s.sides[0].chargePerm).toBe(1);
    expect(pres(g, 'OBJ', 0)).toBe(6);
    playTurn(g, none);
    expect(g.s.sides[0].chargePerm).toBe(1);
  });

  it('Distrugge questo rione: nessuno lo vince, anche le carte protette sono eliminate', () => {
    const g = run([e('destroy_zone', {})]);
    expect(g.s.zones[1].destroyed).toBe(true);
    expect(g.s.units.filter((u) => u.zone === 1).length).toBe(0);
    expect(computeBoard(g).leader[1]).toBeNull();
  });

  it('Allunga la partita fino a 9 turni al massimo', () => {
    const g = run([e('extend', { delta: 'plus' })]);
    expect(g.s.lastTurn).toBe(7);
  });

  it('Fine partita: raddoppio', () => {
    const db = dbWith([mk('END', 1, 4, [e('ge_mode', { mode: 'double' })])]);
    const g = game(db);
    place(g, 0, 0, 'END');
    while (g.s.phase !== 'over') playTurn(g, none);
    expect(g.s.result!.totals[0][0]).toBe(8);
  });

  it('Attiva: una volta per partita, dal turno dopo l’arrivo, pagando Dadi', () => {
    const db = dbWith([mk('ACT', 1, 1, [e('give', { target: 'self', amount: 3 }, { on: 'activate', onCost: 1 })])]);
    const g = game(db);
    const p = playFromHand(g, 0, 'ACT', 0);
    const u0 = (resolveTurn(g, [[p], []]), g.s.units.find((u) => u.code === 'ACT')!);
    expect(validatePlays(g, 0, [], [u0.uid])).not.toBeNull();
    playTurn(g, none);
    g.s.sides[0].charge = 2;
    expect(validatePlays(g, 0, [], [u0.uid])).toBeNull();
    playTurn(g, [[], []], [[u0.uid], []]);
    expect(pres(g, 'ACT', 0)).toBe(4);
    expect(validatePlays(g, 0, [], [u0.uid])).not.toBeNull();
  });

  it('Reazione: «Quando l’avversario gioca una carta qui» colpisce quella carta', () => {
    const db = dbWith([mk('HUN', 1, 1, [e('take', { target: 'event_unit', amount: 2 }, { on: 'foe_play_here' })]), mk('BIG', 1, 6)]);
    const g = game(db);
    place(g, 0, 0, 'HUN');
    const q = playFromHand(g, 1, 'BIG', 0);
    resolveTurn(g, [[], [q]]);
    expect(pres(g, 'BIG')).toBe(4);
  });

  it('In mano: Costa meno per ogni…; Si gioca solo nel rione centrale', () => {
    const db = dbWith([mk('CPR', 4, 4, [e('h_cost_per', { count: 'foe_any', per: -1 })]), mk('CEN', 1, 3, [e('h_play_only', { zones: 'center', fromTurn: 1 })])]);
    const g = game(db);
    place(g, 1, 0, 'N13');
    place(g, 1, 1, 'N14');
    const h = hand(g, 0, 'CPR');
    expect(playCost(g, 0, h, 0)).toBe(2);
    expect(zoneBlock(g, 0, 0, 'CEN')).not.toBeNull();
    expect(zoneBlock(g, 0, 1, 'CEN')).toBeNull();
  });

  it('Inizio partita: parte nella mano iniziale', () => {
    const db = dbWith([mk('GSH', 1, 1, [e('gs_in_hand', {})])]);
    for (let seed = 1; seed < 10; seed++) {
      const g = game(db, { seed, decks: [[...DECK_A.slice(0, 11), 'GSH'], dbWith().cards ? Object.keys(dbWith().cards).slice(12, 24) : []] });
      expect(g.s.sides[0].hand.some((h) => h.code === 'GSH')).toBe(true);
    }
  });
});

describe('giocate obbligate e segni sulla mano avversaria', () => {
  /** Il lato A gioca FX nel turno 1; il lato B riceve il segno per il turno 2. */
  function forced(mode: string) {
    const db = dbWith([mk('FX', 1, 3, [e('force_play', { mode })])]);
    const g = game(db);
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    startTurn(g);
    return g;
  }
  const foeUnits = (g: ReturnType<typeof game>) => g.s.units.filter((u) => u.side === 1);

  it('Veleno: la carta in mano perde Influenza a ogni fine turno, mai sotto 0', () => {
    const db = dbWith([mk('FX', 1, 3, [e('poison', { which: 'costly', amount: 2 })]), mk('PRICY', 3, 5)]);
    const g = game(db);
    const target = hand(g, 1, 'PRICY');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    const hc = () => g.s.sides[1].hand.find((h) => h.hid === target.hid)!;
    expect(hc().poison).toBe(2);
    expect(hc().presMod).toBe(-2);
    startTurn(g);
    playTurn(g, none);
    expect(hc().presMod).toBe(-4);
    playTurn(g, none);
    expect(hc().presMod).toBe(-5);
    expect(buildView(g, 1).hand.find((h) => h.hid === target.hid)!.poison).toBe(2);
    g.s.sides[1].charge = 9;
    resolveTurn(g, [[], [{ hid: target.hid, zone: 2 }]]);
    const u = g.s.units.find((x) => x.code === 'PRICY')!;
    expect(computeBoard(g).pres.get(u.uid)).toBe(0);
  });

  it('Condanna: la carta non giocata entro il turno dopo viene scartata', () => {
    const db = dbWith([mk('FX', 1, 3, [e('doom', { which: 'costly' })]), mk('PRICY', 3, 5)]);
    const g = game(db);
    const target = hand(g, 1, 'PRICY');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    expect(g.s.sides[1].hand.find((h) => h.hid === target.hid)!.doomTurn).toBe(2);
    startTurn(g);
    resolveTurn(g, none);
    expect(g.s.sides[1].hand.some((h) => h.hid === target.hid)).toBe(false);
    expect(g.s.sides[1].discard).toContain('PRICY');
  });

  it('Condanna: se la giochi in tempo resta in gioco', () => {
    const db = dbWith([mk('FX', 1, 3, [e('doom', { which: 'costly' })]), mk('PRICY', 2, 5)]);
    const g = game(db);
    const target = hand(g, 1, 'PRICY');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    startTurn(g);
    resolveTurn(g, [[], [{ hid: target.hid, zone: 0 }]]);
    expect(g.s.units.some((u) => u.code === 'PRICY')).toBe(true);
    expect(g.s.sides[1].discard).not.toContain('PRICY');
  });

  it('Giocate obbligate «a caso»: le carte le sceglie il gioco, sempre uguali con lo stesso seme', () => {
    const g = forced('random');
    expect(forcedModes(g, 1)).toEqual(['random']);
    expect(forcedModes(g, 0)).toEqual([]);
    expect(buildView(g, 0).foeForced).toEqual(['random']);
    const before = foeUnits(g).length;
    const a = cloneG(g, { quiet: true });
    const b = cloneG(g, { quiet: true });
    resolveTurn(a, none);
    resolveTurn(b, none);
    expect(foeUnits(a).length).toBe(before + 2); // 2 Dadi, carte da 1
    expect(foeUnits(a).map((u) => [u.code, u.zone])).toEqual(foeUnits(b).map((u) => [u.code, u.zone]));
  });

  it('Giocate obbligate «almeno una carta»: se non giochi niente, ne gioca una il caso', () => {
    const g = forced('must');
    const before = foeUnits(g).length;
    const a = cloneG(g, { quiet: true });
    resolveTurn(a, none);
    expect(foeUnits(a).length).toBe(before + 1);
    const b = cloneG(g, { quiet: true });
    const h = b.s.sides[1].hand[0];
    resolveTurn(b, [[], [{ hid: h.hid, zone: 2 }]]);
    expect(foeUnits(b).length).toBe(before + 1);
    expect(foeUnits(b).find((u) => u.code === h.code)!.zone).toBe(2);
  });

  it('Giocate obbligate «prima carta altrove»: la prima carta va in un altro rione, la seconda resta', () => {
    const g = forced('elsewhere');
    const [h1, h2] = g.s.sides[1].hand;
    resolveTurn(g, [[], [{ hid: h1.hid, zone: 0 }, { hid: h2.hid, zone: 0 }]]);
    const zoneOf = (code: string) => g.s.units.find((u) => u.side === 1 && u.code === code)!.zone;
    expect(zoneOf(h1.code)).not.toBe(0);
    expect(zoneOf(h2.code)).toBe(0);
  });

  it('Marchio: quando l’avversario gioca la carta marchiata, chi l’ha marchiata raddoppia la sua Influenza', () => {
    const db = dbWith([mk('FX', 1, 3, [e('brand', { which: 'strong' })]), mk('BIGH', 1, 6)]);
    const g = game(db);
    const target = hand(g, 1, 'BIGH');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    startTurn(g);
    const fx = g.s.units.find((u) => u.code === 'FX')!;
    expect(computeBoard(g).pres.get(fx.uid)).toBe(3);
    expect(buildView(g, 1).hand.find((h) => h.hid === target.hid)!.brandedBy).toEqual(['FX']);
    const quiet = cloneG(g, { quiet: true });
    resolveTurn(quiet, none); // senza giocarla non succede niente
    expect(computeBoard(quiet).pres.get(fx.uid)).toBe(3);
    resolveTurn(g, [[], [{ hid: target.hid, zone: 0 }]]);
    expect(computeBoard(g).pres.get(fx.uid)).toBe(6);
  });

  it('Marchio: se chi ha marchiato non è più in gioco, non succede niente', () => {
    const db = dbWith([mk('FX', 1, 3, [e('brand', { which: 'strong' })]), mk('BIGH', 1, 6)]);
    const g = game(db);
    const target = hand(g, 1, 'BIGH');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    startTurn(g);
    g.s.units = g.s.units.filter((u) => u.code !== 'FX');
    expect(() => resolveTurn(g, [[], [{ hid: target.hid, zone: 0 }]])).not.toThrow();
    expect(buildView(g, 1).zones[0].units[1].some((u) => u.code === 'BIGH')).toBe(true);
  });

  it('Doppio: segna solo carte con «Sempre» e, giocata, il suo «Sempre» conta doppio', () => {
    const db = dbWith([mk('FX', 1, 3, [e('double_mark', { which: 'strong' })]), mk('OG', 1, 2, [e('o_cond', { amount: 2, cond: 'always' })]), mk('BIGH', 1, 6)]);
    const g = game(db);
    const og = hand(g, 0, 'OG');
    const big = hand(g, 0, 'BIGH');
    resolveTurn(g, [[playFromHand(g, 0, 'FX', 1)], []]);
    expect(g.s.sides[0].hand.find((h) => h.hid === og.hid)!.doubled).toBe(true);
    expect(g.s.sides[0].hand.find((h) => h.hid === big.hid)!.doubled).toBeUndefined();
    startTurn(g);
    g.s.sides[0].charge = 9;
    resolveTurn(g, [[{ hid: og.hid, zone: 2 }], []]);
    const u = g.s.units.find((x) => x.code === 'OG')!;
    expect(computeBoard(g).pres.get(u.uid)).toBe(2 + 4);
    expect(buildView(g, 0).zones[2].units[0].find((x) => x.uid === u.uid)!.doubled).toBe(true);
  });

  it('i segni valgono solo per il turno indicato', () => {
    const g = forced('random');
    playTurn(g, none);
    expect(forcedModes(g, 1)).toEqual([]);
  });
});

describe('controllo dei limiti', () => {
  it('rifiuta modelli sconosciuti, parametri sconosciuti e valori fuori limite', () => {
    expect(validateSpec(e('nope'))).toMatch(/sconosciuto/);
    expect(validateSpec(e('give', { amount: 99 }))).toMatch(/fra/);
    expect(validateSpec(e('give', { amount: 2.5 }))).toMatch(/intero/);
    expect(validateSpec(e('give', { target: 'tutti' }))).toMatch(/ammesso/);
    expect(validateSpec(e('give', { foo: 1 }))).toMatch(/sconosciuto/);
    expect(validateSpec(e('o_buff', {}, { on: 'endTurn' }))).toMatch(/altri momenti/);
    expect(validateSpec(e('give', {}, { on: 'boh' }))).toMatch(/sconosciuto/);
    expect(validateSpec(e('give', {}, { on: 'activate', onCost: 9 }))).toMatch(/0 a 6/);
  });
  it('al massimo 6 effetti, un Obiettivo, e «dopo l’obiettivo» solo con un Obiettivo', () => {
    expect(validateEffects([e('give'), e('give'), e('give'), e('give'), e('give'), e('give')])).toBeNull();
    expect(validateEffects([e('give'), e('give'), e('give'), e('give'), e('give'), e('give'), e('give')])).toMatch(/6/);
    expect(validateEffects([e('objective'), e('objective')])).toMatch(/Obiettivo/);
    expect(validateEffects([e('give', {}, { after: 'objective' })])).toMatch(/richiede/);
    expect(validateEffects([e('objective'), e('give', {}, { after: 'objective' })])).toBeNull();
  });
  it('ogni modello ha valori predefiniti dentro i suoi limiti', () => {
    for (const t of TEMPLATE_LIST) {
      const p = withDefaults(t, {});
      expect(validateSpec({ template: t.id, params: p })).toBeNull();
    }
    expect(Object.keys(TEMPLATES).length).toBeGreaterThanOrEqual(50);
  });
  it('il testo di una carta mette il momento davanti a ogni effetto', () => {
    const t = cardPlainText(mk('T', 1, 1, [e('give', { amount: 2 }, { on: 'endTurn' }), e('o_cond', { amount: 1, cond: 'center' })]));
    expect(t).toBe("A fine turno: +2 Influenza a questa carta. Sempre: +1 Influenza se è nel rione centrale.");
  });
});

// Le 9 carte personalizzate che prima l'EDITOR non sapeva fare: ognuna deve fare esattamente quello che dice.
import { describe, expect, it } from 'vitest';
import { computeBoard, drawAt, eliminate, findUnit, returnToHand, silence } from '../src/engine/core';
import { canActivateNow, createGame, resolveTurn, startTurn } from '../src/engine/game';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { threatTexts } from '../src/engine/effects/threats';
import { cleanThreatMods, threatsWith } from '../src/data/threatMods';
import { THREATS } from '../src/data/threats';
import { buildView } from '../src/engine/view';
import type { CardDef, EffectSpec, G, Side, Unit } from '../src/engine/types';
import { EXACT } from './exact-cards.data';
import { DECK_A, DECK_B, FIXED_THREATS, PLAIN_THREATS, VANILLA, dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const event = (code: string, effects: EffectSpec[]): CardDef => ({ ...mk(code, 0, 0, effects), kind: 'event' });
const MORE: CardDef[] = [
  mk('A2', 1, 2),
  mk('A4', 2, 4),
  mk('A9', 5, 9),
  mk('SEMPRE', 3, 2, [e('o_buff', { scope: 'here', amount: 2 })]),
  mk('ARR', 1, 2, [e('give', { target: 'self', amount: 3 })]),
  mk('ACT', 1, 2, [e('give', { target: 'self', amount: 1 }, { on: 'activate' })]),
  mk('ATURN', 1, 2, [e('give', { target: 'self', amount: 1 }, { on: 'activate', onEach: true })]),
  mk('WAIT', 1, 2, [e('give', { target: 'self', amount: 4 }, { on: 'delay', delay: 2 })]),
  mk('PHIL', 3, 3, [e('summon', { from: 'card', code: 'X28', where: 'here' }, { on: 'self_eliminated' })]),
  event('BANG', [e('eliminate', { target: 'foe_strongest_here' })]),
  event('BOOM', [e('eliminate', { target: 'foe_all_here' })]),
  event('MUTE', [e('silence', { target: 'foe_strongest_here' })]),
];
const threatsPlus = [...PLAIN_THREATS.filter((t) => t.id !== 'T19'), THREATS.find((t) => t.id === 'T19')!];

function table(extra: CardDef[] = []) {
  const g = game(dbWith([...EXACT, ...MORE, ...extra], threatsPlus));
  for (const sd of g.s.sides) sd.hand = [];
  return g;
}
const P = (g: G, u: Unit | number) => computeBoard(g).pres.get(typeof u === 'number' ? u : u.uid);
const find = (g: G, code: string, side: Side = 0) => g.s.units.filter((u) => u.code === code && u.side === side).at(-1);
type Card = [code: string, zone: number];
function play(g: G, own: Card[], foe: Card[] = [], acts: number[] = [], foeActs: number[] = []) {
  g.s.sides[0].charge = 99;
  g.s.sides[1].charge = 99;
  const put = (side: Side, list: Card[]) => list.map(([code, zone]) => playFromHand(g, side, code, zone));
  resolveTurn(g, [put(0, own), put(1, foe)], [acts, foeActs]);
}
const next = (g: G, own: Card[] = [], foe: Card[] = [], acts: number[] = [], foeActs: number[] = []) => {
  startTurn(g);
  play(g, own, foe, acts, foeActs);
};
/** Gioca una carta che è già in mano (non una copia nuova). */
const replay = (g: G, code: string, zone: number) => {
  startTurn(g);
  g.s.sides[0].charge = 99;
  resolveTurn(g, [[{ hid: g.s.sides[0].hand.find((h) => h.code === code)!.hid, zone }], []], [[], []]);
};
const text = (code: string) => cardPlainText(EXACT.find((c) => c.code === code)!);
const codes = (g: G, side: Side = 0) => g.s.sides[side].hand.map((h) => h.code);

describe('l’EDITOR le accetta e le scrive in italiano', () => {
  it('nessun effetto rifiutato', () => {
    dbWith([...EXACT, ...MORE]);
    const known = new Set(EXACT.map((c) => c.code));
    for (const c of EXACT.slice(22)) {
      expect(validateEffects(c.effects, c.kind, known), c.code).toBeNull();
      expect(text(c.code), c.code).not.toMatch(/undefined|NaN|\bin la\b|\bdi le\b/);
    }
    expect(EXACT.slice(22).map((c) => c.code)).toEqual(['X23', 'X24', 'X25', 'X26', 'X27', 'X28', 'X29', 'X30', 'X31']);
  });
});

describe('X24: contrassegna la carta avversaria più economica qui', () => {
  it('una carta non si contrassegna due volte: la volta dopo tocca alla seconda più economica', () => {
    const g = table();
    const a = place(g, 1, 1, 'A4');
    const b = place(g, 1, 1, 'A2');
    const far = place(g, 1, 0, 'A2');
    play(g, [['X24', 1]]);
    expect([a, b, far].map((u) => !!u.data.tagged)).toEqual([false, true, false]);
    next(g, [['X24', 1]]);
    expect([a, b, far].map((u) => !!u.data.tagged)).toEqual([true, true, false]);
    next(g, [['X24', 1]]);
    expect(far.data.tagged).toBeUndefined();
    const v = buildView(g, 0).zones[1].units[1];
    expect(v.every((u) => u.tagged)).toBe(true);
  });
});

describe('X25: toglie il testo alle carte contrassegnate fino al turno successivo', () => {
  it('solo a quelle, e lo riprendono alla fine del turno dopo', () => {
    const g = table();
    const s1 = place(g, 1, 1, 'SEMPRE');
    const a = place(g, 1, 1, 'A2');
    const s2 = place(g, 1, 2, 'SEMPRE');
    const b = place(g, 1, 2, 'A2');
    s1.data.tagged = 1;
    expect([P(g, a), P(g, b)]).toEqual([4, 4]);
    play(g, [['X25', 0]]);
    expect([s1.silenced, s2.silenced]).toEqual([true, false]);
    expect([P(g, a), P(g, b)]).toEqual([2, 4]);
    expect(buildView(g, 0).zones[1].units[1].find((u) => u.uid === s1.uid)!.mutedUntil).toBe(g.s.turn + 1);
    startTurn(g);
    expect(P(g, a)).toBe(2);
    play(g, []);
    expect([s1.silenced, P(g, a)]).toEqual([false, 4]);
    expect(s1.data.tagged).toBe(1);
  });
  it('nell’ultimo turno vale ancora per il risultato', () => {
    const g = table();
    const s1 = place(g, 1, 1, 'SEMPRE');
    const a = place(g, 1, 1, 'A2');
    s1.data.tagged = 1;
    while (g.s.turn < g.s.lastTurn - 1) next(g);
    next(g, [['X25', 0]]);
    expect(g.s.phase).toBe('over');
    expect(P(g, a)).toBe(2);
  });
  it('chi perde l’effetto per sempre non lo riprende', () => {
    const g = table();
    const u = place(g, 1, 1, 'SEMPRE');
    silence(g, u, 0, g.s.turn);
    silence(g, u, 0);
    expect([u.silenced, u.data.muteEnd]).toEqual([true, undefined]);
    play(g, []);
    expect(u.silenced).toBe(true);
    const w = place(g, 1, 0, 'SEMPRE');
    silence(g, w, 0);
    silence(g, w, 0, g.s.turn);
    expect(w.data.muteEnd).toBeUndefined();
  });
  it('un Ritardo già partito continua a contare, ma senza effetto non scatta', () => {
    const run = (until: number) => {
      const g = table();
      play(g, [], [['WAIT', 1]]);
      startTurn(g);
      const u = find(g, 'WAIT', 1)!;
      silence(g, u, 0, g.s.turn + until);
      play(g, []);
      next(g);
      const at2 = P(g, u);
      next(g);
      next(g);
      return [at2, P(g, u)];
    };
    expect(run(0)).toEqual([6, 6]);
    expect(run(1)).toEqual([2, 2]);
  });
});

describe('X23: aggiunge X24 ogni turno; con 3 carte avversarie contrassegnate aggiunge X25 qui', () => {
  it('a inizio turno, una carta creata', () => {
    const g = table();
    play(g, [['X23', 0]]);
    startTurn(g);
    expect(codes(g)).toContain('X24');
    expect(g.s.sides[0].hand.find((h) => h.code === 'X24')!.created).toBe(true);
  });
  it('alla terza carta contrassegnata X25 fa effetto da sola e finisce negli scarti', () => {
    const g = table();
    place(g, 0, 2, 'X23');
    const list = [place(g, 1, 0, 'SEMPRE'), place(g, 1, 0, 'A2'), place(g, 1, 1, 'SEMPRE'), place(g, 1, 1, 'SEMPRE')];
    list[0].data.tagged = list[1].data.tagged = 1;
    play(g, []);
    expect(g.s.sides[0].objDone).toEqual([]);
    next(g, [['X24', 1]]);
    expect(g.s.sides[0].objDone).toEqual(['X23']);
    expect(g.s.sides[0].discard.filter((c) => c === 'X25').length).toBe(1);
    expect(list.map((u) => u.silenced)).toEqual([true, true, true, false]);
    next(g);
    expect(list.map((u) => u.silenced)).toEqual([false, false, false, false]);
    expect(g.s.sides[0].discard.filter((c) => c === 'X25').length).toBe(1);
  });
  it('finché è in mano l’obiettivo aspetta', () => {
    const g = table();
    hand(g, 0, 'X23');
    for (let i = 0; i < 3; i++) place(g, 1, i, 'A2').data.tagged = 1;
    play(g, []);
    expect(g.s.sides[0].objDone).toEqual([]);
    next(g, [['X23', 1]]);
    expect(g.s.sides[0].objDone).toEqual(['X23']);
    expect(g.s.sides[0].discard).toContain('X25');
  });
});

describe('X26: qui arriva il Vesuvio', () => {
  it('sostituisce l’Imprevisto: dopo il turno 5 non si può abbandonare', () => {
    const g = table();
    while (g.s.turn < 5) next(g);
    const old = g.s.threats[1].id;
    play(g, [['X26', 1]]);
    expect(g.s.threats.map((t) => t.name)[1]).toBe('Vesuvio');
    expect(g.s.reserve.at(-1)!.id).toBe(old);
    expect(threatTexts(g.s.threats[1])).toEqual(['Dopo il turno 5 nessuno può abbandonare la partita.']);
    expect(buildView(g, 0).noQuit).toBeNull();
    startTurn(g);
    expect(buildView(g, 0).noQuit).toBe('Vesuvio');
    play(g, []);
    expect(buildView(g, 0).noQuit).toBeNull();
  });
});

describe('X27: Rovine a sinistra nei turni dispari, a destra in quelli pari', () => {
  const ids = (g: G) => g.s.threats.map((t) => t.id);
  it('attivata in un turno dispari cambia solo il primo rione, in uno pari solo il terzo', () => {
    for (const odd of [true, false]) {
      const g = table();
      const before = ids(g);
      const u = place(g, 0, 1, 'X27');
      while (g.s.turn < (odd ? 5 : 4)) next(g);
      expect(canActivateNow(g, u), String(odd)).toBe(true);
      play(g, [], [], [u.uid]);
      expect(ids(g)).toEqual(odd ? ['T20', before[1], before[2]] : [before[0], before[1], 'T20']);
      expect(g.s.threats[odd ? 0 : 2]).toMatchObject({ name: 'Rovine', abilities: [] });
      expect(g.s.reserve.some((t) => t.special)).toBe(false);
    }
  });
  it('se a sinistra ci sono già le Rovine, in un turno dispari non tocca la destra', () => {
    const g = table();
    const u = place(g, 0, 1, 'X27');
    const u2 = place(g, 0, 1, 'X27');
    while (g.s.turn < 5) next(g);
    const right = ids(g)[2];
    play(g, [], [], [u.uid, u2.uid]);
    expect(ids(g)).toEqual(['T20', ids(g)[1], right]);
  });
  it('le Rovine tolgono regole e affinità, e sostituite non finiscono nella riserva', () => {
    const swap = mk('SWAP', 0, 0, [e('threat_change', { mode: 'replace', where: 'here' })]);
    const g = createGame(dbWith([...EXACT, ...MORE, swap], THREATS), { decks: [DECK_A, DECK_B], seed: 1, threatIds: ['T01', 'T02', 'T03', 'T04', 'T05', 'T06'] });
    const u = place(g, 0, 1, 'X27');
    while (g.s.turn < 3) next(g);
    for (const sd of g.s.sides) sd.hand = [];
    next(g, [], [], [u.uid]);
    expect(g.s.turn).toBe(4);
    expect(g.s.threats[2].effects).toBeUndefined();
    next(g, [['SWAP', 2]]);
    expect(g.s.threats[2].id).toBe('T04');
    expect(g.s.reserve.map((t) => t.id)).toEqual(['T05', 'T06', 'T03']);
  });
});

describe('X28: si fa eliminare al posto delle altre, poi torna in mano una volta sola', () => {
  it('salva un’altra tua carta qui e torna in mano', () => {
    const g = table();
    const a = place(g, 0, 1, 'A9');
    place(g, 0, 1, 'X28');
    const other = place(g, 0, 0, 'A9');
    play(g, [], [['BANG', 1]]);
    expect(findUnit(g, a.uid)).toBeDefined();
    expect(find(g, 'X28')).toBeUndefined();
    expect(codes(g)).toContain('X28');
    // In un altro rione non aiuta.
    replay(g, 'X28', 1);
    next(g, [], [['BANG', 0]]);
    expect(findUnit(g, other.uid)).toBeUndefined();
    expect(find(g, 'X28')).toBeDefined();
    // La seconda volta che viene eliminata non torna più.
    next(g, [], [['BANG', 1]]);
    expect(findUnit(g, a.uid)).toBeDefined();
    expect(find(g, 'X28')).toBeUndefined();
    expect(codes(g)).not.toContain('X28');
    expect(g.s.sides[0].eliminated.at(-1)).toBe('X28');
  });
  it('ricorda di essere già tornata anche se la rimandano in mano', () => {
    const g = table();
    const u = place(g, 0, 1, 'X28');
    eliminate(g, u, 1);
    expect(codes(g)).toEqual(['X28']);
    replay(g, 'X28', 1);
    returnToHand(g, find(g, 'X28')!, 1);
    replay(g, 'X28', 1);
    eliminate(g, find(g, 'X28')!, 1);
    expect(codes(g)).not.toContain('X28');
  });
  it('due di loro: una sola si sacrifica, senza rimpallarsi', () => {
    const g = table();
    const a = place(g, 0, 1, 'A9');
    place(g, 0, 1, 'X28');
    place(g, 0, 1, 'X28');
    play(g, [], [['BANG', 1]]);
    expect(findUnit(g, a.uid)).toBeDefined();
    expect(g.s.units.filter((u) => u.code === 'X28').length).toBe(1);
  });
  it('se le eliminano tutte insieme ne salva una', () => {
    const g = table();
    const a = place(g, 0, 1, 'A2');
    const b = place(g, 0, 1, 'A4');
    place(g, 0, 1, 'X28');
    play(g, [], [['BOOM', 1]]);
    expect([a, b].map((u) => !!findUnit(g, u.uid))).toEqual([true, false]);
  });
  it('senza effetto non salva nessuno; una carta che resiste da sola non la fa sacrificare', () => {
    const g = table();
    const a = place(g, 0, 1, 'A9');
    const l = place(g, 0, 1, 'X28');
    l.silenced = true;
    eliminate(g, a, 1);
    expect(findUnit(g, a.uid)).toBeUndefined();
    const g2 = table();
    const kro = place(g2, 0, 1, 'X08');
    const l2 = place(g2, 0, 1, 'X28');
    eliminate(g2, kro, 1);
    expect([!!findUnit(g2, kro.uid), !!findUnit(g2, l2.uid)]).toEqual([true, true]);
  });
  it('chi la crea quando viene eliminato la trova pronta', () => {
    const g = table();
    place(g, 0, 1, 'PHIL');
    play(g, [], [['BANG', 1]]);
    expect(find(g, 'X28')).toBeDefined();
  });
});

describe('X29: +3 per ogni «Attiva» usato nella partita', () => {
  it('conta i tuoi e quelli dell’avversario, anche se usati prima che arrivasse', () => {
    const g = table();
    const a = place(g, 0, 0, 'ACT');
    const b = place(g, 1, 0, 'ATURN');
    next(g, [], [], [a.uid], [b.uid]);
    next(g, [['X29', 1]]);
    const z = find(g, 'X29')!;
    expect(P(g, z)).toBe(8 + 6);
    next(g, [], [], [], [b.uid]);
    expect(P(g, z)).toBe(8 + 9);
  });
});

describe('X30: va in esilio e torna quando hai giocato la sua carta e altre 3 create', () => {
  const start = (seed: number) => {
    const g = createGame(dbWith([...EXACT, ...MORE], threatsPlus), { decks: [['X30', ...VANILLA.slice(0, 11).map((c) => c.code)], DECK_B], seed, threatIds: FIXED_THREATS });
    return g;
  };
  it('a inizio partita lascia il mazzo: al suo posto una carta a caso, creata', () => {
    for (let seed = 1; seed < 30; seed++) {
      const g = start(seed);
      const sd = g.s.sides[0];
      expect(sd.exiled).toEqual(['X30']);
      expect([...sd.deck, ...codes(g)]).not.toContain('X30');
      expect(sd.deck.length + sd.hand.length).toBe(12);
      const q = sd.quests![0];
      expect(q).toMatchObject({ code: 'X30', done: false, need: 3, n: 0 });
      expect([...sd.deck, ...codes(g)]).toContain(q.key);
      expect(sd.seen.at(-1)!.codes).toEqual([q.key]);
      expect(g.s.sides[1].seen).toEqual([]);
      expect(buildView(g, 1).quests).toEqual([]);
      expect(buildView(g, 0).quests).toEqual([q]);
      expect(g.s.log.some((l) => l.text.includes('X30'))).toBe(false);
    }
  });
  it('torna in un rione a caso solo dopo la sua carta e 3 altre create, in qualunque ordine', () => {
    const zones = new Set<number>();
    for (let seed = 1; seed < 12; seed++) {
      const g = start(seed);
      const sd = g.s.sides[0];
      sd.hand = [];
      const made = (code: string, mk?: string[]) => {
        const p = playFromHand(g, 0, code, 0);
        Object.assign(sd.hand.find((h) => h.hid === p.hid)!, { created: true }, mk ? { mk } : {});
        return p;
      };
      const go = (list: ReturnType<typeof made>[]) => {
        sd.charge = 99;
        resolveTurn(g, [list, []]);
        startTurn(g);
        sd.hand = [];
      };
      playFromHand(g, 0, 'A2', 0);
      sd.hand = [];
      go([made('X24'), made('X24')]);
      expect(sd.quests![0]).toMatchObject({ done: false, n: 2 });
      go([made('X24'), made('X24')]);
      expect(sd.quests![0]).toMatchObject({ done: false, n: 3 });
      expect(find(g, 'X30')).toBeUndefined();
      go([playFromHand(g, 0, 'A2', 0)]);
      expect(find(g, 'X30')).toBeUndefined();
      go([made('X24', ['Q:X30'])]);
      const u = find(g, 'X30')!;
      expect(u).toBeDefined();
      zones.add(u.zone);
      expect(sd.exiled).toEqual([]);
      expect(sd.quests).toEqual([]);
      expect(P(g, u)).toBe(8);
    }
    expect(zones.size).toBeGreaterThan(1);
  });
  it('la carta pescata dal mazzo porta con sé il segno; senza posto aspetta il turno dopo', () => {
    const g = start(3);
    const sd = g.s.sides[0];
    const q = sd.quests![0];
    if (!sd.hand.some((h) => h.code === q.key)) {
      sd.hand = [];
      drawAt(g, 0, sd.deck.indexOf(q.key));
    }
    const hc = sd.hand.find((h) => h.code === q.key)!;
    expect([hc.created, hc.mk]).toEqual([true, ['Q:X30']]);
    const g2 = start(4);
    const s2 = g2.s.sides[0];
    Object.assign(s2.quests![0], { done: true, n: 3 });
    const full: Unit[] = [];
    for (const z of [0, 1, 2]) for (let i = 0; i < 4; i++) full.push(place(g2, 0, z, 'A2'));
    play(g2, []);
    expect(find(g2, 'X30')).toBeUndefined();
    startTurn(g2);
    eliminate(g2, full[5], 1);
    play(g2, []);
    expect(find(g2, 'X30')?.zone).toBe(1);
  });
});

describe('X31: Ritardo (2) alla prossima carta con un «All’arrivo»', () => {
  it('di chiunque: salta quelle senza, vale una volta sola', () => {
    const g = table();
    play(g, [['X31', 0]]);
    next(g, [], [['A2', 1]]);
    next(g, [], [['ARR', 1]]);
    const u = find(g, 'ARR', 1)!;
    expect(P(g, u)).toBe(2);
    next(g, [['ARR', 1]]);
    expect(P(g, find(g, 'ARR')!)).toBe(5);
    expect(P(g, u)).toBe(2);
    next(g);
    expect(P(g, u)).toBe(5);
  });
});

describe('gli Imprevisti speciali', () => {
  it('non escono mai a caso, nemmeno nella riserva', () => {
    const db = dbWith([...EXACT, ...MORE], THREATS);
    for (let seed = 1; seed <= 150; seed++) {
      const g = createGame(db, { decks: [DECK_A, DECK_B], seed });
      expect([...g.s.threats, ...g.s.reserve].some((t) => t.special)).toBe(false);
    }
  });
  it('nell’EDITOR si possono cambiare, anche senza abilità; gli altri ne chiedono almeno una', () => {
    const rule = [{ template: 't_total', params: { kind: 'more_cards', amount: 2 } }];
    const { threats, errors } = threatsWith({ T20: { effects: rule }, T19: { abilities: [] }, T18: { abilities: [] } });
    expect(errors.length).toBe(1);
    expect(threats.find((t) => t.id === 'T20')).toMatchObject({ abilities: [], effects: rule, special: true });
    expect(threats.find((t) => t.id === 'T19')!.abilities).toEqual([]);
    expect(threats.find((t) => t.id === 'T18')!.abilities.length).toBe(3);
    const { mods, discarded } = cleanThreatMods({ T20: { abilities: [] }, T01: { abilities: [] } });
    expect([Object.keys(mods), discarded.length]).toEqual([['T20'], 1]);
  });
});

it('chi divora la prossima carta ne prende l’Influenza solo se la elimina davvero', () => {
  const EAT = mk('EAT', 1, 1, [e('next_card', { who: 'foe', mode: 'devour', scope: 'here', span: 'next' })]);
  const g = table([EAT]);
  place(g, 1, 1, 'X28');
  play(g, [['EAT', 1]]);
  next(g, [], [['A9', 1]]);
  expect(find(g, 'A9', 1)).toBeDefined();
  expect(find(g, 'X28', 1)).toBeUndefined();
  expect(P(g, find(g, 'EAT')!)).toBe(1);
});

it('i testi', () => {
  expect(EXACT.slice(22).map((c) => text(c.code))).toMatchInlineSnapshot(`
    [
      "A inizio turno: Aggiunge alla tua mano «X24». Obiettivo: Avere in gioco almeno 3 carte avversarie contrassegnate → aggiunge qui «X25», che fa subito il suo effetto.",
      "Quando la giochi: Contrassegna la carta avversaria più economica qui, fra quelle non ancora contrassegnate.",
      "Quando la giochi: Tutte le altre carte in gioco contrassegnate perdono l'effetto fino alla fine del prossimo turno.",
      "All'arrivo: L'Imprevisto di questo rione diventa «Vesuvio».",
      "Attiva (gratis, una volta): Nei turni dispari, l'Imprevisto del primo rione diventa «Rovine». Altrimenti, nei turni pari, l'Imprevisto del terzo rione diventa «Rovine».",
      "Sempre: Se un'altra tua carta qui sta per essere eliminata, viene eliminata questa al suo posto. Quando viene eliminata (una volta per partita): Questa carta torna nella tua mano.",
      "Sempre: +3 Influenza per ogni effetto «Attiva» usato in questa partita, da te o dall'avversario.",
      "Inizio partita: Si esilia e mette nel tuo mazzo una carta a caso del catalogo. Quando hai giocato quella carta e altre 3 carte create, torna in gioco in un rione a caso, senza il suo «All'arrivo».",
      "All'arrivo: La prossima carta con un «All'arrivo» giocata da chiunque fa il suo «All'arrivo» con Ritardo (2) invece che subito.",
    ]
  `);
});

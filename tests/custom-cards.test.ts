// Carte create con l'EDITOR: controlli, salvataggio, condivisione e uso in partita.
import { describe, expect, it } from 'vitest';
import { CARDS, STARTER_DECK, fullCatalog } from '../src/data/catalog';
import {
  MAX_CUSTOM,
  blankCard,
  checkCustomCard,
  cleanIncoming,
  customFor,
  dropCardRefs,
  loadCustomCards,
  mergeCustom,
  nextCustomCode,
  uniqueName,
  usersOf,
} from '../src/data/custom';
import { computeBoard } from '../src/engine/core';
import { buildDb, validateSpec } from '../src/engine/effects/compile';
import { cardName, setExtraCards } from '../src/engine/effects/templates';
import { resolveTurn, validateDeck } from '../src/engine/game';
import { botDeckFor } from '../src/engine/bot';
import { THREATS } from '../src/data/threats';
import type { CardDef, EffectSpec } from '../src/engine/types';
import { decodeShare, encodeShare, remapOverrides, type SharePayload } from '../src/ui/share';
import { dbWith, game, playFromHand } from './helpers';

const card = (code: string, name: string, extra: Partial<CardDef> = {}): CardDef => ({ ...blankCard(code, name), only: undefined, ...extra });
const summon = (code: string): EffectSpec => ({ template: 'summon', params: { from: 'card', code, where: 'here' } });

describe('carte create: codici e nomi', () => {
  it('i codici partono da X00 e non toccano mai quelli ufficiali', () => {
    expect(nextCustomCode([])).toBe('X00');
    expect(nextCustomCode(['X00', 'X01'])).toBe('X02');
    const xs = Array.from({ length: 100 }, (_, i) => 'X' + String(i).padStart(2, '0'));
    expect(nextCustomCode(xs)).toBe('Y00');
    const official = new Set(CARDS.map((c) => c.code[0]));
    for (const l of 'XYZWQKJ') expect(official.has(l)).toBe(false);
    expect(MAX_CUSTOM).toBe(700);
  });

  it('un nome già usato prende un numero', () => {
    expect(uniqueName('Nuova carta', [])).toBe('Nuova carta');
    expect(uniqueName('nuova  carta', ['Nuova carta'])).toBe('nuova carta (2)');
    expect(uniqueName('Nuova carta', ['Nuova carta', 'Nuova carta (2)'])).toBe('Nuova carta (3)');
    expect(uniqueName('x'.repeat(50), ['x'.repeat(40)]).length).toBeLessThanOrEqual(40);
  });
});

describe('carte create: controlli', () => {
  it('una carta giusta passa, ripulita', () => {
    const r = checkCustomCard({ ...card('X00', '  Lanterna   Rossa '), extra: 'via', lore: ' Una storia.\nDue righe. ' });
    expect(r.error).toBeNull();
    expect(r.card!.name).toBe('Lanterna Rossa');
    expect(r.card!.lore).toBe('Una storia.\nDue righe.');
    expect('extra' in r.card!).toBe(false);
  });

  it('rifiuta i valori sbagliati, con un messaggio in italiano', () => {
    const ok = card('X00', 'Prova');
    const err = (x: unknown, names?: string[]) => checkCustomCard(x, { names }).error;
    expect(err({ ...ok, code: 'C01' })).toMatch(/Codice/);
    expect(err({ ...ok, name: '   ' })).toMatch(/vuoto/);
    expect(err({ ...ok, name: 'a'.repeat(41) })).toMatch(/40/);
    expect(err({ ...ok, name: 'Recluta' }, ['recluta'])).toMatch(/Esiste già/);
    expect(err({ ...ok, faction: 'pirati' })).toMatch(/Banda/);
    expect(err({ ...ok, rarity: 6 })).toMatch(/rarità/);
    expect(err({ ...ok, family: 'pesci' })).toMatch(/Famiglia/);
    expect(err({ ...ok, talents: undefined })).toMatch(/Mancano i talenti/);
    expect(err({ ...ok, talents: ['str', 'volare'] })).toMatch(/Talento sconosciuto/);
    expect(err({ ...ok, talents: ['str', 'str'] })).toMatch(/una volta sola/);
    expect(err({ ...ok, cost: 10 })).toMatch(/Costo/);
    expect(err({ ...ok, kind: 'event', presence: 3 })).not.toBeNull();
    expect(err({ ...ok, kind: 'boss' })).toMatch(/Tipo/);
    expect(err({ ...ok, effects: [{ template: 'non_esiste', params: {} }] })).not.toBeNull();
    expect(err({ ...ok, name: 'Ciao\u0007' })).toMatch(/caratteri/);
    expect(err('carta')).toMatch(/non valida/);
  });

  it('«una carta precisa» accetta le carte create solo se esistono', () => {
    setExtraCards([]);
    const spec = summon('X01');
    expect(validateSpec(spec)).toMatch(/sconosciuta/);
    expect(validateSpec(spec, new Set(['X01']))).toBeNull();
    setExtraCards([card('X01', 'Gufo di Pietra')]);
    expect(validateSpec(spec)).toBeNull();
    expect(cardName('X01')).toBe('«Gufo di Pietra»');
    setExtraCards([]);
    expect(cardName('X01')).toBe('«X01»');
  });
});

describe('carte create: salvate nel browser', () => {
  it('ricarica le carte buone, scarta le rotte, toglie gli effetti non più validi', () => {
    const saved = [
      card('X00', 'Buona'),
      { code: 'X01', name: 'Rotta' },
      card('X02', 'Con effetto orfano', { effects: [summon('X77'), { template: 'give', params: { target: 'self', amount: 2 } }] }),
      card('X00', 'Doppione'),
      'spazzatura',
    ];
    const { cards, errors } = loadCustomCards(saved);
    expect(cards.map((c) => c.code)).toEqual(['X00', 'X02']);
    expect(cards[1].effects.map((e) => e.template)).toEqual(['give']);
    expect(errors.length).toBe(4);
    expect(loadCustomCards(null).cards).toEqual([]);
    expect(loadCustomCards({ a: 1 }).cards).toEqual([]);
  });

  it('le carte create possono indicarsi fra loro e stanno nel catalogo', () => {
    const list = [card('X00', 'Evocatrice', { effects: [summon('X01')] }), card('X01', 'Gufo di Pietra')];
    const full = fullCatalog({ C01: { effects: [summon('X01')] } }, list);
    expect(full.customErrors).toEqual([]);
    expect(full.errors).toEqual([]);
    expect(full.cards.length).toBe(CARDS.length + 2);
    expect(full.custom.map((c) => c.code)).toEqual(['X00', 'X01']);
    // anche una carta del catalogo, modificata, può indicare una carta creata
    expect(full.cards.find((c) => c.code === 'C01')!.effects[0].params.code).toBe('X01');
    setExtraCards([]);
  });
});

describe('carte create: condivisione', () => {
  const owl = card('X00', 'Gufo di Pietra', { rarity: 2, cost: 2, presence: 3 });
  const caller = card('X01', 'Evocatrice', { rarity: 3, cost: 3, presence: 2, effects: [summon('X00')] });

  it('un mazzo con carte create le porta con sé (niente codice corto)', async () => {
    const deck = [...STARTER_DECK.slice(0, 11), 'X01'];
    const p: SharePayload = { v: 1, deck: { name: 'Con i gufi', cards: deck }, custom: customFor(deck, [owl, caller]) };
    expect(p.custom!.map((c) => c.code)).toEqual(['X00', 'X01']); // anche il Gufo, che l'Evocatrice indica
    const code = await encodeShare(p);
    expect(code[0]).not.toBe('m');
    const { payload, discarded } = await decodeShare(code);
    expect(discarded).toEqual([]);
    expect(payload).toEqual(p);
  });

  it('le carte create rotte nel codice si scartano, le altre restano', async () => {
    const p = { v: 1, custom: [owl, { ...caller, cost: 42 }, { ...owl, code: 'C01' }] };
    const { payload, discarded } = await decodeShare('j' + Buffer.from(JSON.stringify(p)).toString('base64url'));
    expect(payload.custom!.map((c) => c.name)).toEqual(['Gufo di Pietra']);
    expect(discarded.length).toBe(2);
    const { cards } = cleanIncoming(Array.from({ length: 70 }, (_, i) => card('X' + String(i).padStart(2, '0'), `C${i}`)));
    expect(cards.length).toBe(60);
  });

  it('una modifica ricevuta può indicare una carta creata che arriva insieme', async () => {
    setExtraCards([]);
    const p: SharePayload = { v: 1, cards: { C01: { effects: [summon('X00')] } }, custom: [owl] };
    const { payload, discarded } = await decodeShare(await encodeShare(p));
    expect(discarded).toEqual([]);
    expect(payload.cards!.C01.effects![0].params.code).toBe('X00');
  });

  it('ricevute: mai sostituite, al massimo con codice o nome nuovo', () => {
    const mine = [card('X00', 'Lanterna'), card('X01', 'Evocatrice')];
    const m = mergeCustom(mine, [owl, caller, card('X05', 'Lanterna', { cost: 3 })]);
    // Il Gufo trova X00 occupato: diventa X02; l'Evocatrice ricevuta (diversa dalla mia) diventa X03 e indica il Gufo nuovo.
    expect(m.map).toEqual({ X00: 'X02', X01: 'X03', X05: 'X05' });
    expect(m.list.length).toBe(5);
    const newCaller = m.list.find((c) => c.code === 'X03')!;
    expect(newCaller.name).toBe('Evocatrice (2)');
    expect(newCaller.effects[0].params.code).toBe('X02');
    expect(m.renamed).toEqual(['«Evocatrice» → «Evocatrice (2)»', '«Lanterna» → «Lanterna (2)»']);
    expect(mine.length).toBe(2); // la lista di partenza non cambia

    // La stessa carta ricevuta di nuovo non si duplica.
    const again = mergeCustom(m.list, [owl]);
    expect(again.added).toEqual([]);
    expect(again.map).toEqual({ X00: 'X02' });
    // Le modifiche ricevute seguono i codici nuovi.
    expect(remapOverrides({ C01: { effects: [summon('X00')] }, C02: { cost: 1 } }, m.map)).toEqual({ C01: { effects: [summon('X02')] }, C02: { cost: 1 } });
  });

  it('un nome come una carta del catalogo cambia anche lui', () => {
    const m = mergeCustom([], [card('X00', CARDS[0].name)]);
    expect(m.added[0].name).toBe(`${CARDS[0].name} (2)`);
  });
});

describe('carte create: in partita', () => {
  const owl = card('X00', 'Gufo di Pietra', { cost: 1, presence: 4 });
  const caller = card('X01', 'Evocatrice', { cost: 2, presence: 1, effects: [summon('X00')] });

  it('si giocano come le altre e i loro effetti funzionano', () => {
    const g = game(dbWith([...CARDS, owl, caller]));
    resolveTurn(g, [[playFromHand(g, 0, 'X01', 1)], []]);
    const mine = g.s.units.filter((u) => u.side === 0 && u.zone === 1).map((u) => u.code);
    expect(mine).toEqual(['X01', 'X00']);
    expect(computeBoard(g).totals[1][0]).toBeGreaterThanOrEqual(1 + 4);
  });

  it('stanno nei mazzi, e il bot può pescarle', () => {
    const db = buildDb([...CARDS, owl, caller], THREATS);
    const deck = [...STARTER_DECK.slice(0, 10), 'X00', 'X01'];
    expect(validateDeck(db, deck)).toBeNull();
    const seen = new Set<string>();
    for (let s = 1; s <= 200; s++) for (const c of botDeckFor(db, STARTER_DECK, s)) seen.add(c);
    expect(seen.has('X00')).toBe(true);
  });
});

describe('carte create: cancellate', () => {
  it('chi la indica perde quell\'effetto, con quelli legati a lui', () => {
    const give = (amount: number, link?: EffectSpec['link']): EffectSpec => ({ template: 'give', params: { target: 'self', amount }, ...(link ? { link } : {}) });
    const effects = [give(1), summon('X01'), give(2, 'then'), give(3)];
    expect(dropCardRefs(effects, 'X01')).toEqual([give(1), give(3)]);
    expect(dropCardRefs(effects, 'X09')).toEqual(effects);
    const cards = [card('X00', 'Evocatrice', { effects: [summon('X01')] }), card('X01', 'Gufo'), card('X02', 'Altra')];
    expect(usersOf('X01', cards)).toEqual(['Evocatrice']);
    expect(usersOf('X02', cards)).toEqual([]);
  });

  it('una partita salvata ricorda il nome anche se la carta non c\'è più', () => {
    setExtraCards([]);
    buildDb([card('X44', 'Gufo Perduto')], THREATS);
    expect(cardName('X44')).toBe('«Gufo Perduto»');
    expect(validateSpec(summon('X44'))).toMatch(/sconosciuta/); // il nome sì, ma non si può più scegliere
  });
});

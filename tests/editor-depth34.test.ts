// EDITOR: scelte che non valgono, avvisi, bozze, effetti da copiare, situazione di prova; condizioni al contrario, «dal turno N»,
// confronto fra due conteggi; rioni come bersaglio o a tua scelta.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CARDS } from '../src/data/catalog';
import { THREATS } from '../src/data/threats';
import { CONFIG } from '../src/engine/config';
import { computeBoard } from '../src/engine/core';
import { cardTexts, specError, specText, validateEffects, whyInvalid } from '../src/engine/effects/compile';
import { CONDITIONS, condLabel } from '../src/engine/effects/helpers';
import { idleWarning } from '../src/engine/effects/idle';
import { TEMPLATE_LIST, ZONE_KEY } from '../src/engine/effects/templates';
import { playTurn } from '../src/engine/game';
import { replay, trialMatch } from '../src/engine/match';
import type { EffectSpec, Play } from '../src/engine/types';
import { effectGroups } from '../src/ui/CardForm';
import { cleanScene, sceneText } from '../src/ui/TrialDialog';
import { draftData, dropDraft, keepDraft, loadDrafts, whenText } from '../src/ui/drafts';
import { badOptions } from '../src/ui/editorParts';
import { fromSpec, reviveEffects, toSpecs, whyNot } from '../src/ui/editorSpecs';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const none: [Play[], Play[]] = [[], []];
const e = (template: string, params: Record<string, number | string> = {}, more: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...more });
const body = (s: EffectSpec) => specText(s).body;
const pres = (g: ReturnType<typeof game>, uid: number) => computeBoard(g).pres.get(uid);
const deck = CARDS.slice(0, CONFIG.deckSize).map((c) => c.code);

describe('Scelte che non valgono', () => {
  it('sono quelle che il controllo rifiuterebbe, con il motivo', () => {
    const list = [fromSpec(e('give', { target: 'self', amount: 1 }, { on: 'discard' }))];
    const bad = badOptions(
      ['own_all_here', 'own_random_any'].map((v) => ({ v, label: v })),
      (v) => whyNot(list, 0, { params: { ...list[0].params, target: v } }),
    );
    expect([...bad.keys()]).toEqual(['own_all_here']);
    expect(bad.get('own_all_here')).toContain('non è in un rione');
    for (const v of ['own_all_here', 'own_random_any']) expect(!!specError(e('give', { target: v, amount: 1 }, { on: 'discard' }))).toBe(bad.has(v));
  });
  it('se non ne vale nessuna l\'errore sta altrove: non si spegne niente', () => {
    expect(badOptions([{ v: 'a', label: 'a' }, { v: 'b', label: 'b' }], () => 'no').size).toBe(0);
  });
  it('un effetto giusto non ha motivi', () => {
    for (const c of CARDS) c.effects.forEach((_, i) => expect(whyInvalid(c.effects, i, c.kind), c.name).toBeNull());
  });
});

describe('Avvisi', () => {
  it('nessuna carta del catalogo ne ha', () => {
    for (const c of CARDS) c.effects.forEach((_, i) => expect(idleWarning(c.effects, i, c), c.name).toBeNull());
  });
  it('riconoscono le combinazioni che non fanno niente', () => {
    const card = { cost: 5 } as const;
    const warn = (...list: EffectSpec[]) => idleWarning(list, 0, card);
    expect(warn(e('give', { target: 'event_unit', amount: 1 }))).toContain('fa scattare una reazione');
    expect(warn(e('give', { target: 'self', amount: 1 }, { on: 'self_eliminated' }))).toContain('già uscita dal gioco');
    expect(warn(e('give', { target: 'self', amount: 1, cond: 'upto_turn_2' }))).toContain('Costa 5');
    expect(warn(e('give', { target: 'self', amount: 1, cond: 'from_turn_5', cond2: 'upto_turn_3' }))).toContain('non valgono mai insieme');
    expect(warn(e('give', { target: 'self', amount: 1, cond: 'from_turn_5', cnot: 'yes' }))).toContain('Costa 5');
    expect(warn(e('mark_deck'))).toContain('Nessun altro effetto');
    expect(warn(e('give', { target: 'self', amount: 1 }, { on: 'self_kills' }))).toContain('nessun altro suo effetto elimina');
    expect(warn(e('give', { target: 'self', amount: 1 }, { on: 'self_kills' }), e('eliminate', { target: 'foe_weakest_here' }))).toBeNull();
    expect(warn(e('give', { target: 'self', amount: 1 }))).toBeNull();
  });
});

describe('Condizioni al contrario, dal turno N, confronti', () => {
  it('ogni condizione ha un testo al contrario', () => {
    for (const c of CONDITIONS) {
      if (['always', 'count_cmp', 'roll_in'].includes(c.v)) continue;
      const text = condLabel(`not~${c.v}`);
      expect(text, c.v).not.toBe(condLabel(c.v));
      expect(text, c.v).not.toMatch(/undefined|not~| {2}/);
    }
  });
  it('«se non…» fa il contrario', () => {
    const hits = (cnot: string, foe: boolean) => {
      const g = game(dbWith([mk('IF', 1, 1, [e('give', { target: 'self', amount: 2, cond: 'foe_here', cnot })])]));
      if (foe) place(g, 1, 0, 'N13');
      playTurn(g, [[playFromHand(g, 0, 'IF', 0)], []]);
      return pres(g, g.s.units.find((u) => u.code === 'IF')!.uid) === 3;
    };
    expect([hits('no', true), hits('no', false), hits('yes', true), hits('yes', false)]).toEqual([true, false, false, true]);
  });
  it('«dal turno 3»', () => {
    const g = game(dbWith([mk('T3', 1, 1, [e('give', { target: 'self', amount: 1, cond: 'from_turn_3' }, { on: 'endTurn' })])]));
    const u = place(g, 0, 0, 'T3');
    playTurn(g, none);
    playTurn(g, none);
    expect(pres(g, u.uid)).toBe(1);
    playTurn(g, none);
    playTurn(g, none);
    expect(pres(g, u.uid)).toBe(3);
  });
  it('due conteggi a confronto', () => {
    const cmp = { cond: 'count_cmp', qk: 'total_here', qc: 'gt', qw: 'foe_total_here' };
    const spec = e('give', { target: 'self', amount: 5, ...cmp });
    expect(validateEffects([spec])).toBeNull();
    expect(body(spec)).toBe("Se la tua Influenza in questo rione è maggiore dell'Influenza avversaria in questo rione, +5 Influenza a questa carta.");
    const run = (foe: string) => {
      const g = game(dbWith([mk('CMP', 1, 2, [spec]), mk('B5', 1, 5)]));
      place(g, 1, 0, foe);
      playTurn(g, [[playFromHand(g, 0, 'CMP', 0)], []]);
      return pres(g, g.s.units.find((u) => u.code === 'CMP')!.uid);
    };
    expect(run('N13')).toBe(7); // 2 contro 1
    expect(run('B5')).toBe(2); // 2 contro 5
    expect(validateEffects([e('give', { target: 'self', amount: 1, ...cmp, qw: 'total_here' })])).toContain('due conteggi diversi');
  });
});

describe('Rioni come bersaglio', () => {
  it('ogni «qui» può diventare il rione centrale, uno che stai perdendo…', () => {
    const spec = (tz: string) => e('take', { target: 'foe_strongest_here', tz, amount: 2 });
    for (const tz of ['center', 'pickz', 'losing', 'winning', 'other']) {
      expect(validateEffects([spec(tz)]), tz).toBeNull();
      expect(body(spec(tz)), tz).toContain('rion');
      expect(body(spec(tz)), tz).not.toContain(' qui');
    }
    const g = game(dbWith([mk('FAR', 1, 1, [spec('center')]), mk('B5', 1, 5)]));
    const far = place(g, 1, 1, 'B5');
    const near = place(g, 1, 0, 'B5');
    playTurn(g, [[playFromHand(g, 0, 'FAR', 0)], []]);
    expect([pres(g, far.uid), pres(g, near.uid)]).toEqual([3, 5]);
  });
  it('fuori dal tabellone valgono i rioni che non dipendono da dove sta la carta', () => {
    const at = (tz: string) => specError(e('give', { target: 'own_all_here', tz, amount: 1 }, { on: 'discard' }));
    expect(at('center')).toBeNull();
    expect(at('left')).not.toBeNull();
    expect(at('none')).not.toBeNull();
  });
  it('le azioni su un rione si possono puntare a scelta', () => {
    for (const [id, k] of Object.entries(ZONE_KEY)) {
      const t = TEMPLATE_LIST.find((x) => x.id === id)!;
      const d = t.params.find((x) => x.key === (k as { key: string }).key);
      expect(d, id).toBeDefined();
    }
    expect(specError(e('no_play', { zone: 'pickz' }))).toBeNull();
    // Anche allo scarto, se il rione non dipende da dove sta la carta.
    for (const [id, key] of [['freeze_total', 'where'], ['move_window', 'where'], ['no_play', 'zone'], ['destroy_zone', 'which']]) {
      expect(specError(e(id, { [key]: 'losing' }, { on: 'discard' })), id).toBeNull();
      expect(specError(e(id, { [key]: 'here' }, { on: 'discard' })), id).toContain('non è in gioco');
    }
  });
  it('un filtro non annulla più «fino a un Costo totale»', () => {
    const g = game(dbWith([mk('SUM', 1, 1, [e('eliminate', { target: 'foe_all_here', cb: 3, tf: 'cost_le', tn: 2 })]), mk('C2', 2, 2)]));
    for (const c of ['C2', 'C2', 'N13']) place(g, 1, 0, c);
    playTurn(g, [[playFromHand(g, 0, 'SUM', 0)], []]);
    expect(g.s.units.filter((u) => u.side === 1).length).toBeGreaterThan(0);
  });
});

describe('Copiare un effetto', () => {
  it('gli effetti legati restano insieme, e quelli copiati valgono da soli', () => {
    let seen = 0;
    for (const c of CARDS)
      for (const group of effectGroups(c)) {
        seen++;
        expect(group[0].link).toBeUndefined();
        expect(group.slice(1).every((x) => x.link)).toBe(true);
        expect(cardTexts({ ...c, effects: group }).length).toBeGreaterThan(0);
        // Copiato in una carta e risalvato, è lo stesso effetto.
        expect(cardTexts({ ...c, effects: toSpecs(group.map(fromSpec)) })).toEqual(cardTexts({ ...c, effects: group }));
      }
    expect(seen).toBeGreaterThan(300);
  });
});

describe('Bozze', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  });
  const d = (code: string, at = 1) => ({ kind: 'card' as const, code, name: code, at, data: '{"name":"X"}' });
  it('una per carta, le ultime dieci, e si tolgono', () => {
    for (let i = 0; i < 12; i++) keepDraft(d(`K${i}`, i));
    keepDraft(d('K11', 99));
    expect(loadDrafts()).toHaveLength(10);
    expect(loadDrafts()[0]).toMatchObject({ code: 'K11', at: 99 });
    dropDraft('K11');
    expect(loadDrafts().some((x) => x.code === 'K11')).toBe(false);
  });
  it('una bozza rovinata non si legge, e un effetto sconosciuto si salta', () => {
    expect(draftData({ ...d('A'), data: '{rotto' })).toBeNull();
    expect(draftData({ ...d('A'), data: '[1]' })).toBeNull();
    const good = fromSpec(e('give', { target: 'self', amount: 3 }));
    const back = reviveEffects([{ ...good, extra: 1 }, { ...good, template: 'inventato' }, null, 7]);
    expect(back).toHaveLength(1);
    expect(toSpecs(back)).toEqual(toSpecs([good]));
    expect(reviveEffects('niente')).toEqual([]);
  });
  it('dice quando', () => {
    const now = new Date(2026, 11, 29, 15, 0).getTime();
    expect(whenText(now - 3600_000, now)).toBe('oggi alle 14:00');
    expect(whenText(now - 48 * 3600_000, now)).toContain('27 dicembre');
  });
});

describe('Situazione di prova', () => {
  const card = { ...CARDS[0], code: 'X00', name: 'Prova', cost: 5 };
  it('turno, Imprevisti, carte in gioco e in mano come scelti; si rigioca uguale', () => {
    const scene = { turn: 4, threats: [null, 'T06', null], board: [{ side: 0 as const, zone: 0, code: CARDS[20].code }, { side: 1 as const, zone: 2, code: CARDS[30].code }], hand: [CARDS[40].code] };
    const rec = trialMatch([...CARDS, card], THREATS, deck, 'easy', 7, { card, scene });
    const g = replay(rec);
    expect(g.s.turn).toBe(4);
    expect(g.s.threats[1].id).toBe('T06');
    expect(g.s.units.map((u) => [u.side, u.zone, u.code])).toEqual([[0, 0, CARDS[20].code], [1, 2, CARDS[30].code]]);
    expect(g.s.sides[0].hand.map((h) => h.code)).toEqual(expect.arrayContaining(['X00', CARDS[40].code]));
    expect(g.s.sides[0].charge).toBeGreaterThanOrEqual(5);
    expect(g.s.revealed).toEqual([true, true, true]);
    expect(JSON.stringify(replay(structuredClone(rec)).s)).toBe(JSON.stringify(g.s));
  });
  it('chi conduce all\'inizio della prova non «passa in testa»', () => {
    const lead = { ...card, cost: 1, presence: 5, effects: [e('give', { target: 'self', amount: 3 }, { on: 'lead_here' })] };
    const g = replay(trialMatch([...CARDS, lead], THREATS, deck, 'easy', 8, { card: lead, scene: { turn: 3, board: [{ side: 0, zone: 0, code: 'X00' }] } }));
    expect(g.s.units.find((u) => u.code === 'X00')!.bonus).toBe(0);
  });
  it('una situazione con carte o Imprevisti che non ci sono più si ripulisce', () => {
    const cleaned = cleanScene({ turn: 99, threats: ['SPARITO'], board: [{ side: 0, zone: 0, code: 'SPARITA' }], hand: ['SPARITA'] }, CARDS, THREATS);
    const text = JSON.stringify(cleaned);
    expect(text).not.toContain('SPARIT');
    expect(sceneText(cleaned)).toEqual(expect.any(String));
  });
});

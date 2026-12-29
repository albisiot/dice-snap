// Reazioni più precise: di chi è la carta, dove succede, obiettivi completati e «al massimo N volte».
import { describe, expect, it } from 'vitest';
import { changePresence, eliminate, moveUnit, presenceOf, returnToHand, silence } from '../src/engine/core';
import { cardPlainText, specError, specLabel, validateEffects } from '../src/engine/effects/compile';
import { idleWarning } from '../src/engine/effects/idle';
import { TRIGGERS, triggerLabel } from '../src/engine/effects/templates';
import { playTurn } from '../src/engine/game';
import type { EffectSpec } from '../src/engine/types';
import { fromSpec, toSpecs } from '../src/ui/editorSpecs';
import { dbWith, game, mk, place } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, more: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...more });
type Game = ReturnType<typeof game>;
/** +1 a questa carta quando scatta l'innesco: la sua Influenza conta le volte. */
const on = (trig: string, more: Partial<EffectSpec> = {}) => e('give', { target: 'self', amount: 1 }, { on: trig, ...more });
const PAD = mk('PAD', 1, 5);

function setup(fx: EffectSpec, zone = 1) {
  expect(validateEffects([fx])).toBeNull();
  const g = game(dbWith([mk('FX', 1, 0, [fx]), PAD]));
  const u = place(g, 0, zone, 'FX');
  return { g, u, n: () => presenceOf(g, u) };
}
const kill = (g: Game, side: 0 | 1, zone: number) => eliminate(g, place(g, side, zone, 'PAD'), side === 0 ? 1 : 0);

describe('Di chi e dove', () => {
  it('«Quando una carta viene eliminata qui», di chiunque o solo tua', () => {
    const { g, n } = setup(on('any_eliminated', { ew: 'here' }));
    kill(g, 0, 1);
    kill(g, 1, 1);
    expect(n()).toBe(2);
    kill(g, 1, 0);
    expect(n()).toBe(2);
    const own = setup(on('any_eliminated', { es: 'own', ew: 'else' }));
    kill(own.g, 0, 1);
    kill(own.g, 1, 2);
    expect(own.n()).toBe(0);
    kill(own.g, 0, 2);
    expect(own.n()).toBe(1);
  });

  it('torna in mano: solo le tue, solo da qui', () => {
    const { g, n } = setup(on('any_returned', { es: 'own', ew: 'here' }));
    returnToHand(g, place(g, 1, 1, 'PAD'), null);
    returnToHand(g, place(g, 0, 0, 'PAD'), null);
    expect(n()).toBe(0);
    returnToHand(g, place(g, 0, 1, 'PAD'), null);
    expect(n()).toBe(1);
  });

  it('spostata: conta il rione da cui parte', () => {
    const { g, n } = setup(on('any_moved', { es: 'foe', ew: 'here' }));
    moveUnit(g, place(g, 1, 0, 'PAD'), 1, 1);
    expect(n()).toBe(0);
    moveUnit(g, place(g, 1, 1, 'PAD'), 2, 1);
    expect(n()).toBe(1);
  });

  it('un rione vicino', () => {
    const { g, n } = setup(on('foe_lost', { ew: 'near' }), 0);
    changePresence(g, place(g, 1, 2, 'PAD'), -1, 0);
    changePresence(g, place(g, 1, 0, 'PAD'), -1, 0);
    expect(n()).toBe(0);
    changePresence(g, place(g, 1, 1, 'PAD'), -1, 0);
    expect(n()).toBe(1);
  });

  it('i testi si leggono bene, anche con un filtro', () => {
    expect(triggerLabel('any_eliminated', undefined, undefined, undefined, 'here')).toBe("Quando un'altra carta viene eliminata qui");
    expect(triggerLabel('any_eliminated', 'cost_le', 2, 'own', 'else')).toBe("Quando un'altra tua carta con Costo 2 o meno viene eliminata in un altro rione");
    expect(triggerLabel('any_returned', undefined, undefined, 'own')).toBe('Quando una tua carta torna in mano');
    expect(triggerLabel('any_returned', undefined, undefined, 'foe', 'here')).toBe('Quando una carta avversaria torna in mano da qui');
    expect(triggerLabel('own_moved', undefined, undefined, undefined, 'near')).toBe('Quando una tua carta viene spostata da un rione vicino (anche questa)');
    expect(triggerLabel('any_silenced', undefined, undefined, 'foe', 'here')).toBe("Quando una carta avversaria perde l'effetto qui");
    expect(triggerLabel('self_kills', 'cost_ge', 4, undefined, 'here')).toBe("Quando elimina qui un'altra carta con Costo 4 o più");
    for (const t of TRIGGERS) for (const es of t.sides ? ['own', 'foe'] : []) expect(triggerLabel(t.v, undefined, undefined, es)).toMatch(es === 'own' ? /tua carta/ : /carta avversaria/);
  });

  it('valgono solo dove servono', () => {
    expect(specError(on('own_draw', { ew: 'here' }))).toMatch(/«Dove» vale solo/);
    expect(specError(on('own_eliminated', { es: 'own' }))).toMatch(/«Di chi» vale solo/);
    expect(specError(on('any_returned', { es: 'boh' as never }))).toMatch(/«Di chi»/);
  });

  it("l'EDITOR li salva, li rilegge e li lascia cadere cambiando innesco", () => {
    const fx = on('any_returned', { es: 'own', ew: 'here', limit: 'game3' });
    const ed = fromSpec(fx);
    expect(toSpecs([ed])[0]).toMatchObject({ on: 'any_returned', es: 'own', ew: 'here', limit: 'game3' });
    const other = toSpecs([{ ...ed, trigger: 'own_draw' }])[0];
    expect([other.es, other.ew, other.limit]).toEqual([undefined, undefined, 'game3']);
  });
});

describe('Obiettivi completati', () => {
  const GOAL = e('objective', { goal: 'units_n', n: 2, reward: 'draw' });
  const all = (on1: string) => {
    const g = game(dbWith([mk('FX', 1, 0, [GOAL, on(on1)]), PAD]));
    const u = place(g, 0, 0, 'FX');
    const foe = place(g, 1, 0, 'FX');
    place(g, 0, 1, 'PAD');
    playTurn(g, [[], []]);
    return [presenceOf(g, u), presenceOf(g, foe)];
  };
  it('«Quando completi il suo obiettivo», «…un obiettivo», «…l\'avversario»', () => {
    expect(validateEffects([GOAL, on('self_objective')])).toBeNull();
    expect(all('self_objective')).toEqual([1, 0]);
    expect(all('own_objective')).toEqual([1, 0]);
    expect(all('foe_objective')).toEqual([0, 1]);
  });
  it('senza un Obiettivo avvisa', () => {
    expect(idleWarning([on('self_objective')], 0, { cost: 1, kind: undefined })).toMatch(/non ha un Obiettivo/);
  });
});

describe('«Al massimo N volte»', () => {
  it('per partita', () => {
    const { g, n } = setup(on('any_eliminated', { limit: 'game3' }));
    for (let i = 0; i < 5; i++) kill(g, 1, 0);
    expect(n()).toBe(3);
    playTurn(g, [[], []]);
    kill(g, 1, 0);
    expect(n()).toBe(3);
    expect(specLabel(on('any_eliminated', { limit: 'game3' }))).toBe("Quando un'altra carta viene eliminata (al massimo 3 volte per partita)");
  });
  it('per turno: il turno dopo ricomincia', () => {
    const { g, n } = setup(on('any_silenced', { limit: 'turn2' }));
    const mute = () => silence(g, Object.assign(place(g, 1, 0, 'N01'), {}), 0);
    for (let i = 0; i < 4; i++) {
      mute();
      eliminate(g, g.s.units.at(-1)!, 0);
    }
    expect(n()).toBe(2);
    playTurn(g, [[], []]);
    mute();
    expect(n()).toBe(3);
  });
  it('a fine turno', () => {
    const g = game(dbWith([mk('FX', 1, 0, [e('give', { target: 'self', amount: 1 }, { on: 'endTurn', limit: 'game2' })])]));
    const u = place(g, 0, 0, 'FX');
    for (let i = 0; i < 4; i++) playTurn(g, [[], []]);
    expect(presenceOf(g, u)).toBe(2);
    expect(cardPlainText(g.db.cards.FX)).toContain('al massimo 2 volte per partita');
  });
});

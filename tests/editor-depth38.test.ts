// «A condizione» anche per effetto perso, talenti, Spostabile, Costi in mano, rioni chiusi e carte protette.
import { describe, expect, it } from 'vitest';
import { changePresence, computeBoard, eliminate, fxOf, hasTalent, isMuted, silence } from '../src/engine/core';
import { cardPlainText, specError, specText, validateEffects } from '../src/engine/effects/compile';
import { canMoveNow, playCost, playTurn, validatePlays, zoneClosing } from '../src/engine/game';
import type { EffectSpec } from '../src/engine/types';
import { buildView } from '../src/engine/view';
import { heldLine } from '../src/ui/common';
import { dbWith, game, hand, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, more: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...more });
type Game = ReturnType<typeof game>;
const body = (s: EffectSpec) => specText(s).body;
const pres = (g: Game, uid: number) => computeBoard(g).pres.get(uid);
const BUFF = mk('BUF', 2, 2, [e('o_buff', { amount: 2 })]);

/** FX giocata da A nel primo rione; before prepara il tabellone. */
function setup(fx: EffectSpec[], before: (g: Game) => void) {
  expect(validateEffects(fx)).toBeNull();
  const g = game(dbWith([mk('FX', 1, 1, fx), mk('BIG', 1, 9), BUFF]));
  before(g);
  playTurn(g, [[playFromHand(g, 0, 'FX', 0)], []]);
  return { g, src: g.s.units.find((u) => u.code === 'FX')!, by: (code: string) => g.s.units.find((u) => u.code === code)! };
}

describe('Effetto perso «a condizione»', () => {
  const MUTE = e('silence', { target: 'foe_strongest_here', span: 'while', cond: 'winning_here' });

  it('il testo dice «finché…»', () => {
    expect(body(MUTE)).toBe('Finché questa carta è in gioco e stai vincendo questo rione, la carta avversaria più forte qui resta senza effetto.');
    expect(body(e('silence', { target: 'foe_all_here', span: 'while' }))).toBe('Finché questa carta è in gioco, tutte le carte avversarie qui restano senza effetto.');
  });

  it('si accende e si spegne da solo, e finisce se questa carta esce', () => {
    const { g, src, by } = setup([MUTE], (x) => void (place(x, 1, 0, 'BUF'), place(x, 0, 0, 'N01').base = 9));
    const foe = by('BUF');
    expect([isMuted(g, foe), foe.silenced, fxOf(g, foe)]).toEqual([true, false, null]);
    const big = place(g, 1, 0, 'BIG');
    big.base = 30;
    expect(isMuted(g, foe)).toBe(false);
    expect(fxOf(g, foe)).not.toBeNull();
    eliminate(g, big, 0);
    expect(isMuted(g, foe)).toBe(true);
    eliminate(g, src, 1);
    expect(isMuted(g, foe)).toBe(false);
  });

  it('la vista lo mostra, e le carte senza effetto si contano', () => {
    const { g, by } = setup([MUTE], (x) => void (place(x, 1, 0, 'BUF'), place(x, 0, 0, 'N01').base = 9));
    const v = buildView(g, 0).zones[0].units[1].find((u) => u.uid === by('BUF').uid)!;
    expect(v).toMatchObject({ silenced: true, heldMute: true });
    expect(heldLine(v.held[0])).toBe('Senza effetto da FX: adesso conta («finché FX è in gioco e stai vincendo questo rione»)');
  });

  it('due carte che se lo tolgono a vicenda restano senza tutte e due, e il calcolo non gira in tondo', () => {
    const m = [e('silence', { target: 'foe_strongest_here', span: 'while', cond: 'count_cmp', qk: 'own_arrive', qc: 'le', qn: 9 })];
    const g = game(dbWith([mk('FX', 1, 1, m), mk('FY', 1, 1, m)]));
    playTurn(g, [[playFromHand(g, 0, 'FX', 0)], [playFromHand(g, 1, 'FY', 0)]]);
    const muted = g.s.units.map((u) => isMuted(g, u));
    expect(muted.some(Boolean)).toBe(true);
    expect(() => computeBoard(g)).not.toThrow();
  });
});

describe('Le altre azioni «a condizione»', () => {
  it('un talento, dato o tolto', () => {
    const fx = e('ability', { target: 'own_random_here', ab: 'str', dir: 'up', keep: 'while', cond: 'foe_here' });
    expect(body(fx)).toBe("Finché questa carta è in gioco e qui c'è almeno una carta avversaria, un'altra tua carta a caso qui ha il talento Forza.");
    const { g, by } = setup([fx], (x) => void place(x, 0, 0, 'BIG'));
    expect(hasTalent(g, by('BIG'), 'str')).toBe(false);
    const foe = place(g, 1, 0, 'N13');
    expect(hasTalent(g, by('BIG'), 'str')).toBe(true);
    eliminate(g, foe, 0);
    expect(hasTalent(g, by('BIG'), 'str')).toBe(false);
  });

  it('Spostabile', () => {
    const fx = e('give_movable', { target: 'own_random_here', dur: 'while', cond: 'not_nothing' });
    delete fx.params.cond;
    expect(body(fx)).toMatch(/^Finché questa carta è in gioco, un'altra tua carta a caso qui è Spostabile: puoi spostarla tu in un altro rione, una volta per turno\./);
    const { g, src, by } = setup([fx], (x) => void place(x, 0, 0, 'BIG'));
    expect(canMoveNow(g, by('BIG'))).toBe(true);
    playTurn(g, [[], []], [[], []], [[{ uid: by('BIG').uid, zone: 1 }], []]);
    expect(by('BIG').zone).toBe(1);
    expect(canMoveNow(g, by('BIG'))).toBe(true);
    silence(g, src, 1);
    expect(canMoveNow(g, by('BIG'))).toBe(false);
  });

  it('il Costo di una carta in mano', () => {
    const fx = e('hand_cost', { which: 'all', side: 'foe', delta: 2, dur: 'while', cond: 'winning_here' });
    const { g, by } = setup([fx], (x) => void (hand(x, 1, 'BIG'), (place(x, 0, 0, 'BUF').base = 20)));
    const hc = g.s.sides[1].hand.find((h) => h.code === 'BIG')!;
    expect(body(fx)).toMatch(/^Finché questa carta è in gioco e stai vincendo questo rione, .*2 in più\.$/);
    expect(playCost(g, 1, hc, 1)).toBe(3);
    const v = buildView(g, 1).hand.find((h) => h.hid === hc.hid)!;
    expect(v.held[0].what).toBe('Costa 2 in più');
    by('BUF').base = 0;
    place(g, 1, 0, 'BIG');
    expect(playCost(g, 1, hc, 1)).toBe(1);
  });

  it('un rione chiuso', () => {
    const fx = e('no_play', { zone: 'here', who: 'foe', dur: 'while', cond: 'winning_here' });
    expect(body(fx)).toBe("Dal prossimo turno, finché questa carta è in gioco e stai vincendo questo rione, l'avversario non può giocare carte qui.");
    const { g } = setup([fx], () => undefined);
    const hc = hand(g, 1, 'BIG');
    g.s.sides[1].charge = 9;
    expect(zoneClosing(g, 1, 0)).toBe('now');
    expect(validatePlays(g, 1, [{ hid: hc.hid, zone: 0 }])).toMatch(/chiude questo rione/);
    place(g, 1, 0, 'BIG').base = 20;
    expect(zoneClosing(g, 1, 0)).toBeNull();
    expect(validatePlays(g, 1, [{ hid: hc.hid, zone: 0 }])).toBeNull();
  });
});

describe('Protegge una carta scelta', () => {
  it('fino a un turno, per sempre o a condizione', () => {
    expect(body(e('guard_card', { target: 'own_choose_here', from: 'eliminate' }))).toMatch(/non può essere eliminata né esiliata per effetti dell'avversario fino alla fine del prossimo turno\.$/);
    expect(body(e('guard_card', { target: 'own_all_here', from: 'loss', by: 'any', dur: 'ever' }))).toMatch(/non possono perdere Influenza per il resto della partita\.$/);
    const { g, by } = setup([e('guard_card', { target: 'own_random_here', from: 'eliminate' })], (x) => void place(x, 0, 0, 'BIG'));
    eliminate(g, by('BIG'), 1);
    expect(by('BIG')).toBeDefined(); // turno 2: vale ancora
    playTurn(g, [[], []]);
    eliminate(g, by('BIG'), 1);
    expect(by('BIG')).toBeUndefined();
  });

  it('dalle perdite di Influenza, solo per effetti dell\'avversario', () => {
    const { g, by } = setup([e('guard_card', { target: 'own_random_here', from: 'loss', dur: 'while', cond: 'winning_here' })], (x) => void place(x, 0, 0, 'BIG'));
    changePresence(g, by('BIG'), -3, 1);
    expect(pres(g, by('BIG').uid)).toBe(9);
    changePresence(g, by('BIG'), -3, 0);
    expect(pres(g, by('BIG').uid)).toBe(6);
    place(g, 1, 0, 'BIG').base = 30;
    const mine = g.s.units.find((u) => u.code === 'BIG' && u.side === 0)!;
    changePresence(g, mine, -3, 1);
    expect(pres(g, mine.uid)).toBe(3);
  });
});

describe('«A condizione» dove non vale', () => {
  it('fuori dal tabellone e negli Eventi no', () => {
    const fx = e('silence', { target: 'foe_random_any', span: 'while' }, { on: 'discard' });
    expect(specError(fx)).toMatch(/solo mentre questa carta è in gioco/);
    expect(specError(e('hand_cost', { dur: 'while' }), 'event')).toMatch(/Evento/);
    // I Costi «solo nel prossimo turno» restano com'erano.
    expect(cardPlainText(mk('A', 1, 1, [e('hand_cost', { dur: 'next' })]))).toContain('solo nel prossimo turno');
  });
});

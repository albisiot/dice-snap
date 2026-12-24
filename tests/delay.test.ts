// La parola chiave «Ritardo (N)»: l'effetto scatta alla fine del turno in cui si completano N turni interi.
import { describe, expect, it } from 'vitest';
import { changePresence, cloneG, computeBoard, eliminate, findUnit, foreseeDelays, returnToHand, silence } from '../src/engine/core';
import { resolveTurn, startTurn } from '../src/engine/game';
import { cardPlainText, sameMoment, specMoment, validateEffects } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import { buildView } from '../src/engine/view';
import { chooseBotPlays } from '../src/engine/bot';
import { revealFx } from '../src/ui/revealFx';
import { decodeShare, encodeShare } from '../src/ui/share';
import type { CardDef, EffectSpec, G, Side } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const wait = (n: number): Partial<EffectSpec> => ({ on: 'delay', delay: n });
const PLUS3 = e('give', { target: 'self', amount: 3 });

const MORE = [mk('D1', 1, 2), mk('D2', 2, 3), mk('AR', 2, 2, [PLUS3])];

function table(fx: EffectSpec[], extra: CardDef[] = [], pres = 2) {
  const g = game(dbWith([...MORE, mk('FX', 1, pres, fx), ...extra]));
  for (const sd of g.s.sides) sd.hand = [];
  return g;
}
/** Gioca una carta dalla mano e chiude il turno, senza cominciare il prossimo. */
const play = (g: G, code = 'FX', zone = 1, side: Side = 0) => {
  const p = playFromHand(g, side, code, zone);
  resolveTurn(g, side === 0 ? [[p], []] : [[], [p]]);
  return g.s.units.filter((u) => u.code === code && u.side === side).at(-1)!;
};
/** Comincia il prossimo turno e lo chiude senza giocare. */
const turn = (g: G, acts: number[] = []) => {
  startTurn(g);
  resolveTurn(g, [[], []], [acts, []]);
};
const pres = (g: G, uid: number) => computeBoard(g).pres.get(uid);

describe('Ritardo contato dall’arrivo', () => {
  it('giocata al turno 1 con Ritardo (1): scatta alla fine del turno 2, una volta sola', () => {
    const g = table([{ ...PLUS3, ...wait(1) }]);
    expect(cardPlainText(g.db.cards.FX)).toBe('Ritardo (1): +3 Influenza a questa carta.');
    const u = play(g);
    expect(g.s.turn).toBe(1);
    expect(pres(g, u.uid)).toBe(2);
    startTurn(g);
    expect(pres(g, u.uid)).toBe(2);
    resolveTurn(g, [[], []]);
    expect(pres(g, u.uid)).toBe(5);
    turn(g);
    turn(g);
    expect(pres(g, u.uid)).toBe(5);
    expect(g.s.delays).toEqual([]);
  });

  it('Ritardo (2) e (3): uno e due turni più tardi', () => {
    for (const n of [2, 3]) {
      const g = table([{ ...PLUS3, ...wait(n) }]);
      const u = play(g);
      for (let i = 1; i < n; i++) {
        turn(g);
        expect(pres(g, u.uid)).toBe(2);
      }
      turn(g);
      expect(pres(g, u.uid)).toBe(5);
    }
  });

  it('i conteggi non finiti a fine partita non scattano; quello che finisce all’ultimo turno sì', () => {
    const run = (n: number) => {
      const g = table([{ ...PLUS3, ...wait(n) }]);
      while (g.s.turn < g.s.lastTurn - 1) turn(g);
      startTurn(g);
      // Messa in gioco a inizio dell'ultimo turno: Ritardo (1) finirebbe a quello dopo.
      const u = place(g, 0, 1, 'FX');
      resolveTurn(g, [[], []]);
      expect(g.s.phase).toBe('over');
      return pres(g, u.uid);
    };
    expect(run(1)).toBe(2);
    const g = table([{ ...PLUS3, ...wait(1) }]);
    while (g.s.turn < g.s.lastTurn - 2) turn(g);
    startTurn(g);
    const u = play(g);
    startTurn(g);
    resolveTurn(g, [[], []]);
    expect(g.s.phase).toBe('over');
    expect(pres(g, u.uid)).toBe(5);
  });

  it('conta anche per una carta messa in gioco da un effetto', () => {
    const g = table([{ ...PLUS3, ...wait(1) }]);
    const u = place(g, 0, 0, 'FX');
    resolveTurn(g, [[], []]);
    expect(pres(g, u.uid)).toBe(2);
    turn(g);
    expect(pres(g, u.uid)).toBe(5);
  });

  it('se perde il testo durante il conteggio, l’effetto si annulla', () => {
    const g = table([{ ...PLUS3, ...wait(2) }]);
    const u = play(g);
    startTurn(g);
    expect(g.s.delays).toHaveLength(1);
    silence(g, findUnit(g, u.uid)!, 1);
    resolveTurn(g, [[], []]);
    turn(g);
    turn(g);
    expect(pres(g, u.uid)).toBe(2);
    expect(g.s.delays).toEqual([]);
  });

  it('se lascia il gioco si annulla, e rigiocata ricomincia da capo', () => {
    const g = table([{ ...PLUS3, ...wait(1) }]);
    const u = play(g);
    startTurn(g);
    returnToHand(g, findUnit(g, u.uid)!, 0);
    resolveTurn(g, [[], []]);
    startTurn(g);
    expect(g.s.delays).toEqual([]);
    const again = play(g);
    expect(pres(g, again.uid)).toBe(2);
    turn(g);
    expect(pres(g, again.uid)).toBe(5);
  });

  it('se quando scatta non trova niente da fare, è perso: non riprova', () => {
    const g = table([e('take', { target: 'foe_strongest_here', amount: 2 }, wait(1))]);
    play(g);
    turn(g);
    const foe = place(g, 1, 1, 'D2');
    turn(g);
    turn(g);
    expect(pres(g, foe.uid)).toBe(3);
  });

  it('la condizione si guarda alla scadenza, e «in questo turno» diventa «in quel turno»', () => {
    const g = table([e('give', { target: 'self', amount: 4, cond: 'own_played_here' }, wait(1))]);
    expect(cardPlainText(g.db.cards.FX)).toBe("Ritardo (1): Se hai giocato un'altra carta qui in quel turno, +4 Influenza a questa carta.");
    const u = play(g);
    startTurn(g);
    play(g, 'D1', 1);
    expect(pres(g, u.uid)).toBe(6);
  });

  it('effetti legati: scattano insieme alla scadenza', () => {
    const fx = [e('take', { target: 'foe_strongest_here', amount: 2 }, wait(1)), { ...PLUS3, ...wait(1), link: 'then' as const }];
    expect(validateEffects(fx)).toBeNull();
    const g = table(fx);
    const foe = place(g, 1, 1, 'D2');
    const u = play(g);
    turn(g);
    expect(pres(g, foe.uid)).toBe(1);
    expect(pres(g, u.uid)).toBe(5);
  });

  it('due Ritardi diversi sulla stessa carta contano ognuno per sé', () => {
    const g = table([{ ...PLUS3, ...wait(1) }, e('give', { target: 'self', amount: 1 }, wait(2))]);
    const u = play(g);
    turn(g);
    expect(pres(g, u.uid)).toBe(5);
    turn(g);
    expect(pres(g, u.uid)).toBe(6);
  });

  it('una carta che riceve il testo comincia a contare da lì; chi lo perde per un altro smette', () => {
    const g = table([{ ...PLUS3, ...wait(1) }]);
    const a = place(g, 0, 0, 'D1');
    const b = place(g, 0, 0, 'FX');
    resolveTurn(g, [[], []]);
    startTurn(g);
    findUnit(g, a.uid)!.text = 'FX';
    findUnit(g, b.uid)!.text = 'D1';
    resolveTurn(g, [[], []]);
    expect(pres(g, a.uid)).toBe(2);
    expect(pres(g, b.uid)).toBe(2);
    turn(g);
    expect(pres(g, a.uid)).toBe(5);
    expect(pres(g, b.uid)).toBe(2);
  });

  it('dopo l’obiettivo: si conta da quando è compiuto', () => {
    const fx: EffectSpec[] = [e('objective'), { ...PLUS3, ...wait(1), after: 'objective' }];
    expect(validateEffects(fx)).toBeNull();
    const g = table(fx);
    const u = play(g);
    turn(g);
    turn(g);
    expect(g.s.sides[0].objDone).not.toContain('FX');
    expect(pres(g, u.uid)).toBe(2);
    // Compiuto durante questo turno: il primo turno intero è il prossimo.
    startTurn(g);
    g.s.sides[0].objDone.push('FX');
    resolveTurn(g, [[], []]);
    expect(pres(g, u.uid)).toBe(2);
    turn(g);
    expect(pres(g, u.uid)).toBe(5);
  });
});

describe('Ritardo che parte da un evento', () => {
  const LOST = [{ ...PLUS3, on: 'self_lost', delay: 1 }];

  it('«Quando perde Influenza · Ritardo (1)»: scatta alla fine del turno dopo', () => {
    expect(validateEffects(LOST)).toBeNull();
    const g = table(LOST, [], 9);
    expect(cardPlainText(g.db.cards.FX)).toBe('Quando perde Influenza · Ritardo (1): +3 Influenza a questa carta.');
    const u = play(g);
    turn(g);
    expect(pres(g, u.uid)).toBe(9);
    startTurn(g);
    changePresence(g, findUnit(g, u.uid)!, -2, 1);
    resolveTurn(g, [[], []]);
    expect(pres(g, u.uid)).toBe(7);
    turn(g);
    expect(pres(g, u.uid)).toBe(10);
  });

  it('ogni evento fa partire un conteggio suo, senza fermare quelli già partiti', () => {
    const g = table([{ ...PLUS3, on: 'self_lost', delay: 2 }], [], 9);
    const u = play(g);
    const lose = () => changePresence(g, findUnit(g, u.uid)!, -1, 1);
    startTurn(g); // 2
    lose();
    lose();
    resolveTurn(g, [[], []]);
    startTurn(g); // 3
    lose();
    resolveTurn(g, [[], []]);
    expect(pres(g, u.uid)).toBe(6);
    expect(g.s.delays!.map((d) => d.at)).toEqual([4, 4, 5]);
    turn(g); // 4
    expect(pres(g, u.uid)).toBe(12);
    turn(g); // 5
    expect(pres(g, u.uid)).toBe(15);
  });

  it('«una volta per partita» vale per l’avvio del conteggio', () => {
    const g = table([{ ...PLUS3, on: 'self_lost', delay: 1, limit: 'game' }], [], 9);
    const u = play(g);
    startTurn(g);
    changePresence(g, findUnit(g, u.uid)!, -1, 1);
    changePresence(g, findUnit(g, u.uid)!, -1, 1);
    resolveTurn(g, [[], []]);
    turn(g);
    expect(pres(g, u.uid)).toBe(10);
  });

  it('«Quando viene eliminata · Ritardo (1)»: conta anche fuori dal gioco e torna', () => {
    const g = table([e('revive', { from: 'eliminated', which: 'last', where: 'here', pm: 'plus', pres: 2, arrive: 'no' }, { on: 'self_eliminated', delay: 1 })]);
    const u = play(g);
    startTurn(g);
    eliminate(g, findUnit(g, u.uid)!, 1);
    resolveTurn(g, [[], []]);
    expect(g.s.units.some((x) => x.code === 'FX')).toBe(false);
    turn(g);
    const back = g.s.units.find((x) => x.code === 'FX')!;
    expect(back.zone).toBe(1);
    expect(pres(g, back.uid)).toBe(4);
  });

  it('eliminata mentre contava per un altro evento: quello si annulla', () => {
    const g = table(LOST, [], 9);
    const u = play(g);
    startTurn(g);
    changePresence(g, findUnit(g, u.uid)!, -1, 1);
    eliminate(g, findUnit(g, u.uid)!, 1);
    resolveTurn(g, [[], []]);
    turn(g);
    expect(g.s.delays).toEqual([]);
    expect(g.s.units.some((x) => x.code === 'FX')).toBe(false);
  });

  it('colpisce la carta dell’evento, se è ancora in gioco', () => {
    const fx = [e('take', { target: 'event_unit', amount: 1 }, { on: 'foe_play_here', delay: 1 })];
    expect(validateEffects(fx)).toBeNull();
    const g = table(fx);
    play(g);
    startTurn(g);
    const foe = play(g, 'D2', 1, 1);
    expect(pres(g, foe.uid)).toBe(3);
    turn(g);
    expect(pres(g, foe.uid)).toBe(2);
  });

  it('chi reagisce a un lancio usa quel risultato anche turni dopo', () => {
    const fx = [e('give', { target: 'self', amount: 1, amtOf: 'roll' }, { on: 'own_roll', delay: 1 })];
    const why = validateEffects(fx);
    if (why) throw new Error(why);
    const g = table(fx, [mk('RL', 1, 1, [e('roll')])]);
    const u = play(g);
    startTurn(g);
    play(g, 'RL', 0);
    const face = g.s.delays![0].ev!.amount!;
    expect(pres(g, u.uid)).toBe(2);
    turn(g);
    expect(pres(g, u.uid)).toBe(2 + face);
  });
});

describe('«Attiva» con Ritardo', () => {
  it('l’attivazione fa partire il conteggio; la condizione non la blocca', () => {
    const fx = [e('give', { target: 'self', amount: 3, cond: 'own_played_here' }, { on: 'activate', onCost: 0, delay: 1 })];
    expect(validateEffects(fx)).toBeNull();
    const g = table(fx);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/^Attiva \(gratis, una volta\) · Ritardo \(1\): /);
    const u = play(g);
    startTurn(g);
    expect(buildView(g, 0).zones[1].units[0][0].canActivate).toBe(true);
    resolveTurn(g, [[], []], [[u.uid], []]);
    expect(pres(g, u.uid)).toBe(2);
    startTurn(g);
    play(g, 'D1', 1);
    expect(pres(g, u.uid)).toBe(5);
  });
});

describe('Ritardo dato a un’altra carta', () => {
  const next = (p: Record<string, number | string>) => [e('next_card', { who: 'any', scope: 'anywhere', span: 'next', ...p })];

  it('la prossima carta fa il suo «All’arrivo» con Ritardo, invece che subito', () => {
    const fx = next({ mode: 'delay_arrive', wait: 1, nf: 'fx_arrive' });
    if (validateEffects(fx)) fx[0].params.nf = 'arrive';
    expect(validateEffects(fx)).toBeNull();
    const g = table(fx);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/^All'arrivo: La prossima carta .*giocata da chiunque fa il suo «All'arrivo» con Ritardo \(1\) invece che subito\.$/);
    play(g);
    startTurn(g);
    // Una carta senza «All'arrivo» non consuma il segno.
    play(g, 'D1', 0);
    startTurn(g);
    const u = play(g, 'AR', 0, 1);
    expect(pres(g, u.uid)).toBe(2);
    startTurn(g);
    const v = play(g, 'AR', 2);
    expect(pres(g, u.uid)).toBe(5);
    expect(pres(g, v.uid)).toBe(5);
    turn(g);
    expect(pres(g, u.uid)).toBe(5);
  });

  it('subito e di nuovo con Ritardo (2)', () => {
    const g = table(next({ mode: 'delay_again', wait: 2, who: 'own' }));
    play(g);
    startTurn(g);
    const u = play(g, 'AR', 0);
    expect(pres(g, u.uid)).toBe(5);
    turn(g);
    expect(pres(g, u.uid)).toBe(5);
    turn(g);
    expect(pres(g, u.uid)).toBe(8);
  });

  it('se quella carta perde il testo, l’«All’arrivo» rimandato si annulla', () => {
    const g = table(next({ mode: 'delay_arrive', wait: 1, who: 'own' }));
    play(g);
    startTurn(g);
    const u = play(g, 'AR', 0);
    startTurn(g);
    silence(g, findUnit(g, u.uid)!, 1);
    resolveTurn(g, [[], []]);
    expect(pres(g, u.uid)).toBe(2);
  });

  it('«Ripete l’All’arrivo» di una carta in gioco, con Ritardo', () => {
    const fx = [e('repeat_arrive', { target: 'own_all_here', wait: 1 })];
    expect(validateEffects(fx)).toBeNull();
    const g = table(fx);
    expect(cardPlainText(g.db.cards.FX)).toMatch(/, con Ritardo \(1\)\.$/);
    const a = place(g, 0, 1, 'AR');
    const b = place(g, 0, 1, 'D1');
    play(g);
    expect(pres(g, a.uid)).toBe(2);
    turn(g);
    expect(pres(g, a.uid)).toBe(5);
    expect(pres(g, b.uid)).toBe(2);
  });
});

describe('Controlli, vista, bot', () => {
  it('limiti dell’EDITOR', () => {
    expect(validateEffects([{ ...PLUS3, ...wait(5) }])).toBeNull();
    for (const bad of [0, 6, 1.5]) expect(validateEffects([{ ...PLUS3, ...wait(bad) }]), String(bad)).not.toBeNull();
    for (const on of [undefined, 'endTurn', 'nextEnd', 'startTurn', 'gameEnd']) expect(validateEffects([{ ...PLUS3, on, delay: 1 }]), String(on)).not.toBeNull();
    expect(validateEffects([{ ...PLUS3, on: 'self_lost', delay: 1, grow: 1 }])).not.toBeNull();
    expect(validateEffects([e('draw', { n: 1 }), e('draw', { n: 1 }, wait(1))], 'event')).not.toBeNull();
    expect(specMoment({ ...PLUS3, ...wait(1) })).toBe('delay');
    expect(sameMoment({ ...PLUS3, ...wait(1) }, { ...PLUS3, ...wait(2) })).toBe(false);
    expect(sameMoment({ ...PLUS3, on: 'self_lost' }, { ...PLUS3, on: 'self_lost', delay: 1 })).toBe(false);
  });

  it('ogni azione accetta «Ritardo (N)» e il testo si legge', () => {
    for (const t of Object.values(TEMPLATES).filter((x) => x.act)) {
      const spec = e(t.id, {}, wait(2));
      if (validateEffects([e(t.id, {}, { on: 'endTurn' })])) continue;
      expect(validateEffects([spec]), t.id).toBeNull();
      expect(cardPlainText(mk('X', 1, 1, [spec])), t.id).toMatch(/^Ritardo \(2\): /);
    }
  });

  it('i giocatori vedono il conto alla rovescia; non quello di una carta avversaria coperta', () => {
    const g = table([{ ...PLUS3, ...wait(2) }]);
    const u = play(g);
    startTurn(g);
    const seen = (side: Side) => buildView(g, side).zones[1].units[0][0].delays;
    expect(seen(0)).toEqual([{ left: 2, at: 3, body: '+3 Influenza a questa carta.' }]);
    expect(seen(1)).toEqual(seen(0));
    findUnit(g, u.uid)!.data.covered = 1;
    expect(seen(1)).toEqual([]);
    resolveTurn(g, [[], []]);
    startTurn(g);
    expect(seen(0)[0].left).toBe(1);
  });

  it('lo svelamento mostra quando parte e quando scatta', () => {
    const g = table([{ ...PLUS3, on: 'self_lost', delay: 1 }], [mk('HIT', 1, 1, [e('take', { target: 'foe_strongest_here', amount: 1 })])], 9);
    play(g);
    startTurn(g);
    g.rt.frames = [];
    play(g, 'HIT', 1, 1);
    const of = (g2: G) => g2.rt.frames!.findIndex((f) => f.fx?.code === 'FX');
    let i = of(g);
    const start = g.rt.frames![i];
    expect(start.fx).toMatchObject({ did: true, moment: 'delay' });
    const before = g.rt.frames![i - 1];
    const at = (f: typeof start) => buildView({ ...g, s: f.state }, 0);
    expect(revealFx(at(before), at(start), start, before.state).units.get(start.fx!.uid)?.badges.map((b) => b.k)).toContain('later');
    startTurn(g);
    g.rt.frames = [];
    resolveTurn(g, [[], []]);
    i = of(g);
    expect(g.rt.frames![i].fx).toMatchObject({ did: true, label: 'Quando perde Influenza · Ritardo (1)', body: '+3 Influenza a questa carta.' });
  });

  it('una carta con Ritardo si condivide con un link senza perderlo', async () => {
    const effects = [{ ...PLUS3, ...wait(2) }, { ...PLUS3, on: 'self_lost', delay: 1 }];
    const { payload, discarded } = await decodeShare(await encodeShare({ v: 1, cards: { C01: { effects } } }));
    expect(discarded).toEqual([]);
    expect(JSON.stringify(payload)).toContain(JSON.stringify(effects));
  });

  it('la partita si copia e si salva coi conteggi dentro', () => {
    const g = table([e('take', { target: 'event_unit', amount: 1 }, { on: 'foe_play_here', delay: 1 })]);
    play(g);
    startTurn(g);
    const foe = play(g, 'D2', 1, 1);
    expect(JSON.parse(JSON.stringify(g.s.delays))).toHaveLength(1);
    const h = cloneG(g);
    turn(h);
    expect(pres(h, foe.uid)).toBe(2);
    expect(pres(g, foe.uid)).toBe(3);
    expect(g.s.delays).toHaveLength(1);
  });

  it('il bot dà valore a un effetto con Ritardo che farà in tempo a scattare', () => {
    const g = table([{ ...PLUS3, ...wait(1) }]);
    const u = play(g);
    const h = cloneG(g);
    foreseeDelays(h);
    expect(pres(h, u.uid)).toBe(5);
    const late = cloneG(g);
    late.s.lastTurn = late.s.turn;
    foreseeDelays(late);
    expect(pres(late, u.uid)).toBe(2);
  });

  it('il bot usa un’«Attiva» con Ritardo, ma non quando non farebbe in tempo', () => {
    const g = table([e('give', { target: 'self', amount: 3 }, { on: 'activate', onCost: 0, delay: 1 })]);
    const u = place(g, 0, 1, 'FX');
    resolveTurn(g, [[], []]);
    startTurn(g);
    expect(chooseBotPlays(g, 0, 'normal').acts).toEqual([u.uid]);
    g.s.lastTurn = g.s.turn;
    expect(chooseBotPlays(g, 0, 'normal').acts).toEqual([]);
  });
});

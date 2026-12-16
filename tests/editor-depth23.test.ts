// «Obiettivi»: la meta «le carte in gioco perdono Influenza», il rione segnato (anche alla pesca) con la meta «condurlo»,
// «Elimina carte a caso fino a un Costo totale di N», «Ruba» fino a 6 e le ricompense fatte con «Dopo l'obiettivo».
import { describe, expect, it } from 'vitest';
import { drawCard, eliminate, presenceOf } from '../src/engine/core';
import { cardPlainText, validateEffects } from '../src/engine/effects/compile';
import { TEMPLATES } from '../src/engine/effects/templates';
import { resolveTurn } from '../src/engine/game';
import { buildView } from '../src/engine/view';
import type { CardDef, EffectSpec, G } from '../src/engine/types';
import { dbWith, game, mk, place, playFromHand } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const text = (fx: EffectSpec[]) => cardPlainText(mk('X', 1, 1, fx));

const MORE: CardDef[] = [mk('D2', 2, 3), mk('D3', 3, 5), mk('D5', 5, 4)];
dbWith(MORE);

function table(fx: EffectSpec[], seed = 1): G {
  const g = game(dbWith([...MORE, mk('FX', 1, 4, fx)]), { seed });
  g.s.sides[0].hand = [];
  g.s.sides[1].hand = [];
  return g;
}
const play = (g: G, zone = 1) => resolveTurn(g, [[playFromHand(g, 0, 'FX', zone)], []]);
const pass = (g: G) => resolveTurn(g, [[], []]);
const fxUnit = (g: G) => g.s.units.find((u) => u.code === 'FX')!;
const done = (g: G) => g.s.sides[0].objDone.includes('FX');

describe('Meta: le carte in gioco perdono Influenza', () => {
  it('conta le perdite di tutte e due le parti', () => {
    const f = [e('take', { target: 'all_here', amount: 2 }), e('objective', { goal: 'lost_all_n', n: 4, reward: 'draw', amount: 1 })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toBe(
      "All'arrivo: −2 Influenza a tutte le altre carte qui. Obiettivo: Che le carte in gioco perdano in tutto almeno 4 Influenza (tue o avversarie) → peschi una carta.",
    );
    const g = table(f);
    place(g, 0, 1, 'D2');
    place(g, 1, 1, 'D3');
    play(g); // −2 a D2 e a D3
    expect(g.s.lostAll).toBe(4);
    expect(done(g)).toBe(true);
  });

  it('sotto la soglia non basta', () => {
    const g = table([e('take', { target: 'foe_strongest_here', amount: 2 }), e('objective', { goal: 'lost_all_n', n: 4, reward: 'draw', amount: 1 })]);
    place(g, 1, 1, 'D3');
    play(g);
    expect(g.s.lostAll).toBe(2);
    expect(done(g)).toBe(false);
  });
});

describe('Rione segnato', () => {
  it('alla pesca segna un rione dove non hai carte; conducendolo, obiettivo compiuto', () => {
    const f = [e('mark_zone', { which: 'empty' }, { on: 'draw' }), e('objective', { goal: 'lead_flag', reward: 'charge_perm', amount: 1 })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toBe(
      "Alla pesca: Segna un rione a caso dove non hai carte, per l'obiettivo «condurre il rione segnato». Obiettivo: Condurre il rione segnato da questa carta → +1 Dado in ogni turno successivo.",
    );
    const g = table(f);
    place(g, 0, 0, 'D2');
    place(g, 0, 2, 'D2');
    g.s.sides[0].deck.unshift('FX');
    drawCard(g, 0);
    expect(g.s.sides[0].flags?.FX).toBe(1); // l'unico rione senza tue carte
    // L'avversario vede il segno, non il nome della carta.
    expect(buildView(g, 0).zones[1].flags).toEqual([{ side: 0, name: 'FX' }]);
    expect(buildView(g, 1).zones[1].flags).toEqual([{ side: 0, name: null }]);
    pass(g);
    expect(done(g)).toBe(false);
    place(g, 0, 1, 'D3');
    const perm = g.s.sides[0].chargePerm;
    pass(g);
    expect(done(g)).toBe(true);
    expect(g.s.sides[0].chargePerm).toBe(perm + 1);
  });

  it('in gioco segna questo rione', () => {
    const g = table([e('mark_zone', { which: 'here' })]);
    play(g, 2);
    expect(g.s.sides[0].flags?.FX).toBe(2);
  });

  it('la meta senza numero non chiede N', () => {
    const nParam = TEMPLATES.objective.params.find((x) => x.key === 'n')!;
    expect(nParam.showIf?.({ goal: 'lead_flag', n: 2 })).toBe(false);
    expect(nParam.showIf?.({ goal: 'lost_all_n', n: 2 })).toBe(true);
  });
});

describe('Elimina fino a un Costo totale', () => {
  it('carte avversarie a caso, senza superare il Costo totale', () => {
    const f = [e('eliminate', { target: 'foe_all', cb: 3 })];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toBe("All'arrivo: Elimina carte a caso fra tutte le carte avversarie, fino a un Costo totale di 3.");
    for (let seed = 1; seed <= 8; seed++) {
      const g = table(f, seed);
      const foes = [place(g, 1, 0, 'N01'), place(g, 1, 1, 'N02'), place(g, 1, 2, 'D3'), place(g, 1, 2, 'D5')];
      play(g);
      const gone = foes.filter((u) => !g.s.units.includes(u));
      const cost = gone.reduce((a, u) => a + g.db.cards[u.code!].cost, 0);
      expect(cost).toBeGreaterThanOrEqual(2);
      expect(cost).toBeLessThanOrEqual(3);
      expect(gone.some((u) => u.code === 'D5')).toBe(false);
    }
  });

  it('con un bersaglio di una carta sola il limite non c\'è', () => {
    expect(text([e('eliminate', { target: 'foe_weakest_here', cb: 3 })])).toBe("All'arrivo: Elimina la carta avversaria più debole qui.");
  });
});

describe('Ricompense con «Dopo l\'obiettivo»', () => {
  it('«Ruba» arriva fino a 6', () => {
    const f = [e('steal_pres', { target: 'foe_strongest_here', amount: 5 })];
    expect(validateEffects(f)).toBeNull();
    const g = table(f);
    const foe = place(g, 1, 1, 'D3');
    play(g);
    expect([presenceOf(g, foe), presenceOf(g, fxUnit(g))]).toEqual([0, 9]);
  });

  it("l'effetto «Dopo l'obiettivo» scatta appena l'obiettivo è compiuto", () => {
    const f = [
      e('objective', { goal: 'own_elim_n', n: 1, reward: 'none', amount: 1 }),
      e('revive', { from: 'eliminated', where: 'here', pm: 'plus', pres: 5, arrive: 'no' }, { after: 'objective' }),
    ];
    expect(validateEffects(f)).toBeNull();
    expect(text(f)).toContain("→ ricompensa negli effetti «Dopo l'obiettivo».");
    const g = table(f);
    play(g);
    const d2 = place(g, 0, 0, 'D2');
    eliminate(g, d2, 1);
    pass(g);
    expect(done(g)).toBe(true);
    const back = g.s.units.find((u) => u.code === 'D2')!;
    expect(back.zone).toBe(1);
    expect(presenceOf(g, back)).toBe(8);
  });
});

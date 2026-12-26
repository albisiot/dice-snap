// Affinità e talenti negli effetti delle carte: talenti dati e tolti, filtri, condizioni, Imprevisti che chiedono altro, inneschi.
import { describe, expect, it } from 'vitest';
import { THREATS } from '../src/data/threats';
import { affinityOf, computeBoard, freshRuntime, hasTalent } from '../src/engine/core';
import { cardTexts, specText, validateEffects } from '../src/engine/effects/compile';
import { condConflict } from '../src/engine/effects/helpers';
import { playTurn, resolveTurn, startTurn } from '../src/engine/game';
import type { Ability, CardDef, EffectSpec, Frame, G, Side, Threat } from '../src/engine/types';
import { affinityIfPlayed, buildView } from '../src/engine/view';
import { revealFx } from '../src/ui/revealFx';
import { dbWith, game, mk, place, playFromHand } from './helpers';

type Params = Record<string, number | string>;
const e = (template: string, params: Params = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const self = (n: number, p: Params = {}): Params => ({ target: 'self', amount: n, ...p });

// Rione 1 (scoperto dal turno 1): chiede Forza e Combattimento. Le carte «vaniglia» non hanno talenti.
const STRONG = mk('ST', 1, 2, [], ['cmb', 'str']);
const HALF = mk('HA', 1, 2, [], ['str']);

function play(effects: EffectSpec[], setup?: (g: G) => void, zone = 0, talents: Ability[] = [], others: CardDef[] = [], threats?: Threat[]) {
  const g = game(dbWith([mk('FX', 1, 3, effects, talents), STRONG, HALF, ...others], threats));
  setup?.(g);
  resolveTurn(g, [[playFromHand(g, 0, 'FX', zone)], []]);
  return g;
}
const unit = (g: G, code: string, side: Side = 0) => g.s.units.find((u) => u.code === code && u.side === side)!;
const pres = (g: G, code: string, side: Side = 0) => computeBoard(g).pres.get(unit(g, code, side).uid);

const talent = (ab: string, p: Params = {}) => e('ability', { target: 'self', ab, ...p });

describe('affinità prevista di una carta della mano', () => {
  const ahead = (g: G, code: string, zone = 0) => affinityIfPlayed(g, 0, g.s.sides[0].hand.find((h) => h.code === code)!, zone);
  const before = (code: string, setup?: (g: G) => void, others: CardDef[] = [], threats?: Threat[]) => {
    const g = game(dbWith([STRONG, HALF, mk('NO', 1, 2), ...others], threats));
    setup?.(g);
    playFromHand(g, 0, code, 0);
    return g;
  };

  it('è quella che prende davvero quando arriva', () => {
    for (const code of ['ST', 'HA', 'NO']) {
      const g = before(code);
      const n = ahead(g, code);
      expect(n).toBe({ ST: 2, HA: 1, NO: 0 }[code]);
      resolveTurn(g, [[{ hid: g.s.sides[0].hand.find((h) => h.code === code)!.hid, zone: 0 }], []]);
      expect(affinityOf(g, unit(g, code))).toBe(n);
    }
  });

  it('non cambia la partita, e nei rioni ancora coperti è 0', () => {
    const g = before('ST');
    const was = structuredClone(g.s);
    expect(ahead(g, 'ST', 1)).toBe(0);
    ahead(g, 'ST');
    expect(g.s).toEqual(was);
  });

  it('conta chi la raddoppia o la annulla, dalle carte e dagli Imprevisti', () => {
    const lens = (code: string, who: string, mode: string) => mk(code, 1, 2, [e('o_affinity', { who, mode })]);
    const cards = [lens('X2', 'own_here', 'double'), lens('X0', 'foe_here', 'none')];
    expect(ahead(before('ST', (g) => void place(g, 0, 0, 'X2'), cards), 'ST')).toBe(4);
    expect(ahead(before('ST', (g) => void place(g, 1, 0, 'X0'), cards), 'ST')).toBe(0);
    const twice = THREATS.map((t) => ({ ...t, effects: t.id === 'T02' ? [{ template: 't_affinity', params: { mode: 'double' } }] : undefined })) as Threat[];
    expect(ahead(before('ST', undefined, [], twice), 'ST')).toBe(4);
  });

  it("non svela una carta avversaria ancora coperta: per ora si vede l'affinità normale", () => {
    const cover = (g: G) => {
      place(g, 1, 0, 'X0').data.covered = 1;
    };
    const g = before('ST', cover, [mk('X0', 1, 2, [e('o_affinity', { who: 'foe_here', mode: 'none' })])]);
    expect(ahead(g, 'ST')).toBe(2);
  });

  it('un Evento non ne prende', () => {
    const event = { ...mk('EV', 1, 0, [], ['str']), kind: 'event' as const };
    expect(ahead(before('EV', undefined, [event]), 'EV')).toBe(0);
  });
});

describe('dare e togliere un talento', () => {
  it('dà l’affinità con l’Imprevisto che lo chiede', () => {
    expect(pres(play([talent('str')]), 'FX')).toBe(4);
    expect(pres(play([talent('asked')]), 'FX')).toBe(5); // Forza e Combattimento
    expect(pres(play([talent('mag')]), 'FX')).toBe(3); // qui non lo chiede
    expect(pres(play([talent('str')], undefined, 0, ['str']), 'FX')).toBe(4); // ce l'aveva già
  });

  it('toglierlo fa perdere l’affinità', () => {
    const g = play([talent('str', { target: 'foe_strongest_here', dir: 'down' })], (x) => void place(x, 1, 0, 'HA'));
    expect(hasTalent(g, unit(g, 'HA', 1), 'str')).toBe(false);
    expect(pres(g, 'HA', 1)).toBe(2);
    const both = play([talent('asked', { target: 'foe_strongest_here', dir: 'down' })], (x) => void place(x, 1, 0, 'ST'));
    expect(pres(both, 'ST', 1)).toBe(2);
  });

  it('dato due volte vale una volta sola; tolto, si può ridare', () => {
    const off = talent('str', { dir: 'down' });
    const has = (fx: EffectSpec[], t: Ability[] = []) => {
      const g = play(fx, undefined, 0, t);
      return hasTalent(g, unit(g, 'FX'), 'str');
    };
    expect(has([talent('str'), talent('str'), off])).toBe(false);
    expect(has([off])).toBe(false);
    expect(has([off], ['str'])).toBe(false);
    expect(has([off, talent('str')], ['str'])).toBe(true);
  });

  it('«Se lo fai» scatta solo se il talento è cambiato davvero', () => {
    const fx = [talent('str'), e('give', self(5), { link: 'then' })];
    expect(pres(play(fx), 'FX')).toBe(3 + 1 + 5);
    expect(pres(play(fx, undefined, 0, ['str']), 'FX')).toBe(3 + 1);
  });

  it('in un rione coperto conta quando l’Imprevisto si scopre; «tutti quelli chiesti» lì non fa niente', () => {
    const g = play([talent('int')], undefined, 1);
    expect(pres(g, 'FX')).toBe(3);
    startTurn(g); // turno 2: Intelletto e Magia
    expect(pres(g, 'FX')).toBe(4);
    const h = play([talent('asked')], undefined, 1);
    startTurn(h);
    expect(pres(h, 'FX')).toBe(3);
  });

  it('«Se lo fai» si può rivolgere alla stessa carta, e una pedina non ha talenti', () => {
    const fx = [talent('str', { target: 'own_random_here' }), e('give', { target: 'prev_unit', amount: 5 }, { link: 'then' })];
    expect(validateEffects(fx)).toBeNull();
    expect(pres(play(fx, (g) => void place(g, 0, 0, 'N01')), 'N01')).toBe(1 + 1 + 5);
    const tok = play([e('tokens', { n: 1, pres: 1, where: 'here', side: 'own', name: 'Gregario' }), ...fx]);
    const t = tok.s.units.find((u) => !u.code)!;
    expect(computeBoard(tok).pres.get(t.uid)).toBe(1);
  });
});

describe('filtri, condizioni e conteggi', () => {
  it('«con affinità» e «senza affinità» come bersaglio, per i «Sempre» e per gli inneschi', () => {
    const table = (g: G) => {
      place(g, 0, 0, 'HA');
      place(g, 0, 0, 'N01');
    };
    const give = (tf: string) => play([e('give', { target: 'own_all_here', amount: 2, tf })], table);
    expect([pres(give('affine'), 'HA'), pres(give('affine'), 'N01')]).toEqual([5, 1]);
    expect([pres(give('plain'), 'HA'), pres(give('plain'), 'N01')]).toEqual([3, 3]);
    const buff = play([e('o_buff', { scope: 'here', amount: 1, tf: 'affine' })], table);
    expect([pres(buff, 'HA'), pres(buff, 'N01')]).toEqual([4, 1]);
    const count = play([e('give', self(1, { each: 'pick', kw: 'own', kz: 'here', kf: 'affine' }))], table);
    expect(pres(count, 'FX')).toBe(4);

    const react = [e('give', self(1), { on: 'own_play_here', ef: 'affine' })];
    const g = game(dbWith([mk('FX', 1, 3, react), HALF]));
    place(g, 0, 0, 'FX');
    resolveTurn(g, [[playFromHand(g, 0, 'N05', 0), playFromHand(g, 0, 'HA', 0)], []]);
    expect(pres(g, 'FX')).toBe(4);
  });

  it('«se questa carta ha affinità qui» e «per ogni punto di affinità»', () => {
    const at = (p: Params, talents: Ability[], zone = 0) => pres(play([e('give', self(4, p))], undefined, zone, talents), 'FX')! - 3;
    expect(at({ cond: 'self_affine' }, ['str'])).toBe(4 + 1);
    expect(at({ cond: 'self_affine' }, [])).toBe(0);
    expect(at({ cond: 'self_affine' }, ['str'], 1)).toBe(0);
    expect(at({ cond: 'self_plain' }, [])).toBe(4);
    expect(at({ cond: 'self_plain' }, ['str'])).toBe(1);
    expect(at({ each: 'affinity_self' }, ['str', 'cmb'])).toBe(8 + 2);
    expect(at({ cond: 'count_cmp', qk: 'affinity_self', qc: 'ge', qn: 2 }, ['str'])).toBe(1);
    expect(pres(play([e('o_per', { count: 'affinity_self', amount: 2, cap: 9 })], undefined, 0, ['str', 'cmb']), 'FX')).toBe(3 + 2 + 4);
    expect(condConflict('self_affine', 'self_plain')).toMatch(/non possono/);
  });
});

describe('«Sempre»: l’affinità vale doppio o non conta', () => {
  const both = (g: G) => {
    place(g, 0, 0, 'ST');
    place(g, 1, 0, 'ST');
  };
  it('per le carte scelte', () => {
    const aff = (who: string, mode: string, extra: EffectSpec[] = []) => {
      const g = play([e('o_affinity', { who, mode }), ...extra], both);
      return [affinityOf(g, unit(g, 'ST')), affinityOf(g, unit(g, 'ST', 1))];
    };
    expect(aff('own_here', 'double')).toEqual([4, 2]);
    expect(aff('foe_here', 'none')).toEqual([2, 0]);
    expect(aff('own_all', 'none')).toEqual([0, 2]);
    // Due «doppio» non fanno ×4; «non conta» vince.
    expect(aff('own_here', 'double', [e('o_affinity', { who: 'own_all', mode: 'double' })])).toEqual([4, 2]);
    expect(aff('own_here', 'double', [e('o_affinity', { who: 'own_all', mode: 'none' })])).toEqual([0, 2]);
  });

  it('con la regola di un Imprevisto che la raddoppia già, resta doppia', () => {
    const threats = THREATS.map((t) => ({ ...t, effects: t.id === 'T02' ? [{ template: 't_affinity', params: { mode: 'double' } }] : undefined })) as Threat[];
    const g = play([e('o_affinity', { who: 'own_here', mode: 'double' })], both, 0, [], [], threats);
    expect([affinityOf(g, unit(g, 'ST')), affinityOf(g, unit(g, 'ST', 1))]).toEqual([4, 4]);
  });

  it('con una condizione che dipende dai totali il calcolo non gira in tondo', () => {
    const g = play([e('o_affinity', { who: 'own_here', mode: 'double', cond: 'winning_here' })], (x) => void place(x, 0, 0, 'ST'));
    expect(affinityOf(g, unit(g, 'ST'))).toBe(4);
    const h = play([e('o_affinity', { who: 'own_here', mode: 'double', cond: 'losing_here' })], (x) => void place(x, 0, 0, 'ST'));
    expect(affinityOf(h, unit(h, 'ST'))).toBe(2);
  });

  it('smette quando la carta perde l’effetto', () => {
    const g = play([e('o_affinity', { who: 'foe_here', mode: 'none' })], both);
    unit(g, 'FX').silenced = true;
    expect(affinityOf(g, unit(g, 'ST', 1))).toBe(2);
  });
});

describe('cambiare i talenti chiesti da un Imprevisto', () => {
  const asks = (g: G, z = 0) => g.s.threats[z].abilities;

  it('chiede anche, chiede solo, non chiede più', () => {
    const before = JSON.stringify(THREATS);
    expect(asks(play([e('threat_ask', { mode: 'add', ab: 'mag' })]))).toEqual(['str', 'cmb', 'mag']);
    expect(asks(play([e('threat_ask', { mode: 'add', ab: 'str' })]))).toEqual(['str', 'cmb']);
    expect(asks(play([e('threat_ask', { mode: 'only', ab: 'mag' })]))).toEqual(['mag']);
    expect(asks(play([e('threat_ask', { mode: 'drop', ab: 'str' })]))).toEqual(['cmb']);
    // «Il primo talento di questa carta»: il principale; senza talenti non cambia niente.
    expect(asks(play([e('threat_ask', { mode: 'add', ab: 'best' })], undefined, 0, ['stl', 'int']))).toEqual(['str', 'cmb', 'stl']);
    expect(asks(play([e('threat_ask', { mode: 'add', ab: 'best' })]))).toEqual(['str', 'cmb']);
    expect(asks(play([talent('tec'), e('threat_ask', { mode: 'add', ab: 'best' })]))).toEqual(['str', 'cmb', 'tec']);
    expect(asks(play([talent('stl', { dir: 'down' }), e('threat_ask', { mode: 'add', ab: 'best' })], undefined, 0, ['stl', 'int']))).toEqual(['str', 'cmb', 'int']);
    const many = play(['mag', 'psy', 'tec'].map((ab) => e('threat_ask', { mode: 'add', ab })));
    expect(asks(many)).toEqual(['str', 'cmb', 'mag', 'psy']);
    // L'Imprevisto del catalogo resta com'era.
    expect(JSON.stringify(THREATS)).toBe(before);
  });

  it('la carta con quel talento prende l’affinità', () => {
    expect(pres(play([e('threat_ask', { mode: 'add', ab: 'best' })], undefined, 0, ['stl']), 'FX')).toBe(4);
  });

  it('solo se è scoperto', () => {
    const g = play([e('threat_ask', { mode: 'only', ab: 'mag' })], undefined, 1);
    expect(asks(g, 1)).toEqual(['int', 'mag']);
    const all = play([e('threat_ask', { where: 'all', mode: 'only', ab: 'tec' })], undefined, 1);
    expect([asks(all, 0), asks(all, 1)]).toEqual([['tec'], ['int', 'mag']]);
    const other = play([e('threat_ask', { where: 'other', mode: 'only', ab: 'tec' })], undefined, 1);
    expect(asks(other, 0)).toEqual(['tec']);
  });
});

describe('«Quando si scopre un Imprevisto»', () => {
  it('scatta ai turni 2 e 3, oppure solo per il suo rione', () => {
    const any = mk('FX', 1, 3, [e('give', self(1), { on: 'threat_revealed' })]);
    const here = mk('HE', 1, 3, [e('give', self(1), { on: 'threat_here' })]);
    const g = game(dbWith([any, here]));
    place(g, 0, 0, 'FX');
    place(g, 1, 2, 'HE');
    const seen: (number | undefined)[][] = [];
    while (g.s.phase !== 'over') {
      seen.push([pres(g, 'FX'), pres(g, 'HE', 1)]);
      playTurn(g, [[], []]);
    }
    expect(seen).toEqual([[3, 3], [4, 3], [5, 4], [5, 4], [5, 4], [5, 4]]);
  });

  it('l’Imprevisto è già scoperto quando la reazione guarda l’affinità', () => {
    const g = game(dbWith([mk('FX', 1, 3, [e('give', self(4, { cond: 'self_affine' }), { on: 'threat_here' })], ['mag'])]));
    place(g, 0, 1, 'FX');
    playTurn(g, [[], []]);
    expect(pres(g, 'FX')).toBe(3 + 1 + 4);
  });
});

describe('testi, vista e svelamento', () => {
  it('i testi si leggono come frasi', () => {
    const t = (template: string, params: Params, extra: Partial<EffectSpec> = {}) => {
      const x = specText(e(template, params, extra));
      return `${x.label}: ${x.body}`;
    };
    expect(t('ability', { target: 'own_random_here', ab: 'str' })).toBe("All'arrivo: Dà il talento Forza a un'altra tua carta a caso qui.");
    expect(t('ability', { target: 'foe_strongest_here', ab: 'mag', dir: 'down' })).toBe("All'arrivo: Toglie il talento Magia alla carta avversaria più forte qui.");
    expect(t('ability', { target: 'own_all_here', ab: 'asked' })).toBe("All'arrivo: Dà alle tue altre carte qui i talenti chiesti dall'Imprevisto del loro rione.");
    expect(t('o_buff', { scope: 'here', amount: 1, tf: 'affine' })).toBe('Sempre: Le tue altre carte con affinità qui hanno +1 Influenza.');
    expect(t('o_affinity', { who: 'own_here' })).toBe("Sempre: L'affinità delle tue carte qui vale doppio (fino a +6).");
    expect(t('threat_ask', { mode: 'add', ab: 'best' })).toBe("All'arrivo: L'Imprevisto di questo rione chiede anche il primo talento di questa carta, se è scoperto.");
    expect(t('draw', { n: 1 }, { on: 'threat_revealed' })).toBe('Quando si scopre un Imprevisto: Peschi una carta.');
    // Un Evento può dare un talento alle tue carte, ma non a sé stesso.
    const ev = (target: string) => [talent('str', { target })];
    expect(validateEffects(ev('own_random_here'), 'event')).toBeNull();
    expect(validateEffects(ev('self'), 'event')).toMatch(/questa carta/);
    expect(cardTexts({ ...mk('EV', 1, 0, ev('own_random_here')), kind: 'event' })[0].body).toBe('Dà il talento Forza a una tua carta a caso qui.');
  });

  it('il talento cambiato si vede nel dettaglio e sulla carta, non su una carta coperta', () => {
    const g = game(dbWith([mk('FX', 1, 3, [talent('str')])]));
    const p = playFromHand(g, 0, 'FX', 0);
    g.rt.frames = [];
    resolveTurn(g, [[p], []]);
    const frames = g.rt.frames!;
    const view = (f: Frame, viewer: Side) => buildView({ s: f.state, db: g.db, decide: g.decide, rt: freshRuntime(true) }, viewer);
    const i = frames.findIndex((f) => f.fx?.code === 'FX');
    const uid = unit(g, 'FX').uid;
    const fx = revealFx(view(frames[i - 1], 0), view(frames[i], 0), frames[i], frames[i - 1].state);
    expect(fx.units.get(uid)!.badges.map((b) => b.t)).toEqual(['+1', '+FOR']);
    expect(buildView(g, 0).zones[0].units[0][0].talents).toEqual({ str: 1 });
    // Due talenti insieme: un segno solo.
    const h = game(dbWith([mk('FX', 1, 3, [talent('asked')])]));
    const q = playFromHand(h, 0, 'FX', 0);
    h.rt.frames = [];
    resolveTurn(h, [[q], []]);
    const fr = h.rt.frames!;
    const j = fr.findIndex((f) => f.fx?.code === 'FX');
    const two = revealFx(view(fr[j - 1], 0), view(fr[j], 0), fr[j], fr[j - 1].state);
    expect(two.units.get(unit(h, 'FX').uid)!.badges.map((b) => b.t)).toEqual(['+2', '+2 talenti']);
    unit(g, 'FX').data.covered = 1;
    expect(buildView(g, 1).zones[0].units[0][0].talents).toEqual({});
  });
});

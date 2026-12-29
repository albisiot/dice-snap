// EDITOR: elenchi divisi in gruppi con la ricerca, effetti che nascono già validi, avvisi, «Annulla»-«Duplica»,
// partita di prova e Imprevisti creati.
import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/data/catalog';
import { blankCard, checkCustomCard, cleanIncoming } from '../src/data/custom';
import { THREATS } from '../src/data/threats';
import {
  cleanThreatMods,
  customOverride,
  dropThreatRefs,
  mergeThreats,
  nextThreatId,
  remapThreatRefs,
  sameThreatName,
  threatCounts,
  threatName,
  threatRefs,
  threatsFor,
  threatsWith,
  type ThreatOverride,
} from '../src/data/threatMods';
import { CONFIG } from '../src/engine/config';
import { EVENT_MOMENTS, EVENT_NEVER, buildDb, specError, specLabel, specText, validateEffects, withDefaults } from '../src/engine/effects/compile';
import { EVENT_FILTERS } from '../src/engine/effects/helpers';
import { idleWarning } from '../src/engine/effects/idle';
import { ON_MOMENTS, TEMPLATES, TEMPLATE_LIST, TRIGGERS, type MomentKey } from '../src/engine/effects/templates';
import { setExtraThreats } from '../src/engine/effects/threatList';
import { newMatch, replay, trialMatch } from '../src/engine/match';
import type { CardDef, EffectSpec } from '../src/engine/types';
import { OTHER, condGroup, filterGroup, optionGroup, splitFields, targetGroup, templateGroup, triggerGroup } from '../src/ui/editorGroups';
import { searchOptions } from '../src/ui/editorParts';
import { MOMENT_ORDER, addEffect, duplicateEffect, fromSpec, moveEffect, setKind, setLink, setMoment, setTemplate, templatesFor, toSpecs } from '../src/ui/editorSpecs';
import { cleanPayload, decodeShare, encodeShare } from '../src/ui/share';

const deck = CARDS.slice(0, CONFIG.deckSize).map((c) => c.code);

describe('Elenchi divisi in gruppi', () => {
  it('ogni azione, innesco, filtro e voce lunga ha il suo gruppo', () => {
    const lost: string[] = [];
    for (const t of TEMPLATE_LIST) {
      if (templateGroup(t) === OTHER) lost.push(t.id);
      for (const d of t.params) {
        const g = optionGroup(d);
        if (g) for (const o of d.options ?? []) if (g(o.v) === OTHER) lost.push(`${t.id}.${d.key}.${o.v}`);
      }
    }
    for (const t of TRIGGERS) if (triggerGroup(t.v) === OTHER) lost.push(t.v);
    for (const f of EVENT_FILTERS) if (filterGroup(f.v) === OTHER) lost.push(f.v);
    expect(lost).toEqual([]);
    expect(targetGroup('foe_strongest_here')).toBe('Una carta avversaria');
    expect(targetGroup('foe_weakest_each')).toBe("Carte avversarie, più d'una");
    expect(condGroup('threat_mag')).toBe('Imprevisto e affinità');
  });

  it('la ricerca ignora accenti e maiuscole, e guarda anche gruppo e spiegazione', () => {
    const list = [
      { v: 'a', label: 'Dà Influenza', group: 'Influenza', hint: '+2 Influenza a questa carta.' },
      { v: 'b', label: 'Elimina una carta', group: 'Togliere carte' },
      { v: 'c', label: 'Pesca', group: 'La mano', hint: 'Peschi 1 carta.' },
    ];
    expect(searchOptions(list, 'da').map((o) => o.v)).toEqual(['a']);
    expect(searchOptions(list, 'CARTA').map((o) => o.v)).toEqual(['b', 'a', 'c']);
    expect(searchOptions(list, 'mano pesc').map((o) => o.v)).toEqual(['c']);
    expect(searchOptions(list, '  ')).toHaveLength(3);
    expect(searchOptions(list, 'zzz')).toHaveLength(0);
  });

  it('«Altre opzioni» tiene i campi rari e quelli che dipendono da loro, e conta quelli in uso', () => {
    const t = TEMPLATES.give;
    const p = withDefaults(t, { target: 'foe_all_here' });
    const plain = splitFields(t, p);
    expect(plain.used).toBe(0);
    expect(plain.main.map((d) => d.key)).toEqual(expect.arrayContaining(['target', 'tf', 'cond']));
    expect(plain.main.map((d) => d.key)).not.toContain('each');
    const used = splitFields(t, { ...p, each: 'pick', cond: 'count_cmp' });
    expect(used.used).toBe(1);
    // «Dove» conta le carte di «Ripeti per ogni…»: sta con lui; «Conteggio» sta con la condizione.
    expect(used.rare.map((d) => d.key)).toContain('kz');
    expect(used.main.map((d) => d.key)).toContain('qk');
  });

  it('un filtro su «questa carta» non si mostra, perché non conta', () => {
    const t = TEMPLATES.give;
    const keys = (target: string) => splitFields(t, withDefaults(t, { target })).main.map((d) => d.key);
    expect(keys('self')).not.toContain('tf');
    expect(keys('own_all_here')).toContain('tf');
  });
});

describe('I filtri si leggono sempre nel testo', () => {
  it('nelle reazioni e nella mano, da soli e come secondo filtro', () => {
    const bad: string[] = [];
    for (const on of [{ on: 'own_play_any' }, { on: 'hidden', hw: 'own_play', hp: 'hand' }]) {
      const base: EffectSpec = { template: 'give', params: { target: 'own_random_any' }, ...on };
      const one = specLabel({ ...base, ef: 'cost_le', en: 3 });
      for (const f of EVENT_FILTERS) {
        if (f.v === 'none' || f.v === 'cost_le') continue;
        const a = specLabel({ ...base, ef: f.v, en: 3, ec: CARDS[0].code });
        const b = specLabel({ ...base, ef: 'cost_le', en: 3, ef2: f.v, en2: 2, ec2: CARDS[0].code });
        if (a === specLabel(base) || b === one || / ,| {2}|undefined/.test(a + b)) bad.push(`${on.on} ${f.v}: ${a} / ${b}`);
      }
    }
    expect(bad).toEqual([]);
    expect(specLabel({ template: 'give', params: {}, on: 'hidden', hw: 'own_play', hp: 'hand', ef: 'shielded' })).toContain('con uno Scudo');
  });
});

describe('Effetti nel modulo', () => {
  it('leggere e riscrivere un effetto non perde niente, nemmeno i campi nuovi', () => {
    const specs: EffectSpec[] = [
      { template: 'give', params: {}, on: 'own_play_any', ef: 'cost_le', en: 2, ef2: 'named', ec2: 'C03', limit: 'turn' },
      { template: 'give', params: { target: 'own_random_any' }, on: 'hidden', hw: 'own_discard', hp: 'deck', ef: 'tal_mag', limit: 'game' },
      { template: 'take', params: { target: 'foe_random_any' }, on: 'discard' },
    ];
    const back = toSpecs(specs.map(fromSpec));
    back.forEach((s, i) => {
      const { params: _p, ...rest } = s;
      const { params: _q, ...want } = specs[i];
      expect(rest).toEqual(want);
      expect(specText(s)).toEqual(specText(specs[i]));
    });
  });

  it('un effetto nuovo non parte mai in errore, neanche in un Evento', () => {
    for (const kind of [undefined, 'event'] as const) expect(validateEffects(toSpecs(addEffect([], kind)), kind)).toBeNull();
  });

  it('scegliere un momento o un\'azione dà sempre un effetto valido', () => {
    const bad: string[] = [];
    for (const kind of [undefined, 'event'] as const) {
      const moments = MOMENT_ORDER.filter((m) => !kind || EVENT_MOMENTS.includes(m));
      for (const m of moments) {
        const start = setMoment(addEffect([], kind), 0, m, kind);
        for (const t of templatesFor(m, kind)) {
          const e = setTemplate(start, 0, t.id, kind);
          expect(e[0].template).toBe(t.id);
          const err = specError(toSpecs(e)[0], kind);
          if (err) bad.push(`${kind ?? 'personaggio'} ${m} ${t.id}: ${err}`);
        }
      }
    }
    expect(bad).toEqual([]);
  }, 60_000);

  it('le azioni che un Evento non può fare non si propongono', () => {
    const ids = templatesFor('arrive', 'event').map((t) => t.id);
    for (const id of EVENT_NEVER) expect(ids).not.toContain(id);
  });

  it('da personaggio a Evento: momenti e scelte si sistemano', () => {
    const e = [fromSpec({ template: 'give', params: { target: 'self' }, on: 'endTurn' }), fromSpec({ template: 'draw', params: {}, on: 'own_play_any' })];
    expect(validateEffects(toSpecs(setKind(e, 'event')), 'event')).toBeNull();
  });

  it('duplica, sposta e lega', () => {
    const one = addEffect([]);
    const two = duplicateEffect(one, 0);
    expect(two).toHaveLength(2);
    expect(two[0].id).not.toBe(two[1].id);
    two[1].params.n = 5;
    expect(two[0].params.n).not.toBe(5);
    expect(moveEffect(two, 1, -1).map((e) => e.id)).toEqual([two[1].id, two[0].id]);
    const linked = setLink([fromSpec({ template: 'take', params: {}, on: 'own_play_any' }), fromSpec({ template: 'o_buff', params: {} })], 1, 'then');
    expect(validateEffects(toSpecs(linked))).toBeNull();
    expect(toSpecs(linked)[1]).toMatchObject({ on: 'own_play_any', link: 'then' });
  });
});

describe('Avvisi: combinazioni che non fanno niente', () => {
  const c = { cost: 2 };
  const warn = (e: EffectSpec, card: Partial<CardDef> = c) => idleWarning([e], 0, { cost: 2, ...card });
  it('a fine partita non c\'è un altro turno', () => {
    expect(warn({ template: 'no_play', params: {}, on: 'gameEnd' })).toContain('fine partita');
    expect(warn({ template: 'no_play', params: {} })).toBeNull();
    expect(warn({ template: 'give', params: {}, on: 'gameEnd' })).toBeNull();
  });
  it('dadi, carta colpita, obiettivi e forma successiva che mancano', () => {
    expect(warn({ template: 'give', params: { cond: 'roll_even' } })).toContain('dado');
    expect(idleWarning([{ template: 'roll', params: {} }, { template: 'give', params: { cond: 'roll_even' }, link: 'then' }], 1, c)).toBeNull();
    expect(warn({ template: 'give', params: { cond: 'prev_foe' } })).toContain('legato');
    expect(warn({ template: 'give', params: { cond: 'objective' } })).toContain('Obiettivo');
    expect(warn({ template: 'transform', params: { target: 'self', into: 'next' } })).toContain('forma successiva');
    expect(warn({ template: 'transform', params: { target: 'self', into: 'next' } }, { next: 'C03' })).toBeNull();
  });
  it('turni impossibili', () => {
    expect(warn({ template: 'give', params: { cond: 'only_turn_1', cond2: 'only_turn_2', cj: 'and' } })).toContain('insieme');
    expect(warn({ template: 'give', params: { cond: 'upto_turn_2' } }, { cost: 5 })).toContain('Costa 5');
    expect(warn({ template: 'give', params: { cond: 'upto_turn_2' } })).toBeNull();
    expect(warn({ template: 'give', params: {}, on: 'delay', delay: 5 }, { cost: 4 })).toContain('Ritardo');
  });
  it('sulle carte del catalogo gli avvisi sono rari', () => {
    const said = CARDS.flatMap((x) => x.effects.map((_, i) => idleWarning(x.effects, i, x)).filter(Boolean).map((w) => `${x.code} ${w}`));
    expect(said).toEqual([]);
  });
});

describe('Partita di prova', () => {
  const card: CardDef = { ...blankCard('X00', 'Carta di prova'), cost: 5, effects: [{ template: 'draw', params: {}, on: 'draw' }] };
  it('la carta è in mano al primo turno, con i Dadi per giocarla, e la partita si rifà uguale', () => {
    for (const seed of [1, 2, 3]) {
      const rec = trialMatch(CARDS, THREATS, deck, 'easy', seed, { card });
      const g = replay(rec);
      expect(g.s.sides[0].hand.map((h) => h.code)).toContain('X00');
      expect(g.s.sides[0].charge).toBeGreaterThanOrEqual(5);
      expect(g.s.sides[1].charge).toBeLessThan(5);
      // «Alla pesca» è scattato: la carta è arrivata pescandola.
      expect(g.s.sides[0].hand).toHaveLength(CONFIG.startingHand + 2);
      expect(JSON.stringify(replay(structuredClone(rec)).s)).toBe(JSON.stringify(g.s));
    }
  });
  it('una carta già nel mazzo si prova com\'è adesso nel modulo', () => {
    const edited = { ...CARDS[0], presence: 27 };
    const rec = trialMatch(CARDS, THREATS, deck, 'easy', 4, { card: edited });
    expect(rec.decks[0]).toEqual(deck);
    expect(replay(rec).db.cards[CARDS[0].code].presence).toBe(27);
    expect(replay(rec).s.sides[0].hand.map((h) => h.code)).toContain(CARDS[0].code);
  });
  it('l\'Imprevisto da provare sta nel primo rione, anche se è speciale', () => {
    const threat = { id: 'U00', name: 'Di prova', place: 'Rione nuovo', abilities: [], special: true };
    const s = replay(trialMatch(CARDS, THREATS, deck, 'easy', 5, { threat })).s;
    expect(s.threats[0].id).toBe('U00');
    expect(new Set([...s.threats, ...s.reserve].map((t) => t.id)).size).toBe(s.threats.length + s.reserve.length);
    expect(s.threats).toHaveLength(CONFIG.zones);
  });
  it('una partita normale non cambia', () => {
    const rec = newMatch(CARDS, THREATS, deck, 'easy', 6);
    expect(rec.trial).toBeUndefined();
    expect(replay(rec).s.sides[0].charge).toBe(1);
  });
});

describe('Imprevisti creati', () => {
  const made: ThreatOverride = { name: 'Limbo', place: 'Altrove', abilities: ['mag'], effects: [], special: true };
  it('si aggiungono a quelli ufficiali e si ricontrollano', () => {
    const { threats, errors } = threatsWith({ U00: made, U01: { name: '', place: 'X' }, T01: { name: 'Nuovo nome' } });
    expect(threats).toHaveLength(THREATS.length + 1);
    expect(threats.at(-1)).toMatchObject({ id: 'U00', name: 'Limbo', special: true });
    expect(threats[0].name).toBe('Nuovo nome');
    expect(errors).toHaveLength(1);
    expect(customOverride(threats.at(-1)!)).toEqual(made);
    expect(threatCounts({ U00: made, T01: {} }).text).toBe('1 modificato e 1 creato');
    expect(nextThreatId(['U00', 'U02'])).toBe('U01');
    expect(sameThreatName('U05', ' limbo ', threats)).toContain('Limbo');
  });
  it('una carta può portarne in gioco uno, e il testo dice il suo nome', () => {
    const { threats } = threatsWith({ U00: made });
    const e: EffectSpec = { template: 'threat_change', params: { mode: 'pick', tid: 'U00', where: 'here' } };
    expect(specError(e)).toBeNull();
    expect(specText(e).body).toContain('Limbo');
    const card = { ...blankCard('X00', 'Porta il Limbo'), effects: [e] };
    expect(checkCustomCard(card).error).toBeNull();
    expect(() => buildDb([...CARDS, card], threats)).not.toThrow();
    setExtraThreats(THREATS);
    expect(specError(e)).not.toBeNull();
  });
  it('unire: gli uguali non si ripetono, i nomi uguali cambiano, i codici si sistemano', () => {
    const other = { ...made, abilities: ['psy'] as ThreatOverride['abilities'] };
    const m = mergeThreats({ U00: made }, { U00: other, U03: made, T02: { name: 'Altro' } });
    expect(m.same).toEqual(['Limbo']);
    expect(m.map).toEqual({ U00: 'U01', U03: 'U00' });
    expect(m.mods.U01).toMatchObject({ name: 'Limbo (2)', abilities: ['psy'] });
    expect(m.mods.U00).toBe(made);
    expect(m.changed).toEqual(['Altro']);
    const e: EffectSpec[] = [{ template: 'threat_change', params: { mode: 'pick', tid: 'U00' } }, { template: 'give', params: {}, link: 'then' }, { template: 'draw', params: {} }];
    expect(threatRefs(e)).toEqual(['U00']);
    expect(threatRefs(remapThreatRefs(e, m.map))).toEqual(['U01']);
    expect(dropThreatRefs(e, 'U00').map((x) => x.template)).toEqual(['draw']);
    expect(threatsFor([e], { U00: made, U01: other })).toEqual({ U00: made });
    expect(threatsFor([e.slice(2)], { U00: made })).toBeUndefined();
    expect(threatName('U00', { U00: made })).toBe('Limbo');
  });
  it('viaggiano in un link insieme alle carte che li usano', async () => {
    setExtraThreats(THREATS);
    const card = { ...blankCard('X00', 'Porta il Limbo'), effects: [{ template: 'threat_change', params: { mode: 'pick', tid: 'U07', where: 'here' } }] };
    const { payload, discarded } = await decodeShare(await encodeShare({ v: 1, custom: [card], threats: { U07: made } }));
    expect(discarded).toEqual([]);
    expect(payload.custom).toHaveLength(1);
    expect(payload.threats).toEqual({ U07: made });
    // Senza l'Imprevisto la carta non è valida.
    expect(cleanIncoming([card]).cards).toHaveLength(0);
    expect(cleanPayload({ v: 1, threats: { U00: made, U07: { ...made, name: 'x'.repeat(80) }, U999: made } }).discarded).toHaveLength(2);
    expect(cleanThreatMods({ U00: { name: 'Solo nome' } }).discarded).toHaveLength(1);
  });
});

it('ogni momento delle azioni si può scegliere nell\'EDITOR', () => {
  for (const m of ON_MOMENTS) if (!TRIGGERS.some((t) => t.v === m.v)) expect(MOMENT_ORDER).toContain(m.v as MomentKey);
});

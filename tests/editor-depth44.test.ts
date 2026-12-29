// EDITOR: una ricerca sola per tutte le azioni, di ogni momento, che capisce anche le parole di tutti i giorni.
import { describe, expect, it } from 'vitest';
import { specText, validateEffects } from '../src/engine/effects/compile';
import { TEMPLATE_LIST, TEMPLATES } from '../src/engine/effects/templates';
import { searchOptions, type PickOption } from '../src/ui/editorParts';
import { addEffect, fromSpec, setTemplate, templatesElsewhere, templatesFor, toSpecs } from '../src/ui/editorSpecs';

const option = (id: string): PickOption => ({ v: id, label: TEMPLATES[id].label, hint: specText({ template: id, params: {} }).body });
const all = [...templatesFor('arrive').map((t) => option(t.id)), ...templatesElsewhere('arrive').map((x) => option(x.t.id))];
const find = (q: string) => searchOptions(all, q, true).map((o) => o.v);

describe('Ricerca unica delle azioni', () => {
  it('ci sono tutte le azioni, una volta sola, da qualunque momento', () => {
    const want = TEMPLATE_LIST.filter((t) => t.id !== 'none').map((t) => t.id).sort();
    for (const m of ['arrive', 'ongoing', 'hand'] as const) {
      const ids = [...templatesFor(m), ...templatesElsewhere(m).map((x) => x.t)].map((t) => t.id).filter((x) => x !== 'none');
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.sort()).toEqual(want);
    }
    // Un Evento non ha «Sempre».
    expect(templatesElsewhere('arrive', 'event').some((x) => x.moment === 'ongoing')).toBe(false);
  });

  it('le parole di tutti i giorni', () => {
    expect(find('protegge')).toEqual(expect.arrayContaining(['guard_card', 'shield', 'untouchable', 'survive']));
    expect(find('resiste')[0]).toBe('survive');
    expect(find('sconto')).toEqual(expect.arrayContaining(['o_cost', 'h_cost_per']));
    for (const q of ['cura', 'potenzia', 'rinforza']) expect(find(q), q).toEqual(expect.arrayContaining(['give', 'o_buff']));
    expect(find('congela')).toEqual(expect.arrayContaining(['silence', 'no_play']));
    expect(find('uccide')[0]).toBe('eliminate');
    expect(find('cura tutte').length).toBeGreaterThan(0);
    // Le parole esatte vengono prima.
    expect(TEMPLATES[find('scudo')[0]].label.toLowerCase()).toContain('scudo');
    expect(searchOptions(all, 'uccide')).toEqual([]);
  });

  it("scegliere un'azione di un altro momento cambia il momento", () => {
    const start = [fromSpec({ template: 'give', params: { target: 'self', amount: 1 } })];
    const next = setTemplate(start, 0, 'untouchable');
    expect(next[0]).toMatchObject({ moment: 'ongoing', template: 'untouchable' });
    expect(validateEffects(toSpecs(next))).toBeNull();
    expect(setTemplate(next, 0, 'h_cost_per')[0].moment).toBe('hand');
    expect(setTemplate(next, 0, 'eliminate')[0].moment).toBe('arrive');
    // Un'azione che c'è già nel momento scelto non lo cambia.
    const end = [fromSpec({ template: 'give', params: {}, on: 'endTurn' })];
    expect(setTemplate(end, 0, 'eliminate')[0].moment).toBe('endTurn');
    // Un effetto legato segue quello prima: niente azioni di altri momenti.
    const two = addEffect(start);
    const linked = two.map((x, k) => (k === 1 ? { ...x, link: 'then' } : x));
    expect(setTemplate(linked, 1, 'untouchable')[1].template).not.toBe('untouchable');
  });

  it('ogni azione, scelta da qualunque momento, dà un effetto valido', () => {
    const start = [fromSpec({ template: 'give', params: { target: 'self', amount: 1 } })];
    for (const o of all) {
      if (o.v === 'none' || o.v === 'rerun_prev') continue;
      const s = toSpecs(setTemplate(start, 0, o.v));
      expect(s[0].template).toBe(o.v);
      expect(validateEffects(s), o.v).toBeNull();
    }
  });
});

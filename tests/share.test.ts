// Comodità: condivisione con link/codice, service worker, controlli rinforzati.
import { describe, expect, it } from 'vitest';
import { applyOverrides, CARDS, STARTER_DECK } from '../src/data/catalog';
import { validateSpec } from '../src/engine/effects/compile';
import type { EffectSpec } from '../src/engine/types';
import { cleanPayload, codeFromText, decodeShare, encodeShare, overridesFor, shareLink, type SharePayload } from '../src/ui/share';
import { precacheList, swSource } from '../scripts/sw';

const b64url = (s: string) => Buffer.from(s, 'utf8').toString('base64url');

describe('condivisione: codice e link', () => {
  it('mazzo e carte fanno il giro completo', async () => {
    const p: SharePayload = {
      v: 1,
      deck: { name: 'Il mio mazzo', cards: STARTER_DECK },
      cards: { C01: { cost: 2, effects: [{ template: 'draw', params: { n: 1 } }] } },
    };
    const code = await encodeShare(p);
    expect(code[0]).toBe('z');
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    const { payload, discarded } = await decodeShare(code);
    expect(discarded).toEqual([]);
    expect(payload).toEqual(p);
  });

  it('il codice di un mazzo da solo è corto e leggibile', async () => {
    const p: SharePayload = { v: 1, deck: { name: 'Città · Ombre', cards: STARTER_DECK } };
    const code = await encodeShare(p);
    expect(code.startsWith('mC01B01V02')).toBe(true);
    expect(code.length).toBeLessThan(60);
    expect(codeFromText(shareLink(code, 'https://x.it/'))).toBe(code);
    expect((await decodeShare(code)).payload).toEqual(p);
    await expect(decodeShare('mC01B0.QQ')).rejects.toThrow(/mazzo/);
    await expect(decodeShare('mc01b01.QQ')).rejects.toThrow(/mazzo/);
    await expect(decodeShare('mC01.QQ.QQ')).rejects.toThrow(/mazzo/);
  });

  it('legge anche il codice senza compressione («j»)', async () => {
    const code = 'j' + b64url(JSON.stringify({ v: 1, deck: { name: 'X', cards: ['C01'] } }));
    const { payload } = await decodeShare(code);
    expect(payload.deck).toEqual({ name: 'X', cards: ['C01'] });
  });

  it('trova il codice in un link, in «alea=…» o da solo', () => {
    const link = shareLink('zABCDEF', 'https://esempio.it/alea/?x=1#vecchio');
    expect(link).toBe('https://esempio.it/alea/?x=1#alea=zABCDEF');
    expect(codeFromText(link)).toBe('zABCDEF');
    expect(codeFromText('  guarda qui: https://esempio.it/#alea=zQWERTY ')).toBe('zQWERTY');
    expect(codeFromText('alea=jAAAAA')).toBe('jAAAAA');
    expect(codeFromText('zAbC_d-12')).toBe('zAbC_d-12');
    expect(codeFromText('ciao a tutti')).toBeNull();
    expect(codeFromText('')).toBeNull();
  });

  it('codici rovinati: errore chiaro, niente eccezioni strane', async () => {
    await expect(decodeShare('zAAAA')).rejects.toThrow(/incompleto|rovinato/);
    await expect(decodeShare('x' + b64url('{}'))).rejects.toThrow(/non è valido/);
    await expect(decodeShare('j' + b64url('non json'))).rejects.toThrow(/incompleto|rovinato/);
    await expect(decodeShare('j' + b64url(JSON.stringify({ v: 2 })))).rejects.toThrow(/versione/);
    await expect(decodeShare('j' + b64url(JSON.stringify({ v: 1 })))).rejects.toThrow(/vuoto/);
    const full = await encodeShare({ v: 1, deck: { name: 'X', cards: STARTER_DECK }, cards: { C01: { cost: 2 } } });
    expect(full[0]).toBe('z');
    await expect(decodeShare(full.slice(0, full.length - 6))).rejects.toThrow();
  });

  it('il nome del mazzo si accorcia; senza nome ne riceve uno', () => {
    expect(cleanPayload({ v: 1, deck: { name: 'a'.repeat(99), cards: [] } }).payload.deck!.name).toHaveLength(40);
    expect(cleanPayload({ v: 1, deck: { cards: ['C01'] } }).payload.deck!.name).toBe('Mazzo ricevuto');
    expect(() => cleanPayload({ v: 1, deck: { name: 'x', cards: [1, 2] } })).toThrow(/mazzo/);
    expect(() => cleanPayload({ v: 1, deck: { name: 'x', cards: Array(61).fill('C01') } })).toThrow(/mazzo/);
  });

  it('carte ricevute: si tengono solo le modifiche valide', () => {
    const raw = JSON.parse(`{
      "v": 1,
      "cards": {
        "C01": { "cost": 3 },
        "C02": { "effects": [{ "template": "constructor" }] },
        "C03": { "effects": [{ "template": "give", "params": null }] },
        "C04": { "cost": 99 },
        "ZZ9": { "cost": 1 },
        "__proto__": { "cost": 1 },
        "C05": "testo",
        "C06": { "cost": 2, "colore": "rosso" }
      }
    }`);
    const { payload, discarded } = cleanPayload(raw);
    expect(Object.keys(payload.cards!).sort()).toEqual(['C01', 'C06']);
    expect(payload.cards!.C06).toEqual({ cost: 2 });
    expect(discarded.join(' ')).toMatch(/C02/);
    expect(discarded.join(' ')).toMatch(/C03/);
    expect(discarded.join(' ')).toMatch(/C04/);
    expect(discarded.join(' ')).toMatch(/ZZ9/);
    expect(discarded.join(' ')).toMatch(/C05/);
    expect(({} as Record<string, unknown>).cost).toBeUndefined();
  });

  it('un Evento ricevuto passa i controlli dei tipi', () => {
    const { payload, discarded } = cleanPayload({ v: 1, cards: { C01: { kind: 'event', effects: [{ template: 'draw', params: { n: 1 } }] } } });
    expect(discarded).toEqual([]);
    expect(payload.cards!.C01.kind).toBe('event');
  });

  it('le modifiche allegate a un mazzo sono solo quelle delle sue carte', () => {
    const o = { C01: { cost: 1 }, C02: { cost: 2 }, B01: { cost: 3 } };
    expect(overridesFor(['C01', 'B01', 'V02'], o)).toEqual({ C01: { cost: 1 }, B01: { cost: 3 } });
  });
});

describe('controlli rinforzati sulle modifiche', () => {
  const spec = (x: unknown) => validateSpec(x as EffectSpec);
  it('nomi che non sono modelli né limiti', () => {
    expect(spec({ template: 'constructor' })).toMatch(/sconosciuto/);
    expect(spec({ template: 'toString', params: {} })).toMatch(/sconosciuto/);
    expect(spec({ template: 5 })).toMatch(/sconosciuto/);
    expect(spec([])).toMatch(/non valido/);
    expect(spec({ template: 'give', params: {}, on: 'own_play', limit: 'constructor' })).toMatch(/Limite/);
  });
  it('parametri e «per ogni» del tipo giusto', () => {
    expect(spec({ template: 'give', params: null })).toMatch(/Parametri/);
    expect(spec({ template: 'give', params: [] })).toMatch(/Parametri/);
    expect(spec({ template: 'give', params: {}, onEach: 'sì' })).toMatch(/vero o falso/);
    expect(spec({ template: 'give', params: {} })).toBeNull();
  });
  it('una modifica malformata non blocca il catalogo', () => {
    const bad = JSON.parse('{"C01":"x","C02":[1],"C03":{"effects":[{"template":"valueOf"}]}}');
    const { cards, errors } = applyOverrides(CARDS, bad);
    expect(errors).toHaveLength(3);
    expect(cards.find((c) => c.code === 'C03')!.effects).toEqual(CARDS.find((c) => c.code === 'C03')!.effects);
  });
});

describe('service worker', () => {
  it('elenco dei file: la pagina come «./», niente sw.js, mappe o index.html', () => {
    const list = precacheList(['assets/a.js', 'index.html', 'assets/a.js.map', 'assets/b.css'], ['favicon.svg', 'sw.js', 'icons/x.png']);
    expect(list).toEqual(['./', 'assets/a.js', 'assets/b.css', 'favicon.svg', 'icons/x.png']);
  });
  it('il testo generato contiene versione ed elenco, ed è JavaScript valido', () => {
    const src = swSource('abc123', ['./', 'assets/a.js']);
    expect(src).toContain('"alea-abc123"');
    expect(src).toContain('["./","assets/a.js"]');
    expect(() => new Function(src)).not.toThrow();
  });
});

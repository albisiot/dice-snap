import { describe, expect, it } from 'vitest';
import { forViewer } from '../src/engine/view';

/** Nel registro e nelle didascalie «A» e «B» diventano «tu» e «l'avversario», per chi guarda. */
describe('Registro: tu e l’avversario al posto di A e B', () => {
  const cases: [string, string, string][] = [
    ['Si svela per primo A.', 'Ti sveli per primo.', "Si svela per primo l'avversario."],
    ['Vince A!', 'Vinci tu!', "Vince l'avversario!"],
    ['A: {0} nel rione 1.', 'Tu: {0} nel rione 1.', 'Avversario: {0} nel rione 1.'],
    ['A: Evento Fuga nel rione 2', 'Tu: Evento Fuga nel rione 2', 'Avversario: Evento Fuga nel rione 2'],
    ['A sposta Gufo', 'Sposti Gufo', "L'avversario sposta Gufo"],
    ['A attiva {0}.', 'Attivi {0}.', "L'avversario attiva {0}."],
    ["A completa l'obiettivo di Volti!", "Completi l'obiettivo di Volti!", "L'avversario completa l'obiettivo di Volti!"],
    ['A scarta Staffetta.', 'Scarti Staffetta.', "L'avversario scarta Staffetta."],
    ['A rimescola 3 carte nel mazzo e ne pesca altrettante.', 'Rimescoli 3 carte nel mazzo e ne pesca altrettante.', "L'avversario rimescola 3 carte nel mazzo e ne pesca altrettante."],
    [
      'A scambia una carta della sua mano con una della mano avversaria.',
      'Scambi una carta della tua mano con una della mano avversaria.',
      "L'avversario scambia una carta della sua mano con una della tua.",
    ],
    ['A doveva giocare almeno una carta: ne gioca una il caso.', 'Dovevi giocare almeno una carta: ne gioca una il caso.', "L'avversario doveva giocare almeno una carta: ne gioca una il caso."],
    ['{0}: il totale di A nel rione 1 resta fermo a 5.', '{0}: il tuo totale nel rione 1 resta fermo a 5.', "{0}: il totale dell'avversario nel rione 1 resta fermo a 5."],
    ['Il totale di A nel rione 3 resta fermo a 0.', 'Il tuo totale nel rione 3 resta fermo a 0.', "Il totale dell'avversario nel rione 3 resta fermo a 0."],
    ['Il veleno toglie 1 Influenza a una carta nella mano di A.', 'Il veleno toglie 1 Influenza a una carta nella tua mano.', "Il veleno toglie 1 Influenza a una carta nella mano dell'avversario."],
    ['Una carta condannata di A non è stata giocata in tempo.', 'Una tua carta condannata non è stata giocata in tempo.', "Una carta condannata dell'avversario non è stata giocata in tempo."],
    ['Le carte di A le gioca il caso: 2 carte.', 'Le tue carte le gioca il caso: 2 carte.', "Le carte dell'avversario le gioca il caso: 2 carte."],
    ['La prima carta di A va nel rione 2 invece che nel rione 1.', 'La tua prima carta va nel rione 2 invece che nel rione 1.', "La prima carta dell'avversario va nel rione 2 invece che nel rione 1."],
    ['Nebbia: una carta a A.', 'Nebbia: una carta a te.', "Nebbia: una carta all'avversario."],
  ];
  it.each(cases)('%s', (raw, mine, foe) => {
    expect(forViewer(raw, 0)).toBe(mine);
    expect(forViewer(raw, 1)).toBe(foe);
    // Per l'altro lato le parti si scambiano.
    const other = raw.replace(/\bA\b/, 'B');
    expect(forViewer(other, 1)).toBe(mine);
    expect(forViewer(other, 0)).toBe(foe);
  });

  it('lascia stare le frasi senza i lati', () => {
    for (const t of ['Imprevisto nel rione 1: Il Faro si spegne.', '— Turno 2 —', 'A giro: Poi +1.', 'Fine del turno', 'La partita finisce in parità.']) {
      expect(forViewer(t, 0)).toBe(t);
      expect(forViewer(t, 1)).toBe(t);
    }
  });
});

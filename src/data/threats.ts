// Gli Imprevisti di Alea: ognuno chiede alcune abilità e premia le carte adatte (affinità).
// Due Imprevisti dello stesso luogo non escono nella stessa partita.
import type { Threat } from '../engine/types';

export const THREATS: Threat[] = [
  { id: 'T01', name: 'Incendio alla Fonderia', place: 'Fonderia', abilities: ['res', 'tec'] },
  { id: 'T02', name: 'Rissa al Mercato', place: 'Mercato', abilities: ['str', 'cmb'] },
  { id: 'T03', name: 'Furto alla Zecca', place: 'Zecca', abilities: ['stl', 'per'] },
  { id: 'T04', name: 'Nebbia sul Porto', place: 'Porto', abilities: ['per', 'luk'] },
  { id: 'T05', name: 'Il Campanile crolla', place: 'Campanile', abilities: ['str', 'spd'] },
  { id: 'T06', name: 'Libri maledetti', place: 'Biblioteca', abilities: ['int', 'mag'] },
  { id: 'T07', name: 'Partita truccata', place: 'Bisca', abilities: ['luk', 'psy'] },
  { id: 'T08', name: "Piena dell'Acquedotto", place: 'Acquedotto', abilities: ['res', 'str'] },
  { id: 'T09', name: 'Sabotaggio a teatro', place: 'Teatro', abilities: ['psy', 'stl'] },
  { id: 'T10', name: 'Risveglio al Cimitero', place: 'Cimitero', abilities: ['mag', 'wil'] },
  { id: 'T11', name: "Cometa sull'Osservatorio", place: 'Osservatorio', abilities: ['int', 'luk'] },
  { id: 'T12', name: "Torneo dell'Arena", place: 'Arena', abilities: ['cmb', 'spd'] },
  { id: 'T13', name: 'Giardini velenosi', place: 'Giardini', abilities: ['wil', 'per'] },
  { id: 'T14', name: 'Labirinto delle Catacombe', place: 'Catacombe', abilities: ['per', 'stl'] },
  { id: 'T15', name: 'Il Faro si spegne', place: 'Faro', abilities: ['tec', 'spd'] },
  { id: 'T16', name: 'Sciopero dei portuali', place: 'Porto', abilities: ['wil', 'str'] },
  { id: 'T17', name: 'Assalto alla carovana', place: 'Strada Maestra', abilities: ['res', 'cmb'] },
  { id: 'T18', name: 'Eclissi sulla Piazza', place: 'Piazza dei Dadi', abilities: ['mag', 'psy', 'int'] },
];

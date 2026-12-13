// Nomi dell'ambientazione. Per rinominare un concetto basta cambiarlo qui:
// li usano sia i testi generati dei modelli di effetto sia l'interfaccia.
import type { Ability, Faction, Family, Rarity } from './types';

export const GAME_TITLE = 'ALEA';
export const GAME_SUBTITLE = 'Tre rioni, sei turni, un solo lancio';

export const W = {
  pres: 'Influenza', // la Presenza della specifica
  die: 'Dado', // un'unità di Carica
  dice: 'Dadi', // la Carica della specifica
  zone: 'rione',
  zones: 'rioni',
  Zone: 'Rione',
  Zones: 'Rioni',
  threat: 'Imprevisto',
  threats: 'Imprevisti',
  token: 'pedina',
  tokens: 'pedine',
} as const;

export const ABILITY_NAMES: Record<Ability, string> = {
  str: 'Forza',
  spd: 'Velocità',
  res: 'Resistenza',
  int: 'Intelletto',
  wil: 'Volontà',
  per: 'Percezione',
  luk: 'Fortuna',
  mag: 'Magia',
  psy: 'Psiche',
  cmb: 'Combattimento',
  tec: 'Tecnologia',
  stl: 'Furtività',
};

export const ABILITY_SHORT: Record<Ability, string> = {
  str: 'FOR',
  spd: 'VEL',
  res: 'RES',
  int: 'INT',
  wil: 'VOL',
  per: 'PER',
  luk: 'FRT',
  mag: 'MAG',
  psy: 'PSI',
  cmb: 'CMB',
  tec: 'TEC',
  stl: 'FUR',
};

export const FAMILY_NAMES: Record<Family, string> = {
  body: 'Corpo',
  mind: 'Mente',
  arcane: 'Arcano',
  craft: 'Mestiere',
};

export const FACTION_NAMES: Record<Faction, string> = {
  hero: 'Custodi',
  villain: 'Bari',
  neutral: 'Vagabondi',
};

export const FACTION_ONE: Record<Faction, string> = {
  hero: 'Custode',
  villain: 'Baro',
  neutral: 'Vagabondo',
};

export const RARITY_NAMES: Record<Rarity, string> = {
  1: 'Legno',
  2: 'Rame',
  3: 'Argento',
  4: 'Oro',
  5: 'Ossidiana',
};

export const TOKEN_NAMES: Record<string, string> = {
  gregario: 'Gregario',
  scheggia: 'Scheggia',
  esca: 'Esca',
  ombra: 'Ombra',
};

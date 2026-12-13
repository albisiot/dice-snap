// Il bot (sezione 10). «Goloso»: prova ogni carta in ogni rione su una copia della partita,
// tiene la giocata che migliora di più il punteggio e ripete finché ci sono Dadi.
import { CONFIG } from './config';
import { canMoveInto, card, cloneG, other } from './core';
import { botDecider, scoreFor } from './deciders';
import { canActivateNow, canMoveNow, resolveTurn, validatePlays } from './game';
import { hashSeed, makeRng } from './rng';
import type { Db, G, Move, Play, Rarity, Side } from './types';

export type BotLevel = 'easy' | 'normal' | 'hard';

export const BOT_LEVELS: { v: BotLevel; label: string; help: string }[] = [
  { v: 'easy', label: 'Facile', help: 'Gioca a caso fra le giocate valide.' },
  { v: 'normal', label: 'Normale', help: 'Goloso: sceglie la giocata che migliora di più il tabellone.' },
  { v: 'hard', label: 'Difficile', help: "Goloso, e tiene conto delle carte avversarie che ha visto." },
];

export interface BotPlan {
  plays: Play[];
  acts: number[];
  moves?: Move[];
}

/** Le giocate che il bot si aspetta dall'avversario: solo le carte della sua mano che ha visto. */
function expectedFoePlays(g: G, side: Side): Play[] {
  const foe = other(side);
  const seenCodes = new Set(g.s.sides[side].seen.flatMap((x) => x.codes ?? []));
  if (seenCodes.size === 0) return [];
  const known = g.s.sides[foe].hand.filter((h) => seenCodes.has(h.code));
  if (known.length === 0) return [];
  // Un'ipotesi semplice, senza «indovinare dentro l'indovinare»: ogni carta vista nel rione dove l'avversario
  // sta peggio, finché i suoi Dadi bastano.
  const plays: Play[] = [];
  for (const hc of known) {
    for (const z of [0, 1, 2]) {
      const trial = [...plays, { hid: hc.hid, zone: z }];
      if (!validatePlays(g, foe, trial)) {
        plays.push({ hid: hc.hid, zone: z });
        break;
      }
    }
  }
  return plays;
}

function simulate(g: G, side: Side, plays: Play[], acts: number[], foePlays: Play[], moves: Move[] = []): number {
  const g2 = cloneG(g, { quiet: true, deciders: [botDecider, botDecider] });
  const both: [Play[], Play[]] = side === 0 ? [plays, foePlays] : [foePlays, plays];
  const bothActs: [number[], number[]] = side === 0 ? [acts, []] : [[], acts];
  const bothMoves: [Move[], Move[]] = side === 0 ? [moves, []] : [[], moves];
  try {
    resolveTurn(g2, both, bothActs, bothMoves);
  } catch {
    return -Infinity;
  }
  // Carte in mano con un segno: conviene giocarle (la condanna le scarta, il veleno le indebolisce).
  let marked = 0;
  for (const hc of g.s.sides[side].hand) {
    if (plays.some((p) => p.hid === hc.hid)) continue;
    if (hc.doomTurn !== undefined && hc.doomTurn <= g.s.turn) marked -= 0.15;
    if (hc.poison) marked -= 0.01 * hc.poison;
  }
  // Un piccolo premio per i Dadi spesi: quelli non spesi si perdono.
  return scoreFor(g2, side) + 0.02 * g2.s.sides[side].spent + marked;
}

function greedy(g: G, side: Side, foePlays: Play[]): BotPlan {
  const plays: Play[] = [];
  const acts: number[] = [];
  const moves: Move[] = [];
  let best = simulate(g, side, plays, acts, foePlays);

  // Prima gli spostamenti delle carte «Spostabili»: si fanno prima di tutto il resto.
  for (const u of g.s.units) {
    if (u.side !== side || !canMoveNow(g, u)) continue;
    let pick: Move | null = null;
    for (let z = 0; z < CONFIG.zones; z++) {
      if (!canMoveInto(g, u, z, side)) continue;
      const trial = [...moves, { uid: u.uid, zone: z }];
      if (validatePlays(g, side, plays, acts, trial)) continue;
      const sc = simulate(g, side, plays, acts, foePlays, trial);
      if (sc > best + 1e-6) {
        best = sc;
        pick = { uid: u.uid, zone: z };
      }
    }
    if (pick) moves.push(pick);
  }

  for (const u of g.s.units) {
    if (u.side !== side || !canActivateNow(g, u)) continue;
    const trial = [...acts, u.uid];
    if (validatePlays(g, side, plays, trial, moves)) continue;
    const sc = simulate(g, side, plays, trial, foePlays, moves);
    if (sc > best + 1e-6) {
      best = sc;
      acts.push(u.uid);
    }
  }

  const hand = g.s.sides[side].hand;
  for (let step = 0; step < hand.length; step++) {
    let cand: Play | null = null;
    let candScore = -Infinity;
    for (const hc of hand) {
      if (plays.some((p) => p.hid === hc.hid)) continue;
      for (let z = 0; z < CONFIG.zones; z++) {
        const trial = [...plays, { hid: hc.hid, zone: z }];
        if (validatePlays(g, side, trial, acts, moves)) continue;
        const sc = simulate(g, side, trial, acts, foePlays, moves);
        if (sc > candScore) {
          candScore = sc;
          cand = { hid: hc.hid, zone: z };
        }
      }
    }
    if (!cand || candScore <= best + 1e-6) break;
    plays.push(cand);
    best = candScore;
  }
  return moves.length ? { plays, acts, moves } : { plays, acts };
}

function randomPlan(g: G, side: Side): BotPlan {
  const rnd = makeRng(hashSeed(g.s.rng, side, g.s.turn, 'easy'));
  const hand = g.s.sides[side].hand.slice();
  for (let i = hand.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [hand[i], hand[j]] = [hand[j], hand[i]];
  }
  const plays: Play[] = [];
  for (const hc of hand) {
    if (rnd() < 0.15) continue;
    const zones = [0, 1, 2].sort(() => rnd() - 0.5);
    for (const z of zones) {
      const trial = [...plays, { hid: hc.hid, zone: z }];
      if (!validatePlays(g, side, trial)) {
        plays.push({ hid: hc.hid, zone: z });
        break;
      }
    }
  }
  const acts: number[] = [];
  for (const u of g.s.units) {
    if (u.side === side && canActivateNow(g, u) && !validatePlays(g, side, plays, [...acts, u.uid]) && rnd() < 0.7) acts.push(u.uid);
  }
  return { plays, acts };
}

export function chooseBotPlays(g: G, side: Side, level: BotLevel = 'normal'): BotPlan {
  if (g.s.phase !== 'plan') return { plays: [], acts: [] };
  if (level === 'easy') return randomPlan(g, side);
  const foePlays = level === 'hard' ? expectedFoePlays(g, side) : [];
  return greedy(g, side, foePlays);
}

/** Mazzo del bot: per ogni carta del giocatore, un personaggio diverso della stessa rarità. */
export function botDeckFor(db: Db, playerDeck: string[], seed: number): string[] {
  const rnd = makeRng(hashSeed(seed, 'deck'));
  const byRarity = new Map<Rarity, string[]>();
  for (const code of Object.keys(db.cards)) {
    const r = db.cards[code].rarity;
    if (!byRarity.has(r)) byRarity.set(r, []);
    byRarity.get(r)!.push(code);
  }
  const used = new Set(playerDeck);
  const deck: string[] = [];
  for (const code of playerDeck) {
    const r = card({ db } as G, code).rarity;
    let picked: string | undefined;
    for (const delta of [0, -1, 1, -2, 2, -3, 3, -4, 4]) {
      const list = (byRarity.get((r + delta) as Rarity) ?? []).filter((c) => !used.has(c));
      if (list.length) {
        picked = list[Math.floor(rnd() * list.length)];
        break;
      }
    }
    if (!picked) picked = Object.keys(db.cards).find((c) => !deck.includes(c))!;
    used.add(picked);
    deck.push(picked);
  }
  return deck;
}

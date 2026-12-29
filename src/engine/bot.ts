// Il bot (sezione 10). «Goloso»: prova ogni carta in ogni rione su una copia della partita,
// tiene la giocata che migliora di più il punteggio e ripete finché ci sono Dadi.
import { CONFIG } from './config';
import { catalogCodes, canMoveInto, card, cloneG, computeBoard, foreseeDelays, other } from './core';
import { ALL_FACES, botDecider, overDice, scoreFor, TWO_FACES } from './deciders';
import { canActivateNow, canMoveNow, playTurn, resolveTurn, seesFirst, validatePlays } from './game';
import { hashSeed, makeRng } from './rng';
import type { Db, DiceTrial, G, Move, Play, Rarity, Side } from './types';

export type BotLevel = 'easy' | 'normal' | 'hard';

export const BOT_LEVELS: { v: BotLevel; label: string; help: string }[] = [
  { v: 'easy', label: 'Facile', help: 'Gioca a caso fra le giocate valide.' },
  { v: 'normal', label: 'Normale', help: 'Goloso: sceglie la giocata che migliora di più il tabellone.' },
  {
    v: 'hard',
    label: 'Difficile',
    help: 'Pensa fino alla fine della partita: confronta più piani, immagina cosa potresti avere in mano (non guarda le tue carte) e gioca Eventi e reazioni al momento giusto.',
  },
];

export interface BotPlan {
  plays: Play[];
  acts: number[];
  moves?: Move[];
}

/** Quello che il bot si aspetta (o sa, se vede prima la giocata) dall'avversario. */
type FoePlan = { plays: Play[]; acts?: number[]; moves?: Move[] };
const NO_FOE: FoePlan = { plays: [] };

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

/** Quanto vale una giocata; se fa lanciare dei dadi, la media su facce diverse (il bot non sa che cosa uscirà). */
function simulate(g: G, side: Side, plays: Play[], acts: number[], foe: FoePlan, moves: Move[] = [], faces = ALL_FACES): number {
  return overDice((dice) => simulateOnce(g, side, plays, acts, foe, moves, dice), faces);
}

function simulateOnce(g: G, side: Side, plays: Play[], acts: number[], foe: FoePlan, moves: Move[], dice: DiceTrial): number {
  const g2 = cloneG(g, { quiet: true, deciders: [botDecider, botDecider] });
  g2.rt.dice = dice;
  const fa = foe.acts ?? [];
  const fm = foe.moves ?? [];
  const both: [Play[], Play[]] = side === 0 ? [plays, foe.plays] : [foe.plays, plays];
  const bothActs: [number[], number[]] = side === 0 ? [acts, fa] : [fa, acts];
  const bothMoves: [Move[], Move[]] = side === 0 ? [moves, fm] : [fm, moves];
  try {
    resolveTurn(g2, both, bothActs, bothMoves);
    foreseeDelays(g2);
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

function greedy(g: G, side: Side, foePlays: FoePlan, faces = ALL_FACES): BotPlan {
  const plays: Play[] = [];
  const acts: number[] = [];
  const moves: Move[] = [];
  let best = simulate(g, side, plays, acts, foePlays, moves, faces);

  // Prima gli spostamenti delle carte «Spostabili»: si fanno prima di tutto il resto.
  for (const u of g.s.units) {
    if (u.side !== side || !canMoveNow(g, u)) continue;
    let pick: Move | null = null;
    for (let z = 0; z < CONFIG.zones; z++) {
      if (!canMoveInto(g, u, z, side)) continue;
      const trial = [...moves, { uid: u.uid, zone: z }];
      if (validatePlays(g, side, plays, acts, trial)) continue;
      const sc = simulate(g, side, plays, acts, foePlays, trial, faces);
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
    const sc = simulate(g, side, plays, trial, foePlays, moves, faces);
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
        const sc = simulate(g, side, trial, acts, foePlays, moves, faces);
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

// ---------- «Difficile»: guarda avanti ----------
//
// 1. Candidati: il piano goloso, più i migliori trovati con una ricerca «a
//    fascio» (tiene i 3 piani parziali migliori a ogni carta aggiunta: così
//    trova le coppie che valgono solo insieme, come Evento + reazione).
// 2. Mondi: copie della partita in cui la mano avversaria non vista è
//    rimescolata con il suo mazzo, e anche l'ordine dei mazzi è ignoto. Il bot
//    non sbircia: in ogni mondo l'avversario gioca il suo piano goloso.
// 3. Ogni candidato si gioca in ogni mondo fino alla fine della partita (turni
//    seguenti con una regola veloce) e vince quello col punteggio medio migliore.

export const HARD = { worlds: 6, cands: 10, beam: 4, depth: 6 };

function shuffleIn<T>(a: T[], rnd: () => number) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
}

/** Un mondo possibile, visto da side: mano avversaria non vista e mazzi rimescolati. keep: carte avversarie viste (per hid). */
function determinize(g: G, side: Side, w: number, keep: ReadonlySet<number> = new Set()): G {
  const g2 = cloneG(g, { quiet: true, deciders: [botDecider, botDecider] });
  const rnd = makeRng(hashSeed(g.s.rng, side, g.s.turn, 'world', w));
  const seen = new Set(g.s.sides[side].seen.flatMap((x) => x.codes ?? []));
  const fs = g2.s.sides[other(side)];
  const hidden = fs.hand.filter((h) => !seen.has(h.code) && !keep.has(h.hid));
  // In ordine alfabetico prima di mescolare: il mondo dipende solo da quali carte
  // l'avversario ha fra mano e mazzo, non da quali ha davvero in mano.
  const pool = [...hidden.map((h) => h.code), ...fs.deck].sort();
  shuffleIn(pool, rnd);
  hidden.forEach((h, i) => {
    h.code = pool[i];
  });
  fs.deck = pool.slice(hidden.length);
  const own = g2.s.sides[side].deck.sort();
  shuffleIn(own, rnd);
  g2.s.rng = hashSeed(g.s.rng, side, g.s.turn, 'rng', w);
  // Ogni mondo ha i suoi dadi: tutte le facce, una per mondo.
  g2.rt.dice = { i: w, n: 0 };
  return g2;
}

/** Regola veloce per i turni futuri: ogni carta, dalla più forte, nel rione dove si sta peggio. */
function quickPlan(g: G, side: Side): Play[] {
  const foe = other(side);
  const b = computeBoard(g);
  const margin = [0, 1, 2].map((z) => (g.s.zones[z].destroyed ? Infinity : b.totals[z][side] - b.totals[z][foe]));
  // Dove vince chi ha meno, le carte ci vanno per ultime.
  const late = (z: number) => (b.rules?.low[z] ? 1000 : 0);
  const pres = (hid: number) => {
    const hc = g.s.sides[side].hand.find((h) => h.hid === hid)!;
    return card(g, hc.code).presence + hc.presMod;
  };
  const hand = g.s.sides[side].hand.slice().sort((a, c) => pres(c.hid) - pres(a.hid));
  const plays: Play[] = [];
  for (const hc of hand) {
    const zones = [0, 1, 2].filter((z) => margin[z] !== Infinity).sort((a, c) => margin[a] + late(a) - margin[c] - late(c));
    for (const z of zones) {
      const trial = [...plays, { hid: hc.hid, zone: z }];
      if (!validatePlays(g, side, trial)) {
        plays.push({ hid: hc.hid, zone: z });
        margin[z] += pres(hc.hid);
        break;
      }
    }
  }
  return plays;
}

function rollout(g: G, side: Side, maxTurns: number): number {
  for (let n = 0; g.s.phase !== 'over' && n < maxTurns; n++) playTurn(g, [quickPlan(g, 0), quickPlan(g, 1)]);
  return scoreFor(g, side);
}

const playsKey = (plays: Play[]) => plays.map((p) => `${p.hid}@${p.zone}`).sort().join(',');
const planKey = (p: BotPlan) => `${playsKey(p.plays)}|${p.acts.slice().sort().join(',')}|${(p.moves ?? []).map((m) => `${m.uid}@${m.zone}`).sort().join(',')}`;

/** Ricerca a fascio sulle carte da giocare (attivazioni e spostamenti presi dal piano goloso). */
function beamPlans(g: G, side: Side, foePlays: FoePlan, base: BotPlan, width: number): BotPlan[] {
  const { acts } = base;
  const moves = base.moves ?? [];
  const hand = g.s.sides[side].hand;
  let frontier: { plays: Play[]; score: number }[] = [{ plays: [], score: simulate(g, side, [], acts, foePlays, moves, TWO_FACES) }];
  const all = [...frontier];
  const tried = new Set([playsKey([])]);
  for (let step = 0; step < hand.length && frontier.length; step++) {
    const next: { plays: Play[]; score: number }[] = [];
    for (const node of frontier) {
      for (const hc of hand) {
        if (node.plays.some((p) => p.hid === hc.hid)) continue;
        for (let z = 0; z < CONFIG.zones; z++) {
          const trial = [...node.plays, { hid: hc.hid, zone: z }];
          const k = playsKey(trial);
          if (tried.has(k)) continue;
          tried.add(k);
          if (validatePlays(g, side, trial, acts, moves)) continue;
          next.push({ plays: trial, score: simulate(g, side, trial, acts, foePlays, moves, TWO_FACES) });
        }
      }
    }
    next.sort((a, b) => b.score - a.score);
    frontier = next.slice(0, width);
    all.push(...frontier);
  }
  all.sort((a, b) => b.score - a.score);
  return all.map((n) => (moves.length ? { plays: n.plays, acts, moves } : { plays: n.plays, acts }));
}

function hardPlan(g: G, side: Side, known?: BotPlan): BotPlan {
  const foe = other(side);
  const expected: FoePlan = known ?? { plays: expectedFoePlays(g, side) };
  const base = greedy(g, side, expected);
  const cands = new Map<string, BotPlan>([[planKey(base), base]]);
  const add = (p: BotPlan) => {
    if (cands.size < HARD.cands && !cands.has(planKey(p))) cands.set(planKey(p), p);
  };
  // Per trovare i candidati bastano due facce dei dadi: a confrontarli sono i mondi, uno per faccia.
  add(greedy(g, side, NO_FOE, TWO_FACES));
  for (const p of beamPlans(g, side, expected, base, HARD.beam)) add(p);
  const list = [...cands.values()];
  if (list.length === 1) return base;

  const value = list.map(() => 0);
  for (let w = 0; w < HARD.worlds; w++) {
    // La giocata vista resta quella in ogni mondo; cambia solo il resto della mano.
    const gw = determinize(g, side, w, new Set(known?.plays.map((p) => p.hid)));
    const fp = known ?? greedy(gw, foe, { plays: expectedFoePlays(gw, foe) }, [w]);
    list.forEach((p, i) => {
      const g3 = cloneG(gw, { quiet: true, deciders: [botDecider, botDecider] });
      const [a, b] = side === 0 ? [p, fp] : [fp, p];
      try {
        playTurn(g3, [a.plays, b.plays], [a.acts, b.acts], [a.moves ?? [], b.moves ?? []]);
        value[i] += rollout(g3, side, HARD.depth);
      } catch {
        value[i] -= 100;
      }
    });
  }
  let best = 0;
  for (let i = 1; i < list.length; i++) if (value[i] > value[best] + 1e-9) best = i;
  return list[best];
}

/**
 * La giocata del bot. known: la giocata dell'avversario, se il bot la vede prima di scegliere
 * (effetto «Vedi la giocata avversaria prima della tua»); il Facile la ignora e gioca a caso.
 */
export function chooseBotPlays(g: G, side: Side, level: BotLevel = 'normal', known?: BotPlan): BotPlan {
  if (g.s.phase !== 'plan') return { plays: [], acts: [] };
  if (level === 'easy') return randomPlan(g, side);
  if (level === 'hard') return hardPlan(g, side, known);
  return greedy(g, side, known ?? NO_FOE);
}

/** Le giocate di due bot in un turno: chi vede prima la giocata avversaria sceglie per secondo, sapendola. */
type Pick = (g: G, side: Side, level: BotLevel, known?: BotPlan) => BotPlan;
export function chooseBothPlans(g: G, levels: [BotLevel, BotLevel], pick: Pick = chooseBotPlays): [BotPlan, BotPlan] {
  const sf = ([0, 1] as Side[]).find((sd) => seesFirst(g, sd));
  if (sf === undefined) return [pick(g, 0, levels[0]), pick(g, 1, levels[1])];
  const first = pick(g, other(sf), levels[other(sf)]);
  const second = pick(g, sf, levels[sf], first);
  return sf === 0 ? [second, first] : [first, second];
}

/** Mazzo del bot: per ogni carta del giocatore, un personaggio diverso della stessa rarità. */
export function botDeckFor(db: Db, playerDeck: string[], seed: number): string[] {
  const rnd = makeRng(hashSeed(seed, 'deck'));
  const byRarity = new Map<Rarity, string[]>();
  for (const code of catalogCodes(db)) {
    // Una carta che costa più dei Dadi dell'ultimo turno il bot non la giocherebbe mai.
    if (db.cards[code].cost > CONFIG.turns) continue;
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
    if (!picked) picked = catalogCodes(db).find((c) => !deck.includes(c))!;
    used.add(picked);
    deck.push(picked);
  }
  return deck;
}

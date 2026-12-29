// Chi decide le scelte dentro gli effetti, e il punteggio del tabellone usato dal bot.
import { CONFIG } from './config';
import { cloneG, computeBoard, fxOf, other } from './core';
import { NeedChoice, type Decider, type DiceTrial, type G, type Side, type Unit } from './types';

/** Una carta è coperta per chi guarda se un effetto attivo la nasconde (fino alla fine della partita). */
export function isHiddenFor(g: G, u: Unit, viewer: Side): boolean {
  if (g.s.phase === 'over' || u.side === viewer) return false;
  if (u.data.covered) return true;
  for (const p of g.s.units) {
    const fx = fxOf(g, p);
    if (fx?.hides?.(g, p, u)) return true;
  }
  return false;
}

/**
 * Punteggio del tabellone per un lato (sezione 10):
 * Σ peso × tanh(margine / 4) + 0,01 × Σ margini; peso 1 se l'Imprevisto è scoperto (o sbirciato), 0,8 altrimenti.
 * Il bot vede solo ciò che vedrebbe una persona: una carta avversaria coperta vale 4.
 */
export function scoreFor(g: G, side: Side): number {
  const s = g.s;
  const b = computeBoard(g);
  const foe = other(side);
  let score = 0;
  let sum = 0;
  for (let z = 0; z < CONFIG.zones; z++) {
    if (s.zones[z].destroyed) continue;
    const mine = b.totals[z][side];
    let theirs = b.totals[z][foe];
    for (const u of s.units) {
      if (u.zone === z && u.side === foe && isHiddenFor(g, u, side)) {
        theirs += CONFIG.hiddenGuess - (b.pres.get(u.uid) ?? 0);
      }
    }
    const m = mine - theirs;
    const w = s.revealed[z] || s.peeked[side][z] ? 1 : 0.8;
    // Dove vince chi ha meno il margine si rovescia; un rione che vale doppio pesa doppio.
    const lead = b.rules?.low[z] ? -m : m;
    score += w * (b.rules?.worth[z] ?? 1) * Math.tanh(lead / 4);
    sum += m;
  }
  // Gli Scudi in gioco valgono qualcosa, come le carte in mano quando le mani si possono scambiare.
  for (const u of s.units) if (u.data.shield) score += (u.side === side ? 0.04 : -0.04) * u.data.shield;
  if (g.db.handSwap) score += 0.08 * (s.sides[side].hand.length - s.sides[foe].hand.length);
  score += 0.01 * sum;
  if (s.phase === 'over' && s.result) {
    if (s.result.winner === side) score += 5;
    else if (s.result.winner === foe) score -= 5;
  }
  return score;
}

/** Tutte e sei le facce, oppure solo due opposte (2 e 5): meno precise, ma tre volte più veloci. */
export const ALL_FACES: readonly number[] = [0, 1, 2, 3, 4, 5];
export const TWO_FACES: readonly number[] = [1, 4];

/**
 * Il punteggio di una prova del bot. Il bot non può sapere in anticipo che cosa uscirà da un dado: se nella prova
 * se ne lancia uno, la prova si rifà con altre facce e conta la media.
 */
export function overDice(trial: (dice: DiceTrial) => number, faces = ALL_FACES): number {
  const first: DiceTrial = { i: faces[0], n: 0 };
  let sum = trial(first);
  if (first.n === 0) return sum;
  for (const i of faces.slice(1)) sum += trial({ i, n: 0 });
  return sum / faces.length;
}

/** Il bot prova ogni opzione su una copia della partita e tiene quella che migliora di più il suo punteggio. */
export const botDecider: Decider = (g, side, choice, apply) => {
  let best = choice.optional ? -1 : 0;
  let bestScore = choice.optional ? scoreFor(g, side) : -Infinity;
  for (let i = 0; i < choice.options.length; i++) {
    let sc: number;
    try {
      sc = overDice((dice) => {
        const g2 = cloneG(g, { quiet: true, deciders: [botDecider, botDecider] });
        g2.rt.dice = dice;
        apply(g2, i);
        return scoreFor(g2, side);
      });
    } catch {
      continue;
    }
    if (sc > bestScore + 1e-9) {
      bestScore = sc;
      best = i;
    }
  }
  return best;
};

/** Per una persona: usa le risposte già date; se mancano, interrompe il turno chiedendo la scelta. */
export function answersDecider(answers: readonly number[]): Decider {
  let i = 0;
  return (_g, side, choice) => {
    if (i < answers.length) {
      const a = answers[i++];
      if (a === -1 && choice.optional) return -1;
      if (Number.isInteger(a) && a >= 0 && a < choice.options.length) return a;
      return choice.optional ? -1 : 0;
    }
    throw new NeedChoice(side, choice);
  };
}

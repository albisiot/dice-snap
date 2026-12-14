// Simulatore di bilanciamento (sezione 9.2): migliaia di partite bot contro bot con un seme fisso.
//
//   npm run sim -- --report all --matches 400 --seed 1
//   npm run sim -- --report mixed --matches 3000 --bonus argento=1,oro=2 --cost oro=-1
//   npm run sim -- --report duel --level hard --vs normal --matches 200
//   npm run sim -- --report cards --imprevisti off   (Imprevisti senza le loro regole, per confrontare)
//
// Rapporti: rarity | cards | mixed | repeat | duel | all (duel solo se chiesto)
import { CARDS, OFFICIAL_OVERRIDES, applyOverrides } from '../src/data/catalog';
import { THREATS } from '../src/data/threats';
import { HARD, botDeckFor, chooseBotPlays, chooseBothPlans, type BotLevel, type BotPlan } from '../src/engine/bot';
import { buildDb } from '../src/engine/effects/compile';
import { createGame, playTurn } from '../src/engine/game';
import { makeRng } from '../src/engine/rng';
import { playMatch } from '../src/engine/sim';
import { RARITY_NAMES } from '../src/engine/theme';
import type { CardDef, Rarity } from '../src/engine/types';

const args = process.argv.slice(2);
const arg = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const report = arg('report', 'all');
const matches = Number(arg('matches', '400'));
const seed = Number(arg('seed', '1'));
const level = arg('level', 'normal') as BotLevel;
const vs = arg('vs', 'normal') as BotLevel;
// Per provare il bot «Difficile»: --hard worlds=8,cands=6,beam=3,depth=6
for (const part of arg('hard', '').split(',').filter(Boolean)) {
  const [k, v] = part.split('=');
  if (k in HARD) (HARD as Record<string, number>)[k] = Number(v);
}

const rarityByName = (n: string): Rarity | undefined => {
  const k = Object.entries(RARITY_NAMES).find(([, v]) => v.toLowerCase() === n.toLowerCase());
  return k ? (Number(k[0]) as Rarity) : undefined;
};
const parseAdj = (s: string) => {
  const out = new Map<Rarity, number>();
  for (const part of s.split(',').filter(Boolean)) {
    const [k, v] = part.split('=');
    const r = rarityByName(k);
    if (r) out.set(r, Number(v));
  }
  return out;
};
const bonus = parseAdj(arg('bonus', ''));
const costAdj = parseAdj(arg('cost', ''));

const { cards: base } = applyOverrides(CARDS, OFFICIAL_OVERRIDES);
const cards: CardDef[] = base.map((c) => ({
  ...c,
  presence: Math.max(0, c.presence + (bonus.get(c.rarity) ?? 0)),
  cost: Math.max(0, c.cost + (costAdj.get(c.rarity) ?? 0)),
}));
const plainThreats = arg('imprevisti', 'on') === 'off';
const db = buildDb(cards, plainThreats ? THREATS.map(({ effects: _e, ...t }) => t) : THREATS);
if (plainThreats) console.log('Imprevisti senza le loro regole.');
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const rnd = makeRng(seed);
const randomDeck = () => {
  const pool = cards.map((c) => c.code);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 12);
};
const scoreOf = (winner: 0 | 1 | null, side: 0 | 1) => (winner === null ? 0.5 : winner === side ? 1 : 0);

function rarityReport() {
  console.log('\n== rarity: mazzi tutti di una rarità contro la rarità sotto ==');
  for (let r = 2; r <= 5; r++) {
    const hi = cards.filter((c) => c.rarity === r).map((c) => c.code).slice(0, 12);
    const lo = cards.filter((c) => c.rarity === r - 1).map((c) => c.code).slice(0, 12);
    let s = 0;
    const n = Math.max(20, Math.floor(matches / 4));
    for (let i = 0; i < n; i++) {
      const swap = i % 2 === 1;
      const { result } = playMatch(db, swap ? [lo, hi] : [hi, lo], seed * 1000 + r * 100 + i, [level, level]);
      s += scoreOf(result.winner, swap ? 1 : 0);
    }
    console.log(`${RARITY_NAMES[r as Rarity].padEnd(10)} contro ${RARITY_NAMES[(r - 1) as Rarity].padEnd(10)} vince ${pct(s / n)} (${n} partite)`);
  }
}

function mixedAndCards(showCards: boolean, showMixed: boolean) {
  console.log(`\n== partite a mazzi misti (${matches}) ==`);
  const perCard = new Map<string, { games: number; score: number }>();
  for (let i = 0; i < matches; i++) {
    const a = randomDeck();
    const b = randomDeck();
    const { result } = playMatch(db, [a, b], seed * 7919 + i, [level, level]);
    for (const [deck, side] of [
      [a, 0],
      [b, 1],
    ] as const) {
      for (const code of deck) {
        const st = perCard.get(code) ?? { games: 0, score: 0 };
        st.games++;
        st.score += scoreOf(result.winner, side);
        perCard.set(code, st);
      }
    }
    if ((i + 1) % 100 === 0) process.stderr.write(`  ${i + 1}/${matches}\r`);
  }
  const byRarity = new Map<Rarity, { games: number; score: number }>();
  for (const c of cards) {
    const st = perCard.get(c.code);
    if (!st) continue;
    const r = byRarity.get(c.rarity) ?? { games: 0, score: 0 };
    r.games += st.games;
    r.score += st.score;
    byRarity.set(c.rarity, r);
  }
  if (showMixed) {
    console.log('\n== mixed: quanto vincono le carte di ogni rarità ==');
    for (let r = 1; r <= 5; r++) {
      const st = byRarity.get(r as Rarity);
      if (st) console.log(`${RARITY_NAMES[r as Rarity].padEnd(10)} ${pct(st.score / st.games)}  (${st.games} presenze)`);
    }
  }
  if (showCards) {
    console.log('\n== cards: ogni carta rispetto alla media della sua rarità (fuori da 40–60% è da ritoccare) ==');
    const rows = cards
      .map((c) => {
        const st = perCard.get(c.code) ?? { games: 0, score: 0 };
        const avg = byRarity.get(c.rarity)!;
        return { c, wr: st.games ? st.score / st.games : 0, games: st.games, avg: avg.score / avg.games };
      })
      .sort((x, y) => y.wr - x.wr);
    for (const row of rows) {
      const flag = row.wr < 0.4 || row.wr > 0.6 ? '  ⚠' : '';
      console.log(
        `${row.c.code} ${row.c.name.padEnd(30)} ${RARITY_NAMES[row.c.rarity].padEnd(10)} ${pct(row.wr).padStart(6)}  (media rarità ${pct(row.avg)}, ${row.games} partite)${flag}`,
      );
    }
  }
}

function repeatReport() {
  console.log('\n== repeat: stessa partita, stesso seme, stesso risultato ==');
  let ok = true;
  for (let i = 0; i < 5; i++) {
    const a = randomDeck();
    const b = botDeckFor(db, a, i);
    const x = playMatch(db, [a, b], 4242 + i);
    const y = playMatch(db, [a, b], 4242 + i);
    if (JSON.stringify(x.g.s) !== JSON.stringify(y.g.s)) ok = false;
  }
  console.log(ok ? 'OK: le partite si ripetono identiche.' : 'ERRORE: due partite con lo stesso seme sono diverse!');
  if (!ok) process.exitCode = 1;
}

/** Due livelli di bot uno contro l'altro: ogni coppia di mazzi si gioca due
 *  volte, scambiando chi ha quale mazzo e quale lato. */
function duelReport() {
  console.log(`\n== duel: bot ${level} contro bot ${vs} (${matches} coppie di mazzi, ${matches * 2} partite) ==`);
  console.log(`   impostazioni Difficile: ${JSON.stringify(HARD)}`);
  const time: Record<string, { ms: number; n: number; max: number }> = {};
  const think = (g: ReturnType<typeof createGame>, side: 0 | 1, lv: BotLevel, tag: string, known?: BotPlan) => {
    const t = performance.now();
    const p = chooseBotPlays(g, side, lv, known);
    const dt = performance.now() - t;
    const st = (time[tag] ??= { ms: 0, n: 0, max: 0 });
    st.ms += dt;
    st.n++;
    st.max = Math.max(st.max, dt);
    return p;
  };
  let score = 0;
  for (let i = 0; i < matches; i++) {
    const a = randomDeck();
    const b = randomDeck();
    for (const swap of [false, true]) {
      const lv: [BotLevel, BotLevel] = swap ? [vs, level] : [level, vs];
      const g = createGame(db, { decks: [a, b], seed: seed * 7919 + i });
      g.rt.quiet = true;
      let guard = 0;
      while (g.s.phase !== 'over' && guard++ < 20) {
        const tags = swap ? ['B', 'A'] : ['A', 'B'];
        const [p0, p1] = chooseBothPlans(g, lv, (gg, side, l, known) => think(gg, side, l, tags[side], known));
        playTurn(g, [p0.plays, p1.plays], [p0.acts, p1.acts], [p0.moves ?? [], p1.moves ?? []]);
      }
      score += scoreOf(g.s.result!.winner, swap ? 1 : 0);
    }
    if ((i + 1) % 20 === 0) process.stderr.write(`  ${i + 1}/${matches}\r`);
  }
  const n = matches * 2;
  const se = Math.sqrt(0.25 / n);
  console.log(`${level} vince ${pct(score / n)} contro ${vs} (± ${pct(1.96 * se)} al 95%)`);
  for (const [tag, lv] of [['A', level], ['B', vs]] as const) {
    const st = time[tag];
    console.log(`  tempo per turno, ${lv}: media ${(st.ms / st.n).toFixed(1)} ms, massimo ${st.max.toFixed(0)} ms`);
  }
}

const t0 = Date.now();
console.log(`Simulatore ALEA — ${matches} partite, seme ${seed}, bot ${level}`);
if (bonus.size || costAdj.size) console.log(`Ritocchi: Influenza ${[...bonus].map(([r, v]) => `${RARITY_NAMES[r]} ${v >= 0 ? '+' : ''}${v}`).join(', ') || '—'}; Costo ${[...costAdj].map(([r, v]) => `${RARITY_NAMES[r]} ${v >= 0 ? '+' : ''}${v}`).join(', ') || '—'}`);
if (report === 'rarity' || report === 'all') rarityReport();
if (report === 'cards' || report === 'mixed' || report === 'all') mixedAndCards(report !== 'mixed', report !== 'cards');
if (report === 'repeat' || report === 'all') repeatReport();
if (report === 'duel') duelReport();
console.log(`\nFatto in ${((Date.now() - t0) / 1000).toFixed(1)} s.`);

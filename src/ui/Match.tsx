// La partita contro il bot: tabellone a tre colonne, mano in basso, svelamento animato, scelte dentro gli effetti.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { BOT_LEVELS, type BotPlan } from '../engine/bot';
import { affinityOf, findUnit, freshRuntime, packSlots, sizeOfCode, zoneName } from '../engine/core';
import { activationCost, nextCostAnywhere, planCosts, seesFirst, validatePlays } from '../engine/game';
import { BOT, HUMAN, replay, tryResolve, trySetup, type MatchRecord } from '../engine/match';
import { CONFIG } from '../engine/config';
import { threatTexts } from '../engine/effects/threats';
import { ABILITY_NAMES, ABILITY_SHORT, W } from '../engine/theme';
import type { CardDef, Choice, ForceMode, Frame, G, Move, Play } from '../engine/types';
import { affinityIfPlayed, buildView, forViewer, peekPlan, renderLog, type Closing, type HandView, type SideView, type UnitView } from '../engine/view';
import { MOMENTS } from '../engine/effects/templates';
import { frameMs, revealFx, shownFrames } from './revealFx';
import { askBot, prepareBot, thinkAhead } from './botClient';
import { BigCard, Die, EffectLines, FxBadges, HandCard, Modal, Talents, UnitCard, handMarkLines, heldLine, questText } from './common';
import { DiceRain, Sparks } from './effects';
import { Guide } from './later';
import { saveMatch } from './store';

type Phase = 'plan' | 'thinking' | 'choice' | 'reveal' | 'over';
const FORCED_ME: Record<ForceMode, string> = {
  random: 'Questo turno le tue carte le gioca il caso: carte e rioni a sorte. Premi «Fine turno».',
  must: 'Questo turno devi giocare almeno una carta: se non lo fai, ne gioca una il caso.',
  elsewhere: `Questo turno la tua prima carta va in un altro ${W.zone}, a sorte.`,
  bot: 'Questo turno le tue carte le gioca il bot al posto tuo. Premi «Fine turno».',
  first: `Questo turno la tua prima carta la gioca il caso: una carta a caso della tua mano, in un ${W.zone} a caso, anche se non ne scegli nessuna. Le altre le scegli tu.`,
  here: `Questo turno la tua prima carta va giocata nel ${W.zone} indicato dall'avversario, se può andarci.`,
};
const FORCED_FOE: Record<ForceMode, string> = {
  random: 'gioca a caso',
  must: 'deve giocare almeno una carta',
  elsewhere: `prima carta in un altro ${W.zone}`,
  bot: 'gioca da bot',
  first: 'prima carta a caso',
  here: `prima carta in un ${W.zone} obbligato`,
};

/** Altezza minima di un posto sul tabellone: sotto, le carte non si leggono più e il tabellone scorre. */
const SLOT_MIN = 60;

type Detail = { kind: 'hand'; hid: number } | { kind: 'unit'; uid: number } | { kind: 'threat'; zone: number } | { kind: 'peek'; code: string; zone: number } | null;

const CLOSE_SHORT: Record<NonNullable<Closing>, string> = { now: '🔒 chiuso', next: '🔒 chiuso al prossimo turno', last: '⏳ ultimo turno qui' };
const CLOSE_LONG: Record<NonNullable<Closing>, string> = {
  now: 'in questo turno non si possono giocare carte qui',
  next: 'nel prossimo turno non si potranno giocare carte qui',
  last: "questo è l'ultimo turno in cui si possono giocare carte qui",
};
/** Le chiusure di un rione lasciate dagli effetti: una riga corta e la frase intera per il suggerimento. */
function closingLines(me: Closing, foe: Closing): { short: string; long: string }[] {
  if (me && me === foe) return [{ short: CLOSE_SHORT[me], long: `Per tutti: ${CLOSE_LONG[me]}.` }];
  const out: { short: string; long: string }[] = [];
  if (me) out.push({ short: `${CLOSE_SHORT[me]} (tu)`, long: `Per te: ${CLOSE_LONG[me]}.` });
  if (foe) out.push({ short: `${CLOSE_SHORT[foe]} (avv.)`, long: `Per l'avversario: ${CLOSE_LONG[foe]}.` });
  return out;
}

type MatchProps = { record: MatchRecord; speed: number; onExit: () => void; onRematch: () => void };

/** Prima della partita: le tue scelte di inizio partita (es. «scegli 6 personaggi del tuo mazzo»), poi il tabellone. */
export function Match(props: MatchProps) {
  const [rec, setRec] = useState(props.record);
  const setup = useMemo(() => trySetup(rec), [rec]);
  if (setup.ok) return <MatchBoard {...props} record={rec} />;
  const answer = (i: number) => {
    const next: MatchRecord = { ...rec, start: [...(rec.start ?? []), i] };
    if (!rec.trial) saveMatch(next);
    setRec(next);
  };
  return (
    <div className="match">
      <div className="mhead">
        <button className="btn small" onClick={props.onExit}>
          ← Esci
        </button>
        <span className="turn">Prima di cominciare</span>
        <span className="grow" />
      </div>
      <div className="panel small" style={{ margin: 12 }}>
        Una carta del tuo mazzo ha un effetto «Inizio partita» con una scelta: falla qui, poi comincia il primo turno.
      </div>
      <div className="grow" />
      <div className="dock">
        <div className="choice">
          <h4>{setup.choice.title}</h4>
          {setup.choice.options.map((o, i) => (
            <button key={i} className="btn" onClick={() => answer(i)}>
              {o.label}
            </button>
          ))}
          {setup.choice.optional && (
            <button className="btn" onClick={() => answer(-1)}>
              Non usare
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function MatchBoard({ record, speed, onExit, onRematch }: MatchProps) {
  const [rec, setRec] = useState(record);
  const [g, setG] = useState<G>(() => replay(record));
  const [pending, setPending] = useState<Play[]>([]);
  const [acts, setActs] = useState<number[]>([]);
  const [moves, setMoves] = useState<Move[]>([]);
  /** Carta in gioco che stai spostando: aspetta il rione di arrivo. */
  const [moveSel, setMoveSel] = useState<number | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>(() => (g.s.phase === 'over' ? 'over' : 'plan'));
  const [choice, setChoice] = useState<Choice | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [botCache, setBotCache] = useState<BotPlan | null>(null);
  /** La tua giocata del turno in corso (quella scelta dal bot, se questo turno le tue carte le gioca lui). */
  const [mineCache, setMineCache] = useState<BotPlan | null>(null);
  /** La giocata del bot scelta prima della tua, quando la vedi in anticipo (vale solo per quel turno). */
  const [foeFirst, setFoeFirst] = useState<{ turn: number; plan: BotPlan } | null>(null);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [frameIdx, setFrameIdx] = useState(0);
  const nextG = useRef<G | null>(null);
  const [detail, setDetail] = useState<Detail>(null);
  const [panel, setPanel] = useState<'log' | 'seen' | 'guide' | 'menu' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showResult, setShowResult] = useState(true);
  const boardRef = useRef<HTMLDivElement>(null);
  const selPanelRef = useRef<HTMLDivElement>(null);
  /** Falso quando la schermata è chiusa: una scelta del bot che arriva dopo (sei uscito mentre pensava) non si usa né si salva. */
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // Il bot pensa in un Web Worker: lo si avvia subito, così è pronto quando finisci il turno.
  useEffect(() => prepareBot(rec), [rec]);

  const cards = g.db.cards;
  const card = (code: string): CardDef => cards[code];

  // Vista: durante lo svelamento si mostrano i fotogrammi registrati dal motore.
  const frame = phase === 'reveal' ? frames[frameIdx] : null;
  const view: SideView = useMemo(() => {
    if (frame) return buildView({ s: frame.state, db: g.db, decide: g.decide, rt: freshRuntime(true) }, HUMAN);
    return buildView(g, HUMAN);
  }, [g, frame]);
  // Che cosa è cambiato rispetto al passo prima: ogni tipo di effetto ha la sua animazione (vedi revealFx.ts).
  // Il primo passo («Si svela per primo») non ha niente da animare: i Dadi spesi per le carte si vedono già.
  const fx = useMemo(() => {
    if (!frame || frameIdx === 0) return null;
    const pv = buildView({ s: frames[frameIdx - 1].state, db: g.db, decide: g.decide, rt: freshRuntime(true) }, HUMAN);
    return revealFx(pv, view, frame, frames[frameIdx - 1].state);
  }, [frame, frameIdx, frames, g, view]);
  const fxColor = frame?.fx ? (frame.fx.did ? (MOMENTS[frame.fx.moment as keyof typeof MOMENTS]?.color ?? 'var(--gold2)') : '#9aa3b2') : undefined;
  const tFx = (z: number, side: 0 | 1) => {
    const d = fx?.totals.get(`${z}:${side}`);
    return d ? (d > 0 ? 'fx-cnt up' : 'fx-cnt down') : '';
  };
  /** Un contatore che lampeggia: verde se sale, rosso se scende, oro se è cambiato qualcosa che non si vede. */
  const cntFx = (d: number, touched = false) => (d > 0 ? 'fx-cnt up' : d < 0 ? 'fx-cnt down' : touched ? 'fx-cnt touch' : '');
  const delta = (d: number) => (d > 0 ? `+${d}` : `−${-d}`);
  /** Durante lo svelamento le carte appena uscite dalla mano (scartate…) restano un attimo al loro posto. */
  const withHandGhosts = (list: HandView[]): HandView[] => {
    if (!fx?.handGhosts.length) return list;
    const out = list.slice();
    for (const gh of [...fx.handGhosts].sort((a, b) => a.at - b.at)) out.splice(Math.min(gh.at, out.length), 0, gh.h);
    return out;
  };

  // Animazione dello svelamento: un passo resta di più se un effetto ha fatto qualcosa da guardare.
  useEffect(() => {
    if (phase !== 'reveal' || !frame) return;
    const ms = frameMs(frame, fx) / speed;
    const t = setTimeout(() => (frameIdx >= frames.length - 1 ? finishReveal() : setFrameIdx((i) => i + 1)), ms);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, frameIdx, frames.length, speed]);

  /** La scritta del passo: chi fa l'effetto, il momento e che cosa fa (o che non ha fatto niente). */
  function fxCaption(): ReactNode {
    const f = frame?.fx;
    if (!f) return forViewer(frame?.text ?? '', HUMAN);
    const shown = view.zones.flatMap((z) => [...z.units[0], ...z.units[1]]).find((u) => u.uid === f.uid);
    if (shown?.hidden) return "Una carta coperta dell'avversario fa il suo effetto";
    return (
      <>
        <span className="cap-who">
          {f.name} <span className="muted">({f.side === HUMAN ? 'tua' : "dell'avversario"})</span>
        </span>{' '}
        <span className="cap-moment" style={{ background: fxColor }}>
          {f.label}
        </span>
        {': '}
        {f.body}
        {!f.did && <span className="cap-none"> Non ha fatto niente.</span>}
      </>
    );
  }

  function finishReveal() {
    const ng = nextG.current;
    if (!ng) return;
    nextG.current = null;
    setG(ng);
    setFrames([]);
    setFrameIdx(0);
    setPending([]);
    setActs([]);
    setMoves([]);
    setMoveSel(null);
    setSel(null);
    setFoeFirst(null);
    setShowResult(true);
    setPhase(ng.s.phase === 'over' ? 'over' : 'plan');
  }

  // Se vedi prima la giocata avversaria, il bot sceglie subito, senza sapere la tua: le sue carte compaiono sul tabellone.
  const iSeeFirst = phase === 'plan' && seesFirst(g, HUMAN);
  const peekReady = foeFirst !== null && foeFirst.turn === g.s.turn;
  /** Il turno in cui la scelta anticipata del bot non è riuscita: si gioca lo stesso, con l'errore in vista. */
  const [peekFailed, setPeekFailed] = useState<number | null>(null);
  useEffect(() => {
    if (!iSeeFirst || peekReady) return;
    let live = true;
    const turn = g.s.turn;
    askBot(rec, g, BOT, rec.level).then(
      (plan) => live && setFoeFirst({ turn, plan }),
      (e) => {
        if (!live) return;
        setPeekFailed(turn);
        setError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      live = false;
    };
  }, [g, iSeeFirst, peekReady, rec]);
  // Se il bot non deve vedere la tua giocata, comincia a pensare mentre scegli: a «Fine turno» di solito è già pronto.
  useEffect(() => {
    if (phase === 'plan' && !seesFirst(g, HUMAN) && !seesFirst(g, BOT)) thinkAhead(rec, g, BOT, rec.level);
  }, [g, phase, rec]);
  /** Vedi prima la giocata avversaria, ma il bot non l'ha ancora scelta: «Fine turno» aspetta. */
  const waitingPeek = iSeeFirst && !peekReady && peekFailed !== g.s.turn;
  const peek = useMemo(() => (peekReady && phase !== 'reveal' ? peekPlan(g, HUMAN, foeFirst!.plan) : null), [g, foeFirst, peekReady, phase]);

  // ---------- pianificazione ----------

  const sd = g.s.sides[HUMAN];
  const handById = new Map(sd.hand.map((h) => [h.hid, h]));
  const spentPlan =
    planCosts(g, HUMAN, pending).reduce((a, c) => a + c, 0) +
    acts.reduce((a, uid) => a + activationCost(g, findUnit(g, uid)!), 0);
  const left = sd.charge - spentPlan;

  const otherMoves = moves.filter((m) => m.uid !== moveSel);
  const zoneValid = (z: number) =>
    moveSel !== null
      ? validatePlays(g, HUMAN, pending, acts, [...otherMoves, { uid: moveSel, zone: z }]) === null
      : sel !== null && validatePlays(g, HUMAN, [...pending, { hid: sel, zone: z }], acts, moves) === null;
  const movingUnit = moveSel !== null ? findUnit(g, moveSel) : undefined;
  const selectedCard = sel !== null ? handById.get(sel) : undefined;
  /** Con una carta scelta: l'affinità che prenderebbe in ogni rione dove può andare. */
  const affinity = selectedCard && phase === 'plan' ? view.zones.map((z) => (zoneValid(z.idx) ? affinityIfPlayed(g, HUMAN, selectedCard, z.idx) : 0)) : [];

  // Giocate obbligate «a caso» o «del bot»: le carte le sceglie il gioco, la mano resta ferma.
  const autoplay = phase === 'plan' && (view.forced.includes('random') || view.forced.includes('bot'));
  const byBot = !view.forced.includes('random') && view.forced.includes('bot');

  function clickHand(hid: number) {
    if (phase !== 'plan') return;
    if (autoplay) {
      // Non si gioca, ma la scheda (con veleno e condanna) si può sempre leggere.
      setDetail({ kind: 'hand', hid });
      return;
    }
    setError(null);
    setMoveSel(null);
    setSel((s) => (s === hid ? null : hid));
  }

  function clickZone(z: number) {
    if (phase !== 'plan') return;
    if (moveSel !== null) {
      const next = [...otherMoves, { uid: moveSel, zone: z }];
      const err = validatePlays(g, HUMAN, pending, acts, next);
      if (err) {
        setError(err);
        return;
      }
      setMoves(next);
      setMoveSel(null);
      return;
    }
    if (sel === null) return;
    const err = validatePlays(g, HUMAN, [...pending, { hid: sel, zone: z }], acts, moves);
    if (err) {
      setError(err);
      return;
    }
    setPending((p) => [...p, { hid: sel, zone: z }]);
    setSel(null);
  }

  function toggleAct(uid: number) {
    if (autoplay) {
      setError(byBot ? 'Questo turno le tue carte le gioca il bot.' : 'Questo turno le tue carte le gioca il caso.');
      return;
    }
    if (acts.includes(uid)) setActs(acts.filter((a) => a !== uid));
    else {
      const err = validatePlays(g, HUMAN, pending, [...acts, uid], moves);
      if (err) setError(err);
      else setActs([...acts, uid]);
    }
  }

  /** Comincia (o annulla) lo spostamento di una carta «Spostabile». */
  function toggleMove(uid: number) {
    if (autoplay) {
      setError(byBot ? 'Questo turno le tue carte le gioca il bot.' : 'Questo turno le tue carte le gioca il caso.');
      return;
    }
    setDetail(null);
    setError(null);
    if (moves.some((m) => m.uid === uid)) {
      setMoves(moves.filter((m) => m.uid !== uid));
      return;
    }
    setSel(null);
    setMoveSel(uid);
  }

  async function endTurn() {
    if (phase !== 'plan' || waitingPeek) return;
    setSel(null);
    setMoveSel(null);
    setError(null);
    setPhase('thinking');
    try {
      // «Le gioca il bot al posto tuo»: la tua giocata la sceglie il bot (Normale), vedendo quella avversaria se la vedi anche tu.
      const mine: BotPlan = byBot ? await askBot(rec, g, HUMAN, 'normal', peekReady ? foeFirst!.plan : undefined) : { plays: pending, acts, moves };
      // Chi vede prima: tu (il bot ha già scelto) oppure il bot (sceglie sapendo la tua giocata).
      const bot = peekReady ? foeFirst!.plan : await askBot(rec, g, BOT, rec.level, seesFirst(g, BOT) ? mine : undefined);
      if (alive.current) resolveWith(bot, [], mine);
    } catch (e) {
      if (!alive.current) return;
      setError(e instanceof Error ? e.message : String(e));
      setPhase('plan');
    }
  }

  function resolveWith(bot: BotPlan, ans: number[], mine: BotPlan) {
    const r = tryResolve(g, mine.plays, mine.acts, ans, bot, mine.moves ?? []);
    if (!r.ok) {
      if ('choice' in r) {
        setBotCache(bot);
        setMineCache(mine);
        setAnswers(ans);
        setChoice(r.choice);
        setPhase('choice');
      } else {
        setError(r.error);
        setPhase('plan');
      }
      return;
    }
    const mv = mine.moves ?? [];
    const turn = mv.length ? { plays: mine.plays, acts: mine.acts, moves: mv, answers: ans, bot } : { plays: mine.plays, acts: mine.acts, answers: ans, bot };
    const newRec: MatchRecord = { ...rec, turns: [...rec.turns, turn] };
    setRec(newRec);
    if (!rec.trial) saveMatch(r.g.s.phase === 'over' ? null : newRec); // a partita finita non c'è nulla da riprendere
    setChoice(null);
    nextG.current = r.g;
    const steps = shownFrames(r.frames, (s) => buildView({ s, db: g.db, decide: g.decide, rt: freshRuntime(true) }, HUMAN));
    setFrames(steps.length ? steps : [{ text: '', state: r.g.s }]);
    setFrameIdx(0);
    setPhase('reveal');
  }

  function answer(idx: number) {
    if (!botCache || !mineCache) return;
    resolveWith(botCache, [...answers, idx], mineCache);
  }

  // ---------- disegno ----------

  const pendingByZone = (z: number) => pending.filter((p) => p.zone === z);
  const isEventHid = (hid: number) => {
    const h = handById.get(hid);
    return !!h && card(h.code).kind === 'event';
  };
  /** Gli Eventi non occupano posti: da svelare (i tuoi) o appena giocati, si mostrano come una striscia nel rione. */
  const renderEvents = (z: number, side: 0 | 1) => {
    const zv = view.zones[z];
    const items: ReactNode[] = [];
    if (zv.event && zv.event.side === side)
      items.push(
        <span key="shown" className="zevent-fx">
          <span
            className={`zevent shown ${fx?.srcEvent ? 'fx-src' : ''} ${fx?.srcEvent && frame?.fx && !frame.fx.did ? 'fx-none' : ''}`}
            style={fxColor ? ({ '--fxc': fxColor } as CSSProperties) : undefined}
          >
            ↯ Evento: {card(zv.event.code).name}
          </span>
          {fx?.srcEvent && fx.srcBadges.length > 0 && <FxBadges key={`eb${frameIdx}`} fx={{ main: null, src: true, badges: fx.srcBadges }} />}
        </span>,
      );
    if (side === BOT && peek)
      for (const pc of peek.cards.filter((x) => x.event && x.zone === z))
        items.push(
          <span
            key={`k${pc.hid}`}
            className="zevent pending peek"
            title="L'avversario lo giocherà qui: si svela con le altre carte"
            onClick={(e) => {
              e.stopPropagation();
              if (pc.code) setDetail({ kind: 'peek', code: pc.code, zone: z });
            }}
          >
            ↯ Evento in arrivo: {card(pc.code!).name}
          </span>,
        );
    if (side === HUMAN && phase !== 'reveal')
      for (const p of pendingByZone(z).filter((x) => isEventHid(x.hid)))
        items.push(
          <span
            key={`p${p.hid}`}
            className="zevent pending"
            title="Tocca per riprenderlo"
            onClick={(e) => {
              e.stopPropagation();
              if (phase === 'plan' && sel === null) setPending(pending.filter((x) => x.hid !== p.hid));
            }}
          >
            ↯ Evento da svelare: {card(handById.get(p.hid)!.code).name}
          </span>,
        );
    return items.length ? <div className="zevents">{items}</div> : null;
  };
  const logLines = useMemo(() => renderLog(g, HUMAN), [g]);

  // Il tabellone riempie lo spazio fra intestazione e mano: i posti si rimpiccioliscono quanto serve perché
  // tutto stia nello schermo senza scorrere (mai sotto SLOT_MIN, mai più grandi di quanto permette la larghezza).
  // Il pannello della carta scelta non conta: finché resta aperto, se manca spazio scorre solo il tabellone.
  const fitBoard = useRef<() => void>(() => {});
  fitBoard.current = () => {
    const board = boardRef.current;
    const slot = board?.querySelector<HTMLElement>('.slot');
    const zone = board?.querySelector<HTMLElement>('.zone');
    if (!board || !slot || !zone || !slot.parentElement) return;
    const cur = slot.getBoundingClientRect().height;
    const natural = (slot.parentElement.getBoundingClientRect().width - 3) / 2 / 0.78;
    const pad = parseFloat(getComputedStyle(board).paddingTop) + parseFloat(getComputedStyle(board).paddingBottom);
    const extra = selPanelRef.current ? selPanelRef.current.getBoundingClientRect().height + 8 : 0;
    const spare = board.clientHeight + extra - (zone.getBoundingClientRect().height + pad);
    // Telefono in orizzontale (vedi styles.css): scorre la pagina, quindi posti piccoli ma non al minimo.
    const pageScroll = getComputedStyle(board).overflowY === 'visible';
    const target = Math.floor(pageScroll ? Math.min(natural, SLOT_MIN + 10) : Math.max(SLOT_MIN, Math.min(natural, cur + spare / 4)));
    // L'altezza misurata può essere qualche centesimo sotto quella chiesta: con «>= 1» restava una barra di scorrimento per un pixel.
    if (Math.abs(target - cur) >= 0.9) board.style.setProperty('--slot-h', `${target}px`);
    board.classList.toggle('compact', target < 68);
  };
  useLayoutEffect(() => {
    // Durante lo svelamento gli Eventi appaiono e spariscono: niente ridimensionamenti a ogni fotogramma.
    if (phase !== 'reveal') fitBoard.current();
  });
  useEffect(() => {
    const board = boardRef.current;
    if (!board || typeof ResizeObserver === 'undefined') return;
    // Al fotogramma dopo: cambiare i posti dentro la richiamata farebbe scattare l'avviso «ResizeObserver loop».
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => fitBoard.current());
    });
    ro.observe(board);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  const renderSlots = (z: number, side: 0 | 1) => {
    const zv = view.zones[z];
    const units = zv.units[side];
    const extra = side === HUMAN && phase !== 'reveal' ? pendingByZone(z).filter((p) => !isEventHid(p.hid)) : [];
    // Una carta GIGANTE prende una linea intera: i posti si riempiono come nel motore.
    const cells: { node: ReactNode; large: boolean }[] = [];
    const put = (key: string, node: ReactNode, large: boolean, ghost = false, uid?: number) =>
      cells.push({
        node: (
          <div className={`slot ${large ? 'large' : ''} ${ghost ? 'ghost' : ''}`} key={key} data-uid={uid} style={{ border: 0, background: 'transparent' }} aria-hidden={ghost || undefined}>
            {node}
          </div>
        ),
        large,
      });
    const isLarge = (code: string | null) => !!code && sizeOfCode(g, code) > 1;
    for (const u of units) {
      const c = u.code ? card(u.code) : undefined;
      const act = side === HUMAN && phase === 'plan' && (u.canActivate || acts.includes(u.uid)) ? (acts.includes(u.uid) ? 'on' : 'can') : null;
      const planned = moves.find((m) => m.uid === u.uid);
      const move = side === HUMAN && phase === 'plan' ? (planned ? planned.zone : u.canMove ? 'can' : null) : null;
      put(
        `u${u.uid}`,
        <UnitCard
          // Una carta toccata in due passi di fila ricomincia la sua animazione.
          key={fx?.units.has(u.uid) ? `fx${frameIdx}` : 'fermo'}
          u={u}
          card={c}
          act={act}
          move={move}
          flash={fx?.units.get(u.uid)?.main === 'played'}
          fx={fx?.units.get(u.uid)}
          fxColor={fxColor}
          onClick={() => sel === null && moveSel === null && setDetail({ kind: 'unit', uid: u.uid })}
        />,
        u.large,
        false,
        u.uid,
      );
    }
    for (const p of extra) {
      const h = handById.get(p.hid);
      if (!h) continue;
      put(
        `p${p.hid}`,
        <UnitCard card={card(h.code)} pending onClick={() => phase === 'plan' && sel === null && setPending(pending.filter((x) => x.hid !== p.hid))} />,
        isLarge(h.code),
      );
    }
    if (side === BOT && peek)
      for (const pc of peek.cards.filter((x) => !x.event && x.zone === z))
        put(
          `k${pc.hid}`,
          pc.code ? (
            <UnitCard card={card(pc.code)} peek onClick={() => sel === null && moveSel === null && setDetail({ kind: 'peek', code: pc.code!, zone: z })} />
          ) : (
            <div className="card ucard hidden pending" title="L'avversario giocherà qui una carta che resterà coperta">
              <span className="q">?</span>
            </div>
          ),
          isLarge(pc.code),
        );
    // Le carte appena uscite restano un attimo al loro posto, per far vedere che cosa è successo.
    for (const gh of fx?.ghosts ?? [])
      if (gh.u.zone === z && gh.u.side === side)
        put(`g${gh.u.uid}`, <UnitCard u={gh.u} card={gh.u.code ? card(gh.u.code) : undefined} fx={gh.fx} fxColor={fxColor} />, gh.u.large, true, gh.u.uid);
    // Chi non trova più posto (solo i «fantasmi» di un rione pieno) non si vede.
    const slots = packSlots(cells, (c) => c.large);
    const line = (i: number) => (slots[i]?.large ? [slots[i].node] : [i, i + 1].map((k) => slots[k]?.node ?? <div className="slot" key={`e${k}`} />));
    // L'avversario riempie dall'alto verso il centro, tu dal centro verso il basso.
    const ordered = side === HUMAN ? [...line(0), ...line(2)] : [...line(2), ...line(0)];
    return <div className={`slots ${side === HUMAN ? 'side-me' : 'side-foe'}`}>{ordered}</div>;
  };

  const result = view.result;
  const won = result?.winner === HUMAN;
  const lost = result?.winner === 1;

  const detailUnit: UnitView | undefined =
    detail?.kind === 'unit' ? view.zones.flatMap((z) => [...z.units[0], ...z.units[1]]).find((u) => u.uid === detail.uid) : undefined;
  const liveUnit = detail?.kind === 'unit' ? findUnit(g, detail.uid) : undefined;

  return (
    <div className="match" style={{ '--fxs': String(1 / speed) } as CSSProperties}>
      <div className="mhead">
        <button className="icon-btn" onClick={() => setPanel('menu')} aria-label="Menu">
          ☰
        </button>
        <span key={`tn${frameIdx}`} className={`turn ${fx ? cntFx(fx.turns) : ''}`}>
          Turno {view.turn}/{view.lastTurn}
          {fx && fx.turns !== 0 && <b className="fx-delta">{delta(fx.turns)}</b>}
        </span>
        <span className="grow" />
        <button key={`sn${frameIdx}`} className={`btn small ${fx && fx.seen > 0 ? 'fx-cnt touch' : ''}`} onClick={() => setPanel('seen')}>
          Visti {view.seen.length ? `(${view.seen.length})` : ''}
          {fx && fx.seen > 0 && <b className="fx-delta">+{fx.seen}</b>}
        </button>
        <button className="btn small" onClick={() => setPanel('log')}>
          Registro
        </button>
        <button className="icon-btn" onClick={() => setPanel('guide')} aria-label="Guida">
          ?
        </button>
      </div>

      <div className="foe-info">
        {record.trial && <b className="trial">Prova</b>}
        <span key={`fh${frameIdx}`} className={fx ? cntFx(fx.foeHand, fx.foeHandTouched) : ''}>
          Bot {BOT_LEVELS.find((l) => l.v === rec.level)?.label.toLowerCase()}: {view.foeHandCount} in mano
          {fx && fx.foeHand !== 0 && <b className="fx-delta">{delta(fx.foeHand)}</b>}
          {fx && fx.foeHand === 0 && fx.foeHandTouched && <b className="fx-delta">✋</b>}
        </span>
        <span key={`fd${frameIdx}`} className={fx?.foeDeck ? 'fx-cnt touch' : ''}>
          · {view.foeDeckCount} nel mazzo{fx?.foeDeck && <b className="fx-delta">🃏</b>}
        </span>
        <span>· {view.foeEliminatedCount} eliminate</span>
        {view.foeForced.map((m) => (
          <span key={m} className="forced">
            · {m === 'here' && view.foeForcedZone !== undefined ? `prima carta nel ${zoneName(view.foeForcedZone)}` : FORCED_FOE[m]}
          </span>
        ))}
      </div>
      {/* Solo sugli schermi alti (vedi .legend in styles.css): i colori di chi gioca e dei posti liberi. */}
      <div className="legend" aria-hidden="true">
        <b>LEGENDA</b>
        <span>
          <i className="foe" />
          Avversario
        </span>
        <span>
          <i className="me" />
          Tu
        </span>
        <span>
          <i className="can" />
          Puoi giocare
        </span>
      </div>

      <div className="board" ref={boardRef}>
        {view.zones.map((zv) => {
          const valid = phase === 'plan' && (sel !== null || moveSel !== null) ? zoneValid(zv.idx) : null;
          const lead = zv.leader;
          return (
            <div
              key={zv.idx}
              className={`zone ${valid === true ? 'valid' : ''} ${valid === false ? 'invalid' : ''} ${zv.destroyed ? 'destroyed' : ''}`}
              onClick={() => valid && clickZone(zv.idx)}
            >
              {fx?.leads.has(zv.idx) && <i key={`w${frameIdx}`} className={`zwave ${fx.leads.get(zv.idx) === HUMAN ? 'me' : 'foe'}`} aria-hidden />}
              <span className="ztab" title={`${W.Zone} ${zv.idx + 1}`}>
                R-{String(zv.idx + 1).padStart(2, '0')}
              </span>
              {renderSlots(zv.idx, 1)}
              {renderEvents(zv.idx, 1)}
              <div className={`zcenter ${!zv.destroyed && !zv.threat ? 'covered' : ''} ${fx?.turned.has(zv.idx) ? 'fx-turn' : ''}`}>
                <div
                  key={`t1-${frameIdx}`}
                  className={`total foe ${lead === 1 ? 'lead' : ''} ${tFx(zv.idx, 1)}`}
                  title={zv.frozen[1] ? 'Totale fermo: non cambia più' : undefined}
                >
                  {zv.totals[1]}
                  {zv.hiddenFoe ? '+?' : ''}
                  {zv.frozen[1] && <span className="frozen" aria-label="totale fermo">❄</span>}
                </div>
                <div>
                  {zv.peeked && <div className="zlabel">sbirciato</div>}
                  {closingLines(zv.closingMe, zv.closingFoe).map((l) => (
                    <div key={l.short} className="zclose" title={l.long}>
                      {l.short}
                    </div>
                  ))}
                  {zv.low && !zv.destroyed && (
                    <div className="zspecial" title={`In questo ${W.zone} vince chi ha meno ${W.pres}`}>
                      ▼ vince chi ha meno
                    </div>
                  )}
                  {zv.worth > 1 && !zv.destroyed && (
                    <div className="zspecial" title={`Questo ${W.zone} vale doppio: chi lo vince ne conquista 2`}>
                      ×2 vale doppio
                    </div>
                  )}
                  {zv.flags.map((f, i) => (
                    <div key={`f${i}`} className="zflag" title={f.name ? `Rione segnato da ${f.name}` : "Rione segnato da una carta dell'avversario"}>
                      ⚑ {f.name ?? 'avversario'}
                    </div>
                  ))}
                  {zv.destroyed ? (
                    <div className="tname">Distrutto</div>
                  ) : zv.threat ? (
                    <>
                      <div key={`tz${frameIdx}`} className={`tname ${fx?.zones.has(zv.idx) && !fx.turned.has(zv.idx) ? 'fx-cnt touch' : ''}`}>
                        {zv.threat.name}
                      </div>
                      <div className="tline">
                      <div className="abil">
                        {zv.threat.abilities.map((a) => (
                          <span key={a} className={affinity[zv.idx] > 0 && card(selectedCard!.code).talents.includes(a) ? 'has' : undefined}>
                            {ABILITY_SHORT[a]}
                          </span>
                        ))}
                      </div>
                      <button
                        className={`trule ${zv.threat.effects?.length ? '' : 'none'} ${zv.silenced ? 'off' : !zv.revealed ? 'later' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setDetail({ kind: 'threat', zone: zv.idx });
                        }}
                        title={zv.threat.effects?.length ? threatTexts(zv.threat).join(' ') : 'Nessuna regola: solo affinità'}
                      >
                        {zv.threat.effects?.length ? (zv.threat.effects.length === 1 ? '⚑ regola' : `⚑ ${zv.threat.effects.length} regole`) : 'ⓘ'}
                      </button>
                      </div>
                    </>
                  ) : (
                    <div className="tname covered">
                      {W.threat} coperto
                      <br />
                      (turno {zv.idx + 1})
                    </div>
                  )}
                </div>
                <div
                  key={`t0-${frameIdx}`}
                  className={`total me ${lead === 0 ? 'lead' : ''} ${tFx(zv.idx, 0)}`}
                  title={zv.frozen[0] ? 'Totale fermo: non cambia più' : undefined}
                >
                  {zv.totals[0]}
                  {zv.frozen[0] && <span className="frozen" aria-label="totale fermo">❄</span>}
                </div>
                {affinity[zv.idx] > 0 && (
                  <b className="zaff" title={`Affinità: qui questa carta prende +${affinity[zv.idx]} ${W.pres}`}>
                    +{affinity[zv.idx]}
                  </b>
                )}
              </div>
              {renderEvents(zv.idx, 0)}
              {renderSlots(zv.idx, 0)}
            </div>
          );
        })}
      </div>

      {fx && frame?.fx?.did && <Sparks key={`s${frameIdx}`} fx={fx} from={frame.fx.uid} color={fxColor} />}

      <div className={`caption ${frame?.fx ? 'fx' : ''}`} key={phase === 'reveal' ? `c${frameIdx}` : 'c'}>
        {phase === 'thinking' && 'Il bot sceglie le sue carte…'}
        {phase === 'reveal' && fxCaption()}
        {phase === 'plan' && error && <span className="error">{error}</span>}
        {phase === 'plan' && !error && sel !== null && (
          <>
            {affinity.some((n) => n > 0) ? (
              <>
                Tocca un {W.zone} evidenziato. In <b className="zaff-key">verde</b> l'affinità.
              </>
            ) : (
              `Tocca un ${W.zone} evidenziato per giocare la carta.`
            )}
          </>
        )}
        {phase === 'plan' && !error && movingUnit && (
          <>
            Tocca il {W.zone} dove spostare {movingUnit.name}.{' '}
            <button className="btn small" onClick={() => setMoveSel(null)}>
              Annulla
            </button>
          </>
        )}
        {phase === 'plan' && !error && sel === null && moveSel === null && pending.length > 0 && 'Tocca una carta «da svelare» per riprenderla.'}
        {phase === 'over' && result && (won ? 'Hai vinto!' : lost ? 'Ha vinto il bot.' : 'Parità.')}
      </div>

      <div className="dock">
        {phase === 'choice' && choice ? (
          <div className="choice">
            <h4>{choice.title}</h4>
            {choice.options.map((o, i) => (
              <button key={i} className="btn" onClick={() => answer(i)}>
                {o.label}
              </button>
            ))}
            {choice.optional && (
              <button className="btn" onClick={() => answer(-1)}>
                Non usare
              </button>
            )}
          </div>
        ) : (
          <>
            {selectedCard && phase === 'plan' && (
              <div className="panel selpanel marks" ref={selPanelRef}>
                <div className="row">
                  <div className="grow">
                    <b>{card(selectedCard.code).name}</b>
                    {card(selectedCard.code).talents.length > 0 && <Talents card={card(selectedCard.code)} />}
                  </div>
                  <button className="btn small" onClick={() => setDetail({ kind: 'hand', hid: selectedCard.hid })}>
                    Dettagli
                  </button>
                </div>
                <div className="small" style={{ marginTop: 4 }}>
                  <EffectLines card={card(selectedCard.code)} />
                </div>
                {handMarkLines(view.hand.find((v) => v.hid === selectedCard.hid) ?? { poison: 0, doomTurn: null, brandedBy: [], doubled: false }).map((t) => (
                  <div key={t} className="small" style={{ marginTop: 4, color: 'var(--warn)' }}>
                    {t}
                  </div>
                ))}
              </div>
            )}
            {phase === 'plan' &&
              view.forced.map((m) => (
                <div key={m} className="panel forced-note">
                  {m === 'here' && view.forcedZone !== undefined ? `Questo turno la tua prima carta va giocata nel ${zoneName(view.forcedZone)}, se può andarci.` : FORCED_ME[m]}
                </div>
              ))}
            {iSeeFirst && (
              <div className="panel see-note">
                {!peek ? (
                  "👁 Vedi la giocata dell'avversario prima della tua: sta scegliendo…"
                ) : peek.random ? (
                  "👁 Vedi la giocata dell'avversario prima della tua, ma questo turno le sue carte le sceglie il caso allo svelamento: non si possono vedere prima."
                ) : (
                  <>
                    👁 Vedi la giocata dell'avversario prima della tua:{' '}
                    {peek.cards.length || peek.acts.length || peek.moves.length
                      ? 'le sue carte sono già sul tabellone, tratteggiate. Si svelano come sempre.'
                      : 'questo turno non gioca niente.'}
                    {peek.acts.length > 0 && <> Attiverà: {peek.acts.join(', ')}.</>}
                    {peek.moves.map((m, i) => (
                      <span key={i}>
                        {' '}
                        Sposterà {m.name} nel {W.zone} {m.zone + 1}.
                      </span>
                    ))}
                    {view.foeForced.includes('elsewhere') && peek.cards.length > 0 && <> La sua prima carta andrà però in un altro {W.zone}, a sorte.</>}
                    {view.foeForced.includes('must') && peek.cards.length === 0 && <> Deve giocare almeno una carta: ne giocherà una il caso.</>}
                  </>
                )}
              </div>
            )}
            {phase === 'plan' && view.foeSeesFirst && (
              <div className="panel see-note">👁 Questo turno l'avversario vede la tua giocata prima di scegliere la sua.</div>
            )}
            <div className="dock-row">
              <div
                key={`ch${frameIdx}`}
                className={`charge ${fx ? cntFx(fx.dice, fx.diceNext !== 0) : ''}`}
                title={`${W.dice} rimasti in questo turno`}
              >
                <Die n={Math.max(0, phase === 'plan' ? left : phase === 'reveal' ? view.charge : sd.charge)} size={30} tone={left < 0 ? 'up' : 'gold'} />
                <span className="num">{phase === 'plan' ? `${left}/${sd.charge}` : phase === 'reveal' ? view.charge : `${sd.charge}/${sd.charge}`}</span>
                {fx && fx.dice !== 0 && <b className="fx-delta">{delta(fx.dice)}</b>}
                {fx && fx.diceNext !== 0 && (
                  <b className={`fx-delta next ${fx.diceNext < 0 ? 'neg' : ''}`} title={`${W.dice} al prossimo turno`}>
                    {delta(fx.diceNext)} ⏭
                  </b>
                )}
                <span className="muted small">{W.dice}</span>
              </div>
              <div className="deck-col grow">
                <span key={`dk${frameIdx}`} className={`muted small ${fx?.deck ? 'fx-cnt touch' : ''}`}>
                  Mazzo {view.deckCount}
                  {fx?.deck && <b className="fx-delta">🃏</b>}
                </span>
                {view.quests.map((q) => (
                  <button key={q.code} className="btn small quest-chip" title={questText(q, card)} aria-label={questText(q, card)} onClick={() => setPanel('seen')}>
                    🎯 {q.n + (q.done ? 1 : 0)}/{q.need + 1}
                  </button>
                ))}
              </div>
              {phase === 'over' ? (
                <button className="btn primary" onClick={() => setShowResult(true)}>
                  Esito
                </button>
              ) : phase === 'reveal' ? (
                <button className="btn" onClick={() => setFrameIdx(frames.length - 1)}>
                  Salta
                </button>
              ) : (
                <button className="btn primary" disabled={phase !== 'plan' || waitingPeek} onClick={endTurn}>
                  {phase === 'thinking' || waitingPeek ? '…' : 'Fine turno'}
                </button>
              )}
            </div>
            <div className="hand">
              {withHandGhosts(view.hand.filter((h) => !pending.some((p) => p.hid === h.hid) || phase === 'reveal')).map((h) => {
                const gh = fx?.handGhosts.find((x) => x.h === h);
                if (gh)
                  return (
                    <HandCard
                      key={`g${h.hid}`}
                      hid={h.hid}
                      card={card(h.code)}
                      cost={h.cost}
                      presence={card(h.code).presence + h.presMod}
                      poison={h.poison}
                      doomTurn={h.doomTurn}
                      tempTurn={h.tempTurn}
                      brandedBy={h.brandedBy}
                      doubled={h.doubled}
                      created={h.created}
                      lockedTurn={h.lockedTurn}
                      muted={h.muted}
                      textOf={h.textOf}
                      extra={h.extra}
                      held={h.held}
                      fx={gh.fx}
                      onClick={() => undefined}
                    />
                  );
                const c = card(h.code);
                // Dopo le carte già scelte il Costo può cambiare (sconti solo sulla prima carta del turno).
                const own = phase === 'plan' && pending.length > 0 ? handById.get(h.hid) : undefined;
                const cost = own ? nextCostAnywhere(g, HUMAN, own, pending) : h.cost;
                return (
                  <HandCard
                    key={fx?.hand.has(h.hid) ? `${h.hid}-${frameIdx}` : h.hid}
                    hid={h.hid}
                    card={c}
                    cost={cost}
                    presence={c.presence + h.presMod}
                    poison={h.poison}
                    doomTurn={h.doomTurn}
                    tempTurn={h.tempTurn}
                    brandedBy={h.brandedBy}
                    doubled={h.doubled}
                    created={h.created}
                    lockedTurn={h.lockedTurn}
                    muted={h.muted}
                    textOf={h.textOf}
                    extra={h.extra}
                    held={h.held}
                    fx={fx?.hand.get(h.hid)}
                    selected={sel === h.hid}
                    dim={phase === 'plan' && (cost > left || autoplay)}
                    onClick={() => clickHand(h.hid)}
                  />
                );
              })}
              {view.hand.length === 0 && <span className="muted small" style={{ margin: 'auto' }}>Mano vuota</span>}
            </div>
          </>
        )}
      </div>

      {detail?.kind === 'hand' && handById.get(detail.hid) && (
        <Modal onClose={() => setDetail(null)} title="Carta in mano">
          {(() => {
            const hc = handById.get(detail.hid)!;
            const c = card(hc.code);
            return (
              <BigCard
                card={c}
                extra={
                  <>
                    {hc.presMod !== 0 && c.kind !== 'event' && (
                      <div className="small">
                        {W.pres} ora: <b>{Math.max(0, c.presence + hc.presMod)}</b> (scritta {c.presence})
                      </div>
                    )}
                    {handMarkLines(view.hand.find((v) => v.hid === hc.hid) ?? { poison: 0, doomTurn: null, brandedBy: [], doubled: false }).map((t) => (
                      <div key={t} className="small" style={{ color: 'var(--warn)' }}>
                        {t}
                      </div>
                    ))}
                    {view.hand
                      .find((v) => v.hid === hc.hid)
                      ?.extra.map((x) => (
                        <div key={x.label} className="small" style={{ marginTop: 4, color: '#ffd98a' }}>
                          <b>{x.label}</b>
                          <EffectLines card={card(x.code)} part={x.part} />
                        </div>
                      ))}
                  </>
                }
              />
            );
          })()}
        </Modal>
      )}
      {detail?.kind === 'peek' && (
        <Modal onClose={() => setDetail(null)} title="Giocata dell'avversario">
          <BigCard
            card={card(detail.code)}
            threat={view.zones[detail.zone].threat}
            extra={
              <div className="small muted">
                L'avversario la giocherà nel {W.zone} {detail.zone + 1}. La vedi prima perché hai l'effetto «Vedi la giocata avversaria prima della tua»: si svela con le altre carte.
              </div>
            }
          />
        </Modal>
      )}
      {detail?.kind === 'threat' && view.zones[detail.zone]?.threat && (() => {
        const zv = view.zones[detail.zone];
        const t = zv.threat!;
        const rules = threatTexts(t);
        return (
          <Modal onClose={() => setDetail(null)} title={`${W.threat} del ${W.zone} ${zv.idx + 1}`}>
            <div className="page">
              <h3 style={{ margin: 0 }}>{t.name}</h3>
              <div className="muted small">{t.place}</div>
              <p className="small" style={{ margin: '4px 0' }}>
                Chiede: <b>{t.abilities.map((a) => ABILITY_NAMES[a]).join(', ') || 'nessun talento'}</b>.{t.abilities.length > 0 && <> Ogni carta qui prende +{CONFIG.affinity.perTalent} {W.pres} per ognuno di questi talenti che ha (fino a +{CONFIG.affinity.max}).</>}
              </p>
              {rules.length ? (
                <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                  {rules.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">Nessuna regola: conta solo l'affinità.</p>
              )}
              {zv.destroyed && <div className="error small">Il {W.zone} è distrutto: le regole non valgono più.</div>}
              {!zv.destroyed && zv.silenced && <div className="error small">Il {W.zone} ha perso gli effetti: le regole non valgono più.</div>}
              {(zv.frozen[0] || zv.frozen[1]) && (
                <div className="muted small">
                  ❄{' '}
                  {zv.frozen[0] && zv.frozen[1]
                    ? 'I totali di tutti e due qui sono fermi: non cambiano più'
                    : zv.frozen[0]
                      ? 'Il tuo totale qui è fermo: non cambia più'
                      : "Il totale dell'avversario qui è fermo: non cambia più"}
                  , qualunque cosa succeda.
                </div>
              )}
              {!zv.revealed && rules.length > 0 && (
                <div className="muted small">Non è ancora scoperto: le regole valgono dal turno {zv.idx + 1}.</div>
              )}
            </div>
          </Modal>
        );
      })()}
      {detail?.kind === 'unit' && detailUnit && (
        <Modal onClose={() => setDetail(null)} title={detailUnit.side === HUMAN ? 'La tua carta' : 'Carta avversaria'}>
          {detailUnit.hidden ? (
            <div className="page">
              <p>Questa carta è coperta: non ne vedi nome, {W.pres} né Costo fino alla fine della partita.</p>
            </div>
          ) : detailUnit.token ? (
            <div className="page">
              <h3 style={{ margin: 0 }}>{detailUnit.name}</h3>
              <p>
                Una {W.token} con {detailUnit.pres} {W.pres}. Non ha effetti; occupa un posto come una carta.
              </p>
              {detailUnit.held.map((h, i) => (
                <p key={i} className={h.on ? '' : 'muted'}>
                  ◐ {heldLine(h)}.
                </p>
              ))}
            </div>
          ) : (
            <BigCard
              card={card(detailUnit.code!)}
              threat={view.zones[detailUnit.zone].threat}
              changed={detailUnit.talents}
              extra={
                <div className="panel small" style={{ padding: 8 }}>
                  <div>
                    {W.pres} ora: <b>{detailUnit.pres}</b> (scritta {detailUnit.base}
                    {detailUnit.bonus ? `, bonus ${detailUnit.bonus > 0 ? '+' : ''}${detailUnit.bonus}` : ''}
                    {liveUnit && phase !== 'reveal' && affinityOf(g, liveUnit) ? `, affinità +${affinityOf(g, liveUnit)}` : ''})
                  </div>
                  {detailUnit.heldMute && <div className="error">Adesso è senza effetto: può riaverlo (vedi ◐ qui sotto).</div>}
                  {detailUnit.silenced && !detailUnit.heldMute && (
                    <div className="error">
                      Ha perso l'effetto{detailUnit.mutedUntil !== null ? ` fino alla fine ${detailUnit.mutedUntil === view.turn ? 'di questo turno' : `del turno ${detailUnit.mutedUntil}`}` : ''}.
                    </div>
                  )}
                  {detailUnit.tagged && <div style={{ color: '#e9c4ff' }}>◎ Contrassegnata: resta così finché è in gioco.</div>}
                  {detailUnit.shield > 0 && (
                    <div style={{ color: '#a9dcff' }}>
                      ⛨ {detailUnit.shield === 1 ? `Scudo: la prossima perdita di ${W.pres} non conta.` : `${detailUnit.shield} Scudi: le prossime ${detailUnit.shield} perdite di ${W.pres} non contano.`}
                    </div>
                  )}
                  {detailUnit.doubled && <div style={{ color: '#9ff1fb' }}>Segno «doppio»: i suoi «Sempre» contano doppio.</div>}
                  {detailUnit.twice && <div style={{ color: '#9ff1fb' }}>Effetto raddoppiato: lo fa due volte.</div>}
                  <div className="muted">
                    {detailUnit.large ? 'GIGANTE: occupa tutta la ' : 'In '}
                    {detailUnit.front ? 'prima linea.' : 'seconda linea.'}
                  </div>
                  {detailUnit.delays.map((d, i) => (
                    <div key={i} style={{ color: '#dcea8a' }}>
                      ⏳ {d.at === view.turn ? 'Scatta alla fine di questo turno' : `Scatta alla fine del turno ${d.at}`}
                      {d.at > view.lastTurn ? ' (la partita finisce prima)' : ''}: {d.body}
                    </div>
                  ))}
                  {detailUnit.held.map((h, i) => (
                    <div key={i} style={{ color: h.on ? '#ffe08a' : undefined }} className={h.on ? '' : 'muted'}>
                      ◐ {heldLine(h)}.
                    </div>
                  ))}
                  {detailUnit.created && <div className="muted">Carta creata durante la partita.</div>}
                  {detailUnit.textOf && (
                    <div style={{ color: '#ffd98a' }}>
                      Ha il testo di {detailUnit.textOf} al posto del suo.
                      {(() => {
                        const c = Object.values(cards).find((x) => x.name === detailUnit.textOf);
                        return c ? (
                          <div style={{ marginTop: 4 }}>
                            <b>{c.name}</b>
                            <EffectLines card={c} />
                          </div>
                        ) : null;
                      })()}
                    </div>
                  )}
                  {detailUnit.extra.length > 0 && (
                    <div style={{ color: '#ffd98a' }}>
                      Ha anche il testo di: {detailUnit.extra.map((x) => x.label).join(', ')}.
                      {detailUnit.extra.map((x) => (
                        <div key={x.label} style={{ marginTop: 4 }}>
                          <b>{x.label}</b>
                          <EffectLines card={card(x.code)} part={x.part} />
                        </div>
                      ))}
                    </div>
                  )}
                  {detailUnit.side === HUMAN && phase === 'plan' && (detailUnit.canMove || moves.some((m) => m.uid === detailUnit.uid)) && (
                    <button className="btn" style={{ marginTop: 6 }} onClick={() => toggleMove(detailUnit.uid)}>
                      {moves.some((m) => m.uid === detailUnit.uid) ? 'Annulla spostamento' : 'Sposta in un altro rione'}
                    </button>
                  )}
                  {detailUnit.side === HUMAN && phase === 'plan' && (detailUnit.canActivate || acts.includes(detailUnit.uid)) && (
                    <button className="btn primary" style={{ marginTop: 6 }} onClick={() => toggleAct(detailUnit.uid)}>
                      {acts.includes(detailUnit.uid) ? 'Annulla attivazione' : `Attiva (${detailUnit.activateCost} ${W.dice})`}
                    </button>
                  )}
                </div>
              }
            />
          )}
        </Modal>
      )}

      {panel === 'log' && (
        <Modal onClose={() => setPanel(null)} title="Registro">
          <div className="loglist">
            {logLines.length === 0 && <p className="muted">Ancora niente.</p>}
            {logLines.map((l, i) => (
              <div key={i} className={l.startsWith('—') ? 'tsep' : ''}>
                {l}
              </div>
            ))}
          </div>
        </Modal>
      )}
      {panel === 'seen' && (
        <Modal onClose={() => setPanel(null)} title="Visti">
          <div className="loglist">
            {view.quests.map((q) => (
              <div key={q.code} className="panel see-note" style={{ marginBottom: 6 }}>
                🎯 {questText(q, card)}
              </div>
            ))}
            {view.seen.length === 0 && <p className="muted">Gli effetti d'informazione ti fanno vedere carte e {W.threats}: li trovi qui.</p>}
            {view.seen.map((s, i) => (
              <div key={i}>
                <span className="muted">Turno {s.turn}:</span> {s.text}
              </div>
            ))}
          </div>
        </Modal>
      )}
      {panel === 'guide' && (
        <Modal onClose={() => setPanel(null)} title="Guida">
          <Guide compact />
        </Modal>
      )}
      {panel === 'menu' && (
        <Modal onClose={() => setPanel(null)} title="Partita">
          <div className="page">
            <p className="muted small">
              {record.trial ? "È una partita di prova: non si salva, e la partita che avevi in corso resta com'era." : 'La partita resta salvata nel browser: puoi tornare al menu e riprenderla.'}
            </p>
            <button className="btn" onClick={onExit}>
              {record.trial ? "Torna all'EDITOR" : 'Torna al menu'}
            </button>
            {record.trial && (
              <button className="btn" onClick={onRematch}>
                Ricomincia la prova
              </button>
            )}
            {!record.trial && (
              <button
                className="btn danger"
                disabled={!!view.noQuit}
                onClick={() => {
                  if (confirm('Abbandonare la partita? Non si potrà riprendere.')) {
                    saveMatch(null);
                    onExit();
                  }
                }}
              >
                Abbandona la partita
              </button>
            )}
            {!record.trial && view.noQuit && <p className="error small">{view.noQuit}: da questo turno nessuno può abbandonare la partita.</p>}
          </div>
        </Modal>
      )}

      {phase === 'over' && result && showResult && (
        <Modal onClose={() => setShowResult(false)} title="Fine della partita" behind={won && <DiceRain />}>
          <div className={`result-banner ${won ? 'win' : lost ? 'lose' : ''}`}>
            <h2>{won ? 'Vittoria!' : lost ? 'Sconfitta' : 'Parità'}</h2>
            <p className="muted">
              {result.reason === 'zones'
                ? `${won ? 'Hai' : lost ? 'Il bot ha' : 'Nessuno ha'} conquistato ${result.worth ? `più della metà dei ${W.zones} (uno che vale doppio conta 2)` : `almeno 2 ${W.zones} su 3`}.`
                : result.reason === 'total'
                  ? `Nessuno ha conquistato ${result.worth ? `più della metà dei ${W.zones}` : `2 ${W.zones}`}: decide l'${W.pres} totale (${result.sum[0]} contro ${result.sum[1]}).`
                  : `Stessi ${W.zones} e stessa ${W.pres} totale.`}
            </p>
          </div>
          <div className="page">
            <div className="kv">
              {result.zones.map((z, i) => (
                <div key={i} style={{ display: 'contents' }}>
                  <b>
                    {W.Zone} {i + 1}
                  </b>
                  <span>
                    {result.totals[i][0]} – {result.totals[i][1]} ·{' '}
                    {g.s.zones[i].destroyed ? 'distrutto' : z === HUMAN ? 'tuo' : z === 1 ? 'del bot' : 'di nessuno'}
                    {(result.worth?.[i] ?? 1) > 1 && ' · vale doppio'}
                    {result.low?.[i] && !g.s.zones[i].destroyed && ' · vince chi ha meno'}
                  </span>
                </div>
              ))}
            </div>
            <div className="row">
              <button className="btn primary grow" onClick={onRematch}>
                {record.trial ? 'Prova di nuovo' : 'Nuova partita'}
              </button>
              <button className="btn grow" onClick={onExit}>
                {record.trial ? "Torna all'EDITOR" : 'Menu'}
              </button>
            </div>
            <button className="btn small" onClick={() => setShowResult(false)}>
              Guarda il tabellone
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

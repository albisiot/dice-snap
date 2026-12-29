// Che cosa è cambiato fra due fotogrammi dello svelamento, per mostrarlo con un'animazione diversa per ogni tipo di effetto.
import { ABILITY_SHORT } from '../engine/theme';
import { ABILITIES, type Ability, type Frame, type FrameEv, type Side, type State } from '../engine/types';
import type { HandView, SideView, UnitView } from '../engine/view';

/** I tipi di cambiamento: ognuno ha il suo segno e la sua animazione (vedi styles.css, «effetti dello svelamento»). */
export type FxKind =
  | 'up'
  | 'down'
  | 'elim'
  | 'exile'
  | 'back'
  | 'gone'
  | 'move'
  | 'new'
  | 'played'
  | 'mute'
  | 'tag'
  | 'shield'
  | 'swap'
  | 'morph'
  | 'die'
  | 'talent'
  | 'nothing'
  | 'draw'
  | 'cost'
  | 'hup'
  | 'hdown'
  | 'discard'
  | 'hgone'
  | 'hmark'
  | 'deck'
  | 'foehand'
  | 'seen'
  | 'later'
  | 'goal';

export interface FxBadge {
  k: FxKind;
  t: string;
}

export interface CardFx {
  /** L'animazione principale della carta (una sola), se c'è. */
  main: FxKind | null;
  /** È la carta che fa l'effetto di questo passo. */
  src: boolean;
  badges: FxBadge[];
  /** Spostata: di quanti rioni (per farla arrivare dal lato giusto). */
  dx?: number;
  /** La colpisce l'effetto di un'altra carta: le arriva una scintilla, e la sua animazione parte quando arriva. */
  hit?: boolean;
}

export interface Ghost {
  /** La carta com'era nel fotogramma prima (rione e lato compresi). */
  u: UnitView;
  fx: CardFx;
}

/** Una carta uscita dalla mano di chi guarda (scartata o altro): resta un attimo al suo posto. */
export interface HandGhost {
  h: HandView;
  /** Il suo posto nella mano di prima. */
  at: number;
  fx: CardFx;
}

export interface RevealFx {
  units: Map<number, CardFx>;
  ghosts: Ghost[];
  hand: Map<number, CardFx>;
  handGhosts: HandGhost[];
  /** Carte in più (o in meno) nella mano avversaria e Dadi in più (o in meno) per chi guarda. */
  foeHand: number;
  dice: number;
  /** Totali cambiati: «rione:lato» → differenza. */
  totals: Map<string, number>;
  /** La carta che fa l'effetto è l'Evento mostrato nel rione; i segni da mostrare su di lui. */
  srcEvent: boolean;
  srcBadges: FxBadge[];
  /** Il mazzo di chi guarda e quello avversario toccati da un effetto (non dalle pescate, che si vedono già). */
  deck: boolean;
  foeDeck: boolean;
  /** Una carta nella mano avversaria è cambiata: non si vede quale né come. */
  foeHandTouched: boolean;
  /** Carte avversarie viste in più (pulsante «Visti»). */
  seen: number;
  /** Dadi in più (o in meno) che arrivano al prossimo turno, per chi guarda. */
  diceNext: number;
  /** Turni in più (o in meno) della partita. */
  turns: number;
  /** Rioni con l'Imprevisto cambiato, svelato o visto. */
  zones: Set<number>;
  /** Fra questi, quelli dove se ne scopre uno nuovo: la targa si gira come una carta. */
  turned: Set<number>;
  /** Rioni passati in testa a qualcuno: rione → chi è in vantaggio adesso. */
  leads: Map<number, Side>;
}

/** Il segno di ogni tipo, con l'icona: lo stesso che spiega la Guida. */
export const FX_SIGNS: {
  k: FxKind;
  icon: string;
  name: string;
  help: string;
}[] = [
  {
    k: 'up',
    icon: '+N',
    name: 'Influenza in più',
    help: 'la carta si illumina di verde e il numero sale',
  },
  {
    k: 'down',
    icon: '−N',
    name: 'Influenza in meno',
    help: 'la carta lampeggia di rosso, trema e il numero scende',
  },
  {
    k: 'elim',
    icon: '✖',
    name: 'Eliminata',
    help: 'la carta si incrina di rosso e si rimpicciolisce fino a sparire',
  },
  {
    k: 'exile',
    icon: '✷',
    name: 'Esiliata',
    help: 'un velo viola copre la carta, che si sfoca e vola via verso l’alto',
  },
  {
    k: 'back',
    icon: '↩',
    name: 'Torna in mano',
    help: 'la carta scivola verso il basso e sparisce',
  },
  {
    k: 'move',
    icon: '⇄',
    name: 'Spostata',
    help: 'la carta arriva scivolando dal rione da cui viene',
  },
  {
    k: 'new',
    icon: '✦',
    name: 'Messa in gioco',
    help: 'la carta compare con uno scoppio dorato (creata o messa in gioco da un effetto)',
  },
  {
    k: 'mute',
    icon: '⊘',
    name: 'Senza effetto',
    help: 'la carta perde i colori e un taglio barra il suo cerchio (⊘): resta così finché non ha effetto',
  },
  {
    k: 'tag',
    icon: '◎',
    name: 'Contrassegnata',
    help: 'un mirino si stringe sulla carta, che riceve il segno ◎ e lo tiene finché è in gioco',
  },
  {
    k: 'swap',
    icon: '⇅',
    name: 'Cambia lato',
    help: 'la carta fa una giravolta e passa dall’altra parte',
  },
  {
    k: 'morph',
    icon: '✧',
    name: 'Trasformata o unita',
    help: 'la carta ondeggia e un riflesso azzurro e rosa la attraversa',
  },
  {
    k: 'die',
    icon: '🎲 N',
    name: 'Dado lanciato',
    help: 'la carta si scuote come un dado e mostra il risultato che conta',
  },
  {
    k: 'talent',
    icon: '+FOR',
    name: 'Talento cambiato',
    help: 'la carta ha ottenuto (+) o perso (−) un talento, o più di uno («+2 talenti»): se l’Imprevisto del rione lo chiede, cambia anche la sua affinità',
  },
  {
    k: 'draw',
    icon: '+',
    name: 'Carta in mano',
    help: 'la carta pescata o presa sale nella mano con un bordo dorato',
  },
  {
    k: 'cost',
    icon: '◆',
    name: 'Costo cambiato',
    help: 'il dado del Costo rimbalza con il nuovo valore (con ⏭ se cambia solo al prossimo turno)',
  },
  {
    k: 'discard',
    icon: '🗑',
    name: 'Scartata',
    help: 'la carta in mano si piega e cade via',
  },
  {
    k: 'hmark',
    icon: '☠',
    name: 'Segno sulla carta in mano',
    help: 'veleno ☠, condanna ⌛, marchio ✶, blocco ⛔, senza effetto ⊘: la carta in mano si scuote e il segno compare con un lampo viola',
  },
  {
    k: 'deck',
    icon: '🃏',
    name: 'Mazzo',
    help: 'l’effetto ha cambiato il tuo mazzo o quello avversario (carte aggiunte, tolte o potenziate) e il contatore del mazzo lampeggia; quali carte, resta segreto',
  },
  {
    k: 'foehand',
    icon: '✋',
    name: 'Mano avversaria',
    help: 'l’effetto ha cambiato una carta nella mano dell’avversario: lampeggia il numero delle sue carte in mano, ma quale carta resta segreto',
  },
  {
    k: 'seen',
    icon: '👁',
    name: 'Carta vista',
    help: '«Visti +1»: hai visto una carta dell’avversario e il pulsante «Visti» lampeggia; «Spiata»: l’avversario ha visto una tua carta; «Scoperta»: una carta coperta dell’avversario si gira',
  },
  {
    k: 'later',
    icon: '⏳',
    name: 'Scatta dopo',
    help: 'l’effetto vale più avanti (il prossimo turno, la prossima carta, la fine del turno): la scritta sotto il tabellone dice che cosa farà. I Dadi in arrivo al prossimo turno compaiono accanto ai tuoi Dadi con ⏭',
  },
  {
    k: 'goal',
    icon: '★',
    name: 'Obiettivo completato',
    help: 'la carta brilla di bianco e compare la stella; la ricompensa si vede sulle carte che tocca',
  },
  {
    k: 'nothing',
    icon: '✕',
    name: 'Niente da fare',
    help: 'la carta si accende di grigio: l’effetto è scattato ma non ha cambiato niente',
  },
];

const sign = (n: number) => (n > 0 ? `+${n}` : `−${-n}`);
const allUnits = (v: SideView): UnitView[] => v.zones.flatMap((z) => [...z.units[0], ...z.units[1]]);
const countOf = (list: string[]) => {
  const m = new Map<string, number>();
  for (const c of list) m.set(c, (m.get(c) ?? 0) + 1);
  return m;
};
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Una carta che non è mai entrata in gioco, da mostrare sul tabellone. */
const NO_UNIT: UnitView = {
  uid: 0,
  code: null,
  name: '',
  side: 0,
  zone: 0,
  pres: 0,
  base: 0,
  bonus: 0,
  hidden: false,
  silenced: false,
  mutedUntil: null,
  tagged: false,
  token: false,
  canActivate: false,
  activateCost: 0,
  doubled: false,
  canMove: false,
  front: false,
  extra: [],
  twice: false,
  large: false,
  textOf: null,
  created: false,
  shield: 0,
  delays: [],
  held: [],
  heldMute: false,
  talents: {},
};

/** Più animazioni sulla stessa carta: vale la prima di queste. */
const ORDER: FxKind[] = ['move', 'swap', 'morph', 'new', 'played', 'mute', 'down', 'up', 'shield', 'tag', 'die'];
/** Quello che un effetto fa a un'altra carta, sul tabellone e nella mano: le si manda una scintilla. */
const HIT_UNIT = new Set<FxKind>(['up', 'down', 'elim', 'exile', 'back', 'gone', 'new', 'mute', 'tag', 'shield', 'swap', 'morph']);
const HIT_HAND = new Set<FxKind>(['cost', 'hup', 'hdown', 'hmark', 'discard']);

/** Il risultato dell'ultimo dado lanciato da quella carta in questo passo, se ne ha lanciato uno. */
const rolledBy = (evs: FrameEv[], uid: number) => evs.filter((e) => e.type === 'rolled' && e.uid === uid).at(-1)?.amount;

/** Il mazzo di `side` toccato da un effetto: carte aggiunte, tolte senza finire in una mano o in gioco, potenziate, rimescolate. */
function deckTouched(ps: State, ns: State, side: Side): boolean {
  const a = ps.sides[side];
  const b = ns.sides[side];
  if (same(a.deck, b.deck) && same(a.deckMods, b.deckMods)) return false;
  const ca = countOf(a.deck);
  const cb = countOf(b.deck);
  for (const [c, n] of cb) if (n > (ca.get(c) ?? 0)) return true;
  // Le carte uscite vanno bene solo se sono finite in una mano o in gioco: pescate o messe in gioco, si vedono già.
  const oldHids = new Set(ps.sides.flatMap((sd) => sd.hand.map((h) => h.hid)));
  const oldUids = new Set(ps.units.map((u) => u.uid));
  const landed = countOf([
    ...ns.sides.flatMap((sd) => sd.hand.filter((h) => !oldHids.has(h.hid)).map((h) => h.code)),
    ...ns.units.filter((u) => !oldUids.has(u.uid) && u.code).map((u) => u.code!),
  ]);
  let removed = false;
  for (const [c, n] of ca) {
    const out = n - (cb.get(c) ?? 0);
    if (out > (landed.get(c) ?? 0)) return true;
    if (out > 0) removed = true;
  }
  // Rimescolato (stesse carte, altro ordine) o carte rimaste con Costo, Influenza o testo cambiati.
  if (!removed && !same(a.deck, b.deck)) return true;
  const ma = a.deckMods ?? {};
  const mb = b.deckMods ?? {};
  for (const c of new Set([...Object.keys(ma), ...Object.keys(mb)])) if (ca.get(c) === cb.get(c) && !same(ma[c], mb[c])) return true;
  return false;
}

/** Quello che un effetto prepara per dopo: segni sul turno, Dadi in arrivo, turni in più, Costi che cambiano più avanti. */
function laterSig(s: State): string {
  return JSON.stringify([
    s.marks,
    // Un conteggio «Ritardo (N)» appena partito (quelli che finiscono spariscono, e non sono «per dopo»).
    (s.delays ?? []).filter((d) => d.at > s.turn).length,
    s.lastTurn,
    s.sides.map((sd) => [sd.chargeNext, sd.chargePerm, sd.endTwice, sd.cancelBonus, sd.pinned, sd.heraldFor, sd.tags, sd.hand.map((h) => h.tmpCost)]),
  ]);
}

/** Le animazioni del passo `frame` rispetto a quello prima (`prev`), viste da chi guarda. */
export function revealFx(prevView: SideView, view: SideView, frame: Frame, prevState?: State): RevealFx {
  const evs: FrameEv[] = frame.evs ?? [];
  const evsOf = (uid: number) => evs.filter((e) => e.uid === uid || e.other === uid);
  const before = new Map(allUnits(prevView).map((u) => [u.uid, u]));
  const now = new Map(allUnits(view).map((u) => [u.uid, u]));
  const units = new Map<number, CardFx>();
  const get = (uid: number) => {
    let f = units.get(uid);
    if (!f) units.set(uid, (f = { main: null, src: false, badges: [] }));
    return f;
  };
  const stateUnit = (s: State, uid: number) => s.units.find((x) => x.uid === uid);

  for (const [uid, u] of now) {
    const p = before.get(uid);
    const es = evsOf(uid);
    const kinds: FxKind[] = [];
    const f = get(uid);
    if (!p) {
      const su = stateUnit(frame.state, uid);
      const played = !!su && su.data.played === frame.state.turn && !su.data.created;
      kinds.push(played ? 'played' : 'new');
      if (!played) f.badges.push({ k: 'new', t: '✦ In gioco' });
    } else {
      if (p.zone !== u.zone) {
        kinds.push('move');
        f.dx = u.zone - p.zone;
        f.badges.push({ k: 'move', t: '⇄ Spostata' });
      }
      if (p.side !== u.side) {
        kinds.push('swap');
        f.badges.push({ k: 'swap', t: '⇅ Cambia lato' });
      }
      // Stessa carta con un testo in più: l'ha ottenuto, non si è trasformata.
      const got = p.code === u.code && !p.hidden && !u.hidden && p.textOf === u.textOf && (u.extra.length > p.extra.length || (u.twice && !p.twice));
      // Coperta e ora no (o il contrario): è sempre la stessa carta, si è solo girata.
      const turned = p.hidden !== u.hidden;
      if (turned && !u.hidden) {
        kinds.push('played');
        f.badges.push({ k: 'seen', t: '👁 Scoperta' });
      }
      if ((p.code !== u.code && !turned) || got || es.some((e) => e.type === 'transformed' || e.type === 'text_changed' || e.type === 'fused')) {
        kinds.push('morph');
        f.badges.push({
          k: 'morph',
          t: es.some((e) => e.type === 'fused') ? '✧ Unita' : u.twice && !p.twice ? '✧ Effetto ×2' : got ? '✧ Nuovo effetto' : '✧ Trasformata',
        });
      }
      if (u.large && !p.large) {
        kinds.push('morph');
        f.badges.push({ k: 'morph', t: '⬛ GIGANTE' });
      }
      if (!p.silenced && u.silenced && !p.hidden) {
        kinds.push('mute');
        f.badges.push({ k: 'mute', t: '⊘ Senza effetto' });
      }
      // Lo aveva perso solo per un po': è finita.
      if ((p.mutedUntil !== null || p.heldMute) && !u.silenced && !u.hidden) {
        kinds.push('morph');
        f.badges.push({ k: 'morph', t: '✧ Effetto tornato' });
      }
      if (u.tagged && !p.tagged && !p.hidden) {
        kinds.push('tag');
        f.badges.push({ k: 'tag', t: '◎ Segnata' });
      }
      // Scudo dato, o consumato per parare una perdita.
      if (u.shield !== p.shield && !turned) {
        kinds.push('shield');
        f.badges.push({ k: 'shield', t: u.shield > p.shield ? '⛨ Scudo' : '⛨ Parata' });
      }
      if (p.pres !== null && u.pres !== null && p.pres !== u.pres && !u.hidden) {
        const d = u.pres - p.pres;
        kinds.push(d > 0 ? 'up' : 'down');
        f.badges.push({ k: d > 0 ? 'up' : 'down', t: sign(d) });
      }
      // Più talenti cambiati insieme: un segno solo, o non ci starebbero.
      const diff = (a: Ability) => (u.talents[a] ?? 0) - (p.talents[a] ?? 0);
      if (!turned) for (const [mark, names] of [['+', ABILITIES.filter((a) => diff(a) > 0)], ['−', ABILITIES.filter((a) => diff(a) < 0)]] as const)
        if (names.length) f.badges.push({ k: 'talent', t: `${mark}${names.length > 1 ? `${names.length} talenti` : ABILITY_SHORT[names[0]]}` });
    }
    // Il dado lanciato da questa carta: il risultato va davanti a quello che ne segue.
    const die = u.hidden ? undefined : rolledBy(es, uid);
    if (die !== undefined) {
      kinds.push('die');
      f.badges.unshift({ k: 'die', t: `🎲 ${die}` });
    }
    // Una sola animazione per carta: la più importante.
    f.main = ORDER.find((k) => kinds.includes(k)) ?? null;
  }

  // Le carte uscite dal tabellone restano un attimo, come «fantasmi», per mostrare che cosa è successo.
  const ghosts: Ghost[] = [];
  for (const [uid, p] of before) {
    if (now.has(uid)) continue;
    const es = evsOf(uid);
    const has = (t: FrameEv['type']) => es.some((e) => e.type === t && e.uid === uid);
    const fused = es.some((e) => e.type === 'fused' && e.other === uid);
    const k: FxKind = has('eliminated') ? 'elim' : has('exiled') ? 'exile' : has('returned') ? 'back' : fused ? 'morph' : 'gone';
    const t = {
      elim: '✖ Eliminata',
      exile: '✷ Esiliata',
      back: '↩ In mano',
      morph: '✧ Si unisce',
      gone: 'Esce',
    }[k as 'elim'];
    const die = p.hidden ? undefined : rolledBy(es, uid);
    ghosts.push({ u: p, fx: { main: k, src: false, badges: [...(die === undefined ? [] : [{ k: 'die' as FxKind, t: `🎲 ${die}` }]), { k, t }] } });
  }

  // Eliminata prima di essere svelata: non è mai stata sul tabellone, ma si fa vedere un attimo dov'era.
  for (const e of evs)
    if (e.type === 'eliminated' && e.code && e.uid !== undefined && !before.has(e.uid) && !now.has(e.uid))
      ghosts.push({
        u: { ...NO_UNIT, uid: e.uid, code: e.code, name: '', side: e.side!, zone: e.zone!, pres: e.amount ?? 0 },
        fx: { main: 'elim', src: false, badges: [{ k: 'elim', t: '✖ Eliminata' }] },
      });

  // La carta che fa l'effetto: un anello del colore del suo momento; grigio se non ha fatto niente.
  let srcEvent = false;
  const fx = frame.fx;
  if (fx) {
    if (now.has(fx.uid)) {
      const f = get(fx.uid);
      f.src = true;
      if (!fx.did) f.badges.unshift({ k: 'nothing', t: '✕ Niente' });
    } else {
      const g = ghosts.find((x) => x.u.uid === fx.uid);
      if (g) g.fx.src = true;
      else srcEvent = !!frame.state.showEvent;
    }
  }

  // La mano di chi guarda: carte nuove, Costo e Influenza cambiati.
  const hand = new Map<number, CardFx>();
  const oldHand = new Map(prevView.hand.map((h) => [h.hid, h]));
  for (const h of view.hand) {
    const o = oldHand.get(h.hid);
    const badges: FxBadge[] = [];
    let main: FxKind | null = null;
    if (!o) {
      main = 'draw';
      badges.push({ k: 'draw', t: '+ In mano' });
    } else {
      if (o.cost !== h.cost) {
        main = 'cost';
        badges.push({ k: 'cost', t: `Costo ${sign(h.cost - o.cost)}` });
      }
      if (o.presMod !== h.presMod) {
        const d = h.presMod - o.presMod;
        main ??= d > 0 ? 'hup' : 'hdown';
        badges.push({ k: d > 0 ? 'hup' : 'hdown', t: sign(d) });
      }
      // I segni sulla carta in mano: veleno, condanna, marchio, blocco, senza effetto…
      const marks: string[] = [];
      if (h.poison > o.poison) marks.push('☠ Veleno');
      if (h.doomTurn !== null && h.doomTurn !== o.doomTurn) marks.push('⌛ Condannata');
      if (h.tempTurn !== null && h.tempTurn !== o.tempTurn) marks.push('⏳ Temporanea');
      if (h.brandedBy.length > o.brandedBy.length) marks.push('✶ Marchiata');
      if (h.lockedTurn !== null && h.lockedTurn !== o.lockedTurn) marks.push('⛔ Bloccata');
      if (h.muted && !o.muted) marks.push('⊘ Senza effetto');
      if (h.code !== o.code || h.textOf !== o.textOf) marks.push('✧ Trasformata');
      if (h.doubled && !o.doubled) marks.push('×2 Doppia');
      if (h.extra.length > o.extra.length) marks.push('✧ Nuovo effetto');
      // Un Costo che cambia solo più avanti (es. «nel prossimo turno»): non si vede ancora sul dado.
      const tmpOld = prevState?.sides[view.view].hand.find((x) => x.hid === h.hid)?.tmpCost ?? [];
      const tmpNew = frame.state.sides[view.view].hand.find((x) => x.hid === h.hid)?.tmpCost ?? [];
      if (prevState && tmpNew.length > tmpOld.length) {
        const d = tmpNew[tmpNew.length - 1].d;
        if (d) badges.push({ k: 'cost', t: `◆ ${sign(d)} ⏭` });
        main ??= 'hmark';
      }
      if (marks.length) {
        main ??= 'hmark';
        badges.push(...marks.map((t) => ({ k: 'hmark' as FxKind, t })));
      }
    }
    if (main) hand.set(h.hid, { main, src: false, badges });
  }

  // Le carte uscite dalla mano: scartate, esiliate, tornate nel mazzo o passate all'avversario.
  const handGhosts: HandGhost[] = [];
  const nowHids = new Set(view.hand.map((h) => h.hid));
  const v = view.view;
  const foe = (1 - v) as Side;
  prevView.hand.forEach((o, at) => {
    if (nowHids.has(o.hid)) return;
    const disc = evs.some((e) => e.type === 'discarded' && e.side === v && e.fromWhere === 'hand' && e.code === o.code);
    const ps = prevState?.sides;
    const ns = frame.state.sides;
    const grew = (l: (sd: State['sides'][0]) => string[], side: Side) =>
      !!ps && (countOf(l(ns[side])).get(o.code) ?? 0) > (countOf(l(ps[side])).get(o.code) ?? 0);
    const k: FxKind = disc ? 'discard' : 'hgone';
    const t = disc
      ? '🗑 Scartata'
      : grew((sd) => sd.exiled, v)
        ? '✷ Esce dal gioco'
        : grew((sd) => sd.deck, v)
          ? '↩ Nel mazzo'
          : grew((sd) => sd.hand.map((h) => h.code), foe)
            ? '⇅ All’avversario'
            : 'Esce dalla mano';
    handGhosts.push({ h: o, at, fx: { main: k, src: false, badges: [{ k, t }] } });
  });

  // Quello che non si vede sul tabellone: mazzi, mano avversaria, carte viste, effetti che scattano dopo.
  const ps = prevState;
  const ns = frame.state;
  const deck = !!ps && deckTouched(ps, ns, v);
  const foeDeck = !!ps && deckTouched(ps, ns, foe);
  const oldFoeHand = new Map((ps?.sides[foe].hand ?? []).map((h) => [h.hid, h]));
  const foeHandTouched = !!ps && ns.sides[foe].hand.some((h) => oldFoeHand.has(h.hid) && !same(oldFoeHand.get(h.hid), h));
  const seen = ps ? ns.sides[v].seen.length - ps.sides[v].seen.length : 0;
  const spied = ps ? ns.sides[foe].seen.length - ps.sides[foe].seen.length : 0;
  const nextT = ns.turn + 1;
  const diceNext = ps
    ? (ns.sides[v].chargeNext[nextT] ?? 0) - (ps.sides[v].chargeNext[nextT] ?? 0) + (ns.sides[v].chargePerm - ps.sides[v].chargePerm)
    : 0;
  const later = !!ps && laterSig(ps) !== laterSig(ns);
  const zones = new Set<number>();
  view.zones.forEach((z, i) => {
    const p = prevView.zones[i];
    if (z.threat?.name !== p.threat?.name || z.threat?.abilities.join() !== p.threat?.abilities.join() || z.revealed !== p.revealed || z.peeked !== p.peeked || z.destroyed !== p.destroyed || z.silenced !== p.silenced || z.low !== p.low || z.worth !== p.worth)
      zones.add(i);
  });

  // I segni sulla carta che fa l'effetto (non su una carta coperta dell'avversario: direbbero che cosa fa).
  const srcBadges: FxBadge[] = [];
  if (fx?.did) {
    // Un Evento che lancia un dado: il risultato si vede su di lui.
    const die = srcEvent ? rolledBy(evs, fx.uid) : undefined;
    if (die !== undefined) srcBadges.push({ k: 'die', t: `🎲 ${die}` });
    if (fx.moment === 'objective') srcBadges.push({ k: 'goal', t: '★ Obiettivo' });
    if (seen > 0) srcBadges.push({ k: 'seen', t: `👁 Visti +${seen}` });
    if (spied > 0) srcBadges.push({ k: 'seen', t: '👁 Spiata' });
    if (deck) srcBadges.push({ k: 'deck', t: '🃏 Tuo mazzo' });
    if (foeDeck) srcBadges.push({ k: 'deck', t: '🃏 Mazzo avv.' });
    if (foeHandTouched) srcBadges.push({ k: 'foehand', t: '✋ Mano avv.' });
    if (later) srcBadges.push({ k: 'later', t: '⏳ Scatta dopo' });
    const f = units.get(fx.uid);
    const hidden = !!f && !!now.get(fx.uid)?.hidden;
    if (f && !hidden) f.badges.push(...srcBadges);
    else if (!f) {
      const g = ghosts.find((x) => x.u.uid === fx.uid);
      if (g && !g.u.hidden) g.fx.badges.push(...srcBadges);
    }
  }

  const totals = new Map<string, number>();
  view.zones.forEach((z, i) => {
    for (const side of [0, 1] as Side[]) {
      const d = z.totals[side] - prevView.zones[i].totals[side];
      if (d) totals.set(`${i}:${side}`, d);
    }
  });

  // Chi è colpito dall'effetto di un'altra carta. Se il motore dice quali carte ha toccato, solo quelle: le altre
  // cambiano di riflesso (per esempio perché è uscita la carta che le aiutava).
  if (fx?.did) {
    const touched = new Set(evs.flatMap((e) => [e.uid, e.other]).filter((x): x is number => x !== undefined && x !== fx.uid));
    const known = [...touched].some((uid) => before.has(uid) || now.has(uid));
    const mark = (uid: number, f: CardFx) => {
      if (uid !== fx.uid && f.main && HIT_UNIT.has(f.main) && (!known || touched.has(uid))) f.hit = true;
    };
    for (const [uid, f] of units) mark(uid, f);
    for (const x of ghosts) mark(x.u.uid, x.fx);
    for (const f of [...hand.values(), ...handGhosts.map((x) => x.fx)]) if (f.main && HIT_HAND.has(f.main) && (f.main !== 'cost' || !known)) f.hit = true;
  }

  const turned = new Set<number>();
  const leads = new Map<number, Side>();
  view.zones.forEach((z, i) => {
    const p = prevView.zones[i];
    if (z.threat && !z.destroyed && z.threat.name !== p.threat?.name) turned.add(i);
    if (z.leader !== null && z.leader !== '?' && z.leader !== p.leader) leads.set(i, z.leader);
  });

  // Le carte senza niente da mostrare non servono.
  for (const [uid, f] of units) if (!f.main && !f.src && f.badges.length === 0) units.delete(uid);

  return {
    units,
    ghosts,
    hand,
    handGhosts,
    foeHand: view.foeHandCount - prevView.foeHandCount,
    dice: view.charge - prevView.charge,
    totals,
    srcEvent,
    srcBadges: srcEvent ? srcBadges : [],
    deck,
    foeDeck,
    foeHandTouched,
    seen,
    diceNext,
    turns: view.lastTurn - prevView.lastTurn,
    zones,
    turned,
    leads,
  };
}

/** In questo passo non si vede cambiare niente. */
const isStill = (fx: RevealFx) =>
  !fx.units.size && !fx.ghosts.length && !fx.hand.size && !fx.handGhosts.length && !fx.totals.size && !fx.zones.size && !fx.leads.size &&
  !fx.foeHand && !fx.dice && !fx.deck && !fx.foeDeck && !fx.foeHandTouched && !fx.seen && !fx.diceNext && !fx.turns;

/** I passi da mostrare: un «Fine del turno» in cui non cambia niente sarebbe solo un'attesa, e si salta. */
export function shownFrames(frames: Frame[], viewOf: (s: State) => SideView): Frame[] {
  return frames.filter((f, i) => {
    if (i === 0 || f.fx || f.text !== 'Fine del turno') return true;
    const p = frames[i - 1].state;
    return !isStill(revealFx(viewOf(p), viewOf(f.state), f, p));
  });
}

/** Quanto resta sullo schermo un passo (a velocità normale): di più se un effetto ha fatto qualcosa da guardare. */
export function frameMs(frame: Frame, fx: RevealFx | null): number {
  const busy = !!fx && (fx.ghosts.length > 0 || fx.handGhosts.length > 0 || [...fx.units.values()].some((f) => f.main && f.main !== 'played'));
  let ms = frame.fx ? (frame.fx.did ? 1250 : 950) : busy ? 1050 : 750;
  if (frame.state.showEvent && !frame.fx) ms *= 1.5;
  return ms;
}

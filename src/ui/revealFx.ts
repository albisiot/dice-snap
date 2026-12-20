// Che cosa è cambiato fra due fotogrammi dello svelamento, per mostrarlo con un'animazione diversa per ogni tipo di effetto.
import type { Frame, FrameEv, Side, State } from '../engine/types';
import type { SideView, UnitView } from '../engine/view';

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
  | 'swap'
  | 'morph'
  | 'nothing'
  | 'draw'
  | 'cost'
  | 'hup'
  | 'hdown';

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
}

export interface Ghost {
  /** La carta com'era nel fotogramma prima (rione e lato compresi). */
  u: UnitView;
  fx: CardFx;
}

export interface RevealFx {
  units: Map<number, CardFx>;
  ghosts: Ghost[];
  hand: Map<number, CardFx>;
  /** Carte in più (o in meno) nella mano avversaria e Dadi in più (o in meno) per chi guarda. */
  foeHand: number;
  dice: number;
  /** Totali cambiati: «rione:lato» → differenza. */
  totals: Map<string, number>;
  /** La carta che fa l'effetto è l'Evento mostrato nel rione. */
  srcEvent: boolean;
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
    help: 'la carta diventa viola, si sfoca e vola via verso l’alto',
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
    help: 'la carta perde i colori e riceve il timbro ⊘',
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
    help: 'la carta cambia colore e ondeggia',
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
    help: 'il dado del Costo rimbalza con il nuovo valore',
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

/** Le animazioni del passo `frame` rispetto a quello prima (`prev`), viste da chi guarda. */
export function revealFx(prevView: SideView, view: SideView, frame: Frame): RevealFx {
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
      if (p.code !== u.code || es.some((e) => e.type === 'transformed' || e.type === 'text_changed' || e.type === 'fused')) {
        kinds.push('morph');
        f.badges.push({
          k: 'morph',
          t: es.some((e) => e.type === 'fused') ? '✧ Unita' : '✧ Trasformata',
        });
      }
      if (!p.silenced && u.silenced) {
        kinds.push('mute');
        f.badges.push({ k: 'mute', t: '⊘ Senza effetto' });
      }
      if (p.pres !== null && u.pres !== null && p.pres !== u.pres && !u.hidden) {
        const d = u.pres - p.pres;
        kinds.push(d > 0 ? 'up' : 'down');
        f.badges.push({ k: d > 0 ? 'up' : 'down', t: sign(d) });
      }
    }
    // Una sola animazione per carta: la più importante.
    const order: FxKind[] = ['move', 'swap', 'morph', 'new', 'played', 'mute', 'down', 'up'];
    f.main = order.find((k) => kinds.includes(k)) ?? null;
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
    ghosts.push({ u: p, fx: { main: k, src: false, badges: [{ k, t }] } });
  }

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
    }
    if (main) hand.set(h.hid, { main, src: false, badges });
  }

  const totals = new Map<string, number>();
  view.zones.forEach((z, i) => {
    for (const side of [0, 1] as Side[]) {
      const d = z.totals[side] - prevView.zones[i].totals[side];
      if (d) totals.set(`${i}:${side}`, d);
    }
  });

  // Units without animation do not need an entry.
  for (const [uid, f] of units) if (!f.main && !f.src && f.badges.length === 0) units.delete(uid);

  return {
    units,
    ghosts,
    hand,
    foeHand: view.foeHandCount - prevView.foeHandCount,
    dice: view.charge - prevView.charge,
    totals,
    srcEvent,
  };
}

/** Quanto resta sullo schermo un passo (a velocità normale): di più se un effetto ha fatto qualcosa da guardare. */
export function frameMs(frame: Frame, fx: RevealFx | null): number {
  const busy = !!fx && (fx.ghosts.length > 0 || [...fx.units.values()].some((f) => f.main && f.main !== 'played'));
  let ms = frame.fx ? (frame.fx.did ? 1250 : 950) : busy ? 1050 : 750;
  if (frame.state.showEvent && !frame.fx) ms *= 1.5;
  return ms;
}

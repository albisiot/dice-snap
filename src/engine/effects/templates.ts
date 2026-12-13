// Catalogo dei modelli di effetto (sezione 7). Ogni modello ha parametri con limiti,
// genera da solo il testo della carta e costruisce l'effetto per il motore.
// I «modelli d'azione» (act) possono scattare anche in altri momenti grazie a `on` (sezione 7.2).
import { CONFIG } from '../config';
import {
  addChargeNext,
  addChargeNow,
  addMark,
  addToHand,
  addToken,
  atRandom,
  canMoveInto,
  card,
  changePresence,
  changeSide,
  computeBoard,
  destroyZone,
  discardFromHand,
  drawCard,
  eliminate,
  exile,
  familyOf,
  findUnit,
  freeSlots,
  fxCode,
  leadCount,
  log,
  moveUnit,
  other,
  presenceOf,
  putIntoPlay,
  rand,
  returnToHand,
  seen,
  silence,
  transform,
  zoneName,
} from '../core';
import { W } from '../theme';
import type { Ev, G, HandCard, Side, Unit, ZoneEffect } from '../types';
import {
  CONDITIONS,
  COUNTS,
  TARGET_LABELS,
  TARGETS_ANY_ONE,
  TARGETS_DOUBLE,
  TARGETS_FOE,
  TARGETS_FOE_ONE,
  TARGETS_OWN,
  TARGETS_SILENCE,
  ZONE_SCOPES,
  cond,
  condLabel,
  condPrefix,
  count,
  countLabel,
  forTargets,
  inScope,
  num,
  pseudoUnit,
  str,
  type Opt,
  type P,
} from './helpers';

export type MomentKey =
  | 'arrive'
  | 'ongoing'
  | 'endTurn'
  | 'startTurn'
  | 'react'
  | 'activate'
  | 'objective'
  | 'gameStart'
  | 'discard'
  | 'hand'
  | 'draw'
  | 'gameEnd'
  | 'none';

export const MOMENTS: Record<MomentKey, { label: string; color: string; help: string }> = {
  arrive: { label: "All'arrivo", color: '#f5c542', help: 'Una volta, quando la carta si svela.' },
  ongoing: { label: 'Sempre', color: '#36cfe0', help: 'Finché è in gioco; ricalcolato di continuo.' },
  endTurn: { label: 'A fine turno', color: '#ff9640', help: 'Alla fine di ogni turno, mentre è in gioco.' },
  startTurn: { label: 'A inizio turno', color: '#5bd46b', help: "All'inizio di ogni turno dopo il suo arrivo." },
  react: { label: 'Quando…', color: '#e455c9', help: 'Quando succede un fatto preciso.' },
  activate: { label: 'Attiva', color: '#9d6bff', help: "La usi tu, dal turno dopo l'arrivo; si risolve prima delle tue giocate." },
  objective: { label: 'Obiettivo', color: '#f4f4f4', help: 'A fine turno, in mano o in gioco: se la meta è raggiunta, ricompensa (una volta).' },
  gameStart: { label: 'Inizio partita', color: '#9aa1a9', help: 'Prima della mano iniziale.' },
  discard: { label: 'Allo scarto', color: '#b3aaa0', help: 'Quando questa carta viene scartata.' },
  hand: { label: 'In mano', color: '#ffb98a', help: 'Regole sul suo Costo o su dove e quando si gioca.' },
  draw: { label: 'Alla pesca', color: '#6cb8ff', help: 'Quando questa carta viene pescata.' },
  gameEnd: { label: 'Fine partita', color: '#ff5555', help: "Una volta, alla fine dell'ultimo turno, mentre è in gioco." },
  none: { label: 'Nessun effetto', color: '#555b66', help: '' },
};

export interface ParamDef {
  key: string;
  label: string;
  type: 'int' | 'enum';
  min?: number;
  max?: number;
  def: number | string;
  options?: Opt[];
}

export type ActFn = (g: G, self: Unit, ev?: Ev) => void;

export interface TemplateDef {
  id: string;
  moment: MomentKey;
  label: string;
  params: ParamDef[];
  text(p: P): string;
  /** Modello d'azione: può scattare in altri momenti con `on`. */
  act?(p: P): ActFn;
  build?(p: P): ZoneEffect;
}

const int = (key: string, label: string, min: number, max: number, def: number): ParamDef => ({ key, label, type: 'int', min, max, def });
const en = (key: string, label: string, options: Opt[], def?: string): ParamDef => ({
  key,
  label,
  type: 'enum',
  options,
  def: def ?? options[0].v,
});
const o = (pairs: [string, string][]): Opt[] => pairs.map(([v, label]) => ({ v, label }));
const COND = (def = 'always') => en('cond', 'Condizione', CONDITIONS, def);
const TL = (k: string | number) => TARGET_LABELS[String(k)] ?? String(k);
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const carte = (n: number) => (n === 1 ? 'una carta' : `${n} carte`);
const dadi = (n: number) => `${n} ${n === 1 ? W.die : W.dice}`;
const cap1 = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function chooseZone(g: G, self: Unit, zones: number[], title: string, apply: (g: G, self: Unit, z: number) => void) {
  if (zones.length === 0) return;
  const idx =
    zones.length === 1
      ? 0
      : g.decide[self.side](
          g,
          self.side,
          { title: `${self.name}: ${title}`, options: zones.map((z) => ({ label: `${W.Zone} ${z + 1}` })), optional: false },
          (g2, i) => apply(g2, findUnit(g2, self.uid) ?? { ...self }, zones[i]),
        );
  if (idx >= 0) apply(g, self, zones[idx]);
}

function pickHand(g: G, side: Side, which: string, filter?: (h: HandCard) => boolean): HandCard[] {
  const hand = filter ? g.s.sides[side].hand.filter(filter) : g.s.sides[side].hand;
  if (hand.length === 0) return [];
  const costOf = (h: HandCard) => card(g, h.code).cost + h.costMod;
  switch (which) {
    case 'all':
      return hand.slice();
    case 'random':
      return [atRandom(g, hand)!];
    case 'costly':
      return [hand.reduce((a, b) => (costOf(b) > costOf(a) ? b : a))];
    case 'cheap':
      return [hand.reduce((a, b) => (costOf(b) < costOf(a) ? b : a))];
    case 'strong': {
      const presOf = (h: HandCard) => card(g, h.code).presence + h.presMod;
      return [hand.reduce((a, b) => (presOf(b) > presOf(a) ? b : a))];
    }
  }
  return [];
}

// Segni sulle carte della mano avversaria (sezione 6.4): veleno e condanna.
const MARK_WHICH: [string, string][] = [
  ['random', 'una carta a caso'],
  ['costly', 'la più costosa'],
  ['cheap', 'la più economica'],
  ['strong', `quella con più ${W.pres}`],
];
const FOE_HAND_TEXT: Record<string, string> = {
  random: 'una carta a caso della mano avversaria',
  costly: 'la carta più costosa della mano avversaria',
  cheap: 'la carta più economica della mano avversaria',
  strong: `la carta con più ${W.pres} della mano avversaria`,
  all: 'tutte le carte della mano avversaria',
};

// «Doppio» ha senso solo sulle carte con un «Sempre» che dà o toglie Influenza.
const OWN_ONGOING_WHICH: [string, string][] = [
  ['random', 'una a caso'],
  ['costly', 'la più costosa'],
  ['strong', `quella con più ${W.pres}`],
  ['all', 'tutte'],
];
const OWN_ONGOING_TEXT: Record<string, string> = {
  random: 'una tua carta in mano con «Sempre», a caso',
  costly: 'la tua carta in mano con «Sempre» più costosa',
  strong: `la tua carta in mano con «Sempre» e più ${W.pres}`,
  all: 'tutte le tue carte in mano con «Sempre»',
};

const FORCE_TEXT: Record<string, string> = {
  random: "Nel prossimo turno le carte dell'avversario le gioca il caso: carte e rioni a sorte.",
  must: "Nel prossimo turno l'avversario deve giocare almeno una carta: se non lo fa, ne gioca una il caso.",
  elsewhere: `Nel prossimo turno la prima carta dell'avversario va in un altro ${W.zone}, a sorte.`,
};

const HAND_WHICH = o([
  ['all', 'tutte le carte'],
  ['random', 'una carta a caso'],
  ['costly', 'la carta più costosa'],
  ['cheap', 'la carta più economica'],
]);
const handWhichText = (w: string, side: 'own' | 'foe') => {
  const owner = side === 'own' ? 'nella tua mano' : "nella mano dell'avversario";
  return w === 'all'
    ? `le carte ${owner}`
    : w === 'random'
      ? `una carta a caso ${owner}`
      : w === 'costly'
        ? `la carta più costosa ${owner}`
        : `la carta più economica ${owner}`;
};

const limitFilter = (max: number) => (u: Unit, b: { pres: Map<number, number> }) => max <= 0 || (b.pres.get(u.uid) ?? 0) <= max;
const costFilter = (g: G, max: number) => (u: Unit) => max <= 0 || !u.code || card(g, u.code).cost <= max;

// =====================================================================
// Modelli d'azione (All'arrivo, oppure con `on` in altri momenti)
// =====================================================================

const ACTION_TEMPLATES: TemplateDef[] = [
  {
    id: 'give',
    moment: 'arrive',
    label: `Dà ${W.pres}`,
    params: [en('target', 'A chi', TARGETS_OWN, 'self'), int('amount', 'Quanto', 1, 6, 2), COND()],
    text: (p) => `${condPrefix(str(p, 'cond'))}+${num(p, 'amount')} ${W.pres} a ${TL(p.target)}.`,
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const n = num(p, 'amount');
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => changePresence(g, t, n, s.side), `+${n} ${W.pres} a quale carta?`);
    },
  },
  {
    id: 'take',
    moment: 'arrive',
    label: `Toglie ${W.pres}`,
    params: [en('target', 'A chi', TARGETS_FOE, 'foe_strongest_here'), int('amount', 'Quanto', 1, 6, 2), COND()],
    text: (p) => `${condPrefix(str(p, 'cond'))}−${num(p, 'amount')} ${W.pres} a ${TL(p.target)}.`,
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const n = num(p, 'amount');
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => changePresence(g, t, -n, s.side), `−${n} ${W.pres} a quale carta?`);
    },
  },
  {
    id: 'eliminate',
    moment: 'arrive',
    label: 'Elimina una carta',
    params: [
      en('target', 'Quale', [...TARGETS_ANY_ONE, { v: 'foe_all_here', label: TL('foe_all_here') }], 'foe_weakest_here'),
      int('maxPres', `${W.pres} massima (0 = qualsiasi)`, 0, 20, 0),
      COND(),
    ],
    text: (p) =>
      `${condPrefix(str(p, 'cond'))}${condPrefix(str(p, 'cond')) ? 'elimina' : 'Elimina'} ${TL(p.target)}${num(p, 'maxPres') > 0 ? ` con ${num(p, 'maxPres')} ${W.pres} o meno` : ''}.`,
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => eliminate(g, t, s.side), 'quale carta eliminare?', limitFilter(num(p, 'maxPres')));
    },
  },
  {
    id: 'exile',
    moment: 'arrive',
    label: 'Esilia una carta',
    params: [en('target', 'Quale', TARGETS_ANY_ONE, 'foe_weakest_here'), int('maxPres', `${W.pres} massima (0 = qualsiasi)`, 0, 20, 0), COND()],
    text: (p) =>
      `${condPrefix(str(p, 'cond'))}${condPrefix(str(p, 'cond')) ? 'esilia' : 'Esilia'} ${TL(p.target)}${num(p, 'maxPres') > 0 ? ` con ${num(p, 'maxPres')} ${W.pres} o meno` : ''} (lascia la partita per sempre).`,
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => exile(g, t, s.side), 'quale carta esiliare?', limitFilter(num(p, 'maxPres')));
    },
  },
  {
    id: 'move_foe',
    moment: 'arrive',
    label: 'Sposta una carta avversaria',
    params: [
      en('target', 'Quale', [...TARGETS_FOE_ONE, { v: 'foe_all_here', label: TL('foe_all_here') }], 'foe_strongest_here'),
      en('dest', 'Dove', o([['random', 'in un altro rione a caso'], ['choose', 'in un altro rione a tua scelta']])),
      COND(),
    ],
    text: (p) =>
      `${condPrefix(str(p, 'cond'))}${condPrefix(str(p, 'cond')) ? 'sposta' : 'Sposta'} ${TL(p.target)} ${str(p, 'dest') === 'choose' ? 'in un altro rione a tua scelta' : 'in un altro rione a caso'}.`,
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          const zones = [0, 1, 2].filter((z) => canMoveInto(g, t, z, s.side));
          if (str(p, 'dest') === 'choose') {
            chooseZone(g, s, zones, `dove spostare ${t.name}?`, (g2, s2, z) => {
              const t2 = findUnit(g2, t.uid);
              if (t2) moveUnit(g2, t2, z, s2.side);
            });
          } else {
            const z = atRandom(g, zones);
            if (z !== undefined) moveUnit(g, t, z, s.side);
          }
        },
        'quale carta spostare?',
      );
    },
  },
  {
    id: 'bounce',
    moment: 'arrive',
    label: 'Rimanda in mano una carta avversaria',
    params: [
      en('target', 'Quale', [...TARGETS_FOE_ONE, { v: 'foe_all_here', label: TL('foe_all_here') }], 'foe_strongest_here'),
      int('maxCost', 'Costo massimo (0 = qualsiasi)', 0, 9, 0),
      COND(),
    ],
    text: (p) =>
      `${condPrefix(str(p, 'cond'))}${condPrefix(str(p, 'cond')) ? 'rimanda' : 'Rimanda'} in mano ${TL(p.target)}${num(p, 'maxCost') > 0 ? ` con Costo ${num(p, 'maxCost')} o meno` : ''}.`,
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const f = costFilter(g, num(p, 'maxCost'));
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => returnToHand(g, t, s.side), 'quale carta rimandare in mano?', (u) => f(u));
    },
  },
  {
    id: 'steal',
    moment: 'arrive',
    label: 'Porta una carta dalla tua parte',
    params: [en('target', 'Quale', TARGETS_FOE_ONE, 'foe_weakest_here'), int('maxPres', `${W.pres} massima (0 = qualsiasi)`, 0, 20, 3), COND()],
    text: (p) =>
      `${condPrefix(str(p, 'cond'))}${condPrefix(str(p, 'cond')) ? 'porta' : 'Porta'} dalla tua parte ${TL(p.target)}${num(p, 'maxPres') > 0 ? ` con ${num(p, 'maxPres')} ${W.pres} o meno` : ''} (se hai posto).`,
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => changeSide(g, t, s.side), 'quale carta prendere?', limitFilter(num(p, 'maxPres')));
    },
  },
  {
    id: 'silence',
    moment: 'arrive',
    label: "Toglie l'effetto",
    params: [en('target', 'A chi', TARGETS_SILENCE, 'foe_strongest_here'), COND()],
    text: (p) => `${condPrefix(str(p, 'cond'))}${cap1(TL(p.target))} perde l'effetto${str(p, 'target').includes('all') ? ' (tutte)' : ''}.`,
    act: (p) => (g, self, ev) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      forTargets(g, self, str(p, 'target'), ev, (g, s, t) => silence(g, t, s.side), "a quale carta togliere l'effetto?", (u) => !!u.code && !u.silenced);
    },
  },
  {
    id: 'draw',
    moment: 'arrive',
    label: 'Pesca carte',
    params: [int('n', 'Quante', 1, 3, 1), COND()],
    text: (p) => `${condPrefix(str(p, 'cond'))}${condPrefix(str(p, 'cond')) ? 'peschi' : 'Peschi'} ${carte(num(p, 'n'))}.`,
    act: (p) => (g, self) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      for (let i = 0; i < num(p, 'n'); i++) drawCard(g, self.side);
    },
  },
  {
    id: 'discard_foe',
    moment: 'arrive',
    label: 'Fa scartare carte',
    params: [int('n', 'Quante', 1, 3, 1), en('which', 'Quale', o([['random', 'a caso'], ['costly', 'la più costosa'], ['cheap', 'la più economica']])), COND()],
    text: (p) =>
      `${condPrefix(str(p, 'cond'))}L'avversario scarta ${num(p, 'n') === 1 ? (str(p, 'which') === 'random' ? 'una carta a caso' : str(p, 'which') === 'costly' ? 'la sua carta più costosa' : 'la sua carta più economica') : `${num(p, 'n')} carte (${str(p, 'which') === 'random' ? 'a caso' : str(p, 'which') === 'costly' ? 'le più costose' : 'le più economiche'})`} dalla mano.`,
    act: (p) => (g, self) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const foe = other(self.side);
      for (let i = 0; i < num(p, 'n'); i++) {
        const [hc] = pickHand(g, foe, str(p, 'which'));
        if (hc) discardFromHand(g, foe, hc.hid, self.side);
      }
    },
  },
  {
    id: 'charge_next',
    moment: 'arrive',
    label: `${W.dice} del prossimo turno`,
    params: [int('n', 'Quanti', 1, 3, 1), COND()],
    text: (p) => `${condPrefix(str(p, 'cond'))}+${dadi(num(p, 'n'))} nel prossimo turno.`,
    act: (p) => (g, self) => {
      if (cond(g, self, str(p, 'cond'))) addChargeNext(g, self.side, num(p, 'n'));
    },
  },
  {
    id: 'charge_perm',
    moment: 'arrive',
    label: `${W.dice} in più per sempre`,
    params: [int('n', 'Quanti', 1, 2, 1), COND()],
    text: (p) => `${condPrefix(str(p, 'cond'))}+${dadi(num(p, 'n'))} in ogni turno successivo.`,
    act: (p) => (g, self) => {
      if (cond(g, self, str(p, 'cond'))) g.s.sides[self.side].chargePerm += num(p, 'n');
    },
  },
  {
    id: 'tokens',
    moment: 'arrive',
    label: `Mette ${W.tokens}`,
    params: [
      int('n', 'Quante', 1, 4, 1),
      int('pres', W.pres, 0, 6, 2),
      en(
        'where',
        'Dove',
        o([
          ['here', 'qui'],
          ['others', 'in ogni altro rione'],
          ['all', 'in ogni rione'],
          ['random', 'in rioni a caso'],
        ]),
      ),
      en('side', 'Da che parte', o([['own', 'dalla tua parte'], ['foe', "dalla parte dell'avversario"]])),
      en('name', 'Nome', o([['Gregario', 'Gregario'], ['Scheggia', 'Scheggia'], ['Esca', 'Esca'], ['Ombra', 'Ombra']])),
      COND(),
    ],
    text: (p) => {
      const n = num(p, 'n');
      const where = { here: 'qui', others: 'in ogni altro rione', all: 'in ogni rione', random: 'in rioni a caso' }[str(p, 'where')] ?? '';
      const what = n === 1 ? `una ${W.token}` : `${n} ${W.tokens}`;
      return `${condPrefix(str(p, 'cond'))}${condPrefix(str(p, 'cond')) ? 'mette' : 'Mette'} ${what} «${str(p, 'name')}» da ${num(p, 'pres')} ${where}${str(p, 'side') === 'foe' ? " dalla parte dell'avversario" : ''}.`;
    },
    act: (p) => (g, self) => {
      if (!cond(g, self, str(p, 'cond'))) return;
      const side = str(p, 'side') === 'foe' ? other(self.side) : self.side;
      const n = num(p, 'n');
      const name = str(p, 'name');
      const pres = num(p, 'pres');
      const where = str(p, 'where');
      if (where === 'random') {
        for (let i = 0; i < n; i++) {
          const zones = [0, 1, 2].filter((z) => freeSlots(g, side, z) > 0);
          const z = atRandom(g, zones);
          if (z !== undefined) addToken(g, side, z, name, pres);
        }
        return;
      }
      const zones = where === 'here' ? [self.zone] : where === 'others' ? [0, 1, 2].filter((z) => z !== self.zone) : [0, 1, 2];
      for (const z of zones) for (let i = 0; i < n; i++) addToken(g, side, z, name, pres);
    },
  },
  {
    id: 'create',
    moment: 'arrive',
    label: 'Crea carte a caso in mano',
    params: [
      int('n', 'Quante', 1, 3, 1),
      en('filter', 'Quali', o([['any', 'qualsiasi'], ['cheap', 'di Costo 2 o meno'], ['costly', 'di Costo 4 o più'], ['faction', 'della sua fazione']])),
      int('costMod', 'Modifica al Costo', -2, 0, 0),
    ],
    text: (p) => {
      const n = num(p, 'n');
      const f = { any: '', cheap: ' di Costo 2 o meno', costly: ' di Costo 4 o più', faction: ' della sua fazione' }[str(p, 'filter')] ?? '';
      const c = num(p, 'costMod') < 0 ? ` (${n === 1 ? 'costa' : 'costano'} ${-num(p, 'costMod')} in meno)` : '';
      return `Aggiunge alla tua mano ${n === 1 ? 'una carta' : `${n} carte`} a caso della riserva${f}${c}.`;
    },
    act: (p) => (g, self) => {
      const f = str(p, 'filter');
      const fac = self.code ? card(g, self.code).faction : null;
      const list = g.s.pool.filter((code) => {
        const c = card(g, code);
        if (f === 'cheap') return c.cost <= 2;
        if (f === 'costly') return c.cost >= 4;
        if (f === 'faction') return c.faction === fac;
        return true;
      });
      for (let i = 0; i < num(p, 'n'); i++) {
        const code = atRandom(g, list);
        if (code) addToHand(g, self.side, code, { costMod: num(p, 'costMod') });
      }
    },
  },
  {
    id: 'double',
    moment: 'arrive',
    label: `Raddoppia (o dimezza) l'${W.pres}`,
    params: [en('target', 'A chi', TARGETS_DOUBLE, 'self'), en('mode', 'Come', o([['double', 'raddoppia'], ['halve', 'dimezza']]))],
    text: (p) => `${str(p, 'mode') === 'halve' ? 'Dimezza' : 'Raddoppia'} l'${W.pres} di ${TL(p.target)}.`,
    act: (p) => (g, self, ev) => {
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          const now = presenceOf(g, t);
          changePresence(g, t, str(p, 'mode') === 'halve' ? -Math.ceil(now / 2) : now, s.side);
        },
        str(p, 'mode') === 'halve' ? `a chi dimezzare l'${W.pres}?` : `a chi raddoppiare l'${W.pres}?`,
      );
    },
  },
  {
    id: 'hand_cost',
    moment: 'arrive',
    label: 'Cambia il Costo di carte in mano',
    params: [en('which', 'Quali', HAND_WHICH, 'random'), int('delta', 'Di quanto', -3, 3, -1), en('side', 'Di chi', o([['own', 'tua'], ['foe', "dell'avversario"]]))],
    text: (p) => {
      const d = num(p, 'delta');
      const plural = str(p, 'which') === 'all';
      const verb = plural ? 'costano' : 'costa';
      return `${cap1(handWhichText(str(p, 'which'), str(p, 'side') === 'foe' ? 'foe' : 'own'))} ${verb} ${Math.abs(d)} ${d < 0 ? 'in meno' : 'in più'}.`;
    },
    act: (p) => (g, self) => {
      const side = str(p, 'side') === 'foe' ? other(self.side) : self.side;
      for (const hc of pickHand(g, side, str(p, 'which'))) hc.costMod += num(p, 'delta');
    },
  },
  {
    id: 'hand_boost',
    moment: 'arrive',
    label: `${W.pres} alle carte in mano`,
    params: [en('which', 'Quali', HAND_WHICH, 'random'), int('amount', 'Quanto', 1, 4, 2)],
    text: (p) => `+${num(p, 'amount')} ${W.pres} a ${handWhichText(str(p, 'which'), 'own')}.`,
    act: (p) => (g, self) => {
      for (const hc of pickHand(g, self.side, str(p, 'which'))) hc.presMod += num(p, 'amount');
    },
  },
  {
    id: 'reveal',
    moment: 'arrive',
    label: 'Fa vedere qualcosa',
    params: [
      en(
        'what',
        'Che cosa',
        o([
          ['foe_hand_one', 'una carta a caso della mano avversaria'],
          ['foe_hand_all', 'la mano avversaria'],
          ['foe_costs', 'i Costi della mano avversaria'],
          ['foe_top', 'la cima del mazzo avversario'],
          ['own_top', 'la cima del tuo mazzo'],
          ['threats', `gli ${W.threats} non ancora scoperti`],
        ]),
      ),
    ],
    text: (p) =>
      `Vedi ${
        {
          foe_hand_one: 'una carta a caso della mano avversaria',
          foe_hand_all: 'la mano avversaria',
          foe_costs: 'i Costi delle carte nella mano avversaria',
          foe_top: 'la prima carta del mazzo avversario',
          own_top: 'la prima carta del tuo mazzo',
          threats: `gli ${W.threats} non ancora scoperti`,
        }[str(p, 'what')]
      }.`,
    act: (p) => (g, self) => {
      const side = self.side;
      const foe = other(side);
      const fs = g.s.sides[foe];
      switch (str(p, 'what')) {
        case 'foe_hand_one': {
          const hc = atRandom(g, fs.hand);
          if (hc) seen(g, side, `Nella mano avversaria: ${card(g, hc.code).name}`, [hc.code]);
          break;
        }
        case 'foe_hand_all':
          seen(g, side, `Mano avversaria: ${fs.hand.map((h) => card(g, h.code).name).join(', ') || 'vuota'}`, fs.hand.map((h) => h.code));
          break;
        case 'foe_costs':
          seen(g, side, `Costi della mano avversaria: ${fs.hand.map((h) => card(g, h.code).cost + h.costMod).sort((a, b) => a - b).join(', ') || '—'}`);
          break;
        case 'foe_top':
          if (fs.deck[0]) seen(g, side, `Cima del mazzo avversario: ${card(g, fs.deck[0]).name}`, [fs.deck[0]]);
          break;
        case 'own_top': {
          const d = g.s.sides[side].deck[0];
          if (d) seen(g, side, `Cima del tuo mazzo: ${card(g, d).name}`, [d]);
          break;
        }
        case 'threats':
          for (let z = 0; z < CONFIG.zones; z++) {
            if (!g.s.revealed[z] && !g.s.peeked[side][z]) {
              g.s.peeked[side][z] = true;
              seen(g, side, `${W.threat} del ${zoneName(z)}: ${g.s.threats[z].name}`);
            }
          }
          break;
      }
    },
  },
  {
    id: 'reveal_first',
    moment: 'arrive',
    label: 'Ti svela per primo',
    params: [],
    text: () => 'Nel prossimo turno ti sveli per primo.',
    act: () => (g, self) => addMark(g, { kind: 'reveal_first', side: self.side, from: g.s.turn + 1, until: g.s.turn + 1 }),
  },
  {
    id: 'next_card',
    moment: 'arrive',
    label: 'Cambia la prossima carta (o il prossimo turno)',
    params: [
      en('who', 'Di chi', o([['own', 'tua'], ['foe', "dell'avversario"]])),
      en(
        'mode',
        'Che cosa',
        o([
          ['boost', `+N ${W.pres}`],
          ['zero', `${W.pres} scritta 0`],
          ['eliminate', "eliminata dopo l'arrivo"],
          ['bounce', "rimandata in mano dopo l'arrivo"],
          ['silence_arrive', "senza «All'arrivo»"],
          ['silence', 'senza effetto'],
        ]),
      ),
      int('amount', 'N (solo per +N)', 1, 6, 2),
      en('scope', 'Dove', o([['here', 'qui'], ['anywhere', 'ovunque']])),
      en('span', 'Quanto dura', o([['next', 'solo la prossima carta'], ['turn', 'tutte le carte del prossimo turno']])),
    ],
    text: (p) => {
      const who = str(p, 'who') === 'foe' ? "l'avversario gioca" : 'giochi';
      const where = str(p, 'scope') === 'here' ? ' qui' : '';
      const subj = str(p, 'span') === 'next' ? `La prossima carta che ${who}${where}` : `Nel prossimo turno, le carte che ${who}${where}`;
      const pl = str(p, 'span') !== 'next';
      const what = {
        boost: `${pl ? 'hanno' : 'ha'} +${num(p, 'amount')} ${W.pres}`,
        zero: `${pl ? 'hanno' : 'ha'} ${W.pres} scritta 0`,
        eliminate: `${pl ? 'vengono eliminate' : 'viene eliminata'} dopo l'arrivo`,
        bounce: `${pl ? 'tornano' : 'torna'} in mano dopo l'arrivo, lasciando un'Esca da 0`,
        silence_arrive: `non ${pl ? 'attivano' : 'attiva'} l'effetto «All'arrivo»`,
        silence: `${pl ? 'entrano' : 'entra'} senza effetto`,
      }[str(p, 'mode')];
      return `${subj} ${what}.`;
    },
    act: (p) => (g, self) => {
      const next = str(p, 'span') === 'next';
      addMark(g, {
        kind: 'next_card',
        side: str(p, 'who') === 'foe' ? other(self.side) : self.side,
        zone: str(p, 'scope') === 'here' ? self.zone : undefined,
        from: next ? g.s.turn : g.s.turn + 1,
        until: next ? 99 : g.s.turn + 1,
        uses: next ? 1 : undefined,
        mode: str(p, 'mode'),
        amount: num(p, 'amount'),
        source: self.uid,
      });
    },
  },
  {
    id: 'no_play',
    moment: 'arrive',
    label: 'Chiude un rione nel prossimo turno',
    params: [
      en('zone', 'Dove', o([['here', 'qui'], ['neighbors', 'nei rioni vicini'], ['others', 'negli altri rioni']])),
      en('who', 'A chi', o([['foe', "all'avversario"], ['all', 'a tutti']])),
      int('maxCost', 'Solo fino al Costo (0 = tutte)', 0, 9, 0),
    ],
    text: (p) => {
      const who = str(p, 'who') === 'foe' ? "l'avversario non può" : 'nessuno può';
      const where = { here: 'qui', neighbors: 'nei rioni vicini', others: 'negli altri rioni' }[str(p, 'zone')];
      const lim = num(p, 'maxCost') > 0 ? ` con Costo ${num(p, 'maxCost')} o meno` : '';
      return `Nel prossimo turno ${who} giocare carte${lim} ${where}.`;
    },
    act: (p) => (g, self) => {
      const zones = [0, 1, 2].filter((z) => inScope(self, z, str(p, 'zone')));
      for (const z of zones) {
        addMark(g, {
          kind: 'no_play',
          side: str(p, 'who') === 'foe' ? other(self.side) : null,
          zone: z,
          from: g.s.turn + 1,
          until: g.s.turn + 1,
          maxCost: num(p, 'maxCost') > 0 ? num(p, 'maxCost') : undefined,
        });
      }
    },
  },
  {
    id: 'force_play',
    moment: 'arrive',
    label: 'Obbliga le giocate avversarie del prossimo turno',
    params: [
      en(
        'mode',
        'Come',
        o([
          ['random', 'le gioca il caso'],
          ['must', 'deve giocare almeno una carta'],
          ['elsewhere', `la prima carta va in un altro ${W.zone}`],
        ]),
      ),
    ],
    text: (p) => FORCE_TEXT[str(p, 'mode')],
    act: (p) => (g, self) =>
      addMark(g, { kind: 'force', side: other(self.side), from: g.s.turn + 1, until: g.s.turn + 1, mode: str(p, 'mode'), source: self.uid }),
  },
  {
    id: 'poison',
    moment: 'arrive',
    label: 'Avvelena carte nella mano avversaria',
    params: [en('which', 'Quali', o([...MARK_WHICH, ['all', 'tutte']])), int('amount', `${W.pres} persa a ogni fine turno`, 1, 3, 1)],
    text: (p) => {
      const all = str(p, 'which') === 'all';
      return `Avvelena ${FOE_HAND_TEXT[str(p, 'which')]}: finché ${all ? 'restano' : 'resta'} in mano ${all ? 'perdono' : 'perde'} ${num(p, 'amount')} ${W.pres} a ogni fine turno.`;
    },
    act: (p) => (g, self) => {
      for (const hc of pickHand(g, other(self.side), str(p, 'which'))) hc.poison = (hc.poison ?? 0) + num(p, 'amount');
    },
  },
  {
    id: 'doom',
    moment: 'arrive',
    label: 'Condanna una carta nella mano avversaria',
    params: [en('which', 'Quale', o(MARK_WHICH))],
    text: (p) => `Condanna ${FOE_HAND_TEXT[str(p, 'which')]}: se non la gioca entro il prossimo turno, la scarta.`,
    act: (p) => (g, self) => {
      const t = g.s.turn + 1;
      for (const hc of pickHand(g, other(self.side), str(p, 'which'))) hc.doomTurn = hc.doomTurn === undefined ? t : Math.min(hc.doomTurn, t);
    },
  },
  {
    id: 'brand',
    moment: 'arrive',
    label: 'Marchia una carta nella mano avversaria',
    params: [en('which', 'Quale', o(MARK_WHICH))],
    text: (p) => `Marchia ${FOE_HAND_TEXT[str(p, 'which')]}: quando l'avversario la gioca, questa carta raddoppia la sua ${W.pres}.`,
    act: (p) => (g, self) => {
      for (const hc of pickHand(g, other(self.side), str(p, 'which'))) (hc.brandBy ??= []).push(self.uid);
    },
  },
  {
    id: 'double_mark',
    moment: 'arrive',
    label: 'Segna «doppio» una tua carta in mano',
    params: [en('which', 'Quale', o(OWN_ONGOING_WHICH))],
    text: (p) => {
      const all = str(p, 'which') === 'all';
      return `Segna «doppio» ${OWN_ONGOING_TEXT[str(p, 'which')]}: quando ${all ? 'le giochi, i loro' : 'la giochi, il suo'} «Sempre» ${all ? 'contano' : 'conta'} doppio.`;
    },
    act: (p) => (g, self) => {
      const withOngoing = (h: HandCard) => !!fxCode(g, h.code)?.ongoing;
      for (const hc of pickHand(g, self.side, str(p, 'which'), withOngoing)) hc.doubled = true;
    },
  },
  {
    id: 'gain_per',
    moment: 'arrive',
    label: `Prende ${W.pres} per ogni…`,
    params: [en('count', 'Per ogni', COUNTS), int('amount', 'Quanto', 1, 3, 1), int('cap', 'Massimo (0 = nessuno)', 0, 20, 0)],
    text: (p) => `+${num(p, 'amount')} ${W.pres} per ogni ${countLabel(str(p, 'count'))}${num(p, 'cap') > 0 ? ` (massimo +${num(p, 'cap')})` : ''}.`,
    act: (p) => (g, self) => {
      let v = count(g, self, str(p, 'count')) * num(p, 'amount');
      if (num(p, 'cap') > 0) v = Math.min(v, num(p, 'cap'));
      if (v > 0) changePresence(g, self, v, self.side);
    },
  },
  {
    id: 'destroy_zone',
    moment: 'arrive',
    label: 'Distrugge questo rione',
    params: [COND()],
    text: (p) =>
      `${condPrefix(str(p, 'cond'))}${condPrefix(str(p, 'cond')) ? 'distrugge' : 'Distrugge'} questo rione: tutte le carte qui vengono eliminate, anche quelle protette e anche questa. Il rione non sarà di nessuno.`,
    act: (p) => (g, self) => {
      if (cond(g, self, str(p, 'cond'))) destroyZone(g, self.zone);
    },
  },
  {
    id: 'extend',
    moment: 'arrive',
    label: 'Allunga (o accorcia) la partita',
    params: [en('delta', 'Come', o([['plus', 'un turno in più'], ['minus', 'un turno in meno']]))],
    text: (p) =>
      str(p, 'delta') === 'minus'
        ? 'La partita dura un turno in meno (mai meno del turno in corso).'
        : `La partita dura un turno in più (al massimo ${CONFIG.maxTurns}).`,
    act: (p) => (g) => {
      const d = str(p, 'delta') === 'minus' ? -1 : 1;
      g.s.lastTurn = Math.max(g.s.turn, Math.min(CONFIG.maxTurns, g.s.lastTurn + d));
      log(g, `La partita ora dura ${g.s.lastTurn} turni.`);
    },
  },
  {
    id: 'return_own',
    moment: 'arrive',
    label: 'Riporta in mano una tua carta',
    params: [
      en('from', 'Da dove', o([['eliminated', 'dalle eliminate'], ['discard', 'dagli scarti']])),
      int('n', 'Quante', 1, 2, 1),
      int('costMod', 'Modifica al Costo', -2, 0, 0),
    ],
    text: (p) =>
      `Riporta in mano ${num(p, 'n') === 1 ? "l'ultima" : `le ultime ${num(p, 'n')}`} ${num(p, 'n') === 1 ? 'carta' : 'carte'} ${str(p, 'from') === 'discard' ? 'dei tuoi scarti' : 'tue eliminate'}${num(p, 'costMod') < 0 ? ` (costa ${-num(p, 'costMod')} in meno)` : ''}.`,
    act: (p) => (g, self) => {
      const sd = g.s.sides[self.side];
      const pile = str(p, 'from') === 'discard' ? sd.discard : sd.eliminated;
      for (let i = 0; i < num(p, 'n'); i++) {
        const code = pile[pile.length - 1];
        if (!code) break;
        if (!addToHand(g, self.side, code, { costMod: num(p, 'costMod') })) break;
        pile.pop();
      }
    },
  },
  {
    id: 'move_self',
    moment: 'arrive',
    label: 'Si sposta',
    params: [
      en(
        'dest',
        'Dove',
        o([
          ['random', 'in un altro rione a caso'],
          ['losing', 'in un rione dove stai perdendo'],
          ['choose', 'in un altro rione a tua scelta'],
        ]),
      ),
    ],
    text: (p) => `Si sposta ${{ random: 'in un altro rione a caso', losing: 'in un rione dove stai perdendo', choose: 'in un altro rione a tua scelta' }[str(p, 'dest')]}.`,
    act: (p) => (g, self) => {
      // «Si sposta ancora» vale al massimo una volta per turno per ogni carta.
      if (self.data.selfMoveTurn === g.s.turn) return;
      let zones = [0, 1, 2].filter((z) => canMoveInto(g, self, z, self.side));
      if (str(p, 'dest') === 'losing') {
        const b = computeBoard(g);
        zones = zones.filter((z) => b.totals[z][self.side] < b.totals[z][other(self.side)]);
      }
      const go = (g2: G, s2: Unit, z: number) => {
        s2.data.selfMoveTurn = g2.s.turn;
        moveUnit(g2, s2, z, s2.side);
      };
      if (str(p, 'dest') === 'choose') chooseZone(g, self, zones, 'dove spostarsi?', go);
      else {
        const z = atRandom(g, zones);
        if (z !== undefined) go(g, self, z);
      }
    },
  },
  {
    id: 'copy_self',
    moment: 'arrive',
    label: 'Aggiunge una copia in mano',
    params: [int('costMod', 'Modifica al Costo', -2, 1, 0), int('presMod', `Modifica all'${W.pres}`, -3, 3, 0)],
    text: (p) => {
      const mods: string[] = [];
      if (num(p, 'costMod')) mods.push(`costa ${Math.abs(num(p, 'costMod'))} ${num(p, 'costMod') < 0 ? 'in meno' : 'in più'}`);
      if (num(p, 'presMod')) mods.push(`${signed(num(p, 'presMod'))} ${W.pres}`);
      return `Aggiunge alla tua mano una copia di questa carta${mods.length ? ` (${mods.join(', ')})` : ''}.`;
    },
    act: (p) => (g, self) => {
      if (self.code) addToHand(g, self.side, self.code, { costMod: num(p, 'costMod'), presMod: num(p, 'presMod') });
    },
  },
  {
    id: 'transform',
    moment: 'arrive',
    label: 'Trasforma una carta',
    params: [
      en('target', 'Quale', [{ v: 'self', label: TL('self') }, ...TARGETS_FOE_ONE], 'self'),
      en('into', 'In cosa', o([['random', 'una carta a caso della riserva'], ['costlier', 'una carta della riserva più costosa'], ['cheaper', 'una carta della riserva più economica']])),
    ],
    text: (p) =>
      `Trasforma ${TL(p.target)} in ${{ random: 'una carta a caso della riserva', costlier: 'una carta a caso della riserva con Costo più alto', cheaper: 'una carta a caso della riserva con Costo più basso' }[str(p, 'into')]} (tiene i bonus, niente «All'arrivo»).`,
    act: (p) => (g, self, ev) => {
      forTargets(
        g,
        self,
        str(p, 'target'),
        ev,
        (g, s, t) => {
          if (!t.code) return;
          const c0 = card(g, t.code).cost;
          const into = str(p, 'into');
          const list = g.s.pool.filter((code) => {
            const c = card(g, code).cost;
            return into === 'costlier' ? c > c0 : into === 'cheaper' ? c < c0 : code !== t.code;
          });
          const code = atRandom(g, list);
          if (code) transform(g, t, code, s.side);
        },
        'quale carta trasformare?',
      );
    },
  },
  {
    id: 'summon',
    moment: 'arrive',
    label: 'Mette in gioco una carta',
    params: [
      en(
        'from',
        'Da dove',
        o([
          ['deck_cheapest', 'la carta più economica del tuo mazzo'],
          ['deck_random', 'una carta a caso del tuo mazzo'],
          ['eliminated', "l'ultima tua carta eliminata"],
          ['discard', "l'ultima carta dei tuoi scarti"],
        ]),
      ),
      en('where', 'Dove', o([['here', 'qui'], ['random', 'in un rione a caso']])),
    ],
    text: (p) =>
      `Mette in gioco ${str(p, 'where') === 'here' ? 'qui' : 'in un rione a caso'} ${{ deck_cheapest: 'la carta più economica del tuo mazzo', deck_random: 'una carta a caso del tuo mazzo', eliminated: "l'ultima tua carta eliminata", discard: "l'ultima carta dei tuoi scarti" }[str(p, 'from')]}, senza il suo «All'arrivo».`,
    act: (p) => (g, self) => {
      const sd = g.s.sides[self.side];
      const zones = str(p, 'where') === 'here' ? [self.zone] : [0, 1, 2].filter((z) => freeSlots(g, self.side, z) > 0);
      const z = str(p, 'where') === 'here' ? self.zone : atRandom(g, zones);
      if (z === undefined || freeSlots(g, self.side, z) <= 0) return;
      let code: string | undefined;
      switch (str(p, 'from')) {
        case 'deck_cheapest':
          code = sd.deck.slice().sort((a, b) => card(g, a).cost - card(g, b).cost)[0];
          if (code) sd.deck.splice(sd.deck.indexOf(code), 1);
          break;
        case 'deck_random':
          code = atRandom(g, sd.deck);
          if (code) sd.deck.splice(sd.deck.indexOf(code), 1);
          break;
        case 'eliminated':
          code = sd.eliminated.pop();
          break;
        case 'discard':
          code = sd.discard.pop();
          break;
      }
      if (code) putIntoPlay(g, self.side, z, code, false);
    },
  },
];

// =====================================================================
// Sempre
// =====================================================================

const own = o([['own', 'tue'], ['foe', "dell'avversario"]]);

const ONGOING_TEMPLATES: TemplateDef[] = [
  {
    id: 'o_cond',
    moment: 'ongoing',
    label: `Più (o meno) ${W.pres} a una condizione`,
    params: [int('amount', 'Quanto', -4, 8, 3), COND('winning_here')],
    text: (p) => `${signed(num(p, 'amount'))} ${W.pres}${str(p, 'cond') === 'always' ? '' : ` ${condLabel(str(p, 'cond'))}`}.`,
    build: (p) => ({
      ongoing: (g, self, add) => {
        if (cond(g, self, str(p, 'cond'))) add(self, num(p, 'amount'));
      },
    }),
  },
  {
    id: 'o_per',
    moment: 'ongoing',
    label: `${W.pres} per ogni…`,
    params: [en('count', 'Per ogni', COUNTS), int('amount', 'Quanto', 1, 3, 1), int('cap', 'Massimo (0 = nessuno)', 0, 20, 0)],
    text: (p) => `+${num(p, 'amount')} ${W.pres} per ogni ${countLabel(str(p, 'count'))}${num(p, 'cap') > 0 ? ` (massimo +${num(p, 'cap')})` : ''}.`,
    build: (p) => ({
      ongoing: (g, self, add) => {
        let v = count(g, self, str(p, 'count')) * num(p, 'amount');
        if (num(p, 'cap') > 0) v = Math.min(v, num(p, 'cap'));
        if (v) add(self, v);
      },
    }),
  },
  {
    id: 'o_buff',
    moment: 'ongoing',
    label: 'Rinforza (o indebolisce) le tue carte',
    params: [
      en('scope', 'Dove', ZONE_SCOPES),
      int('amount', 'Quanto', -3, 4, 1),
      en(
        'filter',
        'Quali',
        o([
          ['all', 'tutte'],
          ['tokens', 'solo le pedine'],
          ['family', 'della sua stessa famiglia'],
          ['faction', 'della sua stessa fazione'],
          ['cheap', 'di Costo 2 o meno'],
        ]),
      ),
    ],
    text: (p) => {
      const what = {
        all: 'Le tue altre carte',
        tokens: 'Le tue pedine',
        family: 'Le tue altre carte della stessa famiglia',
        faction: 'Le tue altre carte della stessa fazione',
        cheap: 'Le tue altre carte di Costo 2 o meno',
      }[str(p, 'filter')];
      const where = { here: 'qui', neighbors: 'nei rioni vicini', all: 'ovunque' }[str(p, 'scope')];
      return `${what} ${where} hanno ${signed(num(p, 'amount'))} ${W.pres}.`;
    },
    build: (p) => ({
      ongoing: (g, self, add) => {
        const f = str(p, 'filter');
        const fam = self.code ? familyOf(card(g, self.code).stats) : null;
        const fac = self.code ? card(g, self.code).faction : null;
        for (const u of g.s.units) {
          if (u === self || u.side !== self.side || !inScope(self, u.zone, str(p, 'scope'))) continue;
          if (f === 'tokens' && u.code) continue;
          if (f === 'family' && (!u.code || familyOf(card(g, u.code).stats) !== fam)) continue;
          if (f === 'faction' && (!u.code || card(g, u.code).faction !== fac)) continue;
          if (f === 'cheap' && (!u.code || card(g, u.code).cost > 2)) continue;
          add(u, num(p, 'amount'));
        }
      },
    }),
  },
  {
    id: 'o_debuff',
    moment: 'ongoing',
    label: 'Indebolisce le carte avversarie',
    params: [en('scope', 'Dove', ZONE_SCOPES), int('amount', 'Quanto', 1, 3, 1)],
    text: (p) => `Le carte avversarie ${{ here: 'qui', neighbors: 'nei rioni vicini', all: 'ovunque' }[str(p, 'scope')]} hanno −${num(p, 'amount')} ${W.pres}.`,
    build: (p) => ({
      ongoing: (g, self, add) => {
        for (const u of g.s.units) if (u.side !== self.side && inScope(self, u.zone, str(p, 'scope'))) add(u, -num(p, 'amount'));
      },
    }),
  },
  {
    id: 'o_protect',
    moment: 'ongoing',
    label: 'Protegge',
    params: [
      en('who', 'Chi', o([['self', 'questa carta'], ['own_here', 'le tue carte qui'], ['own_all', 'tutte le tue carte']])),
      en(
        'from',
        'Da cosa',
        o([
          ['loss', `perdite di ${W.pres}`],
          ['eliminate', 'eliminazione ed esilio'],
          ['move', 'spostamenti e cambi di lato'],
          ['all', 'tutto questo'],
        ]),
      ),
    ],
    text: (p) => {
      const who = { self: 'Questa carta non può', own_here: 'Le tue carte qui non possono', own_all: 'Le tue carte non possono' }[str(p, 'who')];
      const what = {
        loss: `perdere ${W.pres}`,
        eliminate: 'essere eliminate né esiliate',
        move: 'essere spostate né cambiare lato',
        all: `perdere ${W.pres}, essere eliminate, esiliate o spostate`,
      }[str(p, 'from')];
      const fixed = str(p, 'who') === 'self' ? what!.replace('eliminate', 'eliminata').replace('esiliate', 'esiliata').replace('spostate', 'spostata') : what;
      return `${who} ${fixed} per effetti dell'avversario.`;
    },
    build: (p) => {
      const covered = (self: Unit, t: Unit) =>
        str(p, 'who') === 'self' ? t.uid === self.uid : str(p, 'who') === 'own_here' ? t.side === self.side && t.zone === self.zone : t.side === self.side;
      const from = str(p, 'from');
      const fx: ZoneEffect = {};
      if (from === 'loss' || from === 'all') {
        fx.guardLoss = (_g, self, t, d, by) => (covered(self, t) && by !== t.side ? 0 : d);
      }
      if (from !== 'loss') {
        fx.guard = (_g, self, action, t, by) => {
          if (!covered(self, t) || by === t.side) return false;
          if (from === 'all') return true;
          if (from === 'eliminate') return action === 'eliminate';
          return action === 'move' || action === 'control';
        };
      }
      return fx;
    },
  },
  {
    id: 'o_lock',
    moment: 'ongoing',
    label: "Chiude il rione all'avversario",
    params: [int('maxCost', 'Solo fino al Costo (0 = tutte)', 0, 9, 0), en('moves', 'Anche gli spostamenti', o([['no', 'no'], ['yes', 'sì']]))],
    text: (p) =>
      `L'avversario non può giocare carte${num(p, 'maxCost') > 0 ? ` con Costo ${num(p, 'maxCost')} o meno` : ''} qui${str(p, 'moves') === 'yes' ? ' né spostarne qui' : ''}.`,
    build: (p) => ({
      playRule: (g, self, side, zone, code) => {
        if (side === self.side || zone !== self.zone) return null;
        const c = code && g.db.cards[code] ? g.db.cards[code].cost : 0;
        if (num(p, 'maxCost') > 0 && c > num(p, 'maxCost')) return null;
        return { blocked: true, blocksMoves: str(p, 'moves') === 'yes' } as { blocked: boolean };
      },
    }),
  },
  {
    id: 'o_cost',
    moment: 'ongoing',
    label: 'Sconto (o rincaro) sulle carte da giocare',
    params: [en('side', 'Per chi', own), int('delta', 'Di quanto', -2, 2, -1), en('scope', 'Dove', o([['here', 'qui'], ['all', 'ovunque']]))],
    text: (p) => {
      const d = num(p, 'delta');
      const who = str(p, 'side') === 'foe' ? "Le carte che l'avversario gioca" : 'Le carte che giochi';
      return `${who}${str(p, 'scope') === 'here' ? ' qui' : ''} costano ${Math.abs(d)} ${d < 0 ? 'in meno' : 'in più'}.`;
    },
    build: (p) => ({
      playRule: (_g, self, side, zone) => {
        const target = str(p, 'side') === 'foe' ? other(self.side) : self.side;
        if (side !== target || (str(p, 'scope') === 'here' && zone !== self.zone)) return null;
        return { costDelta: num(p, 'delta') };
      },
    }),
  },
  {
    id: 'o_zone_total',
    moment: 'ongoing',
    label: 'Cambia il totale di un rione',
    params: [
      en('where', 'Dove', o([['here', 'qui'], ['neighbors', 'nei rioni vicini'], ['others', 'negli altri rioni'], ['all', 'in ogni rione']])),
      en('side', 'Di chi', own),
      int('amount', 'Quanto', -6, 8, 3),
    ],
    text: (p) =>
      `${str(p, 'side') === 'foe' ? "Il totale dell'avversario" : 'Il tuo totale'} ${{ here: 'qui', neighbors: 'nei rioni vicini', others: 'negli altri rioni', all: 'in ogni rione' }[str(p, 'where')]} ha ${signed(num(p, 'amount'))}.`,
    build: (p) => ({
      zoneBonus: (_g, self, add) => {
        const side = str(p, 'side') === 'foe' ? other(self.side) : self.side;
        for (let z = 0; z < CONFIG.zones; z++) if (inScope(self, z, str(p, 'where'))) add(z, side, num(p, 'amount'));
      },
    }),
  },
  {
    id: 'o_scale',
    moment: 'ongoing',
    label: 'Raddoppia (o dimezza) il totale di un rione',
    params: [en('side', 'Di chi', own), en('mode', 'Come', o([['double', 'raddoppia'], ['halve', 'si dimezza']]))],
    text: (p) => `${str(p, 'side') === 'foe' ? "Il totale dell'avversario" : 'Il tuo totale'} qui ${str(p, 'mode') === 'halve' ? 'si dimezza' : 'raddoppia'}.`,
    build: (p) => ({
      zoneScale: (_g, self, scale) => scale(self.zone, str(p, 'side') === 'foe' ? other(self.side) : self.side, str(p, 'mode') === 'halve' ? 0.5 : 2),
    }),
  },
  {
    id: 'o_tiebreak',
    moment: 'ongoing',
    label: 'Vince le parità',
    params: [en('scope', 'Dove', o([['here', 'in questo rione'], ['all', 'in ogni rione']]))],
    text: (p) => `In caso di parità ${str(p, 'scope') === 'all' ? 'in un rione' : 'in questo rione'}, il rione è tuo.`,
    build: (p) => ({
      tieBreak: (_g, self, z) => (str(p, 'scope') === 'all' || z === self.zone ? self.side : null),
    }),
  },
  {
    id: 'o_nullify',
    moment: 'ongoing',
    label: 'Le carte qui valgono 0',
    params: [en('who', 'Quali', o([['foes', 'le carte avversarie'], ['all', 'tutte, anche le tue']]))],
    text: (p) => (str(p, 'who') === 'all' ? `Tutte le carte qui valgono 0 ${W.pres}, anche questa.` : `Le carte avversarie qui valgono 0 ${W.pres}.`),
    build: (p) => ({ nullifies: str(p, 'who') === 'all' ? 'all' : 'foes' }),
  },
  {
    id: 'o_cap',
    moment: 'ongoing',
    label: 'Mette un tetto alle carte avversarie',
    params: [int('n', 'Tetto', 0, 10, 3)],
    text: (p) => `Nessuna carta avversaria qui supera ${num(p, 'n')} ${W.pres}.`,
    build: (p) => ({ capOpponents: num(p, 'n') }),
  },
  {
    id: 'o_double_ongoing',
    moment: 'ongoing',
    label: 'Raddoppia i «Sempre» vicini',
    params: [],
    text: () => 'Gli effetti «Sempre» delle tue altre carte qui contano doppio.',
    build: () => ({ doublesOngoing: true }),
  },
  {
    id: 'o_cover',
    moment: 'ongoing',
    label: 'Copre le tue carte',
    params: [],
    text: () => "Le tue altre carte qui restano coperte per l'avversario fino alla fine della partita.",
    build: () => ({ hides: (_g, self, u) => u !== self && u.side === self.side && u.zone === self.zone }),
  },
];

// =====================================================================
// Inizio turno, Obiettivo, Inizio partita, In mano, Allo scarto, Alla pesca, Fine partita
// =====================================================================

interface Goal {
  v: string;
  label: (n: number) => string;
  done: (g: G, side: Side, code: string, unit: Unit | null, n: number) => boolean;
}

const unitsOf = (g: G, side: Side) => g.s.units.filter((u) => u.side === side);
const maxSame = (vals: (string | number)[]) => {
  const m = new Map<string | number, number>();
  for (const v of vals) m.set(v, (m.get(v) ?? 0) + 1);
  return Math.max(0, ...m.values());
};

export const GOALS: Goal[] = [
  { v: 'lead_n', label: (n) => `condurre almeno ${n} rioni`, done: (g, side, _c, _u, n) => leadCount(computeBoard(g), side) >= n },
  {
    v: 'lead_more',
    label: () => "condurre più rioni dell'avversario",
    done: (g, side) => {
      const b = computeBoard(g);
      return leadCount(b, side) > leadCount(b, other(side));
    },
  },
  { v: 'lead_center', label: () => 'condurre il rione centrale', done: (g, side) => computeBoard(g).leader[1] === side },
  { v: 'lead_here', label: () => 'condurre il rione di questa carta (in gioco)', done: (g, side, _c, u) => !!u && computeBoard(g).leader[u.zone] === side },
  { v: 'units_n', label: (n) => `avere almeno ${n} carte in gioco`, done: (g, side, _c, _u, n) => unitsOf(g, side).length >= n },
  { v: 'zones_n', label: (n) => `avere carte in almeno ${n} rioni`, done: (g, side, _c, _u, n) => new Set(unitsOf(g, side).map((u) => u.zone)).size >= n },
  {
    v: 'full_n',
    label: (n) => `avere tutti i posti pieni in almeno ${n} rioni`,
    done: (g, side, _c, _u, n) => [0, 1, 2].filter((z) => !g.s.zones[z].destroyed && freeSlots(g, side, z) <= 0).length >= n,
  },
  { v: 'tokens_n', label: (n) => `avere almeno ${n} pedine in gioco`, done: (g, side, _c, _u, n) => unitsOf(g, side).filter((u) => !u.code).length >= n },
  { v: 'hand_n', label: (n) => `avere almeno ${n} carte in mano`, done: (g, side, _c, _u, n) => g.s.sides[side].hand.length >= n },
  { v: 'hand_max', label: (n) => `avere al massimo ${n} carte in mano`, done: (g, side, _c, _u, n) => g.s.sides[side].hand.length <= n },
  { v: 'deck_max', label: (n) => `avere al massimo ${n} carte nel mazzo`, done: (g, side, _c, _u, n) => g.s.sides[side].deck.length <= n },
  { v: 'own_elim_n', label: (n) => `avere almeno ${n} tue carte eliminate`, done: (g, side, _c, _u, n) => g.s.sides[side].eliminated.length >= n },
  { v: 'foe_elim_n', label: (n) => `avere eliminato almeno ${n} carte avversarie`, done: (g, side, _c, _u, n) => g.s.sides[side].foesEliminated >= n },
  { v: 'discarded_n', label: (n) => `avere scartato almeno ${n} carte`, done: (g, side, _c, _u, n) => g.s.sides[side].discarded >= n },
  { v: 'drawn_n', label: (n) => `avere pescato almeno ${n} carte dopo la mano iniziale`, done: (g, side, _c, _u, n) => g.s.sides[side].drawn >= n },
  { v: 'returned_n', label: (n) => `avere almeno ${n} carte tornate in mano`, done: (g, side, _c, _u, n) => g.s.sides[side].returned >= n },
  { v: 'charge_n', label: (n) => `avere almeno ${dadi(n)} in un turno`, done: (g, side, _c, _u, n) => g.s.sides[side].charge >= n },
  { v: 'leftover_n', label: (n) => `avanzare almeno ${dadi(n)} in un turno`, done: (g, side, _c, _u, n) => g.s.sides[side].leftover >= n },
  { v: 'turn_n', label: (n) => `arrivare alla fine del turno ${n}`, done: (g, _s, _c, _u, n) => g.s.turn >= n },
  {
    v: 'total_n',
    label: (n) => `avere almeno ${n} ${W.pres} in tutto`,
    done: (g, side, _c, _u, n) => computeBoard(g).totals.reduce((a, t) => a + t[side], 0) >= n,
  },
  { v: 'zone_n', label: (n) => `avere almeno ${n} ${W.pres} in un rione`, done: (g, side, _c, _u, n) => computeBoard(g).totals.some((t) => t[side] >= n) },
  {
    v: 'unit_n',
    label: (n) => `avere una carta con almeno ${n} ${W.pres}`,
    done: (g, side, _c, _u, n) => {
      const b = computeBoard(g);
      return unitsOf(g, side).some((u) => (b.pres.get(u.uid) ?? 0) >= n);
    },
  },
  {
    v: 'doubled_n',
    label: (n) => `avere ${n} altre carte con almeno il doppio della loro ${W.pres} scritta`,
    done: (g, side, code, _u, n) => {
      const b = computeBoard(g);
      return unitsOf(g, side).filter((u) => u.code && u.code !== code && u.base > 0 && (b.pres.get(u.uid) ?? 0) >= 2 * u.base).length >= n;
    },
  },
  {
    v: 'families_n',
    label: (n) => `avere in gioco carte di almeno ${n} famiglie diverse`,
    done: (g, side, _c, _u, n) => new Set(unitsOf(g, side).filter((u) => u.code).map((u) => familyOf(card(g, u.code!).stats))).size >= n,
  },
  {
    v: 'same_family_n',
    label: (n) => `avere in gioco ${n} carte della stessa famiglia`,
    done: (g, side, _c, _u, n) => maxSame(unitsOf(g, side).filter((u) => u.code).map((u) => familyOf(card(g, u.code!).stats))) >= n,
  },
  {
    v: 'same_faction_n',
    label: (n) => `avere in gioco ${n} carte della stessa fazione`,
    done: (g, side, _c, _u, n) => maxSame(unitsOf(g, side).filter((u) => u.code).map((u) => card(g, u.code!).faction)) >= n,
  },
  {
    v: 'same_cost_n',
    label: (n) => `avere in gioco ${n} carte con lo stesso Costo`,
    done: (g, side, _c, _u, n) => maxSame(unitsOf(g, side).filter((u) => u.code).map((u) => card(g, u.code!).cost)) >= n,
  },
  { v: 'objectives_n', label: (n) => `avere completato almeno ${n} altri obiettivi`, done: (g, side, _c, _u, n) => g.s.sides[side].objDone.length >= n },
];

interface Reward {
  v: string;
  label: (n: number) => string;
  give: (g: G, side: Side, code: string, unit: Unit | null, n: number) => void;
}

function selfHandEntries(g: G, side: Side, code: string) {
  return g.s.sides[side].hand.filter((h) => h.code === code);
}

export const REWARDS: Reward[] = [
  { v: 'charge_perm', label: (n) => `+${dadi(n)} in ogni turno successivo`, give: (g, side, _c, _u, n) => (g.s.sides[side].chargePerm += n) },
  { v: 'charge_next', label: (n) => `+${dadi(n)} nel prossimo turno`, give: (g, side, _c, _u, n) => addChargeNext(g, side, n) },
  {
    v: 'draw',
    label: (n) => `peschi ${carte(n)}`,
    give: (g, side, _c, _u, n) => {
      for (let i = 0; i < n; i++) drawCard(g, side);
    },
  },
  {
    v: 'buff_all',
    label: (n) => `+${n} ${W.pres} a tutte le tue carte in gioco`,
    give: (g, side, _c, _u, n) => {
      for (const u of unitsOf(g, side)) changePresence(g, u, n, side);
    },
  },
  {
    v: 'debuff_foes',
    label: (n) => `−${n} ${W.pres} a tutte le carte avversarie`,
    give: (g, side, _c, _u, n) => {
      for (const u of unitsOf(g, other(side))) changePresence(g, u, -n, side);
    },
  },
  {
    v: 'hand_boost',
    label: (n) => `+${n} ${W.pres} alle carte nella tua mano`,
    give: (g, side, _c, _u, n) => {
      for (const h of g.s.sides[side].hand) h.presMod += n;
    },
  },
  {
    v: 'hand_discount',
    label: (n) => `le carte nella tua mano costano ${n} in meno`,
    give: (g, side, _c, _u, n) => {
      for (const h of g.s.sides[side].hand) h.costMod -= n;
    },
  },
  {
    v: 'tokens',
    label: (n) => `una ${W.token} da ${n} in ogni rione`,
    give: (g, side, _c, _u, n) => {
      for (let z = 0; z < CONFIG.zones; z++) addToken(g, side, z, 'Gregario', n);
    },
  },
  {
    v: 'self_boost',
    label: (n) => `questa carta ha +${n} ${W.pres}`,
    give: (g, side, code, u, n) => {
      if (u) changePresence(g, u, n, side);
      else for (const h of selfHandEntries(g, side, code)) h.presMod += n;
    },
  },
  {
    v: 'self_weaken',
    label: (n) => `questa carta ha −${n} ${W.pres}`,
    give: (g, side, code, u, n) => {
      if (u) changePresence(g, u, -n, side);
      else for (const h of selfHandEntries(g, side, code)) h.presMod -= n;
    },
  },
  {
    v: 'self_cheaper',
    label: (n) => `questa carta costa ${n} in meno`,
    give: (g, side, code, u, n) => {
      if (u) u.costMod -= n;
      else for (const h of selfHandEntries(g, side, code)) h.costMod -= n;
    },
  },
  {
    v: 'self_costlier',
    label: (n) => `questa carta costa ${n} in più`,
    give: (g, side, code, u, n) => {
      if (u) u.costMod += n;
      else for (const h of selfHandEntries(g, side, code)) h.costMod += n;
    },
  },
  {
    v: 'self_grow',
    label: (n) => `questa carta ha +${n} ${W.pres} e costa ${n} in più`,
    give: (g, side, code, u, n) => {
      if (u) {
        changePresence(g, u, n, side);
        u.costMod += n;
      } else
        for (const h of selfHandEntries(g, side, code)) {
          h.presMod += n;
          h.costMod += n;
        }
    },
  },
  { v: 'none', label: () => 'nessuna ricompensa (sblocca solo «se hai completato l\'obiettivo»)', give: () => {} },
];

const HAND_COUNTS = COUNTS.filter((c) => ['own_any', 'foe_any', 'own_elim', 'foe_elim', 'discard', 'hand', 'zones_led', 'tokens', 'turn'].includes(c.v));

const OTHER_TEMPLATES: TemplateDef[] = [
  {
    id: 's_charge',
    moment: 'startTurn',
    label: `${W.dice} in più in questo turno`,
    params: [int('n', 'Quanti', 1, 2, 1), COND()],
    text: (p) => `${condPrefix(str(p, 'cond'))}+${dadi(num(p, 'n'))} in questo turno.`,
    build: (p) => ({
      startTurn: (g, self) => {
        if (cond(g, self, str(p, 'cond'))) addChargeNow(g, self.side, num(p, 'n'));
      },
    }),
  },
  {
    id: 'objective',
    moment: 'objective',
    label: 'Obiettivo con ricompensa',
    params: [
      en('goal', 'Meta', GOALS.map((x) => ({ v: x.v, label: x.label(0).replace(' 0 ', ' N ') }))),
      int('n', 'N', 0, 40, 2),
      en('reward', 'Ricompensa', REWARDS.map((x) => ({ v: x.v, label: x.label(0).replace(/\b0\b/g, 'N') }))),
      int('amount', 'Quantità della ricompensa', 1, 5, 1),
    ],
    text: (p) => {
      const goal = GOALS.find((x) => x.v === str(p, 'goal'))!;
      const rew = REWARDS.find((x) => x.v === str(p, 'reward'))!;
      return `${cap1(goal.label(num(p, 'n')))} → ${rew.label(num(p, 'amount'))}.`;
    },
    build: (p) => {
      const goal = GOALS.find((x) => x.v === str(p, 'goal'))!;
      const rew = REWARDS.find((x) => x.v === str(p, 'reward'))!;
      return {
        objective: {
          done: (g, side, code, unit) => goal.done(g, side, code, unit, num(p, 'n')),
          reward: (g, side, code, unit) => rew.give(g, side, code, unit, num(p, 'amount')),
        },
      };
    },
  },
  {
    id: 'gs_in_hand',
    moment: 'gameStart',
    label: 'Parte nella mano iniziale',
    params: [],
    text: () => 'Parte sempre nella mano iniziale.',
    build: () => ({
      gameStart: (g, side, code) => {
        const deck = g.s.sides[side].deck;
        const i = deck.indexOf(code);
        if (i > 0) {
          deck.splice(i, 1);
          deck.unshift(code);
        }
      },
    }),
  },
  {
    id: 'h_cost_per',
    moment: 'hand',
    label: 'Costa meno (o più) per ogni…',
    params: [en('count', 'Per ogni', HAND_COUNTS), int('per', 'Di quanto', -2, 2, -1)],
    text: (p) => `Costa ${Math.abs(num(p, 'per'))} ${num(p, 'per') < 0 ? 'in meno' : 'in più'} per ogni ${countLabel(str(p, 'count'))}.`,
    build: (p) => ({
      handCost: (g, side, hc) => {
        const k = str(p, 'count');
        const pu = pseudoUnit(side, hc.code, card(g, hc.code).name);
        const n = k === 'own_any' ? unitsOf(g, side).length : count(g, pu, k);
        return n * num(p, 'per');
      },
    }),
  },
  {
    id: 'h_cost_if',
    moment: 'hand',
    label: 'Costa N a una condizione',
    params: [
      int('cost', 'Costo', 0, 6, 1),
      en(
        'cond',
        'Condizione',
        CONDITIONS.filter((c) => ['trailing', 'leading_more', 'last_turn', 'turn4'].includes(c.v)),
      ),
    ],
    text: (p) => `Costa ${num(p, 'cost')} ${condLabel(str(p, 'cond'))}.`,
    build: (p) => ({
      handCost: (g, side, hc) => {
        const pu = pseudoUnit(side, hc.code, '');
        if (!cond(g, pu, str(p, 'cond'))) return 0;
        return num(p, 'cost') - (card(g, hc.code).cost + hc.costMod);
      },
    }),
  },
  {
    id: 'h_play_only',
    moment: 'hand',
    label: 'Si gioca solo in certi rioni o turni',
    params: [
      en(
        'zones',
        'Dove',
        o([
          ['any', 'ovunque'],
          ['left', 'solo nel rione 1'],
          ['center', 'solo nel rione centrale'],
          ['right', 'solo nel rione 3'],
          ['edges', 'solo nei rioni di lato'],
        ]),
      ),
      int('fromTurn', 'Dal turno', 1, 6, 1),
    ],
    text: (p) => {
      const parts: string[] = [];
      const z = { any: '', left: 'solo nel rione 1', center: 'solo nel rione centrale', right: 'solo nel rione 3', edges: 'solo nei rioni di lato' }[str(p, 'zones')];
      if (z) parts.push(z);
      if (num(p, 'fromTurn') > 1) parts.push(`solo dal turno ${num(p, 'fromTurn')}`);
      return parts.length ? `Si gioca ${parts.join(' e ')}.` : 'Si gioca ovunque.';
    },
    build: (p) => ({
      playSelf: (g, _side, zone) => {
        if (g.s.turn < num(p, 'fromTurn')) return false;
        switch (str(p, 'zones')) {
          case 'left':
            return zone === 0;
          case 'center':
            return zone === 1;
          case 'right':
            return zone === 2;
          case 'edges':
            return zone !== 1;
        }
        return true;
      },
    }),
  },
  {
    id: 'd_effect',
    moment: 'discard',
    label: 'Agisce quando viene scartata',
    params: [en('mode', 'Che cosa fa', o([['enter', 'entra in gioco in un rione a caso'], ['hand', 'torna in mano'], ['deck', 'torna nel mazzo']]))],
    text: (p) => ({ enter: 'Entra in gioco in un rione a caso (dove hai posto).', hand: 'Torna in mano.', deck: 'Torna nel tuo mazzo, in un punto a caso.' })[str(p, 'mode')]!,
    build: (p) => ({
      discarded: (g, side, code) => {
        const sd = g.s.sides[side];
        const i = sd.discard.lastIndexOf(code);
        if (i < 0) return;
        const mode = str(p, 'mode');
        if (mode === 'enter') {
          const z = atRandom(
            g,
            [0, 1, 2].filter((z) => freeSlots(g, side, z) > 0),
          );
          if (z === undefined) return;
          sd.discard.splice(i, 1);
          putIntoPlay(g, side, z, code, true);
        } else if (mode === 'hand') {
          if (sd.hand.length >= CONFIG.handLimit) return;
          sd.discard.splice(i, 1);
          addToHand(g, side, code);
        } else {
          sd.discard.splice(i, 1);
          sd.deck.splice(Math.floor(rand(g) * (sd.deck.length + 1)), 0, code);
        }
      },
    }),
  },
  {
    id: 'dr_effect',
    moment: 'draw',
    label: 'Agisce quando la peschi',
    params: [en('mode', 'Che cosa fa', o([['boost', `+N ${W.pres}`], ['cheaper', 'costa N in meno'], ['charge', `+N ${W.dice} nel prossimo turno`]])), int('n', 'N', 1, 3, 1)],
    text: (p) =>
      ({
        boost: `+${num(p, 'n')} ${W.pres} a questa carta.`,
        cheaper: `Questa carta costa ${num(p, 'n')} in meno.`,
        charge: `+${dadi(num(p, 'n'))} nel prossimo turno.`,
      })[str(p, 'mode')]!,
    build: (p) => ({
      drawn: (g, side, hc) => {
        const n = num(p, 'n');
        if (str(p, 'mode') === 'boost') hc.presMod += n;
        else if (str(p, 'mode') === 'cheaper') hc.costMod -= n;
        else addChargeNext(g, side, n);
      },
    }),
  },
  {
    id: 'ge_mode',
    moment: 'gameEnd',
    label: 'Agisce a fine partita',
    params: [
      en(
        'mode',
        'Che cosa fa',
        o([
          ['boost', `+N ${W.pres}`],
          ['double', `raddoppia la sua ${W.pres}`],
          ['token', `una ${W.token} con la sua ${W.pres} in un altro rione`],
          ['dice', 'lancia un dado: 4-6 raddoppia, 1-3 sparisce'],
          ['flip', "passa all'avversario"],
        ]),
      ),
      int('n', 'N (solo per +N)', 1, 8, 3),
    ],
    text: (p) =>
      ({
        boost: `+${num(p, 'n')} ${W.pres}.`,
        double: `Raddoppia la sua ${W.pres}.`,
        token: `Mette in un altro rione (dove hai posto) una ${W.token} «Eco» con la sua ${W.pres}.`,
        dice: `Lancia un dado: con 4, 5 o 6 raddoppia la sua ${W.pres}, con 1, 2 o 3 sparisce.`,
        flip: "Passa dalla parte dell'avversario.",
      })[str(p, 'mode')]!,
    build: (p) => ({
      gameEnd: (g, self) => {
        const mode = str(p, 'mode');
        if (mode === 'boost') changePresence(g, self, num(p, 'n'), self.side);
        else if (mode === 'double') changePresence(g, self, presenceOf(g, self), self.side);
        else if (mode === 'token') {
          const z = atRandom(
            g,
            [0, 1, 2].filter((z) => z !== self.zone && freeSlots(g, self.side, z) > 0),
          );
          if (z !== undefined) addToken(g, self.side, z, 'Eco', presenceOf(g, self));
        } else if (mode === 'dice') {
          const roll = 1 + Math.floor(rand(g) * 6);
          log(g, `{0} lancia il dado: ${roll}.`, [self]);
          if (roll >= 4) changePresence(g, self, presenceOf(g, self), self.side);
          else eliminate(g, self, null, true);
        } else if (mode === 'flip') changeSide(g, self, null);
      },
    }),
  },
  {
    id: 'none',
    moment: 'none',
    label: 'Nessun effetto',
    params: [],
    text: () => 'Nessun effetto.',
    build: () => ({}),
  },
];

export const TEMPLATE_LIST: TemplateDef[] = [...ACTION_TEMPLATES, ...ONGOING_TEMPLATES, ...OTHER_TEMPLATES];
export const TEMPLATES: Record<string, TemplateDef> = Object.fromEntries(TEMPLATE_LIST.map((t) => [t.id, t]));

// ---------- Momenti alternativi (`on`) per i modelli d'azione ----------

export interface Trigger {
  v: string;
  label: string;
  test: (g: G, self: Unit, ev: Ev) => boolean;
}

const isPlay = (ev: Ev) => ev.type === 'arrived' && !!ev.played;

export const TRIGGERS: Trigger[] = [
  { v: 'own_play_here', label: "Quando giochi un'altra carta qui", test: (_g, s, e) => isPlay(e) && e.unit!.side === s.side && e.unit!.zone === s.zone && e.unit !== s },
  { v: 'own_play_any', label: "Quando giochi un'altra carta", test: (_g, s, e) => isPlay(e) && e.unit!.side === s.side && e.unit !== s },
  { v: 'foe_play_here', label: "Quando l'avversario gioca una carta qui", test: (_g, s, e) => isPlay(e) && e.unit!.side !== s.side && e.unit!.zone === s.zone },
  { v: 'foe_play_any', label: "Quando l'avversario gioca una carta", test: (_g, s, e) => isPlay(e) && e.unit!.side !== s.side },
  { v: 'self_eliminated', label: 'Quando viene eliminata', test: (_g, s, e) => e.type === 'eliminated' && e.unit?.uid === s.uid },
  { v: 'own_eliminated', label: "Quando un'altra tua carta viene eliminata", test: (_g, s, e) => e.type === 'eliminated' && e.unit!.side === s.side && e.unit!.uid !== s.uid },
  { v: 'foe_eliminated', label: 'Quando una carta avversaria viene eliminata', test: (_g, s, e) => e.type === 'eliminated' && e.unit!.side !== s.side },
  { v: 'self_moved', label: 'Quando viene spostata', test: (_g, s, e) => e.type === 'moved' && e.unit?.uid === s.uid },
  { v: 'moved_here', label: 'Quando una carta si sposta qui', test: (_g, s, e) => e.type === 'moved' && e.to === s.zone && e.unit?.uid !== s.uid },
  { v: 'own_draw', label: 'Quando peschi', test: (_g, s, e) => e.type === 'drawn' && e.side === s.side },
  { v: 'foe_draw', label: "Quando l'avversario pesca", test: (_g, s, e) => e.type === 'drawn' && e.side !== s.side },
  { v: 'own_discard', label: 'Quando scarti una carta', test: (_g, s, e) => e.type === 'discarded' && e.side === s.side },
  { v: 'self_gained', label: `Quando guadagna ${W.pres}`, test: (_g, s, e) => e.type === 'gained' && e.unit?.uid === s.uid },
  { v: 'self_lost', label: `Quando perde ${W.pres}`, test: (_g, s, e) => e.type === 'lost' && e.unit?.uid === s.uid },
  { v: 'any_returned', label: 'Quando una carta torna in mano', test: (_g, _s, e) => e.type === 'returned' },
  { v: 'any_silenced', label: "Quando una carta perde l'effetto", test: (_g, s, e) => e.type === 'silenced' && e.unit?.uid !== s.uid },
];

export const ON_MOMENTS: { v: string; label: string; moment: MomentKey }[] = [
  { v: 'arrive', label: "All'arrivo", moment: 'arrive' },
  { v: 'endTurn', label: 'A fine turno', moment: 'endTurn' },
  { v: 'startTurn', label: 'A inizio turno', moment: 'startTurn' },
  { v: 'gameEnd', label: 'A fine partita', moment: 'gameEnd' },
  { v: 'activate', label: 'Attiva', moment: 'activate' },
  ...TRIGGERS.map((t) => ({ v: t.v, label: t.label, moment: 'react' as MomentKey })),
];


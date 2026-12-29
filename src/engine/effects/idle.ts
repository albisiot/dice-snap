// Avvisi dell'EDITOR: combinazioni valide che però non possono mai fare niente (o quasi). Non bloccano il salvataggio.
import { CONFIG } from '../config';
import { W } from '../theme';
import type { CardDef, EffectSpec } from '../types';
import { specConds } from './compile';
import { str } from './helpers';
import { TEMPLATES } from './templates';

/** A fine partita non c'è un altro turno: queste azioni riguardano solo quello che si gioca o si pesca dopo. */
const NEXT_ONLY = ['next_card', 'no_play', 'last_play', 'force_play', 'cost_next', 'extend', 'reveal_first', 'see_first', 'charge_next', 'charge_perm', 'drain', 'dice_bonus', 'herald', 'tag_draws', 'end_twice', 'give_movable', 'move_window', 'brand'];
/** Mano e mazzi: a fine partita cambiano, ma non contano più per il risultato. */
const HAND_DECK = [
  'draw', 'create', 'copy_self', 'copy_card', 'return_own', 'hand_boost', 'hand_cost', 'set_cost', 'hand_mute', 'hand_text', 'hand_lock', 'hand_to_deck', 'poison', 'doom', 'double_mark', 'swap_hands',
  'deck_add', 'deck_order', 'deck_buff', 'deck_draw', 'deck_remove', 'deck_copy', 'deck_values', 'deck_xform', 'deck_swap', 'mark_deck', 'cost_unit', 'reveal',
];

/** Le condizioni sul turno: in quali turni possono valere. */
function turnsOf(key: string): number[] | null {
  const all = Array.from({ length: CONFIG.turns }, (_, i) => i + 1);
  const m = /^(only|upto)_turn_(\d)$/.exec(key);
  if (m) return m[1] === 'only' ? [Number(m[2])] : all.filter((t) => t <= Number(m[2]));
  if (key === 'turn4') return all.filter((t) => t >= 4);
  if (key === 'last_turn') return [CONFIG.turns];
  if (key === 'turn_even') return all.filter((t) => t % 2 === 0);
  if (key === 'turn_odd') return all.filter((t) => t % 2 === 1);
  return null;
}

/** Perché questo effetto non può mai fare niente, o null. effects: tutti quelli della carta, at: quale. */
export function idleWarning(effects: EffectSpec[], at: number, card: Pick<CardDef, 'cost' | 'kind' | 'next'>): string | null {
  const e = effects[at];
  const t = TEMPLATES[e.template];
  if (!t) return null;
  const on = e.on ?? 'arrive';
  const conds = specConds(e);
  const usesRoll = [...conds, str(e.params, 'amtOf'), str(e.params, 'each')].some((x) => x === 'roll' || x.startsWith('roll_'));
  if (t.act) {
    if (on === 'gameEnd') {
      if (NEXT_ONLY.includes(e.template)) return 'A fine partita non c\'è un altro turno: questo effetto non fa niente.';
      if (HAND_DECK.includes(e.template) && !effects[at + 1]?.link) return 'A fine partita mano e mazzi di solito non contano più: è difficile che questo effetto cambi il risultato.';
    }
    if (['endTurn', 'startTurn', 'nextEnd', 'gameEnd'].includes(on) && e.template === 'kill_pending') return 'In questo momento non ci sono carte ancora da svelare: non può eliminarne nessuna.';
    if (on === 'delay' && Math.max(1, card.cost) + (e.delay ?? 1) > CONFIG.turns && card.kind !== 'event') return `Costa ${card.cost}: si gioca di solito dal turno ${card.cost}, e con questo Ritardo la partita (${CONFIG.turns} turni) finisce prima.`;
  }
  if (usesRoll && !e.on?.startsWith('own_roll') && !e.on?.startsWith('foe_roll') && !(e.link && effects.slice(0, at).some((x) => x.template === 'roll'))) return 'Usa il dado lanciato, ma nessun effetto prima di questo (e legato a lui) lo lancia.';
  if (conds.some((c) => c.startsWith('prev_')) && !e.link) return 'La condizione guarda la carta colpita dall\'effetto prima, ma questo effetto non è legato a nessuno.';
  if (conds.includes('objective') && !effects.some((x) => x.template === 'objective')) return 'Chiede un obiettivo completato, ma la carta non ha un Obiettivo.';
  const toNext = (e.template === 'transform' && str(e.params, 'target') === 'self' && str(e.params, 'into') === 'next') || str(e.params, 'reward') === 'self_next' || str(e.params, 'mode') === 'next_form';
  if (toNext && !card.next) return 'Usa la forma successiva, ma la carta non ne ha una: sceglila sopra.';
  // Due condizioni sul turno che non valgono mai insieme, o prima che la carta si possa giocare.
  const turns = conds.map(turnsOf).filter((x): x is number[] => !!x);
  if (turns.length && str(e.params, 'cj') !== 'or') {
    const both = turns.reduce((a, b) => a.filter((x) => b.includes(x)));
    if (!both.length) return 'Le due condizioni sul turno non valgono mai insieme.';
    if (card.kind !== 'event' && ['arrive', 'endTurn', 'startTurn', 'nextEnd'].includes(on) && t.moment !== 'gameStart' && Math.max(...both) < card.cost && card.cost <= CONFIG.turns)
      return `Costa ${card.cost}: di solito si gioca dal turno ${card.cost}, quando questa condizione (${both.length === 1 ? `turno ${both[0]}` : `fino al turno ${Math.max(...both)}`}) non vale più, a meno di averla con uno sconto o con altri ${W.dice}.`;
  }
  return null;
}

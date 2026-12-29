// Avvisi dell'EDITOR: combinazioni valide che però non possono mai fare niente (o quasi). Non bloccano il salvataggio.
import { CONFIG } from '../config';
import { W } from '../theme';
import type { CardDef, EffectSpec } from '../types';
import { specConds, withDefaults } from './compile';
import { str } from './helpers';
import { GOAL_TRIGGERS, ROLL_TRIGGERS, TEMPLATES, ZONE_TRIGGERS } from './templates';

/** A fine partita non c'è un altro turno: queste azioni riguardano solo quello che si gioca o si pesca dopo. */
const NEXT_ONLY = ['next_card', 'no_play', 'last_play', 'force_play', 'cost_next', 'extend', 'reveal_first', 'see_first', 'charge_next', 'charge_perm', 'drain', 'dice_bonus', 'herald', 'tag_draws', 'end_twice', 'give_movable', 'move_window', 'brand'];
/** Mano e mazzi: a fine partita cambiano, ma non contano più per il risultato. */
const HAND_DECK = [
  'draw', 'create', 'copy_self', 'copy_card', 'return_own', 'hand_boost', 'hand_cost', 'set_cost', 'hand_mute', 'hand_text', 'hand_lock', 'hand_to_deck', 'poison', 'doom', 'double_mark', 'swap_hands',
  'deck_add', 'deck_order', 'deck_buff', 'deck_draw', 'deck_remove', 'deck_copy', 'deck_values', 'deck_xform', 'deck_swap', 'mark_deck', 'cost_unit', 'reveal',
];

/** Azioni che cambiano questa carta: se non è più in gioco non hanno su chi agire. */
const ON_SELF = ['give', 'take', 'double', 'set_pres', 'invert_pres', 'shield', 'silence', 'set_text', 'restore_text', 'ability', 'mark_card', 'give_movable', 'gain_per', 'gain_ability', 'copy_pres', 'copy_fx', 'spread_pres'];
/** Le reazioni che scattano quando questa carta è già uscita dal gioco. */
const SELF_GONE = ['self_eliminated', 'self_exiled'];
/** Azioni che possono togliere dal gioco anche questa carta (prima di «si rigenera»). */
const REMOVES = ['eliminate', 'exile', 'judge', 'take', 'set_pres', 'destroy_zone'];

/** Le condizioni sul turno: in quali turni possono valere. */
function turnsOf(key: string): number[] | null {
  const all = Array.from({ length: CONFIG.turns }, (_, i) => i + 1);
  if (key.startsWith('not~')) {
    const no = turnsOf(key.slice(4));
    return no && all.filter((t) => !no.includes(t));
  }
  const from = /^from_turn_(\d)$/.exec(key);
  if (from) return all.filter((t) => t >= Number(from[1]));
  const m = /^(only|upto)_turn_(\d)$/.exec(key);
  if (m) return m[1] === 'only' ? [Number(m[2])] : all.filter((t) => t <= Number(m[2]));
  if (key === 'turn4') return all.filter((t) => t >= 4);
  if (key === 'last_turn') return [CONFIG.turns];
  if (key === 'turn_even') return all.filter((t) => t % 2 === 0);
  if (key === 'turn_odd') return all.filter((t) => t % 2 === 1);
  return null;
}

/** Azioni che servono solo a un altro effetto della carta: che cosa manca, se manca. */
function missingPartner(effects: EffectSpec[], at: number): string | null {
  const e = effects[at];
  const has = (v: string) => effects.some((x, i) => i !== at && Object.values(x.params ?? {}).includes(v));
  const other = (id: string) => effects.some((x, i) => i !== at && x.template === id);
  const linked = !!effects[at + 1]?.link;
  switch (e.template) {
    case 'pick_card':
      return linked ? null : 'Da solo non fa niente: sceglie la carta per l\'effetto dopo. Aggiungine uno legato con «Se lo fai» che agisca sulla stessa carta.';
    case 'roll':
      return linked || effects.some((x) => x.on?.startsWith('own_roll')) ? null : 'Nessun effetto legato usa il risultato: da solo serve solo alle reazioni «Quando lanci un dado» di altre carte.';
    case 'herald':
      return has('herald_win') ? null : 'Nessun altro effetto della carta guarda l\'araldo: aggiungine uno con la condizione «se stai vincendo il rione del tuo araldo».';
    case 'mark_zone':
      return has('lead_flag') ? null : 'Il rione segnato serve solo a un Obiettivo «condurre il rione segnato da questa carta», che la carta non ha.';
    case 'mark_deck':
      return other('xform_marked') ? null : 'Nessun altro effetto della carta usa le carte segnate: aggiungi «Trasforma le carte segnate in copie di questa».';
    case 'xform_marked':
      return other('mark_deck') ? null : 'Nessun altro effetto della carta segna le carte: aggiungi prima «Segna carte del tuo mazzo».';
  }
  return null;
}

/** Perché questo effetto non può mai fare niente, o null. effects: tutti quelli della carta, at: quale. */
export function idleWarning(effects: EffectSpec[], at: number, card: Pick<CardDef, 'cost' | 'kind' | 'next'>): string | null {
  const e = effects[at];
  const t = TEMPLATES[e.template];
  if (!t) return null;
  const on = e.on ?? 'arrive';
  const partner = missingPartner(effects, at);
  if (partner) return partner;
  if (e.template === 'h_play_only' && t.text(withDefaults(t, e.params)) === 'Si gioca ovunque.') return 'Così si gioca ovunque, come tutte le carte: scegli un rione, un turno o un caso.';
  const conds = specConds(e);
  const usesRoll = [...conds, str(e.params, 'amtOf'), str(e.params, 'each')].some((x) => x === 'roll' || x.startsWith('roll_'));
  if (t.act) {
    if (on === 'gameEnd') {
      if (NEXT_ONLY.includes(e.template)) return 'A fine partita non c\'è un altro turno: questo effetto non fa niente.';
      if (HAND_DECK.includes(e.template) && !effects[at + 1]?.link) return 'A fine partita mano e mazzi di solito non contano più: è difficile che questo effetto cambi il risultato.';
    }
    if (['endTurn', 'startTurn', 'nextEnd', 'gameEnd'].includes(on) && e.template === 'kill_pending') return 'In questo momento non ci sono carte ancora da svelare: non può eliminarne nessuna.';
    // Le reazioni a «viene eliminata / esiliata» scattano a carta già uscita; le altre mentre è ancora in gioco.
    if (e.template === 'self_revive' && !SELF_GONE.includes(on) && ['arrive', 'endTurn', 'startTurn', 'nextEnd', 'gameEnd', 'activate'].includes(on) && !effects.some((x, i) => i !== at && REMOVES.includes(x.template)))
      return 'Si rigenera solo dopo essere stata eliminata, ma in questo momento di solito è ancora in gioco. Scegli «Reazione» e «Quando viene eliminata».';
    if (SELF_GONE.includes(on) && !e.link && !effects[at + 1]?.link && ON_SELF.includes(e.template) && (str(e.params, 'target') || 'self') === 'self')
      return 'Quando scatta questa carta è già uscita dal gioco: il cambiamento non si vede. Scegli un altro bersaglio, o «Questa carta si rigenera».';
    if (on === 'delay' && Math.max(1, card.cost) + (e.delay ?? 1) > CONFIG.turns && card.kind !== 'event') return `Costa ${card.cost}: si gioca di solito dal turno ${card.cost}, e con questo Ritardo la partita (${CONFIG.turns} turni) finisce prima.`;
  }
  if (on === 'self_kills' && !effects.some((x, i) => i !== at && x.on !== 'self_kills' && TEMPLATES[x.template] && /elimin|distrugg|copia|ripet|testo|effetto/i.test(TEMPLATES[x.template].text(withDefaults(TEMPLATES[x.template], x.params)))))
    return 'Scatta quando questa carta ne elimina un\'altra, ma nessun altro suo effetto elimina carte: aggiungine uno.';
  // «Quella carta» è la carta che fa scattare una reazione: negli altri momenti non c'è.
  if (t.act && ['arrive', 'endTurn', 'startTurn', 'nextEnd', 'gameEnd', 'activate', 'delay', ...ROLL_TRIGGERS, ...ZONE_TRIGGERS, ...GOAL_TRIGGERS].includes(on)) {
    const p = withDefaults(t, e.params);
    const shown = t.params.filter((d) => !d.showIf || d.showIf(p)).map((d) => String(p[d.key]));
    const noZone = !ZONE_TRIGGERS.includes(on) && shown.some((v) => v === 'ev_zone' || v === 'ev_from');
    if (noZone || shown.some((v) => ['event_unit', 'event_creator', 'own_random_evelse'].includes(v)))
      return '«Quella carta» è la carta che fa scattare una reazione («Quando…»): in questo momento non c\'è nessuna carta così.';
  }
  if (usesRoll && !e.on?.startsWith('own_roll') && !e.on?.startsWith('foe_roll') && !(e.link && effects.slice(0, at).some((x) => x.template === 'roll'))) return 'Usa il dado lanciato, ma nessun effetto prima di questo (e legato a lui) lo lancia.';
  if (conds.some((c) => c.startsWith('prev_')) && !e.link) return 'La condizione guarda la carta colpita dall\'effetto prima, ma questo effetto non è legato a nessuno.';
  if (on === 'self_objective' && !effects.some((x) => x.template === 'objective')) return 'Scatta quando completi il suo obiettivo, ma la carta non ha un Obiettivo.';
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

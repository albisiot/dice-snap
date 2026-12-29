// I gruppi degli elenchi lunghi dell'EDITOR (azioni, bersagli, condizioni…), per trovarli senza scorrere cento righe.
// Un test controlla che nessuna voce resti fuori dai gruppi.
import type { P } from '../engine/effects/helpers';
import type { ParamDef, TemplateDef } from '../engine/effects/templates';

export const OTHER = 'Altro';
type Rule = [string, readonly string[] | RegExp];
const find = (rules: Rule[], v: string) => rules.find(([, r]) => (Array.isArray(r) ? r.includes(v) : (r as RegExp).test(v)))?.[0] ?? OTHER;

const ACTIONS: Rule[] = [
  ['Influenza', ['give', 'take', 'double', 'set_pres', 'swap_pres', 'copy_pres', 'steal_pres', 'spread_pres', 'gain_per', 'invert_pres', 'judge']],
  ['Difesa', ['shield', 'guard_card']],
  ['Togliere carte dal tabellone', ['eliminate', 'exile', 'bounce', 'return_board', 'kill_pending', 'self_to_hand']],
  ['Mettere carte in gioco', ['tokens', 'horde', 'summon', 'revive', 'put_from', 'self_revive']],
  ['Spostare e cambiare lato', ['move_self', 'move_own', 'move_foe', 'steal', 'give_side', 'give_movable', 'move_window']],
  ['La mano', ['draw', 'create', 'copy_self', 'copy_card', 'return_own', 'hand_boost', 'set_cost', 'hand_mute', 'hand_text', 'hand_lock', 'discard_own', 'discard_foe', 'exile_hand', 'hand_to_deck', 'swap_cards', 'swap_hands', 'poison', 'doom', 'brand', 'double_mark']],
  ['Il mazzo', ['deck_add', 'deck_order', 'deck_buff', 'deck_draw', 'deck_remove', 'deck_copy', 'deck_values', 'deck_xform', 'deck_swap', 'mark_deck', 'xform_marked', 'tag_draws']],
  ['Dadi e Costi', ['charge_next', 'charge_perm', 'drain', 'dice_bonus', 'cost_unit', 'cost_next', 'hand_cost']],
  ['Effetti e trasformazioni', ['silence', 'restore_text', 'set_text', 'copy_fx', 'gain_ability', 'repeat_arrive', 'rerun_prev', 'transform', 'grow_large', 'fuse', 'fuse_into', 'fuse_deck', 'end_twice', 'activate_others']],
  ['Rioni e Imprevisti', ['no_play', 'last_play', 'destroy_zone', 'freeze_total', 'zones_swap', 'mark_zone', 'threat_change', 'threat_ask']],
  ['Turni e giocate', ['next_card', 'see_first', 'reveal_first', 'force_play', 'extend', 'herald', 'reveal']],
  ['Talenti, segni, dado e scelte', ['ability', 'mark_card', 'pick_card', 'roll']],
];
const ALWAYS: Rule[] = [
  ['Influenza', ['o_cond', 'o_per', 'o_buff', 'o_debuff', 'o_hand_buff', 'o_nullify', 'o_cap']],
  ['Rioni', ['o_zone_total', 'o_scale', 'o_zone_rule', 'o_tiebreak', 'o_lock']],
  ['Difesa', ['o_protect', 'survive', 'stand_in', 'untouchable', 'o_cover']],
  ['Costi, giocate e spostamenti', ['o_cost', 'o_rule', 'o_force', 'movable', 'o_movable']],
  ['Effetti e affinità', ['o_double_ongoing', 'o_double_arrive', 'o_borrow', 'o_affinity', 'large']],
];
/** Il gruppo di un'azione o di una regola «Sempre»; quelle degli altri momenti (poche) hanno il loro. */
export const templateGroup = (t: Pick<TemplateDef, 'id' | 'act' | 'moment'>): string =>
  t.act ? find(ACTIONS, t.id) : t.moment === 'ongoing' ? find(ALWAYS, t.id) : 'Solo in questo momento';

const MANY = /_(all|neighbors|each|alone)(_|$)|_all$|_neighbors$|^own_alone/;
const TARGETS: Rule[] = [
  ['Questa carta', /^self$/],
  ["Decisa dall'effetto", /^(event_|prev_|last_played$)/],
  ['Mano, mazzo e catalogo', /_hand|^deck_|^catalog/],
  ["Tue carte, più d'una", new RegExp(`^own_.*(${MANY.source})`)],
  ['Una tua carta', /^own_/],
  ["Carte avversarie, più d'una", new RegExp(`^foe_top_new$|^foe_.*(${MANY.source})`)],
  ['Una carta avversaria', /^foe_/],
  ['Di chiunque', /^(any_|all_|half_|low_all)/],
];
const CONDS: Rule[] = [
  ['Base', /^(always|count_cmp|objective)$/],
  ['Imprevisto e affinità', /^threat_|^self_affine$|^self_plain$/],
  ['Quale turno', /^(turn4|last_turn|turn_even|turn_odd|arrived_last|not_new)$|^(only|upto|from)_turn_/],
  ['Dado lanciato', /^roll_/],
  ["Carta colpita dall'effetto prima", /^prev_/],
  ['Dadi', /leftover|^spent_all/],
  ['Mano, mazzo e scarti', /^hand_|^foe_hand|^drawn_|^was_fresh$|discarded|^deck3/],
  ['Chi sta vincendo', /^(winning_here|losing_here|leading_more|trailing|herald_win|own_strongest)$/],
  ['Questa carta', /^self_|^(is_created|front_line|back_line|center|edge)$/],
  ['Che cosa è successo', /played|moved|move_now|event_turn|created_turn|own_elim_any|stole_any|fused_now/],
  ['Le carte del rione', /_here$|^(only_card|foe_single|foe_full|both_full|other_family|empty_zone)$/],
];
const COUNTS: Rule[] = [
  ['Base', /^(none|n|pick|turn)$/],
  ['Dado lanciato e carta colpita', /^(roll|prev_)/],
  ['Dadi', /leftover|^spent_all|^charge_perm$|^dice$/],
  ['Mano, mazzo e scarti', /hand|deck|discard|drawn/],
  ['Rioni', /zones|^led_starts$|^foe_led$|total_here$/],
  ['Che cosa è successo', /played|moved|moves|_elim|elim_|^acts_|2plays|stealers|charges|text_changed|hit_any|events|exiled|spawned|gained|lost|returned/],
  ['Carte in gioco', /./],
];
const FILTERS: Rule[] = [
  ['Base', /^none$/],
  ['Costo', /^cost_|^discounted$/],
  ['Influenza', /pres|^boosted$|^weakened$|er_self$/],
  ['Effetto', /^(ongoing|arrive|endturn|discard_fx|activate|quick|has_fx|no_fx)$/],
  ['Nome, banda, famiglia e rarità', /^(named|not_named|team_of)$|^band_|^fam_|^rar_|^same_/],
  ['Talento e affinità', /^tal_|^affine$|^plain$/],
  ['Tipo, posto e segni', /./],
];
const GOALS: Rule[] = [
  ['Rioni', /^lead|zones|full|fills/],
  ['Mano, mazzo e scarti', /hand|deck|discard|drawn|returned/],
  ['Dadi e turni', /charge|leftover|turn|spent/],
  ['Influenza', /total_n$|^zone_n$|^unit_n$|extra|doubled|pres|inflicted|stole|lost/],
  ['Che cosa hai fatto', /played|events|moves|moved|created|elim|objectives/],
  ['Carte in gioco', /./],
];
const TRIGS: Rule[] = [
  ['Questa carta', /^self_/],
  ['Le tue carte e tu', /^own_|^side_|lead_/],
  ["Le carte dell'avversario e lui", /^foe_/],
  ['Di chiunque', /./],
];
export const triggerGroup = (v: string) => find(TRIGS, v);
export const targetGroup = (v: string) => find(TARGETS, v);
export const condGroup = (v: string) => find(CONDS, v);

/** Il gruppo di una voce, secondo il campo in cui sta (undefined: l'elenco non ha gruppi). */
export function optionGroup(d: Pick<ParamDef, 'key' | 'options'>): ((v: string) => string) | undefined {
  if (['target', 'source'].includes(d.key)) return targetGroup;
  if (['cond', 'cond2', 'xc'].includes(d.key)) return condGroup;
  if (d.options?.some((x) => x.v === 'named')) return (v) => find(FILTERS, v);
  if (['each', 'count', 'per', 'cg', 'sg', 'qk', 'qw'].includes(d.key)) return (v) => find(COUNTS, v);
  if (d.key === 'goal') return (v) => find(GOALS, v);
  return undefined;
}
/** Il gruppo di un filtro («Solo se quella carta è…»). */
export const filterGroup = (v: string) => find(FILTERS, v);

/** I campi che servono di rado: stanno sotto «Altre opzioni», che dice quanti ne usi. */
const RARE = new Set(['cond2', 'cnot2', 'cj', 'each', 'eachMax', 'eachDiff', 'xc', 'amtOf', 'cap']);
const isRareField = (d: ParamDef): boolean =>
  RARE.has(d.key) ||
  // I secondi filtri («…e anche con Costo 2 o meno»).
  (/2$/.test(d.key) && d.type === 'enum' && d.def === 'none' && !!d.options?.some((x) => x.v === 'named'));

/** I campi da mostrare di un'azione, divisi in principali e rari (con quelli che dipendono da loro), e quanti rari sono in uso. */
export function splitFields(t: Pick<TemplateDef, 'params'>, params: P): { main: ParamDef[]; rare: ParamDef[]; used: number } {
  const seen = t.params.filter((d) => !d.showIf || d.showIf(params));
  const plain = { ...params };
  for (const d of t.params) if (isRareField(d)) plain[d.key] = d.def;
  const rare = seen.filter((d) => isRareField(d) || (d.showIf && !d.showIf(plain)));
  return { main: seen.filter((d) => !rare.includes(d)), rare, used: rare.filter((d) => isRareField(d) && params[d.key] !== d.def).length };
}

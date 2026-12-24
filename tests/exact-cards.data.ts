// Le carte personalizzate che prima l'EDITOR sapeva fare solo in forma semplificata (X01–X21, con X22 che serve a X16)
// o non sapeva fare affatto (X23–X31), scritte con i suoi effetti.
// Il commento sopra ogni carta è quello che deve fare, parola per parola.
import type { CardDef, EffectSpec } from '../src/engine/types';
import { mk } from './helpers';

const e = (template: string, params: Record<string, number | string> = {}, extra: Partial<EffectSpec> = {}): EffectSpec => ({ template, params, ...extra });
const act = { on: 'activate' };
const event = (code: string, cost: number, effects: EffectSpec[]): CardDef => ({ ...mk(code, cost, 0, effects), kind: 'event' });

export const EXACT: CardDef[] = [
  // All'arrivo: elimina una carta non ancora rivelata in questo rione.
  mk('X01', 3, 3, [e('kill_pending', { side: 'any', where: 'here' })]),
  // All'arrivo: esilia la carta più a destra della tua mano per copiarne il testo.
  mk('X02', 3, 3, [e('exile_hand', { which: 'last', side: 'own' }), e('copy_fx', { source: 'prev_unit', mode: 'text' }, { link: 'then' })]),
  // Attiva: si sposta in un altro rione; se l'avversario lì ha due carte, porta lì una carta avversaria del rione di partenza.
  mk('X03', 2, 2, [
    e('move_self', { dest: 'choose' }, act),
    e('move_foe', { target: 'foe_random_back', dest: 'here', cond: 'count_cmp', qk: 'foe_here', qc: 'eq', qn: 2 }, { ...act, link: 'then' }),
  ]),
  // All'arrivo: si unisce a una carta qui. Il turno dopo elimina quella carta, poi torna in mano con la sua Influenza; costa 1 in più.
  mk('X04', 0, 0, [
    e('fuse_into', { target: 'any_choose_here', text: 'no' }),
    e('eliminate', { target: 'event_unit' }, { on: 'self_fused', delay: 1 }),
    e('self_to_hand', { pm: 'from_prev_pres', costMod: 1 }, { on: 'self_fused', delay: 1, link: 'then' }),
  ]),
  // Quando viene eliminata si rigenera in un altro rione, poi copia il testo di chi l'ha eliminata come se fosse appena svelato.
  mk('X05', 3, 2, [e('self_revive', { where: 'other', pm: 'same', then: 'copy' }, { on: 'self_eliminated' })]),
  // Inizio partita: ottiene un'abilità a caso. Lo rifà quando sta perdendo il suo rione.
  mk('X06', 3, 5, [e('gain_ability', { ab: 'any' }, { on: 'gameStart' }), e('gain_ability', { ab: 'any', cond: 'losing_here' }, { on: 'endTurn' })]),
  // All'arrivo: scegli una carta. Se è tua fa scattare la sua «Attiva» senza consumarla; se è avversaria la porta qui.
  mk('X07', 3, 3, [
    e('pick_card', { target: 'any_choose_any' }),
    e('activate_others', { scope: 'prev_unit', cond: 'prev_own' }, { link: 'then' }),
    e('move_foe', { target: 'prev_unit', dest: 'here', cond: 'prev_foe' }, { link: 'also' }),
  ]),
  // All'arrivo: +6 se stai perdendo qui. La prima volta che sta per essere eliminata resta in gioco e ottiene +5.
  mk('X08', 5, 7, [e('give', { target: 'self', amount: 6, cond: 'losing_here' }), e('survive', { n: 1, gain: 5 })]),
  // Spostabile. Attiva: −1 a tutte le carte avversarie nel rione da cui si è spostata.
  mk('X09', 4, 7, [e('movable', { mode: 'once' }), e('take', { target: 'foe_all_back', amount: 1 }, act)]),
  // Obiettivo: riempi un rione 3 volte. Poi, All'arrivo: +1 alle tue carte in mano e in gioco.
  mk('X10', 3, 2, [
    e('objective', { goal: 'fills_n', n: 3, reward: 'none' }),
    e('hand_boost', { which: 'all', amount: 1 }, { after: 'objective' }),
    e('give', { target: 'own_all', amount: 1 }, { after: 'objective' }),
    e('give', { target: 'self', amount: 1 }, { after: 'objective' }),
  ]),
  // Se ha più Influenza di quella scritta: le carte create costano 1 in meno e hanno +1.
  mk('X11', 3, 4, [
    e('o_cost', { side: 'own', delta: -1, scope: 'all', cf: 'created', cond: 'self_boosted' }),
    e('o_buff', { scope: 'all', amount: 1, filter: 'created', cond: 'self_boosted' }),
  ]),
  // La tua prima carta qui diventa GIGANTE: raddoppia Influenza ed effetto, e fa scattare il suo All'arrivo.
  event('X12', 4, [e('grow_large', { target: 'own_first_here', dbl: 'yes', dfx: 'yes', arr: 'yes' })]),
  // GIGANTE. All'arrivo: aggiunge X15 alla tua mano.
  mk('X13', 4, 12, [e('large'), e('create', { n: 1, to: 'own', filter: 'card', code: 'X15' })]),
  // A fine turno: elimina una carta qui con meno Influenza di questa. Se non può, +3 e si sposta in un altro rione.
  mk('X14', 3, 2, [
    e('eliminate', { target: 'any_random_here', weaker: 'yes' }, { on: 'endTurn' }),
    e('give', { target: 'self', amount: 3 }, { on: 'endTurn', link: 'else' }),
    e('move_self', { dest: 'random' }, { on: 'endTurn', link: 'also' }),
  ]),
  // Evento: elimina 2 tue carte qui, poi la carta avversaria più forte qui; a un'altra tua carta qui dà l'Influenza di X13.
  event('X15', 4, [
    e('eliminate', { target: 'own_random_here', tk: 2 }),
    e('eliminate', { target: 'foe_strongest_here' }),
    e('give', { target: 'own_random_here', amtOf: 'card', amtCard: 'X13' }),
  ]),
  // Attiva: si unisce a un'altra tua carta con 3 Influenza o meno e le dà il testo di X22.
  mk('X16', 2, 1, [e('fuse_into', { target: 'own_choose_any', tf: 'pres_le', tn: 3, text: 'card', code: 'X22' }, act)]),
  // Quando una carta creata entra dalla tua parte: +1 a questa e, se possibile, alla carta che l'ha creata.
  mk('X17', 2, 2, [e('give', { target: 'self', amount: 1 }, { on: 'own_created_in' }), e('give', { target: 'event_creator', amount: 1 }, { on: 'own_created_in', link: 'also' })]),
  // Nessun effetto di una carta o di un rione può vederla, sceglierla o cambiarla.
  mk('X18', 1, 3, [e('untouchable')]),
  // Quando perde Influenza, con Ritardo (1): toglie altrettanto a una carta avversaria qui.
  mk('X19', 1, 2, [e('take', { target: 'foe_random_here', amtOf: 'ev_amount' }, { on: 'self_lost', delay: 1 })]),
  // Quando viene eliminata, con Ritardo (1): si rigenera in un rione a caso col doppio dell'Influenza, poi usa un «All'arrivo» a caso.
  mk('X20', 2, 3, [e('self_revive', { where: 'random', pm: 'double_had', then: 'random' }, { on: 'self_eliminated', delay: 1 })]),
  // Ritardo (1): si sposta nel rione col totale più basso e raddoppia OGNI carta con l'Influenza più bassa lì.
  mk('X21', 3, 3, [
    e('move_self', { dest: 'lowest_total' }, { on: 'delay', delay: 1 }),
    e('double', { target: 'all_here_self', tf: 'low_pres', mode: 'double' }, { on: 'delay', delay: 1, link: 'also' }),
  ]),
  // Il testo che X16 dà alla carta a cui si unisce. Obiettivo: questa carta ha almeno 5 Influenza → la raddoppia.
  mk('X22', 1, 1, [e('objective', { goal: 'self_pres_n', n: 5, reward: 'self_double' })]),
  // A inizio turno: aggiunge X24 alla tua mano. Obiettivo: 3 carte avversarie contrassegnate → aggiunge X25 qui.
  mk('X23', 2, 3, [
    e('create', { n: 1, to: 'own', filter: 'card', code: 'X24' }, { on: 'startTurn' }),
    e('objective', { goal: 'marked_n', n: 3, reward: 'add_here', code: 'X25' }),
  ]),
  // Evento: contrassegna la carta avversaria più economica qui. Una carta non si contrassegna due volte.
  event('X24', 0, [e('mark_card', { target: 'foe_cheapest_here' })]),
  // Evento: toglie il testo a tutte le carte contrassegnate fino al turno successivo.
  event('X25', 0, [e('silence', { target: 'all_any', tf: 'marked', span: 'next' })]),
  // All'arrivo: sostituisce l'Imprevisto di questo rione con il Vesuvio.
  mk('X26', 5, 8, [e('threat_change', { mode: 'pick', tid: 'T19', where: 'here' })]),
  // Attiva: nei turni dispari il rione di sinistra diventa Rovine; nei turni pari lo diventa quello di destra.
  mk('X27', 4, 7, [
    e('threat_change', { mode: 'pick', tid: 'T20', where: 'zone0', cond: 'turn_odd' }, act),
    e('threat_change', { mode: 'pick', tid: 'T20', where: 'zone2', cond: 'turn_even' }, { ...act, link: 'else' }),
  ]),
  // Se un'altra tua carta qui sta per essere eliminata, elimina questa al suo posto. Quando viene eliminata torna in mano (una volta sola).
  mk('X28', 1, 3, [e('stand_in', { scope: 'here' }), e('self_to_hand', { pm: 'card' }, { on: 'self_eliminated', limit: 'game' })]),
  // Sempre: +3 per ogni «Attiva» usato in questa partita.
  mk('X29', 6, 8, [e('o_per', { count: 'acts_all', amount: 3 })]),
  // Inizio partita: si esilia e mette nel tuo mazzo una carta a caso. Giocate quella e altre 3 carte create, torna in gioco in un rione a caso.
  mk('X30', 2, 8, [e('gs_quest', { rs: 'all', n: 3 })]),
  // Dà Ritardo (2) alla prossima carta con un «All'arrivo» che viene giocata.
  mk('X31', 1, 4, [e('next_card', { who: 'any', mode: 'delay_arrive', wait: 2, scope: 'anywhere', span: 'next', nf: 'arrive' })]),
];

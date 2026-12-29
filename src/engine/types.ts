// Tipi del motore di regole. Lo stato (State) è un oggetto semplice, clonabile con structuredClone.
// Gli effetti compilati stanno fuori dallo stato, nel database della partita (Db).

export type Side = 0 | 1;

export const ABILITIES = [
  'str', 'spd', 'res', // Corpo
  'int', 'wil', 'per', // Mente
  'luk', 'mag', 'psy', // Arcano
  'cmb', 'tec', 'stl', // Mestiere
] as const;
export type Ability = (typeof ABILITIES)[number];

export const FAMILIES = ['body', 'mind', 'arcane', 'craft'] as const;
export type Family = (typeof FAMILIES)[number];

export const FAMILY_ABILITIES: Record<Family, readonly Ability[]> = {
  body: ['str', 'spd', 'res'],
  mind: ['int', 'wil', 'per'],
  arcane: ['luk', 'mag', 'psy'],
  craft: ['cmb', 'tec', 'stl'],
};

export type Faction = 'hero' | 'villain' | 'neutral';
export type Rarity = 1 | 2 | 3 | 4 | 5;

/** Come un effetto si lega a quello prima. */
export type Link = 'then' | 'else' | 'or' | 'orf' | 'rand' | 'turn' | 'also';

/** Un effetto come lo salva l'EDITOR: modello + parametri (+ momento alternativo, + «solo dopo l'obiettivo»). */
export interface EffectSpec {
  template: string;
  params: Record<string, number | string>;
  /** Per i modelli d'azione: in che momento scatta (default: all'arrivo). */
  on?: string;
  /** Per on = 'activate': costo in Dadi. */
  onCost?: number;
  /** Per on = 'activate': si può usare ogni turno invece che una volta per partita. */
  onEach?: boolean;
  /** Per on = 'hidden': quando agisce (es. 'own_elim') e dove deve essere la carta: 'hand', 'deck' o 'both'. */
  hw?: string;
  hp?: string;
  /** Per le reazioni: scatta solo se la carta dell'evento passa questo filtro (es. 'cost_le'). */
  ef?: string;
  /** Il numero N del filtro sull'evento. */
  en?: number;
  /** La carta del filtro sull'evento, per «con il nome di…» e «della stessa squadra di…». */
  ec?: string;
  /** Il secondo filtro sulla carta dell'evento, con il suo numero e la sua carta: deve passarli tutti e due. */
  ef2?: string;
  en2?: number;
  ec2?: string;
  /** Per le reazioni a una carta qualsiasi: solo le tue o solo quelle avversarie. */
  es?: 'own' | 'foe';
  /** Per le reazioni a una carta: solo qui, in un altro rione o in un rione vicino. */
  ew?: 'here' | 'else' | 'near';
  after?: 'objective';
  /**
   * Legame con l'effetto prima (stesso momento): «then» = se lo fai, «else» = altrimenti,
   * «or» = oppure (chi gioca la carta sceglie quale dei due; «orf»: lo sceglie l'avversario), «also» = nella stessa situazione dell'effetto prima.
   */
  link?: Link;
  /**
   * Fin dove arriva il legame. Un'alternativa («oppure»): «all» = al posto di tutto quello che c'è prima, «one» = solo
   * dell'effetto prima. Un passo dopo una scelta: «in» = solo se si fa l'ultima alternativa (senza: in ogni caso).
   */
  lk?: 'one' | 'all' | 'in';
  /** Per le reazioni: al massimo una volta per turno o per partita (o 2, 3… volte). */
  limit?: Limit;
  /** Per le reazioni: ogni N volte che scatta, il suo numero principale cresce di 1 («dopo N volte migliora»). */
  grow?: number;
  /**
   * «Ritardo (N)»: l'effetto scatta alla fine del turno in cui si completano N turni interi. Con on = 'delay' si conta
   * dall'arrivo della carta; con una reazione o con «Attiva» si conta da quando scatta quella.
   */
  delay?: number;
}

/** «Quante volte» può scattare un effetto: una (o N) per turno, una (o N) per partita. */
export type Limit = 'turn' | 'turn2' | 'turn3' | 'game' | 'game2' | 'game3' | 'game4' | 'game5';

export interface CardDef {
  code: string;
  name: string;
  epithet: string;
  faction: Faction;
  rarity: Rarity;
  family: Family;
  /** Le abilità in cui la carta eccelle: +1 Influenza per ognuna che l'Imprevisto del suo rione chiede. La prima è la principale. */
  talents: Ability[];
  cost: number;
  presence: number;
  effects: EffectSpec[];
  lore: string;
  /** La squadra (facoltativa): un nome che più carte possono avere in comune, per i filtri «della stessa squadra di…». */
  team?: string;
  /** «event»: un Evento. Quando lo giochi fa il suo effetto nel rione scelto e va negli scarti: niente posto, niente Influenza. */
  kind?: 'event';
  /** La forma successiva (facoltativa): il codice della carta in cui si trasforma con gli effetti «forma successiva». */
  next?: string;
  /**
   * Fuori dai mazzi e dalle carte a caso (solo per quelle create): «effect» arriva solo con un effetto che la indica
   * (o la sua squadra); «draft» è ancora da finire; «new» non è mai stata salvata.
   */
  only?: 'effect' | 'draft' | 'new';
}

export interface Threat {
  id: string;
  name: string;
  place: string;
  abilities: Ability[];
  /** Regole del rione, attive da quando l'Imprevisto si scopre (vedi effects/threats.ts). */
  effects?: ThreatEffectSpec[];
  /** Speciale: non esce mai a caso, arriva solo con l'effetto di una carta. */
  special?: boolean;
}

/** Un effetto di un Imprevisto come lo salva l'EDITOR: modello + parametri. */
export interface ThreatEffectSpec {
  template: string;
  params: Record<string, number | string>;
}

/** Gli effetti di un Imprevisto compilati: valgono per tutti e due i giocatori, nel suo rione. */
export interface ThreatFx {
  /** Influenza in più o in meno per una carta del rione (come un «Sempre»). */
  pres?(g: G, zone: number, u: Unit): number;
  /** In più sul totale del rione di un giocatore. */
  total?(g: G, zone: number, side: Side): number;
  /** Chi vince il rione in caso di parità (null: nessuno). */
  tie?(g: G, zone: number): Side | null;
  /** Regole del rione: lo vince chi ha meno Influenza; vale come 2 rioni. */
  rules?: ('low' | 'double')[];
  /** L'affinità qui vale ×N (0: non conta). */
  affinityMult?: number;
  /** Costo in più o in meno per giocare qui una carta. */
  cost?(g: G, zone: number, side: Side, code: string): number;
  /** Non si può giocare qui questa carta. */
  blocked?(g: G, zone: number, side: Side, code: string): boolean;
  /** Le carte qui non si spostano, né entrano spostate. */
  pins?: boolean;
  /** Dopo questo turno nessuno può abbandonare la partita. */
  noQuit?: number;
  /** Quando si scopre (al suo turno). */
  revealed?(g: G, zone: number): void;
  endTurn?(g: G, zone: number): void;
  /** A inizio turno, dal turno dopo quello in cui si è scoperto. */
  startTurn?(g: G, zone: number): void;
  /** Una carta arriva qui (played: giocata dalla mano). */
  arrive?(g: G, zone: number, u: Unit, played: boolean): void;
  /** Una carta si è spostata qui. */
  moved?(g: G, zone: number, u: Unit): void;
  /** Una carta che era qui è stata eliminata (u non è più in gioco). */
  eliminated?(g: G, zone: number, u: Unit): void;
}

export interface Unit {
  uid: number;
  /** null per le pedine. */
  code: string | null;
  name: string;
  owner: Side;
  side: Side;
  zone: number;
  /** Presenza scritta (o nuova Presenza scritta dopo una trasformazione). */
  base: number;
  /** Bonus permanenti. */
  bonus: number;
  order: number;
  arrivedTurn: number;
  silenced: boolean;
  costMod: number;
  /** Contatori dell'istanza (attivazioni usate, carte pescate da quando è in gioco, ecc.). */
  data: Record<string, number>;
  /**
   * Carte di cui ha anche il testo (copiato o preso con una fusione). Con un prefisso solo una parte: «S:» i «Sempre»,
   * «E:» gli «A fine turno», «A:» l'«All'arrivo», «I:» gli «A inizio turno», «O:» l'Obiettivo, «V:» l'«Attiva»;
   * «D:» è il suo stesso testo una seconda volta (effetto raddoppiato).
   */
  extra?: string[];
  /** Il testo che ha al posto del suo: quello di questa carta. */
  text?: string;
  /** Influenza (o altro, vedi `Held.k`) data o tolta da un'altra carta «finché…»: conta solo mentre quella è in gioco e la condizione è vera. */
  held?: Held[];
}

/** Un effetto a condizione: chi lo dà (uid), quanto, e la condizione vista da chi lo dà («always»: basta che sia in gioco). */
export interface Held {
  by: number;
  n: number;
  c: string;
  /**
   * Che cosa dà: senza, Influenza. «mute» resta senza effetto, «move» Spostabile, «tal:str» il talento (n −1: lo toglie),
   * «safe:eliminate:foe» protetta da quelle cose (per colpa di chi), «cost» il Costo di una carta in mano, «shut» un rione chiuso.
   */
  k?: string;
  /** Vale fino alla fine di questo turno, senza guardare chi lo dà né una condizione. */
  until?: number;
}

export interface HandCard {
  hid: number;
  code: string;
  costMod: number;
  presMod: number;
  drawnTurn: number;
  /** Veleno: Influenza persa a ogni fine turno finché resta in mano. */
  poison?: number;
  /** Condanna: se a fine di questo turno è ancora in mano, viene scartata. */
  doomTurn?: number;
  /** Temporanea: se a fine di questo turno è ancora in mano, esce dal gioco (esiliata). */
  tempTurn?: number;
  /** Marchio: carte avversarie (uid) che raddoppiano la loro Influenza quando questa carta viene giocata. */
  brandBy?: number[];
  /** Doppio: giocata, i suoi «Sempre» contano doppio. */
  doubled?: boolean;
  /** Carta creata durante la partita (non era in nessuno dei due mazzi iniziali). */
  created?: boolean;
  /** Bloccata: non si può giocare in questo turno. */
  lockedTurn?: number;
  /** Pescata (o arrivata in mano) mentre il turno si risolveva: la si gioca solo dal turno dopo. */
  lateDraw?: boolean;
  /** Costo cambiato solo per un po': d in più o in meno dal turno from al turno until (inclusi). */
  tmpCost?: { d: number; from: number; until: number }[];
  /** Senza effetto: ha perso l'effetto mentre era in mano (entra in gioco senza effetto). */
  muted?: boolean;
  /** Il testo che ha al posto del suo (anche quando viene giocata): quello di questa carta. */
  textOf?: string;
  /** Azioni da rifare quando viene giocata (arrivano dal mazzo). */
  chain?: Chain[];
  /** Segnata da queste carte (codici) quando era nel mazzo: «trasforma le carte segnate». */
  mk?: string[];
  /** Pescata come uno dei «primi N personaggi che peschi» di questa carta (codice). */
  tag?: string;
  /** Testi in più che avrà quando entra in gioco (come `extra` di una carta in gioco). */
  extra?: string[];
  /** La carta in gioco (uid) che l'ha creata. */
  by?: number;
  /** Gli effetti «una volta per partita» che aveva già usato quando era in gioco. */
  lim?: Record<string, number>;
  /** Costo in più o in meno «finché…» (vedi `Held`). */
  held?: Held[];
}

/** Giocate obbligate (segno `force`): a caso, almeno una carta, prima carta in un altro rione. */
/** Un conteggio «Ritardo (N)» in corso: alla fine del turno `at` scatta l'effetto. Ogni avvio ne crea uno suo. */
export interface Delay {
  /** La carta in gioco che lo aspetta. */
  uid: number;
  /** Quale effetto: «codice:indice» nel testo della carta, oppure «@arrive:codice» (il suo «All'arrivo», rimandato da un'altra carta). */
  k: string;
  n: number;
  /** Il turno alla cui fine scatta. */
  at: number;
  /** Il fatto che l'ha fatto partire (la carta, quanta Influenza…), con le carte com'erano. */
  ev?: Ev;
  /** La carta com'era, se quando è partito aveva già lasciato il gioco («Quando viene eliminata»). */
  gone?: Unit;
}
/** Una carta giocata prima nello stesso turno: il suo codice e il rione. */
export interface PlanStep {
  code: string;
  zone: number;
  /** È una carta creata da un effetto (per «Le carte create costano 1 in meno»). */
  created?: boolean;
}

export type ForceMode = 'random' | 'must' | 'elsewhere' | 'bot' | 'first' | 'here';

export type MarkKind = 'cost' | 'no_play' | 'next_card' | 'reveal_first' | 'force' | 'see_first' | 'move_into';

export interface Mark {
  kind: MarkKind;
  /** Lato a cui si applica. null = entrambi. */
  side: Side | null;
  /** Rione; undefined = ovunque. */
  zone?: number;
  /** Primo turno in cui vale. */
  from: number;
  /** Ultimo turno in cui vale (incluso). */
  until: number;
  amount?: number;
  mode?: string;
  maxCost?: number;
  /** no_play «finché…»: chi lo chiude (uid) e la sua condizione. */
  by?: number;
  c?: string;
  /** Quante carte colpisce ancora (next_card); undefined = tutte nel periodo. */
  uses?: number;
  source?: number;
  /** next_card: vale solo per le carte che passano questo filtro (es. 'cost_ge') e il suo N. */
  filter?: string;
  fn?: number;
}

export interface Seen {
  turn: number;
  text: string;
  codes?: string[];
}

/** «I primi N personaggi che peschi sono segnati»: quando li hai giocati tutti, si uniscono in questa carta. */
export interface DrawTag {
  code: string;
  need: number;
  drawn: number;
  played: number;
  uids: number[];
}

/** «Quando hai giocato quella carta e altre N carte create, torna in gioco»: il compito di una carta esiliata a inizio partita. */
export interface Quest {
  /** La carta esiliata che aspetta. */
  code: string;
  /** La carta a caso che ha messo nel mazzo, e se l'hai già giocata. */
  key: string;
  done: boolean;
  /** Altre carte create da giocare, e quante ne hai giocate. */
  need: number;
  n: number;
  /** Quando torna fa scattare il suo «All'arrivo». */
  arrive?: boolean;
}

export interface SideState {
  /** Quante volte ha usato un effetto «Attiva» in questa partita. */
  actsUsed?: number;
  /** I compiti delle sue carte esiliate a inizio partita. */
  quests?: Quest[];
  /** Le carte già svelate in questo turno (per «la N-esima carta che giochi»). */
  revealN?: number;
  /** «In questo turno i tuoi effetti A fine turno scattano due volte»: il turno. */
  endTwice?: number;
  /** Colpi caricati, per codice della carta che li carica. */
  charges?: Record<string, number>;
  /** L'araldo di una carta (codice → uid della carta in gioco; -1: il prossimo personaggio che giochi). */
  heraldFor?: Record<string, number>;
  /** «I primi N personaggi che peschi»: le carte che li aspettano. */
  tags?: DrawTag[];
  deck: string[];
  hand: HandCard[];
  eliminated: string[];
  discard: string[];
  exiled: string[];
  charge: number;
  spent: number;
  leftover: number;
  chargePerm: number;
  chargeNext: Record<number, number>;
  objDone: string[];
  seen: Seen[];
  drawn: number;
  discarded: number;
  returned: number;
  foesEliminated: number;
  playedZones: number[];
  playedCodes: string[];
  /** Carte create messe nel mazzo: quando le peschi sono «create». */
  createdDeck: string[];
  /** Chi ha creato quelle carte (codice → uid delle carte che le hanno messe nel mazzo, dalla prima). */
  createdBy?: Record<string, number[]>;
  /** Quante volte hai riempito tutti i tuoi posti in un rione. */
  fills?: number;
  /** Carte create che hai giocato in questa partita. */
  createdPlayed: number;
  /** L'ultimo turno in cui hai giocato una carta creata. */
  createdTurn?: number;
  /** Per gli obiettivi: carte giocate dalla mano in tutta la partita, quelle con un «All'arrivo», Costo totale delle carte create giocate. */
  playedTotal?: number;
  playedArrive?: number;
  createdCost?: number;
  /** Turni di fila chiusi con Dadi avanzati; turni in cui hai speso tutti i Dadi. */
  leftoverStreak?: number;
  spentAllTurns?: number;
  /** L'ultimo turno chiuso dopo aver speso tutti i Dadi. */
  spentAllLast?: number;
  /** I turni iniziati mentre conducevi più rioni dell'avversario. */
  ledStarts?: number;
  /** I rioni segnati dalle carte (codice → rione), per la meta «condurre il rione segnato». */
  flags?: Record<string, number>;
  /** Quante volte i prossimi Dadi in più di inizio turno vanno persi. */
  cancelBonus?: number;
  /** Influenza tolta in tutto alle carte avversarie. */
  inflicted?: number;
  /** Eventi giocati in tutta la partita. */
  eventsPlayed?: number;
  /** Carte giocate e Dadi avanzati nel turno prima. */
  playedLast?: number;
  leftoverLast?: number;
  /** Turni chiusi con Dadi avanzati (anche non di fila); turni in cui hai giocato almeno 2 carte. */
  leftoverTurns?: number;
  turns2?: number;
  /** Volte che una tua carta è stata spostata, da chiunque; ultimo turno in cui ne hai spostata una tu. */
  movedCount?: number;
  movedByMeTurn?: number;
  /** Le tue carte (uid) che si sono spostate almeno una volta, da chiunque: ognuna conta una volta sola. */
  movedUids?: number[];
  /** Rioni dove è stata eliminata una tua carta. */
  elimZones?: number[];
  /** L'ultima carta giocata dalla mano (dopo il suo «All'arrivo»: durante l'arrivo è ancora quella di prima). */
  lastPlayed?: string;
  /** Tue carte che hanno rubato Influenza («u» + uid in gioco, «c» + codice fuori dal tabellone). */
  stealers?: string[];
  /** Quando sono scattati gli effetti «Dalla mano o dal mazzo» con un limite (carta ed effetto → turno). */
  offLim?: Record<string, number>;
  /** L'ultimo turno in cui ha scartato e in quanti turni ha scartato. */
  discardTurn?: number;
  discardTurns?: number;
  /** Le ultime carte finite fra le eliminate o negli scarti, con il turno: per «l'ultima» e «da poco». */
  gone?: { c: string; t: number }[];
  /**
   * Modifiche alle carte ancora nel mazzo (Costo e Influenza), per codice: la k-esima copia dall'alto
   * ha la k-esima modifica. Quando la carta esce dal mazzo la modifica va con lei.
   */
  deckMods?: Record<string, DeckMod[]>;
  /** Carte «Spostabili» giocate dalla mano in tutta la partita. */
  movablePlayed?: number;
  /** Le carte della mano iniziale (dopo le pescate di inizio partita). */
  opening?: string[];
  /** Il mazzo con cui è cominciata la partita (per «una copia del mazzo iniziale»). */
  startDeck?: string[];
  /** Carte che si pescano a un turno preciso e non prima (codice → turno). */
  pinned?: Record<string, number>;
  /** L'ultimo turno in cui una tua carta si è unita con un'altra. */
  fusedTurn?: number;
}

export interface DeckMod {
  c: number;
  p: number;
  /** Il testo al posto del suo: il codice di un'altra carta, oppure '' (nessun testo). */
  t?: string;
  /** Azioni da rifare quando questa carta viene giocata (es. «quando la giochi, ripete questo effetto»). */
  ch?: Chain[];
  /** Segnata da queste carte (codici): «trasforma le carte segnate». */
  mk?: string[];
  /** Testi in più (come `extra` di una carta in gioco). */
  x?: string[];
}

/** Un'azione legata a una carta del mazzo o della mano: si rifà quando la carta viene giocata. */
export interface Chain {
  tid: string;
  p: Record<string, unknown>;
}

export interface LogLine {
  turn: number;
  text: string;
  /** uid citati nel testo come {0}, {1}…: il client mostra «carta coperta» se non li vede. */
  refs?: { uid: number; name: string }[];
  side?: Side;
}

export interface ZoneSlot {
  destroyed: boolean;
  silenced: boolean;
  /** Effetti dell'Imprevisto già usati («una volta per turno»): «turno:lato». */
  used?: string[];
  /** Totali fermati da un effetto («resta fermo»): per lato, il valore che conta da lì in poi. */
  frozen?: (number | null)[];
}

export interface Result {
  winner: Side | null;
  zones: (Side | null)[];
  totals: number[][];
  sum: [number, number];
  reason: 'zones' | 'total' | 'draw';
  /** Quanto vale ogni rione, solo se qualcuno vale doppio. */
  worth?: number[];
  /** I rioni vinti da chi aveva meno Influenza, solo se ce n'è almeno uno. */
  low?: boolean[];
}

export interface State {
  turn: number;
  lastTurn: number;
  /** Chi conduceva ogni rione all'ultimo controllo: c'è solo se una carta reagisce a chi passa in testa. */
  leads?: (Side | null)[];
  threats: Threat[];
  revealed: boolean[];
  peeked: [boolean[], boolean[]];
  reserve: Threat[];
  pool: string[];
  zones: ZoneSlot[];
  units: Unit[];
  sides: [SideState, SideState];
  marks: Mark[];
  /** I conteggi «Ritardo (N)» in corso, dal primo partito. */
  delays?: Delay[];
  rng: number;
  nextId: number;
  /** Influenza tolta in tutto alle carte in gioco, tue e avversarie. */
  lostAll?: number;
  nextOrder: number;
  log: LogLine[];
  phase: 'plan' | 'over';
  result: Result | null;
  firstThisTurn: Side | null;
  /** Turni in cui è stata spostata almeno una carta. */
  movedTurns?: number[];
  /** Solo per lo svelamento: l'Evento appena giocato, da mostrare nel suo rione. */
  showEvent?: { side: Side; zone: number; code: string };
}

export interface Play {
  hid: number;
  zone: number;
}

/** Uno spostamento deciso dal giocatore durante il turno (carte «Spostabili»). */
export interface Move {
  uid: number;
  zone: number;
}

// ---------- Eventi ----------

export type EvType =
  | 'arrived'
  | 'arrive_effect'
  | 'eliminated'
  | 'exiled'
  | 'moved'
  | 'left'
  | 'returned'
  | 'lost'
  | 'gained'
  | 'discarded'
  | 'side_changed'
  | 'transformed'
  | 'activated'
  | 'shuffled'
  | 'hand_added'
  | 'silenced'
  | 'drawn'
  /** Solo per le carte in mano o nel mazzo: inizio e fine del turno, fine della partita. */
  | 'turn_start'
  | 'turn_end'
  | 'game_end'
  /** Una carta toccata da un effetto senza altri eventi (es. nel mazzo): conta per «se lo fai». */
  | 'touched'
  /** Uno Scudo ha assorbito una perdita: la carta non ha perso niente. */
  | 'shielded'
  /** Un Evento giocato (o messo in gioco da un effetto), dopo il suo effetto. */
  | 'event_played'
  /** Due carte si uniscono: unit è quella che resta, other quella che si unisce a lei. */
  | 'fused'
  /** Il testo di una carta in gioco è cambiato (sostituito, tolto o con un testo in più): lo sente solo il suo testo stampato. */
  | 'text_changed'
  /** Una carta ha lanciato un dado: amount è il risultato che conta. */
  | 'rolled'
  /** Si è scoperto l'Imprevisto di un rione (zone), all'inizio di un turno. */
  | 'threat_revealed'
  /** È cambiato chi conduce un rione (zone): side è chi lo conduce adesso (nessuno, se è pari), was chi lo conduceva prima. */
  | 'lead'
  /** Un giocatore (side) ha completato l'obiettivo di una carta (code; unit se è in gioco). */
  | 'objective';

export interface Ev {
  type: EvType;
  unit?: Unit;
  side?: Side;
  zone?: number;
  from?: number;
  to?: number;
  by?: Side | null;
  amount?: number;
  code?: string;
  start?: boolean;
  /** true se la carta è stata giocata dalla mano (non creata o messa in gioco da un effetto). */
  played?: boolean;
  fromWhere?: 'hand' | 'deck';
  /** L'Influenza della carta in quel momento (eliminata, scartata, pescata). */
  pres?: number;
  /** L'altra carta dell'evento (la carta che si unisce). */
  other?: Unit;
  /** Una carta in mano (hid) o nel mazzo (index) che guadagna Influenza. */
  hid?: number;
  index?: number;
  /** La carta il cui effetto ha causato l'evento (per «la carta che l'ha eliminata»). */
  src?: Actor;
  /** Eliminata prima di essere svelata: non è mai entrata in gioco. */
  unveiled?: boolean;
  /** Per «lead»: chi conduceva il rione prima. */
  was?: Side | null;
}

/** La carta il cui effetto si sta svolgendo (uid −1: un Imprevisto; −2: una carta che non è in gioco). */
export interface Actor {
  uid: number;
  code: string | null;
}

// ---------- Effetti compilati ----------

/** Un effetto con «Ritardo (N)» di una carta. */
export interface DelayPart {
  k: string;
  n: number;
  /** Il conteggio parte da solo quando la carta è in gioco (altrimenti lo avvia una reazione o l'«Attiva»). */
  auto: boolean;
  /** Che cosa farà, per i giocatori. */
  body(): string;
  /** Con «solo dopo l'obiettivo»: il conteggio può partire? */
  ready?(g: G, self: Unit): boolean;
  run(g: G, self: Unit, ev?: Ev): void;
}

export type GuardAction = 'eliminate' | 'exile' | 'move' | 'control' | 'silence';

/** Le regole fisse di una carta: niente da fare, valgono e basta (anche a condizione, vedi flagsNow). */
export type FlagRules = Pick<ZoneEffect, 'nullifies' | 'capOpponents' | 'doublesOngoing' | 'doublesArrive' | 'survive' | 'standIn' | 'untouchable'>;

export interface ZoneEffect {
  arrive?(g: G, self: Unit): void;
  ongoing?(g: G, self: Unit, add: (target: Unit, delta: number) => void): void;
  /** «Ha tutti i Sempre di…»: i codici delle carte di cui ha anche gli effetti «Sempre», adesso. */
  borrows?(g: G, self: Unit): string[];
  endTurn?(g: G, self: Unit): void;
  startTurn?(g: G, self: Unit): void;
  activate?(g: G, self: Unit): void;
  canActivate?(g: G, self: Unit): boolean;
  activateCost?: number;
  activateEachTurn?: boolean;
  react?(g: G, self: Unit, ev: Ev): void;
  /** Gli effetti con «Ritardo (N)». */
  delayed?: DelayPart[];
  gameStart?(g: G, side: Side, code: string): void;
  drawn?(g: G, side: Side, hc: HandCard): void;
  /** «Dalla mano o dal mazzo»: la carta sente gli eventi mentre è in mano (hc) o nel mazzo (index). */
  hidden?(g: G, side: Side, code: string, where: 'hand' | 'deck', ev: Ev, ref: { hc?: HandCard; index?: number }): void;
  gameEnd?(g: G, self: Unit): void;
  discarded?(g: G, side: Side, code: string, from: 'hand' | 'deck'): void;
  objective?: {
    done(g: G, side: Side, code: string, unit: Unit | null): boolean;
    reward(g: G, side: Side, code: string, unit: Unit | null): void;
  };
  /** Altri Obiettivi, arrivati con il testo di altre carte: ognuno vale una volta per la carta in gioco. */
  moreObjectives?: NonNullable<ZoneEffect['objective']>[];
  /** Gli effetti «All'arrivo» legati a «solo dopo l'obiettivo». */
  onObjective?(g: G, self: Unit): void;
  playSelf?(g: G, side: Side, zone: number, code: string): boolean;
  handCost?(g: G, side: Side, hc: HandCard): number;
  guardLoss?(g: G, self: Unit, target: Unit, delta: number, by: Side | null): number;
  guard?(g: G, self: Unit, action: GuardAction, target: Unit, by: Side | null): boolean;
  /**
   * `before`: le carte giocate prima di questa nello stesso turno (per «solo la prima carta così di ogni turno»);
   * `hc`: la carta in mano, se si conosce (per «le carte create»).
   */
  playRule?(g: G, self: Unit, side: Side, zone: number, code: string, before?: PlanStep[], hc?: HandCard): { blocked?: boolean; costDelta?: number; costFloor?: boolean; costCeil?: boolean } | null;
  /** Le carte di quel lato non possono entrare in gioco in quel rione se non giocate dalla mano (niente pedine né evocazioni). */
  blocksEnter?(g: G, self: Unit, side: Side, zone: number): boolean;
  /** Quella carta non può essere spostata, da nessuno. */
  pins?(g: G, self: Unit, unit: Unit): boolean;
  zoneBonus?(g: G, self: Unit, add: (zone: number, side: Side, delta: number) => void): void;
  zoneScale?(g: G, self: Unit, scale: (zone: number, side: Side, factor: number) => void): void;
  /** Regole di un rione: «low» = lo vince chi ha meno Influenza; «double» = vale come 2 rioni. */
  zoneRule?(g: G, self: Unit, set: (zone: number, rule: 'low' | 'double') => void): void;
  tieBreak?(g: G, self: Unit, zone: number): Side | null;
  hides?(g: G, self: Unit, unit: Unit): boolean;
  nullifies?: 'all' | 'foes';
  capOpponents?: number;
  doublesOngoing?: boolean;
  /** Gli «All'arrivo» delle altre tue carte nel suo rione scattano due volte. */
  doublesArrive?: boolean;
  /** Il giocatore può spostarla durante il turno: una o due volte per partita, o una volta per turno. */
  movable?: 'once' | 'twice' | 'each';
  /** «Spostabile» solo se vale una condizione (per esempio «se è in prima linea»). */
  movableIf?(g: G, self: Unit): boolean;
  /** «Sempre»: rende Spostabili altre carte (una volta per turno ciascuna). */
  grantsMove?(g: G, self: Unit, unit: Unit): boolean;
  /** «Sempre»: l'«All'arrivo» di quella carta (arrivata nel suo rione) non scatta. */
  stopsArrive?(g: G, self: Unit, unit: Unit): boolean;
  /** «Sempre»: quel lato deve giocare nel suo rione la prima carta di ogni turno, se può. */
  firstHere?(g: G, self: Unit, side: Side): boolean;
  /** «Sempre»: quante carte al massimo quel lato può giocare in un turno (null o undefined: nessun limite). */
  playLimit?(g: G, self: Unit, side: Side): number | null | undefined;
  /** «Sempre»: obbliga le giocate di quel lato (per esempio «la prima carta la gioca il caso»). */
  forces?(g: G, self: Unit, side: Side): ForceMode[] | null | undefined;
  /** «Sempre»: per quel lato nessun effetto chiude un rione (contano solo i posti e i rioni distrutti). */
  freePlay?(g: G, self: Unit, side: Side): boolean;
  /** «Sempre»: quella carta lascia il suo rione solo spostandosi (niente eliminazioni, ritorni in mano, cambi di lato). */
  anchors?(g: G, self: Unit, unit: Unit): boolean;
  fixed?: boolean;
  /** Questa carta si gioca e si sposta anche dove un effetto lo vieta (servono solo posti liberi). */
  freeSelf?: boolean;
  /** In mano: in questo turno le carte di quel lato le gioca il caso ('random') o il bot al posto tuo ('bot'). */
  autoplay?(g: G, side: Side, hc: HandCard): ForceMode | null;
  /** «Sempre»: Influenza in più per le carte in mano (la tengono quando vengono giocate). */
  handBonus?(g: G, self: Unit, side: Side, hc: HandCard): number;
  /** I confronti «più forte di questa» usano l'Influenza che aveva all'inizio del suo momento. */
  snap?: boolean;
  /** La tua Influenza totale si divide in parti uguali fra i rioni. */
  splitTotal?: boolean;
  /** «Sempre»: nessuno può aggiungere carte alla propria mano, tranne pescandole dai mazzi. */
  handLock?: boolean;
  /** «Sempre»: l'affinità di quella carta non conta (0) o vale doppio (2). */
  affinity?(g: G, self: Unit, unit: Unit): 0 | 2 | undefined;
  /** Raddoppia gli aumenti di Influenza di questa carta o delle tue altre carte, o le riduzioni alle carte avversarie. */
  amplify?: 'self_gain' | 'own_gain' | 'foe_loss';
  /** Le prime `n` volte che sta per essere eliminata resta in gioco e ottiene `gain` Influenza. */
  survive?: { n: number; gain: number };
  /** Se un'altra tua carta (qui o ovunque) sta per essere eliminata, viene eliminata questa al suo posto. */
  standIn?: 'here' | 'any';
  /** GIGANTE: occupa due posti (la dimensione segue la carta scritta, non il suo effetto). */
  large?: boolean;
  /** Gli effetti delle altre carte e degli Imprevisti non la vedono, non la scelgono e non la cambiano. */
  untouchable?: boolean;
  /** Le regole fisse di questa parte valgono solo a una condizione («Intoccabile se è in seconda linea»). */
  flagIf?(g: G, self: Unit): boolean;
  /** Una carta con regole fisse a condizione: una voce per effetto (senza `ok` vale sempre). Vedi flagsNow. */
  flagParts?: { ok?(g: G, self: Unit): boolean; is: FlagRules }[];
  /** Questa parte è la copia di un effetto raddoppiato («D:»): il suo «Attiva» scatta insieme al primo. */
  dup?: boolean;
}

// ---------- Scelte dentro gli effetti ----------

export interface ChoiceOption {
  label: string;
  uid?: number;
}

export interface Choice {
  title: string;
  options: ChoiceOption[];
  optional: boolean;
}

export type Decider = (g: G, side: Side, choice: Choice, apply: (g: G, index: number) => void) => number;

/** Un effetto che scatta durante lo svelamento: chi lo fa, quando, che cosa dice e se ha fatto qualcosa. */
export interface FrameFx {
  uid: number;
  side: Side;
  code: string | null;
  name: string;
  /** Il momento («All'arrivo», «A fine turno», «Attiva»…), la sua chiave e il testo dell'effetto. */
  label: string;
  moment?: string;
  body: string;
  /** false se l'effetto non ha cambiato niente. */
  did: boolean;
}

/** Un evento successo fra un fotogramma e l'altro (per le animazioni del tabellone). */
export interface FrameEv {
  type: EvType;
  uid?: number;
  side?: Side;
  zone?: number;
  from?: number;
  to?: number;
  amount?: number;
  played?: boolean;
  hid?: number;
  /** La carta che si unisce a un'altra. */
  other?: number;
  /** La carta scartata, o eliminata prima di essere svelata (codice), e da dove. */
  code?: string;
  fromWhere?: 'hand' | 'deck';
}

export interface Frame {
  text: string;
  state: State;
  /** L'effetto che ha prodotto questo fotogramma, se è un passo di un effetto. */
  fx?: FrameFx;
  /** Gli eventi dal fotogramma prima. */
  evs?: FrameEv[];
}

export interface Runtime {
  reacting: Set<number>;
  /** I rioni il cui Imprevisto sta già reagendo a una carta eliminata o spostata: non reagisce a quello che fa lui. */
  threatOn?: Set<number>;
  depth: number;
  gainDepth: number;
  /** >0 mentre si ripete o si copia un «All'arrivo» (niente ripetizioni dentro le ripetizioni). */
  repeating: number;
  /** >0 mentre una carta diventata GIGANTE rifà il suo «All'arrivo»: lì dentro nessun'altra lo rifà (niente giri all'infinito). */
  growing?: number;
  quiet: boolean;
  frames: Frame[] | null;
  /** Eventi nati direttamente da un effetto (non dalle reazioni), per «se lo fai» e «per ogni carta colpita». */
  trace: Ev[] | null;
  traceDepth: number;
  /** Carte colpite dall'effetto precedente della stessa carta (per «per ogni carta colpita»). */
  hits: number;
  /** Le carte colpite dall'effetto prima (per «la stessa carta» e «se la carta colpita prima…»). */
  prev: PrevHit[];
  /** Eventi dentro altri Eventi (un Evento che ne mette in gioco un altro): al massimo 3 di fila. */
  eventDepth?: number;
  /** Azioni «Allo scarto» dentro altre azioni «Allo scarto»: al massimo 3 di fila. */
  discardDepth?: number;
  /** Azioni «Alla pesca» dentro altre azioni «Alla pesca»: al massimo 3 di fila. */
  drawDepth?: number;
  hiddenDepth?: number;
  /** Carte riportate in gioco una dentro l'altra (per non girare all'infinito). */
  reviveDepth?: number;
  /** «Su carte sempre diverse»: le carte già colpite dalle ripetizioni di questo effetto. */
  exclude?: Set<number>;
  /** Il risultato dell'ultimo dado lanciato dall'effetto in corso (o dal lancio a cui si reagisce). */
  roll?: number;
  /** Nelle prove del bot: i dadi non vengono dal caso della partita (li conoscerebbe in anticipo) ma da una tabella; i è la prova, n i dadi già lanciati. */
  dice?: DiceTrial;
  /** Quello che resta da fare dopo l'effetto in corso, negli effetti legati: serve al bot per decidere se rilanciare. */
  rest?: (g: G, prev?: PrevHit[]) => void;
  /** Vero mentre si risolve il turno (dallo svelamento alla fine del turno): una carta che arriva in mano ora si gioca dal turno dopo. */
  resolving?: boolean;
  /** Mentre si registra lo svelamento: gli eventi dall'ultimo fotogramma, gli effetti in corso e lo stato dell'ultimo fotogramma. */
  fxEvs?: FrameEv[];
  /**
   * Gli effetti in corso. shown: il passo dell'effetto si è già visto (prima di una reazione scattata dentro di lui);
   * at: dove va il suo passo, se dentro di lui è scattato un altro effetto prima che lui cambiasse qualcosa.
   */
  fxStack?: { fx: Omit<FrameFx, 'did'>; shown: boolean; at?: number }[];
  lastSig?: string;
  /** I segni che non si vedono sul tabellone (mazzo, Visti, effetti che scattano dopo) all'ultimo fotogramma. */
  lastHint?: string;
  /** Che cosa sta succedendo (la scritta per un fotogramma che non è il passo di un effetto). */
  ctx?: string;
  /** Mentre si guarda la condizione di un effetto «finché…» che cambia le regole di una carta: lì dentro gli altri non contano (niente giri in tondo). */
  holding?: boolean;
  /** Lo stesso per «Intoccabile se…». */
  untouching?: boolean;
  /** La carta il cui effetto si sta svolgendo: chi elimina, chi crea. */
  actor?: Actor;
  /** Le carte giocate in questo turno e non ancora svelate, per lato. */
  pending?: [Pending[], Pending[]];
  /** Una carta che stava per essere eliminata si è salvata: per «se lo fai» l'eliminazione non c'è stata. */
  spared?: boolean;
}

/** Una carta giocata, in attesa di essere svelata. */
export interface Pending {
  hc: HandCard;
  zone: number;
  cost: number;
}

/** Una prova del bot con i dadi: quale delle sei prove è, e quanti dadi ha già lanciato. */
export interface DiceTrial {
  i: number;
  n: number;
}

export interface PrevHit {
  /** La carta in gioco, se lo era. */
  uid?: number;
  code: string;
  side?: Side;
  /** Che cosa le è successo (eliminated, discarded, lost…) e l'Influenza che aveva quando è uscita. */
  how?: string;
  pres?: number;
  /** Il rione dov'era la carta quando è stata colpita. */
  zone?: number;
}

export interface Db {
  cards: Record<string, CardDef>;
  fx: Record<string, ZoneEffect>;
  threats: Threat[];
  /** Gli effetti compilati degli Imprevisti, per id. */
  threatFx?: Record<string, ThreatFx>;
  /** Compila il testo di più carte insieme (per le carte con un testo copiato). */
  combo?: (codes: string[]) => ZoneEffect;
  /** Le carte con un effetto «Dalla mano o dal mazzo» (per non guardare tutte le altre a ogni evento). */
  hidden?: Set<string>;
  /** Fra le carte o gli Imprevisti c'è una regola di rione («vince chi ha meno», «vale doppio»). */
  zoneRules?: boolean;
  /** Fra le carte c'è una reazione a chi passa in testa in un rione: il motore controlla i rioni a ogni passo. */
  leadWatch?: boolean;
  /** Qualche carta reagisce a un obiettivo completato? */
  goalWatch?: boolean;
  /** Fra le carte c'è uno scambio di mani: il bot guarda anche quante carte ha in mano. */
  handSwap?: boolean;
  /** Le carte che gli effetti degli altri non vedono e non toccano (di solito nessuna: così il motore non perde tempo). */
  untouchable?: Set<string>;
  /** La condizione è vera per quella carta? (per l'Influenza che vale «finché…») */
  cond?: (g: G, self: Unit, key: string) => boolean;
  /** Fa un'azione di un modello con self (per le azioni legate alle carte: «quando la giochi, ripete…»). */
  run?: (g: G, self: Unit, c: Chain) => void;
}

/** Contesto di una partita: lo stato clonabile + ciò che non si clona. */
export interface G {
  s: State;
  db: Db;
  decide: [Decider, Decider];
  rt: Runtime;
}

export class NeedChoice extends Error {
  constructor(
    public side: Side,
    public choice: Choice,
  ) {
    super('Serve una scelta');
  }
}

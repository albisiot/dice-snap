// Tutti i valori numerici delle regole (sezione 3.1 della specifica) in un solo posto.

export const CONFIG = {
  turns: 6, // turni della partita
  zones: 3, // rioni
  slots: 4, // posti per lato in ogni rione
  deckSize: 12, // carte nel mazzo, tutte diverse
  startingHand: 3, // carte in mano all'inizio
  handLimit: 7, // mano massima
  affinity: { perTalent: 1, max: 3 }, // Influenza per ogni talento chiesto dall'Imprevisto
  maxTurns: 9, // il massimo fino a cui un effetto può allungare la partita
  poolSize: 24, // carte fuori dai mazzi che gli effetti possono creare («una carta a caso»)
  turnTimerSeconds: 25, // non usato contro il bot
  hiddenGuess: 4, // quanto vale per il bot una carta avversaria coperta
  maxEffects: 6, // effetti al massimo su una carta
  reactionDepth: 12, // profondità massima delle reazioni a catena (rete di sicurezza)
} as const;

export type Config = typeof CONFIG;

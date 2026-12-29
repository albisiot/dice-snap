// Le parole di tutti i giorni nella ricerca delle azioni: «cura», «congela», «uccide» non stanno nei testi del gioco, ma
// si capisce che cosa cercano. Prima l'inizio delle parole che si possono scrivere, poi che cosa cercare nei testi.
import { W } from '../engine/theme';

const pres = W.pres.toLowerCase();
const GROUPS: [string[], string[]][] = [
  [['proteg', 'protez', 'difend', 'difes', 'immun', 'resist', 'invulner', 'invincib', 'salva'], ['proteg', 'intoccabil', 'scudo', 'resist', 'nessun effetto', 'non puo essere', 'sopravviv', 'al suo posto']],
  [['scont', 'risparm', 'econom'], ['in meno', 'costa', 'cambia il costo', 'costo']],
  [['rinforz', 'potenz', 'cura', 'guari', 'aument', 'buff', 'boost', 'miglior', 'cresc', 'forz'], [`+1 ${pres}`, `+2 ${pres}`, `+3 ${pres}`, `${pres} in piu`, `da ${pres}`, `da o toglie ${pres}`, 'rinforza', 'raddoppia']],
  [['indebol', 'dann', 'ferisc', 'ferit', 'attacc', 'colpisc', 'debuff', 'rimpicc'], ['−', 'indebolisce', `${pres} in meno`, `toglie ${pres}`, 'perde', 'perdono']],
  [['congel', 'blocc', 'ferm', 'stord', 'paraliz', 'imped', 'ammutol', 'zitt', 'silenz', 'annull'], ['toglie l effetto', 'perde l effetto', 'perdono l effetto', 'annulla', 'nessuno puo', 'non puo', 'non possono', 'non si spost', 'blocca', 'vieta', 'chiude']],
  [['uccid', 'ammazz', 'distrug', 'elimin', 'sacrif', 'mort', 'muor'], ['elimin', 'distrug', 'esilia']],
  [['ruba', 'rubar', 'controll', 'convert', 'tradi'], ['ruba', 'passa', 'cambia lato', 'dalla tua parte', 'prende', 'prendi']],
  [['copi', 'clon', 'duplic', 'imita'], ['copia', 'copie', 'uguale']],
  [['evoc', 'gener', 'crea', 'chiam', 'invoc', 'richiam'], ['crea', 'mette in gioco', W.token.toLowerCase(), 'aggiunge']],
  [['resus', 'risusc', 'rianim', 'rinasc', 'recuper', 'riport'], ['torna in gioco', 'rimette in gioco', 'riporta', 'torna nella', 'eliminate', 'scarti']],
  [['spost', 'muov', 'move', 'teletr', 'trasfer'], ['spost']],
  [['energ', 'mana', 'risors', 'monet', 'dad'], [W.die.toLowerCase(), W.dice.toLowerCase()]],
  [['trasform', 'evol', 'divent', 'mut'], ['trasform', 'diventa', 'forma successiva']],
  [['doppi', 'raddopp'], ['raddoppi', 'doppi', 'due volte']],
  [['spia', 'vede', 'vedi', 'guard', 'sbirc', 'rivel', 'scopr'], ['vedi', 'sbirci', 'mostra', 'guarda', 'rivela', 'scopr']],
  [['rimand', 'rimbalz', 'respin'], ['rimanda', 'torna in mano', 'tornano in mano', 'nella mano']],
  [['ripet', 'riatt', 'riattiv'], ['rifa', 'ripete', 'una seconda volta', 'due volte', 'fa scattare']],
  [['pesc'], ['pesc']],
  [['scart'], ['scart']],
  [['scamb'], ['scambi']],
  [['punt', 'vinc', 'vittor'], ['totale', 'vince', 'vale']],
];

/** Che cosa cercare quando si scrive questa parola (già senza accenti e minuscola): lei stessa e, se si conosce, quello che vuol dire. */
export function meanings(word: string): string[] {
  if (word.length < 3) return [word];
  const hits = GROUPS.filter(([stems]) => stems.some((s) => word.startsWith(s) || (word.length >= 4 && s.startsWith(word))));
  return [word, ...hits.flatMap(([, texts]) => texts)];
}

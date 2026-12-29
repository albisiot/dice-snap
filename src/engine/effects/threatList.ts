// Gli Imprevisti che un effetto (di una carta o di un altro Imprevisto) può portare in gioco: quelli ufficiali e quelli
// creati con l'EDITOR (vedi setExtraThreats).
import { THREATS } from '../../data/threats';
import type { Threat } from '../types';
import type { Opt } from './helpers';

const threatOpts = (list: readonly Pick<Threat, 'id' | 'name' | 'place'>[]): Opt[] => list.map((t) => ({ v: t.id, label: `${t.name} (${t.place})` }));
export const THREAT_OPTS: Opt[] = threatOpts(THREATS);
const THREAT_NAMES = new Map(THREATS.map((t) => [t.id, t.name]));
/** Gli Imprevisti di adesso (con nomi cambiati e quelli creati): l'elenco resta lo stesso oggetto, così i modelli lo vedono. */
export function setExtraThreats(threats: readonly Pick<Threat, 'id' | 'name' | 'place'>[]) {
  THREAT_OPTS.splice(0, THREAT_OPTS.length, ...threatOpts(threats));
  rememberThreatNames(threats);
}
/** Nomi degli Imprevisti visti in una partita (anche creati e poi cancellati): servono solo per i testi. */
export function rememberThreatNames(threats: readonly Pick<Threat, 'id' | 'name'>[]) {
  for (const t of threats) THREAT_NAMES.set(t.id, t.name);
}
export const threatNameOf = (id: string) => THREAT_NAMES.get(id) ?? id;

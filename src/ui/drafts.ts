// Le bozze dell'EDITOR: quello che stavi cambiando e non hai ancora salvato. Se la pagina si ricarica (o si chiude) restano,
// e l'EDITOR propone di riprenderle. Si cancellano quando salvi, annulli tutto o scegli di perderle.
import { useEffect, useRef } from 'react';
import { loadDraftList, saveDraftList, type KeptDraft } from './store';

/** Quante se ne tengono: le più recenti. */
const MAX_DRAFTS = 10;

const isDraft = (d: unknown): d is KeptDraft => {
  const x = d as KeptDraft | null;
  return !!x && typeof x === 'object' && (x.kind === 'card' || x.kind === 'threat') && [x.code, x.name, x.data].every((s) => typeof s === 'string') && typeof x.at === 'number';
};
export function loadDrafts(): KeptDraft[] {
  const list = loadDraftList();
  return Array.isArray(list) ? list.filter(isDraft) : [];
}
export const keepDraft = (d: KeptDraft) => saveDraftList([d, ...loadDrafts().filter((x) => x.code !== d.code)].slice(0, MAX_DRAFTS));
export function dropDraft(code: string) {
  const list = loadDrafts();
  if (list.some((d) => d.code === code)) saveDraftList(list.filter((d) => d.code !== code));
}

/** Tiene da parte la bozza a ogni modifica; quando non c'è più niente da salvare la toglie. */
export function useKeptDraft({ kind, code, name }: Pick<KeptDraft, 'kind' | 'code' | 'name'>, dirty: boolean, data: string) {
  const kept = useRef(false);
  useEffect(() => {
    if (dirty) {
      keepDraft({ kind, code, name, at: Date.now(), data });
      kept.current = true;
    } else if (kept.current) {
      dropDraft(code);
      kept.current = false;
    }
  }, [kind, code, name, dirty, data]);
}

/** «oggi alle 14:32», «il 27 dicembre alle 9:05». */
export function whenText(at: number, now = Date.now()): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString('it', { hour: 'numeric', minute: '2-digit' });
  return new Date(now).toDateString() === d.toDateString() ? `oggi alle ${time}` : `il ${d.toLocaleDateString('it', { day: 'numeric', month: 'long' })} alle ${time}`;
}

/** I dati di una bozza, o null se non si leggono. */
export function draftData(d: KeptDraft): Record<string, unknown> | null {
  try {
    const x = JSON.parse(d.data) as unknown;
    return x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// Gli effetti legati («Se lo fai», «E anche», «Oppure»…): da una lista in fila a passi e scelte.
// Una scelta ha più rami, e un ramo può avere più passi: «Scegli: peschi 2 carte (e anche: ne scarti una); oppure +3 Influenza».
import type { EffectSpec, Link } from '../types';

/** I legami fra alternative: se ne fa uno solo (scelto da chi gioca, dall'avversario, a caso o secondo il turno). */
export const ALT_LINKS: readonly string[] = ['or', 'orf', 'rand', 'turn'];
export const isAlt = (l?: string): boolean => ALT_LINKS.includes(l ?? '');

export type When = 'always' | 'then' | 'else' | 'also';
/** Un effetto del gruppo (il suo posto nella lista). */
export interface LinkLeaf {
  when: When;
  at: number;
}
/** Una scelta: se ne fa un ramo solo. */
export interface LinkChoice {
  when: When;
  how: 'or' | 'orf' | 'rand' | 'turn';
  opts: LinkNode[][];
}
export type LinkNode = LinkLeaf | LinkChoice;
export const isChoice = (n: LinkNode): n is LinkChoice => 'opts' in n;
/** Il primo effetto di un pezzo. */
export const headOf = (n: LinkNode): number => (isChoice(n) ? headOf(n.opts[0][0]) : n.at);

type Linked = Pick<EffectSpec, 'link' | 'lk' | 'template'>;
/** Azioni che preparano quelle dopo: «Lancia un dado. Scegli: …» vale di solito per tutti i rami. */
const PREPARE = ['roll', 'pick_card'];

/** Che cosa si può scegliere per un effetto legato: un'alternativa «al posto di tutto» o «solo dell'effetto prima»; un passo «in ogni caso» o «solo con quella scelta». */
export type LinkScope = 'alt' | 'step' | null;

interface Walk {
  tree: LinkNode[];
  /** Per ogni effetto: che cosa si può scegliere, e di che tipo è la scelta ancora aperta prima di lui. */
  info: { scope: LinkScope; lk: 'one' | 'all' | 'in' | 'any'; open: LinkChoice['how'] | null }[];
}

/** group: gli effetti di un gruppo, dal primo (senza legame) all'ultimo. */
export function linkWalk(group: Linked[]): Walk {
  let tree: LinkNode[] = [];
  let open: LinkChoice | null = null;
  const info: Walk['info'] = [];
  group.forEach((e, at) => {
    const link = (at > 0 ? e.link : undefined) as Link | undefined;
    if (isAlt(link)) {
      // Dopo un'altra scelta già chiusa («in ogni caso, …») l'alternativa riguarda solo l'effetto prima.
      const one = tree.some(isChoice) || (e.lk ? e.lk === 'one' : group.slice(0, at).some((x) => PREPARE.includes(x.template)));
      info.push({ scope: !open && tree.length > 1 && !tree.some(isChoice) ? 'alt' : null, lk: one ? 'one' : 'all', open: open?.how ?? null });
      const step: LinkNode[] = [{ when: 'always', at }];
      if (open) {
        open.opts.push(step);
        return;
      }
      const how = link as LinkChoice['how'];
      if (one) {
        const last = tree.pop()!;
        open = { when: last.when, how, opts: [[{ ...last, when: 'always' }], step] };
        tree.push(open);
      } else {
        open = { when: 'always', how, opts: [tree, step] };
        tree = [open];
      }
      return;
    }
    info.push({ scope: open ? 'step' : null, lk: open && e.lk === 'in' ? 'in' : 'any', open: open?.how ?? null });
    const step: LinkLeaf = { when: at === 0 ? 'always' : link === 'else' || link === 'also' ? link : 'then', at };
    if (open && e.lk === 'in') open.opts[open.opts.length - 1].push(step);
    else {
      open = null;
      tree.push(step);
    }
  });
  return { tree, info };
}
export const linkTree = (group: Linked[]): LinkNode[] => linkWalk(group).tree;

/** Il primo effetto del gruppo di cui fa parte l'effetto i. */
export function groupStart(effects: Linked[], i: number): number {
  let k = i;
  while (k > 0 && effects[k].link) k--;
  return k;
}
/** Che cosa si può scegliere per il legame dell'effetto i, e la scelta aperta prima di lui. */
export const linkInfo = (effects: Linked[], i: number): Walk['info'][number] => {
  const from = groupStart(effects, i);
  return linkWalk(effects.slice(from, i + 1)).info[i - from];
};

/** Gli effetti fatti prima dell'effetto i nello stesso giro (non quelli delle altre alternative), in ordine. */
export function before(effects: Linked[], i: number): number[] {
  const from = groupStart(effects, i);
  const path = (list: LinkNode[]): number[] | null => {
    const done: number[] = [];
    for (const n of list) {
      if (!isChoice(n)) {
        if (n.at === i - from) return done;
        done.push(n.at);
        continue;
      }
      for (const o of n.opts) {
        const inside = path(o);
        if (inside) return [...done, ...inside];
      }
      // Dopo una scelta non si sa quale ramo è stato fatto: contano tutti.
      const flat = (l: LinkNode[]): number[] => l.flatMap((x) => (isChoice(x) ? x.opts.flatMap(flat) : [x.at]));
      done.push(...n.opts.flatMap(flat));
    }
    return null;
  };
  return (path(linkTree(effects.slice(from))) ?? []).map((k) => k + from);
}

/** L'effetto i vede la carta colpita da quello prima: serve un «Se lo fai» (suo, della scelta di cui fa parte, o dell'effetto a cui si aggiunge con «E anche»). */
export function seesHit(effects: Linked[], i: number): boolean {
  const from = groupStart(effects, i);
  const find = (list: LinkNode[], parent: When): When | null => {
    let last = parent;
    for (const n of list) {
      if (n.when !== 'also') last = n.when === 'always' ? parent : n.when;
      if (!isChoice(n)) {
        if (n.at === i - from) return last;
        continue;
      }
      for (const o of n.opts) {
        const inside = find(o, last);
        if (inside) return inside;
      }
    }
    return null;
  };
  return find(linkTree(effects.slice(from, i + 1)), 'always') === 'then';
}

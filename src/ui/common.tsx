// Componenti grafici comuni: dado, emblema, carte (mano, tabellone, scheda grande), finestra modale.
import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { cardTexts } from '../engine/effects/compile';
import { PART_OF, cardName } from '../engine/effects/templates';
import { ABILITY_NAMES, FACTION_ONE, FAMILY_NAMES, RARITY_NAMES, W } from '../engine/theme';
import { ABILITIES, type Ability, type CardDef, type Faction, type Quest, type Rarity, type Threat } from '../engine/types';
import type { ExtraView, HeldView, UnitView } from '../engine/view';
import { useBack } from './back';
import type { CardFx } from './revealFx';

export const RARITY_COLOR: Record<Rarity, string> = {
  1: 'var(--r-legno)',
  2: 'var(--r-rame)',
  3: 'var(--r-argento)',
  4: 'var(--r-oro)',
  5: 'var(--r-ossidiana)',
};
export const FACTION_COLOR: Record<Faction, string> = { hero: 'var(--f-hero)', villain: 'var(--f-villain)', neutral: 'var(--f-neutral)' };
export const FAMILY_GLYPH = { body: '◆', mind: '◎', arcane: '✦', craft: '⚙' } as const;

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[29, 29], [71, 71]],
  3: [[27, 27], [50, 50], [73, 73]],
  4: [[29, 29], [71, 29], [29, 71], [71, 71]],
  5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]],
  6: [[29, 25], [71, 25], [29, 50], [71, 50], [29, 75], [71, 75]],
};

/** Colori del dado nello stile «Progetto»: di solito disegnato a linee con i punti gialli;
 *  corallo se costa più del solito, menta se costa meno. */
const DIE_TONES = {
  gold: { fill: '#123c70', line: '#eaf3ff', pip: '#ffd35c' },
  up: { fill: '#ff9b8a', line: '#2a0f0f', pip: '#2a0f0f' },
  down: { fill: '#9be7b0', line: '#0f2f57', pip: '#0f2f57' },
  plain: { fill: '#eaf3ff', line: '#0f2f57', pip: '#0f2f57' },
  dim: { fill: '#2a5a94', line: '#6f93bf', pip: '#9fb9d8' },
} as const;

/** Il Costo si mostra come la faccia di un dado. */
export function Die({ n, size = 22, tone = 'gold', title }: { n: number; size?: number; tone?: 'gold' | 'up' | 'down' | 'plain' | 'dim'; title?: string }) {
  const t = DIE_TONES[tone];
  return (
    <svg className="die" viewBox="0 0 100 100" width={size} height={size} aria-label={title ?? `Costo ${n}`}>
      <rect x="5" y="5" width="90" height="90" rx="12" fill={t.fill} stroke={t.line} strokeWidth="7" />
      {n >= 1 && n <= 6 ? (
        PIPS[n].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="10" fill={t.pip} />)
      ) : (
        <text x="50" y="68" textAnchor="middle" fontSize="54" fontWeight="700" fontFamily="'IBM Plex Mono', monospace" fill={t.pip}>
          {n}
        </text>
      )}
    </svg>
  );
}

const SKIP = new Set(['il', 'la', 'lo', "l'", 'i', 'le', 'gli', 'dei', 'della', 'del', 'di', 'delle', 'degli', 'senza', 'e']);
/**
 * EDITOR su schermo stretto (lista sopra, modulo sotto): dopo una scelta nella lista porta in vista il modulo,
 * altrimenti resta fuori dallo schermo e sembra che non sia successo nulla. Su schermo largo non fa niente.
 */
export function revealEditorForm(from: HTMLElement) {
  const layout = from.closest('.editor-layout');
  if (!layout || getComputedStyle(layout).gridTemplateColumns.trim().split(/\s+/).length > 1) return;
  requestAnimationFrame(() => {
    const form = layout.children[1];
    if (form && form.getBoundingClientRect().top > window.innerHeight * 0.4) form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

export function initials(name: string): string {
  const words = name
    .replace(/,.*/, '')
    .split(/[\s']+/)
    .filter((w) => w && !SKIP.has(w.toLowerCase()));
  return (words[0]?.[0] ?? '?') + (words[1]?.[0] ?? '');
}

export function Emblem({ card, size }: { card: CardDef; size?: number }) {
  const fam = card.family;
  // Il colore della fazione va al cerchio tratteggiato (vedi .emblem in styles.css).
  const style = { '--fac': FACTION_COLOR[card.faction], ...(size ? { width: size, height: size, fontSize: size * 0.36 } : {}) } as CSSProperties;
  return (
    <div className="emblem" style={style} title={`${FACTION_ONE[card.faction]} · ${FAMILY_NAMES[fam]} · ${RARITY_NAMES[card.rarity]}`}>
      {initials(card.name)}
      <span className="fam">{FAMILY_GLYPH[fam]}</span>
    </div>
  );
}

export function MomentBar({ card, silenced }: { card: CardDef; silenced?: boolean }) {
  const texts = cardTexts(card);
  if (texts.length === 0) return null;
  return (
    <div className={`bar ${silenced ? 'silenced' : ''}`}>
      {texts.map((t, i) => (
        <span key={i} style={{ background: t.color }} />
      ))}
    </div>
  );
}

export function HandCard({
  card,
  cost,
  presence,
  selected,
  dim,
  inDeck,
  poison,
  doomTurn,
  tempTurn,
  brandedBy,
  doubled,
  created,
  lockedTurn,
  muted,
  textOf,
  extra,
  held,
  mine,
  fx,
  hid,
  onClick,
}: {
  card: CardDef;
  cost?: number;
  presence?: number;
  selected?: boolean;
  dim?: boolean;
  inDeck?: boolean;
  poison?: number;
  doomTurn?: number | null;
  /** Temporanea: va giocata entro questo turno, poi esce dal gioco. */
  tempTurn?: number | null;
  brandedBy?: string[];
  doubled?: boolean;
  created?: boolean;
  lockedTurn?: number | null;
  /** Ha perso l'effetto mentre era in mano. */
  muted?: boolean;
  /** Ha il testo di un'altra carta al posto del suo. */
  textOf?: string | null;
  /** I testi in più, presi da altre carte. */
  extra?: ExtraView[];
  /** Costo in più o in meno «finché…». */
  held?: HeldView[];
  /** Una carta creata da te con l'EDITOR (nel catalogo e nei mazzi). */
  mine?: boolean;
  /** Durante lo svelamento: che cosa le è appena successo (pescata, Costo o Influenza cambiati). */
  fx?: CardFx;
  /** Il numero della carta in mano, per farle arrivare la scintilla di un effetto. */
  hid?: number;
  onClick?: () => void;
}) {
  const c = cost ?? card.cost;
  const p = presence ?? card.presence;
  const branded = !!brandedBy?.length;
  const locked = lockedTurn !== undefined && lockedTurn !== null;
  const temp = tempTurn !== undefined && tempTurn !== null;
  const marked = !!poison || (doomTurn !== undefined && doomTurn !== null) || temp || branded || !!doubled || !!created || locked || !!muted || !!textOf || !!extra?.length || !!held?.length || !!mine;
  return (
    <div
      className={`card hcard ${selected ? 'sel' : ''} ${dim ? 'unaffordable' : ''} ${inDeck ? 'in-deck' : ''} ${fx?.main ? `fx-${fx.main}` : ''} ${fx?.hit ? 'fx-hit' : ''}`}
      data-hid={hid}
      style={{ '--fac': FACTION_COLOR[card.faction], '--rar': RARITY_COLOR[card.rarity] } as CSSProperties}
      onClick={onClick}
      role="button"
      title={card.name}
    >
      <FxBadges fx={fx} />
      {/* Fascia della fazione; la gemma in fondo ha il colore della rarità. */}
      <div className="band" title={`${FACTION_ONE[card.faction]} · ${RARITY_NAMES[card.rarity]}`}>
        {FACTION_ONE[card.faction]}
      </div>
      <div className="top">
        <Die n={c} size={20} tone={c < card.cost ? 'down' : c > card.cost ? 'up' : 'gold'} />
        {card.kind === 'event' ? (
          <span className="evtag" title="Evento: quando lo giochi fa il suo effetto e va negli scarti">
            Evento
          </span>
        ) : (
          <span className={`pres ${p > card.presence ? 'up' : p < card.presence ? 'down' : ''}`}>{p}</span>
        )}
      </div>
      <Emblem card={card} />
      <div className="name">{card.name}</div>
      <MomentBar card={card} />
      {marked && (
        <div className="hmarks">
          {!!poison && (
            <span className="hmark poison" title={`Veleno: −${poison} ${W.pres} a ogni fine turno`}>
              ☠ −{poison}
            </span>
          )}
          {doomTurn !== undefined && doomTurn !== null && (
            <span className="hmark doom" title={`Condanna: giocala entro il turno ${doomTurn}`}>
              ⌛ T{doomTurn}
            </span>
          )}
          {temp && (
            <span className="hmark doom" title={`Temporanea: giocala entro il turno ${tempTurn}, altrimenti esce dal gioco`}>
              ⏳ T{tempTurn}
            </span>
          )}
          {branded && (
            <span className="hmark brand" title={`Marchio: se la giochi, ${brandedBy!.join(', ')} raddoppia la sua ${W.pres}`}>
              ✶ marchio
            </span>
          )}
          {doubled && (
            <span className="hmark dbl" title="Doppio: giocata, i suoi «Sempre» contano doppio">
              ×2 Sempre
            </span>
          )}
          {created && (
            <span className="hmark made" title="Carta creata durante la partita">
              ✦ creata
            </span>
          )}
          {mine && (
            <span className="hmark mine" title="Carta creata da te con l'EDITOR">
              ✎ tua
            </span>
          )}
          {locked && (
            <span className="hmark doom" title={`Bloccata: non si può giocare nel turno ${lockedTurn}`}>
              ⛔ T{lockedTurn}
            </span>
          )}
          {muted && (
            <span className="hmark doom" title="Senza effetto: l'ha perso mentre era in mano">
              ∅ effetto
            </span>
          )}
          {textOf && (
            <span className="hmark brand" title={`Ha il testo di ${textOf} al posto del suo`}>
              ⇄ testo
            </span>
          )}
          {!!extra?.length && (
            <span className="hmark made" title={`Ha anche il testo di: ${extra.map((x) => x.label).join(', ')}`}>
              +{extra.length} {extra.length > 1 ? 'effetti' : 'effetto'}
            </span>
          )}
          {!!held?.length && (
            <span className="hmark brand" title={held.map(heldLine).join('\n')}>
              ◐ Costo
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** Le spiegazioni dei segni su una carta in mano (veleno, condanna, marchio, doppio). */
export function handMarkLines(h: {
  poison: number;
  doomTurn: number | null;
  tempTurn?: number | null;
  brandedBy: string[];
  doubled: boolean;
  created?: boolean;
  lockedTurn?: number | null;
  muted?: boolean;
  textOf?: string | null;
  extra?: ExtraView[];
  held?: HeldView[];
}): string[] {
  const out: string[] = [];
  if (h.muted) out.push("Senza effetto: l'ha perso mentre era in mano, quindi entra in gioco senza effetto.");
  if (h.textOf) out.push(`Ha il testo di ${h.textOf} al posto del suo, anche quando la giochi.`);
  if (h.extra?.length) out.push(`Ha anche il testo di: ${h.extra.map((x) => x.label).join(', ')}. Lo tiene quando la giochi.`);
  if (h.lockedTurn !== undefined && h.lockedTurn !== null) out.push(`Bloccata: non si può giocare nel turno ${h.lockedTurn}.`);
  if (h.created) out.push('Carta creata durante la partita (non era nel tuo mazzo iniziale).');
  if (h.poison) out.push(`Avvelenata: perde ${h.poison} ${W.pres} a ogni fine turno finché resta in mano.`);
  if (h.doomTurn !== null) out.push(`Condannata: giocala entro il turno ${h.doomTurn}, altrimenti la scarti.`);
  if (h.tempTurn !== undefined && h.tempTurn !== null) out.push(`Temporanea: giocala entro il turno ${h.tempTurn}, altrimenti esce dal gioco.`);
  if (h.brandedBy.length) out.push(`Marchiata: se la giochi, ${h.brandedBy.join(', ')} dell'avversario ${h.brandedBy.length > 1 ? 'raddoppiano' : 'raddoppia'} la sua ${W.pres}.`);
  for (const x of h.held ?? []) out.push(`◐ ${heldLine(x)}.`);
  if (h.doubled) out.push('Doppio: quando la giochi, i suoi «Sempre» contano doppio.');
  return out;
}

/** Il compito di una carta esiliata a inizio partita, detto per intero. */
export function questText(q: Quest, card: (code: string) => CardDef): string {
  const left = q.need - q.n;
  const todo = [
    ...(q.done ? [] : [`«${card(q.key).name}» (l'ha messa nel tuo mazzo)`]),
    ...(left > 0 ? [left === 1 ? "un'altra carta creata" : `altre ${left} carte create`] : []),
  ];
  const back = `${card(q.code).name} è in esilio`;
  return todo.length ? `${back}: torna in gioco quando hai giocato ${todo.join(' e ')}.` : `${back} e ha finito il suo compito: torna in gioco appena c'è posto.`;
}

export function UnitCard({
  u,
  card,
  pending,
  peek,
  act,
  move,
  flash,
  fx,
  fxColor,
  onClick,
}: {
  u?: UnitView;
  card?: CardDef;
  pending?: boolean;
  /** Carta avversaria non ancora svelata che vedi in anticipo: tratteggiata ma col suo nome. */
  peek?: boolean;
  act?: 'can' | 'on' | null;
  /** «can»: si può spostare; un numero: rione dove la sposterai. */
  move?: 'can' | number | null;
  flash?: boolean;
  /** Durante lo svelamento: l'animazione di quello che le è appena successo, e se è lei a fare l'effetto. */
  fx?: CardFx;
  /** Il colore del momento dell'effetto in corso (grigio se non ha fatto niente). */
  fxColor?: string;
  onClick?: () => void;
}) {
  const fxCls = fxClass(fx);
  const fxStyle = fxVars(fx, fxColor);
  if (u?.hidden) {
    return (
      <div className={`card ucard hidden ${flash ? 'flash' : ''} ${fxCls}`} style={fxStyle} onClick={onClick} title="Carta coperta">
        <FxBadges fx={fx} />
        <span className="q">?</span>
      </div>
    );
  }
  if (u?.token) {
    return (
      <div className={`card ucard token ${u.shield ? 'shielded' : ''} ${flash ? 'flash' : ''} ${fxCls}`} style={fxStyle} onClick={onClick} title={`${W.token}: ${u.name}`}>
        <FxBadges fx={fx} />
        {u.shield > 0 && (
          <span className="shd" title="Scudo: la prossima perdita non conta">
            ⛨{u.shield > 1 ? u.shield : ''}
          </span>
        )}
        <HeldMark u={u} />
        <div className="name">{u.name}</div>
        <span className="pres">{u.pres}</span>
        <div className="name kind">{W.token}</div>
      </div>
    );
  }
  if (!card) return null;
  const pres = u ? (u.pres ?? 0) : card.presence;
  // Appena svelata: si gira, e brilla del colore della sua rarità.
  const played = fx?.main === 'played';
  return (
    <div
      className={`card ucard ${pending || peek ? 'pending' : ''} ${peek ? 'peek' : ''} ${u?.silenced ? 'dull' : ''} ${u?.shield ? 'shielded' : ''} ${flash ? 'flash' : ''} ${played ? `rar-${card.rarity}` : ''} ${fxCls}`}
      style={played ? ({ ...fxStyle, '--rar': RARITY_COLOR[card.rarity] } as CSSProperties) : fxStyle}
      onClick={onClick}
      title={peek ? `${card.name}: l'avversario la giocherà qui` : card.name}
    >
      <FxBadges fx={fx} />
      {act && <span className={`act ${act === 'on' ? 'on' : ''}`}>{act === 'on' ? 'ON' : 'A'}</span>}
      {u?.textOf && (
        <span className="xtra txt" title={`Ha il testo di ${u.textOf} al posto del suo`}>
          ⇄
        </span>
      )}
      {(u?.doubled || u?.twice) && (
        <span className="dbl" title={u.twice ? 'Effetto raddoppiato: lo fa due volte' : 'Doppio: i suoi «Sempre» contano doppio'}>
          ×2
        </span>
      )}
      {u?.tagged && (
        <span className="tagd" title="Contrassegnata: alcuni effetti colpiscono o contano le carte con questo segno">
          ◎
        </span>
      )}
      {(u?.shield ?? 0) > 0 && (
        <span className="shd" title={u!.shield === 1 ? `Scudo: la prossima perdita di ${W.pres} non conta` : `${u!.shield} Scudi: le prossime ${u!.shield} perdite di ${W.pres} non contano`}>
          ⛨{u!.shield > 1 ? u!.shield : ''}
        </span>
      )}
      <HeldMark u={u} />
      {(u?.delays.length ?? 0) > 0 && (
        <span
          className={`wait ${u!.doubled || u!.twice ? 'low' : ''}`}
          title={u!.delays.map((d) => `Ritardo: scatta alla fine del turno ${d.at}`).join('\n')}
        >
          ⏳{u!.delays[0].left}
          {u!.delays.length > 1 ? '+' : ''}
        </span>
      )}
      {move !== undefined && move !== null && (
        <span className={`mv ${move === 'can' ? '' : 'on'}`} title={move === 'can' ? 'Spostabile: puoi spostarla' : `La sposti nel ${W.zone} ${move + 1}`}>
          {move === 'can' ? '⇄' : `→${move + 1}`}
        </span>
      )}
      {(u?.extra.length ?? 0) > 0 && (
        <span className="xtra" title={`Ha anche il testo di: ${u!.extra.map((x) => x.label).join(', ')}`}>
          +{u!.extra.length}
        </span>
      )}
      <Emblem card={card} />
      <span className={`pres ${u && pres > card.presence ? 'up' : u && pres < card.presence ? 'down' : ''}`}>{pending || peek ? card.presence : pres}</span>
      <div className="name">{pending ? 'da svelare' : card.name}</div>
      <MomentBar card={card} silenced={u?.silenced} />
    </div>
  );
}

/** «+3 Influenza da Lampionaia: adesso conta (finché Lampionaia è in gioco e stai vincendo questo rione)». */
export const heldLine = (h: HeldView): string =>
  h.from ? `${h.what} da ${h.from}${h.mine ? '' : ' (avversaria)'}: ${h.on ? 'adesso conta' : 'adesso non conta'}${h.until ? ` («${h.until}»)` : ''}` : `${h.what} ${h.until}`;

/** Influenza «finché…»: ◐ acceso mentre conta, spento quando la condizione non è vera. */
function HeldMark({ u }: { u?: UnitView }) {
  if (!u?.held.length) return null;
  return (
    <span className={`hold ${u.held.some((h) => h.on) ? 'on' : ''}`} title={u.held.map(heldLine).join('\n')}>
      ◐
    </span>
  );
}

function fxClass(fx?: CardFx): string {
  if (!fx) return '';
  const nothing = fx.badges.some((b) => b.k === 'nothing');
  const goal = fx.badges.some((b) => b.k === 'goal');
  return `${fx.main ? `fx-${fx.main}` : ''} ${fx.src ? 'fx-src' : ''} ${fx.src && nothing ? 'fx-none' : ''} ${goal ? 'fx-goal' : ''} ${fx.hit ? 'fx-hit' : ''}`;
}

function fxVars(fx?: CardFx, color?: string): CSSProperties | undefined {
  if (!fx) return undefined;
  const v: Record<string, string> = {};
  if (fx.src && color) v['--fxc'] = color;
  if (fx.dx) v['--dx'] = String(fx.dx);
  return v as CSSProperties;
}

/** Le scritte che salgono sulla carta durante lo svelamento: «+2», «⇄ Spostata», «✖ Eliminata»… */
export function FxBadges({ fx }: { fx?: CardFx }) {
  if (!fx?.badges.length) return null;
  return (
    <span className="fxbs" aria-hidden>
      {fx.badges.slice(0, 3).map((b, i) => (
        <span key={i} className={`fxb fxb-${b.k}`}>
          {/* L'icona non va mai a capo da sola. */}
          {b.t.replace(' ', '\u00a0')}
        </span>
      ))}
    </span>
  );
}

/** part: solo una parte del testo (vedi PART_OF), per una carta che ha ottenuto solo quella. */
export function EffectLines({ card, part }: { card: CardDef; part?: string | null }) {
  const texts = cardTexts(part && PART_OF[part] ? { ...card, effects: card.effects.filter(PART_OF[part]) } : card);
  if (texts.length === 0) return <div className="effect-line muted">Nessun effetto.</div>;
  return (
    <>
      {texts.map((t, i) => (
        <div key={i} className="effect-line">
          {t.after && <span className="tag" style={{ background: '#f4f4f4' }}>Dopo l'obiettivo</span>}
          <span className="tag" style={{ background: t.color }}>
            {t.label}
          </span>
          {t.body}
        </div>
      ))}
    </>
  );
}

/** I talenti di una carta. req: quelli che chiede l'Imprevisto del suo rione; changed: quelli dati (1) o tolti (−1) dagli effetti. */
export function Talents({ card, req = [], changed = {} }: { card: CardDef; req?: Ability[]; changed?: Partial<Record<Ability, 1 | -1>> }) {
  const list = [...card.talents, ...ABILITIES.filter((a) => changed[a] === 1)];
  return (
    <div className="talents">
      <b>{list.length === 1 ? 'Talento' : 'Talenti'}</b>
      {list.map((a) => {
        const lost = changed[a] === -1;
        const asked = !lost && req.includes(a);
        return (
          <span
            key={a}
            className={`chip ${asked ? 'req' : ''} ${lost ? 'lost' : ''}`}
            title={lost ? 'Tolto da un effetto' : `${changed[a] === 1 ? 'Dato da un effetto. ' : ''}${asked ? `Lo chiede l'${W.threat} di questo ${W.zone}` : ''}` || undefined}
          >
            {changed[a] === 1 ? '▲ ' : lost ? '▼ ' : ''}
            {ABILITY_NAMES[a]}
            {asked ? ' ✓' : ''}
          </span>
        );
      })}
      {list.length === 0 && <span className="muted">nessuno</span>}
    </div>
  );
}

/** changed: i talenti che gli effetti hanno dato o tolto a una carta in gioco. */
/** Perché una carta creata non sta nei mazzi. */
export const ONLY_TEXT = { effect: 'Speciale: arriva solo con un effetto', draft: 'Da finire: non esce ancora in partita', new: 'Mai salvata: non esce ancora in partita' } as const;

export function BigCard({ card, threat, extra, changed = {} }: { card: CardDef; threat?: Threat | null; extra?: ReactNode; changed?: Partial<Record<Ability, 1 | -1>> }) {
  const fam = card.family;
  const ev = card.kind === 'event';
  return (
    <div className="bigcard">
      <div className="head">
        <div className="card" style={{ border: 0, background: 'transparent', overflow: 'visible' }}>
          <Emblem card={card} size={64} />
        </div>
        <div className="grow">
          <h3>{card.name}</h3>
          <div className="muted small">{card.epithet}</div>
          {card.team && <div className="small">Squadra: {card.team}</div>}
          {card.next && <div className="small">Forma successiva: {cardName(card.next)}</div>}
          {card.only && <div className="small mine" style={{ marginLeft: 0 }}>{ONLY_TEXT[card.only]}</div>}
          <div className="row wrap" style={{ marginTop: 6, gap: 6 }}>
            <span className="chip" style={{ borderColor: FACTION_COLOR[card.faction] }}>
              {FACTION_ONE[card.faction]}
            </span>
            <span className="chip" style={{ borderColor: RARITY_COLOR[card.rarity] }}>
              {RARITY_NAMES[card.rarity]}
            </span>
            {ev ? (
              <span className="chip ev">Evento</span>
            ) : (
              <span className="chip">
                {FAMILY_GLYPH[fam]} {FAMILY_NAMES[fam]}
              </span>
            )}
          </div>
        </div>
        <div style={{ textAlign: 'center' }}>
          <Die n={card.cost} size={34} />
          {ev ? (
            <div className="muted small" style={{ marginTop: 4 }}>
              Evento
            </div>
          ) : (
            <>
              <div style={{ fontSize: 28, fontWeight: 900, lineHeight: 1.1 }}>{card.presence}</div>
              <div className="muted small">{W.pres}</div>
            </>
          )}
        </div>
      </div>
      {extra}
      <div>
        <EffectLines card={card} />
      </div>
      {ev && (
        <div className="small muted">
          Evento: quando lo giochi fa il suo effetto nel {W.zone} scelto, poi va negli scarti. Non occupa posti e non ha {W.pres}.
        </div>
      )}
      {!ev && <Talents card={card} req={threat?.abilities ?? []} changed={changed} />}
      <div className="lore">{card.lore}</div>
    </div>
  );
}

export function Modal({ onClose, children, title, behind }: { onClose: () => void; children: ReactNode; title?: string; /** Una decorazione fra lo sfondo e la finestra. */ behind?: ReactNode }) {
  useBack(onClose, 2);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onClick={onClose}>
      {behind}
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="row" style={{ padding: '10px 12px 0' }}>
          <b className="grow">{title}</b>
          <button className="icon-btn" onClick={onClose} aria-label="Chiudi">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

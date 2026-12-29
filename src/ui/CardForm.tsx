// Il modulo di una carta nell'EDITOR: numeri, effetti e, per quelle create da te, anche nome, banda, talenti e storia.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CardOverride } from '../data/catalog';
import { CUSTOM_LIMITS, checkCustomCard, isCustomCode, usersOf } from '../data/custom';
import { CONFIG } from '../engine/config';
import { cardTexts, validateCardNumbers, validateEffects } from '../engine/effects/compile';
import { idleWarning } from '../engine/effects/idle';
import { ABILITY_NAMES, FACTION_NAMES, FAMILY_NAMES, RARITY_NAMES, W } from '../engine/theme';
import { ABILITIES, FAMILIES, FAMILY_ABILITIES, type Ability, type CardDef, type EffectSpec, type Faction, type Family, type Rarity } from '../engine/types';
import { useDraft } from './back';
import { useKeptDraft } from './drafts';
import { BigCard, Die, Modal, RARITY_COLOR } from './common';
import { EffectBox, cardOptions } from './EffectBox';
import { Pick, SaveBar, useHistory, useUndoKey, type PickOption } from './editorParts';
import { addEffect, duplicateEffect, fromSpec, moveEffect, reviveEffects, setKind, toSpecs, type EditEffect } from './editorSpecs';

const BANDS: Record<Rarity, { cost: string; table: string; note: string }> = {
  1: { cost: '1–3', table: '1→2, 2→3, 3→5', note: 'effetto semplice, ~+1/+2; mai eliminare, copiare, silenziare o creare pedine' },
  2: { cost: '1–4', table: '1→4, 2→5, 3→7, 4→8', note: 'effetto normale, nessun malus' },
  3: { cost: '1–4', table: '1→4, 2→6, 3→7, 4→9', note: `effetto forte: fino a −2 ${W.pres}` },
  4: { cost: '2–5', table: '2→9, 3→11, 4→12, 5→14', note: `effetto forte: da −1 a −3 ${W.pres}` },
  5: { cost: '3–5', table: '3→11, 4→13, 5→15', note: `effetto forte: da −1 a −3 ${W.pres}` },
};
const FACTIONS: Faction[] = ['hero', 'villain', 'neutral'];
const ONLY_OPTIONS: PickOption[] = [
  { v: '', label: 'nei mazzi e fra le carte a caso' },
  { v: 'effect', label: 'speciale: solo con un effetto' },
  { v: 'draft', label: 'da finire: non esce ancora' },
];

interface Draft {
  name: string;
  epithet: string;
  faction: Faction;
  rarity: Rarity;
  family: Family;
  talents: Ability[];
  lore: string;
  team: string;
  next: string;
  /** Dove si trova: nei mazzi (''), solo con un effetto, o ancora da finire. */
  only: '' | 'effect' | 'draft';
  cost: number;
  presence: number;
  isEvent: boolean;
  effects: EditEffect[];
}
const draftOf = (c: CardDef): Draft => ({
  name: c.name,
  epithet: c.epithet,
  faction: c.faction,
  rarity: c.rarity,
  family: c.family,
  talents: c.talents,
  lore: c.lore,
  team: c.team ?? '',
  next: c.next ?? '',
  // Una carta mai salvata, salvandola, va nei mazzi (se non scegli altro).
  only: c.only === 'effect' || c.only === 'draft' ? c.only : '',
  cost: c.cost,
  presence: c.presence,
  isEvent: c.kind === 'event',
  effects: c.effects.filter((e) => e.template !== 'none').map(fromSpec),
});
/** Per dire se è cambiato qualcosa: il numero interno degli effetti non conta. */
const plainDraft = (d: Draft) => JSON.stringify({ ...d, effects: d.effects.map(({ id: _id, ...e }) => e) });

/** Una bozza ritrovata: i campi che non si leggono restano quelli della carta. */
function reviveDraft(x: Record<string, unknown>, base: Draft): Draft {
  const text = (k: 'name' | 'epithet' | 'lore' | 'team' | 'next') => (typeof x[k] === 'string' ? (x[k] as string) : base[k]);
  const num = (k: 'cost' | 'presence') => (typeof x[k] === 'number' ? (x[k] as number) : base[k]);
  const one = <T,>(k: 'faction' | 'rarity' | 'family', all: readonly T[]) => (all.includes(x[k] as T) ? (x[k] as T) : (base[k] as T));
  return {
    name: text('name'),
    epithet: text('epithet'),
    lore: text('lore'),
    team: text('team'),
    next: text('next'),
    only: x.only === 'effect' || x.only === 'draft' ? x.only : x.only === '' ? '' : base.only,
    faction: one('faction', FACTIONS),
    rarity: one('rarity', [1, 2, 3, 4, 5] as Rarity[]),
    family: one('family', FAMILIES),
    talents: Array.isArray(x.talents) ? (x.talents as Ability[]).filter((a) => ABILITIES.includes(a)) : base.talents,
    cost: num('cost'),
    presence: num('presence'),
    isEvent: x.isEvent === true,
    effects: reviveEffects(x.effects),
  };
}

/** Gli effetti di una carta che si possono copiare: ognuno con quelli legati a lui. */
export function effectGroups(c: CardDef): EffectSpec[][] {
  const out: EffectSpec[][] = [];
  for (const e of c.effects) {
    if (e.template === 'none') continue;
    if (e.link && out.length) out[out.length - 1].push(e);
    else out.push([e]);
  }
  return out;
}
const groupText = (c: CardDef, group: EffectSpec[]) =>
  cardTexts({ ...c, effects: group })
    .map((x) => `${x.label}: ${x.body}`)
    .join(' ');

/** Un gruppo di campi che si può chiudere; chiuso dice in breve che cosa c'è dentro. */
export function Section({ title, summary, open, children }: { title: string; summary?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details className="ed-sec" open={open}>
      <summary>
        <b>{title}</b> {summary && <span className="muted small">{summary}</span>}
      </summary>
      <div className="ed-sec-in">{children}</div>
    </details>
  );
}

/** I dodici talenti divisi per famiglia. */
export function TalentPick({ value, onToggle, max }: { value: Ability[]; onToggle: (a: Ability) => void; max?: number }) {
  return (
    <div className="talent-pick">
      {FAMILIES.map((f) => (
        <div key={f} className="talent-fam">
          <div className="muted small">{FAMILY_NAMES[f]}</div>
          {FAMILY_ABILITIES[f].map((a) => (
            <label key={a} className="row small">
              <input type="checkbox" checked={value.includes(a)} disabled={max !== undefined && !value.includes(a) && value.length >= max} onChange={() => onToggle(a)} />
              {ABILITY_NAMES[a]}
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}

export function CardForm({
  card,
  original,
  modified,
  allCards,
  onDirty,
  onShare,
  onSave,
  onSaveCustom,
  onReset,
  onDelete,
  onDuplicate,
  onTry,
  onPower,
  scene,
  onScene,
  resume,
  onResumed,
}: {
  card: CardDef;
  /** La carta del catalogo senza le tue modifiche; assente per le carte create. */
  original?: CardDef;
  modified: boolean;
  /** Tutte le carte (per «una carta precisa» e per i nomi già usati). */
  allCards: CardDef[];
  /** Dice se ci sono modifiche non salvate. */
  onDirty: (dirty: boolean) => void;
  onShare: () => void;
  onSave: (o: CardOverride) => void;
  onSaveCustom: (c: CardDef) => void;
  onReset: () => void;
  onDelete: () => void;
  onDuplicate: (c: CardDef) => void;
  /** Una partita di prova con la carta come si vede adesso. */
  onTry: (c: CardDef) => void;
  /** «Quanto è forte?», con la carta come si vede adesso. */
  onPower: (c: CardDef) => void;
  /** Da dove comincia la prova, in breve; onScene la fa scegliere. */
  scene: string;
  onScene: (c: CardDef) => void;
  /** Una bozza da riprendere (modifiche non salvate di prima). */
  resume?: Record<string, unknown> | null;
  onResumed: () => void;
}) {
  const isCustom = !original;
  const [initial] = useState(() => draftOf(card));
  const { value: d, set, undo, canUndo } = useHistory(initial);
  const form = useRef<HTMLDivElement>(null);
  useUndoKey(undo, form);
  const patch = (p: Partial<Draft>, field?: string) => set((v) => ({ ...v, ...p }), field);
  /** Gli effetti aperti: tutti se è uno solo, altrimenti si aprono toccandoli. */
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set(initial.effects.length === 1 ? [initial.effects[0].id] : []));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [full, setFull] = useState(false);

  const draftText = plainDraft(d);
  const markSaved = useDraft(draftText, onDirty);
  const [savedText, setSavedText] = useState(draftText);
  const dirty = draftText !== savedText;
  /** Mai salvata: si può salvare anche così com'è. */
  const fresh = card.only === 'new';
  useKeptDraft({ kind: 'card', code: card.code, name: isCustom ? d.name.trim() || card.name : card.name }, dirty, draftText);
  // Una bozza ripresa è una modifica come le altre: con «Annulla» si torna alla carta salvata.
  const resumed = useRef<unknown>(null);
  useEffect(() => {
    if (!resume || resumed.current === resume) return;
    resumed.current = resume;
    set(reviveDraft(resume, initial));
    onResumed();
  }, [resume, set, initial, onResumed]);

  const { effects, isEvent } = d;
  const kind = isEvent ? ('event' as const) : undefined;
  const specs = useMemo(() => toSpecs(effects), [effects]);
  const pres = isEvent ? 0 : d.presence;
  const teamV = d.team.trim().replace(/\s+/g, ' ');
  const preview: CardDef = useMemo(() => {
    const { kind: _k, team: _t, next: _n, only: _o, ...plain } = card;
    const identity = isCustom ? { name: d.name.trim(), epithet: d.epithet.trim(), faction: d.faction, rarity: d.rarity, family: d.family, talents: d.talents, lore: d.lore.trim() } : {};
    const extra = { ...(teamV ? { team: teamV } : {}), ...(d.next ? { next: d.next } : {}), ...(isCustom && d.only ? { only: d.only } : {}) };
    return { ...plain, ...identity, ...extra, ...(isEvent ? { kind: 'event' as const } : {}), cost: d.cost, presence: isEvent ? 0 : d.presence, effects: specs };
  }, [card, d, isCustom, isEvent, specs, teamV]);

  const nextChoices = useMemo(() => cardOptions(allCards.filter((c) => c.code !== card.code), isCustomCode), [allCards, card.code]);
  const names = useMemo(() => new Map(allCards.map((c) => [c.code, c.name])), [allCards]);
  const teams = useMemo(() => [...new Set(allCards.map((c) => c.team).filter((t): t is string => !!t))].sort((a, b) => a.localeCompare(b, 'it')), [allCards]);
  const otherNames = useMemo(() => allCards.filter((c) => c.code !== card.code).map((c) => c.name), [allCards, card.code]);
  const usedBy = useMemo(() => (isCustom ? usersOf(card.code, allCards) : []), [isCustom, allCards, card.code]);
  const error = useMemo(
    () => (isCustom ? checkCustomCard(preview, { names: otherNames }).error : (validateCardNumbers(d.cost, pres, kind) ?? validateEffects(specs, kind))),
    [isCustom, preview, otherNames, d.cost, pres, kind, specs],
  );
  const text = useMemo(() => {
    try {
      return cardTexts(preview)
        .map((x) => `${x.label}: ${x.body}`)
        .join(' ');
    } catch {
      return '';
    }
  }, [preview]);

  const saved = () => {
    markSaved();
    setSavedText(draftText);
  };
  const save = () => {
    if (isCustom) {
      const r = checkCustomCard(preview, { names: otherNames });
      if (!r.card) return;
      saved();
      onSaveCustom(r.card);
      return;
    }
    saved();
    const o: CardOverride = { cost: d.cost, presence: pres, effects: specs };
    if (isEvent !== (original.kind === 'event')) o.kind = isEvent ? 'event' : 'character';
    if (teamV !== (original.team ?? '')) o.team = teamV;
    if (d.next !== (original.next ?? '')) o.next = d.next;
    onSave(o);
  };
  // Un talento scelto va in fondo: il primo resta il principale.
  const toggleTalent = (a: Ability) => patch({ talents: d.talents.includes(a) ? d.talents.filter((x) => x !== a) : [...d.talents, a] });
  const openOnly = (id: number, on: boolean) =>
    setOpen((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  /** Un effetto nuovo (o copiato) si apre da solo. */
  const withNew = (next: EditEffect[]) => {
    for (const e of next) if (!effects.some((x) => x.id === e.id)) openOnly(e.id, true);
    patch({ effects: next });
  };

  /** Gli effetti delle altre carte, da copiare qui. */
  const copyOptions = (): PickOption[] =>
    allCards.filter((c) => c.code !== card.code).flatMap((c) => effectGroups(c).map((g, k) => ({ v: `${c.code}/${k}`, label: groupText(c, g), group: c.name })));
  const copied = (v: string): EffectSpec[] => {
    const [code, k] = v.split('/');
    const c = allCards.find((x) => x.code === code);
    return c ? (effectGroups(c)[Number(k)] ?? []) : [];
  };
  const whyNotCopy = (v: string): string | null => {
    const next = [...specs, ...copied(v)];
    if (next.length > CONFIG.maxEffects) return `gli effetti sarebbero più di ${CONFIG.maxEffects}`;
    return validateEffects(next, kind)?.replace(/^Effetto \d+: /, '').replace(/\.$/, '') ?? null;
  };

  const rarity = isCustom ? d.rarity : card.rarity;
  const band = BANDS[rarity];
  const hasObjective = effects.some((e) => e.moment === 'objective');
  const nextName = d.next ? (names.get(d.next) ?? d.next) : '';

  return (
    <div className="panel ed-form" ref={form}>
      <div className="row wrap">
        <h3 style={{ margin: 0 }} className="grow">
          {isCustom ? d.name.trim() || card.name : card.name} <span className="muted small">{card.code}</span>
          {isCustom && <span className="mine">✎ creata da te</span>}
        </h3>
        {(modified || isCustom) && (
          <button className="btn small" onClick={onShare} title={isCustom ? 'Manda questa carta con un link' : 'Manda questa carta modificata con un link'}>
            Condividi
          </button>
        )}
        {modified && (
          <button className="btn small" onClick={onReset}>
            Ripristina originale
          </button>
        )}
        <button className="btn small" disabled={!!error} onClick={() => onDuplicate(preview)} title="Crea una carta nuova, tua, partendo da questa (con le modifiche che vedi)">
          Copia come nuova
        </button>
        {isCustom && !confirmDelete && (
          <button className="btn small danger" onClick={() => setConfirmDelete(true)}>
            Elimina
          </button>
        )}
      </div>
      {confirmDelete && (
        <div className="row wrap confirm-box">
          <span className="grow small">
            Eliminare per sempre «{card.name}»? Sparisce anche dai mazzi che la contengono (le partite già cominciate non cambiano).
            {usedBy.length > 0 && (
              <>
                {' '}
                <b>Attenzione:</b> {usedBy.map((n) => `«${n}»`).join(', ')} {usedBy.length === 1 ? 'la indica nei suoi effetti e perde' : 'la indicano nei loro effetti e perdono'}{' '}
                quell'effetto.
              </>
            )}
          </span>
          <button className="btn small" onClick={() => setConfirmDelete(false)}>
            No
          </button>
          <button className="btn small danger" onClick={onDelete}>
            Sì, elimina
          </button>
        </div>
      )}
      {isCustom && (
        <>
          <div className="params">
            <label className="field">
              <span>Nome (fino a {CUSTOM_LIMITS.name} lettere)</span>
              <input value={d.name} maxLength={CUSTOM_LIMITS.name} onChange={(e) => patch({ name: e.target.value }, 'name')} />
            </label>
            <Pick label="Rarità" value={String(d.rarity)} options={([1, 2, 3, 4, 5] as Rarity[]).map((r) => ({ v: String(r), label: RARITY_NAMES[r] }))} onChange={(v) => patch({ rarity: Number(v) as Rarity })} />
            <Pick label="Banda" value={d.faction} options={FACTIONS.map((f) => ({ v: f, label: FACTION_NAMES[f] }))} onChange={(v) => patch({ faction: v as Faction })} />
            <Pick label="Famiglia" value={d.family} options={FAMILIES.map((f) => ({ v: f, label: FAMILY_NAMES[f] }))} onChange={(v) => patch({ family: v as Family })} />
            <Pick label="Dove si trova" value={d.only} options={ONLY_OPTIONS} onChange={(v) => patch({ only: v as Draft['only'] })} />
          </div>
          {(fresh || d.only) && (
            <div className="muted small" role="note">
              {d.only === 'effect'
                ? usedBy.length
                  ? `Non sta nei mazzi e non esce mai a caso: la portano in gioco ${usedBy.map((n) => `«${n}»`).join(', ')}.`
                  : 'Non sta nei mazzi e non esce mai a caso: arriva solo con un effetto che la indica (per esempio «Crea carte in mano» → una carta precisa, o la sua squadra). Per adesso nessuna carta la indica.'
                : d.only === 'draft'
                  ? 'Da finire: non sta nei mazzi, non esce a caso e il bot non la usa. Puoi provarla con «▶ Prova».'
                  : 'Mai salvata: finché non premi «Salva» non esce in partita e il bot non la usa.'}
            </div>
          )}
          <Section title="Talenti" summary={d.talents.map((a) => ABILITY_NAMES[a]).join(', ') || 'nessuno'} open={d.talents.length === 0}>
            <span className="muted small">
              Quanti vuoi, anche nessuno: +{CONFIG.affinity.perTalent} {W.pres} per ognuno che l'{W.threat} del suo {W.zone} chiede, fino a +{CONFIG.affinity.max}.
            </span>
            <TalentPick value={d.talents} onToggle={toggleTalent} />
            {d.talents.length > 1 && <span className="muted small">Il primo talento (lo usano alcuni effetti) è {ABILITY_NAMES[d.talents[0]]}.</span>}
          </Section>
          <Section title="Soprannome e storia" summary={d.epithet.trim() || 'facoltativi'}>
            <label className="field">
              <span>Soprannome</span>
              <input value={d.epithet} maxLength={CUSTOM_LIMITS.epithet} onChange={(e) => patch({ epithet: e.target.value }, 'epithet')} />
            </label>
            <label className="field">
              <span>Storia (fino a {CUSTOM_LIMITS.lore} lettere)</span>
              <textarea rows={2} value={d.lore} maxLength={CUSTOM_LIMITS.lore} onChange={(e) => patch({ lore: e.target.value }, 'lore')} />
            </label>
          </Section>
        </>
      )}
      <div className="row wrap ed-nums">
        <label className="field">
          <span>Costo (0–9)</span>
          <div className="row">
            <Die n={d.cost} size={26} />
            <input type="number" inputMode="numeric" min={0} max={9} value={d.cost} onChange={(e) => patch({ cost: Number(e.target.value) }, 'cost')} style={{ width: 64 }} />
          </div>
        </label>
        {!isEvent && (
          <label className="field">
            <span>{W.pres} (−10–30)</span>
            <input type="number" min={-10} max={30} value={d.presence} onChange={(e) => patch({ presence: Number(e.target.value) }, 'presence')} style={{ width: 80 }} />
          </label>
        )}
        <label className="field">
          <span>Tipo</span>
          <select
            value={isEvent ? 'event' : 'character'}
            onChange={(e) => {
              const ev = e.target.value === 'event';
              patch({ isEvent: ev, effects: setKind(effects, ev ? 'event' : undefined) });
            }}
          >
            <option value="character">Personaggio</option>
            <option value="event">Evento</option>
          </select>
        </label>
      </div>
      <Section title="Quanto deve valere" summary={`${RARITY_NAMES[rarity]}: Costo ${band.cost}`}>
        <div className="small">
          <b style={{ color: RARITY_COLOR[rarity] }}>{RARITY_NAMES[rarity]}</b>: Costo {band.cost}; {W.pres} per Costo {band.table}; {band.note}.
          {original && (
            <>
              <br />
              Originale: Costo {original.cost}, {original.kind === 'event' ? 'Evento' : `${W.pres} ${original.presence}`}.
            </>
          )}
        </div>
        <div className="row wrap">
          <button type="button" className="btn small" disabled={!!error} onClick={() => onPower(preview)} title="Il bot gioca da solo 200 partite, con la carta e senza, e ti dice che differenza fa">
            Quanto è forte?
          </button>
          <span className="muted small">Il bot la prova da solo in 200 partite.</span>
        </div>
      </Section>
      <Section title="Squadra e forma successiva" summary={[teamV, nextName && `poi «${nextName}»`].filter(Boolean).join(', ') || 'facoltative'}>
        <div className="params">
          <label className="field">
            <span>Squadra</span>
            <input value={d.team} list="alea-teams" maxLength={CUSTOM_LIMITS.team} onChange={(e) => patch({ team: e.target.value }, 'team')} />
            <datalist id="alea-teams">
              {teams.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </label>
          <Pick label="Forma successiva" value={d.next} current={nextName || 'nessuna'} options={() => [{ v: '', label: 'nessuna' }, ...nextChoices]} onChange={(next) => patch({ next })} />
        </div>
        <span className="muted small">La forma successiva è la carta in cui si trasforma con gli effetti che la usano (per esempio «Allo scarto: torna in mano nella sua forma successiva»).</span>
      </Section>
      {isEvent && (
        <div className="muted small">
          Evento: quando lo giochi fa il suo effetto e va negli scarti; non occupa posti e non ha {W.pres}, quindi l'effetto deve valere da solo quanto l'{W.pres} di una carta di quel
          Costo. Niente «Sempre», reazioni, «Attiva» né Obiettivi.
        </div>
      )}

      {effects.map((ed, i) => (
        <EffectBox
          key={ed.id}
          effects={effects}
          index={i}
          spec={specs[i]}
          isEvent={isEvent}
          cards={() => cardOptions(allCards, isCustomCode)}
          cardName={(code) => names.get(code) ?? code}
          open={open.has(ed.id)}
          warning={idleWarning(specs, i, preview)}
          hasObjective={hasObjective}
          canAdd={effects.length < CONFIG.maxEffects}
          onToggle={() => openOnly(ed.id, !open.has(ed.id))}
          onChange={(next, field) => patch({ effects: next }, field)}
          onMove={(by) => patch({ effects: moveEffect(effects, i, by) })}
          onDuplicate={() => withNew(duplicateEffect(effects, i))}
          onRemove={() => patch({ effects: effects.filter((_, k) => k !== i) })}
        />
      ))}
      {effects.length < CONFIG.maxEffects && (
        <div className="row wrap">
          <button className="btn grow" onClick={() => withNew(addEffect(effects, kind))}>
            + Aggiungi un effetto
          </button>
          <Pick bare long chips={false} label="Copia un effetto da un'altra carta" value="" current="Copia da un'altra carta…" options={copyOptions} check={whyNotCopy} onChange={(v) => withNew([...effects, ...copied(v).map(fromSpec)])} />
        </div>
      )}
      <div className="ed-full">
        <div className="muted small" style={{ marginBottom: 4 }}>
          Anteprima per i giocatori
        </div>
        <div className="panel" style={{ background: 'var(--bg2)', padding: 0 }}>
          <BigCard card={preview} />
        </div>
      </div>
      <SaveBar
        title={
          <>
            <Die n={d.cost} size={18} /> {preview.name || 'Senza nome'} {isEvent ? <span className="muted">Evento</span> : <b className="gold">{d.presence}</b>}
          </>
        }
        text={text || 'Nessun effetto.'}
        error={error}
        dirty={dirty || fresh}
        canUndo={canUndo}
        onUndo={undo}
        onOpen={() => setFull(true)}
        onTry={() => onTry(preview)}
        tryTitle="Comincia subito una partita con questa carta in mano e i Dadi per giocarla (senza salvarla)"
        scene={scene}
        onScene={() => onScene(preview)}
        onSave={save}
      />
      {full && (
        <Modal onClose={() => setFull(false)} title="Anteprima">
          <BigCard card={preview} />
        </Modal>
      )}
    </div>
  );
}

// EDITOR degli Imprevisti: nome, luogo, talenti che chiedono (affinità) e fino a 3 regole per il loro rione; in più se ne
// creano di nuovi. Le modifiche si ricontrollano sempre (threatsWith).
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_THREAT_ABILITIES,
  THREAT_LIMITS,
  customOverride,
  isCustomThreat,
  minAbilities,
  nextThreatId,
  ruleRefs,
  sameThreatName,
  threatRefs,
  uniqueThreatName,
  validateThreat,
  withRuleRefs,
  type ThreatOverride,
  type ThreatOverrides,
} from '../data/threatMods';
import { THREATS } from '../data/threats';
import { CONFIG } from '../engine/config';
import { MAX_THREAT_EFFECTS, REPEATABLE, THREAT_TEMPLATES, THREAT_TEMPLATE_MAP, threatEffectText, threatIdle, threatItFits, threatWithDefaults, tidyThreatEffects, validateThreatEffects } from '../engine/effects/threats';
import { ABILITY_NAMES, W } from '../engine/theme';
import { ABILITIES, type Ability, type CardDef, type Threat, type ThreatEffectSpec } from '../engine/types';
import { useDraft } from './back';
import { dropDraft, useKeptDraft } from './drafts';
import { Section, TalentPick } from './CardForm';
import { Modal, revealEditorForm } from './common';
import { NumberField } from './EffectBox';
import { filterGroup, OTHER } from './editorGroups';
import { Pick, SaveBar, searchOptions, useHistory, useUndoKey } from './editorParts';
import type { ShareRequest } from './ShareDialogs';

const official = (id: string) => THREATS.find((t) => t.id === id);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Le regole con tutti i campi, anche quelli lasciati com'erano. */
const fullEffects = (list: ThreatEffectSpec[] | undefined): ThreatEffectSpec[] => (list ?? []).map((e) => ({ template: e.template, params: threatWithDefaults(THREAT_TEMPLATE_MAP[e.template], e.params) }));

/** Solo ciò che è diverso dall'Imprevisto ufficiale (null: nessuna modifica). */
function diffFrom(orig: Threat, t: Threat): ThreatOverride | null {
  const o: ThreatOverride = {};
  if (t.name !== orig.name) o.name = t.name;
  if (t.place !== orig.place) o.place = t.place;
  if (!same([...t.abilities].sort(), [...orig.abilities].sort())) o.abilities = t.abilities;
  if (!same(fullEffects(t.effects), fullEffects(orig.effects))) o.effects = t.effects ?? [];
  return Object.keys(o).length ? o : null;
}

const rulesText = (t: Pick<Threat, 'abilities' | 'effects'>) =>
  t.effects?.length ? t.effects.map(threatEffectText).join(' ') : t.abilities.length ? 'Nessuna regola: solo affinità.' : 'Nessuna regola e nessuna affinità.';
const talentsText = (a: Ability[]) => a.map((x) => ABILITY_NAMES[x]).join(', ') || 'nessun talento';
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

interface Draft {
  name: string;
  place: string;
  special: boolean;
  abilities: Ability[];
  effects: ThreatEffectSpec[];
}
/** Il gruppo di un filtro: quelli soliti degli Imprevisti davanti, poi gli stessi delle carte. */
const groupOf = (v: string) => {
  const g = filterGroup(v);
  return g === OTHER || ['all', 'cheap', 'costly', 'front', 'back', 'affine', 'plain', 'tokens', 'events', 'chars'].includes(v) ? 'Le più usate' : g;
};

/** Una bozza ritrovata: quello che non si legge resta com'è nell'Imprevisto. */
function reviveDraft(x: Record<string, unknown>, base: Draft): Draft {
  const effects = (Array.isArray(x.effects) ? (x.effects as ThreatEffectSpec[]) : []).filter((e) => e && typeof e.template === 'string' && Object.hasOwn(THREAT_TEMPLATE_MAP, e.template));
  return {
    name: typeof x.name === 'string' ? x.name : base.name,
    place: typeof x.place === 'string' ? x.place : base.place,
    special: x.special === true,
    abilities: Array.isArray(x.abilities) ? (x.abilities as Ability[]).filter((a) => ABILITIES.includes(a)) : base.abilities,
    effects: effects.slice(0, MAX_THREAT_EFFECTS).map((e) => ({ template: e.template, params: threatWithDefaults(THREAT_TEMPLATE_MAP[e.template], e.params) })),
  };
}

export function ThreatEditor({
  threats,
  threatMods,
  cards,
  onChange,
  onShare,
  onMsg,
  onDirty,
  mayLeave,
  onTry,
  scene,
  onScene,
  resume,
  onResumed,
}: {
  /** Gli Imprevisti ufficiali con le modifiche valide, poi quelli creati. */
  threats: Threat[];
  threatMods: ThreatOverrides;
  /** Tutte le carte: per dire quali portano in gioco un Imprevisto creato. */
  cards: CardDef[];
  /** removed: il codice di un Imprevisto creato appena cancellato. */
  onChange: (m: ThreatOverrides, removed?: string) => void;
  onShare: (req: ShareRequest) => void;
  onMsg: (m: string) => void;
  /** Dice se ci sono modifiche non salvate, e di quale Imprevisto. */
  onDirty: (dirty: boolean, id: string) => void;
  /** Si può lasciare l'Imprevisto aperto? (chiede, se ci sono modifiche non salvate) */
  mayLeave: () => boolean;
  onTry: (t: Threat) => void;
  /** Da dove comincia la prova, in breve; onScene la fa scegliere. */
  scene: string;
  onScene: (t: Threat) => void;
  /** Una bozza da riprendere: di quale Imprevisto, e che cosa c'era scritto. */
  resume: { code: string; data: Record<string, unknown> } | null;
  onResumed: () => void;
}) {
  const [id, setId] = useState(resume?.code ?? threats[0].id);
  const [q, setQ] = useState('');
  /** Cambia quando il modulo va riaperto da capo (ripristino). */
  const [again, setAgain] = useState(0);
  const current = threats.find((t) => t.id === id) ?? threats[0];
  const nMine = threats.filter((t) => isCustomThreat(t.id)).length;
  const found = useMemo(() => {
    const byId = new Map(threats.map((t) => [t.id, t]));
    return searchOptions(threats.map((t) => ({ v: t.id, label: t.name, hint: `${t.place} ${talentsText(t.abilities)} ${rulesText(t)}` })), q).map((o) => byId.get(o.v)!);
  }, [threats, q]);
  const usedBy = useMemo(
    () => [...cards.filter((c) => threatRefs(c.effects).includes(current.id)), ...threats.filter((t) => t.id !== current.id && ruleRefs(t.effects).includes(current.id))].map((c) => c.name),
    [cards, threats, current.id],
  );

  function add(from: Threat | null) {
    const newId = nextThreatId(Object.keys(threatMods));
    if (!newId) {
      onMsg(`Hai già 100 ${W.threats} creati: per farne un altro cancellane uno.`);
      return;
    }
    const names = threats.map((t) => t.name);
    const t: Threat = from
      ? { ...structuredClone(from), id: newId, name: uniqueThreatName(`${from.name} (copia)`, names) }
      : { id: newId, name: uniqueThreatName('Nuovo Imprevisto', names), place: 'Rione nuovo', abilities: [] };
    onChange({ ...threatMods, [newId]: customOverride(t) });
    setId(newId);
    onMsg(from ? `Creato «${t.name}», copia di «${from.name}»: cambialo come vuoi e salva.` : `Creato «${t.name}»: scegli nome, luogo, talenti e regole, poi salva.`);
  }

  return (
    <div className="editor-layout">
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button
          className="btn primary"
          onClick={(e) => {
            if (!mayLeave()) return;
            add(null);
            revealEditorForm(e.currentTarget);
          }}
        >
          + Nuovo {W.threat}
        </button>
        {nMine > 0 && <div className="muted small">Quelli creati da te ({nMine}) sono in fondo all'elenco.</div>}
        <input type="search" placeholder="Cerca: nome, luogo, talento, regola…" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Cerca un ${W.threat}`} />
        <div className="ed-list">
          {found.length === 0 && <div className="muted small">Nessun {W.threat} con queste parole.</div>}
          {found.map((t) => (
            <button
              key={t.id}
              className={`ed-item ${t.id === current.id ? 'on' : ''}`}
              onClick={(e) => {
                if (t.id !== current.id && !mayLeave()) return;
                setId(t.id);
                revealEditorForm(e.currentTarget);
              }}
            >
              <div className="grow">
                <div>
                  {t.name} {t.special && <span className="muted small">· speciale</span>}{' '}
                  {isCustomThreat(t.id) ? <span className="mine">✎ tuo</span> : Object.hasOwn(threatMods, t.id) && <span className="mod">● modificato</span>}
                </div>
                <div className="muted small">
                  {t.place} · {talentsText(t.abilities)}
                </div>
                <div className="small" style={{ color: t.effects?.length ? 'var(--text)' : 'var(--muted)' }}>
                  {rulesText(t)}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
      <ThreatForm
        key={`${current.id}/${again}`}
        threat={current}
        threats={threats}
        modified={!isCustomThreat(current.id) && Object.hasOwn(threatMods, current.id)}
        usedBy={usedBy}
        onDirty={(on) => onDirty(on, current.id)}
        onTry={onTry}
        scene={scene}
        onScene={onScene}
        resume={resume?.code === current.id ? resume.data : null}
        onResumed={onResumed}
        onDuplicate={add}
        onSave={(t) => {
          const orig = official(current.id);
          const o = orig ? diffFrom(orig, t) : customOverride(t);
          const next = { ...threatMods };
          if (o) next[current.id] = o;
          else delete next[current.id];
          onChange(next);
          onMsg(o ? `Salvato: ${t.name}.` : `${t.name}: è uguale all'originale, nessuna modifica salvata.`);
        }}
        onReset={() => {
          dropDraft(current.id);
          const next = { ...threatMods };
          delete next[current.id];
          onChange(next);
          setAgain((n) => n + 1);
          onMsg(`Ripristinato: ${official(current.id)?.name}.`);
        }}
        onDelete={() => {
          dropDraft(current.id);
          const next = { ...threatMods };
          delete next[current.id];
          onChange(next, current.id);
          setId(threats[0].id);
          onMsg(`Eliminato «${current.name}».`);
        }}
        onShare={() => onShare({ title: `l'${W.threat} «${current.name}»`, threats: withRuleRefs([current.id], threatMods) })}
      />
    </div>
  );
}

function ThreatForm({
  threat,
  threats,
  modified,
  usedBy,
  onDirty,
  onSave,
  onReset,
  onDelete,
  onDuplicate,
  onShare,
  onTry,
  scene,
  onScene,
  resume,
  onResumed,
}: {
  threat: Threat;
  threats: Threat[];
  modified: boolean;
  /** Le carte che lo portano in gioco. */
  usedBy: string[];
  onDirty: (dirty: boolean) => void;
  onSave: (t: Threat) => void;
  onReset: () => void;
  onDelete: () => void;
  onDuplicate: (t: Threat) => void;
  onShare: () => void;
  onTry: (t: Threat) => void;
  scene: string;
  onScene: (t: Threat) => void;
  resume: Record<string, unknown> | null;
  onResumed: () => void;
}) {
  const orig = official(threat.id);
  const isCustom = !orig;
  const [initial] = useState<Draft>(() => ({
    name: threat.name,
    place: threat.place,
    special: !!threat.special,
    abilities: threat.abilities,
    effects: fullEffects(threat.effects),
  }));
  const { value: d, set, undo, canUndo } = useHistory(initial);
  const form = useRef<HTMLDivElement>(null);
  useUndoKey(undo, form);
  const patch = (p: Partial<typeof d>, field?: string) => set((v) => ({ ...v, ...p }), field);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [full, setFull] = useState(false);

  const draftText = JSON.stringify(d);
  const markSaved = useDraft(draftText, onDirty);
  const [savedText, setSavedText] = useState(draftText);
  useKeptDraft({ kind: 'threat', code: threat.id, name: d.name.trim() || threat.name }, draftText !== savedText, draftText);
  const resumed = useRef<unknown>(null);
  useEffect(() => {
    if (!resume || resumed.current === resume) return;
    resumed.current = resume;
    set(reviveDraft(resume, initial));
    onResumed();
  }, [resume, set, initial, onResumed]);

  const { abilities, effects } = d;
  const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');
  const shown: Threat = { id: threat.id, name: tidy(d.name), place: tidy(d.place), abilities, ...(effects.length ? { effects: tidyThreatEffects(effects) } : {}), ...(d.special ? { special: true } : {}) };
  const error = validateThreat(shown) ?? sameThreatName(threat.id, shown.name, threats);
  const places = useMemo(() => [...new Set(threats.map((t) => t.place))].sort((a, b) => a.localeCompare(b, 'it')), [threats]);

  const toggle = (a: Ability) => patch({ abilities: abilities.includes(a) ? abilities.filter((x) => x !== a) : [...abilities, a] });
  const update = (i: number, e: ThreatEffectSpec, field?: string) => patch({ effects: effects.map((x, k) => (k === i ? e : x)) }, field);
  const free = THREAT_TEMPLATES.filter((t) => REPEATABLE.includes(t.id) || !effects.some((e) => e.template === t.id));
  const setParam = (i: number, key: string, v: string | number, field?: string) => {
    const e = effects[i];
    const params = { ...e.params, [key]: v };
    // «Quella che arriva» e «a chi gioca la carta» hanno senso solo quando succede qualcosa a una carta.
    if (key === 'when' && !threatItFits(e.template, v)) for (const d of THREAT_TEMPLATE_MAP[e.template].params) if (params[d.key] === 'it') params[d.key] = d.def;
    update(i, { ...e, params }, field);
  };

  return (
    <div className="panel ed-form" ref={form}>
      <div className="row wrap">
        <div className="grow">
          <h3 style={{ margin: 0 }}>
            {shown.name || threat.name} <span className="muted small">{threat.id}</span>
            {isCustom && <span className="mine">✎ creato da te</span>}
          </h3>
          {threat.special && !isCustom && (
            <div className="small">
              Speciale: non esce mai a caso. Lo porta in gioco solo l'effetto di una carta («Cambia un {W.threat}» → un {W.threat} preciso).
            </div>
          )}
        </div>
        {(modified || isCustom) && (
          <button className="btn small" onClick={onShare} title={`Manda questo ${W.threat} con un link`}>
            Condividi
          </button>
        )}
        {modified && (
          <button className="btn small" onClick={onReset}>
            Ripristina originale
          </button>
        )}
        <button className="btn small" disabled={!!validateThreat(shown)} onClick={() => onDuplicate(shown)} title={`Crea un ${W.threat} nuovo, tuo, partendo da questo (con le modifiche che vedi)`}>
          Copia come nuovo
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
            Eliminare per sempre «{threat.name}»? Le partite già cominciate non cambiano.
            {usedBy.length > 0 && (
              <>
                {' '}
                <b>Attenzione:</b> {usedBy.map((n) => `«${n}»`).join(', ')} {usedBy.length === 1 ? 'lo porta in gioco e perde' : 'lo portano in gioco e perdono'} quell'effetto.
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

      <div className="params">
        <label className="field">
          <span>Nome (fino a {THREAT_LIMITS.name} lettere)</span>
          <input value={d.name} maxLength={THREAT_LIMITS.name} onChange={(e) => patch({ name: e.target.value }, 'name')} />
        </label>
        <label className="field">
          <span>Luogo (fino a {THREAT_LIMITS.place} lettere)</span>
          <input value={d.place} list="alea-places" maxLength={THREAT_LIMITS.place} onChange={(e) => patch({ place: e.target.value }, 'place')} />
          <datalist id="alea-places">
            {places.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>
        {isCustom && (
          <Pick
            label="Quando esce"
            value={d.special ? 'special' : 'random'}
            options={[
              { v: 'random', label: 'A caso' },
              { v: 'special', label: 'Solo con una carta' },
            ]}
            onChange={(v) => patch({ special: v === 'special' })}
          />
        )}
      </div>
      <div className="muted small">
        Due {W.threats} dello stesso luogo non escono mai nella stessa partita.
        {isCustom && ` «Solo con una carta»: non esce mai a caso. Una carta può portarlo in gioco con l'effetto «Cambia un ${W.threat}» → un ${W.threat} preciso.`}
      </div>

      <Section title="Talenti richiesti" summary={talentsText(abilities)} open>
        <span className="muted small">
          Da {minAbilities(threat.id)} a {MAX_THREAT_ABILITIES}: ogni carta prende +{CONFIG.affinity.perTalent} per ognuno che ha, fino a +{CONFIG.affinity.max}.
        </span>
        <TalentPick value={abilities} onToggle={toggle} max={MAX_THREAT_ABILITIES} />
      </Section>

      <div className="muted small">
        Le regole valgono per tutti e due i giocatori, solo nel {W.zone} dell'{W.threat}, da quando si scopre (il {W.zone} 1 al turno 1, il 2 al turno 2, il 3 al turno 3). Se il {W.zone}{' '}
        viene distrutto o perde gli effetti, non valgono più.
      </div>

      {effects.map((e, i) => {
        const t = THREAT_TEMPLATE_MAP[e.template];
        return (
          <div key={i} className="effect-box" style={{ borderLeftColor: 'var(--gold)' }}>
            <div className="row wrap">
              <b className="grow">Regola {i + 1}</b>
              <button className="btn small danger" onClick={() => patch({ effects: effects.filter((_, k) => k !== i) })}>
                Togli
              </button>
            </div>
            <div className="params">
              <Pick
                label="Che regola è"
                long
                wide
                value={e.template}
                current={t.label}
                options={() =>
                  THREAT_TEMPLATES.filter((x) => x === t || free.includes(x))
                    .map((tt) => ({ v: tt.id, label: tt.label, group: tt.group, hint: threatEffectText({ template: tt.id, params: threatWithDefaults(tt) }) }))
                }
                onChange={(v) => update(i, { template: v, params: threatWithDefaults(THREAT_TEMPLATE_MAP[v]) })}
              />
              {t.params
                .filter((p) => !p.showIf || p.showIf(e.params))
                .map((p) =>
                  p.type === 'int' ? (
                    <NumberField
                      key={p.key}
                      label={`${p.label} (${p.min}–${p.max})`}
                      min={p.min}
                      max={p.max}
                      value={Number(e.params[p.key])}
                      onChange={(n) => setParam(i, p.key, n, `${i}.${e.template}.${p.key}`)}
                    />
                  ) : (
                    <Pick
                      key={p.key}
                      label={p.label}
                      value={String(e.params[p.key])}
                      options={['who', 'f', 'tf', 'uf', 'pf'].includes(p.key) && p.options!.length > 12 ? p.options!.map((o) => ({ ...o, group: p.key !== 'f' ? groupOf(o.v) : filterGroup(o.v) })) : p.options!}
                      onChange={(v) => setParam(i, p.key, v)}
                      check={['which', 'of'].includes(p.key) ? (v) => validateThreatEffects([{ template: e.template, params: { when: e.params.when, [p.key]: v } }]) : undefined}
                    />
                  ),
                )}
            </div>
            <div className="preview">
              <span className="tag" style={{ background: '#e8d9a8' }}>
                {t.group}
              </span>
              {threatEffectText(e)}
            </div>
            {threatIdle(e, threat.id) && (
              <div className="fx-warn" role="note">
                ⚠ {threatIdle(e, threat.id)}
              </div>
            )}
          </div>
        );
      })}
      {effects.length < MAX_THREAT_EFFECTS && free.length > 0 && (
        <button className="btn" onClick={() => patch({ effects: [...effects, { template: free[0].id, params: threatWithDefaults(free[0]) }] })}>
          + Aggiungi una regola
        </button>
      )}
      {effects.length === 0 && <div className="muted small">{abilities.length ? `Senza regole l'${W.threat} conta solo per l'affinità.` : `Senza regole né talenti questo ${W.threat} non fa niente.`}</div>}
      {modified && orig && (
        <div className="muted small">
          Originale: {orig.name}, {orig.place}, {talentsText(orig.abilities)}. {rulesText(orig)}
        </div>
      )}
      <SaveBar
        title={
          <>
            {shown.name || 'Senza nome'} <span className="muted">{shown.place}</span>
          </>
        }
        text={`${cap(talentsText(abilities))}. ${rulesText(shown)}`}
        error={error}
        dirty={draftText !== savedText}
        canUndo={canUndo}
        onUndo={undo}
        onOpen={() => setFull(true)}
        onTry={() => onTry(shown)}
        scene={scene}
        onScene={() => onScene(shown)}
        tryTitle={`Comincia subito una partita con questo ${W.threat} nel primo ${W.zone} (senza salvarlo)`}
        onSave={() => {
          markSaved();
          setSavedText(draftText);
          onSave(shown);
        }}
      />
      {full && (
        <Modal onClose={() => setFull(false)} title="Anteprima">
          <div className="page">
            <h3 style={{ margin: 0 }}>{shown.name}</h3>
            <div className="muted small">
              {shown.place}
              {d.special ? ' · speciale: non esce a caso' : ''}
            </div>
            <div>
              <b>Talenti:</b> {talentsText(abilities)}
            </div>
            {effects.map((e) => (
              <div key={e.template}>{threatEffectText(e)}</div>
            ))}
            {effects.length === 0 && <div className="muted">{rulesText(shown)}</div>}
          </div>
        </Modal>
      )}
    </div>
  );
}

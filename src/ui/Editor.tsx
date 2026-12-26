// EDITOR: per ogni carta, Costo, Influenza e fino a 6 effetti scelti da una lista di modelli;
// in più si creano carte nuove (nome, banda, rarità, famiglia, talenti e storia compresi).
// Ogni modello ha parametri con limiti e genera da solo il testo. Il motore ricontrolla tutto:
// un valore fuori limite viene rifiutato e la carta tiene il suo effetto.
import { useMemo, useRef, useState } from 'react';
import { CARDS, OFFICIAL_OVERRIDES, applyOverrides, type CardOverride, type Overrides } from '../data/catalog';
import { CUSTOM_LIMITS, MAX_CUSTOM, blankCard, checkCustomCard, cleanIncoming, customFor, customRefs, nextCustomCode, uniqueName, usersOf, type MergeResult } from '../data/custom';
import { CONFIG } from '../engine/config';
import { EVENT_ARRIVE, EVENT_MOMENTS, LIMIT_MOMENTS, LINKS, MAX_DELAY, canDelay, delayLabel, eventWording, specDelay, specMoment, specText, validateCardNumbers, validateEffects, withDefaults } from '../engine/effects/compile';
import { CARD_FILTERS, EVENT_FILTERS, FILTER_N, type P } from '../engine/effects/helpers';
import { DRAW_ACTIONS, GS_ACTIONS, GS_PLACE, MOMENTS, TEMPLATE_LIST, TEMPLATES, TRIGGERS, amountKey, type MomentKey, type TemplateDef } from '../engine/effects/templates';
import { MAX_THREAT_EFFECTS } from '../engine/effects/threats';
import { ABILITY_NAMES, FACTION_NAMES, FAMILY_NAMES, RARITY_NAMES, W } from '../engine/theme';
import { FAMILIES, FAMILY_ABILITIES, type Ability, type CardDef, type EffectSpec, type Faction, type Family, type Rarity, type Threat } from '../engine/types';
import { useBack, useDraft } from './back';
import { BigCard, Die, Emblem, RARITY_COLOR, revealEditorForm } from './common';
import type { ShareRequest } from './ShareDialogs';
import { ThreatEditor } from './ThreatEditor';
import { cleanThreatMods, type ThreatOverrides } from '../data/threatMods';

interface EditEffect {
  moment: MomentKey;
  template: string;
  params: P;
  trigger: string;
  onCost: number;
  onEach: boolean;
  after: boolean;
  /** Filtro sulla carta dell'innesco (solo per le reazioni). */
  ef: string;
  en: number;
  ec: string;
  /** Legame con l'effetto prima: 'none', 'then', 'else', 'or'. */
  link: string;
  /** Per le reazioni: 'none', 'turn' (una volta per turno), 'game' (una volta per partita). */
  limit: string;
  /** Per le reazioni: 0, oppure ogni quante volte il numero principale cresce di 1. */
  grow: number;
  /** «Ritardo (N)»: i turni interi da aspettare; 0 = subito (reazioni e «Attiva»). */
  delay: number;
}

const MOMENT_ORDER: MomentKey[] = ['arrive', 'ongoing', 'endTurn', 'nextEnd', 'delay', 'startTurn', 'react', 'activate', 'objective', 'gameStart', 'hand', 'discard', 'draw', 'hidden', 'gameEnd'];
const ACTION_MOMENTS: MomentKey[] = ['arrive', 'endTurn', 'nextEnd', 'delay', 'startTurn', 'gameEnd', 'activate', 'react'];

const BANDS: Record<Rarity, { cost: string; table: string; note: string }> = {
  1: { cost: '1–3', table: '1→2, 2→3, 3→5', note: "effetto semplice, ~+1/+2; mai eliminare, copiare, silenziare o creare pedine" },
  2: { cost: '1–4', table: '1→4, 2→5, 3→7, 4→8', note: 'effetto normale, nessun malus' },
  3: { cost: '1–4', table: '1→4, 2→6, 3→7, 4→9', note: `effetto forte: fino a −2 ${W.pres}` },
  4: { cost: '2–5', table: '2→9, 3→11, 4→12, 5→14', note: `effetto forte: da −1 a −3 ${W.pres}` },
  5: { cost: '3–5', table: '3→11, 4→13, 5→15', note: `effetto forte: da −1 a −3 ${W.pres}` },
};

function templatesFor(m: MomentKey): TemplateDef[] {
  // A inizio partita nessuna carta è in gioco: solo le azioni su mano, mazzi, Dadi e Imprevisti.
  if (m === 'gameStart') return TEMPLATE_LIST.filter((t) => t.moment === m || GS_ACTIONS.includes(t.id));
  // Alla pesca la carta è in mano: le stesse azioni, più quelle sulle mani e sui Dadi.
  if (m === 'draw') return TEMPLATE_LIST.filter((t) => t.moment === m || DRAW_ACTIONS.includes(t.id));
  if (ACTION_MOMENTS.includes(m)) return TEMPLATE_LIST.filter((t) => t.act || t.moment === m);
  return TEMPLATE_LIST.filter((t) => t.moment === m);
}

/** A inizio partita e alla pesca la carta non è in un rione: «Mette in gioco» parte da un rione a caso invece che da «qui». */
function placeFor(m: MomentKey, tid: string, params: P): P {
  return (m === 'gameStart' || m === 'draw') && tid === 'summon' && !GS_PLACE.includes(String(params.where)) ? { ...params, where: 'random' } : params;
}

function fromSpec(spec: EffectSpec): EditEffect {
  const t = TEMPLATES[spec.template];
  const moment = specMoment(spec);
  return {
    moment,
    template: spec.template,
    params: t ? withDefaults(t, spec.params) : {},
    trigger: moment === 'react' && spec.on ? spec.on : TRIGGERS[0].v,
    onCost: spec.onCost ?? 0,
    onEach: !!spec.onEach,
    after: spec.after === 'objective',
    ef: spec.ef ?? 'none',
    en: spec.en ?? 3,
    ec: spec.ec ?? CARDS[0].code,
    link: spec.link ?? 'none',
    limit: spec.limit ?? 'none',
    grow: spec.grow ?? 0,
    delay: specDelay(spec),
  };
}

function toSpec(ed: EditEffect): EffectSpec {
  const t = TEMPLATES[ed.template];
  const spec: EffectSpec = { template: ed.template, params: { ...ed.params } };
  // Senza la prima condizione la seconda non conta: non resta salvata nascosta.
  if (spec.params.cond === 'always' && spec.params.cond2 !== undefined) spec.params.cond2 = 'always';
  if (t?.act && ed.moment !== 'arrive') {
    spec.on = ed.moment === 'react' ? ed.trigger : ed.moment;
    if (ed.moment === 'react' && ed.ef !== 'none' && TRIGGERS.find((tr) => tr.v === ed.trigger)?.filterable) {
      spec.ef = ed.ef;
      if (FILTER_N.includes(ed.ef)) spec.en = ed.en;
      if (CARD_FILTERS.includes(ed.ef)) spec.ec = ed.ec;
    }
    if ((ed.moment === 'react' || LIMIT_MOMENTS.includes(ed.moment)) && (ed.limit === 'turn' || ed.limit === 'game')) spec.limit = ed.limit;
    if (ed.moment === 'delay') spec.delay = Math.max(1, ed.delay);
    else if (canDelay(spec.on) && ed.delay > 0) spec.delay = ed.delay;
    if (ed.moment === 'react' && ed.grow > 0 && !spec.delay && t && amountKey(t)) spec.grow = ed.grow;
    if (ed.moment === 'activate') {
      spec.onCost = ed.onCost;
      if (ed.onEach) spec.onEach = true;
    }
  }
  if (ed.after) spec.after = 'objective';
  return spec;
}

/** I campi che dicono quando scatta un effetto: chi è legato li prende da quello prima. */
const MOMENT_KEYS = ['on', 'ef', 'en', 'ec', 'onCost', 'onEach', 'after', 'limit', 'delay'] as const;

/** Un effetto legato scatta con quello prima: ne copia momento, innesco, filtro e costo di attivazione. */
function toSpecs(effects: EditEffect[]): EffectSpec[] {
  const out: EffectSpec[] = [];
  effects.forEach((ed, i) => {
    const spec = toSpec(ed);
    const prev = out[i - 1];
    if (i > 0 && ed.link !== 'none' && prev && TEMPLATES[ed.template]?.act) {
      for (const k of MOMENT_KEYS) delete spec[k];
      delete spec.grow;
      for (const k of MOMENT_KEYS) if (prev[k] !== undefined) (spec as unknown as Record<string, unknown>)[k] = prev[k];
      // A fine turno e a inizio turno ogni effetto legato ha il suo «Quante volte».
      if (LIMIT_MOMENTS.includes(prev.on ?? '')) {
        if (ed.limit === 'turn' || ed.limit === 'game') spec.limit = ed.limit;
        else delete spec.limit;
      }
      spec.link = ed.link as EffectSpec['link'];
    }
    out.push(spec);
  });
  return out;
}

const isLinked = (effects: EditEffect[], i: number) => i > 0 && effects[i].link !== 'none' && !!TEMPLATES[effects[i - 1].template]?.act;

function newEffect(): EditEffect {
  const t = TEMPLATES.give;
  return { moment: 'arrive', template: 'give', params: withDefaults(t, {}), trigger: TRIGGERS[0].v, onCost: 0, onEach: false, after: false, ef: 'none', en: 3, ec: CARDS[0].code, link: 'none', limit: 'none', grow: 0, delay: 0 };
}

export function Editor({
  initialTab = 'cards',
  overrides,
  onChange,
  custom,
  customErrors,
  onCustomChange,
  onAddCustom,
  threats,
  threatMods,
  threatErrors,
  onThreatChange,
  onShare,
  onImport,
  onBack,
}: {
  /** La scheda da aprire: carte o Imprevisti. */
  initialTab?: 'cards' | 'threats';
  overrides: Overrides;
  onChange: (o: Overrides) => void;
  /** Le carte create da te (già ricontrollate). */
  custom: CardDef[];
  /** Problemi trovati nelle carte create salvate. */
  customErrors: string[];
  onCustomChange: (list: CardDef[], removed?: string) => void;
  onAddCustom: (incoming: CardDef[]) => MergeResult;
  /** Gli Imprevisti con le modifiche valide, le modifiche salvate e i problemi trovati. */
  threats: Threat[];
  threatMods: ThreatOverrides;
  threatErrors: string[];
  onThreatChange: (m: ThreatOverrides) => void;
  onShare: (req: ShareRequest) => void;
  onImport: () => void;
  onBack: () => void;
}) {
  const base = useMemo(() => applyOverrides(CARDS, OFFICIAL_OVERRIDES).cards, []);
  const effective = useMemo(() => applyOverrides(CARDS, OFFICIAL_OVERRIDES, overrides).cards, [overrides]);
  const allCards = useMemo(() => [...effective, ...custom], [effective, custom]);
  const customSet = useMemo(() => new Set(custom.map((c) => c.code)), [custom]);
  const [q, setQ] = useState('');
  const [rar, setRar] = useState<Rarity | 0>(0);
  const [onlyMine, setOnlyMine] = useState(false);
  const [code, setCode] = useState<string>(effective[0].code);
  const [msg, setMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<'cards' | 'threats'>(initialTab);
  const [confirmReset, setConfirmReset] = useState(false);
  const nThreats = Object.keys(threatMods).length;
  const fileRef = useRef<HTMLInputElement>(null);
  /** La carta o l'Imprevisto aperto ha modifiche non salvate. */
  const dirty = useRef(false);
  const onDirty = (d: boolean) => {
    dirty.current = d;
  };
  /** Prima di lasciare quello che è aperto: se ci sono modifiche non salvate, chiede. */
  const mayLeave = () => !dirty.current || confirm('Hai modifiche non salvate: se continui si perdono. Continuare?');
  const leave = () => {
    if (mayLeave()) onBack();
  };
  useBack(leave, 1);

  const needle = q.trim().toLowerCase();
  const list = allCards.filter(
    (c) => (!onlyMine || customSet.has(c.code)) && (!rar || c.rarity === rar) && (!needle || c.name.toLowerCase().includes(needle) || c.code.toLowerCase().includes(needle)),
  );
  const current = allCards.find((c) => c.code === code) ?? effective[0];
  const isCustom = customSet.has(current.code);
  const nMod = Object.keys(overrides).length;
  const nMine = custom.length;

  /** Aggiunge una carta creata (nuova o copiata) e la apre. */
  function addCard(from: CardDef | null) {
    const newCode = nextCustomCode(allCards.map((c) => c.code));
    if (!newCode) {
      setMsg(`Hai già ${MAX_CUSTOM} carte create: per farne un'altra cancellane una.`);
      return;
    }
    const names = allCards.map((c) => c.name);
    const card = from ? { ...structuredClone(from), code: newCode, name: uniqueName(`${from.name} (copia)`, names) } : blankCard(newCode, uniqueName('Nuova carta', names));
    onCustomChange([...custom, card]);
    setCode(newCode);
    setOnlyMine(false);
    setMsg(
      from
        ? `Creata «${card.name}», copia di «${from.name}»: ora è una carta tua, cambiala come vuoi e salva.`
        : `Creata «${card.name}»: scegli nome, banda, rarità, famiglia, talenti, numeri ed effetti, poi salva.`,
    );
  }

  function shareAll() {
    if (tab === 'threats') {
      onShare({ title: nThreats === 1 ? `il tuo ${W.threat} modificato` : `i tuoi ${nThreats} ${W.threats} modificati`, threats: threatMods });
      return;
    }
    const parts = [nMod ? (nMod === 1 ? '1 carta modificata' : `${nMod} carte modificate`) : '', nMine ? (nMine === 1 ? '1 carta creata' : `${nMine} carte create`) : ''].filter(Boolean);
    onShare({ title: `le tue carte (${parts.join(' e ')})`, cards: nMod ? overrides : undefined, custom: nMine ? custom : undefined });
  }

  function download(name: string, data: unknown) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function importJson(file: File) {
    file.text().then((txt) => {
      try {
        const data = JSON.parse(txt) as unknown;
        // Una lista: carte create (Esporta le mie carte). Un oggetto: modifiche (overrides.json).
        if (Array.isArray(data)) {
          const { cards, discarded } = cleanIncoming(data, MAX_CUSTOM);
          const m = onAddCustom(cards);
          const said = [
            m.added.length ? (m.added.length === 1 ? 'Aggiunta 1 carta creata.' : `Aggiunte ${m.added.length} carte create.`) : 'Nessuna carta nuova.',
            m.same.length ? `Avevi già: ${m.same.map((c) => c.name).join(', ')}.` : '',
            m.renamed.length ? `Nome già usato, cambiato: ${m.renamed.join(', ')}.` : '',
            m.full.length ? `Non c'era posto per: ${m.full.join(', ')}.` : '',
            discarded.length ? `Scartate: ${discarded.join(' ')}` : '',
          ];
          setMsg(said.filter(Boolean).join(' '));
          return;
        }
        // Un oggetto con solo chiavi T01…T18: modifiche agli Imprevisti (alea-imprevisti.json).
        const keys = data && typeof data === 'object' ? Object.keys(data) : [];
        if (keys.length && keys.every((k) => /^T\d{2}$/.test(k))) {
          const { mods, discarded } = cleanThreatMods(data);
          onThreatChange({ ...threatMods, ...mods });
          const n = Object.keys(mods).length;
          setTab('threats');
          setMsg(`${n === 0 ? `Nessun ${W.threat} importato.` : n === 1 ? `Importato 1 ${W.threat}.` : `Importati ${n} ${W.threats}.`}${discarded.length ? ` Scartati: ${discarded.join(' ')}` : ''}`);
          return;
        }
        const over = data as Overrides;
        const { errors } = applyOverrides(CARDS, over);
        const clean: Overrides = {};
        for (const [k, v] of Object.entries(over)) if (CARDS.some((c) => c.code === k)) clean[k] = v;
        onChange({ ...overrides, ...clean });
        setMsg(errors.length ? `Importato, ma con valori scartati: ${errors.join('; ')}` : `Importate ${Object.keys(clean).length} carte.`);
      } catch {
        setMsg('File non valido.');
      }
    });
  }

  return (
    <div className="app wide">
      <div className="topbar">
        <button className="icon-btn" onClick={leave} aria-label="Indietro">
          ←
        </button>
        <h2>EDITOR</h2>
        <button
          className="btn small"
          disabled={tab === 'threats' ? !nThreats : !nMod && !nMine}
          onClick={shareAll}
          title={
            tab === 'threats'
              ? nThreats
                ? `Manda con un link tutti gli ${W.threats} che hai modificato`
                : `Non hai ancora modificato ${W.threats}`
              : nMod || nMine
                ? 'Manda con un link tutte le carte che hai modificato o creato'
                : 'Non hai ancora modificato o creato carte'
          }
        >
          Condividi
        </button>
        <button className="btn small" onClick={onImport} title="Importa carte da un link o un codice">
          Importa
        </button>
      </div>
      <div className="page">
        <div className="ed-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'cards'} className={`chip ${tab === 'cards' ? 'on' : ''}`} onClick={() => tab !== 'cards' && mayLeave() && setTab('cards')}>
            Carte
          </button>
          <button role="tab" aria-selected={tab === 'threats'} className={`chip ${tab === 'threats' ? 'on' : ''}`} onClick={() => tab !== 'threats' && mayLeave() && setTab('threats')}>
            {W.threats}
            {nThreats > 0 ? ` (${nThreats === 1 ? '1 modificato' : `${nThreats} modificati`})` : ''}
          </button>
        </div>
        {tab === 'threats' ? (
          <>
            <p className="muted small" style={{ margin: 0 }}>
              Ogni {W.threat} chiede alcuni talenti (le carte che li hanno prendono l'affinità) e può avere fino a {MAX_THREAT_EFFECTS} regole per il suo {W.zone}. Le
              modifiche si salvano in questo browser e valgono per le partite nuove. Per mandarle a un amico usa «Condividi».
            </p>
            <div className="row wrap" style={{ gap: 8 }}>
              <button className="btn small" disabled={!nThreats} onClick={() => download('alea-imprevisti.json', threatMods)}>
                Esporta JSON
              </button>
              <button className="btn small" onClick={() => fileRef.current?.click()} title="Modifiche agli Imprevisti (alea-imprevisti.json)">
                Importa JSON
              </button>
              {nThreats > 0 && (
                <button className="btn small danger" onClick={() => setConfirmReset(true)}>
                  Ripristina tutti
                </button>
              )}
            </div>
            {confirmReset && nThreats > 0 && (
              <div className="confirm-box">
                <span className="grow">
                  Ripristinare tutti gli {W.threats} com'erano? Le tue modifiche a {nThreats === 1 ? '1 Imprevisto' : `${nThreats} ${W.threats}`} si perdono.
                </span>
                <button className="btn small" onClick={() => setConfirmReset(false)}>
                  Annulla
                </button>
                <button
                  className="btn small danger"
                  onClick={() => {
                    onThreatChange({});
                    setConfirmReset(false);
                    setMsg(`${W.threats} ripristinati.`);
                  }}
                >
                  Sì, ripristina
                </button>
              </div>
            )}
            {msg && <div className="panel small">{msg}</div>}
            {threatErrors.length > 0 && <div className="error small">Modifiche agli {W.threats} ignorate: {threatErrors.join(' ')}</div>}
            <ThreatEditor threats={threats} threatMods={threatMods} onChange={onThreatChange} onShare={onShare} onMsg={setMsg} onDirty={onDirty} mayLeave={mayLeave} />
          </>
        ) : (
          <>
        <p className="muted small" style={{ margin: 0 }}>
          Modifica le carte del catalogo o <b>creane di nuove</b>: si salvano in questo browser e valgono per le partite nuove (una partita già cominciata
          non cambia). Le carte create si usano nei mazzi come le altre, e anche il bot può pescarle. Per mandarle a un amico usa «Condividi»: riceve un
          link. Per rendere ufficiali le modifiche esporta il JSON e mettilo nel repository in <code>src/data/overrides.json</code>.
        </p>
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn small" onClick={() => download('overrides.json', overrides)}>
            Esporta JSON
          </button>
          {nMine > 0 && (
            <button className="btn small" onClick={() => download('alea-carte-create.json', custom)} title="Una copia delle tue carte create, da tenere o da importare altrove">
              Esporta le mie carte
            </button>
          )}
          <button className="btn small" onClick={() => fileRef.current?.click()} title="Modifiche (overrides.json) o carte create (alea-carte-create.json)">
            Importa JSON
          </button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
        </div>
        {msg && <div className="panel small">{msg}</div>}
        {customErrors.length > 0 && <div className="error small">Problemi nelle carte create: {customErrors.join(' ')}</div>}
        <div className="editor-layout">
          <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              className="btn primary"
              onClick={(e) => {
                if (!mayLeave()) return;
                addCard(null);
                revealEditorForm(e.currentTarget);
              }}
            >
              + Nuova carta
            </button>
            <input placeholder="Cerca…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="filters">
              {([1, 2, 3, 4, 5] as Rarity[]).map((r) => (
                <button key={r} className={`chip ${rar === r ? 'on' : ''}`} style={{ borderColor: RARITY_COLOR[r] }} onClick={() => setRar(rar === r ? 0 : r)}>
                  {RARITY_NAMES[r]}
                </button>
              ))}
              {nMine > 0 && (
                <button className={`chip ${onlyMine ? 'on' : ''}`} onClick={() => setOnlyMine(!onlyMine)}>
                  ✎ Create da te ({nMine})
                </button>
              )}
            </div>
            <div className="ed-list">
              {list.map((c) => (
                <button
                  key={c.code}
                  className={`ed-item ${c.code === current.code ? 'on' : ''}`}
                  onClick={(e) => {
                    if (c.code !== current.code && !mayLeave()) return;
                    setCode(c.code);
                    revealEditorForm(e.currentTarget);
                  }}
                >
                  <div className="card" style={{ border: 0, background: 'transparent', overflow: 'visible' }}>
                    <Emblem card={c} size={28} />
                  </div>
                  <div className="grow">
                    <div>
                      {c.name} {overrides[c.code] && <span className="mod">● modificata</span>}
                      {customSet.has(c.code) && <span className="mine">✎ tua</span>}
                    </div>
                    <div className="muted small">
                      {c.code} · {RARITY_NAMES[c.rarity]} · Costo {c.cost} · {c.kind === 'event' ? 'Evento' : `${W.pres} ${c.presence}`}
                    </div>
                  </div>
                </button>
              ))}
              {list.length === 0 && <div className="muted small">Nessuna carta.</div>}
            </div>
          </div>
          <CardForm
            key={current.code + JSON.stringify(isCustom ? current : (overrides[current.code] ?? null))}
            card={current}
            original={isCustom ? undefined : base.find((c) => c.code === current.code)}
            modified={!isCustom && !!overrides[current.code]}
            allCards={allCards}
            onDirty={onDirty}
            onShare={() =>
              isCustom
                ? onShare({ title: `«${current.name}»`, custom: customFor([current.code], custom) })
                : onShare({
                    title: `«${current.name}»`,
                    cards: { [current.code]: overrides[current.code] },
                    custom: customFor(customRefs(overrides[current.code]?.effects), custom),
                  })
            }
            onSave={(o) => {
              onChange({ ...overrides, [current.code]: o });
              setMsg(`Salvata: ${current.name}.`);
            }}
            onSaveCustom={(c) => {
              onCustomChange(custom.map((x) => (x.code === c.code ? c : x)));
              setMsg(`Salvata: ${c.name}.`);
            }}
            onReset={() => {
              const next = { ...overrides };
              delete next[current.code];
              onChange(next);
              setMsg(`Ripristinata: ${current.name}.`);
            }}
            onDelete={() => {
              onCustomChange(
                custom.filter((x) => x.code !== current.code),
                current.code,
              );
              setCode(effective[0].code);
              setMsg(`Eliminata «${current.name}». Se era in un mazzo, ne è stata tolta.`);
            }}
            onDuplicate={(c) => addCard(c)}
          />
        </div>
          </>
        )}
      </div>
    </div>
  );
}

const FACTIONS: Faction[] = ['hero', 'villain', 'neutral'];

function CardForm({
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
}) {
  const isCustom = !original;
  const [name, setName] = useState(card.name);
  const [epithet, setEpithet] = useState(card.epithet);
  const [faction, setFaction] = useState<Faction>(card.faction);
  const [rarity, setRarity] = useState<Rarity>(card.rarity);
  const [family, setFamily] = useState<Family>(card.family);
  const [talents, setTalents] = useState<Ability[]>(card.talents);
  // Un talento scelto va in fondo: il primo resta il principale.
  const toggleTalent = (a: Ability) => setTalents(talents.includes(a) ? talents.filter((x) => x !== a) : [...talents, a]);
  const [lore, setLore] = useState(card.lore);
  const [team, setTeam] = useState(card.team ?? '');
  const [next, setNext] = useState(card.next ?? '');
  const nextChoices = useMemo(() => allCards.filter((c) => c.code !== card.code).sort((a, b) => a.name.localeCompare(b.name, 'it')), [allCards, card.code]);
  const teamV = team.trim().replace(/\s+/g, ' ');
  const teams = useMemo(() => [...new Set(allCards.map((c) => c.team).filter((t): t is string => !!t))].sort((a, b) => a.localeCompare(b, 'it')), [allCards]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [cost, setCost] = useState(card.cost);
  const [presence, setPresence] = useState(card.presence);
  const [isEvent, setIsEvent] = useState(card.kind === 'event');
  const [effects, setEffects] = useState<EditEffect[]>(card.effects.filter((e) => e.template !== 'none').map(fromSpec));
  const markSaved = useDraft(JSON.stringify([name, epithet, faction, rarity, family, talents, lore, team, next, cost, presence, isEvent, effects]), onDirty);
  const specs = toSpecs(effects);
  const kind = isEvent ? ('event' as const) : undefined;
  const pres = isEvent ? 0 : presence;
  const { kind: _k, team: _t, next: _n, ...plain } = card;
  const teamPart = { ...(teamV ? { team: teamV } : {}), ...(next ? { next } : {}) };
  const identity = isCustom ? { name: name.trim(), epithet: epithet.trim(), faction, rarity, family, talents, lore: lore.trim() } : {};
  const preview: CardDef = isEvent
    ? { ...plain, ...identity, ...teamPart, kind: 'event', cost, presence: 0, effects: specs }
    : { ...plain, ...identity, ...teamPart, cost, presence, effects: specs };
  const otherNames = useMemo(() => allCards.filter((c) => c.code !== card.code).map((c) => c.name), [allCards, card.code]);
  const usedBy = useMemo(() => (isCustom ? usersOf(card.code, allCards) : []), [isCustom, allCards, card.code]);
  const error = isCustom ? checkCustomCard(preview, { names: otherNames }).error : (validateCardNumbers(cost, pres, kind) ?? validateEffects(specs, kind));
  const save = () => {
    if (isCustom) {
      const r = checkCustomCard(preview, { names: otherNames });
      if (!r.card) return;
      markSaved();
      onSaveCustom(r.card);
      return;
    }
    markSaved();
    const o: CardOverride = { cost, presence: pres, effects: specs };
    if (isEvent !== (original.kind === 'event')) o.kind = isEvent ? 'event' : 'character';
    if (teamV !== (original.team ?? '')) o.team = teamV;
    if (next !== (original.next ?? '')) o.next = next;
    onSave(o);
  };
  const moments = isEvent ? MOMENT_ORDER.filter((m) => EVENT_MOMENTS.includes(m)) : MOMENT_ORDER;
  const band = BANDS[isCustom ? rarity : card.rarity];
  const hasObjective = effects.some((e) => e.moment === 'objective');

  const update = (i: number, patch: Partial<EditEffect>) => {
    setEffects(effects.map((e, k) => (k === i ? { ...e, ...patch } : e)));
  };
  const setMoment = (i: number, m: MomentKey) => {
    const avail = templatesFor(m);
    const cur = effects[i];
    if (!cur || avail.length === 0) return;
    const keep = avail.some((t) => t.id === cur.template);
    const tid = keep ? cur.template : avail[0].id;
    update(i, { moment: m, template: tid, params: placeFor(m, tid, keep ? cur.params : withDefaults(TEMPLATES[tid], {})) });
  };
  const setTemplate = (i: number, tid: string) => {
    const m = isLinked(effects, i) ? effects[i - 1].moment : effects[i]?.moment;
    if (TEMPLATES[tid] && m) update(i, { template: tid, params: placeFor(m, tid, withDefaults(TEMPLATES[tid], {})) });
  };
  const setLink = (i: number, link: string) => {
    const cur = effects[i];
    if (link !== 'none' && !TEMPLATES[cur.template]?.act) update(i, { link, template: 'give', params: withDefaults(TEMPLATES.give, {}) });
    else update(i, { link });
  };

  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="row wrap">
        <h3 style={{ margin: 0 }} className="grow">
          {card.name} <span className="muted small">{card.code}</span>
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
        <button className="btn primary small" disabled={!!error} onClick={save}>
          Salva
        </button>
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
        <div className="effect-box" style={{ borderLeftColor: RARITY_COLOR[rarity] }}>
          <b>La carta</b>
          <div className="params">
            <label className="field">
              <span>Nome (fino a {CUSTOM_LIMITS.name} lettere)</span>
              <input value={name} maxLength={CUSTOM_LIMITS.name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="field">
              <span>Soprannome (facoltativo)</span>
              <input value={epithet} maxLength={CUSTOM_LIMITS.epithet} onChange={(e) => setEpithet(e.target.value)} />
            </label>
            <label className="field">
              <span>Banda</span>
              <select value={faction} onChange={(e) => setFaction(e.target.value as Faction)}>
                {FACTIONS.map((f) => (
                  <option key={f} value={f}>
                    {FACTION_NAMES[f]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Rarità</span>
              <select value={rarity} onChange={(e) => setRarity(Number(e.target.value) as Rarity)}>
                {([1, 2, 3, 4, 5] as Rarity[]).map((r) => (
                  <option key={r} value={r}>
                    {RARITY_NAMES[r]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Famiglia (etichetta e filtro)</span>
              <select value={family} onChange={(e) => setFamily(e.target.value as Family)}>
                {FAMILIES.map((f) => (
                  <option key={f} value={f}>
                    {FAMILY_NAMES[f]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div>
            <b>Talenti</b>{' '}
            <span className="muted small">
              (quanti vuoi, anche nessuno: +{CONFIG.affinity.perTalent} {W.pres} per ognuno che l'{W.threat} del suo {W.zone} chiede, fino a +{CONFIG.affinity.max})
            </span>
            <div className="talent-pick">
              {FAMILIES.map((f) => (
                <div key={f} className="talent-fam">
                  <div className="muted small">{FAMILY_NAMES[f]}</div>
                  {FAMILY_ABILITIES[f].map((a) => (
                    <label key={a} className="row small">
                      <input type="checkbox" checked={talents.includes(a)} onChange={() => toggleTalent(a)} />
                      {ABILITY_NAMES[a]}
                    </label>
                  ))}
                </div>
              ))}
            </div>
            {talents.length > 1 && <span className="muted small">Il primo talento (lo usano alcuni effetti) è {ABILITY_NAMES[talents[0]]}.</span>}
          </div>
          <label className="field">
            <span>Storia (facoltativa, fino a {CUSTOM_LIMITS.lore} lettere)</span>
            <textarea rows={2} value={lore} maxLength={CUSTOM_LIMITS.lore} onChange={(e) => setLore(e.target.value)} />
          </label>
        </div>
      )}
      <div className="row wrap" style={{ gap: 14 }}>
        <label className="field">
          <span>Costo (0–9)</span>
          <div className="row">
            <Die n={cost} size={26} />
            <input type="number" min={0} max={9} value={cost} onChange={(e) => setCost(Number(e.target.value))} style={{ width: 70 }} />
          </div>
        </label>
        <label className="field">
          <span>Tipo</span>
          <select value={isEvent ? 'event' : 'character'} onChange={(e) => setIsEvent(e.target.value === 'event')}>
            <option value="character">Personaggio</option>
            <option value="event">Evento</option>
          </select>
        </label>
        <label className="field">
          <span>Squadra (facoltativa)</span>
          <input value={team} list="alea-teams" maxLength={CUSTOM_LIMITS.team} onChange={(e) => setTeam(e.target.value)} style={{ width: 160 }} />
          <datalist id="alea-teams">
            {teams.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </label>
        <label className="field" title="La carta in cui si trasforma con gli effetti «forma successiva» (per esempio «Allo scarto: torna in mano nella sua forma successiva»).">
          <span>Forma successiva (facoltativa)</span>
          <select value={next} onChange={(e) => setNext(e.target.value)} style={{ maxWidth: 200 }}>
            <option value="">nessuna</option>
            {nextChoices.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>
        </label>
        {!isEvent && (
          <label className="field">
            <span>{W.pres} (−10–30)</span>
            <input type="number" min={-10} max={30} value={presence} onChange={(e) => setPresence(Number(e.target.value))} style={{ width: 80 }} />
          </label>
        )}
        <div className="small muted grow" style={{ minWidth: 200 }}>
          <b style={{ color: RARITY_COLOR[isCustom ? rarity : card.rarity] }}>{RARITY_NAMES[isCustom ? rarity : card.rarity]}</b>: Costo {band.cost}; {W.pres} per Costo{' '}
          {band.table}; {band.note}.
          {isEvent && (
            <>
              <br />
              Evento: quando lo giochi fa il suo effetto e va negli scarti; non occupa posti e non ha {W.pres}, quindi l'effetto deve valere
              da solo quanto l'{W.pres} di una carta di quel Costo. Niente «Sempre», reazioni, «Attiva» né Obiettivi.
            </>
          )}
          {original && (
            <>
              <br />
              Originale: Costo {original.cost}, {original.kind === 'event' ? 'Evento' : `${W.pres} ${original.presence}`}.
            </>
          )}
        </div>
      </div>

      {effects.map((ed, i) => {
        const t = TEMPLATES[ed.template];
        const linked = isLinked(effects, i);
        const shownMoment = linked ? effects[i - 1].moment : ed.moment;
        const color = MOMENTS[shownMoment].color;
        const sp = specs[i];
        const txt = specText(sp);
        const canLink = i > 0 && !!TEMPLATES[effects[i - 1].template]?.act;
        return (
          <div key={i} className="effect-box" style={{ borderLeftColor: color }}>
            <div className="row wrap">
              <b className="grow">Effetto {i + 1}</b>
              <button className="btn small" disabled={i === 0} onClick={() => setEffects(effects.map((e, k) => (k === i - 1 ? effects[i] : k === i ? effects[i - 1] : e)))}>
                ↑
              </button>
              <button className="btn small danger" onClick={() => setEffects(effects.filter((_, k) => k !== i))}>
                Togli
              </button>
            </div>
            <div className="params">
              {canLink && (
                <label className="field">
                  <span>Legato all'effetto {i}</span>
                  <select value={linked ? ed.link : 'none'} onChange={(e) => setLink(i, e.target.value)}>
                    <option value="none">No, è un effetto a parte</option>
                    {LINKS.map((l) => (
                      <option key={l.v} value={l.v}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!linked && (
              <label className="field">
                <span>Momento</span>
                <select value={ed.moment} onChange={(e) => setMoment(i, e.target.value as MomentKey)}>
                  {(moments.includes(ed.moment) ? moments : [ed.moment, ...moments]).map((m) => (
                    <option key={m} value={m}>
                      {isEvent && m === 'arrive' ? EVENT_ARRIVE : MOMENTS[m].label}
                    </option>
                  ))}
                </select>
              </label>
              )}
              {!linked && ed.moment === 'react' && TEMPLATES[ed.template]?.act && (
                <label className="field">
                  <span>Quando scatta</span>
                  <select value={ed.trigger} onChange={(e) => update(i, { trigger: e.target.value })}>
                    {TRIGGERS.map((tr) => (
                      <option key={tr.v} value={tr.v}>
                        {tr.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!linked && ed.moment === 'react' && TEMPLATES[ed.template]?.act && TRIGGERS.find((tr) => tr.v === ed.trigger)?.filterable && (
                <label className="field">
                  <span>Solo se quella carta è…</span>
                  <select value={ed.ef} onChange={(e) => update(i, { ef: e.target.value })}>
                    {EVENT_FILTERS.map((f) => (
                      <option key={f.v} value={f.v}>
                        {f.v === 'none' ? 'qualsiasi carta' : f.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!linked && ed.moment === 'react' && FILTER_N.includes(ed.ef) && TRIGGERS.find((tr) => tr.v === ed.trigger)?.filterable && (
                <label className="field">
                  <span>N del filtro (0–12)</span>
                  <input type="number" min={0} max={12} value={ed.en} onChange={(e) => update(i, { en: Number(e.target.value) })} />
                </label>
              )}
              {!linked && ed.moment === 'react' && CARD_FILTERS.includes(ed.ef) && TRIGGERS.find((tr) => tr.v === ed.trigger)?.filterable && (
                <label className="field">
                  <span>Quale carta (per il filtro)</span>
                  <select value={ed.ec} onChange={(e) => update(i, { ec: e.target.value })}>
                    {allCards.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {((!linked && (ed.moment === 'react' || LIMIT_MOMENTS.includes(ed.moment))) || (linked && LIMIT_MOMENTS.includes(shownMoment))) && TEMPLATES[ed.template]?.act && (
                <label className="field">
                  <span>Quante volte</span>
                  <select value={ed.limit} onChange={(e) => update(i, { limit: e.target.value })}>
                    <option value="none">Ogni volta</option>
                    <option value="turn">Una volta per turno</option>
                    <option value="game">Una volta per partita</option>
                  </select>
                </label>
              )}
              {!linked && ['delay', 'react', 'activate'].includes(ed.moment) && TEMPLATES[ed.template]?.act && (
                <label className="field">
                  <span>{ed.moment === 'delay' ? 'Ritardo: turni interi dopo l’arrivo' : 'Ritardo: turni interi da aspettare'}</span>
                  <select value={ed.moment === 'delay' ? Math.max(1, ed.delay) : ed.delay} onChange={(e) => update(i, { delay: Number(e.target.value) })}>
                    {ed.moment !== 'delay' && <option value={0}>Nessuno: scatta subito</option>}
                    {Array.from({ length: MAX_DELAY }, (_, n) => (
                      <option key={n + 1} value={n + 1}>
                        {delayLabel(n + 1)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!linked && ed.moment === 'react' && ed.delay === 0 && TEMPLATES[ed.template]?.act && amountKey(TEMPLATES[ed.template]) && (
                <label className="field">
                  <span>Migliora col tempo</span>
                  <select value={ed.grow} onChange={(e) => update(i, { grow: Number(e.target.value) })}>
                    <option value={0}>No</option>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n === 1 ? '+1 ogni volta che scatta' : `+1 ogni ${n} volte che scatta`}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="field">
                <span>Modello</span>
                <select value={ed.template} onChange={(e) => setTemplate(i, e.target.value)}>
                  {(linked ? templatesFor(shownMoment).filter((tt) => tt.act) : templatesFor(ed.moment)).map((tt) => (
                    <option key={tt.id} value={tt.id}>
                      {tt.label}
                    </option>
                  ))}
                </select>
              </label>
              {!linked && ed.moment === 'activate' && (
                <>
                  <label className="field">
                    <span>Costo di attivazione (0–6)</span>
                    <input type="number" min={0} max={6} value={ed.onCost} onChange={(e) => update(i, { onCost: Number(e.target.value) })} />
                  </label>
                  <label className="field">
                    <span>Quante volte</span>
                    <select value={ed.onEach ? 'each' : 'once'} onChange={(e) => update(i, { onEach: e.target.value === 'each' })}>
                      <option value="once">Una volta per partita</option>
                      <option value="each">Una volta per turno</option>
                    </select>
                  </label>
                </>
              )}
              {t?.params.filter((d) => !d.showIf || d.showIf(ed.params)).map((d) => (
                <label key={d.key} className="field">
                  <span>
                    {d.label}
                    {d.type === 'int' ? ` (${d.min}–${d.max})` : ''}
                  </span>
                  {d.type === 'int' ? (
                    <input
                      type="number"
                      min={d.min}
                      max={d.max}
                      value={Number(ed.params[d.key])}
                      onChange={(e) => update(i, { params: { ...ed.params, [d.key]: Number(e.target.value) } })}
                    />
                  ) : d.type === 'card' ? (
                    <select value={String(ed.params[d.key])} onChange={(e) => update(i, { params: { ...ed.params, [d.key]: e.target.value } })}>
                      {allCards.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name} ({c.code})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select value={String(ed.params[d.key])} onChange={(e) => update(i, { params: { ...ed.params, [d.key]: e.target.value } })}>
                      {d.options!.map((o) => (
                        <option key={o.v} value={o.v}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  )}
                </label>
              ))}
            </div>
            {!linked && ed.moment !== 'objective' && (
              <label className="row small" style={{ opacity: hasObjective ? 1 : 0.5 }}>
                <input type="checkbox" checked={ed.after} disabled={!hasObjective && !ed.after} onChange={(e) => update(i, { after: e.target.checked })} />
                Solo dopo l'obiettivo {hasObjective ? '' : '(serve un Obiettivo fra gli effetti)'}
              </label>
            )}
            <div className="preview">
              {txt.after && <span className="tag" style={{ background: '#f4f4f4' }}>Dopo l'obiettivo</span>}
              <span className="tag" style={{ background: txt.color }}>
                {isEvent && txt.label === MOMENTS.arrive.label ? EVENT_ARRIVE : txt.label}
              </span>
              {isEvent && txt.moment === 'arrive' ? eventWording(txt.body) : txt.body}
            </div>
          </div>
        );
      })}
      {effects.length < CONFIG.maxEffects && (
        <button className="btn" onClick={() => setEffects([...effects, newEffect()])}>
          + Aggiungi un effetto
        </button>
      )}
      {error && <div className="error">{error}</div>}
      <div>
        <div className="muted small" style={{ marginBottom: 4 }}>
          Anteprima per i giocatori
        </div>
        <div className="panel" style={{ background: 'var(--bg2)', padding: 0 }}>
          <BigCard card={preview} />
        </div>
      </div>
    </div>
  );
}

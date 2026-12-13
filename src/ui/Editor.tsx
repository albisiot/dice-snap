// EDITOR: per ogni carta, Costo, Influenza e fino a 4 effetti scelti da una lista di modelli.
// Ogni modello ha parametri con limiti e genera da solo il testo. Il motore ricontrolla tutto:
// un valore fuori limite viene rifiutato e la carta tiene il suo effetto.
import { useMemo, useRef, useState } from 'react';
import { CARDS, OFFICIAL_OVERRIDES, applyOverrides, type Overrides } from '../data/catalog';
import { CONFIG } from '../engine/config';
import { EVENT_ARRIVE, EVENT_MOMENTS, LINKS, eventWording, specMoment, specText, validateCardNumbers, validateEffects, withDefaults } from '../engine/effects/compile';
import { FILTER_N, TARGET_FILTERS, type P } from '../engine/effects/helpers';
import { MOMENTS, TEMPLATE_LIST, TEMPLATES, TRIGGERS, type MomentKey, type TemplateDef } from '../engine/effects/templates';
import { RARITY_NAMES, W } from '../engine/theme';
import type { CardDef, EffectSpec, Rarity } from '../engine/types';
import { BigCard, Die, Emblem, RARITY_COLOR } from './common';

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
  /** Legame con l'effetto prima: 'none', 'then', 'else', 'or'. */
  link: string;
  /** Per le reazioni: 'none', 'turn' (una volta per turno), 'game' (una volta per partita). */
  limit: string;
}

const MOMENT_ORDER: MomentKey[] = ['arrive', 'ongoing', 'endTurn', 'startTurn', 'react', 'activate', 'objective', 'gameStart', 'hand', 'discard', 'draw', 'hidden', 'gameEnd'];
const ACTION_MOMENTS: MomentKey[] = ['arrive', 'endTurn', 'startTurn', 'gameEnd', 'activate', 'react'];

const BANDS: Record<Rarity, { cost: string; table: string; note: string }> = {
  1: { cost: '1–3', table: '1→2, 2→3, 3→5', note: "effetto semplice, ~+1/+2; mai eliminare, copiare, silenziare o creare pedine" },
  2: { cost: '1–4', table: '1→4, 2→5, 3→7, 4→8', note: 'effetto normale, nessun malus' },
  3: { cost: '1–4', table: '1→4, 2→6, 3→7, 4→9', note: `effetto forte: fino a −2 ${W.pres}` },
  4: { cost: '2–5', table: '2→9, 3→11, 4→12, 5→14', note: `effetto forte: da −1 a −3 ${W.pres}` },
  5: { cost: '3–5', table: '3→11, 4→13, 5→15', note: `effetto forte: da −1 a −3 ${W.pres}` },
};

function templatesFor(m: MomentKey): TemplateDef[] {
  if (ACTION_MOMENTS.includes(m)) return TEMPLATE_LIST.filter((t) => t.act || t.moment === m);
  return TEMPLATE_LIST.filter((t) => t.moment === m);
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
    link: spec.link ?? 'none',
    limit: spec.limit ?? 'none',
  };
}

function toSpec(ed: EditEffect): EffectSpec {
  const t = TEMPLATES[ed.template];
  const spec: EffectSpec = { template: ed.template, params: { ...ed.params } };
  if (t?.act && ed.moment !== 'arrive') {
    spec.on = ed.moment === 'react' ? ed.trigger : ed.moment;
    if (ed.moment === 'react' && ed.ef !== 'none' && TRIGGERS.find((tr) => tr.v === ed.trigger)?.filterable) {
      spec.ef = ed.ef;
      if (FILTER_N.includes(ed.ef)) spec.en = ed.en;
    }
    if (ed.moment === 'react' && (ed.limit === 'turn' || ed.limit === 'game')) spec.limit = ed.limit;
    if (ed.moment === 'activate') {
      spec.onCost = ed.onCost;
      if (ed.onEach) spec.onEach = true;
    }
  }
  if (ed.after) spec.after = 'objective';
  return spec;
}

/** Un effetto legato scatta con quello prima: ne copia momento, innesco, filtro e costo di attivazione. */
function toSpecs(effects: EditEffect[]): EffectSpec[] {
  const out: EffectSpec[] = [];
  effects.forEach((ed, i) => {
    const spec = toSpec(ed);
    const prev = out[i - 1];
    if (i > 0 && ed.link !== 'none' && prev && TEMPLATES[ed.template]?.act) {
      for (const k of ['on', 'ef', 'en', 'onCost', 'onEach', 'after', 'limit'] as const) delete spec[k];
      for (const k of ['on', 'ef', 'en', 'onCost', 'onEach', 'after', 'limit'] as const) if (prev[k] !== undefined) (spec as unknown as Record<string, unknown>)[k] = prev[k];
      spec.link = ed.link as EffectSpec['link'];
    }
    out.push(spec);
  });
  return out;
}

const isLinked = (effects: EditEffect[], i: number) => i > 0 && effects[i].link !== 'none' && !!TEMPLATES[effects[i - 1].template]?.act;

function newEffect(): EditEffect {
  const t = TEMPLATES.give;
  return { moment: 'arrive', template: 'give', params: withDefaults(t, {}), trigger: TRIGGERS[0].v, onCost: 0, onEach: false, after: false, ef: 'none', en: 3, link: 'none', limit: 'none' };
}

export function Editor({
  overrides,
  onChange,
  onShare,
  onImport,
  onBack,
}: {
  overrides: Overrides;
  onChange: (o: Overrides) => void;
  onShare: (title: string, cards: Overrides) => void;
  onImport: () => void;
  onBack: () => void;
}) {
  const base = useMemo(() => applyOverrides(CARDS, OFFICIAL_OVERRIDES).cards, []);
  const effective = useMemo(() => applyOverrides(CARDS, OFFICIAL_OVERRIDES, overrides).cards, [overrides]);
  const [q, setQ] = useState('');
  const [rar, setRar] = useState<Rarity | 0>(0);
  const [code, setCode] = useState<string>(effective[0].code);
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const list = effective.filter((c) => (!rar || c.rarity === rar) && (!q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase()) || c.code.toLowerCase().includes(q.trim().toLowerCase())));
  const current = effective.find((c) => c.code === code)!;
  const nMod = Object.keys(overrides).length;

  function exportJson() {
    const blob = new Blob([JSON.stringify(overrides, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'overrides.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function importJson(file: File) {
    file.text().then((txt) => {
      try {
        const data = JSON.parse(txt) as Overrides;
        const { errors } = applyOverrides(CARDS, data);
        const clean: Overrides = {};
        for (const [k, v] of Object.entries(data)) if (CARDS.some((c) => c.code === k)) clean[k] = v;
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
        <button className="icon-btn" onClick={onBack} aria-label="Indietro">
          ←
        </button>
        <h2>EDITOR delle carte</h2>
        <button
          className="btn small"
          disabled={!nMod}
          onClick={() => onShare(nMod === 1 ? 'la carta modificata' : `le ${nMod} carte modificate`, overrides)}
          title={nMod ? 'Manda tutte le tue modifiche con un link' : 'Non hai ancora modificato carte'}
        >
          Condividi
        </button>
        <button className="btn small" onClick={onImport} title="Importa carte da un link o un codice">
          Importa
        </button>
      </div>
      <div className="page">
        <p className="muted small" style={{ margin: 0 }}>
          Le modifiche si salvano in questo browser e valgono per le partite nuove (una partita già cominciata non cambia). Per renderle ufficiali per tutti,
          esporta il JSON e mettilo nel repository in <code>src/data/overrides.json</code>. Per mandarle a un amico usa «Condividi»: riceve un link.
        </p>
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn small" onClick={exportJson}>
            Esporta JSON
          </button>
          <button className="btn small" onClick={() => fileRef.current?.click()}>
            Importa JSON
          </button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
        </div>
        {msg && <div className="panel small">{msg}</div>}
        <div className="editor-layout">
          <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input placeholder="Cerca…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="filters">
              {([1, 2, 3, 4, 5] as Rarity[]).map((r) => (
                <button key={r} className={`chip ${rar === r ? 'on' : ''}`} style={{ borderColor: RARITY_COLOR[r] }} onClick={() => setRar(rar === r ? 0 : r)}>
                  {RARITY_NAMES[r]}
                </button>
              ))}
            </div>
            <div className="ed-list">
              {list.map((c) => (
                <button key={c.code} className={`ed-item ${c.code === code ? 'on' : ''}`} onClick={() => setCode(c.code)}>
                  <div className="card" style={{ border: 0, background: 'transparent', overflow: 'visible' }}>
                    <Emblem card={c} size={28} />
                  </div>
                  <div className="grow">
                    <div>
                      {c.name} {overrides[c.code] && <span className="mod">● modificata</span>}
                    </div>
                    <div className="muted small">
                      {c.code} · {RARITY_NAMES[c.rarity]} · Costo {c.cost} · {c.kind === 'event' ? 'Evento' : `${W.pres} ${c.presence}`}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
          <CardForm
            key={code + JSON.stringify(overrides[code] ?? null)}
            card={current}
            original={base.find((c) => c.code === code)!}
            modified={!!overrides[code]}
            onShare={() => onShare(`«${current.name}»`, { [code]: overrides[code] })}
            onSave={(o) => {
              onChange({ ...overrides, [code]: o });
              setMsg(`Salvata: ${current.name}.`);
            }}
            onReset={() => {
              const next = { ...overrides };
              delete next[code];
              onChange(next);
              setMsg(`Ripristinata: ${current.name}.`);
            }}
          />
        </div>
      </div>
    </div>
  );
}

function CardForm({
  card,
  original,
  modified,
  onShare,
  onSave,
  onReset,
}: {
  card: CardDef;
  original: CardDef;
  modified: boolean;
  onShare: () => void;
  onSave: (o: { cost: number; presence: number; effects: EffectSpec[]; kind?: 'event' | 'character' }) => void;
  onReset: () => void;
}) {
  const [cost, setCost] = useState(card.cost);
  const [presence, setPresence] = useState(card.presence);
  const [isEvent, setIsEvent] = useState(card.kind === 'event');
  const [effects, setEffects] = useState<EditEffect[]>(card.effects.filter((e) => e.template !== 'none').map(fromSpec));
  const specs = toSpecs(effects);
  const kind = isEvent ? ('event' as const) : undefined;
  const pres = isEvent ? 0 : presence;
  const error = validateCardNumbers(cost, pres, kind) ?? validateEffects(specs, kind);
  const { kind: _k, ...plain } = card;
  const preview: CardDef = isEvent ? { ...plain, kind: 'event', cost, presence: 0, effects: specs } : { ...plain, cost, presence, effects: specs };
  const save = () => {
    const o: { cost: number; presence: number; effects: EffectSpec[]; kind?: 'event' | 'character' } = { cost, presence: pres, effects: specs };
    if (isEvent !== (original.kind === 'event')) o.kind = isEvent ? 'event' : 'character';
    onSave(o);
  };
  const moments = isEvent ? MOMENT_ORDER.filter((m) => EVENT_MOMENTS.includes(m)) : MOMENT_ORDER;
  const band = BANDS[card.rarity];
  const hasObjective = effects.some((e) => e.moment === 'objective');

  const update = (i: number, patch: Partial<EditEffect>) => {
    setEffects(effects.map((e, k) => (k === i ? { ...e, ...patch } : e)));
  };
  const setMoment = (i: number, m: MomentKey) => {
    const avail = templatesFor(m);
    const cur = effects[i];
    const keep = avail.some((t) => t.id === cur.template);
    const tid = keep ? cur.template : avail[0].id;
    update(i, { moment: m, template: tid, params: keep ? cur.params : withDefaults(TEMPLATES[tid], {}) });
  };
  const setTemplate = (i: number, tid: string) => update(i, { template: tid, params: withDefaults(TEMPLATES[tid], {}) });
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
        </h3>
        {modified && (
          <button className="btn small" onClick={onShare} title="Manda questa carta modificata con un link">
            Condividi
          </button>
        )}
        {modified && (
          <button className="btn small" onClick={onReset}>
            Ripristina originale
          </button>
        )}
        <button className="btn primary small" disabled={!!error} onClick={save}>
          Salva
        </button>
      </div>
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
        {!isEvent && (
          <label className="field">
            <span>{W.pres} (0–30)</span>
            <input type="number" min={0} max={30} value={presence} onChange={(e) => setPresence(Number(e.target.value))} style={{ width: 80 }} />
          </label>
        )}
        <div className="small muted grow" style={{ minWidth: 200 }}>
          <b style={{ color: RARITY_COLOR[card.rarity] }}>{RARITY_NAMES[card.rarity]}</b>: Costo {band.cost}; {W.pres} per Costo {band.table}; {band.note}.
          {isEvent && (
            <>
              <br />
              Evento: quando lo giochi fa il suo effetto e va negli scarti; non occupa posti e non ha {W.pres}, quindi l'effetto deve valere
              da solo quanto l'{W.pres} di una carta di quel Costo. Niente «Sempre», reazioni, «Attiva» né Obiettivi.
            </>
          )}
          <br />
          Originale: Costo {original.cost}, {original.kind === 'event' ? 'Evento' : `${W.pres} ${original.presence}`}.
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
                    {TARGET_FILTERS.map((f) => (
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
              {!linked && ed.moment === 'react' && TEMPLATES[ed.template]?.act && (
                <label className="field">
                  <span>Quante volte</span>
                  <select value={ed.limit} onChange={(e) => update(i, { limit: e.target.value })}>
                    <option value="none">Ogni volta</option>
                    <option value="turn">Una volta per turno</option>
                    <option value="game">Una volta per partita</option>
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
                      {CARDS.map((c) => (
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

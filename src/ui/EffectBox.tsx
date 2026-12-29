// Un effetto nel modulo dell'EDITOR: chiuso mostra solo il suo testo, aperto i campi (quelli rari sotto «Altre opzioni»).
import { useMemo } from 'react';
import { EVENT_ARRIVE, EVENT_MOMENTS, LIMIT_MOMENTS, LIMIT_TEXT, LINKS, MAX_DELAY, delayLabel, eventWording, specText } from '../engine/effects/compile';
import { CARD_FILTERS, EVENT_FILTERS, FILTER_N } from '../engine/effects/helpers';
import { HIDDEN_WHEN, HIDDEN_WHERE, MOMENTS, TEMPLATES, TRIGGERS, TRIG_PLACES, TRIG_SIDES, amountKey, type MomentKey, type ParamDef, type TemplateDef } from '../engine/effects/templates';
import { RARITY_NAMES } from '../engine/theme';
import { groupStart, linkInfo } from '../engine/effects/links';
import type { CardDef, EffectSpec, Link } from '../engine/types';
import { filterGroup, optionGroup, splitFields, templateGroup, triggerGroup } from './editorGroups';
import { Pick, type PickOption } from './editorParts';
import { MOMENT_ORDER, canFilter, canLimit, isLinked, setLink, setMoment, setTemplate, templatesElsewhere, templatesFor, whyNot, type EditEffect } from './editorSpecs';

/** Tutte le carte, per i campi «quale carta»: prima quelle create da te, poi per Costo. */
export const cardOptions = (cards: CardDef[], mine: (code: string) => boolean): PickOption[] =>
  cards
    .map((c) => ({ v: c.code, label: c.name, group: mine(c.code) ? 'Create da te' : `Costo ${c.cost}`, hint: `${c.code} · ${RARITY_NAMES[c.rarity]} · Costo ${c.cost}${c.kind === 'event' ? ' · Evento' : ''}` }))
    .sort((a, b) => Number(b.group === 'Create da te') - Number(a.group === 'Create da te') || a.group.localeCompare(b.group, 'it') || a.label.localeCompare(b.label, 'it'));

const filterOptions = (none: string): PickOption[] => EVENT_FILTERS.map((f) => ({ v: f.v, label: f.v === 'none' ? none : f.label, group: filterGroup(f.v) }));

export function NumberField({ label, value, min, max, onChange }: { label: string; value: number; min?: number; max?: number; onChange: (n: number) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" inputMode={min !== undefined && min < 0 ? undefined : 'numeric'} min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function EffectBox({
  effects,
  index: i,
  spec,
  isEvent,
  cards,
  cardName,
  open,
  warning,
  hasObjective,
  canAdd,
  onToggle,
  onChange,
  onMove,
  onDuplicate,
  onRemove,
}: {
  effects: EditEffect[];
  index: number;
  spec: EffectSpec;
  isEvent: boolean;
  /** Le carte fra cui scegliere (si preparano solo quando serve). */
  cards: () => PickOption[];
  cardName: (code: string) => string;
  open: boolean;
  /** Perché così non può fare niente (vedi idle.ts). */
  warning: string | null;
  hasObjective: boolean;
  canAdd: boolean;
  onToggle: () => void;
  /** Gli effetti cambiati; field: il campo toccato, per «Annulla». */
  onChange: (next: EditEffect[], field?: string) => void;
  onMove: (by: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const ed = effects[i];
  const kind = isEvent ? ('event' as const) : undefined;
  const t = TEMPLATES[ed.template];
  const linked = isLinked(effects, i);
  const moment = linked ? effects[i - 1].moment : ed.moment;
  const act = !!t?.act;
  const txt = specText(spec);
  const label = isEvent && txt.label === MOMENTS.arrive.label ? EVENT_ARRIVE : txt.label;
  const body = isEvent && txt.moment === 'arrive' ? eventWording(txt.body) : txt.body;
  const canLink = i > 0 && !!TEMPLATES[effects[i - 1].template]?.act;
  const moments = isEvent ? MOMENT_ORDER.filter((m) => EVENT_MOMENTS.includes(m)) : MOMENT_ORDER;
  const fields = useMemo(() => (t ? splitFields(t, ed.params) : { main: [], rare: [], used: 0 }), [t, ed.params]);
  const filterable = !linked && canFilter(ed);
  const trig = !linked && act && ed.moment === 'react' ? TRIGGERS.find((tr) => tr.v === ed.trigger) : undefined;
  /** Con più passi legati: fin dove arriva un'alternativa, o quando vale un passo dopo una scelta. */
  const scope = useMemo(() => {
    const info = linked ? linkInfo(effects.map((e, k) => ({ template: e.template, ...(k > 0 && e.link !== 'none' ? { link: e.link as Link } : {}), ...(e.lk ? { lk: e.lk as EffectSpec['lk'] } : {}) })), i) : null;
    return info?.scope ? info : null;
  }, [effects, i, linked]);
  const from = linked ? groupStart(effects.map((e) => ({ template: e.template, ...(e.link !== 'none' ? { link: e.link as Link } : {}) })), i) : i;

  const update = (patch: Partial<EditEffect>, field: string) => onChange(effects.map((e, k) => (k === i ? { ...e, ...patch } : e)), `${ed.id}.${field}`);
  const setParam = (key: string, v: string | number) => update({ params: { ...ed.params, [key]: v } }, `p.${key}`);
  /** Perché una scelta adesso non varrebbe: l'elenco la mostra spenta, con il motivo. */
  const why = (patch: (v: string) => Partial<EditEffect>) => (v: string) => whyNot(effects, i, patch(v), kind);

  /** Prima le azioni di questo momento; poi, se l'effetto è a sé, quelle degli altri: sceglierle cambia anche il momento. */
  const actions = (): PickOption[] => {
    const option = (x: TemplateDef, group: string): PickOption => {
      const sample = specText({ template: x.id, params: {} }).body;
      return { v: x.id, label: x.label, group, hint: isEvent ? eventWording(sample) : sample };
    };
    const here = templatesFor(moment, kind).filter((x) => !linked || x.act);
    return [
      ...here.map((x) => option(x, templateGroup(x))),
      ...(linked ? [] : templatesElsewhere(moment, kind).map((x) => option(x.t, `Nel momento «${isEvent && x.moment === 'arrive' ? EVENT_ARRIVE : MOMENTS[x.moment].label}»`))),
    ];
  };

  const param = (d: ParamDef) => {
    if (d.type === 'int') return <NumberField key={d.key} label={`${d.label} (${d.min}–${d.max})`} min={d.min} max={d.max} value={Number(ed.params[d.key])} onChange={(n) => setParam(d.key, n)} />;
    const v = String(ed.params[d.key]);
    if (d.type === 'card') return <Pick key={d.key} label={d.label} value={v} current={cardName(v)} options={cards} onChange={(x) => setParam(d.key, x)} />;
    const group = optionGroup(d);
    return (
      <Pick
        key={d.key}
        label={d.label}
        value={v}
        options={group ? d.options!.map((o) => ({ ...o, group: group(o.v) })) : d.options!}
        wide
        onChange={(x) => setParam(d.key, x)}
        check={why((x) => ({ params: { ...ed.params, [d.key]: x } }))}
      />
    );
  };

  const limitField = act && (linked ? LIMIT_MOMENTS.includes(moment) : canLimit(moment));
  const delayField = act && !linked && (moment === 'react' || moment === 'activate');
  const growField = act && !linked && moment === 'react' && ed.delay === 0 && !!amountKey(t);
  const second = filterable && ed.ef !== 'none';
  const afterField = !linked && moment !== 'objective';
  const used =
    fields.used + Number(limitField && ed.limit !== 'none') + Number(delayField && ed.delay > 0) + Number(growField && ed.grow > 0) + Number(second && ed.ef2 !== 'none') + Number(afterField && ed.after);
  const anyRare = fields.rare.length > 0 || limitField || delayField || growField || second || (afterField && (hasObjective || ed.after));

  return (
    <div className="effect-box" style={{ borderLeftColor: MOMENTS[moment].color }}>
      <button type="button" className="fx-head" onClick={onToggle} aria-expanded={open}>
        <span aria-hidden className="fx-arrow">
          {open ? '▾' : '▸'}
        </span>
        <span className="grow">
          <b>Effetto {i + 1}</b>
          {linked && <span className="muted small"> · legato all'effetto {i}</span>}
          <span className="fx-text">
            {txt.after && (
              <span className="tag" style={{ background: '#f4f4f4' }}>
                Dopo l'obiettivo
              </span>
            )}
            <span className="tag" style={{ background: txt.color }}>
              {label}
            </span>
            {body}
          </span>
        </span>
      </button>
      {warning && (
        <div className="fx-warn" role="note">
          ⚠ {warning}
        </div>
      )}
      {open && (
        <>
          <div className="fx-tools">
            <button type="button" className="btn small" disabled={i === 0} onClick={() => onMove(-1)} aria-label="Sposta prima" title="Sposta prima">
              ↑
            </button>
            <button type="button" className="btn small" disabled={i === effects.length - 1} onClick={() => onMove(1)} aria-label="Sposta dopo" title="Sposta dopo">
              ↓
            </button>
            <button type="button" className="btn small" disabled={!canAdd} onClick={onDuplicate} title={canAdd ? 'Aggiunge sotto un effetto uguale, da cambiare' : "Hai già il numero massimo di effetti"}>
              Duplica
            </button>
            <span className="grow" />
            <button type="button" className="btn small danger" onClick={onRemove}>
              Togli
            </button>
          </div>
          <div className="params">
            {canLink && (
              <Pick
                label={`Legato all'effetto ${i}`}
                value={linked ? ed.link : 'none'}
                options={[{ v: 'none', label: 'No, è un effetto a parte' }, ...LINKS]}
                onChange={(v) => onChange(setLink(effects, i, v, kind))}
              />
            )}
            {scope && (
              <Pick
                label={scope.scope === 'alt' ? 'Al posto di che cosa' : 'Quando vale'}
                value={scope.lk}
                options={
                  scope.scope === 'alt'
                    ? [
                        { v: 'all', label: i - from > 2 ? `Di tutti gli effetti da ${from + 1} a ${i}` : `Degli effetti ${from + 1} e ${i} insieme` },
                        { v: 'one', label: `Solo dell'effetto ${i}: quelli prima si fanno sempre` },
                      ]
                    : [
                        { v: 'any', label: 'In ogni caso, qualunque alternativa si faccia' },
                        { v: 'in', label: `Solo con l'ultima alternativa (l'effetto ${i})` },
                      ]
                }
                onChange={(lk) => update({ lk: lk === 'any' ? '' : lk }, 'lk')}
              />
            )}
            {!linked && (
              <label className="field">
                <span>Momento</span>
                <select value={ed.moment} onChange={(e) => onChange(setMoment(effects, i, e.target.value as MomentKey, kind))}>
                  {(moments.includes(ed.moment) ? moments : [ed.moment, ...moments]).map((m) => (
                    <option key={m} value={m}>
                      {isEvent && m === 'arrive' ? EVENT_ARRIVE : MOMENTS[m].label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!linked && act && ed.moment === 'react' && (
              <Pick label="Quando scatta" value={ed.trigger} options={TRIGGERS.map((tr) => ({ v: tr.v, label: tr.label, group: triggerGroup(tr.v) }))} wide onChange={(trigger) => update({ trigger }, 'trigger')} check={why((trigger) => ({ trigger }))} />
            )}
            {trig?.sides && <Pick label="Di chi è quella carta" value={ed.es} options={TRIG_SIDES} onChange={(es) => update({ es }, 'es')} check={why((es) => ({ es }))} />}
            {trig?.at && <Pick label={trig.at === 'from' ? 'Da dove parte' : 'Dove succede'} value={ed.ew} options={TRIG_PLACES} onChange={(ew) => update({ ew }, 'ew')} check={why((ew) => ({ ew }))} />}
            {!linked && act && ed.moment === 'hidden' && (
              <>
                <Pick label="Quando scatta" long value={ed.hw} options={Object.entries(HIDDEN_WHEN).map(([v, l]) => ({ v, label: l }))} onChange={(hw) => update({ hw }, 'hw')} />
                {ed.hw !== 'self_returned' && (
                  <Pick label="Dove deve stare questa carta" value={ed.hp} options={Object.entries(HIDDEN_WHERE).map(([v, l]) => ({ v, label: l }))} onChange={(hp) => update({ hp }, 'hp')} />
                )}
              </>
            )}
            {filterable && <Pick label="Solo se quella carta è…" value={ed.ef} options={filterOptions('qualsiasi carta')} onChange={(ef) => update({ ef }, 'ef')} check={why((ef) => ({ ef }))} />}
            {filterable && FILTER_N.includes(ed.ef) && <NumberField label="N del filtro (0–12)" min={0} max={12} value={ed.en} onChange={(en) => update({ en }, 'en')} />}
            {filterable && CARD_FILTERS.includes(ed.ef) && <Pick label="Quale carta (per il filtro)" value={ed.ec} current={cardName(ed.ec)} options={cards} onChange={(ec) => update({ ec }, 'ec')} />}
            {!linked && act && ed.moment === 'delay' && (
              <Pick
                label="Ritardo: turni interi dopo l'arrivo"
                value={String(Math.max(1, ed.delay))}
                options={Array.from({ length: MAX_DELAY }, (_, n) => ({ v: String(n + 1), label: delayLabel(n + 1) }))}
                onChange={(v) => update({ delay: Number(v) }, 'delay')}
              />
            )}
            <Pick
              label="Che cosa fa"
              long
              value={ed.template}
              current={t?.label ?? ed.template}
              options={actions}
              wide
              onChange={(tid) => onChange(setTemplate(effects, i, tid, kind))}
              // Le altre azioni si sistemano da sole quando si scelgono; questa vale solo dopo «Se lo fai».
              check={(tid) => (tid === 'rerun_prev' ? whyNot(effects, i, { template: tid, params: {} }, kind) : null)}
            />
            {!linked && ed.moment === 'activate' && (
              <>
                <NumberField label="Costo di attivazione (0–6)" min={0} max={6} value={ed.onCost} onChange={(onCost) => update({ onCost }, 'onCost')} />
                <Pick
                  label="Quante volte"
                  value={ed.onEach ? 'each' : 'once'}
                  options={[
                    { v: 'once', label: 'Una volta per partita' },
                    { v: 'each', label: 'Una volta per turno' },
                  ]}
                  onChange={(v) => update({ onEach: v === 'each' }, 'onEach')}
                />
              </>
            )}
            {fields.main.map(param)}
          </div>
          {anyRare && (
            <details className="more">
              <summary>
                Altre opzioni{used > 0 && <span className="used"> · {used} in uso</span>}
              </summary>
              <div className="params">
                {second && <Pick label="…e anche" value={ed.ef2} options={filterOptions('nessun altro filtro')} onChange={(ef2) => update({ ef2 }, 'ef2')} check={why((ef2) => ({ ef2 }))} />}
                {second && FILTER_N.includes(ed.ef2) && <NumberField label="N del secondo filtro (0–12)" min={0} max={12} value={ed.en2} onChange={(en2) => update({ en2 }, 'en2')} />}
                {second && CARD_FILTERS.includes(ed.ef2) && <Pick label="Quale carta (secondo filtro)" value={ed.ec2} current={cardName(ed.ec2)} options={cards} onChange={(ec2) => update({ ec2 }, 'ec2')} />}
                {fields.rare.map(param)}
                {limitField && (
                  <Pick
                    label="Quante volte"
                    value={ed.limit}
                    options={[
                      { v: 'none', label: 'Ogni volta' },
                      ...Object.entries(LIMIT_TEXT).map(([v, l]) => ({ v, label: l[0].toUpperCase() + l.slice(1) })),
                    ]}
                    onChange={(limit) => update({ limit }, 'limit')}
                  />
                )}
                {delayField && (
                  <Pick
                    label="Ritardo: turni interi da aspettare"
                    value={String(ed.delay)}
                    options={[{ v: '0', label: 'Nessuno: scatta subito' }, ...Array.from({ length: MAX_DELAY }, (_, n) => ({ v: String(n + 1), label: delayLabel(n + 1) }))]}
                    onChange={(v) => update({ delay: Number(v) }, 'delay')}
                  />
                )}
                {growField && (
                  <Pick
                    label="Migliora col tempo"
                    value={String(ed.grow)}
                    options={[{ v: '0', label: 'No' }, ...[1, 2, 3, 4, 5].map((n) => ({ v: String(n), label: n === 1 ? '+1 ogni volta che scatta' : `+1 ogni ${n} volte che scatta` }))]}
                    onChange={(v) => update({ grow: Number(v) }, 'grow')}
                  />
                )}
              </div>
              {afterField && (
                <label className="row small" style={{ opacity: hasObjective ? 1 : 0.6, marginTop: 8 }}>
                  <input type="checkbox" checked={ed.after} disabled={!hasObjective && !ed.after} onChange={(e) => update({ after: e.target.checked }, 'after')} />
                  Solo dopo l'obiettivo {hasObjective ? '' : '(serve un Obiettivo fra gli effetti)'}
                </label>
              )}
            </details>
          )}
        </>
      )}
    </div>
  );
}

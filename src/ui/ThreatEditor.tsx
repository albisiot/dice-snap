// EDITOR degli Imprevisti: i talenti che chiedono (affinità) e fino a 2 regole per il loro rione.
// Nome e luogo restano quelli ufficiali. Le modifiche si ricontrollano sempre (threatsWith).
import { useState } from 'react';
import { MAX_THREAT_ABILITIES, minAbilities, validateAbilities, type ThreatOverride, type ThreatOverrides } from '../data/threatMods';
import { THREATS } from '../data/threats';
import { CONFIG } from '../engine/config';
import { MAX_THREAT_EFFECTS, THREAT_TEMPLATES, THREAT_TEMPLATE_MAP, threatEffectText, threatWithDefaults, validateThreatEffects } from '../engine/effects/threats';
import { ABILITY_NAMES, FAMILY_NAMES, W } from '../engine/theme';
import { FAMILIES, FAMILY_ABILITIES, type Ability, type Threat, type ThreatEffectSpec } from '../engine/types';
import type { ShareRequest } from './ShareDialogs';
import { useDraft } from './back';
import { revealEditorForm } from './common';

const GROUPS = [...new Set(THREAT_TEMPLATES.map((t) => t.group))];
const official = (id: string) => THREATS.find((t) => t.id === id)!;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Solo ciò che è diverso dall'Imprevisto ufficiale (null: nessuna modifica). */
function diffFrom(t: Threat, abilities: Ability[], effects: ThreatEffectSpec[]): ThreatOverride | null {
  const o: ThreatOverride = {};
  if (!same([...abilities].sort(), [...t.abilities].sort())) o.abilities = abilities;
  if (!same(effects, t.effects ?? [])) o.effects = effects;
  return Object.keys(o).length ? o : null;
}

export function ThreatEditor({
  threats,
  threatMods,
  onChange,
  onShare,
  onMsg,
  onDirty,
  mayLeave,
}: {
  /** Gli Imprevisti con le modifiche valide. */
  threats: Threat[];
  threatMods: ThreatOverrides;
  onChange: (m: ThreatOverrides) => void;
  onShare: (req: ShareRequest) => void;
  onMsg: (m: string) => void;
  /** Dice se ci sono modifiche non salvate. */
  onDirty: (dirty: boolean) => void;
  /** Si può lasciare l'Imprevisto aperto? (chiede, se ci sono modifiche non salvate) */
  mayLeave: () => boolean;
}) {
  const [id, setId] = useState(threats[0].id);
  const current = threats.find((t) => t.id === id) ?? threats[0];
  const modified = Object.hasOwn(threatMods, current.id);

  return (
    <div className="editor-layout">
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="ed-list">
          {threats.map((t) => (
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
                  {t.name} {t.special && <span className="muted small">· speciale</span>} {Object.hasOwn(threatMods, t.id) && <span className="mod">● modificato</span>}
                </div>
                <div className="muted small">
                  {t.place} · {t.abilities.map((a) => ABILITY_NAMES[a]).join(', ') || 'nessun talento'}
                </div>
                <div className="small" style={{ color: t.effects?.length ? 'var(--text)' : 'var(--muted)' }}>
                  {t.effects?.length ? t.effects.map(threatEffectText).join(' ') : t.abilities.length ? 'Nessuna regola: solo affinità.' : 'Nessuna regola e nessuna affinità.'}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
      <ThreatForm
        key={current.id + JSON.stringify(threatMods[current.id] ?? null)}
        threat={current}
        modified={modified}
        onDirty={onDirty}
        onSave={(abilities, effects) => {
          const o = diffFrom(official(current.id), abilities, effects);
          const next = { ...threatMods };
          if (o) next[current.id] = o;
          else delete next[current.id];
          onChange(next);
          onMsg(o ? `Salvato: ${current.name}.` : `${current.name}: è uguale all'originale, nessuna modifica salvata.`);
        }}
        onReset={() => {
          const next = { ...threatMods };
          delete next[current.id];
          onChange(next);
          onMsg(`Ripristinato: ${current.name}.`);
        }}
        onShare={() => onShare({ title: `l'${W.threat} «${current.name}»`, threats: { [current.id]: threatMods[current.id] } })}
      />
    </div>
  );
}

function ThreatForm({
  threat,
  modified,
  onDirty,
  onSave,
  onReset,
  onShare,
}: {
  threat: Threat;
  modified: boolean;
  onDirty: (dirty: boolean) => void;
  onSave: (abilities: Ability[], effects: ThreatEffectSpec[]) => void;
  onReset: () => void;
  onShare: () => void;
}) {
  const orig = official(threat.id);
  const [abilities, setAbilities] = useState<Ability[]>(threat.abilities);
  const [effects, setEffects] = useState<ThreatEffectSpec[]>(() => (threat.effects ?? []).map((e) => ({ template: e.template, params: threatWithDefaults(THREAT_TEMPLATE_MAP[e.template], e.params) })));
  const error = validateAbilities(abilities, minAbilities(threat.id)) ?? validateThreatEffects(effects);
  const dirty = !same(abilities, threat.abilities) || !same(effects, threat.effects ?? []);

  const markSaved = useDraft(JSON.stringify([abilities, effects]), onDirty);

  const toggle = (a: Ability) => setAbilities(abilities.includes(a) ? abilities.filter((x) => x !== a) : [...abilities, a]);
  const update = (i: number, e: ThreatEffectSpec) => setEffects(effects.map((x, k) => (k === i ? e : x)));
  const free = THREAT_TEMPLATES.filter((t) => !effects.some((e) => e.template === t.id));

  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="row wrap">
        <div className="grow">
          <h3 style={{ margin: 0 }}>{threat.name}</h3>
          <div className="muted small">
            {threat.place} · {threat.id}
          </div>
          {threat.special && (
            <div className="small">Speciale: non esce mai a caso. Lo porta in gioco solo l'effetto di una carta («Cambia un {W.threat}» → un {W.threat} preciso).</div>
          )}
        </div>
        <button className="btn small" disabled={!modified} onClick={onShare} title={modified ? 'Manda questo Imprevisto modificato con un link' : 'Non è modificato'}>
          Condividi
        </button>
        {modified && (
          <button className="btn small" onClick={onReset}>
            Ripristina originale
          </button>
        )}
        <button className="btn primary small" disabled={!!error || !dirty}
          onClick={() => {
            markSaved();
            onSave(abilities, effects);
          }}
        >
          Salva
        </button>
      </div>

      <div>
        <b>Talenti richiesti</b>{' '}
        <span className="muted small">
          (da {minAbilities(threat.id)} a {MAX_THREAT_ABILITIES}: ogni carta prende +{CONFIG.affinity.perTalent} per ognuno che ha, fino a +{CONFIG.affinity.max})
        </span>
        <div className="talent-pick">
          {FAMILIES.map((f) => (
            <div key={f} className="talent-fam">
              <div className="muted small">{FAMILY_NAMES[f]}</div>
              {FAMILY_ABILITIES[f].map((a) => (
                <label key={a} className="row small">
                  <input type="checkbox" checked={abilities.includes(a)} disabled={!abilities.includes(a) && abilities.length >= MAX_THREAT_ABILITIES} onChange={() => toggle(a)} />
                  {ABILITY_NAMES[a]}
                </label>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="muted small">
        Le regole valgono per tutti e due i giocatori, solo nel {W.zone} dell'{W.threat}, da quando si scopre (il {W.zone} 1 al turno 1, il 2 al turno 2, il 3
        al turno 3). Se il {W.zone} viene distrutto o perde gli effetti, non valgono più.
      </div>

      {effects.map((e, i) => {
        const t = THREAT_TEMPLATE_MAP[e.template];
        return (
          <div key={i} className="effect-box" style={{ borderLeftColor: 'var(--gold)' }}>
            <div className="row wrap">
              <b className="grow">Regola {i + 1}</b>
              <button className="btn small danger" onClick={() => setEffects(effects.filter((_, k) => k !== i))}>
                Togli
              </button>
            </div>
            <div className="params">
              <label className="field">
                <span>Modello</span>
                <select
                  value={e.template}
                  onChange={(ev) => {
                    const nt = THREAT_TEMPLATE_MAP[ev.target.value];
                    update(i, { template: nt.id, params: threatWithDefaults(nt) });
                  }}
                >
                  {GROUPS.map((g) => (
                    <optgroup key={g} label={g}>
                      {THREAT_TEMPLATES.filter((tt) => tt.group === g && (tt.id === e.template || free.includes(tt))).map((tt) => (
                        <option key={tt.id} value={tt.id}>
                          {tt.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              {t.params
                .filter((d) => !d.showIf || d.showIf(e.params))
                .map((d) => (
                  <label key={d.key} className="field">
                    <span>{d.label}</span>
                    {d.type === 'int' ? (
                      <input
                        type="number"
                        min={d.min}
                        max={d.max}
                        value={Number(e.params[d.key])}
                        onChange={(ev) => update(i, { ...e, params: { ...e.params, [d.key]: Number(ev.target.value) } })}
                      />
                    ) : (
                      <select value={String(e.params[d.key])} onChange={(ev) => update(i, { ...e, params: { ...e.params, [d.key]: ev.target.value } })}>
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
            <div className="preview">
              <span className="tag" style={{ background: '#e8d9a8' }}>
                {t.group}
              </span>
              {threatEffectText(e)}
            </div>
          </div>
        );
      })}
      {effects.length < MAX_THREAT_EFFECTS && (
        <button className="btn" onClick={() => setEffects([...effects, { template: free[0].id, params: threatWithDefaults(free[0]) }])}>
          + Aggiungi una regola
        </button>
      )}
      {effects.length === 0 && <div className="muted small">{abilities.length ? `Senza regole l'${W.threat} conta solo per l'affinità.` : `Senza regole né talenti questo ${W.threat} non fa niente.`}</div>}
      {error && <div className="error">{error}</div>}
      {modified && (
        <div className="muted small">
          Originale: {orig.abilities.map((a) => ABILITY_NAMES[a]).join(', ') || 'nessun talento'}.{' '}
          {orig.effects?.length ? orig.effects.map(threatEffectText).join(' ') : 'Nessuna regola.'}
        </div>
      )}
    </div>
  );
}

// EDITOR: per ogni carta, Costo, Influenza e fino a 6 effetti scelti da una lista di modelli (il modulo è in CardForm.tsx);
// in più si creano carte nuove e Imprevisti nuovi (ThreatEditor.tsx).
// Ogni modello ha parametri con limiti e genera da solo il testo. Il motore ricontrolla tutto:
// un valore fuori limite viene rifiutato e la carta tiene il suo effetto.
import { useCallback, useMemo, useRef, useState } from 'react';
import { CARDS, OFFICIAL_OVERRIDES, applyOverrides, type Overrides } from '../data/catalog';
import { MAX_CUSTOM, blankCard, cleanIncoming, customFor, customRefs, nextCustomCode, uniqueName, type MergeResult } from '../data/custom';
import { cleanThreatMods, isCustomThreat, threatCounts, threatsFor, type ThreatMerge, type ThreatOverrides } from '../data/threatMods';
import { MAX_THREAT_EFFECTS } from '../engine/effects/threats';
import { cardPlainText } from '../engine/effects/compile';
import type { TrialScene } from '../engine/game';
import type { TrialWhat } from '../engine/match';
import { ABILITY_NAMES, FACTION_NAMES, FAMILY_NAMES, RARITY_NAMES, W } from '../engine/theme';
import type { CardDef, Rarity, Threat } from '../engine/types';
import { useBack } from './back';
import { CardForm } from './CardForm';
import { Emblem, RARITY_COLOR, revealEditorForm } from './common';
import { draftData, dropDraft, loadDrafts, whenText } from './drafts';
import { plain, searchOptions } from './editorParts';
import type { ShareRequest } from './ShareDialogs';
import { loadScene, saveScene, type KeptDraft } from './store';
import { ThreatEditor } from './ThreatEditor';
import { PowerDialog } from './PowerDialog';
import { TrialDialog, cleanScene, sceneText } from './TrialDialog';

/** Tutto quello che si può cercare di una carta oltre al nome; il testo degli effetti si prepara una volta sola. */
const searchable = new WeakMap<CardDef, { what: string; text: string }>();
function searchOf(c: CardDef) {
  let s = searchable.get(c);
  if (!s) {
    const what = [c.epithet, c.team, ...c.talents.map((a) => ABILITY_NAMES[a]), FAMILY_NAMES[c.family], FACTION_NAMES[c.faction], RARITY_NAMES[c.rarity], c.kind === 'event' ? 'Evento' : ''].filter(Boolean).join(' ');
    searchable.set(c, (s = { what, text: cardPlainText(c) }));
  }
  return s;
}
/** Il pezzo di testo dove sta la parola cercata, se non è nel nome. */
function snippet(c: CardDef, q: string): string {
  const words = plain(q).split(/\s+/).filter(Boolean);
  if (!words.length || words.every((w) => plain(c.name).includes(w))) return '';
  const { text } = searchOf(c);
  const hits = words.map((w) => plain(text).indexOf(w)).filter((i) => i >= 0);
  if (!hits.length) return '';
  const from = Math.max(0, Math.min(...hits) - 30);
  return `${from ? '…' : ''}${text.slice(from, from + 110)}${from + 110 < text.length ? '…' : ''}`;
}

export function Editor({
  initialTab = 'cards',
  overrides,
  onChange,
  custom,
  customErrors,
  onCustomChange,
  onReceive,
  threats,
  threatMods,
  threatErrors,
  onThreatChange,
  onShare,
  onImport,
  onTry,
  deck,
  onNotice,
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
  /** Aggiunge carte create e Imprevisti ricevuti, senza sostituire i tuoi. */
  onReceive: (cards: CardDef[], threats?: ThreatOverrides) => { cards: MergeResult; threats: ThreatMerge };
  /** Gli Imprevisti (ufficiali e creati), quello che è salvato e i problemi trovati. */
  threats: Threat[];
  threatMods: ThreatOverrides;
  threatErrors: string[];
  onThreatChange: (m: ThreatOverrides, removed?: string) => void;
  onShare: (req: ShareRequest) => void;
  onImport: () => void;
  /** Una partita di prova con questa carta o questo Imprevisto, anche non salvati. */
  onTry: (what: TrialWhat) => void;
  /** Il mazzo scelto, se si può giocare (per «Quanto è forte?»). */
  deck: { name: string; cards: string[] } | null;
  /** Un avviso breve, che si vede da qualunque punto della pagina. */
  onNotice: (text: string) => void;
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
  /** Cambia quando il modulo va riaperto da capo (ripristino, importazione). */
  const [again, setAgain] = useState(0);
  const nThreats = Object.keys(threatMods).length;
  const counts = threatCounts(threatMods);
  const fileRef = useRef<HTMLInputElement>(null);
  /** Le bozze rimaste dall'ultima volta (la pagina si è chiusa con modifiche non salvate). */
  const [left, setLeft] = useState<KeptDraft[]>(() => {
    const here = new Set([...allCards.map((c) => c.code), ...threats.map((t) => t.id)]);
    return loadDrafts().filter((d) => here.has(d.code));
  });
  const [resume, setResume] = useState<{ code: string; data: Record<string, unknown> } | null>(null);
  const onResumed = useCallback(() => setResume(null), []);
  const forget = (c: string) => setLeft((l) => (l.some((d) => d.code === c) ? l.filter((d) => d.code !== c) : l));
  /** La carta o l'Imprevisto aperto ha modifiche non salvate: il suo codice. */
  const dirty = useRef<string | null>(null);
  const onDirty = (on: boolean, c: string) => {
    dirty.current = on ? c : null;
    if (on) forget(c);
  };
  /** Prima di lasciare quello che è aperto: se ci sono modifiche non salvate, chiede. */
  const mayLeave = () => {
    if (!dirty.current) return true;
    if (!confirm('Hai modifiche non salvate: se continui si perdono. Continuare?')) return false;
    dropDraft(dirty.current);
    return true;
  };
  /** Riapre la carta (o l'Imprevisto) con le modifiche non salvate. */
  const resumeDraft = (d: KeptDraft) => {
    if (!mayLeave()) return;
    const data = draftData(d);
    if (!data) dropDraft(d.code);
    else setResume({ code: d.code, data });
    forget(d.code);
    if (d.kind === 'card') setCode(d.code);
    setTab(d.kind === 'card' ? 'cards' : 'threats');
    setAgain((n) => n + 1);
  };

  /** Da dove cominciano le prove, e che cosa si sta per provare (con la finestra aperta). */
  const [rawScene, setRawScene] = useState<unknown>(loadScene);
  const scene = useMemo(() => cleanScene(rawScene, allCards, threats), [rawScene, allCards, threats]);
  const [staging, setStaging] = useState<TrialWhat | null>(null);
  /** La carta di cui si guarda «Quanto è forte?». */
  const [power, setPower] = useState<CardDef | null>(null);
  const changeScene = (s: TrialScene | null) => {
    setRawScene(s);
    saveScene(s);
  };
  const tryIt = (what: TrialWhat) => onTry({ ...what, ...(scene ? { scene } : {}) });
  const leave = () => {
    if (mayLeave()) onBack();
  };
  useBack(leave, 1);

  const list = useMemo(() => {
    const some = allCards.filter((c) => (!onlyMine || customSet.has(c.code)) && (!rar || c.rarity === rar));
    if (!q.trim()) return some;
    const byCode = new Map(some.map((c) => [c.code, c]));
    return searchOptions(some.map((c) => ({ v: c.code, label: c.name, group: searchOf(c).what, hint: `${c.code} ${searchOf(c).text}` })), q).map((o) => byCode.get(o.v)!);
  }, [allCards, customSet, onlyMine, rar, q]);
  const current = allCards.find((c) => c.code === code) ?? effective[0];
  const isCustom = customSet.has(current.code);
  const nMod = Object.keys(overrides).length;
  const nMine = custom.length;

  /** Aggiunge una carta creata (nuova o copiata) e la apre. */
  function addCard(from: CardDef | null) {
    const newCode = nextCustomCode(allCards.map((c) => c.code));
    if (!newCode) {
      onNotice(`Hai già ${MAX_CUSTOM} carte create: per farne un'altra cancellane una.`);
      return;
    }
    const names = allCards.map((c) => c.name);
    const card = from ? { ...structuredClone(from), code: newCode, name: uniqueName(`${from.name} (copia)`, names), only: from.only ?? ('new' as const) } : blankCard(newCode, uniqueName('Nuova carta', names));
    onCustomChange([...custom, card]);
    setCode(newCode);
    setOnlyMine(false);
    onNotice(
      from
        ? `Creata «${card.name}», copia di «${from.name}»: ora è una carta tua, cambiala come vuoi e salva.`
        : `Creata «${card.name}»: scegli nome, banda, rarità, famiglia, talenti, numeri ed effetti, poi salva. Finché non la salvi non esce in partita.`,
    );
  }

  /** Una carta, con le carte e gli Imprevisti creati che i suoi effetti indicano. */
  function shareCard(mine: CardDef[], cards?: Overrides) {
    onShare({ title: `«${current.name}»`, cards, custom: mine, threats: threatsFor([...mine, ...Object.values(cards ?? {})].map((c) => c.effects), threatMods) });
  }

  function shareAll() {
    if (tab === 'threats') {
      onShare({ title: `i tuoi ${W.threats} (${counts.text})`, threats: threatMods });
      return;
    }
    const parts = [nMod ? (nMod === 1 ? '1 carta modificata' : `${nMod} carte modificate`) : '', nMine ? (nMine === 1 ? '1 carta creata' : `${nMine} carte create`) : ''].filter(Boolean);
    const effects = [...custom, ...Object.values(overrides)].map((c) => c.effects);
    onShare({ title: `le tue carte (${parts.join(' e ')})`, cards: nMod ? overrides : undefined, custom: nMine ? custom : undefined, threats: threatsFor(effects, threatMods) });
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
        const obj = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
        // Una lista: carte create (Esporta le mie carte); con «custom» e «threats» se portano in gioco Imprevisti creati.
        // Un oggetto: modifiche alle carte (overrides.json) o agli Imprevisti.
        if (Array.isArray(data) || Array.isArray(obj?.custom)) {
          const its = obj?.threats === undefined ? null : cleanThreatMods(obj.threats);
          const { cards, discarded } = cleanIncoming(obj?.custom ?? data, MAX_CUSTOM, Object.keys(its?.mods ?? {}).filter(isCustomThreat));
          discarded.push(...(its?.discarded ?? []));
          const { cards: m, threats: tm } = onReceive(cards, its?.mods);
          const said = [
            m.added.length ? (m.added.length === 1 ? 'Aggiunta 1 carta creata.' : `Aggiunte ${m.added.length} carte create.`) : 'Nessuna carta nuova.',
            tm.added.length ? `${W.threats} aggiunti: ${tm.added.join(', ')}.` : '',
            m.same.length ? `Avevi già: ${m.same.map((c) => c.name).join(', ')}.` : '',
            m.renamed.length ? `Nome già usato, cambiato: ${m.renamed.join(', ')}.` : '',
            m.full.length ? `Non c'era posto per: ${m.full.join(', ')}.` : '',
            discarded.length ? `Scartate: ${discarded.join(' ')}` : '',
          ];
          setMsg(said.filter(Boolean).join(' '));
          return;
        }
        // Solo chiavi T01… e U00…: Imprevisti modificati e creati (alea-imprevisti.json).
        const keys = obj ? Object.keys(obj) : [];
        if (keys.length && keys.every((k) => /^[TU]\d{2}$/.test(k))) {
          const { mods, discarded } = cleanThreatMods(data);
          const { threats: tm } = onReceive([], mods);
          setTab('threats');
          setAgain((n) => n + 1);
          const said = [
            tm.changed.length ? `Modificati: ${tm.changed.join(', ')}.` : '',
            tm.added.length ? `Aggiunti: ${tm.added.join(', ')}.` : '',
            tm.same.length ? `Avevi già: ${tm.same.join(', ')}.` : '',
            tm.full.length ? `Non c'era posto per: ${tm.full.join(', ')}.` : '',
            discarded.length ? `Scartati: ${discarded.join(' ')}` : '',
          ];
          setMsg(said.filter(Boolean).join(' ') || `Nessun ${W.threat} importato.`);
          return;
        }
        const over = data as Overrides;
        const { errors } = applyOverrides(CARDS, over);
        const clean: Overrides = {};
        for (const [k, v] of Object.entries(over)) if (CARDS.some((c) => c.code === k)) clean[k] = v;
        onChange({ ...overrides, ...clean });
        setAgain((n) => n + 1);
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
                ? `Manda con un link tutti gli ${W.threats} che hai modificato o creato`
                : `Non hai ancora modificato o creato ${W.threats}`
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
        <input
          ref={fileRef}
          type="file"
          accept="application/json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ''; // così lo stesso file si può scegliere di nuovo
            if (file) importJson(file);
          }}
        />
        <div className="ed-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'cards'} className={`chip ${tab === 'cards' ? 'on' : ''}`} onClick={() => tab !== 'cards' && mayLeave() && setTab('cards')}>
            Carte
          </button>
          <button role="tab" aria-selected={tab === 'threats'} className={`chip ${tab === 'threats' ? 'on' : ''}`} onClick={() => tab !== 'threats' && mayLeave() && setTab('threats')}>
            {W.threats}
            {nThreats > 0 ? ` (${counts.text})` : ''}
          </button>
        </div>
        {left.map((d) => (
          <div key={d.code} className="row wrap confirm-box" role="status">
            <span className="grow small">
              Avevi lasciato modifiche non salvate a <b>«{d.name}»</b> ({d.kind === 'card' ? 'carta' : W.threat}, {whenText(d.at)}).
            </span>
            <button
              className="btn small"
              onClick={() => {
                dropDraft(d.code);
                forget(d.code);
              }}
            >
              Butta via
            </button>
            <button className="btn primary small" onClick={() => resumeDraft(d)}>
              Riprendi
            </button>
          </div>
        ))}
        {tab === 'threats' ? (
          <>
            <p className="muted small" style={{ margin: 0 }}>
              Modifica gli {W.threats} del gioco o <b>creane di nuovi</b>. Ognuno chiede alcuni talenti (le carte che li hanno prendono l'affinità) e può avere fino a{' '}
              {MAX_THREAT_EFFECTS} regole per il suo {W.zone}. Si salvano in questo browser e valgono per le partite nuove. Per mandarli a un amico usa «Condividi».
            </p>
            <div className="row wrap" style={{ gap: 8 }}>
              <button className="btn small" disabled={!nThreats} onClick={() => download('alea-imprevisti.json', threatMods)}>
                Esporta JSON
              </button>
              <button className="btn small" onClick={() => fileRef.current?.click()} title="Imprevisti modificati e creati (alea-imprevisti.json)">
                Importa JSON
              </button>
              {counts.changed.length > 0 && (
                <button className="btn small danger" onClick={() => setConfirmReset(true)}>
                  Ripristina gli originali
                </button>
              )}
            </div>
            {confirmReset && counts.changed.length > 0 && (
              <div className="confirm-box">
                <span className="grow">
                  Ripristinare gli {W.threats} del gioco com'erano? Le tue modifiche a {counts.changed.length === 1 ? '1 Imprevisto' : `${counts.changed.length} ${W.threats}`} si perdono.
                  {counts.made.length > 0 && ' Quelli creati da te restano.'}
                </span>
                <button className="btn small" onClick={() => setConfirmReset(false)}>
                  Annulla
                </button>
                <button
                  className="btn small danger"
                  onClick={() => {
                    onThreatChange(Object.fromEntries(counts.made.map((id) => [id, threatMods[id]])));
                    setConfirmReset(false);
                    setAgain((n) => n + 1);
                    onNotice(`${W.threats} ripristinati.`);
                  }}
                >
                  Sì, ripristina
                </button>
              </div>
            )}
            {msg && <div className="panel small">{msg}</div>}
            {threatErrors.length > 0 && <div className="error small">{W.threats} ignorati: {threatErrors.join(' ')}</div>}
            <ThreatEditor
              key={again}
              threats={threats}
              threatMods={threatMods}
              cards={allCards}
              onChange={onThreatChange}
              onShare={onShare}
              onMsg={onNotice}
              onDirty={onDirty}
              mayLeave={mayLeave}
              onTry={(threat) => tryIt({ threat })}
              scene={sceneText(scene)}
              onScene={(threat) => setStaging({ threat })}
              resume={resume}
              onResumed={onResumed}
            />
          </>
        ) : (
          <>
        <p className="muted small" style={{ margin: 0 }}>
          Modifica le carte del catalogo o <b>creane di nuove</b>: si salvano in questo browser e valgono per le partite nuove (una partita già cominciata
          non cambia). Le carte create si usano nei mazzi come le altre, e anche il bot può pescarle (tranne quelle speciali o da finire). Per mandarle a un amico usa «Condividi»: riceve un
          link. Per rendere ufficiali le modifiche esporta il JSON e mettilo nel repository in <code>src/data/overrides.json</code>.
        </p>
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn small" onClick={() => download('overrides.json', overrides)}>
            Esporta JSON
          </button>
          {nMine > 0 && (
            <button className="btn small" onClick={() => {
                const its = threatsFor(custom.map((c) => c.effects), threatMods);
                download('alea-carte-create.json', its ? { custom, threats: its } : custom);
              }} title="Una copia delle tue carte create, da tenere o da importare altrove">
              Esporta le mie carte
            </button>
          )}
          <button className="btn small" onClick={() => fileRef.current?.click()} title="Modifiche (overrides.json) o carte create (alea-carte-create.json)">
            Importa JSON
          </button>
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
            <input type="search" placeholder="Cerca: nome, testo degli effetti, talento…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Cerca una carta" />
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
                      {customSet.has(c.code) && <span className="mine">✎ tua{c.only ? ` · ${{ effect: 'speciale', draft: 'da finire', new: 'mai salvata' }[c.only]}` : ''}</span>}
                    </div>
                    <div className="muted small">
                      {c.code} · {RARITY_NAMES[c.rarity]} · Costo {c.cost} · {c.kind === 'event' ? 'Evento' : `${W.pres} ${c.presence}`}
                    </div>
                    {q.trim() && snippet(c, q) && <div className="small ed-hit">{snippet(c, q)}</div>}
                  </div>
                </button>
              ))}
              {list.length === 0 && <div className="muted small">Nessuna carta.</div>}
            </div>
          </div>
          <CardForm
            key={`${current.code}/${again}`}
            card={current}
            original={isCustom ? undefined : base.find((c) => c.code === current.code)}
            modified={!isCustom && !!overrides[current.code]}
            allCards={allCards}
            onDirty={(on) => onDirty(on, current.code)}
            onShare={() =>
              isCustom
                ? shareCard(customFor([current.code], custom))
                : shareCard(customFor(customRefs(overrides[current.code]?.effects), custom), { [current.code]: overrides[current.code] })
            }
            onSave={(o) => {
              onChange({ ...overrides, [current.code]: o });
              onNotice(`Salvata: ${current.name}.`);
            }}
            onSaveCustom={(c) => {
              onCustomChange(custom.map((x) => (x.code === c.code ? c : x)));
              onNotice(`Salvata: ${c.name}.`);
            }}
            onReset={() => {
              dropDraft(current.code);
              const next = { ...overrides };
              delete next[current.code];
              onChange(next);
              setAgain((n) => n + 1);
              onNotice(`Ripristinata: ${current.name}.`);
            }}
            onDelete={() => {
              dropDraft(current.code);
              onCustomChange(
                custom.filter((x) => x.code !== current.code),
                current.code,
              );
              setCode(effective[0].code);
              onNotice(`Eliminata «${current.name}». Se era in un mazzo, ne è stata tolta.`);
            }}
            onDuplicate={(c) => addCard(c)}
            onTry={(card) => tryIt({ card })}
            onPower={setPower}
            scene={sceneText(scene)}
            onScene={(card) => setStaging({ card })}
            resume={resume?.code === current.code ? resume.data : null}
            onResumed={onResumed}
          />
        </div>
          </>
        )}
      </div>
      {power && <PowerDialog card={power} cards={allCards} threats={threats} deck={deck} onClose={() => setPower(null)} />}
      {staging && (
        <TrialDialog
          scene={scene}
          what={{ name: (staging.card ?? staging.threat)?.name ?? '', threat: !!staging.threat, code: staging.card?.code ?? '' }}
          cards={allCards}
          threats={threats}
          onChange={changeScene}
          onClose={() => setStaging(null)}
          onStart={() => {
            setStaging(null);
            tryIt(staging);
          }}
        />
      )}
    </div>
  );
}

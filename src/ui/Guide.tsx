// Guida per i giocatori: regole, momenti degli effetti con i loro colori, parole chiave.
// Va aggiornata a ogni regola nuova.
import type { ReactNode } from 'react';
import { CONFIG } from '../engine/config';
import { MOMENTS, type MomentKey } from '../engine/effects/templates';
import { ABILITY_NAMES, FACTION_NAMES, FAMILY_NAMES, GAME_TITLE, RARITY_NAMES, W } from '../engine/theme';
import { FAMILIES, FAMILY_ABILITIES, type Rarity } from '../engine/types';
import { Die, RARITY_COLOR } from './common';
import { FX_SIGNS } from './revealFx';

const ORDER: MomentKey[] = ['arrive', 'ongoing', 'endTurn', 'nextEnd', 'delay', 'startTurn', 'react', 'activate', 'objective', 'gameStart', 'discard', 'hand', 'draw', 'gameEnd'];

/** Una sezione della Guida: si apre e si chiude con un tocco, così non si scorre tutto per trovare una regola. */
function Sec({ title, open, children }: { title: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details className="gsec" open={open}>
      <summary>
        <h3>{title}</h3>
      </summary>
      {children}
    </details>
  );
}

export function Guide({ compact }: { compact?: boolean }) {
  return (
    <div className="page guide" style={compact ? { paddingTop: 0 } : undefined}>
      <Sec title="Il gioco in breve" open>
        <p>
          Ad {GAME_TITLE}, la città che si gioca ai dadi, due bande si contendono <b>tre {W.zones}</b> in <b>{CONFIG.turns} turni</b>. In ogni
          turno entrambi giocate carte <b>in segreto e insieme</b>, spendendo <b>{W.dice}</b>: ne hai tanti quanti il numero del turno. Alla
          fine vince chi ha più <b>{W.pres}</b> in <b>2 {W.zones} su 3</b>.
        </p>
      </Sec>
      <Sec title="Il turno">
        <ul>
          <li>All'inizio peschi una carta (se la mano non è piena: massimo {CONFIG.handLimit}) e ricevi i tuoi {W.dice}.</li>
          <li>
            Tocchi una carta, poi un {W.zone} evidenziato. Ogni carta costa i {W.dice} mostrati sul dado <Die n={2} size={16} />. I {W.dice} non
            spesi si perdono.
          </li>
          <li>
            Ogni {W.zone} ha <b>{CONFIG.slots} posti</b> per parte (una carta GIGANTE ne occupa 2). Se allo svelamento una carta non trova più posto, torna in mano.
          </li>
          <li>
            Sul tabellone le carte dell'avversario sono <b>color corallo</b> (sopra), le tue <b>gialle</b> (sotto). Al centro di ogni {W.zone} ci
            sono i due totali: quello con l'anello è di chi conduce.
          </li>
          <li>Premi «Fine turno»: le carte si svelano. Si svela per primo chi conduce più {W.zones}; a parità, si tira a sorte.</li>
          <li>Le carte di ciascuno si svelano una alla volta, nell'ordine in cui le ha giocate, e fanno subito il loro «All'arrivo».</li>
        </ul>
      </Sec>
      <Sec title={<>{W.threats} e affinità</>}>
        <p>
          Ogni {W.zone} ha un <b>{W.threat}</b> che si scopre al turno con il suo numero (1, 2, 3). Chiede da 1 a 3 <b>talenti</b>: una carta prende{' '}
          <b>+{CONFIG.affinity.perTalent} {W.pres} per ogni talento richiesto che ha</b>, al massimo +{CONFIG.affinity.max}. È il personaggio giusto nel posto
          giusto. Quando scegli una carta dalla mano vedi i suoi talenti e, in <b>verde</b> sui {W.zones}, il +1 o +2 che prenderebbe lì. Molte
          carte non hanno talenti; per trovare quelle che ne hanno uno preciso usa il filtro «Ogni talento» in «Carte» e nei mazzi. In tutto
          sono 12, in quattro famiglie:
        </p>
        <div className="kv small">
          {FAMILIES.map((f) => (
            <div key={f} style={{ display: 'contents' }}>
              <b>{FAMILY_NAMES[f]}</b>
              <span className="muted">{FAMILY_ABILITIES[f].map((a) => ABILITY_NAMES[a]).join(', ')}</span>
            </div>
          ))}
        </div>
        <p className="small muted">Ogni carta ha anche una famiglia, scritta nella sua scheda: serve ai filtri e a qualche effetto, non dà {W.pres}.</p>
        <p>
          Quasi tutti gli {W.threats} hanno anche <b>una regola per il loro {W.zone}</b>, uguale per te e per il bot: per esempio «Qui le carte
          con Costo 4 o più hanno +1 {W.pres}», «Quando si scopre, ogni giocatore pesca una carta» o «Le carte qui non possono essere
          spostate». La regola vale da quando l'{W.threat} si scopre; se il {W.zone} viene distrutto o perde gli effetti, non vale più. In
          partita tocca <b>⚑ regola</b> sotto l'{W.threat} per leggerla.
        </p>
        <p>
          Alcuni effetti danno o tolgono un talento a una carta in gioco, cambiano i talenti chiesti da un {W.threat}, o fanno valere doppio
          l'affinità. Nella scheda di una carta in gioco i talenti che il suo {W.zone} chiede hanno ✓, quelli dati hanno ▲ e quelli tolti ▼.
        </p>
      </Sec>
      <Sec title="Fine della partita">
        <ul>
          <li>Un {W.zone} è di chi ha più {W.pres} lì; a parità non è di nessuno. Un {W.zone} distrutto non è di nessuno.</li>
          <li>Vince chi conduce almeno 2 {W.zones}. Altrimenti vince chi ha più {W.pres} sommando tutti i {W.zones}; se anche quella è pari, è parità.</li>
          <li>
            Due regole possono cambiare un {W.zone}, e si leggono sul tabellone: <b>▼ vince chi ha meno</b> {W.pres}, e <b>×2 vale doppio</b> (chi
            lo vince ne conquista 2: per vincere la partita serve più della metà di quello che valgono tutti).
          </li>
          <li>Alcuni effetti allungano la partita, fino a {CONFIG.maxTurns} turni.</li>
        </ul>
      </Sec>
      <Sec title="I momenti degli effetti">
        <p className="small muted">La barretta colorata in fondo a ogni carta dice quando agiscono i suoi effetti (grigia se la carta è silenziata).</p>
        <div className="kv small">
          {ORDER.map((m) => (
            <div key={m} style={{ display: 'contents' }}>
              <span className="tag" style={{ background: MOMENTS[m].color }}>
                {MOMENTS[m].label}
              </span>
              <span>{MOMENTS[m].help}</span>
            </div>
          ))}
        </div>
      </Sec>
      <Sec title="Lo svelamento, passo per passo">
        <p className="small">
          Ogni effetto è un passo a sé. La carta che lo fa si accende con un anello del colore del suo momento, e sotto il tabellone leggi chi è, quando
          agisce e che cosa fa. Se l'effetto scatta ma non cambia niente, l'anello è grigio e tratteggiato e compare «✕ Niente».
        </p>
        <p className="small">
          Una carta giocata si gira e si scopre: più è rara, più brilla. Anche la targa dell'{W.threat} si gira quando se ne scopre uno nuovo. Quando un{' '}
          {W.zone} passa in testa a qualcuno lo attraversa un'onda: gialla se sei tu, corallo se è l'avversario.
        </p>
        <p className="small muted">
          Dalla carta che fa l'effetto parte una scintilla verso ogni altra carta che lo riceve, e quella mostra il suo segno:
        </p>
        <div className="kv small fxlegend">
          {FX_SIGNS.map((s) => (
            <div key={s.k} style={{ display: 'contents' }}>
              <span className={`fxb fxb-${s.k}`}>{s.icon}</span>
              <span>
                <b>{s.name}</b>: {s.help}.
              </span>
            </div>
          ))}
        </div>
        <p className="small muted">
          Lampeggiano anche i contatori quando cambiano: i totali dei {W.zones}, i tuoi {W.dice} (con ⏭ quelli che arrivano al prossimo turno), il tuo
          mazzo, le carte in mano e nel mazzo dell'avversario, il pulsante «Visti», il numero dei turni e il nome dell'{W.threat}. «Salta» porta subito
          alla fine dello svelamento; la velocità si sceglie nel menu principale.
        </p>
      </Sec>
      <Sec title="Parole chiave">
        <div className="kv small">
          <b>Eliminare</b>
          <span>La carta lascia il tabellone e va tra le eliminate. Le protezioni possono impedirlo.</span>
          <b>Esiliare</b>
          <span>La carta lascia la partita per sempre e non conta come eliminata.</span>
          <b>Spostare</b>
          <span>In un altro {W.zone} dove quella parte ha un posto libero; se non c'è, non succede niente.</span>
          <b>Rimandare in mano</b>
          <span>La carta torna nella mano del proprietario. Una {W.token} sparisce.</span>
          <b>Cambiare lato</b>
          <span>La carta passa all'altra parte nello stesso {W.zone}, se lì c'è posto.</span>
          <b>Togliere l'effetto</b>
          <span>La carta resta in gioco ma senza effetto.</span>
          <b>Più forte / debole</b>
          <span>Con più / meno {W.pres} in quel momento; a parità, la prima rivelata.</span>
          <b>Se stai vincendo</b>
          <span>Si guarda l'{W.pres} senza gli effetti «Sempre», così due effetti non si inseguono.</span>
          <b>{W.tokens[0].toUpperCase() + W.tokens.slice(1)}</b>
          <span>Create dagli effetti: hanno solo nome e {W.pres}, occupano un posto e non hanno effetti.</span>
          <b>Carte coperte</b>
          <span>Restano a faccia in giù per l'avversario fino alla fine: il totale mostra «10+?».</span>
          <b>A caso / a tua scelta</b>
          <span>«A caso» lo decide il generatore della partita; «a tua scelta» lo scegli tu.</span>
          <b>Giocate obbligate</b>
          <span>
            Alcuni effetti decidono il turno dopo al posto tuo: le carte le gioca il caso (carte e {W.zones} a sorte), oppure devi giocare almeno
            una carta (se non lo fai, ne gioca una il caso), oppure la tua prima carta va in un altro {W.zone}, oppure la tua prima carta la
            gioca il caso (una carta a caso della mano, in un {W.zone} a caso; le altre le scegli tu). Un avviso sopra la mano te lo dice.
          </span>
          <b>👁 Vedere prima</b>
          <span>
            Con certi effetti, in un turno vedi la giocata dell'avversario prima di fare la tua: le sue carte compaiono già sul tabellone,
            tratteggiate (tocca per leggerle), con le carte che attiverà o sposterà. Le carte che resteranno coperte si vedono come «?». Poi si
            svela tutto come sempre. Se l'effetto ce l'ha l'avversario, è lui a vedere la tua giocata; se ce l'avete tutti e due, si annulla.
          </span>
          <b>🔒 Rioni chiusi</b>
          <span>
            Alcuni effetti chiudono un {W.zone}: per un turno, da un certo turno in poi o finché la carta resta in gioco. Sotto il nome del{' '}
            {W.zone} compare «🔒 chiuso», «🔒 chiuso al prossimo turno» o «⏳ ultimo turno qui» (con «tu» o «avv.» se vale per uno solo).
          </span>
          <b>☠ Veleno</b>
          <span>Su una carta in mano: perde {W.pres} a ogni fine turno finché non la giochi (mai sotto 0).</span>
          <b>⌛ Condanna</b>
          <span>Su una carta in mano: se non la giochi entro il turno indicato, a fine turno la scarti.</span>
          <b>✶ Marchio</b>
          <span>
            Su una carta in mano: se la giochi, la carta avversaria che l'ha marchiata raddoppia la sua {W.pres} (se è ancora in gioco e ha
            l'effetto).
          </span>
          <b>×2 Doppio</b>
          <span>Su una tua carta con «Sempre»: quando la giochi, i suoi «Sempre» che danno o tolgono {W.pres} contano doppio.</span>
          <b>✦ Carta creata</b>
          <span>
            Non era nel mazzo iniziale: l'ha messa in mano, nel mazzo o in gioco un effetto (copie, carte della riserva). Le {W.tokens} contano
            come create.
          </span>
          <b>Prima e seconda linea</b>
          <span>
            In ogni {W.zone} le prime due carte arrivate stanno in prima linea (verso il centro), le altre dietro. Chi si sposta o cambia lato
            si mette in fondo. «Davanti» e «dietro» sono la carta nella stessa colonna dell'altra linea.
          </span>
          <b>⇄ Spostabile</b>
          <span>
            Dal turno dopo l'arrivo puoi spostarla tu: tocca la carta, «Sposta», poi il {W.zone}. Si sposta prima che si svelino le tue carte e
            occupa il posto come una carta giocata. Una carta può diventare Spostabile anche per l'effetto di un'altra carta, solo per un turno
            o per il resto della partita; e un {W.zone} può aprirsi agli spostamenti: allora le carte possono andare solo lì.
          </span>
          <b>Imposta / copia / scambia</b>
          <span>
            L'{W.pres} diventa quel numero (o quella dell'altra carta): la carta prende il bonus o il malus che serve. Se l'altra carta è protetta,
            lo scambio non avviene.
          </span>
          <b>Ruba</b>
          <span>Toglie {W.pres} e la dà a una tua carta, ma solo quella tolta davvero (niente se la carta è protetta o già a 0).</span>
          <b>+1 Testo copiato</b>
          <span>La carta ha anche gli effetti di un'altra (fino a 3), tranne l'«All'arrivo», che non si rifà.</span>
          <b>Ripete / due volte</b>
          <span>L'«All'arrivo» scatta di nuovo come se la carta fosse appena arrivata; una ripetizione non ne fa scattare altre.</span>
          <b>Unione</b>
          <span>La carta prende l'{W.pres} (e se detto il testo) di un'altra tua carta nello stesso {W.zone}, che esce dal gioco senza essere eliminata.</span>
          <b>Orda</b>
          <span>Una tua {W.token} «Orda» che cresce: se non c'è, il primo «Orda +N» la crea da 0 in un altro {W.zone}.</span>
          <b>Filtri</b>
          <span>
            «Con Costo 2 o meno», «in prima linea», «create da un effetto»…: l'effetto sceglie solo fra le carte che passano il filtro. Su
            «quella carta» o sull'innesco di un «Quando…» vuol dire: solo se la carta è così.
          </span>
          <b>Più economica / più costosa</b>
          <span>Conta il Costo scritto; a parità vince la carta arrivata prima. Le pedine costano 0.</span>
          <b>Ultima arrivata</b>
          <span>La carta entrata in gioco più di recente, giocata, creata o messa in gioco da un effetto.</span>
          <b>Rinforzata / indebolita</b>
          <span>Ha più (o meno) {W.pres} di quella scritta, per bonus, malus o Imprevisti.</span>
          <b>Alla sua sinistra / destra</b>
          <span>Il {W.zone} accanto a quello della carta che si sposta; se non c'è o è pieno, la carta resta dov'è.</span>
          <b>Una volta per ogni…</b>
          <span>L'effetto si ripete tante volte quante dice il conteggio, contato quando comincia (al massimo 10 volte).</span>
          <b>Carte nel mazzo</b>
          <span>
            Un bonus o un malus a una carta ancora nel mazzo resta coperto: lo vedi quando la peschi, ed entra in gioco con lei. La carta
            «in cima» è la prossima che peschi.
          </span>
          <b>Se lo fai / Altrimenti</b>
          <span>
            «Se lo fai» scatta solo se l'effetto prima ha cambiato qualcosa (ha eliminato, pescato, dato {W.pres}…); «Altrimenti» solo se
            non ha cambiato niente. «Per ogni carta colpita dall'effetto prima» conta le carte che quell'effetto ha toccato.
          </span>
          <b>Scegli: … oppure …</b>
          <span>Quando l'effetto scatta, chi ha giocato la carta sceglie una delle due strade.</span>
          <b>La stessa carta</b>
          <span>
            Dopo «Se lo fai»: la carta che l'effetto prima ha colpito (spostato, indebolito, pescato…). «Se la carta colpita costa 4 o
            più» guarda la stessa carta, anche se era nel mazzo o ha lasciato il gioco.
          </span>
          <b>La prossima carta</b>
          <span>
            Un segno che aspetta la prossima carta giocata (o tutte quelle del prossimo turno): la cambia quando arriva, poi si consuma.
            Con un filtro vale solo per le carte che lo passano.
          </span>
          <b>Dalla mano o dal mazzo</b>
          <span>
            La carta agisce senza essere in gioco: mentre è in mano o nel mazzo sente quello che succede (una tua carta eliminata, una
            carta giocata, la fine del turno o della partita) e può entrare in gioco, crescere o costare meno. Entra senza il suo
            «All'arrivo», se non dice il contrario.
          </span>
          <b>Lanciare un dado</b>
          <span>
            Esce un numero da 1 a 6, a caso, e gli effetti legati lo usano: «se esce 5 o 6…», oppure tanta {W.pres} quanto il risultato. Non
            c'entra con i {W.dice} che spendi per giocare. «Puoi rilanciarlo una volta»: vedi il risultato e scegli se tenerlo.
          </span>
          <b>Talento dato o tolto</b>
          <span>
            «Dà il talento Forza» vale finché quella carta resta in gioco. Non dà {W.pres} da solo: serve se l'{W.threat} del suo {W.zone} chiede
            quel talento.
          </span>
          <b>Con affinità / senza affinità</b>
          <span>
            Una carta ha affinità se in questo momento prende {W.pres} dall'{W.threat} del suo {W.zone}. In un {W.zone} con l'{W.threat} ancora
            coperto non ce l'ha nessuna.
          </span>
          <b>Evento</b>
          <span>
            Una carta che non resta in gioco: la giochi in un rione pagando il suo Costo, fa il suo effetto «Quando la giochi» e va negli
            scarti. Non occupa posti (si gioca anche in un rione pieno) e non ha Influenza. «La prossima carta…» non vale per gli
            Eventi; alcune carte reagiscono quando tu o l'avversario giocate un Evento.
          </span>
          <b>Una volta per turno / per partita</b>
          <span>
            La reazione scatta solo la prima volta in quel turno (o in tutta la partita) mentre la carta è in gioco; le altre volte non fa
            niente.
          </span>
          <b>Ritardo (N)</b>
          <span>
            L'effetto non scatta subito: aspetta N turni interi, cominciati e finiti con la carta in gioco. Una carta con Ritardo (1) giocata
            al turno 1 fa il suo effetto alla fine del turno 2. Il Ritardo può partire dall'arrivo, da un evento («Quando perde{' '}
            {W.pres} · Ritardo (1)») o da un'«Attiva»; ogni volta che parte comincia un conteggio nuovo, senza fermare quelli già cominciati.
            Se la carta lascia il gioco o perde il suo testo, il conteggio si annulla; quelli non finiti a fine partita non scattano.
            Fa eccezione chi comincia a contare proprio uscendo dal gioco («Quando viene eliminata · Ritardo (1)»). Il segno ⏳ sulla carta dice quanti turni
            mancano; tocca la carta per leggere che cosa farà.
          </span>
          <b>Senza effetto</b>
          <span>
            La carta perde il suo testo: per sempre, oppure fino alla fine di questo turno o del prossimo. Quando lo riprende, il suo «All'arrivo» non
            si ripete; un conteggio di Ritardo intanto va avanti, ma se finisce mentre è senza effetto non scatta.
          </span>
          <b>Contrassegnata (◎)</b>
          <span>
            Il segno resta finché la carta è in gioco e non si mette due volte: chi «contrassegna la carta più economica» sceglie fra quelle che non
            ce l'hanno. Da solo non fa niente: altri effetti colpiscono o contano le carte contrassegnate.
          </span>
          <b>GIGANTE</b>
          <span>
            La carta occupa due posti, cioè una linea intera: si può giocare, spostare o mettere in gioco solo dove ce ne sono due liberi. Una
            carta già in gioco può diventare GIGANTE se accanto c'è ancora un posto. Con «effetto raddoppiato» (segno ×2) da lì in poi fa il suo
            effetto due volte.
          </span>
          <b>Non ancora svelata</b>
          <span>
            Una carta giocata in questo turno che deve ancora girarsi. Se viene eliminata prima, non entra in gioco e il suo effetto non scatta.
            Chi si svela per primo ne trova di più.
          </span>
          <b>Resiste</b>
          <span>
            Quando sta per essere eliminata resta in gioco, tante volte quante dice il testo. Per chi voleva eliminarla è come non averlo
            fatto. Non vale per l'esilio né se il {W.zone} viene distrutto.
          </span>
          <b>Prende il posto di un'altra</b>
          <span>
            Quando una tua carta sta per essere eliminata, viene eliminata questa al suo posto. Non vale per l'esilio né se il {W.zone} viene
            distrutto; se la carta colpita resiste da sola, questa non si sacrifica.
          </span>
          <b>Compito (🎯)</b>
          <span>
            Una carta può lasciare il mazzo a inizio partita e tornare in gioco da sola quando hai giocato la carta a caso messa al suo posto e
            altre carte create. Il numero accanto a 🎯 dice a che punto sei. Se quando hai finito non c'è posto, torna appena se ne libera uno.
          </span>
          <b>Intoccabile</b>
          <span>
            Gli effetti delle altre carte e degli {W.threats} non la vedono: non possono sceglierla, colpirla, rinforzarla né contarla. La sua{' '}
            {W.pres} vale comunque nel totale del {W.zone}.
          </span>
          <b>Ottiene un'abilità</b>
          <span>
            Prende un solo effetto di un'altra carta (il «Sempre», l'«All'arrivo», l'«Attiva»…) e lo tiene, anche in mano: tocca la carta per
            leggerlo. Ne può avere fino a 8.
          </span>
          <b>Bloccata</b>
          <span>Una carta in mano con ⛔ non si può giocare in quel turno; dal turno dopo torna libera.</span>
          <b>Coperta fino alla fine</b>
          <span>La carta resta coperta per l'altro giocatore fino alla fine della partita: vede che c'è, non che carta è né quanta {W.pres} ha.</span>
          <b>Regole finché è in gioco</b>
          <span>
            Valgono finché la carta resta in gioco e per tutti e due i giocatori, se non dicono il contrario: nessuno gioca più in un{' '}
            {W.zone}, le carte entrano in gioco solo dalla mano (niente pedine né evocazioni), i Costi non salgono o non scendono oltre quello
            scritto, le carte non si spostano, qui non scattano gli «All'arrivo», la prima carta di ogni turno va giocata qui (se si può), si
            gioca al massimo una carta per turno, nessun effetto ti chiude un {W.zone}, qui si entra e si esce solo spostandosi.
          </span>
        </div>
      </Sec>
      <Sec title="Avversario, app e condivisione">
        <ul className="small">
          <li>
            <b>Facile</b> gioca a caso fra le giocate valide; <b>Normale</b> sceglie la giocata che migliora di più il tabellone adesso;{' '}
            <b>Difficile</b> confronta più piani e li gioca fino alla fine della partita in tanti «mondi possibili», immaginando le carte che
            potresti avere in mano: non guarda la tua mano né l'ordine del tuo mazzo. Pensa mentre scegli tu, senza sapere che cosa scegli.
          </li>
          <li>
            <b>Tasto Indietro</b> del telefono: chiude la finestra aperta o torna alla schermata prima. Da una partita torna al menu, e la partita
            resta salvata; se un mazzo o una carta ha modifiche non salvate, prima chiede.
          </li>
          <li>
            <b>Come app, anche senza rete</b>: dal telefono, nella schermata iniziale tocca «Installa l'app» (Android, Chrome, Edge). Su iPhone e
            iPad apri il sito in Safari, tocca <b>Condividi</b> e poi <b>Aggiungi alla schermata Home</b>. Dopo la prima visita il gioco funziona
            anche offline; gli aggiornamenti arrivano da soli quando c'è rete.
          </li>
          <li>
            <b>Due condizioni</b>: nell'EDITOR un effetto con una condizione può averne una seconda («E anche…»). L'effetto scatta solo se sono
            vere tutte e due, per esempio «Nel turno 3, se stai vincendo questo rione, +2 {W.pres}». Una condizione si può anche rovesciare
            («non è vera»), può valere «dal turno N in poi», e può confrontare un conteggio con un numero o con un altro conteggio: «se la tua{' '}
            {W.pres} qui è maggiore di quella avversaria».
          </li>
          <li>
            <b>{W.pres} a condizione</b> (segno ◐): «Dà {W.pres}» e «Toglie {W.pres}» possono valere «per sempre» oppure «a condizione», cioè solo
            finché la condizione è vera. Per esempio: «Finché questa carta è in gioco e stai vincendo questo rione, +3 {W.pres} a un'altra tua carta a tua scelta». Si
            accende e si spegne da sola: il segno è giallo mentre conta. Finisce se la carta che la dà esce dal gioco o perde l'effetto. Come i
            «Sempre», non consuma lo Scudo e non fa scattare «quando guadagna (o perde) {W.pres}»;
            e per sapere chi sta vincendo un {W.zone} la condizione conta l'{W.pres} senza questi aumenti e senza i «Sempre». Per rinforzare questa carta, o tutte le tue
            carte, ci sono anche i «Sempre» con una condizione.
          </li>
          <li>
            <b>A condizione anche il resto</b>: possono valere solo finché una condizione è vera anche l'effetto perso, un talento dato o tolto,
            «Spostabile», il Costo di una carta in mano, un {W.zone} chiuso e «Protegge una carta scelta». Lo stesso per molti «Sempre»: «Finché
            stai vincendo questo {W.zone}, è Intoccabile», resiste, raddoppia. «Sconto (o rincaro)» può crescere «per ogni…», con un massimo.
          </li>
          <li>
            <b>Contare le carte che vuoi tu</b>: una condizione può contare carte tue, avversarie o di chiunque, qui, altrove, in mano o nel mazzo,
            con uno o due filtri: «se hai almeno 2 altre carte della banda dei Bari in gioco», «se l'avversario ha una carta con Costo 5 o più qui».
          </li>
          <li>
            <b>Scelte con più passi</b>: con «Oppure» si sceglie fra due serie di effetti, non solo fra due effetti; il campo «Al posto di che cosa»
            dice fin dove arriva la scelta. Può scegliere anche l'avversario: «L'avversario sceglie: scarta una carta; oppure perde 3 {W.pres}
            qui». Può scegliere lui anche la carta da colpire, o quella da scartare.
          </li>
          <li>
            <b>Reazioni precise</b>: di una reazione si può dire di chi è la carta (tua, avversaria, di chiunque), dove succede e al massimo
            quante volte vale, per turno o per partita. Ce ne sono anche per una carta qualsiasi eliminata e per gli obiettivi completati.
          </li>
          <li>
            <b>Un altro {W.zone}</b>: gli effetti che agiscono «qui» possono agire nel {W.zone} centrale, in uno a tua scelta, in uno dove stai
            perdendo o vincendo, in quello a sinistra o a destra (campo «In quale {W.zone}»). Allo stesso modo si sceglie quale {W.zone} chiudere,
            distruggere o segnare.
          </li>
          <li>
            <b>Chi conduce</b>: una reazione può scattare quando passi in testa in un {W.zone} o quando perdi il comando. Altre scattano quando
            questa carta ne elimina un'altra, quando il lato avversario si riempie e quando l'avversario mette in gioco una carta creata.
          </li>
          <li>
            <b>Contare quello che è successo</b>: le condizioni guardano anche cosa hai giocato in questo turno (esattamente 2 carte, una con
            «All'arrivo», una economica o costosa), se una carta è stata spostata ora o nel turno prima, se hai la carta con più {W.pres} in
            gioco, se l'avversario ha scartato. I conteggi «per ogni…» e le mete degli obiettivi tengono il conto della partita: turni con tutti i{' '}
            {W.dice} spesi o con {W.dice} avanzati, carte giocate nel turno prima, volte che le tue carte sono state spostate, rioni dove hai perso
            una carta, tue carte che hanno rubato {W.pres} (ognuna conta una volta sola).
          </li>
          <li>
            <b>Copiare carte che non sono in gioco</b>: «Copia l'effetto di un'altra carta» e «Copia un'altra carta» prendono anche l'ultima
            carta che hai giocato (prima di questa) o che ha giocato l'avversario, la carta in cima al tuo mazzo, una carta della tua mano (a
            scelta, a caso, la più costosa, quella che hai da più tempo, tutte) e della mano avversaria (a caso, la più costosa, la più
            economica). Puoi copiarne il testo o farne scattare l'«All'arrivo» come se fosse tuo, anche di una carta appena eliminata; la carta
            copiata resta dov'è. Un filtro sceglie solo certe carte, per esempio quelle con un «All'arrivo».
          </li>
          <li>
            <b>Un rione preciso</b>: i bersagli possono essere le carte nel {W.zone} a sinistra o a destra, la tua carta più debole (o più
            forte, o una a caso) in ogni {W.zone}, le tue carte rimaste da sole negli altri rioni. Pedine, carte messe in gioco e copie vanno
            qui, in un altro {W.zone} a caso, in ogni altro {W.zone}, a sinistra, a destra, al centro o dove hai meno {W.pres}; le pedine anche
            da tutte e due le parti. Gli spostamenti possono portare qui le carte avversarie, e gli effetti «Sempre» valere solo nel {W.zone} a
            sinistra o a destra.
          </li>
          <li>
            <b>Scartare</b>: puoi scartare dalla tua mano la carta più debole, la prima arrivata, una a tua scelta o tutta la mano,
            anche solo fra le carte con un filtro (Costo pari, solo Eventi, con un effetto «Allo scarto»…), e poi prendere al loro posto
            carte dello stesso Costo o pescarne altrettante. Anche l'avversario, o tutti e due, possono scartare con un filtro. Con
            «Se lo fai» lo scarto diventa un prezzo: «Scarti una carta a tua scelta. Se lo fai, …». «Allo scarto» una carta può
            entrare in gioco dove hai meno {W.pres}, tornare in mano più forte o più economica, mettere copie di sé in mano, oppure
            togliere {W.pres} divisa fra le carte avversarie, dare {W.dice}, far pescare, riempire la mano o scartarne un'altra.
          </li>
          <li>
            <b>Riportare in gioco</b>: una carta può riportare in gioco, o in mano, carte eliminate o scartate: l'ultima, la più forte,
            la più costosa, una a tua scelta, una finita lì da poco, una per ogni Costo diverso o tutte, anche solo quelle con un
            certo Costo. Anche le carte eliminate o scartate dell'avversario si possono riportare in gioco: entrano dalla tua parte. Con «Mette in gioco» una
            carta della tua mano o del tuo mazzo entra subito in un rione, di solito senza il suo «All'arrivo».
          </li>
          <li>
            <b>X uguale all'{W.pres} di una carta</b>: dare o togliere {W.pres}, mettere pedine o rinforzare le carte in mano può valere
            X invece di un numero. X è l'{W.pres} di questa carta, quella della carta che fa scattare l'effetto, oppure quella delle carte
            eliminate o scartate dall'effetto prima: «Elimina le tue altre carte qui. Se lo fai, +X {W.pres} a questa carta, dove X è
            l'{W.pres} totale delle carte eliminate».
          </li>
          <li>
            <b>Effetti a tempo</b>: «Alla fine del prossimo turno» scatta una volta sola, alla fine del turno dopo l'arrivo («Se hai giocato
            un'altra carta qui in quel turno, +4 {W.pres}»). Con «Ritardo (N)» si aspettano da 1 a 5 turni interi, contati dall'arrivo, da un
            evento o da un'«Attiva»; altre carte possono rimandare l'«All'arrivo» della prossima carta giocata, o farlo rifare con Ritardo
            a una carta in gioco. I Costi possono cambiare solo nel prossimo turno: quelli delle carte nella tua mano,
            o quelli di tutte le carte giocate in quel turno, anche con un Costo massimo.
          </li>
          <li>
            <b>Dove si gioca e quanto costa</b>: «Si gioca solo…» può escludere un {W.zone} («Non si gioca nel rione 3»), chiedere i
            rioni dove stai vincendo, dove hai una carta con un filtro o dove ne ha una l'avversario, oppure una condizione della partita
            («se nel turno prima non hai giocato carte»); vale quando la giochi. «Costa meno per ogni…» conta anche le altre carte della tua
            mano, le tue carte in gioco o quelle avversarie con un filtro, il Costo della carta in cima al tuo mazzo, le carte Spostabili che
            hai giocato. Lo sconto «Sempre» può valere solo per certe carte e senza scendere sotto un Costo minimo; una carta in mano o nel
            mazzo può agire solo a una condizione («se all'avversario sono avanzati {W.dice}»).
          </li>
          <li>
            <b>Inizio partita</b>: le azioni su mano, mazzi, {W.dice} e {W.threats} possono scattare anche a inizio partita, prima della mano
            iniziale: una carta precisa in mano, carte mescolate nel mazzo, carte dei mazzi più forti o più deboli, gli {W.threats} visti in
            anticipo. «Trasforma carte di un mazzo» le cambia in copie di questa carta, in una carta precisa o in carte della riserva più
            costose; i {W.dice} in più possono arrivare da un turno in poi; una carta può riportarti in mano le copie della tua mano iniziale.
          </li>
          <li>
            <b>Mazzo e pesca</b>: si può far pescare te, l'avversario o tutti e due, e pescare tutte le carte del mazzo che passano un filtro.
            Le azioni su mano, mazzi, {W.dice} e {W.threats} possono scattare anche <b>Alla pesca</b>, quando peschi la carta. L'ultima carta
            che hai giocato, o la prossima, può tornare nel mazzo e lasciare il posto a una carta del mazzo; si possono rimescolare i Costi o
            l'{W.pres} delle carte di un mazzo, oppure scambiarli; rimettere carte della mano nel mazzo; copiare il mazzo iniziale
            dell'avversario o scambiare i mazzi; e una carta può arrivare sempre a un turno preciso, mai prima.
          </li>
          <li>
            <b>Bersagli precisi</b>: con «Quante carte» un effetto colpisce fino a 4 carte diverse (a caso, le più forti, le più deboli…).
            Fra i bersagli ci sono anche una tua carta negli altri {W.zones}, la prima o l'ultima carta arrivata qui, l'ultima altra carta che
            hai giocato e l'ultima tua carta spostata. I filtri possono confrontare con questa carta («con meno {W.pres} di questa carta») o
            prendere solo le carte con l'{W.pres} più alta, tutte se sono a pari merito. «La carta più a sinistra» della mano è la prima arrivata.
          </li>
          <li>
            <b>Condizioni e conteggi</b>: «per ogni carta scelta da te» conta le carte che vuoi (tue, avversarie o di chiunque, qui, negli
            altri {W.zones}, nei {W.zones} vicini o in mano, con un filtro). Una condizione può confrontare un conteggio con un numero («se il
            Costo totale delle tue altre carte in gioco è almeno 8») e due condizioni si possono legare con «oppure». I filtri riconoscono
            anche le carte con un effetto «Attiva», le Spostabili e quelle spostate in questo turno.
          </li>
          <li>
            <b>Nomi e squadre</b>: nell'EDITOR ogni carta può avere una Squadra, un nome che più carte hanno in comune (nel catalogo c'è
            «La Ronda»). I filtri «con il nome di una carta precisa» e «della squadra di una carta precisa» chiedono di scegliere quella carta:
            per esempio «+2 {W.pres} alle tue carte che si chiamano «Lampionaia»» o «2 carte a caso della stessa squadra di «Recluta della
            Ronda»». «Cambia la prossima carta» vale anche per le carte di questo turno non ancora svelate: funziona solo se ti sveli prima.
          </li>
          <li>
            <b>Carte create</b>: «Crea carte in mano» e «Mette in gioco una carta» possono scegliere a caso con un filtro (per esempio «con Costo
            2»), dalla riserva della partita o da tutto il catalogo, e il numero del filtro può crescere con un conteggio. Le carte create possono
            costare 0 o avere {W.pres} in più o in meno, oppure la stessa {W.pres} della carta dell'innesco (quella scartata, per esempio) o del
            Costo della carta colpita dall'effetto prima (con «Se lo fai»). «Mette in gioco una carta» può metterne una in ogni rione, dalla
            parte dell'avversario o con il suo «All'arrivo».
          </li>
          <li>
            <b>Mano e lato dell'avversario</b>: «Crea carte in mano» può metterle nella mano dell'avversario; «Dà {W.pres}» vale anche per le
            sue carte (per esempio «l'ultima carta giocata dall'avversario») e un «Sempre» può dare {W.pres} in più alle carte avversarie.
            «{W.pres} alle carte in mano» vale anche per tutti e due i giocatori, può spargere N punti a caso e passare quelli tolti a questa
            carta. «Mette in gioco una carta» prende anche una carta del mazzo o della mano dell'avversario e la mette dalla sua parte.
            «Toglie l'effetto a carte in mano»: quelle carte, quando vengono giocate, entrano senza effetto (segno ∅ in mano); se tornano in
            mano dal tabellone lo riprendono. Un effetto «Dalla mano o dal mazzo» può scattare quando la carta torna nella tua mano.
          </li>
          <li>
            <b>Testo delle carte</b>: «Cambia carte in un mazzo» può togliere il testo alle carte del mazzo (giocate, entrano senza effetto).
            «Cambia il testo di carte in mano» e «Cambia il testo di carte in gioco» danno a quelle carte il testo di questa carta, di una
            carta precisa o di una carta a caso con lo stesso Costo (segno ⇄): in gioco non rifanno l'«All'arrivo», in mano lo fanno quando le
            giochi. «Ha i «Sempre» o gli «A fine turno» di altre carte» usa come suoi i «Sempre» sull'{W.pres} delle carte scelte, finché è in gioco. «Copia
            l'effetto di un'altra carta» prende anche una carta a caso del tuo mazzo o fino a 3 carte a caso del catalogo, con un filtro il cui
            N può crescere (per esempio «Costo N, 1 per ogni {W.die} avanzato»). Due effetti legati possono essere anche «Oppure, a caso» (se
            ne fa uno solo, a caso) o «A giro» (ogni turno uno diverso, in ordine). «E anche» lega un effetto che si fa in ogni caso,
            insieme a quello prima: serve per più effetti dopo lo stesso «Se lo fai» o «Altrimenti».
          </li>
          <li>
            <b>Obiettivi</b>: oltre alla ricompensa della lista, ogni effetto con «Solo dopo l'obiettivo» fa da ricompensa: se la carta è in
            gioco scatta appena l'obiettivo è compiuto, se è in mano quando la giochi (per esempio «riporta qui una carta eliminata con +3» o
            «ruba 5 {W.pres}»). Nuove mete: «le carte in gioco perdono in tutto N {W.pres}» (tue o avversarie) e «condurre il rione segnato»;
            «Segna un rione» (anche alla pesca) mette il segno ⚑ su un rione. «Elimina» può prendere carte a caso fino a un Costo totale di N,
            e «Ruba» arriva fino a 6.
          </li>
          <li>
            <b>Inneschi e spostamenti</b>: nuove reazioni «Quando si unisce con un'altra carta», «Quando un'altra tua carta guadagna{' '}
            {W.pres}», «Quando il tuo lato qui si riempie», «Quando una carta entra nella tua mano non dal tuo mazzo» e «Quando giochi
            un'altra carta in un altro rione»; «Quando questa carta guadagna {W.pres}» vale anche in mano e nel mazzo. Una reazione può
            «migliorare col tempo» (+1 ogni N volte che scatta). «Si sposta» può andare nel rione della carta dell'evento, nel rione di una
            carta più forte appena giocata dall'avversario, dove così vinci (o perdi) la partita, solo se così vinci quel rione, e può portare
            con sé una carta di qui; le carte messe in gioco possono andare nel rione di quella carta o in quello da cui si è spostata.
          </li>
          <li>
            <b>Regole, {W.dice} e rioni</b>: «Si gioca solo fino al turno N»; «Chiude il rione» a te, all'avversario o a tutti, anche solo per
            le carte con Costo N o più; «questa carta si gioca e si sposta ovunque» (contano solo i posti liberi); {W.dice} in meno per sempre o
            pari all'{W.pres} della carta; carte messe in gioco coperte fino alla fine. Si possono scambiare di posto due rioni, dare agli altri
            rioni l'{W.threat} di questo, metterne uno preciso, distruggere gli altri rioni e dividere la tua {W.pres} totale in parti uguali.
            Poi i raddoppi (aumenti di questa carta o delle tue, riduzioni alle avversarie, riduzioni di Costo) e «Inverte l'{W.pres}»: una
            carta invertita può scendere sotto 0.
          </li>
          <li>
            <b>Numeri, bersagli e forme</b>: ogni carta può avere fino a 6 effetti. «Ripeti per ogni…» può colpire carte sempre diverse; i
            rioni si possono indicare anche fissi (primo, secondo, terzo). L'{W.pres} scritta va da −10 a 30: una carta sotto 0 resta sotto 0
            in gioco (il totale di un rione non scende sotto 0). Bersagli nuovi: «un'altra tua carta a caso in ogni rione» e «le carte con più{' '}
            {W.pres} giocate dall'avversario in questo turno»; si può tornare «nel rione da cui si era spostata» e prendere +N la prima volta
            che si sposta. «Si unisce» anche con carte di altri rioni, con {W.pres} in più. «Giudica»: N carte a caso, +N a quelle tue e −N a
            quelle avversarie. «Cambia carte in un mazzo» può abbassare anche il Costo, ripetere l'effetto quando giochi quella carta o dare il
            testo di una carta che costa N in più. Nell'EDITOR una carta può avere una «Forma successiva»: «Trasforma» (anche nel mazzo) e gli
            scarti possono cambiarla in quella.
          </li>
          <li>
            <b>Copie e testi</b>: «Ha i «Sempre» o gli «A fine turno» di altre carte» può prendere tutti i loro «Sempre», anche le regole; «Copia l'effetto» può
            prendere solo i «Sempre» di una carta (segno «solo «Sempre»») o solo i personaggi. Alla pesca una carta può prendere il testo della
            carta in fondo al mazzo avversario; dalla mano, quando guadagna {W.pres}, può creare un personaggio a caso con lo stesso aumento, o
            scartarsi da sola a fine turno.
          </li>
          <li>
            <b>Tempi e meccaniche nuove</b>: anche «A fine turno» e «A inizio turno» possono valere «una volta per turno / per partita» (conta
            solo se l'effetto ha fatto qualcosa), anche su un solo effetto di un gruppo legato: «se il lato qui è pieno raddoppia (una volta per
            partita); altrimenti +1». «Più forte di questa» guarda l'{W.pres} che aveva a inizio turno. Un «Sempre» può dare {W.pres} alle carte
            nella tua mano (la tengono quando le giochi) o crescere con un conteggio; −N si possono dividere un punto alla volta fra più carte.
            Nuovi effetti: carte nel mazzo di chi perde ogni rione; «i tuoi «A fine turno» scattano due volte»; «fa scattare gli «Attiva»
            delle altre carte»; colpi caricati (quando giochi una carta pescata in questo turno) da contare dopo; «finché è in mano, nei turni
            pari le tue carte le gioca il caso» (oppure «il bot al posto tuo»: premi «Fine turno» e la giocata la sceglie lui); «si unisce con carte del tuo mazzo finché non ha guadagnato N»; l'araldo (il prossimo
            personaggio che giochi: «se vinci il rione del tuo araldo»); «i prossimi N personaggi che peschi sono segnati» (giocati tutti, si
            uniscono in questa carta, che entra nel rione dell'ultimo); «segna carte del tuo mazzo» (a caso o a tua scelta) e poi «trasforma le carte
            segnate in copie di questa». Le scelte di inizio partita le fai tu, prima del primo turno.
          </li>
          <li>
            <b>Altre opzioni</b>: «Triplica» oltre a «Raddoppia»; «Imposta l'{W.pres}» può portarla a quella di questa carta; «Esilia» può
            togliere metà delle altre carte di ogni giocatore (a caso, per difetto); «Per ogni…» può anche togliere {W.pres} («−2 per ogni
            carta nella mano dell'avversario»); la Quantità X può essere il Costo delle carte colpite o scartate. Nuovi bersagli: «la tua altra
            carta più costosa» (anche per «Copia l'effetto»), «un'altra tua carta qui a tua scelta» per «Si unisce» e «Sposta», «tutte le altre
            carte qui» per «Rende Spostabile» (ognuno sposta le sue), «il personaggio con più {W.pres} nella mano dell'avversario» per «Mette in
            gioco». Carte in mano «con meno (o più) {W.pres} di questa carta»; carte «pagate meno del loro Costo scritto». Condizioni: «se i{' '}
            {W.dice} che hai in questo turno sono almeno N», «se tu e l'avversario avete giocato nello stesso rione», «se una tua carta si è
            unita con un'altra»; conteggio «rione dove la carta più costosa è tua»; meta «almeno N {W.pres} in più di quella scritta fra le tue
            carte». Dalla mano, «A inizio turno»: costa N in più, oppure Costo e {W.pres} a caso fra due numeri. Regola: «nessuno può
            aggiungere carte alla mano, tranne pescandole».
          </li>
          <li>
            <b>Totale fermo</b>: «Ferma il totale di un rione» (il tuo, quello dell'avversario o di tutti e due; in questo rione, negli altri o
            in ogni rione) lo lascia al valore di quel momento: da lì in poi non cambia più, qualunque carta arrivi o se ne vada. Sul tabellone
            ha il segno ❄. Un rione distrutto non vale niente lo stesso.
          </li>
          <li>
            <b>Copie temporanee</b>: «Copia un'altra carta» nella tua mano può dare alla copia un Costo preciso e metà dell'{W.pres} della
            carta copiata (per eccesso), e può farla <b>temporanea</b> (segno ⏳): se non la giochi nel primo turno in cui puoi, a fine turno
            esce dal gioco. Se arriva in mano mentre le carte si svelano, quel turno è il prossimo.
          </li>
          <li>
            <b>Una sola carta avversaria</b>: «Indebolisce (o rinforza) le carte avversarie» può colpire solo quella con più (o meno) {W.pres}{' '}
            (a parità, la prima arrivata), e la quantità può essere l'{W.pres} di questa carta, anche negativa: con −10 la carta avversaria
            perde 10. «Inverte l'{W.pres}» può invertire anche questa carta.
          </li>
          <li>
            <b>Testo preso due volte</b>: «Si unisce» può prendere due copie del testo della carta unita: i suoi effetti contano doppio (mai
            più di due copie dello stesso testo). Nella scheda della carta il testo preso due volte ha il segno «(×2)». «Riporta in mano»
            può far costare la carta fino a 2 in più.
          </li>
          <li>
            <b>Giocate obbligate finché è in gioco</b>: un «Sempre» può obbligare le giocate di ogni turno, per te, per l'avversario o per tutti e
            due: la prima carta la gioca il caso, tutte le carte le gioca il caso, bisogna giocare almeno una carta, oppure la prima carta va in
            un altro {W.zone}. Vale dal turno dopo quello in cui la carta arriva, finché resta in gioco.
          </li>
          <li>
            <b>Al posto delle carte colpite</b>: in un effetto legato con «Se lo fai», «Mette in gioco» può mettere una carta al posto di ogni
            carta colpita dall'effetto prima, nel rione dov'era (per esempio una per ogni carta eliminata). «Elimina» può colpire anche le tue
            carte, o quelle avversarie, nei rioni vicini.
          </li>
          <li>
            <b>Effetti di tutte le tue carte</b>: «Ha i «Sempre» o gli «A fine turno» di altre carte» può prendere gli «A fine turno» delle
            carte scelte (anche con un filtro, per esempio una squadra): a fine turno li fa come suoi. «Copia l'effetto» può far scattare gli
            «All'arrivo» di tutte le tue altre carte, o di quelle qui. Una copia dentro un'altra copia non scatta.
          </li>
          <li>
            <b>Testo cambiato</b>: il testo di una carta in gioco cambia quando viene sostituito, tolto (perde l'effetto) o riceve un testo in
            più (copiato o preso con un'unione). L'innesco «Quando il suo testo cambia» scatta dal testo scritto sulla carta, anche se adesso
            ne ha un altro o l'ha perso. «Rimette il testo originale» toglie i testi sostituiti o presi e ridà l'effetto. «{W.pres} per ogni…»
            può contare le carte in gioco con il testo cambiato, e la sua quantità può crescere di 1 ogni volta che il testo di questa carta
            cambia. «Protegge» può impedire di perdere l'effetto (il testo resta, ma si può ancora sostituire o arricchire).
          </li>
          <li>
            <b>Costo in gioco</b>: «Cambia il Costo di carte in gioco» abbassa o alza il Costo di una carta già in gioco. Conta per gli effetti
            che guardano il Costo (per esempio «la più economica») e resta se la carta torna in mano.
          </li>
          <li>
            <b>La carta colpita nel mazzo</b>: negli effetti legati con «Se lo fai», «la carta colpita dall'effetto prima» vale anche per una
            carta del mazzo (per esempio per pescarla). Un effetto che tocca solo questa carta (per esempio le dà {W.pres}) non cambia la
            carta colpita. La condizione «se questa carta ha più {W.pres} della carta colpita» le confronta. «Quando giochi la carta colpita,
            rifà il suo «All'arrivo»»: quando giochi quella carta, questa carta (se è ancora in gioco) rifà tutto il suo «All'arrivo».
          </li>
          <li>
            <b>Unioni, spostamenti e mete</b>: «Si unisce con un'altra tua carta» può poi usare come suo l'«All'arrivo» della carta unita, fino a
            3 volte. «Si unisce in un'altra tua carta» fa il contrario: questa carta dà {W.pres} e testo a un'altra ed esce dalla partita, anche
            appena eliminata. «Spostabile» può avere una condizione (per esempio «se è in prima linea»); c'è la condizione «se questa carta si è
            spostata in questo turno»; «Rende Spostabili» può contare anche i «Sempre» nei filtri sull'{W.pres}. Nuove mete: «almeno N tue carte
            diverse spostate» e «almeno N tue Orde in gioco» (la {W.token} «Orda» si può anche mettere con «Mette {W.tokens}»); nuove ricompense:
            «si trasforma nella sua forma successiva, anche in mano» e «Orda +N». «Prende {W.pres} per ogni…» può consumare i {W.dice} avanzati
            (dopo non risultano più avanzati). «Protegge» può parare solo l'eliminazione, lasciando possibile l'esilio.
          </li>
          <li>
            <b>Pesca, mazzo e ordine delle giocate</b>: la condizione «se l'hai giocata appena pescata» vale nel turno in cui la peschi, o in quello
            dopo se è arrivata in mano mentre il turno si risolveva; «se l'avevi giocata appena pescata» vale invece anche nei turni dopo, finché la
            carta è in gioco. «Costa N a una condizione» può anche far costare N in meno. «Per ogni…» può
            contare le carte del mazzo, o del mazzo iniziale com'era a inizio partita, con un filtro. Il filtro «giocata per N-esima in questo turno»
            colpisce per esempio la seconda carta che giochi; «Quando una tua carta viene spostata» scatta anche per questa carta. «Più (o meno)
            {W.pres} a una condizione» può dare il doppio della sua {W.pres}; c'è la condizione «se è arrivata nel turno prima». «Obbliga le giocate
            avversarie del prossimo turno» può costringere l'avversario a giocare qui la sua prima carta del prossimo turno, se può. «Mette carte create in un mazzo»
            può cambiare {W.pres} e Costo delle copie; «Cambia carte in un mazzo» può dare l'{W.pres} di questa carta. «Cambia il totale di un
            rione» può valere solo dove hai una carta con un «All'arrivo»; «{W.pres} alle carte in mano» può anche togliere Costo alle stesse
            carte. «Scambia carte» può rimettere nel mazzo la tua carta più debole in gioco; «Ripete l'«All'arrivo»» può scegliere più carte diverse.
            «Mette in gioco una carta» si può usare anche a inizio partita o alla pesca, in un rione che non dipende da questa carta (a caso, uno
            preciso, quello dove hai meno {W.pres} o tutti). C'è il bersaglio «una tua carta a caso in un rione diverso da quello di quella carta».
            «Sconto (o rincaro) sulle carte da giocare» può valere solo per la prima carta così che si gioca in ogni turno: le altre pagano il
            Costo pieno.
          </li>
          <li>
            <b>Lanciare un dado</b>: «Lancia un dado» si usa in ogni momento: un dado solo, due (il più alto, il più basso o la somma), con
            rilancio automatico se esce poco, o con «puoi rilanciarlo una volta». Gli effetti dopo, legati con «Se lo fai», usano il
            risultato: come quantità, con la condizione «se il dado lanciato dà certi numeri» (una per fascia; «Altrimenti» vale se non ne è
            scattata nessuna), con pari e dispari o ripetendosi una volta per ogni punto. Inneschi: «Quando lanci un dado», anche solo se esce
            6 o 1, e «Quando l'avversario lancia un dado». Il bot non sa che cosa uscirà: sceglie guardando la media dei risultati.
          </li>
          <li>
            <b>Affinità e talenti</b>: «Dà o toglie un talento» cambia i talenti di carte in gioco, uno preciso o tutti quelli chiesti
            dall'{W.threat} del loro {W.zone}; «Cambia i talenti chiesti da un {W.threat}» ne aggiunge uno (fino a 4), li sostituisce o ne toglie
            uno; «L'affinità vale doppio, o non conta» vale finché la carta è in gioco. Nuovi filtri «con affinità» e «senza affinità»,
            condizioni «se questa carta ha (o non ha) affinità qui», conteggio «per ogni punto di affinità di questa carta», inneschi «Quando
            si scopre un {W.threat}» e «Quando si scopre l'{W.threat} di questo {W.zone}» (chi è già in gioco quando si scopre).
          </li>
          <li>
            <b>Scudo</b> (segno ⛨): assorbe la prossima perdita di {W.pres} di quella carta, poi si consuma. Se ne possono avere più d'uno.
          </li>
          <li>
            <b>Mani e {W.zones}</b>: «I giocatori si scambiano le mani», tutte o N carte a caso per uno; «Cambia la regola di un {W.zone}» fa vincere
            lì chi ha meno {W.pres}, o lo fa valere doppio.
          </li>
          <li>
            <b>Fuori dal tabellone</b>: molte azioni possono scattare anche quando la carta è ancora in mano o nel mazzo (campo «Dalla mano o dal
            mazzo» dell'EDITOR), oppure quando viene scartata. Una reazione può avere due filtri insieme («una carta con Costo 2 o meno e con
            un certo talento»), come i bersagli.
          </li>
          <li>
            <b>Usare l'EDITOR</b>: le azioni sono divise in gruppi e si cercano scrivendo, anche con parole di tutti i giorni («uccide», «cura», «congela»): la ricerca guarda le azioni di ogni momento, e
            sceglierne una di un altro momento cambia anche quello. Le opzioni meno usate stanno in
            «Altre opzioni». Le scelte che adesso non valgono sono spente, con il motivo. «Annulla» torna indietro di un passo, «Duplica» copia un
            effetto, «Copia da un'altra carta…» ne prende uno già fatto, e un avviso ⚠ dice quando una combinazione non può mai fare niente. La
            ricerca nell'elenco guarda anche il testo delle carte («pesca», «elimina»). Se la pagina si chiude prima di aver salvato, l'EDITOR
            propone di riprendere la bozza.
          </li>
          <li>
            <b>Provare una carta</b>: <b>«Prova»</b> apre una partita con la carta già in mano e i {W.dice} per giocarla: non tocca la tua partita
            in corso, e «Torna all'EDITOR» ti riporta dov'eri, anche senza aver salvato. Con ⚙ prepari la situazione: da quale turno si comincia,
            quali {W.threats}, quali carte sono già in gioco e quali hai in mano. La scelta resta per le prove dopo.
          </li>
          <li>
            <b>Quanto è forte?</b>: il bot gioca da solo 200 partite a due a due, uguali in tutto: in una c'è la tua carta, nell'altra al suo posto
            una qualsiasi dello stesso Costo. Alla fine dice se la carta aiuta di più o di meno, con mazzi a caso o col tuo. Ci mette da qualche
            decina di secondi a qualche minuto e si può fermare quando vuoi. È solo un'indicazione: il bot non sa sfruttare ogni combinazione.
          </li>
          <li>
            <b>Creare carte</b>: nell'EDITOR «+ Nuova carta» ne crea una tua, da zero: nome, soprannome, banda, rarità, famiglia, talenti, la storia,
            Costo, {W.pres}, tipo ed effetti. «Copia come nuova» parte da una carta che c'è già. Le carte create hanno il segno <b>✎ tua</b>, si
            mettono nei mazzi come le altre (filtro «Create da te») e anche il bot può pescarle. Una carta nuova
            esce in partita solo dopo che l'hai salvata. Con «Dove si trova» una carta può essere <b>speciale</b> (non sta nei mazzi e non esce a
            caso: arriva solo con un effetto che la nomina) o <b>da finire</b> (non esce da nessuna parte, ma con «Prova» la giochi lo stesso).
            «Elimina» la toglie anche dai mazzi.
          </li>
          <li>
            <b>Cambiare o creare gli {W.threats}</b>: nella scheda «{W.threats}» dell'EDITOR scegli per ognuno i talenti che chiede (fino a 3) e
            fino a 3 regole per il suo {W.zone}: {W.pres} in più o in meno a certe carte, punti sul totale, chi vince in parità, vince chi ha
            meno, {W.zone} che vale doppio, affinità doppia o nulla, carte bloccate, costi diversi, cosa succede quando si scopre, a fine turno o
            quando arriva una carta. «Ripristina originale» rimette com'era uno di quelli del gioco. «+ Nuovo {W.threat}» ne crea uno tuo, con
            nome e luogo: può uscire a caso come gli altri, o arrivare solo con una carta («Cambia un {W.threat}»). Con «Fa qualcosa alle carte
            qui» e «Fa qualcosa ai giocatori» scegli quando (a inizio o a fine turno, quando si scopre, quando arriva una carta), che cosa e a chi;
            quasi ogni regola può valere solo a una condizione, o a due: «Dal turno 4 in poi: a fine turno, elimina la carta più debole qui di ogni
            giocatore». Una regola può scattare anche quando una carta si sposta qui o viene eliminata qui, crescere «per ogni…» e trasformare
            l'{W.threat} in un altro.
          </li>
          <li>
            <b>Condividere</b>: in Mazzi ogni mazzo ha «Condividi», nell'EDITOR si condividono tutte le carte modificate o create, oppure una sola.
            Si ottiene un link (o un codice da copiare): chi lo apre vede cosa riceve e sceglie se aggiungerlo. Un mazzo porta con sé le carte
            create che contiene. Le carte ricevute si aggiungono alle tue senza sostituirne nessuna (se un nome è già usato, prende un numero). Con
            «Importa» si incolla un link o un codice ricevuto. Nella scheda «{W.threats}», «Condividi» manda gli {W.threats} modificati e creati; una carta
            porta con sé gli {W.threats} creati che usa.
          </li>
          <li>Mazzi, carte e {W.threats} modificati e creati, e partita in corso restano salvati su questo dispositivo.</li>
        </ul>
      </Sec>
      <Sec title="Rarità e fazioni">
        <p className="small">
          {([1, 2, 3, 4, 5] as Rarity[]).map((r) => (
            <span key={r} className="chip" style={{ borderColor: RARITY_COLOR[r], marginRight: 4 }}>
              {RARITY_NAMES[r]}
            </span>
          ))}
        </p>
        <p className="small muted">
          Più rara è una carta, più è forte, ma di poco. Le fazioni ({FACTION_NAMES.hero}, {FACTION_NAMES.villain}, {FACTION_NAMES.neutral}) contano
          per alcuni effetti e obiettivi.
        </p>
        <p className="small muted">
          Sulle carte in mano la fascia in alto ha il nome e il colore della fazione; la gemma in fondo alla fascia ha il colore della rarità.
        </p>
      </Sec>
    </div>
  );
}

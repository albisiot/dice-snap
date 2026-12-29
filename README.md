# ALEA — tre rioni, sei turni, un solo lancio

Gioco di carte per due giocatori a rivelazione simultanea, nel browser, contro il computer.
Ad ALEA, la città che si gioca ai dadi, due bande si contendono **tre rioni** in **sei turni**: ogni turno
entrambi giocate carte in segreto spendendo **Dadi** (tanti quanti il numero del turno), poi le carte si svelano
e i loro effetti scattano. Vince chi ha più **Influenza** in 2 rioni su 3.

Tutto gira nel browser: niente server, niente account. Mazzi, modifiche e carte create con l'EDITOR e partita
in corso restano salvati sul dispositivo (localStorage).

## Cosa c'è

- **Partita contro il bot** in tre livelli (Facile, Normale, Difficile), pensata per il telefono.
- **Mazzi**: catalogo libero di 365 carte (3 bande × 5 rarità), 12 carte diverse per mazzo, con un mazzo pronto.
- **Carte**: tutto il catalogo con filtri e scheda completa.
- **Come si gioca**: regole, momenti degli effetti con i loro colori, parole chiave.
- **Giocate obbligate e segni sulla mano**: certi effetti fanno giocare il caso al posto dell'avversario, lo obbligano
  a giocare almeno una carta o spostano la sua prima carta in un altro rione; altri avvelenano (☠, perde Influenza a ogni
  fine turno), condannano (⌛, va giocata entro il turno dopo o si scarta) o marchiano (✶, se la gioca, chi l'ha marchiata
  raddoppia la sua Influenza) carte della sua mano. Il segno «doppio» (×2) fa contare doppio i «Sempre» di una tua carta.
- **Altre meccaniche**: Influenza impostata, copiata, scambiata, rubata o divisa; Costo impostato; scarti dalla tua mano;
  carte create (copie in mano, nel mazzo o in gioco) e chi le conta; testo copiato; Dadi tolti all'avversario; ritorno in
  mano o nel mazzo; cambio di lato; Imprevisti sostituiti o scambiati; mazzi riordinati o consumati; «All'arrivo» ripetuti
  o doppi; unione di due carte; Orda; carte «Spostabili» che sposti tu; prima e seconda linea; effetti a inizio partita
  e condizioni «nel turno N».
- **Filtri e condizioni**: ogni bersaglio si può filtrare («Solo carte…»: per Costo, per Influenza, con un certo effetto,
  create, rinforzate o indebolite, in prima o seconda linea, arrivate in questo turno), anche la carta che fa scattare una
  reazione; ogni effetto può avere una condizione, o due da rispettare insieme («E anche…»: l'effetto scatta solo se
  sono vere tutte e due; due condizioni uguali o che non possono essere vere insieme vengono rifiutate); bersagli nuovi (la più economica o la più costosa, l'ultima arrivata,
  negli altri rioni, di chiunque) e destinazioni nuove (al centro, a sinistra, a destra, dove hai meno Influenza, dove ci
  sono meno carte).
- **Per ogni, mazzi, carte precise, effetti legati**: ogni azione può ripetersi «una volta per ogni…» (carte in mano,
  carte giocate nel turno, rioni pieni, carte colpite dall'effetto prima…); azioni sui mazzi, tuoi o dell'avversario
  (cambiare Costo e Influenza delle carte ancora coperte, rubare Influenza, pescare o prendere la carta più economica,
  esiliare, scartare, spostare in cima o in fondo, copiare in mano); «una carta precisa» del catalogo invece che a caso
  (crea, mette nel mazzo, mette in gioco, trasforma); effetti legati a quello prima: «Se lo fai», «Altrimenti», «Oppure»
  (scegli tu).
- **Prossima carta, dalla mano o dal mazzo, la stessa carta**: la prossima carta giocata può essere spostata, prendere
  la stessa Influenza di chi l'aspetta, raddoppiare, farsi eliminare cedendo la sua Influenza o darne un po' (anche solo
  le carte con un filtro: Costo 4 o più, con un effetto continuo…); un momento nuovo, «Dalla mano o dal mazzo», per le
  carte che agiscono senza essere in gioco (entrano al posto di una carta eliminata, a fine partita dove hai meno
  Influenza, crescono a fine turno…); dopo «Se lo fai» si può colpire «la stessa carta» dell'effetto prima o guardarla
  («se la carta colpita costa 4 o più», «è avversaria»…).
- **Regole globali e carte in mano**: regole che valgono finché la carta è in gioco (in un rione non gioca più nessuno,
  le carte entrano in gioco solo dalla mano, i tuoi Costi non salgono e quelli avversari non scendono, le carte
  avversarie non si spostano); protezioni per le carte di chiunque in un rione, per la prima linea o con un filtro,
  anche dai propri effetti; carte giocate che restano coperte fino alla fine; sulle carte in mano si sceglie quante
  (le 2 più costose, 3 a caso…) e con quale filtro, si dà o si toglie Influenza, si fissa Influenza N e si bloccano
  per il prossimo turno.
- **Una volta per turno, obiettivi nuovi**: le reazioni possono scattare «una volta per turno» o «una volta per partita»;
  inneschi nuovi (un'altra carta spostata, una carta avversaria spostata); obiettivi nuovi: carte in gioco con un filtro
  (Costo 4 o più, senza effetto…), valori diversi di Influenza, prima linea piena, questa carta con N Influenza, carte
  giocate in tutta la partita o con un «All'arrivo», esattamente N carte in un turno, Dadi avanzati per N turni di fila o
  spesi tutti, Influenza tolta all'avversario, Costo totale delle carte create giocate.
- **Eventi e quarto effetto**: gli Eventi fanno il loro effetto «Quando la giochi» nel rione scelto e vanno negli scarti
  (niente posto, niente Influenza); inneschi «Quando giochi un Evento» e «Quando l'avversario gioca un Evento», filtro
  «solo Eventi / niente Eventi» per mano e mazzo, condizione «se in questo turno hai giocato un Evento», obiettivo «avere
  giocato N Eventi». Ogni carta può avere fino a 6 effetti.
- **Condizioni, conteggi e mete che ricordano la partita**: condizioni «esattamente 2 carte in questo turno», «una carta
  con All'arrivo / di Costo 1 o meno / di Costo 4 o più in questo turno», «l'avversario ha giocato una carta con più
  Influenza di questa», «la carta con più Influenza in gioco è tua / è questa», «una carta spostata in questo turno o
  nel turno prima», «hai spostato una tua carta», «qui hai 2 o più carte di Costo tutto diverso», «l'avversario ha
  scartato», «non è arrivata in questo turno»; conteggi «per ogni…» nuovi (turni con tutti i Dadi spesi o con Dadi
  avanzati, turni con 2 o più carte, carte giocate e Dadi avanzati nel turno prima, spostamenti delle tue carte, rioni
  con tue carte eliminate, valori diversi di Influenza qui, Costi diversi, carte con «All'arrivo», carte a cui è stata
  tolta Influenza, mazzo avversario, tue carte che hanno rubato), anche per il Costo in mano; mete nuove: N tue carte
  che hanno rubato Influenza, spostamenti, turni con 2 carte, turni con Dadi avanzati, rioni con tue carte eliminate.
- **Copiare carte fuori dal tabellone**: copiare il testo, far scattare l'«All'arrivo» o mettere una copia in mano, nel
  mazzo o in gioco partendo dall'ultima carta giocata (tua, prima di questa, o dell'avversario), dalla cima del mazzo,
  dalla tua mano (a scelta, a caso, la più costosa, la più vecchia, tutte) o dalla mano avversaria (a caso, la più
  costosa, la più economica), da una carta giocata qui in questo turno o da «quella carta» anche se è appena uscita dal
  gioco; filtro sulla carta da copiare, Influenza in più sulla copia in mano, trasformarsi in una carta della mano
  avversaria.
- **Un rione preciso**: bersagli nel rione a sinistra o a destra, una carta per rione (la più debole, la più forte, a
  caso), le tue carte rimaste da sole negli altri rioni; pedine, carte messe in gioco e copie qui, in un altro rione a
  caso, in ogni altro rione, a sinistra, a destra, al centro o dove hai meno Influenza (pedine anche da tutte e due le
  parti); «porta qui» anche le carte avversarie, da uno o da tutti i rioni; effetti «Sempre» e totale del rione a
  sinistra, a destra o negli altri rioni.
- **Scartare**: dalla tua mano la carta più debole, la prima arrivata, una a tua scelta o tutta la mano, anche con un
  filtro (Costo pari o dispari, solo Eventi, con «Allo scarto»…), e poi carte dello stesso Costo al loro posto o una
  pescata per ogni carta scartata; l'avversario o ogni giocatore scartano con lo stesso filtro. «Allo scarto» la carta
  entra in gioco dove hai meno Influenza o meno carte, torna in mano più forte o più economica, mette copie di sé in
  mano, oppure fa un'azione: Influenza alle tue carte o tolta alle avversarie (anche divisa a caso), Dadi, carte
  pescate o create, mano riempita, l'avversario che scarta, un'altra carta «Allo scarto» scartata. Nuovi conteggi:
  turni in cui hai scartato, carte scartate dall'avversario.
- **Riportare e mettere in gioco**: dalle tue carte eliminate, dai tuoi scarti, da tutti e due o da quelli
  dell'avversario (dalla tua parte) si riporta in gioco o in mano l'ultima carta, quella con più o meno Influenza, la
  più costosa o economica, una a caso o a tua scelta, una finita lì da poco, una per ogni Costo diverso o tutte, con un
  filtro (Costo esatto, Costo N o meno…), in un rione preciso, con Influenza in più, raddoppiata o uguale a N, con o
  senza il suo «All'arrivo». Dalla mano o dal mazzo si mettono in gioco carte allo stesso modo, anche «al suo posto»
  quando una carta viene eliminata.
- **Quantità pari all'Influenza di una carta**: «Dà Influenza», «Toglie Influenza», le pedine, l'Influenza alle carte in
  mano, «Riporta in mano» e «Rinforza le tue carte» possono usare X invece di un numero: l'Influenza di questa carta,
  della carta che fa scattare l'effetto, delle carte eliminate o scartate dall'effetto prima («Se lo fai»), o quella
  scritta di tutte le carte eliminate, anche con un massimo. «Toglie Influenza» può colpire anche questa carta. Nuovi
  conteggi: Influenza scritta delle carte eliminate e dei tuoi scarti.
- **Ritardo (N)**: l'effetto scatta alla fine del turno in cui si completano N turni interi (da 1 a 5), cominciati e finiti
  con la carta in gioco: Ritardo (1) giocata al turno 1 scatta alla fine del turno 2. Si conta dall'arrivo, da una reazione
  («Quando perde Influenza · Ritardo (1)») o da un'«Attiva»; ogni avvio fa partire un conteggio suo. Se la carta perde il
  testo o lascia il gioco il conteggio si annulla, tranne quello partito proprio dalla sua uscita. «La prossima carta» può
  avere l'«All'arrivo» rimandato (o ripetuto) con Ritardo, e «Ripete l'«All'arrivo»» può farlo con Ritardo.
- **Effetti a tempo e Spostabile data**: il momento «Alla fine del prossimo turno» (una volta, con le condizioni «se hai
  giocato / non hai giocato un'altra carta qui»); Costi cambiati solo nel prossimo turno o in questo, per le carte in mano
  o per tutte le carte giocate (anche «al massimo N»); «Spostabile» data a questa o ad altre carte, per un turno o per
  sempre, una o due volte o ogni turno; «Sempre: le tue altre carte qui sono Spostabili»; un rione aperto agli
  spostamenti nel prossimo turno; «Spostabile» due volte per partita.
- **Dove si gioca e quanto costa**: «Si gioca solo…» con un rione escluso, con i rioni dove stai vincendo, dove hai (o
  l'avversario ha) una carta con un filtro, o con una condizione della partita («se nel turno prima non hai giocato
  carte»), controllata quando la giochi. «Costa meno per ogni…» con un filtro sulle altre carte della tua mano o sulle
  carte in gioco, il Costo della carta in cima al mazzo, le carte Spostabili giocate. Sconto «Sempre» con un filtro e un
  Costo minimo; carte in mano o nel mazzo che agiscono a una condizione. Nuove regole «Sempre»: qui non scattano gli
  «All'arrivo», la prima carta di ogni turno va giocata qui, al massimo N carte per turno, nessun effetto ti chiude un
  rione, qui si entra e si esce solo spostandosi. Il bot rispetta tutte le regole.
- **Inizio partita**: le azioni su mano, mazzi, Dadi e Imprevisti possono scattare anche a inizio partita, prima della
  mano iniziale (una carta precisa in mano, fino a 6 carte nel mazzo, modifiche alle carte dei mazzi, Imprevisti visti in
  anticipo), anche legate fra loro. «Trasforma carte di un mazzo» in copie di questa carta, in una carta precisa o in carte
  della riserva più costose, con lo stesso Costo o di Costo N. «Dadi in più per sempre da un turno»; copie in mano della
  tua mano iniziale.
- **Mazzo e pesca**: «Pesca carte» per te, per l'avversario o per tutti e due; pescare fino a 6 carte scelte o tutte quelle
  che passano un filtro. Momento «Alla pesca» per le azioni su mano, mazzi, Dadi e Imprevisti (senza scrivere nel registro).
  Scambi col mazzo per l'ultima carta che hai giocato o per la prossima, con una carta a caso o che costa uguale o di più.
  Costi o Influenza rimescolati fra le carte di un mazzo, oppure Costo e Influenza scambiati; carte della mano rimesse nel
  mazzo (in cima, in fondo o a caso, anche con Influenza in più); il tuo mazzo che diventa una copia di quello iniziale
  avversario, o i mazzi scambiati; una carta che si pesca a un turno preciso e non prima.
- **Bersagli precisi**: «Quante carte» per colpire da 1 a 4 carte diverse (a caso, le più forti, le più deboli, le più
  economiche o costose); nuovi bersagli: una tua carta negli altri rioni (la più forte, a caso o a scelta), la prima o
  l'ultima carta arrivata qui, l'ultima altra carta che hai giocato, l'ultima tua carta spostata. Filtri «con meno» o «con
  più Influenza di questa carta» (anche sulla carta di un innesco) e «con l'Influenza più alta» (a pari merito tutte).
  Eliminare anche carte tue precise o tutte quelle in gioco con un filtro, riportare in mano le tue carte ovunque, fondersi
  con la carta più economica o l'ultima arrivata qui, copiare l'Influenza dell'ultima carta giocata o con un filtro.
- **Influenza a condizione**: «Dà Influenza» e «Toglie Influenza» possono valere «per sempre» oppure «a condizione», cioè
  finché la condizione è vera e la carta che la dà è in gioco: l'Influenza si accende e si spegne da sola, e sulla carta che la riceve c'è il segno ◐.
- **Condizioni, conteggi e filtri**: «per ogni carta scelta da te» (tue, avversarie o di chiunque; qui, negli altri
  rioni, a sinistra, a destra, nei rioni vicini, in mano; con un filtro) per «Prende Influenza per ogni…», «Influenza per
  ogni…» e «Ripeti per ogni…»; la condizione «se un conteggio arriva a un numero» (almeno, al massimo, esattamente N,
  anche il Costo totale delle tue carte); due condizioni legate da «oppure»; condizioni sui Dadi spesi nel turno prima o
  in ogni turno prima e sulle prime 3 carte dei mazzi; filtri «con un effetto Attiva», «con un effetto», «Spostabili» e
  «spostate in questo turno»; il totale dei rioni cambiato solo dove hai almeno 2 carte (anche di Costo diverso), dove
  hai più carte, dove l'avversario non ne ha…; Dadi in più dell'avversario annullati o rubati.
- **Nomi, squadre e altro**: ogni carta può avere una **Squadra** (un nome scelto da te, che più carte hanno in comune;
  nel catalogo c'è «La Ronda»); i filtri «con il nome di una carta precisa» e «della squadra di una carta precisa» valgono
  per bersagli, mano, mazzo, inneschi e «Crea carte in mano» (carte a caso della stessa squadra, da tutto il catalogo);
  il filtro «con Costo N o N+1»; «Cambia la prossima carta» anche per le carte di questo turno non ancora svelate; la
  condizione sul Costo o sull'Influenza della carta colpita dall'effetto prima, da usare con «Se lo fai» e «Altrimenti»;
  «Cambia il Costo di carte in mano» per ogni giocatore, ciascuno con il suo conteggio («Ripeti per ogni…»).
- **Carte create**: «Crea carte in mano» e «Mette in gioco una carta» scelgono anche a caso con un filtro (Costo esatto,
  Costo N o N+1, nome, squadra…), dalla riserva o da tutto il catalogo, con un numero che può crescere con un conteggio
  (per esempio i turni iniziati conducendo più rioni); le carte create possono costare 0, avere Influenza in più o in meno,
  oppure prendere l'Influenza della carta dell'innesco o il Costo della carta colpita prima; «Mette in gioco una carta»
  anche in ogni rione o negli altri, dalla parte dell'avversario e con il suo «All'arrivo».
- **Mano e lato dell'avversario**: carte create nella mano dell'avversario; Influenza data alle carte avversarie (anche
  «l'ultima carta giocata dall'avversario» e con un «Sempre»); Influenza tolta dalle mani di tutti e due, sparsa a caso o
  rubata da questa carta; carte del mazzo o della mano avversaria messe in gioco dalla sua parte; «Toglie l'effetto a carte
  in mano» (giocate, entrano senza effetto); un effetto «Dalla mano o dal mazzo» quando la carta torna nella tua mano.
- **Testo delle carte**: carte del mazzo senza testo; il testo di carte in mano o in gioco sostituito con quello di questa
  carta, di una carta precisa o di una carta a caso con lo stesso Costo; «Ha i «Sempre» o gli «A fine turno» di altre carte» (sue, avversarie,
  con un filtro); testi presi da una carta a caso del mazzo o da carte a caso del catalogo, con un N che cresce (per
  esempio il Costo pari ai Dadi avanzati); effetti legati «Oppure, a caso» e «A giro» (uno diverso per turno).
- **Obiettivi**: le ricompense possono essere qualsiasi effetto «Solo dopo l'obiettivo» (scatta appena l'obiettivo è
  compiuto, o quando giochi la carta); mete «le carte in gioco perdono N Influenza» e «condurre il rione segnato» (con
  «Segna un rione», anche alla pesca: segno ⚑); «Elimina carte a caso fino a un Costo totale di N»; «Ruba» fino a 6.
- **Inneschi e spostamenti**: reazioni a un'unione, a un guadagno di Influenza di un'altra tua carta, al tuo lato pieno,
  a una carta che entra in mano non dal mazzo, a una carta giocata in un altro rione; «quando questa carta guadagna
  Influenza» anche in mano e nel mazzo; reazioni che migliorano ogni N volte; «Si sposta» nel rione della carta
  dell'evento, dove vinci o perdi la partita, solo se vinci quel rione, portando con sé una carta; carte messe nel rione
  da cui una carta si è spostata.
- **Regole, Dadi e rioni**: «si gioca solo fino al turno N»; rioni chiusi a te, all'avversario o a tutti (anche solo da
  Costo N in su); carte che si giocano e si spostano ovunque; Dadi persi per sempre o pari all'Influenza; carte messe in
  gioco coperte; rioni scambiati di posto, Imprevisti copiati o scelti, altri rioni distrutti, Influenza totale divisa in
  parti uguali; raddoppi di aumenti, riduzioni e sconti; Influenza invertita (anche sotto 0).
- **Numeri, bersagli e forme**: fino a 6 effetti per carta; «Ripeti per ogni…» su carte sempre diverse; rioni fissi (primo,
  secondo, terzo); Influenza scritta da −10 a 30; «un'altra tua carta a caso in ogni rione», «le carte più forti giocate
  dall'avversario in questo turno», «nel rione da cui si era spostata», +N la prima volta che si sposta, «Giudica» (+N alle
  tue, −N alle avversarie); carte del mazzo che ripetono l'effetto quando le giochi, costano meno o prendono il testo di una
  carta più cara; la «Forma successiva» di una carta (campo dell'EDITOR) per «Trasforma», per il mazzo e per gli scarti.
- **Copie e testi**: tutti i «Sempre» delle carte scelte (anche le regole) o solo i «Sempre» di una carta; copie solo di
  personaggi; il testo della carta in fondo al mazzo avversario; dalla mano, un personaggio a caso con lo stesso aumento.
- **Tempi e meccaniche nuove**: «una volta per turno / per partita» anche a fine e a inizio turno (anche su un solo effetto di
  un gruppo legato); «più forte di questa» con l'Influenza di inizio turno; «Sempre» per le carte in mano; −N divisi un
  punto alla volta; carte nel mazzo di chi perde ogni rione; «A fine turno» due volte; «Attiva» delle altre carte; colpi
  caricati; carte giocate a caso o dal bot al posto tuo nei turni pari; fusione con le carte del mazzo; l'araldo; i prossimi personaggi pescati
  segnati (giocati tutti, si uniscono in questa carta); carte del mazzo segnate (a caso o a tua scelta) e trasformate in
  copie di questa. Le scelte di inizio partita le fai tu prima del primo turno (salvate nella partita, campo `start`).
- **Altre opzioni**: «Triplica»; Influenza uguale a quella di questa carta; esilio di metà delle carte di ogni giocatore;
  «Per ogni…» anche in meno; Quantità X = Costo delle carte colpite o scartate; «la tua altra carta più costosa»; «un'altra
  tua carta qui a tua scelta» per unirsi e spostare; «tutte le altre carte qui» Spostabili (ognuno sposta le sue); il
  personaggio più forte della mano avversaria messo in gioco; carte in mano con meno (o più) Influenza di questa carta; carte
  pagate meno del Costo scritto; condizioni sui Dadi del turno, sulle giocate nello stesso rione e sulle fusioni del turno;
  conteggio «rione dove la carta più costosa è tua»; meta «Influenza in più fra le tue carte»; dalla mano a inizio turno
  Costo in più oppure Costo e Influenza a caso; regola «nessuno aggiunge carte alla mano, tranne pescandole».
- **Totale fermo**: «Ferma il totale di un rione» (il tuo, dell'avversario o di tutti e due; qui, negli altri rioni o in
  ognuno) lo lascia al valore di quel momento, e da lì non cambia più; sul tabellone ha il segno ❄.
- **Copie temporanee**: la copia in mano di «Copia un'altra carta» può avere un Costo preciso, metà dell'Influenza (per
  eccesso) ed essere temporanea (⏳): se non la giochi nel primo turno in cui puoi, esce dal gioco.
- **Una sola carta avversaria**: «Indebolisce le carte avversarie» può colpire solo la più forte (o la più debole), con una
  quantità pari all'Influenza di questa carta (anche negativa); «Inverte l'Influenza» può invertire anche questa carta.
- **Testo preso due volte**: «Si unisce» può prendere due copie del testo della carta unita (i suoi effetti contano doppio;
  nella scheda «(×2)»); «Riporta in mano» arriva a +2 di Costo.
- **Giocate obbligate finché è in gioco**: un «Sempre» obbliga le giocate di ogni turno (per te, per l'avversario o per tutti
  e due): la prima carta la gioca il caso (una carta a caso della mano, in un rione a caso), tutte le carte a caso, almeno
  una carta, oppure la prima carta in un altro rione.
- **Al posto delle carte colpite**: legato con «Se lo fai», «Mette in gioco» mette una carta al posto di ogni carta colpita
  dall'effetto prima, nel suo rione; «Elimina» può colpire le tue carte o quelle avversarie nei rioni vicini.
- **Effetti di tutte le tue carte**: «Ha i «Sempre» o gli «A fine turno» di altre carte» prende anche gli «A fine turno»
  (con un filtro, per esempio una squadra); «Copia l'effetto» fa scattare gli «All'arrivo» di tutte le tue altre carte.
- **Testo cambiato**: innesco «Quando il suo testo cambia» (sostituito, tolto o con un testo in più; scatta dal testo
  scritto sulla carta), «Rimette il testo originale», il conteggio delle carte in gioco con il testo cambiato e, in
  «Influenza per ogni…», una quantità che cresce di 1 ogni volta che il testo di questa carta cambia. «Protegge» può
  impedire di perdere l'effetto.
- **Costo in gioco**: «Cambia il Costo di carte in gioco» abbassa o alza il Costo di una carta già in gioco; conta per
  gli effetti che guardano il Costo e resta se la carta torna in mano.
- **La carta colpita nel mazzo**: negli effetti legati, «la carta colpita dall'effetto prima» vale anche nel mazzo (per
  esempio «Peschi la carta colpita»); un effetto che tocca solo questa carta non la cambia; condizione «se questa carta
  ha più Influenza della carta colpita»; «Quando giochi la carta colpita, rifà il suo «All'arrivo»».
- **Unioni, spostamenti e mete**: «Si unisce con un'altra tua carta» può poi usare come suo l'«All'arrivo» della carta
  unita (fino a 3 volte); «Si unisce in un'altra tua carta» (anche appena eliminata) dà Influenza e testo a un'altra;
  «Spostabile» con una condizione; condizione «se questa carta si è spostata in questo turno»; «Rende Spostabili» può
  contare i «Sempre» nei filtri sull'Influenza; mete «almeno N tue carte diverse spostate» e «almeno N tue Orde»;
  ricompense «si trasforma nella sua forma successiva (anche in mano)» e «Orda +N»; pedina «Orda» in «Mette pedine»;
  «Prende Influenza per ogni…» può consumare i Dadi avanzati; «Protegge» dalla sola eliminazione (non dall'esilio).
- **Pesca, mazzo e ordine delle giocate**: condizione «se l'hai giocata appena pescata» (anche nel turno dopo, se pescata
  mentre il turno si risolveva); «Costa N in meno a una condizione»; «Per ogni…» sulle carte del mazzo o del mazzo
  iniziale, con un filtro; filtro «giocata per N-esima in questo turno»; «Quando una tua carta viene spostata»; il doppio
  della propria Influenza a una condizione; condizione «se è arrivata nel turno prima»; l'avversario deve giocare qui la
  sua prima carta del prossimo turno; copie nel mazzo con Influenza e Costo cambiati; carte del mazzo che prendono
  l'Influenza di questa; totale di un rione solo dove hai un «All'arrivo»; −N Costo alle carte in mano a cui dai
  Influenza; scambio della tua carta più debole col mazzo; «Ripete l'«All'arrivo»» di più carte diverse;
  «Mette in gioco una carta» anche a inizio partita o alla pesca (in un rione a caso, preciso, il più debole o tutti);
  bersaglio «una tua carta a caso in un rione diverso da quello di quella carta»; sconto (o rincaro) solo sulla prima
  carta così che si gioca in ogni turno.
- **Lancio del dado**: «Lancia un dado» in ogni momento (uno, due con il più alto, il più basso o la somma, rilancio
  automatico, «puoi rilanciarlo una volta»). Gli effetti legati usano il risultato: come quantità, per fascia («se esce
  5 o 6»), pari o dispari, una volta per ogni punto; «Altrimenti» vale se non è scattata nessuna fascia. Inneschi «Quando
  lanci un dado» (anche solo con 6 o con 1) e «Quando l'avversario lancia un dado». Durante lo svelamento il risultato
  si vede sulla carta. Il bot non prevede il lancio: prova più facce e fa la media.
- **Affinità e talenti**: ogni carta ha una famiglia e può avere dei talenti (fra 12: Forza, Velocità, Magia…); un Imprevisto chiede
  da 1 a 3 talenti e dà +1 Influenza per ognuno che la carta ha, fino a +3. Negli effetti: dare o togliere un talento a una
  carta in gioco, o tutti quelli chiesti dall'Imprevisto; cambiare i talenti chiesti da un Imprevisto; affinità che vale doppio o non conta; filtri «con/senza affinità»,
  condizioni, conteggio dei punti di affinità; inneschi «Quando si scopre un Imprevisto» (o quello di questo rione).
- **GIGANTE, rigenerarsi, abilità ottenute**: «GIGANTE» (la carta occupa due posti, una linea intera) e «Fa diventare
  GIGANTE» una carta in gioco (anche con Influenza ed effetto raddoppiati e l'«All'arrivo» rifatto); «Elimina una carta non
  ancora svelata»; «Esilia una carta della tua mano»; «Resiste alla prima eliminazione»; «Intoccabile» (le altre carte e gli
  Imprevisti non la vedono e non la contano); questa carta che torna in gioco o in mano dopo essere stata eliminata, con
  l'Influenza che aveva (anche doppia) e il testo di chi l'ha eliminata; «Ottiene un'abilità» a caso del catalogo, anche a
  inizio partita, in mano o nel mazzo; «Scegli una carta» per gli effetti legati; il legame «E anche»; l'innesco «Quando
  metti in gioco una carta creata»; la meta «hai riempito un rione N volte»; il filtro «create» per i Costi; lo spostamento
  nel rione col totale più basso; quantità pari all'Influenza persa o a quella di una carta precisa; unirsi in un'altra
  carta dandole il testo di una carta precisa.
- **Contrassegni, sacrifici, compiti, Imprevisti speciali**: «Contrassegna carte in gioco» (il segno ◎ non si mette due volte)
  con il filtro «contrassegnate» per ogni effetto; «perde l'effetto» per sempre o fino alla fine di questo turno o del
  prossimo; «Si fa eliminare al posto delle tue altre carte»; le reazioni «una volta per partita» restano usate anche se la
  carta torna in mano o si rigenera; conteggio degli effetti «Attiva» usati nella partita; meta «N carte avversarie
  contrassegnate» e ricompensa «aggiunge qui una carta precisa»; «Lascia il mazzo e torna in gioco dopo un compito»;
  «Cambia un Imprevisto» del rione a sinistra, al centro o a destra. Due Imprevisti speciali, Vesuvio (dopo il turno 5
  non si può abbandonare) e Rovine (nessuna regola né talenti), non escono mai a caso: li porta solo l'effetto di una carta.
  In `tests/exact-cards.data.ts` ci sono 30 carte personalizzate che usano gli effetti di questi due punti.
- **Le 58 carte personalizzate** sono nel catalogo (C103–C121, B103–B122, V103–V122; V113 è il testo che V112 dà alla
  carta a cui si unisce), provate in `tests/excel-cards.test.ts`. Con loro sono arrivate altre scelte nell'EDITOR: condizioni
  «se l'avevi giocata appena pescata (vale anche nei turni dopo)» e «se in questo turno hai giocato una carta creata»; filtri
  «con un effetto «appena pescata»» e «che non si chiama…»; rubare solo l'Influenza guadagnata, o darla ad altre carte; questa
  carta che torna nel mazzo; mettere in gioco la carta in cima al mazzo dell'avversario; una carta precisa in mano allo scarto.
- **EDITOR**: per ogni carta il tipo (personaggio o Evento), Costo, Influenza e fino a 6 effetti scelti da una lista di modelli con parametri;
  il testo della carta si scrive da solo e i valori fuori limite vengono rifiutati. Azioni, bersagli, condizioni e filtri
  sono divisi in gruppi con una ricerca; le opzioni rare stanno in «Altre opzioni»; «Salva» e l'anteprima restano sempre
  in vista. «Annulla» torna indietro un passo alla volta, «Duplica» copia un effetto, un avviso segnala le combinazioni
  che non possono mai fare niente (`src/engine/effects/idle.ts`). Le scelte che verrebbero rifiutate sono spente, con il
  motivo; «Copia da un'altra carta…» prende un effetto già fatto (con quelli legati a lui); la ricerca nell'elenco guarda
  anche il testo degli effetti. Le modifiche non salvate restano nel browser (`alea.drafts.v1`, le ultime dieci) e si
  possono riprendere se la pagina si chiude.
- **«A condizione» per quasi tutto**: valgono solo finché una condizione è vera anche l'effetto perso, un talento dato o
  tolto, «Spostabile», il Costo di una carta in mano, un rione chiuso, «Protegge una carta scelta» e molti «Sempre»
  (Intoccabile, resiste, raddoppia, i tetti al Costo). Gli sconti possono crescere «per ogni…», con un massimo.
- **Scelte con più passi, e dell'avversario**: «Oppure» sceglie fra due serie di effetti (`EffectSpec.lk` dice fin dove
  arriva); la scelta può farla l'avversario, che può scegliere anche la carta da colpire o da scartare.
- **Condizioni che contano le carte che vuoi**: tue, avversarie o di chiunque, in gioco, in mano o nel mazzo, con uno o due
  filtri, da confrontare con un numero o con un altro conteggio.
- **Reazioni precise**: di chi è la carta, dove succede, al massimo N volte per turno o per partita; anche per una carta
  qualsiasi eliminata e per gli obiettivi completati.
- **Condizioni rovesciate e confronti**: ogni condizione può valere quando «non è vera»; «dal turno N in poi»; un conteggio
  si confronta con un numero o con un altro conteggio, anche avversario («se la tua Influenza qui è maggiore di quella
  avversaria»).
- **Rioni come bersaglio**: gli effetti che agiscono «qui» possono agire nel rione centrale, in uno a tua scelta, in uno dove
  stai perdendo o vincendo, a sinistra, a destra, in quello della carta che ha fatto scattare la reazione. Vale anche
  per chiudere, distruggere, segnare un rione, fermarne il totale o cambiarne l'Imprevisto.
- **Reazioni a chi conduce**: «Quando passi in testa», «Quando perdi il comando» (in questo rione o in uno qualsiasi), «Quando
  questa carta elimina un'altra carta», «Quando il lato avversario di questo rione si riempie», «Quando l'avversario mette
  in gioco una carta creata».
- **Prova dall'EDITOR**: «Prova» apre una partita con la carta del modulo già in mano e i Dadi per giocarla (o con
  l'Imprevisto nel primo rione), anche se non è salvata. La partita in corso non si tocca, e al ritorno il modulo è com'era.
  Con ⚙ si prepara la situazione (`alea.scene.v1`): turno di partenza, Imprevisti, carte già in gioco e in mano.
- **Quanto è forte?**: dal modulo di una carta il bot gioca contro se stesso 200 partite a coppie, uguali in tutto tranne la
  carta (nell'altra c'è una carta qualsiasi dello stesso Costo), e l'EDITOR dice che differenza fa. È un'indicazione:
  conta l'Influenza a fine partita e le vittorie, e una differenza più piccola dell'errore non viene detta.
- **Ricerca delle azioni**: una sola, su tutti i momenti e con le parole di tutti i giorni («uccide», «cura»: `src/ui/synonyms.ts`).
- **Scudo, regole dei rioni, mani scambiate**: uno Scudo (⛨) assorbe la prossima perdita di Influenza; in un rione può
  vincere chi ha meno Influenza, o il rione può valere doppio (serve più della metà del valore di tutti i rioni); i giocatori possono
  scambiarsi le mani, tutte o in parte. Molte azioni scattano anche dalla mano, dal mazzo o allo scarto, e le reazioni
  possono avere due filtri insieme.
- **Carte create**: «+ Nuova carta» nell'EDITOR crea una carta da zero (nome, soprannome, banda, rarità, famiglia, talenti,
  storia, Costo, Influenza, tipo, effetti); «Copia come nuova» parte da una carta esistente. Hanno codici propri
  (X00–X99, poi Y00…, mai uguali a quelli del catalogo), si usano nei mazzi e in partita come le altre, anche dal bot,
  e gli effetti «una carta precisa» possono indicarle. Si salvano nel browser (`alea.custom.v1`), si esportano in JSON
  e viaggiano nei link: un mazzo porta con sé le carte create che contiene. Una carta può essere «speciale» (arriva solo con
  un effetto che la nomina) o «da finire» (non esce in partita; `CardDef.only`); una nuova esce solo dopo che è stata salvata.
- **Regole degli Imprevisti**: quasi ogni Imprevisto ha una regola per il suo rione, uguale per i due giocatori
  e attiva da quando si scopre (es. «Qui le carte con Costo 2 o meno hanno +1 Influenza», «Quando si scopre, ogni
  giocatore pesca una carta», «Le carte qui non possono essere spostate»). Nella scheda «Imprevisti» dell'EDITOR si
  cambiano i talenti richiesti (fino a 3) e le regole (fino a 3, dai modelli in `src/engine/effects/threats.ts`); le
  modifiche si salvano nel browser (`alea.threats.v1`), si esportano in JSON (`alea-imprevisti.json`) e viaggiano nei link.
  Due modelli usano le azioni delle carte, sulle carte del rione o sui giocatori, a inizio o a fine turno, quando si scopre
  o quando arriva una carta; si possono ripetere con scelte diverse. Quasi ogni regola può avere una condizione (turno,
  numero di carte, chi conduce) e gli stessi filtri delle carte: «Dal turno 4 in poi: a fine turno, elimina la carta più
  debole qui di ogni giocatore». Le condizioni possono essere due, anche contando le carte che vuoi; una regola può scattare
  quando una carta si sposta o viene eliminata qui, crescere «per ogni…» e far diventare l'Imprevisto un altro.
- **Imprevisti creati**: «+ Nuovo Imprevisto» ne fa uno con nome, luogo, talenti e regole. Esce a caso come gli altri,
  oppure solo con l'effetto «Cambia un Imprevisto» di una carta. Hanno codici propri (U00, U01…) e viaggiano nei link insieme
  alle carte che li usano; se ne elimini uno, le carte che lo portavano in gioco perdono quell'effetto.
- **Vedere prima e ultimo turno per giocare**: «Vedi la giocata avversaria prima della tua» (nel prossimo turno o in
  ogni turno successivo): le carte che l'avversario giocherà compaiono già sul tabellone, tratteggiate, e il bot che ha
  l'effetto sceglie sapendo la tua giocata; se ce l'hanno tutti e due si annulla. «Il prossimo turno è l'ultimo per
  giocare in un rione» (qui, nei rioni vicini o negli altri; per tutti o solo per l'avversario). Sotto il nome del rione
  compaiono «🔒 chiuso», «🔒 chiuso al prossimo turno» e «⏳ ultimo turno qui».
- **App installabile e gioco senza rete**: manifest, icone e un service worker generato dalla build; dopo la prima
  visita si gioca offline, e su telefono si installa come app («Installa l'app», o Condividi → Aggiungi alla schermata
  Home su iPhone). L'app installata si apre in verticale (su Android; nel browser e su iPhone si può girare).
- **Condividere mazzi e carte**: un link (`…#alea=codice`) o il solo codice, al posto del file JSON. Un mazzo da solo
  diventa un codice corto e leggibile; carte modificate e mazzi con modifiche allegate vanno compressi. Chi riceve vede
  cosa arriva e sceglie; le modifiche non valide vengono scartate.
- **Bot Difficile che guarda avanti**: confronta il piano goloso con altri trovati da una ricerca a fascio e li gioca fino
  alla fine della partita in più mondi possibili (mano avversaria immaginata, mazzi rimescolati), senza sbirciare.
- **Il bot pensa a parte**: sceglie le sue carte in un Web Worker, così lo schermo non si blocca nemmeno quando il
  Difficile ci mette qualche secondo su un telefono. Comincia mentre scegli tu (senza sapere che cosa scegli), così a
  «Fine turno» di solito ha già finito. Se il worker non parte, il bot pensa sulla pagina come prima.
- **Affinità in vista**: scelta una carta dalla mano si vedono i suoi talenti e, su ogni rione dove può andare, il +1 o +2
  che prenderebbe; in «Carte» e nei mazzi c'è un filtro per talento, e la ricerca trova anche i talenti.
- **Tasto Indietro**: chiude la finestra aperta o torna alla schermata prima invece di uscire dal gioco; se un mazzo, una
  carta o un Imprevisto ha modifiche non salvate, prima chiede.
- **Se qualcosa si rompe**: una partita salvata che non si apre mostra un messaggio con «Ricomincia» invece di una pagina
  vuota; mazzi e carte non si toccano.

## Comandi

```powershell
npm install
```

```powershell
npm run dev
```

```powershell
npm test
```

```powershell
npm run build
```

- `npm run dev`: avvia il gioco in locale (Vite).
- `npm test`: test del motore, di tutti i modelli d'effetto e del catalogo (Vitest).
- `npm run typecheck`: controllo dei tipi.
- `npm run build`: crea il sito statico in `dist/`.
- `npm run sim`: simulatore di bilanciamento (vedi sotto).
- `npm run icons`: ridisegna le icone dell'app in `public/` (dal dado di `favicon.svg`).

## Pubblicazione su GitHub Pages

Il workflow `.github/workflows/deploy.yml` a ogni push su `main` controlla i tipi, fa girare i test,
crea il sito e lo pubblica. Nel repository su GitHub va attivato una volta:
**Settings → Pages → Build and deployment → Source: GitHub Actions**.
Il sito usa percorsi relativi (`base: './'`), quindi funziona con qualunque nome di repository.
La build genera anche `sw.js` (plugin in `scripts/sw.ts`): salva tutti i file del sito per giocare senza rete e,
a ogni pubblicazione, cambia versione da sola. La pagina si chiede prima alla rete, così un aggiornamento arriva subito.
Nell'aggiornamento si scaricano solo i file cambiati: quelli con la stessa impronta del contenuto (SHA-256, scritta
in `sw.js`) si copiano dalla versione già salvata.

## Come sono fatte le cose

```
src/engine/   motore delle regole, puro e deterministico (nessun Date.now o Math.random)
  config.ts       numeri del gioco (turni, posti, mano, affinità…)
  theme.ts        nomi dell'ambientazione (Influenza, Dadi, rioni, Imprevisti…)
  core.ts         stato, calcolo del tabellone, eventi e azioni di base
  game.ts         creazione della partita, turno, svelamento, fine partita
  effects/        modelli d'effetto (templates.ts), condizioni e bersagli (helpers.ts), testo e controlli (compile.ts),
                  scelte con più passi (links.ts), regole degli Imprevisti (threats.ts, threatList.ts), avvisi dell'EDITOR (idle.ts)
  bot.ts          bot: goloso (prova le giocate su una copia), e il Difficile che gioca i piani fino in fondo
  botJob.ts       richieste e risposte del bot nel Web Worker (catalogo compilato lì, stato copiato dalla pagina)
  power.ts        «Quanto è forte?»: partite fra bot a coppie, con la carta e senza
  match.ts        registro della partita e "replay": la partita si ricostruisce da seme + scelte
  view.ts         ciò che un giocatore può vedere (carte coperte escluse)
src/data/     carte, Imprevisti, modifiche ufficiali (overrides.json), carte create (custom.ts),
              modifiche agli Imprevisti (threatMods.ts)
src/ui/       schermate React; l'EDITOR è in Editor.tsx, CardForm.tsx, EffectBox.tsx e ThreatEditor.tsx, con gruppi, ricerca
              e passaggi fra effetti in editorGroups.ts, editorParts.tsx ed editorSpecs.ts; share.ts (link di condivisione), pwa.ts (app installabile),
              botWorker.ts e botClient.ts (il bot nel Web Worker, con il ripiego sulla pagina),
              powerClient.ts e PowerDialog.tsx («Quanto è forte?», con worker suoi),
              back.ts (il tasto Indietro), Safe.tsx (il messaggio al posto di una schermata rotta),
              revealFx.ts (che cosa animare a ogni passo dello svelamento; le animazioni sono in styles.css),
              effects.tsx (le scintille fra le carte e la pioggia di Dadi della vittoria)
tests/        test (Vitest)
scripts/      simulatore, icone, service worker
```

La partita salvata è solo il seme casuale, i mazzi, una copia del catalogo e le scelte di ogni turno:
ricaricando la pagina il motore la ricostruisce identica. Una partita già cominciata non cambia se poi
si modifica una carta nell'EDITOR.

## EDITOR e modifiche ufficiali

Le modifiche dell'EDITOR valgono solo nel browser in cui sono fatte. Per renderle valide per tutti:

1. nell'EDITOR premi **Esporta JSON** (scarica `overrides.json`);
2. sostituisci `src/data/overrides.json` nel repository con quel file;
3. fai push: il sito si ripubblica con le carte nuove.

Per mandare le modifiche a un'altra persona basta «Condividi» (tutte le carte modificate o una sola): riceve un link.

Il motore ricontrolla sempre le modifiche: un valore fuori limite viene scartato e la carta tiene il suo effetto.

Le carte create restano del browser che le ha create (o di chi le riceve con un link): non stanno in
`overrides.json`. Si ricontrollano a ogni caricamento con le stesse regole delle carte del catalogo; ricevute,
non sostituiscono mai le tue: se il codice è occupato ne prendono uno libero (i mazzi e gli effetti che le
indicano seguono il codice nuovo), se il nome è già usato prendono un numero. «Esporta le mie carte» ne salva
una copia (`alea-carte-create.json`) che «Importa JSON» rilegge.

Prima le carte avevano 12 abilità da 1 a 10, ma contavano solo quelle da 8 in su: oggi sono i talenti. Carte create, link,
file e partite in corso di allora si convertono da soli quando si leggono (`src/data/legacy.ts`).

Anche le modifiche agli Imprevisti restano nel browser. Per renderle ufficiali si cambiano direttamente in
`src/data/threats.ts` (campo `effects`, con gli stessi modelli e parametri dell'EDITOR); il motore le ricontrolla
e ignora quelle non valide.

## Simulatore di bilanciamento

```powershell
npm run sim -- --report all --matches 400 --seed 1
```

Rapporti: `rarity` (scala delle rarità), `mixed` (vittorie per rarità in mazzi misti), `cards` (vittorie per carta,
segnala con ⚠ quelle fuori dal 40–60%), `repeat` (stessa partita, stesso risultato), `all`.
Opzioni: `--level easy|normal|hard`, `--bonus legno=1,rame=1` (Influenza in più per rarità), `--cost …`,
`--imprevisti off` (Imprevisti senza le loro regole, per confrontare).

`--report duel --level hard --vs normal` mette due livelli di bot uno contro l'altro (ogni coppia di mazzi due volte,
scambiando i lati) e misura anche quanto pensa ciascuno; `--hard worlds=6,cands=6,beam=3` prova altre impostazioni del Difficile.

## Limiti noti

- Nessun gioco in rete: si gioca solo contro il computer.
- Il timer del turno non si applica contro il bot (si gioca con calma).
- Nuovi effetti si aggiungono come modelli in `src/engine/effects/templates.ts` (per le carte) o in
  `src/engine/effects/threats.ts` (per gli Imprevisti): compaiono da soli nell'EDITOR.

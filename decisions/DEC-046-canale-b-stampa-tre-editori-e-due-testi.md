# DEC-046 — Canale B: la stampa in cronaca, tre editori e due testi (scelte del 22 e 23 novembre)

Status: DECIDED (22 novembre 2026, owner nella sessione del builder di quel giorno,
`PASSAGGIO_2026-11-22_P05-tavily.md`, punti 1 e 2; 23 novembre 2026, owner nella sessione del
builder che ha messo insieme le chat «05b», «06» e «7», punti 3, 4 e 5, e, nella stessa sessione,
le tre risposte alle domande rimaste aperte: chiudono i punti 1 e 2; al punto 5 resta da scegliere
lo strumento e se pagare (vedi «Blocks»); registrata dal builder il 23 novembre 2026)
Supersedes in part:
- DEC-108, Decision 1, solo nella soglia: «when a second outlet reports it» diventa la soglia del
  punto 1 qui sotto. Nel primo dei due limiti, le testate chiuse non «count as the second outlet»:
  contano fra gli editori del punto 1. Il resto di DEC-108 resta valido: la stampa come fonte
  attribuita, scritta con parole proprie, con le testate nominate e linkate; i nomi (Decision 2,
  due editori diversi); i due limiti, salvo le parole «count as the second outlet» del primo.
- DEC-034, punto 1, solo nella parte (b) di R-C02 («almeno due testate indipendenti»), che diventa la
  soglia del punto 1. Il resto di R-C02 e di DEC-034 resta valido.
- DEC-039, punto 4, solo in questo: la misura del servizio a pagamento in prova gratuita (Tavily)
  sono due analisi di una settimana, fatte dalla sandbox di una sessione del builder e non da una PR
  di B. La prima, 15–21 novembre, è del 22 novembre, dopo le parole dell'owner «forse qui è il caso
  di fare un'analisi» (lettura del builder); la seconda è il punto 5. Il resto del punto 4 resta
  valido: la prova gratuita, i numeri che il coordinatore porta all'owner, la scelta dell'owner se
  pagare.
Il punto 2 non supera DEC-039, punto 1, che resta com'è per le tre fonti dell'elenco: per le testate
trovate per un singolo fatto la lettura della pagina è una lettura del builder (punto 2). Il punto 2
è invece un'eccezione, per quelle testate soltanto, alla regola dei siti di
`docs/pilota/CONTRATTI.md`, sezione 6 (le condizioni d'uso lette prima di leggere una fonte): è un
contratto, non una entry, e si aggiorna con la PR del coordinatore detta in «Impact».
Nessuna delle tre decisioni (DEC-108, DEC-034, DEC-039) si riapre; ciascuna riceve un rimando sotto la riga `Status:`
(`decisions/README.md`, regola 2).
Blocks:
- la pubblicazione di ogni fatto di cronaca letto sulla stampa, finché niente conta gli editori
  (punto 3);
- l'uso di `pubblicabile` di `code-nodes/news-fact.js` in un flusso, finché la PR di B della soglia
  non è unita;
- la lettura delle testate aperte trovate per fatto (punto 2), finché la sezione 6 e le righe
  «Fonti» e «Raccolta» di `docs/pilota/CONTRATTI.md` e una PR di B non la portano;
- la prova di un secondo strumento di ricerca (punto 5): quale strumento non è scelto, e pagare
  non è deciso (DEC-039, punto 4: «Spesa zero finché non decidi»; DEC-031, punto 6; la quota di B,
  `docs/pilota/CONTRATTI.md`, sezione 5). Nessuna ricerca, nessun account e nessuna chiave di un
  servizio nuovo finché l'owner non sceglie fra i candidati;
- la ricerca del comunicato alla fonte (punto 4), finché una riga di `docs/pilota/CONTRATTI.md` e
  una PR di B non dicono dove e come si cerca.

Question: quanti editori servono per pubblicare un fatto di cronaca letto sulla stampa, da quali
testate si scrive, che cosa vale finché niente conta gli editori, come si conta un comunicato
ripreso da più testate, e con quali numeri si arriva al 4 dicembre?

Contesto:
- DEC-108, Decision 1, pubblica un fatto della stampa quando lo riporta una seconda testata; R-C02,
  che DEC-034 fa valere nel pilota privato, dice «almeno due testate indipendenti».
  `code-nodes/news-fact.js` applica due editori diversi. Il nodo non è ancora in nessun flusso: oggi
  il canale B non pubblica niente.
- Il 20 novembre, rispondendo sulle fonti delle notizie che non sono cronaca (la loro regola è
  un'altra entry), l'owner ha detto: «ne servono due, ma oggi le testate aperte sono solo quattro.
  La regola avrà senso quando avremo più testate: vanno aggiunte le testate locali e cercati modi
  nuovi di leggere i giornali chiusi» (`PASSAGGIO_2026-11-20_mattina.md` su Drive, nella cartella di
  passaggio, punto 10, con parole del coordinatore).
- Il 22 novembre l'owner ha proposto una «terza via», con parole del builder nel passaggio: se una
  notizia è ripresa da molte fonti è di dominio pubblico; si usa Tavily per contare le fonti e, se è
  molto diffusa, la si pubblica riscrivendo con parole proprie le informazioni di una fonte aperta.
  Lettura del builder accettata nel dialogo: dalle chiuse solo il conteggio e il link, il testo solo
  da fonti aperte.
- Lo stesso giorno il builder ha misurato la settimana 15–21 novembre con Tavily, un servizio di
  ricerca a pagamento nel suo piano gratuito (DEC-039, punto 4): 56 fatti di cronaca nel Comune di
  Roma, due ricerche per fatto, 112 crediti gratuiti (122 con le 10 ricerche di prova), spesa zero.
  Con le fonti del canale: 44 fatti con un editore, 8 con due, 4 solo ufficiali; pubblicabili con la
  regola di allora 21, di cui 14 ufficiali. Contando gli editori trovati da Tavily: pubblicabili 41
  con due editori, 32 con tre; dei 26 fatti con tre o più editori riconoscibili, 24 hanno almeno due
  testi leggibili. Metodo, limiti e numeri: `PASSAGGIO_2026-11-22_P05-tavily.md` e
  `ANALISI_tavily_settimana_2026-11-15_21.json`, nella cartella di passaggio.
- Il 23 novembre la chat «7» ha visto sul codice che due testate aperte di editori diversi, senza
  segno d'agenzia, danno un fatto pubblicabile anche quando riprendono lo stesso comunicato. Il
  problema è già scritto in `docs/sources/CRONACA_PROCESSO_2026-10.md`, sezione 6, P-08; R-C02 copre
  solo le riprese d'agenzia.
- La misura di due settimane di DEC-039, punto 4, finisce il 4 dicembre senza righe di GDELT (fermo
  dal 20 novembre, DEC-045) e con una sola settimana di Tavily. Una misura di Tavily in staging ha
  bisogno dei fatti del raggruppamento, che in staging non c'è ancora.

Options:
1. 22 novembre, sulla soglia, come le registra il passaggio del builder: «3 editori + 2 testi»
   (consigliata), «2 editori», «3 editori, senza vincolo».
2. 22 novembre, sulle testate aperte trovate per un singolo fatto, fuori dall'elenco delle fonti. Il
   passaggio registra solo la risposta, «Sì alle testate aperte», non le opzioni: la domanda era se
   ammetterle con il controllo automatico delle loro regole.
3. 23 novembre, che cosa vale finché niente conta gli editori: (a) la soglia vale subito, e finché
   niente conta gli editori escono solo i fatti ufficiali (14 su 21 nella settimana misurata); (b)
   nel frattempo restano i due editori (escono anche gli altri 7, tutti coppie Abitare a Roma e Il
   Faro Online).
4. 23 novembre, lo stesso comunicato ripreso da più testate: (A) si contano gli editori, come oggi;
   (B) si contano le origini, e un comunicato ripreso vale una fonte sola; (C) si cerca il comunicato
   alla fonte: se si legge, il fatto è ufficiale con le regole di oggi; se no, resta un fatto di
   stampa attribuito alle testate e segue la soglia.
5. 23 novembre, la misura: (a) una seconda settimana di Tavily dalla sandbox, circa 112 crediti del
   piano gratuito, per avere due settimane entro il 4 dicembre; (b) spostare la data della scelta a
   dopo la misura in staging.
6. 23 novembre, le tre domande che la prima stesura di questa entry lasciava aperte, come il builder
   le ha poste:
   - ««Un test con un secondo tu»: che cosa intendi? Se è un secondo servizio di ricerca, quale, e
     si paga subito o dopo i numeri della prova gratuita? Finché non lo dici non parte nessuna
     richiesta.»
   - «Testate aperte trovate per un singolo fatto: il controllo automatico (robots.txt e riserva sul
     text and data mining) basta, o le condizioni d'uso della testata si leggono comunque una volta?
     Finché non lo dici resta la regola di oggi: si leggono.»
   - «Le due testate aperte da cui scrivere devono essere di due editori diversi?»

Claude recommendation: «3 editori + 2 testi» era l'opzione consigliata dal builder il 22 novembre.
Il 23 novembre il builder ha consigliato (a) al punto 3, (C) al punto 4 e (a) al punto 5. La (C) è
un'opzione aggiunta dal builder: la chat «7» chiedeva solo fra (A) e (B) e non consigliava. Sulle
tre domande del punto 6 il builder non ha consigliato.

Owner's words:
- 22 novembre 2026, come le registra `PASSAGGIO_2026-11-22_P05-tavily.md`, sezione 2: sulla soglia,
  prima «3 editori mi sembra verosimile ma forse qui è il caso di fare un'analisi»; poi, letti i
  numeri, l'owner ha scelto l'opzione «3 editori + 2 testi»; sulle testate trovate per fatto, «Sì
  alle testate aperte».
- 23 novembre 2026, nel messaggio con cui l'owner ha aperto la chat «05b»: «la decisione con le mie
  scelte del 22 novembre (fonti aperte trovate per fatto, con il controllo automatico; soglia di 3
  editori di gruppi diversi e 2 testate aperte da cui scrivere)».
- 23 novembre 2026, in risposta alle domande 1, 2 e 3 dell'analisi
  (`PASSAGGIO_2026-11-23_analisi-chat-05b-06-7.md`, sezione 4): «1. Soglia «3 editori + 2 testi»,
  nel frattempo: finché niente conta gli editori vale subito 2. si cerca il comunicato alla fonte
  3. una seconda settimana di Tavily dalla sandbox (circa 112 crediti gratuiti) per avere due
  settimane entro il 4 dicembre ... farei anche un test con un secondo tu, magari paghiamo 5 euro al
  mese e abbiamo decide di notizie in piu. […]» (il taglio è del builder: il resto del messaggio
  parla dei lavori che seguono).
- 23 novembre 2026, più tardi nella stessa sessione, in risposta alle tre domande del punto 6 delle
  «Options»: «1. il tool scelto Tavily per trovare articoli aveva bisogno di una ricerca per parole
  e quindi non proprio comodissima. Magari c'è un tool migliore, ho visto nominare Brave, lo stesso
  GDELT... o un altro non ancora identificato per avere una ricerca migliore ed evitare di perderci
  qualcosa perchè la ricerca du Tavily non trova i risultati.   2. controllo automativo 3. si di due
  editori diversi».

## Regola

Dove un punto va oltre le parole dell'owner o l'opzione scelta lo dice: è una lettura del builder,
che l'owner conferma con il merge.

1. **Tre editori e due testi.** Un fatto di cronaca letto sulla stampa si pubblica quando lo
   riportano almeno tre editori di gruppi diversi e ci sono almeno due testate aperte da cui
   scrivere. Un fatto con una fonte ufficiale si pubblica comunque, come prima. Per i nomi presi
   dalla stampa non cambia niente: DEC-108, Decision 2, e DEC-034.
   - Gli editori si contano come prima: le testate di uno stesso gruppo contano una volta, una
     ripresa d'agenzia conta come la sua agenzia, le fonti ufficiali non sono editori
     (`docs/sources/CRONACA_PROCESSO_2026-10.md`, sezione 4.6; l'elenco dei gruppi sta in
     `code-nodes/news-fact.js`). Le testate chiuse contano fra gli editori e si linkano, con solo
     titolo, link e ora (DEC-108).
   - Le due testate aperte da cui scrivere sono di due editori diversi (risposta dell'owner del 23
     novembre).
   - Lettura del builder: le due testate aperte contano fra i tre editori. Servono quindi almeno tre
     editori di gruppi diversi in tutto, e almeno due di loro con una testata aperta da cui
     scrivere.
2. **Le testate aperte trovate per un singolo fatto.** Una testata aperta trovata cercando un fatto,
   fuori dall'elenco delle fonti, si ammette con il controllo automatico delle sue regole: il
   `robots.txt` per gli agenti AI e la riserva sul text and data mining. Sono esclusi gli
   aggregatori e i link da cui la testata non si vede.
   - Lettura del builder: sono esclusi anche i siti copia, come il builder ha risposto all'owner il
     22 novembre.
   - Per queste testate basta il controllo automatico: le condizioni d'uso che
     `docs/pilota/CONTRATTI.md`, sezione 6, chiede di controllare prima di leggere una fonte non si
     leggono (risposta dell'owner del 23 novembre alla seconda domanda del punto 6 delle
     «Options»). Per le fonti dell'elenco la sezione 6 resta com'è.
   - Lettura del builder: le testate che DEC-108 nomina nel primo limite restano chiuse qualunque
     cosa dica il controllo; e una testata di cui una riserva scritta nelle condizioni d'uso è nota
     al builder o al coordinatore è chiusa da quel momento, e si avvisa l'owner.
   - Lettura del builder: dove il controllo legge la riserva sul text and data mining lo fissa la PR
     di B; oggi `code-nodes/news-collect.js` legge solo `robots.txt`. Il controllo vede solo quello
     che una testata dichiara in una forma che una macchina legge: una riserva scritta soltanto nelle
     note legali non la vede (vedi i limiti in «Impact»).
   - Lettura del builder: se il `robots.txt`, o il punto in cui il controllo legge la riserva, non
     si sono potuti leggere (errore, blocco, nessuna risposta), la testata non è aperta per quel
     fatto (DEC-108, primo limite); conta fra gli editori, con solo titolo, link e ora.
   - Lettura del builder: da una testata così si scrive solo se la pagina dell'articolo si legge,
     con le regole della riga «Raccolta»; le richieste in più le dichiara la PR di B. La testata è
     ammessa per quel fatto: non diventa una fonte fissa dell'elenco, che resta una scelta
     dell'owner.
3. **Nel frattempo.** La soglia del punto 1 vale da subito. Finché niente conta gli editori di un
   fatto, della stampa non esce nessun fatto di cronaca e si pubblicano solo i fatti ufficiali.
   - Lettura del builder: «conta gli editori» una fonte `news_index` che l'owner sceglie sui numeri
     della misura (DEC-039, punto 4; `docs/pilota/CONTRATTI.md`, sezione 7 B, «Misura GDELT»), o le
     testate aperte in più, quando bastano da sole a fare tre editori.
4. **Il comunicato alla fonte.** Quando più testate riprendono lo stesso comunicato, si cerca il
   comunicato alla fonte. Se si legge, il fatto ha una fonte ufficiale e si pubblica con le regole di
   oggi. Se non si legge, resta un fatto di stampa, attribuito alle testate che lo riportano, e segue
   la soglia del punto 1. Non si contano le origini al posto degli editori.
   - Lettura del builder: «ufficiale con le regole di oggi» vuol dire che il comunicato è di un ente
     ufficiale (R-C02). Il comunicato di un altro soggetto, anche letto alla fonte, non rende
     ufficiale il fatto, che resta di stampa.
   - Lettura del builder: finché una riga di `docs/pilota/CONTRATTI.md` e una PR di B non dicono
     dove e come si cerca, un comunicato vale solo se arriva da una fonte della riga «Fonti». La
     ricerca segue la sezione 6 (`robots.txt`, le condizioni d'uso) e la riga «Raccolta» (un blocco
     non si aggira). Che più testate riprendano lo stesso comunicato si vede solo nei testi delle
     testate aperte: di quelle chiuse si leggono titolo, link e ora.
   - Oggi niente lo applica: nessun passo riconosce che più testate riprendono lo stesso comunicato,
     e fuori dalla riga «Fonti» non si cerca.
5. **La seconda settimana di Tavily.** Il builder rifà dalla sandbox l'analisi fatta sulla settimana
   15–21 novembre, per dare al coordinatore due settimane di numeri entro il 4 dicembre: circa 112
   crediti del piano gratuito, spesa zero; se ne servono di più il builder si ferma e lo dice.
   Valgono le regole della prima: dei risultati si tengono solo titolo, link, ora e sito, e
   l'estratto che il servizio restituisce si scarta (DEC-108; DEC-034, punto 3).
   - Lettura del builder: la settimana è quella dal 22 al 28 novembre 2026, proposta nell'analisi
     del 23 novembre.
   - **Un secondo strumento.** L'owner dice che Tavily «aveva bisogno di una ricerca per parole»,
     «non proprio comodissima», e che può perdere risultati; «magari c'è un tool migliore»: ha visto
     nominare Brave, «lo stesso GDELT», «o un altro non ancora identificato». Lettura del builder:
     «un secondo tu» è un secondo tool. Quale strumento non è scelto.
   - Proposta del builder, che l'owner conferma con il merge: il builder porta all'owner un
     confronto dei candidati fatto solo sulle loro pagine pubbliche di prezzi e condizioni, senza
     account, senza chiave, senza ricerche e senza spesa. Nessuna prova parte prima che l'owner
     scelga (vedi «Blocks»); la prova di quello scelto, nel suo piano gratuito, segue DEC-039, punto
     4, con una PR di B che dichiara prima le richieste e la spesa. Pagare («magari paghiamo 5 euro
     al mese») non è deciso: vedi «Blocks».
   - Da ricordare nel confronto, perché è già scritto: Brave vieta di conservare i risultati
     (`PASSAGGIO_2026-11-22_P05-tavily.md`, sezione 1, punto 4), che il canale salva negli originali;
     il servizio di ricerca di GDELT è fermo dal 20 novembre, dopo sei corse di fila con un 429
     (`PASSAGGIO_2026-11-22_P05-tavily.md`, sezione 1, punto 2), e resta fermo finché l'owner non
     dice di riaccenderlo (DEC-045, punto 2): averlo nominato fra i candidati non è quell'ordine
     (lettura del builder); GNews è stato provato il 18 novembre e non entra nella misura (DEC-039,
     punto 4, lettura del coordinatore).

Impact:
- DEC-108, DEC-034 e DEC-039: il rimando sotto la riga `Status:` (`decisions/README.md`, regola 2).
- Con questa PR non cambia nessun codice e nessun contratto. Nell'intervallo vale questa entry, non
  la riga «Pubblicabile» né il nodo: finché non arriva la PR di B della soglia,
  `code-nodes/news-fact.js` e `tests/test_news_fact.js` applicano ancora i due editori, e il nodo
  non entra in nessun flusso prima di quella PR.
- DEC-043 e DEC-039, punto 2, restano come sono. Con le fonti di oggi però nessun fatto di stampa è
  pubblicabile, e nella prova del raggruppamento il conto dei fatti che diventano pubblicabili con
  una sola delle due regole resta vuoto per la stampa. Come la prova conta gli editori lo propone la
  PR di B-R2. `docs/pilota/B_RAGGRUPPAMENTO.md` dice ancora due editori: il rimando arriva con la PR
  del coordinatore.
- Le notizie che non sono cronaca (DEC-039, punto 5) non sono toccate.
- Con una PR del coordinatore: `docs/pilota/CONTRATTI.md`, sezione 6 («Siti») e sezione 7 B, righe
  «Fonti», «Raccolta» e «Pubblicabile»; un rimando in `docs/sources/CRONACA_PROCESSO_2026-10.md`,
  sezione 4.6 e R-C02, e in `docs/pilota/B_RAGGRUPPAMENTO.md`.
- Con le PR di B, una modifica per PR: la soglia in `code-nodes/news-fact.js`, con i test, e che
  cosa diventano i nomi delle categorie; la lettura delle testate aperte trovate per fatto in
  `code-nodes/news-collect.js`; la ricerca del comunicato alla fonte.
- Che cosa costa: nella settimana 15–21 novembre, con le sole fonti del canale, i fatti pubblicabili
  scendono da 21 a 14, finché niente conta gli editori.
- Spesa: zero. La seconda settimana di Tavily sta nei crediti gratuiti del mese (circa 878 rimasti al
  22 novembre, secondo il passaggio).
- Limiti dichiarati:
  - un lancio d'agenzia ripreso da più siti si riconosce solo se il feed lo segna con una categoria
    (`code-nodes/news-parse.js`); mai nei risultati di un indice, e mai per una testata letta dalla
    pagina senza feed: il conto degli editori può gonfiarsi;
  - un sito fuori dall'elenco dei gruppi conta come editore a sé (`code-nodes/news-fact.js`): per le
    testate trovate per fatto «di gruppi diversi», e «di due editori diversi» per le due aperte, non
    è garantito;
  - il controllo automatico delle testate trovate per fatto non legge le condizioni d'uso in prosa:
    di una testata che riserva il text and data mining solo lì, e che nessuno ha ancora segnalato,
    si leggerebbe la pagina e si scriverebbe dal suo testo, contro il primo limite di DEC-108, che
    resta. È una domanda in più per il legale;
  - i termini d'uso di Tavily («uso interno» nei termini generali, «potete pubblicare» nelle pagine
    di aiuto) e le due domande del 22 novembre sulla fonte aperta che ha scritto una cosa scorretta
    sono per il legale.
- Niente in produzione; gazetteer, prompt, registro dei venue, lane gate e CI invariati.

Nota del coordinatore, 24 dicembre 2026: questa entry era pronta il 23 novembre e arriva su `main` un
mese dopo.
- Le date del punto 5 sono passate. La misura di GDELT è finita il 3 dicembre senza una riga letta, e
  nella cartella dei passaggi non c'è una seconda settimana di Tavily: non si fa finché l'owner non dà
  una data nuova. La scelta sull'indice delle testate chiuse (DEC-039, punto 4) resta aperta.
- Se la PR che porta questa entry la unisce il coordinatore (DEC-049, punto 2), le letture e la proposta
  del builder qui sopra non sono ancora confermate: restano provvisorie finché l'owner non le conferma
  con parole sue. Le scelte dell'owner valgono.

Decided by: owner · Date: 22 e 23 novembre 2026 · Affected components: canale B del pilota (la
regola di pubblicazione della stampa, le fonti, la misura dell'indice delle testate chiuse),
`docs/pilota/CONTRATTI.md` (sezioni 6 e 7 B), `docs/pilota/B_RAGGRUPPAMENTO.md`,
`code-nodes/news-fact.js`, `code-nodes/news-collect.js`, DEC-108, DEC-034 e DEC-039 (i rimandi).

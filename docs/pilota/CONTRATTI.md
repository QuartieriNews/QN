# Pilota: i contratti comuni dei workstream

Status: in vigore per DEC-031 (9 novembre 2026). Li fissa il coordinatore; un cambiamento
passa da una PR del coordinatore. Valgono per i quattro workstream: A Amministrazione,
B Notizie, C Eventi e D Storico.

## 1. Le pagine pilota

Sono quelle di DEC-048, le stesse delle pagine social.

| Pagina | `publication_zone_id` | Municipio |
|---|---|---|
| Prati | `prati` | I |
| Centocelle | `centocelle` | V |
| Ostia | `ostia` | X |
| Garbatella | `garbatella` | VIII |
| Monteverde | `monteverde` | XII |
| Montesacro | `montesacro` | III |

Gli id sono quelli di `gazetteer/gazetteer.json`, che vince su tutto. Un elemento che
riguarda un'altra zona si registra con la sua zona vera, perché il sito può mostrarlo come
quartiere vicino (DEC-023, regola 4). Non si forza mai su una pagina pilota.

## 2. La forma di un elemento

**Si usa il contratto canonico del progetto, senza ridefinirlo.** I documenti elencati qui
vincono su questa pagina, che contiene solo i rimandi e le poche aggiunte del pilota.

| Che cosa | Dove è definito | Campi |
|---|---|---|
| Forma comune ai quattro blocchi | `gazetteer/gazetteer.json` → `editorial.cross_block_contract`; `docs/PROJECT_VISION.md` | un livello geografico, un campo di freschezza, una classificazione editoriale con valori propri del blocco |
| Geografia | `gazetteer/gazetteer.json` → `resolution.store`, `geo_basis_values`, `verification_status_values`; `prompts/PROMPT_GEO_BLOCK.md` | `publication_zone_id`; `neighbourhood_id` quando è noto in modo deterministico; `geo_level`; `municipality_code` (sempre, quando noto: è l'unica chiave a livello di municipio; vuoto, con l'avviso `municipality_undetermined` e i Municipi possibili in `municipality_candidates`, se la zona è a cavallo e niente dice quale); `geo_basis`; `geo_verification_status`, dove `human_verified` ferma ogni ricalcolo |
| Risoluzione geografica | `code-nodes/geo-resolve.js`; `prompts/PROMPT_GEO_BLOCK.md` | un solo nodo per A, B e C: scrive `geography` e `geo`. Finché `geo.needs_model` è `true`, `geography` è `null`: l'elemento non è deciso e non si scrive nel file canonico. `geo.reject_reason` va in `quality.reject_reason`; `geo.clue` è un indizio per chi rivede, mai una zona da scrivere. Una zona che contraddice il Municipio dato dalla fonte, o scritto nei suoi luoghi, esce con `zone_unknown` e l'avviso `municipality_mismatch`: non si pubblica e va in revisione, salvo quando la zona viene da una persona o dal registro dei luoghi (lettura provvisoria del coordinatore, che l'owner deve confermare). Chi prepara l'ingresso non ci mette la sede di una seduta, che non è un luogo del fatto (DEC-106): il nodo non può accorgersene |
| Classificazione editoriale | `gazetteer/gazetteer.json` → `editorial`; `prompts/EDITORIAL_FILTER.md` | `editorial_class` per ogni blocco delle pagine; per gli eventi anche `editorial_basis` e `content_type`. I valori per `institutional`, `news` e `conversation` sono un'estensione per blocco: si aggiungono con una PR del coordinatore prima che quel blocco abbia elementi. I record dello storico non hanno classificazione editoriale (qui sotto, «Lo storico») |
| Scarti e coda di revisione | `gazetteer/gazetteer.json` → `reject_reasons`, `review`; `docs/REVIEW_QUEUE.md` | `reject_reason` con i codici canonici e la loro regola `blocks_publication`. Quali elementi entrano nella coda di lavoro e quali vanno direttamente nell'archivio con `decision = auto_excluded` lo stabilisce `docs/REVIEW_QUEUE.md`; il pilota non lo ridefinisce |
| Eventi | specifica v2.5, fasi 1–2 (Drive, `QN Hub / 10 Specifications`); `code-nodes/` | `source_event_id` valido per DEC-027; `start_at_utc`, `end_at_utc`, `date_precision`; `source_hash` (`code-nodes/compute-source-hash.js`) |
| Freschezza | specifica v2.5, parte III | il campo con il nome della specifica; il pilota non ne inventa uno |

Il prototipo del sito (`tools/site/`) legge una proiezione più semplice (`start`, `end`,
`title`…). La ricava il codice che costruisce le pagine, e non si salva al posto dei campi
canonici. Le sue date sono date di Roma: ogni istante UTC si converte in `Europe/Rome` prima
di prenderne il giorno (la specifica ha già `timezone` e `local_date`), e il codice che lo fa
ha un test a cavallo del cambio dell'ora.

**L'identità di un elemento** è il `content_id` della specifica v2.5 (fase 2.1), lo stesso
che la coda di revisione usa come chiave. Per gli eventi da Facebook la sua forma è quella
della specifica, serie comprese. Per gli altri canali la forma del `content_id` e la
procedura di `source_hash` le fissa la PR del coordinatore che apre il canale, con i test di
idempotenza. Tre regole valgono da subito:
- la geografia e `registro_id` non entrano nel `content_id` (specifica, fase 2.1);
- il `content_id` identifica l'elemento pubblicato, non il record della fonte. Una
  registrazione può dare più notizie (`tools/sources-study/report2/SPECIFICA_VIDEO.md`,
  `notizie_candidate`), e lo stesso fatto raccontato da più testate resta un fatto solo
  (`docs/sources/CRONACA_PROCESSO_2026-10.md`, R-C01 e la fase di fusione con `fatto_id`).
  Gli id delle registrazioni e gli URL dei pezzi restano provenienza;
- quando il contenuto della fonte cambia, cambia `source_hash`, non il `content_id`.

**Le aggiunte e le convenzioni del pilota.** `block` e le colonne `source_*` sono colonne
canoniche della coda: qui si fissa solo come il pilota le riempie. Gli altri campi il
contratto canonico non li ha.

| Campo | Contenuto |
|---|---|
| `workstream` | `A`, `B`, `C` o `D` |
| `block` | la colonna canonica della coda (nel file canonico lo stesso valore sta in `stream`); il pilota usa `events`, `institutional`, `news` e `conversation`, i quattro blocchi di `docs/PROJECT_VISION.md`. Un record dello storico non ha `block` (qui sotto, «Lo storico») |
| `source_channel`, `source_id`, `source_url` | le colonne canoniche della coda, con il significato di `docs/REVIEW_QUEUE.md`: `source_id` è l'id che la piattaforma dà a chi pubblica (la pagina o il gruppo Facebook, il canale YouTube); per un sito, il suo host in minuscolo senza `www.`. I valori nuovi di `source_channel` arrivano con la PR del coordinatore che apre il canale |
| `registro_id` | l'id della fonte nel registro (`S-…`), quando c'è. Non sostituisce `source_id` e non entra in nessuna chiave |
| `archive_id` | quando l'elemento nasce da un record dello storico |
| `attribuzioni` | le testate e le fonti citate, ciascuna con un link (DEC-108) |
| `nomi` | le persone nominate, ognuna con la decisione che lo consente: DEC-105 per le fonti amministrative ufficiali, DEC-108 per la stampa (sezione 6) |
| `costo` | servizio, unità (minuti, eventi, token) ed euro, quando c'è una spesa |
| `verifica` | in `pilot`, in ogni canale: l'esito della seconda verifica di DEC-042, scritto dal passo che la fa. `stato` è `verificato` o `bozza non verificata`; negli eventi conta anche i codici che bloccano (sezione 7 C). Le altre chiavi le fissa la PR che porta la verifica di ogni canale. Se manca, l'elemento è una bozza |
| `pubblicazione` | in `pilot`: se le regole del canale lasciano uscire l'elemento, `pubblicabile` `true` o `false`. È un dato diverso dalla verifica: su una pagina va solo un elemento verificato **e** pubblicabile. Nelle notizie dice solo che cosa permettono le fonti, e l'elemento esce se lo permette anche il raggruppamento (`groupingAllows`, sezione 7 B): dove si scrive quell'esito lo fissa la PR B-R2, e finché non c'è, nessuna notizia esce. Per le sedute vale DEC-052: finché il canale non sa segnare che una persona ha ascoltato i minuti dubbi, nessun fatto esce. Per gli atti la regola la porta la PR del canale. Finché il campo manca, l'elemento non esce. Gli eventi non hanno il campo: lo ricava la proiezione (sezione 7 C, «Che cosa esce») |

`title` e il testo pubblicabile sono sempre scritti da noi. L'`excerpt` della fonte e gli
originali restano nello staging su Drive (sezione 3).

### Lo storico (workstream D)

Il workstream D non produce elementi delle pagine: produce i record dello storico,
l'archivio privato e in sola aggiunta di DEC-023 (regola 2). Un record non ha `block`, non
ha `content_id` e non entra nella coda di revisione. Quando un record serve a un elemento
pubblicabile, l'elemento nasce a parte, con il suo blocco e il suo `content_id`, e porta
l'`archive_id` del record.

| Campo | Contenuto |
|---|---|
| `archive_id` | stabile: `qn:roma:arc:<source_id>:<chiave>`, con il prefisso costante. Si costruisce da `source_id` e dalla chiave che la fonte dà al documento, normalizzati (Unicode NFC, spazi tolti ai bordi e ridotti a uno all'interno); mai dalla geografia né da `registro_id`. Per Atti Web la chiave è `<tipologia>:<idDoc>`, la coppia con cui il portale indirizza il PDF; una chiave di forma diversa ferma la lettura invece di diventare un id (`code-nodes/archive-record.js`, test di idempotenza e di normalizzazione in `tests/test_archive_record.js`) |
| `versione` | 1 alla prima scrittura (vedi la correzione, qui sotto) |
| `source_id`, `registro_id`, `source_url` | come per gli elementi |
| `data_documento` | la data dell'atto o della seduta, `YYYY-MM-DD` |
| `date_seduta` | per le convocazioni, il giorno di ogni seduta convocata, `YYYY-MM-DD`, nell'ordine dato dalla fonte; `[]` per gli altri atti |
| `municipality_code` | il campo canonico della geografia, quando è noto |
| `tipo` | il tipo di documento. Per Atti Web è il codice della tipologia del portale, fra le 48 del menu al 15 settembre 2026, tutte lette per DEC-033 (`docs/sources/A2_ATTIWEB_TIPOLOGIE.md`, sezione 3, con le denominazioni): l'elenco sta in `code-nodes/archive-record.js`, e un codice fuori elenco ferma la lettura |
| `provenienza` | come il record è stato ottenuto: l'URL letto, l'ora della lettura (`retrieved_at`, UTC), il workflow `staging_` e la sua versione, la pagina dell'elenco salvata in `originali/` da cui viene la riga (`elenco`), e il campo della fonte da cui viene `data_documento` (`data_documento_da`) |
| `originale` | il percorso del file in `originali/`, che non si modifica mai: `originali/<radice>__<primi 16 caratteri dello SHA-256>.pdf`, dove la radice è l'`archive_id` senza `qn:` e con `__` al posto dei due punti |
| `originale_sha256` | lo SHA-256 dell'originale, che decide se una nuova lettura aggiunge una versione |
| `derivato` | il testo estratto o la trascrizione, con lo strumento e la versione che li hanno prodotti |
| `etichette` | le nostre etichette (zona, argomenti…), ciascuna con chi o che cosa l'ha messa |
| `costo` | come per gli elementi |

- **Correzione.** Niente si sovrascrive e niente si cancella. Una correzione è una versione
  nuova con lo stesso `archive_id`, la `versione` aumentata di uno e un campo `motivo`;
  vale la versione più alta. Una nuova lettura che trova lo stesso originale della versione
  più alta (lo stesso SHA-256 del file) non aggiunge versioni; un originale diverso ne
  aggiunge una, con il `motivo` «originale cambiato alla fonte».
- **Il file.** Un file JSON per versione, `D Storico/<radice>__v<versione>.json`, scritto una
  volta e mai riscritto; la versione più alta è quella che vale.
- **Copia di riserva.** Una volta alla settimana un job di copia duplica i file dello
  storico; nessun altro workflow scrive in `D Storico/riserva/`. In staging è
  `staging_D_riserva`, la domenica alle 4:41 di Roma, e cerca solo in «Il mio Drive».
  - **Record.** I record `__v<versione>.json` vanno in `riserva/<data>/`, con `<data>` il giorno
    di Roma. Il giro elenca tutti i file dello storico che non sono cartelle e tiene quelli il
    cui nome finisce in `__v<numero>.json`: il filtro sta nel workflow, non nella ricerca di
    Drive, che sui nomi confronta solo l'inizio delle parole. La copia del giorno è completa solo
    quando nella sua cartella c'è `COMPLETA.json`, scritto dopo l'ultima copia; un giro che trova
    la cartella senza quel file copia i record che mancano e poi lo scrive. Un giro che non trova
    nessun record si ferma con un avviso (`staging_D_avviso`) e non scrive `COMPLETA.json`.
  - **Originali.** Ogni file di `originali/`, PDF degli atti e pagine della ricerca, si copia una
    volta sola in `riserva/originali/`: non cambia mai, e uno perso alla fonte non si potrebbe
    riavere. La copia porta nella descrizione l'id del file da cui viene, e un giro copia solo
    i file che lì non ci sono ancora.
  - **Una cartella sola.** Se due giri insieme creano due volte `riserva/`, la cartella del
    giorno o `riserva/originali/`, vale la più vecchia, che tutti e due riempiono; l'altra resta
    vuota.

**La lettura di Atti Web (DEC-033).** DEC-033 fissa perimetro, ritmo, stop e completezza; qui
c'è il modo di leggere il portale, che `code-nodes/archive-record.js` applica con i suoi test
(`docs/sources/A2_ATTIWEB_TIPOLOGIE.md` descrive il portale).
- **Tipologie.** All'inizio della lettura si legge l'elenco delle tipologie che il portale
  offre; se non si legge, la lettura non parte, e un codice che non è un valore di `tipo`
  la ferma finché una PR non lo aggiunge (`planTipologie`). La ricerca si fa una tipologia
  alla volta, perché il portale non filtra per struttura e anche le tipologie degli organi
  centrali contengono atti di strutture municipali (sezione 3, `ACD`).
- **Periodo.** Il filtro è la data di repertorio (`dtRpr`), l'unico che il portale accetta,
  dal 1° dicembre 2025 al giorno della lettura: il mese in più serve alle convocazioni
  protocollate prima di una seduta di gennaio.
- **Pagine e passate.** Per ogni tipologia le pagine si leggono da 500 righe fino al totale
  dichiarato. Il portale pubblica in ritardo (sezione 2), quindi ogni tipologia si legge due
  volte di seguito e vale quando le due passate danno lo stesso totale e lo stesso insieme di
  `idDoc`; altrimenti si legge ancora, fino a tre passate, poi la tipologia si scrive nel
  registro come incompleta (`mergePasses`). Le righe si uniscono per la coppia `tipologia` e
  `idDoc`, la stessa dell'`archive_id`: `idDoc` da solo non è unico fra le tipologie.
- **Risposta vuota.** L'errore «Index: 0, Size: 0» vale come tipologia vuota nel periodo
  solo se la stessa tipologia, interrogata sull'intervallo storico, restituisce atti
  (sezione 7.1); altrimenti è un dato mancante (al 15 settembre, `XMO`) e la lettura si
  dichiara incompleta. Per questo ogni passata vuota porta il totale storico della tipologia
  (`mergePasses`).
- **Data del record.** `data_documento` è `dtSeduta` quando c'è, altrimenti `dtRpr`, come
  giorno di Roma; il record dice da quale campo viene (`data_documento_da`). Si tengono gli
  atti con `data_documento` fra il 1° gennaio 2026 e il giorno della lettura: una
  convocazione per una seduta futura si prende a una lettura successiva.
- **Data della seduta.** Le convocazioni danno `dtRpr` come il giorno del protocollo seguito,
  fra parentesi, dal giorno di ogni seduta: `09/11/2026<br>(12/11/2026)<br>`, o più date fra
  parentesi per una convocazione di più sedute. Il primo giorno è `data_documento`; quelli fra
  parentesi vanno in `date_seduta`. Lo ha verificato il builder l'11 novembre 2026 su dieci
  convocazioni dei Municipi X, V e I, leggendo i PDF già nello storico, su richiesta
  dell'owner: ogni PDF porta la data del protocollo e convoca la seduta nel giorno fra
  parentesi. Una convocazione (`CMC`, `CPC`, `MMC`) che dà il giorno della seduta in `dtSeduta`
  lo porta in `date_seduta`, dopo quelli fra parentesi e senza ripeterlo; il `dtSeduta` degli
  altri atti non è una seduta convocata. I record scritti prima di questa regola non hanno
  `date_seduta`: un record non si riscrive.
- **Municipio.** Un atto è di una struttura del Municipio quando `dscStrOrg` dice «MUNIC…»,
  poi «ROMA» se c'è, poi il numero romano, confrontato per intero (X non è IX né XI);
  un'annotazione fra parentesi come «(EX MUNICIPIO V)» nomina il Municipio di prima e non
  conta. È la forma che lo studio di settembre ha riconosciuto su tutte le 1.426 righe delle
  tipologie municipali (`tools/sources-study/a2_tipologie.py`). Gli atti dei gruppi della Polizia
  Locale (`P.L. - <numero> GRUPPO …`) restano fuori, con il motivo `polizia_locale`.
- **File della lettura.** Le risposte della ricerca si salvano come arrivano, una per pagina, in
  `originali/attiweb_elenco_<giorno>_<inizio>_<tipologia>_p<passata>_<pagina>.json`, con l'inizio
  della lettura, così due letture dello stesso giorno non danno mai lo stesso nome; ogni riga
  dello storico rimanda alla sua (`provenienza.elenco`). Il registro di ogni lettura sta in
  `D Storico/letture/attiweb_lettura_<inizio>.json`: per ogni tipologia se è completa, le
  passate, il totale, il dato mancante, gli errori, le righe tenute e quelle lasciate fuori per
  motivo. Le righe tenute vanno in `attiweb_righe_<inizio>.json`, da cui legge il download.
  Ogni giro di download scrive, prima della prima richiesta, la prenotazione
  `attiweb_download_<giorno>_n<documenti>_<inizio>.json`, con i documenti che chiederà: il tetto
  del giorno si conta da quei nomi, e un giro che si ferma a metà conta per intero. Scritta la
  prenotazione, il giro rilegge prenotazioni ed esiti del giorno nell'ordine in cui Drive li ha
  scritti, e riconosce la sua dall'id del file. Si ferma prima di ogni richiesta se con la sua il
  totale supera il tetto, o se una prenotazione scritta prima, con dei documenti, non ha ancora il
  suo esito: due giri non scaricano mai insieme, e nessun record si scrive due volte. Un giro che
  si ferma, o che non ha niente da scaricare, scrive comunque l'esito, con zero documenti, e la sua
  prenotazione resta e conta. Un giro interrotto senza esito ferma i giri seguenti del giorno
  finché il coordinatore non legge il suo avviso. A fine giro
  scrive l'esito, documento per documento, in
  `attiweb_scaricati_<giorno>_n<letti>_<inizio>_<id>.json`, con l'id del file della sua
  prenotazione: l'esito si lega alla prenotazione da quell'id, e non conta per il tetto. Prima di
  ogni richiesta il giro controlla il giorno di Roma: se non è più quello della prenotazione, non
  chiede più niente, e i documenti rimasti vanno nell'esito come non richiesti, per un giro del
  giorno nuovo. `<inizio>` è l'ora UTC
  d'inizio, `YYYYMMDDTHHMMSSZ`.
- **Il ritmo del pilota.** Dentro la regola 2 di DEC-033 (almeno 5 secondi, al massimo 300
  documenti al giorno), l'owner ha scelto l'11 novembre 2026 un ritmo più lento, dopo la pagina
  anti-bot della corsa di quella notte: almeno 15 secondi fra due richieste al portale (le
  pause della lettura, delle passate, del controllo storico, del download e l'intervallo fra
  le pagine della ricerca) e al massimo 100 documenti al giorno. La prima richiesta di una
  corsa, il menu delle tipologie, non ha una richiesta prima di sé: l'ultima è della corsa
  del giorno prima. L'attesa sulla
  prenotazione è su Drive, non sul portale, e resta di 5 secondi.
- **Una corsa alla volta.** Le richieste ad Atti Web vanno una alla volta (DEC-033, regola 2).
  Per questo la lettura parte solo dal suo orario giornaliero: i workflow D non hanno webhook.
  Ogni sotto-workflow risponde solo a chi lo chiama: la tipologia e il download alla lettura, la
  passata alla tipologia. La lettura si dà 20 ore (`readingBudget` in
  `code-nodes/archive-record.js`), e lo controlla prima di ogni tipologia, prima della seconda e
  della terza passata e prima del download. Passate le 20 ore non va al portale: una tipologia
  non cominciata e una letta in parte vanno nel registro come incomplete, con il motivo
  `tempo_scaduto`, e il download non parte. Dopo l'ultimo controllo resta al più una passata o il
  download, ciascuno fino a 100 richieste con 90 secondi di tempo massimo e 15 di pausa, cioè
  meno di 3 ore: così due corse dell'orario non si sovrappongono.
  Il tempo massimo di n8n non si usa: n8n Cloud lo riduce a 5 minuti per la lettura e per i
  sotto-workflow che chiama (prova del 12 novembre 2026). Una corsa a mano dall'editor di n8n
  si fa solo con la lettura disattivata.
- **Segnali di blocco.** Oltre a 403, 429, captcha e pagina di accesso, fermano la lettura
  anche 401 e qualunque rinvio: il portale non rinvia nelle risposte normali. La ferma anche
  una pagina HTML servita con 200 dove il portale manda dati (l'elenco, il PDF), fuori dalla
  risposta vuota: una pagina che controlla il browser con uno script non dice «captcha». Una
  risposta che non è un PDF si legge come testo, così la si riconosce anche al posto del
  documento. Se un workflow D si ferma, per un segnale di blocco o per un
  errore, `staging_D_avviso` scrive `AVVISO_attiweb_<ora>.json` in `D Storico/letture/` con il
  workflow, l'esecuzione, il nodo e il messaggio: è il registro della lettura o del giro
  interrotto, che resta incompleto, e il coordinatore avvisa l'owner. Il workflow d'avviso resta
  attivo: n8n non chiama un workflow d'errore non pubblicato.
- **Righe illeggibili.** Una riga che non si legge si conta nel registro e lascia incompleta la
  sua tipologia, quindi la lettura (DEC-033, regola 5).
- **PDF.** Il portale manda i PDF come `application/octet-stream` con un nome `.pdf`: valgono
  come originali. Un file vuoto, un altro tipo di file o un codice diverso da 200 si contano
  nel registro del download e non si scrivono; una pagina HTML ferma il giro (segnali di
  blocco), anche se il portale la usasse per un documento che manca.
- **Versioni.** Gli `archive_id` nuovi si scaricano per primi; con il tetto che resta nel
  giorno si riscaricano quelli già nello storico, da quello verificato da più tempo, così ogni
  documento si ricontrolla nel tempo. Lo stesso originale (stesso SHA-256) non aggiunge
  versioni, un originale diverso ne aggiunge una. Il riscaricamento arriva con la PR del
  registro delle verifiche: finché non c'è, il download prende solo gli `archive_id` nuovi.

## 3. Dove sta che cosa

| Che cosa | Dove |
|---|---|
| Elementi del giorno | Drive, `QN Hub / 30 Staging pilota 2026-11 / <workstream>/` (cartella privata), nel file fissato dalla PR che apre il canale (qui sotto e sezione 7) |
| Record dello storico (DEC-023) | Drive, `D Storico/` nella stessa cartella, in sola aggiunta; la copia di riserva in `D Storico/riserva/` |
| Originali delle fonti: testi, trascrizioni, PDF degli atti | Drive, sottocartella `originali/` dello stesso workstream o dello storico |
| Registri delle letture dello storico | Drive, `D Storico/letture/` |
| Tabelle di lavoro di un flusso | n8n, Data table con il nome `staging_<workstream>_…`: `staging_B_schede`, `staging_B_fatti` e, nella prova, `staging_B_fatti_confronto` (sezione 7 B, «Raggruppamento»), `staging_A_registrazioni` (`docs/pilota/WORKSTREAM_A.md`, sezione 4). Tengono lo stato di un flusso: non sono elementi né originali |
| Rapporti delle prove in staging | Drive, sottocartella `prove/` del workstream: non sono elementi |
| Registro fonti (fonte di verità, DEC-023) | Drive, `Registro fonti/`, foglio Google |
| Codice, test con esempi inventati, contratti, decisioni | GitHub |

**Il file degli elementi** (formato, nome, chiavi di primo livello, versione dello schema)
lo fissa la PR del coordinatore che apre il canale, insieme alla forma del `content_id`:
finché quella PR non c'è, il canale non scrive elementi. Il JSON canonico comune a tutti i
blocchi è ancora un compito aperto (`docs/START_HERE.md`), e la prima PR che apre un canale
lo affronta. Il prototipo legge un'altra cosa, la proiezione della sezione 2: un oggetto con
`reference_date` ed `events` (`tools/site/build_site.py`).

**Su GitHub non entra mai un testo di notizia**: né un campione, né un contenuto del sito,
né un caso di test preso da una fonte vera. Il supporto GitHub ha indicato le parole chiave
nel contenuto come causa dei blocchi (audit, sezione F), e la cronaca ne è piena.

**I file grandi** (PDF degli atti, audio, trascrizioni lunghe) non passano dal connettore
Drive degli agenti, che accetta solo contenuti piccoli. Li sposta n8n in staging, che ha già
le credenziali Google. I workstream preparano e provano i workflow `staging_`; quelli di
produzione non si toccano (`CLAUDE.md`).

## 4. GitHub e revisioni

- Scrive su GitHub solo il coordinatore (DEC-030, DEC-031, DEC-038): le chat dei workstream
  non scrivono su GitHub.
- Un workstream consegna il codice al coordinatore come bundle git del proprio branch,
  caricato nella sua cartella Drive, dopo la revisione interna (protocollo, sezione 2,
  punto 5). Il coordinatore lo verifica, fa girare i test e apre la PR.
- Le PR sono piccole (protocollo, sezione 2, punto 4). Quante stanno nel giro di revisione
  insieme, e quali file stanno in una sola PR aperta alla volta, lo dice il protocollo,
  sezione 2, punto 3 (DEC-038). La revisione segue il protocollo, sezione 4, e DEC-032.

## 5. Costi

Il budget del pilota e le regole per superarlo sono in DEC-031, punto 6, e valgono per il
totale del mese. La suddivisione qui sotto è un'allocazione interna, che il coordinatore può
spostare fra i workstream:

| Workstream | Quota mensile | Voci principali |
|---|---|---|
| A Amministrazione | 33 € | trascrizione delle sedute che non hanno già una trascrizione, Apify per l'elenco e l'audio di YouTube e modelli che le leggono |
| B Notizie | 8 € | modelli per scrivere le bozze |
| C Eventi | 4 € | Apify (circa 0,01 $ a evento) e modelli |
| D Storico | 3 € | download ed estrazione del testo |
| Riserva | 2 € | del coordinatore |

Il 14 novembre 2026 il coordinatore ha spostato 7 € su A, per l'Assemblea Capitolina
(DEC-036): 2 da B, 2 da D e 3 dalla Riserva. Il 15 novembre 2026 l'owner ha spostato 6 € da C
ad A, per la trascrizione delle sedute del Municipio I (DEC-037, punto 5). La tabella comprende
già i due spostamenti, e il totale resta 50 €.

Ogni spesa entra nel campo `costo` dell'elemento o del record dello storico e nel registro delle
spese del workstream. Drive non aggiunge righe a un file, quindi in staging il registro è la
cartella `costi/` del workstream, con un file JSON per spesa, `costo_<servizio>_<id>.json`: la riga
che `costi.jsonl` avrebbe avuto. Il primo a scriverlo è `staging_C_fb_events_fetch`
(`code-nodes/apify-run.js`). Una spesa si conta una volta per il suo id (`run_id` per Apify): un
file caricato due volte non la raddoppia. Una quantità che non si conosce, come gli eventi di una
corsa fallita, è `null`, mai zero. Una spesa si registra nella valuta in cui è addebitata: quella
di Apify in dollari, nel campo `usd`, e la conversione in euro si fa sul totale del mese, come dice
DEC-035. Il coordinatore somma le spese di tutti i workstream e applica DEC-031, punto 6, al
totale del mese, non a ogni singola quota. Che cosa riporta all'owner, quando lo avvisa e
con quale cambio provvisorio conta i dollari per quegli avvisi lo dice DEC-037, punto 6;
nessuna soglia di DEC-037 ferma un flusso, e DEC-031, punto 6, resta com'è.

## 6. Regole delle fonti che restano in vigore

Le regole stanno nelle decisioni, che qui non si riassumono: questa sezione dice solo dove
si applicano.

- **Facebook:** DEC-102.
- **Stampa:** DEC-108, con la soglia della cronaca e le testate trovate per un singolo fatto di
  DEC-046: quali testate si leggono, quali non si aprono mai e quando un nome si pubblica.
- **Fonti amministrative ufficiali**, atti e documenti compresi: DEC-105. Per le
  registrazioni delle sedute vale anche il suo confine della seduta aperta.
- **Siti:** prima di leggere una fonte si controllano `robots.txt` e le condizioni d'uso. Oltre
  alle eccezioni delle sedute registrate (qui sotto) ce n'è una, di DEC-046, punto 2: per una
  testata aperta trovata cercando un singolo fatto, fuori dall'elenco delle fonti, vale il
  controllo automatico di quel punto. Nessuna si legge finché non è unita la PR di B che porta
  quel controllo nel codice.
- **Sedute registrate** (canale A): DEC-036, punto 2, per RomaTV, e DEC-037, punto 2, per
  YouTube, con due eccezioni alla regola dei siti: per gli host dell'API e dei media di RomaTV,
  e per il canale YouTube del Municipio I, di cui l'elenco, l'audio e, in ultima riserva, i
  sottotitoli arrivano da Actor di Apify; come si leggono, sezione 7, «A · Amministrazione».
- **Testi mandati ai modelli**, in ogni canale: prima si tolgono telefoni, email, indirizzi web,
  profili, IBAN e codici fiscali di persona nelle forme che `maskContacts`
  (`code-nodes/geo-resolve.js`) riconosce. Ogni nodo che prepara una richiesta deve portare la
  stessa copia: T-GEO-19 confronta le copie che ci sono, ma non trova un nodo che non ce l'ha, e
  lo controlla la PR del canale. I nomi delle persone dentro il testo restano: `maskContacts` non
  li toglie. Scelta provvisoria del coordinatore, che l'owner deve confermare.

## 7. I canali aperti

Un canale si apre con una PR del coordinatore, che lo aggiunge qui. Un canale che non è in
questa sezione non scrive elementi (sezione 3).

### A · Amministrazione (`institutional`)

Il canale si apre a passi. Questa sezione fissa l'elemento, la sua identità, le fonti, la
raccolta, il testo, il confine della seduta e i costi. La lettura dei fatti candidati, la
geografia, le classi editoriali, la scrittura e la seconda verifica di DEC-015, che vale nel pilota
(DEC-042), arrivano con le PR successive. Finché non ci sono, il canale non scrive elementi: in `A Amministrazione/` scrive
solo le schede di `registrazioni/`, le risposte dell'elenco e il testo della seduta aperta in
`originali/`, i registri in `letture/` e le spese in `costi/`. `temporanei/` tiene un testo
intero solo finché non è fissato il confine della seduta.

| Che cosa | Regola |
|---|---|
| Elemento | il fatto, non la registrazione: una registrazione dà più elementi (sezione 2). Una seduta divisa in più registrazioni, o pubblicata su due piattaforme, è una fonte sola dello stesso fatto: le altre registrazioni si aggiungono come provenienza e non cambiano l'identità |
| File | un JSON per fatto in `A Amministrazione/`, `roma__ins__<chiave>-f<n>.json`. Le chiavi di primo livello sono quelle di B, con `institutional` al posto di `news`: `schema_version` (`pilot-institutional-0.1`), `content_id`, `content_type` e `stream` (`institutional`), `source`, `institutional`, `geography`, `editorial`, `quality`, `lifecycle`, `pilot`. In `pilot`, oltre ai campi della sezione 2, il nome del catalogo RomaTV e i `recording_ref` delle registrazioni in cui il fatto è letto |
| Identità | `content_id` = `qn:roma:ins:<chiave>-f<n>`. La chiave sono i primi 16 caratteri esadecimali dello SHA-256 del riferimento della registrazione in cui il fatto è stato letto la prima volta (`recording_ref`): `romatv:<guid in minuscolo>`, con un guid che è un UUID, o `youtube:<id del video, 11 caratteri>`; un riferimento di altra forma non dà un id. `n` è il posto del fatto nella prima lettura di quella registrazione, un intero da 1, fissato in quella lettura e mai rinumerato; `-f<n>` c'è sempre. La geografia e `registro_id` non entrano (sezione 2). La calcola `code-nodes/institutional-identity.js`, con i test in `tests/test_institutional_identity.js` (PR A1b, `docs/pilota/WORKSTREAM_A.md`, sezione 5) |
| `source_hash` | la forma della specifica v2.5, fase 2.2, `sha256:<hex>`, come `code-nodes/compute-source-hash.js`; la forma senza prefisso di B non si segue. Si calcola sulla registrazione che ha aperto il fatto, sulle coppie chiave–valore di queste chiavi, in quest'ordine: `recording_ref`; `title`, il titolo come pubblicato; `reference_at`, l'ora di riferimento in UTC al secondo; `duration_s`, la durata in secondi interi; `transcript_source` (`platform_speech`, `platform_vtt`, `youtube_asr` o `asr:<modello>`); `transcript_sha256`, lo SHA-256 del testo della seduta aperta. Le chiavi sono queste anche se la scheda della registrazione usa nomi italiani. Ogni valore in Unicode NFC, con gli spazi tolti ai bordi e ridotti a uno all'interno; un valore assente vale come vuoto, tranne `recording_ref`, senza il quale non c'è hash. Anche questo in `institutional-identity.js` |
| Colonne della coda | `block = institutional`; `source_channel` è `inst_romatv` (RomaTV) o `inst_youtube` (YouTube); `source_id` è l'host del portale, `streaming.comune.roma.it`, per RomaTV (la regola dei siti, sezione 2), e l'id del canale (`UC…`) per YouTube; `source_url` è la pagina della registrazione che ha aperto il fatto (`url` della sua scheda) |
| Registrazione | una scheda JSON per registrazione vista, in `registrazioni/`: `romatv__<guid>.json`, con il guid in minuscolo, o `youtube__<id>.json`; `schema_version` `pilot-recording-0.1`. Campi: `recording_ref`; `source_channel` e `source_id`, come nelle colonne della coda; `catalogo`, il nome del catalogo RomaTV, o `canale`, il nome del canale YouTube; `organo`, l'organo che si riunisce; `municipality_code` quando l'organo è di un Municipio, preso dal catalogo o dal canale, mai da un numero romano del titolo («Commissione IV» è la commissione numero IV); `titolo`, come pubblicato; `ora_riferimento_utc` e `ora_pubblicazione_utc`; `durata_secondi`; `trascrizione_piattaforma`, se la piattaforma ha la sua; `url`, la pagina della registrazione per chi legge: su RomaTV `https://streaming.comune.roma.it/portal/watch/vod/<guid>` per una voce dell'elenco con `contentType` `Video` (a giugno tutte quelle dei Municipi, CSV A3) e `…/portal/watch/commission/<guid>` per una con `Commission` (commissioni e Assemblee capitoline), rotte ricostruite dall'applicazione del portale (`docs/sources/VIDEO_RICOGNIZIONE_2026-06.md`, sezione 3.7) e da verificare in un browser prima della PR della scrittura; con un altro valore la scheda resta senza `url` e il registro della corsa lo dice; su YouTube `https://www.youtube.com/watch?v=<id>`; `stato`, a che punto è nel flusso; per una parte di una seduta divisa, `parte`: `numero`, `prima_parte` e `parte_precedente` (`recording_ref`); gli ultimi due sono `null` per la prima parte e per una parte non legata (`docs/pilota/WORKSTREAM_A.md`, sezione 5, «Il confine»). La scheda si aggiorna quando cambia lo stato, quando la piattaforma aggiunge la sua trascrizione e quando cambia il legame di una parte, finché la riga è `nuova` (`code-nodes/recording-state.js`) |
| Fonti al 14 novembre 2026 | RomaTV, il portale `streaming.comune.roma.it`: i cataloghi `Municipio V`, `Municipio X`, `Commissioni Capitoline` e `Assemblee Capitoline`; il catalogo `Municipio I` ha solo due registrazioni, del 2021. YouTube: solo il canale del Municipio I (`UCEZtd0d0UV5e8ZCWkNOiNjw`), l'unica fonte delle sedute di Prati; dal 15 novembre l'elenco dei suoi video e l'audio vengono da Actor di Apify, senza nessuna chiave di Google, e n8n non chiede niente a YouTube, né al sito né all'interfaccia ufficiale (DEC-037, punto 2). I canali YouTube del Municipio V (senza sedute dopo il 12 giugno 2026) e del Municipio X (fermo da febbraio 2025) non si leggono: le loro sedute sono su RomaTV. Quali fatti delle commissioni capitoline si tengono lo dice DEC-036, punto 4; quali dell'Assemblea, e su quale pagina vanno, arriva con le PR successive. `robots.txt` quel giorno: il portale e `ac104mp.streamcloud.it` permettono tutto; l'API `api-ovp.streamcloud.it` risponde 503; l'host dei media `ovp2-live.akamaized.net` dà una pagina HTML al posto delle regole; YouTube esclude il feed (`/feeds/videos.xml`) e `/api/`, da cui vengono i sottotitoli automatici: n8n non chiede più né l'uno né gli altri a `www.youtube.com`; i sottotitoli, in ultima riserva, li prende un Actor (DEC-037, punto 3). Le condizioni d'uso del portale sono le note legali del Comune (`https://www.comune.roma.it/web/it/note-legali.page`, indicate dall'owner il 14 novembre; DEC-036), le stesse lette per DEC-033: i diritti sui contenuti sono di Roma Capitale, non c'è una licenza di riuso né una regola sull'accesso automatico. Che cosa ne segue lo fissa DEC-036: l'audio non si conserva, il testo della seduta resta privato in `originali/` e gli elementi riportano fatti, con credito e link (DEC-102). Leggere queste fonti così l'ha deciso l'owner (DEC-036 e DEC-037), con due eccezioni alla sezione 6 che valgono solo per questo canale: gli host dell'API e dei media di RomaTV, le cui regole non si leggono (DEC-036, punto 2), e il canale YouTube del Municipio I, per l'elenco, l'audio e, in ultima riserva, i sottotitoli, presi da Actor di Apify (DEC-037, punti 2 e 3) |
| Raccolta | una richiesta alla volta a ogni fonte, anche fra flussi diversi. Ogni richiesta porta lo user agent dichiarato `QuartieriNews-staging/0.1 (+https://quartierinews.it)`, quello di B (`code-nodes/news-collect.js`), con cui RomaTV ha risposto alle sonde del 14 novembre, e nessun altro. Le pause qui sotto sono la lettura di «con pause» (DEC-036, punto 2) e vanno dalla fine di una risposta alla richiesta seguente allo stesso host. RomaTV: almeno 5 secondi all'API (`api-ovp.streamcloud.it`: elenco e chiave), al portale (`streaming.comune.roma.it`: WebVTT) e a `ac104mp.streamcloud.it` (JSON del parlato); almeno 1 secondo all'host dei media (`ovp2-live.akamaized.net`), dove playlist e segmenti si chiedono uno alla volta e in ordine, come fa il lettore del portale. Un segmento è 10 secondi di audio: a questo ritmo un'ora di audio sono 360 richieste e da 8 a 10 minuti, 6–7 volte più in fretta del tempo reale (senza la pausa le sonde 919 e 921 hanno messo da 0,35 a 0,6 secondi per segmento). La chiave dell'audio: il suo indirizzo è lo stesso in tutte le registrazioni viste (sonde 918 e 921), ma se la chiave cambi da una registrazione all'altra non è misurato; si chiede una volta per registrazione, e per ogni indirizzo distinto della sua playlist, e non si riusa per un'altra registrazione. YouTube (DEC-037, punto 2): l'elenco dei video del canale e l'audio si chiedono ad Actor di Apify; l'elenco una volta al giorno, nella prima corsa dalle 19 di Roma, e di nuovo in una corsa più tardi dello stesso giorno solo se non è riuscito (`code-nodes/youtube-list.js`); se il prezzo dell'Actor scelto alla prova lo chiede, la cadenza si rivede, dentro DEC-036, punto 6; un elenco «riuscito» è uno che copre la finestra (sotto); l'audio un video alla volta e al più 5 video al giorno di Roma; mai con un login di un nostro account Google o YouTube, né con cookie nostri. Il flusso dell'elenco gira ogni 2 ore, dalle 7 alle 21 di Roma, e chiede l'elenco di YouTube solo nelle corse dette sopra; ogni catalogo RomaTV si legge dalla prima pagina, in ordine di data della seduta, fino alla prima registrazione fuori dalla finestra, cioè di una seduta di più di 100 giorni prima o anteriore al 1° novembre 2026, così entrano le registrazioni pubblicate in ritardo e le trascrizioni della piattaforma aggiunte dopo. I 100 giorni coprono i ritardi di giugno (CSV A3): nei quattro cataloghi il più lungo è stato di 51 giorni, tre registrazioni del V; in tutti i cataloghi RomaTV 94, a parte una seduta del 2024 del XIII. Una registrazione pubblicata più tardi non entra. In una corsa si leggono al più 4 pagine da 100 voci per catalogo: a giugno il catalogo più fitto, `Commissioni Capitoline`, ha avuto 75 registrazioni in 30 giorni, circa 250 in 100. Se la quarta pagina finisce prima di uscire dalla finestra, se una pagina ripete voci già lette nella corsa o se le date delle sedute risalgono da una pagina all'altra, la lettura del catalogo si ferma lì: il registro della corsa la dice incompleta, con il motivo, e parte l'avviso; la corsa dopo riparte dalla prima pagina. Di YouTube l'Actor dà l'elenco dei video del canale, e se ne tengono quelli dentro la stessa finestra: così un video non si perde se lo scaricamento si ferma per qualche giorno. Se l'elenco dell'Actor non arriva a coprire la finestra, il registro della corsa lo dice incompleto, con il motivo, e parte l'avviso. Lettura del builder (A2, `youtube-list.js`): l'elenco copre la finestra solo se ha almeno un video valido di prima del suo inizio, perché il canale ha molti più video di quanti se ne chiedono; un elenco vuoto, corto o non letto è incompleto. Allo stesso modo per RomaTV (`romatv-list.js`): una prima pagina vuota, o una pagina vuota quando il portale dice che ce n'è un'altra, fermano la lettura come incompleta; i quattro cataloghi escono sempre dalla finestra prima di finire. Il tetto di 4 pagine vale per i cataloghi RomaTV; all'Actor si chiedono 3 video per ogni giorno della finestra, più 20, al più 300 (`youtube-list.js`, T-A2-12). L'ora di riferimento di un video è l'inizio della diretta, quando l'Actor lo dà, se no la pubblicazione (lettura del builder, A2): con la pubblicazione entra anche una seduta precedente pubblicata dal 1° novembre in poi. Entrano solo le sedute dal 1° novembre 2026 in poi, giorno di Roma: lo storico non si ricostruisce. Le risposte dell'elenco vanno in `originali/` come arrivano, il registro di ogni corsa in `letture/`. Un host si ferma al primo 401, 403 o 429, captcha, pagina di consenso, di controllo anti-bot o di accesso, rinvio verso un altro host, o pagina HTML servita con 200 dove la fonte manda dati (elenco, playlist, segmento, chiave, trascrizione, sottotitoli). Il blocco non si aggira: `staging_A_avviso` scrive l'avviso in `letture/` e il coordinatore avvisa l'owner. Per l'audio di YouTube una corsa fallita dell'Actor non ferma la fonte: si prova l'Actor di riserva, poi i sottotitoli automatici; se non si ottiene niente il video resta da fare, si riprova nelle corse dopo finché è dentro la finestra, e parte l'avviso (DEC-037, punto 3). Che cosa vale come corsa fallita lo fissa la PR del testo (A3), con i test: almeno una corsa che non finisce riuscita e un audio più corto del video; un 401, 403 o 429 dell'API di Apify non è una corsa fallita: ferma Apify come ogni host, e il video resta da fare. Una corsa fallita dell'Actor dell'elenco lascia l'elenco di YouTube non letto in quella corsa, come un errore del server: cinque di fila fermano l'elenco di YouTube, non l'audio, fino al giorno dopo, con l'avviso. Lo user agent dichiarato e il divieto di aggirare un blocco valgono per le richieste che n8n fa da sé; come un Actor raggiunge YouTube lo dice DEC-037, punto 2. Un errore del server o una richiesta senza risposta lasciano la registrazione non letta in quella corsa; cinque di fila fermano l'host fino al giorno dopo, con l'avviso. Un host fermato da un segnale di blocco o da un cambio di `robots.txt` riparte solo quando l'owner lo dice. `robots.txt` di ogni host si ricontrolla una volta al giorno, prima di leggerlo: se le regole cambiano rispetto al 14 novembre, compaiono dove non c'erano o non si leggono più dove si leggevano, l'host si ferma e parte l'avviso. Lettura del builder (A2, `code-nodes/source-guard.js`): non si leggono più quando al posto delle regole c'è una pagina HTML, un 404 o un rinvio; una risposta che non arriva, o un errore del server, su un host le cui regole si leggevano non sono regole cambiate: il controllo del giorno resta da fare, l'host non si legge in quella corsa e la risposta conta fra i cinque errori di fila. Un host fermato da un cambio di `robots.txt` riparte con una PR che aggiorna le regole di riferimento (`HOSTS` di `source-guard.js`): svuotare lo stop basta solo per gli altri segnali. Il riferimento confronta il tipo delle regole (permettono tutto, una pagina HTML, illeggibili): una PR che porta un riferimento con regole vere porta anche il confronto del loro testo. Il controllo riguarda gli host che si leggono come siti: Apify è un servizio con una chiave, non un sito |
| Testo | un testo con i tempi per ogni registrazione. Le registrazioni con la trascrizione della piattaforma (oggi solo i Consigli) usano il JSON del parlato, con le parole e i loro tempi, e il WebVTT quando il JSON non si legge. Le altre registrazioni RomaTV: la playlist solo audio (HLS), decifrata con la chiave che il portale dà a chi guarda senza accesso (DEC-036), portata in M4A in un nodo Code senza ricodifica e trascritta con `gpt-4o-mini-transcribe` di OpenAI a pezzi di 6 segmenti (60 secondi): così ogni minuto ha il suo tempo, alla tariffa più bassa. Prima che la PR della lettura fissi il modello, il confronto di DEC-037, punto 4 (`docs/pilota/WORKSTREAM_A.md`, sezione 6), entro 1 €. Il Municipio I (DEC-037): l'audio del video, nella qualità migliore disponibile per la sola traccia audio, preso da un Actor di Apify e trascritto a pezzi con il loro tempo, come quello di RomaTV, con `transcript_source` `asr:<modello>`; il formato dell'audio e come si divide in pezzi li fissa la PR del testo (A3), dopo la prova degli Actor. In ultima riserva i sottotitoli automatici di YouTube (`youtube_asr`): i fatti di un testo così vanno in coda di revisione (DEC-037, punto 4); li prende un Actor, non n8n (DEC-037, punto 3), e lo storage di quella corsa si cancella appena il testo è in `temporanei/`, e dopo un fallimento, come quello dell'audio. L'audio non si scrive mai su Drive né altrove: quello di RomaTV in nessun posto; quello di YouTube sta solo nello storage della corsa su Apify, per il tempo della trascrizione, anche su più corse, poi si cancella insieme allo storage, e si cancella anche dopo un fallimento (`docs/pilota/WORKSTREAM_A.md`, sezione 4, «La pulizia»). Per essere trascritto l'audio, di RomaTV o di YouTube, passa dalla memoria di una corsa di n8n e va a pezzi al servizio di trascrizione, senza essere scritto (riga «Confine della seduta»; DEC-037, punto 2). Da dove viene il testo lo dice `transcript_source` (riga `source_hash`) |
| Confine della seduta | DEC-105 e DEC-036. Il testo intero di una registrazione, della piattaforma, di YouTube o nostro, sta solo in `temporanei/` (quello dei sottotitoli di YouTube passa prima dallo storage della corsa su Apify: riga «Testo») finché non sono fissati i minutaggi di apertura, sospensione, ripresa e chiusura; poi si cancella, e in `originali/` va solo il testo della seduta aperta. Si cancella anche quando la registrazione si ferma prima del confine: una registrazione scartata o in errore perde subito i suoi file di `temporanei/`, e una pulizia una volta al giorno cancella quelli di ogni registrazione che non sta facendo il testo (gli stati e la pulizia: `docs/pilota/WORKSTREAM_A.md`, sezione 4); ripartire a mano una registrazione fermata prima del confine rifà il testo dal principio. Gli atti che fanno da segno e la regola per una ripresa non dichiarata sono in `tools/sources-study/report2/SPECIFICA_NOMI_E_TERRITORIO.md`, sezione 2. Niente di ciò che sta fuori dalla seduta aperta entra in `letture/`, nei file di `costi/` o negli elementi: dei tratti fuori seduta si scrivono solo l'esistenza, il minutaggio e la durata (la stessa sezione). n8n non salva i dati delle esecuzioni riuscite dei flussi che toccano l'audio o i testi |
| Costi | la forma comune della sezione 5: un file per spesa in `costi/`, `costo_openai_<id>.json`, con `<id>` = l'id dell'esecuzione di n8n, la chiave della registrazione (riga Identità), il `modello` e `unita`, uniti da `-`, perché nella stessa corsa due modelli possono dare la stessa `unita`; una spesa si conta una volta per il suo id. Campi: `date_utc`, `workstream` (`A`), `servizio` (`openai`), `modello`, `unita`, `quantita`, `prezzo_usd`, `usd`, `recording_ref` e l'id dell'esecuzione (`execution_id`). Una spesa è una quantità con il suo prezzo, per una registrazione in una corsa, e `unita` dice quale: `gpt-4o-mini-transcribe` ne dà due, `token_audio_entrata` e `token_testo_uscita` (tre con `token_testo_entrata`, se si manda un testo di guida); `whisper-1` una, `secondi_audio`; il modello che legge i tratti intorno al confine (riga «Confine della seduta») ne dà due, `token_testo_entrata` e `token_testo_uscita`, a ogni sua chiamata, con il suo nome in `modello`. OpenAI non dichiara la spesa di una richiesta, solo l'uso (token o secondi): `usd` è l'uso per il prezzo di listino scritto in `prezzo_usd`, una stima; senza una chiave di amministrazione la spesa vera non si legge. Prezzi di listino: `gpt-4o-mini-transcribe` 3,00 $ per milione di token audio in entrata, 1,25 di testo in entrata e 5,00 di testo in uscita, quelli della prova T1 (`tools/sources-study/session_b/STATO.md`, sezione 35); `whisper-1` 0,006 $ al minuto, sui secondi fatturati. Il modello del confine e i suoi prezzi li fissa e li scrive qui la PR che lo porta (A3, `docs/pilota/WORKSTREAM_A.md`, sezione 5): finché non ci sono, il confine non chiama un modello. Se il listino cambia, si corregge qui. La spesa resta in dollari, come la addebita OpenAI; la conversione in euro si fa sul totale del mese (sezione 5, DEC-035). Le corse di Apify per YouTube, per l'elenco, per l'audio o per i sottotitoli di ultima riserva, hanno un file per corsa, `costo_apify_<run_id>.json`, nella forma del canale C (sezione 5; `code-nodes/apify-run.js`), con `workstream` `A`, il `recording_ref` quando la corsa è di un video, e la spesa che la corsa dichiara, in dollari, nel campo `usd` (DEC-035); per l'elenco `unita` è `video_elencati` e `quantita` sono i video del dataset di una corsa riuscita, `null` per una corsa che non è riuscita (A2, `code-nodes/youtube-list.js`); per l'audio e i sottotitoli `unita` e `quantita` li fissa la PR del testo (A3), dopo la scelta degli Actor; anche una corsa fallita ha il suo file |
| Proiezione per il prototipo | nessuna per ora: arriva con la PR che scrive gli elementi |

### B · Notizie (`news`)

Il canale si apre a passi. Questa sezione fissa l'elemento, la sua identità, la raccolta, che
cosa permettono le fonti di un fatto e dove scrive il raggruppamento dei record in fatti, che è
in costruzione (riga «Raggruppamento»), e la misura dell'indice delle testate chiuse (riga
«Misura GDELT»). La geografia, il filtro editoriale, la scrittura in
parole nostre e la seconda verifica (DEC-108) arrivano con le PR successive. Finché non ci
sono, il canale non scrive elementi: la raccolta salva gli originali e le sue letture (riga
«Originali»), e il raggruppamento scrive solo dove dice la sua riga.

| Che cosa | Regola |
|---|---|
| Elemento | il fatto, non l'articolo della fonte: lo stesso fatto da più fonti è un elemento solo (sezione 2). Un comunicato di riepilogo dà un elemento per fatto (DEC-034, R-C01): l'identità ha il posto per il numero del fatto |
| File | un JSON per fatto in `B Notizie/`, `roma__nws__<chiave>[-f<n>].json`. Le chiavi di primo livello sono quelle degli eventi, con `news` al posto di `event`: `schema_version` (`pilot-news-0.1`), `content_id`, `content_type` e `stream` (`news`), `source`, `news`, `geography`, `editorial`, `quality`, `lifecycle`, `pilot` |
| Identità | `content_id` = `qn:roma:nws:<chiave>`, con la chiave dai primi 16 caratteri dello SHA-256 dell'URL canonico del record che ha aperto il fatto, con le regole di `web-event-identity.js`. Se quel record contiene più fatti, si aggiunge `-f<n>`, con `n` il posto del fatto nel record (un intero da 1), fissato alla prima divisione. La calcola `code-nodes/news-identity.js`, con i test in `tests/test_news_identity.js` |
| `source_hash` | lo SHA-256 di titolo, testo, ora di pubblicazione e luogo dichiarato del record che ha aperto il fatto, normalizzati (`news-identity.js`). Se la fonte dà solo il giorno, l'ora è il giorno, con `date_precision: day` |
| Capofila | quella di DEC-034, R-C02. La sceglie `code-nodes/news-fact.js` fra i record del fatto, in ordine di pubblicazione: per giorno di Roma; nello stesso giorno prima i record con l'ora, in ordine di ora, poi quelli che hanno il solo giorno (DEC-041); un record senza data viene dopo tutti gli altri, e a parità vale l'ordine di arrivo. Il giorno solo lo dà la Questura: lo legge `news-parse.js` dall'elenco, senza chiedere altro alla fonte; una voce senza giorno resta senza data, e il registro della raccolta ne scrive il numero (`undated`). I record raccolti prima restano senza. Un fatto visto solo su testate chiuse non ha capofila. Il `source_hash` si calcola sul record che ha aperto il fatto |
| Colonne della coda | `block = news`; `source_channel` è `news_official` (Questura, Carabinieri), `news_press` (testata aperta) o `news_index` (solo titolo, link e ora di una testata chiusa, da un indice terzo) |
| Pubblicabile | lo decidono DEC-108 e, per la soglia della stampa in cronaca, DEC-046, punti 1 e 3 (le notizie che non sono cronaca: DEC-050); come si contano gli editori lo dicono DEC-046, punto 1, e R-C02 (`docs/sources/CRONACA_PROCESSO_2026-10.md`, sezione 3). Lo applica `code-nodes/news-fact.js`, con i test in `tests/test_news_fact.js`. Ogni fatto ha una categoria: `ufficiale`, `stampa_tre_fonti` (la stampa che raggiunge la soglia di DEC-046), `stampa_due_fonti` (almeno due editori e una testata aperta, sotto la soglia: nella prova di giugno si pubblicava, ora no), `stampa_una_fonte`, `chiuse_due_fonti` o `chiuse_una_fonte`; tranne `stampa_tre_fonti` sono i nomi della prova di giugno. Si pubblicano solo le prime due. Due letture del builder, che l'owner deve ancora confermare (DEC-049, punto 2): per la soglia ogni editore deve avere una testata sua, quindi una testata con il suo articolo e un lancio d'agenzia ne vale uno, anche se `editori` li elenca tutti e due; il lancio di un'agenzia che DEC-108 legge solo come metadati può contare fra gli editori, ma non è un testo da cui scrivere. Le fonti ufficiali non sono editori; per le testate dello stesso gruppo e le riprese d'agenzia valgono le stesse due regole, e l'elenco dei gruppi sta in `news-fact.js`. Nel file, in `pilot`: le `attribuzioni` (sezione 2), una per fonte con il suo primo record, testate chiuse comprese (DEC-108: contano e si linkano); `pubblicazione`, con categoria, pubblicabile, editori e capofila. Un fatto che il raggruppamento ha lasciato in dubbio (`in_dubbio`) non si pubblica, qualunque sia la sua categoria (DEC-039, punto 3); nemmeno un fatto unito a un altro (`unito`: `docs/pilota/B_RAGGRUPPAMENTO.md`, sezione 5, «Due fatti che diventano uno»), e nel pilota nessuno scioglie i dubbi, quindi nessun fatto lo diventa. Lo applica `groupingAllows` di `code-nodes/news-group.js`, sopra a `news-fact.js`, e i dubbi di un giorno li elenca `doubtsOfDay` (riga «Raggruppamento»). Niente si pubblica finché il canale non scrive elementi (apertura di questa sezione) |
| Raggruppamento | quali record raccontano lo stesso fatto. Il progetto è `docs/pilota/B_RAGGRUPPAMENTO.md`, le scelte dell'owner sono in DEC-039, in DEC-040 e in DEC-043. I passi del codice (la preparazione dei record, i candidati, la verifica e il posto di ogni scheda) e il controllo delle risposte del modello li fa `code-nodes/news-group.js`, con i test in `tests/test_news_group.js`. Il nodo e i test sono quelli di B-R1 (`docs/pilota/B_RAGGRUPPAMENTO.md`, sezione 9), unita con le PR #61, #63 e #66; il modello e il flusso arrivano con B-R2. La forma delle schede e dei giudizi, la riga di un fatto e le chiavi delle risposte salvate sono quelle che il nodo controlla: i prompt e il flusso (PR B-R2) le prendono da lì. Gli elenchi di `case_status` e di `persone` e le famiglie di tipo sono proposte del builder, dette come tali nel nodo: la prova in staging vede le fusioni e i dubbi che le famiglie danno, non le coppie che tengono lontane (progetto, sezione 8, punto 5); i due elenchi li fissano le PR del filtro e della coda, che li usano, e la PR che cambia un elenco dice che cosa succede alle schede già salvate. I nomi sono quelli degli eventi («La fusione dei doppioni»), e B usa solo questi tre: i segnali `duplicate_doubt` e `requires_review` per un fatto in dubbio, il collegamento `duplicate_of` per un fatto unito a un altro. Che cosa ne segue in B lo dice DEC-039, punto 3, non la fusione degli eventi: nel pilota un fatto in dubbio non si pubblica (riga «Pubblicabile») e sta nell'elenco del giorno, non nella coda, che arriva con la decisione di quel punto. Finché il canale non scrive elementi il raggruppamento scrive solo nelle Data table `staging_B_schede` e `staging_B_fatti`, e nella prova anche in `staging_B_fatti_confronto` per la regola di confronto, da cui non si pubblica niente (sezione 3; progetto, sezione 8), i rapporti delle prove in `B Notizie/prove/` e le spese in `B Notizie/costi/` (riga «Costi») |
| Fonti al 10 novembre 2026 | ufficiali: l'elenco dei comunicati della Questura di Roma e quello dei Carabinieri (le pagine di elenco: il feed dei Carabinieri è escluso da `robots.txt`). Testate aperte: Abitare a Roma e Il Faro Online, dai loro feed. Una testata aperta trovata per un singolo fatto (DEC-046, punto 2) non entra in questo elenco. Il sito del Comune oggi rinvia `robots.txt` alla pagina di accesso: non si legge finché il rinvio resta (sezione 6) |
| Raccolta | ogni ora; una richiesta alla volta, almeno 5 secondi fra due, di più dove `robots.txt` chiede un `Crawl-delay`. Si legge la prima pagina dell'elenco o del feed. Poi, per la Questura, i Carabinieri e Abitare a Roma, la pagina di ogni record nuovo (DEC-039, punto 1), con le stesse regole: una richiesta alla volta, le stesse pause, `robots.txt`, gli stessi segnali di blocco. Le regole di `robots.txt` del giorno valgono per il percorso di ogni pagina: una pagina che escludono non si chiede. La pagina si salva come le altre risposte (riga «Originali»). Un record la cui pagina non si è salvata resta da chiedere nelle corse dopo: oggi `news-parse.js` non rilegge un URL già visto, quindi come resta da chiedere, per quante corse, se il raggruppamento aspetta quella pagina prima di fare le schede del record, e che cosa valgono per una pagina un 404 e un rinvio dentro lo stesso host li fissa la PR di B che porta questa lettura in `code-nodes/news-collect.js`, con i test. Prima di accendere la lettura quella PR controlla `robots.txt` e le condizioni d'uso anche per le pagine, non solo per l'elenco o il feed (sezione 6), e aggiorna con l'esito e la data la riga «Fonti al 10 novembre 2026»; finché non è unita si legge solo la prima pagina dell'elenco o del feed. Per la pagina di una testata trovata per un singolo fatto (DEC-046, punto 2) valgono le stesse regole di lettura: una richiesta alla volta, le pause, i segnali di blocco. Al posto delle condizioni d'uso c'è il controllo automatico di quel punto, la riga «Fonti al 10 novembre 2026» non cambia, e le richieste in più le dichiara la PR di B che la porta. Un host si ferma al primo 401, 403 o 429, captcha, pagina di accesso, rinvio verso un altro host o pagina di blocco servita con 200. Il blocco non si aggira; si avvisa il coordinatore. Un errore del server o una richiesta senza risposta lasciano l'host non letto in quella corsa; cinque di fila lo fermano, con l'avviso. Un host fermato così, e solo così, si riprova una volta al giorno (DEC-047). Lettura del builder (`code-nodes/news-collect.js`, T-B-RC; le letture sono elencate in DEC-047): ogni altra fermata, per un segnale di blocco o per il `robots.txt` dell'host, non si riprova mai da sola: l'host riparte solo quando l'owner lo dice, come nel canale A e nella misura GDELT, e la fermata la toglie allora il coordinatore (`workflows/README.md`, «La raccolta delle notizie»). La riprova è della prima corsa di ogni giorno di Roma dopo quello della fermata, cioè quella delle 00:07, ed è una sola richiesta di `robots.txt` e, se le regole permettono la pagina, una della pagina, con le pause di sempre; se la pagina risponde, anche con un errore che non è del server, l'host riparte e il registro lo dice; se `robots.txt` è spostato dentro l'host, o `robots.txt` o la pagina danno ancora un errore del server o nessuna risposta, l'host resta fermo fino al giorno dopo, senza un altro avviso: l'avviso è uno solo, quello del giorno della fermata, e il registro di ogni corsa dice da quando l'host è fermo e come riparte; un segnale di blocco nella riprova lo ferma finché l'owner non dice altrimenti, con l'avviso. La misura GDELT non segue questa regola (riga «Misura GDELT»; DEC-045, punto 2). `robots.txt` si ricontrolla una volta al giorno; una pagina HTML al suo posto non vale come regole, nemmeno una risposta senza regole servita come HTML o che comincia con un tag, e l'host si ferma |
| Originali | le risposte come arrivano, una per file, in `B Notizie/originali/notizie_<host>_<inizio>_<n>.<estensione>`, con `<n>` il numero della risposta di quell'host nella corsa, da 1: nessun file si sovrascrive; il registro di ogni corsa in `B Notizie/letture/notizie_<inizio>.json`, con le richieste, gli esiti e gli host fermati per host, e l'esito della lettura di ogni pagina salvata, anche quando non c'è niente di nuovo. `<inizio>` è l'ora UTC d'inizio, `YYYYMMDDTHHMMSSZ` |
| Costi | la forma comune della sezione 5, come nel canale A (sezione 7 A, «Costi»): un file per spesa in `B Notizie/costi/`, `costo_openai_<id>.json`. Una spesa è una quantità con il suo prezzo per una chiamata al modello in una corsa, e `<id>` unisce con `-` l'id dell'esecuzione di n8n, il passo (`schede` o `giudizio`), la chiave del record (riga «Identità») e, per un giudizio, il posto `n` della scheda e la chiave della lista dei candidati, come nella chiave con cui `news-group.js` salva il giudizio (`listKey`), poi il `modello` e `unita`: così due giudizi dello stesso record nella stessa corsa non hanno lo stesso id, e una spesa si conta una volta per il suo id. Vale perché una corsa manda ogni chiamata una volta sola: se il flusso riprova una chiamata nella stessa corsa, la PR che lo porta dà al nuovo tentativo un id suo. Campi: quelli di A, con `workstream` `B`, il `passo` e, al posto di `recording_ref`, `record_id`, l'URL canonico del record. Il modello, i suoi prezzi di listino e le `unita` li fissa e li scrive qui la PR che porta le chiamate (B-R2): finché non ci sono, il raggruppamento non chiama un modello |
| Misura GDELT | la misura di due settimane di DEC-039, punto 4: quanto GDELT mostra le testate chiuse di Roma e le tre pagine pilota. Non è una fonte del canale: le sue righe non entrano nel raggruppamento né nella pubblicazione, e B resta senza fonte `news_index` finché l'owner non sceglie sui numeri. **Si legge il servizio di ricerca gratuito di GDELT (DOC 2.0 API), non i file da 15 minuti, e per questo host un 429 chiude la corsa: sono le due scelte dell'owner di DEC-045** (19 e 20 novembre 2026), che supera in parte DEC-039, punto 4, solo nel modo di leggere GDELT. I numeri per cui i file non reggono su n8n sono in `workflows/README.md`, «La misura di GDELT». Le regole della sezione 6, controllate il 19 novembre 2026: `api.gdeltproject.org` non ha `robots.txt` (risponde 404), e un 404 o un 410 valgono come nessuna regola (RFC 9309, 2.3.1.3), come per i file letti nella prova di giugno; le condizioni d'uso di GDELT ammettono ogni uso, senza spesa, e chiedono di citare GDELT con un link quando i dati si usano o si ridistribuiscono. Lettura del builder: il 404 qui vale come nessuna regola, dove `news-collect.js` ferma l'host della raccolta; ogni altro 4xx di `robots.txt` lo ferma anche qui, e così una risposta servita come HTML che non ha regole. Le ricerche: una per pagina pilota, con la `search_queries` della pagina in `gazetteer/gazetteer.json`, sugli articoli in italiano; una per dominio per le testate chiuse che DEC-108 nomina, e per Abitare a Roma e Il Faro Online, le testate aperte della raccolta, che dicono quanta parte di una testata GDELT vede. Una ricerca per dominio usa `domain:`, che per il servizio prende ogni nome che finisce con il dominio: le sezioni di Roma di una testata, che sono suoi sottodomini, e anche altri siti, che si contano e non si tengono; Today.it, il cui dominio chiude i nomi di RomaToday e delle altre città della sua rete, si cerca con `domainis:`, il dominio esatto. Una richiesta parte un secondo prima della sua finestra, perché il servizio non dice se un istante sul bordo è dentro, e si tengono solo gli articoli della finestra. L'ordine delle ricerche gira di un posto ogni due ore, così quelle che una corsa interrotta lascia indietro vengono prima in un'altra. Ogni due ore, ai :37 delle ore dispari di Roma, mai vicino alle 5 UTC (`workflows/README.md`, «Atti Web»); una richiesta alla volta, 10 secondi prima di ciascuna, di più dove `robots.txt` chiede un `Crawl-delay`; `robots.txt` si ricontrolla una volta al giorno. La misura comincia il 19 novembre 2026 alle 21:00 UTC e finisce alla mezzanotte del 4 dicembre 2026 a Roma (23:00 UTC del 3). Ogni ricerca chiede la sua finestra, da dove è stata letta l'ultima volta (dall'inizio della misura, se non lo è mai stata) all'inizio del quarto d'ora che precede quello della corsa, mai oltre la fine della misura. Una finestra non letta resta da leggere; più lunga di un giorno, ne resta l'ultimo giorno, e la parte che resta fuori si scrive una volta nel registro. L'ultima finestra la chiede la corsa delle 01:37 del 4 dicembre; dalle 02:00 di Roma una corsa non chiede niente e non scrive niente, salvo la prima, che scrive `AVVISO_gdelt_fine_<inizio>.json` con le finestre rimaste non lette (se non si scrive, la riscrive la corsa dopo): allora il coordinatore spegne il flusso. L'ora di una riga è quella in cui GDELT ha visto l'articolo (`seendate`, UTC). Una riga tiene solo il link, il titolo, l'ora, il sito (`source_id`, sezione 2) e le ricerche che l'hanno trovata: mai il testo dell'articolo, e nessuna pagina di una testata si apre. Fermano l'host subito gli stessi segnali della riga «Raccolta», tranne uno, il 429: un 429, anche di `robots.txt`, chiude le richieste della sua corsa, e alla sesta corsa di fila con un 429 l'host si ferma, con l'avviso (DEC-045, punto 2). La serie comincia dalla prima corsa, quella del 19 novembre 2026 alle 23:28 UTC, che è la prima delle sei. Un errore del server o una richiesta senza risposta seguono la riga «Raccolta», contati per corsa: lasciano l'host non letto nel resto della corsa, e cinque corse di fila con uno lo fermano. Le corse si contano di fila: finché l'host non è fermo, ogni corsa senza un 429 rimette a zero il conto dei 429, anche una che non chiede niente, e ogni corsa senza un errore del server o una richiesta senza risposta rimette a zero il loro; da fermo, i due conti restano come sono fino alla ripartenza. Il blocco non si aggira. Un host fermo, per sei corse di fila con un 429, per cinque con un errore del server o per un altro segnale di blocco, resta fermo finché l'owner non dice di riaccenderlo; solo allora il coordinatore toglie la fermata e azzera i due conti, e mai da solo. File in `B Notizie/letture/`, scritti uno dopo l'altro: le righe, `gdelt_righe_<inizio>.json`, scritte anche vuote, perché ogni registro abbia le sue righe; il registro di ogni corsa, `gdelt_<inizio>.json`, con la versione del flusso, le richieste, gli esiti, i conteggi di ogni ricerca e, per una pagina, per testata, le risposte tagliate al massimo che il servizio dà; `AVVISO_gdelt_<inizio>.json` quando l'host si ferma in una corsa. Un nodo Drive che non scrive riprova, come nella raccolta, e poi la corsa va avanti, così n8n la chiude e ne salva i dati statici: le finestre e i conti di una corsa valgono solo se le sue righe e il suo registro sono scritti, il registro non si scrive senza le righe, una fermata vale subito, con i due conti che la accompagnano, e un file non scritto lo dicono il registro e l'avviso della corsa dopo. Un errore del flusso scrive `AVVISO_B_<ora>.json` (`staging_B_avviso`, che resta acceso). Gli avvisi li legge il coordinatore, che li porta all'owner. Spesa zero: nessuna chiamata a pagamento e nessun file in `costi/`. Lo applica `code-nodes/news-gdelt.js`, con i test in `tests/test_news_gdelt.js`, nel flusso `staging_B_gdelt_misura` |

### C · Eventi da Facebook (`fb_event`)

| Che cosa | Regola |
|---|---|
| File | il JSON canonico della specifica v2.5 (contratto canonico, `schema_version` 2.0): un file per evento, e un file solo per una serie (fase 3.4) |
| Nome del file | `canonical_file_name` della specifica, fase 2.1 |
| Cartella | `QN Hub / 30 Staging pilota 2026-11 / C Eventi/`, piatta come nella specifica |
| `content_id`, `source_hash` | specifica, fasi 2.1 e 2.2; `code-nodes/compute-source-hash.js` |
| Colonne della coda | `source_channel = fb_event`; le altre come in `docs/REVIEW_QUEUE.md` |
| Aggiunte del pilota | un oggetto `pilot` al primo livello del file, con `workstream` (`C`), `registro_id` quando c'è, `costo`, `source_title`, il nome dell'evento alla fonte (`event_name` dell'evento sorgente) su cui lavora la fusione dei doppioni (DEC-025, regola 1), e `first_written_at`, l'ora UTC della prima scrittura del file, che poi non cambia (regola 3). Le chiavi della specifica non cambiano |
| Verifica | `pilot.verifica` (sezione 2) ha `stato` e `passed`, sempre presenti; le altre chiavi sono quelle che dà la PR della verifica. `stato` è `verificato` solo se la verifica è passata e nessun codice che blocca ferma l'evento. Un evento fuso è verificato solo se lo sono anche la copia che comanda (`pilot.lead`) e quelle che gli hanno dato un campo (`pilot.filled_from`) |
| Che cosa esce | un evento verificato, attivo e senza un codice che blocca, che nessuno deve prima guardare (DEC-042, regola 1: nel dubbio va in coda). Nel pilota un `requires_review` lo tiene quindi fuori dalle pagine, mentre nel modello operativo della specifica non ferma la pubblicazione: per un elemento necessario ambiguo è DEC-015; per ogni altro segnale (per esempio `reactivated`, `occurrence_cancelled`) è una lettura provvisoria del coordinatore, che l'owner deve confermare. Fanno eccezione i casi in cui le sole ragioni sono un `reject_reason` con `blocks_publication: false` nel gazetteer o `duplicate_doubt`, perché due eventi pubblicati entrambi sono un difetto minore di uno nascosto (DEC-025, regola 4): scelta provvisoria, la domanda è aperta in DEC-053. I segnali che l'evento aveva già prima che la fusione chiedesse la revisione (`pilot.merge_review.flags`) e `merge_deferred`, che è un'attesa, non sono ragioni. Non esce finché ha `pilot.geo_recompute`, né finché ha `pilot.review_pending`, salvo quando le sole ragioni sono quelle due. Lo applica `tools/site/project_events.py` con la PR del sito: finché non è unita, la proiezione non guarda `verifica`, `requires_review` né `geo_recompute` |
| Eventi trovati leggendo una pagina Facebook del registro | non si scrivono in `C Eventi/`: arrivano all'owner come elenco (DEC-024, punto 3), e uno entra nel canale quando l'owner ne raccoglie l'indirizzo (DEC-102). Se un file viene lo stesso da lì (`source.discovery_strategy` = `registry_page`), `pilot.da_approvare` è `true`, porta un codice che blocca e `owner_url_required` in `quality.review_flags`, e non entra nelle pagine né nella fusione. `da_approvare` è `false` per un evento raccolto dall'owner. Se manca, il file non prova come è stato raccolto: per ora la fusione lo tratta come raccolto dall'owner, scelta provvisoria del coordinatore che l'owner deve confermare. Una lettura di pagina che riscrive un file senza il segno mette `true`, una raccolta dell'owner `false`. Non riguarda `web_event` |
| Originale | `pilot.originale` è il nome del file in `C Eventi/originali/` da cui viene l'ultima lettura che ha riscritto l'evento, o `null` |
| Fusione dei doppioni | con il canale `web_event`, qui sotto, «La fusione dei doppioni» |
| URL delle fonti | raccolti a mano (DEC-102) |
| Proiezione per il prototipo | `tools/site/project_events.py`, con i test in `tests/test_project_events.py` |

### C · Eventi dalle pagine web (`web_event`)

Il canale scrive elementi solo nelle corse in cui gira anche la fusione dei doppioni di DEC-025
(qui sotto, «La fusione dei doppioni»): senza la fusione lo stesso evento, arrivato anche da
Facebook o da un'altra fonte, comparirebbe due volte.

| Che cosa | Regola |
|---|---|
| Fonti | i siti del registro fonti (colonna `sito`) dei municipi del pilota. Prima di leggere un sito si controllano `robots.txt` e le condizioni d'uso (sezione 6), e l'esito si scrive con la data nella riga del registro. Un sito che non permette la lettura, o le cui regole non si riescono a leggere, non si legge |
| File | il JSON canonico della specifica v2.5, come per Facebook, con `source.type = "web_page"`: un file per evento, un file solo per una serie |
| Identità | `content_id`, nome del file e segnalazione li calcola `code-nodes/web-event-identity.js`, con i test in `tests/test_web_event_identity.js`. Se l'evento ha una pagina sua, l'identità viene dall'URL canonico di quella pagina; se compare solo in un elenco, dall'URL dell'elenco, dal giorno di inizio a Roma e dal titolo normalizzato, e il file porta `identity_from_listing` in `quality.review_flags` |
| `source_hash` | `code-nodes/compute-source-hash.js`, sui campi della fase 2.2 letti dalla pagina |
| Colonne della coda | `source_channel = web_event`; `source_id` è l'host del sito (sezione 2) |
| Aggiunte del pilota | lo stesso oggetto `pilot` di Facebook, con `source_title` il nome dell'evento letto sulla pagina (`event_name` dell'evento sorgente) e `first_written_at` |
| Cartella | `C Eventi/`, come per Facebook; le pagine lette restano in `C Eventi/originali/` |
| Proiezione per il prototipo | `tools/site/project_events.py`, la stessa dei file di Facebook |



### C · La fusione dei doppioni (DEC-025)

DEC-025 fissa le scelte: l'ordine delle fonti, i campi mancanti, l'identità e la prudenza.
Qui c'è il modo di applicarle; lo esegue `code-nodes/merge-duplicate-events.js`, su tutti gli
elementi della corsa insieme, e ogni regola ha un test in `tests/test_merge_duplicate_events.js`.
Un cambio che fa fondere da soli casi che oggi vanno in coda richiede una decisione dell'owner
(DEC-025, regola 4).

**Che cosa legge.** In `pilot`: `source_title`, il nome dell'evento alla fonte; `first_written_at`,
l'ora UTC della prima scrittura del file, che poi non cambia (i file scritti prima ricevono
l'ora di creazione del file su Drive); `review_pending`, che il flusso mette a `true` prima
della fusione quando l'elemento ha nella coda una riga non ancora decisa. Un file senza
`source_title` o senza `first_written_at` ferma la fusione con il suo `content_id`. Il `title`
dell'articolo non entra mai nel confronto.

Un file con `pilot.da_approvare` presente e diverso da `false` e `null`, o con
`source.discovery_strategy` = `registry_page`, resta fuori dal confronto: non dà campi né link,
non nasconde altri elementi e non ferma la fusione (DEC-024, punto 3). Un elemento che una corsa
precedente aveva legato a uno di questi perde i collegamenti e i campi presi dalla fusione, anche
con `review_pending`: è la sola eccezione per un elemento con `review_pending`.

**Lo stesso evento.** I criteri partono da quelli stretti del foglio di ottobre
(`tools/fonti/lavoro-2026-10/doppioni.py`, PR #21):
- titoli normalizzati: scomposizione Unicode NFKD, via i caratteri non ASCII, minuscole, ogni
  segno che non è lettera o cifra diventa spazio, via le parole di due lettere o meno e le
  parole vuote dello script;
- somiglianza: la maggiore fra la sovrapposizione delle parole (Jaccard) e il rapporto di
  `difflib.SequenceMatcher` sui titoli normalizzati. Il rapporto dipende dall'ordine dei due
  titoli: si prende il minore dei due ordini, così il risultato non dipende dall'arrivo e non
  è mai più largo di ottobre;
- identificativi corti: un numero di una o due cifre, un numero romano fino a C («XXV»,
  «XLVI», anche la forma additiva «XXXXV»), o una lettera sola, tranne le parole e le
  elisioni italiane con cui si confonderebbero (a, e, i, o, ci, li; c, d, l). Se due titoli,
  o due luoghi, non hanno gli stessi identificativi («Corso 1» e «Corso 2», «Sala A» e
  «Sala B») la coppia non si fonde;
- date: il giorno di inizio a Roma e, se la fine è data dalla fonte, il giorno di fine; due
  eventi sono compatibili se i loro intervalli si toccano;
- luoghi che coincidono: tutti e due noti, con almeno metà delle parole in comune (Jaccard
  almeno 0,5) e, se tutti e due hanno le coordinate, a non più di 1 km;
- si fondono da soli due eventi i cui luoghi coincidono, con gli stessi identificativi, con
  l'ora di inizio tutti e due e a non più di 60 minuti, e con somiglianza almeno 0,85 e date
  compatibili oppure almeno 0,72 e lo stesso giorno di inizio;
- vanno in coda senza fondersi: ogni altra coppia con somiglianza almeno 0,72 e date
  compatibili, per esempio la replica pomeridiana e quella serale; un evento senza data; una
  serie confrontata con qualunque altro evento; una coppia in cui un evento ha solo il giorno
  (la fonte lo segna con `start_time_unknown` in `quality.review_flags`); due titoli che
  normalizzati restano vuoti, lo stesso giorno, nello stesso luogo;
- un gruppo di tre o più elementi si fonde solo se ogni sua coppia è lo stesso evento,
  altrimenti va in coda tutto il gruppo.

Un gruppo si forma anche sulle coppie in coda, così una terza copia dubbia tiene in coda le
altre due. Una fonte senza grado nell'ordine di DEC-025 non si fonde mai: è un caso non
previsto e va in coda. Ogni elemento che va in coda per la fusione riceve `duplicate_doubt` in
`quality.review_flags` e `requires_review`.

**Corse ripetute.** I collegamenti (`duplicate_of`, `duplicates`, `lead`, `lead_url`) e i segnali
della fusione (`duplicate_suspected`, `duplicate_doubt`, `merge_deferred`,
`geo_verified_conflict`) si ricalcolano a ogni corsa: un collegamento non sopravvive al confronto
che l'ha creato. Lo stesso vale per i campi presi: quando la fusione riempie o sostituisce un
campo, conserva il valore proprio dell'elemento in `pilot.native` e quello che ha messo in
`pilot.derived`; la corsa dopo rimette il valore proprio solo se il campo vale ancora quello messo
dalla fusione (altrimenti l'ha riscritto la fonte dell'elemento, e resta); i campi che vanno
insieme (inizio e fine, latitudine e longitudine) si giudicano e si rimettono insieme, e riprende
i campi dalle fonti come sono allora, così un valore cambiato alla fonte arriva e un campo preso
da una coppia che non c'è più se ne va. Un elemento con `review_pending` non cambia («La coda»).
Quando è la fusione a mettere `requires_review`, segna in `pilot.merge_review` le ragioni che
c'erano in quel momento; la corsa dopo lo toglie solo se la ragione della fusione non c'è più e
nessun'altra fase ne ha aggiunta una. L'ordine di `first_written_at` si confronta come istante,
non come testo. `filled_from`, `native` e `derived` si riscrivono a ogni corsa della fusione. Una
lettura nuova della fonte (`canonical-event.js`) ne toglie le voci dei campi che la fonte dà e, se
il luogo è cambiato, quelle del luogo. `source_title` vuoto o fatto di soli spazi, o `first_written_at` che non è un
istante UTC vero (niente 30 febbraio), fermano la fusione.

**Chi comanda e chi resta.** Nel gruppo comanda la fonte di grado più alto (DEC-025, regola
1); a parità di grado comanda la pagina propria dell'evento rispetto a un elenco
(`identity_from_listing`), poi il `content_id` in ordine alfabetico. Resta l'elemento con la
`first_written_at` più vecchia; a parità, quello che comanda. L'elemento che resta riceve in
`pilot` `lead` (il `content_id` di chi comanda), `duplicates` e `filled_from`; ogni copia
riceve `duplicate_of` e `duplicate_suspected` in `quality.review_flags`, e non si pubblica da
sola (`tools/site/project_events.py`).

**I campi.** L'elemento che resta prende da chi comanda le date, il luogo, il link di prenotazione
e il nome alla fonte, e pubblica il link di chi comanda (`pilot.lead_url`, che la proiezione usa
al posto di `source.url`): l'elemento tiene il suo `content_id` e il suo `source`, che dice da
dove viene il file. Da Roma Today, anche quando comanda, si prendono solo nome, ora e link; un
campo che gli manca ancora lo prende dalla prima fonte successiva che lo ha, mai da Roma Today.
Inizio, fine e precisione della data si prendono sempre insieme da una fonte, e così latitudine e
longitudine. `pilot.filled_from` dice, per ogni campo preso così, il suo percorso e il
`content_id` da cui viene. La geografia non si copia: un luogo cambiato porta `geo_recompute`, il
luogo per cui la zona del file fu calcolata (`venue`, `address`, `latitude`, `longitude`), e il
gazetteer ricalcola zona e municipio. Lo toglie la fusione, se quel luogo torna o se una persona
ha verificato la zona, oppure chi scrive una zona nuova (`canonical-event.js`). Se però, dopo la
nuova lettura, una parte del luogo resta quella presa da una copia, il segno resta, con il luogo
letto alla fonte. Oggi nessun flusso
ricalcola la zona dopo la fusione: finché non c'è, un evento con il segno non esce. Una geografia
`human_verified` non prende prove del luogo né si ricalcola; se le prove del luogo di una
qualunque copia del gruppo sono diverse, l'elemento riceve `geo_verified_conflict` e va in coda.

**La coda.** La fusione non scrive nella coda, che si scrive solo in aggiunta
(`docs/REVIEW_QUEUE.md`). Per la fusione è in coda un elemento con `review_pending`, e anche uno
che una persona deve guardare per ragioni non della fusione: un codice che blocca,
`requires_review` con un segnale suo o senza una ragione scritta, o un `requires_review` che
manca. Un codice che segnala soltanto (`blocks_publication: false`), se è la sola ragione, non
tiene fermo il gruppo. Tenere fermo il gruppo anche senza `review_pending` è una scelta
provvisoria del coordinatore, che l'owner deve confermare. Un elemento con `review_pending` resta
com'è, campi e collegamenti compresi. Un elemento in coda per un'altra ragione, come gli altri
elementi del gruppo, perde invece a inizio corsa i collegamenti e i campi presi dalla fusione e
torna ai valori suoi. Un gruppo con un elemento in coda non si fonde: nessun campo si prende e
nessuna copia nuova si nasconde fino alla decisione, ogni elemento del gruppo riceve
`merge_deferred`, e la prima corsa dopo la decisione fonde il gruppo. Una riga che una copia ha
già in coda si decide `discard` con `fix_target = none`, perché l'evento vive nell'elemento che
resta.

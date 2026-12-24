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

**Quando il Municipio non si sa (DEC-054).** `municipality_candidates` sta in `geography`, e c'è solo quando
`municipality_code` è `null` perché la zona è a cavallo e niente dice quale; l'avviso
`municipality_undetermined` sta in `geo.warnings`. Nel file di un evento Facebook
`municipality_candidates` c'è sempre, `null` quando non serve. L'elemento non si ferma: resta sulla pagina
della sua zona, e le pagine delle altre zone non lo mostrano fra quelli del loro Municipio. I due posti li
ha scelti il
builder: PROVVISORIO (DEC-049, punto 5).
Nel file di un evento Facebook l'avviso sta in `quality.warnings` e segue la zona scritta nel file, anche
quando l'ha fissata una persona.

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
| `pubblicazione` | in `pilot`: se le regole del canale lasciano uscire l'elemento, `pubblicabile` `true` o `false`. È un dato diverso dalla verifica: su una pagina va solo un elemento verificato **e** pubblicabile. Nelle notizie dice solo che cosa permettono le fonti, e l'elemento esce se lo permette anche il raggruppamento (`groupingAllows`, sezione 7 B). Quell'esito oggi sta nella riga del fatto, nella Data table `staging_B_fatti` (`pubblicabile` e `motivo`); nel file dell'elemento va in `pilot.raggruppamento`, e finché il canale non scrive elementi nessuna notizia esce. Per le sedute vale DEC-052: che una persona ha ascoltato i minuti dubbi lo dice `code-nodes/sitting-listening.js` (sezione 7 A, «Ascolto»), ma nessun flusso lo porta ancora fino al fatto, e finché non lo porta, nessun fatto esce. Per gli atti la regola la porta la PR del canale. Finché il campo manca, l'elemento non esce. Gli eventi non hanno il campo: lo ricava la proiezione (sezione 7 C, «Che cosa esce») |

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
| `derivato` | la trascrizione, con lo strumento e la versione che l'hanno prodotta. Per un atto è `null`: il testo estratto dal suo originale sta in un file a parte (DEC-051; qui sotto, «Il testo di un originale») |
| `etichette` | le nostre etichette (zona, argomenti…), ciascuna con chi o che cosa l'ha messa |
| `costo` | come per gli elementi |

- **Correzione.** Niente si sovrascrive e niente si cancella. Una correzione è una versione
  nuova con lo stesso `archive_id`, la `versione` aumentata di uno e un campo `motivo`;
  vale la versione più alta. Una nuova lettura che trova lo stesso originale della versione
  più alta (lo stesso SHA-256 del file) non aggiunge versioni; un originale diverso ne
  aggiunge una, con il `motivo` «originale cambiato alla fonte».
- **Il file.** Un file JSON per versione, `D Storico/<radice>__v<versione>.json`, scritto una
  volta e mai riscritto; la versione più alta è quella che vale.
- **Il testo di un originale (DEC-051).** Il record cambia solo quando cambia la fonte o si corregge
  un errore. Il testo di un PDF di `originali/` sta in un file JSON a parte,
  `D Storico/testi/<radice>__<primi 16 caratteri dello SHA-256>__t<estrazione>.json`, scritto una
  volta e mai riscritto. Lo legano al record l'`archive_id`, il percorso `originale` e
  l'`originale_sha256`: un originale cambiato alla fonte ha il suo testo, e quello di prima resta.
  Il nodo è `code-nodes/archive-text.js`; il flusso è `staging_D_testo`, esportato spento
  (`workflows/README.md`). Quello che DEC-051 non dice (i nomi, quale testo vale, i limiti, i tentativi) è una scelta
  del builder: PROVVISORIO (DEC-049, punto 5).
  - **Che cosa dice.** `esito` è `testo`, `scansione` (nessuna pagina ha un testo proprio: servirebbe
    un OCR, che è una spesa e una scelta a parte) o `illeggibile` (i byte sono quelli dell'originale
    e lo strumento non li legge). Un file senza testo di solito lo dice anche nel nome,
    `__t<n>_scansione.json` o `__t<n>_illeggibile.json`, ma vale l'`esito` scritto dentro. Le pagine
    del `testo` sono divise da un salto pagina; `pagine_senza_testo` nomina quelle vuote, scansionate
    o con il solo piè di pagina, e `pagine_misure` dà di ogni pagina le lettere e la quota di
    caratteri leggibili. `esito`, `pagine_senza_testo` e `pagine_misure` valgono per le `regole`
    scritte nel file: chi li usa li ricalcola dal `testo` con `classify`, salvo per un `illeggibile`,
    che non ha testo.
  - **Quale vale.** `estrazione` parte da 1 e sale di uno, in «Inizio» del flusso, quando cambiano lo
    strumento o le regole con cui si pulisce una pagina: allora ogni originale si rilegge dal suo PDF,
    in un secondo file accanto al primo. Dei due vale il testo con l'estrazione più alta; una
    rilettura senza testo non supera un testo già scritto. Lo dice una funzione sola, `currentTexts`,
    e chi legge `testi/` prende i file da lì. Due file con lo stesso nome (due corse accavallate)
    dicono la stessa cosa, e basta il primo.
  - **Chi lo scrive.** `staging_D_testo`, con il nodo «Extract from File» di n8n, senza spesa e senza
    nessuna richiesta al portale, in corse che si tengono sotto i 300 secondi. Prende gli originali di
    un documento che ha un record e che nessuna corsa della stessa `estrazione`, o di una più alta, ha
    letto, quindi una corsa interrotta riprende da dove era.
  - **Quando non riesce.** Una lettura fallita (l'originale non si scarica, i byte non sono quelli del
    suo nome, la corsa ha un errore suo) lascia un segno senza testo,
    `<radice>__<16 caratteri>__t<n>_errore_<istante>.json`: quell'originale va in fondo alla fila, e
    dopo tre segni non si riprova più finché qualcuno non li sposta (`lasciati`). Un originale oltre i
    20 MB (`troppo_grandi`) o di cui Drive non dà la dimensione (`senza_dimensione`) non si apre. Il
    registro di ogni corsa, `letture/attiweb_testi_<inizio>.json`, senza testi, conta anche questi
    tre; quando non c'è niente da leggere si scrive solo se uno dei tre non è zero. La cartella tiene
    sempre `testi_LEGGIMI.json`: se l'elenco non lo dà, la corsa si ferma.
  - **Resta privato.** Il testo contiene nomi, come l'originale (DEC-033, regole 3 e 8). Le corse
    portano i testi, quindi n8n non salva i dati né delle corse riuscite, né delle fallite, né di
    quelle avviate a mano; un guasto lo dice l'avviso.
- **Copia di riserva.** Una volta alla settimana un job di copia duplica i record e gli
  originali dello storico; nessun altro workflow scrive in `D Storico/riserva/`. In staging è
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
  - **Testi.** I file di `testi/` non si copiano (DEC-051): si rifanno dagli originali, che sono
    nella riserva.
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
| Testi estratti dagli originali dello storico (DEC-051) | Drive, `D Storico/testi/` |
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
  li toglie. Scelta provvisoria del coordinatore, che l'owner deve confermare. Due canali tolgono di
  più, PROVVISORIO (DEC-049, punto 5): C il nome di un organizzatore che sembra una persona
  (`code-nodes/event-review.js`; i segni lasciati al suo posto li spiega al modello
  `prompts/EVENT_MARKS.md`), A i numeri civici che riconosce nella trascrizione
  (`docs/pilota/WORKSTREAM_A.md`, sezione 5). Nessuno dei due li trova tutti.

## 7. I canali aperti

Un canale si apre con una PR del coordinatore, che lo aggiunge qui. Un canale che non è in
questa sezione non scrive elementi (sezione 3).

### A · Amministrazione (`institutional`)

Il canale si apre a passi. Questa sezione fissa l'elemento, la sua identità, le fonti, la
raccolta, il testo, il confine della seduta, i fatti candidati e i costi. La geografia, le classi
editoriali, la scrittura degli elementi e la seconda verifica di DEC-015, che vale nel pilota
(DEC-042), arrivano con le PR successive. Finché non ci sono, il canale non scrive elementi: in
`A Amministrazione/` scrive solo le schede di `registrazioni/`, le risposte dell'elenco e il testo
della seduta aperta in `originali/`, i registri e i fatti candidati in `letture/` e le spese in
`costi/`. `temporanei/` tiene un testo intero solo finché non è fissato il confine della seduta.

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
| Confine della seduta | DEC-105 e DEC-036. Il testo intero di una registrazione, della piattaforma, di YouTube o nostro, sta solo in `temporanei/` (quello dei sottotitoli di YouTube passa prima dallo storage della corsa su Apify: riga «Testo») finché non sono fissati i minutaggi di apertura, sospensione, ripresa e chiusura; poi si cancella, e in `originali/` va solo il testo della seduta aperta. Si cancella anche quando la registrazione si ferma prima del confine: una registrazione scartata o in errore perde subito i suoi file di `temporanei/`, e una pulizia una volta al giorno cancella quelli di ogni registrazione che non sta facendo il testo (gli stati e la pulizia: `docs/pilota/WORKSTREAM_A.md`, sezione 4); ripartire a mano una registrazione fermata prima del confine rifà il testo dal principio. Gli atti che fanno da segno e la regola per una ripresa non dichiarata sono in `tools/sources-study/report2/SPECIFICA_NOMI_E_TERRITORIO.md`, sezione 2; da quale atto la seduta si apre o riprende quando nessuno lo dichiara, e quali registrazioni una persona ascolta, lo dice DEC-052. Il confine lo fissa `code-nodes/session-boundary.js`, senza un modello, dalle formule degli atti: un dubbio lascia fuori, e una richiesta di pausa è un dubbio. Quello che una persona ha ascoltato vale, in quel minuto, in tutto un tratto sentito in corso o in tutta la registrazione se l'ha ascoltata per intero, al posto di quello che il programma ha sentito, e il confine si rifà da lì (riga «Ascolto»). Nessun atto del programma toglie un secondo in cui una persona sente la seduta in corso. Un'apertura o una ripresa solo dedotta cade se dopo, senza una sosta dichiarata in mezzo, il programma ne sente una dichiarata; resta però il tratto dedotto in cui una persona ha sentito la seduta in corso, dal suo inizio, o da dove la persona ha sentito un inizio o una ripresa. Un silenzio in cui una persona sente la seduta in corso non la ferma; se invece ci sente un inizio o una ripresa, e non nel punto esatto in cui il silenzio comincia, fino a lì era ferma. Le altre letture del builder sono in `docs/pilota/WORKSTREAM_A.md`, sezione 5: PROVVISORIO (DEC-049, punto 5). Niente di ciò che sta fuori dalla seduta aperta entra in `letture/`, nei file di `costi/` o negli elementi: dei tratti fuori seduta si scrivono solo l'esistenza, il minutaggio e la durata (la stessa sezione). n8n non salva i dati delle esecuzioni riuscite dei flussi che toccano l'audio o i testi |
| File del testo | `<chiave>` è il nome della scheda della registrazione, `romatv__<guid>` o `youtube__<id>`. Il testo intero sta in `temporanei/`, `testo__<chiave>.json`. Quello della seduta aperta sta in `originali/`, `seduta__<chiave>.json`, `schema_version` `pilot-open-sitting-0.1`, con `recording_ref`, `organo`, `municipality_code`, `ora_riferimento_utc`, `durata_secondi` e `url` della scheda; `transcript_source` e `transcript_sha256` (riga `source_hash`); `parole`, quante sono; `confine`: lo stato iniziale e quello finale, gli atti con il loro minuto, i tratti aperti, i tratti fuori con minuti, durata e tipo, e i minuti `da_ascoltare`, ciascuno con `s`, `minuto`, `motivo` e, per un tratto lungo e per la fine, `fino`; se qualcuno ha ascoltato, anche `ascolto` e `programma` (riga «Ascolto»); `regole_confine`, la versione di `session-boundary.js` che l'ha tagliato; `testo`, con un segno di tempo almeno ogni dieci secondi di parlato. Questo file è il segno che il confine è fissato: una corsa che lo trova non lo rifà, e se le regole del confine cambiano la seduta si ritaglia prima di leggerla. Il registro di ogni corsa è `letture/testo_<ora UTC>.json`, senza parole della seduta. Li prepara `code-nodes/text-run.js`; il flusso, e i casi in cui un testo si chiede una seconda volta, sono in `docs/pilota/WORKSTREAM_A.md`, sezione 4 |
| Fatti candidati | `code-nodes/sitting-facts.js` fa leggere la seduta aperta a un modello e la fa rileggere a un secondo, che giudica ogni fatto. In `letture/`: `fatti__<chiave>.json`, la seduta letta e controllata; `lettura__<chiave>_<esecuzione>.json`, la prima lettura che aspetta il controllo; `lettura_tentativo__<chiave>_<esecuzione>.json`, scritto prima di aprire la seduta, al più tre; `lettura_errore__<chiave>_<esecuzione>.json`, il motivo di un tentativo fallito; `lettura_attesa__<chiave>_<esecuzione>.json`, una corsa che il servizio ha rifiutato con un 429: quel tentativo non conta. Se il credito è finito la corsa scrive anche `AVVISO_A_<ora UTC>_credito_openai.json`, con che cosa fare. Un file scritto prima dell'ultimo cambio della `seduta__` non conta. `schema_version` è lo `SCHEMA` del nodo. Un fatto ha `n`, `titolo`, `sintesi`, `luoghi`, `senza_luogo`, `evidenza`, `principale`, `minuto`, `tratto`, `tipo`, `qualita`, `nota`, `da_rivedere`, `stato`, `pubblicabile` e `verifica`, il giudizio del secondo modello; accanto ai fatti stanno gli `scartati`, gli `atti_esclusi`, gli `atti_non_elencati` e i minuti `da_ascoltare`. `verifica` ha anche `fase` e `tempo`, ciascuno con quello che dicono la `seduta` e la `frase` (titolo e sintesi); `minuto_giusto`, quando il principale è sbagliato e il modello dice l'altro; `altri_minuti`, dove si sentono i particolari in minuti che il fatto non ha. Il codice cambia un «confermato» in «dubbio» se il modello dà un motivo, se la frase dice altro dalla seduta («non si dice» non conta) o la risposta manca, o se un particolare dista più di 5 minuti da tutti quelli del fatto; «minuto sbagliato», da solo, è «dubbio» e mai «smentito». `fatti__` e `lettura__` hanno anche `riscrittura`, la seconda scrittura chiesta per i fatti scartati solo perché ripetono le parole della seduta: `chiesti`, `tenuti` ed `errore`, o `null` se non è stata chiesta o se la corsa si è interrotta mentre la chiedeva. Una corsa che chiede la seconda scrittura può lasciare due `lettura__` con lo stesso nome, anche quando quella fallisce: vale l'ultima creata. Sono parole nostre, mai il testo della seduta. `stato` è «bozza non verificata» finché la PR di A5 non porta la seconda verifica (DEC-042), e `pubblicabile` è sempre `false`: lo apre la PR che porta fin qui l'esito dell'ascolto (`pubblicazione`, sezione 2). `tratto.inizio` dice anche se l'apertura o la ripresa l'ha ascoltata una persona. Un `da_rivedere` vuoto non vuol dire che non c'è un nome. Per questo in staging una persona legge ogni fatto: PROVVISORIO (DEC-049, punto 5), perché la regola in vigore non chiede di guardare ogni contenuto (DEC-015). Le scelte del nodo e i loro limiti sono in `docs/pilota/WORKSTREAM_A.md`, sezione 5: PROVVISORIO (DEC-049, punto 5) |
| Ascolto | DEC-052, domanda 3: delle prime 20 registrazioni una persona ascolta i minuti `da_ascoltare`, e quattro (la 1, la 6, la 11 e la 16) per intero. `code-nodes/sitting-listening.js` prepara la tabella, senza il testo della seduta: una riga per domanda, più quelle che chi ascolta aggiunge a mano. Dalle risposte ricava i segni, che `session-boundary.js` legge, e dice di ogni registrazione se è `libera`, cioè ritagliata con tutte le risposte e con le regole di oggi, con un testo che copre tutti i tratti aperti, e senza più niente da ascoltare o da correggere. Una riga aggiunta a mano ferma il nodo se è incompleta, se non si legge o se ne contraddice un'altra aggiunta a mano. Una risposta a una domanda, se è incompleta, incoerente o diversa da un'altra sullo stesso minuto o tratto, non lo ferma: resta nella tabella, con quella che la contraddice. Finché è da correggere non diventa un segno, e `da_correggere`, nell'uscita del nodo, dice i minuti; corretta, resta nella tabella finché il confine non l'ha. Un minuto `FERMA` dentro un tratto detto `IN CORSO` ferma invece `session-boundary.js`, salvo quando la sosta arriva in un giro dopo: allora prende il posto del segno del tratto. Che manca del testo il nodo lo vede solo da un vuoto di più di 30 secondi prima della prima riga di un tratto aperto, o di più di 135 dopo; una registrazione così non entra nemmeno nella misura. Gli sembra un vuoto anche un silenzio lungo che una persona dice in corso: finché il flusso che ritaglia non scrive quali tratti copriva il testo, quella registrazione non è `libera`. Un inizio o una ripresa sentiti quando la seduta risulta aperta già da più di 30 secondi lasciano una domanda in più. Dopo la ventesima nessuna è libera finché l'owner non ha visto la misura e detto che è buona. `libera` non rende pubblicabile un fatto. Nella `seduta__`, in `confine`: `ascolto`, un segno per ogni risposta buona, con `minuto`, `risposta` (`IN CORSO` o `FERMA`), `sentito`, `quanto` (`minuto`, `tratto` o `intero`), `fino` per un tratto, `chi`, che è un ruolo e mai un nome, `quando`, `motivo`, che cosa aveva chiesto lì il programma, o `null`, e `come_il_programma`, `true` o `false`, per un tratto `true` solo se il programma dice lo stesso in ogni sua parte, `null` per una registrazione intera; `programma`, i tratti che il programma avrebbe aperto da solo. Nessun flusso usa ancora il nodo né porta i segni. Le scelte sono in `docs/pilota/WORKSTREAM_A.md`, sezione 5, «L'ascolto»: PROVVISORIO (DEC-049, punto 5) |
| Costi | la forma comune della sezione 5: un file per spesa in `costi/`, `costo_openai_<id>.json`, con `<id>` = l'id dell'esecuzione di n8n, la chiave della registrazione (riga Identità), il `modello` e `unita`, uniti da `-`, perché nella stessa corsa due modelli possono dare la stessa `unita`; una spesa si conta una volta per il suo id. Campi: `date_utc`, `workstream` (`A`), `servizio` (`openai`), `modello`, `unita`, `quantita`, `prezzo_usd`, `usd`, `recording_ref` e l'id dell'esecuzione (`execution_id`). Una spesa è una quantità con il suo prezzo, per una registrazione in una corsa, e `unita` dice quale: `gpt-4o-mini-transcribe` ne dà due, `token_audio_entrata` e `token_testo_uscita` (tre con `token_testo_entrata`, se si manda un testo di guida); `whisper-1` una, `secondi_audio`; i due modelli dei fatti candidati (riga «Fatti candidati») ne danno due, `token_testo_entrata` e `token_testo_uscita`, a ogni chiamata; una chiamata rifiutata non ha un file; le due spese della seconda scrittura hanno `-riscrittura` in fondo all'id, perché nella stessa corsa lo stesso modello è chiamato due volte. OpenAI non dichiara la spesa di una richiesta, solo l'uso (token o secondi): `usd` è l'uso per il prezzo di listino di una unità, scritto in `prezzo_usd`, una stima; senza una chiave di amministrazione la spesa vera non si legge. Prezzi di listino: `gpt-4o-mini-transcribe` 3,00 $ per milione di token audio in entrata, 1,25 di testo in entrata e 5,00 di testo in uscita, quelli della prova T1 (`tools/sources-study/session_b/STATO.md`, sezione 35); `whisper-1` 0,006 $ al minuto, sui secondi fatturati; per milione di token di testo, in entrata e in uscita, `gpt-6.1-terra` 1,00 e 5,00 $ e `gpt-6.2-sol` 2,00 e 10,00 $, come in `sitting-facts.js`, da rileggere sulla pagina del fornitore. Se il listino cambia, si corregge qui e nel nodo. La spesa resta in dollari, come la addebita OpenAI; la conversione in euro si fa sul totale del mese (sezione 5, DEC-035). Le corse di Apify per YouTube, per l'elenco, per l'audio o per i sottotitoli di ultima riserva, hanno un file per corsa, `costo_apify_<run_id>.json`, nella forma del canale C (sezione 5; `code-nodes/apify-run.js`), con `workstream` `A`, il `recording_ref` quando la corsa è di un video, e la spesa che la corsa dichiara, in dollari, nel campo `usd` (DEC-035); per l'elenco `unita` è `video_elencati` e `quantita` sono i video del dataset di una corsa riuscita, `null` per una corsa che non è riuscita (A2, `code-nodes/youtube-list.js`); per l'audio e i sottotitoli `unita` e `quantita` li fissa la PR del testo (A3), dopo la scelta degli Actor; anche una corsa fallita ha il suo file |
| Proiezione per il prototipo | nessuna per ora: arriva con la PR che scrive gli elementi |

### B · Notizie (`news`)

Il canale si apre a passi. Questa sezione fissa l'elemento, la sua identità, la raccolta, che
cosa permettono le fonti di un fatto e dove scrive il raggruppamento dei record in fatti, che è
in costruzione (riga «Raggruppamento»), e la misura dell'indice delle testate chiuse (riga
«Misura GDELT»). La scrittura in parole nostre e la seconda
verifica (DEC-108) le fa `code-nodes/news-item.js` (riga «Voce»); la geografia e il filtro editoriale
arrivano con le PR successive. Finché non ci sono, il canale non scrive elementi: la raccolta salva gli originali e le sue letture (riga
«Originali»), il raggruppamento scrive solo dove dice la sua riga, e le voci di prova stanno in
`B Notizie/prove/voci/` (riga «Voce»).

| Che cosa | Regola |
|---|---|
| Elemento | il fatto, non l'articolo della fonte: lo stesso fatto da più fonti è un elemento solo (sezione 2). Un comunicato di riepilogo dà un elemento per fatto (DEC-034, R-C01): l'identità ha il posto per il numero del fatto |
| File | un JSON per fatto in `B Notizie/`, `roma__nws__<chiave>[-f<n>].json`. Le chiavi di primo livello sono quelle degli eventi, con `news` al posto di `event`: `schema_version` (`pilot-news-0.1`), `content_id`, `content_type` e `stream` (`news`), `source`, `news`, `geography`, `editorial`, `quality`, `lifecycle`, `pilot` |
| Identità | `content_id` = `qn:roma:nws:<chiave>`, con la chiave dai primi 16 caratteri dello SHA-256 dell'URL canonico del record che ha aperto il fatto, con le regole di `web-event-identity.js`. Se quel record contiene più fatti, si aggiunge `-f<n>`, con `n` il posto del fatto nel record (un intero da 1), fissato alla prima divisione. La calcola `code-nodes/news-identity.js`, con i test in `tests/test_news_identity.js` |
| `source_hash` | lo SHA-256 di titolo, testo, ora di pubblicazione e luogo dichiarato del record che ha aperto il fatto, normalizzati (`news-identity.js`). Se la fonte dà solo il giorno, l'ora è il giorno, con `date_precision: day` |
| Capofila | quella di DEC-034, R-C02. La sceglie `code-nodes/news-fact.js` fra i record del fatto, in ordine di pubblicazione: per giorno di Roma; nello stesso giorno prima i record con l'ora, in ordine di ora, poi quelli che hanno il solo giorno (DEC-041); un record senza data viene dopo tutti gli altri, e a parità vale l'ordine di arrivo. Il giorno solo lo dà la Questura: lo legge `news-parse.js` dall'elenco, senza chiedere altro alla fonte; una voce senza giorno resta senza data, e il registro della raccolta ne scrive il numero (`undated`). I record raccolti prima restano senza. Un fatto visto solo su testate chiuse non ha capofila. Il `source_hash` si calcola sul record che ha aperto il fatto |
| Colonne della coda | `block = news`; `source_channel` è `news_official` (Questura, Carabinieri), `news_press` (testata aperta) o `news_index` (solo titolo, link e ora di una testata chiusa, da un indice terzo) |
| Pubblicabile | lo decidono DEC-108 e, per la soglia della stampa in cronaca, DEC-046, punti 1 e 3 (le notizie che non sono cronaca: DEC-050); come si contano gli editori lo dicono DEC-046, punto 1, e R-C02 (`docs/sources/CRONACA_PROCESSO_2026-10.md`, sezione 3). Lo applica `code-nodes/news-fact.js`, con i test in `tests/test_news_fact.js`. Ogni fatto ha una categoria: `ufficiale`, `stampa_tre_fonti` (la stampa che raggiunge la soglia di DEC-046), `stampa_due_fonti` (almeno due editori e una testata aperta, sotto la soglia: nella prova di giugno si pubblicava, ora no), `stampa_una_fonte`, `chiuse_due_fonti` o `chiuse_una_fonte`; tranne `stampa_tre_fonti` sono i nomi della prova di giugno. Si pubblicano solo le prime due. Due letture del builder, che l'owner deve ancora confermare (DEC-049, punto 2): per la soglia ogni editore deve avere una testata sua, quindi una testata con il suo articolo e un lancio d'agenzia ne vale uno, anche se `editori` li elenca tutti e due; il lancio di un'agenzia che DEC-108 legge solo come metadati può contare fra gli editori, ma non è un testo da cui scrivere. Le fonti ufficiali non sono editori; per le testate dello stesso gruppo e le riprese d'agenzia valgono le stesse due regole, e l'elenco dei gruppi sta in `news-fact.js`. Nel file, in `pilot`: le `attribuzioni` (sezione 2), una per fonte con il suo primo record, testate chiuse comprese (DEC-108: contano e si linkano); `pubblicazione`, con categoria, pubblicabile, editori e capofila. Un fatto che il raggruppamento ha lasciato in dubbio (`in_dubbio`) non si pubblica, qualunque sia la sua categoria (DEC-039, punto 3); nemmeno un fatto unito a un altro (`unito`: `docs/pilota/B_RAGGRUPPAMENTO.md`, sezione 5, «Due fatti che diventano uno»), e nel pilota nessuno scioglie i dubbi, quindi nessun fatto lo diventa. Lo applica `groupingAllows` di `code-nodes/news-group.js`, sopra a `news-fact.js`, e i dubbi di un giorno li elenca `doubtsOfDay` (riga «Raggruppamento»). La stessa funzione tiene fermo, con il suo motivo, anche un fatto con le fonti giuste, per quello che dicono le sue schede: i motivi e il loro ordine sono in `docs/pilota/B_RAGGRUPPAMENTO.md`, sezione 3. Per il fatto minore valgono DEC-055, domanda 4, e DEC-060. Un fatto in parte fuori Roma resta fermo finché il controllo geografico non è nel flusso (DEC-055, domanda 5). Quel controllo oggi manca: che un fatto sia nel Comune lo dice solo il modello. Quindi `pubblicabile` a `si` nella riga di un fatto non dice che il luogo è verificato. Non è nemmeno la seconda verifica di DEC-042, e non dice che ogni sintesi del fatto è pulita: ne basta una. Niente si pubblica finché il canale non scrive elementi (apertura di questa sezione) |
| Raggruppamento | quali record raccontano lo stesso fatto. Il progetto è `docs/pilota/B_RAGGRUPPAMENTO.md`, le scelte dell'owner sono in DEC-039, in DEC-040, in DEC-043 e in DEC-055: la regola che unisce due articoli e quella per la lista tagliata (domande 1 e 2) sono nel codice. Il raggruppamento non va in esercizio prima del traguardo della domanda 3. I passi del codice (la preparazione dei record, i candidati, la verifica e il posto di ogni scheda) e il controllo delle risposte del modello li fa `code-nodes/news-group.js`, con i test in `tests/test_news_group.js`. Il nodo e i test sono quelli di B-R1 (`docs/pilota/B_RAGGRUPPAMENTO.md`, sezione 9), unita con le PR #61, #63 e #66. Di B-R2 sono i due prompt, `prompts/NOTIZIE_SCHEDA.md` e `prompts/NOTIZIE_CONFRONTO.md`, il flusso `staging_B_raggruppamento` (`workflows/README.md`) e `code-nodes/news-model.js`, l'unico posto con il nome del modello, le sue impostazioni e i suoi prezzi. La forma delle schede e dei giudizi, la riga di un fatto e le chiavi delle risposte salvate sono quelle che il nodo controlla: i prompt e il flusso le prendono da lì. Una scheda `non_cronaca` porta anche il `tema` (DEC-050, punto 1). Di un testo lungo il modello legge solo l'inizio (`MAX_TESTO` e `MAX_TESTO_ELENCO` in `news-model.js`) e la riga lo dice, `testo_tagliato`; un record la cui voce non è più nella pagina si chiede con il solo titolo, `senza_testo`: PROVVISORIO (DEC-049, punto 5). Gli elenchi di `case_status` e di `persone` e le famiglie di tipo sono proposte del builder, dette come tali nel nodo: la prova in staging vede le fusioni e i dubbi che le famiglie danno, non le coppie che tengono lontane (progetto, sezione 8, punto 5); i due elenchi li fissano le PR del filtro e della coda, che li usano, e la PR che cambia un elenco dice che cosa succede alle schede già salvate. I nomi sono quelli degli eventi («La fusione dei doppioni»), e B usa solo questi tre: i segnali `duplicate_doubt` e `requires_review` per un fatto in dubbio, il collegamento `duplicate_of` per un fatto unito a un altro. Che cosa ne segue in B lo dice DEC-039, punto 3, non la fusione degli eventi: nel pilota un fatto in dubbio non si pubblica (riga «Pubblicabile») e sta nell'elenco del giorno, non nella coda, che arriva con la decisione di quel punto. Finché il canale non scrive elementi il raggruppamento scrive solo nelle Data table `staging_B_schede` e `staging_B_fatti`, e nella prova anche in `staging_B_fatti_confronto` per la regola di confronto, da cui non si pubblica niente (sezione 3; progetto, sezione 8), i rapporti delle prove in `B Notizie/prove/` e le spese in `B Notizie/costi/` (riga «Costi»). Le prime due tabelle tengono anche una riga di servizio ciascuna, che non è né una scheda né un fatto: `lettura` in `staging_B_schede` e `corsa` in `staging_B_fatti` (progetto, sezione 6). Un luogo di livello `via`, `luogo` o `quartiere` che nel testo compare solo come nome di un ufficio di polizia, Carabinieri, Polizia locale, Guardia di finanza o Vigili del fuoco non sta in `luoghi`, salvo che il testo dica che il fatto è avvenuto lì («davanti a», «contro» …): sta in `luoghi_di_ufficio` della scheda, un campo che c'è solo quando serve, e non vale per unire, per la zona né fra i luoghi della voce. Gli elenchi di parole sono del builder: PROVVISORIO (DEC-049, punto 5). Quando cambia la regola che unisce, si svuotano le due tabelle dei fatti, tranne la riga `corsa`, e mai `staging_B_schede` (`workflows/README.md`, «`versione`») |
| Fonti al 10 novembre 2026 | ufficiali: l'elenco dei comunicati della Questura di Roma e quello dei Carabinieri (le pagine di elenco: il feed dei Carabinieri è escluso da `robots.txt`). Testate aperte: Abitare a Roma e Il Faro Online, dai loro feed. Una testata aperta trovata per un singolo fatto (DEC-046, punto 2) non entra in questo elenco. Il sito del Comune oggi rinvia `robots.txt` alla pagina di accesso: non si legge finché il rinvio resta (sezione 6) |
| Raccolta | ogni ora; una richiesta alla volta, almeno 5 secondi fra due, di più dove `robots.txt` chiede un `Crawl-delay`. Si legge la prima pagina dell'elenco o del feed. Poi, per la Questura, i Carabinieri e Abitare a Roma, la pagina di ogni record nuovo (DEC-039, punto 1), con le stesse regole: una richiesta alla volta, le stesse pause, `robots.txt`, gli stessi segnali di blocco. Le regole di `robots.txt` del giorno valgono per il percorso di ogni pagina: una pagina che escludono non si chiede. La pagina si salva come le altre risposte (riga «Originali»). Un record la cui pagina non si è salvata resta da chiedere nelle corse dopo: oggi `news-parse.js` non rilegge un URL già visto, quindi come resta da chiedere, per quante corse, se il raggruppamento aspetta quella pagina prima di fare le schede del record, e che cosa valgono per una pagina un 404 e un rinvio dentro lo stesso host li fissa la PR di B che porta questa lettura in `code-nodes/news-collect.js`, con i test. Prima di accendere la lettura quella PR controlla `robots.txt` e le condizioni d'uso anche per le pagine, non solo per l'elenco o il feed (sezione 6), e aggiorna con l'esito e la data la riga «Fonti al 10 novembre 2026»; finché non è unita si legge solo la prima pagina dell'elenco o del feed. Per la pagina di una testata trovata per un singolo fatto (DEC-046, punto 2) valgono le stesse regole di lettura: una richiesta alla volta, le pause, i segnali di blocco. Al posto delle condizioni d'uso c'è il controllo automatico di quel punto, la riga «Fonti al 10 novembre 2026» non cambia, e le richieste in più le dichiara la PR di B che la porta. Un host si ferma al primo 401, 403 o 429, captcha, pagina di accesso, rinvio verso un altro host o pagina di blocco servita con 200. Il blocco non si aggira; si avvisa il coordinatore. Un errore del server o una richiesta senza risposta lasciano l'host non letto in quella corsa; cinque di fila lo fermano, con l'avviso. Un host fermato così, e solo così, si riprova una volta al giorno (DEC-047). Lettura del builder (`code-nodes/news-collect.js`, T-B-RC; le letture sono elencate in DEC-047): ogni altra fermata, per un segnale di blocco o per il `robots.txt` dell'host, non si riprova mai da sola: l'host riparte solo quando l'owner lo dice, come nel canale A e nella misura GDELT, e la fermata la toglie allora il coordinatore (`workflows/README.md`, «La raccolta delle notizie»). La riprova è della prima corsa di ogni giorno di Roma dopo quello della fermata, cioè quella delle 00:07, ed è una sola richiesta di `robots.txt` e, se le regole permettono la pagina, una della pagina, con le pause di sempre; se la pagina risponde, anche con un errore che non è del server, l'host riparte e il registro lo dice; se `robots.txt` è spostato dentro l'host, o `robots.txt` o la pagina danno ancora un errore del server o nessuna risposta, l'host resta fermo fino al giorno dopo, senza un altro avviso: l'avviso è uno solo, quello del giorno della fermata, e il registro di ogni corsa dice da quando l'host è fermo e come riparte; un segnale di blocco nella riprova lo ferma finché l'owner non dice altrimenti, con l'avviso. La misura GDELT non segue questa regola (riga «Misura GDELT»; DEC-045, punto 2). `robots.txt` si ricontrolla una volta al giorno; una pagina HTML al suo posto non vale come regole, nemmeno una risposta senza regole servita come HTML o che comincia con un tag, e l'host si ferma |
| Originali | le risposte come arrivano, una per file, in `B Notizie/originali/notizie_<host>_<inizio>_<n>.<estensione>`, con `<n>` il numero della risposta di quell'host nella corsa, da 1: nessun file si sovrascrive; il registro di ogni corsa in `B Notizie/letture/notizie_<inizio>.json`, con le richieste, gli esiti e gli host fermati per host, e l'esito della lettura di ogni pagina salvata, anche quando non c'è niente di nuovo. `<inizio>` è l'ora UTC d'inizio, `YYYYMMDDTHHMMSSZ` |
| Voce | da un fatto al suo elemento: `code-nodes/news-item.js`, con i test in `tests/test_news_item.js` e i prompt `prompts/NOTIZIE_VOCE.md` e `prompts/NOTIZIE_VERIFICA.md`. Entra solo un fatto che `news-fact.js` e `groupingAllows` dicono pubblicabile. Esce `esito`, con tutti i `motivi`: `scartata` (nessun elemento), `da_rivedere`, che può non avere un elemento, o `pronta`. `pronta` dice soltanto che il codice non ha trovato parole dei suoi elenchi, che sono parziali, e che il secondo modello ha risposto `si` a tutto: la voce resta una bozza che una persona legge. Nessun esito pubblica: finché mancano geografia e filtro l'elemento ha `reject_reason` `zone_unknown`, `requires_review` `true` e `pilot.verifica.stato` `bozza non verificata`, e `quality.missing_fields` dice che cosa manca. `pilot.verifica.passed` da solo non basta per pubblicare, perché resta `true` anche quando il codice ha visto un nome: serve almeno `pilot.esito` `pronta`, cioè `quality.review_flags` vuoto (DEC-042, regola 1). In `news`: `title`, `text`, `fact_day` (`null` se le fonti non lo dicono o non concordano), `places`, `kind`, `update` (il seguito più recente) e `case_status` (`null`: lo decide la PR della coda). In `pilot`, oltre a quello che dice la riga «Pubblicabile»: `esito`; `raggruppamento`, la risposta di `groupingAllows`; `nomi`, sempre vuoto; `scrittura` (`modello`, `prompt`, `scritta_il`, `impronta_fonti`, `fonti`); `verifica`, con `stato`, `passed`, `modello`, `prompt`, `checks`, `flags`, `errore`, `of` (l'impronta di voce e fonti su cui il verdetto vale) e `verificata_il`. `prompt` è il codice del testo, come in `prompts/CHANGELOG.md`. Un testo scartato non si salva: resta il motivo. Un fatto con `fatto_minore` `true`, o di cui una scheda non lo dice, lo ferma già `groupingAllows` (DEC-055, domanda 4, e DEC-060). Il nodo lo ricontrolla e non fa l'elemento: `scartata` nel primo caso, `da_rivedere` con il motivo `fatto_minore_non_detto` nel secondo, che nel pilota nessuno riguarda. Un fatto con `luoghi_di_ufficio` è `da_rivedere`, con il segno `luogo_di_ufficio`, e se il nostro testo usa quel nome ha anche `luogo_non_del_fatto`. Il flusso è `staging_B_voce`, esportato spento (`workflows/README.md`, «La voce delle notizie»): lo avvia una persona, e scrive solo in `B Notizie/prove/voci/` e, per le spese, in `costi/` |
| Costi | la forma comune della sezione 5, come nel canale A (sezione 7 A, «Costi»): un file per spesa in `B Notizie/costi/`, `costo_openai_<id>.json`. Una spesa è una quantità con il suo prezzo per tutte le chiamate di un passo in una corsa, e `<id>` unisce con `-` l'id dell'esecuzione di n8n, il passo (`schede` o `giudizio`), il `modello` e `unita`: una spesa si conta una volta per il suo id. Campi: quelli di A, con `workstream` `B`, il `passo` e, al posto di `recording_ref`, `chiamate`, quante sono. Le chiamate salvate di una corsa interrotta le scrive la corsa dopo, con l'id di quella che le ha pagate; quelle pagate e non ancora salvate non sono in nessun file (`workflows/README.md`, «Il raggruppamento delle notizie»). Le chiamate che non dicono quanto hanno usato hanno un file loro, che finisce in `-uso_ignoto`, con `unita`, `quantita` e `usd` `null` e il loro numero. Prezzi di listino di `gpt-6-luna`, in dollari per milione di token, come in `news-model.js`: `token_testo_entrata` 0,10; `token_testo_entrata_cache` 0,01; `token_testo_scrittura_cache` 0,125, preso da listini di altri siti e da rileggere sulla pagina del fornitore; `token_testo_uscita` 0,50, ragionamento compreso. Se il listino cambia, si corregge qui e nel nodo. Anche ogni chiamata della voce (riga «Voce») ha un file per spesa: il `passo` è `scrittura` o `verifica`, c'è il `content_id` al posto di `chiamate`, e nell'`<id>` la chiave del fatto, con il suo `-f<n>`, sta fra il passo e il modello; se la chiamata non dice quanto ha usato, `quantita` e `usd` sono `null`. I modelli sono quelli dei fatti candidati del canale A, con gli stessi prezzi (sezione 7 A, «Costi»; `MODELS` in `news-item.js`): `gpt-6.1-terra` scrive, `gpt-6.2-sol` verifica |
| Misura GDELT | la misura di due settimane di DEC-039, punto 4: quanto GDELT mostra le testate chiuse di Roma e le tre pagine pilota. Non è una fonte del canale: le sue righe non entrano nel raggruppamento né nella pubblicazione, e B resta senza fonte `news_index` finché l'owner non sceglie sui numeri. **Si legge il servizio di ricerca gratuito di GDELT (DOC 2.0 API), non i file da 15 minuti, e per questo host un 429 chiude la corsa: sono le due scelte dell'owner di DEC-045** (19 e 20 novembre 2026), che supera in parte DEC-039, punto 4, solo nel modo di leggere GDELT. I numeri per cui i file non reggono su n8n sono in `workflows/README.md`, «La misura di GDELT». Le regole della sezione 6, controllate il 19 novembre 2026: `api.gdeltproject.org` non ha `robots.txt` (risponde 404), e un 404 o un 410 valgono come nessuna regola (RFC 9309, 2.3.1.3), come per i file letti nella prova di giugno; le condizioni d'uso di GDELT ammettono ogni uso, senza spesa, e chiedono di citare GDELT con un link quando i dati si usano o si ridistribuiscono. Lettura del builder: il 404 qui vale come nessuna regola, dove `news-collect.js` ferma l'host della raccolta; ogni altro 4xx di `robots.txt` lo ferma anche qui, e così una risposta servita come HTML che non ha regole. Le ricerche: una per pagina pilota, con la `search_queries` della pagina in `gazetteer/gazetteer.json`, sugli articoli in italiano; una per dominio per le testate chiuse che DEC-108 nomina, e per Abitare a Roma e Il Faro Online, le testate aperte della raccolta, che dicono quanta parte di una testata GDELT vede. Una ricerca per dominio usa `domain:`, che per il servizio prende ogni nome che finisce con il dominio: le sezioni di Roma di una testata, che sono suoi sottodomini, e anche altri siti, che si contano e non si tengono; Today.it, il cui dominio chiude i nomi di RomaToday e delle altre città della sua rete, si cerca con `domainis:`, il dominio esatto. Una richiesta parte un secondo prima della sua finestra, perché il servizio non dice se un istante sul bordo è dentro, e si tengono solo gli articoli della finestra. L'ordine delle ricerche gira di un posto ogni due ore, così quelle che una corsa interrotta lascia indietro vengono prima in un'altra. Ogni due ore, ai :37 delle ore dispari di Roma, mai vicino alle 5 UTC (`workflows/README.md`, «Atti Web»); una richiesta alla volta, 10 secondi prima di ciascuna, di più dove `robots.txt` chiede un `Crawl-delay`; `robots.txt` si ricontrolla una volta al giorno. La misura comincia il 19 novembre 2026 alle 21:00 UTC e finisce alla mezzanotte del 4 dicembre 2026 a Roma (23:00 UTC del 3). Ogni ricerca chiede la sua finestra, da dove è stata letta l'ultima volta (dall'inizio della misura, se non lo è mai stata) all'inizio del quarto d'ora che precede quello della corsa, mai oltre la fine della misura. Una finestra non letta resta da leggere; più lunga di un giorno, ne resta l'ultimo giorno, e la parte che resta fuori si scrive una volta nel registro. L'ultima finestra la chiede la corsa delle 01:37 del 4 dicembre; dalle 02:00 di Roma una corsa non chiede niente e non scrive niente, salvo la prima, che scrive `AVVISO_gdelt_fine_<inizio>.json` con le finestre rimaste non lette (se non si scrive, la riscrive la corsa dopo): allora il coordinatore spegne il flusso. L'ora di una riga è quella in cui GDELT ha visto l'articolo (`seendate`, UTC). Una riga tiene solo il link, il titolo, l'ora, il sito (`source_id`, sezione 2) e le ricerche che l'hanno trovata: mai il testo dell'articolo, e nessuna pagina di una testata si apre. Fermano l'host subito gli stessi segnali della riga «Raccolta», tranne uno, il 429: un 429, anche di `robots.txt`, chiude le richieste della sua corsa, e alla sesta corsa di fila con un 429 l'host si ferma, con l'avviso (DEC-045, punto 2). La serie comincia dalla prima corsa, quella del 19 novembre 2026 alle 23:28 UTC, che è la prima delle sei. Un errore del server o una richiesta senza risposta seguono la riga «Raccolta», contati per corsa: lasciano l'host non letto nel resto della corsa, e cinque corse di fila con uno lo fermano. Le corse si contano di fila: finché l'host non è fermo, ogni corsa senza un 429 rimette a zero il conto dei 429, anche una che non chiede niente, e ogni corsa senza un errore del server o una richiesta senza risposta rimette a zero il loro; da fermo, i due conti restano come sono fino alla ripartenza. Il blocco non si aggira. Un host fermo, per sei corse di fila con un 429, per cinque con un errore del server o per un altro segnale di blocco, resta fermo finché l'owner non dice di riaccenderlo; solo allora il coordinatore toglie la fermata e azzera i due conti, e mai da solo. File in `B Notizie/letture/`, scritti uno dopo l'altro: le righe, `gdelt_righe_<inizio>.json`, scritte anche vuote, perché ogni registro abbia le sue righe; il registro di ogni corsa, `gdelt_<inizio>.json`, con la versione del flusso, le richieste, gli esiti, i conteggi di ogni ricerca e, per una pagina, per testata, le risposte tagliate al massimo che il servizio dà; `AVVISO_gdelt_<inizio>.json` quando l'host si ferma in una corsa. Un nodo Drive che non scrive riprova, come nella raccolta, e poi la corsa va avanti, così n8n la chiude e ne salva i dati statici: le finestre e i conti di una corsa valgono solo se le sue righe e il suo registro sono scritti, il registro non si scrive senza le righe, una fermata vale subito, con i due conti che la accompagnano, e un file non scritto lo dicono il registro e l'avviso della corsa dopo. Un errore del flusso scrive `AVVISO_B_<ora>.json` (`staging_B_avviso`, che resta acceso). Gli avvisi li legge il coordinatore, che li porta all'owner. Spesa zero: nessuna chiamata a pagamento e nessun file in `costi/`. Lo applica `code-nodes/news-gdelt.js`, con i test in `tests/test_news_gdelt.js`, nel flusso `staging_B_gdelt_misura` |

### C · Eventi da Facebook (`fb_event`)

| Che cosa | Regola |
|---|---|
| File | il JSON canonico della specifica v2.5 (contratto canonico, `schema_version` 2.0): un file per evento, e un file solo per una serie (fase 3.4) |
| Nome del file | `canonical_file_name` della specifica, fase 2.1 |
| Cartella | `QN Hub / 30 Staging pilota 2026-11 / C Eventi/`, piatta come nella specifica |
| `content_id`, `source_hash` | specifica, fasi 2.1 e 2.2, cambiate da due decisioni: una serie nuova prende l'id della sua prima data (DEC-058), e dell'indirizzo dell'immagine conta il percorso, non il server (DEC-056). `code-nodes/canonical-event.js` e `code-nodes/compute-source-hash.js` |
| Colonne della coda | `source_channel = fb_event`; le altre come in `docs/REVIEW_QUEUE.md` |
| Aggiunte del pilota | un oggetto `pilot` al primo livello del file, con `workstream` (`C`), `registro_id` quando c'è, `costo`, `source_title`, il nome dell'evento alla fonte (`event_name` dell'evento sorgente) su cui lavora la fusione dei doppioni (DEC-025, regola 1), e `first_written_at`, l'ora UTC della prima scrittura del file, che poi non cambia (regola 3). Le chiavi della specifica non cambiano |
| Verifica | `pilot.verifica` (sezione 2) ha `stato` e `passed`, sempre presenti; quando la verifica c'è stata, anche `model`, `checks` (la risposta a ogni domanda di `prompts/EVENT_SECOND_VERIFICATION.md`), `of` (titolo, date, luogo e pagina su cui ha risposto), `reject_reason`, `flags` e `classe_proposta`, che finché il filtro editoriale non è tarato non decide niente. Vale solo per quello che c'è in `of`: se il file che si scrive dice altro, `passed` è `false` e l'evento porta `second_verification_of_another_record`. Non garantisce la zona: dice solo se l'annuncio la smentisce, e la zona la dà `code-nodes/geo-resolve.js`. `stato` è `verificato` solo se la verifica è passata e nessun codice che blocca ferma l'evento. Un evento fuso è verificato solo se lo sono anche la copia che comanda (`pilot.lead`) e quelle che gli hanno dato un campo (`pilot.filled_from`) |
| Che cosa esce | un evento verificato, attivo e senza un codice che blocca, che nessuno deve prima guardare (DEC-042, regola 1: nel dubbio va in coda). Nel pilota un `requires_review` lo tiene quindi fuori dalle pagine, mentre nel modello operativo della specifica non ferma la pubblicazione: per un elemento necessario ambiguo è DEC-015; per ogni altro segnale (per esempio `reactivated`, `occurrence_cancelled`), anche uno nuovo che nessuno ha previsto, è DEC-053. Fanno eccezione i casi in cui le sole ragioni sono un `reject_reason` fra i due di DEC-053, `no_image` e `duplicate_suspected` (`SHOWN_IN_REVIEW` nel codice: un altro aspetta anche se nel gazetteer ha `blocks_publication: false`), o `duplicate_doubt`, che escono mentre una persona li controlla (DEC-053). I segnali che l'evento aveva già prima che la fusione chiedesse la revisione (`pilot.merge_review.flags`) e `merge_deferred`, che è un'attesa, non sono ragioni. Non esce finché ha `pilot.geo_recompute`, né finché ha `pilot.review_pending`, salvo quando le sole ragioni sono quelle due. Lo applica `tools/site/project_events.py`. Ogni `requires_review` che scrive `canonical-event.js` ha il suo motivo in `quality`, un `reject_reason` o un segnale in `review_flags`: `cancelled_at_source` per un file annullato alla fonte, `still_at_source` per uno spento per un'altra ragione che la fonte dà ancora (i due nomi li ha scelti il builder: PROVVISORIO (DEC-049, punto 5)); un codice che il gazetteer non ha resta con il suo nome in `review_flags`. Senza un motivo l'evento aspetta |
| Mostre e altri periodi | DEC-057: una mostra di cui l'annuncio scrive il periodo è un evento con un inizio e una fine, `series` `null` e il `content_id` della serie. Se il periodo è incerto l'evento aspetta in coda con `period_or_repeats_unclear`, e il segno resta alle letture dopo, finché una persona non risponde o non lo toglie dal file, o finché la fonte non scrive un periodo che rispetta le condizioni: allora vale come un periodo riconosciuto. Il foglio di revisione non permette ancora di rispondere (DEC-057). Le condizioni le applica `code-nodes/canonical-event.js`; un limite noto è nella decisione. Una risposta sul dubbio vale finché le date sono quelle su cui è stata data, e toglie il segno solo se il dubbio resta da una lettura di prima: se è la lettura nuova a essere incerta, `canonical-event.js` lo rimette ogni volta e l'evento aspetta. Con altre date, o dopo un periodo, la domanda si riapre e la risposta di prima esce dal file. Un file che è già un periodo non torna una serie da solo: se poi la fonte elenca delle repliche, l'evento va in coda con lo stesso segno. Oltre alle condizioni della decisione, vale come periodo solo se il testo non dice in quali giorni della settimana la mostra è aperta, se la prima data dista al più sette giorni dall'inizio scritto e se, quando chiude più di due anni dopo, il testo scrive l'anno; se l'ultimo giorno finisce prima delle 06:00, la chiusura scritta può essere quella del giorno prima: PROVVISORIO (DEC-049, punto 5) |
| Evento senza ora | Facebook dà le 00:00 a un evento di cui non sa l'ora. Se l'evento, o la sua prossima data, comincia alle 00:00 di Roma e il testo non scrive la mezzanotte, il file ha `start_time_unknown` in `quality.review_flags`, e l'evento aspetta una persona (DEC-053): PROVVISORIO (DEC-049, punto 5). Le ore in `event` restano quelle della fonte: chi mostra l'ora legge prima il segnale |
| Zona trovata e non accettata | `pilot.geo_clue`: `tier`, `zone_ids` e `ai_zone`, per chi rivede l'evento, mai la zona dell'evento. `ai_zone` tiene solo nomi del gazetteer: un altro testo del modello diventa `null`. `pilot.geo_clue` è `null` quando la zona è accettata o non c'è nessun indizio. Gli avvisi della geografia stanno in `quality.warnings` |
| Eventi trovati leggendo una pagina Facebook del registro | non si scrivono in `C Eventi/`: arrivano all'owner come elenco (DEC-024, punto 3), e uno entra nel canale quando l'owner ne raccoglie l'indirizzo (DEC-102). Se un file viene lo stesso da lì (`source.discovery_strategy` = `registry_page`), `pilot.da_approvare` è `true`, porta un codice che blocca e `owner_url_required` in `quality.review_flags`, e non entra nelle pagine né nella fusione. Vale anche in una corsa che si dice raccolta a mano, se l'indirizzo letto non è `/events/<id>` dell'evento o di una sua data; se lo stesso evento arriva da una pagina e dal suo indirizzo conta il secondo, ed è il `source.url` del file. `da_approvare` è `false` per un evento raccolto dall'owner. Se manca, il file non prova come è stato raccolto: per ora la fusione lo tratta come raccolto dall'owner, scelta provvisoria del coordinatore che l'owner deve confermare. Una lettura di pagina che riscrive un file senza il segno mette `true`, una raccolta dell'owner `false`. Non riguarda `web_event` |
| File della corsa | `staging_C_canonico`, esportato spento, porta un originale salvato ai file canonici (`workflows/README.md`, «The canonical run»). Una corsa che finisce lascia un file, `canonico_<execution_id>.json`, anche quando non fa nessun evento: in `C Eventi/prove/`, o in `C Eventi - da approvare/`, accanto a `C Eventi/`, se ha letto pagine del registro. `events` sono i file fatti; `report` dice che cosa si è chiesto, perché gli altri eventi sono rimasti fuori, le chiamate ai modelli e i costi (`costs_not_saved`: quelli non arrivati in `costi/`). n8n non conserva le corse riuscite, perché gli originali hanno contatti di persone. In `C Eventi/` manda un file solo con `write: true` e `collected_at`, l'ora in cui l'owner ha raccolto gli indirizzi, e solo per un evento letto dal suo indirizzo. Un evento che ha già un file si rifà solo con `only_new: false`. `event_ids` chiede gli eventi uno per uno: per una serie vale l'id di una qualsiasi delle sue date, e un id che nell'originale non c'è ferma la corsa. Un file già scritto resta com'è quando un modello non risponde o dà una risposta che non si può usare. Una corsa per volta: due accavallate pagano e scrivono due volte gli stessi eventi |
| Costi dei modelli | un file per modello e per corsa (sezione 5), `costo_<servizio>_<execution_id>-<modello>.json`, che prepara `costEntries` di `code-nodes/event-review.js` e scrive `staging_C_canonico`: i campi comuni di A (sezione 7 A, «Costi»), con `workstream` `C`, `unita` `token` e, al posto di `recording_ref` e `prezzo_usd`, `token_entrata`, `token_entrata_in_cache`, `token_uscita`, `chiamate`, `chiamate_senza_misura` e `prezzo_usd_per_milione`. Se una chiamata non dice i suoi token `quantita` e `usd` sono `null`, e quello che si sa sta in `usd_noti` |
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
l'ora di creazione del file su Drive); `review_pending`, che `code-nodes/review-queue.js`
mette a `true` finché l'elemento ha in coda una riga con un motivo che lo tiene fuori, una decisione
scritta e non ancora applicata, o un `publish` dato su una lettura vecchia che ne aspetta una nuova. Un
motivo che solo avvisa (`no_image`, `duplicate_suspected`) non lo mette, e allora il gruppo non aspetta:
PROVVISORIO (DEC-049, punto 5). Un file senza
`source_title` o senza `first_written_at` ferma la fusione con il suo `content_id`. Il `title`
dell'articolo non entra mai nel confronto.

Un file con `pilot.da_approvare` presente e diverso da `false` e `null`, o con
`source.discovery_strategy` = `registry_page`, resta fuori dal confronto: non dà campi né link,
non nasconde altri elementi e non ferma la fusione (DEC-024, punto 3). Un elemento che una corsa
precedente aveva legato a uno di questi perde i collegamenti e i campi presi dalla fusione, anche
con `review_pending`. Lo stesso vale per un elemento legato a uno che non è più fra quelli ricevuti
(annullato, finito): altrimenti resterebbe nascosto dietro un evento che non c'è. Un elemento con una
domanda su una copia scartata che è tornata fra gli eventi perde invece solo quella domanda. Per un elemento
con `review_pending` le eccezioni sono queste tre.

Un elemento con `lifecycle.status` `discarded` (scartato da una persona nella coda) o `removed_on_request`
(DEC-102) resta fuori nello stesso modo, ma serve a riconoscere le sue copie: quella che resta, se è di
sicuro lo stesso evento, riceve `copy_discarded` in `quality.review_flags` e `requires_review`, anche se
era già in pagina. Per la stessa rimozione si chiede una volta: dopo che una persona ha pubblicato la copia
che resta, e finché l'evento non cambia, quella rimozione la lascia in pagina, purché `review-queue.js`
giri dopo ogni fusione: la fusione da sola rimette `requires_review`. Un'altra copia tolta chiede di nuovo,
e così la stessa se prima era scartata e poi è tolta su richiesta. Di che cosa parlano `copy_discarded` e
`geo_verified_conflict` lo scrive la fusione in `pilot.merge_about`. PROVVISORIO (DEC-049, punto 5): l'owner deve dire se uno scarto vale per l'evento o
solo per quella copia. Il nodo «Attivi» di `staging_C_fusion` passa quindi gli eventi attivi e questi due stati.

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
`geo_verified_conflict`, `copy_discarded`) si ricalcolano a ogni corsa: un collegamento non sopravvive al confronto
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
il luogo è cambiato, quelle del luogo. Una lettura più vecchia dell'ultima che il file conosce
(`retrieved_at` o `last_seen_at`) non lo cambia; a parità di istante vince l'annullamento. Una lettura
nuova toglie i segnali della fusione, anche `copy_discarded`, che torna con la fusione seguente: nel
frattempo a tenere fuori l'evento è solo `review_pending`; se non c'è, l'evento può uscire. Per questo
`review-queue.js` gira dopo la fusione, mai fra una lettura e la fusione. `source_title` vuoto o fatto di soli spazi, o `first_written_at` che non è un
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
manca. Uno dei due codici di DEC-053 (`no_image`, `duplicate_suspected`), se è la sola ragione, non
tiene fermo il gruppo. Tenere fermo il gruppo anche senza `review_pending` è una scelta
provvisoria del coordinatore, che l'owner deve confermare. Un elemento con `review_pending` resta
com'è, campi e collegamenti compresi. Un elemento in coda per un'altra ragione, come gli altri
elementi del gruppo, perde invece a inizio corsa i collegamenti e i campi presi dalla fusione e
torna ai valori suoi. Un gruppo con un elemento in coda non si fonde: nessun campo si prende e
nessuna copia nuova si nasconde fino alla decisione, ogni elemento del gruppo riceve
`merge_deferred`, e la prima corsa dopo la decisione fonde il gruppo. Una riga che una copia ha
già in coda si decide `discard` con `fix_target = none`: l'elemento che resta va allora in coda con
`copy_discarded`, ed esce solo con un `publish` dato dopo che la sua riga lo mostra, non con uno di prima.

**Le righe e le risposte.** Le prepara `code-nodes/review-queue.js`, con i test in
`tests/test_review_queue.js`. Nessun flusso lo usa ancora: la coda è spenta. Colonne e valori sono in
`docs/REVIEW_QUEUE.md` e in `gazetteer.json` → `review`. In `pilot` scrive `review`, `review_pending`,
`queue_keys` e `zone_place`, che gli altri nodi portano avanti come sono. Quello che le decisioni non
dicono è una scelta del builder: PROVVISORIO (DEC-049, punto 5).
- `review` dice qual è la riga (`queued_at`, `row`), l'impronta di quello che la fonte diceva allora
  (`seen`), i motivi (`reasons`), di che cosa parla un motivo che può tornare per un'altra cosa
  (`about`), e che cosa ha risposto una persona (`answered`, `skipped`, `published`, `zoned`). La
  risposta vale finché l'evento non cambia, e solo per quello che la riga mostrava. Si chiede di nuovo
  per un'altra data di una serie annullata alla fonte, e per la stessa che torna se l'evento ha ancora
  un altro motivo; e quando lo stesso motivo è per un'altra cosa: un titolo o date che il secondo
  modello non conferma, una copia tolta, un luogo dato da una copia. Una lettura uguale non chiede
  niente. `queue_keys` sono le chiavi per i registri.
- `zone_place` ha il luogo detto dalla fonte (`native`) e quello che la persona ha visto quando ha deciso
  la zona (`derived`): finché la fonte ripete il primo, resta il secondo.
- `publish` porta `editorial.editorial_class` a `local_interest` e `pilot.verifica.stato` a `verificato`,
  solo se la seconda verifica ha detto sì a tutto (DEC-042, regola 1); che il filtro editoriale non sia
  tarato non conta. È rifiutato per un evento di cui non è certo il luogo, senza un titolo nostro, trovato
  leggendo una pagina del registro, con `period_or_repeats_unclear` (DEC-057), nascosto dietro un'altra
  copia o con un codice che nessuno ha previsto (DEC-053): la riga lo scrive con il suo nome in
  `reject_reason`, dopo quello del gazetteer. Per un evento scartato e tornato in coda conta solo
  quest'ultimo caso: il resto si controlla alla lettura nuova.
- `fix_zone` tiene il Municipio già scritto se la zona lo comprende e il file non aveva una zona o aveva la
  stessa, perché quello di una zona corretta può essere solo dedotto da lei. Altrimenti mette quello della
  zona, se è uno solo, o `null` (DEC-054), con l'avviso in `quality.warnings`.
- Uno scarto non si annulla con una lettura nuova. Chi segna `removed_on_request` lo segna su tutte le
  copie, e toglie `zone_place` se il luogo veniva da quella tolta: il programma non lo fa.

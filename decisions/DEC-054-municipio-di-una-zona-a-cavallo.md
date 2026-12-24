# DEC-054 — Il Municipio di una voce quando il quartiere sta in due Municipi

Status: DECIDED (24 dicembre 2026, owner nella sessione del coordinatore, sul consiglio posto dal
coordinatore): **A**.
Supersedes: nessuna entry. Cambia una regola scritta nel gazetteer e nel prompt della geografia.
Blocks: nothing.

Question: quando sappiamo in che quartiere è un evento o una notizia, ma il quartiere sta in due Municipi
e non sappiamo in quale dei due cade, scriviamo lo stesso il Municipio principale o lo lasciamo vuoto?

Contesto:
- Oggi la regola è: il Municipio di una voce è quello principale della sua zona. Per 85 zone su 91 è
  giusto. Sei stanno in più Municipi (`spans_municipalities`): Appia Antica (VII e VIII), EUR (IX e
  VIII), Pisana (XI e XII), Torrevecchia (XIII e XIV), Tuscolano-Quadraro (V e VII) e Agro Romano, che ne
  tocca otto e non è una pagina.
- L'errore visto: una voce in via Gualdo Tadino prende la zona Tuscolano-Quadraro e quindi il Municipio V.
  Nell'anteprima finiva sulla pagina di Centocelle, sotto «Nel resto del Municipio V». Il coordinatore la
  colloca al Tuscolano, che per il gazetteer è nel VII, ma non l'ha verificato: il registro ufficiale dei
  civici stanotte non si apriva da qui. Certo è solo che niente, nei dati, dice che sia nel V.
- Nei dati di stanotte la scelta cambia 3 voci su 480, nessuna pubblicabile: 1 evento su 18, 2 notizie su
  408, 0 atti su 54. Altre 5 notizie in quelle zone restano come sono: il quartiere preciso è noto.
- Fra le sei pagine del pilota (DEC-048) solo Centocelle può ricevere una voce sbagliata per questa via.
- Un principio dell'owner c'è già, nato per lo studio delle fonti: i casi su più territori «stay explicit
  rather than being forced to a single value» (DEC-105), cioè si scrivono tutti i valori e non se ne sceglie
  uno (`tools/sources-study/report2/SPECIFICA_NOMI_E_TERRITORIO.md`, sezione 3). La regola di oggi fa il
  contrario.
- La specifica v2.5 chiede `municipality_code` su ogni voce e rifiuta un valore fuori da I–XV: con un
  campo vuoto va precisata.

Options:
A. **Vuoto, con un avviso e i Municipi possibili scritti accanto.** Vale, nell'ordine: il Municipio detto
   dalla fonte; quello del quartiere preciso, se ne ha uno solo; quello della zona, se ne ha uno solo;
   altrimenti niente (`null`), con l'avviso `municipality_undetermined` e l'elenco dei Municipi della zona
   in `municipality_candidates`. La voce resta sulla pagina del suo quartiere e non compare più in nessun
   «Nel resto del Municipio», nemmeno in quello giusto. Costo: una PR piccola, più le chiamate ai modelli
   per rielaborare le voci già scritte (vedi Impact).
B. **Il principale, con lo stesso avviso, e il sito prudente.** Il sito non mette sotto «Nel resto del
   Municipio» le voci con l'avviso; quelle di cui la fonte dice il Municipio restano al loro posto. Sulle
   pagine il risultato è lo stesso di A, e il campo è sempre pieno, come chiede la specifica. Il dato
   salvato può però essere sbagliato, e chi lo legge senza guardare l'avviso non lo sa. Costo simile,
   chiamate comprese.
C. **I confini ufficiali dei Municipi.** Dalle coordinate si ricava il Municipio esatto. Costo: trovare i
   confini del Comune, che nel repository non ci sono, e verificarne la licenza (per il sito del Comune il
   registro delle fonti non ne ha trovata una); ridurli a un file per il nodo; un calcolo nuovo con le sue
   prove, in JavaScript e in Python; tenerli aggiornati. In alternativa il registro dei civici del
   Geoportale, che `tools/geo-assign` sa già leggere: serve una chiamata di rete per indirizzo, e la rete
   di questa sessione oggi la rifiuta. Aiuta solo le voci con coordinate o civico.

Claude recommendation: A. È quella che segue il principio di DEC-105: il dato dice quello che sappiamo, cioè
due Municipi possibili. Costa poco e non chiude la strada a C, che ha senso quando si apre una delle cinque
pagine a cavallo o quando le voci vuote diventano molte: l'avviso serve a contarle.

Owner's words, 24 dicembre 2026: «Applica i tre consigli», in risposta a tre domande poste insieme. Questa diceva:
«Quartiere che sta in due Municipi, come l'EUR: se niente dice quale, consiglio di lasciare vuoto il Municipio e di
scrivere accanto i due possibili. La voce resta sulla pagina del quartiere.» E, nella prima versione della
domanda: «ma non compare in «Nel resto del Municipio»».

Impact:
- Fino alla PR della geografia che segue questa decisione, su `main` il campo porta ancora il Municipio principale.
- Zona, quartiere e scarti non cambiano. Cambia il metodo: `geo_logic_revision` passa da 5 a 6, con la sua
  riga in `prompts/CHANGELOG.md` (`README.md` del repository). Per la specifica una voce salvata con una
  revisione più bassa si rielabora: per quelle già scritte vuol dire altre chiamate ai modelli, da contare
  prima della PR.
- Il sito e i canali accettano già il valore vuoto: letto nel codice, da provare con un test nella PR.
- Testi da cambiare, tutti nella stessa PR del nodo e dei suoi test:
  1. `gazetteer/build_gazetteer.py`, `resolution.store.municipality_code`, poi si rigenera `gazetteer.json`.
     Oggi: «Derived from the zone's primary_municipality at zone level; the ONLY routing key at municipality
     level». Diventa: «At zone level: the one the source gives, else that of a recognised neighbourhood
     lying in one municipality, else the zone's primary_municipality if the zone lies in one; when
     spans_municipalities leaves it open, null with the warning municipality_undetermined and the zone's
     municipalities in municipality_candidates. The ONLY routing key at municipality level». Il resto non
     cambia.
  2. `prompts/PROMPT_GEO_BLOCK.md`, «What to store», fuori dal testo mandato al modello. Oggi: «At zone
     level it is derived from the zone's `primary_municipality`; at municipality level it is the only
     routing key there is.» Diventa: «At zone level it follows `resolution.store` in the gazetteer: null,
     with the warning `municipality_undetermined` and `municipality_candidates`, when the zone straddles
     municipalities and nothing says which; at municipality level it is the only routing key there is.»
  3. `docs/pilota/CONTRATTI.md`, sezione 2, riga «Geografia». Oggi: «(sempre, quando noto: è l'unica chiave
     a livello di municipio)». Diventa: «(sempre, quando noto: è l'unica chiave a livello di municipio;
     vuoto, con l'avviso `municipality_undetermined` e i Municipi possibili in `municipality_candidates`, se
     la zona è a cavallo e niente dice quale)».
- `docs/CHANGES_v1.4.md` ripete la regola di oggi, ma è storia: resta com'è.
- La specifica v2.5 si precisa sul campo vuoto: il contratto della parte III, e la validazione della fase 5.1
  che rifiuta un valore fuori da I–XV.
- Superfici protette (gazetteer, prompt, nodi): unisce l'owner, o il coordinatore finché vale DEC-059. Niente in
  produzione.
- Fuori da questa entry: la pagina di Tuscolano-Quadraro direbbe solo «Municipio V». Si decide prima di
  aprirla.

Decided by: owner · Date: 24 dicembre 2026 · Affected components: `gazetteer/build_gazetteer.py`, `gazetteer/gazetteer.json`,
`prompts/PROMPT_GEO_BLOCK.md`, `docs/pilota/CONTRATTI.md` (sezione 2), `code-nodes/geo-resolve.js` e i suoi
test, canali A, B, C e D del pilota, DEC-105.

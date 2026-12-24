# DEC-048 — Il pilota passa a sei pagine, quelle già aperte sui social, e Acilia esce

Status: DECIDED (24 dicembre 2026, owner nella sessione del coordinatore, sulle opzioni poste dal
coordinatore)
Supersedes in part: DEC-031, punto 1, solo nell'elenco delle pagine: sei al posto di tre, senza
Acilia. Il resto di DEC-031 resta valido. DEC-031 non si riapre e riceve un rimando sotto la riga
`Status:` (`decisions/README.md`, regola 2).
Blocks: ogni lettura delle sedute e degli atti dei Municipi III, VIII e XII, finché l'owner non risponde
alla domanda del punto 3.

Question: su quali quartieri lavora il pilota, adesso che le pagine social aperte sono sei e una
delle tre pagine scelte a novembre non è fra quelle?

Contesto:
- DEC-031 ha scelto Acilia, Centocelle e Prati il 9 novembre 2026, una pagina difficile, una media e
  una facile.
- Le pagine social aperte fra novembre e dicembre sono Prati, Centocelle, Ostia, Garbatella,
  Monteverde e Montesacro: il pilota del sito e i social parlavano di quartieri diversi.
- Tutte e sei sono zone di pubblicazione del gazetteer.

Options (24 dicembre 2026):
A. «I tre del pilota»: Acilia, Centocelle e Prati, come dice DEC-031.
B. «Pilota più i social»: prima i tre del pilota, poi, se i dati bastano, anche gli altri quattro.
C. **CHOSEN.** «Solo i sei social»: allineare il sito alle pagine social già online e lasciare fuori
   Acilia.

Claude recommendation: A, perché i dati raccolti erano pensati per quelle tre pagine.

Owner's words, 24 dicembre 2026: l'opzione «Solo i sei social», il cui testo era «Allineo il sito
alle pagine social già online e lascio fuori Acilia. Cambia DEC-031, quindi preparo anche la
decisione scritta».

## Regola

1. **Le pagine del pilota sono sei:** Prati (Municipio I), Centocelle (V), Ostia (X), Garbatella
   (VIII), Monteverde (XII) e Montesacro (III). Gli id stanno in `docs/pilota/CONTRATTI.md`,
   sezione 1, e vince il gazetteer.
2. **Acilia esce dal pilota, non dal progetto.** Quello che è già raccolto resta dov'è, con la sua
   zona vera: niente si cancella e niente si sposta su Ostia. Resta una zona di pubblicazione del
   gazetteer (DEC-014).
3. **Il perimetro di Amministrazione e Storico non cambia con questa entry.** DEC-033, punto 1, e
   DEC-036, punti 2 e 4, ammettono la lettura delle fonti del Comune per i soli Municipi I, V e X, e
   restano come sono: Prati, Centocelle e Ostia sono coperte, Garbatella, Monteverde e Montesacro no.
   `OWNER_DECISION_REQUIRED`: si estendono ai Municipi VIII, XII e III
   le sedute, gli atti e i fatti che si tengono dalle commissioni e dall'Assemblea capitoline?
   (a) solo le sedute che hanno già la trascrizione della piattaforma, che non costa niente, e gli atti
   quando Atti Web si può leggere di nuovo; (b) come (a), più la trascrizione a pagamento delle altre
   sedute, che allarga una quota già da rivedere (`docs/pilota/CONTRATTI.md`, sezione 5); (c) no.
   Consiglio del coordinatore: (a).
4. **Il budget non cambia** (DEC-031, punto 6), e nemmeno le regole delle fonti: più quartieri non
   vogliono dire più fonti ammesse. Per gli eventi restano DEC-102 e DEC-024.

Impact:
- `docs/pilota/CONTRATTI.md`: la sezione 1 in questa PR.
- Con PR a parte: le pagine del prototipo (`tools/site/`, `tests/test_site_prototype.py`) e
  `docs/pilota/WORKSTREAM_A.md`, che parla ancora delle tre pagine (l'apertura e la sezione 2). Finché
  non arrivano, per le pagine vince questa entry.
- La misura di GDELT (`docs/pilota/CONTRATTI.md`, sezione 7 B, «Misura GDELT»; `code-nodes/news-gdelt.js`)
  contava le tre pagine di prima. È finita: rifarla, e con quali pagine, è una scelta dell'owner
  (DEC-039, punto 4; DEC-045, punto 2). La sua riga resta com'è, perché descrive quella misura.
- Nessun cambiamento a gazetteer, prompt, registro dei venue, lane gate, CI o produzione.

Decided by: owner · Date: 24 dicembre 2026 · Affected components: `docs/pilota/CONTRATTI.md`
(sezione 1), canali A, B, C e D del pilota, `tools/site/`, DEC-031 (il rimando).

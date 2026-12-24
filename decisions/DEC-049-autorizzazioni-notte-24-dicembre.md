# DEC-049 — Le autorizzazioni della notte del 24 dicembre 2026, che scadono al mattino

Status: DECIDED (24 dicembre 2026, owner nella sessione del coordinatore, sulle opzioni poste dal
coordinatore). **Vale per una sola sessione e scade alle 9:30 UTC del 24 dicembre 2026**, la fine delle
nove ore chieste dall'owner, contate dal coordinatore dall'inizio della sessione: dopo, valgono di
nuovo per intero le regole citate qui sotto.
Prorogata da DEC-059 (24 dicembre 2026), solo nella scadenza: le 13:00 UTC dello stesso giorno.
Eccezione temporanea, senza cambiarne il testo, a:
- DEC-029, punti 1, 3 e 4, solo per le scritture e i merge: gli agenti scrivono come `QN-Builder`, che
  non unisce, e l'account dell'owner resta umano;
- DEC-012 («The owner performs every merge»), DEC-013, DEC-032, punto 5, e DEC-038, punto 2: il merge è
  dell'owner.
Ciascuna riceve un rimando sotto la riga `Status:` (`decisions/README.md`, regola 2). Per la stessa
notte sono sospese le frasi che le riprendono in `AGENTS.md`, `CLAUDE.md` e
`docs/github/PROTOCOLLO.md` (sezione 2, punto 1; sezione 4, «Merge su notifica»), che non cambiano.
Blocks: nothing.

Question: l'owner ha chiesto di portare avanti il progetto il più possibile in nove ore, di notte. La
sessione è collegata a GitHub con l'account dell'owner e non con `QN-Builder`, due fonti sono ferme e
solo l'owner le può riaccendere, e restano scelte minori mai chiuse. Che cosa può fare da sola?

Options, con le parole poste all'owner; la scelta è in grassetto:
1. GitHub: «Ricollego QN-Builder» (consigliata), **«Eccezione per stanotte»**, «Niente GitHub».
2. Merge: «Rami separati, unisci tu» (consigliata), «Una PR sola», **«Puoi unire anche tu»**.
3. Spesa: «Zero euro» (consigliata), «Fino a 5 €», **«Fino a 15 €»**.
4. Fonti ferme: **«Una prova ciascuna»** (consigliata), «Solo i Carabinieri», «Lasciale ferme».
5. Scelte minori: **«Applica il consiglio»** (consigliata), «Fermati su quella».

Claude recommendation: quella segnata come consigliata in ogni riga.

Owner's words, 24 dicembre 2026: le opzioni scelte, con il testo che le accompagnava:
- «Autorizzi questa sessione a fare push e ad aprire PR dal tuo account, solo per questo lavoro, con
  il ritmo del protocollo. Codex parte da solo.»
- «Rami separati, e stanotte unisco io le PR con i controlli verdi e nessun rilievo aperto di Codex.
  La coda scorre senza aspettarti. È un'eccezione alla regola che unisci sempre tu, e la scrivo come
  tale.»
- Per la spesa: «Come sopra, più qualche trascrizione di sedute e una raccolta di eventi più larga»,
  dove «sopra» è l'opzione «Fino a 5 €»: «Posso anche provare i flussi in staging con chiamate vere ai
  modelli e una piccola raccolta di eventi».
- «Una sola richiesta gentile per fonte. Se rispondono bene riparte la lettura normale, con il ritmo
  lento già deciso. Se rifiutano ancora, restano ferme e te lo dico. Nessun aggiramento.»
- «Seguo il consiglio già scritto nei passaggi, o il più prudente se non c'è, solo in staging e
  segnato come provvisorio. Domattina hai l'elenco e confermi o cambi. Niente che sia pubblico o
  irreversibile.»

## Regola

1. **Chi scrive.** Per questa notte la sessione del coordinatore scrive su GitHub con l'account
   dell'owner. Resta tutto il resto di `docs/github/PROTOCOLLO.md`: una sola sessione che scrive, il
   ritmo, al più tre PR nel giro, la revisione interna prima di aprire, lo stop al primo segnale di
   restrizione.
2. **Chi unisce.** Il coordinatore unisce una PR solo se la CI è verde, la revisione di Codex
   sull'ultima testa c'è stata e non ha rilievi aperti, e la PR provata sul `main` del momento passa
   le suite. Una PR a cui manca una di queste cose resta aperta per l'owner.
   - Lettura del coordinatore: l'opzione dice «le PR» e non ne esclude, quindi comprende le RED di
     DEC-012, che l'owner legge dopo invece che prima, dall'elenco del mattino.
   - **Un merge del coordinatore non conferma niente al posto dell'owner.** Dove una entry dice che una
     lettura vale perché «l'owner conferma con il merge», per una PR unita quella notte la lettura resta
     provvisoria finché l'owner non la conferma con parole sue.
3. **La spesa.** Al più 15 € per la notte, dentro il budget del mese (DEC-031, punto 6), registrati
   nei `costi/` del canale che li fa.
4. **Le fonti ferme.** Una sola richiesta per i Carabinieri e una per Atti Web. Se la fonte risponde bene
   riparte la lettura normale; se rifiuta ancora resta ferma. Nessun blocco si aggira.
   - I Carabinieri sono fermi dal 2 dicembre 2026 per un segnale di blocco, una pagina HTML al posto di
     `robots.txt`, e Atti Web dal 24 novembre per un 403 (DEC-033, punto 4). Per una fermata così la fonte
     riparte solo quando l'owner lo dice (DEC-047), e questa scelta è quell'ordine.
   - Lettura del coordinatore: per i Carabinieri la richiesta è quella di `robots.txt`, che viene prima di
     ogni pagina. Se la prova finisce con un errore del server la fonte resta ferma lo stesso, perché
     l'owner ha detto una richiesta sola: la riprova giornaliera di DEC-047 vale per le fermate dovute
     solo a errori del server, e questa non lo era.
5. **Le scelte provvisorie.** Ogni scelta presa al posto dell'owner è solo in staging, è segnata come
   provvisoria nella PR o nel passaggio, e sta nell'elenco che l'owner riceve al mattino. Nessuna
   diventa una regola finché l'owner non la conferma.
6. **Che cosa non è autorizzato.** Pubblicare qualcosa, toccare la produzione, cancellare dati, cambiare
   le impostazioni di GitHub, allargare le fonti ammesse o il loro perimetro, approvare il proprio lavoro come revisore.

Impact:
- Nel log di `main` i merge e i push di quella notte risultano dell'owner ma sono della sessione: il
  passaggio del 24 dicembre 2026, nella cartella dei passaggi su Drive, li elenca uno per uno.
- Nessun cambiamento a ruleset, lane gate, CI, collaboratori o collegamenti.

Decided by: owner · Date: 24 dicembre 2026 · Affected components: la sessione del coordinatore di
quella notte, DEC-012, DEC-013, DEC-029, DEC-032 e DEC-038 (i rimandi).

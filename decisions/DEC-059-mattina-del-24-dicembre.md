# DEC-059 — La mattina del 24 dicembre 2026: la proroga, i siti degli organizzatori, il contatto pubblico

Status: DECIDED (24 dicembre 2026, owner nella sessione del coordinatore, sulle opzioni poste dal
coordinatore). I punti 1 e 2 valgono per una sola sessione e scadono alle 13:00 UTC di quel giorno; il
punto 3 resta.
Supersedes in part: DEC-049, solo nella scadenza (punto 1). Eccezione per una volta sola, senza cambiarne il
testo, alla raccolta a mano degli indirizzi di DEC-102 (punto 2).
Blocks: nothing.

Question: al mattino restavano una quindicina di PR pronte e una scadenza vicina, quasi nessun evento futuro nei
quartieri delle pagine, e nessun indirizzo a cui scrivere. Che cosa si fa?

Options, con le parole poste all'owner; la scelta è in grassetto:
1. Orario delle autorizzazioni: **«Fino alle 14:00»** (consigliata), «Fino alle 12:00», «No, fermati alle 10:30».
   Le ore sono italiane.
2. Leggere i siti degli organizzatori: **«Sì, con questi limiti»** (consigliata), «No, li raccolgo a mano».

Claude recommendation: quella segnata come consigliata in ogni riga.

Owner's words, 24 dicembre 2026:
- Sull'orario: «Stesse regole di stanotte e stesso tetto di 15 € in tutto (spesi circa 3,9 $). Basta per far
  passare tutto quello che è pronto.»
- Sui siti, alla domanda «Posso leggere i siti degli organizzatori già nel nostro registro? Limiti: al massimo 30
  siti e 6 pagine per sito, solo dove robots.txt e le condizioni del sito lo permettono, 10 secondi fra una
  richiesta e l'altra, al massimo 1,50 $. Escono solo bozze.»: «Una lettura sola, stamattina, dai flussi di prova.
  Se un sito rifiuta, resta fermo e te lo dico: nessun aggiramento.»
- Sul contatto: «indirizzo di contatto e' info@quartierinews.it».

## Regola

1. **La proroga.** Le autorizzazioni di DEC-049 valgono fino alle 13:00 UTC del 24 dicembre 2026, con le stesse
   regole, lo stesso tetto di spesa in tutto e gli stessi divieti. Dopo, tornano le regole che DEC-049 cita.
2. **I siti degli organizzatori.** Una lettura sola, con i limiti scritti qui sopra, dai flussi di staging. Le
   regole del canale restano quelle di `docs/pilota/CONTRATTI.md` («Eventi dalle pagine web»).
   - Lettura del coordinatore: gli eventi trovati sono un elenco per l'owner, non file in `C Eventi/`, e uno si
     pubblica solo se l'owner ne raccoglie l'indirizzo (DEC-102; DEC-024, punto 3, per le pagine Facebook).
   - Una lettura che si ripete, per esempio ogni settimana, è una decisione nuova.
3. **Il contatto pubblico.** L'indirizzo di DEC-102, a cui si segnala un errore o si chiede una rimozione, è
   `info@quartierinews.it`. Lo mette sulle pagine la PR del sito.

Impact:
- Nel log di `main` i merge e i push fino alla nuova scadenza risultano dell'owner ma sono della sessione, come
  dice DEC-049: l'elenco è nello stesso passaggio.
- Nessun cambiamento a ruleset, lane gate, CI, collaboratori o collegamenti, e niente di pubblicato cambia.

Decided by: owner · Date: 24 dicembre 2026 · Affected components: la sessione del coordinatore di quella
mattina, DEC-012, DEC-013, DEC-029, DEC-032, DEC-038, DEC-049 e DEC-102 (i rimandi), workstream C, `tools/site/`.

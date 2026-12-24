# DEC-060 — Notizie: che cosa è un fatto «minore»

Status: DECIDED (24 dicembre 2026, owner nella sessione del coordinatore, sul consiglio posto dal
coordinatore): **A**, la definizione consigliata.
Completa: DEC-055, domanda 4, che lasciava questa definizione all'owner. Non sostituisce nessuna entry.
Blocks: nothing.

Question: DEC-055, domanda 4, dice che una persona sola fermata per un fatto minore non diventa mai una notizia da
sola. Quali fatti sono «minori»?

Contesto:
- La definizione c'era già nel prompt che legge gli articoli (`prompts/NOTIZIE_SCHEDA.md`, `FATTO_MINORE`), come
  scelta provvisoria in staging (DEC-049, punto 5).
- In un quartiere una persona sola si riconosce facilmente, anche senza il nome.
- Una denuncia può riguardare anche un fatto grave: da sola non basta a dire che è minore.

Options:
A. **La definizione del prompt.** Una persona sola, fermata, denunciata, segnalata o multata per qualcosa di poco
   conto: poche dosi di droga, un piccolo furto, la violazione di un obbligo o di un divieto, un documento falso,
   una guida senza patente. Mai se ci sono violenza, armi, feriti o più persone.
B. **Un'altra definizione,** scritta dall'owner. La domanda non la nominava.

Claude recommendation: A. Il prezzo è che qualche piccolo fatto di quartiere non esce.

Owner's words, 24 dicembre 2026: «Applica i tre consigli», in risposta a tre domande poste insieme. Questa diceva:
«Fatto «minore», che non diventa mai notizia: consiglio di intendere una persona sola, fermata, denunciata o multata
per qualcosa di poco conto. Mai se ci sono violenza, armi, feriti o più persone.» Gli esempi, nella prima versione
della domanda: «poche dosi di droga, un piccolo furto, un divieto violato, un documento falso, la guida senza
patente».

Lettura del coordinatore, che l'owner conferma o cambia: il prompt esclude da «minore» anche un'operazione, una
minaccia, un incendio e un danno a più cose, che la domanda non nominava. Restano esclusi, perché nessuno dei quattro
è di poco conto. La conseguenza è che un fatto così, da una fonte ufficiale, può uscire. Nella settimana della prova,
riletta il 24 dicembre con il prompt di oggi, dipende solo da queste parole 1 fatto di cronaca su 133, di sola stampa
e già in dubbio per altro. Il prompt conta invece come minore anche una persona «segnalata» e la violazione di un
obbligo, che la domanda non nominava. Restano, perché sono casi dello stesso peso: la conseguenza è che un fatto così
non esce.

Impact:
- **Non è ancora provato che il modello riconosca un fatto minore.** Nella stessa rilettura ha risposto «no» su
  tutte le 143 schede di cronaca: un «sì» su un testo vero non si è ancora visto. I test provano solo che cosa fa il
  codice quando la risposta è «sì».
- Il testo del prompt non cambia, e nessuna risposta già salvata si rifà.
- Se la scheda non dice se il fatto è minore, il fatto si ferma, come oggi. Nel pilota nessuno lo riguarda: il canale
  non ha ancora una coda.
- Nessun cambio a gazetteer, n8n di produzione, lane gate o CI.

Decided by: owner · Date: 24 dicembre 2026 · Affected components: canale B del pilota, `prompts/NOTIZIE_SCHEDA.md`,
`code-nodes/news-group.js`, `docs/pilota/B_RAGGRUPPAMENTO.md`, DEC-055.

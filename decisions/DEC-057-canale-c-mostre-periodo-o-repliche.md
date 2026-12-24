# DEC-057 — Canale C: una mostra è un evento solo, con un inizio e una fine?

Status: DECIDED (24 dicembre 2026, owner nella sessione del coordinatore, sulle opzioni poste dal
coordinatore): **B**, un periodo.
Blocks: nothing.

Question: quando Facebook dà a una mostra solo il primo e l'ultimo giorno, le due date sono un periodo oppure
due repliche?

Contesto:
- La specifica v2.5, fase 3.4, legge ogni data di una fonte come una replica. Per una mostra vorrebbe dire due
  appuntamenti a mesi di distanza, e niente in pagina nei giorni in mezzo.
- Se la mostra è prorogata, Facebook aggiunge il nuovo ultimo giorno: le date diventano tre.
- Sui 1.043 eventi salvati la regola B legge 10 periodi e 5 casi incerti. I 10 sono stati letti a mano: sono
  tutti mostre (nove diverse, una compare due volte). Anche i 5 incerti sono mostre: con B aspettano in coda.

Options:
A. Sempre repliche, come dice la specifica.
B. Un periodo quando l'annuncio scrive il periodo e lo chiude nell'ultima data, non parla di repliche, le date
   sono al massimo tre, le prime due distano almeno 28 giorni, almeno una dura sei ore o più e l'ultima dice a
   che ora chiude. Quando il caso è incerto l'evento va in coda e non esce.
C. Tutte in coda, decide una persona ogni volta.

Claude recommendation: B.

Owner's words, 24 dicembre 2026: fra «Un periodo unico» (consigliata), «Due appuntamenti» e «Decide una persona»
l'owner ha scelto la prima, così descritta: «La mostra risulta aperta dal primo all'ultimo giorno, solo se
l'annuncio scrive il periodo e rispetta le condizioni della decisione; i casi incerti aspettano una persona. Dieci
casi su dieci letti a mano erano davvero mostre.»

Impact:
- `canonical-event.js` legge già così dal 24 dicembre 2026, ma tiene in coda anche i periodi riconosciuti
  (`period_to_confirm`): li lascia uscire la PR del canale che segue questa decisione. Gli incerti restano in coda.
- Limite di B: due giornate aperte scritte come un periodo («open day: 18 ottobre - 29 novembre») sono lette
  come una mostra. Il testo non le distingue.
- Con A i 10 eventi salvati mostrerebbero solo le due o tre date dell'elenco. Con C ogni mostra chiede una
  risposta.
- Per i casi incerti il foglio di revisione non permette ancora di rispondere «è un periodo» o «sono repliche»:
  finché non si può, i 5 restano fuori. È una domanda a parte, da fare dopo il primo giro vero.

Decided by: owner · Date: 24 dicembre 2026 · Affected components: `code-nodes/canonical-event.js`,
`code-nodes/merge-duplicate-events.js`, specifica v2.5 fase 3.4, DEC-049.

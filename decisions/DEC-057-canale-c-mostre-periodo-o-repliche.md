# DEC-057 — Canale C: una mostra è un evento solo, con un inizio e una fine?

Status: OPEN (24 dicembre 2026, coordinatore) — `OWNER_DECISION_REQUIRED`
Blocks: la data che la pagina mostra per le mostre e per ogni evento aperto per settimane.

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

Impact:
- B è la lettura provvisoria di `canonical-event.js`, dal 24 dicembre 2026 (DEC-049, punto 5). Finché questa
  decisione è aperta nessuna mostra esce: anche i 10 periodi aspettano in coda (`period_to_confirm`).
- Limite di B: due giornate aperte scritte come un periodo («open day: 18 ottobre - 29 novembre») sono lette
  come una mostra. Il testo non le distingue.
- Con A i 10 eventi salvati mostrerebbero solo le due o tre date dell'elenco. Con C ogni mostra chiede una
  risposta.
- Per i casi incerti il foglio di revisione non permette ancora di rispondere «è un periodo» o «sono repliche»:
  finché non si può, i 5 restano fuori. È una domanda a parte, da fare dopo il primo giro vero.

Decided by: — · Date: — · Affected components: `code-nodes/canonical-event.js`,
`code-nodes/merge-duplicate-events.js`, specifica v2.5 fase 3.4, DEC-049.

# DEC-051 — Storico: dove sta il testo estratto da un atto

Status: DECIDED (24 dicembre 2026, owner nella sessione del coordinatore, sulle opzioni poste dal
coordinatore): **B**, un file a parte.
Blocks: nothing.

Question: il testo che ricaviamo dal PDF di un atto sta dentro la scheda dell'atto o in un file a parte?

Contesto:
- `docs/pilota/CONTRATTI.md`, sezione 2, «Lo storico», mette il testo nella scheda, nel campo
  `derivato`. Una scheda non si riscrive: ogni cambiamento è un file nuovo, con la versione aumentata di
  uno, e vale la più alta.
- Oggi una versione nuova nasce in due casi: l'originale è cambiato alla fonte, o abbiamo corretto un
  errore.
- Nella notte del 24 dicembre 2026 il flusso di staging ha letto i 798 PDF già scaricati, senza spesa e
  senza richieste al portale: 797 hanno un testo, uno è una scansione. I testi stanno, in via provvisoria,
  in una cartella a parte su Drive, e una prima prova sui quartieri degli atti li ha già usati. Le schede
  non sono state toccate.

Options:
A. **Dentro la scheda**, come dice il contratto. Chi legge un atto apre un file solo, e la copia di riserva
   settimanale comprende i testi. Il primo giro aggiunge una versione a tutte le 798 schede, e un'altra
   ogni volta che cambia lo strumento: contando le versioni non si vede più che cosa è cambiato alla
   fonte, se non leggendo il `motivo`. Una scheda passa in media da circa 1 KB a circa 3.
B. **In un file a parte**, legato alla scheda dal codice dell'atto e dall'impronta del PDF. Le versioni
   della scheda dicono solo che cosa è cambiato alla fonte o che cosa abbiamo corretto. Chi vuole il testo
   apre un secondo file. Nella proposta di oggi i testi non entrano nella copia settimanale: si rifanno dai
   PDF, che ci sono, in circa un'ora di corse avviate a mano una dopo l'altra, o in circa sette notti con
   gli avvii previsti (due a notte, al massimo 60 PDF l'uno).

Claude recommendation: B, perché tiene separata la storia della fonte da quella dei nostri strumenti. Tutte
e due rispettano DEC-023, regola 2, che vuole distinti l'originale, il derivato e le etichette: in A lo
sono nei campi, in B anche nei file. Da B si passa ad A senza rileggere i PDF.

Owner's words, 24 dicembre 2026: fra «In un file a parte» (consigliata) e «Dentro la scheda» l'owner ha scelto
«In un file a parte», così descritta: «La scheda dell'atto cambia solo quando cambia la fonte o correggiamo un
errore. Per leggere il testo si apre un secondo file. I testi non entrano nella copia settimanale, ma si
rifanno dai PDF.»

Impact:
- Con B cambiano in CONTRATTI la riga `derivato`, un punto nuovo sul file del testo e una riga della
  sezione 3, con una PR del coordinatore. Il codice è pronto per B.
- Con A si rifà la parte del codice che scrive, e le 798 schede ricevono una versione nuova.
- In tutti e due i casi il testo contiene nomi e resta privato come l'originale (DEC-033, regole 3 e 8).
- Niente di pubblicato cambia.

Decided by: owner · Date: 24 dicembre 2026 · Affected components: `docs/pilota/CONTRATTI.md` (sezioni 2 e 3), workstream D,
`code-nodes/archive-text.js`.

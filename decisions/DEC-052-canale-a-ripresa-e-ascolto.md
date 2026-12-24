# DEC-052 — Canale A: quando una seduta è aperta, e chi ascolta prima di pubblicare

Status: DECIDED (24 dicembre 2026, owner nella sessione del coordinatore, sulle opzioni poste dal
coordinatore): **1A, 2A e 3B**.
Blocks: la pubblicazione dei fatti delle prime venti registrazioni, finché una persona non ne ha ascoltato i
minuti dubbi, e di quelle dopo, finché l'owner non dice che la misura è buona (domanda 3).

Tre domande, che si possono decidere una alla volta.

Question 1: se nella registrazione nessuno dichiara aperta la seduta, la seduta può cominciare dal primo
atto formale che si sente?

Question 2: dopo una sospensione, se nessuno annuncia la ripresa, il passaggio a un punto dell'ordine del
giorno vale come l'atto formale che riprende la seduta?

Question 3: prima di pubblicare i fatti di una seduta, una persona ascolta qualche minuto della
registrazione?

Contesto:
- Conta solo la seduta formalmente aperta (DEC-105, confine 2). Per la **ripresa** non annunciata la regola
  c'è: vale il «primo atto formale che li riprende», con gli elementi scritti
  (`tools/sources-study/report2/SPECIFICA_NOMI_E_TERRITORIO.md`, sezione 2). Fra gli esempi, la parola data e
  un verbale approvato; il passaggio a un punto non c'è.
- Per l'**apertura** non dichiarata non c'è una regola dell'owner: che valga lo stesso criterio è una
  lettura del builder (`docs/pilota/WORKSTREAM_A.md`, sezione 5). Per aprire, il programma accetta anche il
  passaggio a un punto; per riprendere no. Tutte e due le volte vuole due atti formali entro 15 minuti:
  con uno solo il testo resta fuori.
- Riguarda tutto quello che abbiamo letto: nelle cinque registrazioni della notte del 24 dicembre 2026
  nessuno dichiara aperta la seduta. Dei dieci fatti confermati dal secondo modello, sei stanno dopo
  un'apertura dedotta e quattro dopo una ripresa dedotta. Con le regole provvisorie di oggi ne restano
  sette: uno cade per la domanda 2, due per una frase che può essere una richiesta di pausa.
- Il programma riconosce le formule dette in aula, e una formula mai sentita può sfuggirgli: allora entrano
  parole dette in pausa. Con frasi cercate apposta per ingannarlo succede da una volta su tre a quasi due su
  tre, secondo chi le ha cercate. Con frasi scritte da un revisore senza guardare il programma è successo 1
  volta su 60, e in un secondo gruppo, scritto conoscendo la versione prima, 10 su 45. Una misura su
  registrazioni ascoltate non c'è.
- La regola in vigore è «no pre-publication review per content» (DEC-015, che DEC-042 porta nel pilota),
  cioè nessun controllo umano di ogni contenuto. Durante lo sviluppo un primo gruppo si può controllare
  per intero, ma non a regime.

Options, domanda 1:
A. Sì, dal primo atto formale, con l'atto e il minuto scritti, come per la ripresa.
B. No: serve un'apertura dichiarata. Dei dieci fatti ne cadono sei.

Options, domanda 2:
A. Sì: il passaggio a un punto è un atto della seduta come dare la parola. Rientra un fatto oggi escluso.
B. No: valgono solo gli atti già elencati.

Options, domanda 3:
A. Ogni fatto: una persona ascolta il suo minuto. Costa di più, cresce con il numero dei fatti, e quel minuto
   da solo può non dire se la seduta era aperta.
B. Solo un primo gruppo, per esempio venti registrazioni: una persona sente i minuti dubbi che il programma
   elenca già (nelle cinque registrazioni della notte, 8 punti in 168 minuti) e ascolta per intero alcune
   registrazioni, per esempio quattro. Solo l'ascolto intero conta le pause sfuggite al programma, ed è la
   misura che manca.
C. Nessuno: è la regola di oggi. Restano il programma e la seconda verifica, che legge la stessa
   trascrizione e quindi non sa se la seduta era aperta.

Claude recommendation: 1A; 2A; 3B, poi C se la misura è buona. Per la 2A il programma non sa chi parla: il
passaggio va contato fra i minuti da ascoltare finché non c'è la misura.

Owner's words, 24 dicembre 2026: fra «Atti formali e ascolto» (consigliata), «Atti formali, nessun ascolto» e
«Solo apertura dichiarata» l'owner ha scelto la prima, così descritta: «La seduta comincia, o riprende dopo una
pausa, dal primo atto formale, compreso il passaggio a un punto dell'ordine del giorno. Per le prime 20
registrazioni una persona ascolta i minuti dubbi, e 4 per intero; poi basta se la misura è buona. Serve il tuo
tempo o quello di qualcuno.»

Letture del coordinatore, che l'owner conferma o cambia:
- Un fatto di una di quelle registrazioni può uscire solo dopo che qualcuno ha ascoltato i suoi minuti dubbi.
- Chi ascolta non è ancora scelto.
- Quanto deve essere «buona» la misura lo dice l'owner quando la vede: qui non c'è un numero.

Impact:
- Il codice di oggi segue 1A e 2B, elenca i minuti da ascoltare e tiene fermo ogni fatto delle sedute: resta così
  finché la PR del canale non porta 2A e il modo di segnare che una persona ha ascoltato.
- Fino a quella PR, dove `docs/pilota/WORKSTREAM_A.md` dice «finché DEC-052 è aperta» si legge «finché manca
  quel segno».
- Con 3B serve il tempo di una persona, solo per il primo gruppo: qualche minuto per registrazione, più la
  durata intera di quelle da ascoltare tutte.
- Cambiano `docs/pilota/WORKSTREAM_A.md` (sezioni 5 e 9) e la riga «Confine della seduta» di CONTRATTI,
  sezione 7 A.

Decided by: owner · Date: 24 dicembre 2026 · Affected components: workstream A, `code-nodes/session-boundary.js`,
`docs/pilota/CONTRATTI.md` (sezione 7 A).

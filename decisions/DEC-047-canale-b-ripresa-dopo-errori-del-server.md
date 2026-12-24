# DEC-047 — Canale B: una fonte fermata da errori del server si riprova una volta al giorno

Status: DECIDED (20 novembre 2026, owner nella sessione del coordinatore; confermata dall'owner il
23 novembre 2026 nel messaggio che apre la chat del canale B sui Carabinieri; registrata dal builder
del canale B il 23 novembre 2026)
Supersedes: nessuna entry. Cambia una regola che stava solo nel contratto
(`docs/pilota/CONTRATTI.md`, sezione 7 B, «Raccolta»: «cinque di fila lo fermano»), dove un host
fermo, per qualunque motivo, ripartiva solo a mano. DEC-045, punto 2, resta com'è: la misura di
GDELT è fuori da questa regola.
Blocks: niente. La PR del canale B che la porta nel contratto e nel codice segue questa.

Question: una fonte della raccolta delle notizie che si è fermata dopo cinque errori del server, o
richieste senza risposta, di fila deve aspettare che qualcuno la riaccenda a mano?

Contesto:
- Il 13 novembre 2026 `carabinieri.it` ha risposto con un errore del server cinque volte di fila e
  la raccolta ha fermato l'host, come vuole la riga «Raccolta». Lo stop è stato tolto il 20
  novembre, su scelta dell'owner (`PASSAGGIO_2026-11-20_mattina.md`, punto 15, nella cartella dei
  passaggi su Drive): l'host è rimasto fermo sette giorni.
- Le pagine salvate il 20 novembre risalgono fino al 18: i comunicati usciti dopo la fermata e
  prima del 18 novembre non sono mai entrati (conto del 23 novembre sulle 124 pagine salvate in
  `B Notizie/originali/`).
- Non era un blocco: `robots.txt` si leggeva e la pagina era quella vera; l'avviso del 13 novembre
  è rimasto non letto per quei sette giorni (`PASSAGGIO_2026-11-23_analisi-chat-05b-06-7.md`,
  sezione 3 B, nella stessa cartella).
- Il canale A ha già una regola di questo tipo: cinque errori di fila fermano l'host «fino al giorno
  dopo» (`CONTRATTI.md`, sezione 7 A, «Raccolta»).

Options: le parole della domanda fatta all'owner il 20 novembre non sono nel passaggio, che ne
registra l'esito: per i Carabinieri l'owner ha scelto «riaccendi e riprova», e ha approvato la
regola nuova scritta qui sotto. L'alternativa che resta è la regola di prima: un host fermo resta
fermo finché qualcuno non lo riaccende.

Claude recommendation: il passaggio del 20 novembre non registra un consiglio; «hai approvato» dice
che la regola l'ha proposta il coordinatore. Il builder del canale B, che registra la scelta il 23
novembre a decisione presa, è d'accordo: un errore del server non è un rifiuto della fonte, e un
fermo che aspetta una persona ha tenuto l'host fermo sette giorni.

Owner's words:
- 20 novembre 2026, come le registra il coordinatore (`PASSAGGIO_2026-11-20_mattina.md`, punto 15):
  «Tua scelta: **riaccendi e riprova**. […] Hai approvato anche la regola nuova: una fonte fermata
  **solo** da errori del server o da mancate risposte si riprova una volta al giorno. Non vale per
  «accesso negato», «troppe richieste», captcha o pagine di blocco.»
- 23 novembre 2026, nel messaggio che apre la chat del canale B: «A parte, già approvata da me il 20
  novembre e non ancora fatta: la ripresa una volta al giorno dopo gli errori del server (mai per
  accesso negato, troppe richieste, captcha o pagine di blocco; GDELT escluso), con il difetto del
  robots.txt servito come HTML nella stessa PR.» E, per tutto il lavoro: «Non aggirare nessun
  blocco.»

## Regola

1. Una fonte della raccolta delle notizie fermata **solo** da errori del server o da mancate
   risposte si riprova una volta al giorno.
2. La regola non vale, mai, per «accesso negato», «troppe richieste», captcha o pagine di blocco.
3. La misura di GDELT è esclusa.

Che cosa la scelta non dice, e che il builder ha letto così nella PR che segue. Sono letture, dette
come tali nella riga «Raccolta», e l'owner può cambiarle:
- **Le altre fermate.** «Solo» è letto alla lettera: non si riprova nemmeno una fonte fermata dagli
  altri segnali della riga «Raccolta», che l'owner non nomina: un 401, una pagina di accesso, un
  rinvio verso un altro host, e il `robots.txt` dell'host (regole che escludono la pagina, una
  pagina al loro posto, un 4xx).
- **Chi le riaccende.** Per il canale B non era scritto. Una fonte fermata da un segnale di blocco
  riparte solo quando l'owner lo dice, e la fermata la toglie allora il coordinatore: è la regola
  del canale A (`CONTRATTI.md`, sezione 7 A) e della misura GDELT (DEC-045, punto 2), è quello che
  è successo il 20 novembre, e segue da «Non aggirare nessun blocco».
- **«Una volta al giorno»** è una sola prova al giorno: una richiesta di `robots.txt` e, se le
  regole lo permettono, una della pagina. Il canale A, dal giorno dopo, riapre invece l'host per
  intero.
- **Quando.** Nella prima corsa di ogni giorno di Roma dopo quello della fermata: con la raccolta
  di oggi, sempre alle 00:07 di Roma. Una fonte che di notte è in manutenzione fallirebbe la prova
  ogni giorno.
- **La fonte riparte** se alla prova la pagina risponde, anche con un errore che non è del server
  (un 404, per esempio); se risponde ancora con un errore del server, o non risponde, resta ferma
  fino al giorno dopo.
- **Un solo avviso.** Una prova fallita non scrive un altro avviso: l'avviso è quello del giorno
  della fermata, e dopo non ne arrivano altri finché la fonte resta ferma. Il registro di ogni
  corsa dice quali fonti sono ferme, da quando e come ripartono.
- **Un segnale di blocco durante la prova** ferma la fonte finché l'owner non dice altrimenti, con
  l'avviso.

Impact:
- Con la PR del canale B che segue questa: `docs/pilota/CONTRATTI.md`, sezione 7 B, riga «Raccolta»;
  `code-nodes/news-collect.js`, con i test in `tests/test_news_collect.js` (T-B-RC); il flusso
  `staging_B_notizie_raccolta`, esportato in `workflows/`, con «La raccolta delle notizie» in
  `workflows/README.md`, che dice come si riaccende un host quando l'owner lo dice.
- La stessa PR porta, come ha chiesto l'owner, la correzione del `robots.txt` servito come HTML, che
  tocca l'ultima frase della riga «Raccolta». Non fa parte di questa decisione: la regola per cui
  una pagina al posto delle regole ferma l'host c'era già.
- Richieste in più: al più due al giorno per ogni fonte ferma per errori del server. Spesa: zero.
- Niente in produzione. DEC-045, la riga «Misura GDELT» e la raccolta del canale A restano
  invariate; gazetteer, prompt, registro dei venue, lane gate e CI invariati.

Decided by: owner · Date: 20 novembre 2026, confermata il 23 novembre 2026 · Affected components:
canale B del pilota (la raccolta oraria delle notizie), `docs/pilota/CONTRATTI.md` (sezione 7 B),
`code-nodes/news-collect.js`, `staging_B_notizie_raccolta`, `workflows/README.md`.

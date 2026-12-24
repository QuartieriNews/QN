# DEC-056 — Canale C: l'impronta della fonte cambia anche quando l'evento è uguale

Status: DECIDED (24 dicembre 2026, owner nella sessione del coordinatore, sulle opzioni poste dal
coordinatore): **B**, il percorso senza il server.
Blocks: nothing.

Question: nell'impronta che dice se la fonte è cambiata, dell'immagine quanto conta?

Contesto:
- L'impronta (`source_hash`, fase 2.2) comprende l'indirizzo dell'immagine senza i parametri (T21).
  Facebook però dà la stessa immagine da server diversi, e il server oggi conta.
- Misura del 24 dicembre 2026 sugli eventi salvati. Fra due raccolte della stessa sera l'impronta è diversa
  in 7 eventi su 7, e nessuno è cambiato. Fra due raccolte a 17 giorni di distanza è diversa in 57 su 57;
  titolo o testo sono cambiati in 6.
- Effetto di oggi, piccolo: nessun flusso salta un evento per l'impronta. La userà solo la regola «titolo vuoto
  a fonte uguale, il file resta», che arriva con il flusso `staging_C_canonico` e che così quasi non protegge:
  il file torna in coda.
- Quando servirà a saltare gli eventi, ogni impronta diversa farà rifare l'evento da capo, con nuove chiamate
  ai modelli.
- La coda di revisione non usa l'impronta.

Options:

| Dell'immagine conta | Impronte diverse la stessa sera | A 17 giorni |
|---|---|---|
| A. tutto l'indirizzo, come oggi | 7 su 7 | 57 su 57 |
| B. il percorso, senza il server | 1 su 7 | 35 su 57 |
| C. niente | 1 su 7 | 24 su 57 |

Claude recommendation: B. Toglie il rumore dei server e un'immagine nuova conta ancora: con C, 11 eventi che
hanno cambiato solo l'immagine resterebbero con quella vecchia.

Owner's words, 24 dicembre 2026: «Sì, tutti e due», alla domanda «per capire se un evento è cambiato, ignoro il
server da cui arriva l'immagine. […] Seguo i consigli?», posta insieme a DEC-058.

Impact:
- Le impronte già scritte risultano diverse una volta sola, alla prima rilettura. Oggi succede a ogni lettura.
- Resta un rumore che nessuna delle tre opzioni toglie: in 13 dei 57, immagine a parte, cambia solo l'indirizzo
  del luogo, che Facebook a volte dà e a volte no. L'indirizzo serve a trovare la zona, quindi non si toglie
  dall'impronta senza una misura, da fare prima di usarla per saltare eventi.
- Con B o C cambiano la fase 2.2 e T21 nella specifica, e due nodi.

Decided by: owner · Date: 24 dicembre 2026 · Affected components: `code-nodes/compute-source-hash.js` e il suo test,
`code-nodes/canonical-event.js` (il confronto dell'immagine ha lo stesso difetto), specifica v2.5 fasi 2.2 e 2.4.

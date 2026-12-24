# DEC-053 — Canale C: un evento senza immagine, o che forse è un doppione, esce o aspetta?

Status: DECIDED (24 dicembre 2026, owner nella sessione del coordinatore, sul consiglio posto dal
coordinatore): **B** per tutti e due i motivi.
Supersedes in part: DEC-042, regola 1, solo per questi due motivi: l'evento va in coda e intanto esce,
se ha passato la seconda verifica.
Precisa: DEC-025, regola 4: il doppione dubbio non si fonde, va in coda e intanto esce.
Blocks: nothing.

Question: un evento a cui manca solo l'immagine, o che forse è lo stesso di un altro, esce sulla pagina
mentre una persona lo controlla, oppure aspetta?

Contesto:
- Sugli altri dubbi la regola c'è già: se è ambiguo un elemento necessario, quartiere compreso, il
  contenuto non si pubblica e va in coda (DEC-015, che DEC-042 porta nel pilota). Questa voce non la
  riapre.
- La specifica v2.5 (parte I, sezione 9) dice invece che `requires_review` manda un elemento in coda senza
  fermarne la pubblicazione. Il segno copre sia questi due motivi sia quelli di DEC-015, e nel pilota le
  due regole si contraddicono.
- Il gazetteer dice già che l'immagine che manca e il sospetto di doppione segnalano e non bloccano
  (`gazetteer.json`, `reject_reasons`).
- Sui doppioni DEC-025, regola 4, dice due cose: «Ogni caso dubbio o non previsto va nella coda di
  revisione e non si fonde», e «due eventi pubblicati entrambi sono un difetto minore di un evento vero
  nascosto». Non dice se intanto i due escono.

Si può rispondere in modo diverso per i due motivi.

Options:
A. Aspettano. Niente esce prima dello sguardo di una persona. Un evento vero può restare nascosto fino a
   dopo la sua data, e ogni evento senza immagine passa dalla coda.
B. Escono, e una persona li controlla dopo. Il lettore può vedere due volte lo stesso evento, o un evento
   senza immagine. Per ogni altro dubbio l'evento aspetta, e in ogni caso esce solo se ha passato la
   seconda verifica.

Claude recommendation: B. Segue la seconda frase di DEC-025 e quello che dice il gazetteer. Un motivo nuovo,
che nessuno ha previsto, aspetta.

Owner's words, 24 dicembre 2026: «Applica i tre consigli», in risposta a tre domande poste insieme. Questa diceva:
«Evento senza foto, o che forse è un doppione: consiglio di farlo uscire e di controllarlo dopo. Si può vedere due
volte lo stesso evento, ma non se ne perde uno vero. Per ogni altro dubbio aspetta.»

Impact:
- Le pagine di prova, private, seguivano già B in via provvisoria: ora è la regola. Nessun evento è pubblicato oggi.
- B chiede che ogni segno dica il suo motivo: la fusione lo fa già, gli altri passi vanno controllati.
- Cambiano CONTRATTI, sezione 7 C, e la specifica alla voce `requires_review`.

Decided by: owner · Date: 24 dicembre 2026 · Affected components: `tools/site/project_events.py`,
`code-nodes/merge-duplicate-events.js`, `docs/pilota/CONTRATTI.md` (sezione 7 C), DEC-025, DEC-042.

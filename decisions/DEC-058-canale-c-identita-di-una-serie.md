# DEC-058 — Canale C: con quale id si riconosce una serie di Facebook

Status: DECIDED (24 dicembre 2026, owner nella sessione del coordinatore, sulle opzioni poste dal
coordinatore): **A**, l'id della prima data.
Blocks: nothing.

Question: con quale id si riconosce una serie nuova, se quello che Facebook dà è l'id della data mostrata e
cambia quando mostra la data seguente?

Contesto:
- La specifica v2.5, fase 2.1, usa l'id dell'evento letto. In tutte le 157 letture di serie salvate quell'id è
  quello di una delle date della serie.
- Quindici coppie di letture della stessa serie: in 8 l'id mostrato è cambiato. In tutte e 8 la prima data
  della serie ha lo stesso id nelle due letture.

Options:
A. L'id della prima data in ordine di tempo. È stabile in 8 casi su 8. I file di serie già scritti tengono la
   loro identità.
B. L'id mostrato, più la ricerca del file precedente con gli id di tutte le date. Basta finché il file c'è;
   se manca, o se la fonte toglie date, la stessa serie può nascere due volte.
C. Una chiave nostra, da organizzatore, titolo e luogo. Più fragile: i titoli cambiano.

Claude recommendation: A.

Owner's words, 24 dicembre 2026: «Sì, tutti e due», alla domanda «una serie di date si riconosce dal codice della
prima data. Seguo i consigli?», posta insieme a DEC-056.

Impact:
- B è quello che il codice fa oggi, in via provvisoria (DEC-049, punto 5): resta finché la PR del canale non porta A.
- A cambia la fase 2.1. Se la fonte toglie la prima data, nemmeno la ricerca di B trova il file, che porta l'id
  di quella data, e la serie può nascere due volte. Finora non è successo: la prima data è la stessa in tutte e
  15 le coppie, e in 14 era già passata alla seconda lettura. Per chiudere anche questo caso il file dovrebbe
  conservare gli id di tutte le date.
- In archivio c'è già una serie con due file, da unire a mano.

Decided by: owner · Date: 24 dicembre 2026 · Affected components: `code-nodes/canonical-event.js`, specifica v2.5 fase 2.1, DEC-025.

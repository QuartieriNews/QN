# tools/site — le pagine di quartiere del pilota, private

Scopo: **guardare** le sei pagine del pilota (DEC-048) con dati veri. Non decide la piattaforma
e non va pubblicato: ogni pagina porta `noindex`, che chiede ai motori di ricerca di non
mostrarla ma non la chiude a chi ha l'indirizzo.

Che cosa fa vedere (`docs/PROJECT_VISION.md`, sezione 2; specifica v2.5, fase 2):

- i blocchi Eventi, Municipio e Notizie. Un blocco può essere vuoto senza che la pagina lo
  sia: allora lo dice con una frase, mai con un segnaposto. «Se ne parla» non si mostra
  finché il pilota non legge nessun gruppo: è il blocco facoltativo di DEC-014;
- gli eventi dei prossimi 14 giorni: prima la zona, poi il resto del Municipio, poi la
  città, finché non si arriva alla soglia di DEC-014. Ogni gruppo di riserva ha il suo
  titolo e dice che serve a completare la pagina (DEC-006: la forma è ancora aperta, questa
  è una proposta); ogni voce porta l'etichetta della propria zona;
- le date con l'anno. Di un evento già cominciato si dice «fino al», mai l'inizio passato,
  e viene dopo quelli che devono ancora cominciare;
- i luoghi con più di 3 date nella finestra, su una riga sola che si apre;
- «In evidenza»: gli eventi della zona riportati da più canali. Li conta `project_events.py`
  fra le copie fuse in un evento (DEC-025), per sito: senza copie, il blocco non compare;
- il credito a chi organizza e il collegamento alla fonte (DEC-102), anche nelle righe aperte;
- nella pagina iniziale «Metodo», la nota di DEC-019. Dice che il secondo controllo non passa
  ancora su tutte le voci (DEC-042). **Le manca** l'indirizzo per segnalare un errore o
  chiedere una rimozione (DEC-020, DEC-102): lo dà l'owner, prima che altri vedano le pagine.

L'indirizzo di una pagina è `<zona>/`, come in DEC-018: il file è `<zona>/index.html`. Ogni
file sta in piedi da solo, non carica niente da fuori e segue il tema chiaro o scuro.

## File

- `build_site.py` — il generatore: `index.html`, che elenca i quartieri, e una pagina per zona.
- `project_events.py` — dai file canonici degli eventi (specifica v2.5, uno per evento, nella
  cartella `C Eventi` dello staging) ricava il JSON che legge `build_site.py`, con date e ore
  di Roma (`docs/pilota/CONTRATTI.md`, sezioni 2 e 7).
- `site.css`, `look.py` — l'aspetto neutro, e la lettura di un altro (qui sotto).

I dati **non** sono nel repository: portano i titoli di altri, che DEC-109 tiene fuori
(decisione dell'owner del 23 ottobre 2026, DEC-022). Gli eventi del pilota stanno nello
staging su Drive; quelli di ottobre 2026 (`events_2026-10.json`) in `QN Hub / 20 Packages /
Prototipo sito 2026-10`.

## Uso

    python tools/site/project_events.py --canonical <copia locale di C Eventi/> --out <events.json>
    python tools/site/build_site.py --events <events.json> \
        --pages prati,centocelle,ostia,garbatella,monteverde,montesacro --out <cartella>

## L'aspetto

`--marchio <cartella>` cambia l'aspetto neutro delle pagine. La cartella sta **fuori dal
repository**, che è pubblico: dentro un repository il comando la rifiuta. Contiene
`brand.json` e i file che nomina; se qualcosa non torna, il comando dice che cosa e si ferma
prima di scrivere. Le chiavi, tutte facoltative:

- `titles`: `home`, `events`, `administration`, `news`, `pages` e `method`, ognuno in uno o
  due pezzi; `page` ne ha uno, che segue il nome del quartiere. `intro`: la frase iniziale;
- `colours`: un `#RRGGBB` per Municipio, sotto il testo bianco. Il contrasto lo controlla chi
  prepara la cartella;
- `drawings`: SVG senza `xmlns`, con `aria-label`, o `aria-hidden` se ornano soltanto. `name` e `home` sono
  uno, `pages` e `cards` uno per zona;
- `style`: un CSS che viene dopo `site.css`, senza barre rovesciate. `fonts`: `family`, `style`, `weight`, `file` (woff2).

I test (`tests/test_site_prototype.py`, `tests/test_project_events.py`) girano su esempi inventati.

Che cosa **non** è deciso qui: la piattaforma, la forma del ripiego per le pagine magre
(DEC-006), l'ordine dei blocchi e quante voci mostrare prima di «vedi gli altri».

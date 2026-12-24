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
- nel blocco Municipio le sedute e gli atti insieme: prima le sedute ancora da tenere, contate
  a parte, poi dal fatto più recente. Prima il quartiere, poi il Municipio; la città solo sotto
  la soglia di DEC-014, e al massimo due voci (una proposta). I Municipi che il pilota non legge
  lo dicono sempre, con o senza voci, senza promettere una data (DEC-048, punto 3);
- nel blocco Notizie i fatti con tutte le testate nominate (DEC-108): quelli del quartiere e
  quelli del Municipio intero, mai di tutta Roma (DEC-050, punto 3) né di un altro quartiere;
- nella pagina iniziale «Metodo», la nota di DEC-019. Dice che il secondo controllo non passa
  ancora su tutte le voci (DEC-042);
- nella stessa nota e in fondo a ogni pagina, l'indirizzo per segnalare un errore o chiedere
  una rimozione (DEC-020, DEC-102): lo ha dato l'owner il 24 dicembre 2026, ed è la costante
  `CONTACT` di `build_site.py`. Le pagine non promettono un tempo di risposta (DEC-020).

**Solo le voci controllate e pubblicabili.** Sono due cose diverse: `stato` è `verificato` se è
passato il secondo controllo (DEC-042), `pubblicabile` è `true` se le regole del canale la
lasciano uscire (per le notizie, DEC-108). Se una manca, la voce non si vede. Con `--bozze` si
vede anche il resto, ogni voce con l'etichetta «Bozza», un avviso in cima a ogni pagina e il
conto delle bozze nella pagina iniziale. Le pagine non mostrano foto, e i testi sono scritti da
noi: chi prepara i dati non ci mette frasi altrui.

L'indirizzo di una pagina è `<zona>/`, come in DEC-018: il file è `<zona>/index.html`. Ogni
file sta in piedi da solo, non carica niente da fuori e segue il tema chiaro o scuro.

## File

- `build_site.py` — il generatore: `index.html`, che elenca i quartieri, e una pagina per zona.
- `project_events.py` — dai file canonici degli eventi (specifica v2.5, uno per evento, nella
  cartella `C Eventi` dello staging) ricava il JSON che legge `build_site.py`, con date e ore
  di Roma (`docs/pilota/CONTRATTI.md`, sezioni 2 e 7).
- `projections.py` — legge i file di notizie, sedute e atti e decide che cosa si può mostrare.
- `site.css`, `look.py` — l'aspetto neutro, e la lettura di un altro (qui sotto).

I dati **non** sono nel repository: portano i titoli di altri, che DEC-109 tiene fuori
(decisione dell'owner del 23 ottobre 2026, DEC-022). Gli eventi del pilota stanno nello
staging su Drive; quelli di ottobre 2026 (`events_2026-10.json`) in `QN Hub / 20 Packages /
Prototipo sito 2026-10`.

## I dati

Un file JSON per tipo. Gli eventi (`--events`) sono l'uscita di `project_events.py`:
`{"reference_date", "events": [...]}`. Notizie (`--news`), fatti delle sedute (`--sessions`)
e atti (`--acts`) hanno la stessa forma fra loro, `{"reference_date", "items": [...]}`:

| Chiave | Valore |
|---|---|
| `id` | il `content_id` della voce |
| `stato` | `verificato` oppure `bozza non verificata`. Un evento fuso è verificato solo se lo sono anche la copia che comanda e ogni copia che gli ha dato un campo (`pilot.lead` e `pilot.filled_from`) |
| `pubblicabile` | `true` oppure `false`. Per le notizie viene da `pilot.pubblicazione` e dal raggruppamento (`docs/pilota/CONTRATTI.md`, sezione 7 B); per gli eventi è `false` se la zona va ricalcolata (`pilot.geo_recompute`) o se l'elemento è in coda (`requires_review`), tranne quando le sole ragioni sono uno dei due codici di DEC-053 (`SHOWN_IN_REVIEW`: manca l'immagine, forse è un doppione) e un doppione dubbio (`duplicate_doubt`, in coda o no: DEC-025, regola 4). I segnali che c'erano prima della fusione (`pilot.merge_review.flags`) e l'attesa del gruppo (`merge_deferred`) non sono ragioni. Un codice nuovo, o un `requires_review` senza una ragione, lo tiene fuori |
| `title`, `text` | parole nostre; `text` può mancare |
| `date` | il giorno del fatto, della seduta o dell'atto, a Roma: `YYYY-MM-DD` |
| `publication_zone_id`, `municipality_code`, `geo_level` | la geografia canonica (`docs/pilota/CONTRATTI.md`, sezione 2) |
| `also_zone_ids` | facoltativo: le altre zone che il fatto tocca |
| `sources` | `[{"name", "url"}]`: chi lo dice. Tutte hanno un nome, almeno una il collegamento. L'organo e il giorno non si ripetono qui |
| `body`, `minute` | per le sedute: l'organo e il minuto della registrazione, che è la prima fonte |
| `kind`, `number`, `session_dates` | per gli atti: il nome del tipo, il numero, i giorni delle sedute convocate |

Una voce a cui manca un campo necessario, o con un campo di tipo sbagliato, non si mostra, e il
comando dice quante ne ha lasciate fuori. Un file che manca è un blocco vuoto. `reference_date`
è il giorno a cui i dati sono aggiornati, non quello in cui il file è scritto: se è diversa da
quella degli eventi, lo dicono il blocco e la pagina iniziale.

## Uso

    python tools/site/project_events.py --canonical <copia locale di C Eventi/> --out <events.json>
    python tools/site/build_site.py --events <events.json> --news <fatti.json> \
        --sessions <sedute.json> --acts <atti.json> \
        --pages prati,centocelle,ostia,garbatella,monteverde,montesacro --out <cartella>

Con `--single <file.html>` al posto di `--out` le stesse pagine finiscono in un file solo, da
aprire o da mandare a chi le deve guardare; `--avviso "<testo>"` mette una riga in cima, per
esempio per dire che gli esempi sono inventati.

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

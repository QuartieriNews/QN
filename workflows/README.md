# workflows/

n8n workflow JSON exports, one file per workflow. Naming:
`scrape-fb-events-rome.json` for the definitive events workflow; add others as they exist.

**The rule that makes this folder worth having:** no structural change in n8n without
re-exporting the workflow and opening a PR with the new JSON. n8n Cloud keeps no readable
diff between versions; this folder is that diff. If production and this folder diverge,
the divergence is a defect — fix it by exporting, not by editing the JSON here.

How to export: n8n → open the workflow → menu (⋯) → *Download*. Commit the file unmodified.

`staging_*.json` are the staging workflows of the pilot (docs/pilota/CONTRATTI.md), exported
the same way but without their static data, which holds the state of the runs.
`tests/test_workflow_exports.js` checks that every Code node taken from `code-nodes/` is that
file byte for byte.

**`active` in an export** is the state the workflow had on n8n when it was exported, on the day of
the commit that brings the file: `true` if it was on, `false` if it was off. Switching a workflow
on or off is not a structural change; the export keeps the state of its day until the workflow is
exported again. An export taken with the API (`GET /workflows/{id}`, docs/pilota/WORKSTREAM_A.md,
section 8, point 9) takes `active` and `versionId` as n8n gives them, and each node with every key
n8n gives. The test checks that every export says `true` or `false` (T-WF-attivo). It does not
compare `active` across files: two exports can be of different days, so whether a workflow that is
on has its error workflow on too is checked on n8n, not here (docs/pilota/WORKSTREAM_A.md, section 8,
point 4).

**`staging_C_*` are off, and stay off until the defects found in the review of their first export
(PR #48) are fixed.** They are in the workflows as they stand; the fix goes to n8n and comes back
here as a new export, in the pull request that turns channel C on again. Any other finding of that
review counts the same way, even if it is not listed here. Fixed so far:
`staging_C_write_canonical` and `staging_C_update_canonical` look each name up before they write
and write one call at a time (below, «The canonical write»); in `staging_C_fb_events_fetch` only a
`SUCCEEDED` run reaches the dataset, the wait ends after 75 minutes, and every run that ends,
failed or not, writes its settled cost (`code-nodes/apify-run.js`), a run that succeeded with the
count of its events. «Start Apify run» gives the run its own timeout (`APIFY_TIMEOUT_S` in
`apify-run.js`), so Apify stops a run before the wait ends and the wait reads its last state; on 16
November 2026 it is not yet tried with a run. The three Apify nodes use the credential «Bearer Auth
account»: until the owner shared it with the workflow's project, on 14 November 2026, the n8n API
refused a change to one of them; since then it saves one, as it saved this timeout. «Carica costo», the
node that writes the cost file, carries «Google Drive account» like the other two Drive nodes of the
workflow since 18 November 2026 (T-C-costo). Still open:

- `staging_C_fusion`: nothing reads `pilot.geo_recompute`, so an event whose venue, address or
  coordinates came from another source keeps its old geography; the gazetteer resolution has
  to run before «Aggiorna», leaving `human_verified` geography as it is.
- `staging_C_fusion`: while the editorial filter has not passed its calibration every Facebook event
  is written with `editorial_uncertain`, so every group with a Facebook copy waits; and nothing yet
  writes into the file the decision a person takes in the queue, so no such group can merge.
- `staging_C_fusion` and the canonical write (below) can run at the same time, and fusion then
  writes back a copy older than the one the write wrote; the two have to run one after the
  other, or the write has to check the revision it read. Fusion does not take the write's
  reservation yet.
- `staging_C_fb_events_fetch`: a retried call starts a second paid run, because nothing that a
  second execution can see records the call before «Start Apify run» (the workflow's static data
  is saved only when an execution ends).
- `staging_C_fb_events_fetch`, «Get dataset items»: the cost of a run that succeeded comes after
  its dataset, for the count of its events (the owner's choice of 14 November 2026, PR #51), so a
  dataset read that fails stops the execution before the cost is written. The node has no retry
  yet.
- The cost of a run does not yet reach `pilot.costo` of the events it gave: the canonical writer
  has to read it from `C Eventi/costi/`.
- `staging_C_fusion`: every file of `C Eventi` is downloaded and compared on every run, with no
  bound on the files read or on the time of the execution.
- `staging_C_fusion`: two files of one event in `C Eventi` stop the whole run until one is taken away.

**The canonical write.** `staging_C_write_canonical` and `staging_C_update_canonical` are one flow
under two webhooks, with the same nodes; what each accepts, and the rules, are in
`code-nodes/canonical-write.js`. A request it refuses stops before anything is written, with n8n's
own error. Any other call saves its reservation in `C Eventi/scritture/` before any canonical write
(`prenotazione_<day>_<start>_<execution>.json`, `<day>` being the UTC day of `<start>`, with the
names of its files and never their text), waits 5 seconds, reads the reservations again and goes on
only when no earlier one still holds and its own still does (a call resumed more than 120 minutes
after its reservation stops; one that pauses that long after its turn is not stopped, as Drive gives
no fencing token); otherwise it stops and answers 409, and a later retry is safe. The reading after 5 seconds sees the reservations Drive already lists: one saved just before
but not yet listed does not stop the call, and two calls may then write together; the
duplicate this can leave is found by the next call that writes that name (T24). Each file is then
looked up by its exact name (specification v2.5, phase 5.2) and created, updated or left unchanged,
and the outcome, `esito_<day>_<start>_<reservation id>.json` in the same folder, frees the calls
after it. The answer is that outcome, a body with `status`: 200 when every file is written or
unchanged, 500 when one is not, or when a reading or a step of code failed after the reservation,
which the outcome records. A call that dies outright, or whose outcome cannot be saved, holds the
calls after it for the 120 minutes of the rule. A long call may answer after its caller has given
up: its outcome is still in `scritture/`. The listing of `C Eventi/` reads the whole folder, so its
time grows with the archive that the folder keeps; reading only the names of the call, in batches,
changes the flow and is not done yet. Both were saved in n8n on 16 November 2026, with the
workflows off, and n8n kept every node and setting; the four Code nodes were saved again from these
exports on 17 November 2026, still off, and n8n read back gave these exports node for node. On 18
November «Prenotazioni» lost its error output, «Prima della lettura» came before it and the four
Code nodes took the new turn: both were saved again from these exports that day, still off, after
n8n was found equal to the earlier exports, and n8n read back gave those exports node
for node, with the versionIds of that day. On 19 November «Elenco C Eventi» took the shape of
«Prenotazioni» and the four Code nodes the new plan: on 20 November, after the merge, both were
saved again from `main`, still off, after n8n was found equal to the exports of 18 November, and
n8n read back gives these exports node for node, with the versionIds they carry (`268bc318…` for
`staging_C_write_canonical`, `744ece96…` for `staging_C_update_canonical`). Read in the sources
of n8n 2.48.4 (`n8n-core` and `n8n-nodes-base`), not tried: a
merge in append mode runs with the inputs that received data; a node with an error output and
`alwaysOutputData` sends an empty item to its main output beside the error item, so «Prenotazioni»
keeps its error item on its one output and «Turno» throws it to its error route (T29); a Drive
search that finds nothing gives no item, and with `alwaysOutputData` one empty item; a Drive
reading that fails gives an item with `error`, retried before it is given; the Wait node, version
1.1, counts in seconds. Not yet tried in n8n, with the workflows off: that the listing returns
`md5Checksum` (without it a file is updated, never duplicated), what the error item of a Code node
carries, `$('Nuovo?').item` after the Drive nodes, and the id that «Aggiorna» returns. «Aggiorna»
retried sends the same bytes to the same file again: a Drive revision more, no file more; n8n
retries on the error of its first item, and a later item that fails goes to «Non aggiornato». A Drive
node that fails outside its own handling of each item gives back its input on its main output:
«Prima della lettura» makes that input a marker, never the call's own reservation, and «Turno»
throws it to its error route (T27, T29). «Elenco C Eventi», the listing of `C Eventi/`, has the
same shape as «Prenotazioni», one output and `alwaysOutputData`: a listing that Drive returns empty
reaches «Piano» as an empty item, one that fails as its error item, one that fails outside its
handling of each item as the input it was given. «Piano» throws each to its error route, the error
item with the error of the reading (T29): a listing of `C Eventi/` that does not show `scritture/`,
an empty one too, stops the call before any canonical write, with its outcome (T-C-elenco-vuoto).

### The canonical run

`staging_C_canonico` takes a saved original of `C Eventi/originali/` or `C Eventi/fixture/` and gives
the canonical file of each event: `canonical-event.js`, `geo-resolve.js`, `event-review.js` and
`canonical-run.js`, in the order of the specification. It reads no source and starts no Apify run. The
call is a POST with the header credential of the staging webhooks:
`{"file_id": "<Drive id>", "discovery_strategy": "manual_url_collection", "retrieved_at": "<UTC>"}`,
and, if wanted, `original` (the file's name), `collected_at`, `event_ids`, `limit`, `write` and
`only_new` (`code-nodes/canonical-run.js`). One event at a time goes through the models: the second
verification keeps to the pace the account has with its provider, so a run takes few events, and one
that is late stops asking and says which events it left. The account has 100 second verifications a day:
past them a new event is made all the same, and stays in the queue with `second_verification_missing`;
one that has a file keeps it as it is, and is among those not made. So does one whose title comes back
empty while its source and its dates are the same.

Every run leaves one file, `canonico_<execution>.json`, also when it makes no event. It goes to
`C Eventi/prove/`, or to `C Eventi - da approvare/`, beside `C Eventi/`, when it read pages of the
registry (DEC-024, point 3). It is the only record of a run that succeeds, because n8n keeps none: the
originals have the contacts of people in them. It has what was asked, the events, how many rows the
original had and what became of each, the calls to the models with their answers' status and tokens, and
the cost, which goes to `C Eventi/costi/` too; `costs_not_saved` names the entries that did not get there.
A run that fails may leave no file, and n8n keeps it, original included, until it deletes it by itself.

A file goes to `C Eventi/` only through `staging_C_write_canonical`, which has to be on, and only when
the call has `write: true` and `collected_at`, the event was read from its own address, not from a page
(DEC-102), and, unless `only_new` is `false`, it has no file yet. That address is the `source.url` of the
file, also when the row that stays is one a page gave, until its date leaves the series. It is off, and
nothing calls it on a schedule. A run takes the first events of the original that can still have a file,
so the next run goes on from there. Nothing marks the events of a run that writes none, a reading of registry pages first of all,
or of one that rewrites with `only_new: false`: these ask for their events with `event_ids`, five at a
time; for a series, the id of any of its dates will do. A reading of pages is called with
`registry_page`, and goes to `C Eventi - da approvare/`, never to `C Eventi/prove/`. One run at a time:
`only_new` reads the folder when the run starts, so a second run started before the first has ended takes
the same events, pays them again and writes them again.

Of the defects listed above it closes one for its own events: the cost of the models reaches
`pilot.costo`. The cost of the Apify run that read the original does not yet. The others are of the
fetch and of the fusion and stay open.

### Prova senza Apify

`staging_C_fb_events_fetch` also takes, in place of `startUrls`, a request for a saved dataset, so
the channel can be tried without a paid run: `{"fixture": {"file_id": "<Drive file id>", "limit": 20}}`.
The file holds a dataset as Apify gives it, a non-empty JSON array of events, such as those saved
in `C Eventi/fixture/`; `limit`, a JSON number, may be left out, and it never goes past the events
one run can give (`MAX_FIXTURE_EVENTS` in `code-nodes/apify-run.js`). «Prova?» sends such a request to «Scarica
prova» before any paid call: it never reaches Apify and writes no cost, and its events reach «To
JSON file» and `C Eventi/originali/` where the dataset of a run would, in a file whose name ends in
`_prova`. A body with both `startUrls` and `fixture` stops before any call.

### Atti Web

`staging_D_attiweb_list` starts the night at 1:13, Rome time. Until 18 November 2026 it started at
4:13, and on 13, 16, 17 and 18 November the download stopped at 05:00 UTC, within a minute each
night; on 14 and 15 November it ran past 05:00 without error. On 16, 17 and 18 November Google Drive
answered 403 to «Salva PDF» or «Salva record», «Quota exceeded … Requests per minute», for the
consumer project of the credential (on 13 November only the stop is recorded, not its text). None of
our workflows starts at that minute, and the same credential writes every hour at :07 for the B
collection. A quota shared with others and full at that minute on some nights fits these facts; four
nights do not prove it. The night that starts at 1:13 ends, by the runs of November, at about 3:30
Rome time: before the weekly backup at 4:41 (CONTRATTI.md, «Lo storico»), and in winter and summer
before 05:00 UTC. 1:13 is also outside the hour from 2:00 to 3:00 that the change of time skips in
March and repeats in October, when a schedule there would not run or would run twice. If a night
stops again on a Drive 403, the next step is a Google credential with its own project, which is the
owner's to create.

The night of 19 November 2026 stopped at 02:03 UTC on a block signal of the portal, not on that
quota: «Controllo PDF» of `staging_D_attiweb_download` (execution 1903) had a 403 in answer to a
PDF, and the reading stopped (DEC-033, rule 4). `staging_D_attiweb_list` was then switched off,
and it stays off until the owner decides.

`staging_D_testo` writes the text of the originals already on Drive, one file each in
`D Storico/testi/` (`code-nodes/archive-text.js`, DEC-051). It never asks the portal for anything,
calls no model and costs nothing: the text comes from n8n's own «Extract from File». It starts an
original only in the first 225 seconds of a run, so that the run stays under 300 seconds with the
retries of its last Drive calls, up to a minute, and it takes at most `limit` originals («Inizio»).
The next run goes on from those that still have no text file, so nothing has to be told where to
resume. A reading that failed writes a mark without a text in the same folder: that original goes
last, and after three marks it is left and counted (`lasciati`); to have it read again, somebody
moves its marks away. An original over 20 MB (`troppo_grandi`), or that Drive gives no size for
(`senza_dimensione`), is not opened and is counted too. The register of a run is
`letture/attiweb_testi_<start>.json`; a run with nothing to read writes one only when an original
was left behind in one of these three ways. A higher `extraction` in «Inizio» reads every original
again from its PDF, into a second file beside the first; which of the two counts, `currentTexts`
says, and whoever reads the folder takes its files from there. The weekly backup does not copy the
texts: they are made again from the originals, which it copies. n8n keeps the data of no run, good,
failed or started by hand, because a run carries the texts: a failed run still reaches
`staging_D_avviso` (tried on 24 December 2026 with a flow that only stops), and what it had already
written stays. The two starts of the night, 3:47 and 3:57, come after the reading, which ends at
about 3:30, and before the weekly backup. Together they read at most 120 originals a night, a
little more than the download brings in a day: the 798 of 24 December 2026, read that night with
more starts, would take about seven nights.

### La raccolta delle notizie

`staging_B_notizie_raccolta` reads the sources of channel B every hour (CONTRATTI.md, section 7 B,
«Raccolta»), with `code-nodes/news-collect.js` in its three Code nodes and `code-nodes/news-parse.js`
in «Righe». The state of each host is in the flow's static data, `global.news_collect.hosts.<source>`:
`stopped` (`at`, `reason` and `resume`), `errors_in_row`, `retry_day`, `robots_day`, `robots_allowed`. The register of
every run lists the stopped hosts with `since`, `reason` and `resume`.

**A run that fails.** «Righe» reads the index of the URLs already seen and does not write it; «Visti»
writes it, after «Salva righe». So when a file of the run does not reach Drive the next run gives the
same records again, as long as the source still lists them. A record can then be
in two files, for example when Drive wrote the first one and answered with an error, or when two runs
overlap: the grouping stops the second one (`record_ripetuto`). A run that stops reaches
`staging_B_avviso`, which writes on Drive too: if Drive is still down the notice is lost, and the
failed runs are only in n8n's list of executions. The notice does not name a host stopped in the same
run: the register of the next run does.

**A stop that resumes by itself.** `resume: daily` is the stop that the daily retry of the row
«Raccolta» covers (DEC-047): the register marks the requests of the retry `retry` and, when the
retry reaches the page, says whether the host `resumed`. Nobody clears it by hand, unless the owner
asks.

**A stop that waits for the owner.** `resume: owner` is every other stop of that row. The run that
stops a host writes `AVVISO_notizie_<start>.json` in `letture/`; a failed daily retry writes none.
The host restarts only when the owner says so, after a person has read, in a browser, what stopped
it. A stop is never cleared to see whether the block is still there.

**Restarting a host, once the owner has said so.** The coordinator, with n8n's API
(docs/pilota/WORKSTREAM_A.md, section 8):
1. no execution of the flow is running (`GET /executions?status=running`), and the hour is not
   within five minutes of its run, at :07;
2. `GET /workflows/{id}`, and in its `staticData` only the host changes: `stopped`, `retry_day`,
   `robots_day` and `robots_allowed` to `null`, `errors_in_row` to 0, so that the next run reads
   the rules again before the page. The index of the URLs already seen (`news_seen`), the other
   hosts and the trigger's own entry go back as they were read;
3. `PUT /workflows/{id}` with the name, the nodes, the connections and the settings as they were
   read, and that `staticData`: n8n's API takes `staticData` with an update of the workflow. An
   update that changes nothing else kept the `versionId` on 20 November 2026, when the stop of
   carabinieri.it was cleared, so the export in this folder stayed as it was. The flow is then
   switched off and on again;
4. a second `GET` shows the host not stopped, the rest of the `staticData` as it was and the nodes
   equal to the export;
5. the register of the next run shows the host asked for its robots.txt and, if the rules allow
   it, for its page;
6. the hand-off note says who asked, when, and what the stop was.

### La misura di GDELT

`staging_B_gdelt_misura` is the two-week measure of DEC-039, point 4, read as DEC-045 says
(`docs/pilota/CONTRATTI.md`, section 7 B, «Misura GDELT», holds its rules): every two hours, at :37
of the odd hours of Rome, thirteen searches of GDELT's free search service (DOC 2.0 API), one at a
time, in an order that turns by one place every two hours. Its Code nodes are
`code-nodes/news-gdelt.js`. A search is sent only after «Prima» has seen that the host did not stop,
answer 429, or fail to answer earlier in the run; it leaves the search it lets go in the static data
(`news_gdelt_request`), where «Dopo la risposta» takes it, so an answer never depends on reading an
earlier node of the loop back. The files of a run go to `B Notizie/letture/` one after the other,
rows, register, alert. Each Drive node retries five times, as in the B collection, and then goes on,
so the execution ends and n8n saves its static data. «Conferma» then makes the windows and the counts
of the run the state of the flow only if the rows and the register were written (every run that is
not past the end writes its rows file, empty when it kept no article, and no register is written
after rows that were not); a stop holds at once with the two counts that go with it, and names a file not written for the next run's register and
alert; a run whose files fail is read again by the next one. A stop holds at once, the one the
close decides on the sixth run with a 429 or the fifth with a server error included: a run whose
files fail is read again, but its stop is not undone. The register carries the
`workflow_version` of «Inizio», which changes with every change of the flow. The flow saves no data of
a successful execution, because the answers carry titles. Its error flow is `staging_B_avviso`, which
writes `AVVISO_B_<time>.json` in the same folder and stays on: n8n does not call an error flow that
is off. The alerts of both reach the owner through the coordinator, who reads `letture/`.

**It reads the search service, not the 15-minute files (DEC-045, point 1).** The owner's words, in
the night mandate of 19 November 2026 (`MANDATO_NOTTE_2026-11-19.md` on Drive): if the files do not
hold on n8n, «Sì, usa la ricerca», with the same data, title, link and hour only. The numbers, read
on 19 November 2026 between 22:45 and 23:10 UTC:
- the translation stream of GDELT, where Italian articles are, gives a GKG file every 15 minutes:
  the latest, 22:45 UTC, is 5.6 MB zipped and 17.7 MB unzipped; at 09:00, 12:00, 15:00 and 18:00
  UTC of the same day the files are 11.4–13.0 MB zipped, and 15.1 MB at 12:00 on 18 November: about
  35–48 MB of text for a daytime quarter of an hour, 96 a day. The title is there (`<PAGE_TITLE>` in
  `V2.1EXTRASXML`, 1,425 of the 1,446 rows of the 22:45 file);
- n8n Cloud, Starter plan, by n8n's documentation («Cloud data management»): 640 MiB of RAM for the
  instance, of which the software takes about 180 MiB, 10 millicore of CPU, and 2,500 executions a
  month for every flow of the pilot;
- of Node's modules, only `crypto` has been tried in a Code node here (`docs/pilota/WORKSTREAM_A.md`,
  section 3), so unzipping goes through n8n's own nodes, which hand the 35–48 MB of text on as JSON
  in the execution (a reading of how n8n works, not tried); one execution per file is 2,880 a month,
  more than the plan, and four files in one execution are 140–190 MB of text;
- an answer of the search service is a few kilobytes.

From this sandbox the service answered 200 twice and then 429 («Please limit requests to one every
5 seconds») with 8 seconds between requests: the limit counts the address, and the sandbox's is
shared. In October the source study had found the same (`docs/sources/CRONACA_PROCESSO_2026-10.md`,
section 5.2: the service «risponde 429 (troppe richieste da un indirizzo condiviso)»; section 5.3,
point 5: «GDELT da un indirizzo non condiviso»).

**The first run on n8n stopped the host (DEC-045, point 2, came after it).** On 19 November 2026 at
23:28 UTC (00:28 of 20 November in Rome), with a one-off schedule: robots.txt answered 404 (no rules),
and the first search, 10 seconds later, answered 429. The host stopped, as the rule of the collection
said then, the other twelve searches were not sent, no window moved, and the run wrote
`gdelt_20261119T232800Z.json` and `AVVISO_gdelt_20261119T232800Z.json` in `B Notizie/letture/`; the
execution was not saved, as its settings say. A 429 at the first request fits an address that n8n
Cloud shares with others, as the sandbox's is shared; one run does not prove it. The flow was then
off from 23:37 to 23:46 UTC. On 20 November 2026, at about 00:44 in Rome, the owner chose «Retry, stop
after 6» (DEC-045, point 2): the flow was saved again with that rule and with the stop cleared from its
static data, and it was switched on, on its schedule. The series of runs with a 429 starts at the first
run: the run of 23:28 UTC on 19 November is the first of the six. The run of 00:37 UTC on 20 November
read one search and then met a 429: it is the second, and the count was set to 2 in the static data at
00:40 UTC (the update kept the versionId). The runs count in a row: while the host is not stopped,
any run without a 429, one that asks nothing included, sets the count back to zero, and the count of
runs with a server error or no answer works the same way. Once the host is stopped, both counts stay
as they are until the restart.
A draft email asking GDELT for access is in the hand-off folder on Drive, for the owner to send.

**Restarting and ending.** A host that stopped, on six runs in a row with a 429, on five with a server
error or no answer, or on any other block signal, stays stopped until the owner says to restart it.
Only then does the coordinator clear `news_gdelt.host.stopped` in the flow's static data and set both
counts of runs in a row, `throttled_runs` and `errors_in_row`, to zero (n8n's API takes `staticData`
with an update of the workflow); the coordinator never restarts it alone. After the measure, from 02:00 in Rome on 4 December 2026, a run asks and writes nothing,
except the first, which writes `AVVISO_gdelt_fine_<start>.json` (if the notice is not written, the
next run writes it): the coordinator then switches the flow off, since every run is still an
execution of the plan. `staging_B_avviso` retries its Drive write five times, as the alert flows of A
and D do.

### Il raggruppamento delle notizie

`staging_B_raggruppamento` groups the news of channel B into facts (`docs/pilota/B_RAGGRUPPAMENTO.md`,
sections 4 to 8), and publishes nothing. It reads the files `notizie_righe_` of
`B Notizie/letture/` between the two starts of «Parametri», the oldest first, with those of any day
that other runs did not finish, and the pages they came from in `originali/`; it asks the model for the schede of each record and for the judgments,
and puts the schede in their facts under the rule in use (DEC-055) and the comparison rule (DEC-043). It writes the Data tables
`staging_B_schede`, `staging_B_fatti` and `staging_B_fatti_confronto`, one report per run in
`B Notizie/prove/` (`raggruppamento_<execution>.json`: numbers, and the ids of the records that
stopped) and its costs in `B Notizie/costi/`. Its Code nodes are `code-nodes/news-group.js`, `code-nodes/news-model.js` and
`code-nodes/news-fact.js`; «Testi dei prompt» holds the two prompts of `prompts/`, byte for byte
(`tests/test_news_model.js`, T-B-R2-09). `tests/test_news_run.js` walks the same stages in the same
order without n8n.

- **The numbers of a run are in «Parametri»:** the window of the files, how many files and how many
  records a run takes, how many judgments it asks at a time and how many times, the bound on the
  spend, counted on the rows of `staging_B_schede`, and `riaccendi`. A run is stopped by n8n at 290
  seconds, but the node in progress goes on writing for a while: the lease lasts 10 minutes and is
  not renewed. A run starts no round of judgments after 200 seconds.
- **`versione`, in «Parametri», is written when the export is built:** the first 16 characters of the
  SHA-256 of `news-fact.js` followed by `news-group.js` (`tests/test_news_run.js`, T-B-R2-41). When
  either file changes the node bodies and this value change together, and the next run writes every
  row of the facts again. It does not redo the unions: a scheda that has its place keeps it (T-B-R4-07).
  When what changed is how schede are joined, `staging_B_fatti`, all but its row `corsa`, and
  `staging_B_fatti_confronto` are emptied by hand, with the flow off; `staging_B_schede` never, because
  it holds the answers already paid. The next runs then place every scheda again from those answers,
  and ask only the judgments whose list has changed; `aperto_il` starts again.
- **An answer that was saved is not paid again; one that was not is.** A run cut in the middle leaves
  its id in the row `corsa`, and the places it took stay: the next one gives a place to the schede that
  are left, from the saved answers, and writes the calls of the cut run in the cost file with its own.
  The answers are saved after the whole group of calls: a cut pays again up to `max_record` schede (120)
  or `max_giudizi` judgments (40), and what they cost the first time is in no row and in no file. That
  is why three runs cut one after the other stop the calls.
- **The bound on the spend** counts the rows, before each group of calls, and a call that does not say
  its use counts as the others do on average, or $0.001 when none says it. It can be passed: by the
  cost of a group that a cut run lost, and in a rare case, two runs cut and one closed, over and over,
  by more. Emptying `staging_B_schede` sets the count to zero.
- **A run writes 500 rows of facts at the most** (`fatti_da_scrivere` in the report says how many are
  left), and the next one goes on: at about 0.4 seconds a row the writing ends before the lease does.
  It takes more than one run when `versione` changes or the two tables of facts are emptied. Until
  `fatti_da_scrivere` is 0 the two tables of facts are not to be compared: one can be behind the other.
- **A file is finished when each of its records has its row, or stopped.** One that is not, because a
  page did not come, or `max_record` or `max_file` left it for later, is in `in_attesa` of the row
  `lettura`; the days asked by a run that was cut are in `finestre` of the row `corsa`. The next run
  reads those files first, whatever window «Parametri» has, and until then they hold the records of
  later files (`file <start>` in `trattiene`). So `da` skips no file left behind, and an open `a`
  leaves for later every file past `max_file`: to try a few days only, close `a` too, or start from
  empty tables. A run that finds the lease taken leaves no trace: its
  window has to be asked again.
- **The row `corsa`** of `staging_B_fatti` holds the lease and must exist before the first run: the
  flow updates it and never creates it, so that two runs cannot both take it. Made by hand, it has
  `chiave` and `tipo` `corsa`, `presa_di` and `presa_scade` empty, and `fatto` `{}`: a run takes the
  lease only if `presa_scade` is still what it read, empty text or null.
- **When a run ends with an error of «Ferma con avviso»** it has already closed: `staging_B_avviso`
  writes the notice in `letture/`, with one of five reasons. *Five answers in a row missed*: the next
  runs ask nothing; once the cause is known the coordinator sets `riaccendi` to `true` for one run,
  then back to `false`. *Three runs in a row cut before their end*: the same, and the executions in
  error say where they stopped (a Data table that is full or lacks a column fails after the calls are
  paid). `riaccendi` is written with the lease: it holds even if that run is cut too, and the runs
  cut before it are still paid (`perdonate`).
  *The bound on the spend*: the same, until `tetto_usd` is raised, which the owner decides. *The
  account of the model has no credit*, even for one call refused: the run starts no other group of
  calls, and the owner adds credit. Then there is nothing to set, `riaccendi` included: the next run
  asks again what was refused. Until then each run asks one group, which costs nothing, and gives the
  notice again. *Every call refused with 429* for another reason, as a rate limit, or with none said:
  the next run tries again by itself; when only some are refused there is no notice.
- **Why a call failed** is in `motivo` of its row and in `motivi` of the report: the status and what
  the service calls the error, never its message, which can name the account: for too many requests
  its `code`, `http_429 rate_limit_exceeded`; without credit its `type` and its `code`,
  `http_429 insufficient_quota credit_balance_exhausted`, and one of the two is enough.
- **A record that waits for an answer** holds the ones after it; `trattiene` in the report, for each
  rule, says which.
- **A record that stopped** (`fermi` in the report) holds nobody, and starts again only by hand. When
  its answers were missed three times, or its file was gone while it waited (`record_non_trovato`: the
  file has to be back first), it has a row, `schede:<record_id>` of `staging_B_schede`: `stato` to
  `mancata`, `tentativi` to 0, and `"ripartito": true` added to the JSON of `record`; the next run
  asks it, wherever its file is, and it takes its place out of order. When its file did not read, or
  its page did not come in three runs, it has none: once the cause is gone, the `<start>` of the file
  moves from `letti` to `in_attesa` in the row `lettura`, and the next run reads the file again. A
  file that was gone while it waited (`file_non_trovato`) goes into `in_attesa` once it is back.
- The flow saves no data of a successful execution, because it carries the texts of the articles. One
  that ends with an error is saved with them and with the whole answers of the service, for as long as
  n8n keeps its executions.
- **To update it** after a change of its files: the new node bodies, prompts and `versione`, by
  script, with the flow off, then the export again; and, when the way schede are joined has changed, the
  two tables of facts emptied («`versione`», above). `news-fact.js` and `news-group.js` go here before
  «Righe» of `staging_B_notizie_raccolta` starts to give a day without an hour (DEC-041): with the old
  files a record that has only its day stops, with the reason `data_illeggibile`.

It is off. The schedule in the export, every three hours, is the one the design counts for normal use
(section 6) and has never run: the trial runs of 24 December 2026 were started one at a time, with a
schedule switched on and off by hand. With these prompts it read the records from 16 to 23 December,
in runs 4069 to 4088, on tables of their own (`staging_B_prova_*`). `news-group.js` changed after them
(DEC-055): what is here has run in the tests, and on the answers of those runs without calling the
model, but not yet in n8n. The runs of before, on more records, had other prompts; the cuts,
the bounds and the notice of the credit were tried with invented answers.

### La voce delle notizie

`staging_B_voce` turns the facts of channel B into items (CONTRATTI.md, section 7 B): the steps of
`code-nodes/news-item.js`, with the two prompts of `prompts/` in «Testi dei prompt», and those of a run,
`code-nodes/news-item-run.js`. It reads the facts of `staging_B_fatti`, the records of
`staging_B_schede`, and from Drive the files `notizie_righe_` of `B Notizie/letture/` (a title is only
there) and the pages of `originali/`. It publishes nothing: everything it writes is in
`B Notizie/prove/voci/`, a folder it makes the first time, but the rows of cost, which go in `costi/`.
`tests/test_news_item_run.js` walks this export without n8n, and kills it at every step.

- **It is off and has no schedule: a person starts it.** Before each run three values change in
  «Parametri»: `tetto_usd`, the bound on the spend, which the export leaves `null` and without which the
  run stops before it reads anything; `max_voci`, how many facts at the most; `only`, a list of
  `content_id`, or empty for the most recent facts that may go out.
- **It takes the facts as the table has them,** so it starts after a run of `staging_B_raggruppamento`
  whose report has `fatti_da_scrivere` 0. Until then a row can lack a source that has joined its fact, with
  what that source says against publishing it.
- **The bound counts everything the folder says was spent, by this run and by the ones before it.** Each
  call is checked first, at the most it can cost: the bytes of the request as tokens, and the longest
  answer. A writing goes only if its verification fits too. A call that does not say what it used counts
  at the most, and so does one of a run that was killed. So a run can stop at its bound having spent less: with
  0.25 $ a trial of five facts writes from two to five of them, and that error is no fault; one fact with
  five long sources needs a higher bound.
- **The names of the files are the state,** and nobody renames or deletes them while the bound of a trial
  counts: `corsa__<execution>` opens a run and `rapporto__<execution>` ends it;
  `chiamata__<key>__<attempt>__<step>__<execution>__<most>` is written before a call, with the most it can
  cost in millionths of a dollar; `esito__<key>__<attempt>__<execution>__<spent>__<end>` is the last file of
  an attempt. The items are `roma__nws__<key>.json`, with `__2` when they come from a second attempt.
- **Ends of an attempt.** `pronta`, `da_rivedere` and `scartata` close the fact: it is not done again, by id
  either, until a person takes its `esito__` away (the attempt then counts as cut). `riprova` is an answer
  or a file that did not come, or a request the service does not take for that fact alone (a 400): the
  next run tries once more, from the beginning, and then the fact is in `fermi`. `rifiutata` is a refusal
  that every call would have (credit, key, permission, model, pace) and that came at the writing: it costs
  nothing, is no attempt, and stops the calls of the run. **At the verification the same refusal stops the
  run, but the writing is paid and the attempt counts:** after a 401, a 403 or a 404 nobody starts another
  run until the account is right, because each one would pay a writing and use an attempt. An error of the
  service for two facts in a row stops the calls too: look at the service before another run, because a call
  without an answer counts at the most.
- **A run without its report may be alive for twenty minutes:** another one started in that time asks
  nothing, and ends with an error. After it the report of the next run says which run was cut
  (`corse_tagliate`) and which attempts (`tentativi_tagliati`), and they stay in the count.
- **`elenco_in_ritardo`:** the list of Drive did not have the file this run had just written, so it may lack
  the spend of the others too. Nothing was asked; the run stays without a report, so wait the twenty minutes.
- **It starts no fact after ten minutes;** what is left is `non_chiesta` in the report and comes first in the
  next run. A fact out of its 48 hours closes without a call: a trial needs facts of the last two days.
- **The errors** of «Ferma con avviso» come after the report, and say what to do (`messaggio`). With
  `servizio_rifiuta` the report has in `servizio` what the service gave: `credito_finito`, `http_` and its
  status, or `nessuna_risposta`. It comes when the calls were stopped, and when every fact that was asked
  ended that way, so also in a run of one fact. An answer that came and does not read (`json_illeggibile`,
  `altro_modello`) is no error of the run: the report is opened after every one. n8n calls
  `staging_B_avviso` only for a run that did not start from its editor: from there the error is on the
  screen and in the report.
- No execution is saved, not even one that fails: it carries the texts of the articles. The report has
  ids, reasons and numbers.
- **To update it** after a change of its files: the node bodies, the prompts and `prezzi` in «Parametri»
  (`MODELS` of `news-item.js`), by script, with the flow off, then the export again. T-B-V-30 says when one
  of them is not that of the repository.

When this export was made, on 24 December 2026, it had never run: the steps were tried on it with invented
facts and answers, outside n8n. The numbers above (attempts, minutes) are the builder's, PROVISIONAL.

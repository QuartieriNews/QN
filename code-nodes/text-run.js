/**
 * text-run.js — workstream A: the steps of a run of staging_A_testo on the recordings that have the
 * platform's text: which one comes next and which waits for its part before, which of its two
 * sources to ask, how its row moves, which files of temporanei/ go, the register and the alert.
 * The rules are in docs/pilota/WORKSTREAM_A.md, section 4 («Lo stato», «La ripresa del confine»,
 * «La pulizia», «`staging_A_testo`, primo passo») and section 5 («Il confine»), and
 * docs/pilota/CONTRATTI.md, section 7 A (rows Testo and «Confine della seduta»); this file does not
 * restate them. The moves are those of recording-state.js, and a host is stopped as in
 * source-guard.js (the test checks both). No step here writes a word of a recording but
 * `openSitting`, the file of originali/.
 * Acceptance: tests/test_text_run.js (T-A3-11, T-A3-12, T-A3-14, T-A3-15, T-A3-18, T-A3-21).
 *
 * ONE SOURCE, TWO CONTEXTS (code-nodes/README.md): under plain Node `$input` is undefined, so the
 * tail exports and stops; inside the n8n Code node ("Run Once for Each Item") the same file runs
 * its adapter. `stage` on the item says which step it takes: 'queue', 'clean', 'pick', 'next',
 * 'sitting', 'resume', 'advance', 'log'.
 */
'use strict';

/** A new recording is begun only within this time from the start of the run (WORKSTREAM_A, section
 *  4, «I limiti misurati»: n8n cuts the run at 300 seconds). */
const BUDGET_MS = 200 * 1000;
const ATTEMPTS_TO_ERROR = 3;
const TO_DO = Object.freeze(['nuova', 'testo_in_corso', 'testo_completo']);
const DONE = Object.freeze(['confini_fissati', 'letta']);
/** The rules a sitting is cut with: the first twelve digits of the SHA-256 of session-boundary.js. The
 *  test fails when that file changes and this does not. */
const BOUNDARY_RULES = 'session-boundary.js 738469a1d114';
const OUR_TEXT = /^testo__((?:romatv|youtube)__[A-Za-z0-9_-]+)\.json$/;

const keyOf = (ref) => ref.replace(':', '__');
/** The names depend on the recording alone («La ripresa del confine»). */
const textName = (ref) => `testo__${keyOf(ref)}.json`;
const sittingName = (ref) => `seduta__${keyOf(ref)}.json`;
const recordName = (ref) => `${keyOf(ref)}.json`;

const ROME_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' });
const dayOf = (row) => ROME_DAY.format(new Date(row.ora_riferimento_utc));

/** The recordings this flow can do: the platform's text and no boundary yet. The latest day first,
 *  the parts of a day in their order. `only`: the refs of a trial, none for all. */
function queue(rows, only) {
  const todo = rows.filter((r) => r.tipo === 'registrazione' && r.trascrizione_piattaforma === true && TO_DO.includes(r.stato) &&
    (r.parlato_url || r.vtt_url) && (!(only || []).length || only.includes(r.ref)));
  todo.sort((a, b) => dayOf(b).localeCompare(dayOf(a)) || a.ora_riferimento_utc.localeCompare(b.ora_riferimento_utc));
  const states = {};
  for (const t of todo) {
    const before = t.parte_precedente && rows.find((r) => r.ref === t.parte_precedente);
    if (before) states[before.ref] = before.stato;
  }
  return { queue: todo, states };
}

/** What a part owes to the one before («Il confine»): its state at the end, a wait, or nothing. */
function before(row, states) {
  const ref = row.parte_precedente;
  if (!ref) return { how: 'alone', reason: null };
  const s = states[ref];
  if (DONE.includes(s)) return { how: 'bound', reason: null };
  if (TO_DO.includes(s)) return { how: 'wait', reason: `aspetta la parte precedente, ${ref}, che è ${s}` };
  return { how: 'alone', reason: `la parte precedente, ${ref}, è ${s || 'senza riga'}: si fa come una registrazione a sé` };
}

/** The two sources, in the order of CONTRATTI, row Testo. */
const sourcesOf = (row) => [{ kind: 'speech', url: row.parlato_url, expects: 'json' }, { kind: 'vtt', url: row.vtt_url, expects: 'text' }].filter((s) => !!s.url);
/** A row that waits for the host of the WebVTT alone says so in `motivo`: its JSON is not asked again. */
const VTT_ALONE = 'il JSON del parlato non si legge: aspetta il WebVTT';
const already = (row) => (row.stato === 'nuova' && row.vtt_url && row.motivo === VTT_ALONE ? [{ kind: 'speech', ok: false, reason: VTT_ALONE, outcome: null }] : []);
/** Whether a host is stopped at `nowMs` (source-guard.js, isStopped). */
const stopped = (s, nowMs) => !!(s && s.fermo) && !(s.fermo === 'giorno' && /^\d{4}-\d{2}-\d{2}$/.test(s.fermo_fino || '') && ROME_DAY.format(nowMs) >= s.fermo_fino);
/** The host a new row has to ask next, when it is stopped. A text already begun is looked for in
 *  temporanei/ first, whatever the host. */
function stoppedHost(row, hosts, nowMs) {
  const s = row.stato === 'nuova' ? next(row, already(row), false).source : null;
  const host = s && s.url.split('/')[2].toLowerCase();
  return host && stopped((hosts || {})[host], nowMs) ? host : null;
}

/** The next recording of the run, or none with what is left and why. A recording whose source is
 *  stopped waits, and the queue goes on. An attempt counts when the recording is taken, so that a
 *  run that dies counts too: past the last one the recording is not worked on (`over`). */
function pick(q, states, startedAt, nowMs, hosts) {
  const left = [];
  for (let i = 0; i < q.length; i += 1) {
    const b = before(q[i], states);
    const host = b.how !== 'wait' && stoppedHost(q[i], hosts, nowMs);
    if (b.how === 'wait' || host) { left.push({ ref: q[i].ref, motivo: host ? `la fonte è ferma: ${host}` : b.reason }); continue; }
    if (nowMs - Date.parse(startedAt) > BUDGET_MS) {
      return { row: null, queue: q, left: left.concat(q.slice(i).map((r) => ({ ref: r.ref, motivo: 'fuori dal tempo della corsa' }))) };
    }
    const tentativi = Number(q[i].tentativi) || 0;
    const over = tentativi >= ATTEMPTS_TO_ERROR;
    return { row: Object.assign({}, q[i], over ? {} : { tentativi: tentativi + 1 }), over, before: b, queue: q.filter((r) => r !== q[i]), left };
  }
  return { row: null, queue: q, left };
}

/** What follows a source asked: the text is there; the other source is asked; the attempt failed;
 *  the run stops, for a host that stops now, by a block or by its last server error in a row
 *  (`stopped_now`, source-guard.js); or this recording alone waits, for a host that may not be asked.
 *  No other source is tried in the last two. */
function next(row, tried, hasText) {
  if (hasText) return { step: 'text', source: null };
  const last = tried[tried.length - 1];
  if (last && (last.outcome === 'block' || last.stopped_now === true)) return { step: 'stop', source: null };
  if (last && last.outcome === 'skipped') return { step: 'wait', source: null };
  const source = sourcesOf(row).find((s) => !tried.some((t) => t.kind === s.kind));
  return source ? { step: 'ask', source } : { step: 'fail', source: null };
}

/** The columns a move writes (recording-state.js, move and failAttempt), for a row whose attempt was
 *  counted when it was taken (`pick`). `to` 'fallito' is an attempt failed, the third in a row an
 *  `errore`; 'attesa' is no attempt, and gives it back; `testo_in_corso` keeps the count, or a run
 *  that always dies while it saves the text would never reach the third. */
function advance(row, to, now, motivo, source) {
  const counted = Number(row.tentativi) || 0;
  if (to === 'attesa') return { tentativi: Math.max(0, counted - 1), motivo: motivo || '', aggiornata_utc: now };
  if (to === 'fallito') {
    const f = { tentativi: counted, motivo: motivo || '', aggiornata_utc: now };
    return counted >= ATTEMPTS_TO_ERROR ? Object.assign(f, { stato: 'errore', stato_prima_errore: row.stato }) : f;
  }
  const f = { stato: to, tentativi: to === 'testo_in_corso' ? counted : 0, motivo: motivo || '', aggiornata_utc: now };
  if (source) f.transcript_source = source;
  return f;
}

/** «La pulizia»: the files of temporanei/ to delete, and those that are not of this flow. */
function clean(files, rows) {
  const making = new Set(rows.filter((r) => ['testo_in_corso', 'testo_completo'].includes(r.stato)).map((r) => keyOf(r.ref)));
  const ours = files.filter((f) => f.id && OUR_TEXT.test(f.name || ''));
  return { remove: ours.filter((f) => !making.has(OUR_TEXT.exec(f.name)[1])).map((f) => f.id), others: files.filter((f) => f.id).length - ours.length };
}

/** The minutes a person must listen to, for the row; none when there are none. */
const toListen = (confine) => ((confine.da_ascoltare || []).length ? `da ascoltare: ${confine.da_ascoltare.map((x) => x.minuto).join(', ')}` : null);

/** What the boundary gives: the file of originali/, or none when no formal act opens the sitting
 *  (T-A3-12), and what the register keeps of it. */
function sittingOf(row, c) {
  const result = { transcript_source: c.transcript_source, durata_secondi: row.durata_secondi, parole_testo: c.parole_testo, parole_seduta: c.parole_seduta, confine: c.confine };
  if (!c.testo) return { to: 'scartata', motivo: 'confine non fissabile: nessun atto formale apre la seduta', sitting: null, result };
  return { to: 'confini_fissati', motivo: toListen(c.confine), sitting: JSON.stringify(openSitting(row, c), null, 1) + '\n', result };
}

/** The file of originali/: the text of the open sitting, with its boundary. */
function openSitting(row, c) {
  return { schema_version: 'pilot-open-sitting-0.1', recording_ref: row.ref, organo: row.organo, municipality_code: row.municipality_code || null,
    ora_riferimento_utc: row.ora_riferimento_utc, durata_secondi: row.durata_secondi, url: row.url || null, transcript_source: c.transcript_source,
    transcript_sha256: c.transcript_sha256, parole: c.parole_seduta, regole_confine: BOUNDARY_RULES, confine: c.confine, testo: c.testo };
}

/** «La ripresa del confine»: what the row and the register say of a sitting already in originali/, from
 *  its file alone. The boundary stays the one of the file, and other rules than today's are said. A file
 *  that cannot tell it is an attempt failed: it stays where it is, and the third in a row is an
 *  `errore`. No word of the file goes on, nor the error of who read it, which may quote one. */
function resumed(row, f) {
  const c = f && f.confine;
  const why = !f || typeof f !== 'object' ? 'non si legge' : f.recording_ref !== row.ref ? 'è di un\'altra registrazione'
    : !c || !Array.isArray(c.da_ascoltare) ? 'non dice i minuti da ascoltare' : null;
  if (why) return { to: 'fallito', motivo: `il testo della seduta già in originali/ ${why}: ${sittingName(row.ref)}`, transcript_source: null, result: { ripresa_del_confine: true } };
  const old = f.regole_confine === BOUNDARY_RULES ? null : `confine fatto con altre regole: ${f.regole_confine || 'il file non dice quali'}`;
  return { to: 'confini_fissati', motivo: [toListen(c), old].filter(Boolean).join('; ') || null, transcript_source: f.transcript_source || null,
    result: { ripresa_del_confine: true, regole_confine: f.regole_confine || null, transcript_source: f.transcript_source || null, durata_secondi: f.durata_secondi,
      parole_testo: null, parole_seduta: f.parole, confine: c } };
}

const stamp = (iso) => new Date(iso).toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';

/** The alert of a recording that falls in `errore`, written before its row. */
function alertOf(run, row, motivo, now) {
  return { name: `AVVISO_A_${stamp(now)}_testo_${keyOf(row.ref)}.json`, body: { avviso: 'registrazione in errore dopo tre tentativi: si riparte solo a mano (WORKSTREAM_A, sezione 4, «Lo stato»)',
    workflow: run.workflow, esecuzione: run.execution_id, alle: now, ref: row.ref, motivo } };
}

/** The register of letture/, with what a person must listen to. */
function register(run, now) {
  const done = run.done || [];
  const log = { workflow: run.workflow, execution_id: run.execution_id, started_at: run.started_at, finished_at: now, robots: run.robots || [],
    stopped: run.stopped || null, recordings: done, left: run.left || [], temporanei: { cancellati: run.removed || 0, di_altri: run.others || 0 },
    da_ascoltare: done.flatMap((d) => ((d.confine || {}).da_ascoltare || []).map((x) => ({ ref: d.ref, minuto: x.minuto, motivo: x.motivo }))) };
  return { log, log_file_name: `testo_${stamp(run.started_at)}.json` };
}

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = { BUDGET_MS, ATTEMPTS_TO_ERROR, textName, sittingName, recordName, queue, before, pick, stopped, VTT_ALONE, sourcesOf, next, advance, clean, sittingOf, resumed, alertOf, register };
  return;
}

/* n8n Code node, "Run Once for Each Item" — the adapter. 'queue' reads `rows` and `only`; 'clean'
 * reads `files` and `rows`; 'pick' reads the run (`queue`, `states`, `started_at`, `host_states`) and
 * writes `row`, `over`, the `names` of its files and `fields`, the attempt counted; 'next' reads `row`,
 * `tried` and `text` and writes `step`, `kind` and `request`, `to` and `motivo` for a recording that
 * waits, and `fields`, the row that says a text is being saved; 'sitting' reads `row` and what
 * session-boundary.js wrote, and writes `sitting`, `to`, `motivo` and `result`; 'resume' reads `row` and
 * `saved`, the file of a sitting already in originali/ (null when it does not read), and writes the same
 * but `sitting`; 'advance' reads `row`, `to`, `motivo` and `result` (what the boundary left) and writes
 * `fields`, `stato`, the `alert` of an error and, when the recording is done with, its line in `done`,
 * or in `waiting`; 'log' reads `run`. */
const now = new Date().toISOString();
const j = $json;
if (j.stage === 'queue') {
  Object.assign(j, queue(j.rows, j.only), { rows: null });
  return $input.item;
}
if (j.stage === 'clean') {
  Object.assign(j, clean(j.files, j.rows), { files: null, rows: null });
  return $input.item;
}
if (j.stage === 'pick') {
  const p = pick(j.queue, j.states, j.started_at, Date.now(), j.host_states);
  Object.assign(j, { row: p.row, queue: p.queue, left: p.left, before: p.before || null, over: p.over === true, fields: p.row ? { tentativi: p.row.tentativi, aggiornata_utc: now } : null,
    tried: p.row ? already(p.row) : [], text: null, names: p.row ? {
    text: textName(p.row.ref), sitting: sittingName(p.row.ref), record: recordName(p.row.ref),
    sitting_before: p.before.how === 'bound' ? sittingName(p.row.parte_precedente) : '' } : null });
  return $input.item;
}
if (j.stage === 'next') {
  const n = next(j.row, j.tried, !!j.text);
  Object.assign(j, { step: n.step, kind: n.source ? n.source.kind : null, request: n.source ? { url: n.source.url, expects: n.source.expects } : null });
  if (n.step === 'text') j.fields = advance(j.row, 'testo_in_corso', now, null, j.text.transcript_source);
  if (n.step === 'stop' || n.step === 'wait') {
    const json = j.tried.find((t) => t.kind === 'speech');
    Object.assign(j, { stage: 'advance', to: 'attesa', motivo: json && ['ok', 'other', null].includes(json.outcome) ? VTT_ALONE : '' });
  }
  if (n.step === 'stop') {
    Object.assign(j, { stopped: j.tried[j.tried.length - 1].reason, left: j.queue.map((r) => ({ ref: r.ref, motivo: 'la fonte è ferma' })), queue: [] });
  }
  return $input.item;
}
if (j.stage === 'sitting') {
  Object.assign(j, sittingOf(j.row, j), { testo: null, confine: null, transcript_source: null });
  return $input.item;
}
if (j.stage === 'resume') {
  Object.assign(j, resumed(j.row, j.saved), { stage: 'advance', saved: null });
  return $input.item;
}
if (j.stage === 'advance') {
  const fields = advance(j.row, j.to, now, j.motivo, j.transcript_source);
  const stato = fields.stato || j.row.stato;
  Object.assign(j, { fields, stato, alert: stato === 'errore' ? alertOf(j.run || {}, j.row, fields.motivo, now) : null, row: Object.assign({}, j.row, fields) });
  if (j.to === 'attesa') {
    j.waiting = (j.waiting || []).concat([{ ref: j.row.ref, motivo: `la fonte è ferma${fields.motivo ? `; ${fields.motivo}` : ''}` }]);
  } else if (stato !== 'testo_completo' || j.to === 'fallito') {
    if (j.row.ref in j.states) j.states[j.row.ref] = stato;
    j.done = j.done.concat([Object.assign({ ref: j.row.ref, stato, motivo: fields.motivo || (j.before && j.before.reason) || null, tried: j.tried }, j.result || {})]);
  }
  return $input.item;
}
if (j.stage === 'log') {
  Object.assign(j, register(j.run, now));
  return $input.item;
}
throw new Error(`text-run.js: unknown stage ${JSON.stringify(j.stage)}`);

#!/usr/bin/env node
/**
 * Executable acceptance for code-nodes/text-run.js: the steps of a run of staging_A_testo on the
 * recordings with the platform's text (docs/pilota/WORKSTREAM_A.md, sections 4 and 5). Cases
 * T-A3-11, T-A3-12, T-A3-14, T-A3-15, T-A3-18 and T-A3-21 of its section 6, for what is decided in
 * code; how the workflow wires it is in tests/test_workflow_exports.js. The n8n adapter is
 * evaluated from the exact committed file. Every recording is invented (DEC-109).
 *
 * Run:  node tests/test_text_run.js   (exit 0 and "ALL PASS" required)
 */

'use strict';

const path = require('path');
const fs = require('fs');
const CODE = path.join(__dirname, '..', 'code-nodes');
const m = require(path.join(CODE, 'text-run.js'));
const state = require(path.join(CODE, 'recording-state.js'));
const guard = require(path.join(CODE, 'source-guard.js'));
const src = fs.readFileSync(path.join(CODE, 'text-run.js'), 'utf8');

let failures = 0;
let checks = 0;
function check(label, actual, expected) {
  checks += 1;
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    console.log(`  ok   ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${label}\n       expected ${e}\n       got      ${a}`);
  }
}

const NOW = '2026-11-20T10:00:00.000Z';
const ref = (n) => `romatv:00000000-0000-4000-8000-00000000000${n}`;
const row = (n, more) => Object.assign({ ref: ref(n), tipo: 'registrazione', stato: 'nuova', trascrizione_piattaforma: true, tentativi: 0,
  parlato_url: `https://parlato.example/${n}.json`, vtt_url: `https://vtt.example/${n}.vtt`, ora_riferimento_utc: `2026-11-1${n}T09:00:00Z`,
  durata_secondi: 600, organo: 'Consiglio inventato', municipality_code: 'V', parte_precedente: '', titolo: 'TITOLO', transcript_source: '' }, more || {});
const refs = (rows) => rows.map((r) => Number(r.ref.slice(-1)));

console.log('T-A3-11, T-A3-14 — which recording comes next');
{
  const rows = [row(1), row(2), row(3, { ora_riferimento_utc: '2026-11-12T12:00:00Z', parte_precedente: ref(2) }), row(4, { stato: 'scartata' }), row(5, { trascrizione_piattaforma: false }),
    row(6, { stato: 'testo_completo' }), { ref: 'host:x', tipo: 'host' }, row(7, { parlato_url: '', vtt_url: '' })];
  const q = m.queue(rows, []);
  check('T-A3-11 the platform\'s texts without a boundary, the latest day first, the parts of a day in order', [refs(q.queue), q.states], [[6, 2, 3, 1], { [ref(2)]: 'nuova' }]);
  check('a trial does only its refs', refs(m.queue(rows, [ref(1)]).queue), [1]);
  const p = m.pick(q.queue.slice(1), q.states, NOW, Date.parse(NOW));
  check('the first part is taken', [p.row.ref, p.before.how, refs(p.queue)], [ref(2), 'alone', [3, 1]]);
  const w = m.pick(p.queue, q.states, NOW, Date.parse(NOW));
  check('T-A3-11 a part waits for the one before, and the run goes on', [w.row.ref, refs(w.queue), w.left.map((l) => l.motivo)], [ref(1), [3], [`aspetta la parte precedente, ${ref(2)}, che è nuova`]]);
  const how = (s) => m.before(rows[2], { [ref(2)]: s });
  check('T-A3-11 a part whose one before is done takes its state; discarded or in error, it stands alone and says so',
    [how('confini_fissati').how, how('letta').how, how('scartata').how, how('errore').how, /si fa come una registrazione a sé/.test(how('errore').reason)], ['bound', 'bound', 'alone', 'alone', true]);
  const late = m.pick(q.queue, q.states, NOW, Date.parse(NOW) + m.BUDGET_MS + 1);
  check('T-A3-14 out of time the run begins no other, and says what is left', [late.row, late.left.length, m.BUDGET_MS], [null, 4, 200000]);
  const taken = (t) => { const x = m.pick([row(1, { tentativi: t })], {}, NOW, Date.parse(NOW)); return [x.row.tentativi, x.over]; };
  check('an attempt counts when the recording is taken; past the third it is not worked on', [taken(0), taken(2), taken(3)], [[1, false], [3, false], [3, true]]);
}

console.log('the two sources');
{
  const r = row(1);
  const step = (tried, has) => { const n = m.next(r, tried, has); return [n.step, n.source && n.source.kind]; };
  check('the speech JSON first', step([], false), ['ask', 'speech']);
  check('the WebVTT when the JSON does not read', step([{ kind: 'speech', outcome: 'ok' }], false), ['ask', 'vtt']);
  check('neither: the attempt failed', step([{ kind: 'speech', outcome: 'other' }, { kind: 'vtt', outcome: 'server_error' }], false), ['fail', null]);
  check('a block stops the run; a host not to be asked makes this recording wait: no other source is tried', [step([{ kind: 'speech', outcome: 'block' }], false), step([{ kind: 'speech', outcome: 'skipped' }], false)], [['stop', null], ['wait', null]]);
  check('T-A2-07 a server error that stops the host is a stop too, whichever source it is; one that does not, no', [step([{ kind: 'speech', outcome: 'server_error', stopped_now: true }], false),
    step([{ kind: 'speech', outcome: 'other', stopped_now: false }, { kind: 'vtt', outcome: 'server_error', stopped_now: true }], false), step([{ kind: 'speech', outcome: 'server_error', stopped_now: false }], false)], [['stop', null], ['stop', null], ['ask', 'vtt']]);
  const day = '2026-11-20';
  const states = [undefined, {}, { fermo: 'owner' }, { fermo: 'giorno', fermo_fino: '2026-11-21' }, { fermo: 'giorno', fermo_fino: day }, { fermo: 'giorno', fermo_fino: 'boh' }, { fermo: 'x' }];
  check('a host is stopped as in source-guard.js', states.map((s) => m.stopped(s, Date.parse(NOW))), states.map((s) => guard.isStopped(s, NOW)));
  const hosts = { 'vtt.example': { fermo: 'owner' } };
  const rows = [row(3, { motivo: m.VTT_ALONE }), row(2), row(1, { stato: 'testo_completo', motivo: m.VTT_ALONE })];
  const p = m.pick(rows, {}, NOW, Date.parse(NOW), hosts);
  check('a new recording whose next source is stopped waits, and the queue goes on', [refs([p.row]), p.left], [[2], [{ ref: ref(3), motivo: 'la fonte è ferma: vtt.example' }]]);
  check('one whose text was begun is taken: its file may be in temporanei/', refs([m.pick([rows[2]], {}, NOW, Date.parse(NOW), { 'vtt.example': { fermo: 'owner' }, 'parlato.example': { fermo: 'owner' } }).row]), [1]);
  check('with the host free it is taken', refs([m.pick(rows, {}, NOW, Date.parse(NOW), {}).row]), [3]);
  check('the text is there', step([{ kind: 'speech', outcome: 'ok' }], true), ['text', null]);
}

console.log('T-A3-12, T-A3-21 — the moves of a row, against recording-state.js');
{
  // The attempt was counted when the recording was taken: the row the flow moves has one more.
  const same = (r, to, motivo, source) => {
    const f = m.advance(Object.assign({}, r, { tentativi: r.tentativi + 1 }), to, NOW, motivo, source);
    if (!motivo) delete f.motivo;
    const s = to === 'fallito' ? state.failAttempt(r, NOW, motivo) : state.move(r, to, NOW, motivo);
    const got = Object.assign({}, r, f, source ? { transcript_source: r.transcript_source } : {});
    const sorted = (o) => Object.keys(o).sort().map((k) => [k, o[k]]);
    return JSON.stringify(sorted(got)) === JSON.stringify(sorted(s));
  };
  check('T-A3-12 text, boundary, resumption of the boundary, discard, failed attempts, error: the same rows',
    [same(row(1), 'testo_completo', null, 'platform_vtt'), same(row(1, { stato: 'testo_completo' }), 'confini_fissati'), same(row(1), 'confini_fissati'), same(row(1, { stato: 'testo_completo' }), 'scartata', 'x'),
      same(row(1), 'fallito', 'x'), same(row(1, { tentativi: 2 }), 'fallito', 'x')], [true, true, true, true, true, true]);
  const moves = [['nuova', 'testo_in_corso'], ['testo_in_corso', 'testo_in_corso'], ['nuova', 'testo_completo'], ['testo_in_corso', 'testo_completo'],
    ...['nuova', 'testo_in_corso', 'testo_completo'].flatMap((s) => ['confini_fissati', 'scartata', 'errore'].map((t) => [s, t]))];
  check('every move the workflow makes is in the table; a text already whole is not made whole again', [moves.filter(([a, b]) => !state.canMove(a, b)), state.canMove('testo_completo', 'testo_completo')], [[], false]);
  check('the row that says a text is being saved keeps the attempts; a wait gives one back', [m.advance(row(1, { tentativi: 2 }), 'testo_in_corso', NOW, null, 'platform_vtt'), m.advance(row(1, { tentativi: 2 }), 'attesa', NOW, 'x')],
    [{ stato: 'testo_in_corso', tentativi: 2, motivo: '', aggiornata_utc: NOW, transcript_source: 'platform_vtt' }, { tentativi: 1, motivo: 'x', aggiornata_utc: NOW }]);
  check('the attempts are those of recording-state.js, and the columns those of the table', [m.ATTEMPTS_TO_ERROR, Object.keys(m.advance(row(1, { tentativi: 3 }), 'fallito', NOW, 'x')).every((k) => state.COLUMN_NAMES.includes(k))], [state.ATTEMPTS_TO_ERROR, true]);
  check('the record is that of recording-state.js', m.recordName(ref(1)), state.recordFileName(ref(1)));
}

console.log('T-A3-18 — the cleaning of temporanei/');
{
  const file = (n) => ({ id: `f${n}`, name: m.textName(ref(n)) });
  const c = m.clean([file(1), file(2), file(3), file(4), file(9), { id: 'x', name: 'appunti.txt' }, {}],
    [row(1), row(2, { stato: 'testo_completo' }), row(3, { stato: 'testo_in_corso' }), row(4, { stato: 'errore' })]);
  check('T-A3-18 the texts of rows not making one, or without a row, go; a file that is not ours stays, and is counted', [c.remove, c.others], [['f1', 'f4', 'f9'], 1]);
  const saving = Object.assign(row(5), m.advance(row(5, { tentativi: 1 }), 'testo_in_corso', NOW, null, 'platform_speech'));
  check('T-A3-18 a run that dies between the file and the whole text leaves the file, and the row comes back', [m.clean([file(5)], [saving]).remove, refs(m.queue([saving], []).queue)], [[], [5]]);
}

console.log('the n8n adapter');
function runNode(json) {
  return new Function('$input', '$json', 'require', 'URL', 'URLSearchParams', 'process', 'module', src)(
    { item: { json } }, json, undefined, undefined, undefined, undefined, undefined).json;
}
{
  const q = runNode({ stage: 'queue', rows: [row(1), row(2, { parte_precedente: ref(1) })], only: [] });
  const p1 = runNode({ stage: 'pick', queue: q.queue.slice().reverse(), states: q.states, started_at: new Date().toISOString() });
  check('a recording comes with the names of its files, from its ref alone', [p1.names.text, p1.names.sitting, p1.names.sitting_before], [m.textName(ref(1)), m.sittingName(ref(1)), '']);
  const n = runNode(Object.assign({}, p1, { stage: 'next' }));
  check('the request is that of its source', [n.step, n.kind, n.request, n.fields.tentativi], ['ask', 'speech', { url: 'https://parlato.example/1.json', expects: 'json' }, 1]);
  const got = runNode(Object.assign({}, p1, { stage: 'next', text: { transcript_source: 'platform_speech' } }));
  check('a text read: the row says so before the file is saved', [got.step, got.fields.stato, got.fields.transcript_source], ['text', 'testo_in_corso', 'platform_speech']);
  const full = runNode(Object.assign({}, n, { stage: 'advance', to: 'testo_completo', transcript_source: 'platform_speech', done: [] }));
  check('a whole text is a move, not the end of the recording', [full.fields.transcript_source, full.row.stato, full.done, full.states[ref(1)]], ['platform_speech', 'testo_completo', [], 'nuova']);
  const end = runNode(Object.assign({}, full, { stage: 'advance', to: 'confini_fissati', transcript_source: null, tried: [{ kind: 'speech', ok: true }], result: { parole_seduta: 5 } }));
  check('T-A3-21 the boundary ends it: its line, and the part after may go', [end.stato, end.done.length, end.done[0].parole_seduta, end.states[ref(1)]], ['confini_fissati', 1, 5, 'confini_fissati']);
  const p2 = runNode({ stage: 'pick', queue: end.queue, states: end.states, started_at: new Date().toISOString() });
  check('T-A3-11 the part after asks for the sitting of the one before', p2.names.sitting_before, m.sittingName(ref(1)));
  const asked = (r, tried) => { const x = runNode({ stage: 'next', row: r, queue: [row(2)], tried, text: null, states: {}, done: [] }); return x.stage === 'advance' ? runNode(x) : x; };
  const taken = row(1, { tentativi: 1 });
  const stop = asked(taken, [{ kind: 'speech', outcome: 'block', reason: 'not read: block (HTTP 403)' }]);
  check('a block ends the run: what is left, and why; it is no attempt', [stop.step, stop.stopped, stop.left, stop.waiting, stop.queue, stop.fields.tentativi, stop.done],
    ['stop', 'not read: block (HTTP 403)', [{ ref: ref(2), motivo: 'la fonte è ferma' }], [{ ref: ref(1), motivo: 'la fonte è ferma' }], [], 0, []]);
  const fifth = (tried) => { const x = asked(taken, tried); return [x.step, x.stopped, x.queue, (x.fields || {}).tentativi, (x.fields || {}).motivo, x.done]; };
  const down = 'not read: server_error (HTTP 503)';
  check('T-A2-07 the server error that stops a host ends the run and is no attempt: the JSON is asked again when it is the JSON\'s host, not when it had already failed to read',
    [fifth([{ kind: 'speech', outcome: 'server_error', stopped_now: true, reason: down }]), fifth([{ kind: 'speech', outcome: 'ok', stopped_now: false, reason: 'x' }, { kind: 'vtt', outcome: 'server_error', stopped_now: true, reason: down }]),
      fifth([{ kind: 'speech', outcome: 'server_error', stopped_now: false, reason: 'x' }, { kind: 'vtt', outcome: 'server_error', stopped_now: true, reason: down }])],
    [['stop', down, [], 0, '', []], ['stop', down, [], 0, m.VTT_ALONE, []], ['stop', down, [], 0, '', []]]);
  const wait = asked(taken, [{ kind: 'speech', outcome: 'other', reason: 'x' }, { kind: 'vtt', outcome: 'skipped', reason: 'x' }]);
  check('a host already stopped: this recording waits, with no attempt, its JSON not to be asked again; the queue stays', [wait.step, wait.fields.tentativi, wait.fields.motivo, wait.waiting[0].ref, wait.queue.length, wait.stopped], ['wait', 0, m.VTT_ALONE, ref(1), 1, undefined]);
  const back = runNode({ stage: 'pick', queue: [Object.assign({}, taken, wait.fields)], states: {}, started_at: new Date().toISOString(), host_states: {} });
  const again = runNode(Object.assign({}, back, { stage: 'next' }));
  check('when the host is free the WebVTT alone is asked', [again.step, again.kind], ['ask', 'vtt']);
  check('a JSON that failed for the server may be asked again', asked(taken, [{ kind: 'speech', outcome: 'server_error', reason: 'x' }, { kind: 'vtt', outcome: 'skipped', reason: 'x' }]).fields.motivo, '');
  const fell = runNode({ stage: 'advance', run: { workflow: 'w', execution_id: '1' }, row: row(1, { tentativi: 3, stato: 'testo_completo' }), to: 'fallito', motivo: 'x', done: [], states: {}, tried: [] });
  const log = runNode({ stage: 'log', run: { workflow: 'w', execution_id: '1', started_at: NOW, done: fell.done.concat(end.done), left: [] } });
  check('the third failure is an error, with its alert at once, named after the recording', [fell.fields.stato, fell.fields.stato_prima_errore, fell.alert.body.ref, fell.alert.body.motivo, fell.alert.name.endsWith(`_testo_${ref(1).replace(':', '__')}.json`), end.alert, log.alert],
    ['errore', 'testo_completo', ref(1), 'x', true, null, undefined]);
  const listen = [{ minuto: '00:10', motivo: 'x' }, { minuto: '02:05', motivo: 'y' }];
  const heard = (da_ascoltare) => runNode(Object.assign({}, runNode({ stage: 'sitting', row: row(1), transcript_source: 'platform_speech', transcript_sha256: 'h', parole_testo: 3, parole_seduta: 1, testo: 'MARCA',
    confine: { stato_finale: 'aperta', aperta: [], da_ascoltare } }), { stage: 'advance', done: [], states: {}, tried: [] }));
  const inLog = (x) => runNode({ stage: 'log', run: { workflow: 'w', execution_id: '1', started_at: NOW, done: x.done } }).log.da_ascoltare;
  check('the row and the register say which minutes to listen to', [heard(listen).fields.motivo, inLog(heard(listen)), heard([]).fields.motivo, inLog(heard([]))],
    ['da ascoltare: 00:10, 02:05', listen.map((x) => Object.assign({ ref: ref(1) }, x)), '', []]);
  // «La ripresa del confine»: the run after one that died between the file of originali/ and the row.
  const file = JSON.parse(runNode({ stage: 'sitting', row: row(1), transcript_source: 'platform_speech', transcript_sha256: 'h', parole_testo: 3, parole_seduta: 1, testo: 'MARCA', confine: { stato_finale: 'aperta', aperta: [], da_ascoltare: listen } }).sitting);
  const resume = (saved, tentativi) => { const x = runNode({ stage: 'resume', row: row(1, { stato: 'testo_completo', tentativi: tentativi || 1 }), saved, run: { workflow: 'w', execution_id: '2' }, states: {}, done: [], tried: [] });
    return runNode(x); };
  const again1 = resume(file);
  const line = (x) => { const d = Object.assign({}, x.done[0]); ['tried', 'parole_testo', 'ripresa_del_confine', 'regole_confine'].forEach((k) => delete d[k]); return d; };
  check('T-A3-21 a sitting already in originali/ gives the row and the register the minutes, the source, the length and the words of a run that did not die', [again1.fields.stato, again1.fields.motivo, again1.fields.transcript_source, again1.fields.tentativi, line(again1), inLog(again1)],
    ['confini_fissati', heard(listen).fields.motivo, 'platform_speech', 0, line(heard(listen)), inLog(heard(listen))]);
  check('T-A3-21 the register says it is a resumption, and that the words of the whole text are not known', [again1.done[0].ripresa_del_confine, again1.done[0].parole_testo], [true, null]);
  check('T-A3-21 a sitting with nothing to listen to says nothing', [resume(Object.assign({}, file, { confine: { da_ascoltare: [] } })).fields.motivo, inLog(resume(Object.assign({}, file, { confine: { da_ascoltare: [] } })))], ['', []]);
  const older = resume(Object.assign({}, file, { regole_confine: 'session-boundary.js 000000000000' }));
  check('T-A3-21 a boundary made with other rules stays, and the row and the register say which', [older.fields.stato, older.fields.motivo, older.done[0].motivo, older.done[0].regole_confine, inLog(older).length],
    ['confini_fissati', 'da ascoltare: 00:10, 02:05; confine fatto con altre regole: session-boundary.js 000000000000', older.fields.motivo, 'session-boundary.js 000000000000', 2]);
  const bad = [null, 'MARCA', Object.assign({}, file, { recording_ref: ref(2) }), Object.assign({}, file, { confine: { aperta: [] } }), Object.assign({}, file, { confine: null })].map((f) => resume(f));
  check('T-A3-21 a file that does not read, of another recording or without its minutes is an attempt failed that names it; the row does not move', bad.map((x) => [x.stato, x.fields.stato, x.fields.tentativi, x.fields.motivo, x.done[0].confine]),
    ['non si legge', 'non si legge', 'è di un\'altra registrazione', 'non dice i minuti da ascoltare', 'non dice i minuti da ascoltare'].map((w) => ['testo_completo', undefined, 1, `il testo della seduta già in originali/ ${w}: ${m.sittingName(ref(1))}`, undefined]));
  check('T-A3-21 the third in a row is an error, with its alert', [resume(null, 3).fields.stato, resume(null, 3).alert.body.motivo], ['errore', bad[0].fields.motivo]);
  check('T-A3-15 no word of the file goes on, whatever becomes of it', [again1, older, ...bad].some((x) => /MARCA/.test(JSON.stringify(x))), false);
  const s = runNode({ stage: 'sitting', row: row(1), transcript_source: 'platform_speech', transcript_sha256: 'h', parole_testo: 3, parole_seduta: 1, confine: { aperta: [] }, testo: 'MARCA' });
  check('T-A3-15 the text is in the file of originali/ alone', [s.to, JSON.parse(s.sitting).testo, /MARCA/.test(JSON.stringify(Object.assign({}, s, { sitting: null })))], ['confini_fissati', 'MARCA', false]);
  const rules = require('crypto').createHash('sha256').update(fs.readFileSync(path.join(CODE, 'session-boundary.js'))).digest('hex').slice(0, 12);
  check('T-A3-15 the file says with which rules it was cut, and they are those of the node of today', JSON.parse(s.sitting).regole_confine, `session-boundary.js ${rules}`);
  const done = runNode(Object.assign({}, s, { stage: 'advance', done: [], states: {}, tried: [] })).done;
  const reg = JSON.stringify(runNode({ stage: 'log', run: { workflow: 'w', execution_id: '1', started_at: NOW, done } }).log);
  check('T-A3-15 no register has a title or a word', [/MARCA|TITOLO/.test(reg), /"parole_seduta":1/.test(reg), log.log_file_name], [false, true, 'testo_20261120T100000Z.json']);
  const no = runNode({ stage: 'sitting', row: row(1), transcript_source: 'platform_speech', parole_testo: 3, parole_seduta: 0, confine: { aperta: [] }, testo: '' });
  check('T-A3-12 no formal act: no file, and the recording is discarded with its reason', [no.sitting, no.to, no.motivo], [null, 'scartata', 'confine non fissabile: nessun atto formale apre la seduta']);
  check('an unknown stage fails', (() => { try { runNode({ stage: 'x' }); return null; } catch (e) { return e.message; } })(), 'text-run.js: unknown stage "x"');
}

console.log('');
if (failures === 0) {
  console.log(`ALL PASS (${checks} checks)`);
  process.exit(0);
} else {
  console.log(`${failures} of ${checks} checks FAILED`);
  process.exit(1);
}

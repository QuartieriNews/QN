#!/usr/bin/env node
/**
 * The n8n exports in workflows/ against the rule of code-nodes/README.md (CLAUDE.md): a Code
 * node whose text is a file of code-nodes/ (it opens with that file's header line, "name.js —")
 * must be byte-identical to the file. An export never carries staticData: a workflow's static
 * data holds the state of its runs (URLs seen, hosts stopped), and source data stays out of
 * the repository (DEC-109). Each export says whether the workflow was on when it was exported
 * (T-WF-attivo, workflows/README.md).
 *
 * The Atti Web workflows (staging_D_attiweb_*) run one execution at a time (DEC-033, rule 2;
 * CONTRATTI.md, «Lo storico»): no webhook, each sub-workflow callable only by its one caller,
 * no n8n timeout, and the reading starts no tipologia past its 20 hours.
 *
 * The weekly backup chooses its records by name in the workflow, not with Drive's search, and
 * never marks an empty copy complete (CONTRATTI.md, «Copia di riserva»).
 *
 * Run:  node tests/test_workflow_exports.js   (exit 0 and "ALL PASS" required)
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'workflows');
const CODE = path.join(ROOT, 'code-nodes');

let failures = 0;
let checks = 0;

function check(label, ok, detail) {
  checks += 1;
  if (ok) {
    console.log(`  ok   ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${label}${detail ? `\n       ${detail}` : ''}`);
  }
}

const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();
for (const f of files) {
  const wf = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  check(`${f}: no staticData in the export`, !Object.prototype.hasOwnProperty.call(wf, 'staticData'));
  check(`T-WF-attivo: ${f} says whether the workflow was on (active is true or false)`, typeof wf.active === 'boolean',
    `active: ${JSON.stringify(wf.active)}`);
  for (const n of wf.nodes || []) {
    if (n.type !== 'n8n-nodes-base.code') continue;
    const js = (n.parameters || {}).jsCode || '';
    const m = /^\/\*\*\s*\n \* ([a-z0-9-]+\.js) —/.exec(js);
    if (!m) continue;
    const file = path.join(CODE, m[1]);
    const exists = fs.existsSync(file);
    check(`${f}: node "${n.name}" is code-nodes/${m[1]}, byte for byte`, exists && fs.readFileSync(file, 'utf8') === js,
      exists ? 'the node text differs from the file' : 'the file does not exist');
  }
}

// Phase 3.4: the file of a series is not named after its content_id, so «Cambiati» of staging_C_fusion
// takes each file from the listing (one Facebook series, one web series, one event; all invented).
{
  const F = JSON.parse(fs.readFileSync(path.join(DIR, 'staging_C_fusion.json'), 'utf8'));
  const [code, active] = ['Cambiati', 'Attivi'].map((name) => F.nodes.find((n) => n.name === name).parameters.jsCode);
  const taken = (docs) => new Function('$input', active)({ all: () => docs.map((data) => ({ json: { data } })) }).map((o) => o.json);
  check('C fusion: it takes the active events and the ones discarded or removed on request, by which it knows their copies, and no other',
    taken(['active', 'discarded', 'archived', 'ended', 'cancelled_at_source', 'removed_on_request'].map((status) => ({ lifecycle: { status } }))).map((d) => d.lifecycle.status).join() === 'active,discarded,removed_on_request');
  const drive = [['roma__evt__facebook__900.json', 'qn:roma:evt:facebook:900-series'], ['roma__evt__web__aaaa.json', 'qn:roma:evt:web:aaaa-series'], ['roma__evt__facebook__5.json', 'qn:roma:evt:facebook:5'], ['roma__evt__facebook__6.json', 'qn:roma:evt:facebook:6']]
    .map(([name, content_id], i) => ({ name, id: `drive-${i}`, doc: { content_id, lifecycle: { status: i === 2 ? 'archived' : 'active' } } }));
  const run = (changed, read) => {
    const nodes = { Elenco: drive.map(({ name, id }) => ({ name, id })), Leggi: read || drive.map((f) => ({ data: f.doc })), Attivi: taken(drive.map((f) => f.doc)) };
    const out = nodes.Attivi.map((d) => (changed.includes(d.content_id) ? Object.assign({ changed: true }, d) : d));
    const all = (list) => ({ all: () => list.map((json) => ({ json })) });
    try { return new Function('$', '$input', 'Buffer', code)((n) => all(nodes[n]), all(out), Buffer); } catch (e) { return e.message; }
  };
  const files = run(drive.map((f) => f.doc.content_id));
  check('C fusion: a changed series goes back to its own file, and so do the others',
    JSON.stringify(files.map && files.map((o) => [o.json.name, o.json.fileId, JSON.parse(Buffer.from(o.binary.data.data, 'base64')).content_id])) === JSON.stringify([0, 1, 3].map((i) => [drive[i].name, drive[i].id, drive[i].doc.content_id])), JSON.stringify(files));
  check('C fusion: what did not change is not written', run([]).length === 0);
  check('C fusion: a file listed and not read stops the run', /4 files listed, 3 read/.test(run([], drive.slice(1).map((f) => ({ data: f.doc })))));
  check('C fusion: files read in another order than the listing stop it before a file takes the event of another', /^roma__evt__web__aaaa.json is not the file of qn:roma:evt:facebook:900-series$/.test(run(drive.map((f) => f.doc.content_id), [1, 0, 2, 3].map((i) => ({ data: drive[i].doc })))));
  check('C fusion: two files of one event stop it', /two files in C Eventi for qn:roma:evt:facebook:900-series/.test(run([], [0, 0, 2, 3].map((i) => ({ data: drive[i].doc })))));
}

// The Apify run of staging_C_fb_events_fetch (code-nodes/apify-run.js; workflows/README.md): only a
// SUCCEEDED run reaches the dataset, the wait ends, and every run writes its cost.
{
  const F = JSON.parse(fs.readFileSync(path.join(DIR, 'staging_C_fb_events_fetch.json'), 'utf8'));
  const to = (name, out) => (((F.connections[name] || {}).main || [])[out || 0] || []).map((x) => x.node).join();
  const node = (name) => F.nodes.find((n) => n.name === name);
  const apify = fs.readFileSync(path.join(CODE, 'apify-run.js'), 'utf8');
  check('C fetch: the request, the check of the run, the cost and the saved dataset run apify-run.js',
    ['Build Apify input', 'Controlla corsa', 'Costo', 'Eventi di prova'].every((nm) => node(nm) && node(nm).parameters.jsCode === apify));
  // T-C-costo: a Drive node without a credential fails at its first write (workflows/README.md).
  const drive = F.nodes.filter((n) => n.type === 'n8n-nodes-base.googleDrive');
  check('T-C-costo: every Drive node of C fetch, «Carica costo» too, carries the Google Drive credential',
    drive.length === 3 && drive.some((n) => n.name === 'Carica costo') &&
    drive.every((n) => ((n.credentials || {}).googleDriveOAuth2Api || {}).id === '7nJkjb7aldPHyXv4'));
  check('C fetch: the run state goes to the check, never straight to the dataset', to('Get run') === 'Prepara controllo' && to('Prepara controllo') === 'Controlla corsa');
  check('C fetch: only a run to read reaches the dataset',
    Object.entries(F.connections).filter(([, v]) => (v.main || []).some((br) => (br || []).some((x) => x.node === 'Get dataset items'))).map(([k]) => k).join() === 'Da leggere?');
  // The owner's choice of 14 November 2026 (PR #51): the cost of a run that succeeded comes after
  // its dataset, with the count of its events, and does not wait for the upload of the original.
  // A Merge in append mode runs with one input when the other stays empty (tried on n8n Cloud on
  // 14 November 2026), so an empty dataset, which gives no item, still reaches the cost.
  const merge = node('Dopo il dataset') || { parameters: {} };
  const into = (name, out) => (((F.connections[name] || {}).main || [])[out || 0] || []).map((x) => `${x.node}#${x.index}`).join();
  check('C fetch: the cost waits for the dataset, and an empty dataset still reaches it',
    merge.type === 'n8n-nodes-base.merge' && (merge.parameters.mode || 'append') === 'append' &&
    into('Da leggere?', 0) === 'Get dataset items#0,Dopo il dataset#0' && into('Get dataset items') === 'To JSON file#0,Dopo il dataset#1' &&
    to('Dopo il dataset') === 'Prepara costo' && !F.connections['Upload to C Eventi originali']);
  check('C fetch: the cost of a run that succeeded is written once, whatever its events',
    node('Prepara costo').executeOnce === true);
  const eventsExpr = (node('Prepara costo').parameters.assignments.assignments.find((a) => a.name === 'events') || {}).value || '';
  const events = (items) => {
    try { return new Function('$', `return (${eventsExpr.replace(/^=\{\{/, '').replace(/\}\}$/, '')});`)(() => ({ all: () => items })); } catch (e) { return e.message; }
  };
  check('C fetch: an empty dataset counts 0 events', events([]) === 0);
  check('C fetch: a dataset counts its events', events([{ json: { id: 'e1' } }, { json: { id: 'e2' } }]) === 2);
  check('C fetch: a run that just ended is read again after a pause, for its settled cost',
    to('Da leggere?', 1) === 'Da assestare?' && to('Da assestare?', 0) === 'Attesa costo' && to('Attesa costo') === 'Get run' && node('Attesa costo').parameters.amount >= 15);
  check('C fetch: a run to wait waits; any other writes its cost and then stops with an error',
    to('Da assestare?', 1) === 'Da aspettare?' && to('Da aspettare?', 0) === 'Wait' && to('Da aspettare?', 1) === 'Prepara costo errore' &&
    to('Prepara costo errore') === 'Costo' && to('Carica costo') === 'Era un errore?' && to('Era un errore?', 0) === 'Ferma' &&
    node('Ferma').type === 'n8n-nodes-base.stopAndError');
  check('C fetch: the error says why the run stopped', /\$\('Controlla corsa'\)\.last\(\)\.json\.reason/.test(node('Ferma').parameters.errorMessage));
  check('C fetch: a failed run records its events as unknown, never zero',
    !node('Prepara costo errore').parameters.assignments.assignments.some((a) => a.name === 'events'));
  check('C fetch: the cost file', to('Prepara costo') === 'Costo' && to('Costo') === 'Carica costo');
  // apify-run.js, APIFY_TIMEOUT_S: Apify stops the run at its own timeout, so the wait reads its last state.
  const start = (node('Start Apify run') || {}).parameters || {};
  let timeout = null;
  try { timeout = new URL(String(start.url).replace(/^=/, '')).searchParams.getAll('timeout').join(); } catch (e) { timeout = e.message; }
  check('C fetch: the run starts with its own timeout, APIFY_TIMEOUT_S of apify-run.js',
    timeout === String(require(path.join(CODE, 'apify-run.js')).APIFY_TIMEOUT_S) && !start.sendQuery,
    `timeout in the URL: ${timeout || 'none'}; query parameters set apart from the URL: ${Boolean(start.sendQuery)}`);
  // «Prova senza Apify» (workflows/README.md): a request for a saved dataset takes its own branch
  // before any paid call, and its events reach the original exactly where a run's would.
  const reach = (from, out) => {
    const seen = new Set();
    const queue = (((F.connections[from] || {}).main || [])[out] || []).map((x) => x.node);
    while (queue.length) {
      const n = queue.shift();
      if (seen.has(n)) continue;
      seen.add(n);
      for (const br of ((F.connections[n] || {}).main || [])) for (const x of br || []) queue.push(x.node);
    }
    return seen;
  };
  check('C fetch: every request meets the choice between a run and a saved dataset before any paid call',
    to('Build Apify input') === 'Prova?' && to('Prova?', 1) === 'Start Apify run' && to('Prova?', 0) === 'Scarica prova');
  const from = (target) => Object.entries(F.connections).flatMap(([src, c]) =>
    ((c || {}).main || []).flatMap((br, i) => (br || []).filter((x) => x.node === target).map(() => `${src}#${i}`)));
  check('C fetch: «Start Apify run» has one way in, the run side of «Prova?»',
    from('Start Apify run').join() === 'Prova?#1', from('Start Apify run').join());
  const mod = require(path.join(CODE, 'apify-run.js'));
  const cond = (((node('Prova?') || {}).parameters || {}).conditions || {}).conditions || [];
  check('C fetch: «Prova?» asks whether buildRequest gave a fixture',
    cond.length === 1 && cond[0].leftValue === '={{ $json.fixture !== undefined }}' && cond[0].operator.operation === 'true' &&
    mod.buildRequest({ fixture: { file_id: '1AbCdEfGhIjKlMnOpQrStUvWxYz_inventato' } }).fixture !== undefined &&
    mod.buildRequest({ startUrls: ['https://www.facebook.com/pagina-inventata/events'] }).fixture === undefined,
    JSON.stringify(cond.map((c) => [c.leftValue, c.operator && c.operator.operation])));
  const prep = Object.fromEntries((((node('Prepara prova') || {}).parameters || {}).assignments || { assignments: [] })
    .assignments.map((a) => [a.name, a.value]));
  check('C fetch: the saved dataset is downloaded by the id buildRequest checked, and read in stage fixture',
    ((node('Scarica prova') || {}).parameters || {}).fileId?.value === '={{ $json.fixture.file_id }}' &&
    prep.stage === 'fixture' && prep.fixture === "={{ $('Build Apify input').first().json.fixture }}", JSON.stringify(prep));
  const fixturePath = reach('Prova?', 0);
  check('C fetch: a saved dataset reaches the original and never Apify or the cost register',
    fixturePath.has('Upload to C Eventi originali') &&
    ['Start Apify run', 'Wait', 'Get run', 'Get dataset items', 'Dopo il dataset', 'Prepara costo', 'Costo', 'Carica costo']
      .every((nm) => !fixturePath.has(nm)), [...fixturePath].join(', '));
  check('C fetch: the saved events reach the original one per item, like a dataset',
    to('Eventi di prova') === 'Un evento per riga' && node('Un evento per riga').parameters.fieldToSplitOut === 'events' &&
    to('Un evento per riga') === 'To JSON file');
  check('C fetch: the original written from a saved dataset says so in its name',
    /\$\('Build Apify input'\)\.first\(\)\.json\.fixture \? '_prova' : ''/.test(node('To JSON file').parameters.options.fileName));
}

// DEC-033, rule 2: one stream of requests to Atti Web. The reading starts only from its daily
// schedule, and each sub-workflow answers only the workflow that calls it.
const load = (name) => JSON.parse(fs.readFileSync(path.join(DIR, `${name}.json`), 'utf8'));
const D = { list: load('staging_D_attiweb_list'), tipologia: load('staging_D_attiweb_tipologia'),
  pass: load('staging_D_attiweb_pass'), download: load('staging_D_attiweb_download') };
for (const [k, wf] of Object.entries(D)) {
  check(`${wf.name}: no webhook`, !wf.nodes.some((n) => n.type === 'n8n-nodes-base.webhook'));
}
check('the reading starts only from its schedule',
  D.list.nodes.filter((n) => /Trigger$/.test(n.type)).map((n) => n.type).join() === 'n8n-nodes-base.scheduleTrigger');
// Pins the start of the night chosen in workflows/README.md, «Atti Web»: one run at a time
// (CONTRATTI.md, «Una corsa alla volta») also through the change of time, and away from 05:00 UTC.
const dSchedule = D.list.nodes.find((n) => n.type === 'n8n-nodes-base.scheduleTrigger');
check('D schedule: the reading starts at 1:13, Rome time', D.list.settings.timezone === 'Europe/Rome' &&
  JSON.stringify(dSchedule.parameters.rule) === JSON.stringify({ interval: [{ field: 'cronExpression', expression: '13 1 * * *' }] }));
// CONTRATTI.md, «Una corsa alla volta»: two scheduled runs never overlap because the reading starts
// no tipologia past 20 hours. n8n's own timeout is not used: n8n Cloud cuts any value to 5 minutes
// (test of 12 November 2026), and sub-workflows stop with it.
const D_ALL = [D.list, D.tipologia, D.pass, D.download];
check('no D workflow sets an n8n execution timeout', D_ALL.every((wf) => !('executionTimeout' in (wf.settings || {}))));
const byName = (wf, name) => wf.nodes.find((n) => n.name === name);
const next = (wf, name, out) => (((wf.connections[name] || {}).main || [])[out || 0] || []).map((x) => x.node);
check('each tipologia goes first to the 20-hour check', next(D.list, 'Tipologie', 1).join() === 'Prepara tempo');
const prep = byName(D.list, 'Prepara tempo');
check('the check is the budget stage of archive-record.js', !!prep && prep.parameters.includeOtherFields === true &&
  prep.parameters.assignments.assignments.some((a) => a.name === 'stage' && a.value === 'budget') &&
  next(D.list, 'Prepara tempo').join() === 'Tempo' && byName(D.list, 'Tempo').parameters.jsCode === fs.readFileSync(path.join(CODE, 'archive-record.js'), 'utf8'));
const gate = byName(D.list, 'Entro le 20 ore?');
check('in time the tipologia is read; past 20 hours it goes back to the loop closed unread',
  next(D.list, 'Tempo').join() === 'Entro le 20 ore?' && gate.parameters.conditions.conditions.length === 1 &&
  gate.parameters.conditions.conditions[0].leftValue === '={{ $json.in_time }}' &&
  next(D.list, 'Entro le 20 ore?', 0).join() === 'Pausa' && next(D.list, 'Entro le 20 ore?', 1).join() === 'Tipologie');
const leadsTo = (wf, target) => Object.entries(wf.connections)
  .filter(([, v]) => (v.main || []).some((br) => (br || []).some((x) => x.node === target))).map(([k]) => k).join();
check('only the check leads to the pause before a tipologia', leadsTo(D.list, 'Pausa') === 'Entro le 20 ore?');
// The same check before the second and third pass and before the download: after the last check
// at most one pass or the download is left (CONTRATTI.md, «Una corsa alla volta»).
const archiveCode = fs.readFileSync(path.join(CODE, 'archive-record.js'), 'utf8');
const gateOk = (wf, suffix, pause, closed) => {
  const p = byName(wf, `Prepara tempo ${suffix}`);
  const g = byName(wf, `Entro le 20 ore? ${suffix}`);
  return !!p && !!g && p.parameters.assignments.assignments.some((a) => a.name === 'stage' && a.value === 'budget') &&
    p.parameters.assignments.assignments.some((a) => a.name === 'started_at') &&
    next(wf, `Prepara tempo ${suffix}`).join() === `Tempo ${suffix}` && byName(wf, `Tempo ${suffix}`).parameters.jsCode === archiveCode &&
    next(wf, `Tempo ${suffix}`).join() === `Entro le 20 ore? ${suffix}` && g.parameters.conditions.conditions[0].leftValue === '={{ $json.in_time }}' &&
    next(wf, `Entro le 20 ore? ${suffix}`, 0).join() === pause && next(wf, `Entro le 20 ore? ${suffix}`, 1).join() === closed &&
    leadsTo(wf, pause) === `Entro le 20 ore? ${suffix}`;
};
check('before the second pass the tipologia checks the 20 hours, and past them closes what it read', gateOk(D.tipologia, '2', 'Pausa 2', 'Esito tipologia'));
check('before the third pass, the same', gateOk(D.tipologia, '3', 'Pausa 3', 'Esito tipologia'));
check('before the download the reading checks the 20 hours, and past them does not download', gateOk(D.list, 'download', 'Pausa download', ''));
check('the passes after a check take only their own fields', ['Passata 2', 'Passata 3'].every((nm) => byName(D.tipologia, nm).parameters.includeOtherFields === false));
for (const k of ['tipologia', 'pass', 'download']) {
  const trig = D[k].nodes.filter((n) => n.type === 'n8n-nodes-base.executeWorkflowTrigger');
  check(`${D[k].name} starts from its sub-workflow trigger`, trig.length === 1 && ((D[k].connections[trig[0].name] || {}).main || [[]])[0].length === 1);
}
for (const [k, caller] of [['tipologia', 'list'], ['pass', 'tipologia'], ['download', 'list']]) {
  check(`${D[k].name} answers only ${D[caller].name}`,
    D[k].settings.callerPolicy === 'workflowsFromAList' && String(D[k].settings.callerIds) === D[caller].id);
}
const calls = (wf) => wf.nodes.filter((n) => n.type === 'n8n-nodes-base.executeWorkflow').map((n) => n.parameters.workflowId.value);
check('the reading calls the tipologia and the download it names', calls(D.list).sort().join() === [D.tipologia.id, D.download.id].sort().join());
check('the tipologia calls the pass it names', calls(D.tipologia).every((id) => id === D.pass.id) && calls(D.tipologia).length > 0);

// The download's run limit: absent means the default, an explicit 0 stays 0.
const inizio = D.download.nodes.find((n) => n.name === 'Inizio').parameters.assignments.assignments.find((a) => a.name === 'run_limit');
const runLimit = (json) => new Function('$json', `return (${inizio.value.replace(/^=\{\{/, '').replace(/\}\}$/, '')});`)(json);
check('the download keeps an explicit run_limit of 0', runLimit({ run_limit: 0 }) === 0);
check('the download takes the default run_limit when none is given', runLimit({}) === 50 && runLimit({ run_limit: null }) === 50);
check('the download keeps the run_limit the reading passes', runLimit({ run_limit: 300 }) === 300);

// The weekly backup (CONTRATTI.md, «Copia di riserva»): the records are every file of the
// archive whose name ends in __v<n>.json, chosen in the workflow rather than by Drive's search,
// which matches only the start of the words of a name; a run with no record never writes
// COMPLETA.json.
{
  const R = JSON.parse(fs.readFileSync(path.join(DIR, 'staging_D_riserva.json'), 'utf8'));
  const node = (name) => R.nodes.find((n) => n.name === name);
  const next = (name) => ((R.connections[name] || {}).main || []).map((o) => (o || []).map((t) => t.node));
  check('backup: the record listing does not filter by name in Drive', !/name contains/.test(node('Record').parameters.queryString));
  const keep = node('Solo record');
  const cond = keep && keep.parameters.conditions.conditions[0];
  const rx = cond && new RegExp(cond.rightValue);
  check('backup: the records are chosen by name in the workflow, right after the listing',
    !!keep && keep.type === 'n8n-nodes-base.filter' && next('Record')[0].join() === 'Solo record' && next('Solo record')[0].join() === 'Mancanti');
  check('backup: the name rule keeps the records and nothing else',
    !!rx && rx.test('roma__arc__comune.roma.it__CMC__5750__v1.json') && rx.test('x__v12.json') &&
    !rx.test('attiweb_lettura_20261111T031300Z.json') && !rx.test('x__v1.json.bak') && !rx.test('x__vx.json'));
  check('backup: COMPLETA.json is written only on the branch where records were found',
    next('Una volta')[0].join() === 'Ci sono record?' && next('Ci sono record?')[0].join() === 'Testo segno' &&
    next('Ci sono record?')[1].join() === 'Nessun record' && node('Nessun record').type === 'n8n-nodes-base.stopAndError');
  check('backup: a stop reaches the alert workflow', R.settings.errorWorkflow === 'mFrh9UN4BVbhZAHz');
}

// T-D-testo-08: staging_D_testo reads the originals already on Drive, never the portal, and each of
// its writes adds a file (CONTRATTI.md, «Lo storico»; code-nodes/archive-text.js).
{
  const T = load('staging_D_testo');
  const node = (name) => T.nodes.find((n) => n.name === name);
  const to = (name, o) => next(T, name, o).join();
  const cond = (name) => node(name).parameters.conditions.conditions[0].leftValue;
  const textCode = fs.readFileSync(path.join(CODE, 'archive-text.js'), 'utf8');
  const drive = T.nodes.filter((n) => n.type === 'n8n-nodes-base.googleDrive');
  check('testo: no request leaves for a site and nothing outside starts it, only its schedule',
    !T.nodes.some((n) => /httpRequest|webhook|executeWorkflow/i.test(n.type)) &&
    T.nodes.filter((n) => /Trigger$/.test(n.type)).map((n) => n.type).join() === 'n8n-nodes-base.scheduleTrigger');
  check('testo: Drive is searched, read and added to, never updated, moved or deleted',
    drive.every((n) => ['search', 'download', 'upload'].includes(n.parameters.searchMethod ? 'search' : n.parameters.operation || 'upload')) &&
    drive.filter((n) => !n.parameters.searchMethod && !n.parameters.operation).map((n) => n.name).sort().join() === 'Salva registro,Salva testo');
  check('testo: the texts have their own folder, apart from the originals and the records',
    node('Salva testo').parameters.folderId.value !== D.download.nodes.find((n) => n.name === 'Salva PDF').parameters.folderId.value &&
    node('Salva testo').parameters.folderId.value !== D.download.nodes.find((n) => n.name === 'Salva record').parameters.folderId.value &&
    node('Testi').parameters.queryString.includes(node('Salva testo').parameters.folderId.value));
  check('testo: the weekly backup does not copy the texts (DEC-051)',
    !JSON.stringify(load('staging_D_riserva')).includes(node('Salva testo').parameters.folderId.value));
  check('testo: the three Code nodes are archive-text.js',
    T.nodes.filter((n) => n.type === 'n8n-nodes-base.code').map((n) => n.name).sort().join() === 'Registro,Scelta,Testo' &&
    T.nodes.filter((n) => n.type === 'n8n-nodes-base.code').every((n) => n.parameters.jsCode === textCode && n.parameters.mode === 'runOnceForEachItem'));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const of = (name, ...keys) => keys.map((k) => node(name).parameters[k]);
  const folder = (name) => D.download.nodes.find((n) => n.name === name).parameters.folderId.value;
  check('testo: the records, the originals and the texts are listed whole, from the folders of D, and an empty folder is still an answer',
    ['Record', 'Originali', 'Testi'].every((nm) => same(of(nm, 'resource', 'searchMethod', 'returnAll'), ['fileFolder', 'query', true]) && node(nm).alwaysOutputData === true) &&
    of('Record', 'queryString')[0] === `'${folder('Salva record')}' in parents and mimeType != 'application/vnd.google-apps.folder' and trashed = false` &&
    of('Originali', 'queryString')[0] === `'${folder('Salva PDF')}' in parents and name contains 'roma__arc__' and trashed = false`);
  const named = (field, out) => ({ fieldToAggregate: [{ fieldToAggregate: field, renameField: true, outputFieldName: out }] });
  check('testo: each listing becomes one list, then the originals chosen are taken one by one', same(of('Nomi record', 'fieldsToAggregate')[0], named('name', 'record_names')) &&
    same(of('Nomi testi', 'fieldsToAggregate')[0], named('name', 'text_names')) && same(of('Elenco originali', 'aggregate', 'destinationFieldName'), ['aggregateAllItemData', 'originals']) &&
    same(of('Esiti', 'aggregate', 'destinationFieldName'), ['aggregateAllItemData', 'outcomes']) && same(of('Da leggere', 'fieldToSplitOut', 'include'), ['work', 'noOtherFields']) &&
    of('Scarica PDF', 'fileId')[0].value === '={{ $json.file_id }}' &&
    ['Dopo la lettura', 'Inizio', 'Record', 'Nomi record', 'Originali', 'Elenco originali', 'Testi', 'Nomi testi', 'Prepara scelta', 'Scelta', "C'è da leggere?"]
      .every((nm, k, a) => k === 0 || to(a[k - 1]) === nm) && to('Da leggere') === 'Documenti' && to('Unisci') === 'Prepara testo');
  check('testo: a file has the name and the content its step gives, and a step hands on only its own fields', ['File testo', 'File registro'].every((nm) =>
    same(node(nm).parameters, { operation: 'toText', sourceProperty: 'text', options: { fileName: '={{ $json.name }}' } })) &&
    ['Salva testo', 'Salva registro'].every((nm) => of(nm, 'name')[0] === '={{ $binary.data.fileName }}') &&
    T.nodes.filter((n) => n.type === 'n8n-nodes-base.set').every((n) => n.parameters.includeOtherFields === false && n.parameters.mode === 'manual'));
  check('testo: each question of the flow asks if its condition is true', T.nodes.filter((n) => n.type === 'n8n-nodes-base.if').every((n) =>
    n.parameters.conditions.conditions.length === 1 && same(n.parameters.conditions.conditions[0].operator, { type: 'boolean', operation: 'true', singleValue: true })));
  check('testo: every page of the PDF is read, one by one, by n8n itself', node('Estrai testo').type === 'n8n-nodes-base.extractFromFile' &&
    same(node('Estrai testo').parameters, { operation: 'pdf', binaryPropertyName: 'data', options: { joinPages: false } }));
  check('testo: the bytes read are hashed, SHA-256 in hex, and the hash travels with their text', node('Impronta').type === 'n8n-nodes-base.crypto' &&
    same(node('Impronta').parameters, { action: 'hash', type: 'SHA256', binaryData: true, binaryPropertyName: 'data', dataPropertyName: 'sha256', encoding: 'hex' }) &&
    node('Unisci').parameters.combineBy === 'combineByPosition' && T.connections.Impronta.main[0][0].index === 0 && T.connections['Estrai testo'].main[0][0].index === 1);
  check('testo: one original at a time, and the time of the run is checked before each',
    node('Documenti').parameters.batchSize === 1 && to('Documenti', 1) === 'Entro il tempo?' && to('Entro il tempo?', 0) === 'Scarica PDF' &&
    to('Entro il tempo?', 1) === 'Non letto' && leadsTo(T, 'Scarica PDF') === 'Entro il tempo?');
  const budget = Number(node('Inizio').parameters.assignments.assignments.find((a) => a.name === 'budget_ms').value);
  const inTime = (ms) => new Function('$now', 'DateTime', '$', `return (${cond('Entro il tempo?').replace(/^=\{\{/, '').replace(/\}\}$/, '')});`)(
    { toMillis: () => ms }, { fromISO: () => ({ toMillis: () => 0 }) }, () => ({ first: () => ({ json: { started_at: 'x', budget_ms: budget } }) }));
  check('testo: past its time a run asks for no other original, and the retries of the last one still fit in 300 seconds',
    drive.every((n) => n.retryOnFail === true && n.maxTries * n.waitBetweenTries <= 25000) && budget + 3 * 20000 < 300000 &&
    inTime(budget - 1) === true && inTime(budget) === false);
  check('testo: every original read or failed, the download included, reaches the node and a file, then the loop',
    ['Non letto', 'Scritto'].every((nm) => to(nm) === 'Documenti') && to('Scarica PDF', 0) === 'Impronta,Estrai testo' && to('Scarica PDF', 1) === 'Prepara testo' &&
    node('Scarica PDF').onError === 'continueErrorOutput' && node('Estrai testo').onError === 'continueRegularOutput' &&
    ['Prepara testo', 'Testo', 'Contenuto testo', 'File testo', 'Salva testo', 'Scritto'].every((nm, i, a) => i === 0 || to(a[i - 1]) === nm));
  // Every field a node hands on, with its expression: a field lost or read from elsewhere shows here.
  const given = (name) => Object.fromEntries(node(name).parameters.assignments.assignments.map((a) => [a.name, a.value.replace(/^=\{\{ | \}\}$/g, '')]));
  const start = (k) => `$('Inizio').first().json.${k}`;
  const outcome = (k) => `$('Testo').item.json.${k}`;
  const G = given('Inizio');
  check('testo: a run starts from its instant, its name and version, a whole limit and the first extraction',
    G.started_at === '$now.toUTC().toISO()' && G.workflow === 'staging_D_testo' && /^\d{4}-\d{2}-\d{2}\.\d+$/.test(G.workflow_version) &&
    Number(G.limit) >= 1 && Number(G.limit) <= 100 && G.extraction === '1');
  check('testo: the selection has the sizes, the start of the run and every name in testi/',
    same(given('Prepara scelta'), { stage: 'select', limit: start('limit'), started_at: start('started_at'), extraction: start('extraction'),
      record_names: "$('Nomi record').first().json.record_names", originals: "$('Elenco originali').first().json.originals", text_names: '$json.text_names' }) &&
    same(node('Originali').parameters.options.fields, ['id', 'name', 'size']) &&
    node('Testi').parameters.queryString === `'${node('Salva testo').parameters.folderId.value}' in parents and trashed = false`);
  check('testo: the node gets the hash, every page, their number and the error of the tool', same(given('Prepara testo'), {
    stage: 'text', original_name: "$('Documenti').first().json.original_name", sha256: "$json.sha256 || ''", pages: 'Array.isArray($json.text) ? $json.text : []',
    numpages: '$json.numpages || 0', tool_version: "$json.version || ''", error: "$json.error ? String($json.error.message || $json.error) : ''", extraction: start('extraction'),
    extracted_at: '$now.toUTC().toISO()', workflow: start('workflow'), workflow_version: start('workflow_version') }));
  check('testo: the file of testi/ is the record of the node under its name, and the register gets its outcome without the text',
    same(given('Contenuto testo'), { name: '$json.text_file_name', text: 'JSON.stringify($json.text_record, null, 1)' }) &&
    same(given('Scritto'), { archive_id: outcome('archive_id'), esito: outcome('esito'), reason: `${outcome('reason')} || ''`, pagine: `${outcome('text_record.pagine')} || 0`,
      senza_testo: `(${outcome('text_record.pagine_senza_testo')} || []).length`, caratteri: `${outcome('text_record.caratteri')} || 0` }) &&
    same(given('Non letto'), { archive_id: '$json.archive_id', esito: 'non_letto' }));
  check('testo: the register goes to letture/, where the other registers of D are, with its run and every outcome',
    node('Salva registro').parameters.folderId.value === folder('Salva registro') &&
    same(given('Prepara registro'), { stage: 'log', started_at: start('started_at'), finished_at: '$now.toUTC().toISO()', workflow: start('workflow'),
      workflow_version: start('workflow_version'), execution_id: '$execution.id', selection: "$('Scelta').first().json.selection", outcomes: '$json.outcomes || []' }) &&
    same(given('Contenuto registro'), { name: '$json.name', text: 'JSON.stringify($json.log, null, 1)' }) &&
    ['Esiti', 'Prepara registro', 'Registro', 'Contenuto registro', 'File registro', 'Salva registro'].every((nm, k, a) => k === 0 || to(a[k - 1]) === nm));
  check('testo: two starts a night, after the reading and before the backup',
    same(node('Dopo la lettura').parameters.rule.interval, [{ field: 'cronExpression', expression: '47,57 3 * * *' }]) && T.settings.timezone === 'Europe/Rome');
  const left = (selection) => new Function('$json', `return (${cond('Resta indietro qualcosa?').replace(/^=\{\{/, '').replace(/\}\}$/, '')});`)({ selection });
  const none = { given_up: 0, too_large: 0, no_size: 0, already_read: 9, copies: 1 };
  check('testo: with nothing to read a run writes its register only when an original was left behind, and nothing else',
    cond("C'è da leggere?") === '={{ $json.work.length > 0 }}' && to("C'è da leggere?", 0) === 'Da leggere' && to("C'è da leggere?", 1) === 'Resta indietro qualcosa?' &&
    to('Resta indietro qualcosa?', 0) === 'Prepara registro' && to('Resta indietro qualcosa?', 1) === '' &&
    left(none) === false && ['given_up', 'too_large', 'no_size'].every((k) => left(Object.assign({}, none, { [k]: 1 })) === true));
  check('testo: a stop reaches the alert workflow of D, and no run, good, failed or started by hand, leaves its texts in n8n',
    T.settings.errorWorkflow === 'mFrh9UN4BVbhZAHz' && T.settings.saveDataSuccessExecution === 'none' && T.settings.saveDataErrorExecution === 'none' &&
    T.settings.saveManualExecutions === false && T.settings.saveExecutionProgress === false && T.active === false);
}

// The owner's pace for Atti Web (CONTRATTI.md, «Il ritmo del pilota»): 15 seconds between two
// requests to the portal, 100 documents a day. The menu, the run's first request, follows none.
{
  const waits = { list: ['Pausa', 'Pausa download'], tipologia: ['Pausa 2', 'Pausa 3'], pass: ['Pausa storico'], download: ['Pausa'] };
  for (const [k, names] of Object.entries(waits)) {
    for (const name of names) {
      const n = D[k].nodes.find((x) => x.name === name);
      check(`${D[k].name}: "${name}" waits at least 15 seconds between two portal requests`, !!n && n.type === 'n8n-nodes-base.wait' && Number(n.parameters.amount) >= 15 && !n.parameters.unit);
    }
  }
  // The menu is the first request of a run: the schedule starts it, and only Inizio comes before.
  const into = (wf, name) => Object.entries(wf.connections).filter(([, v]) => (v.main || []).some((o) => (o || []).some((t) => t.node === name))).map(([k]) => k);
  check('the menu, the first request of a run, follows only the start of the run', into(D.list, 'Menu').join() === 'Inizio' && into(D.list, 'Inizio').join() === 'Ogni giorno');
  const cerca = D.pass.nodes.find((x) => x.name === 'Cerca');
  check('the pages of a search are at least 15 seconds apart', Number(cerca.parameters.options.pagination.pagination.requestInterval) >= 15000);
  const value = (wf, node, field) => wf.nodes.find((x) => x.name === node).parameters.assignments.assignments.find((a) => a.name === field).value;
  check('the reading downloads at most 100 documents a run', Number(value(D.list, 'Limite del giro', 'run_limit')) <= 100);
  check('the day is capped at 100 documents', Number(value(D.download, 'Inizio', 'cap')) <= 100);
}

// T-A2-14: staging_A_elenco, RomaTV (WORKSTREAM_A, section 4, «La presa» and «I limiti misurati»;
// CONTRATTI section 7 A, «Raccolta»). The Code nodes are the files (checked above); here, how the
// workflow wires them.
{
  const E = load('staging_A_elenco');
  const AV = load('staging_A_avviso');
  const node = (name) => E.nodes.find((n) => n.name === name);
  const out = (name, o) => (((E.connections[name] || {}).main || [])[o || 0] || []).map((x) => x.node);
  const into = (name) => Object.entries(E.connections)
    .filter(([, v]) => (v.main || []).some((br) => (br || []).some((x) => x.node === name))).map(([k]) => k);
  const file = (f) => fs.readFileSync(path.join(CODE, f), 'utf8');
  const codeOf = (f) => E.nodes.filter((n) => n.type === 'n8n-nodes-base.code' && n.parameters.jsCode === file(f)).map((n) => n.name).sort();
  const val = (nm, field) => (node(nm).parameters.assignments.assignments.find((a) => a.name === field) || {}).value;
  const expr = (v, scope) => new Function(...Object.keys(scope), `return (${String(v).replace(/^=\{\{/, '').replace(/\}\}$/, '')});`)(...Object.values(scope));
  const guard = require(path.join(CODE, 'source-guard.js'));
  const list = require(path.join(CODE, 'romatv-list.js'));
  const state = require(path.join(CODE, 'recording-state.js'));

  check('elenco: every Code node is one of the three files, run once for each item',
    E.nodes.filter((n) => n.type === 'n8n-nodes-base.code').every((n) => n.parameters.mode === 'runOnceForEachItem' &&
      ['recording-state.js', 'romatv-list.js', 'source-guard.js'].some((f) => n.parameters.jsCode === file(f))));
  check('elenco: the requests go only through source-guard.js, fetch (no HTTP Request node)',
    !E.nodes.some((n) => /httpRequest|webhook|executeWorkflow/.test(n.type)) &&
    codeOf('source-guard.js').join() === ['Controlla robots', 'Guardia pagina', 'Regole', 'Si legge?'].sort().join());

  // `fetch` gets one item per execution: back from each fetch node to the one item of «Stato host»,
  // only nodes that pass one item on as one item.
  const oneToOne = (start) => {
    const seen = new Set();
    const todo = [start];
    while (todo.length) {
      const nm = todo.pop();
      if (seen.has(nm) || nm === 'Stato host') continue;
      seen.add(nm);
      const n = node(nm);
      if (nm !== start && !['n8n-nodes-base.set', 'n8n-nodes-base.if', 'n8n-nodes-base.code'].includes(n.type)) return `${nm} (${n.type})`;
      if (n.type === 'n8n-nodes-base.set' && n.parameters.mode !== 'manual') return `${nm} (raw)`;
      todo.push(...into(nm));
    }
    return seen.has('Altro host?') ? true : 'no path from Stato host';
  };
  check('elenco: fetch gets one item per execution (robots.txt)', oneToOne('Controlla robots') === true, String(oneToOne('Controlla robots')));
  check('elenco: fetch gets one item per execution (pages)', oneToOne('Guardia pagina') === true, String(oneToOne('Guardia pagina')));
  check('elenco: the one item starts from «Stato host», run once', node('Stato host').executeOnce === true);

  // Every write of a lease or of a recording's row carries the condition its code node gave, with
  // «Must Match» from where.match; the conditions are as many as the code gives.
  const writes = E.nodes.filter((n) => n.type === 'n8n-nodes-base.dataTable' && ['update', 'upsert'].includes(n.parameters.operation));
  const fromWhere = (n, src, k) => n.parameters.matchType === `={{ ${src}.match }}` && n.parameters.filters.conditions.length === k &&
    n.parameters.filters.conditions.every((c, i) => c.keyName === `={{ ${src}.conditions[${i}].keyName }}` &&
      c.condition === `={{ ${src}.conditions[${i}].condition }}` && c.keyValue === `={{ ${src}.conditions[${i}].keyValue }}`);
  const claimWhere = state.claim(state.LEASE_SEED[0], 'x', 1, 'list', false).where.conditions.length;
  const releaseWhere = state.release(state.LEASE_SEED[0], 'x').where.conditions.length;
  const WANT = {
    'Scrivi presa': ["$('Prendi?').item.json.lease.where", claimWhere], 'Scrivi presa 2': ["$('Prendi? 2').item.json.lease.where", claimWhere],
    'Rinnova: scrivi': ["$('Rinnova: prende?').item.json.lease.where", claimWhere],
    'Scrivi lascia': ["$('Lascia').item.json.release.where", releaseWhere], 'Scrivi riga': ["$('Nome scheda').item.json.where", 1],
  };
  check('elenco: the writes are the lease, its renewal and release, the rows of recordings and of hosts',
    writes.map((n) => n.name).sort().join() === Object.keys(WANT).concat(['Riga host']).sort().join());
  for (const [nm, [src, k]] of Object.entries(WANT)) {
    check(`elenco: «${nm}» carries its where, Must Match from where.match`, fromWhere(node(nm), src, k));
  }
  check('elenco: the code nodes behind the writes are recording-state.js',
    ['Prendi?', 'Prendi? 2', 'Rinnova: prende?', 'Lascia', 'Scheda esistente', 'Scheda nuova'].every((nm) => node(nm).parameters.jsCode === file('recording-state.js')));
  const rh = node('Riga host').parameters;
  check('elenco: a host row is written on its ref alone', rh.matchType === 'allConditions' && rh.filters.conditions.length === 1 &&
    rh.filters.conditions[0].keyName === 'ref' && rh.filters.conditions[0].condition === 'eq');
  check('elenco: every write maps only the fields its Set gives (no other field reaches the table)',
    writes.every((n) => n.parameters.columns.mappingMode === 'autoMapInputData' && into(n.name).every((p) => node(p).parameters.mode === 'raw')));

  // A row is read by its ref, one per item, never with a list the node truncates at 50 rows.
  const reads = E.nodes.filter((n) => n.type === 'n8n-nodes-base.dataTable' && ['get', 'rowExists', 'rowNotExists'].includes(n.parameters.operation));
  check('elenco: every row is read by its ref', reads.length > 0 && reads.every((n) => n.parameters.filters.conditions.length === 1 &&
    n.parameters.filters.conditions[0].keyName === 'ref' && n.parameters.filters.conditions[0].condition === 'eq' &&
    n.parameters.matchType === 'allConditions' && !n.parameters.returnAll));

  // n8n v1 runs the upper branch of a node to its end before the lower one (WORKSTREAM_A, section 4,
  // «La presa»): the alert file before the host row, the record before its row, the renewal before
  // the request, the answer in originali/ before the next page.
  const y = (nm) => node(nm).position[1];
  const before = (parent, first, second) => out(parent).includes(first) && out(parent).includes(second) && y(first) < y(second);
  check('elenco: executionOrder v1', E.settings.executionOrder === 'v1');
  check('elenco: the alert file of a host comes before its row', before('Esito host', 'Avviso host?', 'Campi host') &&
    out('Campi host').join() === 'Riga host' && out('Salva avviso host').length === 0);
  check('elenco: a host stopped by a robots.txt or by a page has its alert and its row first',
    before('Regole', 'Esito host', 'Host fatto') && before('Guardia pagina', 'Esito host', 'Prepara lettura'));
  check('elenco: the lease is renewed before every request, and a lease lost stops the run',
    before('Prepara robots', 'Rinnova presa', 'Controlla robots') && before('Prepara pagina', 'Rinnova presa', 'Guardia pagina') &&
    out('Rinnova: si prende?', 1).join() === 'Presa persa' && out('Rinnova: tenuta?', 1).join() === 'Presa persa' &&
    node('Presa persa').type === 'n8n-nodes-base.stopAndError' && out('Rinnova: tenuta?', 0).length === 0);
  check('elenco: the record file comes before its row', before('Nome scheda', 'File scheda', 'Campi riga'));
  // A node that waits for two inputs runs after every other branch: with one, the lease was left and
  // the register written before the records (execution 1341, 16 November 2026).
  check('elenco: no node waits for two inputs', !E.nodes.some((n) => n.type === 'n8n-nodes-base.merge'));
  check('elenco: the records and their rows come before the lease is left and the register',
    before('Collega parti', 'Elenca schede', 'Lascia presa') && before('Parti', 'Rinnova presa', 'Collega parti'));
  check('elenco: new rows and rows already there go through the same writes, each kind capped',
    into('Scheda nuova').join() === 'Senza riga' && into('Scheda esistente').join() === 'Con riga' &&
    out('Scheda esistente').join() === 'Da scrivere esistente?' && out('Scheda nuova').join() === 'Da scrivere nuova?' &&
    out('Da scrivere esistente?', 0).join() === 'Al più esistenti' && out('Da scrivere nuova?', 0).join() === 'Al più nuove' &&
    into('Nome scheda').sort().join() === ['Al più esistenti', 'Al più nuove'].join());
  // The writes come after the last renewal, at «Parti»: the cap keeps them inside the lease, at the
  // about 3 seconds a Drive file took in execution 1341 (WORKSTREAM_A, section 4, «La presa»), with
  // no retry of a record's write.
  const cap = ['Al più esistenti', 'Al più nuove'].reduce((t, nm) => t + Number(node(nm).parameters.maxItems), 0);
  check('elenco: the capped writes of a run, at the measured pace, fit inside the lease', cap > 0 && cap * 4000 < state.LEASE_MS &&
    ['Al più esistenti', 'Al più nuove'].every((nm) => node(nm).type === 'n8n-nodes-base.limit'));
  check('elenco: a record is written without a retry of the whole node (a rerun finds it by name)',
    !node('Salva scheda').retryOnFail && !node('Aggiorna scheda').retryOnFail && out("Scheda c'è?", 1).join() === 'Salva scheda' && out("Scheda c'è?", 0).join() === 'Aggiorna scheda');
  const folders = expr(val('Inizio', 'folders'), {});
  const drives = E.nodes.filter((n) => n.type === 'n8n-nodes-base.googleDrive' && n.parameters.folderId);
  check('elenco: every folder comes from «Inizio»', drives.length === 5 &&
    drives.every((n) => /^=\{\{ \$\('Inizio'\)\.first\(\)\.json\.folders\.(registrazioni|originali|letture) \}\}$/.test(n.parameters.folderId.value)) &&
    node('Elenca schede').parameters.queryString.includes("$('Inizio').first().json.folders.registrazioni") &&
    node('Salva scheda').parameters.folderId.value.endsWith('folders.registrazioni }}') && node('Salva originale').parameters.folderId.value.endsWith('folders.originali }}'));
  check('elenco: the register and the alerts go to letture/, the folder of staging_A_avviso',
    ['Salva registro', 'Salva avviso host', 'Salva avviso elenchi'].every((nm) => node(nm).parameters.folderId.value.endsWith('folders.letture }}')) &&
    AV.nodes.find((n) => n.type === 'n8n-nodes-base.googleDrive').parameters.folderId.value === folders.letture);

  // The stage each preparing node gives its code node, and the conditions that route the item.
  const STAGES = { 'Prepara presa': 'claim', 'Prepara presa 2': 'claim', 'Prepara attesa': 'claim', 'Rinnova: prepara': 'claim',
    'Prepara mia': 'holds', 'Prepara mia 2': 'holds', 'Rinnova: prepara mia': 'holds', 'Prepara lascia': 'release',
    'Con riga': 'listing', 'Senza riga': 'listing', 'Registro': 'log', 'Fonte saltata': 'log',
    'Prepara may': 'may', 'Prepara robots': 'fetch', 'Prepara regole': 'robots', 'Prepara pagina': 'fetch',
    'Prepara richiesta': 'request', 'Prepara lettura': 'page', 'Parti': 'links' };
  for (const [nm, st] of Object.entries(STAGES)) check(`elenco: «${nm}» gives the stage ${st}`, val(nm, 'stage') === st);
  check('elenco: the list claims as a list', ['Prepara presa', 'Prepara presa 2', 'Prepara attesa', 'Rinnova: prepara'].every((nm) => val(nm, 'who') === 'list'));
  const ifs = E.nodes.filter((n) => n.type === 'n8n-nodes-base.if');
  check('elenco: every IF has one condition, true when its expression is true', ifs.every((n) => {
    const c = n.parameters.conditions;
    return c.conditions.length === 1 && c.conditions[0].rightValue === true && c.conditions[0].operator.type === 'boolean' &&
      c.conditions[0].operator.operation === 'true' && c.conditions[0].operator.singleValue === true;
  }));
  const cond = (nm, json, extra) => expr(node(nm).parameters.conditions.conditions[0].leftValue, Object.assign({ $json: json }, extra || {}));
  check('elenco: a lease to take is written; one to wait for waits',
    cond('Si prende?', { lease: { action: 'take' } }) === true && cond('Si prende?', { lease: { action: 'wait' } }) === false &&
    cond('Si aspetta?', { lease: { action: 'wait' } }) === true && cond('Si aspetta?', { lease: { action: 'skip' } }) === false);
  check('elenco: robots.txt is fetched only for a host not readable now, and judged only when asked',
    cond('Da controllare?', { may_read: false }) === true && cond('Da controllare?', { may_read: true }) === false &&
    cond('Saltato?', { verdict: { outcome: 'skipped' } }) === true && cond('Saltato?', { verdict: null }) === false);
  check('elenco: only a page judged data goes to originali/, and a reading not done asks the next page',
    cond('Originale?', { verdict: { outcome: 'ok' } }) === true && cond('Originale?', { verdict: { outcome: 'block' } }) === false &&
    cond('Altra pagina?', { reading: { done: false } }) === true && cond('Altra pagina?', { reading: { done: true } }) === false);
  check('elenco: the loops go on while a host or a catalogue is left, and stop when none is',
    cond('Altro host?', { hosts_left: ['h'] }) === true && cond('Altro host?', { hosts_left: [] }) === false &&
    cond('Altro catalogo?', { catalogs_left: ['c'] }) === true && cond('Altro catalogo?', { catalogs_left: [] }) === false);
  check('elenco: only an upsert is written, of either kind',
    ['Da scrivere esistente?', 'Da scrivere nuova?'].every((nm) => cond(nm, { action: 'upsert' }) === true && cond(nm, { action: 'none' }) === false));
  check('elenco: the work goes on only with the lease read back as this run\'s',
    ['Presa mia?', 'Presa mia? 2', 'Rinnova: tenuta?'].every((nm) => cond(nm, { lease_ours: true }) === true && cond(nm, { lease_ours: false }) === false) &&
    ['Si prende? 2', 'Rinnova: si prende?'].every((nm) => cond(nm, { lease: { action: 'take' } }) === true && cond(nm, { lease: { action: 'skip' } }) === false));
  check('elenco: an alert is written only when there is one',
    ['Avviso host?', 'Avviso elenchi?'].every((nm) => cond(nm, { alert: { name: 'x' } }) === true && cond(nm, { alert: null }) === false));
  // A record already in registrazioni/ is found by its name and updated, never uploaded again.
  const files = [{ json: { id: 'f1', name: 'romatv__a.json' } }, { json: { id: 'f2', name: 'romatv__b.json' } }];
  const lookup = (name, listed) => expr(val('Nome scheda', 'file_id'), { $json: { record_file_name: name }, $: () => ({ all: () => listed }) });
  check('elenco: a record is found by its name', [lookup('romatv__b.json', files), lookup('romatv__c.json', files), lookup('romatv__a.json', [{ json: {} }])],
    ['f2', '', '']);
  check('elenco: a record found goes to the update', cond("Scheda c'è?", {}, { $: () => ({ item: { json: { file_id: 'f2' } } }) }) === true &&
    cond("Scheda c'è?", {}, { $: () => ({ item: { json: { file_id: '' } } }) }) === false);
  // The register: the rows written, new and changed, and those left to the next run by the cap.
  const it = (ref) => ({ json: { rec: { recording_ref: ref } } });
  // An IF's all(0) is its true output, all(1) its false one; a node that did not run is not executed.
  const registro = (fakes) => {
    const $ = (nm) => ({ isExecuted: nm in fakes || nm === 'Inizio' || nm === 'Collega parti',
      all: (branch) => { const f = fakes[nm] || []; return Array.isArray(f[0]) ? (f[branch || 0] || []) : f; },
      first: () => ({ json: nm === 'Inizio' ? {} : { robots_log: [], host_states: {}, readings: [], unbound: [], records: [], hosts_stopped: [] } }) });
    return expr(val('Registro', 'run'), { $ });
  };
  const run = registro({ 'Da scrivere nuova?': [[it('n1'), it('n2'), it('n3')], [it('x1')]], 'Al più nuove': [it('n1'), it('n2')],
    'Da scrivere esistente?': [[it('e1')], [it('x2'), it('x3')]], 'Al più esistenti': [it('e1')] });
  check('elenco: the register counts the rows written and those left to the next run, never the unchanged ones',
    [run.new_rows, run.updated_rows, run.deferred], [['n1', 'n2'], ['e1'], ['n3']]);
  const none = registro({ 'Da scrivere esistente?': [[], [it('x2')]], 'Scheda esistente': [it('x2')] });
  check('elenco: a run with nothing to write registers nothing written and nothing left',
    [none.new_rows, none.updated_rows, none.deferred], [[], [], []]);
  const fetchReq = expr(val('Prepara robots', 'request'), { $json: { host: 'streaming.comune.roma.it' } });
  check('elenco: the robots.txt request is that of its host, flagged for the robots stage',
    fetchReq.url === 'https://streaming.comune.roma.it/robots.txt' && fetchReq.robots === true);
  check('elenco: a page is kept in originali/ before the next one is asked', before('Pagina', 'Originale?', 'Altra pagina?'));

  // The lease (T-A2-11): the run works only with the lease it read back as its own; held by
  // another it waits once, then leaves the source and says so in the register.
  check('elenco: the work starts only from a lease read back as this run\'s',
    into('Host da leggere').sort().join() === ['Presa mia?', 'Presa mia? 2'].join() &&
    out('Presa mia?', 0).join() === 'Host da leggere' && out('Presa mia? 2', 0).join() === 'Host da leggere');
  check('elenco: a lease held by another waits, then a second claim with waiting',
    out('Si aspetta?', 0).join() === 'Attesa presa' && out('Attesa presa').join() === 'Presa 2' && val('Prepara presa 2', 'waiting') === true &&
    val('Prepara presa', 'waiting') === false && node('Attesa presa').parameters.unit === 'seconds');
  check('elenco: the wait lasts what the lease says, at least a second',
    expr(node('Attesa presa').parameters.amount, { $json: { lease: { wait_ms: 120500 } } }) === 121 &&
    expr(node('Attesa presa').parameters.amount, { $json: { lease: { wait_ms: 0 } } }) === 1);
  check('elenco: a source left goes to the register, with no request',
    into('Fonte saltata').sort().join() === ['Presa mia? 2', 'Si aspetta?', 'Si prende? 2'].join() && out('Fonte saltata').join() === 'Registro corsa');
  check('elenco: the lease is left before the register', out('Scrivi lascia').join() === 'Registro' && out('Registro').join() === 'Registro corsa');

  // The values of «Inizio» are those of the files.
  const hostsOf = expr(val('Inizio', 'hosts'), {});
  check('elenco: the user agent of «Inizio» is source-guard.js\'s', val('Inizio', 'user_agent') === guard.USER_AGENT);
  check('elenco: the hosts checked are the RomaTV sites of source-guard.js', hostsOf.join() ===
    Object.entries(guard.HOSTS).filter(([, h]) => h.source === 'romatv' && h.robots !== null).map(([k]) => k).join());
  check('elenco: the API host is that of romatv-list.js', val('Inizio', 'api_host') === guard.hostOf(list.API));
  check('elenco: the catalogues are those of romatv-list.js', expr(val('Inizio', 'catalogs'), {}).join() === list.CATALOGS.map((c) => c.catalogo).join());
  check('elenco: the portal headers are off (DEC-036, point 2)', val('Inizio', 'portal_headers') === false);

  // The schedule and the settings (CONTRATTI section 7 A, «Raccolta»; WORKSTREAM_A, section 4).
  const trig = E.nodes.filter((n) => /Trigger$/.test(n.type));
  check('elenco: one schedule, every 2 hours from 7 to 21 in Rome', trig.length === 1 && trig[0].type === 'n8n-nodes-base.scheduleTrigger' &&
    trig[0].parameters.rule.interval[0].expression === '0 7-21/2 * * *' && E.settings.timezone === 'Europe/Rome');
  check('elenco: the export carries no test deadline', val('Inizio', 'prova_fino') === '');
  const inTime = node('In tempo?').parameters.conditions.conditions[0].leftValue;
  const now = { toMillis: () => Date.parse('2026-11-16T12:00:00Z') };
  check('elenco: a test run past its deadline does nothing; a run with none goes on',
    expr(inTime, { $json: { prova_fino: '' }, $now: now }) === true && expr(inTime, { $json: { prova_fino: '2026-11-16T11:59:00.000Z' }, $now: now }) === false &&
    expr(inTime, { $json: { prova_fino: '2026-11-16T12:01:00.000Z' }, $now: now }) === true && out('In tempo?', 1).length === 0);
  check('elenco: an error reaches staging_A_avviso', E.settings.errorWorkflow === AV.id && AV.name === 'staging_A_avviso');
  check('elenco: no n8n timeout (the list touches no audio)', !('executionTimeout' in E.settings));

  // staging_A_avviso: the model of staging_D_avviso, writing to A's letture/.
  const avTrig = AV.nodes.filter((n) => /Trigger$/.test(n.type));
  const drive = AV.nodes.filter((n) => n.type === 'n8n-nodes-base.googleDrive');
  check('avviso: started only by an error', avTrig.length === 1 && avTrig[0].type === 'n8n-nodes-base.errorTrigger');
  check('avviso: one file, in A\'s letture/', drive.length === 1);
  check('avviso: its own successful runs are not kept', AV.settings.saveDataSuccessExecution === 'none');
}

// T-A3-16: staging_A_testo, the recordings with the platform's text (WORKSTREAM_A, sections 4 and 5;
// CONTRATTI section 7 A, rows Testo and «Confine della seduta»). The steps are in text-run.js and its
// test; here, how the workflow wires them.
{
  const T = load('staging_A_testo');
  const E = load('staging_A_elenco');
  const node = (name) => T.nodes.find((n) => n.name === name);
  const out = (name, o) => (((T.connections[name] || {}).main || [])[o || 0] || []).map((x) => x.node);
  const into = (name) => Object.entries(T.connections)
    .filter(([, v]) => (v.main || []).some((br) => (br || []).some((x) => x.node === name))).map(([k]) => k);
  const val = (nm, field) => (node(nm).parameters.assignments.assignments.find((a) => a.name === field) || {}).value;
  const y = (nm) => node(nm).position[1];
  const before = (parent, first, second) => out(parent).includes(first) && out(parent).includes(second) && y(first) < y(second);
  // Every node a branch reaches from `from`, itself included.
  const reach = (from, o) => {
    const seen = new Set();
    const todo = o === undefined ? [from] : out(from, o).slice();
    while (todo.length) {
      const nm = todo.pop();
      if (seen.has(nm)) continue;
      seen.add(nm);
      for (const br of ((T.connections[nm] || {}).main || [])) for (const x of br || []) todo.push(x.node);
    }
    return seen;
  };
  const st = T.settings;
  check('T-A3-16 testo: n8n keeps no data of its runs, whatever their end', st.saveDataSuccessExecution === 'none' && st.saveDataErrorExecution === 'none' &&
    st.saveManualExecutions === false && st.saveExecutionProgress === false);
  check('T-A3-16 testo: a run ends within 300 seconds, in order, and its error reaches staging_A_avviso', st.executionTimeout === 300 && st.executionOrder === 'v1' &&
    st.errorWorkflow === load('staging_A_avviso').id && st.timezone === 'Europe/Rome');
  const drives = T.nodes.filter((n) => n.type === 'n8n-nodes-base.googleDrive');
  const deletes = drives.filter((n) => /delete/i.test(n.parameters.operation || ''));
  check('T-A3-16 testo: what is deleted is deleted for ever, and only from temporanei/', deletes.map((n) => n.name).sort().join() === 'Cancella testo,Cancella vecchio' &&
    deletes.every((n) => n.parameters.options.deletePermanently === true) &&
    ['Elenca suoi testi', 'Elenca temporanei'].every((nm) => node(nm).parameters.queryString.includes('folders.temporanei')) &&
    into('Cancella vecchio').join() === 'Da cancellare' && into('Da cancellare').join() === 'Pulizia' && into('Cancella testo').join() === 'Un testo' && into('Un testo').join() === 'Testi da cancellare');
  check('testo: every Drive node carries the credential', drives.length > 0 && drives.every((n) => ((n.credentials || {}).googleDriveOAuth2Api || {}).id === '7nJkjb7aldPHyXv4'));
  check('testo: it calls no model and no other flow, and asks the sources only through source-guard.js', !T.nodes.some((n) => /openAi|langchain|httpRequest|webhook|executeWorkflow|apify/i.test(n.type)) &&
    T.nodes.filter((n) => n.type === 'n8n-nodes-base.code').every((n) => n.parameters.mode === 'runOnceForEachItem' &&
      ['text-run.js', 'recording-text.js', 'session-boundary.js', 'source-guard.js', 'recording-state.js'].some((f) => n.parameters.jsCode === fs.readFileSync(path.join(CODE, f), 'utf8'))));
  // The lease, the hosts and the renewal are the nodes of staging_A_elenco: the same parameters,
  // but the text asks as 'text', which does not wait (WORKSTREAM_A, section 4, «La presa»).
  const shared = ['Presa', 'Prendi?', 'Si prende?', 'Campi presa', 'Scrivi presa', 'Rileggi presa', 'Prepara mia', 'Mia?', 'Presa mia?', 'Rinnova presa', 'Rinnova: prende?', 'Rinnova: si prende?',
    'Rinnova: campi', 'Rinnova: scrivi', 'Rinnova: rileggi', 'Rinnova: prepara mia', 'Rinnova: mia?', 'Rinnova: tenuta?', 'Presa persa', 'Esito host', 'Campi host', 'Riga host', 'Righe host', 'Stato host', 'Prepara may',
    'Si legge?', 'Da controllare?', 'Prepara robots', 'Controlla robots', 'Saltato?', 'Prepara regole', 'Regole', 'Host fatto', 'Lascia presa', 'Prepara lascia', 'Lascia', 'Campi lascia', 'Scrivi lascia'];
  const plain = (n) => JSON.stringify(n.parameters, (k, v) => (k === 'id' && typeof v === 'string' ? undefined : v));
  const other = shared.filter((nm) => !node(nm) || plain(node(nm)) !== plain(E.nodes.find((n) => n.name === nm)));
  check('testo: the lease and the hosts are those of staging_A_elenco', other.length === 0, other.join());
  check('testo: it takes the lease as the text, and without it does nothing', val('Prepara presa', 'who') === 'text' && val('Rinnova: prepara', 'who') === 'text' &&
    out('Si prende?', 1).length === 0 && out('Presa mia?', 1).length === 0 && out('Presa mia?', 0).join() === 'Righe');
  check('testo: the lease is renewed before every request, and a host that stops is written first', before('Prepara testo', 'Rinnova presa', 'Guardia testo') && before('Prepara robots', 'Rinnova presa', 'Controlla robots') &&
    before('Guardia testo', 'Esito host', 'Prepara forma') && before('Regole', 'Esito host', 'Host fatto'));
  check('testo: only the hosts of the platform\'s text are checked', val('Inizio', 'hosts') === '={{ ["ac104mp.streamcloud.it", "streaming.comune.roma.it"] }}');

  // The whole text: only temporanei/, before the boundary; originali/ gets the open sitting alone.
  const uploads = drives.filter((n) => n.parameters.folderId);
  const folder = (nm) => (/folders\.([a-z]+)/.exec(node(nm).parameters.folderId.value) || [])[1];
  check('T-A3-12 testo: the whole text is written in temporanei/ alone, the open sitting in originali/ alone', uploads.map((n) => `${n.name}:${folder(n.name)}`).sort().join() ===
    ['Salva avviso host:letture', 'Salva avviso testi:letture', 'Salva registro:letture', 'Salva seduta:originali', 'Salva temporaneo:temporanei'].join() &&
    val('Testo seduta', 'text') === '={{ $json.sitting }}' && out('Seduta aperta?', 0).join() === 'Testo seduta' && out('Seduta aperta?', 1).join() === 'Esito seduta');
  check('T-A3-15 testo: the register and the alerts come from text-run.js and source-guard.js, not from a text', into('Testo registro').join() === 'Registro corsa' && into('Testo avviso testi').join() === 'Avviso testi?');
  check('testo: the file, then the row; the texts of a recording go before its row says it is done', before('Completo', 'Cambio stato', 'Confine') && into('Prepara completo').join() === 'Salva temporaneo' && before('Testo letto?', 'Campi in corso', 'Testo temporaneo') &&
    before('Esito', 'Elenca suoi testi', 'Cambio stato') && before('Esito', 'Cambio stato', 'Prossima') && into('Scrivi riga').join() === 'Campi riga' && reach("Scheda c'è?", 0).has('Scrivi riga'));
  check('testo: an error is in the row before its record is read, so that a record nobody can read does not hold the queue', before('Cambio stato', 'In errore?', "Scheda c'è?") && out('In errore?', 0).join() === 'Campi errore' && out('In errore?', 1).length === 0 && out('Campi errore').join() === 'Riga in errore');
  const resumption = ['Confine già fatto?', 'Scarica seduta', 'Leggi seduta', 'Prepara ripresa', 'Esito ripresa', 'Esito'];
  check('T-A3-21 testo: an open sitting already in originali/ is read from there, asks nothing and makes no boundary: its texts go, and its row moves', resumption.slice(1).every((nm, i) => out(resumption[i], 0).join() === nm) &&
    node('Scarica seduta').parameters.operation === 'download' && node('Scarica seduta').parameters.fileId.value === '={{ $json.files.sitting }}' && node('Cerca file').parameters.queryString.includes('folders.originali'));
  check('T-A3-21 testo: a file nobody can read reaches text-run.js, which says so, and does not end the run', ['Scarica seduta', 'Leggi seduta'].every((nm) => node(nm) && node(nm).onError === 'continueRegularOutput' && node(nm).alwaysOutputData === true) && node('Scarica seduta').retryOnFail === true);
  check('testo: a text already in temporanei/ is read from there: the source is not asked again', out('Testo già preso?', 0).join() === 'Scarica testo' && out('Testo già preso?', 1).join() === 'Passo' &&
    into('Testo già preso?').sort().join() === ['Con precedente', 'Da sola'].join() && out('Testo ripreso').join() === 'Già completo?' && out('Già completo?', 0).join() === 'Confine' && out('Già completo?', 1).join() === 'Completo' && node('Cerca file').parameters.queryString.includes('folders.temporanei') &&
    node('File trovati').parameters.jsonOutput.includes('json.names.text)'));
  const yes = (nm, a, b) => out(nm, 0).join() === a && out(nm, 1).join() === b;
  check('testo: a source that stops gives the attempt back and ends the run, one already stopped goes on to the next recording, as a failed attempt does', yes('Fonte ferma?', 'Attesa', 'Esito fallito') &&
    before('Attesa', 'Campi attesa', 'Fine corsa?') && yes('Fine corsa?', 'Fine', 'Prossima') && val('Esito fallito', 'to') === 'fallito' && out('Esito fallito').join() === 'Esito');
  check('testo: the attempt is written before any work on the recording, and past the third there is none', out('File trovati').join() === 'Troppi tentativi?' && out('Troppi tentativi?', 0).join() === 'Esito troppi' &&
    out('Troppi tentativi?', 1).join() === ['Campi tentativo', 'Confine già fatto?'].join() && y('Campi tentativo') < y('Confine già fatto?') && out('Esito troppi').join() === 'Esito' && val('Esito troppi', 'to') === 'fallito');
  check('testo: the alert of a recording in error is written before its texts go and its row says so', into('Avviso testi?').join() === 'Esito' && before('Esito', 'Avviso testi?', 'Elenca suoi testi') && reach('Avviso testi?', 0).has('Salva avviso testi'));
  // What chooses what is deleted, asked or resumed, word for word: a change here is a change of rule.
  const said = (nm) => { const q = (node(nm) || { parameters: {} }).parameters; return q.queryString || q.jsonOutput || (q.conditions ? q.conditions.conditions.map((c) => c.leftValue).join(' | ') : null); };
  const words = {
    'Elenca suoi testi': `={{ "'" + $('Inizio').first().json.folders.temporanei + "' in parents and trashed = false and name = '" + $json.names.text + "'" }}`,
    'Elenca temporanei': `={{ "'" + $('Inizio').first().json.folders.temporanei + "' in parents and trashed = false" }}`,
    'Testi da cancellare': "={{ JSON.stringify({ remove: [...new Set($('Elenca suoi testi').all().map(f => f.json.id).concat([$('Esito').first().json.temp_id]).filter(id => !!id))] }) }}",
    'Fonte ferma?': "={{ $json.step === 'stop' || $json.step === 'wait' }}", 'Fine corsa?': "={{ $json.step === 'stop' }}", 'Seduta aperta?': '={{ !!$json.sitting }}', 'Confine già fatto?': '={{ !!$json.files.sitting }}',
    'Testo già preso?': '={{ !!$json.files.text }}', 'Già completo?': "={{ $json.row.stato === 'testo_completo' }}", 'Troppi tentativi?': '={{ $json.over === true }}', 'Testo letto?': "={{ $json.step === 'text' }}",
    'Con precedente': "={{ JSON.stringify(Object.assign({}, $('File trovati').first().json, { start_state: $json.data.confine.stato_finale })) }}",
    'Prepara ripresa': "={{ JSON.stringify(Object.assign({}, $('File trovati').first().json, { stage: 'resume', saved: $json.data || null })) }}",
    'Campi riga': "={{ JSON.stringify($('Cambio stato').first().json.fields) }}", 'Campi tentativo': '={{ JSON.stringify($json.fields) }}', 'Campi in corso': '={{ JSON.stringify($json.fields) }}', 'Campi attesa': '={{ JSON.stringify($json.fields) }}', 'Campi errore': '={{ JSON.stringify($json.fields) }}', 'In errore?': "={{ $json.stato === 'errore' }}",
    Fine: '={{ JSON.stringify({ done: $json.done || [], left: ($json.waiting || []).concat($json.left || []), stopped: $json.stopped || null, robots: $json.robots_log || [] }) }}',
  };
  const changed = Object.keys(words).filter((nm) => said(nm) !== words[nm]);
  check('T-A3-18 testo: what is deleted, asked again or resumed is chosen by these expressions', changed.length === 0, changed.join());
  check('T-A3-18 testo: the cleaning sees every file and every row; the state of a host goes back with its recording', val('Prepara pulizia', 'files') === "={{ $('Elenca temporanei').all().map(i => i.json) }}" &&
    ['Prepara pulizia', 'Prepara coda'].every((nm) => val(nm, 'rows') === "={{ $('Righe').all().map(i => i.json).filter(r => r.ref) }}") && val('Prepara forma', 'host_states') === '={{ Object.assign({}, $json.host_states, { [$json.host]: $json.host_state }) }}');
  check('T-A3-12 testo: a recording ends after its sitting is saved, or when no act opens one', into('Esito seduta').sort().join() === ['Salva seduta', 'Seduta aperta?'].join() && !out('Seduta aperta?', 0).includes('Esito seduta') && out('Testo seduta').join() === 'File seduta' && out('File seduta').join() === 'Salva seduta');
  const folders = (wf) => JSON.parse(/\{\{ (.*) \}\}/.exec(wf.nodes.find((n) => n.name === 'Inizio').parameters.assignments.assignments.find((a) => a.name === 'folders').value)[1]);
  const [mine, theirs] = [folders(T), folders(E)];
  check('testo: four folders, all different; three are those of staging_A_elenco', Object.keys(mine).sort().join() === 'letture,originali,registrazioni,temporanei' && new Set(Object.values(mine)).size === 4 &&
    ['letture', 'originali', 'registrazioni'].every((k) => mine[k] === theirs[k]));
  check('testo: every end leaves the lease and writes the register', ["C'è lavoro?", "C'è una registrazione?"].every((nm) => out(nm, 1).join() === 'Fine') && reach('Fine').has('Scrivi lascia') && reach('Fine').has('Salva registro'));
  const carried = node('Prossima').parameters.includeFields.split(',');
  check('testo: no text goes from a recording to the next', node('Prossima').parameters.include === 'selected' && !carried.some((k) => ['text', 'testo', 'sitting', 'answer', 'row'].includes(k)));
  const rowWrites = { 'Scrivi riga': 'Cambio stato', 'Conta tentativo': 'Scelta', 'Riga in corso': 'Passo', 'Riga attesa': 'Attesa', 'Riga in errore': 'Cambio stato' };
  check('testo: a row is written on its ref alone, with the fields of text-run.js', node('Righe').parameters.returnAll === true && Object.entries(rowWrites).every(([nm, from]) => {
    const q = node(nm).parameters;
    return q.operation === 'update' && q.matchType === 'allConditions' && q.filters.conditions.length === 1 && q.filters.conditions[0].keyName === 'ref' && q.filters.conditions[0].condition === 'eq' &&
      q.filters.conditions[0].keyValue === `={{ $('${from}').first().json.${from === 'Cambio stato' ? '' : 'row.'}ref }}` && into(nm).every((x) => /^Campi /.test(x));
  }));
  check('testo: the export carries no trial: no deadline and no chosen recording', val('Inizio', 'prova_fino') === '' && val('Inizio', 'only') === '={{ [] }}');
  const trig = T.nodes.filter((n) => /Trigger$/.test(n.type));
  check('testo: one schedule, after the list\'s', trig.length === 1 && trig[0].parameters.rule.interval[0].expression === '20 7-21/2 * * *');

  // The nodes of the export in a row, from «Scelta» to the register, with an invented Drive, table and
  // sources. `dies`: the node at which the run ends. The request is the 'answer' step of source-guard.js,
  // which gives its answer without a network; the lease and the row of the host are left out.
  const run = require(path.join(CODE, 'text-run.js'));
  const play = (world, dies) => {
    const ran = { Inizio: [{ workflow: 'staging_A_testo', execution_id: '1', started_at: new Date().toISOString(), folders: { registrazioni: 'R', originali: 'O', letture: 'L', temporanei: 'T' } }], Pulizia: [{ remove: [], others: 0 }] };
    const $ = (nm) => ({ first: () => ({ json: ran[nm][0] }), all: () => ran[nm].map((json) => ({ json })) });
    const say = (v, j) => (/^=\{\{/.test(v) ? new Function('$json', '$', '$binary', `return (${v.slice(3, -2)})`)(j, $, { data: { fileName: j.name } }) : v);
    const kinds = {
      code: (p, j, nm) => {
        const x = JSON.parse(JSON.stringify(j));
        if (nm === 'Guardia testo') { world.asked.push(x.kind); Object.assign(x, { stage: 'answer', url: x.request.url, expects: x.request.expects, answer: world.answers[x.kind] }); }
        return [new Function('$input', '$json', 'require', p.jsCode)({ item: { json: x } }, x, require).json];
      },
      set: (p, j) => {
        if (p.mode === 'raw') return [JSON.parse(say(p.jsonOutput, j))];
        const o = !p.includeOtherFields ? {} : p.include === 'selected' ? Object.fromEntries(p.includeFields.split(',').filter((k) => k in j).map((k) => [k, j[k]])) : Object.assign({}, j);
        for (const a of p.assignments.assignments) o[a.name] = say(a.value, j);
        return [JSON.parse(JSON.stringify(o))];
      },
      if: (p, j) => { const c = p.conditions.conditions[0]; return [j, say(c.leftValue, j) === c.rightValue ? 0 : 1]; },
      dataTable: (p, j) => [Object.assign(world.rows.find((r) => r.ref === say(p.filters.conditions[0].keyValue, j)), j)],
      googleDrive: (p, j) => {
        if (p.resource === 'fileFolder') {
          const q = say(p.queryString, j);
          const found = world.files.filter((f) => q.includes(`'${f.in}' in parents`) && q.includes(`name = '${f.name}'`));
          return found.length ? found.map(({ id, name }) => ({ id, name })) : [{}];
        }
        const f = p.operation && world.files.find((x) => x.id === say(p.fileId.value, j));
        if (p.operation === 'deleteFile') { world.files.splice(world.files.indexOf(f), 1); return [{ success: true }]; }
        if (p.operation === 'download') return [{ text: f.text }];
        const saved = { id: `file-${j.name}`, in: say(p.folderId.value, j), name: j.name, text: j.text };
        world.files.push(saved);
        return [{ id: saved.id, name: saved.name }];
      },
      convertToFile: (p, j) => [{ name: j.name, text: j.text }],
      extractFromFile: (p, j) => [{ data: JSON.parse(j.text) }],
      splitOut: (p, j) => j[p.fieldToSplitOut].map((v) => ({ [p.fieldToSplitOut]: v })),
    };
    const go = (nm, items) => {
      if (nm === 'Rinnova presa' || nm === 'Esito host') return;
      if (nm === dies) throw new Error('the run dies');
      const n = node(nm);
      const kind = n.type.split('.')[1];
      let port = 0;
      try {
        ran[nm] = (n.executeOnce ? items.slice(0, 1) : items).flatMap((j) => { const r = kinds[kind](n.parameters, j, nm); if (kind !== 'if') return r; port = r[1]; return [r[0]]; });
      } catch (e) {
        if (n.onError !== 'continueRegularOutput') throw e;
        ran[nm] = [{ error: e.message }];
      }
      if (ran[nm].length) (nm === 'Fine' ? ['Registro'] : out(nm, port).sort((a, b) => y(a) - y(b))).forEach((x) => go(x, ran[nm]));
    };
    const first = Object.assign({ stage: 'pick', started_at: ran.Inizio[0].started_at, host_states: world.hosts, robots_log: [], hosts_stopped: [], done: [], waiting: [], run: { workflow: 'staging_A_testo', execution_id: '1' } }, run.queue(world.rows, []));
    try { go('Scelta', [JSON.parse(JSON.stringify(first))]); } catch (e) { if (e.message !== 'the run dies') throw e; return null; }
    return JSON.parse(world.files.find((f) => f.in === 'L' && f.name.startsWith('testo_')).text);
  };
  const [JSON_HOST, VTT_HOST] = JSON.parse(/\{\{ (.*) \}\}/.exec(val('Inizio', 'hosts'))[1]);
  const spoken = (at, phrase) => phrase.split(' ').map((Word, i) => ({ Word, StartTime: `00:00:${at + i}`, EndTime: `00:00:${at + i + 1}` }));
  const speech = { statusCode: 200, headers: { 'content-type': 'application/json' }, body: { Alternatives: [{ Words: [...spoken(10, 'Dichiaro aperta la seduta.'), ...spoken(20, 'parole MARCA')] }] } };
  const down = { statusCode: 503, headers: {}, body: '' };
  const host = (errori_di_fila) => ({ fermo: '', fermo_fino: '', errori_di_fila, robots_giorno: require(path.join(CODE, 'source-guard.js')).romeDay(new Date().toISOString()), motivo: '' });
  const world = (more) => Object.assign({ files: [], asked: [], answers: { speech, vtt: down }, hosts: { [JSON_HOST]: host(0), [VTT_HOST]: host(0) },
    rows: [1, 2].map((n) => ({ ref: `romatv:00000000-0000-4000-8000-00000000000${n}`, tipo: 'registrazione', stato: 'nuova', trascrizione_piattaforma: true, tentativi: 0, parlato_url: `https://${JSON_HOST}/${n}.json`,
      vtt_url: `https://${VTT_HOST}/${n}.vtt`, ora_riferimento_utc: `2026-11-1${n}T09:00:00Z`, durata_secondi: 60, organo: 'Consiglio inventato', municipality_code: 'V', parte_precedente: '', motivo: '', transcript_source: '' })) }, more || {});
  const one = (more) => { const w = world(more); w.rows.length = 1; return w; };
  const row = (w) => { const r = Object.assign({}, w.rows[0]); delete r.aggiornata_utc; return JSON.stringify(r); };
  const whole = one();
  const log = play(whole);
  const heard = JSON.stringify([{ ref: whole.rows[0].ref, minuto: '01:00', motivo: 'la registrazione finisce a seduta aperta' }]);
  const resumed = ['Esito seduta', 'Elenca suoi testi'].map((nm) => {
    const w = one();
    const dead = play(w, nm);
    const left = w.files.map((f) => f.in).join();
    w.asked = [];
    return { w, log: play(w), ok: dead === null && left === 'T,O' };
  });
  check('T-A3-21 testo: a run that dies between the file of originali/ and the row: the next writes the same row and the same minutes to listen to, asks nothing and leaves no text', whole.rows[0].motivo === 'da ascoltare: 01:00' &&
    JSON.stringify(log.da_ascoltare) === heard && resumed.every((x) => x.ok && row(x.w) === row(whole) && JSON.stringify(x.log.da_ascoltare) === heard && x.w.asked.length === 0 && x.w.files.map((f) => f.in).join() === 'O,L'),
    JSON.stringify(resumed.map((x) => [x.w.rows[0], x.log.da_ascoltare])));
  check('T-A3-15 testo: no word of the sitting is in the row or in the register of a resumption', resumed.every((x) => /MARCA/.test(x.w.files[0].text) && !/MARCA/.test(JSON.stringify([x.w.rows, x.log]))));
  const broken = one();
  play(broken, 'Esito seduta');
  const sitting = broken.files.find((f) => f.in === 'O');
  sitting.text = 'MARCA {';
  const third = [1, 2, 3].map(() => {
    broken.files = broken.files.filter((f) => f.in !== 'L');
    return [play(broken).recordings.length, broken.rows[0].stato, broken.rows[0].tentativi, broken.files.filter((f) => /^AVVISO_A_/.test(f.name)).length];
  });
  check('T-A3-21 testo: a sitting that does not read stays in originali/, its attempts fail and say why, and after the third it is an error with its alert', JSON.stringify(third) === JSON.stringify([[1, 'testo_completo', 1, 0], [1, 'testo_completo', 2, 0], [1, 'errore', 3, 1]]) &&
    broken.files.includes(sitting) && broken.rows[0].motivo.includes('non si legge: seduta__') && !/MARCA/.test(JSON.stringify(broken.rows)), JSON.stringify([third, broken.rows[0].motivo]));

  // Five server errors in a row stop a host (source-guard.js): the last ends the run, as a block does.
  const stops = (answers, errors) => {
    const w = world({ answers, hosts: { [JSON_HOST]: host(errors[0]), [VTT_HOST]: host(errors[1]) } });
    const l = play(w);
    return JSON.stringify([w.asked, w.rows.map((r) => [r.stato, r.tentativi]), l.left.length, l.recordings.length, !!l.stopped, w.rows.map((r) => r.motivo).filter(Boolean)]);
  };
  const none = [['nuova', 0], ['nuova', 0]];
  const got = [stops({ speech: down, vtt: speech }, [4, 0]), stops({ speech: { statusCode: 404, headers: {}, body: '' }, vtt: down }, [0, 4]), stops({ speech: down, vtt: down }, [0, 0])];
  check('T-A2-07 testo: the server error that stops a host ends the run, asks no other source and takes no attempt; one that does not goes on', got[0] === JSON.stringify([['speech'], none, 2, 0, true, []]) &&
    got[1] === JSON.stringify([['speech', 'vtt'], none, 2, 0, true, [run.VTT_ALONE]]) && JSON.parse(got[2])[0].join() === 'speech,vtt,speech,vtt' && JSON.parse(got[2])[3] === 2, got.join('\n       '));
}

// T-A4-09: staging_A_lettura, the candidate facts (WORKSTREAM_A, section 5, «La lettura, primo
// passo»). What is asked and what is kept is in sitting-facts.js and its test; here, the wiring.
{
  const L = load('staging_A_lettura');
  const node = (name) => L.nodes.find((n) => n.name === name);
  const out = (name, o) => (((L.connections[name] || {}).main || [])[o || 0] || []).map((x) => x.node);
  const val = (nm, field) => (node(nm).parameters.assignments.assignments.find((a) => a.name === field) || {}).value;
  const st = L.settings;
  check('T-A4-09 lettura: the export is off, and n8n keeps no data of its runs, and its error reaches staging_A_avviso', L.active === false && st.saveDataSuccessExecution === 'none' && st.saveDataErrorExecution === 'none' &&
    st.saveManualExecutions === false && st.saveExecutionProgress === false && st.executionTimeout === 300 && st.errorWorkflow === load('staging_A_avviso').id);
  const y = (nm) => node(nm).position[1];
  const into = (name) => Object.entries(L.connections).filter(([, v]) => (v.main || []).some((br) => (br || []).some((x) => x.node === name))).map(([k]) => k);
  // an expression of the export, run on invented data: `data` gives what $('node') has
  const run = (v, json, data) => new Function('$', '$json', `return (${String(v).replace(/^=\{\{/, '').replace(/\}\}$/, '')});`)((nm) => ({ isExecuted: nm in data, first: () => ({ json: data[nm] }), item: { json: data[nm] }, all: () => data[nm].map((x) => ({ json: x })) }), json);
  const cond = (nm, json, data) => !!run(node(nm).parameters.conditions.conditions[0].leftValue, json, data);
  const raw = (nm, json, data) => JSON.parse(run(node(nm).parameters.jsonOutput, json, data));
  const codes = L.nodes.filter((n) => n.type === 'n8n-nodes-base.code');
  check('T-A4-09 lettura: its five Code nodes are sitting-facts.js', codes.length === 5 && codes.every((n) => n.parameters.mode === 'runOnceForEachItem' && n.parameters.jsCode === fs.readFileSync(path.join(CODE, 'sitting-facts.js'), 'utf8')));
  const http = L.nodes.filter((n) => n.type === 'n8n-nodes-base.httpRequest');
  check('T-A4-09 lettura: it asks OpenAI alone, twice and once more to write again, never again on its own; the calls fit in a run', http.map((n) => n.name).sort().join() === 'Prima AI: legge,Prima AI: riscrive,Seconda AI: rilegge' &&
    http.reduce((s, n) => s + n.parameters.options.timeout, 0) <= 250000 &&
    http.every((n) => n.parameters.url === 'https://api.openai.com/v1/chat/completions' && !n.retryOnFail && n.onError === 'continueRegularOutput' && run(n.parameters.jsonBody, n.name === 'Prima AI: riscrive' ? { rewrite: { a: 1 }, body: { b: 1 } } : { body: { a: 1 }, rewrite: { b: 1 } }) === '{"a":1}'));
  const drives = L.nodes.filter((n) => n.type === 'n8n-nodes-base.googleDrive');
  check('T-A4-09 lettura: it reads originali/ and letture/, never temporanei/, writes letture/ and costi/, and deletes and changes nothing', !/temporanei/.test(JSON.stringify(L.nodes.filter((n) => n.type !== 'n8n-nodes-base.code'))) &&
    drives.map((n) => `${n.name}:${n.parameters.operation || n.parameters.searchMethod || 'upload'}`).sort().join() === 'Cerca file:query,Salva file giudizi:upload,Salva file lettura:upload,Salva file tentativo:upload,Scarica lettura:download,Scarica seduta:download');
  const only = (o, until) => cond('Sedute da leggere?', { only: o, prova_fino: until });
  check('T-A4-09 lettura: nothing asked for, or a trial whose time is over: it stops at once', [only([], ''), only(['r'], '2026-01-01T00:00:00Z'), only(['r'], ''), only(['r'], '2999-01-01T00:00:00Z')].join() === 'false,false,true,true' &&
    out('Sedute da leggere?', 1).length === 0 && !cond("C'è una seduta?", { next: null }) && cond("C'è una seduta?", { next: {} }));
  const pick = raw('Prepara scelta', {}, { Inizio: { only: ['r'] }, 'Cerca file': [{ id: '1', name: 'a', x: 1, createdTime: 'c', modifiedTime: 'm' }, { id: '2', name: 'b' }] });
  check('T-A4-09 lettura: sitting-facts.js chooses among all the files of the two folders', JSON.stringify(pick) === JSON.stringify({ stage: 'pick', only: ['r'], files: [{ id: '1', name: 'a', created: 'c', modified: 'm' }, { id: '2', name: 'b' }] }) && ['id', 'name', 'createdTime', 'modifiedTime'].every((x) => node('Cerca file').parameters.options.fields.includes(x)) && node('Prepara scelta').executeOnce === true &&
    node('Cerca file').parameters.returnAll === true && ["originali + \"' in parents and name contains 'seduta__'", "letture + \"' in parents and (name contains 'fatti__' or name contains 'lettura_')"].every((x) => node('Cerca file').parameters.queryString.includes(x)));
  check('T-A4-09 lettura: the attempt is saved before the sitting is opened, so that no failure stops the sittings behind it and no run is paid for without end; with none left the run ends in error', out("C'è una seduta?", 0).join() === 'Un file tentativo' && into('Scarica seduta').join() === 'Salva file tentativo' && out("C'è una seduta?", 1).join() === 'Errore?' &&
    run(node('Scarica seduta').parameters.fileId.value, {}, { Scelta: { next: { sitting_id: 's1' } } }) === 's1');
  // the words of an error go in an alert: those on a broken file are ours, whatever n8n says of it
  check('T-A4-09 lettura: a file that cannot be read is told by sitting-facts.js, never by n8n', ['Leggi seduta', 'Leggi lettura'].every((x) => node(x).onError === 'continueRegularOutput') && L.nodes.filter((n) => n.type === 'n8n-nodes-base.extractFromFile').length === 2 &&
    JSON.stringify(raw('Prepara lettura', { error: 'MARCA' }, { 'Leggi seduta': { error: 'MARCA' }, Scelta: { next: { ref: 'r', reading_id: 'f1', attempt: 1 } } })) === '{"stage":"read","ref":"r","attempt":1}');
  const start = (id) => raw('Prepara lettura', { data: 'KEPT' }, { 'Leggi seduta': { data: 'SITTING' }, Scelta: { next: { ref: 'r', reading_id: id, attempt: 2 } } });
  check('T-A4-09 lettura: a first reading that is there is taken from its file, not asked again', JSON.stringify([start('f1'), start(null)]) === JSON.stringify(['KEPT', null].map((kept) => ({ stage: 'read', ref: 'r', sitting: 'SITTING', attempt: 2, kept }))) &&
    cond('Lettura già fatta?', {}, { Scelta: { next: { reading_id: 'f1' } } }) && !cond('Lettura già fatta?', {}, { Scelta: { next: { reading_id: null } } }) && out('Lettura già fatta?', 0).join() === 'Scarica lettura' && out('Lettura già fatta?', 1).join() === 'Prepara lettura' &&
    cond('Da leggere?', { ask: 'lettura' }) && !cond('Da leggere?', { ask: 'verifica' }) && out('Da leggere?', 0).join() === 'Prima AI: legge' && out('Da leggere?', 1).join() === 'Seconda AI: rilegge');
  const facts = raw('Prepara fatti', { answer: 1 }, { Domanda: { a: 1, stage: 'read' } });
  const judged = (ask, more) => raw('Prepara giudizi', { v: 1 }, Object.assign({ Domanda: { ask, from: 'Domanda' }, Fatti: { from: 'Fatti' } }, more));
  check('T-A4-09 lettura: the answer of a model goes to sitting-facts.js whole, with what came before it', JSON.stringify(facts) === JSON.stringify({ a: 1, stage: 'facts', answer: { answer: 1 } }) &&
    [judged('lettura'), judged('verifica')].every((x, i) => x.from === ['Fatti', 'Domanda'][i] && x.stage === 'verdict' && x.answer.v === 1) && val('Senza giudizi', 'stage') === 'verdict' && node('Senza giudizi').parameters.includeOtherFields === true);
  check('T-A4-09 lettura: the first costs are saved before the second model is asked, and it is asked only when there is something to check', out('Fatti').join() === 'Un file lettura,Da riscrivere?' && y('Un file lettura') < y('Da controllare?') &&
    cond('Da controllare?', { body: {} }) && !cond('Da controllare?', { body: null }) && out('Da controllare?', 0).join() === 'Seconda AI: rilegge' && out('Da controllare?', 1).join() === 'Senza giudizi' && into('Giudizi').sort().join() === 'Prepara giudizi,Senza giudizi');
  check('T-A4-15 lettura: the second writing is asked after the first costs are saved, its own are saved before the check, and the check reads what came out of it', y('Un file lettura') < y('Da riscrivere?') && cond('Da riscrivere?', { rewrite: {} }) && !cond('Da riscrivere?', { rewrite: null, body: {} }) &&
    out('Da riscrivere?', 0).join() === 'Prima AI: riscrive' && out('Da riscrivere?', 1).join() === 'Da controllare?' && out('Prima AI: riscrive').join() === 'Prepara riscritti' && out('Prepara riscritti').join() === 'Riscritti' && out('Riscritti').join() === 'Un file lettura,Da controllare?' &&
    JSON.stringify(raw('Prepara riscritti', { answer: 1 }, { Fatti: { a: 1, stage: 'facts' } })) === JSON.stringify({ a: 1, stage: 'rewritten', answer: { answer: 1 } }) && judged('lettura', { Riscritti: { from: 'Riscritti' } }).from === 'Riscritti');
  check('T-A4-09 lettura: a failure ends the run in error, so that the alert goes, after its files are saved', out('Giudizi').join() === 'Un file giudizi,Errore?' && y('Un file giudizi') < y('Errore?') && cond('Errore?', { error: 'x' }) && !cond('Errore?', { error: null }) &&
    out('Errore?', 0).join() === 'Ferma con errore' && out('Errore?', 1).length === 0 && node('Ferma con errore').type === 'n8n-nodes-base.stopAndError' && node('Ferma con errore').parameters.errorMessage === '={{ $json.error }}');
  check('T-A4-09 lettura: every file goes in its own folder', ['tentativo', 'lettura', 'giudizi'].every((w) => out(`Un file ${w}`).join() === `Testo file ${w}` && out(`Testo file ${w}`).join() === `File ${w}` && out(`File ${w}`).join() === `Salva file ${w}` &&
    ['name:n', 'folder:FC', 'text:{\n "a": 1\n}\n'].every((x) => { const [k, v] = [x.slice(0, x.indexOf(':')), x.slice(x.indexOf(':') + 1)]; return run(val(`Testo file ${w}`, k), { files: { name: 'n', folder: 'costi', body: { a: 1 } } }, { Inizio: { folders: { costi: 'FC', letture: 'FL' } } }) === v; }) &&
    run(node(`Salva file ${w}`).parameters.folderId.value, {}, { [`Testo file ${w}`]: { folder: 'FC' } }) === 'FC'));
  check('T-A4-09 lettura: it moves no row, and the export has no trial in it', !L.nodes.some((n) => n.type === 'n8n-nodes-base.dataTable') && val('Inizio', 'only') === '={{ [] }}' && val('Inizio', 'prova_fino') === '');
}

// T-A4-18: the whole export of staging_A_lettura, run node by node on a Drive in memory (its own
// expressions, conditions, links and Code nodes), with the answers of the service given one by one.
// No call leaves; the sittings and the answers are invented (DEC-109).
{
  const L = load('staging_A_lettura');
  const LINE = 'La fontana di largo Inventato torna in funzione da lunedì prossimo dopo i lavori';
  const text = `[01:00] MARCA ${LINE}\n[02:15] approvato\n`;
  const rules = /BOUNDARY_RULES = '([^']+)'/.exec(fs.readFileSync(path.join(CODE, 'sitting-facts.js'), 'utf8'))[1];
  const [A, B] = ['romatv:00000000-0000-4000-8000-000000000001', 'romatv:00000000-0000-4000-8000-000000000002'];
  const key = (ref) => ref.replace(':', '__');
  const F = new Function(`return (${String(L.nodes.find((n) => n.name === 'Inizio').parameters.assignments.assignments.find((a) => a.name === 'folders').value).replace(/^=\{\{|\}\}$/g, '')})`)();
  let clock = Date.parse('2026-12-01T00:00:00Z');
  const drive = (copies = 1) => {
    const files = [];
    const put = (folder, name, body) => { clock += 1000; const at = new Date(clock).toISOString(); files.push({ id: `f${files.length}`, folder, name, text: body, createdTime: at, modifiedTime: at }); };
    for (const ref of [A, B]) put(F.originali, `seduta__${key(ref)}.json`, JSON.stringify({ recording_ref: ref, organo: 'Consiglio inventato', municipality_code: 'V', regole_confine: rules, confine: { aperta: [], da_ascoltare: [], atti: [] }, testo: text }));
    return { files, put, copies };
  };
  /** One run. `answers` are the responses of the service in order; 'dies' kills the run while it waits. */
  const play = (D, id, only, answers) => {
    const [data, calls, before] = [{}, [], D.files.length];
    const evaluate = (v, item, i) => (/^=\{\{/.test(v) ? new Function('$', '$json', '$binary', `return (${v.replace(/^=\{\{/, '').replace(/\}\}$/, '')});`)((nm) => ({ isExecuted: nm in data, first: () => data[nm][0], item: (data[nm] || [])[i], all: () => data[nm] }), item.json, item.binary) : v);
    const http = (n, item, i) => {
      calls.push([n.name, JSON.parse(evaluate(n.parameters.jsonBody, item, i))]);
      const r = answers.shift();
      if (r === 'dies') throw new Error('dies');
      const o = ((n.parameters.options.response || {}).response) || {};
      if (r.statusCode >= 400 && !o.neverError) return { error: { message: `${r.statusCode} - ${JSON.stringify(JSON.stringify(r.body))}`, status: r.statusCode, code: 'ERR_BAD_REQUEST' } };
      return o.fullResponse ? JSON.parse(JSON.stringify(r)) : r.body;
    };
    const kinds = {
      set: (n, item, i) => (n.parameters.mode === 'raw' ? JSON.parse(evaluate(n.parameters.jsonOutput, item, i)) : Object.assign({}, n.parameters.includeOtherFields ? item.json : {}, Object.fromEntries(n.parameters.assignments.assignments.map((a) => [a.name, n.name === 'Inizio' && a.name === 'only' ? only : evaluate(a.value, item, i)])))),
      code: (n, item) => { const $input = { item: { json: JSON.parse(JSON.stringify(item.json)) } }; return new Function('$input', '$json', '$execution', 'require', n.parameters.jsCode)($input, $input.item.json, { id }, require).json; },
      httpRequest: http,
      stopAndError: (n, item, i) => { throw new Error(evaluate(n.parameters.errorMessage, item, i)); },
      extractFromFile: (n, item) => ({ data: JSON.parse(item.binary.data.text) }),
    };
    const many = {
      splitOut: (n, items) => items.flatMap((x) => x.json[n.parameters.fieldToSplitOut].map((json) => ({ json }))),
      convertToFile: (n, items) => items.map((x, i) => ({ json: {}, binary: { data: { fileName: evaluate(n.parameters.options.fileName, x, i), text: x.json[n.parameters.sourceProperty] } } })),
      googleDrive: (n, items) => {
        const p = n.parameters;
        if (p.operation === 'download') return items.map((x, i) => ({ json: {}, binary: { data: { text: D.files.find((f) => f.id === evaluate(p.fileId.value, x, i)).text } } }));
        // Drive's «name contains» is on the start of the name
        if (p.queryString) { const asked = [...evaluate(p.queryString, items[0], 0).matchAll(/'([^']+)' in parents and \(?((?:name contains '[^']+'(?: or )?)+)/g)].map((q) => [q[1], [...q[2].matchAll(/contains '([^']+)'/g)].map((x) => x[1])]); return D.files.filter((f) => asked.some(([folder, starts]) => f.folder === folder && starts.some((s) => f.name.startsWith(s)))).map((json) => ({ json })); }
        // a save that is tried again: Drive did it each time
        for (let c = 0; c < D.copies; c += 1) items.forEach((x, i) => D.put(evaluate(p.folderId.value, x, i), evaluate(p.name, x, i), x.binary.data.text));
        return items.map(() => ({ json: {} }));
      },
    };
    const go = (name, items) => {
      const n = L.nodes.find((x) => x.name === name);
      const kind = n.type.split('.').pop();
      const input = n.executeOnce ? items.slice(0, 1) : items;
      let outs;
      if (kind === 'if') { const yes = input.map((x, i) => !!evaluate(n.parameters.conditions.conditions[0].leftValue, x, i)); outs = [true, false].map((v) => input.filter((x, i) => yes[i] === v)); data[name] = input; } else {
        const made = kind === 'scheduleTrigger' ? [{ json: {} }] : many[kind] ? many[kind](n, input) : input.map((x, i) => ({ json: kinds[kind](n, x, i) }));
        outs = [made.length || !n.alwaysOutputData ? made : [{ json: {} }]];
        data[name] = outs[0];
      }
      // executionOrder v1: a branch to its end, the highest first
      ((L.connections[name] || {}).main || []).forEach((to, o) => { if ((outs[o] || []).length) for (const t of to.slice().sort((a, b) => L.nodes.find((x) => x.name === a.node).position[1] - L.nodes.find((x) => x.name === b.node).position[1])) go(t.node, outs[o]); });
    };
    let error = null;
    try { go('Ogni 2 ore', []); } catch (e) { error = e.message; }
    const written = D.files.slice(before);
    const names = written.map((f) => f.name.replace(key(A), 'A').replace(key(B), 'B').replace(/\d{8}T\d{6}Z/, 'ORA').replace(/\.json$/, ''));
    return { error, asked: calls.map(([nm]) => nm), names, costs: names.filter((x) => x.startsWith('costo_')).length, files: names.filter((x) => !x.startsWith('costo_')), written, body: (start) => JSON.parse((written.find((f) => f.name.startsWith(start)) || { text: '{}' }).text) };
  };
  const good = (value) => ({ statusCode: 200, headers: {}, body: { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(value) } }], usage: { prompt_tokens: 1000, completion_tokens: 200 } } });
  const refused = (type, code) => () => ({ statusCode: 429, headers: { 'x-request-id': 'SEGNO' }, body: { error: { message: `SEGNO ${LINE}`, type, param: null, code } } });
  const [credit, limit] = [refused('insufficient_quota', 'credit_balance_exhausted'), refused('tokens', 'rate_limit_exceeded')];
  const fact = (sintesi) => ({ titolo: 'Riapre la fontana del quartiere', sintesi, luoghi: [], evidenza: ['01:00'], principale: '01:00', tipo: 'altro', qualita: 'media', nota: '' });
  const OURS = 'Secondo l’assessore l’acqua tornerà la settimana seguente.';
  const read = (...more) => good({ fatti: [fact(OURS)].concat(more.map(fact)), atti_esclusi: [] });
  const same = { seduta: 'non si dice', frase: 'non si dice' };
  const checked = (...n) => good({ giudizi: n.map((x) => ({ n: x, fase: same, tempo: same, esito: 'confermato', motivi: [], minuto_giusto: '', altri_minuti: [], spiegazione: '' })), atti_mancanti: [] });
  const [READ, AGAIN, CHECK] = ['Prima AI: legge', 'Prima AI: riscrive', 'Seconda AI: rilegge'];
  const eq = (name, got, wanted) => check(`T-A4-18 lettura: ${name}`, JSON.stringify(got) === JSON.stringify(wanted), JSON.stringify(got));
  const runs = (D, from, n, only, answer) => Array.from({ length: n }, (_, i) => play(D, from + i, only, [answer()]));
  const NOTICE = 'AVVISO_A_ORA_credito_openai';
  const clean = (rs) => !/SEGNO|MARCA|fontana di largo/.test(JSON.stringify(rs.map((r) => [r.error, r.written.map((f) => f.text)])));

  { const D = drive(); const r = play(D, 1, [A], [read(), checked(1)]);
    eq('a run that goes well', [r.error, r.asked, r.costs, r.files], [null, [READ, CHECK], 4, ['lettura_tentativo__A_1', 'lettura__A_1', 'fatti__A']]); }
  { const D = drive(); const r = runs(D, 1, 4, [A], () => credit()); const last = play(D, 5, [A], [read(), checked(1)]); const note = r[0].body('AVVISO_A_');
    eq('no credit for the reader: the run ends well after that call, four times, and the sitting is read when there is some', [r.map((x) => [x.error, x.asked, x.costs]), last.error, last.files], [Array(4).fill([null, [READ], 0]), null, ['lettura_tentativo__A_5', 'lettura__A_5', 'fatti__A']]);
    eq('it leaves the attempt given back and a notice that says what to do', [r[0].files, last.body('lettura_tentativo__').tentativo, /ricarica il credito/.test(note.che_cosa_fare)], [['lettura_tentativo__A_1', 'lettura_attesa__A_1', NOTICE], 1, true]);
    eq('the error has the names of the service, never its message or the sitting', [r[0].body('lettura_attesa__').errore, note.errore, clean(r)], [...Array(2).fill('lettura: nessuna risposta: HTTP 429 insufficient_quota credit_balance_exhausted'), true]); }
  { const D = drive(); const r = runs(D, 1, 4, [A], () => limit());
    eq('a limit of frequency is no attempt either; it is told as an error, without the notice on the credit', [r.map((x) => [x.error, x.asked.length]), r[3].files, clean(r)], [Array(4).fill([`lettura: nessuna risposta: HTTP 429 tokens rate_limit_exceeded (questo tentativo non conta, ${A})`, 1]), ['lettura_tentativo__A_4', 'lettura_attesa__A_4'], true]); }
  { const D = drive(); const r = runs(D, 1, 3, [A], () => 'dies'); const last = play(D, 4, [A], []);
    eq('a run that dies during the call counts: after three nothing is asked', [r.map((x) => x.files), last.asked, last.error], [[1, 2, 3].map((n) => [`lettura_tentativo__A_${n}`]), [], `tentativi finiti, le sedute aspettano una persona: ${A}`]); }
  { const D = drive(5); const r = ['dies', credit(), 'dies'].map((x, i) => play(D, i + 1, [A], [x])); const last = play(D, 4, [A], [read(LINE), good({ fatti: [Object.assign({ n: 1 }, fact(OURS))] }), limit()]); const end = play(D, 5, [A], [checked(1, 2)]);
    eq('every file five times in Drive: each run is one attempt or none, and the last reading of a run is checked', [r.map((x) => x.asked.length), [r[2], last, end].map((x) => x.body('lettura_tentativo__').tentativo), end.asked, end.error, end.body('fatti__').fatti.length, play(D, 6, [A], []).asked], [[1, 1, 1], [2, 3, 3], [CHECK], null, 2, []]); }
  for (const [what, no, error] of [['no credit', credit, null], ['a limit', limit, `verifica: nessuna risposta: HTTP 429 tokens rate_limit_exceeded (questo tentativo non conta, ${A})`]]) {
    const D = drive(); const first = play(D, 1, [A], [read(), no()]); const r = runs(D, 2, 3, [A], () => no()); const last = play(D, 5, [A], [checked(1)]);
    eq(`${what} for the check: the reading is kept and paid once, and only the check is asked again`, [first.asked, first.costs, [first, ...r].map((x) => x.error), r.map((x) => [x.asked, x.costs]), last.asked, last.costs, last.files, clean(r)], [[READ, CHECK], 2, Array(4).fill(error), Array(3).fill([[CHECK], 0]), [CHECK], 2, ['lettura_tentativo__A_5', 'fatti__A'], true]);
  }
  { const D = drive(); const r = runs(D, 1, 3, [A, B], () => credit());
    eq('one sitting a run, and the one that waits does not stop the next', [r.map((x) => x.asked.length), r.map((x) => x.files[0])], [[1, 1, 1], ['lettura_tentativo__A_1', 'lettura_tentativo__B_2', 'lettura_tentativo__A_3']]); }
  { const D = drive(); const r = play(D, 1, [A], [read(LINE), credit()]); const last = play(D, 2, [A], [checked(1)]);
    eq('no credit for the second writing: the check is not asked; then only the check, and the file says that it failed', [r.asked, r.error, r.files, last.asked, last.body('lettura_tentativo__').tentativo, last.body('fatti__').riscrittura], [[READ, AGAIN], null, ['lettura_tentativo__A_1', 'lettura__A_1', 'lettura__A_1', 'lettura_attesa__A_1', NOTICE], [CHECK], 1, { chiesti: 1, tenuti: 0, errore: 'nessuna risposta: HTTP 429 insufficient_quota credit_balance_exhausted' }]); }
  { const D = drive(); const copies = () => good({ fatti: [fact(LINE)], atti_esclusi: [] }); const r = play(D, 1, [A], [copies(), credit()]); const last = play(D, 2, [A], [copies(), good({ fatti: [Object.assign({ n: 0 }, fact(OURS))] }), checked(1)]);
    eq('the same when every fact copied: there is nothing to check, so the reading is asked again', [r.asked, r.error, r.files, last.asked, last.error], [[READ, AGAIN], null, ['lettura_tentativo__A_1', 'lettura_attesa__A_1', NOTICE], [READ, AGAIN, CHECK], null]); }
}

// The canonical write of channel C (code-nodes/canonical-write.js; workflows/README.md, «The
// canonical write»): the write and the update are one flow under two webhooks, a call reserves
// before any canonical write, and every call that reserved writes its outcome and answers with it.
{
  const CW = load('staging_C_write_canonical');
  const CU = load('staging_C_update_canonical');
  const strip = (wf) => wf.nodes.map((n) => {
    const c = JSON.parse(JSON.stringify(n));
    delete c.id; delete c.position; delete c.webhookId;
    if (c.type === 'n8n-nodes-base.webhook') { delete c.parameters.path; delete c.parameters.options; }
    return c;
  });
  check('C canonical: the write and the update have the same nodes and connections',
    JSON.stringify(strip(CW)) === JSON.stringify(strip(CU)) && JSON.stringify(CW.connections) === JSON.stringify(CU.connections));
  const cw = fs.readFileSync(path.join(CODE, 'canonical-write.js'), 'utf8');
  const node = (name) => CW.nodes.find((n) => n.name === name) || { parameters: {} };
  const out = (name, o) => (((CW.connections[name] || {}).main || [])[o || 0] || []).map((x) => `${x.node}#${x.index}`).join();
  const stageOf = (name) => ((node(name).parameters.assignments || {}).assignments || []).find((a) => a.name === 'stage');
  const STAGES = { Richiesta: ['Prepara richiesta', 'request'], Turno: ['Prepara turno', 'turn'], Piano: ['Prepara piano', 'plan'], Esito: ['Prepara esito', 'outcome'] };
  check('C canonical: the four steps run canonical-write.js, each on the one item of its stage',
    Object.entries(STAGES).every(([code, [prep, stage]]) => node(code).parameters.jsCode === cw && node(code).parameters.mode === 'runOnceForAllItems' &&
      out(prep) === `${code}#0` && (stageOf(prep) || {}).value === stage) &&
    ['Prepara fermo', 'Prepara guasto prima', 'Prepara guasto dopo'].every((n) => (stageOf(n) || {}).value === 'outcome' && out(n) === 'Esito#0'));
  check('C canonical: the reservation is written, and read again after a pause, before the turn',
    out('Richiesta') === 'Testo prenotazione#0' && out('Testo prenotazione') === 'File prenotazione#0' && out('File prenotazione') === 'Salva prenotazione#0' &&
    out('Salva prenotazione') === 'Attesa conferma#0' && Number(node('Attesa conferma').parameters.amount) >= 5 &&
    out('Attesa conferma') === 'Prima della lettura#0' && out('Prima della lettura') === 'Prenotazioni#0' && out('Prenotazioni') === 'Elenco prenotazioni#0' && out('Elenco prenotazioni') === 'Prepara turno#0' &&
    out('Prepara turno') === 'Turno#0' && out('Turno') === 'Tocca a noi?#0');
  const scritture = node('Salva prenotazione').parameters.folderId.value;
  check('C canonical: reservations and outcomes share their folder, and the reading again covers it with the times of writing',
    node('Salva esito').parameters.folderId.value === scritture && scritture !== node('Carica').parameters.folderId.value &&
    node('Prenotazioni').parameters.queryString.startsWith(`='${scritture}' in parents and trashed = false and `) &&
    /\$\('Richiesta'\)\.first\(\)\.json\.reservations_query/.test(node('Prenotazioni').parameters.queryString) &&
    ['id', 'name', 'createdTime'].every((f) => node('Prenotazioni').parameters.options.fields.includes(f)));
  check('C canonical: the turn is the reservation the call wrote', ((node('Prepara turno').parameters.assignments.assignments.find((a) => a.name === 'reservation_id') || {}).value) === "={{ $('Salva prenotazione').first().json.id }}");
  // A create sent twice is two files on Drive: the reservation and the canonical upload are never retried.
  check('C canonical: nothing that creates a reservation or a canonical file is retried', !node('Salva prenotazione').retryOnFail && !node('Carica').retryOnFail);
  check('C canonical: the readings and the outcome are retried 5 times 5 seconds apart, the interval of D',
    ['Prenotazioni', 'Elenco C Eventi', 'Salva esito'].every((n) => node(n).retryOnFail === true && node(n).maxTries >= 5 && node(n).waitBetweenTries >= 5000));
  check('C canonical: the listing of C Eventi has the times of writing and the MD5 of each file',
    ['id', 'name', 'createdTime', 'md5Checksum'].every((f) => node('Elenco C Eventi').parameters.options.fields.includes(f)) &&
    node('Elenco C Eventi').parameters.folderId === undefined && node('Elenco C Eventi').parameters.queryString === `'${node('Carica').parameters.folderId.value}' in parents and trashed = false`);
  // The plan refuses a listing without scritture/ (canonical-write.js), so an empty item never plans a creation.
  check('C canonical: the folders of C Eventi come with its listing', node('Elenco C Eventi').parameters.options.fields.includes('mimeType'));
  // n8n leaves out a setting at its default: from version 1.1 of the Wait node the unit is seconds.
  check('C canonical: the pause after the reservation is in seconds',
    node('Attesa conferma').typeVersion === 1.1 && [undefined, 'seconds'].includes(node('Attesa conferma').parameters.unit) && node('Attesa conferma').parameters.resume === undefined);
  // Reachability: with the turn's "go on" branch cut, no canonical write is reachable.
  const reach = (from, cut) => {
    const seen = new Set([from]);
    const todo = [from];
    while (todo.length) {
      const n = todo.pop();
      ((CW.connections[n] || {}).main || []).forEach((br, o) => (br || []).forEach((t) => {
        if (cut && n === cut[0] && o === cut[1]) return;
        if (!seen.has(t.node)) { seen.add(t.node); todo.push(t.node); }
      }));
    }
    return seen;
  };
  const cut = reach('Webhook', ['Tocca a noi?', 0]);
  check('C canonical: no canonical write without the turn', !cut.has('Carica') && !cut.has('Aggiorna') && !cut.has('Elenco C Eventi'));
  check('C canonical: a call that stops still writes its outcome and answers', out('Tocca a noi?', 1) === 'Prepara fermo#0' && cut.has('Salva esito') && cut.has('Rispondi'));
  check('C canonical: create, update or leave each file, by its plan',
    out('Piano') === 'Da scrivere?#0' && out('Da scrivere?', 0) === 'Nuovo?#0' && out('Da scrivere?', 1) === 'Risultati#2' &&
    node('Da scrivere?').parameters.conditions.conditions[0].leftValue === "={{ $json.action === 'create' || $json.action === 'update' }}" &&
    out('Nuovo?', 0) === 'Carica#0' && out('Nuovo?', 1) === 'Aggiorna#0' && node('Aggiorna').parameters.operation === 'update' &&
    node('Aggiorna').parameters.fileId.value === '={{ $json.file_id }}' && node('Carica').parameters.name === '={{ $binary.data.fileName }}');
  // Each input of the merge has one parent: a node fed by two parents runs twice, and so would the merge.
  check('C canonical: a write that fails is a result too, so the outcome is written (T29)',
    node('Carica').onError === 'continueErrorOutput' && node('Aggiorna').onError === 'continueErrorOutput' &&
    out('Carica', 0) === 'Creato#0' && out('Aggiorna', 0) === 'Aggiornato#0' && out('Carica', 1) === 'Non caricato#0' && out('Aggiorna', 1) === 'Non aggiornato#0' &&
    out('Creato') === 'Risultati#0' && out('Aggiornato') === 'Risultati#1' && out('Non caricato') === 'Risultati#3' && out('Non aggiornato') === 'Risultati#4' &&
    Number(node('Risultati').parameters.numberInputs) === 5);
  const parents = (target) => Object.entries(CW.connections).flatMap(([k, v]) => (v.main || []).flatMap((br) => (br || []).filter((t) => t.node === target).map((t) => `${k}>${t.index}`)));
  check('C canonical: every input of the merge has a parent of its own', [0, 1, 2, 3, 4].every((i) => parents('Risultati').filter((p) => p.endsWith(`>${i}`)).length === 1));
  const field = (name, f) => ((node(name).parameters.assignments.assignments.find((a) => a.name === f) || {}).value);
  check('C canonical: the result of a write takes the Drive id the write returns (phase 5.2, step 3)', field('Creato', 'file_id') === "={{ $json.id || '' }}" && field('Aggiornato', 'file_id') === "={{ $json.id || '' }}");
  check('C canonical: the results read their file one step back, the item the Drive node was given',
    ['Creato', 'Aggiornato', 'Non caricato', 'Non aggiornato'].every((n) => /^=\{\{ \$\('Nuovo\?'\)\.item\.json\.name \}\}$/.test(field(n, 'name')) && /\$\('Nuovo\?'\)\.item\.json\.duplicates/.test(field(n, 'duplicates'))));
  // A step that fails after the reservation still leaves its outcome (specification v2.5, Part I, 4.2).
  const errTo = (name) => reach(((((CW.connections[name] || {}).main || [])[1] || [])[0] || {}).node || '-');
  check('C canonical: every step of code and write between the reservation and the outcome has an error route to it',
    ['Turno', 'Piano', 'Carica', 'Aggiorna'].every((n) => node(n).onError === 'continueErrorOutput' && errTo(n).has('Salva esito') && errTo(n).has('Rispondi')));
  // With an error output, n8n's alwaysOutputData adds an empty item to the main output beside the error item,
  // and both branches would write an outcome: the reading again keeps its error item on its one output,
  // where the turn throws it to its own error route (T29).
  check('C canonical: the reading again has one output, its error item goes to the turn',
    node('Prenotazioni').onError === 'continueRegularOutput' && node('Prenotazioni').alwaysOutputData === true &&
    ((CW.connections.Prenotazioni || {}).main || []).length === 1 && out('Prenotazioni') === 'Elenco prenotazioni#0' &&
    CW.nodes.every((n) => !(n.alwaysOutputData && n.onError === 'continueErrorOutput')));
  // T-C-elenco-vuoto: the listing of C Eventi takes the same shape, so that a listing Drive returns
  // empty reaches the plan. What reaches «Piano», as read in n8n-core 2.48.3 (workflow-execute.js):
  // processNodeOutput moves an error item to the error output, if the node has one, then
  // ensureAlwaysOutputData puts one empty item on an empty main output; a node that throws gives
  // back its input on its main output (handleNodeExecutionError).
  const plan = require(path.join(CODE, 'canonical-write.js')).plan;
  const thrownBy = (fn) => { try { fn(); return false; } catch (e) { return true; } };
  const outputs = (n, items, threw) => {
    if (threw) return [items];
    const isError = (j) => j.error !== undefined && Object.keys(j).every((k) => ['error', 'message', 'details'].includes(k));
    const o = n.onError === 'continueErrorOutput' ? [items.filter((j) => !isError(j)), items.filter(isError)] : [items];
    if (o[0].length === 0 && n.alwaysOutputData === true) o[0] = [{}];
    return o;
  };
  const routes = (items, threw) => outputs(node('Elenco C Eventi'), items, threw).flatMap((its, o) => {
    if (its.length === 0) return [];
    if (out('Elenco C Eventi', o) !== 'Elenco file#0') return [out('Elenco C Eventi', o)];
    const file = { name: 'roma__evt__facebook__1.json', content: '{}' };
    return [thrownBy(() => plan({ files: [file], listing: its })) ? out('Piano', 1) : out('Piano', 0)];
  });
  const SCR = { id: 'SCR', name: 'scritture', mimeType: 'application/vnd.google-apps.folder', createdTime: '2026-11-15T15:57:00.578Z' };
  const seen = { files: routes([SCR]), empty: routes([]), error: routes([{ error: 'Drive 503' }]), threw: routes([{ stage: 'turn', turn: { holds: true } }], true) };
  check('C canonical (T-C-elenco-vuoto, T29): the listing of C Eventi has one output; files, nothing, an error or its input given back reach the outcome by one route',
    node('Elenco C Eventi').onError === 'continueRegularOutput' && node('Elenco C Eventi').alwaysOutputData === true &&
    ((CW.connections['Elenco C Eventi'] || {}).main || []).length === 1 && out('Elenco file') === 'Prepara piano#0' &&
    seen.files.join() === 'Da scrivere?#0' && ['empty', 'error', 'threw'].every((k) => seen[k].join() === 'Prepara guasto dopo#0'), JSON.stringify(seen));
  // A Drive node that fails outside its handling of each item gives back its input (n8n-core,
  // handleNodeExecutionError): that input is the marker alone, never the call's own reservation (T27).
  check('C canonical (T27): the reading again is given the marker alone, which the turn refuses',
    node('Prima della lettura').type === 'n8n-nodes-base.set' && node('Prima della lettura').typeVersion >= 3.3 &&
    node('Prima della lettura').parameters.mode === 'manual' && node('Prima della lettura').parameters.includeOtherFields === false &&
    JSON.stringify(node('Prima della lettura').parameters.assignments.assignments.map((a) => [a.name, a.value, a.type])) === JSON.stringify([['reading_input', true, 'boolean']]) &&
    /r\.reading_input === true/.test(cw));
  check('C canonical: an error before the turn stops the call, one after it fails the call before any canonical write',
    out('Turno', 1) === 'Prepara guasto prima#0' && !('turn' in Object.fromEntries((node('Prepara guasto prima').parameters.assignments.assignments).map((a) => [a.name, 1]))) &&
    out('Piano', 1) === 'Prepara guasto dopo#0' && !errTo('Piano').has('Carica') && !errTo('Piano').has('Aggiorna'));
  check('C canonical: the outcome is saved, then sent back with its status',
    out('Esito') === 'Testo esito#0' && out('Testo esito') === 'File esito#0' && out('File esito') === 'Salva esito#0' && out('Salva esito') === 'Rispondi#0' &&
    node('Webhook').parameters.responseMode === 'responseNode' && node('Rispondi').type === 'n8n-nodes-base.respondToWebhook' &&
    /\$\('Esito'\)\.first\(\)\.json\.status_code/.test(node('Rispondi').parameters.options.responseCode));
  check('C canonical: the only webhook answers only through «Rispondi»',
    CW.nodes.filter((n) => n.type === 'n8n-nodes-base.webhook').length === 1 && CW.nodes.filter((n) => n.type === 'n8n-nodes-base.respondToWebhook').length === 1);
}

// T-B-R2-30: staging_B_raggruppamento (docs/pilota/B_RAGGRUPPAMENTO.md, section 6; workflows/README.md).
{
  const G = JSON.parse(fs.readFileSync(path.join(DIR, 'staging_B_raggruppamento.json'), 'utf8'));
  const node = (name) => G.nodes.find((n) => n.name === name) || { parameters: {} };
  const to = (name, out) => (((G.connections[name] || {}).main || [])[out || 0] || []).map((x) => x.node).join();
  const reach = (from, avoid) => {
    const seen = new Set();
    const queue = [from];
    while (queue.length) {
      const n = queue.shift();
      if (seen.has(n) || n === avoid) continue;
      seen.add(n);
      for (const br of (G.connections[n] || {}).main || []) for (const x of br || []) queue.push(x.node);
    }
    return seen;
  };
  const start = 'Avvio';
  const calls = G.nodes.filter((n) => /api\.openai\.com/.test(n.parameters.url || '')).map((n) => n.name);
  check('T-B-R2-30 every Code node is one of the three files of the grouping',
    G.nodes.filter((n) => n.type === 'n8n-nodes-base.code').every((n) => /^\/\*\*\s*\n \* news-(group|model|fact)\.js —/.test(n.parameters.jsCode)));
  check('T-B-R2-30 the run ends before its lease does, and its errors reach the alert flow',
    G.settings.executionTimeout < 300 && G.settings.errorWorkflow === JSON.parse(fs.readFileSync(path.join(DIR, 'staging_B_avviso.json'), 'utf8')).id);
  check('T-B-R2-30 no execution that succeeds is saved, by hand or half-way: it carries the texts of the articles',
    G.settings.saveDataSuccessExecution === 'none' && G.settings.saveManualExecutions === false && G.settings.saveExecutionProgress === false);
  check('T-B-R2-30 the lease is an update of its row, never a new row', ['Prendi', 'Chiudi la corsa'].every((n) => node(n).parameters.operation === 'update'));
  check('T-B-R2-30 nothing is read, asked or written before the lease is taken and read again',
    to('Prendi') === 'Rileggi la corsa' && to('Rileggi la corsa') === 'È mia?' && !to('È mia?', 1) && !to('Libera?', 1) &&
    [...calls, 'Righe', 'Salva le schede', 'Salva i fatti'].every((n) => reach(start).has(n) && !reach(start, 'È mia?').has(n)));
  check('T-B-R2-30 an answer is saved before a scheda takes its place, on the way of each of the two calls',
    calls.length === 2 && !reach('Modello: schede', 'Salva le schede').has('Metti al posto') && !reach('Modello: giudizi', 'Salva i giudizi').has('Metti al posto'));
  const filters = (name) => [node(name).parameters.matchType, ...node(name).parameters.filters.conditions.map((c) => `${c.keyName} ${c.condition} ${c.keyValue}`)].join(' | ');
  check('T-B-R2-30 a run takes the lease it read, and frees its own alone',
    filters('Prendi') === "allConditions | chiave eq corsa | presa_scade eq ={{ $('Presa').first().json.presa.prima }}" &&
    filters('Chiudi la corsa') === "allConditions | chiave eq corsa | presa_di eq ={{ String($('Parametri').first().json.execution_id) }}");
  check('T-B-R2-30 it is off, and its schedule is the one of the design, every three hours', G.active === false &&
    JSON.stringify(node('Avvio').parameters.rule.interval) === '[{"field":"cronExpression","expression":"22 */3 * * *"}]');
  check('T-B-R2-30 the bound of the spend is one dollar, and no restart is left on', / tetto_usd: 1, /.test(node('Parametri').parameters.jsonOutput) && / riaccendi: false, /.test(node('Parametri').parameters.jsonOutput));
  check('T-B-R2-30 a call to the model is never sent again by itself: it would be paid twice', calls.every((n) => !node(n).retryOnFail));
  check('T-B-R2-30 the two calls go to one address, and a call refused or lost is an answer to read, not the end of the run', calls.length === 2 && calls.every((n) => {
    const { url, options } = node(n).parameters;
    return url === 'https://api.openai.com/v1/chat/completions' && node(n).onError === 'continueRegularOutput' && options.response.response.neverError === true && options.response.response.fullResponse === true;
  }));
  check('T-B-R2-30 what was paid or decided is written with three tries', ['Salva le schede', 'Salva i giudizi', 'Salva i fatti', 'Salva la lettura', 'Chiudi la corsa'].every((n) => node(n).retryOnFail === true && node(n).maxTries === 3));
  check('T-B-R2-30 no round of judgments starts after 200 seconds, and a call waits one minute at the most',
    / < 200000 \}\}$/.test(node('Giudizi da chiedere?').parameters.conditions.conditions[0].leftValue) && calls.every((n) => node(n).parameters.options.timeout === 60000));
  // The folders of `B Notizie` in staging: read from `letture` and `originali`, written in `prove` and `costi`.
  const FOLDER = { letture: '1CPtWeMWYd3LthCyocObAAIegVyW5iiJ0', originali: '161R2jguiqHLg9JMvsUpMwj6YP4Vdk97H', prove: '18fpYsHWhxZA_P3G2K1vv-EMB_ioH-DQ7', costi: '1nA9_-WOaPrjP8gU37pKIcuB3FGzSbyeG' };
  const has = (name, text) => JSON.stringify(node(name).parameters).includes(text);
  check('T-B-R2-30 the files come from letture and the pages from originali; the report goes in prove and the costs in costi',
    has('Elenco dei file', `'${FOLDER.letture}' in parents`) && has('Record: dati', `cartella: '${FOLDER.originali}'`) &&
    has('Documenti', `[{ cartella: '${FOLDER.prove}', name: 'raggruppamento_`) && has('Documenti', `({ cartella: '${FOLDER.costi}', name: 'costo_openai_`));
  // What news-group.js reads of the run and does without in silence: a link that is missing gives no error.
  const first = (name, field) => `$('${name}').first().json.${field}`;
  for (const [name, given] of [['Presa: dati', { da: first('Parametri', 'da'), a: first('Parametri', 'a'), riaccendi: first('Parametri', 'riaccendi') }], ['File: dati', { stato: first('Presa', 'presa.stato') }],
    ['Giudizi: dati', { restano: first('File da leggere', 'restano') }], ['Risposta: giudizio', { ordine: "$('Uno per giudizio').item.json.ordine" }],
    ['Posti: dati', { restano: first('File da leggere', 'restano'), persi: first('File da leggere', 'persi') }]]) {
    for (const [field, from] of Object.entries(given)) check(`T-B-R2-30 «${name}» gives \`${field}\``, new RegExp(`[{,] ${field}: ${from.replace(/[$().]/g, '\\$&')}[, ]`).test(node(name).parameters.jsonOutput));
  }
  const tables = G.nodes.filter((n) => n.type === 'n8n-nodes-base.dataTable').flatMap((n) => n.parameters.dataTableId.value.match(/\b[A-Za-z0-9]{16}\b/g));
  check('T-B-R2-30 it touches three Data tables, and one node writes on Drive',
    new Set(tables).size === 3 && G.nodes.filter((n) => n.type === 'n8n-nodes-base.googleDrive').map((n) => n.name).join() === 'Salva su Drive');
}

// T-B-V-30: staging_B_voce (workflows/README.md, «La voce delle notizie»). The runs are in tests/test_news_item_run.js.
{
  const V = JSON.parse(fs.readFileSync(path.join(DIR, 'staging_B_voce.json'), 'utf8'));
  const node = (name) => V.nodes.find((n) => n.name === name) || { parameters: {} };
  const to = (name, out) => (((V.connections[name] || {}).main || [])[out || 0] || []).map((x) => x.node).join();
  const reach = (from, avoid) => {
    const seen = new Set();
    const queue = [from];
    while (queue.length) {
      const n = queue.shift();
      if (seen.has(n) || n === avoid) continue;
      seen.add(n);
      for (const br of (V.connections[n] || {}).main || []) for (const x of br || []) queue.push(x.node);
    }
    return seen;
  };
  const start = V.nodes.find((n) => n.type === 'n8n-nodes-base.manualTrigger').name;
  const calls = V.nodes.filter((n) => /api\.openai\.com/.test(n.parameters.url || '')).map((n) => n.name);
  const said = fs.readFileSync(path.join(DIR, '..', 'prompts', 'CHANGELOG.md'), 'utf8').split(/^---$/m).filter((e) => /^Files?: .*`NOTIZIE_VOCE\.md`/m.test(e));
  check('T-B-V-30 the entry of its prompts says who uses them', said.length > 0 && /^Revision: .*`staging_B_voce`/m.test(said[0]) && !said.some((e) => /No workflow uses them/.test(e)));
  check('T-B-V-30 it is off, and only a person starts it', V.active === false && V.nodes.filter((n) => /trigger|webhook/i.test(n.type)).length === 1);
  check('T-B-V-30 no execution is saved, neither one that succeeds nor one that fails, and its errors reach the alert flow',
    V.settings.saveDataSuccessExecution === 'none' && V.settings.saveDataErrorExecution === 'none' && V.settings.saveManualExecutions === false && V.settings.saveExecutionProgress === false &&
    V.settings.errorWorkflow === JSON.parse(fs.readFileSync(path.join(DIR, 'staging_B_avviso.json'), 'utf8')).id);
  check('T-B-V-30 every Code node is one of the three files of the step', V.nodes.filter((n) => n.type === 'n8n-nodes-base.code').every((n) => /^\/\*\*\s*\n \* news-(item|item-run|fact)\.js —/.test(n.parameters.jsCode)));
  const params = String(node('Parametri').parameters.jsonOutput);
  check('T-B-V-30 the parameters come first, and a bound of the spend has to be given', to(start) === 'Parametri' && /^=\{\{ \{ max_voci: 5, tetto_usd: null, only: \[\], /.test(params));
  const { MODELS } = require(path.join(CODE, 'news-item.js'));
  let prices = null;
  try { prices = new Function('$now', '$execution', `return (${params.replace(/^=\{\{/, '').replace(/\}\}$/, '')}).prezzi;`)({ toUTC: () => ({ toISO: () => '' }) }, {}); } catch (e) { prices = e.message; }
  check('T-B-V-30 the prices are those of news-item.js', JSON.stringify(prices) === JSON.stringify(MODELS), JSON.stringify(prices));
  const block = (name) => /```text\n([^]*?)\n```/.exec(fs.readFileSync(path.join(ROOT, 'prompts', name), 'utf8'))[1];
  const given = Object.fromEntries((node('Testi dei prompt').parameters.assignments || { assignments: [] }).assignments.map((a) => [a.name, a.value]));
  check('T-B-V-30 the two prompts are those of prompts/, byte for byte', given.scrittura === block('NOTIZIE_VOCE.md') && given.verifica === block('NOTIZIE_VERIFICA.md'));
  check('T-B-V-30 the run is opened on Drive before the list of the runs is read', to('Apri la corsa') === 'Elenco delle prove' && !reach(start, 'Apri la corsa').has('Elenco delle prove'));
  check('T-B-V-30 no call goes without its check of the spend and its mark on Drive, one after the other', calls.length === 2 &&
    [['Prima chiamata', 'Si scrive?', 'In file: prima', 'Segna la prima', 'Modello: voce'], ['Seconda chiamata', 'Si verifica?', 'In file: seconda', 'Segna la seconda', 'Modello: verifica']].every((way) =>
      way.slice(1).every((n, i) => to(way[i]) === n && Object.values(V.connections).flatMap((c) => c.main.flat()).filter((x) => x.node === n).length === 1) &&
      node(way[1]).parameters.conditions.conditions[0].leftValue === '={{ $json.marca.chiedi }}' && to(way[1], 1) === 'Chiusura: dati'));
  check('T-B-V-30 a call to the model is never sent again by itself, and waits one minute at the most', calls.every((n) => !node(n).retryOnFail && node(n).parameters.options.timeout === 60000));
  // Two calls, the writes and the report after the last start: they end before n8n stops the run, and that before another may start.
  const { PRESA_MS, INIZIO_MS } = require(path.join(CODE, 'news-item-run.js'));
  check('T-B-V-30 the last fact ends inside the timeout, and the timeout inside the time another run waits', INIZIO_MS + 2 * 60000 + 120000 <= V.settings.executionTimeout * 1000 && V.settings.executionTimeout * 1000 < PRESA_MS);
  const COSTI = '1nA9_-WOaPrjP8gU37pKIcuB3FGzSbyeG';
  const writes = V.nodes.filter((n) => n.type === 'n8n-nodes-base.googleDrive').map((n) => n.parameters.folderId.value);
  check('T-B-V-30 it writes in the folder it found or made in prove, and its costs in costi; it only reads the Data tables', writes.length === 5 &&
    writes.every((f) => f === "={{ $('Cartella').first().json.id }}" || f === "={{ $('Uno per documento').item.json.cartella }}") && params.includes(`"costi": "${COSTI}"`) &&
    JSON.parse(node('Crea la cartella').parameters.jsonBody).parents.join() === '18fpYsHWhxZA_P3G2K1vv-EMB_ioH-DQ7' &&
    V.nodes.filter((n) => n.type === 'n8n-nodes-base.dataTable').every((n) => n.parameters.operation === 'get'));
  const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
  check('T-B-V-30 no expression has two braces that close inside it: n8n would end it there', V.nodes.every((n) => strings(n.parameters).filter((x) => x[0] === '=').every((x) => x.split('}}').length <= 2)));
}

console.log('');
if (failures === 0) {
  console.log(`ALL PASS (${checks} checks)`);
  process.exit(0);
} else {
  console.log(`${failures} of ${checks} checks FAILED`);
  process.exit(1);
}

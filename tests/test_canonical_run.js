/**
 * test_canonical_run.js — executable acceptance for code-nodes/canonical-run.js (specification v2.5
 * Phases 2.1 and 2.4; DEC-102 and DEC-024, point 3), and the way staging_C_canonico puts the nodes of
 * channel C together. Every event is invented.
 *
 * Run:  node tests/test_canonical_run.js   (exit 0 and "ALL PASS" required)
 */
'use strict';

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'code-nodes', 'canonical-run.js');
const { MAX_EVENTS, request, choose, result } = require(FILE);
const { sourceEvents } = require(path.join(__dirname, '..', 'code-nodes', 'canonical-event.js'));

let failures = 0;
let checks = 0;
function check(label, actual, expected) {
  checks += 1;
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) console.log(`  ok   ${label}`);
  else { failures += 1; console.log(`  FAIL ${label}\n       got      ${a}\n       expected ${e}`); }
}
const stops = (label, fn, pattern) => { let m = null; try { fn(); } catch (e) { m = e.message; } check(label, m !== null && pattern.test(m), true); };

const ASK = { file_id: 'file-inventato-1', discovery_strategy: 'manual_url_collection', retrieved_at: '2026-10-23T10:00:00Z' };
const WRITE = Object.assign({}, ASK, { write: true, collected_at: '2026-10-22T10:00:00Z' });

console.log('The call');
{
  const r = request(ASK);
  check('by default nothing goes to C Eventi, and only new events are taken', [r.write, r.only_new, r.limit, r.event_ids], [false, true, MAX_EVENTS, null]);
  check('write is true only when it is true', ['true', 1, {}, true].map((write) => request(Object.assign({}, WRITE, { write })).write), [false, false, false, true]);
  stops('nor without the day the owner collected the addresses', () => request(Object.assign({}, WRITE, { collected_at: undefined })), /^write: collected_at/);
  check('and only_new is off only when it is false', ['false', 0, null].map((only_new) => request(Object.assign({}, ASK, { only_new })).only_new), [true, true, true]);
  stops('DEC-102: a reading of registry pages cannot ask to write', () => request(Object.assign({}, ASK, { discovery_strategy: 'registry_page', write: true })), /DEC-102/);
  for (const [k, v] of [['file_id', '../x'], ['discovery_strategy', 'search'], ['retrieved_at', '23/10/2026'], ['collected_at', 'ieri'], ['limit', 0], ['limit', MAX_EVENTS + 1], ['limit', '3'], ['event_ids', []], ['event_ids', [5]], ['event_ids', Array(MAX_EVENTS + 1).fill('5')]]) {
    stops(`${k} ${JSON.stringify(v).slice(0, 20)} stops the call`, () => request(Object.assign({}, ASK, { [k]: v })), new RegExp(`^${k}`));
  }
  check('five events are what a run has the time for', MAX_EVENTS, 5);
  const at = (collected_at, retrieved_at = ASK.retrieved_at) => () => request(Object.assign({}, WRITE, { collected_at, retrieved_at }));
  stops('the owner cannot have collected an address after it was read', at('2026-10-24T10:00:00Z'), /^collected_at: before/);
  stops('nor tomorrow', at('2098-01-01T10:00:00Z', '2099-01-01T10:00:00Z'), /^collected_at: before/);
  check('the same moment is good', at(ASK.retrieved_at)().run.collected_at, ASK.retrieved_at);
  stops('and so does a call without a body', () => request(undefined), /^file_id/);
}

console.log('Which events, and the file each already has');
{
  const event = (id, action, names) => ({ source_event_id: id, claim: { action }, file_names: names || [`roma__evt__facebook__${id}.json`] });
  const listing = [{ id: 'drive-file-0001', name: 'roma__evt__facebook__1.json' }, { id: 'drive-file-0002', name: 'roma__evt__facebook__22.json' }, { id: 'drive-file-0003', name: 'roma__evt__facebook__23.json' }];
  const items = [event('1', 'process'), event('2', 'process', ['roma__evt__facebook__22.json', 'roma__evt__facebook__23.json']), event('3', 'process'), event('4', 'ended'), event('5', 'archived'), event('6', 'cancelled_at_source'), Object.assign(event('7', 'process'), { failed: 'prima' })];
  const all = { event_ids: null, limit: 8, only_new: false };
  const show = (list) => list.map((i) => [i.source_event_id, i.previous_ids ? i.previous_ids.length : i.failed || i.skipped]);
  const PAGE = 'read from a page: only what the owner collected is written';
  const [HAS, OVER, NOT] = ['it has a file, and this run makes only new ones', 'beyond the limit of the run', 'not asked for'];
  check('those to process, with their file; two files of one series stop it', show(choose(items, listing, all)),
    [['1', 1], ['2', 'previous: 2 files of one event'], ['3', 0], ['4', 'ended'], ['5', 'archived'], ['6', 'cancelled_at_source'], ['7', 'prima']]);
  check('what is left keeps only its id and the reason', choose(items, listing, all)[3], { source_event_id: '4', skipped: 'ended' });
  check('one cancelled at source only to mark the file it has', show(choose([event('1', 'cancelled_at_source'), event('6', 'cancelled_at_source')], listing, all)), [['1', 1], ['6', 'cancelled_at_source']]);
  check('a run of new events only leaves one that has a file, which takes no place of the limit', show(choose(items, listing, { event_ids: null, limit: 1, only_new: true })).slice(0, 3), [['1', HAS], ['2', 'previous: 2 files of one event'], ['3', 0]]);
  check('one cancelled at source that a run of new events leaves is said to be so', show(choose([event('1', 'cancelled_at_source')], listing, Object.assign({}, all, { only_new: true }))), [['1', `cancelled at source, but ${HAS}`]]);
  check('no more than asked, and only those asked', [show(choose(items, listing, Object.assign({}, all, { limit: 1 })))[2], show(choose(items, listing, Object.assign({}, all, { event_ids: ['3', '4', '7'] })))], [['3', OVER], [['1', NOT], ['2', NOT], ['3', 0], ['4', 'ended'], ['5', NOT], ['6', NOT], ['7', 'prima']]]);
  const mine = Object.assign(event('3', 'process'), { own_address: true });
  check('DEC-102: with write, an event read from a page takes no place and no model: it would never have a file', [true, false].map((write) => show(choose([event('8', 'process'), event('9', 'process'), mine], listing, { event_ids: null, limit: 1, write, only_new: true }))),
    [[['8', PAGE], ['9', PAGE], ['3', 0]], [['8', 0], ['9', OVER], ['3', OVER]]]);
  const read = (input_url) => show(choose([Object.assign(event('8', 'process'), { own_address: false, extra: { input_url } })], listing, { event_ids: null, limit: 1, write: true, only_new: true }))[0][1];
  check('and the address of another event is not called a page', ['https://www.facebook.com/events/77/', 'https://it-it.facebook.com/events/festa-inventata/77?x=1', 'https://www.facebook.com/paginainventata/events', 'https://www.facebook.com/77', 'https://www.facebook.com/events/roma', 'https://www.facebook.com/events77'].map(read),
    ['address not of this event', 'address not of this event', PAGE, PAGE, PAGE, PAGE]);
  check('but one that has a file goes on: it may be the owner\'s', show(choose([event('1', 'process')], listing, { event_ids: null, limit: 1, write: true, only_new: false })), [['1', 1]]);
  check('an id that is not one of Facebook costs no call', show(choose([event('abc', 'process', [])], listing, all)), [['abc', 'its id is not one of Facebook']]);
  stops('an event that is not there stops the run', () => choose(items, listing, Object.assign({}, all, { event_ids: ['99'] })), /99 is not in the original/);
  for (const bad of [[], [{}], [{ error: 'timeout' }], undefined]) stops(`a listing that is ${JSON.stringify(bad)} is not «no file»`, () => choose(items, bad, all), /could not be read/);
}

console.log('Phase 2.1 — a series is asked for by the id of any of its dates');
{
  // One series read twice, from two of its three dates, and a single event.
  const id = (day) => `90000${day}`;
  const child = (day) => ({ id: id(day), utcStartDate: `2026-10-${day}T18:00:00.000Z`, utcEndDate: `2026-10-${day}T20:00:00.000Z` });
  const row = (day, childEvents) => ({ id: id(day), name: 'Evento inventato', url: `https://www.facebook.com/events/${id(day)}/`, inputUrl: `https://www.facebook.com/events/${id(day)}/`, utcStartDate: child(day).utcStartDate, hasChildEvents: childEvents.length > 0, childEvents });
  const read = (...rows) => sourceEvents(rows, { discovery_strategy: 'manual_url_collection', retrieved_at: '2026-10-01T10:00:00Z' }).sources.map((s) => Object.assign(s, { claim: { action: 'process' } }));
  const items = read(row('16', ['16', '23'].map(child)), row('09', ['09', '16', '23'].map(child)), row('30', []));
  const file = (day) => ({ id: `drive-file-00${day}`, name: `roma__evt__facebook__${id(day)}.json` });
  const ask = (days, over, from) => choose(from || items, [file('23'), file('31')], Object.assign({ event_ids: days.map(id), limit: 5, write: false, only_new: false }, over)).map((i) => [i.source_event_id, i.previous_ids || i.skipped]);
  const [SERIES, LEFT] = [[id('09'), ['drive-file-0023']], [id('30'), 'not asked for']];
  check('the two rows are one event, with the id of one of them', items.map((i) => i.source_event_id), [id('09'), id('30')]);
  check('the id of the row that stays, of the one that does not, and of the date its file has', ['09', '16', '23'].map((day) => ask([day])), Array(3).fill([SERIES, LEFT]));
  check('two dates of one series are one event, and take one place', ask(['16', '23', '30'], { limit: 2 }), [SERIES, [id('30'), []]]);
  check('a run of new events only leaves it, whichever date was asked', ask(['16'], { only_new: true })[0][1], 'it has a file, and this run makes only new ones');
  check('an event with that id of its own comes before a series that lists it', ask(['23'], { limit: 1 }, read(row('09', ['09', '23'].map(child)), row('23', []))), [[id('09'), 'not asked for'], [id('23'), ['drive-file-0023']]]);
  for (const day of ['31', '3']) stops(`a date of no series, or a part of an id, still stops the run: ${id(day)}`, () => ask([day]), new RegExp(`^event ${id(day)} is not in the original`));
  stops('and so does the end of one', () => choose(items, [file('23')], { event_ids: ['23'], limit: 5, write: false, only_new: false }), /^event 23 is not in the original/);
}

console.log('What may go to C Eventi');
{
  const made = (id, da_approvare, strategy) => ({ name: `${id}.json`, content: '{}', doc: { content_id: id, pilot: { da_approvare }, source: { discovery_strategy: strategy || 'manual_url_collection' } } });
  const items = [made('a', false), made('b', true), made('c', false, 'registry_page'), made('d', undefined), { source_event_id: '9', failed: 'x' }, { source_event_id: '8', skipped: 'cancelled_at_source' }];
  const r = result(items, request(WRITE), '77');
  check('DEC-102: only what the owner collected, and says so', r.files, [{ name: 'a.json', content: '{}' }]);
  check('nothing when the call did not ask', result(items, request(ASK), '77').files, []);
  check('DEC-024, point 3: a reading of registry pages is a list for the owner', [r.for_the_owner, result([], request(Object.assign({}, ASK, { discovery_strategy: 'registry_page' })), '78').for_the_owner], [false, true]);
  const file = JSON.parse(r.text);
  check('the file of the run has every event, and what was not made', [r.name, file.events.length, file.report.to_write, file.report.not_made.map((i) => i.source_event_id)], ['canonico_77.json', 4, ['a.json'], ['9', '8']]);
}

console.log('The file of the run is its only record');
{
  const doc = { content_id: 'a', pilot: { da_approvare: false }, source: { discovery_strategy: 'manual_url_collection' } };
  const calls = [{ step: 'title', status: 429 }];
  const items = [{ source_event_id: '1', name: 'a.json', content: '{}', doc, calls: [{ step: 'class', status: 200 }] }, { source_event_id: '2', failed: 'no answer', review: { calls } }, { source_event_id: '3', skipped: 'not asked for' }, { source_event_id: '4', skipped: 'archived' }, { source_event_id: '5', skipped: 'not asked for' }];
  const read = { returned: 10, page_errors: [{}], start_unparseable: ['6'], name_or_url_missing: [], id_missing: ['x'], same_series: [{}], sources: 6 };
  const costs = [{ name: 'costo_a.json', entry: { usd: 1 }, saved: true }, { name: 'costo_b.json', entry: { usd: null }, saved: false }];
  const { report } = JSON.parse(result(items, request(ASK), '7', { read, costs, now: 'N' }).text);
  check('every row of the original is counted once', report.read.returned, 1 + 1 + 1 + 1 + report.read.same_id_twice + report.counts.made + report.counts.failed + Object.values(report.counts.skipped).reduce((a, b) => a + b, 0));
  check('by reason, and by name unless nobody asked for it', [report.counts, report.not_made.map((i) => i.source_event_id)], [{ made: 1, to_write: 0, failed: 1, skipped: { 'not asked for': 2, archived: 1 } }, ['2', '4']]);
  check('the calls of each event, made or not', report.calls, [{ source_event_id: '1', step: 'class', status: 200 }, { source_event_id: '2', step: 'title', status: 429 }]);
  check('the cost is here too, and a cost that did not reach its folder is named', [report.costs, report.costs_not_saved], [[{ usd: 1 }, { usd: null }], ['costo_b.json']]);
  const none = result([{ run: {}, report: {} }], request(ASK), '7');
  check('a run without events has its file', [none.name, JSON.parse(none.text).events, JSON.parse(none.text).report.counts, JSON.parse(none.text).report.not_made], ['canonico_7.json', [], { made: 0, to_write: 0, failed: 0, skipped: {} }, []]);
}

console.log('n8n adapter branch — exact committed file, stubbed $input and $');
{
  const code = fs.readFileSync(FILE, 'utf8');
  const nodes = { Richiesta: [request(WRITE)], Eventi: [{ report: { returned: 1, sources: 1 } }], Costi: [{ name: 'c1' }, { name: 'c2' }, { name: 'c3' }], 'Carica costo': [{ id: 'x' }, {}], 'Elenco C Eventi': [{ id: 'drive-file-0001', name: 'roma__evt__facebook__1.json' }] };
  const node = (jsons) => new Function('$input', '$', '$execution', code)({ all: () => jsons.map((json) => ({ json })) },
    (name) => ({ all: () => nodes[name].map((json) => ({ json })), first: () => ({ json: nodes[name][0] }) }), { id: '7' }).map((o) => o.json);
  check('request: the call of the webhook', node([{ stage: 'request', body: ASK }])[0].run.discovery_strategy, 'manual_url_collection');
  check('and when it started, for the models to stop in time', Math.abs(Date.now() - Date.parse(node([{ stage: 'request', body: ASK }])[0].started_at)) < 5000, true);
  const event = { source_event_id: '3', claim: { action: 'process' }, file_names: ['roma__evt__facebook__3.json'] };
  check('choose: the events, one item each', node([Object.assign({ stage: 'choose' }, event), Object.assign({ stage: 'choose' }, event, { source_event_id: '4' })]).map((i) => i.source_event_id), ['3', '4']);
  check('result: one item, the file of the run', node([{ stage: 'result', source_event_id: '3', failed: 'x' }]).map((i) => [i.name, i.files.length, JSON.parse(i.text).report.costs_not_saved, JSON.parse(i.text).report.read.returned]), [['canonico_7.json', 0, ['c2', 'c3'], 1]]);
  delete nodes.Costi; delete nodes['Carica costo'];
  check('and a run that made no call', JSON.parse(node([{ stage: 'result', source_event_id: '3', failed: 'x' }])[0].text).report.costs, []);
  stops('any other stage stops', () => node([{ stage: 'altro' }]), /^stage/);
}

console.log('staging_C_canonico — the order of the nodes');
{
  const F = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'workflows', 'staging_C_canonico.json'), 'utf8'));
  const node = (name) => F.nodes.find((n) => n.name === name);
  const to = (name, out) => (((F.connections[name] || {}).main || [])[out || 0] || []).map((x) => x.node);
  const into = (name) => Object.entries(F.connections).filter(([, v]) => v.main.some((b) => (b || []).some((x) => x.node === name))).map(([k]) => k);
  const file = (name) => (/^\/\*\*\s*\n \* ([a-z0-9-]+\.js) —/.exec(node(name).parameters.jsCode) || [])[1];
  check('it is off, and has no schedule', [F.active, F.nodes.filter((n) => /schedule|cron/i.test(n.type)).length], [false, 0]);
  check('the call needs the header credential', [node('Webhook').parameters.authentication, Boolean(node('Webhook').credentials.httpHeaderAuth)], ['headerAuth', true]);
  check('each step is a file of code-nodes/', ['Richiesta', 'Eventi', 'Doppioni', 'Durata', 'Impronta', 'Stato alla fonte', 'Scelti', 'Stato con il file', 'Geografia', 'Domanda', 'Risposta', 'File canonici', 'Costi', 'Esito'].map(file),
    ['canonical-run.js', 'canonical-event.js', 'dedupe-source-events.js', 'parse-duration.js', 'compute-source-hash.js', 'canonical-event.js', 'canonical-run.js', 'canonical-event.js', 'geo-resolve.js', 'event-review.js', 'event-review.js', 'canonical-event.js', 'event-review.js', 'canonical-run.js']);
  check('n8n keeps nothing of a run that succeeds: the originals have contacts in them', [F.settings.saveDataSuccessExecution, F.settings.saveManualExecutions, F.settings.saveDataErrorExecution], ['none', false, 'all']);
  check('an original without events goes straight to the file of the run', [to('Con un evento?', 0), to('Con un evento?', 1)], [['Doppioni'], ['Prepara esito']]);
  check('a cost that cannot be saved does not stop the events already paid', ['Carica costo', 'Carica in prove'].map((n) => [node(n).retryOnFail, node(n).onError]), [[true, 'continueRegularOutput'], [true, undefined]]);
  const asks = (item) => new Function('$json', `return ${node('Ai modelli?').parameters.conditions.conditions[0].leftValue.slice(3, -2)}`)(item);
  const has = (item) => new Function('$json', `return ${node('Ha un file?').parameters.conditions.conditions[0].leftValue.slice(3, -2)}`)(item);
  check('an event the run left goes to no model and has no file to read', [asks({ skipped: 'archived' }), asks({ failed: 'x' }), asks({ claim: { action: 'process' } }), has({ skipped: 'archived' }), has({ previous_ids: ['a'] })], [false, false, true, false, true]);
  check('T31: the models are asked only for an event to process, after the file it has is read', [to('Ai modelli?', 0), to('Ai modelli?', 1), into('Ai modelli?')], [['Uno alla volta'], ['Finiti'], ['Stato con il file']]);
  check('one event at a time, and each answer goes back through the geography', [node('Uno alla volta').parameters.batchSize || 1, to('Risposta'), to('A chi?', 2)], [1, ['Geografia'], ['Uno alla volta']]);
  check('each provider has its own node', [to('A chi?', 0), to('A chi?', 1), to('Pausa Groq')], [['OpenAI'], ['Pausa Groq'], ['Groq']]);
  check('DEC-102: what goes to C Eventi goes through the write flow, and only from the files of «Esito»', [into('Scrivi in C Eventi'), into('Da scrivere?'), node('Scrivi in C Eventi').parameters.jsonBody, F.nodes.filter((n) => n.type.endsWith('.googleDrive') && !n.parameters.operation && !n.parameters.resource).map((n) => n.name)],
    [['Da scrivere?'], ['Esito'], '={{ JSON.stringify({ files: $json.files }) }}', ['Carica costo', 'Carica in prove']]);
  const contacts = (name) => (/\/\* -+ contacts: [^]*?end of contacts -+ \*\/\n/.exec(node(name).parameters.jsCode) || [name])[0];
  check('AGENTS.md, personal data: the two nodes that write to a model take the contacts out in the same way', [contacts('Geografia') === contacts('Domanda'), contacts('Domanda').includes('const maskContacts')], [true, true]);
  check('and no provider gets anything but the request of «Domanda»', ['OpenAI', 'Groq'].map((n) => node(n).parameters.jsonBody), Array(2).fill('={{ JSON.stringify($json.call.body) }}'));
  // The two expressions that put an answer, or a file, on its event.
  const set = (name, nodes, json) => new Function('$', '$json', `return ${node(name).parameters.jsonOutput.slice(3, -2)}`)((n) => nodes[n], json);
  const one = { json: { source_event_id: '5' } };
  check('a file that could not be read is not «no file»', [set('Con il file', { 'Ha un file?': { item: one } }, { error: 'timeout' }).previous, set('Con il file', { 'Ha un file?': { item: one } }, { data: { content_id: 'x' } }).previous], [{ error: 'timeout' }, { content_id: 'x' }]);
  const folder = (for_the_owner) => new Function('$', `return ${node('Carica in prove').parameters.folderId.value.slice(3, -2)}`)(() => ({ first: () => ({ json: { for_the_owner } }) }));
  check('and the list for the owner goes out of C Eventi', [folder(false) === folder(true), folder(false), /^[\w-]{20,}$/.test(folder(true))], [false, '11H5iTz1GqUmzLpqf8o2CVoAFQ32xQoUB', true]);
  check('the answer goes on its event', set('Con la risposta', { Domanda: { first: () => one } }, { statusCode: 200, body: {}, headers: {} }), { source_event_id: '5', stage: 'answer', statusCode: 200, body: {} });
}

console.log('');
console.log(failures === 0 ? `ALL PASS (${checks} checks)` : `${failures} of ${checks} checks FAILED`);
process.exit(failures === 0 ? 0 : 1);

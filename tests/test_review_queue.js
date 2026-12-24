/**
 * Acceptance of code-nodes/review-queue.js (docs/REVIEW_QUEUE.md; gazetteer.json → review; DEC-015, DEC-024 point 3,
 * DEC-025, DEC-042, DEC-049 point 5, DEC-053, DEC-057, DEC-102, DEC-103; CONTRATTI.md, sections 2 and 7 C). Every event is
 * invented, and goes the whole way through the nodes: geo-resolve.js, event-review.js, canonical-event.js, this one,
 * merge-duplicate-events.js, canonical-write.js, and the code of tools/site for what a reader sees. No model is called:
 * the answers of the models are written here.
 *
 * Run: node tests/test_review_queue.js   (exit 0 and "ALL PASS" required)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const nodes = path.join(__dirname, '..', 'code-nodes');
const q = require(path.join(nodes, 'review-queue.js'));
const c = require(path.join(nodes, 'canonical-event.js'));
const w = require(path.join(nodes, 'canonical-write.js'));
const G = require(path.join(nodes, 'geo-resolve.js'));
const { inReview } = require(path.join(nodes, 'merge-duplicate-events.js'));
const { computeEventEnd } = require(path.join(nodes, 'parse-duration.js'));
const { computeSourceHash } = require(path.join(nodes, 'compute-source-hash.js'));
const gazetteer = require('../gazetteer/gazetteer.json');
const fusion = require('../workflows/staging_C_fusion.json');
const FUSION = (name) => fusion.nodes.find((n) => n.name === name).parameters.jsCode;

let checks = 0; let failures = 0;
function check(label, actual, expected) {
  checks += 1;
  if (JSON.stringify(actual) === JSON.stringify(expected)) { console.log(`  ok   ${label}`); return; }
  failures += 1; console.log(`  FAIL ${label}\n       got ${JSON.stringify(actual)}\n       expected ${JSON.stringify(expected)}`);
}
function throws(label, fn, pattern) {
  let message = null;
  try { fn(); } catch (e) { message = e.message; }
  check(label, message !== null && pattern.test(message), true);
}
const copy = (x) => JSON.parse(JSON.stringify(x));

/* ----- the event, from the source to the page ----- */

const ID = 'qn:roma:evt:facebook:1000000000000001';
const LONG = 'Una serata di letture inventate con la scrittrice Anna Verdi, ingresso libero e musica finale.';
const DAY = (d, h = '08') => `2027-${d}T${h}:00:00.000Z`;
const NOW = DAY('01-08');
const raw = (over) => Object.assign({
  id: '1000000000000001', url: 'https://www.facebook.com/events/1000000000000001/', inputUrl: 'https://www.facebook.com/events/1000000000000001/',
  name: 'Letture con Anna Verdi', description: LONG, utcStartDate: DAY('02-20', '18'), duration: '2 hr', isOnline: false, isCanceled: false, address: 'Via Inventata 10, Roma',
  location: { id: '77', name: 'Circolo Inventato', streetAddress: 'Via Inventata 10', city: 'Rome, Italy', countryCode: 'IT', latitude: 41.9071, longitude: 12.4613, placeType: 'PLACE' },
  organizators: [{ id: '500', name: 'Associazione Inventata', url: 'https://www.facebook.com/associazioneinventata' }], ticketsInfo: {}, imageUrl: 'https://cdn.example/a.jpg?oh=1', childEvents: [],
}, over);
const at = (location) => ({ location: Object.assign({}, raw().location, location) });
const child = (d, h = '18') => ({ id: `9${d.replace('-', '')}`, utcStartDate: DAY(d, h), utcEndDate: DAY(d, '21') });
/** What Facebook gives of a series: the date it shows first and every date. */
const series = (days, h) => ({ id: child(days[0]).id, inputUrl: `https://www.facebook.com/events/${child(days[0]).id}/`, utcStartDate: DAY(days[0], h || '18'), hasChildEvents: true, eventFrequency: 'weekly', childEvents: days.map((d) => child(d, h)) });
const known = (zone) => ({ name: 'Circolo Inventato', neighbourhood_id: null, publication_zone_id: zone, status: 'resolved', human_verified: true });
/** The answers of the models when everything is fine; a step given 'DOWN' has no answer. */
const YES = { title: 'yes', date: 'yes', valid: 'yes', place: 'yes', zone: 'yes', sensitive: 'no', editorial_class: 'local_interest' };
const FINE = { class: { editorial_class: 'local_interest', editorial_basis: 'identified_content', content_type: 'event' }, title: { title: 'Serata di letture e musica con Anna Verdi' }, verify: YES, zone: { publication_zone: '', geo_basis: 'unknown' } };
const said = (over) => ({ verify: Object.assign({}, YES, over) });

/** Whether the filter decides is a constant of event-review.js: `tuned` is the day it passes its calibration. */
const reviewers = {};
function reviewer(tuned) {
  if (!reviewers[tuned]) {
    const module = { exports: {} };
    // The second switch changes nothing until event-review.js has it: with it off, that node holds every event, and here
    // the answers of the models are given, not measured.
    const code = fs.readFileSync(path.join(nodes, 'event-review.js'), 'utf8').replace('const FILTER_DECIDES = false;', `const FILTER_DECIDES = ${tuned};`)
      .replace('const TEXT_MEASURED = false;', 'const TEXT_MEASURED = true;');
    new Function('module', 'exports', 'require', code)(module, module.exports, require);
    reviewers[tuned] = module.exports;
  }
  return reviewers[tuned];
}
/** What the geography and the models leave on an event. */
function modelled(source, ai, venues, now, tuned) {
  const R = reviewer(tuned);
  const geo = G.loadGeo(gazetteer, { venues });
  const ctx = { editorial: gazetteer.editorial, zones: gazetteer.publication_zones, now };
  let it = source;
  for (;;) {
    const { geography, ...rest } = G.resolveGeography(it.geo_input, geo, it.geo_answers);
    if (rest.needs_model) rest.prompt = G.buildModelInput(it.geo_input, geo);
    it = R.next(Object.assign(it, { geography, geo: rest }), ctx);
    if (!it.call) break;
    const a = Object.assign({}, FINE, ai)[it.review.step.replace('_2', '')];
    it = R.answer(Object.assign({}, it, a === 'DOWN' ? { statusCode: 500, body: {} }
      : { statusCode: 200, body: { model: R.MODELS[it.call.model].id, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(a) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } } }), ctx);
  }
  const { geography, geo: g, editorial, article, verification, review } = R.finished(it, {});
  delete g.prompt; delete verification.model;
  return copy({ geography, geo: g, editorial, article, verification, review: { no_answer: review.no_answer } });
}

/** The events a list of files puts on the pages, by the code that builds them. */
const PAGE = `import json, sys
sys.path.insert(0, "tools/site")
import project_events as p
events = p.build(json.load(sys.stdin), "2027-01-08", p.blocking_codes(), p.blocking_codes(blocks=False))[0]["events"]
print(json.dumps(sorted([e["id"], e["publication_zone_id"], e["title"]] for e in events if e["editorial_class"] == "local_interest" and e.get("stato", "verificato") == "verificato" and e.get("pubblicabile", True))))`;

/** The folder, the sheet and the registry, and a run in the order of the hand-off note. */
class World {
  constructor(venues = { 77: known('prati') }) { Object.assign(this, { files: {}, queue: [], archive: [], venues }); }
  doc(id = ID) { return Object.values(this.files).find((d) => d.content_id.startsWith(id)); }
  row(id = ID) { return this.queue.find((r) => r.content_id.startsWith(id)); }
  /** Stage 'row' on these files, and what the workflow does with it. */
  ask(items, now) {
    return q.queueRows({ files: copy(items), queue: copy(this.queue) }, now).map((r) => {
      this.queue = this.queue.filter((x) => !(x.content_id === r.content_id && (r.withdraw || []).includes(x.queued_at)));
      if (r.doc) this.files[r.name] = copy(r.doc);
      if (r.row) this.queue.push(r.row);
      if (r.archive) this.archive.push(r.archive);
      return r;
    });
  }
  collect(over, now, { ai = {}, tuned = false, run = {}, keys = true } = {}) {
    const [s] = c.sourceEvents([raw(over)], Object.assign({ discovery_strategy: 'manual_url_collection', retrieved_at: now, collected_at: NOW }, run)).sources;
    const e = computeEventEnd(s.start_at_utc, s.duration_raw);
    Object.assign(s, { source: { source_hash: computeSourceHash(s) }, event: { end_at_utc: e.end_at_utc, date_precision: e.date_precision }, quality: { reject_reason: e.reject_reason } });
    const name = s.file_names.find((n) => this.files[n]);
    const previous = name && copy(this.files[name]);
    const it = c.claim(Object.assign(s, { previous }), now).action === 'process' ? Object.assign(s, modelled(s, ai, this.venues, now, tuned)) : s;
    const file = c.canonicalEvent(it, Object.assign({ discovery_strategy: 'manual_url_collection', retrieved_at: now, collected_at: NOW }, run), now, previous);
    return this.ask([Object.assign({ name: file.name, doc: file.doc, previous }, keys && { extra: it.extra, geo: it.geo })], now)[0];
  }
  /** staging_C_fusion: its three Code nodes in a row, as n8n runs them, and stage 'row' on what it leaves. */
  merge(now) {
    const names = Object.keys(this.files);
    const from = {
      Elenco: names.map((id) => ({ id, name: `${this.files[id].content_id.replace(/^qn:/, '').replace(/-series$/, '').split(':').join('__')}.json` })),
      Leggi: names.map((n) => ({ data: copy(this.files[n]) })),
    };
    const run = (name, input) => new Function('$input', '$', 'require', 'Buffer', FUSION(name))({ all: () => copy(input).map((json) => ({ json })) }, (n) => ({ all: () => from[n].map((json) => ({ json })) }), require, Buffer);
    from.Attivi = run('Attivi', from.Leggi).map((o) => o.json);
    const after = {};
    for (const { json, binary } of run('Cambiati', run('Fusione', from.Attivi).map((o) => o.json))) after[json.fileId] = JSON.parse(Buffer.from(binary.data.data, 'base64').toString());
    return this.ask(names.map((name) => ({ name, doc: after[name] || this.files[name], previous: this.files[name] })), now);
  }
  /** Stage 'decision' on what a person writes in the row of `id`, and what the workflow does with it. */
  decide(cells, now, id = ID) {
    if (!this.row(id)) return { action: 'no row' };
    Object.assign(this.row(id), cells);
    const [r] = q.decide({ rows: copy(this.queue), files: Object.entries(this.files).map(([name, doc]) => ({ name, doc: copy(doc) })), archived: this.archive, gazetteer, decided_by: 'owner' }, now);
    if (r.doc) this.files[r.name] = copy(r.doc);
    if (r.fix && r.fix.target === 'venue') this.venues = Object.assign({}, this.venues, { [r.fix.key.location_id]: copy(r.fix.set) });
    if (r.archive) this.archive.push(r.archive);
    if (r.close) this.queue = this.queue.filter((x) => !(x.content_id === r.content_id && x.queued_at === r.queued_at));
    return r;
  }
  page() {
    return JSON.parse(execFileSync('python3', ['-c', PAGE], { cwd: path.join(__dirname, '..'), input: JSON.stringify(Object.values(this.files)), encoding: 'utf8' }));
  }
  /** What a reader and the reviewer see: the events on the pages, and the rows. */
  seen() { return [this.page().length, this.queue.length]; }
}
const ZONE = (z, target = 'none') => ({ decision: 'fix_zone', decided_zone: z, fix_target: target });
const edit = (doc, part, more) => Object.assign({}, doc, { [part]: Object.assign({}, doc[part], more) });
/** An event with its row. */
function waiting(over, opts, venues) { const x = new World(venues); x.collect(over, NOW, opts); return x; }
/** Another announcement of the same event, and another place for it. */
const TWIN = { id: '1000000000000002', url: 'https://www.facebook.com/events/1000000000000002/', inputUrl: 'https://www.facebook.com/events/1000000000000002/' };
const TWIN_ID = 'qn:roma:evt:facebook:1000000000000002';
const ELSEWHERE = { location: Object.assign({}, raw().location, { name: 'Circolo Inventato Sede', streetAddress: 'Lungomare Inventato 20' }), address: 'Lungomare Inventato 20, Roma' };
/** The two announcements, published one and the other, and made one by the merge. */
function published() {
  const x = waiting(); x.collect(TWIN, NOW);
  for (const id of [ID, TWIN_ID]) x.decide({ decision: 'publish' }, DAY('01-09'), id);
  x.merge(DAY('01-09')); return x;
}
const NOWHERE = {}; // a registry without the place: the zone is asked to a model, which does not know
/** The same event on the page of its organiser. The channel has no node yet: the file is one of Facebook, adapted. */
function webCopy(x, id, over) {
  const other = waiting(over, { tuned: true });
  const doc = edit(edit(other.doc(), 'source', { type: 'web_page', url: `https://circolo.example/${id}` }), 'pilot', { first_written_at: DAY('01-09') });
  x.files[`${id}.json`] = Object.assign(doc, { content_id: `qn:roma:evt:web:${id}` });
}

console.log('gazetteer.json → review and reject_reasons');
{
  const r = gazetteer.review;
  check('the columns, in order, and the values of the two dropdowns', [q.QUEUE_COLUMNS, q.DECISIONS, q.FIX_TARGETS], [r.queue_columns, r.decision_values, r.fix_target_values]);
  check('what the reviewer writes, and what n8n does', [q.EDITABLE, q.QUEUE_COLUMNS.filter((x) => !q.WRITTEN.includes(x))], [r.editable_columns, [...r.editable_columns, 'decided_at', 'decided_by']]);
  const codes = (test) => gazetteer.reject_reasons.filter(test).map((x) => x.code).sort();
  const place = ['guard', 'lookup', 'validation'];
  check('the codes about the place, of the models, the ones that stop and the ones that flag', [q.GEOGRAPHIC, q.EDITORIAL, q.JUDGEABLE, q.FLAGGING].map((s) => [...s].sort()),
    [codes((x) => place.includes(x.layer)), codes((x) => x.layer === 'editorial'), codes((x) => !place.includes(x.layer) && x.blocks_publication), codes((x) => !x.blocks_publication)]);
  // Where each node writes a flag, or reads one of another, and the names in quotes there.
  const from = { 'canonical-event.js': [/const flags = \[[^;]*;/g, /review_flags: \[[^\n]*/g, /(?:TO_CONFIRM|UNCLEAR) = '[^\n]*/g], 'event-review.js': [/const flags = failed[^;]*;/g],
    'merge-duplicate-events.js': [/MERGE_FLAGS = new Set\([^;]*;/g, /addFlag\([^)]*'\)/g, /review_flags[^\n]*includes\('[^)]*\)/g], 'web-event-identity.js': [/review_flags\.concat\([^)]*\)/g] };
  const signs = Object.entries(from).map(([file, places]) => { const code = fs.readFileSync(path.join(nodes, file), 'utf8'); return places.flatMap((r) => code.match(r) || []).join(' ').match(/(?<=(?<!=== )')[a-z_]+(?=')/g) || []; });
  check('DEC-053: every sign the nodes leave among the flags is one the queue knows', [signs.map((s) => s.length > 0), q.unforeseen({ quality: { review_flags: signs.flat() } })], [[true, true, true, true], []]);
}

console.log('The row');
{
  const x = waiting();
  check('T-coda-riga: today every event has one, with every column in order', x.queue, [{
    content_id: ID, block: 'events', source_channel: 'fb_event', title: FINE.title.title, excerpt: LONG, venue_name: 'Circolo Inventato', location_id: '77', source_id: '500', matched_neighbourhood_id: '',
    when: '2027-02-20', reject_reason: 'editorial_uncertain', editorial_class: 'local_interest', editorial_basis: 'identified_content', ai_zone: '', geo_basis: 'explicit_address',
    source_url: raw().url, queued_at: NOW, decision: '', decided_zone: '', fix_target: '', fix_key: '', fix_note: '', decided_at: '', decided_by: '' }]);
  check('its file waits (CONTRATTI, 7 C)', [x.doc().pilot.review_pending, inReview(x.doc()), x.seen()], [true, true, [0, 1]]);
  const clean = waiting({}, { tuned: true });
  check('the day the filter is calibrated, one the two models pass has none and is on its page', [clean.seen(), clean.doc().pilot.review], [[1, 0], undefined]);
  check('the day is the one in Rome (T17); of a series, the next date', [waiting({ utcStartDate: '2027-02-20T23:30:00Z' }).row().when, waiting(series(['01-05', '01-12', '01-19'])).row('qn').when], ['2027-02-21', '2027-01-12']);
  const out = ['commercial_routine', 'promotion'].map((k) => { const y = waiting({}, { tuned: true, ai: { class: Object.assign({}, FINE.class, { editorial_class: k }) } }); return [y.seen(), y.archive.map((r) => [r.decision, r.editorial_class, r.decided_at, r.decided_by]), y.collect({}, DAY('01-15'), { tuned: true, ai: { class: Object.assign({}, FINE.class, { editorial_class: k }) } }).action, y.archive.length]; });
  check('T-coda-esclusi: routine and promotion go to the archive, once', out, ['commercial_routine', 'promotion'].map((k) => [[0, 0], [['auto_excluded', k, NOW, 'pipeline']], 'settled', 1]));
  const short = { description: 'Letture inventate.' };
  const back = waiting(short, { tuned: true, ai: { class: Object.assign({}, FINE.class, { editorial_class: 'promotion' }) } });
  check('T-coda-esclusi-poi: the exclusion of n8n is no answer of a person: read otherwise, it has its row', [back.seen(), back.collect(short, DAY('01-15'), { tuned: true }).action, back.row() && back.row().reject_reason, back.collect({}, DAY('01-16'), { tuned: true }).action, back.seen()], [[0, 0], 'row', 'no_description', 'none', [1, 0]]);
  const page = waiting({ inputUrl: 'https://www.facebook.com/circoloinventato' }, { run: { discovery_strategy: 'registry_page' } });
  check('DEC-024 point 3: what a page of the registry shows is a list for the owner, not a row', page.seen(), [0, 0]);
  const flags = (flag, more) => { const [r] = q.queueRows({ files: [{ doc: edit(clean.doc(), 'quality', Object.assign({ requires_review: true, review_flags: [flag] }, more)) }], queue: [] }, NOW); return [r.action, r.row && r.row.reject_reason, r.reasons]; };
  check('a doubt of the merge has the code of the enum, a wait of it is no reason', [flags('duplicate_doubt'), flags('merge_deferred', { requires_review: false }), flags('', { review_flags: ['duplicate_doubt', 'merge_deferred'] })], [['row', 'duplicate_suspected', ['duplicate_doubt']], ['none', null, []], ['row', 'duplicate_suspected', ['duplicate_doubt']]]);
  check('a review nobody explains has a row, and so has a code that stops, though nobody asked', [flags('x', { review_flags: [] }), flags('x', { review_flags: [], requires_review: false, reject_reason: 'zone_unknown' })].map((r) => r[2]), [['requires_review'], ['zone_unknown']]);
  const named = (...f) => flags('x', { reject_reason: 'editorial_uncertain', review_flags: f });
  check('DEC-053: a code nobody foresaw is in the row by name, after the one of the enum, and once', [named('zona_inventata'), named('second_verification_date', 'zona_inventata', 'editorial_filter_not_calibrated', 'motivo_inventato'), flags('zona_inventata', { reject_reason: 'outside_rome' }), flags('zona_inventata', { reject_reason: 'zona_inventata' }), flags('zona_inventata'), flags('=zona_inventata')].map((r) => r[1]),
    ['editorial_uncertain, zona_inventata', 'editorial_uncertain, zona_inventata, motivo_inventato', 'outside_rome, zona_inventata', 'zona_inventata', 'zona_inventata', 'zona_inventata']);
  check('what the nodes foresaw is not: the row has the code alone', [waiting({}, { ai: said({ date: 'no', place: 'no' }) }), waiting({}, { ai: { verify: 'DOWN', title: { title: '' } } })].map((y) => [y.doc().quality.review_flags.length > 1, y.row().reject_reason]), Array(2).fill([true, 'editorial_uncertain']));
}
{
  const text = (description, over) => waiting(Object.assign({ description }, over)).row();
  check('T-coda-contatti: no phone and no email, nor the half of one where the text is cut', [text(`Info: 06 1234567, sala@circolo.example. ${LONG}`).excerpt, /\d/.test(text(`${'a'.repeat(190)} 333 1234567 ${LONG}`).excerpt)], [`Info: [telefono], [email]. ${LONG}`, false]);
  check('a date, an hour and a postcode are no phone (geo-resolve.js, the same block)', text(`Il 03/12 06.30 00184 Roma, colazione. ${LONG}`).excerpt.slice(0, 32), 'Il 03/12 06.30 00184 Roma, colaz');
  check('about 200 characters on one line, no character cut in two', [[...text('😀'.repeat(300)).excerpt].length, text(`Prima\n\n  seconda ${LONG}`).excerpt.slice(0, 13)], [201, 'Prima seconda']);
  const x = waiting();
  const cells = (doc, geo) => q.queueRows({ files: [{ doc, geo }], queue: [] }, NOW)[0].row;
  check('text of others, or of a model, is never a formula, and no link but of the web', [text(`=IMPORTXML("https://x.example") ${LONG}`).excerpt[0], cells(edit(x.doc(), 'article', { title: '+1 =SUM(A1)' }), { ai_zone: '=A1' }), cells(edit(x.doc(), 'source', { url: 'javascript:x' }))].map((r) => (r.title ? [r.title, r.ai_zone, r.source_url === ''] : r)),
    ['I', ['1 =SUM(A1)', 'A1', false], [FINE.title.title, '', true]]);
  const web = cells(edit(x.doc(), 'source', { type: 'web_page', url: 'https://WWW.Circolo.example/eventi/1' }));
  check('an event of a web page: its channel and the host of the site (CONTRATTI, 2)', [web.source_channel, web.source_id], ['web_event', 'circolo.example']);
  // canonical-event.js gives the file without `extra` and `geo`: the keys are the ones of the place they came with.
  x.collect(at({ id: '99', name: 'Altro Posto' }), DAY('01-15'), { keys: false });
  check('T-coda-chiavi: another place never goes with the key of the old one', [x.row().venue_name, x.row().location_id, x.row().source_id, x.decide(ZONE('ostia', 'venue'), DAY('01-16')).why], ['Altro Posto', '', '500', 'fix_target: venue needs the location_id of the row, which is empty']);
  const moved = waiting(); const key = ['location_id', 'matched_neighbourhood_id', 'source_id'];
  Object.assign(moved.doc().pilot.queue_keys, { matched_neighbourhood_id: 'x' }); webCopy(moved, 'b', ELSEWHERE); moved.decide({ decision: 'publish' }, DAY('01-09')); moved.merge(DAY('01-10'));
  const [there] = moved.queue; moved.decide(ZONE('ostia'), DAY('01-11')); moved.merge(DAY('01-11')); moved.collect({}, DAY('01-12'), { ai: said({ date: 'no' }) });
  check('nor does a place that came from another copy, when a person has decided the zone too', [there, moved.row()].map((r) => [r.venue_name, ...key.map((k) => r[k])]), Array(2).fill(['Circolo Inventato Sede', '', '', '500']));
}

console.log('Never a second row, and none that asks what is over');
{
  const x = waiting();
  const first = x.row().queued_at;
  check('T-coda-una-riga: collected again, the row is the same and the title is the new one', [x.collect({}, DAY('01-15'), { ai: { title: { title: 'Una serata con Anna Verdi al circolo' } } }).action, x.queue.length, x.row().queued_at === first, x.doc().article.title], ['waiting', 1, true, 'Una serata con Anna Verdi al circolo']);
  check('a new reason, another date: the row nobody touched leaves its place to one that says so', [x.collect({}, DAY('01-16'), { ai: said({ date: 'no' }) }), x.collect({ utcStartDate: DAY('02-21', '18') }, DAY('01-17'))].map((r) => [r.action, r.withdraw.length, r.row.when]).concat(x.queue.length), [['row', 1, '2027-02-20'], ['row', 1, '2027-02-21'], 1]);
  const copyOf = waiting();
  copyOf.queue.push(Object.assign({}, copyOf.row(), { queued_at: DAY('01-07') }));
  check('a twin the file does not know goes away', [copyOf.collect({}, DAY('01-15')).action, copyOf.queue.map((r) => r.queued_at)], ['waiting', [NOW]]);
  const lost = waiting(); lost.queue = [];
  check('a file saved whose row was never written gets one', [lost.collect({}, DAY('01-15')).action, lost.queue.length], ['row', 1]);
  const old = waiting();
  check('T-coda-passata: the row of an event that is over, or cancelled, goes away', [old.ask([{ name: 'x', doc: old.doc() }], DAY('02-21'))[0].action, old.queue.length, ((y) => [y.collect({ isCanceled: true }, DAY('01-15')).action, y.queue.length])(waiting())], ['none', 0, ['none', 0]]);
  const written = waiting(); Object.assign(written.row(), { fix_note: 'da sentire' });
  check('nor of one cancelled meanwhile, and the decision still finds it', ((y) => { Object.assign(y.row(), { decision: 'discard' }); return [y.collect({ isCanceled: true }, DAY('01-15')).action, y.decide({}, DAY('01-16')).action, y.doc().lifecycle.status]; })(waiting()), ['waiting', 'applied', 'discarded']);
  check('but never one a person has written on', [written.collect({ utcStartDate: DAY('02-21', '18') }, DAY('01-15')).action, written.queue.length, written.doc().pilot.review_pending], ['waiting', 1, true]);
  const note = waiting({ imageUrl: null }, { tuned: true }); Object.assign(note.row(), { fix_note: 'cercare una foto' });
  check('T-coda-nota: a note alone holds the row and not the event', [note.collect({}, DAY('01-15'), { tuned: true }).action, note.doc().pilot.review_pending, note.seen(), note.decide({ decision: 'discard' }, DAY('01-16')).action], ['waiting', undefined, [1, 1], 'applied']);
  const it = { doc: waiting().doc() };
  const rows = (queue) => () => q.queueRows({ files: [it], queue }, NOW);
  throws('a tab that could not be read is not an empty one', rows([{ error: 'timeout' }]), /could not be read/);
  throws('nor is a tab that is not there', rows(undefined), /queue/);
  throws('nor one that lost its content_id', rows([{ content_id: '', title: 'x' }]), /content_id/);
  check('the empty item of an empty tab is', rows([{}])()[0].action, 'row');
  const mixed = q.queueRows({ files: [it, Object.assign({}, it, { doc: Object.assign({}, it.doc, { content_id: 'z' }) }), it, { doc: Object.assign(edit(it.doc, 'source', { type: 'constructor' }), { content_id: 'y' }) }, { doc: Object.assign({}, it.doc, { content_id: 'x', stream: 'news' }) }, { error: 'x' }], queue: [] }, NOW);
  check('T15: what cannot have a row says so and does not stop the others', [mixed.map((r) => r.action), mixed[3].why, mixed[4].why], [['failed', 'row', 'failed', 'failed', 'failed', 'failed'], 'no queue for "events", "constructor"', 'no queue for "news", "facebook_event"']);
}

console.log('The verdicts are always the ones of the last collection');
{
  const picture = { imageUrl: null };
  const x = waiting(picture, { tuned: true });
  check('without an image it is on the page, and in the queue (DEC-053), and holds no group', [x.seen(), x.row().reject_reason, inReview(x.doc())], [[1, 1], 'no_image', false]);
  x.collect(picture, DAY('01-15'), { tuned: true, ai: said({ sensitive: 'yes', valid: 'no' }) });
  check('T-coda-no: a «no» of the second model takes it off the page and says why', [x.seen(), x.row().reject_reason, x.doc().pilot.review.reasons.filter((r) => /_(valid|sensitive)$/.test(r))], [[0, 1], 'editorial_uncertain', ['second_verification_valid', 'second_verification_sensitive']]);
  for (const [name, bad] of [['the second verification that did not answer', { verify: 'DOWN' }], ['a title that was missing', { title: { title: '' } }]]) {
    const y = waiting({}, { tuned: true, ai: bad });
    const before = y.seen();
    check(`T-coda-guasto: ${name} is no life sentence`, [before, y.collect({}, DAY('01-15'), { tuned: true }).action, y.seen()], [[0, 1], 'none', [1, 0]]);
  }
  const day = waiting();
  const skipped = waiting(); skipped.decide({ decision: 'skip' }, DAY('01-10'));
  check('T-coda-taratura: the day the filter is calibrated, what waited comes out, skipped or not', [day, skipped].map((y) => [y.seen(), y.collect({}, DAY('02-01'), { tuned: true }).action, y.seen()]), [[[0, 1], 'none', [1, 0]], [[0, 0], 'settled', [1, 0]]]);
  const s = waiting(Object.assign(series(['01-12', '01-19']), { isCanceled: true }), { tuned: true });
  s.decide({ decision: 'publish' }, DAY('01-09'), 'qn');
  const on = s.seen();
  s.collect(Object.assign(series(['03-01', '03-08']), { id: child('01-12').id }), DAY('01-10'), { tuned: true, ai: said({ date: 'no', valid: 'no' }) });
  check('T-coda-serie: published once, with other dates the second model says no to, it is off and asked', [on, s.seen()], [[1, 0], [0, 1]]);
}

console.log('publish');
{
  const x = waiting();
  const before = copy(x.doc());
  const row = copy(x.row());
  const r = x.decide({ decision: 'publish', fix_note: 'nota' }, DAY('01-10'));
  check('T-coda-publish: what only the filter stops, a person publishes (DEC-049, point 5)', [r.action, x.page(), x.doc().pilot.verifica.stato, inReview(x.doc())], ['applied', [[ID, 'prati', FINE.title.title]], 'verificato', false]);
  check('the row goes to the archive, with who and when', [x.queue, x.archive], [[], [Object.assign({}, row, { decision: 'publish', fix_note: 'nota', decided_at: DAY('01-10'), decided_by: 'owner' })]]);
  check('nothing else of the file changes', ['article', 'event', 'source', 'geography', 'lifecycle', 'media', 'publication'].filter((k) => JSON.stringify(x.doc()[k]) !== JSON.stringify(before[k])), []);
  const other = { title: { title: 'Una serata con Anna Verdi al circolo' } };
  check('T-coda-tiene: collected again it stays, with the title of now, and nobody is asked', [x.collect({}, DAY('01-15'), { ai: other }).action, x.page()[0][2], x.merge(DAY('01-15'))[0].action, x.seen()], ['settled', other.title.title, 'settled', [1, 0]]);
  check('an image or a class of the models is no new question, a «no» of the second model is', [x.collect({ imageUrl: null }, DAY('01-16'), { tuned: true }), x.collect({}, DAY('01-17'), { ai: { class: Object.assign({}, FINE.class, { editorial_class: 'uncertain' }) } }), x.collect({}, DAY('01-18'), { ai: said({ place: 'no' }) })].map((y) => y.action), ['settled', 'settled', 'row']);
  check('and it is off the page; when the second model takes it back it is out again, and nobody is asked', [x.seen(), x.collect({}, DAY('01-19')).action, x.seen()], [[0, 1], 'settled', [1, 0]]);
  x.collect({}, DAY('01-20'), { ai: said({ place: 'no' }) }); x.decide({ decision: 'skip' }, DAY('01-21'));
  check('a skip on that «no» leaves it off, and is not asked twice', [x.collect({}, DAY('01-22'), { ai: said({ place: 'no' }) }).action, x.seen()], ['settled', [0, 0]]);
  check('T-coda-skip-dopo: nor does it undo the publish of before', [x.collect({}, DAY('01-23')).action, x.seen()], ['settled', [1, 0]]);
  const price = { ticketsInfo: { price: '15 EUR' } };
  const changed = waiting(); changed.decide({ decision: 'publish' }, DAY('01-10'));
  check('T-coda-cambia: another price is another event, asked until a person answers', [changed.collect(price, DAY('01-15')).action, changed.collect(price, DAY('01-16')).action, changed.seen()], ['row', 'waiting', [0, 1]]);
  const lost = new World(); const out = waiting(); out.decide({ decision: 'publish' }, DAY('01-10'));
  check('DEC-042: a verification that went away is not covered by the publish of before', lost.ask([{ name: 'x', doc: edit(edit(out.doc(), 'quality', { requires_review: true, reject_reason: 'editorial_uncertain' }), 'pilot', { verifica: {} }) }], DAY('01-11')).map((r) => [r.action, r.doc.pilot.review_pending])[0], ['row', true]);
  const promo = waiting({ imageUrl: null }, { tuned: true }); promo.decide({ decision: 'publish' }, DAY('01-10'));
  check('the filter does not send to the archive what a person published', [promo.doc().quality.reject_reason, promo.collect({ imageUrl: null }, DAY('01-15'), { tuned: true, ai: { class: Object.assign({}, FINE.class, { editorial_class: 'promotion' }) } }).action], ['no_image', 'row']);
  const no = (over, opts, venues) => { const y = waiting(over, opts, venues); const a = y.decide({ decision: 'publish' }, DAY('01-10')); return [a.action, a.why, a.doc || a.archive, y.queue.length]; };
  const refused = (why) => ['refused', `publish: ${why}`, null, 1];
  check('DEC-042: a «no» or a doubt of the second model stops it, and so does no answer or no title', [no({}, { ai: said({ date: 'unsure' }) }), no({}, { ai: said({ editorial_class: 'uncertain' }) }), no({}, { ai: { verify: 'DOWN' } }), no({}, { ai: { title: { title: '' } } })],
    [...Array(3).fill(refused('the second verification has not passed (DEC-042)')), refused('it has no title of ours')]);
  check('a code about the place needs a zone', no({}, {}, NOWHERE), refused('the place is not settled (venue_unresolved), it needs fix_zone'));
  const on = (part, more) => { const y = waiting(); Object.assign(y.files, { [Object.keys(y.files)[0]]: edit(y.doc(), part, more) }); return y.decide({ decision: 'publish' }, DAY('01-10')).why; };
  check('DEC-102 and DEC-025: nor what waits for the owner, a copy, a code nobody knows', [on('pilot', { da_approvare: true }), on('source', { discovery_strategy: 'registry_page' }), on('pilot', { duplicate_of: 'x' })].map((y) => y.slice(0, 24)).concat(on('quality', { reject_reason: 'inventato' })),
    ['publish: found on a page', 'publish: found on a page', 'publish: it is a copy of', 'a reason the row did not have, or now about something else: inventato']);
  const born = (part, more) => { const y = new World(); y.ask([{ name: 'x', doc: edit(waiting().doc(), part, more) }], NOW); return y.decide({ decision: 'publish' }, DAY('01-10')).why; };
  check('nor what has no zone, or one of another place, nor a verification that says only what the filter is', [born('pilot', { geo_recompute: {} }), born('geography', { publication_zone_id: null, geo_level: null }), born('quality', { reject_reason: 'centroid_detected' }), born('pilot', { verifica: { passed: false, flags: ['editorial_filter_not_calibrated'] } })].map((y) => y.slice(9, 42)),
    [...Array(3).fill('the place is not settled (editori'), 'the second verification has not p'].map((y, i) => (i === 2 ? 'the place is not settled (centroi' : y)));
  // What canonical-event.js leaves of a code nobody foresaw: the doubt, and the name among the flags.
  const NAMED = { requires_review: true, reject_reason: 'editorial_uncertain', review_flags: ['editorial_filter_not_calibrated', 'zona_inventata'] };
  const odd = () => { const y = new World(); y.ask([{ name: Object.keys(waiting().files)[0], doc: edit(waiting().doc(), 'quality', NAMED) }], NOW); return y; };
  const stuck = odd(); const no1 = stuck.decide({ decision: 'publish' }, DAY('01-10'));
  const WHY = 'publish: "zona_inventata": neither a code of the gazetteer nor a sign of the nodes (DEC-053)';
  check('T-coda-ignoto, DEC-053: on a code nobody foresaw publish is refused by name, and nothing changes', [no1.action, no1.why, no1.doc, stuck.seen(), stuck.row().reject_reason, ...[[], ['inventato']].map((f) => born('quality', { reject_reason: 'inventato', review_flags: f }))], ['refused', WHY, null, [0, 1], 'editorial_uncertain, zona_inventata', ...Array(2).fill(WHY.replace('zona_inventata', 'inventato'))]);
  check('discard and skip are applied, and the row is not asked twice', ['discard', 'skip'].map((d) => { const y = odd(); return [y.decide({ decision: d }, DAY('01-10')).action, y.ask([{ name: Object.keys(y.files)[0], doc: y.doc() }], DAY('01-11'))[0].action, y.seen()]; }), [['applied', 'none', [0, 0]], ['applied', 'settled', [0, 0]]]);
  const placed = odd(); placed.decide(ZONE('ostia'), DAY('01-10')); placed.ask([{ name: Object.keys(placed.files)[0], doc: placed.doc() }], DAY('01-11'));
  check('a zone is no answer to it: the row says it again, and publish is refused still', [placed.seen(), placed.row().reject_reason, placed.decide({ decision: 'publish' }, DAY('01-12')).why], [[0, 1], 'editorial_uncertain, zona_inventata', WHY]);
  stuck.queue.forEach((r) => Object.assign(r, { decision: '' }));
  const noted = odd(); noted.row().fix_note = 'nota';
  const again = [stuck, noted].map((y) => [y.collect({}, DAY('01-15')).action, y.queue.map((r) => [r.reject_reason, r.queued_at]), y.collect({}, DAY('01-16')).action]);
  check('read again without it, the row is written again as the one of every day, once; one with a note stays as it is', again, [['row', [['editorial_uncertain', DAY('01-15')]], 'waiting'], ['waiting', [['editorial_uncertain, zona_inventata', NOW]], 'waiting']]);
  const moved = waiting(); const place = (geo) => moved.ask([{ name: Object.keys(moved.files)[0], doc: edit(moved.doc(), 'pilot', { geo_recompute: geo }) }], DAY('01-15'))[0].action;
  check('a reason of every day that is over does not write the row again', [place({}), place(null), moved.queue.length], ['row', 'waiting', 1]);
  check('and publish lets it out, from either row', [stuck, noted].map((y) => [y.decide({ decision: 'publish' }, DAY('01-16')).action, y.seen()]), Array(2).fill(['applied', [1, 0]]));
  // Discarded on the row of an earlier reading, it comes back in the queue as it is now.
  const back = waiting(); const oldRow = copy(back.row());
  back.ask([{ name: Object.keys(back.files)[0], doc: edit(edit(back.doc(), 'event', { price_text: '15 EUR' }), 'quality', NAMED) }], DAY('01-09')); back.queue = [oldRow];
  const thrown = back.decide({ decision: 'discard' }, DAY('01-10')).action; back.ask([{ name: Object.keys(back.files)[0], doc: back.doc() }], DAY('01-11'));
  check('nor does a publish bring back a discarded one that has it', [thrown, back.doc().pilot.review.reasons.includes('changed_before_discard'), back.row().reject_reason, back.decide({ decision: 'publish' }, DAY('01-12')).why, back.doc().lifecycle.status, back.seen()], ['applied', true, 'editorial_uncertain, zona_inventata', WHY, 'discarded', [0, 1]]);
  const late = stuck.ask([{ name: Object.keys(stuck.files)[0], doc: edit(stuck.doc(), 'quality', NAMED) }], DAY('01-17'))[0].action;
  check('found after the publish, it takes the event off the page and is asked', [late, stuck.seen(), stuck.row().reject_reason, stuck.decide({ decision: 'publish' }, DAY('01-18')).why], ['row', [0, 1], 'editorial_uncertain, zona_inventata', WHY]);
  check('an event online has no zone and can', waiting({ isOnline: true, location: null, address: null }).decide({ decision: 'publish' }, DAY('01-10')).action, 'applied');
  // An exhibition Facebook gives by its first and its last day (DEC-057).
  const exhibition = (description) => Object.assign(series(['01-12', '03-08'], '08'), { description });
  const PERIOD = exhibition("Mostra inventata, dal 12 gennaio all'8 marzo, aperta a tutti nella sede.");
  const show = waiting(exhibition("Dal 12 gennaio all'8 marzo. Chiuso, riapre ogni domenica. Mostra inventata, aperta a tutti."));
  check('T-coda-mostra: dates nobody could read have a row, no publish that would change nothing, and stay off', [show.doc('qn').quality.review_flags.includes('period_or_repeats_unclear'), show.queue.map((y) => y.when), show.decide({ decision: 'publish' }, DAY('01-10'), 'qn').why, show.seen()], [true, ['2027-01-12'], 'publish: its dates are not settled: a period or repeats', [0, 1]]);
  check('nor one that has only the mark', born('quality', { requires_review: true, reject_reason: 'editorial_uncertain', review_flags: ['period_or_repeats_unclear'] }), 'publish: its dates are not settled: a period or repeats');
  const period = waiting(PERIOD);
  check('T-coda-mostra-periodo: a person publishes one that is a period, and it stays out when read again', [period.doc('qn').series, period.decide({ decision: 'publish' }, DAY('01-10'), 'qn').action, period.seen(), period.collect(PERIOD, DAY('01-11')).action, period.seen()], [null, 'applied', [1, 0], 'settled', [1, 0]]);
  const written = (quality, stato) => { const y = new World(); const file = edit(waiting(PERIOD, { tuned: true }).doc('qn'), 'quality', quality); file.pilot.verifica.stato = stato; return [y, y.ask([{ name: 'x', doc: file }], NOW)[0].action, y.seen()]; };
  const [old, ...asked] = written({ requires_review: true, reject_reason: 'editorial_uncertain', review_flags: ['period_to_confirm'] }, 'bozza non verificata');
  check('a file of before the decision, with the mark of then: its row, and publish lets it out', [asked, old.decide({ decision: 'publish' }, DAY('01-10'), 'qn').action, old.seen()], [['row', [0, 1]], 'applied', [1, 0]]);
  check('a file of after it: on the page, and nobody is asked', written({ requires_review: false, reject_reason: null, review_flags: [] }, 'verificato').slice(1), ['none', [1, 0]]);
  const conflict = waiting(); conflict.decide({ decision: 'publish' }, DAY('01-10'));
  const asks = conflict.ask([{ name: Object.keys(conflict.files)[0], doc: edit(conflict.doc(), 'quality', { requires_review: true, review_flags: ['geo_conflict'] }) }], DAY('01-11'))[0].action;
  check('a publish is no answer on the place: a conflict found later is asked', [asks, conflict.seen()], ['row', [0, 1]]);
  const ended = waiting().decide({ decision: 'publish' }, DAY('02-21'));
  check('T-coda-tardi: over, it is not published, and the row leaves without «decided_at»', [ended.action, ended.why, ended.archive.decided_at, ended.archive.decided_by, ended.close], ['superseded', 'publish: it is over', '', '', true]);
  const reopened = waiting(); Object.assign(reopened.row(), { decision: 'discard' }); reopened.collect({ ticketsInfo: { price: '15 EUR' } }, DAY('01-14')); reopened.decide({}, DAY('01-15')); reopened.merge(DAY('01-15'));
  check('nor is one a person had discarded', [reopened.queue.length, reopened.decide({ decision: 'publish' }, DAY('02-21')).action, reopened.doc().lifecycle.status], [1, 'superseded', 'discarded']);
}

console.log('fix_zone');
{
  const x = waiting({}, { tuned: true }, NOWHERE);
  const r = x.decide(ZONE('Ostia', 'venue'), DAY('01-10'));
  const g = x.doc().geography;
  check('T-coda-zona: the zone of a person, with its Municipio', [r.archive.title, r.action, g.publication_zone_id, g.neighbourhood_id, g.municipality_code, g.geo_level, g.geo_verification_status, g.human_verified_at, g.human_verified_by, g.geo_basis, g.is_rome], ['Letture con Anna Verdi', 'applied', 'ostia', null, 'X', 'zone', 'human_verified', DAY('01-10'), 'owner', 'inferred', true]);
  check('what the registry has to learn, with its key, in its own fields', [r.fix, Object.keys(r.fix.set).filter((k) => !(k in require('../venue-registry/venues.json').record_schema))], [{ target: 'venue', by_hand: false, key: { location_id: '77' },
    set: { publication_zone_id: 'ostia', name: 'Circolo Inventato', neighbourhood_id: null, human_verified: true, verified_by: 'owner', verified_at: DAY('01-10'), status: 'resolved', source: 'human_review' } }, []]);
  check('T-coda-zona-esce: the models had not been asked; the next collection asks them, and it is on its page', [x.doc().quality.reject_reason, x.doc().quality.requires_review, x.seen(), x.merge(DAY('01-10'))[0].action, x.collect({}, DAY('01-15'), { tuned: true }).action, x.page().map((e) => e[1]), x.queue.length], ['editorial_uncertain', true, [0, 0], 'row', 'settled', ['ostia'], 0]);
  // DEC-054: a zone in more than one Municipio. `was` is the zone the file had: its Municipio may come from there.
  const born = waiting().doc();
  const told = (y) => { const { geography: z, quality } = y.doc(); return [z.municipality_code, z.municipality_candidates, quality.warnings.includes('municipality_undetermined')]; };
  const from = (had, zone, was = null) => { const y = new World(); y.ask([{ name: 'x', doc: edit(born, 'geography', { municipality_code: had, publication_zone_id: was }) }], NOW); y.decide(ZONE(zone), DAY('01-10')); return y; };
  const OPEN = [null, ['VII', 'VIII'], true];
  check('T-coda-municipio: without a zone the one of the file is of the source, and stays if the zone lies in it; else none and the ones it may be', ['VII', 'VIII', 'I', null].map((had) => told(from(had, 'appia-antica'))), [['VII', undefined, false], ['VIII', undefined, false], OPEN, OPEN]);
  check('the one of a zone the person corrects is no datum, even if the new zone lies in it', [['V', 'tuscolano-quadraro', 'alessandrino'], ['VII', 'appia-antica', 'appio-latino'], ['IX', 'eur', 'castel-di-leva']].map((y) => told(from(...y))), [[null, ['V', 'VII'], true], OPEN, [null, ['IX', 'VIII'], true]]);
  check('it stays when the person says the same zone', told(from('VIII', 'appia-antica', 'appia-antica')), ['VIII', undefined, false]);
  const moved = from('I', 'appia-antica'); moved.merge(DAY('01-11')); const open = told(moved); moved.decide(ZONE('eur'), DAY('01-12')); moved.merge(DAY('01-13')); const next = told(moved); moved.decide(ZONE('ostia'), DAY('01-14'));
  check('then another zone, and one in a Municipio only: nothing is left of the zone before', [open, next, told(moved), moved.doc().quality.warnings], [OPEN, [null, ['IX', 'VIII'], true], ['X', undefined, false], born.quality.warnings]);
  const pagesOf = gazetteer.publication_zones.filter((z) => z.is_page);
  check('every page of the gazetteer', pagesOf.filter((z) => JSON.stringify(told(from(null, z.publication_zone_id))) !== JSON.stringify(z.spans_municipalities ? [null, z.spans_municipalities.split(';'), true] : [z.primary_municipality, undefined, false])).map((z) => z.publication_zone_id), []);
  const kept = waiting({}, { tuned: true }, NOWHERE); kept.decide(ZONE('appia-antica', 'venue'), DAY('01-10'));
  check('the next collection asks nobody and chooses none', [kept.collect({}, DAY('01-15'), { tuned: true }).action, kept.page().map((e) => e[1]), kept.doc().geography.municipality_code], ['settled', ['appia-antica'], null]);
  const today = waiting({}, {}, NOWHERE);
  today.decide(ZONE('ostia', 'venue'), DAY('01-10')); today.collect({}, DAY('01-15'));
  const asked = [today.row().reject_reason, today.doc().quality.review_flags.includes('editorial_filter_not_calibrated')];
  today.decide({ decision: 'publish' }, DAY('01-16'));
  check('today it is asked again for the filter, and then it is', [asked, today.page().map((e) => e[1])], [['editorial_uncertain', true], ['ostia']]);
  const wrong = waiting({}, { tuned: true, ai: said({ zone: 'no' }) }, { 77: Object.assign(known('prati'), { neighbourhood_id: gazetteer.neighbourhoods.find((n) => n.publication_zone_id === 'prati').neighbourhood_id }) });
  wrong.decide(ZONE('ostia', 'venue'), DAY('01-10'));
  check('PROVISIONAL: the zone answers the zone only; the «no» of the second model stays until it is asked again', [wrong.doc().geography.neighbourhood_id, wrong.seen(), wrong.doc().quality.reject_reason, wrong.collect({}, DAY('01-15'), { tuned: true }).action, wrong.page().map((e) => e[1])], [null, [0, 0], 'editorial_uncertain', 'settled', ['ostia']]);
  const draft = waiting({}, { tuned: true }, NOWHERE); draft.decide(ZONE('ostia', 'venue'), DAY('01-10')); draft.collect({}, DAY('01-15'), { tuned: true });
  const file = edit(copy(draft.doc()), 'quality', { requires_review: false, reject_reason: null, review_flags: [] }); file.pilot.verifica.stato = 'bozza non verificata';
  check('nor does it make a verified event of a draft nobody asks about', [draft.seen(), draft.ask([{ name: Object.keys(draft.files)[0], doc: file }], DAY('01-16'))[0].action, draft.doc().pilot.verifica.stato, draft.seen()], [[1, 0], 'settled', 'bozza non verificata', [0, 0]]);
  const doubt = edit(draft.doc(), 'quality', { requires_review: true, reject_reason: 'editorial_uncertain' });
  check('nor is it an answer on a doubt of the filter, alone as it may be', [draft.ask([{ name: Object.keys(draft.files)[0], doc: doubt }], DAY('01-17'))[0].action, draft.seen()], ['row', [0, 1]]);
  // The machine keeps finding the old zone at every collection.
  const twice = waiting();
  twice.decide(ZONE('ostia'), DAY('01-10')); twice.merge(DAY('01-11')); twice.decide({ decision: 'publish' }, DAY('01-12'));
  const poor = waiting({ imageUrl: null }, { tuned: true }); poor.decide(ZONE('ostia'), DAY('01-10'));
  check('a missing image stays written, and stops nothing', [poor.doc().quality.reject_reason, poor.doc().quality.requires_review, poor.seen()], ['no_image', false, [1, 0]]);
  const later = waiting(); later.decide(ZONE('ostia'), DAY('01-10')); later.collect({}, DAY('01-11')); later.decide({ decision: 'skip' }, DAY('01-12'));
  check('a zone, then a skip: off, and out by itself the day the filter is calibrated', [later.collect({}, DAY('01-13')).action, later.seen(), later.doc().quality.requires_review, later.collect({}, DAY('02-01'), { tuned: true }).action, later.page().map((e) => e[1])], ['settled', [0, 0], true, 'settled', ['ostia']]);
  check('T-coda-zona-tiene: the zone holds, with a publish after it or without an image, and nobody is asked again', [[twice, {}, {}], [poor, { imageUrl: null }, { tuned: true }]].map(([y, over, opts]) => [y.collect(over, DAY('01-15'), opts).action, y.doc().geography.geo_conflict, y.page().map((e) => e[1]), y.queue.length]), Array(2).fill(['settled', true, ['ostia'], 0]));
  const again = waiting(); again.decide({ decision: 'publish' }, DAY('01-10')); again.collect({}, DAY('01-11'), { ai: said({ zone: 'no' }) }); again.decide(ZONE('ostia'), DAY('01-12'));
  check('a zone put right on a published event leaves it published', [again.collect({}, DAY('01-15')).action, again.page().map((e) => e[1])], ['settled', ['ostia']]);
  const price = waiting({}, {}, NOWHERE); Object.assign(price.row(), ZONE('ostia', 'venue')); price.collect({ ticketsInfo: { price: '15 EUR' } }, DAY('01-15'));
  const late = price.decide({}, DAY('01-16'));
  check('on an event that changed it is not applied, but the place is learned', [late.action, late.fix.key, late.archive.decided_at], ['superseded', { location_id: '77' }, '']);
  const other = waiting({}, {}, NOWHERE); Object.assign(other.row(), ZONE('ostia')); other.files[Object.keys(other.files)[0]] = edit(other.doc(), 'quality', { reject_reason: 'ambiguous_alias' });
  check('another code about the place does not waste it, nor a new doubt, which is asked after', [other.decide({}, DAY('01-10')).action, ...['fix_zone', 'discard'].map((d) => { const y = waiting(); y.files[Object.keys(y.files)[0]] = edit(y.doc(), 'quality', { review_flags: ['x'] }); return y.decide(d === 'discard' ? { decision: d } : ZONE('ostia'), DAY('01-10')).action; })], ['applied', 'applied', 'applied']);
  const over = waiting({}, {}, NOWHERE).decide(ZONE('ostia', 'venue'), DAY('02-21'));
  check('over, the place is learned all the same and the event stays in', [over.action, over.fix.key, over.doc.quality.reject_reason], ['applied', { location_id: '77' }, 'venue_unresolved']);
}

console.log('discard and skip');
{
  const x = waiting();
  const r = x.decide({ decision: 'discard' }, DAY('01-10'));
  check('T-coda-scarta: off, not deleted, and no collection brings it back', [r.action, x.doc().lifecycle.status, x.collect({}, DAY('01-15'), { tuned: true }).action, x.seen(), x.doc().pilot.review.decision], ['applied', 'discarded', 'none', [0, 0], 'discard']);
  // The announcement changes while the row, written on, waits for the run.
  const late = (then, tuned = true) => { const y = waiting({}, { tuned: true, ai: said({ date: 'no' }) }); Object.assign(y.row(), { decision: 'discard' }); y.collect({ ticketsInfo: { price: '15 EUR' } }, DAY('01-15'), { tuned }); const a = y.decide({}, DAY('01-16')); const [b] = y.merge(DAY('01-16')); const seen = y.seen(); if (then) y.decide(then, DAY('01-17')); const now = y.page().length; y.merge(DAY('01-17')); return [a.action, b.action, b.reasons, seen, y.seen(), now]; };
  check('T-coda-scarta-tardi: on an event that changed it holds, and the event as it is now is asked', late(), ['applied', 'row', ['changed_before_discard'], [0, 1], [0, 1], 0]);
  check('a second discard ends it, a publish waits for a new reading, a zone is no answer', [late({ decision: 'discard' }), late({ decision: 'publish' }, false), late(ZONE('ostia'))].map((y) => y.slice(4)), [[[0, 0], 0], [[0, 0], 0], [[0, 1], 0]]);
  // Nobody reads a discarded event again: its file is the one of that day, whatever happened since.
  const revived = (then, first, last, tuned = false) => {
    const y = waiting({}, { tuned }); if (tuned) y.ask([{ name: Object.keys(y.files)[0], doc: edit(y.doc(), 'quality', { requires_review: true, review_flags: ['duplicate_doubt'] }) }], NOW);
    Object.assign(y.row(), { decision: 'discard' }); y.collect({ ticketsInfo: { price: '15 EUR' } }, DAY('01-15'), { ai: first, tuned }); y.decide({}, DAY('01-16')); y.merge(DAY('01-16'));
    y.collect(then, DAY('01-17'), { ai: last, tuned });
    const a = y.decide({ decision: 'publish' }, DAY('01-18')).action; const old = [y.page().length, y.doc().pilot.review_pending]; y.merge(DAY('01-18'));
    const still = [y.page().length, y.doc().lifecycle.status, y.doc().pilot.review_pending, y.doc().quality.reject_reason];
    const b = y.collect(then, DAY('01-22'), { ai: last, tuned }).action; y.merge(DAY('01-22'));
    if (y.row() && last) y.decide({ decision: 'skip' }, DAY('01-23'));
    return [a, old, ...still, b, y.page().map((e) => e[0]), y.queue.map((r) => r.when), ...(last ? [y.collect(then, DAY('01-29'), { ai: last, tuned }).action] : [])];
  };
  const same = { ticketsInfo: { price: '15 EUR' } };
  const off = ['applied', [0, true], 0, 'active', true, 'editorial_uncertain'];
  check('T-coda-ripensa: brought back, it is on the page only when the next collection has read it', [revived(same), revived(same, undefined, undefined, true)], Array(2).fill([...off, 'settled', [ID], []]));
  check('cancelled meanwhile, it never is; moved, the row of the new day asks', [revived({ ...same, isCanceled: true }), revived({ ...same, utcStartDate: DAY('03-20', '18') })], [[...off, 'none', [], []], [...off, 'row', [], ['2027-03-20']]]);
  check('a «no» of the reading of that day does not hold it, one of the new reading does, and a skip on it is one answer', [revived(same, said({ date: 'no' })), revived(same, said({ date: 'no' }), said({ date: 'no' }))], [[...off, 'settled', [ID], []], [...off, 'row', [], [], 'settled']]);
  const both = waiting(); Object.assign(both.row(), { decision: 'discard' }); both.collect({ ticketsInfo: { price: '15 EUR' } }, DAY('01-14')); both.collect({ isCanceled: true, ticketsInfo: { price: '15 EUR' } }, DAY('01-15')); both.decide({}, DAY('01-16'));
  check('changed and cancelled, there is nothing left to ask', [both.doc().lifecycle.status, both.merge(DAY('01-16'))[0].action], ['discarded', 'none']);
  // The run read the sheet, the person wrote on the row, and the run went on: the file has forgotten that row.
  const race = (next, more) => { const y = waiting({}, { tuned: true, ai: said({ date: 'no' }) }); const row = Object.assign(copy(y.row()), { decision: 'discard' }); y.collect({}, DAY('01-15'), next); y.queue = [row, ...y.queue]; if (more) more(y, row); const a = y.decide({}, DAY('01-16')); y.merge(DAY('01-16')); return [a.action, a.archive && a.archive.decided_at, y.page().length, y.queue.map((r) => r.queued_at)]; };
  const asks = [DAY('01-16')];
  check('T-coda-scarta-corsa: a discard written while the run took the row away, or gave another one, is applied', [race({ tuned: true }), race({ tuned: true, ai: said({ place: 'no' }) })], Array(2).fill(['applied', DAY('01-16'), 0, asks]));
  check('not one the archive has already, nor against what the person wrote on the row of now', [race({ tuned: true }, (y, row) => y.archive.push(row)), race({}, (y) => Object.assign(y.queue[1], { decision: 'publish' }))].map((r) => r[0]), ['superseded', 'superseded']);
  throws('nor on the row of another event', () => { const [r] = race({ tuned: true }, (y, row) => Object.assign(row, { source_url: 'https://www.facebook.com/events/2/' })); if (r === 'refused') throw new Error(r); }, /refused/);
  const twin = waiting({ imageUrl: null }, { tuned: true }); twin.queue.push(Object.assign({}, twin.row(), { decision: 'discard' }));
  check('nor does the empty twin of its row take it away', [twin.collect({}, DAY('01-15'), { tuned: true }).withdraw, twin.decide({ decision: 'discard' }, DAY('01-16')).action, twin.page().length], [[], 'applied', 0]);
  const marked = waiting({}, {}, NOWHERE); marked.queue.push(Object.assign({}, marked.row(), { fix_note: 'nota' })); marked.queue.reverse();
  check('a note keeps its row and its place, even of an event cancelled meanwhile', [marked.collect({ isCanceled: true }, DAY('01-15')).withdraw, (marked.decide(ZONE('ostia', 'venue'), DAY('01-16')).fix || {}).key], [[], { location_id: '77' }]);
  check('T-coda-corsa-altro: any other decision on a row the file has forgotten is superseded', ((y) => { const row = Object.assign(copy(y.row()), { decision: 'publish' }); y.collect({}, DAY('01-15'), { tuned: true }); y.queue = [row]; const a = y.decide({}, DAY('01-16')); return [a.action, a.why]; })(waiting({}, { tuned: true, ai: said({ date: 'no' }) })), ['superseded', 'the file has another row, or none']);
  // The same race, with something about the place in the cells.
  const learns = (more, archive) => { const y = waiting({}, {}, NOWHERE); const row = Object.assign(copy(y.row()), more); y.collect({ ticketsInfo: { price: '15 EUR' } }, DAY('01-15')); y.queue = [row, ...y.queue]; if (archive) y.archive.push(row); const a = y.decide({}, DAY('01-16')); return [a.action, a.fix && a.fix.key, a.archive && a.archive.decided_at, a.close, y.doc().geography.geo_verification_status === 'human_verified']; };
  check('T-coda-corsa-luogo: the place it teaches is learned all the same, and the event does not take the zone', [learns(ZONE('ostia', 'venue')), learns(ZONE('ostia', 'venue'), true), learns(ZONE('ostia'))], [['superseded', { location_id: '77' }, '', true, false], ['superseded', { location_id: '77' }, null, true, false], ['superseded', null, '', true, false]]);
  // Both rows are filled in: the one the file knows is the answer, wherever the other is in the tab.
  const beside = (first, more) => { const y = waiting({}, {}, NOWHERE); const row = Object.assign(copy(y.row()), more || ZONE('ostia', 'venue')); y.collect({ ticketsInfo: { price: '15 EUR' } }, DAY('01-15')); const now = Object.assign(y.row(), ZONE('prati', 'venue')); y.queue = first ? [row, now] : [now, row];
    return q.decide({ rows: copy(y.queue), files: Object.entries(y.files).map(([name, doc]) => ({ name, doc: copy(doc) })), archived: [], gazetteer, decided_by: 'owner' }, DAY('01-16')).filter((r) => r.queued_at === row.queued_at).map((r) => [r.action, r.fix, r.close])[0]; };
  check('T-coda-corsa-due: nor does it teach anything beside a decision on the row of now, whole or half written', [beside(true), beside(false), beside(true, { decision: 'publish', fix_target: 'venue' })], Array(3).fill(['superseded', null, true]));
  check('not from the cells of another event', learns(Object.assign({ source_url: 'https://www.facebook.com/events/2/' }, ZONE('ostia', 'venue')))[0], 'refused');
  const gone = waiting(); gone.files[Object.keys(gone.files)[0]] = edit(gone.doc(), 'lifecycle', { status: 'removed_on_request' });
  check('DEC-102: a removal asked by a person stays what it is', gone.decide({ decision: 'discard' }, DAY('01-10')).doc.lifecycle.status, 'removed_on_request');
  const no = (y, k, d) => y.collect({}, DAY(d), k ? { ai: said({ [k]: 'no' }) } : {}).action;
  const skips = waiting(); skips.decide({ decision: 'skip' }, DAY('01-10'));
  const over = [no(skips, 'place', '01-11'), no(skips, null, '01-12'), skips.queue.length, no(skips, 'place', '01-13')];
  skips.decide({ decision: 'skip' }, DAY('01-14')); over.push(no(skips, 'date', '01-15')); skips.decide({ decision: 'skip' }, DAY('01-16'));
  check('what was skipped once stays skipped, whatever comes and goes meanwhile', [...over, no(skips, 'place', '01-17'), no(skips, null, '01-18')], ['row', 'settled', 0, 'row', 'row', 'settled', 'settled']);
  const taken = (y) => { y.files[Object.keys(y.files)[0]] = edit(y.doc(), 'lifecycle', { status: 'removed_on_request' }); return [y.decide({ decision: 'publish' }, DAY('01-18')).action, y.doc().lifecycle.status, y.page().length]; };
  const twice = waiting(); Object.assign(twice.row(), { decision: 'discard' }); twice.collect(same, DAY('01-15')); twice.decide({}, DAY('01-16')); twice.merge(DAY('01-16'));
  check('T-coda-tolto: and no publish brings it back, not even on the row of a discard', [taken(waiting()), taken(twice)], Array(2).fill(['superseded', 'removed_on_request', 0]));
  const s = waiting(); const before = s.doc().quality; s.decide({ decision: 'skip' }, DAY('01-10'));
  check('skip: nothing of the event changes, it is off and is not asked again without a new reason', [s.doc().quality, s.collect({}, DAY('01-15')).action, s.seen(), s.collect({}, DAY('01-16'), { ai: said({ place: 'no' }) }).action], [before, 'settled', [0, 0], 'row']);
}

console.log('The copies of an event, through the merge');
{
  const x = waiting({}, { tuned: true });
  webCopy(x, 'b');
  x.merge(DAY('01-10'));
  const one = x.page().map((e) => e[0]);
  x.collect({ imageUrl: null }, DAY('01-11'), { tuned: true }); x.merge(DAY('01-11'));
  check('the row for a missing image does not bring out its copy', [one, x.page().map((e) => e[0]), x.queue.length], [[ID], [ID], 1]);
  x.decide({ decision: 'discard' }, DAY('01-12')); x.merge(DAY('01-12'));
  check('T-coda-copia: the event discarded, its copy does not come out by itself, and has a row', [x.seen(), ...['content_id', 'reject_reason'].map((c) => (x.row('qn') || {})[c]), (x.doc('qn:roma:evt:web:b').pilot.review || {}).reasons], [[0, 1], 'qn:roma:evt:web:b', 'duplicate_suspected', ['copy_discarded']]);
  x.decide({ decision: 'publish' }, DAY('01-13'), 'qn:roma:evt:web:b');
  check('a publish says that it was the copy only, and holds', [1, 2].map(() => x.merge(DAY('01-14')) && x.seen()), [[1, 0], [1, 0]]);
  {
    // A copy discarded and then brought back: the other is no longer asked about it.
    const rejoined = waiting({}, { tuned: true }); webCopy(rejoined, 'b'); rejoined.merge(DAY('01-10'));
    const OTHER = 'qn:roma:evt:web:b'; const three = () => [rejoined.doc(ID).lifecycle.status, rejoined.doc(OTHER).lifecycle.status, rejoined.queue.map((r) => r.content_id)];
    rejoined.files['b.json'] = edit(rejoined.files['b.json'], 'lifecycle', { status: 'discarded' }); rejoined.merge(DAY('01-11')); const during = three();
    rejoined.files['b.json'] = edit(rejoined.files['b.json'], 'lifecycle', { status: 'active' }); rejoined.merge(DAY('01-12')); const after = three(); rejoined.merge(DAY('01-13'));
    check('T-coda-rimessa: the discarded copy is back: the question about it goes, and the two are one again', [during, after, rejoined.doc(ID).quality.review_flags.includes('copy_discarded'), (rejoined.doc(ID).pilot.merge_about || {}).copy_discarded, rejoined.page().length, rejoined.doc(OTHER).pilot.duplicate_of || rejoined.doc(ID).pilot.duplicate_of], [['active', 'discarded', [ID]], ['active', 'active', []], false, undefined, 1, ID]);
  }
  {
    // In the queue for a doubt of its own too, with a price that a third copy gave it.
    const held = waiting({}, { tuned: true }); webCopy(held, 'b'); webCopy(held, 'c', { ticketsInfo: { price: '15 EUR' } }); held.merge(DAY('01-10'));
    const turn = (status, d) => { held.files['b.json'] = edit(held.files['b.json'], 'lifecycle', { status }); held.merge(DAY(d)); };
    const sees = () => { const d = held.doc(ID); return [d.event.price_text, Object.keys(d.pilot.filled_from || {}).includes('event.price_text'), d.quality.review_flags.includes('copy_discarded'), held.queue.length]; };
    turn('discarded', '01-11'); const f = Object.keys(held.files).find((n) => held.files[n].content_id === ID);
    held.files[f] = edit(held.files[f], 'quality', { reject_reason: 'editorial_uncertain' }); const before = sees();
    turn('active', '01-12');
    check('T-coda-rimessa-tiene: what the reviewer sees of an element with another doubt stays, and its publish is applied', [before, sees(), held.decide({ decision: 'publish' }, DAY('01-13')).action], [['15 EUR', true, true, 1], ['15 EUR', true, false, 1], 'applied']);
  }
  // Both have a row, for the image, and nothing in it says which is the copy.
  const pick = waiting({ imageUrl: null }, { tuned: true }); webCopy(pick, 'b', { imageUrl: null });
  pick.merge(DAY('01-10')); pick.decide({ decision: 'discard' }, DAY('01-11'));
  const first = pick.decide({ decision: 'publish' }, DAY('01-11'), 'qn:roma:evt:web:b').action;
  pick.merge(DAY('01-11')); const late = pick.decide({}, DAY('01-12'), 'qn:roma:evt:web:b').action; pick.merge(DAY('01-12'));
  const waits = pick.seen(); pick.decide({ decision: 'publish' }, DAY('01-13'), 'qn:roma:evt:web:b'); pick.merge(DAY('01-13'));
  check('T-coda-scelta: one discarded and the other published before its row says so: asked once more, then out', [first, late, waits, pick.seen(), pick.page().map((e) => e[0])], ['refused', 'superseded', [0, 1], [1, 0], ['qn:roma:evt:web:b']]);
  // A third copy, first of the group: the one answered for is hidden behind it, until that one goes too.
  webCopy(x, 'c'); x.files['c.json'] = edit(x.files['c.json'], 'pilot', { first_written_at: DAY('01-01') }); x.merge(DAY('01-15'));
  x.decide({ decision: 'publish' }, DAY('01-16'), 'qn:roma:evt:web:c'); x.merge(DAY('01-16')); const third = x.page().map((e) => e[0]);
  x.files['c.json'] = edit(x.files['c.json'], 'lifecycle', { status: 'removed_on_request' }); x.merge(DAY('01-17'));
  check('an answer about one copy is none about the next', [third, x.page(), x.queue.map((r) => r.content_id)], [['qn:roma:evt:web:c'], [], ['qn:roma:evt:web:b']]);
  // Three files of one event, and the third with a doubt of its own: DEC-025, CONTRATTI 7 C «La coda».
  const three = waiting({}, { tuned: true });
  webCopy(three, 'b'); webCopy(three, 'c');
  three.files['c.json'] = edit(three.files['c.json'], 'quality', { requires_review: true, reject_reason: 'editorial_uncertain' });
  three.merge(DAY('01-10'));
  three.decide({ decision: 'discard' }, DAY('01-11'), 'qn:roma:evt:web:c'); three.merge(DAY('01-11'));
  const held = [three.seen(), three.row() && three.row().content_id];
  three.decide({ decision: 'publish' }, DAY('01-12')); three.merge(DAY('01-12'));
  check('T-coda-tre: one of three discarded, the other two are one event again, asked once', [held, three.page().map((e) => e[0]), three.doc('qn:roma:evt:web:b').pilot.duplicate_of], [[[0, 1], ID], [ID], ID]);
  const two = waiting({}, {}); webCopy(two, 'b'); two.files['b.json'] = edit(two.files['b.json'], 'quality', { requires_review: true, review_flags: ['x'] });
  two.merge(DAY('01-10')); two.decide({ decision: 'publish' }, DAY('01-11')); two.decide({ decision: 'discard' }, DAY('01-11'), 'qn:roma:evt:web:b');
  check('T-coda-prima: a publish answers `copy_discarded` only after its row shows it, not in the same reading', [two.merge(DAY('01-11')).map((r) => r.action), two.seen(), two.decide({ decision: 'publish' }, DAY('01-12')).action, two.merge(DAY('01-12')) && two.seen()], [['row', 'none'], [0, 1], 'applied', [1, 0]]);
  const dear = { ticketsInfo: { price: '15 EUR' } };
  const pages = (y) => [y.page().map((e) => e[0]), y.queue.map((r) => r.content_id)];
  const read = (y, d, a = {}, b = {}) => { const did = [y.collect(a, DAY(d)).action, y.collect(Object.assign({}, TWIN, b), DAY(d)).action]; y.merge(DAY(d)); return [...did, ...pages(y)]; };
  check('T-coda-coppia: two announcements of one event, both published: read again, nobody is asked', ((y) => [pages(y), read(y, '01-10'), read(y, '01-11')])(published()), [[[ID], []], ...Array(2).fill(['settled', 'settled', [ID], []])]);
  const over = published(); const steps = [read(over, '01-10', dear)];
  over.decide({ decision: 'discard' }, DAY('01-11')); over.merge(DAY('01-11')); steps.push(pages(over), read(over, '01-12', dear));
  check('T-coda-coppia-scarta: the first changes and is discarded: its copy, published before, does not come out by itself', [steps.map((s) => s.slice(-2)), (over.row(TWIN_ID) || {}).reject_reason], [[[[TWIN_ID], [ID]], [[], [TWIN_ID]], [[], [TWIN_ID]]], 'duplicate_suspected']);
  over.decide({ decision: 'publish' }, DAY('01-13'), TWIN_ID); over.merge(DAY('01-13'));
  check('a publish after the discard is an answer, and holds', [pages(over), read(over, '01-14', dear).slice(-2)], Array(2).fill([[TWIN_ID], []]));
  // The first is cancelled at the source, and is no more among the events of the merge.
  const left = (more) => { const y = published(); return [y, read(y, '01-10', { isCanceled: true }, more)]; };
  const [alone, whole] = left({}); const [priced, asks2] = left(dear);
  const answer = [priced.decide({ decision: 'publish' }, DAY('01-11'), TWIN_ID).action]; priced.merge(DAY('01-11'));
  check('T-coda-coppia-annullata: the first cancelled, its copy is an event again: out if nothing changed, and one a person can publish', [whole.slice(-2), alone.doc(TWIN_ID).pilot.duplicate_of, asks2.slice(-2), answer, pages(priced)], [[[TWIN_ID], []], undefined, [[], [TWIN_ID]], ['applied'], [[TWIN_ID], []]]);
  const asked2 = published(); asked2.files[Object.keys(asked2.files)[0]] = edit(asked2.doc(), 'lifecycle', { status: 'removed_on_request' }); asked2.merge(DAY('01-10'));
  const taken = [pages(asked2), read(asked2, '01-11').slice(-2)]; asked2.decide({ decision: 'publish' }, DAY('01-12'), TWIN_ID); asked2.merge(DAY('01-12'));
  check('T-coda-coppia-tolta: one removed on request (DEC-102): its copy is asked, and the removed one never comes back', [taken, pages(asked2), asked2.doc().lifecycle.status], [Array(2).fill([[], [TWIN_ID]]), [[TWIN_ID], []], 'removed_on_request']);
  const remove = (y, id) => { const n = Object.keys(y.files).find((k) => y.files[k].content_id === id); y.files[n] = edit(y.files[n], 'lifecycle', { status: 'removed_on_request' }); };
  const wrote = waiting(); wrote.collect(TWIN, NOW); wrote.merge(DAY('01-09')); remove(wrote, ID);
  const wrote1 = wrote.decide({ decision: 'publish' }, DAY('01-10'), TWIN_ID).action; wrote.merge(DAY('01-10'));
  const shown = published(); remove(shown, TWIN_ID); shown.merge(DAY('01-10'));
  check('nor does one written before the other was removed, and the one on the page is asked when its hidden copy is', [wrote1, pages(wrote), pages(shown)], ['applied', [[], [TWIN_ID]], [[], [ID]]]);
  // The page of the organiser gives the place, and a person the zone of that place.
  const where = (y) => [y.doc().event.venue, y.doc().event.address, ...y.page().map((e) => e[1]), y.queue.length];
  const placed = (then) => { const y = waiting(); y.decide({ decision: 'publish' }, DAY('01-09')); webCopy(y, 'b', ELSEWHERE); y.merge(DAY('01-10')); y.decide(ZONE('ostia'), DAY('01-10')); return [where(y), ...then.map((t, i) => { if (t) y.collect(t, DAY(`01-${11 + i}`)); else y.merge(DAY(`01-${11 + i}`)); return where(y); })]; };
  const there = ['Circolo Inventato Sede', 'Lungomare Inventato 20', 'ostia', 0];
  check('T-coda-luogo-tiene: a zone decided on the place of a copy keeps that place, whatever runs first', [placed([{}, null, {}, null]), placed([null, {}, {}, null])], Array(2).fill(Array(5).fill(there)));
  const undone = waiting(); webCopy(undone, 'b', ELSEWHERE); undone.decide({ decision: 'publish' }, DAY('01-09')); undone.merge(DAY('01-10')); undone.decide(ZONE('ostia'), DAY('01-10')); undone.merge(DAY('01-11'));
  delete undone.files['b.json']; undone.files[Object.keys(undone.files)[0]] = edit(undone.doc(), 'geography', { geo_verification_status: 'ai_single_pass' });
  check('and only while the zone is the one of a person', [undone.collect({}, DAY('01-12')).action, undone.doc().event.address], ['row', 'Via Inventata 10']);
  check('another place of its own source is news, and is asked', placed([null, at({ id: '99', name: 'Altro Posto', streetAddress: 'Via Altra 5' })])[2], ['Altro Posto', 'Via Altra 5', 1]);
  // Two shows of one evening: a doubt hides neither.
  const pair = waiting({}, { tuned: true }); webCopy(pair, 'b', { utcStartDate: DAY('02-20', '21') });
  pair.merge(DAY('01-10'));
  const asked = [pair.seen(), pair.queue.map((r) => r.reject_reason)];
  pair.decide({ decision: 'publish' }, DAY('01-11')); pair.decide({ decision: 'publish' }, DAY('01-11'), 'qn:roma:evt:web:b');
  check('T-coda-dubbio: the same doubt again is no new reason', [asked, pair.merge(DAY('01-12')).map((r) => r.action), pair.seen()], [[[2, 2], ['duplicate_suspected', 'duplicate_suspected']], ['settled', 'settled'], [2, 0]]);
  // The merge puts the place of the page in the element, and the zone is of the old one.
  const zone = waiting({}, { tuned: true }); webCopy(zone, 'b', { location: Object.assign({}, raw().location, { name: 'Circolo Inventato Sede', streetAddress: 'Lungomare Inventato 20' }), address: 'Lungomare Inventato 20, Roma' });
  zone.files['b.json'].geography.publication_zone_id = 'prati';
  zone.merge(DAY('01-10'));
  const marked = [Boolean(zone.doc().pilot.geo_recompute), zone.seen(), zone.row() && zone.row().reject_reason];
  zone.merge(DAY('01-10')); // its copies wait with it (CONTRATTI.md, 7 C)
  zone.decide(ZONE('ostia'), DAY('01-11')); marked.push(zone.page().some((e) => e[0] === ID)); zone.merge(DAY('01-11'));
  const kept = waiting({}, { tuned: true }); webCopy(kept, 'b'); kept.files['b.json'] = edit(kept.files['b.json'], 'event', { venue: 'Circolo Inventato Sede', address: 'Lungomare Inventato 20' });
  kept.merge(DAY('01-10')); kept.decide(ZONE('ostia'), DAY('01-10')); kept.merge(DAY('01-11'));
  check('T-coda-memoria: a merge with nothing to ask does not forget what a person answered', [kept.doc().pilot.review && kept.doc().pilot.review.decision, kept.collect({}, DAY('01-12'), { tuned: true }).action, kept.page().map((e) => e.slice(0, 2)), kept.queue.length], ['fix_zone', 'settled', [[ID, 'ostia']], 0]);
  const back = waiting(); back.decide({ decision: 'publish' }, DAY('01-09'));
  check('nor does a reading with nothing to ask: the price of before again, the publish of before counts', [back.collect(dear, DAY('01-10'), { tuned: true }).action, back.collect({ imageUrl: null }, DAY('01-11'), { tuned: true }).action, back.seen()], ['none', 'settled', [1, 0]]);
  const far = waiting({ imageUrl: null }, { tuned: true }); far.decide(ZONE('ostia'), DAY('01-09'));
  webCopy(far, 'b', { location: Object.assign({}, raw().location, { name: 'Circolo Inventato Sede', streetAddress: 'Lungomare Inventato 20' }), address: 'Lungomare Inventato 20, Roma' });
  const asks = far.merge(DAY('01-10')).map((r) => r.reasons).flat().includes('geo_verified_conflict') && Boolean(far.row());
  far.decide(ZONE('ostia'), DAY('01-11')); far.merge(DAY('01-11')); far.merge(DAY('01-12'));
  check('a copy with another place, after a person decided the zone, is asked once', [asks, far.page().map((e) => e.slice(0, 2)), far.queue.length], [true, [[ID, 'ostia']], 0]);
  check('T-coda-luogo: a zone to be computed again is asked, and answered', [marked, zone.page().map((e) => e[1]), zone.queue.length], [[true, [0, 1], 'zone_unknown', true], ['ostia'], 0]);
}
{
  const x = waiting({}, { tuned: true });
  const looked = (then) => { const y = waiting({}, { tuned: true }); y.collect({ isCanceled: true }, DAY('01-10'), { tuned: true }); return [...['01-11', '01-12', '01-13'].map((d) => [y.collect({}, DAY(d), { tuned: true }).action, y.merge(DAY(d))[0].action, y.seen()]), y.decide(then, DAY('01-14')).action, y.collect({}, DAY('01-15'), { tuned: true }).action, y.seen()]; };
  const waits = [['row', 'waiting', [0, 1]], ...Array(2).fill(['waiting', 'waiting', [0, 1]])];
  check('T-coda-riattivato-poi: it waits for that look at every collection; a skip leaves it off', [looked({ decision: 'publish' }), looked({ decision: 'skip' })], [[...waits, 'applied', 'settled', [1, 0]], [...waits, 'applied', 'settled', [0, 0]]]);
  const seenOnce = waiting({}, { tuned: true }); seenOnce.collect({ isCanceled: true }, DAY('01-10'), { tuned: true }); seenOnce.collect({}, DAY('01-11'), { tuned: true });
  const brought = copy(seenOnce);
  seenOnce.decide({ decision: 'publish' }, DAY('01-12'));
  check('looked at once, a new price does not ask it again', [seenOnce.collect({ ticketsInfo: { price: '15 EUR' } }, DAY('01-13'), { tuned: true }).action, seenOnce.seen()], ['none', [1, 0]]);
  const late = Object.assign(new World(), brought); Object.assign(late.row(), { decision: 'discard' }); late.collect({ ticketsInfo: { price: '15 EUR' } }, DAY('01-13'), { tuned: true }); late.decide({}, DAY('01-14')); late.merge(DAY('01-14')); late.decide({ decision: 'publish' }, DAY('01-15'));
  check('nor after a discard, when a publish brought it back', [late.collect({ ticketsInfo: { price: '15 EUR' } }, DAY('01-16'), { tuned: true }).action, late.seen()], ['settled', [1, 0]]);
  const back = (d) => { x.collect({ isCanceled: true }, DAY(d), { tuned: true }); return x.collect({}, DAY(d, '09'), { tuned: true }); };
  const first = back('01-10'); x.decide({ decision: 'publish' }, DAY('01-11'));
  check('T-coda-riattivato: cancelled and back, a person looks each time (Phase 6.1)', [first.reasons, x.seen(), x.collect({}, DAY('01-12'), { tuned: true }).action, back('01-13').action, x.seen()], [['reactivated'], [1, 0], 'settled', 'row', [0, 1]]);
}

console.log('An answer holds for what the person has seen, and an equal reading asks nothing');
{
  // A series read with one of its dates cancelled at source: `d` is the date it shows.
  const DATES = ['01-12', '01-19', '01-26', '02-02'];
  const shows = (d, off) => Object.assign(series(DATES), { id: child(d).id, utcStartDate: DAY(d, '18'), isCanceled: off });
  /** What each reading or merge does after the answer: the action, then what is seen. */
  const after = (y, steps) => steps.map((step) => { const r = step(y); return [r.action, ...y.seen()].join(' '); });
  const cancelled = (decision) => { const y = waiting(shows('01-12', true)); y.decide({ decision }, DAY('01-09'), 'qn');
    return after(y, [['01-12', true], ['01-19', true], ['01-19', true], ['01-19', false], ['01-19', false], ['01-19', true], ['01-19', true]].map((s, i) => () => y.collect(shows(...s), DAY('01-10', `0${i}`)))); };
  const asked = ['row 0 1', 'waiting 0 1'];
  check('T-coda-annullate: one date cancelled and published, another cancelled is asked, once; so when it is back, and off again', cancelled('publish'), ['settled 1 0', ...asked, ...asked, ...asked]);
  check('and after a skip', cancelled('skip'), ['settled 0 0', ...asked, ...asked, ...asked]);
  const twice = waiting(shows('01-12', true)); twice.decide({ decision: 'publish' }, DAY('01-09'), 'qn'); twice.collect(shows('01-19', true), DAY('01-10'));
  check('the answer on the second holds too', [twice.decide({ decision: 'publish' }, DAY('01-10'), 'qn').action, twice.collect(shows('01-19', true), DAY('01-11')).action, twice.seen()], ['applied', 'settled', [1, 0]]);

  // Every code a decision can close: the event, the decision, the readings after it; the same one, one that changes what it is about, the same again.
  const no = (k, title) => Object.assign(said({ [k]: k === 'sensitive' ? 'yes' : 'no' }), title && { title: { title } });
  const read = (over, opts) => (y, now) => y.collect(over, now, opts);
  const EXHIBITION = (...days) => Object.assign(series(days, '08'), { description: 'Dal 12 gennaio all\'8 marzo. Chiuso, riapre ogni domenica. Mostra inventata, aperta a tutti.' });
  const NEWS = { description: `${LONG} Cambio di sala.` };
  const cases = {
    editorial_filter_not_calibrated: ['publish', read({}), read(NEWS)],
    no_image: ['publish', read({ imageUrl: null }, { tuned: true }), read(Object.assign({ imageUrl: null }, NEWS), { tuned: true })],
    no_description: ['publish', read({ description: 'Letture.' }), read({ description: 'Letture nuove.' })],
    second_verification_valid: ['skip', read({}, { ai: no('valid') }), read(NEWS, { ai: no('valid') })],
    second_verification_sensitive: ['skip', read({}, { ai: no('sensitive') }), read(NEWS, { ai: no('sensitive') })],
    second_verification_place: ['skip', read({}, { ai: no('place') }), read(at({ name: 'Sala Inventata' }), { ai: no('place') })],
    second_verification_title: ['skip', read({}, { ai: no('title', 'Letture al circolo di prova') }), read({}, { ai: no('title', 'Musica al circolo di prova') })],
    second_verification_date: ['skip', read(series(['01-12', '01-19']), { ai: no('date') }), read(series(['01-12', '01-26']), { ai: no('date') })],
    period_or_repeats_unclear: ['skip', read(EXHIBITION('01-12', '03-08')), read(EXHIBITION('01-12', '03-15'))],
    occurrence_cancelled: ['publish', read(shows('01-12', true)), read(shows('01-19', true))],
    title_missing: ['skip', read({}, { ai: { title: { title: '' } } }), read(NEWS, { ai: { title: { title: '' } } })],
    venue_unresolved: ['skip', read({}), read(at({ name: 'Sala Inventata' })), NOWHERE],
  };
  const vanished = waiting(series(['01-12', '01-19']), { ai: no('date') }); vanished.decide({ decision: 'skip' }, DAY('01-09'), 'qn');
  check('and a date the source no longer gives, after a skip on the dates', [0, 1].map((i) => vanished.collect(series(['01-12']), DAY('01-10', `0${i}`), { ai: no('date') }).action), ['row', 'waiting']);
  for (const [code, [decision, same, changed, venues]] of Object.entries(cases)) {
    const y = new World(venues); same(y, NOW); const had = y.row('qn').reject_reason === code || y.doc('qn').quality.review_flags.includes(code);
    const did = y.decide({ decision }, DAY('01-09'), 'qn').action;
    check(`${code}: ${decision}, the same, another, the same`, [had, did, ...[same, changed, changed].map((step, i) => { const { action } = step(y, DAY('01-10', `0${i}`)); return `${action} ${y.queue.length}`; })], [true, 'applied', 'settled 0', 'row 1', 'waiting 1']);
  }

  // And the ones of the merge. The place, or the copy, is another one, and the event the same.
  const merged = (y, change, d) => [() => {}, change, () => {}].map((step, i) => { step(); return `${y.merge(DAY(d, `0${i}`))[0].action} ${y.queue.filter((r) => r.content_id === ID).length}`; });
  const once = ['settled 0', 'row 1', 'waiting 1'];
  const three = waiting({}, { tuned: true }); webCopy(three, 'b'); webCopy(three, 'c'); three.merge(DAY('01-10'));
  const off = (x) => { three.files[`${x}.json`] = edit(three.files[`${x}.json`], 'lifecycle', { status: 'removed_on_request' }); };
  off('c'); three.merge(DAY('01-10')); three.decide({ decision: 'publish' }, DAY('01-11'));
  check('T-coda-altra-copia: copy_discarded, published; another copy removed is asked, once (DEC-102)', [merged(three, () => off('b'), '01-12'), three.seen()], [once, [0, 1]]);
  const answered = [three.decide({ decision: 'publish' }, DAY('01-13')).action, three.merge(DAY('01-13'))[0].action]; delete three.files['b.json'];
  check('and the answer on it holds, also when one of the two is no longer there', [answered, three.merge(DAY('01-14'))[0].action, three.seen()], [['applied', 'settled'], 'settled', [1, 0]]);
  const blank = waiting({}, { tuned: true }); webCopy(blank, 'b'); webCopy(blank, 'c'); blank.merge(DAY('01-10'));
  const rows = ['c', 'b'].map((x, i) => { blank.files[`${x}.json`] = edit(blank.files[`${x}.json`], 'lifecycle', { status: 'removed_on_request' }); return [blank.merge(DAY('01-11', `0${i}`))[0].action, blank.queue.length]; });
  check('a row nobody has touched is written again for it, and its publish is an answer', [rows, blank.decide({ decision: 'publish' }, DAY('01-12')).action, blank.seen()], [[['row', 1], ['row', 1]], 'applied', [1, 0]]);
  // A row for another reason, born when the sign of the merge is not in the file: the answer on the sign stays.
  const between = (sign, setup) => ['valid', 'title'].map((k) => {
    const y = waiting({}, { tuned: true }); webCopy(y, 'b'); setup(y); y.merge(DAY('01-10')); const had = y.doc().quality.review_flags.includes(sign);
    y.decide({ decision: 'publish' }, DAY('01-11')); y.merge(DAY('01-11'));
    const reads = (ai, d) => { const n = Object.keys(y.files).find((x) => y.files[x].content_id === ID); y.files[n] = edit(y.files[n], 'source', { source_hash: 'x' }); const { action } = y.collect({}, DAY(d), { tuned: true, ai }); return [action, y.merge(DAY(d, '09')).find((r) => r.content_id === ID).action]; };
    return [had, ...reads(no(k), '01-12'), ...reads({}, '01-13'), y.page().some((e) => e[0] === ID), y.queue.filter((r) => r.content_id === ID).length].join(' ');
  });
  // The merge puts its sign in the row still open for the «no», once; the end of the «no» leaves nothing to ask.
  const kept = (merge) => Array(2).fill(`true row ${merge} settled settled true 0`);
  check('T-coda-in-mezzo: copy_discarded answered, a «no» of the second model and its end: not asked again', between('copy_discarded', (y) => { y.merge(DAY('01-09')); y.files['b.json'] = edit(y.files['b.json'], 'lifecycle', { status: 'removed_on_request' }); }), kept('row'));
  check('and so geo_verified_conflict', between('geo_verified_conflict', (y) => { const n = Object.keys(y.files).find((x) => y.files[x].content_id === ID); y.files[n] = edit(y.files[n], 'geography', { geo_verification_status: 'human_verified' }); y.files['b.json'] = edit(y.files['b.json'], 'event', { address: 'Via Inventata 10/a, Roma' }); }), kept('waiting'));
  const same = waiting({}, { tuned: true }); webCopy(same, 'b'); same.merge(DAY('01-10'));
  const to = (status, d) => { same.files['b.json'] = edit(same.files['b.json'], 'lifecycle', { status }); return same.merge(DAY(d))[0].action; };
  const first = to('discarded', '01-10'); same.decide({ decision: 'publish' }, DAY('01-11'));
  check('a copy discarded, and then removed on request, is asked again, once', [first, to('discarded', '01-12'), to('removed_on_request', '01-13'), to('removed_on_request', '01-14'), same.seen()], ['row', 'settled', 'row', 'waiting', [0, 1]]);
  const noted = waiting({}, { tuned: true }); webCopy(noted, 'b'); webCopy(noted, 'c'); noted.merge(DAY('01-10'));
  const gone = (x) => { noted.files[`${x}.json`] = edit(noted.files[`${x}.json`], 'lifecycle', { status: 'removed_on_request' }); return noted.merge(DAY('01-10', x === 'c' ? '09' : '10'))[0].action; };
  const steps = [gone('c')]; noted.row().fix_note = 'nota'; steps.push(gone('b'));
  const late = noted.decide({ decision: 'publish' }, DAY('01-11'));
  check('a row with a note stays, and a publish on it does not answer for the copy removed after', [steps, late.action, late.why, noted.merge(DAY('01-12'))[0].action, noted.seen()], [['row', 'waiting'], 'superseded', 'a reason the row did not have, or now about something else: copy_discarded', 'row', [0, 1]]);
  const copyAt = (x, id, street) => { webCopy(x, id); x.files[`${id}.json`] = edit(x.files[`${id}.json`], 'event', { address: street }); };
  for (const decision of ['publish', 'skip']) {
    const y = waiting({}, { tuned: true }); y.files[Object.keys(y.files)[0]] = edit(y.doc(), 'geography', { geo_verification_status: 'human_verified' });
    copyAt(y, 'b', 'Via Inventata 10/a, Roma'); y.merge(DAY('01-10')); const had = y.doc().quality.review_flags.includes('geo_verified_conflict');
    y.decide({ decision }, DAY('01-11'));
    check(`geo_verified_conflict, ${decision}: the copy says another place, and is asked once`, [had, merged(y, () => { y.files['b.json'] = edit(y.files['b.json'], 'event', { address: 'Via Inventata 10/b, Roma' }); }, '01-12')], [true, once]);
  }
  const place = waiting({}, { tuned: true }); const name = Object.keys(place.files)[0];
  const moved = (street, d) => { const doc = edit(edit(place.doc(), 'event', { address: street }), 'pilot', { native: { 'event.address': raw().address }, derived: { 'event.address': street }, geo_recompute: { address: raw().address } }); return `${place.ask([{ name, doc }], d)[0].action} ${place.queue.length}`; };
  moved('Via Inventata 20, Roma', DAY('01-10')); place.decide({ decision: 'skip' }, DAY('01-11'));
  check('geo_recompute, skip: the place of a copy, then another one', [moved('Via Inventata 20, Roma', DAY('01-12')), moved('Via Inventata 30, Roma', DAY('01-13')), moved('Via Inventata 30, Roma', DAY('01-14'))], once);
}

console.log('The cells of a person, and the right row, once');
{
  const x = waiting();
  const act = (rows, docs = [x.doc()], more = {}, now = DAY('01-10')) => q.decide(Object.assign({ rows, files: docs.map((doc) => ({ name: 'x.json', doc })), archived: [{}], gazetteer, decided_by: 'owner' }, more), now);
  const fill = (cells, row = x.row()) => Object.assign({}, row, { fix_note: 'nota' }, cells);
  const why = (cells, row) => { const [a] = act([fill(cells, row)]); return a.action === 'refused' && a.archive === null && a.close === false ? a.why.split(':')[0] : a.action; };
  check('T-coda-celle: a decision that is not one, or none with the rest filled', [{ decision: 'pubblica' }, { decision: 'Publish' }, { decision: 'auto_excluded' }, { fix_key: 'x' }].map((y) => why(y)), Array(4).fill('decision'));
  check('fix_zone without a zone, with one that does not exist or is not a page, a zone without it', [...['', 'Quartiere Inventato', 'agro-romano', 'Other'].map((z) => ZONE(z)), { decision: 'publish', decided_zone: 'prati' }].map((y) => why(y)), Array(5).fill('decided_zone'));
  check('a target that is not said or is not one', [ZONE('prati', ''), { decision: 'skip', fix_target: 'alias' }].map((y) => act([fill(y)])[0].why), ['fix_target: fix_zone says where the fix belongs, or none', 'fix_target: "alias" is not a value of the column']);
  check('an alias without gazetteer, gazetteer without an alias, two aliases', [Object.assign(ZONE('prati'), { fix_key: 'x' }), ZONE('prati', 'gazetteer'), Object.assign(ZONE('prati', 'gazetteer'), { fix_key: 'a|b' })].map((y) => why(y)), Array(3).fill('fix_key'));
  check('a target without its key', [{ decision: 'publish', fix_target: 'venue' }, { decision: 'skip', fix_target: 'gazetteer', fix_key: 'x' }].map((y) => why(y)), Array(2).fill('fix_target'));
  const hood = gazetteer.neighbourhoods.find((n) => n.publication_zone_id === 'ostia').neighbourhood_id;
  const alias = (z, matched, cells = ZONE(z, 'gazetteer'), day = '01-10') => { const y = new World(); y.ask([{ name: 'x', doc: x.doc(), geo: { matched_neighbourhood_id: matched } }], DAY('01-09')); y.queue = []; y.ask([{ name: 'x', doc: y.doc() }], DAY('01-09')); return y.decide(Object.assign({}, cells, { fix_key: 'Lido Inventato' }), DAY(day)); };
  check('an alias goes to the matched row, or to the zone when none matched, by hand', [alias('ostia', hood), alias('ostia', null), alias('', hood, { decision: 'publish', fix_target: 'gazetteer' }, '02-21')].map((a) => a.fix), [{ neighbourhood_id: hood }, { publication_zone_id: 'ostia' }, { neighbourhood_id: hood }].map((key) => ({ target: 'gazetteer', by_hand: true, key, add_alias: 'Lido Inventato' })));
  check('not to a row the decided zone does not have, nor to one that does not exist', [alias('prati', hood), alias('ostia', 'inventato')].map((a) => a.why.split(':')[0]), ['fix_target', 'matched_neighbourhood_id']);
  check('a source is learned with its page', act([fill(ZONE('prati', 'source'))])[0].fix, { target: 'source', by_hand: false, key: { source_id: '500' }, set: { publication_zone_id: 'prati' } });

  const yes = fill({ decision: ' publish ' });
  const acts = (...a) => act(...a).map((r) => r.action);
  check('rows nobody filled are left alone, a note alone is no decision; twice the same counts once', [acts([x.row(), fill({})]), acts([yes, copy(yes), x.row()])], [[], ['applied']]);
  check('T-coda-doppia: two decisions on one row stop both, and nothing else', act([yes, fill({ decision: 'discard' }), fill({ content_id: 'z', decision: 'skip' })]).map((r) => r.why), ['two decisions on one row', 'two decisions on one row', 'no file with this content_id']);
  check('no file, two files, a row without its content_id', [acts([yes], []), acts([yes], [x.doc(), x.doc()]), acts([fill({ content_id: '', decision: 'publish' })])], Array(3).fill(['refused']));
  check('a tab reordered by a column: the cells are of another event; a number or a column more are not', [acts([Object.assign({}, yes, { title: 'Altro' })]), acts([Object.assign({}, yes, { location_id: 78 })]), acts([Object.assign({}, yes, { location_id: 77, row_number: 4 })])], [['refused'], ['refused'], ['applied']]);
  // Of a series, a new hour is a change and a date more is not (T37, T38).
  const long = waiting(series(['01-12', '01-19'])); long.decide({ decision: 'publish' }, DAY('01-09'), 'qn');
  const dates = (days, h) => long.collect(Object.assign(series(days, h), { id: child('01-12').id }), DAY('01-10')).action;
  check('a date more of a published series asks nobody, another hour does', [dates(['01-12', '01-19', '01-26']), dates(['01-12', '01-19', '01-26'], '19')], ['settled', 'row']);
  const twoDates = (h) => { const s = series(['01-12', '01-19']); return Object.assign(s, { childEvents: s.childEvents.map((c, i) => (i ? Object.assign({}, c, { utcEndDate: DAY('01-19', h) }) : c)) }); };
  const [filledIn, answered] = [waiting(twoDates('21')), waiting(twoDates('21'))];
  const publish = { decision: 'publish' };
  Object.assign(filledIn.row('qn'), publish); answered.decide(publish, DAY('01-09'), 'qn');
  check('nor do the dates end at another hour unseen: a publish written before is not applied, one given before asks again', [answered.collect(twoDates('21'), DAY('01-10')).action, answered.collect(twoDates('23'), DAY('01-10', '09')).action, (filledIn.collect(twoDates('23'), DAY('01-10')), filledIn.decide({}, DAY('01-11'), 'qn').action)], ['settled', 'row', 'superseded']);
  const open = (days, known) => { const s = series(days); return Object.assign(s, { id: child('01-12').id, childEvents: s.childEvents.map((c, i) => (known.includes(i) ? c : Object.assign({}, c, { utcEndDate: null }))) }); };
  const none = waiting(open(['01-12', '01-19'], [0, 1])); none.decide(publish, DAY('01-09'), 'qn');
  check('a date more whose end nobody wrote asks nobody', none.collect(open(['01-12', '01-19', '01-26'], [0, 1]), DAY('01-10')).action, 'settled');
  // The run that saved the file and stopped before the sheet (docs/REVIEW_QUEUE.md, «decided_at»).
  const [a] = act([yes]);
  const [again] = act([yes], [a.doc], {}, DAY('01-12'));
  check('T-coda-ripresa: the file is not written again, the archive has the first time, once', [again.action, again.doc, again.archive, again.close, act([yes], [a.doc], { archived: [a.archive] })[0].archive], ['repeated', null, a.archive, true, null]);
  const [off] = act([fill({ decision: 'discard' })]);
  const kept = q.queueRows({ files: [{ name: 'x', doc: off.doc }], queue: [fill({ decision: 'discard' })] }, NOW)[0].doc;
  check('of a discard too, though another collection came between', act([fill({ decision: 'discard' })], [kept])[0].action, 'repeated');
  check('decided again otherwise, it stops; while its row is there no other is born', [acts([fill({ decision: 'discard' })], [a.doc]), q.queueRows({ files: [{ doc: a.doc }, { doc: Object.assign(edit(a.doc, 'quality', { requires_review: true, review_flags: ['x'] }), { content_id: 'z' }) }], queue: [yes, Object.assign({}, yes, { content_id: 'z' })] }, NOW).map((r) => r.action)], [['refused'], ['settled', 'waiting']]);
  // What the person had in front is not there any more.
  const PLACE = ['venue', 'address', 'latitude', 'longitude'];
  const facts = [...[...PLACE, 'event_mode', 'price_text', 'booking_url', 'organizer_name', 'date_precision'].map((k) => ['event', { [k]: 'x' }]), ['event', { start_at_utc: DAY('02-21') }], ['event', { end_at_utc: DAY('02-21') }], ['pilot', { source_title: 'x' }], ['source', { original_description: 'x' }],
    ...['publication_zone_id', 'municipality_code', 'geo_level'].map((k) => ['geography', { [k]: 'x' }])];
  check('T-coda-vecchia: whatever fact changed, the decision was on something else', facts.filter(([part, more]) => { const [r] = act([yes], [edit(x.doc(), part, more)]); return r.action !== 'superseded' || r.archive.decision !== ' publish '.trim() || r.archive.decided_at !== ''; }), []);
  const same = [['article', { title: 'Altro titolo' }], ['media', {}], ['event', { effective_end_utc: DAY('02-22') }], ['pilot', { native: { 'event.price_text': null }, derived: { 'event.price_text': 'x' } }]];
  check('our title, or what a copy filled in, is no fact of the event', same.map(([part, more]) => acts([yes], [part === 'pilot' ? edit(edit(x.doc(), part, more), 'event', { price_text: 'x' }) : edit(x.doc(), part, more)])[0]), Array(4).fill('applied'));
  check('two rows of one element: only the one its file knows counts', acts([yes, fill({ decision: 'discard', queued_at: DAY('01-01') })]), ['applied', 'superseded']);
  for (const [name, more, pattern] of [['who decides', { decided_by: ' ' }, /decided_by/], ['a sign: a name or an address would be public', { decided_by: 'a@b.example' }, /decided_by/], ['the gazetteer', { gazetteer: {} }, /gazetteer/], ['the archive', { archived: [{ error: 'x' }] }, /archived/]]) throws(`no decision without ${name}`, () => act([yes], [x.doc()], more), pattern);
}

console.log('canonical-write.js, and the n8n adapter: the exact committed file, stubbed $input');
{
  const code = fs.readFileSync(path.join(nodes, 'review-queue.js'), 'utf8');
  const node = (...jsons) => new Function('$input', 'require', 'URL', code)({ all: () => jsons.map((json) => ({ json })) }, require, undefined).map((o) => o.json);
  const x = waiting();
  const name = Object.keys(x.files)[0];
  const doc = edit(x.doc(), 'event', { start_at_utc: '2099-09-25T18:00:00.000Z', end_at_utc: '2099-09-25T20:00:00.000Z', effective_end_utc: '2099-09-25T20:00:00.000Z' });
  const [r] = node({ stage: 'row', files: [{ name, doc }], queue: [] });
  check('row: one item per file, its content is the document', [r.name, r.action, JSON.parse(r.content).pilot.review_pending], [name, 'row', true]);
  const [d, bad] = node({ stage: 'decision', rows: [Object.assign({}, r.row, { decision: 'publish' }), { content_id: 'x', decision: 'publish' }], files: [{ name, doc: r.doc }], archived: [{}], gazetteer, decided_by: 'owner' });
  check('decision: one item per filled row', [d.name, d.action, JSON.parse(d.content).pilot.review.decision, bad.action, bad.content], [name, 'applied', 'publish', 'refused', null]);
  const { files } = w.request({ workflow: 'staging_C_update_canonical', execution_id: '1', started_at: NOW, files: [{ name, content: d.content }] });
  const listing = [{ id: 'S', name: 'scritture', mimeType: 'application/vnd.google-apps.folder' }, { id: 'F', name, createdTime: NOW, md5Checksum: w.md5(r.content), mimeType: 'application/json' }];
  check('canonical-write.js takes the file and updates the one there is', w.plan({ files, listing })[0].action, 'update');
  throws('one item only', () => node({ stage: 'row' }, {}), /one item/);
  throws('any other stage stops', () => node({ stage: 'constructor' }), /stage/);
}

console.log('');
console.log(failures === 0 ? `ALL PASS (${checks} checks)` : `${failures} of ${checks} checks FAILED`);
process.exit(failures === 0 ? 0 : 1);

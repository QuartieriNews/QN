/**
 * test_merge_duplicate_events.js — executable acceptance for
 * code-nodes/merge-duplicate-events.js (DEC-025, rules 1-4; same-event criteria of the
 * October 2026 sheet, tools/fonti/lavoro-2026-10/doppioni.py on PR #21). Covers BOTH
 * contexts of the one-source file. Expected similarities were computed with CPython's
 * difflib on the same normalization and are written here, so the suite needs no Python.
 * Every title, venue and URL is invented (DEC-109).
 *
 * Run:  node tests/test_merge_duplicate_events.js   (exit 0 and "ALL PASS" required)
 */

'use strict';

const path = require('path');
const fs = require('fs');
const FILE = path.join(__dirname, '..', 'code-nodes', 'merge-duplicate-events.js');
const { PRECEDENCE, tokens, identifiers, similarity, features, compare, mergeDuplicateEvents } = require(FILE);

let failures = 0;
let checks = 0;
function check(label, actual, expected) {
  checks += 1;
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) console.log(`  ok   ${label}`);
  else { failures += 1; console.log(`  FAIL ${label}\n       expected ${e}\n       got      ${a}`); }
}

console.log('normalization and similarity match CPython (October sheet)');
const PY = [
  ["Festa di Quartiere 2026", "FESTA DEL QUARTIERE – 2026", ["festa", "quartiere", "2026"], ["festa", "quartiere", "2026"], 1.0],
  ["Caffè letterario «Ritratti»", "Caffe letterario: Ritratti!", ["caffe", "letterario", "ritratti"], ["caffe", "letterario", "ritratti"], 1.0],
  ["Concerto jazz al Charity Café", "Jazz night con il quartetto", ["jazz", "charity", "cafe"], ["jazz", "night", "quartetto"], 0.540540540541],
  ["Mercatino dell'usato", "Mercatino solidale di Natale", ["mercatino", "dell", "usato"], ["mercatino", "solidale", "natale"], 0.577777777778],
  ["Ciclo di letture: La signora Dalloway", "Circolo di lettura - La Signora Dalloway", ["ciclo", "letture", "signora", "dalloway"], ["circolo", "lettura", "signora", "dalloway"], 0.935483870968],
  ["a«b c»d", "ab cd", [], [], 0],
  ["Straße Fest", "Strasse fest", ["strae", "fest"], ["strasse", "fest"], 0.909090909091]
];
for (const [a, b, ta, tb, s] of PY) {
  check(`tokens of ${JSON.stringify(a)}`, tokens(a), ta);
  check(`similarity ${JSON.stringify(a)} ~ ${JSON.stringify(b)}`, Math.round(similarity(tokens(a), tokens(b)) * 1e9) / 1e9, Math.round(s * 1e9) / 1e9);
}

function ev(id, type, title, start, extra) {
  const e = Object.assign({
    schema_version: '2.0', content_id: id, source: { type, url: `https://esempio.it/${id}` },
    article: { title }, pilot: { source_title: title, first_written_at: '2026-11-10T08:00:00Z' },
    event: { start_at_utc: start, end_at_utc: null, date_precision: 'start_only', venue: 'Sala Comune Esempio' },
    geography: { municipality_code: null }, quality: { requires_review: false, reject_reason: null, review_flags: [] },
    lifecycle: { status: 'active' },
  }, extra || {});
  return e;
}

console.log('same event, DEC-025 rule 4 (the October criteria)');
const f = features;
check('near-identical title on the same day is the same event',
  compare(f(ev('a', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z')), f(ev('b', 'facebook_event', 'FESTA DEL QUARTIERE – 2026', '2026-11-14T15:00:00Z'))), 'same');
check('near-identical title on another day is not',
  compare(f(ev('a', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z')), f(ev('b', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-28T15:00:00Z'))), null);
check('a near-identical title at two venues with no word in common goes to the queue (DEC-025 rule 4)',
  compare(f(ev('a', 'web_page', 'Ciclo di letture: La signora Dalloway', '2026-11-14T17:00:00Z', { event: { start_at_utc: '2026-11-14T17:00:00Z', venue: 'Biblioteca Esempio' } })),
          f(ev('b', 'facebook_event', 'Circolo di lettura - La Signora Dalloway', '2026-11-14T17:00:00Z', { event: { start_at_utc: '2026-11-14T17:00:00Z', venue: 'Libreria Altrove' } }))), 'doubt');
check('a near-identical title with one venue unknown goes to the queue: the places must coincide (DEC-025 rule 4)',
  compare(f(ev('a', 'web_page', 'Ciclo di letture: La signora Dalloway', '2026-11-14T17:00:00Z', { event: { start_at_utc: '2026-11-14T17:00:00Z', venue: 'Biblioteca Esempio' } })),
          f(ev('b', 'facebook_event', 'Circolo di lettura - La Signora Dalloway', '2026-11-14T17:00:00Z', { event: { start_at_utc: '2026-11-14T17:00:00Z', venue: null } }))), 'doubt');
check('two places that share only one generic word do not coincide',
  compare(f(ev('a', 'web_page', 'Open Day', '2026-11-14T08:00:00Z', { event: { start_at_utc: '2026-11-14T08:00:00Z', venue: 'Biblioteca Esempio' } })),
          f(ev('b', 'facebook_event', 'Open Day', '2026-11-14T08:00:00Z', { event: { start_at_utc: '2026-11-14T08:00:00Z', venue: 'Biblioteca Altrove' } }))), 'doubt');
check('two events with no place (online) go to the queue',
  compare(f(ev('a', 'web_page', 'Incontro online sul quartiere', '2026-11-14T17:00:00Z', { event: { start_at_utc: '2026-11-14T17:00:00Z', venue: null } })),
          f(ev('b', 'facebook_event', 'Incontro online sul quartiere', '2026-11-14T17:00:00Z', { event: { start_at_utc: '2026-11-14T17:00:00Z', venue: null } }))), 'doubt');
check('similar title, same day and venue is the same event',
  compare(f(ev('a', 'web_page', 'Ciclo di letture: La signora Dalloway', '2026-11-14T17:00:00Z')),
          f(ev('b', 'facebook_event', 'Circolo di lettura - La Signora Dalloway', '2026-11-14T17:00:00Z'))), 'same');
check('a weakly similar title on the same day is not the same event',
  compare(f(ev('a', 'web_page', 'Mercatino dell\'usato', '2026-11-14T09:00:00Z')), f(ev('b', 'facebook_event', 'Mercatino solidale di Natale', '2026-11-14T09:00:00Z'))), null);

console.log('the source title, DEC-025 rule 1');
{
  const thrown = (docs) => { try { mergeDuplicateEvents(docs); return null; } catch (e) { return e.message; } };
  const noName = ev('qn:roma:evt:facebook:9', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z', { pilot: {} });
  check('a file without pilot.source_title stops the merge and names the file',
    /qn:roma:evt:facebook:9: pilot\.source_title missing/.test(thrown([noName]) || ''), true);
  const ours = ev('qn:roma:evt:web:b', 'web_page', 'Mercatino solidale di Natale', '2026-11-14T15:00:00Z',
    { article: { title: 'Festa di Quartiere 2026' } });
  const fb = ev('qn:roma:evt:facebook:8', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z');
  check('our article title takes no part in the match',
    mergeDuplicateEvents([ours, fb]).some((d) => d.pilot.duplicate_of), false);
}

console.log('precedence and filling, DEC-025 rules 1-3');
{
  const web = ev('qn:roma:evt:web:aaaa', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z',
    { event: { start_at_utc: '2026-11-14T15:00:00Z', date_precision: 'start_only', venue: 'Sala Comune Esempio', latitude: null, longitude: null } });
  const fb = ev('qn:roma:evt:facebook:1', 'facebook_event', 'FESTA DEL QUARTIERE – 2026', '2026-11-14T15:00:00Z',
    { event: { start_at_utc: '2026-11-14T15:00:00Z', date_precision: 'start_only', venue: 'Sala Comune Esempio', latitude: 41.9, longitude: 12.5 } });
  const other = ev('qn:roma:evt:facebook:2', 'facebook_event', 'Torneo di scacchi', '2026-11-14T15:00:00Z');
  const out = mergeDuplicateEvents([fb, other, web]);
  const byId = Object.fromEntries(out.map((d) => [d.content_id, d]));
  check('the web page of the organiser comes before Facebook', PRECEDENCE.indexOf('web_page') < PRECEDENCE.indexOf('facebook_event'), true);
  check('the main element is the web page', byId['qn:roma:evt:facebook:1'].pilot.duplicate_of, 'qn:roma:evt:web:aaaa');
  check('the main element lists its duplicates', byId['qn:roma:evt:web:aaaa'].pilot.duplicates, ['qn:roma:evt:facebook:1']);
  check('coordinates missing on the web page come from Facebook',
    [byId['qn:roma:evt:web:aaaa'].event.latitude, byId['qn:roma:evt:web:aaaa'].event.longitude], [41.9, 12.5]);
  check('the main element says where each filled field came from',
    byId['qn:roma:evt:web:aaaa'].pilot.filled_from, { 'event.latitude': 'qn:roma:evt:facebook:1', 'event.longitude': 'qn:roma:evt:facebook:1' });
  check('the secondary copy stays, flagged, nothing deleted', [out.length, byId['qn:roma:evt:facebook:1'].quality.review_flags], [3, ['duplicate_suspected']]);
  check('an unrelated event is untouched', [byId['qn:roma:evt:facebook:2'].pilot.duplicate_of, byId['qn:roma:evt:facebook:2'].quality.review_flags], [undefined, []]);
  check('the input documents are not modified', fb.pilot.duplicate_of, undefined);
  const again = mergeDuplicateEvents([web, fb, other]);
  check('the result does not depend on input order',
    again.find((d) => d.content_id === 'qn:roma:evt:facebook:1').pilot.duplicate_of, 'qn:roma:evt:web:aaaa');
}

console.log('geography and Roma Today, DEC-025 rule 2');
{
  const web = ev('w1', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z',
    { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', latitude: null, longitude: null } });
  const cul = ev('c1', 'culture_roma', 'Festa di quartiere 2026', '2026-11-14T15:00:00Z',
    { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', latitude: 41.9, longitude: 12.5 },
      geography: { municipality_code: 'V', publication_zone_id: 'centocelle' } });
  const rt = ev('r1', 'roma_today', 'Festa di quartiere 2026', '2026-11-14T15:00:00Z',
    { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', booking_url: 'https://esempio.it/biglietti' } });
  const out = mergeDuplicateEvents([web, cul, rt]);
  const w = out.find((d) => d.content_id === 'w1');
  check('the municipality of another source is never copied', w.geography.municipality_code, null);
  check('coordinates move, and the place is marked for the gazetteer to resolve again', [w.event.latitude, w.pilot.geo_recompute], [41.9, { venue: 'Sala Comune Esempio', address: null, latitude: null, longitude: null }]);
  check('Roma Today gives no field, even one nobody else has', w.event.booking_url, undefined);
  const webV = Object.assign({}, web, { geography: { municipality_code: 'V', publication_zone_id: 'centocelle', geo_verification_status: 'human_verified' } });
  const v = mergeDuplicateEvents([webV, cul]).find((d) => d.content_id === 'w1');
  check('a human_verified geography takes no location evidence and is not recalculated', [v.event.latitude, v.pilot.geo_recompute, v.geography.publication_zone_id], [null, undefined, 'centocelle']);
  check('and says which place the copy gives', v.pilot.merge_about.geo_verified_conflict.map((x) => Object.keys(JSON.parse(x))), [['venue', 'address', 'latitude', 'longitude']]);
  check('different evidence sends it to the queue', [v.quality.review_flags.includes('geo_verified_conflict'), v.quality.requires_review], [true, true]);
}

console.log('identity, DEC-025 rule 3');
{
  const fb = ev('qn:roma:evt:facebook:9', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z',
    { pilot: { source_title: 'Festa di Quartiere 2026', first_written_at: '2026-11-09T08:00:00Z' },
      event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Esempio' } });
  const web = ev('qn:roma:evt:web:bbbb', 'web_page', 'Festa di quartiere 2026', '2026-11-14T16:00:00Z',
    { event: { start_at_utc: '2026-11-14T16:00:00Z', venue: 'Sala Comune Esempio' } });
  const out = mergeDuplicateEvents([web, fb]);
  const e = out.find((d) => d.content_id === 'qn:roma:evt:facebook:9');
  check('the element written first keeps its content_id, even below the lead', out.find((d) => d.content_id === 'qn:roma:evt:web:bbbb').pilot.duplicate_of, 'qn:roma:evt:facebook:9');
  check('it takes the leading source\'s fields', [e.event.start_at_utc, e.event.venue, e.pilot.lead], ['2026-11-14T16:00:00Z', 'Sala Comune Esempio', 'qn:roma:evt:web:bbbb']);
  check('and says where they came from', e.pilot.filled_from['event.start_at_utc'], 'qn:roma:evt:web:bbbb');
  check('written at the same time: the leading source gives the identity',
    mergeDuplicateEvents([Object.assign({}, fb, { pilot: { source_title: 'Festa di Quartiere 2026', first_written_at: '2026-11-10T08:00:00Z' } }), web])
      .find((d) => d.content_id === 'qn:roma:evt:facebook:9').pilot.duplicate_of, 'qn:roma:evt:web:bbbb');
}

console.log('doubt goes to the queue, DEC-025 rule 4');
{
  const a = ev('u1', 'web_page', 'Festa di Quartiere 2026', null, { event: { start_at_utc: null, venue: 'Sala Esempio' } });
  const b = ev('u2', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z');
  const out = mergeDuplicateEvents([a, b]);
  check('an undated event is not merged, both go to the queue', out.map((d) => [d.pilot.duplicate_of, d.quality.review_flags]),
    [[undefined, ['duplicate_doubt']], [undefined, ['duplicate_doubt']]]);
  const m1 = ev('m1', 'web_page', 'Il piccolo principe', '2026-11-14T15:00:00Z');
  const m2 = ev('m2', 'facebook_event', 'Il piccolo principe', '2026-11-14T19:30:00Z');
  check('the same title on the same day, hours apart: two performances, sent to the queue',
    mergeDuplicateEvents([m1, m2]).map((d) => [d.pilot.duplicate_of, d.quality.review_flags]),
    [[undefined, ['duplicate_doubt']], [undefined, ['duplicate_doubt']]]);
  const n1 = ev('n1', 'web_page', 'Il piccolo principe', '2026-11-14T19:00:00Z');
  check('within 60 minutes it is the same event', mergeDuplicateEvents([n1, m2])[1].pilot.duplicate_of, 'n1');
  const o1 = ev('o1', 'web_page', 'Open Day', '2026-11-14T08:00:00Z', { event: { start_at_utc: '2026-11-14T08:00:00Z', venue: 'Scuola Primaria Esempio' } });
  const o2 = ev('o2', 'facebook_event', 'Open Day', '2026-11-14T08:00:00Z', { event: { start_at_utc: '2026-11-14T08:00:00Z', venue: 'Palestra Altrove' } });
  check('a generic title at two different places on the same day is not merged (venues in conflict)',
    mergeDuplicateEvents([o1, o2]).map((d) => [d.pilot.duplicate_of, d.quality.review_flags]),
    [[undefined, ['duplicate_doubt']], [undefined, ['duplicate_doubt']]]);
  const c1 = ev('c1', 'web_page', 'Open Day', '2026-11-14T08:00:00Z', { event: { start_at_utc: '2026-11-14T08:00:00Z', venue: 'Scuola Esempio', latitude: 41.89, longitude: 12.49 } });
  const c2 = ev('c2', 'facebook_event', 'Open Day', '2026-11-14T08:00:00Z', { event: { start_at_utc: '2026-11-14T08:00:00Z', venue: 'Scuola Esempio', latitude: 41.92, longitude: 12.49 } });
  check('the same venue name more than 1 km apart is a conflict too', mergeDuplicateEvents([c1, c2])[1].pilot.duplicate_of, undefined);
  const c3 = Object.assign({}, c2, { event: Object.assign({}, c2.event, { latitude: 41.8905 }) });
  check('the same venue a few metres apart is the same event', mergeDuplicateEvents([c1, c3])[1].pilot.duplicate_of, 'c1');
  const j1 = ev('j1', 'web_page', '\u6625\u306e\u7948\u308a', '2026-11-14T15:00:00Z');
  const j2 = ev('j2', 'facebook_event', '\u590f\u306e\u591c', '2026-11-14T15:00:00Z', { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Palestra Altrove' } });
  check('titles that normalize to nothing never merge, and at different places they do not wait either',
    mergeDuplicateEvents([j1, j2]).map((d) => [d.pilot.duplicate_of, d.quality.review_flags]), [[undefined, []], [undefined, []]]);
  const j3 = ev('j3', 'facebook_event', '\u6625\u306e\u7948\u308a', '2026-11-14T15:00:00Z');
  check('two empty normalized titles on the same day at the same place go to the queue',
    mergeDuplicateEvents([j1, j3]).map((d) => [d.pilot.duplicate_of, d.quality.review_flags]), [[undefined, ['duplicate_doubt']], [undefined, ['duplicate_doubt']]]);
  const t1 = ev('t1', 'web_page', 'Il piccolo principe', '2026-11-14T00:00:00Z',
    { quality: { requires_review: false, reject_reason: null, review_flags: ['start_time_unknown'] } });
  check('a source that gives the day without the time is not merged, it waits',
    mergeDuplicateEvents([t1, n1]).map((d) => [d.pilot.duplicate_of, d.quality.review_flags.includes('duplicate_doubt')]), [[undefined, true], [undefined, true]]);
  const s = ev('s1', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z', { series: { is_series: true, next_occurrence: '2026-11-14T15:00:00Z' } });
  const out2 = mergeDuplicateEvents([s, b]);
  check('a series against a single event is not merged', out2.map((d) => d.pilot.duplicate_of), [undefined, undefined]);
}
console.log('doubt goes to the queue, DEC-025 rule 4');
{
  // similarity 0.808511 in CPython: above 0.72, below 0.85, and the venues differ
  const a = ev('x1', 'web_page', 'Laboratorio di origami', '2026-11-14T17:00:00Z', {
    event: { start_at_utc: '2026-11-14T17:00:00Z', date_precision: 'start_only', venue: 'Biblioteca Esempio' } });
  const b = ev('x2', 'facebook_event', 'Laboratorio di origami e kirigami', '2026-11-14T17:00:00Z', {
    event: { start_at_utc: '2026-11-14T17:00:00Z', date_precision: 'start_only', venue: 'Libreria Altrove' } });
  check('the pair sits in the doubt band', Math.round(similarity(tokens(a.pilot.source_title), tokens(b.pilot.source_title)) * 1e6) / 1e6, 0.808511);
  const out = mergeDuplicateEvents([a, b]);
  check('similar title, same day, different venue: not merged', out.map((d) => d.pilot.duplicate_of), [undefined, undefined]);
  check('both are flagged for review instead', out.map((d) => [d.quality.review_flags, d.quality.requires_review]),
    [[['duplicate_doubt'], true], [['duplicate_doubt'], true]]);
}

console.log('fields that go together, and an element still in the queue, DEC-025 rules 2-3');
{
  // the Facebook copy was written first, so it keeps its identity; the web page leads
  const fb = ev('qn:roma:evt:facebook:5', 'facebook_event', 'Il piccolo principe', '2026-11-14T18:00:00Z',
    { pilot: { source_title: 'Il piccolo principe', first_written_at: '2026-11-09T08:00:00Z' },
      event: { start_at_utc: '2026-11-14T18:00:00Z', end_at_utc: '2026-11-14T18:30:00Z', date_precision: 'exact', venue: 'Sala Comune Esempio', latitude: 41.9 } });
  const web = ev('qn:roma:evt:web:cccc', 'web_page', 'Il piccolo principe', '2026-11-14T19:00:00Z',
    { event: { start_at_utc: '2026-11-14T19:00:00Z', end_at_utc: null, date_precision: 'start_only', venue: 'Sala Comune Esempio' } });
  const e = mergeDuplicateEvents([fb, web]).find((d) => d.content_id === 'qn:roma:evt:facebook:5');
  check('the times move as one: the lead\'s start without an end never meets the copy\'s end',
    [e.event.start_at_utc, e.event.end_at_utc, e.event.date_precision], ['2026-11-14T19:00:00Z', null, 'start_only']);
  const half = ev('h1', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z',
    { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', latitude: 41.9, longitude: null } });
  const onlyLat = ev('h2', 'culture_roma', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z',
    { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', latitude: 41.95, longitude: null } });
  const both = ev('h3', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z',
    { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', latitude: 41.901, longitude: 12.5 } });
  const h = mergeDuplicateEvents([half, onlyLat, both]).find((d) => d.content_id === 'h1');
  check('latitude and longitude come from one source, the first that has both',
    [h.event.latitude, h.event.longitude, h.pilot.filled_from['event.latitude'], h.pilot.filled_from['event.longitude']], [41.901, 12.5, 'h3', 'h3']);
  const queued = Object.assign({}, fb, { pilot: Object.assign({}, fb.pilot, { review_pending: true }) });
  const out = mergeDuplicateEvents([queued, web]);
  const q = out.find((d) => d.content_id === 'qn:roma:evt:facebook:5');
  check('an element whose queue row is undecided keeps the fields the reviewer sees',
    [q.event.start_at_utc, q.event.end_at_utc, q.quality.review_flags.includes('merge_deferred')], ['2026-11-14T18:00:00Z', '2026-11-14T18:30:00Z', true]);
  check('the group waits as a whole: no copy is hidden while the reviewer looks',
    out.map((d) => [d.pilot.duplicate_of, d.quality.review_flags.includes('merge_deferred')]), [[undefined, true], [undefined, true]]);
}

console.log('reruns, order and unforeseen inputs (Codex review of #30)');
{
  check('similarity is the same in both orders (CPython: 0.6923 one way, 0.7692 the other)',
    [similarity(tokens('foxtrot alpha'), tokens('foxtrot opera')), similarity(tokens('foxtrot opera'), tokens('foxtrot alpha'))].map((x) => Math.round(x * 1e6) / 1e6), [0.692308, 0.692308]);
  const x1 = ev('o1', 'web_page', 'foxtrot alpha', '2026-11-14T15:00:00Z');
  const x2 = ev('o2', 'facebook_event', 'foxtrot opera', '2026-11-14T15:00:00Z');
  check('and so is the outcome', [mergeDuplicateEvents([x1, x2]).map((d) => d.pilot.duplicate_of), mergeDuplicateEvents([x2, x1]).map((d) => d.pilot.duplicate_of)], [[undefined, undefined], [undefined, undefined]]);

  const stale = ev('s9', 'facebook_event', 'Il piccolo principe', '2026-11-14T19:30:00Z',
    { pilot: { source_title: 'Il piccolo principe', first_written_at: '2026-11-10T08:00:00Z', duplicate_of: 's8' },
      quality: { requires_review: false, reject_reason: null, review_flags: ['duplicate_suspected'] } });
  const now = ev('s8', 'web_page', 'Il piccolo principe', '2026-11-14T15:00:00Z',
    { pilot: { source_title: 'Il piccolo principe', first_written_at: '2026-11-10T08:00:00Z', duplicates: ['s9'], lead: 's8' } });
  const re = mergeDuplicateEvents([now, stale]);
  check('a pair that no longer matches loses the old links, so the evening show is visible again',
    re.map((d) => [d.pilot.duplicate_of, d.pilot.duplicates, d.quality.review_flags.includes('duplicate_suspected')]), [[undefined, undefined, false], [undefined, undefined, false]]);
  check('and goes to the queue as a doubt', re.map((d) => d.quality.review_flags.includes('duplicate_doubt')), [true, true]);

  const first = mergeDuplicateEvents([
    ev('p1', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z', { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', latitude: null, longitude: null } }),
    ev('p2', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z', { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', latitude: 41.9, longitude: 12.5 } })]);
  const second = mergeDuplicateEvents(first);
  check('a rerun keeps the provenance of fields filled on the first run', second.find((d) => d.content_id === 'p1').pilot.filled_from,
    { 'event.latitude': 'p2', 'event.longitude': 'p2' });
  check('and gives the same links', second.map((d) => d.pilot.duplicate_of), first.map((d) => d.pilot.duplicate_of));

  const g1 = ev('c1', 'web_page', 'Il piccolo principe', '2026-11-14T15:00:00Z');
  const g2 = ev('c2', 'facebook_event', 'Il piccolo principe', '2026-11-14T15:00:00Z');
  const g3 = ev('c3', 'facebook_event', 'Il piccolo principe', '2026-11-14T18:00:00Z');
  const grp = mergeDuplicateEvents([g1, g2, g3]);
  check('a doubtful third copy keeps the pair unmerged: the whole group waits',
    grp.map((d) => [d.pilot.duplicate_of, d.quality.review_flags.includes('duplicate_doubt')]), [[undefined, true], [undefined, true], [undefined, true]]);

  const unknown = ev('u9', 'giornale_locale', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z');
  const fbk = ev('u8', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z');
  check('a source with no rank is not merged, it waits',
    mergeDuplicateEvents([unknown, fbk]).map((d) => [d.pilot.duplicate_of, d.quality.review_flags.includes('duplicate_doubt')]), [[undefined, true], [undefined, true]]);

  const thrown = (docs) => { try { mergeDuplicateEvents(docs); return null; } catch (e) { return e.message; } };
  check('a blank source title stops the merge', /b9: pilot\.source_title missing/.test(thrown([ev('b9', 'facebook_event', '   ', '2026-11-14T15:00:00Z')]) || ''), true);
  const bad = (w) => ev('w9', 'facebook_event', 'Festa', '2026-11-14T15:00:00Z', { pilot: { source_title: 'Festa', first_written_at: w } });
  check('30 February is not a first-written time', /w9: pilot\.first_written_at/.test(thrown([bad('2026-02-30T08:00:00Z')]) || ''), true);
  check('nor is hour 99', /w9: pilot\.first_written_at/.test(thrown([bad('2026-11-10T99:99:99Z')]) || ''), true);
  check('a real instant with milliseconds is', thrown([bad('2026-11-10T08:00:00.123Z')]), null);
}

console.log('second Codex review of #30: instants, review state, Roma Today, the link');
{
  const a = ev('t1', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z', { pilot: { source_title: 'Festa di Quartiere 2026', first_written_at: '2026-11-10T08:00:00.123Z' } });
  const b = ev('t2', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z', { pilot: { source_title: 'Festa di Quartiere 2026', first_written_at: '2026-11-10T08:00:00Z' } });
  check('first_written_at is compared as an instant: 08:00:00Z is before 08:00:00.123Z', mergeDuplicateEvents([a, b]).find((d) => d.content_id === 't1').pilot.duplicate_of, 't2');

  const m1 = ev('r1', 'web_page', 'Il piccolo principe', '2026-11-14T15:00:00Z');
  const m2 = ev('r2', 'facebook_event', 'Il piccolo principe', '2026-11-14T19:30:00Z');
  const once = mergeDuplicateEvents([m1, m2]);
  check('a doubt the merge raised sets requires_review', once.map((d) => d.quality.requires_review), [true, true]);
  const moved = once.map((d) => (d.content_id === 'r2' ? Object.assign({}, d, { pilot: Object.assign({}, d.pilot, { source_title: 'Torneo di scacchi' }) }) : d));
  check('when the pair is no longer related, the review the merge raised is withdrawn',
    mergeDuplicateEvents(moved).map((d) => [d.quality.requires_review, d.quality.review_flags.includes('duplicate_doubt')]), [[false, false], [false, false]]);
  const other = Object.assign({}, m2, { quality: { requires_review: true, reject_reason: null, review_flags: [] } });
  const kept = mergeDuplicateEvents(mergeDuplicateEvents([m1, other]).map((d) => (d.content_id === 'r2' ? Object.assign({}, d, { pilot: Object.assign({}, d.pilot, { source_title: 'Torneo di scacchi' }) }) : d)));
  check('a review another phase asked for stays', kept.find((d) => d.content_id === 'r2').quality.requires_review, true);
  const geo = { municipality_code: 'V', publication_zone_id: 'centocelle', geo_verification_status: 'human_verified' };
  const hv = ev('g1', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z', { geography: geo,
    pilot: { source_title: 'Festa di Quartiere 2026', first_written_at: '2026-11-09T08:00:00Z' }, event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', latitude: null, longitude: null } });
  const wc = ev('g2', 'culture_roma', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z', { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', latitude: 41.9, longitude: 12.5 } });
  const c1 = mergeDuplicateEvents([hv, wc]);
  check('a geography conflict raises a review', c1.find((d) => d.content_id === 'g1').quality.review_flags.includes('geo_verified_conflict'), true);
  const c2 = mergeDuplicateEvents([c1.find((d) => d.content_id === 'g1')]);
  check('and is cleared when the conflict is gone', [c2[0].quality.review_flags.includes('geo_verified_conflict'), c2[0].quality.requires_review], [false, false]);

  const rt1 = ev('qn:roma:evt:rt:b', 'roma_today', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z',
    { pilot: { source_title: 'Festa di Quartiere 2026', first_written_at: '2026-11-09T08:00:00Z' }, event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio' } });
  const rt2 = ev('qn:roma:evt:rt:a', 'roma_today', 'Festa di Quartiere 2026', '2026-11-14T15:30:00Z',
    { event: { start_at_utc: '2026-11-14T15:30:00Z', venue: 'Sala Comune Esempio Due', address: 'Via Inventata 1', latitude: 41.9, longitude: 12.5 } });
  const rt = mergeDuplicateEvents([rt1, rt2]).find((d) => d.content_id === 'qn:roma:evt:rt:b');
  check('a Roma Today lead gives the time', rt.event.start_at_utc, '2026-11-14T15:30:00Z');
  check('but no place', [rt.event.venue, rt.event.address, rt.event.latitude], ['Sala Comune Esempio', undefined, undefined]);

  const fbOld = ev('qn:roma:evt:facebook:4', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z',
    { pilot: { source_title: 'Festa di Quartiere 2026', first_written_at: '2026-11-09T08:00:00Z' }, event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', booking_url: 'https://esempio.it/fb-biglietti' } });
  const webLead = ev('qn:roma:evt:web:dddd', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z',
    { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', booking_url: 'https://esempio.it/biglietti' } });
  const kept2 = mergeDuplicateEvents([fbOld, webLead]).find((d) => d.content_id === 'qn:roma:evt:facebook:4');
  check('the element keeps its identity and its own source', [kept2.content_id, kept2.source.type], ['qn:roma:evt:facebook:4', 'facebook_event']);
  check('and publishes the lead\'s link and booking link', [kept2.pilot.lead_url, kept2.event.booking_url], ['https://esempio.it/qn:roma:evt:web:dddd', 'https://esempio.it/biglietti']);
  check('a rerun after the pair splits drops the lead link',
    mergeDuplicateEvents([kept2]).map((d) => [d.pilot.lead_url, d.pilot.filled_from && d.pilot.filled_from['pilot.lead_url']]), [[undefined, undefined]]);
}

console.log('third Codex review of #30: long Roman numerals, review ownership, refreshed fields');
{
  check('a Roman numeral of any length is an identifier', [...identifiers('Festival cinema XXVI')], ['xxvi']);
  const e25 = ev('x25', 'web_page', 'Festival cinema XXV', '2026-11-14T15:00:00Z');
  const e26 = ev('x26', 'facebook_event', 'Festival cinema XXVI', '2026-11-14T15:00:00Z');
  check('«XXV» and «XXVI» are two editions, not one', compare(f(e25), f(e26)), 'doubt');

  const m1 = ev('k1', 'web_page', 'Il piccolo principe', '2026-11-14T15:00:00Z',
    { quality: { requires_review: false, reject_reason: null, review_flags: ['identity_from_listing'] } });
  const m2 = ev('k2', 'facebook_event', 'Il piccolo principe', '2026-11-14T19:30:00Z');
  const split = (docs) => docs.map((d) => (d.content_id === 'k2' ? Object.assign({}, d, { pilot: Object.assign({}, d.pilot, { source_title: 'Torneo di scacchi' }) }) : d));
  const once = mergeDuplicateEvents([m1, m2]);
  check('a flag that was already there does not keep the merge\'s review alive',
    mergeDuplicateEvents(split(once)).find((d) => d.content_id === 'k1').quality.requires_review, false);
  const later = once.map((d) => (d.content_id === 'k1' ? Object.assign({}, d, { quality: Object.assign({}, d.quality, { review_flags: d.quality.review_flags.concat('zone_unknown') }) }) : d));
  check('a reason another phase adds afterwards keeps the review',
    mergeDuplicateEvents(split(later)).find((d) => d.content_id === 'k1').quality.requires_review, true);

  const web = ev('w5', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z', { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio' } });
  const fb10 = ev('f5', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z', { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', price_text: '10 euro' } });
  const first = mergeDuplicateEvents([web, fb10]);
  check('the first run takes the price from Facebook', first.find((d) => d.content_id === 'w5').event.price_text, '10 euro');
  const changed = first.map((d) => (d.content_id === 'f5' ? Object.assign({}, d, { event: Object.assign({}, d.event, { price_text: '20 euro' }) }) : d));
  const again = mergeDuplicateEvents(changed).find((d) => d.content_id === 'w5');
  check('a rerun takes the donor\'s current value, with its provenance', [again.event.price_text, again.pilot.filled_from['event.price_text']], ['20 euro', 'f5']);
  const alone = mergeDuplicateEvents([first.find((d) => d.content_id === 'w5')])[0];
  check('when the pair splits, a filled field goes back to the element\'s own value', [alone.event.price_text, alone.pilot.filled_from, alone.pilot.native], [null, undefined, undefined]);

  const fbOld = ev('qn:roma:evt:facebook:6', 'facebook_event', 'Il piccolo principe', '2026-11-14T18:00:00Z',
    { pilot: { source_title: 'Il piccolo principe', first_written_at: '2026-11-09T08:00:00Z' }, event: { start_at_utc: '2026-11-14T18:00:00Z', venue: 'Sala Comune Esempio' } });
  const lead = ev('qn:roma:evt:web:eeee', 'web_page', 'Il piccolo principe', '2026-11-14T18:30:00Z', { event: { start_at_utc: '2026-11-14T18:30:00Z', venue: 'Sala Comune Esempio' } });
  const merged = mergeDuplicateEvents([fbOld, lead]).find((d) => d.content_id === 'qn:roma:evt:facebook:6');
  check('the lead\'s time replaces the element\'s', merged.event.start_at_utc, '2026-11-14T18:30:00Z');
  check('and the element\'s own time comes back when the pair splits', mergeDuplicateEvents([merged])[0].event.start_at_utc, '2026-11-14T18:00:00Z');
}

console.log('an element a person discarded in the queue, or removed on request (review-queue.js; DEC-102; DEC-025 rule 4)');
{
  const of = (id, type, title, more) => ev(id, type, title, '2026-11-14T15:00:00Z', Object.assign({ event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Esempio' }, quality: { requires_review: false, reject_reason: null, review_flags: [] } }, more));
  const a = of('qn:roma:evt:facebook:1', 'facebook_event', 'Festa di quartiere 2026');
  const b = of('qn:roma:evt:web:b', 'web_page', 'Festa di quartiere 2026');
  const off = (d) => Object.assign({}, d, { lifecycle: { status: 'discarded' } });
  const [lead, dup] = mergeDuplicateEvents([a, b]);
  const seen = (d) => [d.pilot.duplicate_of || null, d.quality.review_flags, d.quality.requires_review];
  const alone = mergeDuplicateEvents([off(lead), dup]);
  check('its copy is a copy no more, and is asked before it comes out', alone.map(seen), [[null, [], false], [null, ['copy_discarded'], true]]);
  check('the same at every run, and not when the discarded one is gone', [mergeDuplicateEvents(alone), mergeDuplicateEvents([alone[1]])].map((o) => seen(o[o.length - 1])), [[null, ['copy_discarded'], true], [null, [], false]]);
  const [hidden, shown] = [lead, dup].sort((d) => (d.pilot.duplicate_of ? -1 : 1));
  const pending = Object.assign({}, hidden, { pilot: Object.assign({}, hidden.pilot, { review_pending: true }) });
  const removed = Object.assign({}, lead, { lifecycle: { status: 'removed_on_request' } });
  check('one removed on request is the same (DEC-102)', mergeDuplicateEvents([removed, dup]).map(seen), alone.map(seen));
  check('a copy in the queue whose element is no longer here is one no more, and only then', [[pending], [shown, pending]].map((docs) => mergeDuplicateEvents(docs).pop().pilot.duplicate_of || null), [null, shown.content_id]);
  const c = of('qn:roma:evt:culture:c', 'culture_roma', 'Festa di quartiere 2026');
  const [x, , z] = mergeDuplicateEvents([a, off(b), c]);
  check('the other two are one event, asked once, on the element that stays', [seen(z), z.pilot.duplicates, seen(x)], [[null, ['copy_discarded'], true], [a.content_id], [c.content_id, ['duplicate_suspected'], false]]);
  const about = (docs) => mergeDuplicateEvents(docs).map((d) => d.pilot.merge_about).find(Boolean);
  const was = (d, status) => `${d.content_id} ${status}`;
  const both = mergeDuplicateEvents([off(a), off(b), c]);
  check('each question says which copies it is about, the same at every run, and nothing when it is over', [about([off(a), b, c]), about([removed, b, c]), about([off(a), off(b), c]), about(both), about([both[2]])],
    [...['discarded', 'removed_on_request'].map((s) => ({ copy_discarded: [was(a, s)] })), ...Array(2).fill({ copy_discarded: [a, b].map((d) => was(d, 'discarded')) }), undefined]);
  check('another event is left alone', seen(mergeDuplicateEvents([off(a), of('qn:roma:evt:web:d', 'web_page', 'Torneo di scacchi', { event: { start_at_utc: '2026-11-20T15:00:00Z', venue: 'Palestra Esempio' } })])[1]), [null, [], false]);
}

console.log('fourth Codex review of #30: the link of an element still in the queue');
{
  const fbOld = ev('qn:roma:evt:facebook:7', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z',
    { pilot: { source_title: 'Festa di Quartiere 2026', first_written_at: '2026-11-09T08:00:00Z' } });
  const web = ev('qn:roma:evt:web:ffff', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z');
  const merged = mergeDuplicateEvents([fbOld, web]);
  const pending = merged.map((d) => (d.content_id === 'qn:roma:evt:facebook:7' ? Object.assign({}, d, { pilot: Object.assign({}, d.pilot, { review_pending: true }) }) : d));
  const again = mergeDuplicateEvents(pending).find((d) => d.content_id === 'qn:roma:evt:facebook:7');
  check('an element still in the queue keeps the lead link the reviewer sees', [again.pilot.lead_url, again.pilot.filled_from['pilot.lead_url']], ['https://esempio.it/qn:roma:evt:web:ffff', 'qn:roma:evt:web:ffff']);
}

console.log('fifth Codex review of #30: verified geography against every copy, a pending copy');
{
  const geo = { municipality_code: 'V', publication_zone_id: 'centocelle', geo_verification_status: 'human_verified' };
  const lead = ev('v1', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z',
    { geography: geo, event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', latitude: 41.9, longitude: 12.5 } });
  const near = ev('v2', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z',
    { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', latitude: 41.9036, longitude: 12.5 } });
  const o = mergeDuplicateEvents([lead, near]);
  const kept = o.find((d) => d.content_id === 'v1');
  check('a verified lead with its own place still meets a copy 400 m away: the difference goes to the queue',
    [kept.quality.review_flags.includes('geo_verified_conflict'), kept.quality.requires_review, kept.event.latitude], [true, true, 41.9]);

  const web = ev('qn:roma:evt:web:gggg', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z');
  const copy = ev('qn:roma:evt:facebook:8', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z',
    { pilot: { source_title: 'Festa di Quartiere 2026', first_written_at: '2026-11-10T08:00:00Z', review_pending: true } });
  const g = mergeDuplicateEvents([web, copy]);
  check('a copy still in the queue is not hidden, and the group waits',
    g.map((d) => [d.pilot.duplicate_of, d.quality.review_flags.includes('merge_deferred')]), [[undefined, true], [undefined, true]]);
}

console.log('follow-up of #30: Roman numerals to C, a source that writes its own value');
{
  check('XL, XLV and XC are identifiers', [...identifiers('Festival XL XLV XC')], ['xl', 'xlv', 'xc']);
  check('so is the additive XXXXV', [...identifiers('Festival cinema XXXXV')], ['xxxxv']);
  check('«ci» and «li» stay Italian words', [...identifiers('Ci vediamo, li aspettiamo')], []);
  const e45 = ev('y45', 'web_page', 'Festival cinema XLV', '2026-11-14T15:00:00Z');
  const e46 = ev('y46', 'facebook_event', 'Festival cinema XLVI', '2026-11-14T15:00:00Z');
  check('«XLV» and «XLVI» are two editions', compare(f(e45), f(e46)), 'doubt');
  const a1 = ev('xa', 'web_page', 'Festival cinema XXXXV', '2026-11-14T15:00:00Z');
  const a2 = ev('xb', 'facebook_event', 'Festival cinema XXXXVI', '2026-11-14T15:00:00Z');
  check('and so are «XXXXV» and «XXXXVI»', compare(f(a1), f(a2)), 'doubt');

  const web = ev('w7', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z', { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio' } });
  const fb = ev('f7', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z', { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', price_text: '10 euro' } });
  const first = mergeDuplicateEvents([web, fb]);
  const own = first.map((d) => (d.content_id === 'w7' ? Object.assign({}, d, { event: Object.assign({}, d.event, { price_text: '15 euro' }) }) : d));
  const again = mergeDuplicateEvents(own).find((d) => d.content_id === 'w7');
  check('a value the element\'s own source writes after a merge stays', [again.event.price_text, again.pilot.filled_from['event.price_text']], ['15 euro', undefined]);
  const untouched = mergeDuplicateEvents(first).find((d) => d.content_id === 'w7');
  check('a value the merge set is still taken again from the donor', [untouched.event.price_text, untouched.pilot.filled_from['event.price_text']], ['10 euro', 'f7']);
}

console.log('first Codex review of #31: units restored together, Roman numerals bounded at C');
{
  check('additive forms stop at C: 40 X is not an identifier', [...identifiers('Festival ' + 'X'.repeat(40))], []);
  check('nor are standard forms above C', [...identifiers('Festival CXL')], []);
  check('XC and XCIX still are', [...identifiers('Festival XC XCIX')], ['xc', 'xcix']);

  const web = ev('w8', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z', { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', latitude: null, longitude: null } });
  const fb = ev('f8', 'facebook_event', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z', { event: { start_at_utc: '2026-11-14T15:00:00Z', venue: 'Sala Comune Esempio', latitude: 41.9, longitude: 12.5 } });
  const first = mergeDuplicateEvents([web, fb]);
  const own = first.map((d) => (d.content_id === 'w8' ? Object.assign({}, d, { event: Object.assign({}, d.event, { latitude: 41.903, longitude: 12.5 }) }) : d));
  const again = mergeDuplicateEvents(own).find((d) => d.content_id === 'w8');
  check('a coordinate pair the source rewrites, one value equal to the old one, stays whole',
    [again.event.latitude, again.event.longitude, again.pilot.filled_from['event.latitude']], [41.903, 12.5, undefined]);
}

console.log('short identifiers, DEC-025 rule 4');
{
  check('numbers, Roman numerals and single letters are identifiers', [...identifiers('Corso 1 - IX edizione, Sala B')].sort(), ['1', 'b', 'ix']);
  check('one-letter Italian words and elisions are not', [...identifiers("L'arte e i giochi a Roma, c'è posto")], []);
  const at = (id, type, title, venue) => ev(id, type, title, '2026-11-14T17:00:00Z', { event: { start_at_utc: '2026-11-14T17:00:00Z', venue } });
  check('«Corso 1» and «Corso 2» are not merged', compare(f(at('a', 'web_page', 'Corso di ceramica 1', 'Sala Comune Esempio')), f(at('b', 'facebook_event', 'Corso di ceramica 2', 'Sala Comune Esempio'))), 'doubt');
  check('«IX» and «XI» are not merged', compare(f(at('a', 'web_page', 'Rassegna corale IX', 'Sala Comune Esempio')), f(at('b', 'facebook_event', 'Rassegna corale XI', 'Sala Comune Esempio'))), 'doubt');
  check('«Sala A» and «Sala B» are not the same place', compare(f(at('a', 'web_page', 'Laboratorio di ceramica', 'Centro Esempio Sala A')), f(at('b', 'facebook_event', 'Laboratorio di ceramica', 'Centro Esempio Sala B'))), 'doubt');
  check('the same identifiers still merge', compare(f(at('a', 'web_page', 'Corso di ceramica 1', 'Sala Comune Esempio')), f(at('b', 'facebook_event', 'CORSO DI CERAMICA – 1', 'Sala Comune Esempio'))), 'same');
  check('an elision is not an identifier', compare(f(at('a', 'web_page', "L'Open Day della scuola", 'Scuola Esempio')), f(at('b', 'facebook_event', 'Open Day della scuola', 'Scuola Esempio'))), 'same');
}

console.log('precedence inside a rank and whole groups, DEC-025 rules 1 and 4');
{
  check('the organiser site is one rank, read directly or reached through a link', PRECEDENCE, ['web_page', 'culture_roma', 'facebook_event', 'roma_today']);
  const own = ev('qn:roma:evt:web:zzzz', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z');
  const list = ev('qn:roma:evt:web:aaaa', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z',
    { quality: { requires_review: false, reject_reason: null, review_flags: ['identity_from_listing'] } });
  const out = mergeDuplicateEvents([list, own]);
  check('inside a rank the event\'s own page leads a listing, whatever the content_id', out.find((d) => d.content_id === 'qn:roma:evt:web:aaaa').pilot.duplicate_of, 'qn:roma:evt:web:zzzz');
  check('and the order of arrival does not change it', mergeDuplicateEvents([own, list]).find((d) => d.content_id === 'qn:roma:evt:web:aaaa').pilot.duplicate_of, 'qn:roma:evt:web:zzzz');
  const g1 = ev('g1', 'web_page', 'Il piccolo principe', '2026-11-14T15:00:00Z');
  const g2 = ev('g2', 'facebook_event', 'Il piccolo principe', '2026-11-14T15:40:00Z');
  const g3 = ev('g3', 'facebook_event', 'Il piccolo principe', '2026-11-14T16:20:00Z');
  const chain = mergeDuplicateEvents([g1, g2, g3]);
  check('a chain of same-event pairs whose ends are not the same event is not merged', chain.map((d) => d.pilot.duplicate_of), [undefined, undefined, undefined]);
  check('the whole group goes to the queue', chain.map((d) => [d.quality.review_flags, d.quality.requires_review]),
    [[['duplicate_doubt'], true], [['duplicate_doubt'], true], [['duplicate_doubt'], true]]);
  const noWritten = ev('qn:roma:evt:facebook:7', 'facebook_event', 'Festa', '2026-11-14T15:00:00Z', { pilot: { source_title: 'Festa' } });
  let msg = null; try { mergeDuplicateEvents([noWritten]); } catch (e) { msg = e.message; }
  check('a file without pilot.first_written_at stops the merge and names the file', /qn:roma:evt:facebook:7: pilot\.first_written_at missing/.test(msg || ''), true);
}

console.log('DEC-102, DEC-024 point 3 — an event found on a registry page waits for the owner, outside the merge');
{
  const event = (start, over) => Object.assign({ start_at_utc: start, end_at_utc: null, date_precision: 'start_only', venue: 'Sala Comune Esempio', booking_url: null }, over);
  const one = (id, type, written, over, pilot) => ev(id, type, 'Festa di Quartiere 2026', null,
    { event: event('2026-11-14T15:00:00Z', over), pilot: Object.assign({ source_title: 'Festa di Quartiere 2026', first_written_at: `2026-11-${written}T08:00:00Z` }, pilot) });
  const page = (id, written, pilot) => one(id, 'facebook_event', written, { start_at_utc: '2026-11-14T15:30:00Z', booking_url: 'https://biglietti.example/pagina' }, Object.assign({ da_approvare: true }, pilot));
  const links = (d) => [d.pilot.duplicate_of, d.pilot.lead_url, d.pilot.duplicates, d.event.start_at_utc, d.event.booking_url, d.quality.review_flags];
  const own = (d) => links(JSON.parse(JSON.stringify(d)));
  for (const [label, docs] of [
    ['written first, it does not hide the one the owner collected', [page('fb:1', '01'), one('fb:2', 'facebook_event', '10')]],
    ['written after, it gives the owner\'s neither its link nor its fields', [one('fb:2', 'facebook_event', '01'), page('fb:1', '10')]],
    ['nor does it hide the organiser\'s own page', [page('fb:1', '01'), one('web:2', 'web_page', '10')]],
  ]) check(label, mergeDuplicateEvents(docs).map(links), docs.map(own));
  const byName = page('fb:1', '01'); delete byName.pilot.da_approvare; byName.source.discovery_strategy = 'registry_page';
  check('its provenance is enough to know it', mergeDuplicateEvents([byName, one('fb:2', 'facebook_event', '10')]).map((d) => d.pilot.duplicate_of), [undefined, undefined]);
  check('and one the owner collected merges as before', mergeDuplicateEvents([one('fb:1', 'facebook_event', '01', {}, { da_approvare: false }), one('fb:2', 'facebook_event', '10')])[1].pilot.duplicate_of, 'fb:1');
  const nameless = page('fb:1', '01'); delete nameless.pilot.source_title;
  check('it stops no merge either', mergeDuplicateEvents([nameless, one('fb:2', 'facebook_event', '10')]).length, 2);
  for (const pending of [false, true]) {
    const before = [one('fb:2', 'facebook_event', '01'), page('fb:1', '10', { da_approvare: false })];
    const tied = mergeDuplicateEvents(before);
    check('(an earlier run had tied them)', [tied[0].pilot.lead_url, tied[1].pilot.duplicate_of], ['https://esempio.it/fb:1', 'fb:2']);
    tied[0].pilot.review_pending = pending; tied[1].pilot.da_approvare = true;
    check(`the links and the fields of an earlier run go away${pending ? ', from an element in the queue too' : ''}`, mergeDuplicateEvents(tied).map(links), before.map(own));
  }
  const node = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'workflows', 'staging_C_fusion.json'), 'utf8')).nodes.find((n) => n.name === 'Fusione');
  check('the node of staging_C_fusion is this file', node.parameters.jsCode, fs.readFileSync(FILE, 'utf8'));
}

console.log('CONTRATTI.md section 7, «La coda» — a copy a person has to look at makes its group wait');
{
  const { FLAG_ONLY, inReview } = require(FILE);
  const codes = require('../gazetteer/gazetteer.json').reject_reasons;
  check('the codes that only flag are the ones of the gazetteer', [...FLAG_ONLY].sort(), codes.filter((c) => !c.blocks_publication).map((c) => c.code).sort());
  const pair = (quality, whose) => {
    const docs = [ev('fb:1', 'facebook_event', 'Festa di Quartiere 2026', null), ev('web:2', 'web_page', 'Festa di Quartiere 2026', null)];
    docs[0].event = { start_at_utc: '2026-11-14T15:00:00Z', end_at_utc: null, date_precision: 'start_only', venue: 'Sala Comune Esempio' };
    docs[1].event = { start_at_utc: '2026-11-14T15:00:00Z', end_at_utc: '2026-11-29T15:00:00Z', date_precision: 'exact', venue: 'Sala Comune Esempio' };
    docs[1].pilot = Object.assign({}, docs[1].pilot, { first_written_at: '2026-11-11T08:00:00Z' });
    docs[whose].quality = Object.assign({}, docs[whose].quality, quality);
    return docs;
  };
  const seen = (docs) => mergeDuplicateEvents(docs).map((d) => [d.event.end_at_utc, d.pilot.duplicate_of, d.pilot.lead_url, d.quality.review_flags.includes('merge_deferred')]);
  const waits = [[null, undefined, undefined, true], ['2026-11-29T15:00:00Z', undefined, undefined, true]];
  const merged = [['2026-11-29T15:00:00Z', undefined, 'https://esempio.it/web:2', false], ['2026-11-29T15:00:00Z', 'fb:1', undefined, false]];
  const dated = { requires_review: true, review_flags: ['second_verification_date'] };
  check('(without a doubt the two merge, and the end comes from the source that leads)', seen(pair({}, 1)), merged);
  check('a date in doubt on the source that leads: nothing moves and nothing is hidden', seen(pair(dated, 1)), waits);
  check('the same when the doubt is on the element that stays', seen(pair(dated, 0)), waits);
  check('and with a code that blocks, or a review asked without a reason', [{ reject_reason: 'zone_unknown' }, { requires_review: true }, { requires_review: undefined }].map((q) => seen(pair(q, 1))), [waits, waits, waits]);
  check('a code that only flags stops no merge', [{ reject_reason: 'no_image' }, { requires_review: true, reject_reason: 'no_image' }].map((q) => seen(pair(q, 1)).map((x) => x[1])), [[undefined, 'fb:1'], [undefined, 'fb:1']]);
  check('nor does a flag that asks no review', seen(pair({ review_flags: ['start_time_approximate'] }, 1))[1][1], 'fb:1');
  const first = mergeDuplicateEvents(pair({}, 1));
  first[1].quality = Object.assign({}, first[1].quality, dated);
  check('a doubt that comes later takes back what an earlier run had moved', seen(first), waits);
  first[1].quality = Object.assign({}, first[1].quality, { requires_review: false, review_flags: [] });
  check('and the first run after the decision merges', seen(mergeDuplicateEvents(first)), merged);
  check('the review the merge asked for itself is not a doubt of the element', inReview(ev('a', 'web_page', 'Festa', null)), false);
}

console.log('DEC-025 rule 2 — the zone is resolved again only when the place changes');
{
  const at = (id, type, day, over) => ev(id, type, 'Festa di Quartiere 2026', null, { event: Object.assign({ start_at_utc: '2026-11-14T15:00:00Z', end_at_utc: null, date_precision: 'start_only', venue: 'Sala Comune Esempio', address: null, latitude: null, longitude: null }, over),
    pilot: { source_title: 'Festa di Quartiere 2026', first_written_at: `2026-11-${day}T08:00:00Z` } });
  const start = () => [at('fb:1', 'facebook_event', '10'), at('web:2', 'web_page', '11', { address: 'Via Inventata 10' })];
  const resolved = (docs) => docs.map((d) => { const x = JSON.parse(JSON.stringify(d)); delete x.pilot.geo_recompute; return x; });
  const marks = (docs) => docs.map((d) => d.pilot.geo_recompute);
  const OWN = { venue: 'Sala Comune Esempio', address: null, latitude: null, longitude: null };
  const one = mergeDuplicateEvents(start());
  check('first run: the element takes the address, and its zone is to resolve', [one[0].event.address, marks(one)], ['Via Inventata 10', [OWN, undefined]]);
  check('a run before the zone is resolved keeps the mark', marks(mergeDuplicateEvents(one)), [OWN, undefined]);
  const three = mergeDuplicateEvents(resolved(one));
  check('third run, after the zone is resolved: the same place, no mark', [three[0].event.address, marks(three)], ['Via Inventata 10', [undefined, undefined]]);
  const moved = resolved(three); moved[1].event.address = 'Via Inventata 99';
  check('the source changes the address: to resolve again', [mergeDuplicateEvents(moved)[0].event.address, marks(mergeDuplicateEvents(moved))], ['Via Inventata 99', [{ ...OWN, address: 'Via Inventata 10' }, undefined]]);
  const alone = mergeDuplicateEvents([resolved(three)[0]]);
  check('the copy is gone: the element goes back to its own place, to resolve again', [alone[0].event.address, marks(alone)], [null, [{ ...OWN, address: 'Via Inventata 10' }]]);
  const person = resolved(three); person[0].geography = { geo_verification_status: 'human_verified' }; person[0].pilot.geo_recompute = true;
  check('a zone a person set is never to resolve', marks(mergeDuplicateEvents(person)), [undefined, undefined]);
  const doubt = (docs, asked) => docs.map((d) => (d.content_id === 'web:2' ? Object.assign({}, d, { quality: Object.assign({}, d.quality, { requires_review: asked, reject_reason: asked ? 'editorial_uncertain' : null }) }) : d));
  const parted = mergeDuplicateEvents(doubt(one, true));
  check('the source goes to the queue before the zone is resolved: the old place is back, with the zone it already has', [parted[0].event.address, marks(parted)], [null, [undefined, undefined]]);
  check('and the mark comes back with the merge', marks(mergeDuplicateEvents(doubt(parted, false))), [OWN, undefined]);
  const seen = (docs) => [docs[0].event.address, docs[0].geography.publication_zone_id, docs[0].pilot.geo_recompute, docs[0].quality.review_flags];
  const byHand = JSON.parse(JSON.stringify(one)); Object.assign(byHand[0].geography, { publication_zone_id: 'prati', geo_verification_status: 'human_verified' });
  const after = mergeDuplicateEvents(byHand);
  check('a zone verified by a person after the merge keeps the place it was verified on', seen(after), ['Via Inventata 10', 'prati', undefined, []]);
  check('also when the source goes to the queue, or is gone', [seen(mergeDuplicateEvents(doubt(after, true))).slice(0, 3), seen(mergeDuplicateEvents([after[0]])).slice(0, 3)], [['Via Inventata 10', 'prati', undefined], ['Via Inventata 10', 'prati', undefined]]);
  const turned = JSON.parse(JSON.stringify(after)); turned[1].event.address = 'Via Inventata 99';
  check('and another place at the source is a conflict for a person', seen(mergeDuplicateEvents(turned)), ['Via Inventata 10', 'prati', undefined, ['geo_verified_conflict']]);
  const text = JSON.stringify(one);
  check('a run that changes nothing gives back the same bytes', JSON.stringify(mergeDuplicateEvents(one)) === text, true);
}

console.log('Phase 3.4 — a period keeps the identity of its series, and is compared as one');
{
  const long = ev('qn:roma:evt:facebook:1-series', 'facebook_event', 'Mercatino di piazza', '2026-10-18T08:00:00Z', { series: null, occurrences: null, event: { start_at_utc: '2026-10-18T08:00:00Z', end_at_utc: '2026-12-20T17:00:00Z', date_precision: 'exact', venue: 'Sala Comune Esempio' } });
  const web = ev('qn:roma:evt:web:ottobre', 'web_page', 'Mercatino di piazza', '2026-10-18T08:00:00Z');
  const out = mergeDuplicateEvents([long, web]);
  check('a period against one date of the same name: a doubt, and no date disappears', out.map((d) => [d.pilot.duplicate_of, d.event.end_at_utc, d.quality.review_flags]), [[undefined, '2026-12-20T17:00:00Z', ['duplicate_doubt']], [undefined, web.event.end_at_utc, ['duplicate_doubt']]]);
}

console.log('n8n adapter branch — exact committed file, stubbed $input/require');
{
  const src = fs.readFileSync(FILE, 'utf8');
  const fn = new Function('$input', 'require', src);
  const items = [ev('w', 'web_page', 'Festa di Quartiere 2026', '2026-11-14T15:00:00Z'),
                 ev('f', 'facebook_event', 'FESTA DEL QUARTIERE – 2026', '2026-11-14T15:00:00Z')].map((json) => ({ json }));
  const out = fn({ all: () => items }, require);
  check('adapter returns one item per input', out.length, 2);
  check('adapter marks the Facebook copy as the duplicate', out[1].json.pilot.duplicate_of, 'w');
}

console.log('');
if (failures === 0) { console.log(`ALL PASS (${checks} checks)`); process.exit(0); }
console.log(`${failures} of ${checks} checks FAILED`);
process.exit(1);

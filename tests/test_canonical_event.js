/**
 * Acceptance of code-nodes/canonical-event.js (specification v2.5, Phases 1.3, 1.4, 2.4, 3.3, 3.4, 6.1,
 * 5.1, 5.3, 6.2 and Part III; DEC-015, DEC-024 point 3, DEC-027, DEC-042, DEC-101, DEC-102). Every event
 * here is invented. The chain with the three nodes that run between its stages uses the committed
 * files, and whether a file is published is asked to tools/site/project_events.py itself.
 *
 * Run: node tests/test_canonical_event.js   (exit 0 and "ALL PASS" required)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const nodes = path.join(__dirname, '..', 'code-nodes');
const c = require(path.join(nodes, 'canonical-event.js'));
const { dedupeSourceEvents } = require(path.join(nodes, 'dedupe-source-events.js'));
const { computeEventEnd } = require(path.join(nodes, 'parse-duration.js'));
const { computeSourceHash } = require(path.join(nodes, 'compute-source-hash.js'));
const { verifiedRecord } = require(path.join(nodes, 'event-review.js'));
const { mergeDuplicateEvents } = require(path.join(nodes, 'merge-duplicate-events.js'));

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

const NOW = '2026-09-01T08:00:00.000Z';
const RUN = { discovery_strategy: 'manual_url_collection', retrieved_at: '2026-08-31T10:00:00Z', collected_at: '2026-08-30T10:00:00Z', original: 'originale_inventato.json' };
const at = (retrieved_at) => Object.assign({}, RUN, { retrieved_at });
const LATER = at('2026-09-01T07:30:00Z');
const LONG = 'Un incontro inventato sulla storia del mercato rionale, aperto a chiunque abiti nel quartiere.';
const raw = (over) => Object.assign({
  id: '1000000000000001', url: 'https://www.facebook.com/events/1000000000000001/', inputUrl: 'https://www.facebook.com/events/1000000000000001/',
  name: 'Il mercato racconta', description: LONG, utcStartDate: '2026-09-25T18:00:00.000Z', duration: '2 hr', isOnline: false, isCanceled: false,
  location: { id: '77', name: 'Biblioteca Inventata', streetAddress: 'Via Inventata 10', city: 'Roma', countryCode: 'IT', latitude: 41.9, longitude: 12.5, placeType: 'PLACE' },
  organizators: [{ id: '500', name: 'Associazione Inventata', url: 'https://www.facebook.com/associazioneinventata' }],
  ticketsInfo: { price: null, buyUrl: 'https://biglietti.example/1' }, imageUrl: 'https://cdn.example/a.jpg?oh=1', childEvents: [], hasChildEvents: false,
}, over);
const GEO = { publication_zone_id: 'prati', neighbourhood_id: null, geo_level: 'zone', municipality_code: 'I', geo_basis: 'explicit_address',
  geo_verification_status: 'ai_single_pass', geo_conflict: false, geo_logic_revision: 5 };
const READY = { geography: GEO, geo: { reject_reason: null }, editorial: { editorial_class: 'local_interest', editorial_basis: 'identified_content', content_type: 'event' },
  article: { title: 'La storia del mercato in biblioteca' }, verification: { passed: true, reject_reason: null, flags: [] } };
/** The same steps as the workflow: source, dedupe, hash, duration. */
function prepared(events, run = RUN) {
  const { sources, report } = c.sourceEvents(events, run);
  const items = dedupeSourceEvents(sources).items.map((s) => {
    const e = computeEventEnd(s.start_at_utc, s.duration_raw);
    return Object.assign({}, s, { run, source: { source_hash: computeSourceHash(s) }, event: { end_at_utc: e.end_at_utc, date_precision: e.date_precision },
      quality: e.reject_reason ? { reject_reason: e.reject_reason } : undefined });
  });
  return { items, report };
}
/** A pass counts for the record it was asked about: here it is asked about this one. */
const asked = (item, now = NOW) => (item.verification && item.verification.passed === true && !item.verification.of
  ? Object.assign(item, { verification: Object.assign({ checks: {}, of: verifiedRecord(Object.assign({}, item, { review: { title: (item.article || {}).title } }), now) }, item.verification) }) : item);
const canonical = (over, extra, run = RUN, previous, zones) => c.canonicalEvent(asked(Object.assign(prepared([raw(over)], run).items[0], READY, { previous }, extra)), run, NOW, previous, zones);
const made = []; // every file this suite makes, for the last check
const doc = (...a) => { const { doc: d } = canonical(...a); made.push(d); return d; };
/** What the site does with each file: the real gate, on the files as they are saved. */
const GATE = 'import json,sys; sys.path.insert(0,"tools/site"); import project_events as p; b=p.blocking_codes(); print(json.dumps([p.publishable(d,b) for d in json.load(sys.stdin)]))';
const published = (...docs) => JSON.parse(execFileSync('python3', ['-c', GATE], { cwd: path.join(__dirname, '..'), input: JSON.stringify(docs), encoding: 'utf8' }));
/** What the page of the event's zone says of its day, at each of `days`: the projection and the page builder themselves. */
const PAGE_OF = `import json,re,sys; sys.path.insert(0,"tools/site"); import build_site as b, project_events as p, projections as q
d,days=json.load(sys.stdin); z=d["geography"]["publication_zone_id"]; zones={z:{"publication_zone_id":z,"name_display":z,"primary_municipality":d["geography"]["municipality_code"]}}
def tile(day):
    seen=q.visible(p.build([d],day,p.blocking_codes(),p.blocking_codes(blocks=False))[0]["events"]); end=(b.dt.date.fromisoformat(day)+b.dt.timedelta(days=b.WINDOW_DAYS)).isoformat()
    m=re.search('<time class="cal".*?</time>',b.events_html(z,zones,seen,day,end)); return m and re.sub(r"\\s+"," ",re.sub("<[^>]+>"," ",m[0])).strip()
print(json.dumps([tile(day) for day in days]))`;
const onPage = (d, at) => JSON.parse(execFileSync('python3', ['-c', PAGE_OF], { cwd: path.join(__dirname, '..'), input: JSON.stringify([d, at]), encoding: 'utf8' }));
const child = (d) => ({ id: `9${d.replace(/-/g, '')}`, utcStartDate: `${d}T18:00:00.000Z`, utcEndDate: `${d}T20:00:00.000Z` });
/** A series of 25 September and 2 and 9 October: Facebook shows the date `shown`, whose id it takes. */
const series = (shown, over) => Object.assign({ id: child(shown).id, inputUrl: `https://www.facebook.com/events/${child(shown).id}/`, utcStartDate: child(shown).utcStartDate, hasChildEvents: true, eventFrequency: 'WEEKLY',
  childEvents: ['2026-10-02', '2026-10-09', '2026-09-25'].map(child) }, over);
const days = (d) => d.occurrences.map((o) => `${o.start_at_utc.slice(5, 10)} ${o.status}`);
const saved = (d) => JSON.parse(JSON.stringify(d));
const human = (d) => Object.assign({}, d, { geography: Object.assign({}, d.geography, { publication_zone_id: 'ostia', municipality_code: 'X', geo_verification_status: 'human_verified' }) });

console.log('Phase 1.3 — the source object');
{
  const s = c.sourceObject(raw(), Object.assign({}, RUN, { pages: [] }));
  check('identity, title, start and image come from the source', [s.source_event_id, s.event_name, s.start_at_utc, s.source_image_url],
    ['1000000000000001', 'Il mercato racconta', '2026-09-25T18:00:00.000Z', 'https://cdn.example/a.jpg?oh=1']);
  check('the end is never read from the source (Phase 3.3)', s.end_at_utc, null);
  check('the organiser without a page keeps its name', c.sourceObject(raw({ organizators: [], organizedBy: 'Event by Circolo Inventato' }), RUN).organizer.name, 'Circolo Inventato');
  check('a numeric id is the same identity as its text (DEC-027)', c.sourceObject(raw({ id: 1000000000000001 }), RUN).source_event_id, '1000000000000001');
  const { sources, report } = c.sourceEvents([raw(), raw({ id: '2', utcStartDate: '2026-02-30T18:00:00Z' }), { error: 'no_results', input: 'https://www.facebook.com/paginainventata/events' }], RUN);
  check('Phase 1.4: an impossible start is counted, not moved to another day', [sources.length, report.start_unparseable], [1, ['2']]);
  check('a page Apify could not read is counted apart from the events', report.page_errors, [{ input: 'https://www.facebook.com/paginainventata/events', error: 'no_results' }]);
  const place = c.sourceEvents([raw({ name: '[SOLD OUT] Il mercato', description: '［Annullato］', address: '[Roma]', location: { id: '7', name: 'Sala [B]', latitude: 41.9 } })], RUN).sources[0].geo_input;
  check('the square brackets of the source become round: the others are our marks', place, { name: '(SOLD OUT) Il mercato', description: '(Annullato)', location: { id: '7', name: 'Sala (B)', latitude: 41.9 }, address: '(Roma)', isOnline: false });
  check('the place goes to the common geography node under Apify names', [sources[0].geo_input.location.streetAddress, sources[0].geo_input.isOnline], ['Via Inventata 10', false]);
  const none = c.sourceEvents([raw({ name: null }), raw({ id: '3', url: ' ' })], RUN);
  const anon = c.sourceEvents([raw({ id: null }), raw({ id: ' ' }), raw({ id: 5.5 })], RUN);
  check('DEC-027: and without an id too', [anon.sources.length, anon.report.id_missing.length], [0, 3]);
  check('Phase 5.1: without a name or an address it is counted and is no event', [none.sources.length, none.report.name_or_url_missing], [0, ['1000000000000001', '3']]);
  const twice = prepared([raw({ description: null }), raw(), raw({ id: null })]).items;
  check('T25: the same id twice is one event, the complete one', [twice.length, twice[0].source_description], [1, LONG]);
  throws('how the URLs were found is never assumed', () => c.sourceEvents([raw()], { retrieved_at: NOW }), /discovery_strategy/);
  throws('a retrieval time that is not an instant stops the run', () => c.sourceEvents([raw()], { discovery_strategy: c.MANUAL, retrieved_at: 'ieri' }), /retrieved_at/);
}

console.log('The registry row of an event');
{
  const pages = [{ url: 'https://it-it.facebook.com/PaginaInventata', registro_id: 'S-XX-0001' }];
  check('from the page that was read, whatever its address form', c.registryId('https://www.facebook.com/paginainventata/events', [], pages), 'S-XX-0001');
  check('from the organiser of an event found by its URL', c.registryId('https://www.facebook.com/events/1/', [{ url: 'https://www.facebook.com/PaginaInventata/' }], pages), 'S-XX-0001');
  check('from the id of the page, when its address has another form', c.registryId('https://www.facebook.com/events/1/', [{ page_id: '500', url: 'https://www.facebook.com/altra' }], [{ url: 'https://www.facebook.com/500', registro_id: 'S-XX-0002' }]), 'S-XX-0002');
  const nameless = ['7', '8'].map((id) => ({ url: `https://www.facebook.com/profile.php?id=${id}`, registro_id: `S-XX-000${id}` }));
  check('two pages without a name of their own are two pages', [c.registryId('https://m.facebook.com/profile.php?ref=x&id=7', [], nameless), c.registryId('https://www.facebook.com/profile.php?id=9', [], nameless), c.registryId('', [{ page_id: '8' }], nameless)],
    ['S-XX-0007', null, 'S-XX-0008']);
  check('an unknown organiser has none', c.registryId('https://www.facebook.com/events/1/', [{ url: 'https://www.facebook.com/altra' }], pages), null);
}

console.log('Phase 2.4, 6.1, 6.2 — what the run does with the event before any model');
{
  const action = (over) => c.claim(prepared([raw(over)]).items[0], NOW).action;
  check('a future event goes on', action(), 'process');
  check('an event of many days still open goes on', action({ utcStartDate: '2026-08-30T08:00:00Z', duration: '5 days' }), 'process');
  check('T31: cancelled at source stops', action({ isCanceled: true }), 'cancelled_at_source');
  check('T31c: ended up to archive_after_days ago stops, not yet archived', [action({ utcStartDate: '2026-08-30T08:00:00Z' }), action({ utcStartDate: '2026-08-25T06:00:01Z' })], ['ended', 'ended']);
  check('T31b: and past it is archived', action({ utcStartDate: '2026-08-25T05:59:59Z' }), 'archived');
  check('T37: a series whose shown date is past but has dates to come goes on',
    action({ utcStartDate: '2026-08-01T08:00:00Z', hasChildEvents: true, childEvents: [{ utcStartDate: '2026-10-01T08:00:00Z', utcEndDate: '2026-10-01T09:00:00Z' }] }), 'process');
}

console.log('Phase 3.3 — dates in UTC, days in Rome');
{
  const e = doc({ utcStartDate: '2026-10-24T22:30:00Z', duration: '1 hr' }).event;
  check('T17: the day is the one in Rome, not of the UTC text', [e.local_date, e.local_start_time, e.local_end_time], ['2026-10-25', '00:30', '01:30']);
  const night = doc({ utcStartDate: '2026-10-24T22:30:00Z', duration: '3 hr' }).event;
  check('T17: an end after the clocks go back is an hour of winter time', night.local_end_time, '02:30');
  const w = doc({ utcStartDate: '2026-12-31T23:30:00Z', duration: '1 hr' }).event;
  check('T17: and in winter, across the year', [w.local_date, w.local_start_time], ['2027-01-01', '00:30']);
  const n = doc({ duration: null });
  check('T39: no duration is start_only, no end shown and no reject', [n.event.date_precision, n.event.local_end_time, n.quality.reject_reason], ['start_only', null, null]);
  check('T39: a duration that does not parse is counted and stops the event', doc({ duration: 'tutta la notte' }).quality.reject_reason, 'date_unparseable');
  const midnight = (t, over) => doc({ utcStartDate: '2026-09-25T22:00:00Z', description: `${t} Un incontro inventato, aperto a chiunque.`, ...over });
  const unknown = (t, over) => midnight(t, over).quality.review_flags.includes('start_time_unknown');
  const which = (list, want) => list.filter((t) => unknown(t) !== want);
  check('CONTRATTI 7 C (PROVISIONAL): midnight, when the text does not write it, is no hour: a person looks, and the site shows none', which(['', 'Dalle 21.00 alle 23.', 'Dalle 21 a mezzanotte.', 'Dalle ore 21 alle 24.', '21:00 - 00:00', 'Fino a mezzanotte.', 'Fino  alle\nore 24.', 'Entro 24 ore prima.', 'Offerta: € 0.00', 'Biglietto 24,00 euro.', 'Aperto H24', 'Alle 10:00', 'Ore 0.30'], true), []);
  check('midnight written is an hour', which(['A mezzanotte.', 'Il 26 settembre 2026 a mezzanotte.', 'Ore 24', 'dalle ore 24.00', 'alle 24', 'Inizio 00:00', 'ore 0:00', 'Alle 00.00', '00:00 - 05:00', 'Midnight party.'], false), []);
  check('nor is another hour, or a series whose next date has one, touched', [unknown('', { utcStartDate: '2026-09-25T22:30:00Z' }), unknown('', { utcStartDate: '2026-08-31T22:00:00Z', hasChildEvents: true, childEvents: [child('2026-09-25')] }), unknown('', { hasChildEvents: true, childEvents: [{ id: '5', utcStartDate: '2026-09-25T22:00:00Z', utcEndDate: null }] })], [false, false, true]);
  const shown = JSON.parse(execFileSync('python3', ['-c', 'import json,sys; sys.path.insert(0,"tools/site"); import project_events as p; print(json.dumps([p.project(d)["start_time"] for d in json.load(sys.stdin)]))'], { cwd: path.join(__dirname, '..'), input: JSON.stringify([midnight(''), midnight('Ore 24.')]), encoding: 'utf8' }));
  check('and what the site shows', [shown, midnight('').quality.requires_review], [[null, '00:00'], true]);
  const far = (d) => doc({ utcStartDate: d }).quality.warnings.includes('implausible_far_future_date');
  check('Phase 1.4: a start more than 400 days away is a warning', [far('2027-10-06T07:00:00Z'), far('2027-10-06T09:00:00Z')], [false, true]);
}

console.log('Phase 3.4 — a series is one file');
{
  const over = { hasChildEvents: true, eventFrequency: 'WEEKLY', childEvents: [child('2026-10-02'), child('2026-08-28'), child('2026-09-25')] };
  const { name, doc: d } = canonical(over);
  check('T37: one identity with the suffix, one file without it', [d.content_id, name], [`qn:roma:evt:facebook:${child('2026-08-28').id}-series`, `roma__evt__facebook__${child('2026-08-28').id}.json`]);
  check('the dates are sorted and the shown one is not repeated', d.occurrences.map((o) => o.start_at_utc.slice(0, 10)), ['2026-08-28', '2026-09-25', '2026-10-02']);
  check('T37: next_occurrence is the first date to come', d.series.next_occurrence, '2026-09-25T18:00:00.000Z');
  check('the series ends with its last date', d.event.effective_end_utc, '2026-10-02T20:00:00.000Z');
  const cancelled = c.occurrencesOf(prepared([raw(Object.assign({ isCanceled: true }, over))]).items[0], '2026-09-25T20:00:00.000Z');
  check('the cancelled flag speaks of the shown date, which stays in the list', cancelled.map((o) => o.status), ['scheduled', 'cancelled', 'scheduled']);
  check('a date without its own end takes the one the series gives', c.occurrencesOf(prepared([raw(Object.assign({}, over, { duration: null }))]).items[0], '2026-09-25T18:00:00.000Z')[1].end_at_utc, '2026-09-25T20:00:00.000Z');
  const all = c.occurrencesOf(prepared([raw(series('2026-10-09', { isCanceled: true }))]).items[0], '2026-10-09T20:00:00.000Z');
  check('T38: the last date cancelled, the series ends with the one before', c.effectiveEnd({}, null, all), '2026-10-02T20:00:00.000Z');
  check('a single event has neither', [doc().series, doc().occurrences], [null, null]);
}

console.log('Part III — the file');
{
  const d = doc();
  check('schema, stream and content_id', [d.schema_version, d.stream, d.content_id], ['2.0', 'events', 'qn:roma:evt:facebook:1000000000000001']);
  check('our title and its slug, the source title apart (CONTRATTI, C)', [d.article.title, d.article.slug, d.pilot.source_title],
    ['La storia del mercato in biblioteca', 'la-storia-del-mercato-in-biblioteca', 'Il mercato racconta']);
  check('T20: the hash is the one of compute-source-hash.js', d.source.source_hash, computeSourceHash(c.sourceObject(raw(), RUN)));
  check('T21: a re-signed image leaves the hash as it is', doc({ imageUrl: 'https://cdn.example/a.jpg?oh=2' }).source.source_hash, d.source.source_hash);
  check('DEC-056: and so does another server', doc({ imageUrl: 'https://cdn2.example/a.jpg?oh=1' }).source.source_hash, d.source.source_hash);
  check('everything passed: no reject', [d.quality.reject_reason, d.geography.publication_zone_id, d.geography.is_rome], [null, 'prati', true]);
  const open = doc({}, { geography: Object.assign({}, GEO, { publication_zone_id: 'eur', municipality_code: null, municipality_candidates: ['IX', 'VIII'] }) });
  check('T-GEO-20 a zone in two Municipi: the page and the candidates are kept, and nothing stops the event', [open.quality.reject_reason, open.geography.publication_zone_id, open.geography.municipality_code, open.geography.municipality_candidates, open.geography.is_rome, d.geography.municipality_candidates], [null, 'eur', null, ['IX', 'VIII'], true, null]);
  const says = { geography: Object.assign({}, open.geography, { geo_verification_status: 'ai_agreement' }), geo: { reject_reason: null, warnings: ['municipality_undetermined', 'altro_avviso'] } };
  const byPerson = (x) => Object.assign({}, x, { geography: Object.assign({}, x.geography, { geo_verification_status: 'human_verified' }) });
  check('the warning goes with them, and with the zone a person set when the source gives another one or the node had the saved one', [doc({}, says), doc({}, {}, LATER, byPerson(open)), doc({}, says, LATER, byPerson(d)), doc({}, Object.assign({}, says, { geography: byPerson(open).geography }), LATER, byPerson(open))].map(({ geography: g, quality: q }) => [g.publication_zone_id, g.municipality_candidates, q.warnings]),
    [['eur', ['IX', 'VIII'], ['unknown_cost', 'altro_avviso', 'municipality_undetermined']], ['eur', ['IX', 'VIII'], ['unknown_cost', 'municipality_undetermined']], ['prati', null, ['unknown_cost', 'altro_avviso']], ['eur', ['IX', 'VIII'], ['unknown_cost', 'altro_avviso', 'municipality_undetermined']]]);
  const nowhere = (candidates) => doc({}, { geography: Object.assign({}, GEO, { publication_zone_id: '', municipality_code: null, municipality_candidates: candidates }), geo: { reject_reason: 'zone_not_published' } });
  check('T-GEO-20 the candidates alone say it is in Rome: the Agro Romano has no page', [['IX', 'VI'], [], null].map((x) => { const { geography: g, quality: q } = nowhere(x); return [g.is_rome, g.publication_zone_id, g.municipality_code, q.reject_reason]; }), [[true, null, null, 'zone_not_published'], [null, null, null, 'zone_not_published'], [null, null, null, 'zone_not_published']]);
  check('paid content is never read as a price', [d.event.cost_type, d.event.price_text, d.event.booking_url], ['unknown', null, 'https://biglietti.example/1']);
  check('what was not produced is listed', d.quality.missing_fields, ['article.excerpt', 'article.content_html']);
  const undated = doc({}, {}, Object.assign({}, RUN, { collected_at: undefined }));
  check('an unknown collection time stays unknown, and is listed', [undated.source.collected_at, undated.quality.missing_fields], [null, ['article.excerpt', 'article.content_html', 'source.collected_at']]);
  check('online only when the source says so and without a place, hybrid with one (Phase 3.3)', [doc({ isOnline: true }).event.event_mode, doc({ isOnline: true, location: null }).event.event_mode, d.event.event_mode], ['hybrid', 'online', 'in_person']);
  check('a ticket link is not a place to connect to', doc({ location: null }, { geography: {} }).event.event_mode, 'in_person');
  check('nothing to look at: no review, and the checks it passed', [d.quality.requires_review, d.quality.review_flags, d.quality.checks_passed], [false, [], ['valid_source_id', 'not_ended', 'rome_location']]);
  check('the image, with its organiser as credit', d.media, [{ source_image_url: 'https://cdn.example/a.jpg?oh=1', image_local_path: null, image_fetched_at: null, image_removed: false, image_credit: 'Associazione Inventata', mime_type: null, copyright_status: 'to_verify' }]);
  check('slug: accents, marks and length', [c.slug('Perché no? L’età dell’oro'), c.slug('a'.repeat(79) + ' bcd').length], ['perche-no-l-eta-dell-oro', 79]);
  throws('an id that is not one of Facebook has no file', () => canonical({ id: 'abc' }), /source_event_id/);
  throws('Phase 5.1: nor has an event that is over', () => canonical({ utcStartDate: '2026-08-31T08:00:00Z' }), /ended/);
  throws('nor one without its name', () => canonical({}, { event_name: null }), /name or address/);
}

console.log('What did not arrive stops the publication, with one code in the order of the pipeline');
{
  const code = (over, extra) => doc(over, extra).quality.reject_reason;
  check('DEC-015: without a second verification, never publishable', [code({}, { verification: undefined }), doc({}, { verification: undefined }).quality.review_flags],
    ['editorial_uncertain', ['second_verification_missing']]);
  check('the second verification gives its own code', code({}, { verification: { passed: false, reject_reason: 'ai_disagreement' } }), 'ai_disagreement');
  check('a truthy value that is not true is not a pass', code({}, { verification: { passed: 'true' } }), 'editorial_uncertain');
  check('no editorial pass', code({}, { editorial: undefined }), 'editorial_uncertain');
  check('uncertain, routine and promotion', ['uncertain', 'commercial_routine', 'promotion'].map((k) => code({}, { editorial: { editorial_class: k } })), ['editorial_uncertain', 'commercial_routine', 'not_an_event']);
  check('the geography reject comes first', code({ description: 'breve' }, { geography: { publication_zone_id: '' }, geo: { reject_reason: 'outside_rome' } }), 'outside_rome');
  check('and says the event is not in Rome', doc({}, { geography: {}, geo: { reject_reason: 'outside_rome' } }).geography.is_rome, false);
  check('no zone and no code from the geography', code({}, { geography: { publication_zone_id: '' } }), 'zone_unknown');
  const mismatch = { reject_reason: 'zone_unknown', warnings: ['municipality_mismatch'], clue: { tier: 'exact', zone_ids: ['prati'] }, ai_zone: null };
  const unsure = doc({}, { geography: { municipality_code: 'V' }, geo: mismatch });
  check('Phase 5.1: the warnings of the geography stay with the event', unsure.quality.warnings, ['unknown_cost', 'municipality_mismatch']);
  check('and the zone it found is a clue for who reviews it, never the zone', [unsure.pilot.geo_clue, unsure.geography.publication_zone_id, unsure.quality.reject_reason], [{ tier: 'exact', zone_ids: ['prati'], ai_zone: null }, null, 'zone_unknown']);
  const said = (ai_zone) => canonical({}, { geography: {}, geo: { reject_reason: 'ai_disagreement', clue: null, ai_zone } }, RUN, undefined, ['Prati', 'Ostia']).doc.pilot.geo_clue;
  check('so is the one a model gave and the check refused', [said('Ostia'), said('Ostia | Prati')], [{ tier: null, zone_ids: [], ai_zone: 'Ostia' }, { tier: null, zone_ids: [], ai_zone: 'Ostia | Prati' }]);
  check('but not a text of the model that is no name of the list', [said('Nome Inventato 333 1234567'), said('Ostia | Nome Inventato').ai_zone], [null, 'Ostia']);
  check('a zone that was accepted leaves no clue', doc({}, { geo: Object.assign({}, mismatch, { reject_reason: null, warnings: [] }) }, RUN, unsure).pilot.geo_clue, null);
  const waits = { geography: null, geo: { needs_model: true, model_pass: 1, reject_reason: null } };
  throws('an event whose geography still waits for the model is not written', () => canonical({}, waits), /still waits for the model/);
  const byHand = doc(); byHand.geography.geo_verification_status = 'human_verified';
  check('nor does it wait when a person gave the zone', doc({}, waits, RUN, byHand).geography.publication_zone_id, 'prati');
  check('unless its date or its class stops it first', [{ quality: { reject_reason: 'date_unparseable' } }, { editorial: { editorial_class: 'promotion' } }].map((x) => code({}, Object.assign(x, waits))), ['date_unparseable', 'not_an_event']);
  check('a geography without its verdict is not a zone', code({}, { geo: undefined }), 'zone_unknown');
  check('an online event has no zone and is valid (gazetteer, online_events)', code({}, { geography: { publication_zone_id: '', geo_level: 'city' } }), null);
  check('a description under the threshold', [code({ description: 'Festa\n\n   in   piazza, tutti   invitati  !' }), code({ description: 'a'.repeat(39) }), code({ description: 'a'.repeat(40) })], ['no_description', 'no_description', null]);
  check('no image only flags', [code({ imageUrl: null }), doc({ imageUrl: null }).quality.requires_review, doc({ imageUrl: null }).media], ['no_image', true, []]);
  check('no title of ours', [code({}, { article: {} }), doc({}, { article: {} }).quality.review_flags], ['editorial_uncertain', ['title_missing']]);
  const passed = (reason) => ({ passed: false, reject_reason: reason });
  const open = [doc({}, { verification: undefined }), doc({}, { verification: passed('no_image') }), doc({}, { verification: passed('date_mismatch') }), doc({}, { verification: undefined, quality: { reject_reason: 'duplicate_suspected' } }),
    doc({}, { verification: undefined, geo: { reject_reason: 'no_image' } }), doc({}, { editorial: { editorial_class: 'constructor' } }), doc({}, { verification: undefined, editorial: { editorial_class: 'constructor' } }),
    doc({}, { article: {} }), doc({}, { quality: { reject_reason: 'codice_inventato' } })];
  check('DEC-042: no way to be published without the second verification, a known class, a title and known codes', published(...open), open.map(() => false));
  check('and each says why with a code that blocks', open.map((d) => c.BLOCKING.has(d.quality.reject_reason)), open.map(() => true));
  check('DEC-053: a code nobody foresaw keeps its name, for the person who looks', [open[2], open[8]].map((d) => d.quality.review_flags), [['date_mismatch', 'second_verification_missing'], ['codice_inventato']]);
  check('from the geography too, and a code of the gazetteer is not said twice', [doc({}, { geo: { reject_reason: 'zona_inventata' } }), doc({}, { geo: { reject_reason: 'outside_rome' } }), doc({}, { quality: { reject_reason: 'duplicate_suspected' } })].map((d) => [d.quality.reject_reason, d.quality.review_flags]),
    [['editorial_uncertain', ['zona_inventata']], ['outside_rome', []], ['duplicate_suspected', []]]);
  check('a verification that passed is published, with no image or a suspected copy too', published(doc(), doc({ imageUrl: null }), doc({}, { quality: { reject_reason: 'duplicate_suspected' } })), [true, true, true]);
  check('a pass that carries a code is not a pass', code({}, { verification: { passed: true, reject_reason: 'ai_disagreement' } }), 'ai_disagreement');
  check('the flags and the checks of the verification stay on the file', [doc({}, { verification: { passed: false, flags: ['second_verification_date'] } }).quality.review_flags, doc().pilot.verifica.stato, open[0].pilot.verifica],
    [['second_verification_missing', 'second_verification_date'], 'verificato', { passed: false, stato: 'bozza non verificata' }]);
  const { reject_reasons: reasons } = require('../gazetteer/gazetteer.json');
  check('the codes that block and the ones that flag are those of the gazetteer', [[...c.BLOCKING], [...c.FLAGGING]].map((l) => l.sort()),
    [true, false].map((v) => reasons.filter((r) => r.blocks_publication === v).map((r) => r.code).sort()));
}

console.log('DEC-102, DEC-024 point 3 — an event found by reading a page of the registry');
{
  const PAGE = Object.assign({}, RUN, { discovery_strategy: 'registry_page', collected_at: '2026-08-31T00:00:00Z' });
  const d = doc({}, {}, PAGE);
  check('waits for the owner, whatever the verifications say', [d.pilot.da_approvare, d.quality.reject_reason, d.quality.review_flags, d.pilot.verifica.stato], [true, 'editorial_uncertain', ['owner_url_required'], 'bozza non verificata']);
  const bare = Object.assign({}, d, { quality: Object.assign({}, d.quality, { reject_reason: null }) });
  check('it is not published: the code, the mark and the provenance each stop it', published(d, bare, Object.assign({}, bare, { pilot: {} }), Object.assign({}, bare, { source: {} })), [false, false, false, false]);
  check('an event from the URLs of the owner is', [doc().pilot.da_approvare, ...published(doc())], [false, true]);
  const how = (x) => [x.source.discovery_strategy, x.source.collected_at, x.pilot.da_approvare];
  check('one the owner collected stays the owner\'s when a page shows it again', how(doc({}, {}, PAGE, doc())), ['manual_url_collection', '2026-08-30T10:00:00.000Z', false]);
  check('one from a page becomes the owner\'s when the owner collects it', how(doc({}, {}, RUN, d)), ['manual_url_collection', '2026-08-30T10:00:00.000Z', false]);
  const november = Object.assign({}, doc(), { pilot: { workstream: 'C' } });
  const again = doc({}, {}, PAGE, november);
  check('an older file that says «by hand» and never said «not to approve» proves nothing', [...how(again), ...published(again)], ['registry_page', '2026-08-31T00:00:00.000Z', true, false]);
  check('two readings of a page keep the first time', how(doc({}, {}, Object.assign({}, PAGE, { collected_at: NOW }), d)), ['registry_page', '2026-08-31T00:00:00.000Z', true]);
  check('and never keeps the time of the other collection', how(doc({}, {}, Object.assign({}, RUN, { collected_at: undefined }), d)), ['manual_url_collection', null, false]);
}

console.log('The file already on Drive');
{
  const first = doc();
  const old = Object.assign({}, first, { pilot: Object.assign({}, first.pilot, { first_written_at: '2026-08-01T00:00:00Z', duplicate_of: 'qn:roma:evt:web:x', registro_id: 'S-XX-0001', costo: { usd: 1 } }), workflow: { generated_at: '2026-08-01T00:00:00Z' },
    source: Object.assign({}, first.source, { first_seen_at: '2026-08-01T00:00:00Z' }), publication: { desired_status: 'pending', wordpress_post_id: 9 } });
  const d = doc({}, {}, RUN, old);
  check('keeps its first times, its publication and the fields of the fusion', [d.pilot.first_written_at, d.source.first_seen_at, d.publication.wordpress_post_id, d.pilot.duplicate_of], ['2026-08-01T00:00:00Z', '2026-08-01T00:00:00Z', 9, 'qn:roma:evt:web:x']);
  check('and its generation time, its cost, its registry row and its collection', [d.workflow.generated_at, d.pilot.costo, d.pilot.registro_id, doc({}, {}, Object.assign({}, RUN, { collected_at: undefined }), old).source.collected_at],
    ['2026-08-01T00:00:00Z', { usd: 1 }, 'S-XX-0001', '2026-08-30T10:00:00.000Z']);
  check('a cost of this run takes its place', doc({}, { costo: { usd: 2 } }, RUN, old).pilot.costo, { usd: 2 });
  for (const [label, bad] of [['a reading that failed', { error: 'timeout' }], ['the text of the file', JSON.stringify(first)], ['two files', [first, first]], ['a file without its identity', Object.assign({}, first, { content_id: undefined })]]) {
    throws(`${label} is not «no file»: the event stops`, () => canonical({}, {}, RUN, bad), /not a canonical file/);
  }
  throws('nor is it for the claim', () => c.claim(Object.assign({}, prepared([raw()]).items[0], { previous: { error: 'timeout' } }), NOW), /not a canonical file/);
  const h = doc({}, { geo: { reject_reason: 'ai_disagreement' } }, RUN, human(old));
  check('the zone a person set wins, and the difference is recorded', [h.geography.publication_zone_id, h.geography.geo_conflict, h.quality.reject_reason, h.quality.requires_review], ['ostia', true, null, true]);
  const again = (reject) => { const d = doc({}, { geography: { publication_zone_id: '' }, geo: { reject_reason: reject } }, RUN, human(old)); return [d.geography.publication_zone_id, d.geography.geo_conflict, d.quality.review_flags.includes('geo_conflict')]; };
  check('Phase 5.1: a code that says the place is another one is a conflict', ['outside_rome', 'name_coord_mismatch'].map(again), [['ostia', true, true], ['ostia', true, true]]);
  check('and one that finds no place is not', [...['venue_unresolved', 'zone_unknown', 'ai_disagreement'].map(again), doc({}, { geography: {}, geo: undefined }, RUN, human(old)).geography.geo_conflict], [['ostia', false, false], ['ostia', false, false], ['ostia', false, false], false]);
  check('the same zone again is no conflict', doc({}, { geography: { publication_zone_id: 'ostia' } }, RUN, human(old)).geography.geo_conflict, false);
  throws('the file of another event stops', () => canonical({}, {}, RUN, Object.assign({}, old, { content_id: 'qn:roma:evt:facebook:9' })), /previous file/);
  throws('and so does an event read before its file', () => canonical({}, {}, at('2026-08-01T00:00:00Z'), Object.assign({}, old, { source: { retrieved_at: old.source.retrieved_at } })), /read later/);
  const taken = (over, media) => doc(over, {}, RUN, Object.assign({}, first, { media: [Object.assign({}, first.media[0], media)] })).media[0];
  const removed = { image_removed: true, copyright_status: 'do_not_use', image_local_path: 'foto/1.jpg', image_fetched_at: NOW, mime_type: 'image/jpeg' };
  const part = (m) => [m.image_removed, m.copyright_status, m.image_local_path, m.mime_type];
  check('DEC-101: an image taken down stays down, re-signed, changed or gone', [taken({ imageUrl: 'https://cdn.example/a.jpg?oh=2' }, removed), taken({ imageUrl: 'https://cdn.example/b.jpg' }, removed), taken({ imageUrl: null }, removed)].map(part),
    [[true, 'do_not_use', 'foto/1.jpg', 'image/jpeg'], [true, 'do_not_use', null, null], [true, 'do_not_use', 'foto/1.jpg', 'image/jpeg']]);
  check('an image not to be used is taken down', part(taken({}, { copyright_status: 'do_not_use' })).slice(0, 2), [true, 'do_not_use']);
  check('DEC-056: the local copy is of its image only, from whatever server', [taken({ imageUrl: 'https://cdn2.example/a.jpg?oh=2' }, { image_local_path: 'foto/1.jpg' }), taken({ imageUrl: 'https://cdn.example/b.jpg' }, { image_local_path: 'foto/1.jpg' })].map((m) => m.image_local_path), ['foto/1.jpg', null]);
}

console.log('T31 — cancelled at source: the file it has is marked, and nothing else of it changes');
{
  const first = Object.assign(doc(), { workflow: { generated_at: '2026-08-01T00:00:00Z', updated_at: '2026-08-01T00:00:00Z' } });
  const off = doc({ isCanceled: true }, { article: undefined, editorial: undefined, verification: undefined, geography: undefined }, at('2026-09-01T07:00:00Z'), first);
  check('lifecycle and review', [off.lifecycle.status, off.lifecycle.cancelled_at_source, off.quality.requires_review, ...published(off)], ['cancelled_at_source', true, true, false]);
  check('DEC-053: the review says its reason, once, beside the ones it had', [off, doc({ isCanceled: true }, {}, LATER, off), doc({ isCanceled: true }, {}, LATER, doc({}, { article: {} }))].map((d) => d.quality.review_flags), [['cancelled_at_source'], ['cancelled_at_source'], ['title_missing', 'cancelled_at_source']]);
  check('title, zone, class and verification stay', [off.article, off.geography, off.editorial, off.pilot], [first.article, first.geography, first.editorial, first.pilot]);
  check('and it says when', [off.source.last_seen_at, off.source.retrieved_at, off.workflow], ['2026-09-01T07:00:00.000Z', first.source.retrieved_at, { generated_at: '2026-08-01T00:00:00Z', updated_at: NOW }]);
  check('without a file none is written', canonical({ isCanceled: true }), null);
  throws('a reading older than the one that found it cancelled does not bring it back', () => doc({}, {}, at('2026-09-01T06:59:59Z'), off), /read later/);
  throws('nor does it go to the models', () => c.claim(Object.assign(prepared([raw()]).items[0], { previous: off }), NOW), /read later/);
  throws('nor one older than the archiving', () => doc({}, {}, RUN, Object.assign({}, first, { source: off.source, lifecycle: { status: 'archived' } })), /read later/);
  const tie = doc({}, {}, at('2026-09-01T07:00:00Z'), off);
  check('of two readings of the same instant, the cancellation wins', [tie.lifecycle.status, tie.source.last_seen_at], ['cancelled_at_source', '2026-09-01T07:00:00.000Z']);
  check('and the claim says so, before any model call', c.claim(Object.assign(prepared([raw()], at('2026-09-01T07:00:00Z')).items[0], { previous: off }), NOW).action, 'cancelled_at_source');
  const back = doc({}, {}, LATER, off);
  check('and when the flag clears it is active again, for a person to look at', [back.lifecycle.status, back.lifecycle.cancelled_at_source, back.quality.requires_review, back.quality.review_flags], ['active', false, true, ['reactivated']]);
  const was = (status) => Object.assign({}, first, { lifecycle: { status, removed_from_source_at: NOW } });
  const state = (d) => [d.lifecycle.status, d.quality.requires_review, d.quality.review_flags];
  check('T31d: archived or ended, a date to come brings it back, for a person to look at', ['archived', 'ended'].map((x) => state(doc({}, {}, RUN, was(x)))), [['active', true, ['reactivated']], ['active', true, ['reactivated']]]);
  const off2 = ['removed', 'cancelled_or_removed', 'tolto_su_richiesta', undefined].map((x) => doc({ name: 'Altro nome' }, {}, RUN, was(x)));
  check('DEC-102: off for any other reason, it stays off and as it is, for a person to look at', [off2.map((d) => state(d).slice(0, 2)), ...published(...off2)], [[['removed', true], ['cancelled_or_removed', true], ['tolto_su_richiesta', true], [undefined, true]], false, false, false, false]);
  const bare = doc({}, {}, RUN, Object.assign(was('removed'), { quality: undefined }));
  check('DEC-053: and the file says why, one without a `quality` too', [...off2, bare].map((d) => d.quality.review_flags), Array(5).fill(['still_at_source']));
  check('and nothing of what the source says now enters it', [off2[0].pilot, off2[0].article, off2[0].lifecycle], [first.pilot, first.article, was('removed').lifecycle]);
  check('it costs no model call', c.claim(Object.assign({}, prepared([raw({ isCanceled: true })]).items[0], { previous: was('removed') }), NOW).action, 'inactive');
}

console.log('DEC-102, DEC-024 point 3 — the owner collects the address of an event, not of a page');
{
  const from = (inputUrl, over, previous) => { const d = doc(Object.assign({ inputUrl }, over), {}, RUN, previous); return [d.source.discovery_strategy, d.pilot.da_approvare, d.source.collected_at !== null]; };
  const E = 'https://www.facebook.com/events/';
  const own = ['manual_url_collection', false, true];
  const waits = ['registry_page', true, false];
  check('its own address, with a name in it or a query too', ['1000000000000001', 'un-nome/1000000000000001/', '1000000000000001/?ref=x'].map((x) => from(E + x)), [own, own, own]);
  check('the address of one date of a series', from(null, series('2026-09-25', { inputUrl: `${E}${child('2026-10-09').id}/` })), own);
  check('a page, another event, nothing, another site: it waits for the owner', ['https://www.facebook.com/paginainventata/events', `${E}1000000000000002/`, `${E}?id=1000000000000001`, null, `https://esempio.it/?u=${E}1000000000000001/`, `https://nonfacebook.com/events/1000000000000001/`].map((x) => from(x)), Array(6).fill(waits));
  const page = { inputUrl: 'https://www.facebook.com/paginainventata/events' };
  const kept = (...events) => dedupeSourceEvents(c.sourceEvents(events, RUN).sources).items.map((s) => s.own_address);
  check('read from its address and from a page: the owner collected it, whichever row stays', [kept(raw(), raw(page)), kept(raw(page), raw()), kept(raw(page), raw({ id: '2', inputUrl: 'https://www.facebook.com/events/2/' }))], [[true], [true], [false, true]]);
  check('and so for a series read twice, once from one of its dates', [kept(raw(series('2026-09-25')), raw(series('2026-10-02', page))), kept(raw(series('2026-10-02', page)), raw(series('2026-09-25')))], [[true], [true]]);
  const some = (shown, dates, over) => raw(series(shown, Object.assign({ childEvents: dates.map(child) }, over)));
  check('also when only the other row lists the date of that address', kept(some('2026-09-25', ['2026-09-25', '2026-10-02'], page), some('2026-10-09', ['2026-10-02', '2026-10-09'], { inputUrl: `${E}${child('2026-09-25').id}/` })), [true]);
  check('two rows, both read from a page: it waits for the owner', kept(raw(series('2026-09-25', page)), raw(series('2026-10-02', page))), [false]);
  const mine = `${E}${child('2026-10-09').id}/`;
  const file = (rows, previous) => { const [item] = prepared(rows).items; return c.canonicalEvent(asked(Object.assign(item, READY, { previous })), RUN, NOW, previous).doc; };
  const url = (...a) => ((d) => [d.source.url, d.pilot.da_approvare])(file(...a));
  const [read, seen] = [some('2026-10-09', ['2026-10-09'], { url: mine, inputUrl: mine }), some('2026-09-25', ['2026-09-25', '2026-10-02', '2026-10-09'], page)];
  check('the file has the address the owner collected, not the one of the row that a page gave', [url([read, seen]), url([seen, read])], Array(2).fill([mine, false]));
  check('also when Facebook answers with another date of the series', url([raw(series('2026-09-25', { inputUrl: `${mine}?ref=x` }))]), [mine, false]);
  check('and keeps it when only a page shows the series again, but not one that a page gave', [url([seen], file([read])), url([seen], file([some('2026-10-09', ['2026-10-09'], { ...page, url: mine })]))], [[mine, false], [seen.url, true]]);
  check('the owner collects another date of it: that is the address now', url([raw(series('2026-09-25'))], file([read, seen])), [`${E}${child('2026-09-25').id}/`, false]);
  const gone = `${E}${child('2026-10-02').id}/`;
  const [three, left, alone] = [some('2026-09-25', ['2026-09-25', '2026-10-02', '2026-10-09'], { inputUrl: gone }), some('2026-09-25', ['2026-09-25', '2026-10-09'], page), raw({ ...page, id: child('2026-10-02').id, url: gone })];
  check('a date that leaves the series and is shown alone takes its address with it', [url([three]), url([left, alone], file([three])), url([alone])], [[gone, false], [left.url, false], [gone, true]]);
  check('and the site does not take it', published(doc({ inputUrl: 'https://www.facebook.com/paginainventata' })), [false]);
  check('a file the owner had collected stays the owner\'s when a page shows the event again', from('https://www.facebook.com/paginainventata/events', {}, doc()), own);
}

console.log('What a provider did not say does not touch a file');
{
  const silent = { review: { no_answer: ['title', 'verify'] } };
  throws('the file made when it answered stays as it is', () => canonical({}, silent, RUN, doc()), /no answer for title, verify, the file it has stays/);
  const file = doc();
  file.source.source_hash = 'altro';
  throws('and it is said when the source is no longer the one of the file', () => canonical({}, silent, RUN, file), /the file it has stays, but its source has changed/);
  throws('and only then', () => canonical({}, silent, RUN, doc()), /the file it has stays$/);
  const empty = { article: { title: null }, verification: undefined, review: { title: null } };
  throws('an empty title for the same source leaves the file too', () => canonical({}, empty, RUN, doc()), /an empty title for the same source, the file it has stays$/);
  const goes = (over, previous) => { try { return doc(over, empty, RUN, previous).quality.review_flags.includes('title_missing') ? 'queue' : 'written'; } catch (e) { return /^\d+: an empty title for the same source, the file it has stays$/.test(e.message) ? 'stays' : e.message; } };
  const weekly = (...dates) => series('2026-09-25', { childEvents: ['2026-09-25', ...dates].map(child) });
  const show = (to) => ({ description: "Una mostra inventata, dal 14 settembre all'8 marzo.", hasChildEvents: true, utcStartDate: '2026-09-14T08:00:00.000Z',
    childEvents: [['2026-09-14', '17'], ['2027-03-08', to]].map(([d, h]) => ({ id: `9${d.replace(/-/g, '')}`, utcStartDate: `${d}T08:00:00.000Z`, utcEndDate: `${d}T${h}:00:00.000Z` })) });
  const file2 = doc(weekly('2026-10-02', '2026-10-09'));
  const corrected = ((d) => Object.assign(d, { event: { ...d.event, start_at_utc: '2026-09-25T17:00:00.000Z' }, pilot: { ...d.pilot, native: { 'event.start_at_utc': d.event.start_at_utc }, derived: { 'event.start_at_utc': '2026-09-25T17:00:00.000Z' } } }))(doc());
  const moved = doc(weekly('2026-10-02'), {}, RUN, file2);
  check('the same dates, of a series, of an exhibition, with an hour corrected by a copy or a date already moved: it stays', [goes(weekly('2026-10-02', '2026-10-09'), file2), goes(show('17'), doc(show('17'))), goes({}, corrected), goes(weekly('2026-10-02'), moved)], Array(4).fill('stays'));
  check('T38: a date of the series moved, taken away, added or cancelled is news: it goes to the queue', [weekly('2026-10-02', '2026-10-16'), weekly('2026-10-02'), weekly('2026-10-02', '2026-10-09', '2026-10-16'), Object.assign(weekly('2026-10-02', '2026-10-09'), { isCanceled: true })].map((o) => goes(o, file2)), Array(4).fill('queue'));
  const late = weekly('2026-10-02', '2026-10-09');
  late.childEvents[1].utcEndDate = '2026-10-02T21:00:00.000Z';
  check('and so is another end, of an event, of a date of the series or of an exhibition', [goes({ duration: '4 hr' }, doc()), goes(late, file2), goes(show('19'), doc(show('17')))], Array(3).fill('queue'));
  const flags = (previous, over = empty) => doc({}, over, RUN, previous).quality.review_flags.includes('title_missing');
  const untitled = doc({}, empty);
  check('for another source, for a file without a title or none, and for a title nobody asked for, it goes to the queue', [flags(file), flags(untitled), flags(undefined), flags(doc(), { ...empty, review: {} })], [true, true, true, true]);
  check('without a file it is written, and waits in the queue', doc({}, Object.assign({ article: {}, verification: undefined }, silent)).quality.reject_reason, 'editorial_uncertain');
}

console.log('T38 — one date of a series cancelled at source');
{
  const first = doc(series('2026-09-25'));
  const off = doc(series('2026-09-25', { isCanceled: true }), {}, RUN, first);
  check('only that date is cancelled, and the series goes on', [days(off), off.series.next_occurrence, off.lifecycle.status, off.article.title, off.quality.requires_review], [['09-25 cancelled', '10-02 scheduled', '10-09 scheduled'], '2026-10-02T18:00:00.000Z', 'active', first.article.title, true]);
  check('it is still published', published(off), [true]);
  const after = doc(series('2026-10-02'), {}, RUN, off);
  check('the next run, when Facebook shows another date, still knows it', [days(after), after.series.next_occurrence], [['09-25 cancelled', '10-02 scheduled', '10-09 scheduled'], '2026-10-02T18:00:00.000Z']);
  check('shown again without the flag, the date is back; not in a reading of the same instant', [LATER, RUN].map((run) => days(doc(series('2026-09-25'), {}, run, off))[0]), ['09-25 scheduled', '09-25 cancelled']);
  const fewer = doc(series('2026-09-25', { childEvents: ['2026-09-25', '2026-10-02'].map(child) }), {}, RUN, first);
  check('a date the source no longer lists is kept, and no longer counts', [days(fewer), fewer.event.effective_end_utc], [['09-25 scheduled', '10-02 scheduled', '10-09 moved'], '2026-10-02T20:00:00.000Z']);
  check('and the series counts its dates', [first.series.occurrence_count, first.series.first_start_at_utc, first.series.last_start_at_utc], [3, '2026-09-25T18:00:00.000Z', '2026-10-09T18:00:00.000Z']);
  const past = Object.assign({}, first, { occurrences: [{ start_at_utc: '2026-08-07T18:00:00Z', end_at_utc: null, status: 'scheduled' }, ...first.occurrences] });
  check('one already past is kept as it was', days(doc(series('2026-09-25'), {}, RUN, past))[0], '08-07 scheduled');
  const last = Object.assign({}, off, { occurrences: off.occurrences.map((o) => Object.assign({}, o, { status: 'cancelled' })) });
  const over = doc(series('2026-10-09', { isCanceled: true }), {}, RUN, last);
  check('when no date is left the series is cancelled', [over.lifecycle.status, over.series.next_occurrence, ...published(over)], ['cancelled_at_source', null, false]);
}

console.log('Phase 3.4 — an exhibition that Facebook gives as its first and its last day (DEC-057)');
{
  const day = (d, from = '08:00', to = '17:00') => ({ id: `9${d.replace(/-/g, '')}`, utcStartDate: `${d}T${from}:00.000Z`, utcEndDate: `${d}T${to}:00.000Z` });
  // Facebook shows one of the dates as the event's own: here the last.
  const of = (dates, description, name = 'I colori del fiume') => ({ name, description: `${description} Una mostra inventata al museo del quartiere.`, duration: '9 hr', hasChildEvents: true, eventFrequency: 'CUSTOM', childEvents: dates, utcStartDate: dates[dates.length - 1].utcStartDate });
  const read = (...a) => c.sourceObject(raw(of(...a)), RUN).extra.dates.reading;
  const two = [day('2026-09-14'), day('2027-03-08')];
  const shown = of(two, "Dal 14 settembre all'8 marzo 2027.");
  const d = doc(shown);
  check('the announcement says the period: one event, from the first day to the last', [d.event.start_at_utc, d.event.end_at_utc, d.event.effective_end_utc, d.event.date_precision, d.event.local_date, d.series, d.occurrences],
    ['2026-09-14T08:00:00.000Z', '2027-03-08T17:00:00.000Z', '2027-03-08T17:00:00.000Z', 'exact', '2026-09-14', null, null]);
  check('T37: its identity stays the one of the series', d.content_id.endsWith('-series'), true);
  check('DEC-057: the reading waits for nobody', [d.quality.review_flags, d.quality.reject_reason, d.quality.requires_review, published(d)], [[], null, false, [true]]);
  check('DEC-057: the page shows it from the first day to the last, also in between, with its last day, and then no more', onPage(d, ['2026-09-10', '2026-09-14', '2026-12-24', '2027-03-08', '2027-03-09']),
    ["lun 14 set 2026", 'lun 14 set 2026', 'fino all’ 8 mar 2027', 'fino all’ 8 mar 2027', null]);
  const onRegistry = doc(shown, {}, Object.assign({}, RUN, { discovery_strategy: 'registry_page' }));
  check('DEC-102; DEC-024, point 3: read from a page of the registry, it waits for the owner as any other', [onRegistry.quality.review_flags, onRegistry.pilot.da_approvare, published(onRegistry)], [['owner_url_required'], true, [false]]);
  const twin = Object.assign(saved(d), { content_id: 'qn:roma:evt:web:mostra', source: Object.assign({}, d.source, { type: 'web_event' }) }); twin.quality = saved(doc()).quality;
  const same = (docs) => mergeDuplicateEvents(docs).map((x) => [published(x)[0], x.pilot.duplicate_of, x.pilot.lead, x.pilot.filled_from]);
  const none = [undefined, undefined, undefined];
  check('in the fusion it is a doubt against another event, which hides neither (DEC-025, rule 4)', [same([d, twin]), same([saved(d), Object.assign(saved(d), { content_id: 'qn:roma:evt:facebook:2-series' })])], Array(2).fill(Array(2).fill([true, ...none])));
  check('its end comes from the last day, whatever the source says of the duration', doc(Object.assign({}, shown, { duration: null })).event.date_precision, 'exact');
  const noEnd = [two[0], Object.assign({}, two[1], { utcEndDate: null })];
  const open = doc(Object.assign(of(noEnd, "Dal 14 settembre all'8 marzo 2027."), { duration: null }));
  check('Phase 3.3: a last day without a duration closes nothing: it is not certain, and no end is written as exact', [open.quality.review_flags, open.event.date_precision, open.event.local_end_time, (open.occurrences || []).length, published(open)], [['period_or_repeats_unclear'], 'start_only', null, 2, [false]]);
  check('nor does one that ends when it starts, whichever day Facebook shows', [two[0], two[1]].map((x) => doc(Object.assign(of([two[0], Object.assign({}, two[1], { utcEndDate: two[1].utcStartDate })], "Dal 14 settembre all'8 marzo 2027."), { utcStartDate: x.utcStartDate, duration: x === two[0] ? '9 hr' : null })).quality.review_flags), Array(2).fill(['period_or_repeats_unclear']));
  check('with a duration, or an end in the list, it is a period', [doc(Object.assign(of(noEnd, "Dal 14 settembre all'8 marzo 2027."))), doc(Object.assign({}, shown, { utcStartDate: two[0].utcStartDate, duration: null }))].map((x) => [x.event.end_at_utc, x.event.date_precision]), Array(2).fill([two[1].utcEndDate, 'exact']));
  const repeated = (duration, utcEndDate) => { const x = doc(Object.assign(series('2026-09-25', { duration }), { childEvents: [Object.assign(child('2026-09-25'), { utcEndDate }), Object.assign(child('2026-10-02'), { utcEndDate: null })] })); return [x.event.date_precision, x.event.local_end_time, x.occurrences.map((o) => o.end_at_utc)]; };
  check('T39: of a repeat, as of a single event, an end that is not known is not exact', [repeated(null, null), repeated('2 hr', null)], [['start_only', null, ['2026-09-25T18:00:00.000Z', null]], ['exact', '22:00', ['2026-09-25T20:00:00.000Z', null]]]);
  for (const [t, name] of [["da lunedì 14 settembre a lunedì 8 marzo"], ['Dal 14/09/2026 al 08/03/2027'], ['Dal 14 settembre, fino all’8 marzo 2027'], ['', 'I colori del fiume | 14 settembre 2026 – 8 marzo 2027']]) check(`the same, written «${name || t}»`, read(two, t, name), 'period');
  check('extended: three dates, a short first day, and the new last day in the text', read([day('2026-01-17', '13:00', '18:00'), day('2026-09-20'), day('2027-01-31')], 'Fino al 31 gennaio 2027'), 'period');

  const silent = doc(of(two, 'Cento opere.'));
  check('the text says no period: in the queue, with a flag to read and without a next date', [silent.quality.review_flags, silent.quality.requires_review, silent.series.next_occurrence, silent.occurrences.length, published(silent)], [['period_or_repeats_unclear'], true, null, 2, [false]]);
  check('nor does a period that closes on another day, or two periods', [read(two, 'Dal 14 settembre al 7 marzo 2027'), read(two, "Dal 14 settembre all'8 marzo 2026"), read(two, "Dal 14 settembre al 20 dicembre 2026, prorogata fino all'8 marzo 2027")], ['unclear', 'unclear', 'unclear']);
  check('nor does an exhibition extended to a day the calendar does not have yet', read(two, "Dal 14 settembre all'8 marzo. La mostra è prorogata al 30 aprile 2027"), 'unclear');
  check('extended by less than a month, it is a period too', read([day('2026-06-12'), day('2026-12-20'), day('2027-01-10')], 'Prorogata fino al 10 gennaio 2027'), 'period');
  check('opening hours are not days', read(two, "Dal 14 settembre all'8 marzo. Orario 10.00 - 19.00"), 'period');
  const sundays = [day('2026-10-18'), day('2026-11-15'), day('2026-12-20')];
  for (const t of ['ogni terza domenica', 'una volta al mese', 'il terzo sabato', 'tre serate', 'tutte le domeniche', 'tutti i weekend', 'la II domenica', 'la 2ª domenica', 'la seconda del mese', 'ogni week-end', 'ogni fine settimana',
    'ogni 15 giorni', 'ogni mese', 'incontri mensili', 'corso settimanale', 'con cadenza fissa', 'due repliche', 'prima replica il 18', 'un appuntamento al mese', 'terzo appuntamento', 'doppio appuntamento', 'tre appuntamenti', 'nelle seguenti date', 'prossime date in arrivo', 'nuove date', 'altre date a richiesta',
    'mercatino di quartiere', 'edizioni di ottobre e dicembre', 'il 2º sabato', 'ogni week end', 'nei fine settimana', 'a settimane alterne', 'a giorni alterni', 'ogni quattro domeniche', 'cinque incontri', 'sei giornate']) check(`an event that comes back is not certain to be a period: «${t}»`, read(sundays, `Dal 18 ottobre al 20 dicembre, ${t}.`), 'unclear');
  check('the last day to sign up is not a closing day', [read(sundays, 'Al parco, iscrizioni fino al 20 dicembre.'), read([['2026-10-18'], ['2026-12-20']].map(([x]) => day(x, '18:00', '19:30')), 'Al parco, prevendita fino al 20 dicembre.')], ['unclear', 'repeats']);
  check('words that only look like it leave it a period', read(sundays, "Ai Mercati Inventati, tutti i giorni dal 18 ottobre al 20 dicembre. Catalogo Edizioni Inventate, la seconda sala è nuova."), 'period');
  for (const t of ['Un appuntamento da non perdere', 'Chiuso ogni lunedì', 'Chiusura tutti i lunedì', 'Chiuso il lunedì e il martedì', 'CHIUSO OGNI LUNEDÌ', 'Chiuso ogni lunedì e chiuso ogni martedì', 'Uno spazio alternativo']) check(`a period stays one: «${t}»`, read(two, `Dal 14 settembre all'8 marzo. ${t}.`), 'period');
  for (const t of ['Chiuso, riapre ogni domenica', 'Il parco è chiuso, riapre ogni domenica', 'Strada chiusa ogni domenica', 'Prove a porte chiuse ogni sabato', 'Se piove al chiuso ogni sabato', 'Al chiuso, tutti i sabati', 'Chiuso ogni lunedì, visite ogni domenica',
    'Chiusura settimanale il lunedì']) check(`only a day written right after «chiuso» or «chiusura» is a closing day: «${t}»`, read(two, `Dal 14 settembre all'8 marzo. ${t}.`), 'unclear');
  const three = (t) => read(sundays, `Dal 18 ottobre al 20 dicembre. ${t}`);
  check('three dates, and the text writes the one in the middle', ['Si torna il 15 novembre.', '18 ottobre, 15 nov, 20 dicembre', 'domenica 15/11', 'Il 15º novembre', '18 ottobre, 15 e 29 novembre', '15, 22 e 29 nov', '15 ed 18 novembre', 'Il 15 – 29 novembre', 'sabato 15 e domenica 29 novembre', '15-11-2026', '15-11-26', '2026-11-15', 'quindici novembre', 'Quindici e ventinove novembre'].map((t) => [t, three(t)]).filter(([, v]) => v !== 'unclear').map(([t]) => t), []);
  check('not when it is the closing of before an extension, nor when it is another day', ['La chiusura del 15 novembre è stata posticipata.', 'Prorogata: era il 15 novembre.', 'Prevista fino a novembre.', 'Opere del 115 novembre', 'Le sale 15 e 11', 'Dal 15/12.', 'Orario 15-11', 'Le opere 15/110', '1915-11-15', '2026-11-150', '15 ed il novembre', 'Le 15 opere di novembre', 'Dalle 15, 22 opere, 29 a novembre', 'Venticinquindici novembre', '15 e 29 ottobre'].map((t) => [t, three(t)]).filter(([, v]) => v !== 'period').map(([t]) => t), []);
  // The word, the week, the opening, the years and the closing: PROVISIONAL (DEC-049, point 5).
  const plain = (dates, description, name = 'Corso di ceramica') => c.sourceObject(raw(Object.assign(of(dates, ''), { name, description })), RUN).extra.dates.reading;
  const course = [day('2026-09-15'), day('2027-03-09')];
  const FROM_TO = 'dal 15 settembre al 9 marzo 2027';
  check('DEC-057 speaks of exhibitions: without the word a period in the text is not certain', [`Il martedì dalle 10 alle 17, ${FROM_TO}.`, `Di martedì e giovedì, ${FROM_TO}.`, `I martedì, ${FROM_TO}.`, `Martedì 10-17, ${FROM_TO}.`, `Solo il sabato, ${FROM_TO}.`, `Nei weekend, ${FROM_TO}.`, `In 6 lezioni, ${FROM_TO}.`,
    `Primo incontro il 15 settembre, ultimo il 9 marzo: ${FROM_TO}.`, `D${FROM_TO.slice(1)} sono aperte le iscrizioni.`, `La stagione dei concerti ${FROM_TO}.`, `Il laboratorio è aperto ${FROM_TO}.`].map((t) => [t, plain(course, t)]).filter(([, v]) => v !== 'unclear').map(([t]) => t), []);
  check('nor are two open days written as one', plain([day('2026-10-18'), day('2026-11-29')], 'Open day: 18 ottobre - 29 novembre', 'Scuola Inventata'), 'unclear');
  const uncertain = doc(Object.assign(of(course, ''), { name: 'Corso di ceramica', description: `Il martedì dalle 10 alle 17, ${FROM_TO}, nella sala inventata del quartiere.` }));
  check('it waits for a person and is on no page', [uncertain.quality.review_flags, uncertain.series && uncertain.series.next_occurrence, published(uncertain)], [['period_or_repeats_unclear'], null, [false]]);
  check('the word is enough in the name or in the text, in the plural and in English', [['Mostre inventate', 'Cento opere'], ['Cento opere', 'Le esposizioni inventate'], ['Exhibition', 'Cento opere'], ['Exhibitions', 'Cento opere'], ['Cento opere', 'UNA MOSTRA']].map(([name, t]) => plain(course, `${t}, ${FROM_TO}.`, name)), Array(5).fill('period'));
  check('not a longer word', [['La Mostarda'], ['Il mostrare'], ['Sovraesposizione']].map(([name]) => plain(course, `Cento opere, ${FROM_TO}.`, name)), Array(3).fill('unclear'));
  check('an exhibition that says on which days of the week it is open is not certain', ['Il martedì dalle 10 alle 17', 'Di martedì e giovedì', 'I martedì', 'Martedì 10-17', 'Martedì 10.30 - 17', 'Solo il sabato', 'Aperta sabato e domenica', 'Nei weekend', 'Nel week-end', 'Nei giorni festivi', 'Feriali 10-17', 'Dal martedì alla domenica', 'SABATO POMERIGGIO', 'Tuesday 10-17', 'On Sundays',
    'Chiuso il lunedì, il sabato fino alle 22', 'Chiuso il lunedì e il sabato si visita', 'In 6 lezioni', 'Mostra mercato', 'Mostra-mercato'].map((t) => [t, read(two, `Dal 14 settembre all'8 marzo. ${t}.`)]).filter(([, v]) => v !== 'unclear').map(([t]) => t), []);
  check('one that says when it is closed is, and so is one that writes a day with its date', ['Lunedì chiuso', 'LUNEDÌ CHIUSO', 'Tutti i giorni tranne il lunedì', 'Tutti i giorni, escluso il lunedì', 'Aperto eccetto il lunedì e il martedì', 'Chiuso il lunedì, il martedì e il mercoledì', 'Inaugurazione mercoledì 13 settembre alle 18', 'Inaugurazione domenica 13/9', 'Visita sabato 2 gennaio 2027'].map((t) => [t, read(two, `Dal 14 settembre all'8 marzo. ${t}.`)]).filter(([, v]) => v !== 'period').map(([t]) => t), []);
  check('nor is one that writes them short, before another day or before an hour', ['Mar-dom 10-19', 'Mar-dom', 'Lun, mer, ven 10-17', 'Lun, mer', 'Aperta sab e dom', 'Da mar a dom', 'Dal mar al dom', 'Gio/ven', 'Ven – dom', 'Ven — dom', 'SAB. E DOM.', 'Mar. 10-17', 'Sab ore 10.30 - 13', 'Gio 9:30–13', 'Sab: 10-13', 'Sab : ore 10-13', 'Sab dalle 10 alle 13', 'Sab. dalle ore 10.30 alle 13', 'Sab: dalle h 10 alle 13', 'Sab dalle 10 - 13', 'Sab h 10-13', 'Sab h10-13', 'Sab h. 10-13', ...['Lun', 'mar', 'Mer', 'gio', 'Ven', 'sab', 'Dom'].map((d) => `${d} 10-17`)].map((t) => [t, read(two, `Dal 14 settembre all'8 marzo. ${t}.`)]).filter(([, v]) => v !== 'unclear').map(([t]) => t), []);
  check('a short month is no day, nor is a short day with its date', ['Finissage 3 mar 2027', 'Finissage il 3 mar, venite tutti', 'Catalogo dal 3 mar', 'La sala piccola riapre il 3 mar alle 10', 'Inaugurazione dom 13 settembre', 'Visita ven 18 - dom 20 settembre', 'Visita ven 18 alle 19', 'Visita ven 18 dalle 10 alle 13', 'La sala riapre sab: vi aspettiamo', 'Finissage sab dalle 18', 'Opere di Lunardi e Marini', 'Chiuso il lun'].map((t) => [t, read(two, `Dal 14 settembre all'8 marzo. ${t}.`)]).filter(([, v]) => v !== 'period').map(([t]) => t), []);
  check('KNOWN LIMIT: a word of exhibition said of something else is enough, on two far, long dates that the text closes', [...[['Con mostra finale'], ['Lo chef mostra le sue ricette'], ['Laboratorio nella sala mostre'], ['La stagione al Palazzo delle Esposizioni'], ['Cani di ogni razza', 'Mostra canina']].map(([t, name]) => plain(course, `${t} ${FROM_TO}.`, name)),
    plain(course, `D${FROM_TO.slice(1)} sono aperte le iscrizioni.`, 'Mostra dei pittori inventati')], Array(6).fill('period'));
  check('an opening in the text more than seven days from the first date is not certain, before or after', ['7 settembre', '21 settembre 2026', '14 settembre 2026', '6 settembre', '22 settembre', '14 settembre 2025', '1 ottobre 2026'].map((t) => read(two, `Dal ${t} all'8 marzo 2027.`)), ['period', 'period', 'period', 'unclear', 'unclear', 'unclear', 'unclear']);
  check('however it is written', ['1/10/2026 - 8/3/2027', 'Dal 1 ottobre, fino all’8 marzo 2027', '1° ottobre 2026 – 8 marzo 2027', "Dal 14 settembre all'8 marzo 2027, la seconda sala dal 1 ottobre all'8 marzo 2027"].map((t) => read(two, t)), Array(4).fill('unclear'));
  check('the year is the nearest one, and the month the one of the closing, when they are not written', [read([day('2026-12-30'), day('2027-02-08')], "Dal 2 gennaio all'8 febbraio"), read([day('2027-01-02'), day('2027-02-08')], "Dal 30 dicembre all'8 febbraio 2027"), read([day('2026-10-01'), day('2026-10-31')], 'Dal 1° al 31 ottobre'), read([day('2026-10-01'), day('2026-10-31')], 'Dal 20 al 31 ottobre'), read([day('2026-10-05'), day('2027-10-31')], 'Dal 5 al 31 ottobre 2027')], ['period', 'period', 'period', 'unclear', 'unclear']);
  const years = (last, t) => read([day('2025-03-10'), day(last)], t);
  check('longer than two years, with no year in the text, is not certain', [years('2027-03-10', 'Fino al 10 marzo'), years('2027-03-11', "Fino all'11 marzo"), years('2027-03-11', "Fino all'11 marzo 2027"), years('2027-03-11', "Fino all'11 marzo. Mostra inventata, fino all'11 marzo 2027"), years('2028-03-10', 'Dal 10 marzo al 10 marzo')], ['period', 'unclear', 'period', 'period', 'unclear']);
  const ends = (utcEndDate, t, start = '2027-03-08') => read([two[0], Object.assign(day(start), { utcEndDate })], t);
  check('the closing in the text is the end of the last date, or the day before when it ends in the night', [ends('2027-03-08T22:30:00.000Z', "Fino all'8 marzo"), ends('2027-03-09T01:00:00.000Z', "Fino all'8 marzo"), ends('2027-03-10T17:00:00.000Z', "Fino all'8 marzo"), ends('2027-03-10T17:00:00.000Z', 'Fino al 10 marzo'), ends('2027-03-10T17:00:00.000Z', 'Fino al 12 marzo'), ends('2027-03-08T17:00:00.000Z', 'Fino al 7 marzo')],
    ['period', 'period', 'unclear', 'period', 'unclear', 'unclear']);
  check('in the night is before six in Rome', ['2027-03-08T23:00:00.000Z', '2027-03-09T04:59:00.000Z', '2027-03-09T05:00:00.000Z', '2027-03-09T17:00:00.000Z'].map((end) => ends(end, "Fino all'8 marzo")), ['period', 'period', 'unclear', 'unclear']);
  const late = doc(Object.assign(of([two[0], Object.assign(day('2027-03-08'), { utcEndDate: '2027-03-09T01:00:00.000Z' })], "Fino all'8 marzo."), { duration: '17 hr' }));
  check('the day on which the night ends may be the one the text writes', ends('2027-03-09T01:00:00.000Z', 'Fino al 9 marzo'), 'period');
  check('KNOWN LIMIT: the page gives as the last day the one on which that night ends', [late.quality.review_flags, onPage(late, ['2027-03-08', '2027-03-09', '2027-03-10'])], [[], ['fino al 9 mar 2027', 'fino al 9 mar 2027', null]]);
  check('also when the first date is short: two repeats is not what the text says', read([day('2026-09-14', '16:00', '18:00'), Object.assign(day('2027-03-08'), { utcEndDate: '2027-03-12T17:00:00.000Z' })], "Fino all'8 marzo"), 'unclear');
  const pair = (last, to) => read([day('2026-10-01', '08:00', to), day(last, '08:00', to)], `Dal 1 ottobre al ${Number(last.slice(8))} ottobre`);
  check('two days in a row and a third later are repeats: the first two dates decide', read([day('2026-10-02'), day('2026-10-03'), day('2026-12-19')], 'Dal 2 ottobre al 19 dicembre'), 'repeats');
  check('the bounds of PERIOD: 28 days and 6 hours', [pair('2026-10-28', '17:00'), pair('2026-10-29', '17:00'), pair('2026-10-29', '14:00'), pair('2026-10-29', '13:59')], ['repeats', 'period', 'period', 'unclear']);
  const evening = (...dates) => dates.map((x) => day(x, '18:00', '19:30'));
  check('a period in the text of short dates is not certain either', read(evening('2026-10-18', '2026-11-29'), 'Dal 18 ottobre al 29 novembre'), 'unclear');

  check('two concerts 34 days apart are repeats', read([day('2026-11-06', '20:00', '21:00'), day('2026-12-10', '18:30', '19:30')], 'Al lume di candela.'), 'repeats');
  check('three walks, months apart, are repeats', read(evening('2026-04-12', '2026-09-27', '2026-11-15'), '12 aprile, 27 settembre, 15 novembre 2026'), 'repeats');
  check('two whole days in a row, a weekly course and a day alone are repeats', [read([day('2026-11-07'), day('2026-11-08')], "Dal 7 all'8 novembre"), read(['01', '08', '15', '22'].map((x) => day(`2026-10-${x}`)), 'Dal 1 al 22 ottobre'), read([day('2026-11-15')], 'Fino al 15 novembre')], ['repeats', 'repeats', 'repeats']);
  check('and so is a market that comes back four times, two months apart', read(['2026-09-06', '2026-11-08', '2027-01-10', '2027-03-14'].map((x) => day(x)), 'Dal 6 settembre al 14 marzo'), 'repeats');
  check('Phase 1.4: a series whose start cannot be read stops alone, as before', prepared([raw(Object.assign(of(two, 'x'), { utcStartDate: 'presto' }))]).report.start_unparseable.length, 1);
  check('and their next date is the one of today', doc(of([day('2026-10-06'), day('2026-10-07')], 'Due giorni.')).series.next_occurrence, '2026-10-06T08:00:00.000Z');

  const state = (over, now) => c.claim(prepared([raw(Object.assign({}, shown, over))]).items[0], now);
  check('Phase 1.4: it is on until its last day', [state({}, '2027-01-01T00:00:00Z').action, state({}, '2027-03-09T00:00:00Z').action, state({}, '2027-03-31T00:00:00Z').action], ['process', 'ended', 'archived']);
  check('T31: its last day cancelled when the first is past, it is cancelled whole', state({ isCanceled: true }, '2026-10-01T00:00:00Z').action, 'cancelled_at_source');
  const longer = [day('2026-06-12'), day('2026-09-20'), day('2027-01-31')];
  const oldClosing = of(longer, 'Prorogata al 31 gennaio 2027.');
  const kept = doc(Object.assign({}, oldClosing, { utcStartDate: longer[1].utcStartDate, isCanceled: true }));
  check('the old closing day cancelled while the new one is on: not cancelled, and a person looks at it', [read(longer, 'Prorogata al 31 gennaio 2027.'), kept.lifecycle.status, kept.event.effective_end_utc, kept.quality.review_flags, published(kept)], ['period', 'active', '2027-01-31T17:00:00.000Z', ['period_or_repeats_unclear', 'occurrence_cancelled'], [false]]);
  const before = doc(of(two, 'Cento opere.'));
  const after = canonical(shown, undefined, RUN, before).doc;
  const rows = [longer.slice(0, 2), longer.slice(1)].map((dates) => raw(of(dates, 'Prorogata al 31 gennaio 2027.')));
  check('read in two rows with different dates, it is read again on all of them', prepared(rows).items.map((x) => [x.extra.dates.reading, x.extra.dates.start_at_utc, x.extra.dates.end_at_utc]), [['period', longer[0].utcStartDate, longer[2].utcEndDate]]);
  const partOff = saved(before); partOff.occurrences[0].status = 'cancelled';
  check('one of its days cancelled in a reading of the same instant: not certain either', days(doc(shown, {}, RUN, partOff)), ['09-14 cancelled', '03-08 scheduled']);
  const next = (over, on = kept) => canonical(Object.assign({}, oldClosing, over), {}, LATER, on).doc;
  const known = next({});
  const kinds = (d) => d.occurrences && days(d);
  check('T38: nor is it certain when only the file still knows that a day is cancelled', [kinds(known), known.quality.review_flags, known.series && known.series.next_occurrence, published(known)], [['06-12 scheduled', '09-20 cancelled', '01-31 scheduled'], ['period_or_repeats_unclear'], null, [false]]);
  check('and at the reading after that one', [kinds(next({}, known)), next({}, known).quality.review_flags], [['06-12 scheduled', '09-20 cancelled', '01-31 scheduled'], ['period_or_repeats_unclear']]);
  check('it is again when the source says the day is on, or lists it no more', [{ utcStartDate: longer[1].utcStartDate }, { childEvents: [longer[0], longer[2]] }].map((o) => [next(o).occurrences, next(o).event.start_at_utc, next(o).event.end_at_utc]), Array(2).fill([null, longer[0].utcStartDate, longer[2].utcEndDate]));
  // DEC-057: the source says less than when the file was written. One date left (A); no closing day in the text and a short opening (B).
  const less = (from, over, then) => doc(from, over, LATER, then);
  const alone = of(two.slice(0, 1), 'Una sala.'), vague = of([day('2026-09-14', '16:00', '20:00'), two[1]], 'Cento opere.');
  const stay = (then) => [alone, vague].map((from) => { const x = less(from, {}, then); return [x.quality.review_flags, x.quality.requires_review, x.series.next_occurrence, published(x, less(from, {}, saved(x)))]; });
  const UNCLEAR = 'period_or_repeats_unclear';
  check('a period of which the source lists or writes less is not certain any more, at every reading', stay(d), Array(2).fill([[UNCLEAR], true, null, [false, false]]));
  const waiting = saved(d); Object.assign(waiting.quality, { review_flags: ['period_to_confirm'], requires_review: true, reject_reason: 'editorial_uncertain' });
  check('nor is one written while DEC-057 was open, which the next reading of the same period lets out', [stay(waiting), [less(shown, {}, waiting)].map((x) => [x.quality.review_flags, published(x)])], [stay(d), [[[], [true]]]]);
  check('and so does one that was not certain', stay(silent), Array(2).fill([[UNCLEAR], true, null, [false, false]]));
  check('the same dates without a file before are repeats, and go out', [alone, vague].map((from) => [doc(from).quality.review_flags, published(doc(from))]), Array(2).fill([[], [true]]));
  const last = of(two.slice(1), 'Una sala.');
  check('KNOWN LIMIT of DEC-058: a source that no longer lists the first date does not lead to its file', prepared([raw(last)]).items[0].file_names.includes(canonical(shown).name), false);
  throws('and given to it all the same, the file stops the event', () => less(last, {}, d), /the previous file is of/);
  const answered = (then, flags) => Object.assign(saved(then), { pilot: Object.assign(saved(then).pilot, { review: { answered: flags } }) });
  const taken = saved(silent); taken.quality.review_flags = [];
  check('what a person settled on the dates stays settled: by an answer on the same ones, or by taking the flag off the file', [answered(less(alone, {}, silent), [UNCLEAR]), taken].map((then) => [less(alone, {}, then).quality.review_flags, published(less(alone, {}, then))]), Array(2).fill([[], [true]]));
  check('an answer on something else does not settle them, nor one given before the file became a period', [answered(silent, ['geo_conflict']), answered(d, [UNCLEAR])].map((then) => [less(alone, {}, then).quality.review_flags, published(less(alone, {}, then))]), Array(2).fill([[UNCLEAR], [false]]));
  // Reading after reading: each on the file of the one before, R reads a source, A is a person who publishes what the file asks.
  const [SURE, ONE, SHORT, LONG_ONES] = [shown, alone, vague, of(two, 'Cento opere.')];
  const story = (...steps) => { let file; let n = 0; const out = [];
    for (const step of steps) {
      if (step === 'A') { const p = file.pilot; file = Object.assign(saved(file), { pilot: Object.assign({}, p, { review: { answered: [...new Set([...((p.review || {}).answered || []), ...file.quality.review_flags])], skipped: [] } }) }); continue; }
      n += 1; file = saved(doc(step, {}, Object.assign({}, RUN, { retrieved_at: `2026-09-01T${String(9 + n).padStart(2, '0')}:00:00.000Z` }), file));
      out.push(published(file)[0] ? 'out' : file.quality.review_flags.join());
    }
    return out; };
  const [Q, OUT] = [UNCLEAR, 'out'];
  check('DEC-057: an answer given before the file became a period settles nothing after, however many times it is read', [ONE, SHORT].map((x) => story(LONG_ONES, 'A', SURE, x, x, x, x)), Array(2).fill([Q, OUT, Q, Q, Q, Q]));
  check('it gets worse, good again and worse again: a new question each time, without an answer between', [ONE, SHORT].map((x) => story(SURE, x, x, SURE, x, x)), Array(2).fill([OUT, Q, Q, OUT, Q, Q]));
  check('and with one, which holds while the dates are the ones the person saw', [ONE, SHORT].map((x) => story(SURE, x, 'A', x, x, SURE, x, x, 'A', x, x)), Array(2).fill([OUT, Q, OUT, OUT, OUT, Q, Q, OUT, OUT]));
  check('other dates are another question, also after a reading that the answer let out', [story(LONG_ONES, 'A', ONE, ONE, 'A', ONE), story(SHORT, SHORT), story(SURE, SHORT, 'A', SHORT, ONE, ONE, 'A', ONE)], [[Q, Q, Q, OUT], [OUT, OUT], [OUT, Q, OUT, Q, Q, OUT]]);
  const review = (then, x) => saved(less(x, {}, Object.assign(saved(then), { pilot: Object.assign(saved(then).pilot, { review: { answered: ['geo_conflict', UNCLEAR], skipped: [UNCLEAR, 'no_image'], seen: 'x' } }) }))).pilot.review;
  check('what is over goes out of the answers, a skip too, and the rest stays', [review(silent, SURE), review(d, ONE), review(silent, ONE), review(silent, LONG_ONES)], [...Array(3).fill({ answered: ['geo_conflict'], skipped: ['no_image'], seen: 'x' }), { answered: ['geo_conflict', UNCLEAR], skipped: [UNCLEAR, 'no_image'], seen: 'x' }]);
  const others = ['editorial_uncertain', 'occurrence_cancelled', 'start_time_unknown', 'geo_conflict', 'reactivated', 'title_missing', 'second_verification_missing', 'owner_url_required', 'copy_discarded'];
  check('no answer on another code lets a doubt on the dates out, at any reading', others.map((code) => { const one = less(ONE, {}, answered(d, [code])); return [one, less(ONE, {}, saved(one))].map((x) => x.quality.review_flags.join()); }), others.map(() => [Q, Q]));
  const zoned = less(alone, {}, human(silent));
  check('and the zone a person set stays with the doubt', [zoned.geography.publication_zone_id, zoned.geography.geo_verification_status, zoned.quality.review_flags], ['ostia', 'human_verified', [UNCLEAR, 'geo_conflict']]);
  check('a period the source makes certain again is one again', [less(shown, {}, less(alone, {}, d))].map((x) => [x.quality.review_flags, x.series, published(x)]), [[[], null, [true]]]);
  check('a file written as a series keeps its identity when it becomes a period', [after.content_id === before.content_id, before.series !== null, after.series, after.occurrences, after.pilot.first_written_at], [true, true, null, null, before.pilot.first_written_at]);
}

console.log('DEC-015 — a verification counts for the record it was asked about');
{
  const base = (over = {}, extra = {}) => asked(Object.assign(prepared([raw(over)]).items[0], READY, extra));
  const { verification } = base();
  const later = (over, extra = {}, previous) => { const d = c.canonicalEvent(Object.assign(prepared([raw(over)]).items[0], READY, { verification }, extra), RUN, NOW, previous).doc; return [d.quality.reject_reason, d.quality.review_flags, d.pilot.verifica.passed, ...published(d)]; };
  const no = ['editorial_uncertain', ['second_verification_of_another_record'], false, false];
  const place = raw().location;
  check('the same record: it stands', later({}), [null, [], true, true]);
  for (const [what, over, extra] of [['day', { utcStartDate: '2026-10-02T18:00:00.000Z' }], ['venue', { location: Object.assign({}, place, { name: 'Un altro posto' }) }], ['address', { location: Object.assign({}, place, { streetAddress: 'Via Altra 2' }) }],
    ['title', {}, { article: { title: 'Un altro titolo per il mercato' } }], ['page', {}, { geography: Object.assign({}, GEO, { publication_zone_id: 'ostia' }) }]]) check(`another ${what}: it is asked again`, later(over, extra), no);
  check('a pass that does not say what it was asked about is none', [later({}, { verification: { passed: true, checks: {}, flags: [] } }), later({}, { verification: { passed: true } }).slice(2)], [no, [false, false]]);
  const person = doc(); person.geography = Object.assign({}, person.geography, { publication_zone_id: 'prati', geo_verification_status: 'human_verified' });
  check('the page a person chose needs no model', later({}, { geography: Object.assign({}, GEO, { publication_zone_id: null }), geo: { reject_reason: 'zone_unknown' } }, person), [null, [], true, true]);
  const seen = asked(Object.assign(prepared([raw(series('2026-09-25'))]).items[0], READY)).verification;
  check('a series: its next date has to be one of the dates that were shown', [later(series('2026-10-02'), { verification: seen })[0], later(series('2026-09-25', { childEvents: ['2026-09-18', '2026-09-25', '2026-10-02'].map(child) }), { verification: seen })[1]], [null, no[1]]);
  const show = (last) => ({ name: 'I colori del fiume', description: `${LONG} In mostra fino al ${Number(last.slice(8))} marzo 2027.`, duration: '9 hr', hasChildEvents: true, utcStartDate: '2026-09-14T08:00:00.000Z',
    childEvents: ['2026-09-14', last].map((d) => ({ id: `9${d.replace(/-/g, '')}`, utcStartDate: `${d}T08:00:00.000Z`, utcEndDate: `${d}T17:00:00.000Z` })) });
  const until = asked(Object.assign(prepared([raw(show('2027-03-08'))]).items[0], READY)).verification;
  check('a period: its last day too', [later(show('2027-03-08'), { verification: until })[1], later(show('2027-03-09'), { verification: until })[1]], [[], no[1]]);
  const off = asked(Object.assign(prepared([raw(series('2026-09-25', { isCanceled: true }))]).items[0], READY)).verification;
  check('and a date its source cancels is not shown', off.of.dates, ['2026-10-02T18:00:00.000Z', '2026-10-09T18:00:00.000Z']);
  check('an answer that says no is not a missing one', later({}, { verification: Object.assign({}, verification, { passed: false, reject_reason: 'editorial_uncertain', flags: ['second_verification_date'] }) })[1], ['second_verification_date']);
}

console.log('T38, Phase 2.1 — the rows of one series in one reading: no date, id or cancellation of theirs is lost');
{
  const row = (shown, dates, over) => raw(series(shown, Object.assign({ childEvents: dates.map(child) }, over)));
  const one = (rows, run, old) => { const { items, report } = prepared(rows, run); return Object.assign(c.canonicalEvent(Object.assign(items[0], READY), run || RUN, NOW, old), { rows: items.length, item: items[0], dropped: report.same_series.length }); };
  const all = ['2026-09-25', '2026-10-02', '2026-10-09']; const off = { isCanceled: true };
  check('two dates cancelled, each by its own row', days(one([row(all[0], all, off), row(all[1], all, off), row(all[2], all)]).doc), ['09-25 cancelled', '10-02 cancelled', '10-09 scheduled']);
  check('and when they are all of them, the series is', c.claim(prepared(all.map((d) => row(d, all, off))).items[0], NOW).action, 'cancelled_at_source');
  const moved = { utcStartDate: child('2026-10-01').utcStartDate };
  check('the date a row gives itself wins over the lists, cancelled or not', [off, {}].map((o) => one([row(all[0], all), row(all[1], all, Object.assign({}, moved, o))]).doc).map((d) => [...days(d), d.occurrences[1].end_at_utc]),
    [['09-25 scheduled', '10-01 cancelled', '10-09 scheduled', '2026-10-01T20:00:00.000Z'], ['09-25 scheduled', '10-01 scheduled', '10-09 scheduled', null]]);
  check('two rows of the same hour are one date, off if one of them is', days(one([row(all[0], all, off), row(all[0], all, { id: '5' })]).doc), ['09-25 cancelled', '10-02 scheduled', '10-09 scheduled']);
  const file = one([row(all[0], all, off)]).doc;
  check('a row that does not stay says that its date is back, unless it was read with the file', [LATER, RUN].map((run) => days(one([row(all[0], all), row(all[1], all, off)], run, file).doc).slice(0, 2)),
    [['09-25 scheduled', '10-02 cancelled'], ['09-25 cancelled', '10-02 cancelled']]);
  check('T25: of the same row twice, whichever stays, the cancellation does', [[off, {}], [{}, off]].map((two) => [raw, (o) => row(all[0], all, o)].map((make) => prepared(two.map(make)).items.map((i) => [i.is_cancelled_source_flag, i.extra.has_child_events]))), [[[[true, false]], [[true, true]]], [[[true, false]], [[true, true]]]]);
  check('nor is it lost with a row that does not stay', [[off, {}], [{}, off]].map((two) => days(one([row(all[0], all, off), ...two.map((o) => row(all[1], all, o))]).doc)[1]), ['10-02 cancelled', '10-02 cancelled']);
  const twice = (a, b) => [[a, b], [b, a]].map((rows) => days(one(rows).doc));
  check('and its dates are the ones it has, moved between the two or without their ids', [twice(row(all[1], all), row(all[1], all, Object.assign({ imageUrl: null }, moved))).map((d) => d.length), twice(...[1, 2].map(() => row(all[0], [], { childEvents: all.map((d) => Object.assign(child(d), { id: null })) })))[0]],
    [[3, 3], ['09-25 scheduled', '10-02 scheduled', '10-09 scheduled']]);
  check('the row of one date without its list is still the series', [0, 1].map((i) => { const two = [row(all[0], all), row(all[0], [], { hasChildEvents: false })]; return days(one(i ? two.reverse() : two).doc).length; }), [3, 3]);
  const kept = one([row(all[0], all.slice(0, 2))]);
  const wider = [row(all[0], all.slice(0, 2)), row(all[1], [all[1], all[2], '2026-10-16'])];
  const next = one(wider, LATER, kept.doc);
  check('lists that differ: the file is found by a date of the row that does not stay', [next.item.source_event_id, next.item.file_names.includes(kept.name), next.name, next.doc.content_id], [child(all[1]).id, true, kept.name, kept.doc.content_id]);
  check('and the series has the dates of both', days(next.doc), ['09-25 scheduled', '10-02 scheduled', '10-09 scheduled', '10-16 scheduled']);
  const chain = one([row(all[0], all.slice(0, 2)), row(all[2], [all[2], '2026-10-16']), row(all[1], all.slice(1)), row('2026-10-23', ['2026-10-16', '2026-10-23'])]);
  check('rows that only another one ties are one series too, and its dates keep their end', [chain.rows, chain.dropped, chain.doc.occurrences.map((o) => Boolean(o.end_at_utc))], [1, 3, [true, true, true, true, true]]);
  check('a row without an id ties nothing (DEC-027), nor does one that is no series', c.sourceEvents([raw({ id: null }), raw({ id: child(all[2]).id }), row(all[0], all), row(all[1], all, { id: null })], RUN).sources.length, 2);
}

console.log('CONTRATTI.md section 7 — a new reading of an event the fusion had touched');
{
  const web = (d, event) => Object.assign(saved(d), { content_id: 'qn:roma:evt:web:inventato', event: Object.assign({}, d.event, event), source: Object.assign({}, d.source, { type: 'web_page', url: 'https://ente.example/1' }),
    pilot: { source_title: d.pilot.source_title, first_written_at: '2026-09-02T00:00:00.000Z' } });
  const event = (d) => [d.event.start_at_utc.slice(11, 16), d.event.price_text, d.event.venue];
  const first = doc(); const half = { start_at_utc: '2026-09-25T18:30:00.000Z', end_at_utc: '2026-09-25T20:30:00.000Z', effective_end_utc: '2026-09-25T20:30:00.000Z' };
  const copy = web(first, Object.assign({ price_text: '5 euro' }, half));
  const [merged] = mergeDuplicateEvents([first, copy]);
  const same = saved(doc({}, {}, LATER, merged)); const later = saved(doc({ utcStartDate: half.start_at_utc }, {}, LATER, merged));
  check('the start is the one of the source, and what only the copy gave stays', [merged, same, later].map(event), [['18:30', '5 euro', 'Biblioteca Inventata'], ['18:00', '5 euro', 'Biblioteca Inventata'], ['18:30', '5 euro', 'Biblioteca Inventata']]);
  check('and the file says which field came from the copy, and no more', [Object.keys(same.pilot.filled_from).sort(), same.pilot.native], [['event.price_text', 'pilot.lead_url'], { 'event.price_text': null }]);
  check('without the copy the fusion puts back no older start, and takes the price away', [same, later].map((d) => event(mergeDuplicateEvents([d])[0]).slice(0, 2)), [['18:00', null], ['18:30', null]]);
  check('with the copy it takes both again', [same, later].map((d) => event(mergeDuplicateEvents([d, copy])[0]).slice(0, 2)), [['18:30', '5 euro'], ['18:30', '5 euro']]);
  check('a price the source gives now is its own', event(mergeDuplicateEvents([saved(doc({ ticketsInfo: { price: '7 euro' } }, {}, LATER, merged))])[0])[1], '7 euro');
  const [sold] = mergeDuplicateEvents([first, web(first, { booking_url: 'https://ente.example/posti' })]);
  const unsold = saved(doc({ ticketsInfo: null }, {}, LATER, sold));
  check('nor does an address the source gave once come back', [sold, unsold, mergeDuplicateEvents([unsold])[0]].map((d) => d.event.booking_url), ['https://ente.example/posti', 'https://ente.example/posti', null]);
  const room = { location: { name: 'Biblioteca Inventata' } }; const place = (d) => [d.event.address, d.event.latitude];
  const partly = mergeDuplicateEvents([doc(room), copy])[0]; const partlyRead = saved(doc(room, {}, LATER, partly));
  check('the address a copy gave stays, and the zone waits for it', [place(partlyRead), partlyRead.pilot.geo_recompute], [['Via Inventata 10', 41.9], { venue: 'Biblioteca Inventata', address: null, latitude: null, longitude: null }]);
  const elsewhere = { location: { name: 'Altro luogo inventato' } };
  check('not for another place', [partly, human(partly)].map((old) => { const d = saved(doc(elsewhere, {}, LATER, old)); return [d.event.venue, ...place(d), d.pilot.geo_recompute, d.event.price_text]; }), [1, 2].map(() => ['Altro luogo inventato', null, null, undefined, '5 euro']));
  check('nor after the copy is gone', mergeDuplicateEvents([partlyRead]).map((d) => [...place(d), d.pilot.geo_recompute]), [[null, null, undefined]]);
  const verified = mergeDuplicateEvents([human(partly), copy])[0]; const again = (over) => saved(doc(over, { geography: { publication_zone_id: 'ostia' } }, LATER, verified));
  check('the place whose zone a person set stays too, while the source says no other', [room, { location: null }, elsewhere].map((over) => [again(over).event.venue, ...place(again(over)), again(over).pilot.geo_recompute]),
    [['Biblioteca Inventata', 'Via Inventata 10', 41.9, undefined], ['Biblioteca Inventata', 'Via Inventata 10', 41.9, undefined], ['Altro luogo inventato', null, null, undefined]]);
  check('not for an event that is online now', ((d) => [d.event.event_mode, d.event.venue, ...place(d)])(again({ location: null, isOnline: true })), ['online', null, null, null]);
  check('and no mark asks for that zone again', 'geo_recompute' in saved(doc(room, {}, LATER, human(partly))).pilot, false);
  check('and the fusion finds nothing to ask', mergeDuplicateEvents([again(room), copy])[0].quality.review_flags, []);
  const doubt = Object.assign({}, human(first), { quality: Object.assign({}, first.quality, { requires_review: true, review_flags: ['geo_conflict', 'duplicate_doubt'] }), pilot: Object.assign({}, first.pilot, { merge_review: { flags: ['geo_conflict'], reject_reason: null } }) });
  check('the review a new reading or a cancellation asks for is not the fusion\'s to withdraw', [{}, { isCanceled: true }].map((over) => mergeDuplicateEvents([saved(doc(over, {}, LATER, doubt))])[0].quality.requires_review), [true, true]);
}

console.log('DEC-025 rule 2 — the mark the fusion left goes away when the event is written with its own zone');
{
  const old = doc(); old.pilot.geo_recompute = { venue: 'Altrove', address: null, latitude: null, longitude: null };
  check('no mark in the file, and the rest of what the pilot knew stays', [['geo_recompute', 'filled_from', 'native', 'derived'].some((k) => k in saved(doc({}, {}, RUN, old)).pilot), doc({}, {}, RUN, old).pilot.first_written_at], [false, old.pilot.first_written_at]);
}

console.log('Phase 2.1 — the identity of an event does not change');
{
  const first = canonical(series('2026-09-25'));
  const [item] = prepared([raw(series('2026-10-02'))]).items;
  const dates = ['2026-10-02', '2026-10-09', '2026-09-25'];
  const known = (shown, childEvents = dates.map(child)) => { const { name, doc: d } = canonical(series(shown, { childEvents })); return [name, d.content_id, d.source.external_id, d.series.source_event_id]; };
  const by = (id) => [`roma__evt__facebook__${id}.json`, `qn:roma:evt:facebook:${id}-series`, id, id];
  check('DEC-058: a new series is known by its first date, whichever one Facebook shows', [...dates, '2026-09-25'].map((d) => known(d)), Array(4).fill(by(child('2026-09-25').id)));
  check('of two dates at one hour the order of the list says nothing', [['5', '7'], ['7', '5']].map((ids) => known('2026-10-02', [child('2026-10-02'), ...ids.map((id) => Object.assign(child('2026-09-25'), { id }))])), Array(2).fill(by('5')));
  check('a first date without an id, or without a start that can be read, leaves it to the next one', [{ id: null }, { utcStartDate: 'presto' }].map((o) => known('2026-10-09', [Object.assign(child('2026-09-25'), o), child('2026-10-02'), child('2026-10-09')])), Array(2).fill(by(child('2026-10-02').id)));
  check('the shown date counts with the hour it gives itself, and when the list does not have it', [known('2026-10-02', [Object.assign(child('2026-10-02'), { utcStartDate: '2026-09-01T18:00:00.000Z' }), child('2026-09-25')]), known('2026-09-18')], [by(child('2026-09-25').id), by(child('2026-09-18').id)]);
  const before = saved(canonical(series('2026-10-02')).doc); const id = child('2026-10-02').id;
  Object.assign(before, { content_id: `qn:roma:evt:facebook:${id}-series`, source: Object.assign(before.source, { external_id: id }), series: Object.assign(before.series, { source_event_id: id }) });
  const reread = canonical(series('2026-10-09'), {}, LATER, before);
  check('a series already written with another of its dates keeps its identity', [reread.name, reread.doc.content_id, reread.doc.source.external_id, reread.doc.series.source_event_id], by(id));
  check('Facebook gives a series the id of the date it shows: the workflow looks for all of them', item.file_names.includes(first.name), true);
  const again = canonical(series('2026-10-02'), {}, RUN, first.doc);
  check('and the file it finds keeps its name and its content_id', [again.name, again.doc.content_id, again.doc.source.external_id, again.doc.series.source_event_id], [first.name, first.doc.content_id, first.doc.source.external_id, first.doc.source.external_id]);
  const { sources, report } = c.sourceEvents([raw(series('2026-09-25')), raw(), raw(series('2026-10-02', { isCanceled: true }))], RUN);
  check('the same series twice in one run is one event, the one that says a date is off', [sources.map((x) => x.source_event_id), report.same_series], [['920261002', '1000000000000001'], [{ kept: '920261002', dropped: '920260925' }]]);
  const one = { hasChildEvents: false, childEvents: [] };
  throws('a series that comes back as one event stops', () => canonical(series('2026-09-25', one), {}, RUN, first.doc), /cannot change/);
  const over = doc(series('2026-09-25', Object.assign({ isCanceled: true }, one)), {}, RUN, first.doc);
  check('unless it is cancelled: its file is marked and keeps its identity', [over.content_id, over.lifecycle.status, over.series.next_occurrence], [first.doc.content_id, 'cancelled_at_source', null]);
  const alone = doc(series('2026-09-25', one));
  const gone = doc(series('2026-09-25', { isCanceled: true, childEvents: [child('2026-09-25')] }), {}, RUN, alone);
  check('T31: one event that comes back as a cancelled series takes no dates of it', [gone.content_id, gone.lifecycle.status, gone.series, gone.occurrences], [alone.content_id, 'cancelled_at_source', null, alone.occurrences]);
  throws('and so does one event that comes back as a series', () => canonical(series('2026-09-25'), {}, RUN, doc(series('2026-09-25', one))), /cannot change/);
}

console.log('n8n adapter branch — exact committed file, stubbed $input');
{
  const code = fs.readFileSync(path.join(nodes, 'canonical-event.js'), 'utf8');
  const zones = require('../gazetteer/gazetteer.json');
  const node = (jsons, file = zones) => new Function('$input', 'URL', '$', code)({ all: () => jsons.map((json) => ({ json })) }, undefined, () => ({ first: () => ({ json: file }) })).map((o) => o.json);
  const out = node([{ stage: 'source', events: [raw(), raw({ id: '3' })], run: RUN }]);
  check('source: one item per event, with its run and the counts', [out.length, out[0].run.discovery_strategy, out[1].report.returned], [2, 'manual_url_collection', 2]);
  check('claim: every item gets its action', node([Object.assign(prepared([raw({ utcStartDate: '2020-01-01T10:00:00Z' })]).items[0], { stage: 'claim' })])[0].claim.action, 'archived');
  const ready = Object.assign(prepared([raw({ utcStartDate: '2099-09-25T18:00:00.000Z' })]).items[0], READY, { stage: 'canonical' });
  const [file, broken, past, off] = node([ready, Object.assign({}, ready, { source_event_id: 'abc' }), Object.assign({}, ready, { start_at_utc: '2020-01-01T10:00:00.000Z', event: { end_at_utc: '2020-01-01T10:00:00.000Z', date_precision: 'start_only' } }), Object.assign({}, ready, { is_cancelled_source_flag: true })]);
  check('canonical: the content is the document', [file.name, JSON.parse(file.content).content_id], ['roma__evt__facebook__1000000000000001.json', file.doc.content_id]);
  check('T15: an event that fails says so and does not stop the others', [broken.source_event_id, /source_event_id/.test(broken.failed), /ended/.test(past.failed), past.name], ['abc', true, true, undefined]);
  const refused = Object.assign({}, ready, { geography: {}, geo: { reject_reason: 'zone_unknown', ai_zone: 'Ostia Inventata | Prati' } });
  check('the names of the zones come from «Gazetteer», parsed or as text', [zones, { data: JSON.stringify(zones) }].map((file) => node([refused], file)[0].doc.pilot.geo_clue.ai_zone), ['Prati', 'Prati']);
  check('T31: a cancelled event without a file is skipped', off, { source_event_id: '1000000000000001', skipped: 'cancelled_at_source' });
  check('and an id that is a text is cut where it is read, so no report has it whole', [c.sourceObject(raw({ id: `Nome Inventato ${'x'.repeat(90)} fine` }), RUN).source_event_id.length, c.sourceObject(raw({ id: ' 1234567890123456 ' }), RUN).source_event_id], [40, '1234567890123456']);
  const [long] = node([Object.assign({}, ready, { source_event_id: `Nome Inventato ${'x'.repeat(90)} fine` })]);
  check('an id that is a text is not copied whole into the error', [long.failed.length < 100, long.failed.includes('fine')], [true, false]);
  const left = { source_event_id: '6', skipped: 'not asked for' };
  check('an event the run left goes through every stage as it is', ['claim', 'canonical'].map((stage) => node([Object.assign({ stage }, left)])[0]), ['claim', 'canonical'].map((stage) => Object.assign({ stage }, left)));
  const mixed = node([{ source_event_id: '5', failed: 'prima' }, ready]);
  check('an item that failed before goes through, and the stage is the one of the others', [mixed[0].failed, mixed[1].name], ['prima', file.name]);
  const [counts] = node([{ stage: 'source', events: [{ error: 'no_results', input: 'x' }], run: RUN }]);
  check('Phase 5.5: a run without events still gives its counts', [counts.report.page_errors.length, counts.source_event_id, dedupeSourceEvents([counts]).items.length], [1, undefined, 0]);
  throws('source takes one item', () => node([1, 2].map(() => ({ stage: 'source', events: [raw()], run: RUN }))), /one item/);
  throws('any other stage stops', () => node([{ stage: 'altro' }]), /stage/);
}

console.log('DEC-053 — a review says its reason');
check('of all the files made here, none asks for a person without a code', [made.length > 250, made.filter((d) => d.quality.requires_review && !d.quality.reject_reason && !(d.quality.review_flags || []).length).length], [true, 0]);

console.log('');
console.log(failures === 0 ? `ALL PASS (${checks} checks)` : `${failures} of ${checks} checks FAILED`);
process.exit(failures === 0 ? 0 : 1);

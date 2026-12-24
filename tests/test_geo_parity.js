#!/usr/bin/env node
/**
 * code-nodes/geo-resolve.js against the Python tools of the same geography, on the answers saved in
 * tests/geo_parity.json by tests/geo_parity.py (its header names the tools, the cases and what is
 * left out). This suite runs no Python, so it says nothing of a tool that changed after the answers
 * were saved: that is `python tests/geo_parity.py --check`, the next step of `npm test`. After a
 * change of the gazetteer or of a tool, run `python tests/geo_parity.py` and read what moved.
 *
 * Run:  node tests/test_geo_parity.js   (exit 0 and "ALL PASS" required)
 */

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const json = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, ...p), 'utf8'));
const m = require(path.join(ROOT, 'code-nodes', 'geo-resolve.js'));
const saved = json('tests', 'geo_parity.json');
const geo = m.loadGeo(json('gazetteer', 'gazetteer.json'), json('venue-registry', 'venues.json'));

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

/** The JavaScript answer in the shape of the saved one: both guards, then tier and zones. */
function answer(event) {
  const ctx = m.readItem(event, geo);
  const hit = m.matchTiers(ctx, geo);
  return { a: m.guardTierA(ctx, geo), b: m.guardTierB(ctx, geo), match: hit && [hit.tier, hit.zone_ids] };
}
/** [tier, how, zone] of match_zone(): one zone, or `ambiguous` without saying which. */
const asPython = (match) => match && [match[0], match[1].length === 1 ? 'matched' : 'ambiguous', match[1].length === 1 ? match[1][0] : null];

console.log('T-GEO-40 the same table of names');
const table = [...geo.index].map(([k, v]) => [k, `${k}=${[...v.zone_ids].sort().join(',')}`]);
// Python sorts by code point; every key is ASCII, where the default sort of JavaScript is the same.
check('every key is ASCII', table.filter(([k]) => !/^[\x20-\x7e]+$/.test(k)), []);
const digest = crypto.createHash('sha256').update(table.sort((x, y) => (x[0] < y[0] ? -1 : 1)).map((x) => x[1]).join('\n')).digest('hex');
check('zone_distribution.py and qngeo.py', [digest, digest], [saved.index_zone_distribution, saved.index_qngeo]);

console.log('T-GEO-41 the same key');
check('norm() of the gazetteer build', saved.norm.map(([s]) => m.norm(s)), saved.norm.map(([, build]) => build));
const other = (row) => row[1] !== row[2];
check('qngeo.norm() differs only where the saved row says why', [saved.norm.filter((row) => other(row) !== (row[3] !== undefined)), saved.norm.filter(other).length], [[], 2]);

console.log('T-GEO-42 the names of the six pilot pages');
check(`${saved.pilot.length} names and aliases`, saved.pilot.map(([name]) =>
  [name, ...asPython(answer({ location: { name } }).match)]), saved.pilot);

console.log('T-GEO-43 the golden set');
const golden = json('tests', 'golden_set_geographic.json').items.map((i) => [i, { name: i.title, location: { name: i.venue,
  latitude: i.lat, longitude: i.lng, countryCode: i.country_code, placeType: i.place_type } }]);
check(`all its ${golden.length} events: guards, tier and zone`, golden.map(([i, event]) => {
  const r = answer(event);
  return [i.index, r.a, r.b, asPython(r.match)];
}), saved.golden);
const resolved = golden.map(([i, event]) => [i, event, m.resolveGeography(event, geo)]);
const right = (i, r) => r.geography.publication_zone_id === (i.expected_publication_zone ? geo.byName.get(i.expected_publication_zone).publication_zone_id : '');
check('without the model, a zone is the marked one', resolved.filter(([i, , r]) => !r.needs_model && r.geography.publication_zone_id && !right(i, r)).map(([i]) => i.index), []);
const waiting = resolved.filter(([, , r]) => r.needs_model);
check('with the marked answers every one that waits comes out as marked', [waiting.length > 20, waiting.filter(([i, event]) => {
  const zone = i.expected_publication_zone;
  const a = { publication_zone: zone || '', geo_basis: zone ? i.expected_geo_basis : 'unknown' };
  return !right(i, m.resolveGeography(event, geo, [a, a]));
}).map(([i]) => i.index)], [true, []]);

console.log('T-GEO-44 the invented records');
check('the saved lists are not empty', [saved.norm, saved.pilot, saved.golden, saved.events].map((l) => l.length > 10), [true, true, true, true]);
for (const s of saved.events) {
  const r = answer(s.event);
  if (s.why === undefined) {
    check(s.id, [r.a, r.b, asPython(r.match)], [s.guard_a, s.guard_b, s.match]);
  } else {
    check(`${s.id}: ${s.why}`, [r.a, r.b, r.match], [s.guard_a, s.guard_b, s.js]);
    check(`${s.id}: the saved Python answer is another`, JSON.stringify(asPython(s.js)) !== JSON.stringify(s.match), true);
  }
}

console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILURE(S)`} (${checks} checks)`);
process.exit(failures === 0 ? 0 : 1);

/**
 * merge-duplicate-events.js — DEC-025: the same event from several sources becomes one
 * published element. Same-event recognition reuses the strict criteria of the October
 * 2026 unified sheet (`tools/fonti/lavoro-2026-10/doppioni.py`, PR #21). Precedence,
 * filling and identity follow DEC-025, rules 1-3; the way the same event is recognised
 * and what goes to the queue (rule 4) are spelled out in docs/pilota/CONTRATTI.md,
 * section 7. The thresholds and the stopword list are the October script's.
 *
 * ONE SOURCE, TWO CONTEXTS (code-nodes/README.md): under plain Node `$input` is
 * undefined, so the tail exports and stops; inside the n8n Code node ("Run Once for
 * All Items", JavaScript) the same file runs its adapter on the whole batch.
 */
'use strict';

/** DEC-025 rule 1, nearest source first: the organiser's site is one rank, read directly
 *  or reached through a link. Unknown types rank last. */
const PRECEDENCE = ['web_page', 'culture_roma', 'facebook_event', 'roma_today'];

/** Fields another copy may fill when the element lacks them (DEC-025 rule 2). Geography
 *  is never among them: only location evidence moves, and the gazetteer resolves again. */
const FILLABLE = [
  'event.venue', 'event.address', 'event.latitude', 'event.longitude', 'event.booking_url',
  'event.price_text', 'event.organizer_name',
];
const LOCATION = new Set(['event.venue', 'event.address', 'event.latitude', 'event.longitude']);

/** CONTRATTI.md section 7 (DEC-025 rule 4): starts further apart than this are not
 *  merged on their own. */
const START_TOLERANCE_MS = 60 * 60 * 1000;

/** DEC-025 rule 2: fields that go together come from one source. A unit is present in a
 *  file when its first field is (for times, the start) or, for coordinates, both are. */
const UNITS = [
  ['event.start_at_utc', 'event.end_at_utc', 'event.effective_end_utc', 'event.date_precision'],
  ['event.latitude', 'event.longitude'],
];
function units(paths) {
  const out = [];
  const seen = new Set();
  for (const p of paths) {
    if (seen.has(p)) continue;
    const u = (UNITS.find((g) => g.includes(p)) || [p]).filter((x) => paths.includes(x));
    u.forEach((x) => seen.add(x));
    out.push(u);
  }
  return out;
}

/** Flags the merge itself sets; an earlier run's are cleared and set again. */
const MERGE_FLAGS = new Set(['duplicate_suspected', 'duplicate_doubt', 'merge_deferred',
  'geo_verified_conflict', 'copy_discarded']);

/** Sources that may give no FILLABLE field: Roma Today is a third-party index only
 *  (DEC-025 rule 2, DEC-108). */
const NO_FILL = new Set(['roma_today']);

/** What the leading source gives an element that keeps another identity (DEC-025 rule 3). */
const LEAD_FIELDS = [
  'event.start_at_utc', 'event.end_at_utc', 'event.effective_end_utc', 'event.date_precision',
  'event.venue', 'event.address', 'event.latitude', 'event.longitude', 'event.booking_url',
  'pilot.source_title',
];

/** What a Roma Today lead may give: name, time and link only (DEC-025 rule 2, DEC-108). */
const NO_FILL_LEAD = new Set(['event.start_at_utc', 'event.end_at_utc', 'event.effective_end_utc',
  'event.date_precision', 'pilot.source_title']);

const STOP = new Set(('a al alla alle allo ai agli di del della delle dello dei degli da dal dalla dalle in nel ' +
  'nella nelle con su per tra fra e ed il lo la le i gli un una uno the of and at teatro roma edizione ' +
  'spettacolo concerto evento mostra festival live presentazione libro visita guidata').split(' '));

/** Port of Python difflib.SequenceMatcher(None, a, b).ratio(), checked against CPython. */
function ratio(a, b) {
  const b2j = new Map();
  for (let j = 0; j < b.length; j++) {
    const c = b[j];
    if (!b2j.has(c)) b2j.set(c, []);
    b2j.get(c).push(j);
  }
  if (b.length >= 200) {
    const ntest = Math.floor(b.length / 100) + 1;
    for (const [c, idx] of [...b2j]) if (idx.length > ntest) b2j.delete(c);
  }
  function longest(alo, ahi, blo, bhi) {
    let besti = alo, bestj = blo, bestsize = 0;
    let j2len = new Map();
    for (let i = alo; i < ahi; i++) {
      const newj2len = new Map();
      for (const j of b2j.get(a[i]) || []) {
        if (j < blo) continue;
        if (j >= bhi) break;
        const k = (j2len.get(j - 1) || 0) + 1;
        newj2len.set(j, k);
        if (k > bestsize) { besti = i - k + 1; bestj = j - k + 1; bestsize = k; }
      }
      j2len = newj2len;
    }
    while (besti > alo && bestj > blo && a[besti - 1] === b[bestj - 1]) { besti--; bestj--; bestsize++; }
    while (besti + bestsize < ahi && bestj + bestsize < bhi && a[besti + bestsize] === b[bestj + bestsize]) bestsize++;
    return [besti, bestj, bestsize];
  }
  let matches = 0;
  const queue = [[0, a.length, 0, b.length]];
  while (queue.length) {
    const [alo, ahi, blo, bhi] = queue.pop();
    const [i, j, k] = longest(alo, ahi, blo, bhi);
    if (k) {
      matches += k;
      if (alo < i && blo < j) queue.push([alo, i, blo, j]);
      if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
    }
  }
  const t = a.length + b.length;
  return t ? (2 * matches) / t : 1;
}

function words(s) {
  // Python's encode('ascii', 'ignore'): every non-ASCII code point is dropped, not spaced.
  return String(s || '').normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((w) => w !== '');
}

/** The October sheet's normalization: NFKD, no diacritics, lower case, words of 3+
 *  letters or digits outside the stopword list. */
function tokens(s) {
  return words(s).filter((w) => w.length > 2 && !STOP.has(w));
}

/** CONTRATTI.md section 7 (DEC-025 rule 4), identifiers: a number of one or two digits, a
 *  Roman numeral up to C (XL, XLV, XC; the additive XXXXV too), or a single letter, except
 *  the Italian words and elisions they would collide with. */
const NOT_IDENTIFIERS = new Set(['a', 'e', 'i', 'o', 'c', 'd', 'l', 'ci', 'li']);
const ROMAN = /^((xc|xl|l?x{0,3})(ix|iv|v?i{0,3})|x{4,9}v?i{0,4})$/; // up to C (C itself is 'c')
function identifiers(s) {
  return new Set(words(s).filter((w) => !NOT_IDENTIFIERS.has(w) &&
    (/^[0-9]{1,2}$/.test(w) || ROMAN.test(w) || /^[a-z]$/.test(w))));
}
const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

function similarity(ta, tb) {
  if (!ta.length || !tb.length) return 0;
  const A = new Set(ta), B = new Set(tb);
  let inter = 0;
  for (const w of A) if (B.has(w)) inter += 1;
  const j = inter / (A.size + B.size - inter);
  // difflib's ratio depends on the order of its arguments; the smaller of the two orders
  // keeps the result independent of arrival (DEC-025 rule 1) and never looser than October.
  const a = ta.join(' '), b = tb.join(' ');
  return Math.max(j, Math.min(ratio(a, b), ratio(b, a)));
}

function romeDay(instant) {
  if (typeof instant !== 'string' || !/(Z|[+-]\d\d:?\d\d)$/.test(instant) || Number.isNaN(Date.parse(instant))) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(Date.parse(instant)));
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function get(obj, dotted) {
  return dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
function set(obj, dotted, value) {
  const keys = dotted.split('.');
  let o = obj;
  for (const k of keys.slice(0, -1)) o = o[k] = Object.assign({}, o[k]);
  o[keys[keys.length - 1]] = value;
}
const empty = (v) => v === undefined || v === null || v === '';

/** A real UTC instant written as YYYY-MM-DDTHH:MM:SS(.fff)Z: no 30 February, no hour 24. */
function utcInstant(v) {
  const m = typeof v === 'string' && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?Z$/.exec(v);
  if (!m) return false;
  const [y, mo, d, h, mi, se] = m.slice(1, 7).map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d, h, mi, se));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d &&
    t.getUTCHours() === h && t.getUTCMinutes() === mi && t.getUTCSeconds() === se;
}

function features(doc) {
  // DEC-025 rule 1: the name at the source, never our article title. A file without it
  // would silently match nothing, so it stops the merge instead.
  const name = doc.pilot && doc.pilot.source_title;
  if (typeof name !== 'string' || name.trim() === '') {
    throw new Error(`${doc.content_id}: pilot.source_title missing (DEC-025 rule 1)`);
  }
  // DEC-025 rule 3: the order of first writing decides which identity stays.
  if (!utcInstant(doc.pilot.first_written_at)) {
    throw new Error(`${doc.content_id}: pilot.first_written_at missing or not a UTC instant (DEC-025 rule 3)`);
  }
  const ev = doc.event || {};
  const start = romeDay(ev.start_at_utc);
  const end = ev.date_precision === 'exact' ? romeDay(ev.end_at_utc) : null;
  return {
    title: tokens(doc.pilot.source_title),
    titleIds: identifiers(doc.pilot.source_title),
    venue: new Set(tokens(ev.venue)),
    venueIds: identifiers(ev.venue),
    start,
    end: end || start,
    // A period keeps the identity of the series it is read from (canonical-event.js): against anything
    // else it is a doubt, as a series is.
    series: !!(doc.series && doc.series.is_series !== false) || /-series$/.test(doc.content_id),
    noTime: (((doc.quality || {}).review_flags) || []).includes('start_time_unknown'),
    known: PRECEDENCE.includes(doc.source && doc.source.type),
    startMs: typeof ev.start_at_utc === 'string' ? Date.parse(ev.start_at_utc) : NaN,
    lat: typeof ev.latitude === 'number' ? ev.latitude : null,
    lng: typeof ev.longitude === 'number' ? ev.longitude : null,
  };
}

/** Great-circle distance in metres (haversine). */
function metres(fa, fb) {
  const r = (d) => (d * Math.PI) / 180;
  const a = Math.sin(r(fb.lat - fa.lat) / 2) ** 2 +
    Math.cos(r(fa.lat)) * Math.cos(r(fb.lat)) * Math.sin(r(fb.lng - fa.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

/** CONTRATTI.md section 7 (DEC-025 rule 4): both places known, at least half of their
 *  words in common, the same short identifiers, and no more than 1 km apart when both
 *  have coordinates. */
function placesCoincide(fa, fb) {
  if (!fa.venue.size || !fb.venue.size) return false;
  const inter = [...fa.venue].filter((w) => fb.venue.has(w)).length;
  if (inter / (fa.venue.size + fb.venue.size - inter) < 0.5) return false;
  if (!sameSet(fa.venueIds, fb.venueIds)) return false;
  if (fa.lat !== null && fa.lng !== null && fb.lat !== null && fb.lng !== null) return metres(fa, fb) <= 1000;
  return true;
}

/** 'same' (the October criteria), 'doubt' (CONTRATTI.md section 7 sends it to the queue
 *  without merging) or null. */
function compare(fa, fb) {
  if (!fa.title.length || !fb.title.length) {
    // An empty normalized title never merges; on the same day at the same place it waits.
    return fa.start && fa.start === fb.start && placesCoincide(fa, fb) ? 'doubt' : null;
  }
  const s = similarity(fa.title, fb.title);
  if (s < 0.72) return null;
  if (!fa.start || !fb.start) return 'doubt'; // an undated event is never merged
  const ov = fa.start <= fb.end && fb.start <= fa.end;
  if (!ov) return null;
  if (fa.series || fb.series) return 'doubt'; // a series against anything: a person decides
  if (!fa.known || !fb.known) return 'doubt'; // a source with no rank: not foreseen, so it waits
  if (s < 0.85 && fa.start !== fb.start) return 'doubt';
  if (!placesCoincide(fa, fb)) return 'doubt';
  if (!sameSet(fa.titleIds, fb.titleIds)) return 'doubt'; // «Corso 1» and «Corso 2»
  if (fa.noTime || fb.noTime) return 'doubt'; // a day without a time cannot be matched to a performance
  // Same title, same day, hours apart: two performances until a person says otherwise.
  const gap = Math.abs(fa.startMs - fb.startMs);
  return Number.isNaN(gap) || gap <= START_TOLERANCE_MS ? 'same' : 'doubt';
}

function rank(doc) {
  const i = PRECEDENCE.indexOf(doc.source && doc.source.type);
  return i < 0 ? PRECEDENCE.length : i;
}

/** DEC-025 rule 1, the tie-break inside a rank: an event's own page before a listing,
 *  then content_id, so the result never depends on the order of arrival. */
const fromListing = (doc) => (((doc.quality || {}).review_flags || []).includes('identity_from_listing') ? 1 : 0);
function byPrecedence(a, b) {
  return rank(a) - rank(b) || fromListing(a) - fromListing(b) ||
    String(a.content_id).localeCompare(String(b.content_id));
}

function addFlag(doc, flag) {
  const q = Object.assign({ review_flags: [] }, doc.quality);
  if (!q.review_flags.includes(flag)) q.review_flags = q.review_flags.concat(flag);
  doc.quality = q;
}

/** DEC-102; DEC-024, point 3: an event found by reading a page of the registry waits for the owner. Until
 *  then it stays out of the comparison: it gives no field and no link, and hides no other element. */
const toApprove = (doc) => ![undefined, null, false].includes((doc.pilot || {}).da_approvare) ||
  (doc.source || {}).discovery_strategy === 'registry_page';

/** An element a person discarded in the queue (review-queue.js), or removed on request (DEC-102), is out of
 *  the comparison too. Neither says whether the person meant the event or that copy only: what is surely the
 *  same event does not come out by itself, it is asked with `copy_discarded`. PROVISIONAL, until the owner
 *  answers (DEC-049, point 5). */
const discarded = (doc) => ['discarded', 'removed_on_request'].includes((doc.lifecycle || {}).status);

/** Codes that only flag (gazetteer.json → reject_reasons, `blocks_publication` false). */
const FLAG_ONLY = new Set(['no_image', 'duplicate_suspected']);

/** An element a person has to look at for reasons that are not the merge's (CONTRATTI.md section 7, «La
 *  coda»): the rule of free_of_doubt() in tools/site/project_events.py, read once the merge has taken
 *  back its own flags. */
function inReview(doc) {
  const { requires_review: asked, reject_reason: reason = null, review_flags: flags } = doc.quality || {};
  if ((doc.pilot || {}).review_pending || (reason !== null && !FLAG_ONLY.has(reason))) return true;
  if (asked === false) return false;
  return asked !== true || !Array.isArray(flags) || flags.length > 0 || reason === null;
}

/** What the zone was resolved from. */
const place = (doc) => Object.fromEntries([...LOCATION].map((p) => [p.slice(6), empty(get(doc, p)) ? null : get(doc, p)]));
const humanZone = (doc) => ((doc.geography || {}).geo_verification_status) === 'human_verified';

/** The same JSON whatever the order of the keys: a run that changes nothing leaves the file as it was. */
const sorted = (v) => (v === null || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(sorted) : Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])));
const equal = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

function mergeDuplicateEvents(docs) {
  const out = docs.map((d) => JSON.parse(JSON.stringify(d)));
  const gone = out.map(discarded);
  const waits = out.map((d, i) => gone[i] || toApprove(d));
  const waiting = new Set(out.filter((_, i) => waits[i]).map((d) => d.content_id));
  const here = new Set(out.map((d) => d.content_id));
  const untied = (p) => [p.duplicate_of, p.lead, ...(p.duplicates || []), ...Object.values(p.filled_from || {})].some((id) => id && (waiting.has(id) || !here.has(id)));
  // A copy a person had discarded, and then brought back: there is no question about it any more. What the
  // reviewer sees of an element in the queue stays, and so do the questions about its other copies.
  const settle = (d) => {
    const about = (d.pilot.merge_about || {}).copy_discarded || [];
    const still = about.filter((x) => out.some((o, k) => gone[k] && o.content_id === x.split(' ')[0]));
    if (still.length === about.length) return;
    if (still.length) { d.pilot.merge_about.copy_discarded = still; return; }
    delete d.pilot.merge_about.copy_discarded;
    if (!Object.keys(d.pilot.merge_about).length) delete d.pilot.merge_about;
    d.quality.review_flags = (d.quality.review_flags || []).filter((f) => f !== 'copy_discarded');
    const mr = d.pilot.merge_review;
    const before = new Set([...((mr || {}).flags || []), 'merge_deferred']);
    if (!mr || d.quality.review_flags.some((f) => !before.has(f)) || (d.quality.reject_reason || null) !== (mr.reject_reason || null)) return;
    d.quality.requires_review = false; delete d.pilot.merge_review;
  };
  // What an earlier run derived is derived again: links and merge flags never outlive the
  // comparison that set them (an un-merged evening show becomes visible again).
  for (const d of out) {
    // An element still in the queue is left exactly as the reviewer sees it, unless an earlier run
    // tied it to one that waits for the owner, or that is no longer among the events (cancelled, over).
    if (d.pilot && d.pilot.review_pending && !untied(d.pilot)) { settle(d); continue; }
    if (d.quality && Array.isArray(d.quality.review_flags)) {
      d.quality.review_flags = d.quality.review_flags.filter((f) => !MERGE_FLAGS.has(f));
    }
    if (!d.pilot) continue;
    delete d.pilot.duplicate_of; delete d.pilot.duplicates; delete d.pilot.lead;
    delete d.pilot.lead_url; delete d.pilot.merge_about;
    // Fields the merge filled go back to the element's own value (pilot.native), so this
    // run takes them again from the sources as they are now; an element still in the queue
    // keeps what the reviewer sees.
    // A field whose value is no longer the one the merge set (pilot.derived) was written
    // again by the element's own source: that value stays and becomes its own.
    if (d.pilot.filled_from) {
      const native = d.pilot.native || {};
      const derived = d.pilot.derived || {};
      const value = (p) => JSON.stringify(get(d, p) === undefined ? null : get(d, p));
      // Fields that go together (times, coordinates) are judged and restored as one unit.
      for (const u of units(Object.keys(d.pilot.filled_from).filter((p) => p !== 'pilot.lead_url'))) {
        const stillDerived = u.every((p) => !Object.prototype.hasOwnProperty.call(derived, p) ||
          value(p) === JSON.stringify(derived[p]));
        // A person verified the zone of the place the merge had put there: that place is now the element's own.
        if (!stillDerived || (humanZone(d) && u.some((p) => LOCATION.has(p)))) continue;
        for (const p of u) {
          if (Object.prototype.hasOwnProperty.call(native, p)) set(d, p, native[p]); else set(d, p, null);
        }
      }
      delete d.pilot.filled_from; delete d.pilot.native; delete d.pilot.derived;
    }
    // requires_review is withdrawn only when the merge had set it (merge_review records the
    // reasons present then) and no other phase has added a reason since.
    const mr = d.pilot.merge_review;
    if (mr && d.quality) {
      const before = new Set(mr.flags || []);
      const added = (d.quality.review_flags || []).some((f) => !before.has(f)) ||
        (d.quality.reject_reason || null) !== (mr.reject_reason || null);
      if (!added) d.quality.requires_review = false;
    }
    delete d.pilot.merge_review;
  }
  const feats = out.map((d, i) => (waits[i] && !gone[i] ? null : features(d)));
  const queued = out.map(inReview);
  const parent = out.map((_, i) => i);
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const verdict = new Map();
  const review = (doc) => {
    if (doc.quality.requires_review) return; // asked for already: not the merge's to withdraw
    const flags = (doc.quality.review_flags || []).filter((f) => !MERGE_FLAGS.has(f));
    doc.quality.requires_review = true;
    doc.pilot = Object.assign({}, doc.pilot, { merge_review: { flags, reject_reason: doc.quality.reject_reason || null } });
  };
  /** A question on an element, and what it is about: another one under the same flag is a new question. */
  const ask = (doc, flag, what) => {
    addFlag(doc, flag); review(doc);
    const about = Object.assign({}, doc.pilot.merge_about);
    about[flag] = [...new Set([...(about[flag] || []), what])].sort();
    doc.pilot = Object.assign({}, doc.pilot, { merge_about: about });
  };
  const doubt = (k) => { addFlag(out[k], 'duplicate_doubt'); review(out[k]); };
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      if (waits[i] || waits[j]) continue;
      const c = compare(feats[i], feats[j]);
      verdict.set(`${i},${j}`, c);
      // Groups are built over doubts too, so a doubtful third copy keeps the pair unmerged.
      if (c === 'same' || c === 'doubt') parent[find(i)] = find(j);
      if (c === 'doubt') { doubt(i); doubt(j); }
    }
  }
  const groups = new Map();
  out.forEach((_, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); });
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    // CONTRATTI.md section 7 (DEC-025 rule 4), groups: every pair must be the same event,
    // or the whole group waits.
    const pairs = members.flatMap((a, x) => members.slice(x + 1).map((b) => verdict.get(`${Math.min(a, b)},${Math.max(a, b)}`)));
    if (!pairs.every((c) => c === 'same')) { members.forEach(doubt); continue; }
    // A group with a member in the queue waits as a whole: no field moves and no copy
    // is hidden until the decision; the first run after it merges the group.
    if (members.some((k) => queued[k])) {
      members.forEach((k) => addFlag(out[k], 'merge_deferred'));
      continue;
    }
    const byRank = members.slice().sort((a, b) => byPrecedence(out[a], out[b]));
    const lead = byRank[0];
    // DEC-025 rule 3: the element written first keeps its identity; a tie goes to the lead.
    const written = (k) => Date.parse(out[k].pilot.first_written_at); // instants, not strings
    const keep = byRank.slice().sort((a, b) => written(a) - written(b) ||
      byRank.indexOf(a) - byRank.indexOf(b))[0];
    const element = out[keep];
    // Provenance of fields filled on an earlier run stays; this run adds or replaces entries.
    const filled = Object.assign({}, element.pilot.filled_from);
    const native = Object.assign({}, element.pilot.native);
    const derived = Object.assign({}, element.pilot.derived);
    // DEC-025 rule 2: a human_verified geography is never recalculated, so no location
    // evidence moves into it; different evidence sends the element to the queue instead.
    const verified = humanZone(element);
    // Every copy's place evidence is checked against a verified geography, not only the
    // fields that would be filled: different evidence goes to the queue.
    const elsewhere = (k) => ask(element, 'geo_verified_conflict', JSON.stringify(place(out[k])));
    if (verified) members.filter((k) => k !== keep && [...LOCATION].some((p) => {
      const v = get(out[k], p);
      return !empty(v) && JSON.stringify(v) !== JSON.stringify(get(element, p));
    })).forEach(elsewhere);
    const present = (doc, u) => (u[0] === 'event.start_at_utc' ? !empty(get(doc, u[0])) : u.every((p) => !empty(get(doc, p))));
    const same = (a, b, u) => u.every((p) => JSON.stringify(get(a, p)) === JSON.stringify(get(b, p)));
    const take = (u, from) => {
      if (verified && u.some((p) => LOCATION.has(p))) {
        if (!same(element, out[from], u)) elsewhere(from);
        return;
      }
      for (const p of u) {
        if (!Object.prototype.hasOwnProperty.call(native, p)) native[p] = empty(get(element, p)) ? null : get(element, p);
        set(element, p, get(out[from], p)); filled[p] = out[from].content_id;
        derived[p] = empty(get(out[from], p)) ? null : get(out[from], p);
      }
    };
    if (keep !== lead) {
      const leadNoFill = NO_FILL.has(out[lead].source && out[lead].source.type);
      for (const u of units(LEAD_FIELDS)) {
        if (leadNoFill && !u.every((p) => NO_FILL_LEAD.has(p))) continue;
        if (present(out[lead], u) && !same(element, out[lead], u)) take(u, lead);
      }
      // DEC-025 rule 1, the link: the element keeps its own source, and publishes the lead's.
      const url = out[lead].source && out[lead].source.url;
      if (!empty(url)) { element.pilot = Object.assign({}, element.pilot, { lead_url: url }); filled['pilot.lead_url'] = out[lead].content_id; }
    }
    const donors = byRank.filter((k) => k !== keep && !NO_FILL.has(out[k].source && out[k].source.type));
    {
      for (const u of units(FILLABLE)) {
        if (present(element, u)) continue;
        const d = donors.find((k) => present(out[k], u));
        if (d !== undefined) take(u, d);
      }
    }
    element.pilot = Object.assign({}, element.pilot, {
      lead: out[lead].content_id,
      duplicates: members.filter((k) => k !== keep).map((k) => out[k].content_id).sort(),
      filled_from: filled,
    });
    if (Object.keys(native).length) { element.pilot.native = native; element.pilot.derived = derived; }
    for (const k of members) {
      if (k === keep) continue;
      out[k].pilot = Object.assign({}, out[k].pilot, { duplicate_of: element.content_id });
      addFlag(out[k], 'duplicate_suspected');
    }
  }
  out.forEach((d, i) => {
    if (waits[i]) return;
    const element = out.find((o) => o.content_id === (d.pilot || {}).duplicate_of) || d;
    out.forEach((o, k) => { if (gone[k] && compare(feats[i], feats[k]) === 'same') ask(element, 'copy_discarded', `${o.content_id} ${o.lifecycle.status}`); });
  });
  // The zone of a file goes with the place in it: when this run leaves another place, the gazetteer
  // resolves it again (DEC-025 rule 2). The mark is the place the zone was resolved for, so it goes
  // away when that place comes back; who resolves the zone takes it away too.
  return out.map((d, i) => {
    if (d.pilot) {
      const resolvedFor = (docs[i].pilot || {}).geo_recompute || place(docs[i]);
      delete d.pilot.geo_recompute;
      if (!humanZone(d) && !equal(resolvedFor, place(d))) d.pilot.geo_recompute = resolvedFor;
    }
    return equal(d, docs[i]) ? JSON.parse(JSON.stringify(docs[i])) : d;
  });
}

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = {
    PRECEDENCE, FILLABLE, NO_FILL, LEAD_FIELDS, ratio, tokens, identifiers, similarity, features, compare,
    FLAG_ONLY, inReview, mergeDuplicateEvents,
  };
  return;
}

/* n8n Code node, "Run Once for All Items" — the batch adapter: every canonical
 * event of the run in, the same events out with the DEC-025 fields set. */
return mergeDuplicateEvents($input.all().map((it) => it.json)).map((json) => ({ json }));

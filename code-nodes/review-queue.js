/**
 * review-queue.js — the review queue of docs/REVIEW_QUEUE.md: from a canonical file to its row, and from
 * a row a person filled in back to the file. Which items go to the queue, which straight to the archive,
 * the columns, the values of a decision and what each `fix_target` writes live there and in
 * `gazetteer.json → review`; this file does not restate them (DEC-103, DEC-015, DEC-042).
 *
 * It computes and writes nothing outside: the workflow saves the files, appends and moves the rows, and
 * carries out `fix`, which is never written here into venues.json or the gazetteer.
 *
 * The columns have no room for what the person was looking at, so the file keeps it in `pilot.review`:
 * the row it has (`queued_at`, `row`), what the source said and where the event was shown (`seen`), why
 * it was there (`reasons`) and, after, what the person answered (`answered`). The title and the verdicts
 * of the models are always the ones of the last collection: only the answers of a person are kept, for as
 * long as the event is the same. A reason nobody answered is a new row, and a row nobody has touched goes
 * away when what it asks is over.
 *
 * ONE SOURCE, TWO CONTEXTS (code-nodes/README.md): under plain Node `$input` is undefined, so the tail
 * exports and stops; inside the n8n Code node ("Run Once for All Items", JavaScript) the same file runs
 * its adapter on one item. `stage` on that item says which step it takes:
 *   - 'row': `files` (`{ name, doc, previous, extra, geo }`: the file to write, the one it replaces, and
 *     what canonical-event.js and geo-resolve.js know of the place, which the file does not carry) and
 *     `queue`, every row of the queue tab. After canonical-event.js and after merge-duplicate-events.js, before the files are saved;
 *   - 'decision': `rows`, every row of the queue tab, `files` (`{ name, doc }`), `archived`, the rows of
 *     the archive tab, `gazetteer` and `decided_by`.
 */
'use strict';

const crypto = require('crypto');

const TIMEZONE = 'Europe/Rome';
/** `gazetteer.json → review` and `reject_reasons` (the test compares each list with it). */
const QUEUE_COLUMNS = ['content_id', 'block', 'source_channel', 'title', 'excerpt', 'venue_name', 'location_id', 'source_id', 'matched_neighbourhood_id',
  'when', 'reject_reason', 'editorial_class', 'editorial_basis', 'ai_zone', 'geo_basis', 'source_url', 'queued_at',
  'decision', 'decided_zone', 'fix_target', 'fix_key', 'fix_note', 'decided_at', 'decided_by'];
const WRITTEN = QUEUE_COLUMNS.slice(0, QUEUE_COLUMNS.indexOf('decision'));
const EDITABLE = QUEUE_COLUMNS.slice(WRITTEN.length, QUEUE_COLUMNS.indexOf('decided_at'));
const DECISIONS = ['publish', 'discard', 'fix_zone', 'skip'];
const FIX_TARGETS = ['gazetteer', 'venue', 'source', 'none'];
const AUTO_EXCLUDED = 'auto_excluded';
/** The codes about the place, which only a zone answers; the other ones that stop; the ones that only flag. */
const GEOGRAPHIC = new Set(['outside_rome', 'centroid_detected', 'place_type_city', 'name_coord_mismatch', 'country_code_missing', 'venue_unresolved',
  'ambiguous_alias', 'zone_not_published', 'zone_not_in_list', 'ai_disagreement', 'zone_unknown']);
const EDITORIAL = ['not_an_event', 'commercial_routine', 'editorial_uncertain'];
const JUDGEABLE = new Set(['date_unparseable', 'no_description', ...EDITORIAL]);
const FLAGGING = new Set(['no_image', 'duplicate_suspected']);
/** The signs of the nodes beside: event-review.js, the filter that has not passed its calibration;
 *  merge-duplicate-events.js, another copy of the event that a person discarded. */
const UNCALIBRATED = 'editorial_filter_not_calibrated';
const COPY_DISCARDED = 'copy_discarded';
/** The dates of an exhibition that canonical-event.js could not read as a period or as repeats. */
const DATES_UNCLEAR = 'period_or_repeats_unclear';
const CHANGED = 'changed_before_discard';
/** Of canonical-event.js: it says so once, at the collection that brings the event back (Phase 6.1). */
const REACTIVATED = 'reactivated';
/** Every sign the nodes leave among the flags (the test reads them there), beside each «no» of the second model,
 *  `second_verification_…`, and `geo_recompute`, which reasons() adds. A code nobody foresaw is there too, by name, and is
 *  none of these (DEC-053). */
const SIGNS = new Set([UNCALIBRATED, COPY_DISCARDED, DATES_UNCLEAR, REACTIVATED, 'period_to_confirm', 'source_text_cut', 'title_missing', 'start_time_unknown',
  'owner_url_required', 'occurrence_cancelled', 'cancelled_at_source', 'still_at_source', 'identity_from_listing', 'geo_conflict', 'geo_verified_conflict', 'duplicate_doubt', 'merge_deferred', 'geo_recompute']);
/** What each decision answers beside the reasons its row showed: `publish`, whether the event belongs on
 *  the page (after a discard its row shows an old reading, and then only this; whether the second model
 *  answered is for obstacle() to see; `copy_discarded` is no part of it, a row has to show it first);
 *  `fix_zone`, where, and only that; both, what never stops one; `skip`, nothing: applied() keeps what it
 *  leaves as it is. PROVISIONAL (DEC-049, point 5). */
const ANSWERS = {
  publish: [...EDITORIAL, UNCALIBRATED, 'second_verification_missing', REACTIVATED, ...FLAGGING],
  fix_zone: [...GEOGRAPHIC, 'geo_conflict', 'geo_verified_conflict', ...FLAGGING],
  discard: [], skip: [],
};
const DOUBT = 'editorial_uncertain'; // canonical-event.js gives it to every doubt that has no code of its own
const EXCERPT = 200;
const CHANNELS = new Map([['facebook_event', 'fb_event'], ['web_page', 'web_event']]); // CONTRATTI.md, section 7 C
const EXCLUDED = new Map([['promotion', 'not_an_event'], ['commercial_routine', 'commercial_routine']]);
/** The states canonical-event.js brings back by itself. Any other is off until a person changes it, so a
 *  discarded event stays off in every phase. PROVISIONAL, the name (DEC-049, point 5). */
const COMES_BACK = ['active', 'cancelled_at_source', 'archived', 'ended'];
const DISCARDED = 'discarded';
const PLACE = ['event.venue', 'event.address', 'event.latitude', 'event.longitude'];

/* ----- contacts: the same text in every Code node that masks ----------------- */

/** A text for a model without its emails, web addresses, profiles, phones, bank accounts and personal tax
 *  codes. Dates, hours, prices, street numbers, postcodes and act numbers stay: PLAIN is read first, and no
 *  phone runs into one. Known limits, not masked: a VAT number, and a profile written without its «@». */
const maskContacts = (() => {
  const TLD = String.raw`(?:it|com|org|net|eu|IT|COM|ORG|NET|EU)(?![\p{L}\p{N}])`;
  const AT = String.raw`\s?[(\[{]\s?(?:at|At|AT|chiocciola)\s?[)\]}]\s?`;
  const DOT = String.raw`\s?(?:\.|[(\[{]\s?(?:dot|punto)\s?[)\]}])\s?`;
  const REST = String.raw`(?:[^\s<>"«»]*[^\s<>"«».,;:!?)\]])?`;
  const EMAIL = String.raw`[\p{L}\p{N}._%+'-]{1,64}(?:(?:\s?@\s?|${AT})(?:[\p{L}\p{N}-]{1,63}${DOT}){1,5}?${TLD}|(?:@|${AT})[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63})+)`;
  const LINK = String.raw`(?:[Hh][Tt]{2}[Pp][Ss]?:\/\/|[Ww]{3}\.)[^\s<>"«»]${REST}|(?<![\p{L}\p{N}-])(?:[\p{L}\p{N}-]{1,63}\.){1,5}(?:${TLD}(?:[\/?#]${REST})?|(?:me|gl|gle|ly|be|ee|tv|info|app|link|live|co|io|page)\/${REST})`;
  const DAY = String.raw`(?:0?[1-9]|[12]\d|3[01])`, MONTH = '(?:0?[1-9]|1[0-2])', YEAR = String.raw`(?:19[5-9]|20[0-4])\d`;
  const SEP = String.raw`[\s.\/()_*|·•\u2010-\u2014-]`, D = String.raw`(?:${SEP}{0,4}\d)`, NEXT = String.raw`0\d${D}{5}|3\d\d${D}{6}`, GAP = String.raw`[\s,–-]{1,3}`;
  const TIME = String.raw`(?:[01]?\d|2[0-4])[.:][0-5]\d(?!\d|[.:]\d)`, DM = String.raw`${DAY}[.\/]${MONTH}(?!\d)`;
  const KNOWN = [String.raw`${DAY}[.\/-]${MONTH}[.\/-](?:(?:19|20)\d\d(?!\d|\.\d)|\d\d(?!\d|[.\/]\d|-\d(?!\d?[.\/])))|${DAY} ${MONTH} (?:19|20)\d\d(?!\d)`,
    String.raw`(?:${DAY}[\s,.\/-]{1,3}(?:e\s)?){0,9}${DAY}\s(?:gen(?:naio)?|feb(?:braio)?|mar(?:zo)?|apr(?:ile)?|mag(?:gio)?|giu(?:gno)?|lug(?:lio)?|ago(?:sto)?|set(?:tembre)?|ott(?:obre)?|nov(?:embre)?|dic(?:embre)?)\b`,
    String.raw`${DM}(?:${GAP}(?:(?!06[.:]\d\d[\s\/-]{1,3}(?!${TIME}|${DM}|${YEAR}(?!\d)|00)\d(?:[\s.\/-]?\d){3,6}(?!\d))${TIME}|${DM})){1,9}`, String.raw`0(?:0[01]\d\d|[1-4]100)(?!\d)`].join('|');
  const ON = String.raw`[\s\/-]{1,3}(?!${KNOWN}|${TIME}|${YEAR}(?!\d))\d`; // what follows «06.32» when it is no hour
  const N = String.raw`(?:n|nr|numero|cf)[\s.:°]{1,3}`;
  const ACT = String.raw`(?:(?:propost|deliber|determin|mozion|ordinanz|interrogazion|protocoll|repertori)\p{L}{1,8}(?:\sd\p{L}{1,4}\s\p{L}{2,20}){0,2},?\s|prot\.?\s?)`;
  const PLAIN = [KNOWN, String.raw`(?!0(?:6[.:]\d\d|\d[.:]\d\d(?=${ON}[\s.\/-]?\d[\s.\/-]?\d[\s.\/-]?\d[\s.\/-]?\d))${ON}(?:[\s.\/-]?\d){3,6}(?!\d))${TIME}`,
    String.raw`\d{1,3}(?:\.\d{3}){0,4}(?:,\d\d?)?\s?(?:€|(?:di )?euro\b)|(?:€|\beuro)\s?\d{1,3}(?:\.\d{3}){0,4}(?!\d)`,
    String.raw`\d{1,7}\/${YEAR}(?!\d|${SEP}{1,4}(?!${KNOWN}|${TIME}|${NEXT})\d[\s.]?\d)|${YEAR}\/\d{3,9}(?!\d)`,
    String.raw`(?<=${ACT}${N}|\bCIG[\s:]{1,3})(?:\d{5,12}|\d{1,7}\/${YEAR})(?!\d)|(?<=${ACT}(?:${N})?(?:\p{L}{2,4}\s)?)(?:\d{5,6}\s${YEAR}(?!\d)|\d{3,4}\s${YEAR}(?!\d|${SEP}{1,4}(?!${KNOWN}|${TIME}|${NEXT})\d\d))`].join('|');
  const MORE = String.raw`(?:(?!\s*\n|${SEP}{1,4}(?:${PLAIN}|${NEXT}))${D})`;
  const PHONE = [String.raw`(?:\+|00)\s?\d{1,3}(?!${SEP}{0,4}(?:${PLAIN}))${D}{7}${MORE}{0,4}`, String.raw`\(?0\d{1,3}${D}{5}${MORE}{0,3}`,
    String.raw`(?:39)?3\d\d${D}{6}${MORE}?|3\d(?:[ .\/-]\d\d){4}`, String.raw`8(?:0[03]|4\d|9\d)${D}{6}`,
    String.raw`(?<=\b(?:tel|telefono|cell|cellulare|whats\s?app|infoline|fax|phone|mobile)[\s.:]{0,4}(?:(?:al|n|numero)[\s.:]{1,3})?)\d${D}{4,11}`].join('|');
  const all = [[EMAIL, 'gu', '[email]'], [LINK, 'gu', '[link]'], [String.raw`(?<![\p{L}\p{N}])@[\p{L}\p{N}_](?:[\p{L}\p{N}_.]*[\p{L}\p{N}_])`, 'gu', '[profilo]'],
    [String.raw`(?<![\p{L}\p{N}])(?:IT\s?\d\d\s?[A-Z](?:\s?\d){10}(?:\s?[\dA-Z]){12}|\d{16})(?![\p{L}\p{N}])`, 'giu', '[conto]'],
    [String.raw`(?<![\p{L}\p{N}])[A-Z]{3}\s?[A-Z]{3}\s?\d\d\s?[A-Z]\s?\d\d\s?[A-Z]\s?\d{3}\s?[A-Z](?![\p{L}\p{N}])`, 'giu', '[codice]'],
    [String.raw`(?<!\d)(?:(${PLAIN})|(?:${PHONE})(?!\d))`, 'giu', '[telefono]']].map(([what, flags, by]) => [new RegExp(what, flags), by]);
  return (value) => all.reduce((t, [what, by]) => t.replace(what, (m, plain) => (typeof plain === 'string' ? m : by)),
    (typeof value === 'string' ? value : '').replace(/[\u{1D7CE}-\u{1D7FF}\uFF10-\uFF19\uFF20]/gu, (d) => d.normalize('NFKC')).replace(/(?<=\d)[\uFE0E\uFE0F\u20E3]+|[\u00AD\u200B\u200C\u200E\u200F\u2060]/g, ''));
})();

/* ----- end of contacts ------------------------------------------------------- */

const object = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v) => (Array.isArray(v) ? v : []);
const line = (v) => String(v === null || v === undefined ? '' : v).normalize('NFC').replace(/\s+/g, ' ').trim();
/** Text of others in a cell: without contacts, which decide nothing, and never read as a formula. */
const cell = (v) => maskContacts(line(v)).replace(/^[=+\-@\s]+/, '');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sha = (v) => 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(v), 'utf8').digest('hex');
const copy = (v) => JSON.parse(JSON.stringify(v));
const known = (v) => (v === undefined || v === '' ? null : v);
const get = (doc, path) => known(path.split('.').reduce((o, k) => object(o)[k], doc));
const instant = (v) => (Number.isNaN(Date.parse(v)) ? null : new Date(Date.parse(v)).toISOString());
const status = (doc) => object(doc.lifecycle).status;
/** The rule of toApprove() in merge-duplicate-events.js and of waits_for_owner() in project_events.py. */
const waitsForOwner = (doc) => ![undefined, null, false].includes(object(doc.pilot).da_approvare) || object(doc.source).discovery_strategy === 'registry_page';

/** The second model answered, and yes to everything (DEC-042, rule 1). PROVISIONAL (DEC-049, point 5): that
 *  the filter is not calibrated is no doubt of the second model, it is the question the person answers. */
function verified(doc) {
  const { checks, flags } = object(object(doc.pilot).verifica);
  return Object.keys(object(checks)).length > 0 && list(flags).every((f) => f === UNCALIBRATED);
}

/** The day and the hour in Rome of a UTC instant (specification v2.5, T17). */
function rome(iso) {
  if (!instant(iso)) return { date: '', time: '' };
  const p = {};
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  for (const { type, value } of f.formatToParts(new Date(iso))) p[type] = value;
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** The element's own value of a field that came from a copy: what the merge filled (`pilot.native`,
 *  `pilot.derived`), or the place a person gave the zone to (`pilot.zone_place`, the same two). */
function own(doc, path) {
  const value = get(doc, path);
  const from = [doc.pilot, object(doc.pilot).zone_place].map(object).find(({ native, derived }) => path in object(native) && same(value, known(object(derived)[path])));
  return from ? known(from.native[path]) : value;
}

/** The place a person gave the zone to stays with that zone, when it came from a copy: the collection writes
 *  the one of the source over it, and only one the source did not say then is news (DEC-025, rule 2). */
function keepPlace(doc) {
  const { native, derived } = object(object(doc.pilot).zone_place);
  if (!native || object(doc.geography).geo_verification_status !== 'human_verified' || !PLACE.every((p) => same(get(doc, p), known(native[p])))) return;
  doc.event = Object.assign({}, doc.event, Object.fromEntries(PLACE.map((p) => [p.slice(6), derived[p]])));
}

/** The hours of the dates of a series, once each. An end nobody wrote says nothing when another date with the
 *  same start has one: that date coming or going by is no change. */
function hours(doc) {
  const all = [...new Set(list(doc.occurrences).map((o) => `${rome(o.start_at_utc).time}-${rome(o.end_at_utc).time}`))];
  return all.filter((h) => !h.endsWith('-') || !all.some((x) => x !== h && x.startsWith(h)));
}

/* ----- what differs from a block to another ----------------------------------- */

/** One entry per `block` (`stream` in the file). Channels A and B add theirs, with the same functions, and
 *  nothing else here changes; a block that is not here has no row and no decision. */
const BLOCKS = {
  events: {
    channel: (doc) => CHANNELS.get(object(doc.source).type),
    /** docs/REVIEW_QUEUE.md, «Where the discarded items live»: a blacklisted venue gives `promotion`. */
    excluded: (doc) => EXCLUDED.has(object(doc.editorial).editorial_class),
    /** Over, as canonical-event.js reads it. An event without a date is not over: a person looks at it. */
    over: (doc, now) => {
      const e = object(doc.event);
      if (doc.series && !doc.series.next_occurrence && !list(object(doc.quality).review_flags).includes(DATES_UNCLEAR)) return true;
      return Date.parse(e.effective_end_utc || e.end_at_utc || e.start_at_utc) < Date.parse(now);
    },
    /** What the source says and where the event is shown. The dates of a series go by without a person
     *  (T37, T38); a new hour, of start or of end, does not, nor another date cancelled at source. */
    facts: (doc) => [
      line(own(doc, 'pilot.source_title')), line(object(doc.source).original_description),
      doc.series ? [...hours(doc), ...list(doc.occurrences).filter((o) => o.status === 'cancelled').map((o) => instant(o.start_at_utc))].sort()
        : [instant(own(doc, 'event.start_at_utc')), instant(own(doc, 'event.end_at_utc')), own(doc, 'event.date_precision')],
      ...[...PLACE, 'event.event_mode', 'event.price_text', 'event.booking_url', 'event.organizer_name'].map((p) => own(doc, p)),
    ],
    columns: (doc, keys) => {
      const moved = PLACE.some((p) => !same(own(doc, p), get(doc, p))); // the id is of the other place
      const web = object(doc.source).type === 'web_page';
      const host = /^https?:\/\/([^/?#:@]+)/i.exec(line(object(doc.source).url));
      return {
        excerpt: object(doc.source).original_description, venue_name: object(doc.event).venue,
        location_id: moved ? null : keys.location_id, matched_neighbourhood_id: moved ? null : keys.matched_neighbourhood_id,
        source_id: web ? host && host[1].toLowerCase().replace(/^www\./, '') : keys.source_id, // CONTRATTI.md, section 2
        when: rome(object(doc.series).next_occurrence || object(doc.event).start_at_utc).date,
      };
    },
    /** `publish` answers the question of the classifier (EDITORIAL_FILTER.md); its own answer stays in the row. */
    published: (doc) => { doc.editorial = Object.assign({}, doc.editorial, { editorial_class: 'local_interest' }); },
  },
};

function blockOf(doc) {
  if (typeof object(doc).content_id !== 'string') throw new Error('not a canonical file');
  const block = Object.prototype.hasOwnProperty.call(BLOCKS, doc.stream) ? BLOCKS[doc.stream] : null;
  if (!block || !block.channel(doc)) throw new Error(`no queue for ${JSON.stringify(doc.stream)}, ${JSON.stringify(object(doc.source).type)}`);
  return block;
}

/* ----- what a person looks at -------------------------------------------------- */

const zoneOf = (doc) => ['publication_zone_id', 'municipality_code', 'geo_level'].map((k) => get(doc, `geography.${k}`));
/** The event a decision is about: what the source says and where it is shown, not what our models wrote. */
const digest = (doc) => sha([blockOf(doc).facts(doc), zoneOf(doc)]);
const lastRead = (doc) => get(doc, 'source.last_seen_at');

/** Why a person has to look at it, [] when nobody has: `requires_review` routes to the queue (specification
 *  v2.5, Part I, section 9), and so do a code that stops and a zone of another place (`geo_recompute`, of the
 *  merge: DEC-015). `merge_deferred` is a wait, not a reason. */
function reasons(doc) {
  const { requires_review: asked, reject_reason: code, review_flags: flags } = object(doc.quality);
  const moved = object(doc.pilot).geo_recompute ? ['geo_recompute'] : [];
  if (asked === false && (!code || FLAGGING.has(code))) return moved;
  const all = [...new Set([code, ...list(flags), ...moved])].filter((r) => r && r !== 'merge_deferred');
  return all.length ? all : ['requires_review'];
}

/** The codes nobody foresaw, neither the gazetteer nor the nodes: the event waits, and says them (DEC-053, option B).
 *  That no `publish` answers them, not even after a discard, is PROVISIONAL (DEC-049, point 5). */
const strangers = (codes) => [...new Set(codes)].filter((r) => r && ![GEOGRAPHIC, JUDGEABLE, FLAGGING, SIGNS].some((s) => s.has(r)) && !/^second_verification_/.test(r));
const unforeseen = (doc) => strangers([object(doc.quality).reject_reason, ...list(object(doc.quality).review_flags)]);
const strange = (doc) => (unforeseen(doc).length ? `${unforeseen(doc).map((r) => JSON.stringify(r)).join(', ')}: neither a code of the gazetteer nor a sign of the nodes (DEC-053)` : null);

/** What a reason is about, when digest() does not hold it: an answer counts for what the person has seen, and
 *  something else under the same name is asked again. The dates of a series go by for a `publish` (T37, T38), not
 *  for a doubt on them; `merge_about` is what merge-duplicate-events.js found. */
const ABOUT = {
  second_verification_title: (doc) => [line(object(doc.article).title)],
  second_verification_date: (doc) => list(doc.occurrences).map((o) => [instant(o.start_at_utc), instant(o.end_at_utc), o.status].join(' ')),
  geo_recompute: (doc) => [JSON.stringify(PLACE.map((p) => get(doc, p)))],
  geo_verified_conflict: (doc) => list(object(object(doc.pilot).merge_about).geo_verified_conflict),
  [COPY_DISCARDED]: (doc) => list(object(object(doc.pilot).merge_about)[COPY_DISCARDED]),
};
const aboutOf = (doc) => Object.fromEntries(reasons(doc).filter((r) => ABOUT[r]).map((r) => [r, ABOUT[r](doc)]));
/** The reasons that are now about something the row of `review` did not show. */
const unseen = (doc, review) => Object.entries(aboutOf(doc)).filter(([r, now]) => now.some((x) => !list(object(review.about)[r]).includes(x))).map(([r]) => r);

/** What a person's `publish` cannot give, or null. */
function obstacle(doc) {
  const { reject_reason: code } = object(doc.quality);
  const { publication_zone_id: zone, geo_level: level } = object(doc.geography);
  if (waitsForOwner(doc)) return 'found on a page, it needs the address collected by the owner (DEC-102; DEC-024, point 3)';
  if (object(doc.pilot).duplicate_of) return 'it is a copy of another element, which carries the event (DEC-025, rule 3)';
  if (strange(doc)) return strange(doc);
  if (GEOGRAPHIC.has(code) || object(doc.pilot).geo_recompute || !(zone || level === 'city')) return `the place is not settled (${code || 'no zone'}), it needs fix_zone`;
  if ((doc.series && !doc.series.next_occurrence) || list(object(doc.quality).review_flags).includes(DATES_UNCLEAR)) return 'its dates are not settled: a period or repeats';
  if (!line(object(doc.article).title)) return 'it has no title of ours';
  return verified(doc) ? null : 'the second verification has not passed (DEC-042)';
}

/** What stops an event already published: not that it is hidden behind its copy, which says nothing of it. */
const stops = (doc) => obstacle(Object.assign({}, doc, { pilot: Object.assign({}, doc.pilot, { duplicate_of: null }) }));

/** Whether the answers of a person leave nothing to ask. What they let out is freed for the merge
 *  (inReview) and for the pages; with a reason that was skipped it stays as the models left it, and a
 *  `publish` of before counts again when that reason is over. */
function freed(doc, { answered, skipped, published, zoned }) {
  const why = reasons(doc);
  const left = why.filter((r) => !list(answered).includes(r));
  if (left.length) return left.every((r) => list(skipped).includes(r));
  if (published && stops(doc)) return false;
  if (!published && !(zoned && why.length && why.every((r) => ANSWERS.fix_zone.includes(r)))) return true;
  if (published) blockOf(doc).published(doc);
  const { reject_reason: code } = object(doc.quality);
  doc.quality = Object.assign({}, doc.quality, { requires_review: false, reject_reason: FLAGGING.has(code) ? code : null });
  doc.pilot = Object.assign({}, doc.pilot, { verifica: Object.assign({}, object(doc.pilot).verifica, { stato: 'verificato' }) });
  return true;
}

/* ----- the row ------------------------------------------------------------------ */

const rowDigest = (row) => sha(WRITTEN.map((c) => line(row[c])));

function rowOf(doc, now, decided) {
  const block = blockOf(doc);
  const { reject_reason: code, review_flags: flags } = object(doc.quality);
  const keys = object(object(doc.pilot).queue_keys);
  const mine = block.columns(doc, keys);
  const text = [...cell(mine.excerpt)];
  const url = line(object(doc.source).url);
  // What the merge doubts has a flag and no code of its own; the enum has these for the reviewer.
  const why = code || (object(doc.pilot).geo_recompute ? 'zone_unknown' : ['duplicate_doubt', COPY_DISCARDED].some((f) => list(flags).includes(f)) ? 'duplicate_suspected' : '');
  const row = Object.assign({}, mine, {
    content_id: doc.content_id, block: doc.stream, source_channel: block.channel(doc),
    title: cell(object(doc.article).title) || cell(object(doc.pilot).source_title), venue_name: cell(mine.venue_name),
    excerpt: text.length > EXCERPT ? text.slice(0, EXCERPT).join('') + '…' : text.join(''),
    reject_reason: [...new Set([why, ...unforeseen(doc)])].filter(Boolean).map(cell).join(', '),
    // Until the filter is calibrated its class is a proposal (event-review.js), and the archive is what measures it.
    editorial_class: object(object(doc.pilot).verifica).classe_proposta || object(doc.editorial).editorial_class, editorial_basis: object(doc.editorial).editorial_basis,
    ai_zone: cell(keys.ai_zone), geo_basis: object(doc.geography).geo_basis, source_url: /^https?:\/\//i.test(url) ? url : '', queued_at: now,
  }, decided);
  return Object.fromEntries(QUEUE_COLUMNS.map((c) => [c, line(row[c])]));
}

/** What the canonical file does not have and the row needs, kept for a row written later: the keys of a
 *  place go with that place, or the registry would learn one under the id of another. */
function keysOf(doc, { extra, geo }) {
  const place = PLACE.map((p) => own(doc, p));
  const kept = object(object(doc.pilot).queue_keys);
  return Object.assign({ location_id: null, source_id: kept.source_id || null, matched_neighbourhood_id: null, ai_zone: null }, same(kept.place, place) && kept,
    extra && { location_id: extra.location_id || null, source_id: object(list(extra.organizers)[0]).page_id || null },
    geo && { matched_neighbourhood_id: geo.matched_neighbourhood_id || null, ai_zone: geo.ai_zone || null }, { place });
}

/** Stage 'row', one file. `action`: 'row' (append `row` to the queue), 'excluded' (append `archive` to the
 *  archive), 'waiting' (its row still asks the right thing, or a person has written on it), 'settled' (a
 *  person answered all there is) or 'none'. `withdraw`: the `queued_at` of its rows to take out of the
 *  queue, because nobody has written on them and what they ask is over or another row asks it now. */
function queueItem(item, queue, now) {
  const block = blockOf(object(item).doc);
  const doc = copy(item.doc);
  const pilot = doc.pilot = Object.assign({}, doc.pilot);
  keepPlace(doc);
  pilot.queue_keys = keysOf(doc, item);
  delete pilot.review_pending;
  const active = status(doc) === 'active';
  // An event that comes back after a cancellation is a question of its own (Phase 6.1).
  const review = active && item.previous && status(item.previous) !== 'active' ? {} : object(pilot.review);
  // Hidden behind another copy: what a person said of an earlier one is no answer, the day this one is discarded.
  if (pilot.duplicate_of && list(review.answered).includes(COPY_DISCARDED)) {
    review.answered = review.answered.filter((r) => r !== COPY_DISCARDED);
  }
  if (active && list(review.reasons).includes(REACTIVATED) && !list(review.answered).includes(REACTIVATED)) {
    doc.quality = Object.assign({}, doc.quality, { requires_review: true, review_flags: [...new Set([...list(object(doc.quality).review_flags), REACTIVATED])] });
  }
  const other = unseen(doc, review);
  for (const k of ['answered', 'skipped']) if (review[k]) review[k] = list(review[k]).filter((r) => !other.includes(r));
  const again = review.again === true && status(doc) === DISCARDED;
  const why = [...reasons(doc), ...(again ? [CHANGED] : [])];
  const known = review.seen === digest(doc);
  const answers = [...list(review.answered), ...list(review.skipped)];
  const open = known && !(review.published && stops(doc)) ? why.filter((r) => !answers.includes(r)) : why;
  const mine = queue.filter((r) => line(r.content_id) === doc.content_id);
  // A row a person has written on, a note alone too, never goes away by itself, nor does its twin.
  const kept = mine.filter((r) => EDITABLE.some((c) => line(r[c]) !== '')).map((r) => line(r.queued_at));
  const blank = mine.map((r) => line(r.queued_at)).filter((at) => !kept.includes(at));
  const out = (action, more) => Object.assign({ content_id: doc.content_id, action, reasons: why, doc, row: null, archive: null, withdraw: blank }, more);
  // The group waits with it (CONTRATTI.md, 7 C). Not for a code that only flags: PROVISIONAL, a line of the
  // contract still to agree.
  const wait = () => { if (open.some((r) => !FLAGGING.has(r))) pilot.review_pending = true; };
  if (!review.decided_at && mine.some((r) => CELLS.some((c) => line(r[c]) !== ''))) { // stage 'decision' answers first
    pilot.review_pending = true;
    return out('waiting', { withdraw: [] });
  }
  // No decision could bring these out: PROVISIONAL for the ones off or over (DEC-049, point 5). What a
  // page of the registry shows reaches the owner as a list, not through the channel (DEC-024, point 3).
  if (!(active || again) || block.over(doc, now) || waitsForOwner(doc)) {
    if (!review.decided_at && !kept.length) delete pilot.review;
    return out('none');
  }
  if (review.awaits && review.awaits === lastRead(doc)) { // published on an old reading, and not read again yet
    pilot.review_pending = true;
    return out('waiting');
  }
  const excluded = block.excluded(doc) && !(known && review.published);
  if ((review.decided_at || answers.length) && known && !again && (freed(doc, review) || (excluded && review.decision === AUTO_EXCLUDED))) return out('settled');
  if (kept.length) { wait(); return out('waiting', { withdraw: [] }); } // decided and not moved yet, or a note
  if (!excluded && !why.length) {
    if (!review.decided_at) delete pilot.review;
    return out('none');
  }
  const gone = strangers(list(review.reasons)).some((r) => !why.includes(r)); // the row still says it, and it is over
  if (!excluded && !review.decided_at && known && !gone && blank.includes(review.queued_at) && open.every((r) => review.reasons.includes(r) && !other.includes(r))) {
    wait();
    return out('waiting', { withdraw: blank.filter((at) => at !== review.queued_at) });
  }
  const decided = excluded ? { decision: AUTO_EXCLUDED, decided_at: now, decided_by: 'pipeline' } : {};
  const row = rowOf(doc, now, decided);
  const { answered, skipped, published, zoned } = known ? review : {}; // the archive of n8n is nobody's answer
  pilot.review = Object.assign({ queued_at: now, row: rowDigest(row), seen: digest(doc), reasons: why, about: Object.assign({}, known && review.about, aboutOf(doc)), answered: list(answered), skipped: list(skipped), published: published === true, zoned: zoned === true, again }, decided);
  if (excluded) return out('excluded', { archive: row });
  wait();
  return out('row', { row });
}

/** A tab as Sheets gives it: the empty item of an empty tab is no row, a reading that failed is never one. */
function tab(rows, name) {
  if (!Array.isArray(rows)) throw new Error(`${name}: the rows of the tab required`);
  const unread = rows.find((r) => object(r).error !== undefined && object(r).content_id === undefined);
  if (unread) throw new Error(`${name}: the tab could not be read: ${line(unread.error)}`);
  return rows.filter((r) => QUEUE_COLUMNS.some((c) => line(object(r)[c]) !== ''));
}

/** The files of a call, by identity; two files of one element are none (CONTRATTI.md, section 2). */
function onlyFile(files, id) {
  const found = files.filter((f) => object(object(f).doc).content_id === id);
  if (found.length !== 1) throw new Error(found.length ? 'two files with this content_id' : 'no file with this content_id');
  return found[0];
}

/** Stage 'row': every file of the call; one that fails says so and does not stop the others. */
function queueRows({ files, queue }, now) {
  if (!Array.isArray(files)) throw new Error('files: the canonical files required');
  const rows = tab(queue, 'queue');
  if (rows.some((r) => line(r.content_id) === '')) throw new Error('queue: a row without its content_id, so nobody knows whose it is');
  return files.map((item) => {
    const id = object(object(item).doc).content_id;
    try {
      onlyFile(files, id);
      return Object.assign({ name: item.name }, queueItem(item, rows, now));
    } catch (e) { return { content_id: id || null, name: object(item).name, action: 'failed', why: e.message }; }
  });
}

/* ----- the decision ------------------------------------------------------------- */

const CELLS = ['decision', 'decided_zone', 'fix_target', 'fix_key']; // `fix_note` is never parsed
const cellsOf = (row) => Object.fromEntries(CELLS.map((c) => [c, line(row[c])]));

/** The cells a person filled, or an error: a value that is not foreseen is never read as the nearest one. */
function readCells(row, gazetteer) {
  const cells = cellsOf(row);
  const { decision, decided_zone: wanted, fix_key: key } = cells;
  if (!DECISIONS.includes(decision)) throw new Error(`decision: ${JSON.stringify(decision)} is not a value of the column`);
  if ((decision === 'fix_zone') !== (wanted !== '')) throw new Error(wanted ? `decided_zone: only with fix_zone, not with ${decision}` : 'decided_zone: fix_zone needs a zone');
  // The second question of docs/REVIEW_QUEUE.md: left blank it is «none», but not for a zone (DEC-103, DEC-015).
  if (!cells.fix_target && decision === 'fix_zone') throw new Error('fix_target: fix_zone says where the fix belongs, or none');
  const target = cells.fix_target || 'none';
  if (!FIX_TARGETS.includes(target)) throw new Error(`fix_target: ${JSON.stringify(target)} is not a value of the column`);
  if ((target === 'gazetteer') !== (key !== '')) throw new Error(key ? `fix_key: only with gazetteer, not with ${target}` : 'fix_key: gazetteer needs the alias to add');
  const zone = wanted ? list(gazetteer.publication_zones).find((z) => [z.publication_zone_id, line(z.name_display)].includes(wanted)) : null;
  if (wanted && !zone) throw new Error(`decided_zone: ${JSON.stringify(wanted)} is not a zone of the gazetteer`);
  if (zone && zone.is_page !== true) throw new Error(`decided_zone: ${zone.publication_zone_id} is not a page`);
  return { cells, zone, target };
}

/** What `fix_target` asks to write and with which key; null when the decision is about this item only. */
function fixOf(row, { cells, zone, target }, gazetteer, by, at) {
  if (target === 'none') return null;
  if (target === 'gazetteer') {
    const matched = line(row.matched_neighbourhood_id);
    const hood = list(gazetteer.neighbourhoods).find((n) => n.neighbourhood_id === matched);
    if (cells.fix_key.includes('|')) throw new Error('fix_key: one alias at a time');
    if (matched && !hood) throw new Error(`matched_neighbourhood_id: ${JSON.stringify(matched)} is not in the gazetteer`);
    if (hood && zone && hood.publication_zone_id !== zone.publication_zone_id) throw new Error(`fix_target: the row matched ${matched}, which is not in ${zone.publication_zone_id}`);
    if (!hood && !zone) throw new Error('fix_target: gazetteer needs a matched neighbourhood or a decided zone');
    return { target, by_hand: true, key: hood ? { neighbourhood_id: matched } : { publication_zone_id: zone.publication_zone_id }, add_alias: cells.fix_key };
  }
  const column = { venue: 'location_id', source: 'source_id' }[target];
  const key = line(row[column]);
  if (!zone) throw new Error(`fix_target: ${target} needs a decided zone`);
  if (!key) throw new Error(`fix_target: ${target} needs the ${column} of the row, which is empty`);
  const set = { publication_zone_id: zone.publication_zone_id };
  // The record of venue-registry/venues.json → record_schema; the fields that are not here stay as they are.
  if (target === 'venue') Object.assign(set, { name: line(row.venue_name), neighbourhood_id: null, human_verified: true, verified_by: by, verified_at: at, status: 'resolved', source: 'human_review' });
  return { target, by_hand: false, key: { [column]: key }, set };
}

/** The Municipio of a zone a person decided (DEC-054): the one the file has, if the zone lies in it, or the only
 *  one of the zone; else none, with the ones it may be and a warning, as geo-resolve.js leaves them. The one of a
 *  file with another zone may only be a guess from that zone, and does not count. */
const UNDETERMINED = 'municipality_undetermined';
function municipio(zone, g) {
  const had = !g.publication_zone_id || g.publication_zone_id === zone.publication_zone_id ? g.municipality_code : null;
  const codes = [...new Set([zone.primary_municipality, ...line(zone.spans_municipalities).split(';')].filter(Boolean))];
  const code = codes.includes(had) ? had : codes.length === 1 ? codes[0] : null;
  return Object.assign({ municipality_code: code }, code ? {} : { municipality_candidates: codes });
}

/** The file after the decision. `off`: no longer active, or over; then nothing brings it out. `moved`: the
 *  event is no longer the one of the row. `old`: nobody reads a discarded event again, so its file is the one
 *  of that day: a `publish` turns it on, and it waits for the next collection and its checks. */
function applied(before, { cells, zone }, { off, moved, old, by, now }) {
  const doc = copy(before);
  const { decision } = cells;
  const pilot = doc.pilot;
  const { reasons: shown, about, answered: earlier, skipped, published, zoned, again, queued_at, row } = pilot.review;
  const { reject_reason: code, review_flags: flags } = object(doc.quality);
  delete pilot.review_pending;
  if (decision === 'publish') doc.lifecycle = Object.assign({}, doc.lifecycle, { status: 'active' });
  // A removal asked by a person stays what it is (DEC-102).
  if (decision === 'discard' && COMES_BACK.includes(status(doc))) doc.lifecycle = Object.assign({}, doc.lifecycle, { status: DISCARDED });
  if (decision === 'fix_zone') {
    const g = Object.assign({}, doc.geography);
    delete g.municipality_candidates; // of the zone before
    doc.geography = Object.assign({}, g, {
      is_rome: true, publication_zone_id: zone.publication_zone_id, neighbourhood_id: null, geo_level: 'zone', ...municipio(zone, g),
      geo_basis: ['explicit_address', 'explicit_zone'].includes(g.geo_basis) ? g.geo_basis : 'inferred', // «unknown» goes with no zone
      geo_verification_status: 'human_verified', human_verified_at: now, human_verified_by: by,
    });
    const warnings = list(object(doc.quality).warnings).filter((x) => x !== UNDETERMINED);
    doc.quality = Object.assign({}, doc.quality, { warnings: doc.geography.municipality_candidates ? [...warnings, UNDETERMINED] : warnings });
    delete pilot.geo_recompute;
    const of = (value) => Object.fromEntries(PLACE.map((p) => [p, value(doc, p)]));
    pilot.zone_place = { native: of(own), derived: of(get) };
    // What is left without the zone: with a code about the place the models were not asked, the next collection does.
    const left = list(flags).filter((f) => !ANSWERS.fix_zone.includes(f));
    const stop = GEOGRAPHIC.has(code) ? DOUBT : code || null;
    if (!off) doc.quality = Object.assign({}, doc.quality, { reject_reason: stop, review_flags: left, requires_review: [stop, ...left].some((r) => r && r !== 'merge_deferred') });
  }
  doc.workflow = Object.assign({}, doc.workflow, { updated_at: now });
  // A copy with another place, found after the zone was decided, is a new question (CONTRATTI.md, 7 C).
  const answers = [...list(earlier), ...ANSWERS[decision].filter((r) => r !== 'geo_verified_conflict' || shown.includes(r)), ...(decision === 'publish' && !old ? shown : [])];
  pilot.review = { queued_at, row, seen: digest(doc), reasons: shown, about: object(about), answered: [...new Set(answers)], skipped: [...new Set([...list(skipped), ...(decision === 'skip' ? shown : [])])], decision, cells, decided_at: now, decided_by: by,
    published: decision === 'publish' || published === true, zoned: decision === 'fix_zone' || zoned === true,
    again: decision === 'discard' ? moved && !off : again === true && decision === 'fix_zone' };
  if (old && decision === 'publish') {
    pilot.review.awaits = lastRead(doc);
    pilot.review_pending = true;
    doc.quality = Object.assign({}, doc.quality, { requires_review: true, reject_reason: DOUBT });
  } else if (!off) freed(doc, pilot.review);
  return doc;
}

/** Stage 'decision', one filled row. `action`:
 *   - 'applied': save `doc`, append `archive`, carry out `fix`, close the row;
 *   - 'repeated': an earlier run saved the file and stopped before the sheet: the same, with no file;
 *   - 'superseded': the person decided on something else. The row goes to the archive without `decided_at`,
 *     which there says «never applied», and the next 'row' stage asks again if there is still a reason. What
 *     the person said of the place of the row is true all the same. A `discard` is not lost this way: it is
 *     applied, on a row the file has forgotten too, and the event as it is now gets a row while it stays
 *     off. Only a decision on the row the file knows, in the same reading, counts more;
 *   - 'refused': `why` says what is wrong, and the row stays where it is.
 *  Closing takes away every row of the queue with this `content_id` and this `queued_at`. */
function decideRow(row, { files, archived, filled, gazetteer, by, now }) {
  const id = line(row.content_id);
  const queued = line(row.queued_at);
  const read = readCells(row, gazetteer);
  const { name, doc: found } = onlyFile(files, id);
  let doc = found;
  const block = blockOf(doc);
  let review = object(object(doc.pilot).review);
  const filed = archived.some((r) => line(r.content_id) === id && line(r.queued_at) === queued);
  const out = (action, at, who, more) => Object.assign({ action, why: null, doc: null, fix: null, close: true,
    archive: filed ? null : Object.fromEntries(QUEUE_COLUMNS.map((c) => [c, c === 'decided_at' ? at : c === 'decided_by' ? who : line(row[c])])) }, more);
  const superseded = (why, fix = null) => out('superseded', '', '', { why, fix });
  const forgotten = review.queued_at !== queued;
  if (forgotten) {
    const better = filled.some((r) => line(r.content_id) === id && line(r.queued_at) === review.queued_at);
    const late = read.cells.decision !== 'discard' || filed || better;
    // A filed row gives it too, that run stopped before the fix; not one beside a decision on the row of now.
    const fix = late && !better ? fixOf(row, read, gazetteer, by, now) : null;
    if (late && !fix) return superseded('the file has another row, or none');
    // The file has no digest of it: the link says whose the cells are.
    if (line(row.source_url) !== rowOf(doc, now).source_url) throw new Error('the cells written by n8n are not the ones of this element: the tab was reordered or edited');
    if (late) return superseded('the file has another row, or none', fix);
    review = { queued_at: queued, row: rowDigest(row), reasons: [] };
    doc = Object.assign({}, doc, { pilot: Object.assign({}, doc.pilot, { review }) });
  }
  if (review.row !== rowDigest(row)) throw new Error('the cells written by n8n are not the ones of this element: the tab was reordered or edited');
  const [at, who] = review.decided_at ? [review.decided_at, review.decided_by] : [now, by];
  const fix = fixOf(row, read, gazetteer, who, at);
  if (review.decided_at) {
    if (!same(review.cells, read.cells)) throw new Error(`already decided otherwise on ${review.decided_at}`);
    return out('repeated', at, who, { fix });
  }
  const { decision } = read.cells;
  const moved = review.seen !== digest(doc);
  const old = review.again === true && status(doc) === DISCARDED;
  if (moved && decision !== 'discard') return superseded('the event changed after the row was written', fix);
  const other = unseen(doc, review);
  const fresh = reasons(doc).filter((r) => other.includes(r) || ![...review.reasons, ...list(review.answered), ...ANSWERS[decision]].includes(r));
  if (fresh.length && ['publish', 'skip'].includes(decision)) return superseded(`a reason the row did not have, or now about something else: ${fresh.join(', ')}`, fix);
  const off = status(doc) !== 'active' ? `it is ${status(doc)}` : block.over(doc, now) ? 'it is over' : null;
  if (decision === 'publish') {
    if (block.over(doc, now) || (off && !old)) return superseded(`publish: ${off}`, fix);
    const no = old ? strange(doc) : obstacle(doc);
    if (no) throw new Error(`publish: ${no}`);
  }
  return out('applied', now, by, { name, doc: applied(doc, read, { off, moved, old, by, now }), fix });
}

/** Stage 'decision': the filled rows, each on its own. Two that say different things of one row stop both;
 *  the same thing twice counts once. */
function decide({ rows, files, archived, gazetteer, decided_by: by }, now) {
  const g = object(gazetteer);
  if (!Array.isArray(files)) throw new Error('files: the canonical files required');
  if (!list(g.publication_zones).length || !list(g.neighbourhoods).length) throw new Error('gazetteer: gazetteer.json required');
  // It ends up in venue-registry/venues.json, which is public: a sign, never a name or an address.
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(line(by))) throw new Error('decided_by: the sign of who decides required, without spaces or @');
  const filled = tab(rows, 'rows').filter((r) => CELLS.some((c) => line(r[c]) !== ''));
  const context = { files, archived: tab(archived, 'archived'), filled, gazetteer: g, by: line(by), now };
  const key = (r) => `${line(r.content_id)} ${line(r.queued_at)}`;
  return filled.filter((r, i) => !filled.slice(0, i).some((x) => key(x) === key(r) && same(cellsOf(x), cellsOf(r)))).map((row) => {
    const head = { content_id: line(row.content_id), queued_at: line(row.queued_at) };
    try {
      if (filled.some((x) => key(x) === key(row) && !same(cellsOf(x), cellsOf(row)))) throw new Error('two decisions on one row');
      return Object.assign(head, decideRow(row, context));
    } catch (e) { return Object.assign(head, { action: 'refused', why: e.message, doc: null, fix: null, archive: null, close: false }); }
  });
}

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = { QUEUE_COLUMNS, WRITTEN, EDITABLE, DECISIONS, FIX_TARGETS, GEOGRAPHIC, EDITORIAL, JUDGEABLE, FLAGGING, BLOCKS, maskContacts, rome, digest, reasons, unforeseen, queueRows, decide };
  return;
}

/* n8n Code node, "Run Once for All Items" — one item in, its stage out: one item per file, or per filled row. */
const items = $input.all();
if (items.length !== 1) throw new Error(`one item expected, ${items.length} received`);
const j = items[0].json;
const stages = { row: queueRows, decision: decide };
if (!Object.prototype.hasOwnProperty.call(stages, j.stage)) throw new Error(`stage: row or decision required, not ${JSON.stringify(j.stage)}`);
return stages[j.stage](j, new Date().toISOString()).map((r) => ({ json: Object.assign(r, { content: r.doc ? JSON.stringify(r.doc, null, 1) : null }) }));

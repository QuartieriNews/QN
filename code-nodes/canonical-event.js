/**
 * canonical-event.js — workstream C: one Facebook event as Apify gives it → the canonical file of
 * specification v2.5. It implements Phases 1.3 (the internal source object), 1.4, 2.4 (steps 2, 3),
 * 3.3, 3.4, 6.1 and 6.2, and assembles Part III. The contracts live there and in
 * `docs/pilota/CONTRATTI.md`; this file does not restate them.
 *
 * It computes no geography, no editorial class and no title: it receives them, and what did not
 * arrive stops the publication with a blocking code of `gazetteer.json → reject_reasons`. So does an
 * event without its second verification (DEC-015, DEC-042) or not found by the owner (DEC-102). An
 * event without its name, its address, its dates or its future has no file: it is an error of that
 * event alone (Phase 5.3).
 *
 * `previous`, on an item, is the file the event already has in `C Eventi/`: the workflow looks for
 * every name in `file_names`, because the file of a series may have the id of any of its dates (DEC-058).
 * The file it finds keeps its `content_id`, and what a person decided on it. What the workflow has to
 * respect: only no file at all is `null`; a reading that failed, or two files found for one event, go
 * in as they are and stop that event. The geography comes with its `geo` object, without which the
 * event has no zone.
 *
 * The identity rule, the hash and the end of the event stay in dedupe-source-events.js,
 * compute-source-hash.js and parse-duration.js, which the workflow runs between two stages of this
 * file: they read the source object at the top of the item and write `event`, `source.source_hash`
 * and `quality.reject_reason` on it.
 *
 * ONE SOURCE, TWO CONTEXTS (code-nodes/README.md): under plain Node `$input` is undefined, so the
 * tail exports and stops; inside the n8n Code node ("Run Once for All Items", JavaScript) the same
 * file runs its adapter. `stage` on the items says which step it takes:
 *   - 'source': `events` and `run` on one item become one source object per item;
 *   - 'claim': each item gets `claim`, what the run does with the event;
 *   - 'canonical': each item becomes `{ name, content, doc }`, the file to write, or
 *     `{ source_event_id, skipped }` or `{ source_event_id, failed }`, which write nothing.
 */
'use strict';

const TIMEZONE = 'Europe/Rome';
/** How a URL entered the corpus. Only the first may be published (DEC-102; DEC-024, point 3). */
const MANUAL = 'manual_url_collection';
const REGISTRY = 'registry_page';
/** Specification v2.5, Phase 1.1: `archive_after_days`; Phase 1.4: the far-future warning. */
const ARCHIVE_AFTER_DAYS = 7;
const FAR_FUTURE_DAYS = 400;
const DAY_MS = 86400000;
/** DEC-057. Phase 3.4 reads every date of a source as a repeat, but of an exhibition Facebook gives only the
 *  first and the last day (and, when it is extended, the new last one). Few dates, the first two far apart
 *  and as long as opening hours, are what such a period looks like. */
const PERIOD = { max_dates: 3, min_days_apart: 28, min_hours: 6,
  // PROVISIONAL (DEC-049, point 5), as SHOW and the days of the week: DEC-057 does not give them.
  max_days_off: 7, max_years_unsaid: 2, night_until: '06:00' };
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
/** The words of an event that comes back, and of a date by which one signs up or buys, not of a closing. A
 *  word too many costs a look at the queue; one too few makes of two dates one period. The day on which an
 *  exhibition is closed comes back too, and says nothing: CLOSED is taken out first. */
const DAY_NAME = '(?:luned|marted|mercoled|gioved|venerd|sabat|domenic)';
const COUNT = '(?:[2-9]|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici)';
const CLOSED = new RegExp(`(?:\\bchius(?:o|ura)(?<!\\bal\\s+chiuso)|\\b(?:tranne|eccetto|escluso))\\s+(?:il|ogni|tutt[ei]\\s+(?:le|i))\\s+${DAY_NAME}\\p{L}*(?:(?:(?:\\s*,|\\s+e)\\s+(?:il\\s+)?${DAY_NAME}\\p{L}*)+(?=\\s*(?:[.;!?)\\n]|$)))?|\\b${DAY_NAME}\\p{L}*\\s+chiuso\\b`, 'giu');
const COMES_BACK = new RegExp([`\\b(?:ogni|tutt[ei]\\s+(?:le|i))\\s+(?:\\d|${COUNT}\\b|i{1,3}\\b|iv\\b|prim|second|terz|quart|ultim|mese|week[\\s-]?end|${DAY_NAME})`,
  `\\b(?:(?:prim|second|terz|quart|ultim)[oaie]|i{2,3}|iv|[1-4]\\s?[ªº°])\\s+${DAY_NAME}`, '\\b(?:al|del)\\s+mese\\b', '\\b(?:mensil|settiman|cadenza\\b|replic(?:a|he)\\b|altern[aei]\\b|mercatin|mostra[\\s-]+mercato)',
  `\\bappuntamenti\\b|\\b(?:${COUNT}|doppio|(?:prim|second|terz|quart|ultim)o)\\s+appuntamento\\b`,
  '\\b(?:le|seguenti|prossime|nuove|altre)\\s+date\\b', `\\bedizioni\\s+di\\s+(?:${MONTHS.join('|')})`,
  `\\b${COUNT}\\s+(?:date\\b|incontr|lezion|giornat|serat|spettacol|edizion|${DAY_NAME})`].join('|'), 'i');
/** What makes an exhibition of a period (DEC-057), and the days of the week on which one says it is open: on
 *  the others the page would be wrong. A day of the week with its date is a day; one written short counts
 *  before another one or before its hours, since «mar» is a month too. */
const SHOW = /\b(?:mostr[ae]|esposizion[ei]|exhibitions?)\b/i;
const SHORT_DAY = '(?:lun|mar|mer|gio|ven|sab|dom)\\b';
const HOUR = '(?:ore\\s+|h\\.?\\s*)?\\d{1,2}(?:[.:]\\d\\d)?';
const OPEN_ON = new RegExp(`\\b(?:${SHORT_DAY}\\.?(?=\\s*(?:[-–—,/]|(?:e|al?)\\s)\\s*${SHORT_DAY}|\\s*(?::\\s*)?(?:(?:dalle\\s+)?${HOUR}\\s*[-–—]\\s*\\d|dalle\\s+${HOUR}\\s*alle\\b))|(?:(?:luned|marted|mercoled|gioved|venerd)[iì]|sabat[oi]\\b|domenic(?:a|he)\\b)(?!\\s+\\d{1,2}[°º]?(?:\\s+(?:${MONTHS.join('|')})|/(?:1[0-2]|0?[1-9])(?!\\d)))|week[\\s-]?end|festiv[io]\\b|ferial[ei]\\b|(?:mon|tues|wednes|thurs|fri|satur|sun)days?\\b)`, 'i');
const EXTENDED = /prorog|prolung|estes|posticip|nuova\s+(?:data\s+di\s+)?chiusura/i;
const SIGN_UP = /(?:iscri|prevend|prenot|bigliett|scont|promozion|offert|candidat|domand|adesion)[^.!?\n]{0,40}$/i;
const DAY_WORDS = ['(?:primo|uno)', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove',
  'venti', 'ventuno', 'ventidue', 'ventitr[eé]', 'ventiquattro', 'venticinque', 'ventisei', 'ventisette', 'ventotto', 'ventinove', 'trenta', 'trentuno'];
/** Midnight written as an hour, not as the end of one: «a mezzanotte», «ore 24», «00:00», but not «dalle 21 alle 24» nor
 *  «fino a mezzanotte». Facebook gives an event without an hour the one of midnight (PROVISIONAL, CONTRATTI.md section 7 C). */
const RANGE = '(?:(?:dalle|ore) \\d{1,2}(?:[:.,]\\d\\d)?|\\d[:.]\\d\\d) ?(?:[-–—]|a(?:lle)?(?: ore)?) ?';
const MIDNIGHT = new RegExp(`(?<!${RANGE}|\\b(?:fino|sino|entro) (?:(?:a|alle|alla|le|la) )?(?:ore )?)(?:mezzanotte|\\bmidnight\\b|(?<![\\d:.,])(?:24|00?):00(?!\\d)|(?<=\\b(?:d?alle|ore) )(?:24|00?)(?:[.,]00)?(?![:.,]?\\d))`, 'i');
const writesMidnight = (source) => MIDNIGHT.test(written(source).replace(/\s+/g, ' ')); // one space: no text makes the search slow
/** `gazetteer.json → reject_reasons`, `no_description`. */
const MIN_DESCRIPTION = 40;
/** `gazetteer.json → reject_reasons`: the codes that stop a publication and the ones that only flag
 *  (a test compares the two lists). DOUBT is the one of an event a person has to look at. */
const BLOCKING = new Set(['outside_rome', 'centroid_detected', 'place_type_city', 'name_coord_mismatch', 'country_code_missing', 'venue_unresolved',
  'ambiguous_alias', 'zone_not_published', 'zone_not_in_list', 'ai_disagreement', 'zone_unknown', 'date_unparseable', 'no_description', 'not_an_event',
  'commercial_routine', 'editorial_uncertain']);
const FLAGGING = new Set(['no_image', 'duplicate_suspected']);
const DOUBT = 'editorial_uncertain';
const BY_CLASS = new Map([['promotion', 'not_an_event'], ['commercial_routine', 'commercial_routine'], ['local_interest', null]]);
/** The states a source brings back by itself (Phases 6.1, 6.2). Any other, a removal asked by a person
 *  included (DEC-102), is not undone here. */
const REVERSIBLE = ['cancelled_at_source', 'archived', 'ended'];
const CONTENT_ID = /^qn:roma:evt:facebook:(\d+)(-series)?$/;
const ISO_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/;

const text = (v) => (typeof v === 'string' && v.trim() !== '' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : null);
const number = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const object = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {});

/** A UTC instant, or null. An impossible date (30 February) is refused, never moved to another day. */
function instant(value) {
  const m = typeof value === 'string' ? ISO_INSTANT.exec(value.trim()) : null;
  if (!m) return null;
  const [y, mo, d, h, mi, s] = [1, 2, 3, 4, 5, 6].map((i) => Number(m[i] || 0));
  const days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  if (mo < 1 || mo > 12 || d < 1 || d > days || h > 23 || mi > 59 || s > 59) return null;
  const t = Date.parse(value.trim());
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** The address of a page as a key: no scheme, no host variant, no `/events`, no query. A page without
 *  a name of its own is its id, as in `page_id`. */
function pageKey(url) {
  const m = /^https?:\/\/(?:[a-z0-9-]+\.)?facebook\.com\/([^?#]*)(\?[^#]*)?/i.exec(String(url || '').trim());
  if (!m) return null;
  if (/^profile\.php\/?$/i.test(m[1])) return (/[?&]id=(\d+)/.exec(m[2] || '') || [])[1] || null;
  const path = m[1].replace(/\/+$/, '').replace(/\/(events|upcoming_hosted_events)$/i, '').replace(/^\/+/, '');
  return path === '' ? null : path.toLowerCase();
}

/** The registry row of an event: the page that was read, or else its organiser. */
function registryId(input, organizers, pages) {
  const byKey = new Map();
  for (const p of Array.isArray(pages) ? pages : []) {
    const key = pageKey(p && p.url);
    if (key && text(p.registro_id)) byKey.set(key, p.registro_id);
  }
  for (const o of [{ url: input }, ...organizers]) {
    const hit = byKey.get(pageKey(o.url)) || (o.page_id && byKey.get(String(o.page_id).toLowerCase()));
    if (hit) return hit;
  }
  return null;
}

/** Phase 1.3: one Apify item → the internal source object. What the specification does not name
 *  stays under `extra`, outside the hashed fields. */
function sourceObject(raw, run) {
  const e = object(raw);
  const loc = object(e.location);
  const tickets = object(e.ticketsInfo);
  const organizers = (Array.isArray(e.organizators) ? e.organizators : []).map(object)
    .map((o) => ({ page_id: text(o.id), name: text(o.name), url: text(o.url) }));
  const hostedBy = text(e.organizedBy);
  const children = (Array.isArray(e.childEvents) ? e.childEvents : []).map(object)
    .map((c) => ({ id: text(c.id), start_at_utc: instant(c.utcStartDate), end_at_utc: instant(c.utcEndDate) }));
  const source = {
    source_event_id: typeof e.id === 'string' ? e.id.trim().slice(0, 40) : Number.isSafeInteger(e.id) ? String(e.id) : null, // DEC-027; a text is no id, and no report keeps it whole
    source_url: text(e.url),
    source_name: 'Facebook',
    event_name: text(e.name),
    source_description: text(e.description),
    start_at_utc: instant(e.utcStartDate),
    end_at_utc: null, // the source has none (Phase 3.3): parse-duration.js derives it
    duration_raw: e.duration === undefined ? null : e.duration,
    is_online_source_flag: e.isOnline === true,
    is_cancelled_source_flag: e.isCanceled === true,
    location: {
      name: text(loc.name), address: text(loc.streetAddress) || text(e.address), city: text(loc.city),
      country_code: text(loc.countryCode), latitude: number(loc.latitude), longitude: number(loc.longitude),
    },
    organizer: { name: (organizers[0] && organizers[0].name) || (hostedBy && hostedBy.replace(/^Event by /, '')) || null },
    source_image_url: text(e.imageUrl),
    cost_raw: text(tickets.price),
    booking_url_raw: text(tickets.buyUrl),
    retrieved_at: run.retrieved_at,
    extra: {
      location_id: text(loc.id), place_type: text(loc.placeType), organizers, input_url: text(e.inputUrl),
      registro_id: registryId(e.inputUrl, organizers, run.pages),
      has_child_events: e.hasChildEvents === true || children.length > 0,
      event_frequency: text(e.eventFrequency), child_events: children, image_caption: text(e.imageCaption),
    },
  };
  source.extra.dates = datesOf(source); // for the models too: they read the dates as the file has them
  return source;
}

/** What the common geography node (geo-resolve.js) reads: the place under Apify's own names. The square
 *  brackets of a request are ours (prompts/EVENT_MARKS.md): those of the source become round. */
function geoInput(raw) {
  const e = object(raw);
  const round = (v) => (typeof v === 'string' ? v.replace(/[[［]/g, '(').replace(/[\]］]/g, ')') : v);
  const place = Object.fromEntries(Object.entries(object(e.location)).map(([k, v]) => [k, round(v)]));
  return { name: round(text(e.name)), description: round(text(e.description)), location: place, address: round(text(e.address)), isOnline: e.isOnline === true };
}

/** The run the events come from. How they were found is never assumed. */
function runOf(value) {
  const run = object(value);
  if (run.discovery_strategy !== MANUAL && run.discovery_strategy !== REGISTRY) {
    throw new Error(`run.discovery_strategy: ${MANUAL} or ${REGISTRY} required`);
  }
  const retrieved = instant(run.retrieved_at);
  if (!retrieved) throw new Error('run.retrieved_at: a UTC instant required');
  const collected = run.collected_at === undefined || run.collected_at === null ? null : instant(run.collected_at);
  if (run.collected_at && !collected) throw new Error('run.collected_at: a UTC instant required');
  return {
    discovery_strategy: run.discovery_strategy, retrieved_at: retrieved, collected_at: collected,
    original: text(run.original), pages: Array.isArray(run.pages) ? run.pages : [],
  };
}

/** The ids the event may be known by: its own and, for a series, the one of each date. */
function identities(source) {
  const dates = (object(source.extra).child_events || []).map((c) => c.id);
  return [...new Set([source.source_event_id, ...dates])].filter((id) => /^\d+$/.test(String(id)));
}
const fileName = (id) => `roma__evt__facebook__${id}.json`;

/** The owner collects the address of an event (DEC-102; DEC-024, point 3): its own, or the one of a date.
 *  When one of the rows of `source` was read from it, that is the address of the event. */
function withOwnAddress(source, rows = [source]) {
  const id = rows.map((r) => (/^https?:\/\/(?:[a-z-]+\.)*facebook\.com\/events\/(?:[^?#]*\/)?(\d+)\/?(?:[?#]|$)/i.exec(String(r.extra.input_url)) || [])[1])
    .find((x) => identities(source).includes(x));
  return Object.assign(source, { own_address: id !== undefined }, id && { source_url: `https://www.facebook.com/events/${id}/` });
}

/** One event for each series: rows with a date in common are one series read more than once. The row
 *  that says a date is cancelled stays, then the one with more dates, and it takes what only the others
 *  say: their dates, by whose ids the series may already have a file, and which are off. In one reading
 *  a cancellation wins, and what a row says of its own date wins over the lists. Which of the rows with
 *  the same id stays is the rule of dedupe-source-events.js. */
function oneRowPerSeries(sources, report) {
  let groups = [];
  for (const s of sources) {
    const id = s.source_event_id;
    const keys = id ? [`row ${id}`, ...(s.extra.has_child_events ? identities(s) : [])] : []; // no id, no event (DEC-027)
    const near = groups.filter((g) => keys.some((k) => g.keys.has(k)));
    const all = { rows: [...near.flatMap((g) => g.rows), s], keys: new Set([...near.flatMap((g) => [...g.keys]), ...keys]) };
    groups = near.length ? groups.flatMap((g) => (g === near[0] ? [all] : near.includes(g) ? [] : [g])) : [...groups, all];
  }
  const weight = (s) => (s.is_cancelled_source_flag ? 1000 : 0) + s.extra.child_events.length;
  return groups.flatMap(({ rows }) => {
    if (rows.length === 1) return rows;
    const { source_event_id: kept } = rows.reduce((a, b) => (weight(b) > weight(a) ? b : a));
    const off = new Set(rows.filter((s) => s.is_cancelled_source_flag).map((s) => s.source_event_id));
    const listed = rows.flatMap((s) => s.extra.child_events);
    const own = (s) => ({ id: s.source_event_id, start_at_utc: s.start_at_utc, is_cancelled: off.has(s.source_event_id),
      end_at_utc: (listed.find((d) => d.id === s.source_event_id && d.start_at_utc === s.start_at_utc && d.end_at_utc) || {}).end_at_utc || null });
    for (const s of rows) if (s.source_event_id !== kept) report.same_series.push({ kept, dropped: s.source_event_id });
    return rows.filter((s) => s.source_event_id === kept).map((s) => {
      const dates = new Map([...listed, ...rows.map(own), own(s)].map((d) => [d.id || d.start_at_utc, d]));
      const series = rows.some((x) => x.extra.has_child_events) ? { has_child_events: true, child_events: [...dates.values()] } : {};
      const one = Object.assign({}, s, { is_cancelled_source_flag: off.has(kept), extra: Object.assign({}, s.extra, series) });
      one.extra.dates = datesOf(one);
      return withOwnAddress(one, [s, ...rows]); // the owner's, whichever row stays
    });
  });
}

/** Stage 'source'. Apify gives a page it could not read as a row with `error`: it is counted apart
 *  from an event whose start does not parse (Phase 1.4) and from one without a name or an address
 *  (Phase 5.1) or without an id (DEC-027), and none of them is an event. */
function sourceEvents(events, runValue) {
  if (!Array.isArray(events)) throw new Error('events: the array of an Apify dataset required');
  const run = runOf(runValue);
  const report = { returned: events.length, page_errors: [], start_unparseable: [], name_or_url_missing: [], id_missing: [], same_series: [], sources: 0 };
  const read = [];
  for (const e of events) {
    if (object(e).error) {
      report.page_errors.push({ input: text(e.input) || text(e.inputUrl), error: String(e.error).slice(0, 80) });
      continue;
    }
    const s = sourceObject(e, run);
    if (!s.source_event_id) report.id_missing.push(s.source_url);
    else if (s.start_at_utc === null) report.start_unparseable.push(text(s.source_event_id));
    else if (!s.event_name || !s.source_url) report.name_or_url_missing.push(text(s.source_event_id));
    else read.push(withOwnAddress(Object.assign(s, { geo_input: geoInput(e) })));
  }
  const sources = oneRowPerSeries(read, report).map((s) => Object.assign(s, { file_names: identities(s).map(fileName) }));
  report.sources = sources.length;
  return { sources, run, report };
}

/** Phase 3.4: the dates of a series, sorted, one per start. The cancelled flag speaks of the date
 *  Facebook shows (T38), one for each row read, so what `old`, the dates already on file, says of the
 *  others stays. A date to come that the source no longer lists is `moved`: it is kept and no longer
 *  counts. */
function occurrencesOf(source, ownEnd, old, now) {
  const x = object(source.extra);
  if (!x.has_child_events) return null;
  const byStart = new Map();
  for (const c of [{ start_at_utc: source.start_at_utc, end_at_utc: ownEnd }, ...(x.child_events || [])]) {
    if (!c.start_at_utc) continue;
    const end = c.end_at_utc && c.end_at_utc >= c.start_at_utc ? c.end_at_utc : null;
    const seen = byStart.get(c.start_at_utc);
    if (!seen) byStart.set(c.start_at_utc, { start_at_utc: c.start_at_utc, end_at_utc: end, status: 'scheduled' });
    else if (seen.end_at_utc === null || seen.end_at_utc === seen.start_at_utc) seen.end_at_utc = end || seen.end_at_utc;
  }
  for (const o of Array.isArray(old) ? old.map(object) : []) {
    const start = instant(o.start_at_utc);
    if (!start) continue;
    const toCome = o.status === 'scheduled' && Date.parse(start) >= Date.parse(now);
    if (!byStart.has(start)) byStart.set(start, { start_at_utc: start, end_at_utc: instant(o.end_at_utc), status: toCome ? 'moved' : o.status });
    else if (o.status === 'cancelled') byStart.get(start).status = 'cancelled';
  }
  const said = [{ start_at_utc: source.start_at_utc, is_cancelled: source.is_cancelled_source_flag === true }, ...(x.child_events || [])];
  for (const off of [false, true]) for (const c of said) if (c.is_cancelled === off) byStart.get(c.start_at_utc).status = off ? 'cancelled' : 'scheduled';
  return [...byStart.values()].sort((a, b) => (a.start_at_utc < b.start_at_utc ? -1 : 1));
}

/** The announcement, name and text. */
const written = (source) => `${source.event_name || ''}\n${source.source_description || ''}`;

/** The periods the announcement writes, `opens` and `closes`, each a day with the month and the year it has: «dal 14
 *  settembre al 7 marzo», «14/9/2026 - 7/3/2027», «fino al 7 marzo», «prorogata al 7 marzo». */
function writtenPeriods(source) {
  const day = `(?:(?:${['luned', 'marted', 'mercoled', 'gioved', 'venerd'].map((d) => `${d}[iì]`).join('|')}|sabato|domenica)\\s+)?(?:0?[1-9]|[12]\\d|3[01])[°º]?`;
  const month = `(?:\\s+(?:${MONTHS.join('|')})|[/.](?:1[0-2]|0?[1-9])(?!\\d))`;
  const year = '(?:(?:\\s+|[/.])20\\d\\d)?';
  const to = "a(?:l(?:l['’])?)?\\s*";
  const said = new RegExp(`(?:da(?:l(?:l['’])?)?\\s*(${day}(?:${month}${year})?),?\\s+(?:(?:fino|sino)\\s+)?${to}|(?<!\\d)(${day}${month}${year})\\s*[-–—]\\s*|(?:fino|sino|prorogat[aoie])\\s+${to})(${day}${month}${year})(?!\\d)`, 'gi');
  const all = written(source);
  const parts = (s) => { const [d, m, y] = s.toLowerCase().replace(/^\D+/, '').split(/[°º]?[\s/.]+/); return { d: parseInt(d, 10), m: m && (MONTHS.indexOf(m) + 1 || Number(m)), y: y && Number(y) }; };
  return [...all.matchAll(said)].filter((m) => !SIGN_UP.test(all.slice(0, m.index))).map(([, from, dashed, last]) => {
    const closes = parts(last);
    const opens = from || dashed ? parts(from || dashed) : null;
    return { closes, opens: opens && !opens.m ? Object.assign(opens, { m: closes.m, y: closes.y }) : opens };
  });
}
const isDay = ({ d, m, y }, iso) => { const [Y, M, D] = iso.split('-').map(Number); return D === d && M === m && (!y || Y === y); };
/** How many days a written day is from another; without its year, from the nearest one. */
const daysOff = ({ d, m, y }, iso) => Math.min(...(y ? [y] : [-1, 0, 1].map((n) => Number(iso.slice(0, 4)) + n)).map((Y) => Math.abs(Date.UTC(Y, m - 1, d) - Date.parse(iso)) / DAY_MS));

/** Whether the text writes this day, with its month: «15 novembre», «15 e 29 novembre», «15/11»,
 *  «15-11-2026», «2026-11-15», «quindici novembre». */
function writes(all, day) {
  const [, m, d] = day.split('-').map(Number);
  const other = `\\s*(?:[,/–-]|\\bed?\\b)\\s*(?:${DAY_NAME}\\p{L}*\\s+)?(?:\\d{1,2}[°º]?|(?:${DAY_WORDS.join('|')})(?!\\p{L}))`;
  const name = `(?:${other}){0,6}\\s+(?:${MONTHS[m - 1]}|${MONTHS[m - 1].slice(0, 3)}(?!\\p{L}))`;
  return new RegExp(`(?<![\\d\\p{L}])(?:(?:0?${d}[°º]?|${DAY_WORDS[d - 1]})${name}|0?${d}(?:[/.]0?${m}(?!\\d)|-0?${m}-(?:20)?\\d\\d(?!\\d))|20\\d\\d-0?${m}-0?${d}(?!\\d))`, 'iu').test(all);
}

/** What the dates of the source are: `repeats`, as Phase 3.4 reads them; a `period`, when the announcement
 *  of an exhibition says it, opens it on the first date and closes it on the last; `unclear`, when they only
 *  look like one, when the announcement also speaks of an event that comes back or of the days of the week on
 *  which it is open, or when one of the dates is cancelled. Of three dates the one in the middle is the old
 *  closing: written without a word of an extension, it is a repeat. A last date that ends in the night closes
 *  on the day before; one without a duration ends when it starts (Phase 3.3): that is no closing to write as
 *  exact. */
function datesOf(source, ownEnd = null) {
  const dates = (source.start_at_utc && occurrencesOf(source, ownEnd, null, 0)) || [];
  const day = (o) => rome(o.start_at_utc).date;
  if (dates.length < 2 || dates.length > PERIOD.max_dates || (Date.parse(day(dates[1])) - Date.parse(day(dates[0]))) / DAY_MS < PERIOD.min_days_apart) return { reading: 'repeats' };
  const long = dates.map((o) => Date.parse(o.end_at_utc) - Date.parse(o.start_at_utc) >= PERIOD.min_hours * 3600000);
  const last = dates[dates.length - 1];
  const all = written(source);
  const said = writtenPeriods(source);
  const closesOn = (days) => said.length > 0 && said.every(({ closes }) => days.some((iso) => isDay(closes, iso)));
  const end = last.end_at_utc ? rome(last.end_at_utc).date : day(last);
  const before = last.end_at_utc && rome(last.end_at_utc).time < PERIOD.night_until ? new Date(Date.parse(end) - DAY_MS).toISOString().slice(0, 10) : end;
  const closes = closesOn([end, before]);
  const opens = said.every((p) => !p.opens || daysOff(p.opens, day(dates[0])) <= PERIOD.max_days_off);
  const dated = said.some((p) => p.closes.y) || day(last) <= Number(day(dates[0]).slice(0, 4)) + PERIOD.max_years_unsaid + day(dates[0]).slice(4);
  const open = all.replace(CLOSED, ' ');
  const comesBack = COMES_BACK.test(open) || OPEN_ON.test(open) || (dates.length === 3 && writes(all, day(dates[1])) && !EXTENDED.test(all));
  if (SHOW.test(all) && closes && opens && dated && last.end_at_utc > last.start_at_utc && long.some(Boolean) && !comesBack && !dates.some((o) => o.status === 'cancelled')) return { reading: 'period', start_at_utc: dates[0].start_at_utc, end_at_utc: last.end_at_utc };
  return { reading: closes || closesOn([day(last)]) || long.every(Boolean) ? 'unclear' : 'repeats' };
}

const live = (occurrences) => (occurrences || []).filter((o) => o.status === 'scheduled');

/** Phases 1.4 and 3.4: when the event is over. For a series, its last date still on. */
function effectiveEnd(source, end, occurrences) {
  const ends = live(occurrences).map((o) => o.end_at_utc || o.start_at_utc);
  return ends.length === 0 ? end || source.start_at_utc : ends.reduce((a, b) => (a > b ? a : b));
}

/** What the file already says of the dates: a doubt, or a period, the one file with the identity of a series
 *  and no series in it. A source that now lists or writes less than before does not make repeats of them: a
 *  person does, with an answer (`pilot.review`) or by taking the flag off the file. An answer holds for the
 *  dates it was given on: other dates, or a period in between, are a new question. */
const UNCLEAR = 'period_or_repeats_unclear';
const flagged = (old, flag) => [object(old.quality).review_flags].flat().includes(flag);
const wasPeriod = (old) => !old.series && /-series$/.test(old.content_id);
const dateList = (dates) => JSON.stringify((dates || []).map((o) => [Date.parse(o.start_at_utc), Date.parse(o.end_at_utc), o.status]));
const sameQuestion = (old, occurrences) => dateList(occurrences) === dateList(old.occurrences);
function inDoubt(old, occurrences) {
  const answered = [object(object(old.pilot).review).answered].flat().includes(UNCLEAR);
  return wasPeriod(old) || (answered ? !sameQuestion(old, occurrences) : flagged(old, UNCLEAR));
}
/** `pilot.review` of the file, as it is but for the answers on a question that is over. */
function reviewOf(old, occurrences) {
  const review = object(old.pilot).review;
  if (sameQuestion(old, occurrences) || !review) return {};
  const without = ['answered', 'skipped'].filter((k) => Array.isArray(review[k])).map((k) => ({ [k]: review[k].filter((code) => code !== UNCLEAR) }));
  return { review: Object.assign({}, review, ...without) };
}

/** When an event is on: a period has a start and an end, as a single event has, and no repeats. A date
 *  still listed that only the file knows to be cancelled (T38) makes it uncertain, as one the source says,
 *  and so do repeats where the file has a period or a doubt. */
function calendar(item, old, now) {
  const end = object(item.event).end_at_utc || null;
  const dates = datesOf(item, end);
  const occurrences = occurrencesOf(item, end, old.occurrences, now);
  const listed = [item, ...(object(item.extra).child_events || [])].map((d) => d.start_at_utc);
  const off = (occurrences || []).some((o) => o.status === 'cancelled' && listed.includes(o.start_at_utc));
  if (dates.reading === 'period' && !off) return { reading: dates.reading, start: dates.start_at_utc, end: dates.end_at_utc, occurrences: null };
  const reading = dates.reading === 'period' || (occurrences && inDoubt(old, occurrences)) ? 'unclear' : dates.reading;
  return { reading, start: item.start_at_utc, end, occurrences };
}

/** The file the event already has, `{}` when there is none. Anything else is not «no file»: taken as
 *  such it would give the event a new identity and lose what a person decided. A reading older than the
 *  last one the file knows, which may have changed only its lifecycle, says nothing of it. */
function previousFile(value, item) {
  if (value === undefined || value === null) return {};
  if (typeof object(value).content_id !== 'string') throw new Error('previous: not a canonical file');
  const { retrieved_at, last_seen_at } = object(value.source);
  if ([retrieved_at, last_seen_at].some((t) => Date.parse(t) > Date.parse(item.retrieved_at))) throw new Error(`${item.source_event_id}: the previous file was read later than this event`);
  return value;
}

/** Of two readings of the same instant the one that says «cancelled» wins, as in oneRowPerSeries(). */
function asCancelled(item, old) {
  if (Date.parse(object(old.source).last_seen_at) !== Date.parse(item.retrieved_at)) return item;
  const dates = Array.isArray(old.occurrences) && old.occurrences.map(object);
  const was = (start) => (dates ? dates.some((o) => o.status === 'cancelled' && instant(o.start_at_utc) === start) : object(old.lifecycle).cancelled_at_source === true);
  const child_events = (object(item.extra).child_events || []).map((c) => (was(c.start_at_utc) ? Object.assign({}, c, { is_cancelled: true }) : c));
  return Object.assign({}, item, { is_cancelled_source_flag: item.is_cancelled_source_flag || was(item.start_at_utc), extra: Object.assign({}, item.extra, { child_events }) });
}

/** Stage 'claim', Phase 2.4 steps 2 and 3: an event cancelled at source, archived or just ended
 *  costs no model call. Only 'process' goes to the models; 'cancelled_at_source' and 'inactive', a
 *  file that is off for a reason this code does not know, go straight to 'canonical', which marks the
 *  file. A series is cancelled when no date is left. */
function claim(given, now) {
  const old = previousFile(given.previous, given);
  const item = asCancelled(given, old);
  const { end, occurrences } = calendar(item, old, now);
  const until = effectiveEnd(item, end, occurrences);
  const left = live(occurrences).some((o) => Date.parse(o.end_at_utc || o.start_at_utc) >= Date.parse(now));
  let action = 'process';
  if (old.content_id !== undefined && !['active', ...REVERSIBLE].includes(object(old.lifecycle).status)) action = 'inactive';
  else if (item.is_cancelled_source_flag && !left) action = 'cancelled_at_source';
  else if (Date.parse(until) + ARCHIVE_AFTER_DAYS * DAY_MS < Date.parse(now)) action = 'archived';
  else if (Date.parse(until) < Date.parse(now)) action = 'ended';
  return { action, effective_end_utc: until };
}

/** Phase 3.3: the day and the hour in Rome of a UTC instant, never a slice of its text. */
function rome(iso) {
  if (!iso) return { date: null, time: null };
  const p = {};
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  for (const { type, value } of f.formatToParts(new Date(iso))) p[type] = value;
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

function slug(title) {
  return String(title).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
}

/** Phase 3.3; `gazetteer.json → resolution.online_events`. A ticket link is not a joining one. */
function eventMode(source) {
  const place = source.location.address || source.location.latitude !== null || source.extra.location_id;
  return !source.is_online_source_flag ? 'in_person' : place ? 'hybrid' : 'online';
}

/** The one code of `quality.reject_reason`: the first, in the order of the pipeline, that stops the
 *  event. A failed or missing verification, a missing title, an event the owner did not collect and
 *  a code the gazetteer does not know always stop it. */
function rejectReason({ item, geography, geoReject, editorial, verification, title, toApprove }) {
  const description = (item.source_description || '').replace(/\s+/g, ' ').trim();
  const placed = geography.publication_zone_id || geography.geo_level === 'city' || object(item.geo).needs_model; // not asked, so not unknown
  const codes = [
    geoReject,
    object(item.quality).reject_reason,
    description.length < MIN_DESCRIPTION ? 'no_description' : null,
    placed ? null : 'zone_unknown',
    BY_CLASS.has(editorial.editorial_class) ? BY_CLASS.get(editorial.editorial_class) : DOUBT,
    verification.reject_reason,
  ].filter(Boolean);
  const stop = codes.find((code) => BLOCKING.has(code));
  if (stop) return stop;
  if (verification.passed !== true || !title || toApprove || codes.some((code) => !FLAGGING.has(code))) return DOUBT;
  return codes[0] || (item.source_image_url ? null : 'no_image');
}

/** The codes that are not in the gazetteer: the review they ask for (DOUBT) says them by name (DEC-053). */
const unforeseen = ({ item, geoReject, verification }) => [geoReject, object(item.quality).reject_reason, verification.reject_reason].filter((code) => code && !BLOCKING.has(code) && !FLAGGING.has(code));

/** The id of an event without a file. Of a series (DEC-058) it is the one of its first date, because the one
 *  Facebook gives is that of the date it shows, and changes with it. Of two dates at one hour the order of the
 *  list says nothing. */
function firstDateId({ source_event_id: id, start_at_utc: start, extra }) {
  const dates = [{ id, start_at_utc: start }, ...(object(extra).child_events || []).filter((c) => c.id !== id)];
  const [first] = dates.filter((d) => /^\d+$/.test(d.id) && d.start_at_utc).map((d) => `${d.start_at_utc} ${d.id}`).sort();
  return first ? first.split(' ')[1] : id;
}

/** The identity the event keeps (Phase 2.1): the one of its file, when it has one. */
function identity(item, isSeries, old) {
  const id = item.source_event_id;
  if (typeof id !== 'string' || !/^\d+$/.test(id)) throw new Error(`source_event_id: a Facebook event id required, not ${String(JSON.stringify(id)).slice(0, 40)}`);
  const key = firstDateId(item);
  if (old.content_id === undefined) return { key, content_id: `qn:roma:evt:facebook:${key}${isSeries ? '-series' : ''}` };
  const m = CONTENT_ID.exec(old.content_id);
  if (!m || !identities(item).includes(m[1])) throw new Error(`${id}: the previous file is of ${old.content_id}`);
  return { key: m[1], content_id: old.content_id, changed: Boolean(m[2]) !== isSeries };
}

/** Phase 3.1: `image_removed` is a person's decision, and it holds for whatever image comes next. Two
 *  addresses with one path are one image (DEC-056). */
function mediaOf(item, old) {
  const kept = object((Array.isArray(old.media) ? old.media : [])[0]);
  const removed = kept.image_removed === true || kept.copyright_status === 'do_not_use';
  if (!item.source_image_url) return removed ? [Object.assign({}, kept, { image_removed: true })] : [];
  const path = (url) => String(url || '').replace(/^https?:\/\/[^/?#]*|[?#].*$/gi, '');
  const same = path(kept.source_image_url) === path(item.source_image_url);
  const file = same ? kept : {};
  return [{
    source_image_url: item.source_image_url, image_local_path: file.image_local_path || null, image_fetched_at: file.image_fetched_at || null, image_removed: removed,
    image_credit: item.organizer.name, mime_type: file.mime_type || null, copyright_status: ((same || removed) && kept.copyright_status) || 'to_verify',
  }];
}

/** Phase 6.1, T31: an event cancelled at source changes only the lifecycle of the file it has, and
 *  gets none if it has none. A file off for another reason stays off, for a person to look at: the
 *  fusion, which withdraws a review it asked for, has no part in this one. The review says its reason
 *  (DEC-053; the two flags are PROVISIONAL, DEC-049, point 5). */
function markedFile(item, now, old, id, occurrences, action) {
  if (old.content_id === undefined) return null;
  const cancelled = action === 'cancelled_at_source';
  const doc = Object.assign({}, old, {
    source: Object.assign({}, old.source, { last_seen_at: item.retrieved_at }),
    quality: Object.assign({}, old.quality, { requires_review: true, review_flags: [...new Set([...(object(old.quality).review_flags || []), cancelled ? 'cancelled_at_source' : 'still_at_source'])] }),
    workflow: Object.assign({}, old.workflow, { updated_at: now }),
  }, cancelled ? {
    series: old.series && Object.assign({}, old.series, { next_occurrence: null }), occurrences: (old.series && occurrences) || old.occurrences,
    lifecycle: Object.assign({}, old.lifecycle, { status: 'cancelled_at_source', cancelled_at_source: true }),
  } : {}, object(old.pilot).merge_review ? { pilot: Object.assign({}, old.pilot, { merge_review: undefined }) } : {});
  return { name: fileName(id.key), doc };
}

/** A verification counts for what it was asked about (event-review.js, `verifiedRecord`): the title, the
 *  dates, the place and the page of this file. A person's zone needs no model to confirm it. */
function sameRecord(of, file) {
  const o = object(of);
  const dates = Array.isArray(o.dates) ? o.dates : [];
  return ['title', 'venue', 'address'].every((k) => (o[k] || null) === (file[k] || null))
    && (file.human || (o.publication_zone_id || null) === (file.publication_zone_id || null))
    && (file.day === null || dates.includes(file.day)) && (o.end || null) === file.lastDay;
}

/** CONTRATTI.md section 7: what the source gives is the event's own again, and the fusion has no older
 *  value to put back over it, nor a review of its own to withdraw. A field that only a copy gave stays,
 *  with where it comes from, for the next fusion to judge; some of a place only if it is the `same`, and
 *  then the zone, resolved for the place that was `read`, has the mark of the fusion. */
function sinceFusion(event, pilot, read, same) {
  const given = Object.entries(object(pilot.derived)).filter(([p]) => event[p.slice(6)] === null && (same || !(p.slice(6) in read)));
  const from = Object.entries(object(pilot.filled_from)).filter(([p]) => p === 'pilot.lead_url' || given.some(([k]) => k === p));
  const kept = (entries) => (entries.length ? Object.fromEntries(entries) : undefined);
  return {
    event: Object.assign({}, event, ...given.map(([p, v]) => ({ [p.slice(6)]: v }))),
    pilot: { merge_review: undefined, native: kept(given.map(([p]) => [p, null])), derived: kept(given), filled_from: kept(from),
      geo_recompute: given.some(([p]) => p.slice(6) in read) ? read : undefined },
  };
}

/** The codes that say the place is another one, not that it was not found. */
const CONTRADICTS = ['outside_rome', 'name_coord_mismatch'];
const GEOGRAPHY = ['municipality_code', 'municipality_candidates', 'publication_zone_id', 'neighbourhood_id', 'geo_level', 'geo_basis',
  'geo_verification_status', 'geo_conflict', 'human_verified_at', 'human_verified_by', 'geo_logic_revision'];
const UNDETERMINED = 'municipality_undetermined'; // DEC-054: it goes with `municipality_candidates`

/** An event read from another address, a page's for one, waits for the owner whatever the run says of itself. */
const foundAs = (item, run) => (run.discovery_strategy !== MANUAL || item.own_address === true ? run : Object.assign({}, run, { discovery_strategy: REGISTRY, collected_at: null }));

/** Stage 'canonical', Part III. `item` is a source object with `event`, `source.source_hash`,
 *  `geography` and `geo.reject_reason` (geo-resolve.js), `editorial`, `article`, `verification` and
 *  `workflow`; `previous` is the file already on Drive, when there is one. Null when there is no file
 *  to write. */
function canonicalEvent(given, runValue, now, previous, zoneNames = []) {
  const run = foundAs(given, runOf(runValue));
  const old = previousFile(previous, given);
  const item = asCancelled(given, old);
  const before = { source: object(old.source), geography: object(old.geography), pilot: object(old.pilot), event: object(old.event) };
  const id = identity(item, Boolean(object(item.extra).has_child_events), old);
  const own = object(item.event);
  if (!item.start_at_utc || !own.end_at_utc || !own.date_precision) throw new Error(`${id.key}: start or end not computed`);
  if (!item.event_name || !item.source_url) throw new Error(`${id.key}: name or address of the event missing`);
  const { reading, start: startsAt, end, occurrences } = calendar(item, old, now);
  const precision = reading === 'period' ? 'exact' : own.date_precision;
  const { action, effective_end_utc: until } = claim(Object.assign({}, item, { previous }), now);
  if (action === 'cancelled_at_source' || action === 'inactive') return markedFile(item, now, old, id, occurrences, action);
  // An event that turns into a series, or a series into an event, is not regulated: it stops.
  if (id.changed) throw new Error(`${id.key}: ${old.content_id} is now ${object(item.extra).has_child_events ? 'a series' : 'a single event'}, and its identity cannot change`);
  if (action !== 'process') throw new Error(`${id.key}: ended on ${until}`);
  // What a provider did not say is not «no», and no title for a source that had one is no news: the file
  // made when it answered stays as it is.
  const silent = object(item.review).no_answer || [];
  // The hash holds neither the other dates of a series nor an end; the hour a copy corrected is the fusion's.
  const was = (k) => (`event.${k}` in object(before.pilot.native) ? before.pilot.native[`event.${k}`] : before.event[k]);
  const when = (dates, from, to) => (Array.isArray(dates) ? dateList(dates) : JSON.stringify([Date.parse(from), Date.parse(to)]));
  const sameDates = when(occurrences, startsAt, end) === when(old.occurrences, was('start_at_utc'), was('end_at_utc'));
  const unchanged = sameDates && before.source.source_hash === object(item.source).source_hash;
  if (old.content_id && silent.length) throw new Error(`${id.key}: no answer for ${silent.join(', ')}, the file it has stays${unchanged ? '' : ', but its source has changed'}`);
  if (unchanged && text(object(old.article).title) && object(item.review).title === null) throw new Error(`${id.key}: an empty title for the same source, the file it has stays`);
  // How and when the URL entered the corpus go together. The owner's collection stays one when the
  // file says it was not to approve: the files written before `da_approvare` do not prove it.
  const kept = before.source.discovery_strategy === MANUAL ? before.pilot.da_approvare === false : before.source.discovery_strategy === run.discovery_strategy;
  const mine = kept ? before.source : run;
  const strategy = mine.discovery_strategy;
  const collectedAt = mine.collected_at || (strategy === run.discovery_strategy ? run.collected_at : null) || null;
  // The address the owner collected stays while its date is one of the event's: a date shown alone has a file of its own.
  const keepsAddress = strategy === MANUAL && item.own_address !== true && identities(item).some((x) => String(before.source.url).includes(`/events/${x}/`));
  // A person's zone wins over every recomputation, and a different answer is recorded beside it: no
  // answer is not a different one (gazetteer.json, precedence_note).
  const computed = object(item.geography);
  const human = before.geography.geo_verification_status === 'human_verified';
  const geo = object(item.geo);
  // «Not yet» is not «unknown»: the event waits for the model, unless its date or its class stops it.
  if (geo.needs_model && !human && !object(item.quality).reject_reason && !BY_CLASS.get(object(item.editorial).editorial_class)) throw new Error(`${id.key}: the geography still waits for the model`);
  const computedReject = item.geo ? geo.reject_reason : 'zone_unknown';
  const geoReject = human ? null : computedReject;
  const geography = human ? Object.assign({}, before.geography, {
    geo_conflict: CONTRADICTS.includes(computedReject) || Boolean(computed.publication_zone_id && computed.publication_zone_id !== before.geography.publication_zone_id),
  }) : computed;
  const editorial = object(item.editorial);
  const article = object(item.article);
  const title = text(article.title);
  const placed = Boolean(geography.publication_zone_id || geography.municipality_code || (geography.municipality_candidates || []).length);
  const isRome = typeof geography.is_rome === 'boolean' ? geography.is_rome : geoReject === 'outside_rome' ? false : placed || null;
  const next = reading === 'repeats' && live(occurrences).find((o) => Date.parse(o.start_at_utc) >= Date.parse(now));
  const answer = object(item.verification);
  const stale = (answer.checks || answer.passed === true) && !sameRecord(answer.of, { title, venue: item.location.name, address: item.location.address, publication_zone_id: geography.publication_zone_id, human,
    day: next ? next.start_at_utc : reading === 'unclear' ? null : startsAt, lastDay: reading === 'period' ? end : null });
  const verification = stale ? Object.assign({}, answer, { passed: false, flags: ['second_verification_of_another_record', ...(answer.flags || [])] }) : answer;
  const toApprove = strategy !== MANUAL;
  const reject = rejectReason({ item, geography, geoReject, editorial, verification, title, toApprove });
  const aiZone = String(geo.ai_zone || '').split(' | ').filter((n) => zoneNames.includes(n)).join(' | ') || null; // a model's free text is not kept
  const start = rome(startsAt);
  // The place a person saw when setting the zone stays with it, while the source says no other one, nor that it is online.
  const read = { venue: item.location.name, address: item.location.address, latitude: item.location.latitude, longitude: item.location.longitude };
  const same = eventMode(item) !== 'online' && Object.entries(read).every(([k, v]) => v === null || v === before.event[k]);
  const at = human && same ? before.event : read;
  const { event, pilot } = sinceFusion({
    start_at_utc: startsAt, end_at_utc: end, effective_end_utc: until, date_precision: precision, timezone: TIMEZONE,
    local_date: start.date, local_start_time: start.time, local_end_time: precision === 'exact' ? rome(end).time : null,
    event_mode: eventMode(item), venue: at.venue, address: at.address, latitude: at.latitude, longitude: at.longitude,
    cost_type: 'unknown', price_text: item.cost_raw, booking_url: item.booking_url_raw, organizer_name: item.organizer.name,
  }, before.pilot, read, same);
  const warnings = [...(item.cost_raw ? [] : ['unknown_cost']), ...(Array.isArray(geo.warnings) ? geo.warnings : []).filter((w) => w !== UNDETERMINED),
    ...((geography.municipality_candidates || []).length ? [UNDETERMINED] : []), // of the zone on the file, which may be a person's
    ...(Date.parse(startsAt) > Date.parse(now) + FAR_FUTURE_DAYS * DAY_MS ? ['implausible_far_future_date'] : [])];
  const flags = [...new Set([...unforeseen({ item, geoReject, verification }), ...(verification.checks ? [] : ['second_verification_missing']),
    ...(Array.isArray(verification.flags) ? verification.flags : []), ...(title ? [] : ['title_missing']), ...(reading === 'unclear' ? [UNCLEAR] : []),
    ...(rome(next ? next.start_at_utc : startsAt).time === '00:00' && !writesMidnight(item) ? ['start_time_unknown'] : []), ...(toApprove ? ['owner_url_required'] : []),
    ...(REVERSIBLE.includes(object(old.lifecycle).status) ? ['reactivated'] : []),
    ...(item.is_cancelled_source_flag ? ['occurrence_cancelled'] : []), ...(geography.geo_conflict === true ? ['geo_conflict'] : [])])];
  const missing = [['article.title', title], ['article.excerpt', article.excerpt], ['article.content_html', article.content_html],
    ['source.collected_at', collectedAt], ['editorial.editorial_class', editorial.editorial_class]]
    .filter(([, v]) => !v).map(([k]) => k);
  const work = object(item.workflow);
  const doc = {
    schema_version: '2.0',
    content_id: id.content_id,
    content_type: editorial.content_type || 'event',
    stream: 'events',
    article: { title, slug: title && slug(title), excerpt: text(article.excerpt), content_html: text(article.content_html) },
    event,
    series: occurrences && {
      is_series: true, frequency: item.extra.event_frequency, source_event_id: id.key, occurrence_count: occurrences.length,
      first_start_at_utc: occurrences[0].start_at_utc, last_start_at_utc: occurrences[occurrences.length - 1].start_at_utc,
      next_occurrence: next ? next.start_at_utc : null,
    },
    occurrences,
    source: {
      type: 'facebook_event', external_id: id.key, name: item.source_name, url: keepsAddress ? before.source.url : item.source_url,
      discovery_strategy: strategy, collected_at: collectedAt, retrieved_at: item.retrieved_at,
      first_seen_at: before.source.first_seen_at || item.retrieved_at, last_seen_at: item.retrieved_at,
      source_hash: object(item.source).source_hash || null, source_status: 'reachable', original_description: item.source_description,
    },
    geography: Object.assign({ is_rome: isRome, city_slug: 'roma' }, ...GEOGRAPHY.map((k) => ({ [k]: geography[k] === undefined || geography[k] === '' ? null : geography[k] }))),
    editorial: { editorial_class: editorial.editorial_class || null, editorial_basis: editorial.editorial_basis || null },
    topics: ['local-events'],
    media: mediaOf(item, old),
    quality: {
      requires_review: reject !== null || flags.length > 0, reject_reason: reject, missing_fields: missing,
      checks_passed: ['valid_source_id', 'not_ended', ...(isRome === true ? ['rome_location'] : [])],
      warnings, review_flags: flags, source_overlap_ratio: null,
    },
    lifecycle: { status: 'active', removed_from_source_at: null, cancelled_at_source: false },
    workflow: {
      name: work.name || null, workflow_version: '2.5', generation_revision: null, generation_model: title ? work.generation_model || null : null,
      generation_temperature: null, generation_response_format: null, geo_logic_revision: geography.geo_logic_revision || null,
      geo_pass_a_model: work.geo_pass_a_model || null, geo_pass_b_model: work.geo_pass_b_model || null,
      execution_id: work.execution_id || null, generated_at: object(old.workflow).generated_at || now, updated_at: now,
    },
    publication: old.publication || { desired_status: 'pending', wordpress_post_id: null },
    pilot: Object.assign({}, before.pilot, pilot, reviewOf(old, occurrences), {
      workstream: 'C', registro_id: item.extra.registro_id || before.pilot.registro_id || null, costo: object(item.costo).usd === undefined ? before.pilot.costo || null : item.costo,
      source_title: item.event_name, first_written_at: before.pilot.first_written_at || now, originale: run.original,
      verifica: Object.assign({}, verification, { passed: verification.passed === true, stato: reject === null || FLAGGING.has(reject) ? 'verificato' : 'bozza non verificata' }),
      da_approvare: toApprove,
      // For who reviews it, never a zone: what the geography found and did not accept.
      geo_clue: geoReject && (geo.clue || aiZone) ? { tier: object(geo.clue).tier || null, zone_ids: object(geo.clue).zone_ids || [], ai_zone: aiZone } : null,
    }),
  };
  return { name: fileName(id.key), doc };
}

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = { MANUAL, REGISTRY, BLOCKING, FLAGGING, instant, pageKey, registryId, sourceObject, geoInput, sourceEvents, identities, occurrencesOf, datesOf, effectiveEnd,
    claim, rome, slug, eventMode, rejectReason, canonicalEvent };
  return;
}

/* n8n Code node, "Run Once for All Items" — the adapter; «Gazetteer» is a node of the same workflow. One event that fails does not stop the
 * others (Phase 5.3, T15). The counts of the run are on every event of 'source' and, when there is
 * none, on an item of their own, which has no id and goes no further than the deduplication. */
const items = $input.all().map((it) => it.json);
const { stage } = items.find((j) => j.stage !== undefined) || {};
const now = new Date().toISOString();
const callsOf = (j) => (object(j.review).calls ? { calls: j.review.calls } : {}); // for the file of the run
const each = (fn) => items.map((j) => {
  if (j.failed || j.skipped) return { json: j }; // an earlier stage has already said so
  try { return { json: fn(j) }; } catch (e) { return { json: Object.assign({ source_event_id: j.source_event_id || null, failed: e.message }, callsOf(j)) }; }
});
if (stage === 'source') {
  if (items.length !== 1) throw new Error(`stage source: one item required, not ${items.length}`);
  const { sources, run, report } = sourceEvents(items[0].events, items[0].run);
  return sources.length ? sources.map((s) => ({ json: Object.assign(s, { run, report }) })) : [{ json: { run, report } }];
}
if (stage === 'claim') return each((j) => Object.assign({}, j, { claim: claim(j, now) }));
if (stage === 'canonical') {
  const gazetteer = $('Gazetteer').first().json;
  const names = (typeof gazetteer.data === 'string' ? JSON.parse(gazetteer.data) : gazetteer).publication_zones.map((z) => z.name_display);
  return each((j) => {
    const file = canonicalEvent(j, j.run, now, j.previous, names);
    return file ? Object.assign({ source_event_id: j.source_event_id, name: file.name, content: JSON.stringify(file.doc, null, 1), doc: file.doc }, callsOf(j)) : { source_event_id: j.source_event_id, skipped: 'cancelled_at_source' };
  });
}
throw new Error(`stage: source, claim or canonical required, not ${JSON.stringify(stage)}`);

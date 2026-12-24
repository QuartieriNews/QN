/**
 * news-fact.js — workstream B: what the sources of one news fact allow. From the records
 * grouped in a fact it gives the category of the fact, whether it may be published, its
 * lead source (capofila), the publishers it counts and the sources the article cites
 * (`attribuzioni`). The rules are DEC-108, DEC-034 (R-C02), DEC-046 (point 1, the threshold of
 * the press) and docs/sources/CRONACA_PROCESSO_2026-10.md, section 4.6; docs/pilota/CONTRATTI.md,
 * section 7 («B · Notizie»), says how the channel applies them. This file does not restate them.
 *
 * ONE SOURCE, TWO CONTEXTS (code-nodes/README.md): under plain Node `$input` is
 * undefined, so the tail exports and stops; inside the n8n Code node ("Run Once for Each
 * Item", JavaScript) the same file runs its per-item adapter.
 */
'use strict';

/** The values of `source_channel` for news (CONTRATTI.md section 7, B, «Colonne della coda»). */
const CHANNELS = ['news_official', 'news_press', 'news_index'];
/** The categories of a fact (CONTRATTI.md section 7, B, «Pubblicabile»), and the ones that
 *  may be published. The names are those of the June trial plus `stampa_tre_fonti`, the press
 *  fact that reaches the threshold of DEC-046, point 1. `stampa_due_fonti` is not what it was in
 *  June, when it could be published: it now holds the press facts of two or more publishers that
 *  stay below the threshold, for whatever part of it they miss. The threshold is that of the
 *  cronaca; the news that is not cronaca has its own (DEC-050, point 2), which is not here. */
const CATEGORIES = ['ufficiale', 'stampa_tre_fonti', 'stampa_due_fonti', 'stampa_una_fonte', 'chiuse_due_fonti', 'chiuse_una_fonte'];
const PUBLISHABLE = ['ufficiale', 'stampa_tre_fonti'];
/** DEC-046, point 1: the publishers a press fact needs, each on an outlet of its own. */
const MIN_PUBLISHERS = 3;
/** The agencies DEC-108 reads only as metadata, which DEC-046, point 2, keeps closed. A builder's
 *  reading, the more careful one: their dispatch on an open outlet counts as a publisher, but it
 *  is not a text to write from. */
const CLOSED_AGENCIES = ['ANSA', 'Agenzia Nova'];

/** The publisher of an outlet, by host without `www.` (a subdomain takes its domain's): two
 *  outlets of one group count once. An outlet that is not listed is its own publisher. */
const PUBLISHERS = {
  'romatoday.it': 'Citynews', 'today.it': 'Citynews',
  'ilmessaggero.it': 'Caltagirone', 'leggo.it': 'Caltagirone',
  'ilgiornale.it': 'Angelucci', 'iltempo.it': 'Angelucci',
  'corriere.it': 'RCS', 'repubblica.it': 'GEDI', 'ilfattoquotidiano.it': 'SEIF', 'fanpage.it': 'Ciaopeople',
  'rainews.it': 'RAI', 'tg24.sky.it': 'Sky', 'sky.it': 'Sky', 'affaritaliani.it': 'Affaritaliani', 'romait.it': 'RomaIT',
  'ansa.it': 'ANSA', 'adnkronos.com': 'Adnkronos', 'agenzianova.com': 'Agenzia Nova', 'lapresse.it': 'LaPresse',
  'dire.it': 'Dire', 'askanews.it': 'Askanews', 'agi.it': 'AGI', 'italpress.com': 'Italpress',
  'abitarearoma.it': 'Abitare a Roma', 'ilfaroonline.it': 'Il Faro Online', 'romadailynews.it': 'Roma Daily News',
  'vignaclarablog.it': 'VignaClaraBlog',
};

/** The categories that mark an agency dispatch: the same pattern as `AGENCY` in news-parse.js,
 *  which tests/test_news_fact.js keeps equal. A dispatch counts as its agency, wherever it is
 *  published (R-C02: the same dispatch on several sites is one source). */
const AGENCY = /^(adnkronos|ansa|italpress|agenzia dire|dire|askanews|agi|agenzia nova|lapresse)$/i;
/** The publisher of each agency, the same name as in PUBLISHERS. */
const AGENCY_PUBLISHER = {
  adnkronos: 'Adnkronos', ansa: 'ANSA', italpress: 'Italpress', 'agenzia dire': 'Dire', dire: 'Dire',
  askanews: 'Askanews', agi: 'AGI', 'agenzia nova': 'Agenzia Nova', lapresse: 'LaPresse',
};

const ISO_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-](\d{2}):(\d{2}))$/;

/** An ISO instant that names a real day and time: `Date.parse` alone moves 30 February to
 *  2 March. */
function validInstant(v) {
  const m = typeof v === 'string' ? ISO_INSTANT.exec(v) : null;
  if (!m) return false;
  const [y, mo, d, h, mi, s] = [m[1], m[2], m[3], m[4], m[5], m[6] || '0'].map(Number);
  const day = new Date(Date.UTC(y, mo - 1, d));
  const sameDay = day.getUTCFullYear() === y && day.getUTCMonth() === mo - 1 && day.getUTCDate() === d;
  const offOk = m[7] === undefined || (Number(m[7]) <= 23 && Number(m[8]) <= 59);
  return sameDay && h <= 23 && mi <= 59 && s <= 59 && offOk;
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whether a day is a real one: 30 February is not. */
function validDay(v) {
  const m = typeof v === 'string' ? ISO_DAY.exec(v) : null;
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

const ROME_DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' });

/** The day in Rome of a UTC instant, `YYYY-MM-DD`. */
function romeDay(instant) {
  const parts = {};
  for (const p of ROME_DAY.formatToParts(new Date(Date.parse(instant)))) parts[p.type] = p.value;
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** A host as the key of PUBLISHERS: lower case, without `www.`. */
function hostKey(sourceId) {
  return String(sourceId).trim().toLowerCase().replace(/^www\./, '');
}

/** The publisher of an outlet: its host, then each parent domain down to two labels. An outlet
 *  that is not listed is its own publisher, and `hosts`, the outlets of the same fact, tell when
 *  one of them is a subdomain of another: the two are one publisher, the shorter host. A limit:
 *  two subdomains of an unlisted outlet without its own host (`amp.` and `m.`) still count two;
 *  the change that opens the outlets found for a fact closes it. */
function outletPublisher(sourceId, hosts) {
  const labels = hostKey(sourceId).split('.');
  for (let i = 0; i + 2 <= labels.length; i += 1) {
    const domain = labels.slice(i).join('.');
    if (Object.prototype.hasOwnProperty.call(PUBLISHERS, domain)) return PUBLISHERS[domain];
  }
  const key = hostKey(sourceId);
  const parents = (hosts || []).map(hostKey).filter((h) => h.includes('.') && key.endsWith(`.${h}`));
  return parents.sort((a, b) => a.length - b.length)[0] || key;
}

/** The publisher a press record counts as: its agency for a dispatch, otherwise its outlet's.
 *  An official record is not a publisher (null). */
function publisherOf(record, hosts) {
  if (record.source_channel === 'news_official') return null;
  if (record.agency) {
    const cat = (record.categories || []).find((c) => typeof c === 'string' && AGENCY.test(c.trim()));
    if (cat) return AGENCY_PUBLISHER[cat.trim().toLowerCase()];
  }
  return outletPublisher(record.source_id, hosts);
}

/** A record as this step reads it; anything else stops the fact, it is never guessed. */
function checkRecord(r, i) {
  if (!r || typeof r !== 'object') throw new Error(`record_invalid: ${i}`);
  if (typeof r.source_id !== 'string' || r.source_id.trim() === '') throw new Error(`record_invalid: ${i} source_id`);
  if (typeof r.url !== 'string' || !/^https?:\/\/[^/?#\s]+/i.test(r.url.trim())) throw new Error(`record_invalid: ${i} url`);
  if (!CHANNELS.includes(r.source_channel)) throw new Error(`record_invalid: ${i} source_channel`);
  const t = r.published_at_utc;
  if (t !== null && t !== undefined && !validInstant(t) && !validDay(t)) {
    throw new Error(`record_invalid: ${i} published_at_utc`);
  }
}

/** The records in the order of publication (DEC-041): by day of Rome; in a day, the ones with an
 *  hour before the ones with the day alone; the ones without a date after all the others; ties
 *  in the order they came. */
function chronological(records) {
  const place = (t) => (!t ? ['~', 0] : validDay(t) ? [t, Infinity] : [romeDay(t), Date.parse(t)]);
  return records
    .map((r, i) => ({ r, i, at: place(r.published_at_utc) }))
    .sort((a, b) => (a.at[0] < b.at[0] ? -1 : a.at[0] > b.at[0] ? 1 : 0) || (a.at[1] === b.at[1] ? 0 : a.at[1] - b.at[1]) || (a.i - b.i))
    .map((x) => x.r);
}

/** DEC-046, point 1: two open outlets of two publishers to write from. Both must differ: one
 *  outlet with its own article and a dispatch counts two publishers but is one outlet, and one
 *  dispatch on two outlets is one publisher. */
function twoOpenTexts(press, hosts) {
  const texts = press.filter((r) => r.source_channel === 'news_press' && !(r.agency && CLOSED_AGENCIES.includes(publisherOf(r, hosts))));
  return texts.some((a, i) => texts.slice(i + 1).some((b) => publisherOf(a, hosts) !== publisherOf(b, hosts)
    && outletPublisher(a.source_id, hosts) !== outletPublisher(b.source_id, hosts)));
}

/** The voices of a press fact: how many publishers can each stand on an outlet of its own (a
 *  matching of publishers and outlets). A dispatch beside the outlet's own article adds none, and
 *  neither does one dispatch on several outlets. */
function voices(press, hosts) {
  const on = new Map(); // publisher -> its outlets
  for (const r of press) on.set(publisherOf(r, hosts), (on.get(publisherOf(r, hosts)) || new Set()).add(outletPublisher(r.source_id, hosts)));
  const taken = new Map(); // outlet -> publisher
  const place = (publisher, seen) => [...on.get(publisher)].some((outlet) => {
    if (seen.has(outlet)) return false;
    seen.add(outlet);
    if (taken.has(outlet) && !place(taken.get(outlet), seen)) return false;
    taken.set(outlet, publisher);
    return true;
  });
  return [...on.keys()].filter((publisher) => place(publisher, new Set())).length;
}

/** The category of a fact without an official source. */
function pressCategory(press, publishers, hosts) {
  const many = publishers.length >= 2;
  if (!press.some((r) => r.source_channel === 'news_press')) return many ? 'chiuse_due_fonti' : 'chiuse_una_fonte';
  if (voices(press, hosts) >= MIN_PUBLISHERS && twoOpenTexts(press, hosts)) return 'stampa_tre_fonti';
  return many ? 'stampa_due_fonti' : 'stampa_una_fonte';
}

/** What the sources of one fact allow: `records` are the records grouped in it. */
function factSources(records) {
  if (!Array.isArray(records) || records.length === 0) throw new Error('records_missing');
  records.forEach(checkRecord);
  const ordered = chronological(records);
  const official = ordered.filter((r) => r.source_channel === 'news_official');
  const press = ordered.filter((r) => r.source_channel !== 'news_official');
  const hosts = press.map((r) => r.source_id);
  const publishers = [...new Set(press.map((r) => publisherOf(r, hosts)))].sort();
  const open = ordered.filter((r) => r.source_channel === 'news_press');
  const categoria = official.length ? 'ufficiale' : pressCategory(press, publishers, hosts);
  const lead = official[0] || open[0] || null;
  const seen = new Set();
  const attribuzioni = [];
  for (const r of ordered) {
    const key = hostKey(r.source_id);
    if (seen.has(key)) continue;
    seen.add(key);
    attribuzioni.push({ source_id: key, source_channel: r.source_channel, publisher: publisherOf(r, hosts), url: r.url.trim(),
      published_at_utc: r.published_at_utc || null });
  }
  return {
    categoria,
    pubblicabile: PUBLISHABLE.includes(categoria),
    editori: publishers,
    capofila: lead ? { source_id: hostKey(lead.source_id), source_channel: lead.source_channel, url: lead.url.trim() } : null,
    attribuzioni,
  };
}

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = { CHANNELS, CATEGORIES, PUBLISHABLE, MIN_PUBLISHERS, CLOSED_AGENCIES, PUBLISHERS, AGENCY, AGENCY_PUBLISHER, hostKey,
    outletPublisher, publisherOf, twoOpenTexts, voices, validInstant, validDay, chronological, factSources };
  return;
}

/* n8n Code node, "Run Once for Each Item" — the per-item adapter. Reads the records grouped in
 * one fact (`records`); an item whose records do not read fails, it is never given a guessed
 * category. */
const res = factSources($json.records);
$json.attribuzioni = res.attribuzioni;
$json.pubblicazione = { categoria: res.categoria, pubblicabile: res.pubblicabile, editori: res.editori, capofila: res.capofila };
return $input.item;

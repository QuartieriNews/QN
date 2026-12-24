/**
 * news-item.js — workstream B: from a fact to the item of the page. It prepares the request to the
 * model that writes our title and text, checks its answer, prepares the request to the second model,
 * which reads the original sources again, and decides. The rules are DEC-015, DEC-042, DEC-034 (R-C01…
 * R-C08), DEC-108 and docs/pilota/CONTRATTI.md, section 7 («B · Notizie»); this file does not restate
 * them. The prompts are prompts/NOTIZIE_VOCE.md and prompts/NOTIZIE_VERIFICA.md.
 *
 * What comes in: a fact and its prepared records (news-group.js), the pages they were read in, and what
 * news-fact.js (`pubblicazione`, `attribuzioni`) and `groupingAllows` (`raggruppamento`) say of it. What
 * comes out is `esito` with every reason: `scartata` (no item: a rule excludes the fact or our words),
 * `da_rivedere` (a person is needed) or `pronta` (words and verification hold). NO OUTCOME PUBLISHES:
 * the item is a draft with a blocking code, because it has no geography and no editorial class yet.
 *
 * ONE SOURCE, TWO CONTEXTS (code-nodes/README.md): under plain Node `$input` is undefined, so the tail
 * exports and stops; inside the n8n Code node ("Run Once for Each Item", JavaScript) the same file runs
 * its per-item adapter. Acceptance: tests/test_news_item.js (T-B-V-01…T-B-V-11).
 */
'use strict';

const crypto = require('crypto');

/** The only place that names the two models, with their list prices in dollars per million tokens (24
 *  December 2026, not read again on the page of the supplier) and the tokens of an answer. PROVISIONAL
 *  (DEC-042, rule 2). */
const MODELS = Object.freeze({
  scrittura: Object.freeze({ id: 'gpt-6.1-terra', token_testo_entrata: 1, token_testo_uscita: 5, max: 6000 }),
  verifica: Object.freeze({ id: 'gpt-6.2-sol', token_testo_entrata: 2, token_testo_uscita: 10, max: 6000 }),
});
/** Bounds no rule gives, all PROVISIONAL: words of the title and of the text (those of channel A),
 *  letters of the text (`no_description` of the gazetteer), sources of one request, characters a source
 *  must have beyond its title. */
const TITOLO = [3, 12];
const TESTO = 60;
const TESTO_MIN = 40;
const MAX_FONTI = 6;
const MIN_FONTE = 100;
/** Words in a row equal to a source that make a copy, PROVISIONAL (channel A has the same): in Italian
 *  eight words are four or five of content, more than a fixed formula of the cronaca and an eighth of
 *  our text. The names of the places do not count. */
const COPIA = 8;
/** R-C08. */
const ORE = 48;
const GIORNI = 7;
const DRAFT = 'bozza non verificata';

/** The reasons that exclude for sure; any other one, unknown ones included, asks for a person. */
const SCARTA = new Set(['regola_confronto', 'in_dubbio', 'unito', 'fonti', 'non_cronaca', 'fuori_comune', 'fatto_minore', 'fuori_tempo',
  'fatto_vecchio', 'lunghezza', 'titolo_della_fonte', 'parole_copiate', 'recapito']);
/** What the writer may doubt, and what the second model answers, one by one: `si` is always the answer
 *  that passes (DEC-015, «Rule»; the questions are in NOTIZIE_VERIFICA.md). */
const DUBBI = ['fonti_discordi', 'fatto_non_chiaro', 'testo_povero', 'persone_sensibili', 'fuori_comune', 'altro'];
const CONTROLLI = ['affermazioni', 'numeri', 'data', 'attuale', 'luogo', 'comune', 'un_fatto', 'ruoli', 'stato_giudiziario',
  'attribuzioni', 'persone', 'sensibile', 'parole_nostre'];

/** The name a reader knows a source by; one that is not listed goes by its host. */
const ENTI = { 'questure.poliziadistato.it': 'Questura di Roma', 'carabinieri.it': 'Carabinieri' };
const TESTATE = {
  'abitarearoma.it': 'Abitare a Roma', 'ilfaroonline.it': 'Il Faro Online', 'romadailynews.it': 'Roma Daily News', 'vignaclarablog.it': 'VignaClaraBlog',
  'romatoday.it': 'RomaToday', 'today.it': 'Today', 'ilmessaggero.it': 'Il Messaggero', 'leggo.it': 'Leggo', 'ilgiornale.it': 'Il Giornale', 'iltempo.it': 'Il Tempo',
  'corriere.it': 'Corriere della Sera', 'repubblica.it': 'la Repubblica', 'ilfattoquotidiano.it': 'Il Fatto Quotidiano', 'fanpage.it': 'Fanpage', 'rainews.it': 'Rai News',
  'sky.it': 'Sky TG24', 'affaritaliani.it': 'Affaritaliani', 'romait.it': 'RomaIT', 'ansa.it': 'ANSA', 'adnkronos.com': 'Adnkronos', 'agenzianova.com': 'Agenzia Nova',
  'lapresse.it': 'LaPresse', 'dire.it': 'Dire', 'askanews.it': 'Askanews', 'agi.it': 'AGI', 'italpress.com': 'Italpress',
};
const nameOf = (host) => (Object.entries({ ...ENTI, ...TESTATE }).find(([k]) => host === k || host.endsWith(`.${k}`)) || [null, host])[1];
/** The dispatches that are no text to write from: `CLOSED_AGENCIES` of news-fact.js. */
const CLOSED_AGENCIES = ['ANSA', 'Agenzia Nova'];
const closed = (r) => [].concat(r.categories || []).some((c) => CLOSED_AGENCIES.some((a) => a.toLowerCase() === String(c).trim().toLowerCase()));

/** The bounds of one source: with the block «the text of a record» below, the copy of news-model.js that
 *  keeps the two steps reading the same text of a page. */
const MAX_TESTO = 9000;
const MAX_TESTO_ELENCO = 1200;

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

/* ----- the text of a record ------------------------------------------------- */

function decodeEntities(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}

/** Visible text of a fragment: entities decoded first, so markup written as entities
 *  (`&lt;em&gt;`) is dropped like the rest, then tags dropped and whitespace collapsed. */
function text(fragment) {
  const raw = String(fragment).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  return decodeEntities(raw.replace(/<[^>]*>/g, ' ')).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

/** What a reader does not see goes, a reference written twice (`&amp;#64;`) is read as one, for the
 *  mask of the contacts, and one that is no character becomes the replacement mark: it would stop
 *  the whole run, and `decodeEntities` is a copy. */
const readable = (body) => body.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ')
  .replace(/&(?:amp;)+(?=#x?[0-9a-f]+;)/gi, '&').replace(/&#(?:x([0-9a-f]+)|(\d+));/gi, (ref, hex, dec) => ((hex ? parseInt(hex, 16) : Number(dec)) > 0x10FFFF ? '\uFFFD' : ref));

/** A text for the model: its contacts masked first, so that the cut leaves no piece of one, then
 *  whole words up to the bound. Known limit: names and home addresses of the source stay. */
function bounded(value, max) {
  const chars = [...maskContacts(value)];
  if (chars.length <= max) return { testo: chars.join(''), tagliato: false };
  const cut = chars.slice(0, max).join('');
  return { testo: cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : cut.length), tagliato: true };
}

/** The text of one record in the page it was read in, `{ testo, tagliato }`: the item of a feed
 *  (its full text, or its description), or the block of a listing that holds its link. Null when
 *  the page does not show it: the title alone is then what the model reads. */
function recordText(record, page) {
  if (typeof page !== 'string') return null;
  if (/<rss[\s>]/i.test(page)) {
    for (const m of page.matchAll(/<item[\s>]([\s\S]*?)<\/item>/gi)) {
      const item = readable(m[1]); // one at a time: a comment left open in an article ends with it
      const tag = (name) => (new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i').exec(item) || [])[1];
      if (![tag('link'), tag('guid')].some((l) => l !== undefined && text(l) === record.url)) continue;
      const found = [tag('content:encoded'), tag('description')].map((t) => (t === undefined ? '' : text(t))).find((t) => t !== '');
      return found ? bounded(found, MAX_TESTO) : null;
    }
    return null;
  }
  const path = record.url.replace(/^https?:\/\/[^/]+/i, '');
  if (path.length < 2) return null;
  for (const block of readable(page).split(/(?=<div class="elenco_notizie|<tr[\s>])/).slice(1)) {
    if (![...block.matchAll(/href=["']?([^"' >]+)/gi)].some((h) => decodeEntities(h[1]).endsWith(path))) continue;
    const found = text(block.split(/<\/t(?:r|able)>|<ul|<nav|<footer/i)[0]);
    return found ? bounded(found, MAX_TESTO_ELENCO) : null;
  }
  return null;
}

/* ----- before a model is asked: what may be written, and from what ------------ */

const sha16 = (v) => crypto.createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v), 'utf8').digest('hex').slice(0, 16);
const fold = (s) => String(s).normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const words = (s) => s.split(/\s+/).filter(Boolean);
const isLink = (u) => typeof u === 'string' && /^https?:\/\/[^/?#\s]+/i.test(u.trim());
const ROME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' });
const romeDay = (instant) => ROME.format(new Date(instant)).split('/').reverse().join('-');
const isDay = (d) => /^\d{4}-\d\d-\d\d$/.test(d || '') && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
const time = (v) => (typeof v === 'string' && v.includes('T') ? Date.parse(v) : NaN);

/** What stops a fact before any call: what news-fact.js and the grouping say, and the signals of its
 *  schede, read here too because a version of the grouping that does not know them lets the fact pass.
 *  A missing signal is a no, but for the Comune when another scheda says it. */
function forbidden({ fact, pubblicazione: p, raggruppamento: g }) {
  const every = (k, v) => fact.schede.every((t) => t[k] === v);
  return [
    fact.regola !== 'esercizio' && 'regola_confronto',
    fact.stato !== 'aperto' && (fact.stato === 'unito' ? 'unito' : 'in_dubbio'),
    !every('ambito', 'cronaca') && 'non_cronaca', // DEC-050 does not say yet how they are written
    (!p || p.pubblicabile !== true || !['ufficiale', 'stampa_tre_fonti'].includes(p.categoria) || !p.capofila || !isLink(p.capofila.url)) && 'fonti',
    (!g || g.pubblicabile !== true) && ((g && g.motivo) || 'raggruppamento_mancante'),
    !every('persone', false) && 'persone',
    fact.schede.some((t) => t.nel_comune === false) && 'fuori_comune', // even in part, until the geography is in the flow (DEC-055, question 5)
    !fact.schede.some((t) => typeof t.nel_comune === 'boolean') && 'comune_non_detto',
    fact.schede.some((t) => t.fatto_minore === true) ? 'fatto_minore' : !every('fatto_minore', false) && 'fatto_minore_non_detto', // DEC-055, question 4, and DEC-060
  ].filter(Boolean);
}

/** R-C08: the hours from the lead source, or from the last development. A source without its hour counts
 *  from the end of the day it gives (DEC-041), or from when we read it, the first of the two. Both are
 *  later than the hour that is missing: they can only say «too late», never «in time». */
function timing({ fact, pubblicazione, now }, giorno) {
  const sviluppi = fact.schede.filter((t) => t.ruolo === 'aggiornamento');
  const lead = fact.schede.filter((t) => pubblicazione && pubblicazione.capofila && String(t.url).trim() === pubblicazione.capofila.url);
  const from = (sviluppi.length ? sviluppi : lead).map((t) => ({ said: time(t.published_at_utc),
    read: Math.min(...[isDay(t.published_at_utc) ? Date.parse(t.published_at_utc) + 864e5 : NaN, time(t.retrieved_at)].filter(Number.isFinite)) }));
  const last = Math.max(...from.map((t) => (Number.isFinite(t.said) ? t.said : t.read)).filter(Number.isFinite));
  const old = isDay(giorno) && (Date.parse(romeDay(now)) - Date.parse(giorno)) / 864e5 > GIORNI;
  return { motivi: [Number.isFinite(last) && Date.parse(now) - last > ORE * 36e5 && 'fuori_tempo', old && !sviluppi.length && 'fatto_vecchio'].filter(Boolean),
    segnali: [(!from.length || from.some((t) => !Number.isFinite(t.said) || t.said > Date.parse(now))) && 'ora_non_nota', sviluppi.length > 0 && 'sviluppo'].filter(Boolean) };
}

/** The sources to write from, whole and masked, the official ones first: never a closed outlet nor the
 *  dispatch of a closed agency (DEC-108). The same list goes to both models, always from the pages. */
function sourcesOf({ fact, records, pages }) {
  const body = new Map((pages || []).map((p) => [`originali/${p.name}`, p.body]));
  const motivi = [];
  const segnali = [];
  const found = [];
  const titles = [];
  for (const id of new Set(fact.schede.map((t) => t.record_id))) {
    const r = (records || []).find((x) => x && x.record_id === id && x.stato === 'pronto');
    if (r) titles.push(r.title);
    if (!r) motivi.push('record_mancante');
    else if (r.source_channel !== 'news_index' && !closed(r)) {
      if (typeof body.get(r.page) === 'string') found.push(r);
      else motivi.push('pagina_mancante');
    }
  }
  const rank = (r) => (r.source_channel === 'news_official' ? 0 : 1e15) + (time(r.published_at_utc) || 1e14);
  found.sort((a, b) => rank(a) - rank(b));
  const fonti = found.map((r, i) => {
    const letto = recordText(r, body.get(r.page)) || { testo: '', tagliato: false };
    const titolo = maskContacts(r.title);
    const tagliato = letto.tagliato || /(?:…|\.{3})\s?\]?$/.test(letto.testo); // some feeds cut their own text
    const povera = letto.testo.split(titolo).join('').length < MIN_FONTE;
    if (tagliato) segnali.push('fonte_tagliata');
    if (povera) segnali.push('fonte_povera');
    return { codice: `S${i + 1}`, record_id: r.record_id, host: r.source_id, povera, nome: nameOf(r.source_id),
      genere: r.source_channel === 'news_official' ? 'comunicato di un ente' : r.agency ? "lancio d'agenzia su una testata" : 'articolo di una testata',
      pubblicata: r.giorno_da_retrieved ? null : r.giorno, letta: r.giorno_da_retrieved ? r.giorno : null, titolo, testo: letto.testo, testo_tagliato: tagliato };
  });
  if (fonti.length > MAX_FONTI) motivi.push('troppe_fonti');
  const said = titles.concat(fonti.map((f) => f.testo)).join('. '); // whatever the scheda says (R-C05)
  if (MINOR.test(said)) segnali.push('minore_nella_fonte');
  if (SENSITIVE.test(said)) segnali.push('sensibile_nella_fonte');
  return { fonti, motivi, segnali };
}

/** Everything the two requests and the item need, or the reasons to stop: no call for a stopped fact. */
function prepare(input) {
  const { fact, pubblicazione: p, attribuzioni, prompts, now } = input;
  if (!fact || !/^qn:roma:nws:[0-9a-f]{16}(?:-f\d+)?$/.test(fact.content_id) || !Array.isArray(fact.schede) || !fact.schede.length
    || !fact.schede.every((t) => t && Array.isArray(t.luoghi) && t.luoghi.every((l) => l && typeof l.testo === 'string'))) throw new Error('fact_invalid');
  if (!Number.isFinite(time(now))) throw new Error('now_invalid');
  if (!prompts || ![prompts.scrittura, prompts.verifica].every((x) => typeof x === 'string' && x.trim())) throw new Error('prompt_missing');
  const s = sourcesOf(input);
  const days = [...new Set(fact.schede.map((t) => t.data_fatto).filter(isDay))];
  const giorno = days.length === 1 ? days[0] : null;
  const t = timing(input, giorno);
  const press = !p || p.categoria !== 'ufficiale';
  const rich = new Set(s.fonti.filter((f) => !f.povera).map((f) => f.host)).size;
  const motivi = [...forbidden(input), ...t.motivi, ...s.motivi, ...(!s.motivi.length && rich < (press ? 2 : 1) ? ['testo_povero'] : []),
    ...(Array.isArray(attribuzioni) && attribuzioni.length && attribuzioni.every((a) => a && isLink(a.url)) ? [] : ['attribuzioni_mancanti'])];
  const primo = fact.schede.find((x) => x.ruolo === 'apre') || fact.schede[0];
  const luoghi = [...new Map(fact.schede.filter((x) => x.ruolo !== 'aggiornamento').flatMap((x) => x.luoghi).map((l) => [fold(l.testo), maskContacts(l.testo).normalize('NFC')])).values()];
  const sviluppo = fact.schede.filter((x) => x.aggiornamento).map((x) => x.aggiornamento).pop() || null;
  const named = fact.schede.some((x) => x.ruolo !== 'aggiornamento' && x.luoghi.some(maybeOfSomeone));
  const uffici = fact.schede.flatMap((x) => x.luoghi_di_ufficio || []); // kept aside by news-group.js: no place of the fact
  return { motivi: [...new Set(motivi)], fonti: s.fonti, press, primo, named, uffici, fatto: { tipo: primo.tipo, giorno, luoghi, sviluppo },
    segnali: [...new Set([...t.segnali, ...s.segnali, ...(uffici.length ? ['luogo_di_ufficio'] : []), ...(giorno ? [] : [days.length ? 'giorno_discorde' : 'giorno_non_detto'])])] };
}

/* ----- the two requests ------------------------------------------------------- */

const object = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const oneOf = (values) => ({ type: 'string', enum: values });
const list = (items) => ({ type: 'array', items });
const shown = (fonti) => fonti.map(({ codice, nome, genere, pubblicata, letta, titolo, testo, testo_tagliato }) => ({ codice, nome, genere, pubblicata, letta, titolo, testo, testo_tagliato }));

/** `codice` is the mark of what is shown, and the answer has to give it back: an answer to another
 *  request, or to words that have changed since, never counts for this one. */
function request(passo, prompt, codice, content, properties) {
  return { model: MODELS[passo].id, store: false, max_completion_tokens: MODELS[passo].max,
    messages: [{ role: 'system', content: prompt }, { role: 'user', content: JSON.stringify(Object.assign({ codice }, content)) }],
    response_format: { type: 'json_schema', json_schema: { name: `notizie_${passo}`, strict: true, schema: object(Object.assign({ codice: oneOf([codice]) }, properties)) } } };
}
const toWrite = (d) => ({ fatto: d.fatto, citare_le_testate: d.press, fonti: shown(d.fonti) });
const writingRequest = (d, prompt) => request('scrittura', prompt, sha16(toWrite(d)), toWrite(d),
  { titolo: { type: 'string' }, testo: { type: 'string' }, fonti: list(oneOf(d.fonti.map((f) => f.codice))), dubbi: list(oneOf(DUBBI)) });

/** What a verdict is about: every field of `news` that has a value, and the sources as they were shown. */
const markOf = ({ news: n, pilot: p }) => sha16([n.title, n.text, n.fact_day, n.places, n.kind, n.update, p.scrittura.impronta_fonti]);
/** The second model gets the sources again and our item, and nothing of what the first one thought. */
const checkRequest = (d, item, prompt) => request('verifica', prompt, markOf(item),
  { voce: { titolo: item.news.title, testo: item.news.text, giorno: item.news.fact_day, luoghi: item.news.places, tipo: item.news.kind, sviluppo: item.news.update }, citare_le_testate: d.press, fonti: shown(d.fonti) },
  { esiti: object(Object.fromEntries(CONTROLLI.map((k) => [k, oneOf(['si', 'no', 'dubbio'])]))) });

/** One HTTP answer: `value`, or `errore`. `uso` is null when unknown; `gratis` when the service did not
 *  take the call. An answer of another model, cut, refused or out of JSON is no answer. Of an error only the
 *  status is kept, never its message; `credito_finito` is the 429 that waiting does not cure. */
function readAnswer(response, passo) {
  const { statusCode, body, error } = response || {};
  const no = (errore, uso, gratis) => ({ errore, uso: uso || null, gratis: Boolean(gratis) });
  const status = Number(statusCode);
  if (error || !status) return no('nessuna_risposta');
  let b = body;
  try { if (typeof b === 'string') b = JSON.parse(b); } catch (e) { b = null; }
  const why = (b && b.error) || {};
  if (status !== 200) return no(status === 429 && [why.code, why.type].some((w) => ['insufficient_quota', 'credit_balance_exhausted'].includes(w)) ? 'credito_finito' : `http_${status}`, null, status >= 400 && status < 500 && status !== 408);
  const u = b && b.usage;
  const uso = u && [u.prompt_tokens, u.completion_tokens].every(Number.isFinite) ? { token_testo_entrata: u.prompt_tokens, token_testo_uscita: u.completion_tokens } : null;
  const c = b && Array.isArray(b.choices) && b.choices[0];
  if (!c || !c.message) return no('corpo_illeggibile', uso);
  if (b.model !== MODELS[passo].id && !String(b.model).startsWith(`${MODELS[passo].id}-20`)) return no('altro_modello', uso);
  if (c.message.refusal) return no('rifiuto', uso);
  if (c.finish_reason !== 'stop') return no(`fine_${c.finish_reason}`, uso);
  try { return { value: JSON.parse(c.message.content), uso, gratis: false }; } catch (e) { return no('json_illeggibile', uso); }
}
const shaped = (v, keys) => v !== null && typeof v === 'object' && Object.keys(v).sort().join() === keys.slice().sort().join();

/** The rows of `costi/` of one call (CONTRATTI.md, section 5). */
function costRows(answer, passo, content_id, { now, execution_id }) {
  if (answer.gratis) return [];
  const m = MODELS[passo];
  return ['token_testo_entrata', 'token_testo_uscita'].map((unita) => ({ id: `${execution_id}-${passo}-${content_id.split(':').pop()}-${m.id}-${unita}`,
    date_utc: now.slice(0, 10), workstream: 'B', servizio: 'openai', modello: m.id, unita, quantita: answer.uso ? answer.uso[unita] : null, prezzo_usd: m[unita] / 1e6,
    usd: answer.uso ? Math.round(answer.uso[unita] * m[unita]) / 1e6 : null, passo, content_id, execution_id }));
}
const sum = (rows, k) => (rows.some((r) => r[k] === null) ? null : Math.round(rows.reduce((t, r) => t + r[k], 0) * 1e6) / 1e6);
const costOf = (rows) => (rows.length ? { servizio: 'openai', unita: 'token', quantita: sum(rows, 'quantita'), usd: sum(rows, 'usd') } : null);

/* ----- what the code finds in our words --------------------------------------- */

const UNITS = 'zero uno due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici sedici diciassette diciotto diciannove'.split(' ');
const NUMBERS = new Map(UNITS.map((w, i) => [w, i]));
const TENS = 'vent|trent|quarant|cinquant|sessant|settant|ottant|novant';
TENS.split('|').map((ten, i) => ten + (i ? 'a' : 'i')).forEach((ten, i) => {
  NUMBERS.set(ten, i * 10 + 20);
  UNITS.slice(1, 10).forEach((w, k) => NUMBERS.set((/^[uo]/.test(w) ? ten.slice(0, -1) : ten) + w, i * 10 + 21 + k));
});
/** The value of a number in letters, by its parts («duecentocinquanta»); NaN for a word. */
function valueOf(w) {
  const [, a, unit, b] = /^(.*?)(mil(?:a|le))(.*)$/.exec(w) || /^(.*?)(cent(?:o(?!tt)|(?=ott)))(.*)$/.exec(w) || [];
  if (NUMBERS.has(w) || !unit) return NUMBERS.has(w) ? NUMBERS.get(w) : NaN;
  return (a ? valueOf(a) : 1) * (unit.startsWith('mil') ? 1000 : 100) + (b ? valueOf(b) : 0);
}
/** A quantity without a figure, and a fraction: it passes only when a source has the same word. */
const ABOUT = new RegExp(`(?<!\\p{L})(?:milion[ei]|miliard[oi]|(?:dec|quindic|${TENS})in[ae]|dozzin[ae]|centinai[ao]|migliai[ao]|mezz[oa]? (?:chilo|etto|quintale|ora))(?!\\p{L})`, 'gu');
/** The numbers of a text, in digits or in letters, each in one form. «uno» is also a pronoun. */
function numbersOf(whole) {
  const s = whole.replace(/(\d) ?mila(?!\p{L})/giu, (_, n) => `${n}000`);
  return (s.match(/\d+(?:[.,:]\d+)*/g) || []).map((n) => n.replace(/\.(?=\d{3}(?!\d))/g, '').replace(/[,:]/g, '.').replace(/^0+(?=\d)/, ''))
    .concat(fold(s).split(' ').filter((w) => w !== 'uno').map(valueOf).filter(Number.isFinite).map(String), fold(s).match(ABOUT) || []);
}

const MONTHS = 'gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre'.split(' ');
const DAYS = ['domenica', 'luned[iì]', 'marted[iì]', 'mercoled[iì]', 'gioved[iì]', 'venerd[iì]', 'sabato'];
const literally = (s, flags) => new RegExp(`(?<!\\p{L})${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, flags);
const without = (line, names) => names.reduce((s, n) => s.replace(literally(n, 'giu'), '…'), line);
/** R-C08: any day, and any word that a reader of tomorrow would read wrong. */
const DAY = new RegExp(`(?<!\\p{L})(?:${MONTHS.concat(DAYS).join('|')}|oggi|ieri|domani|stamattina|stamani|stamane|stanotte|stasera|quest[ao] (?:mattina|notte|sera|pomeriggio)|in queste ore|scors[oaie]`
  + "|(?:or[ae]|giorn[oi]|settiman[ae]|mes[ei]|ann[oi]|poco) fa|l['’]altr[ao] (?:notte|sera|giorno)|giorno (?:dopo|prima)|fine (?:settimana|mese)|weekend|il \\d{1,2}(?=,| (?:la|il|lo|i|gli|le|un[ao]?|due|è|del mese)(?!\\p{L})| l['’]))(?!\\p{L})"
  + '|(?<![\\d/])\\d{1,2}(?:/\\d{1,2}(?![\\d/])|[/.-]\\d{1,2}[/.-]\\d{2,4}(?!\\d))', 'iu');
/** Our words without the places and the day of the fact, the only day they may say. */
function withoutItsDay(line, { giorno, luoghi }) {
  const rest = without(line, luoghi);
  if (!giorno) return rest;
  const [y, m, d] = giorno.split('-').map(Number);
  const week = DAYS[new Date(giorno).getUTCDay()];
  return rest.replace(new RegExp(`(?<![\\p{L}\\d])(?:(?:${week} )?${d === 1 ? '(?:1[°º]?|primo)' : d} ${MONTHS[m - 1]}(?: ${y})?(?! \\d{4})|${week})(?![\\p{L}\\d])`, 'giu'), '…');
}

const textsOf = (d) => d.fonti.map((f) => `${f.titolo}. ${f.testo}`).join(' ');
const STREET = 'via|viale|vicolo|piazza|piazzale|piazzetta|largo|corso|lungotevere|lungomare|borgo|salita|circonvallazione';
const SMALL = "(?:di|del|dello|della|dei|degli|delle|dell['’])";
/** A name after a word for a place, of either case. In our words only a road passes, when a source has the same
 *  one: «fermata», «scuola» or «mercato» may also stand before a person. */
const KIND = `${STREET}|ponte|parco|villa|stazione|fermata|ospedale|policlinico|scuola|liceo|teatro|mercato|quartiere|rione|borgata|zona|località`.split('|').map((w) => `[${w[0].toUpperCase()}${w[0]}]${w.slice(1)}`).join('|');
const PLACE = new RegExp(`(?<!\\p{L})(?:${KIND}) (?:${SMALL} ?)?\\p{Lu}[\\p{L}'’]*(?: (?:${SMALL} ?)?\\p{Lu}[\\p{L}'’]*){0,3}`, 'gu');
const ROAD = new RegExp(`^(?:${STREET}) `, 'i');
const BODIES = /(?<!\p{L})(?:Polizia (?:di Stato|Locale|Stradale|Metropolitana|Ferroviaria|Giudiziaria)|Vigili del Fuoco|Guardia (?:di Finanza|Costiera)|Capitaneria di Porto|Nucleo Radiomobile|Procura della Repubblica|Arma|Protezione Civile|Croce Rossa|Squadra Mobile|(?:Grande )?Raccordo Anulare|(?:metro|linea) [ABC]1?|Roma Capitale|Comune|Municipio(?: [IVX]+)?|Questura|Carabinieri|Polizia|Procura|Tribunale|Roma|Lazio|Italia|Tevere|Ares|Atac|Ama|Acea|Anas|Cotral|Gra|Gip|Gup|Nas)(?!\p{L})/giu;
const CAPITAL = /(?<![\p{L}\d])\p{Lu}\p{L}*(?![\p{L}\d])/u;
/** A place of the fact that may have the name of a person. At the level `via` a road passes up to the first word that
 *  no road has in its name, or a name alone («Casilina»). Known limits: the name of a person alone passes with it, or
 *  one that follows a street like a part of its name; at the other levels «villa» or «mercato» with any name that has
 *  no «di» before it. A true street stops when its name goes on with «d'», «ad», «alle» or an abbreviation: a person
 *  may follow those too. */
const CAPITALS = "(?:\\p{Lu}\\.)*\\p{Lu}[\\p{L}'’-]*";
const OWN_ROAD = new RegExp(`^(?:(?:${KIND}|[Ss]trada)(?!\\p{L})(?: (?:dell|de)['’] ?${CAPITALS}| (?:${STREET}|${SMALL}|de|da|il|in|al?|alla|ed?|angolo|altezza|\\d+|(?:\\p{Lu}\\.)+|${CAPITALS})(?!\\p{L}))*|${CAPITALS}(?: ${CAPITALS})*)`, 'u');
const OWNED = /^(?:villa|scuola|mercato|teatro) di /i;
function maybeOfSomeone({ testo, livello }) {
  const unlessOwned = (m) => (OWNED.test(m) ? m : '…');
  return livello !== 'quartiere' && CAPITAL.test((livello === 'via' ? testo.replace(OWN_ROAD, unlessOwned) : testo).replace(PLACE, unlessOwned).replace(BODIES, '…'));
}
/** True when a source has the word as a name inside a sentence: after a small letter, a comma, a bracket, a title
 *  or an initial. A title has common words after its colon or in capitals: those two forms count in a text only, and
 *  capitals after a comma, a colon or a dash only before a word in small letters («PROVOLINI Ernesto»). */
const LEAD = '[(«“"] ?|(?<!\\p{L})(?:\\p{Lu}|[Ss]ig|[Dd]ott|[Dd]r|[Aa]vv|[Pp]rof)\\. ';
function nameInside(w, d) {
  const has = (before, form, s) => new RegExp(`(?:${before} |${LEAD})${form}(?!\\p{L})`, 'u').test(s);
  const name = w[0] + w.slice(1).toLowerCase();
  const bodies = d.fonti.map((f) => f.testo.replace(f.titolo, ' ')).join(' '); // a page may repeat its title
  return has('[\\p{Ll},;]', name, textsOf(d)) || has(':', name, bodies) || has('\\p{Ll}', w.toUpperCase(), bodies)
    || new RegExp(`(?:[,;:–-]|\\d\\.) ${w.toUpperCase()}(?= \\p{Lu}\\p{Ll})`, 'u').test(bodies);
}
/** A capital that no place, body or outlet explains may be a name: inside a sentence always, at its start when
 *  a source has it as a name inside one. Not every name is seen: the second model is asked too. A quarter, a park
 *  or a station that is not a place of the fact reads as one: many have the name of a person. */
function perhapsName(line, d, names) {
  const texts = textsOf(d);
  const known = ` ${fold(texts)} `;
  const t = without(line, [...d.fatto.luoghi, ...names]).replace(PLACE, (m) => (ROAD.test(m) && known.includes(` ${fold(m)} `) ? '…' : m)).replace(BODIES, '…');
  return [...t.matchAll(new RegExp(CAPITAL, 'gu'))].some(({ 0: w, index }) => !/(?:^|[.!?]\s+)$/.test(t.slice(0, index))
    || (nameInside(w, d) && !new RegExp(`(?<!\\p{L})${w.toLowerCase()}(?!\\p{L})`, 'u').test(texts)));
}

const listed = (list) => new RegExp(`(?<![\\p{L}\\d])(?:${list})(?!\\p{L})`, 'iu');
/** The years or the months of a person: the length of a sentence, of a ban or of a wait is none. */
const aged = (n) => `(?<!(?:(?:pena|daspo|durata)(?: \\p{L}+)? di|condann\\p{L}{1,4} a|(?:via|divieto|accesso|chiusura) di|scontare|da|per|dopo|in|nei|ogni|ultimi|prossimi|primi|anni e)(?: circa)? )${n}[ '’](?:anni|mesi)(?! (?:(?:e \\S+ mesi )?di (?:reclusione|carcere)|fa)(?!\\p{L}))`;
/** The words of a minor, for our words and for the sources. This list and the next ones are a builder's,
 *  PROVISIONAL and partial: jobs, relatives and floors are left to the second model. */
const KIDS = "minorenn[ei]|(?<!(?:reat|dann)[oi] )minor[ei](?! (?:entità|gravità|importanza))|neonat[oaie]|bambin[oaie]|bimb[oaie]|ragazzin[oaie]|adolescent[ei]|alunn[oaie]|scolar[oaie]|student(?:e|i|ess[ae])(?! universitar)|liceal[ei]|teenager|baby ?gang"
  + '|under ?1\\d|(?:\\d|1[0-7]) ?enn[ei]|(?:sei|sett|ott|nov|(?:un|do|tre|quattor|quin|se)dic|diciassett)enn[ei]|decenne';
const MINOR = listed(`${KIDS}|${aged(`(?:\\d|1[0-7]|${UNITS.slice(2, 18).join('|')})`)}|(?<=(?<!(?:articol[oi]|art\\.|comma) )\\()(?:\\d|1[0-7])(?=\\))`);
/** An age, or a word that says it. */
const SOME = '(?:\\d{1,3}|pochi|\\p{L}*(?:dici|dieci|venti?|[aeo]nta?|uno|due|tre|quattro|cinque|sei|sette|otto|nove))';
const AGE = listed(`${KIDS}|ragazz[oaie]|giovan(?:[ei]|issim[oaie])|(?<!centr[oi] )anzian[oaie]|pensionat[oaie]|sulla (?:${TENS})ina|(?:\\d+ ?|\\p{L}*(?:dic|${TENS})\\p{L}*)enn[ei]`
  + `|${aged(SOME)}|(?<=\\()\\d{1,2}(?=\\))`);
/** The other cases that always go to a person (R-C05), in our words and in the sources: the same kind of list. */
const SENSITIVE = listed('suicid\\p{L}*|(?:togli\\p{L}*|tolt[oa]) la vita|gest[oi] estrem[oi]|estrem[oi] gest[oi]|farla finita|impiccat[oaie]|(?:lanciat|gettat|buttat)[oaie] nel vuoto|violentat[oaie]|molesti[ae] sessual[ei]|palpeggi\\p{L}*|violenz[ae] (?:sessual[ei]|domestic(?:a|he)|in famiglia|di genere)|stupr\\p{L}*|abus[io] (?:su|sessual)\\p{L}*|abusat[oaie]|maltratta\\p{L}*'
  + '|psichic(?:[oai]|he)|psichiatr\\p{L}*|incinta|gravidanza|(?:tossico|alcol)dipenden\\p{L}*|dipendenza d\\p{L}{1,4}|disabil[ei]|invalid[oaie]|malat[oaie]|malatti[ae]|tumor[ei]|infart\\p{L}*|schizofreni\\p{L}*');
const GUILT = /(?<!\p{L})(?:ladr[oiae]|(?:spacciat|borseggiat|truffat|rapinat|scippat|aggress|violentat|stuprat|molestat)(?:or|ric)[ei]|pusher|assassin[oiae]|killer|omicid[ai]|delinquent[ei]|criminal[ei]|malvivent[ei]|piroman[ei]|colpevol[ei]|responsabil[ei]|autor[ei])(?!\p{L})/iu;
/** …the same said with a verb, whoever did it: «spacciava», «ruba», «sorpreso a rubare»… Not «rapina», «truffa»
 *  and «minaccia», which are also names of a fact, nor «cedono», which walls do. */
const CAUGHT = listed('(?:spacci|rub|rapin|scipp|truff|picchi)ava(?:no)?|(?:vend|uccid|ced)eva(?:no)?|aggrediva(?:no)?|(?:spaccia|ruba|picchia|scippa|accoltella)(?:no)?|vend(?:e|ono)|aggredisc(?:e|ono)|(?:sorpres|trovat|colt)[oaie] a \\p{L}+(?:are|ere|ire)');
/** …and said as done, of a person who is only accused: «accusato di aver rubato» is not. */
const ACCUSED = /(?<!\p{L})(?:arrestat|denunciat|indagat|fermat|accusat)[oaie](?!\p{L})/iu;
const DID = listed('(?:ha|hanno|aveva|avevano|dopo aver) (?:rubat|rapinat|scippat|truffat|aggredit|picchiat|uccis|spacciat|vendut|violentat|incendiat|appiccat)[oaie]|(?:rub|rapin|scipp|truff|picchi|spacci|incendi|appicc)ò|aggredì|uccise');
const CONVICTED = listed('condannat[oaie]');
/** «Risiede» is of a person, unless it is the problem that does, «nel» something. «Dimora» is always a home but for who has none, the
 *  measures of a judge and a historic house next to that word: a plain «la dimora» goes to a person. */
const LIVES = '(?<!(?:problema|nodo|motivo|causa|ragione|origine|difficoltà|differenza|soluzione|importanza|valore)(?: d(?:el|ella|ello|ei|egli|elle|ell[\'’]) ?\\p{L}+)? )risied(?:e|ono|eva|evano)(?! nel fatto(?!\\p{L}))|risied(?:e|ono|eva|evano)(?! ne(?:l|i|gli|ll[ae]?)(?!\\p{L}))'
  + '|dimor(?:ano|ava|avano|ant[ei])|(?<!(?:(?:senza|priv[oaie] di|non (?:ha|hanno|aveva|avevano))(?: (?:una|alcuna|più|fissa|stabile))*|(?:obbligo|divieto) di|storica|antica|nobile) )dimora(?! (?:storica|antica|nobil|signoril|patrizia|d[\'’]epoca))';
const HOME = new RegExp(`(?<!\\p{L})(?:${LIVES}|residen(?:te|ti|za)|abit(?:a|ano|ava|avano)|viv(?:e|ono|eva|evano)|domiciliat[oaie]|(?:su[oa]|loro|propri[oa]) (?:casa|abitazione|appartamento|alloggio|domicilio)|(?:in|sotto) casa(?! di (?:riposo|cura))|(?:casa|abitazione) (?:sua|loro|di(?! (?:riposo|cura))|del|della|dell(?=['’]))|civico)(?!\\p{L})|(?<!\\p{L})civ(?:v?\\.?|ici) ?(?:nr?\\.?[°º]? ?|numero )?\\d|(?<!\\p{L})(?:(?:d?al|del(?! (?:19|20)\\d\\d )|nr?\\.?[°º]?|numero) ?|(?:d?all|dell)['’] ?)\\d{1,4}(?: ?/? ?\\p{L})? di (?:${STREET}) |(?<!\\p{L})(?:${STREET})(?: (?!(?:dal|con|per|alle|ore|km|fra|tra)(?!\\p{L}))(?:\\p{L}\\.|[\\p{L}'’]+)){1,6},? ?(?:al |all['’] ?)?(?:nr?\\.?[°º]? ?|numero )?(?!\\d+(?:[.,]\\d+)* ?(?:grammi|chil[io]|euro|€|dosi|persone|uomini|donne|famiglie|feriti|arresti|auto|scooter|pistole|telefoni|metri|ore(?! ?\\d))(?!\\p{L}))(?!(?<=all['’] ?)1(?:[.:]\\d\\d| di notte))\\d`, 'iu');
/** The one of news-group.js, for the line of a scheda… */
const NATION = /\b(?:un[ao]?|due|tre|quattro|cinque|uomo|donna|uomini|donne|giovan[ei]|ragazz[oaie]|cittadin[oaie])\s(?:(?:romen|rumen|marocchin|tunisin|egizian|algerin|peruvian|ucrain|cilen|colombian|georgian|nigerian|filippin|stranier)[oaie]|(?:albanes|senegales|cines|cingales|bengales|nomad)[ei]|extracomunitari[oae]?)\b/i;
/** …and what it does not have: the formula of the releases, and more peoples. The origin of a fire is none. */
const ORIGIN = listed("di (?:nazionalità|cittadinanza|origini) \\p{L}+|di origine (?!dolos|colpos|accident|elettric|natural|sconosciut|ignot|incert|ancora|da )\\p{L}+|(?:sud|nord|centro|latino)(?:american|african)[oaie]"
  + '|(?:un[ao]?|due|tre|uomo|donna|uomini|donne|giovan[ei]|cittadin[oaie]) (?:rom|(?:american|african|cuban|moldav|pakistan|brasilian|ecuadorian|dominican|venezuelan|argentin|polacc|bulgar|serb|bosniac|turc|sirian|afghan|indian|libic|somal|gambian|malian|russ)[oaie]|(?:ghanes|libanes|sudanes)[ei])');
const MARK = /\[(?:email|link|profilo|telefono|conto|codice)\]/;

/** `COPIA` words in a row, or the title of a source, whole or most of it. The places go from both sides:
 *  their words do not count, and a sentence copied through one is still a copy. */
function copies({ title, text: testo }, d) {
  const bare = (s) => d.fatto.luoghi.reduce((line, p) => line.split(` ${fold(p)} `).join(' '), ` ${fold(s)} `);
  const theirs = d.fonti.flatMap((f) => [f.titolo, f.testo]).map(bare);
  const run = (s) => bare(s).trim().split(' ').some((_, i, w) => i + COPIA <= w.length && theirs.some((t) => t.includes(` ${w.slice(i, i + COPIA).join(' ')} `)));
  const same = (a, b) => a === b || [[a, b], [b, a]].some(([x, y]) => words(x).length >= 5 && ` ${y} `.includes(` ${x} `));
  return [(run(title) || run(testo)) && 'parole_copiate', d.fonti.some((f) => same(fold(f.titolo), fold(title))) && 'titolo_della_fonte'].filter(Boolean);
}

/** The reasons the code finds in our words. The sure ones are in SCARTA; the others ask for a person. */
function wrong(news, used, d, attribuzioni) {
  const line = `${news.title}. ${news.text}`;
  const all = [line, ...news.places].join('. ');
  const undated = [withoutItsDay(line, { giorno: d.fatto.giorno, luoghi: [] }), ...news.places].join('. '); // «in via X il 20 marzo» is no street number
  const rest = withoutItsDay(line, d.fatto);
  const [t, s] = [words(news.title).length, words(news.text).length];
  const cited = attribuzioni.map((a) => nameOf(a.source_id));
  const says = (name) => literally(name, 'u').test(line);
  const theirs = new Set(d.fonti.flatMap((f) => numbersOf(`${f.titolo} ${f.testo}`)));
  return [
    ...((t < TITOLO[0] || t > TITOLO[1] || s > TESTO || news.text.length < TESTO_MIN) ? ['lunghezza'] : []),
    ...copies(news, d),
    MARK.test(maskContacts(all)) && 'recapito',
    (perhapsName(line, d, cited) || d.named) && 'forse_nome',
    AGE.test(all) && 'eta',
    HOME.test(undated) && 'casa',
    ((without(line, d.fatto.luoghi).match(PLACE) || []).some((m) => ROAD.test(m)) // R-C06: a source may have the street of a home
      || d.uffici.some((o) => ` ${fold(without(line, d.fatto.luoghi))} `.includes(` ${fold(o).replace(/^roma (?!(?:nord|sud|est|ovest|centro|capitale)$)/, '')} `))) && 'luogo_non_del_fatto',
    (NATION.test(all) || ORIGIN.test(all)) && 'nazionalita',
    SENSITIVE.test(all) && 'parole_sensibili',
    (GUILT.test(line) || CAUGHT.test(line) || (ACCUSED.test(line) && DID.test(line)) || (CONVICTED.test(line) && !/(?<!\p{L})condann/iu.test(textsOf(d)))) && 'parole_di_colpa',
    /[«»“”"]/.test(line) && 'virgolette',
    DAY.test(rest) && 'data',
    numbersOf(rest).some((n) => !theirs.has(n)) && 'numero_non_in_fonte',
    Object.values(TESTATE).some((n) => says(n) && !cited.includes(n)) && 'testata_estranea',
    d.press && !used.some((f) => says(f.nome)) && 'attribuzione_mancante',
  ].filter(Boolean);
}

/* ----- the item, and the three steps ------------------------------------------- */

/** The item (CONTRATTI.md, section 7 B, «File»), always a draft: `zone_unknown` blocks it until the
 *  geography is there, and `missing_fields` says what else this step does not know. */
function itemOf(input, d, news) {
  const { fact, pubblicazione, attribuzioni, raggruppamento, prompts, now } = input;
  const p = d.primo;
  return {
    schema_version: 'pilot-news-0.1', content_id: fact.content_id, content_type: 'news', stream: 'news',
    source: { source_channel: p.source_channel, source_id: p.source_id, source_url: p.url, published_at_utc: p.published_at_utc || null,
      retrieved_at: p.retrieved_at || null, source_hash: input.source_hash || null },
    news: Object.assign(news, { kind: p.tipo, update: d.fatto.sviluppo, case_status: null }),
    geography: { is_rome: null, city_slug: 'roma', publication_zone_id: null, neighbourhood_id: null, geo_level: null, municipality_code: null, geo_basis: null, geo_verification_status: null },
    editorial: { editorial_class: null, editorial_basis: null },
    quality: { requires_review: true, reject_reason: 'zone_unknown', missing_fields: ['geography.publication_zone_id', 'geography.is_rome', 'editorial.editorial_class', 'news.case_status',
      ...(news.fact_day ? [] : ['news.fact_day']), ...(input.source_hash ? [] : ['source.source_hash'])], review_flags: [] },
    lifecycle: { status: 'active', removed_from_source_at: null, cancelled_at_source: false },
    pilot: { workstream: 'B', esito: null, attribuzioni, nomi: [], costo: null, pubblicazione, raggruppamento,
      scrittura: { modello: MODELS.scrittura.id, prompt: sha16(prompts.scrittura), scritta_il: now, impronta_fonti: sha16(shown(d.fonti)) }, verifica: null },
  };
}

const result = (motivi, more) => Object.assign({ esito: !motivi.length ? 'pronta' : motivi.some((m) => SCARTA.has(m)) ? 'scartata' : 'da_rivedere',
  motivi, errore: null, body: null, item: null, file_name: null }, more);
/** The item with what is known of its verification; without a verdict it says so. `esito` is the word of
 *  everything together: `passed` is of the second model alone, and stays true on a name the code has seen. */
function withVerification(item, segnali, { flags, errore, checks, of }, { prompts, now }, costi) {
  const review_flags = [...new Set([...segnali, ...flags])];
  const verifica = { stato: DRAFT, passed: flags.length === 0, modello: checks ? MODELS.verifica.id : null, prompt: checks ? sha16(prompts.verifica) : null,
    checks, flags, errore, of: of || null, verificata_il: checks ? now : null };
  return Object.assign({}, item, { quality: Object.assign({}, item.quality, { review_flags }), pilot: Object.assign({}, item.pilot, { esito: review_flags.length ? 'da_rivedere' : 'pronta', costo: costOf(costi), verifica }) });
}

/** Step 1: `body` of the first call, or the outcome of a fact that is not to be written. */
function askText(input) {
  const d = prepare(input);
  return d.motivi.length ? result(d.motivi, { costi: [] }) : result([], { esito: null, body: writingRequest(d, input.prompts.scrittura), costi: [] });
}

/** Step 2: the words of the first model through the checks of the code. Refused words leave only their
 *  reason; the others become an item without verification, already whole if the second call never comes,
 *  and `body`, that call. */
function readText(input) {
  const { fact, attribuzioni, prompts } = input;
  const d = prepare(input);
  const a = readAnswer(input.response, 'scrittura');
  const costi = costRows(a, 'scrittura', fact.content_id, input);
  if (d.motivi.length) return result(d.motivi, { costi });
  const v = a.value;
  const fits = shaped(v, ['codice', 'titolo', 'testo', 'fonti', 'dubbi']) && typeof v.titolo === 'string' && typeof v.testo === 'string' && Array.isArray(v.fonti)
    && v.fonti.every((c) => d.fonti.some((f) => f.codice === c)) && Array.isArray(v.dubbi) && v.dubbi.every((x) => DUBBI.includes(x));
  const errore = a.errore || (!fits ? 'fuori_forma' : v.codice !== sha16(toWrite(d)) ? 'altra_richiesta' : null);
  if (errore) return result(['scrittura_mancata'], { errore, costi });
  const dubbi = v.dubbi.map((x) => `dubbio_${x}`);
  const line = (s) => s.normalize('NFC').replace(/\s+/g, ' ').trim();
  const news = { title: line(v.titolo), text: line(v.testo), fact_day: d.fatto.giorno, places: d.fatto.luoghi };
  if (!news.title && !news.text) return result(['non_scritta', ...dubbi], { costi });
  const used = d.fonti.filter((f) => v.fonti.includes(f.codice));
  const found = [...wrong(news, used, d, attribuzioni), ...(used.length ? [] : ['fonti_non_dette'])];
  if (found.some((m) => SCARTA.has(m))) return result(found, { costi });
  const item = withVerification(itemOf(input, d, news), [...found, ...dubbi, ...d.segnali], { flags: ['second_verification_missing'], errore: 'non_chiesta', checks: null }, input, costi);
  item.pilot.scrittura.fonti = used.map((f) => f.record_id);
  return result(item.quality.review_flags, { esito: null, body: checkRequest(d, item, prompts.verifica), item, file_name: `${fact.content_id.replace(/^qn:roma:nws:/, 'roma__nws__')}.json`, costi });
}

/** Step 3: the verdict. Only every answer `si`, on these words, passes (DEC-015). */
function readCheck({ item, response, prompts, costi: before, now, execution_id, file_name }) {
  if (!item || !item.pilot || !item.pilot.scrittura) throw new Error('item_missing');
  const a = readAnswer(response, 'verifica');
  const costi = [...(before || []), ...costRows(a, 'verifica', item.content_id, { now, execution_id })];
  const v = a.value;
  const fits = shaped(v, ['codice', 'esiti']) && shaped(v.esiti, CONTROLLI) && Object.values(v.esiti).every((x) => ['si', 'no', 'dubbio'].includes(x));
  const errore = a.errore || (fits ? null : 'fuori_forma');
  const flags = errore ? ['second_verification_missing'] : v.codice !== markOf(item) ? ['second_verification_of_another_record']
    : CONTROLLI.filter((k) => v.esiti[k] !== 'si').map((k) => `second_verification_${k}`);
  const done = withVerification(item, item.quality.review_flags.filter((f) => !f.startsWith('second_verification_')), { flags, errore, checks: errore ? null : v.esiti, of: errore ? null : v.codice }, { prompts, now }, costi);
  return result(done.quality.review_flags, { errore, item: done, file_name, costi });
}

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = { MODELS, TESTATE, TITOLO, TESTO, MAX_FONTI, MAX_TESTO, MAX_TESTO_ELENCO, DUBBI, CONTROLLI, CLOSED_AGENCIES, DRAFT, decodeEntities, text, numbersOf,
    readAnswer, askText, readText, readCheck };
  return;
}

/* n8n Code node, "Run Once for Each Item" — the per-item adapter. `stage` says which step runs; `now` is
 * given, never read here. What was read of a source leaves the item as soon as no step needs it. */
const STEPS = { ask_text: askText, read_text: readText, read_check: readCheck };
if (!Object.prototype.hasOwnProperty.call(STEPS, $json.stage)) throw new Error('stage_unknown');
Object.assign($json, STEPS[$json.stage](Object.assign({}, $json, { execution_id: String($execution.id) })));
delete $json.response;
if (!$json.body) delete $json.prompts;
if (!$json.body || $json.stage !== 'ask_text') { delete $json.pages; delete $json.records; }
return $input.item;

/**
 * news-group.js — workstream B: which records tell the same fact. Steps 1, 3 and 5 of
 * docs/pilota/B_RAGGRUPPAMENTO.md (preparation, candidates, verification and place), the
 * check of the model's answers of steps 2 and 4, and on top of news-fact.js whether the
 * grouping lets a fact be published and the day's list of doubts (owner choice 3(b)). The
 * rules are in that document, sections 3, 5 and 6, and in docs/pilota/CONTRATTI.md, section 7
 * («B · Notizie»); this file does not restate them. The model reads and proposes, this code
 * decides (section 4).
 *
 * Three tables of this file are builder proposals that the document asks for without fixing
 * them (section 5): the families of `tipo` (FAMIGLIE), the cap of 10 candidates and the three
 * schede shown per candidate. Each has its test in tests/test_news_group.js.
 *
 * The identity code (canonical URL, content_id) and `validInstant` are copies of
 * news-identity.js and news-fact.js, because an n8n Code node cannot require another file;
 * tests/test_news_group.js keeps them byte-equal.
 *
 * ONE SOURCE, TWO CONTEXTS (code-nodes/README.md): under plain Node `$input` is undefined, so
 * the tail exports and stops; inside the n8n Code node ("Run Once for Each Item", JavaScript)
 * the same file runs its per-item adapter.
 */
'use strict';

/* ----- copies kept byte-equal by the tests ------------------------------- */

/** Query parameters that track a visit and never identify a page. */
const TRACKING_PARAM = /^(utm_[a-z0-9_]+|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|_ga|_gl)$/i;

/** The characters the WHATWG URL standard percent-encodes in an http(s) path: C0 controls,
 *  space, `"`, `<`, `>`, `^`, `` ` ``, `{`, `}`, DEL and everything outside ASCII. Any other
 *  character, `%` included, is kept as it is. `^` follows the current standard, as Node 24
 *  does; older parsers keep it. */
const PATH_ENCODE = /[\u0000-\u0020"<>^`{}\u007f-\u{10ffff}]/u;
/** An unpaired UTF-16 surrogate, which the URL standard reads as U+FFFD. */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** application/x-www-form-urlencoded, the serialization of URLSearchParams. */
function formEncode(s) {
  return encodeURIComponent(s).replace(/[!'()~]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()).replace(/%20/g, '+');
}

/** The forgiving decoding of URLSearchParams: `+` is a space, a `%` not followed by two hex
 *  digits stays as it is, and bytes that are not UTF-8 become U+FFFD. */
function formDecode(s) {
  const bytes = [];
  const t = s.replace(/\+/g, ' ');
  for (let i = 0; i < t.length; i += 1) {
    if (t[i] === '%' && /^[0-9A-Fa-f]{2}$/.test(t.slice(i + 1, i + 3))) {
      bytes.push(parseInt(t.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const cp = t.codePointAt(i);
      const ch = String.fromCodePoint(cp);
      if (cp > 0xffff) i += 1;
      for (const b of Buffer.from(ch, 'utf8')) bytes.push(b);
    }
  }
  return Buffer.from(bytes).toString('utf8');
}

/** The canonical form of an http(s) URL, read with patterns: the n8n Code node has no `URL`
 *  global and no `url` module. tests/test_web_event_identity.js checks it against the WHATWG
 *  parser; what that parser would rewrite in ways a pattern cannot follow is refused rather
 *  than guessed: a host that is not plain ASCII, and a literal IP address. */
function canonicalUrl(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') throw new Error('url_missing');
  // Unpaired surrogates become U+FFFD first, as the conversion of the argument to a string of
  // Unicode scalar values does before the standard's parser runs; then whitespace at both ends,
  // Unicode spaces included (the reading before this file did the same); then the standard
  // drops C0 controls and spaces at both ends, and tabs and line breaks anywhere.
  const input = raw.replace(LONE_SURROGATE, '\uFFFD').trim().replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, '').replace(/[\t\n\r]/g, '');
  const sm = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(input);
  if (!sm) throw new Error('url_invalid');
  let scheme = sm[1].toLowerCase();
  if (scheme !== 'http' && scheme !== 'https') throw new Error('url_not_http');
  // For http(s) the standard accepts any run of slashes or backslashes after the scheme, none
  // included: `https:esempio.it`, `https:/esempio.it` and `https:\\esempio.it` are one URL.
  const m = /^[A-Za-z][A-Za-z0-9+.-]*:[/\\]*([^/?#\\]*)([^?#]*)(?:\?([^#]*))?(?:#[\s\S]*)?$/.exec(input);
  if (!m) throw new Error('url_invalid');
  const hm = /^([^:@[\]]+)(?::(\d*))?$/.exec(m[1]);
  if (!hm) throw new Error('url_invalid');
  let host = hm[1].toLowerCase();
  // ASCII the standard keeps as it is in a host; `%`, which it would decode, is refused.
  if (!/^[a-z0-9.\-_~!$&'()*+,;=`{}"]+$/.test(host)) throw new Error('url_invalid');
  // A last label that is a number makes the host an IPv4 address to the WHATWG parser.
  const last = host.replace(/\.$/, '').split('.').pop();
  // An empty last label (the host ends in more than one dot) is not a number: the host stays a
  // domain, as the standard reads it.
  if (/^(\d+|0x[0-9a-f]*)$/.test(last)) throw new Error('url_invalid');
  let port = hm[2] === undefined || hm[2] === '' ? '' : String(Number(hm[2]));
  if (port !== '' && Number(port) > 65535) throw new Error('url_invalid');
  // The default port of the original scheme goes. An explicit port is part of the identity,
  // and http on 443 stays http: upgrading it would make the port vanish and merge two addresses.
  if ((scheme === 'http' && port === '80') || (scheme === 'https' && port === '443')) port = '';
  if (!(scheme === 'http' && port === '443')) scheme = 'https';
  host = host.replace(/^www\.(?=.)/, ''); // a host that is only `www.` keeps it, as the standard does
  const segments = [];
  for (const seg of m[2].replace(/\\/g, '/').split('/').slice(1)) {
    if (seg === '.' || seg.toLowerCase() === '%2e') continue;
    if (seg === '..' || /^(\.|%2e)(\.|%2e)$/i.test(seg)) { segments.pop(); continue; }
    segments.push([...seg].map((c) => (PATH_ENCODE.test(c) ? encodeURIComponent(c) : c)).join(''));
  }
  const path = ('/' + segments.join('/')).replace(/\/+$/, '') || '/';
  const kept = (m[3] === undefined ? [] : m[3].split('&'))
    .filter((pair) => pair !== '')
    .map((pair) => {
      const i = pair.indexOf('=');
      return i < 0 ? [formDecode(pair), ''] : [formDecode(pair.slice(0, i)), formDecode(pair.slice(i + 1))];
    })
    .filter(([k]) => !TRACKING_PARAM.test(k))
    .sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1));
  const query = kept.map(([k, v]) => `${formEncode(k)}=${formEncode(v)}`).join('&');
  return `${scheme}://${host}${port ? ':' + port : ''}${path}${query ? '?' + query : ''}`;
}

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

/* ----- the tables of this step ------------------------------------------ */

/** The channel of each source read, as `SOURCES` of news-collect.js gives it; the tests keep
 *  the two equal. The channel always comes from the source the record was read in. */
const SOURCE_CHANNELS = Object.freeze({
  'questure.poliziadistato.it': 'news_official',
  'carabinieri.it': 'news_official',
  'abitarearoma.it': 'news_press',
  'cdn.ilfaroonline.it': 'news_press',
});

/** The values of `tipo`: the list of tools/cronaca-prova/ISTRUZIONI_CHIUSE.md. */
const TIPI = ['arresto', 'rapina', 'furto', 'aggressione', 'droga', 'truffa', 'incidente', 'incendio', 'soccorso',
  'morte', 'controlli', 'sgombero', 'sequestro', 'altro'];
const AMBITI = ['cronaca', 'non_cronaca'];
const LIVELLI = ['via', 'luogo', 'quartiere', 'altro'];
const GENERI = ['eta', 'persone', 'oggetto', 'mezzo'];
const AGGIORNAMENTI = ['convalida', 'scarcerazione', 'processo', 'sentenza', 'indagini', 'altro'];
/** The themes of the news that is not cronaca (DEC-050, point 1): an open list, so a scheda that
 *  fits none says `nessuno`, which is counted and never published. */
const TEMI = ['mobilita_trasporti', 'lavori_decoro_ambiente', 'servizi_avvisi', 'politica_amministrazione',
  'cultura_associazioni', 'commercio_lavoro', 'sport_quartiere', 'nessuno'];
const SCHEDA_KEYS = ['ambito', 'tipo', 'tema', 'data_fatto', 'luoghi', 'nel_comune', 'dettagli', 'case_status', 'persone',
  'fatto_minore', 'fa_nomi', 'aggiornamento', 'sintesi'];

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/* ----- days of Rome -------------------------------------------------------- */

const ROME_DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' });

/** The day in Rome of a UTC instant, `YYYY-MM-DD` (section 5: dates are days of Rome). */
function romeDay(instant) {
  const parts = {};
  for (const p of ROME_DAY.formatToParts(new Date(Date.parse(instant)))) parts[p.type] = p.value;
  return `${parts.year}-${parts.month}-${parts.day}`;
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A `YYYY-MM-DD` that names a real day. */
function validDay(v) {
  const m = typeof v === 'string' ? ISO_DAY.exec(v) : null;
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/* ----- step 1: preparation -------------------------------------------------- */

const PAGE = /^originali\/notizie_(.+)_(\d{8}T\d{6}Z)_(\d+)\.(xml|html|json)$/;
const RIGHE = /^notizie_righe_(\d{8}T\d{6}Z)\.json$/;

/** Step 1 for one record (section 2, «I record»): channel from the source read, `source_id`
 *  from the URL of the record, the record id, the day of Rome. A record that does not read
 *  stops (`fermo`) with its motive, never guessed. Preparing a prepared record gives the same. */
function prepareRecord(record, inizio, index) {
  const base = { inizio, index };
  const unreadable = !record || typeof record !== 'object' || Array.isArray(record)
    || (record.stato === 'fermo' && record.motivo === 'record_illeggibile' && !has(record, 'url'));
  if (unreadable) return Object.assign(base, { stato: 'fermo', motivo: 'record_illeggibile' });
  const stop = (motivo, extra) => Object.assign({}, record, base, extra || {}, { stato: 'fermo', motivo });
  let recordId;
  try { recordId = canonicalUrl(record.url); } catch (e) { return stop('url_illeggibile'); }
  const page = typeof record.page === 'string' ? PAGE.exec(record.page) : null;
  if (!page) return stop('pagina_mancante', { record_id: recordId });
  // The page and the records file come from the same run (news-collect.js names both with its
  // start): a page of another run would put the record out of the reading order (section 5).
  if (page[2] !== inizio) return stop('pagina_di_altra_corsa', { record_id: recordId });
  const read = page[1];
  if (!has(SOURCE_CHANNELS, read)) return stop('fonte_sconosciuta', { record_id: recordId });
  const channel = SOURCE_CHANNELS[read];
  if (record.source_channel !== undefined && record.source_channel !== null && record.source_channel !== channel) {
    return stop('canale_diverso', { record_id: recordId });
  }
  const host = /^https?:\/\/([^/:?#]+)/.exec(recordId)[1];
  const related = host === read || host.endsWith('.' + read) || read.endsWith('.' + host);
  if (!host.includes('.') || !related) return stop('host_diverso', { record_id: recordId });
  let giorno;
  let fromRetrieved = false;
  if (record.published_at_utc !== null && record.published_at_utc !== undefined) {
    // The day alone (DEC-041) is its own day of Rome: it reads as midnight UTC.
    if (!validDay(record.published_at_utc) && !validInstant(record.published_at_utc)) return stop('data_illeggibile', { record_id: recordId });
    giorno = romeDay(record.published_at_utc);
  } else if (validInstant(record.retrieved_at)) {
    giorno = romeDay(record.retrieved_at);
    fromRetrieved = true;
  } else {
    return stop('data_illeggibile', { record_id: recordId });
  }
  const out = Object.assign({}, record, base, { source_id: host, source_channel: channel, record_id: recordId, giorno,
    giorno_da_retrieved: fromRetrieved, stato: 'pronto' });
  delete out.motivo;
  delete out.primo;
  return out;
}

/** Step 1 for one file of records, `notizie_righe_<inizio>.json` (news-parse.js), read or as its
 *  text (`body`). A file that does not read stops by itself, with its motive, not the others. */
function prepareFile({ name, records, body }) {
  const m = RIGHE.exec(name || '');
  if (!m) throw new Error(`not a records file: ${name}`);
  let list = records;
  if (list === undefined) { try { list = JSON.parse(body).records; } catch (e) { list = null; } }
  if (!Array.isArray(list)) return [{ inizio: m[1], index: -1, stato: 'fermo', motivo: 'file_illeggibile' }];
  return list.map((r, i) => prepareRecord(r, m[1], i));
}

/** Step 1 for every file with pending work (section 2). A record whose id is already prepared
 *  earlier in the reading order (file `<inizio>`, then place in the file: section 5), the same
 *  page with its query written otherwise, stops (`record_ripetuto`, with the first one): one
 *  record id has one set of schede (section 3). The records come back in reading order,
 *  whatever the order of the list of files. */
function prepareFiles(files) {
  if (!Array.isArray(files)) throw new Error('files_missing');
  const prepared = files.flatMap(prepareFile);
  const before = (a, b) => a.inizio < b.inizio || (a.inizio === b.inizio && a.index < b.index);
  const first = new Map();
  for (const r of prepared) {
    if (r.stato !== 'pronto') continue;
    const seen = first.get(r.record_id);
    if (!seen || before(r, seen)) first.set(r.record_id, r);
  }
  return prepared.slice().sort((a, b) => (before(a, b) ? -1 : before(b, a) ? 1 : 0)).map((r) => {
    if (r.stato !== 'pronto') return r;
    const seen = first.get(r.record_id);
    if (seen === r) return r;
    return Object.assign({}, r, { stato: 'fermo', motivo: 'record_ripetuto', primo: { inizio: seen.inizio, index: seen.index } });
  });
}

/* ----- step 2: the check of the schede ------------------------------------ */

const plainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const shortText = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max && !/[\r\n\u2028\u2029]/.test(v);
/** Text compared as section 3 says: no case, accents, punctuation or repeated spaces. */
function normKey(v) {
  return String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** A text compared with others (a place, a detail): it must keep a letter or a digit once
 *  normalized, or two marks of punctuation would be «the same place». */
const comparable = (v, max) => shortText(v, max) && normKey(v) !== '';

/** A detail as the model writes it, or null when it is out of form (section 3, `dettagli`). */
function checkDetail(d) {
  if (!plainObject(d) || Object.keys(d).some((k) => k !== 'genere' && k !== 'valore')) return null;
  if (!GENERI.includes(d.genere)) return null;
  if (d.genere === 'eta') return Number.isSafeInteger(d.valore) && d.valore >= 0 && d.valore <= 130 ? { genere: 'eta', valore: d.valore } : null;
  if (d.genere === 'persone') return Number.isSafeInteger(d.valore) && d.valore >= 1 ? { genere: 'persone', valore: d.valore } : null;
  return comparable(d.valore, 80) ? { genere: d.genere, valore: d.valore.trim() } : null;
}

/** The bounds of the prompt that the code applies, the schede past which an answer is out of form,
 *  and the days past which the day of a fact that is no update is a misreading and counts as no
 *  day (the last two are a builder's, PROVISIONAL). */
const MAX_DETTAGLI = 8;
const MAX_SCHEDE = 30;
const GIORNI_FATTO = 3 * 366;
/** A street without its number, which would make it another place in another scheda. */
const CIVICO = new RegExp(String.raw`^((?:via|viale|vicolo|piazza|piazzale|piazzetta|largo|corso|lungotevere|lungomare|borgo|salita|circonvallazione)\s.*?\p{L}{3,}.*?)`
  + String.raw`(?<!\bkm\.?|chilometro)[\s,]+(?:n[.°º]*\s*|numero\s+|civico\s+)?\d{1,4}(?:\s?[-–\/]\s?\d{1,4})?(?:\s?\/?\s?(?:[a-z]|bis|ter))?(?:[\s,]+(?:int|interno|scala|pal|palazzina)\b.*)?$`, 'iu');

/** «un uomo di 40 anni», «donna, 40 anni», «morto a 40 anni»: the age of a person, not the years of a sentence. */
const anni = (n) => String.raw`\b(?:(?:uomo|uomini|donn[ae]|ragazz[oaie]|giovan[ei]|bambin[oaie]|figli[oaie]?|student(?:e|i|ess[ae])|alunn[oaie]|anzian[oaie]|person[ae]|vittim[ae]|pedon[ei]|operai[oae]?|cittadin[oaie]|conducent[ei]|\p{L}*(?:tur|cicl|automobil|aut)ist[aei]),?\s(?:di\s)?|mort[oaie]\sa\s)${n}\sanni\b`;
/** The words of a minor: a case of `persone`, whatever the model says (a builder's list, PROVISIONAL). */
const MINORE = new RegExp(String.raw`\b(?:minorenn[ei]|(?:un|do|tre|quattor|quin|se)dicenn[ei]|diciassettenn[ei]|(?:\d|1[0-7])\s?enn[ei]|bambin[aoei](?!\sGes)|bimb[aoei]|ragazzin[aoei]|neonat[aoei]|adolescent[ei]|(?:una?|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|\d+)\sminor[ei])\b|${anni(String.raw`(?:\d|1[0-7])`)}`, 'iu');

/** What the prompt forbids in a synthesis and a rule can see (a builder's list, PROVISIONAL). The
 *  answer stands: the scheda says that its line is not for a page before a person has read it. */
const DA_RIVEDERE = {
  eta: new RegExp(String.raw`\d\s?enn[ei]\b|(?<!\p{L})\p{L}*(?:dic|vent|trent|quarant|cinquant|sessant|settant|ottant|novant)\p{L}{0,8}enn[ei]\b|\bminorenn[ei]\b|${anni(String.raw`\d{1,3}`)}`, 'iu'),
  colpevole: /\b(?:ladr[oiae]|(?:spacciat|borseggiat|truffat|rapinat|scippat|stuprat|violentat|molestat)(?:or|ric)[ei]|pusher|assassin[oiae]|omicida|killer|delinquent[ei]|malvivent[ei]|piroman[ei])\b/i,
  iniziali: /(?<!\p{L})\p{Lu}\.\s?\p{Lu}\.(?!\p{L})/u,
  nazionalita: /\b(?:un[ao]?|due|tre|quattro|cinque|uomo|donna|uomini|donne|giovan[ei]|ragazz[oaie]|cittadin[oaie])\s(?:(?:romen|rumen|marocchin|tunisin|egizian|algerin|peruvian|ucrain|cilen|colombian|georgian|nigerian|filippin|stranier)[oaie]|(?:albanes|senegales|cines|cingales|bengales|nomad)[ei]|extracomunitari[oae]?)\b/i,
  contatto: /\[(?:email|link|profilo|telefono|conto|codice)\]/,
  casa: /\bresidente\sa[d]?\s\p{Lu}|\b(?:(?:sua|loro|propria)\s(?:casa|abitazione)|residente|abita|abitano|abitava)\b[^.;]*\b(?:via|viale|vicolo|piazza|piazzale|largo|corso)\s|\b(?:via|viale|vicolo|piazza|piazzale|largo|corso)(?:\s(?!(?:dal|con|per|alle|ore|circa|km)\b)[\p{L}'’.]+){1,5},?\s(?:n\.?\s?)?\d{1,3}\b(?!\s\p{L}{3,})/iu,
};
/** Two capitals in a row that are no place of the scheda may be a name, when the text gives one. */
const FORSE_NOME = /(?<!\p{L})(?!(?:San|Santa|Squadra|Polizia|Guardia|Croce|Il|La|Lo|Gli|Le|Una?|Uno|Al|Alla|Nel|Nella|Dal|Dalla|Del|Della|Sul|Sulla|In|Tra|Fra|Due|Tre)\s)\p{Lu}\p{Ll}+\s\p{Lu}\p{Ll}+/u;

/** The motives for which a synthesis waits for a person: none for most. */
function sintesiDaRivedere(sintesi, luoghi, cercaNomi) {
  const out = Object.keys(DA_RIVEDERE).filter((k) => DA_RIVEDERE[k].test(sintesi));
  if (cercaNomi && FORSE_NOME.test(luoghi.reduce((t, l) => t.split(l.testo).join('…'), sintesi))) out.push('forse_nome');
  return out;
}

/** One scheda as the model writes it, or a motive when it is out of form. */
function checkOneScheda(s, record) {
  if (!plainObject(s)) return 'scheda_non_oggetto';
  const extra = Object.keys(s).find((k) => !SCHEDA_KEYS.includes(k));
  if (extra) return `campo_sconosciuto:${extra}`;
  if (!AMBITI.includes(s.ambito)) return 'ambito';
  if (s.fa_nomi !== true && s.fa_nomi !== false) return 'fa_nomi';
  if (!shortText(s.sintesi, 300)) return 'sintesi';
  const cronaca = s.ambito === 'cronaca';
  if (cronaca ? !TIPI.includes(s.tipo) : (s.tipo !== undefined && s.tipo !== null)) return 'tipo';
  if (cronaca ? (s.tema !== undefined && s.tema !== null) : !TEMI.includes(s.tema)) return 'tema';
  const agg = s.aggiornamento === undefined || s.aggiornamento === null || s.aggiornamento === '' ? null : s.aggiornamento;
  if (agg !== null && (!cronaca || !AGGIORNAMENTI.includes(agg))) return 'aggiornamento';
  const df = s.data_fatto === undefined || s.data_fatto === null || s.data_fatto === '' ? null : s.data_fatto;
  // An impossible date: not a day, or a fact after the day of the record that tells it.
  if (df !== null && (!validDay(df) || df > record.giorno)) return 'data_fatto';
  // The day the page was read, when the record has no other, is no day of a fact either; nor is
  // the day of a release that gives no hour (DEC-041), which the source does not say of the fact:
  // it is kept aside, as `data_letta`, for `datesInPlace`.
  const dayAlone = record.giorno_da_retrieved || (record.source_channel === 'news_official' && validDay(record.published_at_utc));
  const misread = df !== null && ((agg === null && Date.parse(record.giorno) - Date.parse(df) > GIORNI_FATTO * 864e5) || (dayAlone && df === record.giorno));
  const luoghi = s.luoghi === undefined || s.luoghi === null ? [] : s.luoghi;
  if (!Array.isArray(luoghi)) return 'luoghi';
  for (const l of luoghi) {
    if (!plainObject(l) || Object.keys(l).some((k) => k !== 'testo' && k !== 'livello')) return 'luoghi';
    if (!comparable(l.testo, 120) || !LIVELLI.includes(l.livello)) return 'luoghi';
  }
  const dettagli = s.dettagli === undefined || s.dettagli === null ? [] : s.dettagli;
  if (!Array.isArray(dettagli)) return 'dettagli';
  const checked = dettagli.map(checkDetail);
  if (checked.some((d) => d === null)) return 'dettagli';
  // The signals of DEC-034 point 5: `persone` is a flag (CRONACA_PROCESSO_2026-10.md, phase 2).
  // The values of `case_status` come with the PR of the filter (CONTRATTI.md, section 7 B,
  // «Raggruppamento»): until it fixes them only an empty one passes, so no free text, and no
  // name, enters a scheda.
  if (s.case_status !== undefined && s.case_status !== null) return 'case_status';
  if (typeof s.persone !== 'boolean') return 'persone';
  // A scheda saved before these two were asked has neither: null, and nothing is published on it.
  const known = (k) => (s[k] === undefined ? null : s[k]);
  const unread = ['nel_comune', 'fatto_minore'].find((k) => known(k) !== null && typeof s[k] !== 'boolean');
  if (unread) return unread;
  const unwritten = new Set(record.luoghi_non_letti || []);
  const all = luoghi.map((l) => {
    const place = { testo: l.livello === 'via' ? l.testo.trim().replace(CIVICO, '$1') : l.testo.trim(), livello: l.livello };
    return unwritten.has(normKey(place.testo)) ? Object.assign(place, { non_letto: true }) : place;
  });
  // The name of an office is kept aside, where no step looks for the place of the fact.
  const ofOffice = (l) => l.livello !== 'altro' && (record.luoghi_di_ufficio || []).includes(normKey(l.testo));
  const [places, aside] = [all.filter((l) => !ofOffice(l)), all.filter(ofOffice).map((l) => l.testo)];
  const daRivedere = sintesiDaRivedere(s.sintesi, all, cronaca && s.fa_nomi)
    .concat(aside.some((t) => ` ${normKey(s.sintesi)} `.includes(` ${nameKey(t)} `)) ? ['luogo_di_ufficio'] : []);
  return {
    ambito: s.ambito,
    tipo: cronaca ? s.tipo : null,
    tema: cronaca ? null : s.tema,
    data_fatto: misread ? null : df,
    ...(misread ? { data_letta: df } : {}),
    luoghi: places,
    ...(aside.length ? { luoghi_di_ufficio: aside } : {}),
    nel_comune: known('nel_comune'),
    dettagli: cronaca ? checked.slice(0, MAX_DETTAGLI) : [],
    case_status: known('case_status'),
    // A minor and a fact whose type is a death are cases of `persone`, whatever the model says
    // (R-C05, CRONACA_PROCESSO_2026-10.md, 4.4; the type for every death is PROVISIONAL).
    persone: s.persone || checked.some((d) => d.genere === 'eta' && d.valore < 18) || (cronaca && (s.tipo === 'morte' || MINORE.test(s.sintesi))),
    fatto_minore: known('fatto_minore'),
    fa_nomi: s.fa_nomi,
    aggiornamento: agg,
    sintesi: s.sintesi.trim(),
    sintesi_da_rivedere: daRivedere,
  };
}

/** Step 2, the code's part (section 4): the model's answer for one prepared record becomes its
 *  schede, each with its place `n` (`withRecord` adds the record's id), or
 *  `{ ok: false, motivo }` for an answer out of form, which is not saved (section 6). */
function checkSchede(risposta, record) {
  if (!record || record.stato !== 'pronto') throw new Error('record_not_prepared');
  if (!plainObject(risposta) || !Array.isArray(risposta.schede) || Object.keys(risposta).length !== 1) return { ok: false, motivo: 'forma' };
  if (risposta.schede.length === 0) return { ok: false, motivo: 'nessuna_scheda' };
  if (risposta.schede.length > MAX_SCHEDE) return { ok: false, motivo: 'troppe_schede' };
  const schede = [];
  for (let i = 0; i < risposta.schede.length; i += 1) {
    const s = checkOneScheda(risposta.schede[i], record);
    if (typeof s === 'string') return { ok: false, motivo: `scheda_${i + 1}:${s}` };
    schede.push(Object.assign(s, { n: i + 1 }));
  }
  return { ok: true, schede };
}

/** The places of the schede that the text sent to the model (`letto`, the message of
 *  news-model.js) does not hold. The answer stands: such a place is counted, and proves nothing. */
function unreadPlaces(schede, letto) {
  const said = ` ${normKey([letto.titolo, ...(letto.sezioni || []), letto.testo].filter(Boolean).join(' | '))} `;
  return [...new Set(schede.flatMap((s) => s.luoghi.map((l) => normKey(l.testo))))].filter((k) => !said.includes(` ${k} `));
}

/* The words that make the name of an office of police, Carabinieri, Polizia locale, Guardia di finanza or
 * Vigili del fuoco (section 3, «luoghi»): who they are, the offices that are only theirs, the units that
 * others have too, and what may stand between them and the place. A builder's lists, PROVISIONAL
 * (DEC-049, point 5). */
const some = (list) => new Set(list.split(' '));
const CORPI = some('carabinieri carabiniere cc militari polizia poliziotti agenti vigili finanza finanzieri gialle');
const UFFICI = some('commissariato questura tenenza caserma distaccamento commissariati tenenze caserme distaccamenti');
const REPARTI = some('stazione compagnia distretto gruppo nucleo comando reparto sezione squadra presidio posto stazioni compagnie distretti gruppi nuclei comandi reparti sezioni squadre presidi posti');
const PIU_DI_UNO = /^(?:commissariati|tenenze|caserme|distaccamenti|stazioni|compagnie|distretti|gruppi|nuclei|comandi|reparti|sezioni|squadre|presidi|posti)$/;
const PERSONALE = some('uomini donne investigatori comandante pattuglia pattuglie equipaggio equipaggi');
const DI = some('di d del dell dello della dei degli delle de');
const OSPEDALE = some('ospedale policlinico');
const DEL_NOME = some('roma capitale stato locale locali fuoco urbani arma provinciale territoriale operativo operativa radiomobile mobile investigativo ospedale policlinico p s ps');
const NUMERO = /^(?:[IVX]+|\d{1,2})[ºª]?$/;
/** What may stand between «davanti al» and an office, besides its number. */
const QUALE = /^(?:(?:prim|second|terz|quart|quint|sest|settim|ottav|non|decim|\p{L}+esim|nuov|vicin)[oa]|locale)$/u;
/** The railway police works in the stations: what follows its name is where it was. */
const FERROVIARIA = /^(?:polfer|ferroviari[ae])$/;
/** The words before an office that say the fact was there, in front of it or against it. */
const SUL_POSTO = /(?:^| )(?:(?:davanti a|di fronte a|nei pressi d)[a-z]*(?: una?)?|contro(?: (?:il|la|l|una?))?)$/;
/** A word with a capital, or a short name in capitals («EUR»): part of a name, unless it only begins a sentence. */
const NOME = /^(?!(?:Ad?|Alla?|All|In|Nel|Nella|Nell|Il|La|Lo|L|Gli|Le|Una?|Con|Per|Da|Dai|Dal|Dalla|Su|Sul|Sulla|Tra|Fra)$)\p{Lu}(?:\p{Ll}|\p{Lu}{0,2}$)/u;
/** The words said before a name, «Roma Garbatella» or «quartiere Garbatella», that a text may leave out. */
const DAVANTI = /^(?:(?:roma|zona|quartiere) )+(?!(?:nord|sud|est|ovest|centro|capitale)\b)/;
const nameKey = (v) => normKey(v).replace(DAVANTI, '');

const isUnit = (w) => Boolean(w) && (UFFICI.has(w.k) || REPARTI.has(w.k));
/** Whether the word `b` only says which office it is: «III» or «terzo» in «davanti al III Distretto»,
 *  «locale» in «davanti alla locale stazione», «X» in «Distretto X». */
function saysWhich(words, b) {
  const [prev, w, next] = [words[b - 1], words[b], words[b + 1]];
  const joined = (x) => /^[\s°]*$/.test(x.dopo);
  if (!w || !joined(w)) return false;
  const number = NUMERO.test(w.detto);
  return (isUnit(next) && (number || QUALE.test(w.k))) || (number && isUnit(prev) && joined(prev));
}

/** Whether the fact was at the office whose name holds the word `j` («davanti al commissariato X»):
 *  the name begins with the office, not with its people («contro gli agenti del commissariato X»),
 *  and one of the words of SUL_POSTO comes before it, or before what says which office it is. */
function wasThere(words, j) {
  const ofName = ({ k }) => [DI, UFFICI, REPARTI, DEL_NOME].some((set) => set.has(k)) || k === 'guardia' || k === 'fiamme';
  let from = j;
  for (let b = j - 1; b >= 0 && (ofName(words[b]) || saysWhich(words, b)); b -= 1) if (!DI.has(words[b].k) && !saysWhich(words, b)) from = b;
  if (!isUnit(words[from])) return false;
  if (saysWhich(words, from - 1)) from -= 1;
  return SUL_POSTO.test(words.slice(Math.max(0, from - 4), from).map((w) => w.k).join(' '));
}

/** Whether the words that begin at `i` are the end of the name of an office, and no more than that:
 *  reading back from them there is nothing but the words of such a name, up to an office, or up to
 *  those it belongs to. More offices together («le Stazioni di X e Y») are read only when the word is
 *  a plural. A name may be in quotes, or after «Roma –»; any other dash, or a quote that closes, ends it. */
function endsAnOffice(words, i) {
  let unit = false;
  let several = false;
  for (let j = isUnit(words[i]) ? i : i - 1; j >= 0; j -= 1) {
    const { k, detto, dopo } = words[j];
    if (FERROVIARIA.test(k)) return false;
    if (j < i) {
      if (/[^\s,.'’‘"“”«»/-]/u.test(k === 'roma' ? dopo.replace(/[–—]/, '') : dopo) || (dopo.includes('.') && detto.length > 1)) return false;
      if (/^["”»]\s*$/.test(dopo) && !/^ed?$/.test(words[j + 1].k)) return false;
      if (dopo.includes(',')) { if (unit && !DI.has(words[j + 1].k)) return false; several = several || !unit; }
    }
    const before = j > 0 ? words[j - 1].k : '';
    if (CORPI.has(k)) { // «gli agenti dell'ospedale X» may tell where the fact was, «il posto di polizia dell'ospedale X» is the office
      if (words.slice(j + 1, i + 1).some((w) => OSPEDALE.has(w.k)) && !(DI.has(before) && REPARTI.has(words[j - 2].k))) return false;
      return (k !== 'gialle' || before === 'fiamme') && (unit || !several) && !wasThere(words, j);
    }
    if (UFFICI.has(k)) return (!several || PIU_DI_UNO.test(k)) && before !== 'ex' && !wasThere(words, j);
    if (REPARTI.has(k)) {
      if (!unit && several && !PIU_DI_UNO.test(k)) return false;
      if (/^(?:distretto|gruppo)$/.test(k) && [words[j - 1], words[j + 1]].some((w) => w && NUMERO.test(w.detto))) return !wasThere(words, j);
      unit = true;
    } else if (unit && PERSONALE.has(k)) return true;
    else if (detto === 'e' || detto === 'ed') several = several || !unit;
    else if (!DI.has(k) && !DEL_NOME.has(k) && !NUMERO.test(detto) && !NOME.test(detto)) return false;
  }
  return false;
}

/** The places of the schede, of any level but `altro`, that the text sent to the model says only as the
 *  name of such an office: «i Carabinieri della Stazione di X» does not say that the fact was in X.
 *  Said once in any other way, a place stands. A place of level `altro` stays: it stops the fact. */
function officePlaces(schede, letto) {
  const said = [letto.titolo, ...(letto.sezioni || []), letto.testo].filter(Boolean).join(' | ').normalize('NFC');
  const found = [...said.matchAll(/[\p{L}\p{N}]+/gu)];
  const words = found.map((m, i) => ({ k: normKey(m[0]), detto: m[0], dopo: said.slice(m.index + m[0].length, i + 1 < found.length ? found[i + 1].index : said.length) }));
  const only = (place) => {
    const mine = nameKey(place).split(' ');
    const at = words.map((w, i) => i).filter((i) => mine.every((k, n) => words[i + n] && words[i + n].k === k));
    return at.length > 0 && at.every((i) => endsAnOffice(words, i));
  };
  return [...new Set(schede.flatMap((s) => s.luoghi.filter((l) => l.livello !== 'altro' && only(l.testo)).map((l) => normKey(l.testo))))];
}

/** A checked scheda with what the next steps read of its record. */
function withRecord(s, record, total) {
  return Object.assign({
    scheda_id: `${record.record_id}#${s.n}`,
    record_id: record.record_id,
    url: record.url,
    source_id: record.source_id,
    source_channel: record.source_channel,
    published_at_utc: record.published_at_utc || null,
    retrieved_at: record.retrieved_at || null,
    agency: record.agency === true,
    categories: Array.isArray(record.categories) ? record.categories : [],
    giorno: record.giorno,
    giorno_da_retrieved: record.giorno_da_retrieved,
    n_schede: total,
  }, s);
}

/* ----- comparisons ---------------------------------------------------------- */

/** The families of `tipo` (builder proposal, B_RAGGRUPPAMENTO.md section 5, «Candidati»): two
 *  types are of the same family when one group holds both. The groups overlap, because an
 *  official release says «arresto» where the press names the offence. `altro` is only its own
 *  family: a fact the model could not type is never certain with a typed one. */
const FAMIGLIE = Object.freeze({
  patrimonio: ['furto', 'rapina', 'truffa', 'arresto'],
  persona: ['aggressione', 'rapina', 'morte', 'arresto'],
  droga: ['droga', 'sequestro', 'controlli', 'arresto'],
  strada: ['incidente', 'soccorso', 'morte'],
  fuoco: ['incendio', 'soccorso', 'morte'],
  ordine: ['sgombero', 'controlli', 'sequestro', 'arresto'],
});
const VERDETTI = ['stesso', 'forse', 'diverso'];

/** Candidate search: days around the fact (P-09), days between publications (section 5). */
const FINESTRA_FATTO = 3;
const FINESTRA_PUBBLICAZIONE = 7;
/** Builder proposals of section 5: candidates per scheda, schede shown per candidate. */
const MAX_CANDIDATI = 10;
const SCHEDE_MOSTRATE = 3;

/** A day as a number of days, for distances between days. */
function dayNumber(day) {
  const m = ISO_DAY.exec(day);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000;
}


function sameFamily(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  return Object.values(FAMIGLIE).some((g) => g.includes(a) && g.includes(b));
}

/** The key of a detail: `oggetto` and `mezzo` are one kind (section 3). */
function detailKey(d) {
  const kind = d.genere === 'mezzo' ? 'oggetto' : d.genere;
  return `${kind}:${typeof d.valore === 'number' ? String(d.valore) : normKey(d.valore)}`;
}

/** The places of two schede that are the same, at the given levels: normalized texts. */
function sharedPlaces(a, b, livelli) {
  const keys = (s) => s.luoghi.filter((l) => livelli.includes(l.livello)).map((l) => normKey(l.testo)).filter((k) => k !== '');
  const mine = new Set(keys(a));
  return [...new Set(keys(b))].filter((k) => mine.has(k));
}

function sharedDetails(a, b) {
  const keys = (s) => s.dettagli.map(detailKey).filter((k) => !k.endsWith(':'));
  const mine = new Set(keys(a));
  return [...new Set(keys(b))].filter((k) => mine.has(k));
}

/** The names of the whole city, which say nothing of where (DEC-055, question 2), and the wide areas
 *  a scheda may call a quartiere and that are none (question 1). The list is a builder's, PROVISIONAL
 *  (DEC-049, point 5), and so is leaving out of it «centro storico», which stays a quartiere. */
const CITTA = /^(?:(?:comune|citta) di )?roma(?: capitale)?$|^(?:la )?capitale$/;
const AREA = new RegExp(['^(?:periferi[ae]|quadrant[ei]|litorale|municipi[oi]|hinterland|provincia|roma e provincia|castelli romani|agro romano|(?:regione )?lazio|(?:citta|area) metropolitana)\\b', '\\bmunicipio$',
  '^(?:(?:nel|in) )?(?:pieno )?(?:zona |area |parte |settore )?(?:di )?(?:roma )?(?:nord|sud|est|ovest|centro)(?: (?:nord|sud|est|ovest|citta|cittadino|urbano|di roma|della (?:citta|capitale)))*$',
  '^(?:tutta|intera) (?:la )?(?:roma|citta|capitale)$'].join('|'));

/** What the code can already compare (section 5): the same place at `via` or `luogo` counts
 *  one, each equal detail one. */
function sameThings(a, b) {
  return (sharedPlaces(a, b, ['via', 'luogo']).length ? 1 : 0) + sharedDetails(a, b).length;
}

/** The publication day of a scheda in the date search: none for an update (R-C08). */
const pubDay = (s) => (s.aggiornamento ? null : s.giorno);
const pubClean = (s) => !s.giorno_da_retrieved;
const within = (x, y, n) => Math.abs(dayNumber(x) - dayNumber(y)) <= n;

/** The date search of section 5 for one pair: `any` when the window holds, `clean` when it holds
 *  without a day taken from `retrieved_at`. */
function dateWindow(a, b) {
  if (a.data_fatto && b.data_fatto) {
    const ok = within(a.data_fatto, b.data_fatto, FINESTRA_FATTO);
    return { any: ok, clean: ok };
  }
  let any = false;
  let clean = false;
  const note = (ok, isClean) => { if (ok) { any = true; if (isClean) clean = true; } };
  const pa = pubDay(a);
  const pb = pubDay(b);
  if (pa && pb) note(within(pa, pb, FINESTRA_PUBBLICAZIONE), pubClean(a) && pubClean(b));
  if (a.data_fatto && pb) note(within(a.data_fatto, pb, FINESTRA_PUBBLICAZIONE), pubClean(b));
  if (b.data_fatto && pa) note(within(b.data_fatto, pa, FINESTRA_PUBBLICAZIONE), pubClean(a));
  return { any, clean };
}

/** «Le date a posto» of section 5, «Certa», for the incoming scheda `s` and the cited one `t`:
 *  the date window without days from `retrieved_at`, or an update without the day of its fact
 *  whose cited scheda comes before it. A day kept aside (`data_letta`) may be the one the text
 *  says: the dates must be in place with it too, so it holds a union back and never makes one. */
function datesInPlace(s, t) {
  const hold = (a, b) => {
    if (dateWindow(a, b).clean) return true;
    if (!a.aggiornamento || a.data_fatto || a.giorno_da_retrieved) return false;
    if (b.data_fatto) return b.data_fatto <= a.giorno;
    if (b.aggiornamento || b.giorno_da_retrieved) return false;
    return b.giorno <= a.giorno;
  };
  const read = (x) => (x.data_letta ? Object.assign({}, x, { data_fatto: x.data_letta }) : x);
  return hold(s, t) && hold(read(s), read(t));
}

/** The day of a scheda for «i più vicini per data»: the day of the fact, else its publication. */
const refDay = (s) => s.data_fatto || pubDay(s);

/* ----- step 3: candidates --------------------------------------------------- */

/* The identity of a fact: copies of news-identity.js, kept byte-equal by the tests. */
const crypto = require('crypto');

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');

/** CONTRATTI.md section 7 (B): one fact, one id. `fact_index` is set only when one source
 *  record holds several facts, and then it is the fact's place in that record, from 1. */
function newsIdentity({ opening_url, fact_index }) {
  const key = sha256(canonicalUrl(opening_url)).slice(0, 16);
  let suffix = '';
  if (fact_index !== undefined && fact_index !== null) {
    if (!Number.isSafeInteger(fact_index) || fact_index < 1) throw new Error('fact_index_invalid');
    suffix = `-f${fact_index}`;
  }
  return {
    content_id: `qn:roma:nws:${key}${suffix}`,
    canonical_file_name: `roma__nws__${key}${suffix}.json`,
  };
}

/** The content_id of the fact a scheda opens: `-f<n>` when its record holds more than one
 *  scheda, fixed at the first division (CONTRATTI.md section 7 B, «Identità»). */
function factId(scheda) {
  return newsIdentity({ opening_url: scheda.url, fact_index: scheda.n_schede > 1 ? scheda.n : null }).content_id;
}

/** Whether a scheda looks among all the facts of the table (section 5, third way). */
function searchesAll(s) {
  return Boolean(s.aggiornamento) || (s.source_channel === 'news_official' && !s.data_fatto);
}

/** A fact without a date (section 5, third way): no scheda says the day of the fact, because
 *  it was opened by a release without it or an update that does not say it. A press scheda
 *  without the day of its fact has its day of publication, which the date search reads. */
function undatedFact(fact) {
  return fact.schede.every((t) => !t.data_fatto && (Boolean(t.aggiornamento) || t.source_channel === 'news_official'));
}

/** The scheda of the first record of a fact, the one with the role `apre` (section 3; section 5,
 *  «Un aggiornamento che non trova il suo fatto»). */
function openerOf(fact) {
  return fact.schede.find((t) => t.ruolo === 'apre') || fact.schede[0];
}

/** A fact left out of a cut list that may be the one of the scheda (section 5, «La lista
 *  tagliata»): one of its schede has a place of the scheda, at any level, or a detail. */
function looksAlike(s, fact) {
  return fact.schede.some((t) => sharedDetails(s, t).length > 0 || sharedPlaces(s, t, LIVELLI).some((k) => !CITTA.test(k)));
}

/** The schede of a candidate the model sees: the one that opened the fact and the two with more
 *  things equal, at equal count the first by `scheda_id`. */
function shownSchede(s, fact) {
  const opener = openerOf(fact);
  const others = fact.schede.filter((t) => t !== opener)
    .map((t) => ({ t, k: sameThings(s, t) }))
    .sort((x, y) => (y.k - x.k) || (x.t.scheda_id < y.t.scheda_id ? -1 : x.t.scheda_id > y.t.scheda_id ? 1 : 0))
    .slice(0, SCHEDE_MOSTRATE - 1)
    .map((x) => x.t);
  return [opener, ...others];
}

/** Step 3 (section 5, «Candidati» and «La lista tagliata»): for one scheda of cronaca, the facts
 *  it may be, at most MAX_CANDIDATI, each with the schede the model sees, and whether the cut
 *  list sends the scheda in doubt (`tagliata`). Facts holding a scheda of the same record are
 *  never candidates: the facts of one record are different facts (R-C01). */
function candidates(s, facts) {
  if (s.ambito !== 'cronaca') throw new Error('not_cronaca');
  const all = searchesAll(s);
  const found = [];
  for (const f of facts) {
    if (f.stato === 'unito') continue;
    if (f.schede.some((t) => t.record_id === s.record_id)) continue;
    const cron = f.schede.filter((t) => t.ambito === 'cronaca');
    const fam = cron.filter((t) => sameFamily(s.tipo, t.tipo));
    const byDate = fam.some((t) => dateWindow(s, t).any);
    const byPlace = fam.some((t) => sharedPlaces(s, t, ['via', 'luogo']).length > 0);
    const byUndated = undatedFact(f) && fam.length > 0;
    const byAll = s.aggiornamento ? cron.length > 0 : all && fam.length > 0;
    if (!(byDate || byPlace || byUndated || byAll)) continue;
    const pool = s.aggiornamento ? cron : fam;
    const best = Math.max(0, ...pool.map((t) => sameThings(s, t)));
    const maybeCertain = fam.some((t) => sharedPlaces(s, t, ['via', 'luogo']).length > 0 && datesInPlace(s, t));
    const mine = refDay(s);
    const dists = pool.map((t) => refDay(t)).filter((d) => d && mine).map((d) => Math.abs(dayNumber(d) - dayNumber(mine)));
    found.push({
      fact: f,
      maybeCertain,
      best,
      tier: byDate ? 0 : fam.length > 0 ? 1 : 2,
      dist: dists.length ? Math.min(...dists) : Infinity,
      trovato: { data: byDate, luogo: byPlace, senza_data: byUndated, tutti: byAll },
    });
  }
  found.sort((a, b) => (Number(b.maybeCertain) - Number(a.maybeCertain)) || (b.best - a.best) || (a.tier - b.tier) ||
    (a.dist - b.dist) || (a.fact.content_id < b.fact.content_id ? -1 : a.fact.content_id > b.fact.content_id ? 1 : 0));
  const kept = found.slice(0, MAX_CANDIDATI);
  const left = found.slice(MAX_CANDIDATI);
  const tagliata = left.some((c) => looksAlike(s, c.fact));
  return {
    scheda_id: s.scheda_id,
    candidati: kept.map((c) => ({ content_id: c.fact.content_id, mostrate: shownSchede(s, c.fact), trovato: c.trovato })),
    esclusi: left.length,
    tagliata,
  };
}

/** The key of a list a judgment answers: the candidates and, of each, the schede shown. A saved
 *  judgment counts only for the same key (section 6). */
function listKey(lista) {
  return JSON.stringify(lista.candidati.map((c) => [c.content_id, c.mostrate.map((t) => t.scheda_id).sort()])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));
}

/* ----- step 4: the check of a judgment ---------------------------------- */

/** Step 4, the code's part: the model's judgment for one list, `{ ok: true, giudizi }` keyed by
 *  content_id, or `{ ok: false, motivo }` for an answer out of form. Every candidate has one
 *  verdict, and `stesso` carries its proof: the cited scheda, the place, the details. */
function checkGiudizio(risposta, lista) {
  if (!plainObject(risposta) || !Array.isArray(risposta.giudizi) || Object.keys(risposta).length !== 1) return { ok: false, motivo: 'forma' };
  const want = new Set(lista.candidati.map((c) => c.content_id));
  const giudizi = {};
  for (const g of risposta.giudizi) {
    if (!plainObject(g) || !want.has(g.content_id) || has(giudizi, g.content_id)) return { ok: false, motivo: 'candidati' };
    if (Object.keys(g).some((k) => !['content_id', 'verdetto', 'prove'].includes(k))) return { ok: false, motivo: 'forma' };
    if (!VERDETTI.includes(g.verdetto)) return { ok: false, motivo: 'verdetto' };
    if (g.verdetto !== 'stesso') {
      if (g.prove !== undefined && g.prove !== null) return { ok: false, motivo: 'prove' };
      giudizi[g.content_id] = { verdetto: g.verdetto };
      continue;
    }
    const p = g.prove;
    if (!plainObject(p) || Object.keys(p).some((k) => !['scheda_id', 'luogo', 'dettagli'].includes(k))) return { ok: false, motivo: 'prove' };
    if (typeof p.scheda_id !== 'string') return { ok: false, motivo: 'prove' };
    if (p.luogo !== null && p.luogo !== undefined && !comparable(p.luogo, 120)) return { ok: false, motivo: 'prove' };
    const det = p.dettagli === undefined || p.dettagli === null ? [] : p.dettagli;
    if (!Array.isArray(det)) return { ok: false, motivo: 'prove' };
    const checked = det.map(checkDetail);
    if (checked.some((d) => d === null)) return { ok: false, motivo: 'prove' };
    giudizi[g.content_id] = { verdetto: 'stesso', prove: { scheda_id: p.scheda_id, luogo: p.luogo || null, dettagli: checked } };
  }
  if (Object.keys(giudizi).length !== want.size) return { ok: false, motivo: 'candidati' };
  return { ok: true, giudizi };
}

/* ----- step 5: verification and place --------------------------------------- */

const STATI = ['aperto', 'in_dubbio', 'unito'];
const RUOLI = ['apre', 'stesso_fatto', 'aggiornamento'];
/** The motives of a doubt (B_RAGGRUPPAMENTO.md, section 3, «I dubbi»). */
const MOTIVI = ['prove', 'forse', 'nomi', 'certa', 'risposta', 'lista_tagliata', 'aggiornamento_senza_fatto'];

/** The two rules for «Certa» (section 5): the one in use (DEC-055, question 1) and, for the
 *  comparison of section 8, point 2, the narrow one that was in use before it. */
const REGOLE = Object.freeze({
  esercizio: Object.freeze({ livelli: ['via', 'luogo', 'quartiere'], dettagli: 0, freni: true }),
  confronto: Object.freeze({ livelli: ['via', 'luogo'], dettagli: 2, freni: false }),
});
/** Section 6: runs that sent a call before a missing answer stops the work; answers missed in a
 *  row before steps 2 and 4 stop. */
const TENTATIVI = 3;
const MANCATE_DI_FILA = 5;

/** The reading order (section 5, «L'ordine di lettura»): file, then record in the file. */
function readingOrder(a, b) {
  return a.inizio < b.inizio ? -1 : a.inizio > b.inizio ? 1 : a.index - b.index;
}

/** Whether the proof of a `stesso` holds (section 5, «Certa»): the cited scheda is one the model
 *  saw, of the same family, with the cited place at a level of the rule in both schede, every
 *  cited detail in both, enough of them, and the dates in place. A cited thing that is not there
 *  makes the proof fail: the code checks that the proof is there, not that the model is right. */
function proofHolds(s, cited, prove, regola) {
  const rule = REGOLE[regola];
  if (!cited || !sameFamily(s.tipo, cited.tipo)) return false;
  if (!prove.luogo) return false;
  const place = normKey(prove.luogo);
  if ([s, cited].some((t) => t.luoghi.some((l) => l.non_letto && normKey(l.testo) === place))) return false;
  if (place === '' || !sharedPlaces(s, cited, rule.livelli).includes(place)) return false;
  if (CITTA.test(place) || (AREA.test(place) && !sharedPlaces(s, cited, ['via']).includes(place))) return false;
  const shared = new Set(sharedDetails(s, cited));
  const keys = [...new Set(prove.dettagli.map(detailKey))];
  if (keys.some((k) => !shared.has(k))) return false;
  if (keys.length < rule.dettagli) return false;
  return datesInPlace(s, cited);
}

/** Two brakes on a proof that holds, for the rule in use (section 5, «Certa»; PROVISIONAL, DEC-049,
 *  point 5): the ages of the scheda and those of the fact are all different, or the days of a scheda
 *  that is no update are out of place with the one that opened the fact, which a chain of articles,
 *  each near the one before, may leave far behind. They send in doubt and never join. */
function heldBack(s, fact) {
  const ages = (t) => t.dettagli.filter((d) => d.genere === 'eta').map((d) => d.valore);
  const known = fact.schede.flatMap(ages);
  return (known.length > 0 && ages(s).length > 0 && !ages(s).some((v) => known.includes(v)))
    || (!s.aggiornamento && !datesInPlace(s, openerOf(fact)));
}

/** Step 5 for one scheda: join a fact, open one, or open one in doubt (section 5, «Certa»,
 *  «Dubbio», «La lista tagliata», «Un aggiornamento che non trova il suo fatto», «Diverso»).
 *  `giudizio` is the checked judgment, `{ mancato: true }` after the runs of section 6, or null
 *  for a list without candidates. */
function decide(s, lista, giudizio, facts, regola) {
  if (!has(REGOLE, regola)) throw new Error('regola_unknown');
  const byId = new Map(facts.map((f) => [f.content_id, f]));
  const doubt = (motivi) => ({ azione: 'apri', stato: 'in_dubbio', motivi });
  const noMatch = () => {
    if (s.aggiornamento) return doubt([{ content_id: null, motivo: lista.tagliata ? 'lista_tagliata' : 'aggiornamento_senza_fatto' }]);
    if (lista.tagliata) return doubt([{ content_id: null, motivo: 'lista_tagliata' }]);
    return { azione: 'apri', stato: 'aperto', motivi: [] };
  };
  if (lista.candidati.length === 0) return noMatch();
  if (!giudizio) throw new Error('giudizio_missing');
  if (giudizio.mancato) return doubt(lista.candidati.map((c) => ({ content_id: c.content_id, motivo: 'risposta' })));
  const certain = [];
  const doubts = [];
  for (const c of lista.candidati) {
    const g = giudizio.giudizi[c.content_id];
    if (!g) throw new Error('giudizio_incomplete');
    if (g.verdetto === 'diverso') continue;
    if (g.verdetto === 'forse') { doubts.push({ content_id: c.content_id, motivo: 'forse' }); continue; }
    const cited = c.mostrate.find((t) => t.scheda_id === g.prove.scheda_id);
    const fact = byId.get(c.content_id);
    if (!proofHolds(s, cited, g.prove, regola) || (REGOLE[regola].freni && heldBack(s, fact))) { doubts.push({ content_id: c.content_id, motivo: 'prove' }); continue; }
    if (s.fa_nomi && fact.schede.some((t) => t.fa_nomi)) { doubts.push({ content_id: c.content_id, motivo: 'nomi' }); continue; }
    certain.push(c.content_id);
  }
  if (certain.length === 1 && doubts.length === 0) {
    return { azione: 'unisci', content_id: certain[0], ruolo: s.aggiornamento ? 'aggiornamento' : 'stesso_fatto', motivi: [] };
  }
  if (certain.length + doubts.length === 0) return noMatch();
  // A bridge: certain with one fact and anything but `diverso` with another, or certain with two.
  return doubt([...certain.map((id) => ({ content_id: id, motivo: 'certa' })), ...doubts]
    .sort((a, b) => (a.content_id < b.content_id ? -1 : a.content_id > b.content_id ? 1 : 0)));
}

/** Writes a decision into the facts (a new array; the input is not touched). `now` is the
 *  instant of the first write of a new fact (`aperto_il`), which never changes; a run writes its
 *  facts one after the other, `seq` milliseconds after its start, so the older fact is the one
 *  opened first in reading order (section 5, «Due fatti che diventano uno»). */
function applyDecision(facts, s, decision, now, regola, seq) {
  if (!validInstant(now)) throw new Error('now_invalid');
  const out = facts.slice();
  const placed = Object.assign({}, s);
  if (decision.azione === 'unisci') {
    const i = out.findIndex((f) => f.content_id === decision.content_id);
    if (i < 0) throw new Error('fact_missing');
    placed.ruolo = decision.ruolo;
    out[i] = Object.assign({}, out[i], { schede: [...out[i].schede, placed] });
    return out;
  }
  const id = factId(s);
  if (out.some((f) => f.content_id === id)) throw new Error(`content_id_taken: ${id}`);
  placed.ruolo = 'apre';
  const inDoubt = decision.stato === 'in_dubbio';
  out.push({
    content_id: id,
    aperto_il: new Date(Date.parse(now) + (Number.isSafeInteger(seq) && seq > 0 ? seq : 0)).toISOString(),
    stato: decision.stato,
    regola,
    schede: [placed],
    dubbio: inDoubt ? { candidati: decision.motivi.map((m) => m.content_id).filter(Boolean), motivi: decision.motivi } : null,
    quality: { review_flags: inDoubt ? ['duplicate_doubt'] : [], requires_review: inDoubt },
  });
  return out;
}

/* ----- section 6: answers that do not come --------------------------------- */

/** One more run that sent a call and got no answer, or one out of form: after TENTATIVI the
 *  record stops (step 2) or the scheda goes in doubt (step 4). */
function missedAnswer(tentativi) {
  const n = (Number.isSafeInteger(tentativi) && tentativi > 0 ? tentativi : 0) + 1;
  return { tentativi: n, esito: n >= TENTATIVI ? 'ferma' : 'riprova' };
}

/** Whether answers missed in a row stop steps 2 and 4, with the alert. */
function stepsHalted(mancateDiFila) {
  return Number.isSafeInteger(mancateDiFila) && mancateDiFila >= MANCATE_DI_FILA;
}

/* ----- a run: the schede take their place ----------------------------------- */

/** The schede take their place in reading order, up to the first work that still waits for
 *  an answer of the model (section 5, «L'ordine di lettura»; section 6).
 *  - `records`: prepared records of the files with pending work;
 *  - `schede`: by `record_id`, the saved answer (`{ risposta }`) or `{ fermo: true, motivo }`;
 *  - `giudizi`: by `scheda_id`, the saved judgments, each `{ lista, risposta }` (the key of the
 *    list it answers) or `{ lista, mancato: true }`: one or a list of them, because the two rules
 *    of the trial may ask one scheda about different lists (sections 7 and 8);
 *  - `facts`: the table of facts of this rule; `now`; `regola`: `esercizio` or `confronto`;
 *  - `corsa`: the run, written on every scheda it places with what its list was, for the report.
 *  A record restarted by hand (`ripartito: true`) takes its place out of order and holds no one.
 *  Returns the facts, the places taken, the requests for the model, the bookmark, the oldest file
 *  with pending work (stopped records do not count), and the record that holds the others. */
function placeAll({ records, schede, giudizi, facts, now, regola, corsa }) {
  if (!Array.isArray(records) || !Array.isArray(facts)) throw new Error('input_invalid');
  if (!has(REGOLE, regola)) throw new Error('regola_unknown');
  const savedSchede = schede || {};
  const savedGiudizi = giudizi || {};
  let table = facts.slice();
  const placedIds = new Set(table.flatMap((f) => f.schede.map((t) => t.scheda_id)));
  const ordered = records.slice().sort(readingOrder);
  const posti = [];
  const fermi = [];
  const richiesteSchede = [];
  let richiestaGiudizio = null;
  let blocked = null;
  let segnalibro = null;
  let opened = 0;
  const pending = (r) => { if (segnalibro === null || r.inizio < segnalibro) segnalibro = r.inizio; };
  for (const r of ordered) {
    if (r.stato !== 'pronto') { fermi.push({ record_id: r.record_id || null, inizio: r.inizio, index: r.index, motivo: r.motivo }); continue; }
    const saved = has(savedSchede, r.record_id) ? savedSchede[r.record_id] : null;
    if (saved && saved.fermo) { fermi.push({ record_id: r.record_id, inizio: r.inizio, index: r.index, motivo: saved.motivo || 'fermo' }); continue; }
    if (!saved) {
      richiesteSchede.push(r.record_id);
      pending(r);
      if (!r.ripartito) blocked = blocked || r.record_id;
      continue;
    }
    const check = checkSchede(saved.risposta, r);
    if (!check.ok) throw new Error(`saved_schede_invalid: ${r.record_id} ${check.motivo}`);
    const mine = check.schede.map((s) => withRecord(s, r, check.schede.length));
    const open = mine.filter((s) => s.ambito === 'cronaca' && !placedIds.has(s.scheda_id));
    if (open.length === 0) continue;
    if (blocked && !r.ripartito) { pending(r); continue; }
    for (const s of open) {
      const lista = candidates(s, table);
      let giudizio = null;
      if (lista.candidati.length > 0) {
        const key = listKey(lista);
        const mineSaved = has(savedGiudizi, s.scheda_id) ? [].concat(savedGiudizi[s.scheda_id]) : [];
        const g = mineSaved.find((x) => x && x.lista === key) || null;
        if (!g) {
          if (richiestaGiudizio === null) richiestaGiudizio = { scheda_id: s.scheda_id, scheda: s, lista, lista_key: key };
          pending(r);
          if (!r.ripartito) blocked = r.record_id;
          break;
        }
        if (g.mancato) {
          giudizio = { mancato: true };
        } else {
          const c = checkGiudizio(g.risposta, lista);
          if (!c.ok) throw new Error(`saved_giudizio_invalid: ${s.scheda_id} ${c.motivo}`);
          giudizio = c;
        }
      }
      const decision = decide(s, lista, giudizio, table, regola);
      const only = (ways) => lista.candidati.filter((c) => Object.keys(c.trovato).every((k) => !c.trovato[k] || ways.includes(k))).length;
      const placed = corsa === undefined ? s : Object.assign({}, s, { corsa: String(corsa), lista: { candidati: lista.candidati.length, esclusi: lista.esclusi,
        tagliata: lista.tagliata, solo_luogo: only(['luogo']), solo_tabella: only(['senza_data', 'tutti']) } });
      table = applyDecision(table, placed, decision, now, regola, opened);
      if (decision.azione === 'apri') opened += 1;
      placedIds.add(s.scheda_id);
      posti.push({ scheda_id: s.scheda_id, azione: decision.azione, content_id: decision.azione === 'unisci' ? decision.content_id : factId(s),
        stato: decision.stato || null, motivi: decision.motivi, tagliata: lista.tagliata, esclusi: lista.esclusi });
    }
  }
  return { facts: table, posti, fermi, richieste_schede: richiesteSchede, richiesta_giudizio: richiestaGiudizio, segnalibro, trattiene: blocked };
}

/** The judgments the two rules still miss, asked ahead (section 5, «L'ordine di lettura»: step 4
 *  may save the answers of the schede that come later). Each missing judgment is taken as
 *  `diverso` for all, only to see the lists after it: the places are taken later, by `placeAll`,
 *  with the saved answers alone, and an answer to a list that turns out different does not count
 *  (section 6). `facts` holds the table of each rule; `chieste` the calls this run already sent
 *  (scheda and list), which it does not send again; at most `max` requests. */
function missingJudgments({ records, schede, giudizi, facts, now, chieste, max }) {
  const sent = new Set((chieste || []).map((c) => `${c.scheda_id} ${c.lista}`));
  const found = new Map();
  for (const regola of Object.keys(facts)) {
    const assumed = Object.assign({}, giudizi || {});
    let table = facts[regola];
    while (found.size < max) {
      const run = placeAll({ records, schede, giudizi: assumed, facts: table, now, regola });
      table = run.facts; // the places before the missing judgment, so they are not looked up again
      const ask = run.richiesta_giudizio;
      if (!ask) break;
      const key = `${ask.scheda_id} ${ask.lista_key}`;
      if (!sent.has(key)) found.set(key, ask);
      const diverso = { giudizi: ask.lista.candidati.map((c) => ({ content_id: c.content_id, verdetto: 'diverso' })) };
      assumed[ask.scheda_id] = [].concat(assumed[ask.scheda_id] || [], { lista: ask.lista_key, risposta: diverso });
    }
  }
  return [...found.values()];
}

/* ----- on top of news-fact.js: publication and the day's doubts ------------ */

/** The records of a fact in the form news-fact.js reads, each with its scheda and role. */
function factRecords(fact) {
  return fact.schede.map((t) => ({ source_id: t.source_id, url: t.url, source_channel: t.source_channel,
    published_at_utc: t.published_at_utc, agency: t.agency, categories: t.categories, scheda_id: t.scheda_id, ruolo: t.ruolo }));
}

/** A place of level `altro` that is Rome or a part of it: any other one is out of the Comune, the
 *  province included (a builder's list, PROVISIONAL). A Municipio with its number is of Rome. */
const ROMA = new RegExp(['(?:(?:comune|citta|centro|tutta|zona (?:nord|sud|est|ovest)) (?:di )?)?roma(?: (?:capitale|centro|intera|lazio|rm|(?:nord|sud|est|ovest)(?: (?:est|ovest))?))?', '(?:la )?capitale',
  '(?:tutti )?(?:i )?municipi(?: (?:[ivx]+|\\d\\d?|e))*(?: (?:di )?roma)?', '(?:il )?centro storico(?: di roma)?', '(?:lido di )?(?:ostia|acilia)(?: (?:lido|antica|levante|ponente))?', 'eur', 'tangenziale est', 'gra|(?:grande )?raccordo anulare',
  '(?:litorale|periferi[ae]|quadrante)(?: (?:nord|sud|est|ovest|orientale|occidentale))?(?: (?:roman[aoe]|di roma|della capitale|di ostia))?'].map((x) => `^(?:${x})$`)
  .concat('\\bmunicipio (?:roma )?(?:[ivx]+|\\d\\d?)\\b', '\\b(?:[ivx]+|\\d\\d?) municipio\\b').join('|'));

/** Whether a scheda at least has a synthesis with nothing for a person to read again. */
const cleanLine = (schede) => schede.some((t) => Array.isArray(t.sintesi_da_rivedere) && t.sintesi_da_rivedere.length === 0);

/** What the schede of a fact say against publishing it, or null: a case of the manual queue
 *  (DEC-034, point 5); a fact out of the Comune (R-C07), even in part until the geography is in
 *  the flow (DEC-055, question 5), or that no scheda places in it (DEC-042, rule 1); one person
 *  stopped for a minor fact (DEC-055, question 4, and DEC-060). One scheda is enough, and a signal
 *  that is missing holds the fact, but the Comune that another scheda says. Last, a fact without a
 *  synthesis that a page may use (PROVISIONAL, DEC-049, point 5). The zone of a place is the geography's. */
function schedeForbid(schede) {
  if (schede.some((t) => t.persone !== false)) return 'persone';
  if (schede.some((t) => t.nel_comune === false || t.luoghi.some((l) => l.livello === 'altro' && !ROMA.test(normKey(l.testo))))) return 'fuori_comune';
  if (!schede.some((t) => t.nel_comune === true)) return 'comune_non_detto';
  if (schede.some((t) => t.fatto_minore === true)) return 'fatto_minore';
  if (schede.some((t) => t.fatto_minore !== false)) return 'fatto_minore_non_detto';
  return cleanLine(schede) ? null : 'sintesi_da_rivedere';
}

/** Whether the grouping lets a fact be published, given what news-fact.js says of its sources
 *  (`pubblicazione`): never a fact in doubt or merged (owner choice 3(b)), never a fact of the
 *  comparison rule (section 8, point 2), never one that its schede forbid. */
function groupingAllows(fact, pubblicazione) {
  if (!fact || !STATI.includes(fact.stato)) throw new Error('fact_invalid');
  if (fact.regola !== 'esercizio') return { pubblicabile: false, motivo: 'regola_confronto' };
  if (fact.stato === 'in_dubbio') return { pubblicabile: false, motivo: 'in_dubbio' };
  if (fact.stato === 'unito') return { pubblicabile: false, motivo: 'unito' };
  const motivo = schedeForbid(fact.schede);
  if (motivo) return { pubblicabile: false, motivo };
  if (!pubblicazione || pubblicazione.pubblicabile !== true) return { pubblicabile: false, motivo: 'fonti' };
  return { pubblicabile: true, motivo: null };
}

/** The day's list of doubts (owner choice 3(b)): the facts of the rule in use opened in doubt
 *  on that day of Rome, with their motives and candidates, without texts. Nobody resolves them. */
function doubtsOfDay(facts, day) {
  if (!validDay(day)) throw new Error('day_invalid');
  return facts
    .filter((f) => f.regola === 'esercizio' && f.stato === 'in_dubbio' && romeDay(f.aperto_il) === day)
    .sort((a, b) => (a.aperto_il < b.aperto_il ? -1 : a.aperto_il > b.aperto_il ? 1 : a.content_id < b.content_id ? -1 : 1))
    .map((f) => ({ content_id: f.content_id, aperto_il: f.aperto_il, motivi: f.dubbio.motivi, candidati: f.dubbio.candidati,
      record: f.schede.map((t) => t.url) }));
}

const add = (o, k, n) => { o[k] = (o[k] || 0) + (n === undefined ? 1 : n); };

/** Counts for the report of the trial (section 8, point 2), numbers only, over a table of facts.
 *  A bridge has names when one of its facts is itself in doubt for the names (section 5, «Dubbio»). */
function counts(facts) {
  const named = new Set(facts.filter((f) => f.dubbio && f.dubbio.motivi.some((m) => m.motivo === 'nomi')).map((f) => f.content_id));
  const out = { fatti: 0, ufficiali: 0, schede: 0, stati: {}, motivi: {}, ruoli: {}, dubbi: { ufficiali: 0, aggiornamenti: 0, ponti: 0, ponti_con_nomi: 0 }, unioni_su_via: 0, senza_sintesi_pulita: 0,
    liste: { tagliate: 0, tagliate_certe: 0, solo_luogo: 0, solo_luogo_in_dubbio: 0, solo_tabella: 0, solo_tabella_in_dubbio: 0 }, aggiornamento_piu_lontano: null };
  for (const f of facts) {
    const opener = openerOf(f);
    const motivi = f.dubbio ? f.dubbio.motivi.map((m) => m.motivo) : [];
    out.fatti += 1;
    add(out.stati, f.stato);
    if (!cleanLine(f.schede)) out.senza_sintesi_pulita += 1;
    for (const m of motivi) add(out.motivi, m);
    const ufficiale = f.schede.some((t) => t.source_channel === 'news_official');
    if (ufficiale) add(out, 'ufficiali'); // the target of the doubts is on these alone (DEC-055, question 3)
    if (f.dubbio) {
      if (ufficiale) add(out.dubbi, 'ufficiali');
      if (opener.aggiornamento) add(out.dubbi, 'aggiornamenti');
      if (motivi.includes('certa')) add(out.dubbi, 'ponti');
      if (motivi.includes('certa') && f.dubbio.candidati.some((id) => named.has(id))) add(out.dubbi, 'ponti_con_nomi');
    }
    for (const t of f.schede) {
      out.schede += 1;
      add(out.ruoli, t.ruolo);
      if (t !== opener && f.schede.some((o) => o !== t && sharedPlaces(t, o, ['via']).length > 0)) out.unioni_su_via += 1;
      if (t.ruolo === 'aggiornamento') out.aggiornamento_piu_lontano = Math.max(out.aggiornamento_piu_lontano || 0, dayNumber(t.giorno) - dayNumber(opener.giorno));
      const l = t.lista || {};
      if (l.esclusi > 0) { add(out.liste, 'tagliate'); if (t !== opener) add(out.liste, 'tagliate_certe'); }
      for (const k of ['solo_luogo', 'solo_tabella']) {
        add(out.liste, k, l[k] || 0);
        if (t === opener && f.dubbio) add(out.liste, `${k}_in_dubbio`, l[k] || 0);
      }
    }
  }
  return out;
}

/* ----- the rows of the Data tables, and what a run does with them (sections 3 and 6) --- */

/* `staging_B_schede` has one row per answer: `schede:<record_id>` with the prepared record and
 * its schede, `giudizio:<scheda_id>|<hash of the list>` with a judgment (its `record_id` is the id
 * of the scheda), and `lettura`, the files read. The tables of facts have one row per fact, and the
 * one of the rule in use has `corsa`, the lease and the state. A row keeps its objects as JSON text;
 * `uso` is the list of the calls of the row, each with its run, its place among the calls of the
 * run (`ordine`) and what was wrong with its answer (`motivo`). */
const PRESA_MS = 10 * 60 * 1000;
/** The rows of facts a run writes at most, the next one goes on: a row takes about 0.4 seconds, so
 *  they end before the lease does. */
const MAX_FATTI = 500;
/** Dollars of a call when no call has said its use: more than twice an average call of the trial. */
const USD_IGNOTO = 0.001;
const object = (v) => (typeof v === 'string' && v !== '' ? JSON.parse(v) : {});
const callsOf = (r) => [].concat(object(r.uso)).filter((c) => c.execution_id);
const answersOf = (rows, tipo) => rows.filter((r) => r && r.tipo === tipo);
const reading = (rows) => Object.assign({ letti: [], in_attesa: [], fermi: [], senza_pagina: {} }, object((rows.find((r) => r && r.chiave === 'lettura') || {}).risposta));

/** The lease of section 6: free when nobody has it or its time is over. Taking it adds the run to
 *  the ones left open (`aperte`), with the days it asks for (`finestre`): a run cut before its end
 *  stays there, and the next one that ends reads its files and pays its calls. `riaccendi`: the
 *  coordinator starts steps 2 and 4 again, and the runs open before it stop them no more
 *  (`perdonate`), also when this one is cut. */
function takeLease({ corsa, execution_id, now, riaccendi, da, a }) {
  if (!corsa || corsa.chiave !== 'corsa') throw new Error('corsa_missing');
  const libera = !corsa.presa_di || !validInstant(corsa.presa_scade) || Date.parse(corsa.presa_scade) <= Date.parse(now);
  const prima = Object.assign({ aperte: [], finestre: [] }, object(corsa.fatto));
  const stato = Object.assign({}, prima, riaccendi ? { mancate_di_fila: 0, tagliate: false, perdonate: prima.aperte } : {});
  return { libera, prima: corsa.presa_scade === undefined ? '' : corsa.presa_scade, stato,
    riga: { presa_di: String(execution_id), presa_scade: new Date(Date.parse(now) + PRESA_MS).toISOString(),
      fatto: JSON.stringify(Object.assign({}, stato, { aperte: [...new Set([...prima.aperte, String(execution_id)])], finestre: [...prima.finestre, [da, a]] })) } };
}

/** The runs left open that still count for stopping the steps. */
const openRuns = (stato) => ((stato || {}).aperte || []).filter((run) => !(stato.perdonate || []).includes(run));

/** The files of records with pending work, the oldest first: in the days asked, by this run or by
 *  one left open, and not read yet; or, on any day, one that another run did not read to its end,
 *  or with a record whose answer was missed, or it would hold the others for ever. `restano`, the
 *  files past `max`; `persi`, those with pending work that are no longer there. */
function pendingFiles({ elenco, rows, stato, da, a, max }) {
  if (!elenco || !Array.isArray(elenco.files) || elenco.nextPageToken) throw new Error('elenco_incompleto');
  const lettura = reading(rows);
  const letti = new Set(lettura.letti);
  const pending = new Set(answersOf(rows, 'schede').filter((r) => r.stato === 'mancata').map((r) => r.inizio).concat(lettura.in_attesa));
  const asked = [[da, a], ...((stato || {}).finestre || [])];
  const inDays = (i) => !letti.has(i) && asked.some(([from, to]) => i >= from && i <= to);
  const files = new Map();
  for (const f of elenco.files) {
    const m = RIGHE.exec(f.name || '');
    if (m && (inDays(m[1]) || pending.has(m[1])) && !files.has(m[1])) files.set(m[1], { id: f.id, name: f.name, inizio: m[1] });
  }
  const sorted = [...files.values()].sort((x, y) => (x.inizio < y.inizio ? -1 : 1));
  return { files: sorted.slice(0, max), restano: sorted.slice(max).map((f) => f.inizio), persi: [...pending].filter((i) => !files.has(i)) };
}

/** A call the service did not take, and one it did not take because the account has no credit: the
 *  motives of `readAnswer` in news-model.js. */
const refused = (r) => /^http_429(?: |$)/.test(r.motivo || '');
const noCredit = (r) => /^http_429 .*\b(?:insufficient_quota|credit_balance_exhausted)\b/.test(r.motivo || '');

/** The answers missed in a row up to the end of this run, those of the runs left open included, in
 *  the order of the calls: a row asked again keeps its place in the table. Once they stop the steps
 *  they stay. A call saved without its `motivo` has the outcome of its row. */
function missedInARow({ rows, stato, execution_id }) {
  let n = Number(stato.mancate_di_fila) || 0;
  const calls = [...answersOf(rows, 'schede'), ...answersOf(rows, 'giudizio')]
    .flatMap((r) => callsOf(r).map((c) => ({ run: c.execution_id, ordine: c.ordine || 0, missed: c.motivo === undefined ? r.stato !== 'risposta' : c.motivo !== '' })));
  for (const run of [...openRuns(stato), String(execution_id)]) {
    for (const c of calls.filter((x) => x.run === run).sort((x, y) => x.ordine - y.ordine)) {
      if (!stepsHalted(n)) n = c.missed ? n + 1 : 0;
    }
  }
  return n;
}

/** Whether runs cut one after the other stop the steps (section 6): until `riaccendi`. */
const cutRuns = (stato) => Boolean(stato && (stato.tagliate || openRuns(stato).length >= TENTATIVI));

/** What a run may spend: nothing more once one of its calls found the account without credit (the
 *  next run asks again), once answers missed in a row stopped the steps, or runs cut one after the
 *  other, which may have paid for answers that no row holds (`tagliate`: it lasts until
 *  `riaccendi`), or the spend reached its bound (sections 6 and 8). A call that does not say its use
 *  counts as much as the others do on average, or `USD_IGNOTO`. */
function mayAsk({ rows, stato, tetto_usd, execution_id }) {
  if (rows.some((r) => String(r.execution_id) === String(execution_id) && noCredit(r))) return { ok: false, motivo: 'credito_finito' };
  if (stepsHalted(missedInARow({ rows, stato: stato || {}, execution_id: execution_id || '' }))) return { ok: false, motivo: 'mancate_di_fila' };
  if (!(tetto_usd >= 0)) throw new Error('tetto_missing');
  if (cutRuns(stato)) return { ok: false, motivo: 'corse_tagliate' };
  const calls = rows.flatMap(callsOf);
  const said = calls.filter((c) => c.uso).length;
  const known = rows.reduce((t, r) => t + (Number(r.usd) || 0), 0);
  if (known + (calls.length - said) * (known / said || USD_IGNOTO) >= tetto_usd) return { ok: false, motivo: 'tetto_di_spesa' };
  return { ok: true, motivo: null };
}

const beforeOf = (row) => (row ? { tentativi: row.tentativi, usd: row.usd, uso: row.uso } : null);

/** The records to ask the model about, at most `max_record`, and the searches on Drive for the
 *  pages they were read in. A record id already in the table from another file stops, as within
 *  one list of files. A record restarted by hand keeps its sign (section 5). One whose page did not
 *  come in TENTATIVI runs takes no place, or it would keep out the ones after it (`withoutRow`). */
function toAsk({ records, rows, cartella, permesso, max_record }) {
  const saved = new Map(answersOf(rows, 'schede').map((r) => [r.record_id, r]));
  const { senza_pagina } = reading(rows);
  const chiedi = [];
  const fermi = [];
  for (const r of records) {
    const row = r.stato === 'pronto' ? saved.get(r.record_id) : null;
    const stop = (motivo, primo) => fermi.push(Object.assign({ record_id: r.record_id || null, inizio: r.inizio, index: r.index, motivo }, primo ? { primo } : {}));
    if (r.stato !== 'pronto') stop(r.motivo, r.primo);
    else if (row && row.inizio !== r.inizio) stop('record_ripetuto', { inizio: row.inizio, index: object(row.record).index });
    else if (row ? row.stato === 'mancata' : !(senza_pagina[r.record_id] >= TENTATIVI)) chiedi.push(Object.assign({}, r, row && object(row.record).ripartito ? { ripartito: true } : {}, { salvata: beforeOf(row) }));
  }
  if (permesso && !permesso.ok) return { chiedi: [], fermi, ricerche: [], rimandati: chiedi.length };
  const now = chiedi.slice(0, max_record === undefined ? chiedi.length : max_record).map((r, i) => Object.assign(r, { ordine: i + 1 }));
  const pages = [...new Set(now.map((r) => r.page.replace(/^originali\//, '')))];
  const ricerche = [];
  for (let i = 0; i < pages.length; i += 25) {
    ricerche.push({ q: `'${cartella}' in parents and trashed = false and (${pages.slice(i, i + 25).map((n) => `name = '${n}'`).join(' or ')})` });
  }
  return { chiedi: now, fermi, ricerche, rimandati: chiedi.length - now.length };
}

/** The row of an answer: `answer` is what news-model.js read, `prompt` the text it was asked with,
 *  `letto` the message sent. An answer out of form counts as one that is missing; a call the
 *  service did not take is no attempt (section 6). The schede of a record asked with its title
 *  alone, or with a text cut, say so. The title is not kept: it may have names. */
function answerRow({ record, senza_testo, testo_tagliato, letto, prompt, scheda_id, lista, lista_key, salvata, ordine, answer, usd, modello, execution_id, now }) {
  const judged = Boolean(lista);
  const check = !answer.ok ? { ok: false, motivo: answer.motivo } : judged ? checkGiudizio(answer.risposta, lista) : checkSchede(answer.risposta, record);
  const before = salvata || {};
  const calls = callsOf(before).concat(answer.inviata ? { execution_id: String(execution_id), inviata_il: now, ordine: judged ? ordine : record.ordine,
    motivo: check.ok ? '' : check.motivo, uso: answer.uso || null } : []);
  // Unknown, null and never zero, until one of the calls says what it used (CONTRATTI.md, section 5).
  const spent = [before.usd, usd].filter((v) => typeof v === 'number' && Number.isFinite(v));
  const row = {
    chiave: judged ? `giudizio:${scheda_id}|${sha256(lista_key).slice(0, 16)}` : `schede:${record.record_id}`,
    tipo: judged ? 'giudizio' : 'schede', record_id: judged ? scheda_id : record.record_id, inizio: judged ? '' : record.inizio,
    stato: 'risposta', tentativi: Number(before.tentativi) || 0, motivo: senza_testo ? 'senza_testo' : testo_tagliato ? 'testo_tagliato' : '', record: '',
    lista: lista_key || '', risposta: check.ok ? JSON.stringify(answer.risposta) : '', uso: JSON.stringify(calls),
    usd: spent.length ? spent.reduce((t, v) => t + v, 0) : null, modello, prompt: prompt ? sha256(prompt).slice(0, 16) : '', execution_id: String(execution_id),
    scritto_il: now };
  if (!judged) {
    const [nonLetti, diUfficio] = check.ok && letto ? [unreadPlaces(check.schede, letto), officePlaces(check.schede, letto)] : [[], []];
    row.record = JSON.stringify(Object.assign({}, record, { salvata: undefined, ordine: undefined, title: undefined }, nonLetti.length ? { luoghi_non_letti: nonLetti } : {},
      diUfficio.length ? { luoghi_di_ufficio: diUfficio } : {}));
  }
  if (check.ok) return row;
  const missed = answer.inviata ? missedAnswer(row.tentativi) : { tentativi: row.tentativi, esito: 'riprova' };
  return Object.assign(row, { stato: missed.esito === 'ferma' ? 'fermo' : 'mancata', tentativi: missed.tentativi, motivo: check.motivo });
}

/** The saved answers in the form `placeAll` reads. */
function savedAnswers(rows) {
  const out = { records: [], schede: {}, giudizi: {} };
  for (const r of answersOf(rows, 'schede')) {
    out.records.push(object(r.record));
    if (r.stato === 'risposta') out.schede[r.record_id] = { risposta: object(r.risposta) };
    else if (r.stato === 'fermo') out.schede[r.record_id] = { fermo: true, motivo: r.motivo };
  }
  for (const r of answersOf(rows, 'giudizio')) {
    if (r.stato === 'mancata') continue;
    const g = r.stato === 'fermo' ? { lista: r.lista, mancato: true } : { lista: r.lista, risposta: object(r.risposta) };
    out.giudizi[r.record_id] = [].concat(out.giudizi[r.record_id] || [], g);
  }
  return out;
}

/** The ready records of this run without a row: they hold the ones after them (section 5), but for
 *  those whose page did not come in TENTATIVI runs, which stop (`pagine` counts the runs). A file
 *  left for the next run (`restano`) holds them too, as one record that nobody asked. */
function withoutRow({ rows, records, senza_pagina, restano }) {
  const { letti } = reading(rows);
  const files = (restano || []).filter((i) => !letti.includes(i)).map((inizio) => ({ stato: 'pronto', record_id: `file ${inizio}`, inizio, index: -1 }));
  const known = new Set(answersOf(rows, 'schede').map((r) => r.record_id));
  const pagine = Object.assign({}, reading(rows).senza_pagina);
  for (const r of senza_pagina || []) pagine[r.record_id] = (pagine[r.record_id] || 0) + 1;
  for (const id of Object.keys(pagine)) if (known.has(id)) delete pagine[id];
  const left = (records || []).filter((r) => r.stato === 'pronto' && !known.has(r.record_id));
  return { pagine, files, attesa: files.concat(left.filter((r) => !(pagine[r.record_id] >= TENTATIVI))), perse: left.filter((r) => pagine[r.record_id] >= TENTATIVI) };
}

/** The rows of the facts of a table, one per id: the last written, when a hand or two runs left two. */
const factRows = (rows) => new Map(answersOf(rows, 'fatto').slice().sort((a, b) => (a.scritto_il < b.scritto_il ? -1 : a.scritto_il > b.scritto_il ? 1 : 0)).map((r) => [r.chiave, r]));

/** The facts of a table, those that a cut run wrote included: a place taken stays taken, so an id
 *  seen once does not change (sections 5 and 6). */
const factsOf = (rows) => [...factRows(rows).values()].map((r) => object(r.fatto));

/** Step 4 of a run: the judgments to ask now, with what the table says of the ones missed. */
function judgmentsToAsk({ rows, tabelle, stato, records, senza_pagina, restano, execution_id, now, max, tetto_usd }) {
  if (!mayAsk({ rows, stato, tetto_usd, execution_id }).ok) return [];
  const saved = savedAnswers(rows);
  const missed = answersOf(rows, 'giudizio').filter((r) => r.stato === 'mancata');
  const last = Math.max(0, ...rows.flatMap(callsOf).filter((c) => c.execution_id === String(execution_id)).map((c) => c.ordine || 0));
  const facts = {};
  for (const regola of Object.keys(tabelle)) facts[regola] = factsOf(tabelle[regola]);
  return missingJudgments(Object.assign(saved, { records: saved.records.concat(withoutRow({ rows, records, senza_pagina, restano }).attesa), facts, now, max,
    chieste: missed.filter((r) => String(r.execution_id) === String(execution_id)).map((r) => ({ scheda_id: r.record_id, lista: r.lista })) }))
    .map((g, i) => Object.assign(g, { ordine: last + i + 1, salvata: beforeOf(missed.find((r) => r.record_id === g.scheda_id && r.lista === g.lista_key)) }));
}

/** What the report says of the answers saved: the schede by ambito and by theme (DEC-050, point
 *  1), those to read again, the places not found in the text, the answers of each prompt. */
function answerCounts(rows) {
  const out = { ambiti: {}, temi: {}, sintesi_da_rivedere: {}, luoghi_non_letti: 0, luoghi_di_ufficio: 0, prompt: { schede: {}, giudizio: {} } };
  for (const r of [...answersOf(rows, 'schede'), ...answersOf(rows, 'giudizio')]) {
    if (r.stato !== 'risposta') continue;
    add(out.prompt[r.tipo], r.prompt || '');
    if (r.tipo !== 'schede') continue;
    for (const s of checkSchede(object(r.risposta), object(r.record)).schede || []) {
      add(out.ambiti, s.ambito);
      if (s.tema) add(out.temi, s.tema);
      for (const m of s.sintesi_da_rivedere) add(out.sintesi_da_rivedere, m);
      out.luoghi_non_letti += s.luoghi.filter((l) => l.non_letto).length;
      out.luoghi_di_ufficio += (s.luoghi_di_ufficio || []).length;
    }
  }
  return out;
}

/** The rows still to ask whose record is not in its file any more (gone, or it does not read): they
 *  stop, or they would hold the others for ever. */
function lostRows({ rows, files, persi, records }) {
  const ready = new Set((records || []).filter((r) => r.stato === 'pronto').map((r) => `${r.inizio} ${r.record_id}`));
  const looked = new Set((files || []).map((f) => f.inizio).concat(persi || []));
  return new Map(answersOf(rows, 'schede').filter((r) => r.stato === 'mancata' && looked.has(r.inizio) && !ready.has(`${r.inizio} ${r.record_id}`))
    .map((r) => [r.chiave, { stato: 'fermo', motivo: 'record_non_trovato' }]));
}

/** Step 5 of a run, for the two rules: the facts to write and what closes the run: the files read,
 *  the state, the calls to pay (those of the runs left open too), the numbers of the report. A fact
 *  is written when it is new, changed, or decided by another version of the rules of its sources
 *  (`versione`), at most `MAX_FATTI` of them. `righe`: the rows of `staging_B_schede` to write. */
function closeRun({ rows: read, tabelle, stato, files, persi, records, fermi, senza_pagina, restano, rimandati, execution_id, now, tetto_usd, versione }) {
  const me = String(execution_id);
  const perdute = lostRows({ rows: read, files, persi, records });
  const rows = read.map((r) => Object.assign({}, r, perdute.get(r.chiave)));
  const saved = savedAnswers(rows);
  const { attesa, perse, pagine, files: left } = withoutRow({ rows, records, senza_pagina, restano });
  const scrivi = [];
  const regole = {};
  let segnalibro = null;
  for (const regola of Object.keys(tabelle)) {
    const written = factRows(tabelle[regola]);
    const run = placeAll(Object.assign({}, saved, { records: saved.records.concat(attesa), facts: factsOf(tabelle[regola]), now, regola, corsa: me }));
    for (const f of run.facts) {
      const row = written.get(f.content_id);
      if (!row || row.fatto !== JSON.stringify(f) || (row.versione || '') !== (versione || '')) scrivi.push({ regola, fact: f, records: factRecords(f) });
    }
    if (run.segnalibro !== null && (segnalibro === null || run.segnalibro < segnalibro)) segnalibro = run.segnalibro;
    const categorie = {};
    for (const r of written.values()) add(categorie, `${r.categoria} ${r.pubblicabile}`);
    regole[regola] = Object.assign(counts(run.facts), { posti: run.posti.length, in_attesa: run.richieste_schede.length - left.length + Number(run.richiesta_giudizio !== null),
      trattiene: run.trattiene, righe_doppie: answersOf(tabelle[regola], 'fatto').length - written.size, categorie_prima_della_corsa: categorie });
  }
  const later = scrivi.splice(MAX_FATTI).length;
  const open = new Set(attesa.map((r) => r.inizio));
  const before = reading(rows);
  const done = (files || []).map((f) => f.inizio).filter((i) => !open.has(i));
  const lost = perse.map((r) => ({ record_id: r.record_id, inizio: r.inizio, index: r.index, motivo: 'pagina_non_arrivata' }));
  for (const r of perse) if (done.includes(r.inizio)) delete pagine[r.record_id]; // its file is finished: read again by hand, it starts from none
  const gone = (persi || []).filter((i) => !before.letti.includes(i)).map((inizio) => ({ record_id: null, inizio, index: -1, motivo: 'file_non_trovato' }));
  const lettura = { letti: [...new Set([...before.letti, ...done])].sort(), in_attesa: [...open].sort(),
    fermi: [...before.fermi.filter((f) => !done.includes(f.inizio)), ...(fermi || []).concat(lost).filter((f) => done.includes(f.inizio)), ...gone], senza_pagina: pagine };
  const answers = [...answersOf(rows, 'schede'), ...answersOf(rows, 'giudizio')];
  const stopped = lettura.fermi.concat(answersOf(rows, 'schede').filter((r) => r.stato === 'fermo')
    .map((r) => ({ record_id: r.record_id, inizio: r.inizio, index: object(r.record).index, motivo: r.motivo })));
  const all = answers.flatMap((r) => callsOf(r).map((c) => ({ passo: r.tipo, uso: c.uso, execution_id: c.execution_id, now: c.inviata_il })));
  const calls = all.filter((c) => c.execution_id === me || (stato.aperte || []).includes(c.execution_id));
  const sent = calls.filter((c) => c.execution_id === me);
  const mancate = missedInARow({ rows, stato, execution_id });
  const mine = answers.filter((r) => String(r.execution_id) === me);
  const motivi = {};
  for (const r of mine) if (r.motivo) add(motivi, r.motivo);
  const limited = mine.length > 0 && mine.every(refused);
  const avviso = mayAsk({ rows, stato, tetto_usd, execution_id }).motivo || (limited ? 'http_429' : null);
  return { scrivi, calls, fermata: stepsHalted(mancate), avviso,
    righe: [{ chiave: 'lettura', tipo: 'lettura', risposta: JSON.stringify(lettura), execution_id: me, scritto_il: now }]
      .concat([...perdute].map(([chiave, fermo]) => Object.assign({ chiave, tipo: 'schede', scritto_il: now }, fermo))),
    corsa: { presa_di: '', presa_scade: '', execution_id: me, scritto_il: now, fatto: JSON.stringify({ aperte: [], segnalibro, mancate_di_fila: mancate, tagliate: cutRuns(stato) }) },
    rapporto: Object.assign({ execution_id: me, now, avviso, corse_tagliate: stato.aperte || [], file_letti: done.length, file_che_restano: (restano || []).length,
      file_in_tutto: lettura.letti.length, record: saved.records.length, record_rimandati: rimandati || 0, record_senza_pagina: Object.values(pagine).filter((n) => n < TENTATIVI).length,
      record_fermi: stopped.length, fermi: stopped, chiamate: { schede: sent.filter((c) => c.passo === 'schede').length, giudizi: sent.filter((c) => c.passo === 'giudizio').length,
        senza_uso: sent.filter((c) => !c.uso).length, senza_uso_in_tutto: all.filter((c) => !c.uso).length }, motivi, segnalibro, fatti_scritti: scrivi.length, fatti_da_scrivere: later, regole,
      righe_lette: rows.length, usd_in_tutto: Math.round(rows.reduce((t, r) => t + (Number(r.usd) || 0), 0) * 1e6) / 1e6 }, answerCounts(rows)) };
}

/** The row of a fact, with what its sources allow (news-fact.js) and the grouping allows. */
function factRow({ fact, pubblicazione, versione, execution_id, now }) {
  const esito = groupingAllows(fact, pubblicazione);
  return { chiave: fact.content_id, tipo: 'fatto', stato: fact.stato, regola: fact.regola, aperto_il: fact.aperto_il,
    giorno: refDay(openerOf(fact)) || '', categoria: pubblicazione.categoria, pubblicabile: esito.pubblicabile ? 'si' : 'no', motivo: esito.motivo || '',
    schede: fact.schede.length, fatto: JSON.stringify(fact), versione: versione || '', execution_id: String(execution_id), scritto_il: now };
}

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = { TRACKING_PARAM, PAGE, comparable, PATH_ENCODE, LONE_SURROGATE, formEncode, formDecode, canonicalUrl, sha256, newsIdentity,
    ISO_INSTANT, validInstant, SOURCE_CHANNELS, TIPI, TEMI, FAMIGLIE, AMBITI, LIVELLI, GENERI, AGGIORNAMENTI, VERDETTI, STATI, RUOLI,
    MOTIVI, REGOLE, FINESTRA_FATTO, FINESTRA_PUBBLICAZIONE, MAX_CANDIDATI, SCHEDE_MOSTRATE, TENTATIVI, MANCATE_DI_FILA,
    romeDay, validDay, undatedFact, looksAlike, prepareRecord, prepareFile, prepareFiles, readingOrder, checkSchede, officePlaces, withRecord, factId, normKey, sameFamily,
    detailKey, sharedPlaces, sharedDetails, sameThings, dateWindow, datesInPlace, candidates, listKey, checkGiudizio,
    proofHolds, decide, applyDecision, missedAnswer, stepsHalted, placeAll, missingJudgments, factRecords, groupingAllows, doubtsOfDay, counts,
    takeLease, pendingFiles, mayAsk, toAsk, answerRow, savedAnswers, missedInARow, judgmentsToAsk, factsOf, closeRun, factRow };
  return;
}

/* n8n Code node, "Run Once for Each Item" — the per-item adapter. `stage` says which part runs;
 * an item that does not read fails, it is never given a guessed result. */
const stage = $json.stage;
/** An item that is one row of a Data table and nothing else. */
const only = (row) => ({ json: row });
if (stage === 'lease') {
  $json.presa = takeLease($json);
} else if (stage === 'plan') {
  Object.assign($json, pendingFiles($json));
  delete $json.elenco;
} else if (stage === 'prepare') {
  $json.records = prepareFiles($json.files);
  Object.assign($json, toAsk(Object.assign({ permesso: mayAsk($json) }, $json)));
  delete $json.files;
  delete $json.rows;
} else if (stage === 'answer') {
  return only(answerRow($json));
} else if (stage === 'missing') {
  $json.richieste = judgmentsToAsk($json);
  delete $json.rows;
  delete $json.tabelle;
} else if (stage === 'place') {
  Object.assign($json, closeRun($json));
  delete $json.rows;
  delete $json.tabelle;
} else if (stage === 'fact') {
  return only(factRow($json));
} else if (stage === 'doubts') {
  $json.dubbi = doubtsOfDay($json.facts, $json.day);
} else {
  throw new Error(`stage_unknown: ${stage}`);
}
return $input.item;

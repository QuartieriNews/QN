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

/** Step 1 for one file of records, `notizie_righe_<inizio>.json` (news-parse.js). */
function prepareFile({ name, records }) {
  const m = RIGHE.exec(name || '');
  if (!m) throw new Error(`not a records file: ${name}`);
  if (!Array.isArray(records)) throw new Error(`records missing: ${name}`);
  return records.map((r, i) => prepareRecord(r, m[1], i));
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
  // The day the page was read is no day of a fact either, when it is the only day the record has.
  const misread = df !== null && ((agg === null && Date.parse(record.giorno) - Date.parse(df) > GIORNI_FATTO * 864e5) || (record.giorno_da_retrieved && df === record.giorno));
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
  const places = luoghi.map((l) => ({ testo: l.livello === 'via' ? l.testo.trim().replace(CIVICO, '$1') : l.testo.trim(), livello: l.livello }));
  return {
    ambito: s.ambito,
    tipo: cronaca ? s.tipo : null,
    tema: cronaca ? null : s.tema,
    data_fatto: misread ? null : df,
    luoghi: places,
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
    sintesi_da_rivedere: sintesiDaRivedere(s.sintesi, places, cronaca && s.fa_nomi),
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
 *  whose cited scheda comes before it. */
function datesInPlace(s, t) {
  if (dateWindow(s, t).clean) return true;
  if (!s.aggiornamento || s.data_fatto || s.giorno_da_retrieved) return false;
  if (t.data_fatto) return t.data_fatto <= s.giorno;
  if (t.aggiornamento || t.giorno_da_retrieved) return false;
  return t.giorno <= s.giorno;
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

/** The day of the first record of a fact, even when a record published earlier joined it later. */
function firstDay(fact) {
  return openerOf(fact).giorno;
}

/** A fact without a date is «nel limite» of a scheda (section 5, «La lista tagliata»). */
function inLimit(s, fact) {
  const first = firstDay(fact);
  if (s.data_fatto) return s.data_fatto <= first;
  return dayNumber(s.giorno) - dayNumber(first) <= FINESTRA_PUBBLICAZIONE;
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
    const undated = undatedFact(f);
    const byUndated = undated && fam.length > 0;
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
      undated,
      trovato: { data: byDate, luogo: byPlace, senza_data: byUndated, tutti: byAll },
    });
  }
  found.sort((a, b) => (Number(b.maybeCertain) - Number(a.maybeCertain)) || (b.best - a.best) || (a.tier - b.tier) ||
    (a.dist - b.dist) || (a.fact.content_id < b.fact.content_id ? -1 : a.fact.content_id > b.fact.content_id ? 1 : 0));
  const kept = found.slice(0, MAX_CANDIDATI);
  const left = found.slice(MAX_CANDIDATI);
  const tagliata = left.some((c) => all || (c.undated && inLimit(s, c.fact)));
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

/** The two rules for «Certa» (section 5; the comparison rule of section 8, point 2). `dettagli`
 *  is owner choice 2 for the rule in use, none for the comparison rule. */
const REGOLE = Object.freeze({
  esercizio: Object.freeze({ livelli: ['via', 'luogo'], dettagli: 2 }),
  confronto: Object.freeze({ livelli: ['via', 'luogo', 'quartiere'], dettagli: 0 }),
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
  if (place === '' || !sharedPlaces(s, cited, rule.livelli).includes(place)) return false;
  const shared = new Set(sharedDetails(s, cited));
  const keys = [...new Set(prove.dettagli.map(detailKey))];
  if (keys.some((k) => !shared.has(k))) return false;
  if (keys.length < rule.dettagli) return false;
  return datesInPlace(s, cited);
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
    if (!proofHolds(s, cited, g.prove, regola)) { doubts.push({ content_id: c.content_id, motivo: 'prove' }); continue; }
    const fact = byId.get(c.content_id);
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
 *  - `facts`: the table of facts of this rule; `now`; `regola`: `esercizio` or `confronto`.
 *  A record restarted by hand (`ripartito: true`) takes its place out of order and holds no one.
 *  Returns the facts, the places taken, the requests for the model and the bookmark: the oldest
 *  file with pending work (stopped records do not count). */
function placeAll({ records, schede, giudizi, facts, now, regola }) {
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
  let blocked = false;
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
      if (!r.ripartito) blocked = true;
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
          if (!r.ripartito) blocked = true;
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
      table = applyDecision(table, s, decision, now, regola, opened);
      if (decision.azione === 'apri') opened += 1;
      placedIds.add(s.scheda_id);
      posti.push({ scheda_id: s.scheda_id, azione: decision.azione, content_id: decision.azione === 'unisci' ? decision.content_id : factId(s),
        stato: decision.stato || null, motivi: decision.motivi, tagliata: lista.tagliata, esclusi: lista.esclusi });
    }
  }
  return { facts: table, posti, fermi, richieste_schede: richiesteSchede, richiesta_giudizio: richiestaGiudizio, segnalibro };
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

/** What the schede of a fact say against publishing it, or null: a case of the manual queue
 *  (DEC-034, point 5); a fact out of the Comune (R-C07), even in part (PROVISIONAL, DEC-055,
 *  question 5), or that no scheda places in it (DEC-042, rule 1); one person stopped for a minor
 *  fact (PROVISIONAL, DEC-055, question 4). One scheda is enough, and a signal that is missing
 *  holds the fact, but the Comune that another scheda says. The zone of a place is the
 *  geography's. */
function schedeForbid(schede) {
  if (schede.some((t) => t.persone !== false)) return 'persone';
  if (schede.some((t) => t.nel_comune === false || t.luoghi.some((l) => l.livello === 'altro' && !ROMA.test(normKey(l.testo))))) return 'fuori_comune';
  if (!schede.some((t) => t.nel_comune === true)) return 'comune_non_detto';
  return schede.some((t) => t.fatto_minore !== false) ? 'fatto_minore' : null;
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

/** Counts for the report of the trial (section 8, point 2), numbers only. */
function counts(facts) {
  const out = { fatti: 0, schede: 0, stati: {}, motivi: {}, ruoli: {} };
  for (const f of facts) {
    out.fatti += 1;
    out.stati[f.stato] = (out.stati[f.stato] || 0) + 1;
    for (const t of f.schede) { out.schede += 1; out.ruoli[t.ruolo] = (out.ruoli[t.ruolo] || 0) + 1; }
    if (f.dubbio) for (const m of f.dubbio.motivi) out.motivi[m.motivo] = (out.motivi[m.motivo] || 0) + 1;
  }
  return out;
}

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = { TRACKING_PARAM, PAGE, comparable, PATH_ENCODE, LONE_SURROGATE, formEncode, formDecode, canonicalUrl, sha256, newsIdentity,
    ISO_INSTANT, validInstant, SOURCE_CHANNELS, TIPI, TEMI, FAMIGLIE, AMBITI, LIVELLI, GENERI, AGGIORNAMENTI, VERDETTI, STATI, RUOLI,
    MOTIVI, REGOLE, FINESTRA_FATTO, FINESTRA_PUBBLICAZIONE, MAX_CANDIDATI, SCHEDE_MOSTRATE, TENTATIVI, MANCATE_DI_FILA,
    romeDay, validDay, undatedFact, inLimit, prepareRecord, prepareFile, prepareFiles, readingOrder, checkSchede, withRecord, factId, normKey, sameFamily,
    detailKey, sharedPlaces, sharedDetails, sameThings, dateWindow, datesInPlace, candidates, listKey, checkGiudizio,
    proofHolds, decide, applyDecision, missedAnswer, stepsHalted, placeAll, factRecords, groupingAllows, doubtsOfDay, counts };
  return;
}

/* n8n Code node, "Run Once for Each Item" — the per-item adapter. `stage` says which part runs;
 * an item that does not read fails, it is never given a guessed result. */
const stage = $json.stage;
if (stage === 'prepare') {
  $json.records = prepareFiles($json.files);
} else if (stage === 'check_schede') {
  const check = checkSchede($json.risposta, $json.record);
  $json.check = check.ok ? { ok: true, schede: check.schede.map((s) => withRecord(s, $json.record, check.schede.length)) } : check;
} else if (stage === 'check_giudizio') {
  $json.check = checkGiudizio($json.risposta, $json.lista);
} else if (stage === 'place') {
  $json.result = placeAll({ records: $json.records, schede: $json.schede, giudizi: $json.giudizi, facts: $json.facts,
    now: $json.now, regola: $json.regola });
} else if (stage === 'publication') {
  $json.raggruppamento = groupingAllows($json.fact, $json.pubblicazione);
} else if (stage === 'doubts') {
  $json.dubbi = doubtsOfDay($json.facts, $json.day);
} else {
  throw new Error(`stage_unknown: ${stage}`);
}
return $input.item;

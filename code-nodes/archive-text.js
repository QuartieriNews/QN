/**
 * archive-text.js — workstream D: the text of an original PDF of the private history archive, with
 * no model and no OCR. The text is a file of its own in testi/, tied to the original by `archive_id`
 * and `originale_sha256` (DEC-051; docs/pilota/CONTRATTI.md, «Lo storico»): the record does not change.
 * Acceptance: tests/test_archive_text.js (T-D-testo-*).
 *
 * ONE SOURCE, TWO CONTEXTS (code-nodes/README.md): under plain Node `$input` is undefined, so the
 * tail exports and stops; inside the n8n Code node ("Run Once for Each Item") the same file runs
 * its adapter. The extraction itself is n8n's own «Extract from File» node, page by page. `stage`
 * on the item says which step it takes:
 *   - 'select': the originals of recorded documents that have no text file yet, within the limit;
 *   - 'text': the answer of the extraction becomes the file to write in testi/;
 *   - 'log': the outcomes of a run become its register, which never carries a text.
 */

'use strict';

const crypto = require('crypto');

const TOOL = 'n8n Extract from File (pdf.js)';
/** The version of `normalizePage` and `classify`: a change of either raises it. A new `classify` reads
 *  the `testo` a file already holds; a new tool or a new `normalizePage` needs the PDF again, because
 *  what the older one left out is not in the file: a higher `extraction` in «Inizio», and every
 *  original gets a second file beside the first; `currentTexts` says which one counts. */
const RULES_VERSION = '2';
/** A page with fewer letters than this has no text of its own. In the 798 texts of 24 December 2026 a
 *  page with only a footer, a stamp or signatures has at most 111, the shortest page with a text 138. */
const MIN_LETTERS = 120;
/** A page whose readable share is lower is glyphs without their characters, not a text. The lowest
 *  share in 468 of those texts is 0.983. */
const MIN_READABLE = 0.9;
/** An original past this size is not opened: it could bring the run down, and it is counted. */
const MAX_BYTES = 20 * 1024 * 1024;
/** After so many failed readings an original is left where it is, and counted. */
const MAX_TRIES = 3;
/** A file testi/ always holds: a listing without it is a reading that failed, not an empty folder. */
const FOLDER_MARK = 'testi_LEGGIMI.json';
/** The errors of the run, not of the PDF: once the bytes are proved to be those of the original, any
 *  other error is the PDF's own and would come back at every reading. */
const RUN_ERROR = /memory|heap|allocation failed|typed array length|time[d ]?-? ?out|\b(?:ECONN\w+|ENOTFOUND|ENOENT|ENOSPC|ENOMEM|EMFILE|ENFILE|EPIPE|EAI_AGAIN)\b|connection|socket|network|abort|cancell?ed|worker|task runner|no binary/i;

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
/** An instant as the names of the registers carry it: 20261224T010000Z. */
const compact = (at) => `${at.slice(0, 19).replace(/[-:]/g, '')}Z`;
const isSha256 = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const isInstant = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(v) && !Number.isNaN(Date.parse(v));

/** The name code-nodes/archive-record.js gives an original (`originale`), read back:
 *  `<stem>__<first 16 of its SHA-256>.pdf`; null for any other file of originali/. */
function parseOriginalName(name) {
  const mm = typeof name === 'string' && /^(roma__arc__.+)__([0-9a-f]{16})\.pdf$/.exec(name);
  if (!mm) return null;
  return { stem: mm[1], sha16: mm[2], archive_id: `qn:${mm[1].split('__').join(':')}` };
}

/** What the name of a file of testi/ says of its `esito`, from what counts least; a text says nothing.
 *  (The one scan written before this rule has the plain name; its `esito` is in the file.) */
const ESITI = ['illeggibile', 'scansione', 'testo'];

/** The names in testi/, `n` being the extraction of the run that wrote them: a text is
 *  `<stem>__<sha16>__t<n>.json`, an original without one `<stem>__<sha16>__t<n>_scansione.json` or
 *  `..._illeggibile.json`, the mark of a reading that failed `<stem>__<sha16>__t<n>_errore_<instant>.json`.
 *  Never `__v`, which names the versions of a record. */
function textFileName(stem, sha16, extraction, esito, at) {
  if (!Number.isSafeInteger(extraction) || extraction < 1) throw new Error('extraction must be a whole number from 1');
  const tail = { testo: '', scansione: '_scansione', illeggibile: '_illeggibile', errore: `_errore_${compact(at || '')}` }[esito];
  return `${stem}__${sha16}__t${extraction}${tail}.json`;
}

/** One name of testi/, read back; null for any other file. */
function parseTextName(name) {
  const mm = typeof name === 'string' && /^(roma__arc__.+__[0-9a-f]{16})__t([1-9][0-9]*)(?:_(scansione|illeggibile)|_(errore)_\d{8}T\d{6}Z)?\.json$/.exec(name);
  return mm ? { original: mm[1], extraction: Number(mm[2]), esito: mm[3] || mm[4] || 'testo' } : null;
}

/** The file that counts for each original, `<stem>__<sha16>` -> its name: the text of the highest
 *  extraction; without any text the highest scan, then the highest `illeggibile`; never a mark. So a
 *  later reading that finds no text does not hide the text an earlier one wrote. Whoever reads
 *  testi/ takes its files from here. */
function currentTexts(names) {
  const best = new Map();
  const order = (a, b) => ESITI.indexOf(a.esito) - ESITI.indexOf(b.esito) || a.extraction - b.extraction;
  for (const name of names) {
    const t = parseTextName(name);
    if (!t || t.esito === 'errore') continue;
    const other = best.get(t.original);
    if (!other || order(t, parseTextName(other)) > 0) best.set(t.original, name);
  }
  return best;
}

/** Stage 'select': the originals to read, those that no run of this `extraction` or a higher one read.
 *  An original counts once however many copies of it Drive holds (a download stopped between the PDF
 *  and its record is repeated the next day), and only when its document has a record; the name of a
 *  record does not say of which original it is, so a second original of a recorded document is read.
 *  The originals never tried come first, from a point that changes with the start of the run: one
 *  that brings a run down does not stop the others for ever. Those that failed come after, the fewest
 *  failures first, up to MAX_TRIES. An original Drive gives no size for is not opened, and is counted. */
function selectOriginals({ record_names, originals, text_names, limit, started_at, extraction }) {
  if (!Array.isArray(record_names) || !Array.isArray(originals) || !Array.isArray(text_names)) {
    throw new Error('record_names, originals and text_names must be lists ([] for none)');
  }
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('limit must be a whole number from 1');
  if (!Number.isSafeInteger(extraction) || extraction < 1) throw new Error('extraction must be a whole number from 1');
  if (!isInstant(started_at)) throw new Error('started_at must be a UTC instant');
  const recorded = new Set();
  for (const n of record_names) {
    const mm = typeof n === 'string' && /^(.+)__v[1-9][0-9]*\.json$/.exec(n);
    if (mm) recorded.add(mm[1]);
  }
  // An empty listing of the records with originals in the folder is a reading that failed.
  if (recorded.size === 0 && originals.length > 0) throw new Error('no record in D Storico/: the listing did not read');
  if (!text_names.includes(FOLDER_MARK)) throw new Error(`no ${FOLDER_MARK} in testi/: the listing did not read`);
  const done = new Set();
  const tries = new Map();
  for (const t of text_names.map(parseTextName)) {
    if (!t || t.extraction < extraction) continue; // an older reading is done again
    if (t.esito === 'errore') tries.set(t.original, (tries.get(t.original) || 0) + 1);
    else done.add(t.original);
  }
  const seen = new Set();
  const fresh = [];
  const again = [];
  const n = { already_read: 0, without_record: 0, copies: 0, no_size: 0, too_large: 0, given_up: 0 };
  for (const f of originals) {
    const o = f && parseOriginalName(f.name);
    if (!o) continue;
    const key = `${o.stem}__${o.sha16}`;
    if (seen.has(key)) { n.copies += 1; continue; }
    seen.add(key);
    if (!recorded.has(o.stem)) { n.without_record += 1; continue; }
    if (done.has(key)) { n.already_read += 1; continue; }
    if (typeof f.id !== 'string' || !f.id) throw new Error(`original ${f.name} without its Drive id`);
    const size = Number(f.size);
    if (!(size > 0)) { n.no_size += 1; continue; }
    if (size > MAX_BYTES) { n.too_large += 1; continue; }
    const failed = tries.get(key) || 0;
    if (failed >= MAX_TRIES) { n.given_up += 1; continue; }
    (failed ? again : fresh).push({ file_id: f.id, original_name: f.name, archive_id: o.archive_id, failed });
  }
  const byName = (a, b) => (a.original_name < b.original_name ? -1 : 1);
  fresh.sort(byName);
  again.sort((a, b) => a.failed - b.failed || byName(a, b));
  const from = fresh.length ? parseInt(sha256(started_at).slice(0, 8), 16) % fresh.length : 0;
  const queue = [...fresh.slice(from), ...fresh.slice(0, from), ...again];
  return Object.assign(n, { work: queue.slice(0, limit), to_read: queue.length, failed_before: again.length, originals: seen.size });
}

/** One page as pdf.js gives it, as plain text: NFC, the Latin ligatures as letters, no soft hyphen or
 *  zero-width character, one space between words, no spaces at the ends of a line, at most one empty
 *  line in a row. Every control character that breaks a line is a line break, any other becomes
 *  U+FFFD, a glyph the document gives no character for, and counts as unreadable. Words and their
 *  order stay as the document has them. */
function normalizePage(page) {
  return String(page === null || page === undefined ? '' : page)
    .replace(/[\uFB00-\uFB06]/g, (c) => c.normalize('NFKC'))
    .normalize('NFC')
    .replace(/\r\n?|[\u000B\u000C\u0085\u2028\u2029]/g, '\n')
    .replace(/[\u00AD\u200B-\u200F\u2060\uFEFF]/g, '')
    .replace(/[\u0000-\u0008\u000E-\u001F\u007F-\u009F]/g, '\uFFFD')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** What a `testo` is, from the text alone (its pages are kept apart by a form feed): the letters and
 *  the readable share of each page, the pages without a text of their own, and `testo` or `scansione`
 *  (no page holds a text: it would take an OCR). A file whose `testo` comes from this `normalizePage`
 *  is classified again from here when only these rules change. */
function classify(testo) {
  const pagine = testo.split('\f').map((p) => {
    const visible = (p.match(/\S/gu) || []).length;
    const readable = (p.match(/[\p{L}\p{M}\p{N}\p{P}\p{Sc}\p{Sm}]/gu) || []).length;
    return { lettere: (p.match(/\p{L}/gu) || []).length, leggibile: visible ? Math.floor((readable / visible) * 1000) / 1000 : null };
  });
  const pagine_senza_testo = pagine.map((p, i) => (p.lettere >= MIN_LETTERS && p.leggibile >= MIN_READABLE ? 0 : i + 1)).filter(Boolean);
  return { esito: pagine_senza_testo.length === pagine.length ? 'scansione' : 'testo', pagine_senza_testo, pagine_misure: pagine };
}

/** Stage 'text': the answer of «Extract from File» for one downloaded original becomes its file of
 *  testi/. `esito` is `testo` or `scansione` (`classify`), `illeggibile` (the bytes are those of the
 *  original and the tool cannot read them, so another time would end the same way) or `errore` (the
 *  original did not download, its bytes are not those its name says, or the run failed). An `errore`
 *  writes a mark without a text, and the original is read again (`selectOriginals`). */
function textRecord({ original_name, sha256: sha, pages, numpages, tool_version, error, extraction, extracted_at, workflow, workflow_version }) {
  const o = parseOriginalName(original_name);
  if (!o) throw new Error(`not the name of an original: ${JSON.stringify(original_name)}`);
  const why = typeof error === 'string' && error.trim() !== '' ? error.trim().slice(0, 200) : null;
  if (!isSha256(sha) && !(why && !sha)) throw new Error('sha256 must be the 64 hex digits of the downloaded file');
  if (!isInstant(extracted_at)) throw new Error('extracted_at must be a UTC instant');
  if (typeof workflow !== 'string' || !workflow.startsWith('staging_')) throw new Error('workflow must name the staging_ workflow');
  if (typeof workflow_version !== 'string' || !workflow_version.trim()) throw new Error('workflow_version must name the version');
  const base = { archive_id: o.archive_id, originale: `originali/${original_name}` };
  const provenienza = { estratto_at: extracted_at, workflow, workflow_version };
  const failed = (reason) => ({ archive_id: o.archive_id, esito: 'errore', reason, text_file_name: textFileName(o.stem, o.sha16, extraction, 'errore', extracted_at),
    text_record: Object.assign({}, base, { esito: 'errore', errore: reason, provenienza }) });
  if (!sha) return failed(`the original did not download: ${why}`.slice(0, 200));
  if (sha.slice(0, 16) !== o.sha16) return failed('the bytes are not those of the original');
  if (why && RUN_ERROR.test(error)) return failed(why);
  if (!why && !(Array.isArray(pages) && pages.length > 0 && pages.length === numpages)) return failed('the extraction did not give every page');
  const testo = why ? '' : pages.map(normalizePage).join('\f');
  const c = why ? { esito: 'illeggibile', pagine_senza_testo: [], pagine_misure: [] } : classify(testo);
  return {
    archive_id: o.archive_id,
    esito: c.esito,
    reason: why,
    text_file_name: textFileName(o.stem, o.sha16, extraction, c.esito),
    text_record: Object.assign(base, {
      originale_sha256: sha,
      estrazione: extraction,
      esito: c.esito,
      errore: why,
      pagine: why ? null : pages.length,
      pagine_senza_testo: c.pagine_senza_testo,
      pagine_misure: c.pagine_misure,
      caratteri: testo.split('\f').reduce((k, p) => k + [...p].length, 0),
      testo,
      testo_sha256: sha256(testo),
      strumento: TOOL,
      strumento_versione: tool_version === undefined || tool_version === null ? null : String(tool_version),
      regole: RULES_VERSION,
      provenienza,
      costo: null,
    }),
  };
}

/** Stage 'log': the register of one run, `letture/attiweb_testi_<start>.json`: how many originals
 *  had a text, were scans, could not be read or failed, and how many are left. */
function textLog({ started_at, finished_at, workflow, workflow_version, execution_id, selection, outcomes }) {
  if (!isInstant(started_at) || !isInstant(finished_at)) throw new Error('started_at and finished_at must be UTC instants');
  if (!Array.isArray(outcomes)) throw new Error('outcomes must list the originals of the run');
  const s = selection || {};
  if (!Number.isSafeInteger(s.to_read)) throw new Error('selection must be the counts of the stage select');
  const count = (esito) => outcomes.filter((o) => o && o.esito === esito).length;
  const written = count('testo') + count('scansione') + count('illeggibile');
  return {
    name: `attiweb_testi_${compact(started_at)}.json`,
    log: {
      started_at, finished_at, workflow, workflow_version, execution_id: execution_id || null,
      strumento: TOOL, regole: RULES_VERSION,
      originali: s.originals, gia_letti: s.already_read, senza_record: s.without_record, copie: s.copies,
      senza_dimensione: s.no_size, troppo_grandi: s.too_large, lasciati: s.given_up, da_leggere: s.to_read, da_riprovare: s.failed_before,
      scritti: written, testo: count('testo'), scansione: count('scansione'), illeggibile: count('illeggibile'),
      errore: count('errore'), non_letti: count('non_letto'), rimasti: s.to_read - written,
      documenti: outcomes.filter((o) => o && o.esito !== 'non_letto').map((o) => ({ archive_id: o.archive_id, esito: o.esito,
        pagine: o.pagine === undefined ? null : o.pagine, senza_testo: o.senza_testo === undefined ? null : o.senza_testo,
        caratteri: o.caratteri === undefined ? null : o.caratteri, motivo: o.reason || null })),
    },
  };
}

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = { TOOL, RULES_VERSION, MIN_LETTERS, MIN_READABLE, MAX_BYTES, MAX_TRIES, FOLDER_MARK, parseOriginalName, textFileName,
    currentTexts, selectOriginals, normalizePage, classify, textRecord, textLog };
  return;
}

/* n8n Code node, "Run Once for Each Item" — the per-item adapter (see the header). A Drive search
 * that finds nothing gives one empty item, so its names are filtered here. */
if ($json.stage === 'select') {
  $json.selection = selectOriginals({ record_names: ($json.record_names || []).filter(Boolean),
    originals: ($json.originals || []).filter((f) => f && f.name), text_names: ($json.text_names || []).filter(Boolean),
    limit: $json.limit, started_at: $json.started_at, extraction: $json.extraction });
  $json.work = $json.selection.work;
  delete $json.selection.work;
  delete $json.record_names;
  delete $json.originals;
  delete $json.text_names;
} else if ($json.stage === 'text') {
  Object.assign($json, textRecord($json));
  delete $json.pages;
} else if ($json.stage === 'log') {
  Object.assign($json, textLog($json));
  delete $json.outcomes;
} else {
  throw new Error(`stage ${JSON.stringify($json.stage)} is not a step of archive-text.js`);
}
return $input.item;

#!/usr/bin/env node
/**
 * Executable acceptance for code-nodes/archive-text.js: which originals of the history archive
 * still need their text, the text file of one extraction, the scan, the PDF that cannot be read and
 * the reading that failed, the register of a run (DEC-051), and the n8n adapter evaluated from the
 * exact committed file. Every text and name is invented (DEC-109).
 *
 * Run:  node tests/test_archive_text.js   (exit 0 and "ALL PASS" required)
 */

'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const FILE = path.join(__dirname, '..', 'code-nodes', 'archive-text.js');
const m = require(FILE);
const record = require(path.join(__dirname, '..', 'code-nodes', 'archive-record.js'));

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

function thrown(fn) {
  try { fn(); return null; } catch (e) { return e.message; }
}

const SHA_A = '09af'.repeat(16);
const SHA_B = 'b'.repeat(64);
const stem = (n, tipo) => `roma__arc__comune.roma.it__${tipo || 'CMD'}__${n}`;
const pdf = (n, sha, size) => ({ id: `drive-${n}-${(sha || SHA_A)[0]}`, name: `${stem(n)}__${(sha || SHA_A).slice(0, 16)}.pdf`, size: size || '90000' });
const rec = (n, v) => `${stem(n)}__v${v || 1}.json`;
const text = (n, sha, t, esito) => `${stem(n)}__${(sha || SHA_A).slice(0, 16)}__t${t || 1}${esito ? `_${esito}` : ''}.json`;
const errore = (n, hour, t) => `${stem(n)}__${SHA_A.slice(0, 16)}__t${t || 1}_errore_20261224T${hour}0000Z.json`;
const letters = (n) => 'abcde'.repeat(Math.ceil(n / 5)).slice(0, n);
const START = '2026-12-24T01:00:00.000Z';
const PAGE = 'MUNICIPIO DI PROVA\nOGGETTO: manutenzione inventata del giardino di via degli Esempi, lotto numero due. Il lavoro inventato dura tre mesi e finisce prima della festa di prova.';
const RUN = { workflow: 'staging_D_testo', workflow_version: '1', extracted_at: '2026-12-24T01:00:00.000Z' };
const extraction = (o) => Object.assign({ original_name: pdf(7).name, sha256: SHA_A, pages: [PAGE], numpages: 1, tool_version: '9.9.9', error: '', extraction: 1 }, RUN, o || {});

console.log('T-D-testo-01: the text is tied to the original, not to the versions of the record');
{
  const row = { tipologia: 'CMD', idDoc: 7, dtRpr: '2026-03-10', dscStrOrg: 'Municipio Roma X - Ufficio inventato' };
  const archive = record.describeRow(row, '2026-11-10');
  const r = record.archiveRecord(archive, { sha256: SHA_A, retrieved_at: '2026-11-10T09:00:00Z', workflow: 'staging_D_prova',
    workflow_version: '1', elenco: 'originali/inventato.json' }, []);
  const name = r.originale.replace('originali/', '');
  check('the name archive-record.js gives an original is read back', m.parseOriginalName(name),
    { stem: archive.file_stem, sha16: SHA_A.slice(0, 16), archive_id: archive.archive_id });
  const t = m.textRecord(extraction({ original_name: name }));
  check('the text file carries the archive_id, the original and its SHA-256 of the record',
    [t.text_record.archive_id, t.text_record.originale, t.text_record.originale_sha256], [r.archive_id, r.originale, r.originale_sha256]);
  check('its name is never the name of a version of a record', [t.text_file_name, /__v[0-9]+\.json$/.test(t.text_file_name)],
    [`${stem(7)}__${SHA_A.slice(0, 16)}__t1.json`, false]);
  check('a page of the search saved in originali/ is not an original to read', m.parseOriginalName('attiweb_elenco_2026-11-10_CMD_0.json'), null);
  check('the extraction number starts at 1', [0, 1.5, undefined].map((n) => /from 1/.test(thrown(() => m.textRecord(extraction({ extraction: n }))))), [true, true, true]);
}

console.log('T-D-testo-02: which originals to read, and the resume');
{
  const base = { record_names: [rec(1), rec(2, 10), rec(3), 'inventato.json'], originals: [pdf(3), pdf(1), pdf(2)], text_names: [m.FOLDER_MARK], limit: 10, started_at: START, extraction: 1 };
  const select = (o) => m.selectOriginals(Object.assign({}, base, o || {}));
  const ids = (s) => s.work.map((w) => w.archive_id.split(':').pop());
  const names = (...t) => [m.FOLDER_MARK, ...t];
  const counts = (s) => [s.originals, s.already_read, s.without_record, s.copies, s.no_size, s.too_large, s.given_up, s.to_read, s.failed_before];
  check('every original of a recorded document, once', ids(select()).sort(), ['1', '2', '3']);
  check('the limit of the run holds, and what is left is counted', (() => { const s = select({ limit: 2 }); return [s.work.length, s.to_read]; })(), [2, 3]);
  check('a second run goes on from the originals without a text', (() => {
    const s = select({ text_names: names(text(1), text(2)), limit: 2 }); return [ids(s), s.to_read, s.already_read]; })(), [['3'], 1, 2]);
  check('nothing left: nothing to read', ids(select({ text_names: names(text(1), text(2), text(3)) })), []);
  const orphan = select({ record_names: [rec(1), rec(2)] });
  check('a PDF whose document has no record waits, and is counted', [ids(orphan).sort(), orphan.without_record], [['1', '2'], 1]);
  const twice = select({ originals: base.originals.concat([{ id: 'drive-copy', name: pdf(1).name, size: '90000' }]) });
  check('two copies of one original are read once', [ids(twice).sort(), twice.copies], [['1', '2', '3'], 1]);
  const changed = select({ record_names: [rec(1, 1), rec(1, 2)], originals: [pdf(1), pdf(1, SHA_B)], text_names: names(text(1)) });
  check('an original changed at the source gets its own text; the first keeps the one it has', changed.work.map((w) => w.file_id), ['drive-1-b']);
  const failedTwice = select({ text_names: names(errore(1, '01'), errore(1, '02'), errore(2, '01')) });
  check('what failed goes last, the fewest failures first', [ids(failedTwice), failedTwice.failed_before], [['3', '2', '1'], 2]);
  const left = select({ text_names: names(...['01', '02', '03'].map((h) => errore(1, h))) });
  check('after three failures an original is left, and counted', [m.MAX_TRIES, ids(left).sort(), left.given_up], [3, ['2', '3'], 1]);
  check('a text written after a failure counts as read', (() => {
    const s = select({ text_names: names(errore(1, '01'), text(1)) }); return [ids(s).sort(), s.already_read]; })(), [['2', '3'], 1]);
  const second = select({ extraction: 2, text_names: names(text(1), text(2), text(2, SHA_A, 2, 'illeggibile'), text(3, SHA_A, 10), errore(1, '01'), errore(1, '02', 2)) });
  check('a higher extraction reads again what only an older one read, with its own count of failures; what it could not read it does not read twice',
    [ids(second), second.already_read, second.failed_before, second.work[0].failed], [['1'], 2, 1, 1]);
  const current = (...list) => [list, [...list].reverse()].map((l) => [...m.currentTexts(names(...l, 'inventato.json')).values()].sort());
  const both = (...list) => [list.sort(), list.sort()];
  check('of two texts side by side the one of the highest extraction counts, for each original, whatever the order of the listing',
    current(text(1, SHA_A, 2), text(1), text(1, SHA_A, 10), text(2), text(1, SHA_B)), both(text(1, SHA_A, 10), text(2), text(1, SHA_B)));
  check('a later reading without a text does not hide the text already written', ['scansione', 'illeggibile'].map((e) => current(text(1), text(1, SHA_A, 2, e))),
    [both(text(1)), both(text(1))]);
  check('a text found later counts over a scan or a PDF once unreadable', ['scansione', 'illeggibile'].map((e) => current(text(1, SHA_A, 1, e), text(1, SHA_A, 2))),
    Array(2).fill(both(text(1, SHA_A, 2))));
  check('without a text the highest scan counts, then the highest unreadable; a mark never does',
    [current(text(1, SHA_A, 1, 'scansione'), text(1, SHA_A, 2, 'scansione'), text(1, SHA_A, 3, 'illeggibile'), errore(1, '01', 4)),
      current(text(1, SHA_A, 1, 'illeggibile'), text(1, SHA_A, 2, 'illeggibile')), current(errore(1, '01'))],
    [both(text(1, SHA_A, 2, 'scansione')), both(text(1, SHA_A, 2, 'illeggibile')), [[], []]]);
  const many = Array.from({ length: 100 }, (_, i) => i + 1);
  const failing = select({ record_names: many.map((n) => rec(n)), originals: many.map((n) => pdf(n)), limit: 60,
    text_names: names(...many.slice(0, 60).map((n) => errore(n, '01'))) });
  check('sixty failed originals do not hold back the others', many.slice(60).every((n) => ids(failing).includes(String(n))), true);
  const first = (started_at) => ids(select({ record_names: many.map((n) => rec(n)), originals: many.map((n) => pdf(n)), limit: 1, started_at }))[0];
  check('two runs do not start from the same original, so one that brings a run down does not stop the rest',
    new Set(['01', '02', '03', '04', '05', '06'].map((h) => first(`2026-12-24T${h}:00:00Z`))).size > 1, true);
  check('the same start gives the same order', first(START), first(START));
  const queue = select({ record_names: many.map((n) => rec(n)), originals: many.map((n) => pdf(n)), limit: 100 }).work.map((w) => w.original_name);
  const sorted = many.map((n) => pdf(n).name).sort();
  check('the queue is the originals by name, from that point and round again', queue, [...sorted.slice(sorted.indexOf(queue[0])), ...sorted.slice(0, sorted.indexOf(queue[0]))]);
  check('what the run needs of an original', select({ originals: [pdf(2)] }).work, [{ file_id: pdf(2).id, original_name: pdf(2).name, archive_id: 'qn:roma:arc:comune.roma.it:CMD:2', failed: 0 }]);
  const big = select({ originals: [pdf(1), pdf(2, SHA_A, String(m.MAX_BYTES)), pdf(3, SHA_A, String(m.MAX_BYTES + 1))] });
  check('an original past the size limit is not opened, and is counted', [m.MAX_BYTES, ids(big).sort(), big.too_large], [20971520, ['1', '2'], 1]);
  const all = select({ record_names: [1, 2, 3, 4, 5].map((n) => rec(n)), text_names: names(text(1), text(2), errore(3, '01'), ...['01', '02', '03'].map((h) => errore(4, h))),
    originals: [1, 2, 3, 4, 5, 6, 7].map((n) => pdf(n)).concat([pdf(1), pdf(5, SHA_B, '99999999'), { id: 'x', name: 'attiweb_elenco_x.json' },
      ...['c', 'd', 'e'].map((c) => pdf(5, c.repeat(64), '0'))]) });
  check('every original falls in one count', counts(all), [11, 2, 2, 1, 3, 1, 1, 2, 1]);
  check('an empty listing of the records stops the run, even with one original', [base.originals, [pdf(1)]].map((originals) => /did not read/.test(thrown(() =>
    select({ record_names: [], originals })))), [true, true]);
  check('a listing of testi/ without its mark stops the run, instead of reading everything again', /did not read/.test(thrown(() => select({ text_names: [] }))), true);
  check('no originals at all is an empty run, not an error', select({ record_names: [], originals: [] }).work, []);
  check('a missing list is an error, never an empty one', ['record_names', 'originals', 'text_names'].map((k) => /must be lists/.test(thrown(() => select({ [k]: null })))), [true, true, true]);
  const sizeless = select({ originals: [pdf(1), Object.assign(pdf(2), { size: '0' }), { id: 'x', name: pdf(3).name }, pdf(3, SHA_B, '1')] });
  check('an original without a size, or empty, is not opened and is counted; it does not stop the others', [ids(sizeless).sort(), sizeless.no_size], [['1', '3'], 2]);
  check('a run that cannot be described stops: an original without its id, no limit, no extraction, no start', [
    () => select({ originals: [{ name: pdf(1).name, size: '1' }] }), () => select({ originals: [Object.assign(pdf(1), { id: '' })] }), () => select({ extraction: undefined }), () => select({ extraction: 0 }), () => select({ limit: 0 }), () => select({ limit: 1.5 }), () => select({ started_at: '24 dicembre' }),
    () => select({ started_at: '2026-13-24T01:00:00Z' })].map((f) => /Drive id|whole number|UTC instant/.test(thrown(f))), Array(8).fill(true));
}

console.log('T-D-testo-03: normalization');
{
  check('spaces, tabs and no-break spaces become one space; the lines stay', m.normalizePage('  Uno\u00a0 due\t tre  \r\n  quattro '), 'Uno due tre\nquattro');
  check('a ligature is its letters, an accent is one character', m.normalizePage('u\ufb03cio, citta\u0300'), 'ufficio, citt\u00e0');
  check('soft hyphens and zero-width characters go', m.normalizePage('Mu\u00adnicipio\u200b'), 'Municipio');
  check('a control character that breaks a line never joins two words', ['\u000b', '\f', '\u0085', '\u2028', '\r'].map((c) => m.normalizePage(`uno${c}due`)),
    Array(5).fill('uno\ndue'));
  check('any other control character is a glyph without its character, in sight', m.normalizePage('u\u0000cio'), 'u\ufffdcio');
  check('at most one empty line in a row', m.normalizePage('a\n\n \n\n\nb'), 'a\n\nb');
  check('a word broken at the end of a line stays as the document has it', m.normalizePage('manu-\ntenzione'), 'manu-\ntenzione');
  check('normalizing twice changes nothing', m.normalizePage(m.normalizePage(PAGE)), m.normalizePage(PAGE));
  check('a page that is not there is an empty page', m.normalizePage(null), '');
}

console.log('T-D-testo-04: a text, a scan, a PDF that cannot be read');
{
  const t = m.textRecord(extraction({ pages: [PAGE, `${PAGE} Seconda.`], numpages: 2 })).text_record;
  check('pages and characters are counted, and the pages stay apart', [t.esito, t.pagine, t.pagine_senza_testo, t.caratteri, t.testo.split('\f').length],
    ['testo', 2, [], [...PAGE].length * 2 + 9, 2]);
  check('the text carries its own hash', t.testo_sha256, crypto.createHash('sha256').update(t.testo, 'utf8').digest('hex'));
  check('the tool, its version, the version of the rules, the extraction and no cost', [t.strumento, t.strumento_versione, t.regole, t.estrazione, 'costo' in t && t.costo], [m.TOOL, '9.9.9', '2', 1, null]);
  check('a tool that does not say its version', [null, undefined].map((tool_version) => m.textRecord(extraction({ tool_version })).text_record.strumento_versione), [null, null]);
  const out = m.textRecord(extraction({ extraction: 2 }));
  check('what the flow reads of the outcome; the extraction of the run is in the file and in its name', [out.archive_id, out.esito, out.reason, out.text_file_name, out.text_record.estrazione],
    ['qn:roma:arc:comune.roma.it:CMD:7', 'testo', null, text(7, SHA_A, 2), 2]);
  check('when, and by which workflow and version', t.provenienza, { estratto_at: RUN.extracted_at, workflow: RUN.workflow, workflow_version: RUN.workflow_version });
  const long = Array.from({ length: 150 }, (_, i) => `Pagina ${i + 1}. ${`${PAGE} `.repeat(100)}Fine ${i + 1}.`);
  const whole = m.textRecord(extraction({ pages: long, numpages: 150 })).text_record;
  check('a long act is kept whole, over two million characters', [whole.testo === long.map(m.normalizePage).join('\f'), whole.testo.length > 2000000, whole.pagine, whole.testo.endsWith('Fine 150.')],
    [true, true, 150, true]);
  const esito = (...pages) => { const c = m.classify(pages.join('\f')); return [c.esito, c.pagine_senza_testo]; };
  check('the limit is between a footer or a stamp (111 letters at most in the archive) and the shortest real page (138)',
    [m.MIN_LETTERS, esito(letters(119)), esito(letters(120))], [120, ['scansione', [1]], ['testo', []]]);
  const stamp = 'Comune di Prova, Municipio inventato. Protocollo 12/2026 del 3 marzo 2026. Via degli Esempi 1, telefono 06 0000. Pagina 1 di 3';
  const only = m.textRecord(extraction({ pages: [stamp, stamp, ' '], numpages: 3 }));
  const scan = only.text_record;
  check('pages with only a stamp or a footer are a scan, and the name of the file says so', [scan.esito, scan.pagine, scan.pagine_senza_testo, scan.testo.startsWith(stamp), only.text_file_name],
    ['scansione', 3, [1, 2, 3], true, text(7, SHA_A, 1, 'scansione')]);
  const mixed = m.textRecord(extraction({ pages: [PAGE, ''], numpages: 2 })).text_record;
  check('a scanned page inside a text is named', [mixed.esito, mixed.pagine_senza_testo], ['testo', [2]]);
  check('each page has its letters and its readable share, never rounded up', m.classify(`${letters(150)}${'\ue001'.repeat(75)}\f`).pagine_misure,
    [{ lettere: 150, leggibile: 0.666 }, { lettere: 0, leggibile: null }]);
  check('a page with more than a tenth of its glyphs without a character is not a text; with a tenth, it is',
    [esito(letters(178) + '\ufffd'.repeat(22)), esito(letters(180) + '\ufffd'.repeat(20))], [['scansione', [1]], ['testo', []]]);
  check('the measures are those of the text in the file, so a file is classified again without its PDF',
    [m.classify(mixed.testo).esito, m.classify(mixed.testo).pagine_misure], [mixed.esito, mixed.pagine_misure]);
  for (const error of ['No password given', 'Invalid PDF structure.', 'Page dictionary kid reference points to wrong type of object.', 'Bad (uncompressed) XRef entry: 12R', 'Unknown thing']) {
    const r = m.textRecord(extraction({ pages: [], numpages: 0, error }));
    check(`the bytes are right and the tool cannot read them: written, never read again (${error})`,
      [r.esito, r.reason, r.text_record.esito, r.text_record.pagine, r.text_record.pagine_senza_testo, r.text_record.pagine_misure, r.text_record.testo, r.text_record.errore, r.text_file_name],
      ['illeggibile', error, 'illeggibile', null, [], [], '', error, text(7, SHA_A, 1, 'illeggibile')]);
  }
}

console.log('T-D-testo-05: a reading that failed leaves a mark without a text, and is tried again');
{
  const mark = errore(7, '01');
  const failed = (o) => { const r = m.textRecord(extraction(o)); return [r.esito, r.text_file_name, r.text_record.testo === undefined, r.reason]; };
  check('bytes that are not those of the original, whatever the extraction says', ['', 'Invalid PDF structure.'].map((error) => failed({ sha256: SHA_B, error })),
    Array(2).fill(['errore', mark, true, 'the bytes are not those of the original']));
  check('an extraction without all its pages, or without any and without an error', [failed({ numpages: 3 }), failed({ pages: [], numpages: 0 })],
    Array(2).fill(['errore', mark, true, 'the extraction did not give every page']));
  // One message for each word the node looks for, so that none can go unseen.
  for (const error of ['Out of memory', 'Reached heap limit', 'Array buffer allocation failed', 'Invalid typed array length: 99', 'timeout of 300000ms exceeded',
    'Request timed out', 'Time-out', 'connect ETIMEDOUT', 'read ECONNRESET', 'getaddrinfo ENOTFOUND host.invalid', 'ENOENT: no such file', 'ENOSPC: no space left',
    'spawn ENOMEM', 'EMFILE: too many open files', 'ENFILE: file table overflow', 'write EPIPE', 'getaddrinfo EAI_AGAIN', 'The connection was closed', 'socket hang up', 'Network Error',
    'The operation was aborted', 'Execution cancelled', 'Request canceled', 'Setting up fake worker failed', 'Task runner restarted',
    'This operation expects a binary file, but no binary data was found']) {
    check(`an error of the run, not of the PDF (${error})`, failed({ pages: [], numpages: 0, error }), ['errore', mark, true, error]);
  }
  check('an original that did not download', failed({ sha256: '', pages: [], numpages: 0, error: 'Not found' }), ['errore', mark, true, 'the original did not download: Not found']);
  check('the mark carries the extraction of its run, and only that extraction counts it', (() => {
    const name = m.textRecord(extraction({ sha256: SHA_B, extraction: 2 })).text_file_name;
    const before = (n) => m.selectOriginals({ record_names: [rec(7)], originals: [pdf(7)], text_names: [m.FOLDER_MARK, name], limit: 1, started_at: START, extraction: n }).failed_before;
    return [name, before(2), before(3)]; })(), [errore(7, '01', 2), 1, 0]);
  check('the mark is counted as a failure by the next selection, and says of which original and why', (() => {
    const r = m.textRecord(extraction({ sha256: SHA_B }));
    const s = m.selectOriginals({ record_names: [rec(7)], originals: [pdf(7)], text_names: [m.FOLDER_MARK, r.text_file_name], limit: 1, started_at: START, extraction: 1 });
    return [s.failed_before, r.archive_id, r.text_record]; })(), [1, 'qn:roma:arc:comune.roma.it:CMD:7', { archive_id: 'qn:roma:arc:comune.roma.it:CMD:7', originale: `originali/${pdf(7).name}`, esito: 'errore',
    errore: 'the bytes are not those of the original', provenienza: { estratto_at: RUN.extracted_at, workflow: RUN.workflow, workflow_version: '1' } }]);
  check('a long reason is cut', [SHA_A, ''].map((sha256) => failed({ sha256, pages: [], numpages: 0, error: `timeout ${'x'.repeat(900)}` })[3].length), [200, 200]);
  check('nothing is written without the hash of the file or an error, an instant, a staging_ workflow, its version, the name of an original', [
    [{ sha256: '' }, /64 hex/], [{ sha256: 'A'.repeat(64) }, /64 hex/], [{ extracted_at: 'ieri' }, /UTC instant/], [{ extracted_at: '' }, /UTC instant/], [{ workflow: 'produzione' }, /staging_/],
    [{ workflow: undefined }, /staging_/], [{ workflow_version: ' ' }, /name the version/], [{ workflow_version: undefined }, /name the version/], [{ original_name: 'altro.pdf' }, /not the name/]]
    .map(([o, why]) => why.test(thrown(() => m.textRecord(extraction(o))))), Array(9).fill(true));
}

console.log('T-D-testo-06: the register of a run');
{
  const selection = { originals: 19, already_read: 2, without_record: 1, copies: 7, no_size: 6, too_large: 3, given_up: 4, to_read: 9, failed_before: 5 };
  const run = { started_at: '2026-12-24T01:00:00.123Z', finished_at: '2026-12-24T01:03:00.000Z', workflow: 'staging_D_testo', workflow_version: '1', execution_id: '99' };
  const r = m.textLog(Object.assign({ selection, outcomes: [
    { archive_id: 'x:1', esito: 'testo', pagine: 2, senza_testo: 0, caratteri: 900 },
    { archive_id: 'x:2', esito: 'scansione', pagine: 1, senza_testo: 1, caratteri: 0 },
    { archive_id: 'x:5', esito: 'illeggibile', pagine: 0, senza_testo: 0, caratteri: 0, reason: 'No password given' },
    { archive_id: 'x:3', esito: 'errore', reason: 'the original did not download' },
    { archive_id: 'x:4', esito: 'non_letto' }] }, run));
  check('a failure without its pages says so with null, never zero', r.log.documenti[3], { archive_id: 'x:3', esito: 'errore', pagine: null, senza_testo: null, caratteri: null, motivo: 'the original did not download' });
  check('a document read keeps its numbers', r.log.documenti[0], { archive_id: 'x:1', esito: 'testo', pagine: 2, senza_testo: 0, caratteri: 900, motivo: null });
  const log = (...keys) => keys.map((k) => r.log[k]);
  check('its name carries the start of the run', r.name, 'attiweb_testi_20261224T010000Z.json');
  check('the run that wrote it', log('started_at', 'finished_at', 'workflow', 'workflow_version', 'execution_id', 'strumento', 'regole'),
    [run.started_at, run.finished_at, run.workflow, run.workflow_version, '99', m.TOOL, m.RULES_VERSION]);
  check('the counts of the selection reach it, each under its name',
    log('originali', 'gia_letti', 'senza_record', 'copie', 'senza_dimensione', 'troppo_grandi', 'lasciati', 'da_leggere', 'da_riprovare'), [19, 2, 1, 7, 6, 3, 4, 9, 5]);
  check('the outcomes, and what is left', log('scritti', 'testo', 'scansione', 'illeggibile', 'errore', 'non_letti', 'rimasti'), [3, 1, 1, 1, 1, 1, 6]);
  check('one left for the next run is not listed', r.log.documenti.map((d) => d.archive_id), ['x:1', 'x:2', 'x:5', 'x:3']);
  check('a register without the counts of its selection, its instants or its outcomes stops the run', [
    [{ selection: undefined }, /selection/], [{ started_at: 'ieri' }, /UTC instants/], [{ finished_at: '' }, /UTC instants/], [{ outcomes: null }, /outcomes/]]
    .map(([o, why]) => why.test(thrown(() => m.textLog(Object.assign({ selection, outcomes: [] }, run, o))))), Array(4).fill(true));
  check('nothing read and an original left behind is still a register', (() => {
    const z = m.textLog(Object.assign({ selection: Object.assign({}, selection, { to_read: 0 }), outcomes: [] }, run)).log; return [z.lasciati, z.troppo_grandi, z.senza_dimensione, z.scritti, z.rimasti]; })(), [4, 3, 6, 0, 0]);
}

console.log('T-D-testo-07: the n8n adapter, from the committed file');
{
  const src = fs.readFileSync(FILE, 'utf8');
  const runWith = (json) => {
    const item = { json };
    return new Function('$input', '$json', 'require', 'module', src)({ item }, json, require, { exports: {} });
  };
  const s = runWith({ stage: 'select', record_names: [rec(1), null], originals: [pdf(1), {}], text_names: [undefined, m.FOLDER_MARK], limit: 5, started_at: START, extraction: 1 }).json;
  check('select: an empty Drive search, one empty item, is no text and no original', [s.work.length, s.selection.to_read, s.selection.work], [1, 1, undefined]);
  check('select: the listings do not travel with the run', ['record_names', 'originals', 'text_names'].filter((k) => k in s), []);
  const t = runWith(Object.assign({ stage: 'text' }, extraction())).json;
  check('text: the file and its name reach the item, the raw pages do not', [t.esito, t.text_record.pagine, 'pages' in t], ['testo', 1, false]);
  const l = runWith({ stage: 'log', started_at: '2026-12-24T01:00:00Z', finished_at: '2026-12-24T01:00:01Z', workflow: 'staging_D_testo',
    workflow_version: '1', selection: { to_read: 0 }, outcomes: [] }).json;
  check('log: the register and its name, without the outcomes it was made from', [l.name, l.log.scritti, 'outcomes' in l], ['attiweb_testi_20261224T010000Z.json', 0, false]);
  check('an unknown stage stops the run', /not a step/.test(thrown(() => runWith({ stage: 'altro' }))), true);
}

console.log('');
if (failures === 0) {
  console.log(`ALL PASS (${checks} checks)`);
  process.exit(0);
} else {
  console.log(`${failures} of ${checks} checks FAILED`);
  process.exit(1);
}

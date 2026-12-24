#!/usr/bin/env node
/**
 * Executable acceptance for code-nodes/news-group.js: which records of workstream B tell the
 * same fact (docs/pilota/B_RAGGRUPPAMENTO.md, sections 3, 5 and 6; section 8, point 1, lists
 * what this file must cover), the copies kept equal to news-identity.js, news-fact.js and
 * news-collect.js, what the grouping adds on top of news-fact.js (owner choice 3(b)), and the
 * n8n adapter evaluated from the exact committed file with stubbed $input/$json. Every URL,
 * place and text is invented (DEC-109, DEC-031 point 4); the hosts are the sources of
 * CONTRATTI.md section 7 B, with invented paths. T-B-R1-nn name the cases.
 *
 * Run:  node tests/test_news_group.js   (exit 0 and "ALL PASS" required)
 */

'use strict';

const path = require('path');
const fs = require('fs');
const FILE = path.join(__dirname, '..', 'code-nodes', 'news-group.js');
const g = require(FILE);
const identity = require(path.join(__dirname, '..', 'code-nodes', 'news-identity.js'));
const collect = require(path.join(__dirname, '..', 'code-nodes', 'news-collect.js'));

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

/* ----- invented records and schede ------------------------------------------ */

const READ = {
  faro: { page: 'cdn.ilfaroonline.it', url: (s) => `https://www.ilfaroonline.it/2026/11/${s}/` },
  abit: { page: 'abitarearoma.it', url: (s) => `https://www.abitarearoma.it/${s}/` },
  quest: { page: 'questure.poliziadistato.it', url: (s) => `https://questure.poliziadistato.it/it/Roma/articolo/${s}` },
  cara: { page: 'carabinieri.it', url: (s) => `https://www.carabinieri.it/comunicati/${s}` },
};

/** A raw record as news-parse.js writes it. `published` null means the source gives no time. */
function raw(src, slug, published, retrieved, inizio) {
  const r = READ[src];
  return {
    source_id: r.page,
    page: `originali/notizie_${r.page}_${inizio || '20261111T080000Z'}_1.${src === 'faro' || src === 'abit' ? 'xml' : 'html'}`,
    retrieved_at: retrieved || '2026-11-11T08:00:05.000Z',
    url: r.url(slug),
    title: 'Titolo inventato',
    published_at_utc: published,
    categories: [],
    agency: false,
  };
}

const rec = (src, slug, published, retrieved, inizio, index) =>
  g.prepareRecord(raw(src, slug, published, retrieved, inizio), inizio || '20261111T080000Z', index || 0);

const BASE = { ambito: 'cronaca', tipo: 'furto', data_fatto: null, luoghi: [], nel_comune: true, dettagli: [], persone: false, fatto_minore: false,
  fa_nomi: false, aggiornamento: null, sintesi: 'Un fatto inventato.' };

/** The schede of a record, through the same check the flow uses. */
function schede(record, list) {
  const res = g.checkSchede({ schede: list.map((s) => Object.assign({}, BASE, s)) }, record);
  if (!res.ok) throw new Error(`test scheda out of form: ${res.motivo}`);
  return res.schede.map((s) => g.withRecord(s, record, res.schede.length));
}
const one = (record, s) => schede(record, [s])[0];

const NOW = '2026-11-15T10:00:00.000Z';
const VIA = (t) => ({ testo: t, livello: 'via' });
const Q = (t) => ({ testo: t, livello: 'quartiere' });
const ETA = (v) => ({ genere: 'eta', valore: v });
const PERS = (v) => ({ genere: 'persone', valore: v });
const OGG = (v) => ({ genere: 'oggetto', valore: v });

/* ----- T-B-R1-01 the copies ---------------------------------------------------- */

console.log('T-B-R1-01 the copies stay byte-equal to their sources');
/** The text of a top-level function or constant of a source file. */
function chunk(text, name) {
  const fn = text.indexOf(`\nfunction ${name}(`);
  if (fn >= 0) return text.slice(fn + 1, text.indexOf('\n}\n', fn) + 2);
  const line = new RegExp(`^const ${name} = .*$`, 'm').exec(text);
  return line ? line[0] : null;
}
const OWN = fs.readFileSync(FILE, 'utf8');
const ID_SRC = fs.readFileSync(path.join(__dirname, '..', 'code-nodes', 'news-identity.js'), 'utf8');
const FACT_SRC = fs.readFileSync(path.join(__dirname, '..', 'code-nodes', 'news-fact.js'), 'utf8');
for (const name of ['TRACKING_PARAM', 'PATH_ENCODE', 'LONE_SURROGATE', 'formEncode', 'formDecode', 'canonicalUrl']) {
  check(`T-B-R1-01 ${name} is the text of news-identity.js`, chunk(OWN, name) !== null && chunk(OWN, name) === chunk(ID_SRC, name), true);
}
for (const name of ['ISO_INSTANT', 'validInstant', 'ISO_DAY', 'validDay', 'ROME_DAY', 'romeDay']) {
  check(`T-B-R1-01 ${name} is the text of news-fact.js`, chunk(OWN, name) !== null && chunk(OWN, name) === chunk(FACT_SRC, name), true);
}
check('T-B-R1-01 the channels are those of SOURCES in news-collect.js', g.SOURCE_CHANNELS,
  Object.fromEntries(collect.SOURCES.map((s) => [s.source_id, s.channel])));
check('T-B-R1-01 the canonical URL of a record matches news-identity.js',
  g.canonicalUrl('https://WWW.ilfaroonline.it/2026/11/x/?utm_source=a'), identity.canonicalUrl('https://WWW.ilfaroonline.it/2026/11/x/?utm_source=a'));

/* ----- T-B-R1-02 preparation --------------------------------------------------- */

console.log('T-B-R1-02 step 1, preparation');
const I0 = '20261111T080000Z';
{
  const r = rec('faro', 'furto-inventato', '2026-11-11T07:00:00.000Z');
  check('T-B-R1-02 a record of Il Faro Online takes source_id from its URL', r.source_id, 'ilfaroonline.it');
  check('T-B-R1-02 …and the channel from the source read', r.source_channel, 'news_press');
  check('T-B-R1-02 …and the canonical URL as its id', r.record_id, 'https://ilfaroonline.it/2026/11/furto-inventato');
  check('T-B-R1-02 …and the source read stays in page', r.page.startsWith('originali/notizie_cdn.ilfaroonline.it_'), true);
  check('T-B-R1-02 …and the day of Rome', [r.giorno, r.giorno_da_retrieved, r.stato], ['2026-11-11', false, 'pronto']);
  check('T-B-R1-02 preparing a prepared record gives the same', g.prepareRecord(r, r.inizio, r.index), r);
  const c = rec('cara', 'arresto-inventato', '2026-11-11T07:00:00.000Z');
  check('T-B-R1-02 the Carabinieri: www goes, official channel', [c.source_id, c.source_channel], ['carabinieri.it', 'news_official']);
  const q = rec('quest', 'riepilogo-inventato', null);
  check('T-B-R1-02 a record without a time takes the day of retrieved_at', [q.giorno, q.giorno_da_retrieved], ['2026-11-11', true]);

  const other = Object.assign(raw('faro', 'x', '2026-11-11T07:00:00.000Z'), { url: 'https://altrosito.it/x/' });
  check('T-B-R1-02 a URL of another host stops the record', g.prepareRecord(other, I0, 0).motivo, 'host_diverso');
  const bare = Object.assign(raw('faro', 'x', '2026-11-11T07:00:00.000Z'), { url: 'https://it/x/' });
  check('T-B-R1-02 …a one-label host too', g.prepareRecord(bare, I0, 0).motivo, 'host_diverso');
  const sub = Object.assign(raw('abit', 'x', '2026-11-11T07:00:00.000Z'), { url: 'https://foto.abitarearoma.it/x/' });
  check('T-B-R1-02 a subdomain of the source read is the same source', g.prepareRecord(sub, I0, 0).source_id, 'foto.abitarearoma.it');
  const noPage = Object.assign(raw('faro', 'x', '2026-11-11T07:00:00.000Z'), { page: undefined });
  check('T-B-R1-02 a record without its page stops', g.prepareRecord(noPage, I0, 0).motivo, 'pagina_mancante');
  const unknown = Object.assign(raw('faro', 'x', '2026-11-11T07:00:00.000Z'), { page: 'originali/notizie_ilmessaggero.it_20261111T080000Z_1.xml' });
  check('T-B-R1-02 a record read from a host that is not a source stops', g.prepareRecord(unknown, I0, 0).motivo, 'fonte_sconosciuta');
  const chan = Object.assign(raw('faro', 'x', '2026-11-11T07:00:00.000Z'), { source_channel: 'news_official' });
  check('T-B-R1-02 a source_channel other than its source\'s stops', g.prepareRecord(chan, I0, 0).motivo, 'canale_diverso');
  const d = g.prepareRecord(raw('quest', 'x', '2026-11-09'), I0, 0);
  check('T-B-QG-04 a source that gives the day alone: that is its day, and not the one it was read in', [d.stato, d.giorno, d.giorno_da_retrieved, d.published_at_utc], ['pronto', '2026-11-09', false, '2026-11-09']);
  check('T-B-QG-04 a day that does not exist stops', g.prepareRecord(raw('quest', 'x', '2026-02-30'), I0, 0).motivo, 'data_illeggibile');
  check('T-B-R1-02 a date that does not read stops', g.prepareRecord(raw('faro', 'x', '2026-02-30T07:00:00Z'), I0, 0).motivo, 'data_illeggibile');
  check('T-B-R1-02 …no time and no retrieved_at too', g.prepareRecord(Object.assign(raw('quest', 'x', null), { retrieved_at: null }), I0, 0).motivo,
    'data_illeggibile');
  check('T-B-R1-02 a URL that does not read stops', g.prepareRecord(Object.assign(raw('faro', 'x', null), { url: 'ftp://x' }), I0, 0).motivo,
    'url_illeggibile');
  check('T-B-R1-02 a records file is named notizie_righe_<inizio>.json', thrown(() => g.prepareFile({ name: 'notizie_x.json', records: [] })),
    'not a records file: notizie_x.json');
  check('T-B-R1-02 prepareFile keeps the reading order', g.prepareFile({ name: 'notizie_righe_20261111T080000Z.json',
    records: [raw('faro', 'a', null), raw('abit', 'b', null)] }).map((x) => [x.inizio, x.index]), [['20261111T080000Z', 0], ['20261111T080000Z', 1]]);
  check('T-B-R1-02 a page of another run stops the record', g.prepareRecord(raw('faro', 'x', null, null, '20261111T090000Z'), I0, 0).motivo,
    'pagina_di_altra_corsa');
  const files = [
    { name: 'notizie_righe_20261111T080000Z.json', records: [raw('faro', 'a', null), raw('abit', 'b', null)] },
    { name: 'notizie_righe_20261111T090000Z.json', records: [Object.assign(raw('faro', 'a', null, null, '20261111T090000Z'),
      { url: 'https://www.ilfaroonline.it/2026/11/a/?utm_source=feed' })] },
  ];
  const all = g.prepareFiles(files);
  check('T-B-R1-02 a record id already prepared in the pending files stops the later record', all.map((x) => [x.stato, x.motivo || null]),
    [['pronto', null], ['pronto', null], ['fermo', 'record_ripetuto']]);
  check('T-B-R1-02 …naming the first one', all[2].primo, { inizio: '20261111T080000Z', index: 0 });
  check('T-B-R1-02 …and preparing the files again gives the same', g.prepareFiles([{ name: files[0].name, records: all.slice(0, 2) },
    { name: files[1].name, records: all.slice(2) }]), all);
  const reversed = g.prepareFiles(files.slice().reverse());
  check('T-B-R1-02 …whatever the order of the list of files: the same records, in reading order', reversed, all);
  const bad = g.prepareRecord(null, I0, 3);
  check('T-B-R1-02 a record that is not an object stops, and preparing it again gives the same', [bad.motivo, g.prepareRecord(bad, I0, 3)],
    ['record_illeggibile', bad]);
  check('T-B-R1-02 a missing list of files fails', thrown(() => g.prepareFiles(undefined)), 'files_missing');
  check('T-B-R1-02 …an empty one is no work', g.prepareFiles([]), []);
}

/* ----- T-B-R1-03 days of Rome ------------------------------------------------------ */

console.log('T-B-R1-03 days of Rome, across the change of hour');
check('T-B-R1-03 summer time: 22:30 UTC is the next day in Rome', g.romeDay('2026-10-24T22:30:00Z'), '2026-10-25');
check('T-B-R1-03 winter time: 23:30 UTC is the next day in Rome', g.romeDay('2026-10-25T23:30:00Z'), '2026-10-26');
check('T-B-R1-03 winter time: 22:30 UTC is still the same day', g.romeDay('2026-10-25T22:30:00Z'), '2026-10-25');
/* ----- T-B-R1-04 the check of the schede ------------------------------------------- */

console.log('T-B-R1-04 step 2, the check of the model\'s schede');
{
  const r = rec('quest', 'riepilogo', '2026-11-11T07:00:00Z');
  const ok = (s) => g.checkSchede({ schede: [Object.assign({}, BASE, s)] }, r);
  check('T-B-R1-04 a scheda in form passes, with its place n', [ok({}).ok, ok({}).schede[0].n], [true, 1]);
  check('T-B-R1-04 a tipo out of the list is out of form', ok({ tipo: 'scippo' }).motivo, 'scheda_1:tipo');
  check('T-B-R1-04 an impossible date is out of form', ok({ data_fatto: '2026-02-30' }).motivo, 'scheda_1:data_fatto');
  check('T-B-R1-04 a fact after the day of its record is out of form', ok({ data_fatto: '2026-11-12' }).motivo, 'scheda_1:data_fatto');
  check('T-B-R1-04 a record without schede is out of form', g.checkSchede({ schede: [] }, r), { ok: false, motivo: 'nessuna_scheda' });
  check('T-B-R1-04 an answer that is not an object of schede is out of form', g.checkSchede([BASE], r), { ok: false, motivo: 'forma' });
  check('T-B-R1-04 a field the scheda does not have (a name) is out of form', ok({ nome: 'X' }).motivo, 'scheda_1:campo_sconosciuto:nome');
  check('T-B-R1-04 a missing fa_nomi is out of form, never a no', g.checkSchede({ schede: [Object.assign({}, BASE, { fa_nomi: undefined })] }, r).motivo,
    'scheda_1:fa_nomi');
  check('T-B-R1-04 a fa_nomi that is not a yes or a no is out of form', ok({ fa_nomi: 'no' }).motivo, 'scheda_1:fa_nomi');
  check('T-B-R1-04 «due» as a number of people is out of form', ok({ dettagli: [{ genere: 'persone', valore: 'due' }] }).motivo, 'scheda_1:dettagli');
  check('T-B-R1-04 «2 persone» too', ok({ dettagli: [{ genere: 'persone', valore: '2 persone' }] }).motivo, 'scheda_1:dettagli');
  check('T-B-R1-04 an age as an integer passes', ok({ dettagli: [ETA(70)] }).ok, true);
  check('T-B-R1-04 an update on a scheda that is not cronaca is out of form',
    ok({ ambito: 'non_cronaca', tipo: null, tema: 'nessuno', aggiornamento: 'sentenza' }).motivo, 'scheda_1:aggiornamento');
  check('T-B-R1-04 an update out of the list is out of form', ok({ aggiornamento: 'appello' }).motivo, 'scheda_1:aggiornamento');
  check('T-B-R1-04 a sintesi of two lines is out of form', ok({ sintesi: 'riga\nriga' }).motivo, 'scheda_1:sintesi');
  check('T-B-R1-04 …so is one split by a Unicode line or paragraph separator', [ok({ sintesi: 'riga\u2028riga' }).motivo, ok({ sintesi: 'riga\u2029riga' }).motivo], ['scheda_1:sintesi', 'scheda_1:sintesi']);
  check('T-B-R1-04 a place without a known level is out of form', ok({ luoghi: [{ testo: 'x', livello: 'zona' }] }).motivo, 'scheda_1:luoghi');
  check('T-B-R1-04 non_cronaca has no tipo', ok({ ambito: 'non_cronaca', tipo: 'furto' }).motivo, 'scheda_1:tipo');
  check('T-B-R1-04 a record not prepared is refused', thrown(() => g.checkSchede({ schede: [BASE] }, { stato: 'fermo' })), 'record_not_prepared');
  const two = schede(r, [{}, { tipo: 'rapina' }]);
  check('T-B-R1-04 schede carry the record id and their place', two.map((s) => s.scheda_id),
    [`${r.record_id}#1`, `${r.record_id}#2`]);
}

/* ----- T-B-R1-23 texts without letters and closed answers ------------------------- */

console.log('T-B-R1-23 texts without letters, closed answers, no names in the signals');
{
  const r = rec('faro', 'a', '2026-11-10T07:00:00Z');
  const ok = (x) => g.checkSchede({ schede: [Object.assign({}, BASE, x)] }, r);
  check('T-B-R1-23 a place made of punctuation is out of form', [ok({ luoghi: [VIA('?')] }).motivo, ok({ luoghi: [VIA('...')] }).motivo],
    ['scheda_1:luoghi', 'scheda_1:luoghi']);
  check('T-B-R1-23 a detail made of punctuation is out of form', [ok({ dettagli: [OGG('—')] }).motivo, ok({ dettagli: [{ genere: 'mezzo', valore: '-' }] }).motivo],
    ['scheda_1:dettagli', 'scheda_1:dettagli']);
  check('T-B-R1-23 names cannot enter through persone or case_status', [ok({ persone: ['Nome Inventato'] }).motivo, ok({ case_status: 'Nome Inventato' }).motivo,
    ok({ persone: true, case_status: null }).ok], ['scheda_1:persone', 'scheda_1:case_status', true]);
  check('T-B-R1-23 until the filter fixes its values, any case_status is out of form', [ok({ case_status: 'arrestato' }).motivo, ok({ case_status: 'rossi' }).motivo],
    ['scheda_1:case_status', 'scheda_1:case_status']);
  check('T-B-R1-23 a field outside the form of the answer is out of form', g.checkSchede({ schede: [BASE], nota: 'x' }, r).motivo, 'forma');
}

/* ----- T-B-R1-25 the copies that are not functions -------------------------------- */

console.log('T-B-R1-25 what the file reads from the other nodes and documents');
{
  const parse = require(path.join(__dirname, '..', 'code-nodes', 'news-parse.js'));
  const feed = '<rss version="2.0"><channel><item><title>Titolo inventato</title><link>https://www.ilfaroonline.it/2026/11/11/inventato/</link>' +
    '<pubDate>Wed, 11 Nov 2026 07:00:00 +0000</pubDate></item></channel></rss>';
  const out = parse.newRecords({ files: [{ name: 'notizie_cdn.ilfaroonline.it_20261111T080000Z_1.xml', body: feed }], seen: [], retrieved_at: '2026-11-11T08:00:05.000Z' });
  const prepared = g.prepareFile({ name: 'notizie_righe_20261111T080000Z.json', records: out.records });
  check('T-B-R1-25 a record as news-parse.js writes it is prepared', prepared.map((x) => [x.stato, x.source_channel, x.source_id]),
    [['pronto', 'news_press', 'ilfaroonline.it']]);
  for (const u of ['https://www.carabinieri.it/x', 'https://questure.poliziadistato.it/it/Roma/articolo/y', 'https://WWW.AbitareARoma.it:443/z?utm_source=a']) {
    const page = /carabinieri/.test(u) ? 'carabinieri.it' : /questure/.test(u) ? 'questure.poliziadistato.it' : 'abitarearoma.it';
    const r = g.prepareRecord({ url: u, page: `originali/notizie_${page}_20261111T080000Z_1.html`, published_at_utc: '2026-11-11T07:00:00Z' }, '20261111T080000Z', 0);
    check(`T-B-R1-25 source_id is sourceIdFromUrl of news-identity.js (${page})`, r.source_id, identity.sourceIdFromUrl(u));
  }
  const md = fs.readFileSync(path.join(__dirname, '..', 'tools', 'cronaca-prova', 'ISTRUZIONI_CHIUSE.md'), 'utf8');
  const tipo = /"tipo": "([^"]+)"/.exec(md.replace(/\s*\n\s*/g, ''))[1].split('|');
  check('T-B-R1-25 TIPI is the list of ISTRUZIONI_CHIUSE.md', g.TIPI, tipo);
}

/* ----- T-B-R1-22 the n8n adapter ------------------------------------------------------- */

console.log('T-B-R1-22 n8n adapter, from the exact committed file');
const SRC = fs.readFileSync(FILE, 'utf8');
/** Runs the committed file as the n8n Code node does, on one item. */
function adapter(json) {
  const item = { json };
  const out = new Function('$input', '$json', 'require', 'module', SRC)({ item }, json, require, { exports: {} });
  return { item, out };
}
{
  const r = rec('quest', 'a', '2026-11-10T07:00:00Z');
  const { item, out } = adapter({ stage: 'lease', corsa: { chiave: 'corsa' }, execution_id: 1, now: '2026-11-11T08:00:00Z', other: 'kept' });
  check('T-B-R1-22 the adapter returns the item, keeping its other fields', [out === item, item.json.presa.libera, item.json.other], [true, true, 'kept']);
  const row = adapter({ stage: 'answer', answer: { ok: true, inviata: true, risposta: { schede: [BASE] }, uso: null }, record: r, execution_id: 1, now: 'x' }).out.json;
  check('T-B-R1-22 an answer becomes one row, and nothing else', [row.chiave, row.stato, JSON.parse(row.risposta).schede], [`schede:${r.record_id}`, 'risposta', [BASE]]);
  const bad = adapter({ stage: 'answer', answer: { ok: true, inviata: true, risposta: { schede: [] }, uso: null }, record: r, execution_id: 1, now: 'x' }).out.json;
  check('T-B-R1-22 an answer out of form keeps its motive, and is not saved', [bad.stato, bad.motivo, bad.risposta], ['mancata', 'nessuna_scheda', '']);
  const prep = adapter({ stage: 'prepare', files: [{ name: 'notizie_righe_20261111T080000Z.json', records: [raw('faro', 'x', null)] }], rows: [], tetto_usd: 1, cartella: 'C' }).item;
  check('T-B-R1-22 the prepare stage', prep.json.records.map((x) => x.source_id), ['ilfaroonline.it']);
  check('T-B-R1-22 a prepare item without files fails', thrown(() => adapter({ stage: 'prepare', rows: [], tetto_usd: 1 })), 'files_missing');
  check('T-B-R1-22 an unknown stage fails', thrown(() => adapter({ stage: 'altro' })), 'stage_unknown: altro');
}

/* ===== steps 3 and 4: comparisons, candidates, the check of a judgment ===== */

/* ----- facts and judgments for the steps after the first two --------------------- */

/** A table of facts, each opened by the given scheda: written here, not by the code under test. */
function open(table, s, stato) {
  const inDoubt = stato === 'in_dubbio';
  return table.concat([{ content_id: g.factId(s), aperto_il: NOW, stato: stato || 'aperto', regola: 'esercizio',
    schede: [Object.assign({}, s, { ruolo: 'apre' })], dubbio: inDoubt ? { candidati: [], motivi: [{ content_id: null, motivo: 'nomi' }] } : null,
    quality: { review_flags: inDoubt ? ['duplicate_doubt'] : [], requires_review: inDoubt } }]);
}
function join(table, s, id, ruolo) {
  return table.map((f) => (f.content_id === id ? Object.assign({}, f, { schede: f.schede.concat([Object.assign({}, s, { ruolo: ruolo || 'stesso_fatto' })]) }) : f));
}

/** A judgment: `verdicts` by content_id, a proof built from the first shown scheda. */
function judge(lista, verdicts) {
  return g.checkGiudizio({ giudizi: lista.candidati.map((c) => {
    const v = verdicts[c.content_id] || { verdetto: 'diverso' };
    if (v.verdetto !== 'stesso') return { content_id: c.content_id, verdetto: v.verdetto };
    return { content_id: c.content_id, verdetto: 'stesso', prove: { scheda_id: v.scheda_id || c.mostrate[0].scheda_id, luogo: v.luogo,
      dettagli: v.dettagli || [] } };
  }) }, lista);
}

/* ----- T-B-R1-03 the window across the change of hour ----------------------------- */

console.log('T-B-R1-03 the window across the change of hour');
{
  // Seven days of Rome apart across the October change, one hour less in UTC.
  const a = one(rec('faro', 'a', '2026-10-21T22:30:00Z'), {}); // 22 October in Rome
  const b = one(rec('abit', 'b', '2026-10-28T23:30:00Z'), {}); // 29 October in Rome
  const c = one(rec('abit', 'c', '2026-10-29T23:30:00Z'), {}); // 30 October in Rome
  check('T-B-R1-03 the window counts days of Rome, not hours', [a.giorno, b.giorno, g.dateWindow(a, b).any, g.dateWindow(a, c).any],
    ['2026-10-22', '2026-10-29', true, false]);
}


/* ----- T-B-R1-05 families ------------------------------------------------------------ */

console.log('T-B-R1-05 families of tipo');
check('T-B-R1-05 the families use only the values of tipo', Object.values(g.FAMIGLIE).flat().every((t) => g.TIPI.includes(t)), true);
check('T-B-R1-05 every tipo but altro is in a family', g.TIPI.filter((t) => t !== 'altro').every((t) => Object.values(g.FAMIGLIE).some((f) => f.includes(t))), true);
check('T-B-R1-05 furto, rapina and truffa are one family', [g.sameFamily('furto', 'rapina'), g.sameFamily('truffa', 'furto')], [true, true]);
check('T-B-R1-05 an arrest goes with the offence', [g.sameFamily('arresto', 'droga'), g.sameFamily('arresto', 'rapina')], [true, true]);
check('T-B-R1-05 a theft is not a fire', g.sameFamily('furto', 'incendio'), false);
check('T-B-R1-05 altro is only its own family', [g.sameFamily('altro', 'altro'), g.sameFamily('altro', 'furto')], [true, false]);

/* ----- T-B-R1-06 details and places ------------------------------------------------- */

console.log('T-B-R1-06 details equal by value, not by form');
{
  const r = rec('faro', 'a', '2026-11-11T07:00:00Z');
  const a = one(r, { luoghi: [VIA('Via dei Mandorli Finti')], dettagli: [ETA(70), OGG('Auto')] });
  const b = one(rec('abit', 'b', '2026-11-11T07:00:00Z'), { luoghi: [VIA('via dei mandorli finti.')], dettagli: [ETA(70), { genere: 'mezzo', valore: 'auto' }] });
  const c = one(rec('abit', 'c', '2026-11-11T07:00:00Z'), { luoghi: [VIA('Via dei Màndorli Finti')], dettagli: [{ genere: 'mezzo', valore: 'vettura' }] });
  check('T-B-R1-06 the same place, without case and punctuation', g.sharedPlaces(a, b, ['via']), ['via dei mandorli finti']);
  check('T-B-R1-06 …and without accents', g.sharedPlaces(a, c, ['via']), ['via dei mandorli finti']);
  check('T-B-R1-06 oggetto and mezzo are one kind; numbers as numbers', g.sharedDetails(a, b), ['eta:70', 'oggetto:auto']);
  check('T-B-R1-06 two words for one thing are not equal', g.sharedDetails(a, c), []);
  check('T-B-R1-06 things equal: the place counts one, each detail one', g.sameThings(a, b), 3);
  const q = one(rec('abit', 'd', '2026-11-11T07:00:00Z'), { luoghi: [Q('Quartiere Inventato')] });
  const q2 = one(rec('faro', 'e', '2026-11-11T07:00:00Z'), { luoghi: [Q('quartiere inventato')] });
  check('T-B-R1-06 a quarter is not a place the code compares', g.sameThings(q, q2), 0);
}

/* ----- T-B-R1-07 the date search ------------------------------------------------------- */

console.log('T-B-R1-07 the date search');
{
  const d = (src, slug, pub, s, ret) => one(rec(src, slug, pub, ret), s);
  const a = d('faro', 'a', '2026-11-11T07:00:00Z', { data_fatto: '2026-11-09' });
  check('T-B-R1-07 both days of the fact: at most 3 days', [g.dateWindow(a, d('abit', 'b', '2026-11-11T07:00:00Z', { data_fatto: '2026-11-06' })).any,
    g.dateWindow(a, d('abit', 'c', '2026-11-11T07:00:00Z', { data_fatto: '2026-11-05' })).any], [true, false]);
  const noDf = d('abit', 'e', '2026-11-16T07:00:00Z', {});
  check('T-B-R1-07 the day of the fact in one only: against the other\'s publication, 7 days', g.dateWindow(a, noDf).any, true);
  const late = d('quest', 'f', '2026-11-25T07:00:00Z', { data_fatto: '2026-11-10' });
  const press = d('faro', 'g', '2026-11-11T07:00:00Z', {});
  check('T-B-R1-07 a late release that gives the day of its fact finds the press', g.dateWindow(late, press).any, true);
  const upd = d('faro', 'h', '2026-11-13T07:00:00Z', { aggiornamento: 'convalida' });
  check('T-B-R1-07 the publication day of an update is not a day of the fact', g.dateWindow(upd, press).any, false);
  const r1 = d('quest', 'i', null, {}, '2026-11-12T08:00:00Z');
  check('T-B-R1-07 a day from retrieved_at is found, but not clean', g.dateWindow(r1, press), { any: true, clean: false });
}

/* ----- T-B-R1-08 the candidates --------------------------------------------------------- */

console.log('T-B-R1-08 candidates found by date, by place, and among all facts');
{
  const old = one(rec('faro', 'vecchio', '2026-06-01T07:00:00Z'), { data_fatto: '2026-05-31', luoghi: [VIA('Via Inventata')] });
  let t = open([], old);
  const byPlace = one(rec('abit', 'nuovo', '2026-11-11T07:00:00Z'), { data_fatto: '2026-11-10', luoghi: [VIA('via inventata')] });
  const l1 = g.candidates(byPlace, t);
  check('T-B-R1-08 the same place finds a fact months before', [l1.candidati.length, l1.candidati[0].trovato.luogo, l1.candidati[0].trovato.data], [1, true, false]);
  const fire = one(rec('abit', 'fuoco', '2026-11-11T07:00:00Z'), { tipo: 'incendio', luoghi: [VIA('via inventata')] });
  check('T-B-R1-08 …only within the family', g.candidates(fire, t).candidati.length, 0);
  const official = one(rec('quest', 'comunicato', '2026-11-11T07:00:00Z'), { tipo: 'rapina' });
  check('T-B-R1-08 a release without the day of its fact looks among all the facts of its family', g.candidates(official, t).candidati[0].trovato.tutti, true);
  const upd = one(rec('faro', 'sentenza', '2026-11-11T07:00:00Z'), { tipo: 'incendio', aggiornamento: 'sentenza' });
  check('T-B-R1-08 an update looks among all facts, of any family', g.candidates(upd, t).candidati.length, 1);
  const press = one(rec('faro', 'altro-furto', '2026-11-11T07:00:00Z'), {});
  check('T-B-R1-08 a press scheda far in time and place finds nothing', g.candidates(press, t).candidati.length, 0);

  // A fact without a date, opened by a release, is found both ways.
  const undated = one(rec('quest', 'senza-data', null, '2026-11-12T08:00:00Z'), { tipo: 'truffa' });
  t = open([], undated);
  const after = one(rec('abit', 'dopo', '2026-11-20T07:00:00Z'), { data_fatto: '2026-11-19' });
  check('T-B-R1-08 a later press scheda finds a fact without a date', g.candidates(after, t).candidati[0].trovato.senza_data, true);
  let t2 = open([], after);
  check('T-B-R1-08 …and the release finds the press scheda that came first', g.candidates(undated, t2).candidati.length, 1);

  check('T-B-R1-08 a fact opened by a press scheda without the day of its fact is not a fact without a date',
    [g.undatedFact(open([], one(rec('faro', 'stampa', '2026-11-11T07:00:00Z'), {}))[0]), g.undatedFact(t[0])], [false, true]);

  const two = schede(rec('quest', 'riepilogo', '2026-11-11T07:00:00Z'), [{ luoghi: [VIA('Via A')] }, { luoghi: [VIA('Via A')] }]);
  t2 = open([], two[0]);
  check('T-B-R1-08 two schede of one record are never the same fact', g.candidates(two[1], t2).candidati.length, 0);

  let t3 = open([], old);
  t3 = t3.map((f) => Object.assign({}, f, { stato: 'unito' }));
  check('T-B-R1-08 a merged fact is never a candidate', g.candidates(byPlace, t3).candidati.length, 0);
  const t4 = open([], old, 'in_dubbio');
  check('T-B-R1-08 a fact in doubt is', g.candidates(byPlace, t4).candidati.length, 1);
  check('T-B-R1-08 a scheda that is not cronaca has no candidates', thrown(() => g.candidates(Object.assign({}, byPlace, { ambito: 'non_cronaca' }), t)),
    'not_cronaca');
}

/* ----- T-B-R1-09 the cap of 10 ------------------------------------------------------- */

console.log('T-B-R1-09 the cap of 10 and the cut list');
{
  // Twelve facts of the days around, and an older one with the same street and the days in place.
  let t = [];
  for (let i = 0; i < 12; i += 1) {
    t = open(t, one(rec('abit', `vicino-${String(i).padStart(2, '0')}`, '2026-11-11T07:00:00Z'), { luoghi: [VIA(`Via ${i}`)] }));
  }
  const proof = one(rec('faro', 'con-prove', '2026-11-05T07:00:00Z'), { luoghi: [VIA('Via dei Pini Finti')], dettagli: [ETA(40)] });
  t = open(t, proof);
  const s = one(rec('quest', 'arrivo', '2026-11-11T09:00:00Z'), { data_fatto: '2026-11-05', luoghi: [VIA('Via dei Pini Finti')], dettagli: [ETA(40)] });
  const l = g.candidates(s, t);
  check('T-B-R1-09 at most 10 candidates', [l.candidati.length, l.esclusi], [10, 3]);
  check('T-B-R1-09 the fact that can be certain comes first', l.candidati[0].content_id, g.factId(proof));
  check('T-B-R1-09 …and nothing left out looks like the scheda: the list is not cut', l.tagliata, false);
}

/* ----- T-B-R1-10 the schede shown ------------------------------------------------------ */

console.log('T-B-R1-10 the model sees three schede of a fact');
{
  const opener = one(rec('quest', 'apre', '2026-11-10T07:00:00Z'), { luoghi: [VIA('Via X')] });
  let t = open([], opener);
  const id = g.factId(opener);
  const more = [
    one(rec('abit', 'b1', '2026-11-10T08:00:00Z'), { luoghi: [VIA('Via X')] }),
    one(rec('abit', 'b2', '2026-11-10T09:00:00Z'), { luoghi: [VIA('Via X')], dettagli: [ETA(30)] }),
    one(rec('faro', 'b3', '2026-11-10T10:00:00Z'), { luoghi: [VIA('Via X')], dettagli: [ETA(30), PERS(2)] }),
    one(rec('faro', 'b4', '2026-11-10T11:00:00Z'), {}),
  ];
  for (const s of more) t = join(t, s, id);
  const s = one(rec('abit', 'nuova', '2026-11-11T07:00:00Z'), { luoghi: [VIA('Via X')], dettagli: [ETA(30), PERS(2)] });
  const shown = g.candidates(s, t).candidati[0].mostrate.map((x) => x.scheda_id);
  check('T-B-R1-10 the opener and the two with more things equal', shown, [opener.scheda_id, more[2].scheda_id, more[1].scheda_id]);
}

/* ----- T-B-R1-11 the check of a judgment ------------------------------------------ */

console.log('T-B-R1-11 step 4, the check of the model\'s judgment');
{
  const a = one(rec('quest', 'a', '2026-11-10T07:00:00Z'), { luoghi: [VIA('Via X')] });
  const t = open([], a);
  const s = one(rec('abit', 'b', '2026-11-11T07:00:00Z'), { luoghi: [VIA('Via X')] });
  const l = g.candidates(s, t);
  const id = l.candidati[0].content_id;
  check('T-B-R1-11 a judgment for every candidate passes', g.checkGiudizio({ giudizi: [{ content_id: id, verdetto: 'diverso' }] }, l).ok, true);
  check('T-B-R1-11 a missing candidate is out of form', g.checkGiudizio({ giudizi: [] }, l), { ok: false, motivo: 'candidati' });
  check('T-B-R1-11 a fact that is not a candidate is out of form', g.checkGiudizio({ giudizi: [{ content_id: 'qn:roma:nws:x', verdetto: 'diverso' }] }, l).motivo,
    'candidati');
  check('T-B-R1-11 the same candidate twice is out of form', g.checkGiudizio({ giudizi: [{ content_id: id, verdetto: 'diverso' },
    { content_id: id, verdetto: 'diverso' }] }, l).motivo, 'candidati');
  check('T-B-R1-11 stesso without its proof is out of form', g.checkGiudizio({ giudizi: [{ content_id: id, verdetto: 'stesso' }] }, l).motivo, 'prove');
  check('T-B-R1-11 a verdict out of the list is out of form', g.checkGiudizio({ giudizi: [{ content_id: id, verdetto: 'simile' }] }, l).motivo, 'verdetto');
  check('T-B-R1-11 a detail of the proof out of form is out of form', g.checkGiudizio({ giudizi: [{ content_id: id, verdetto: 'stesso',
    prove: { scheda_id: a.scheda_id, luogo: 'Via X', dettagli: [{ genere: 'eta', valore: 'settanta' }] } }] }, l).motivo, 'prove');
}

/* ----- T-B-R1-27 texts without letters are never the same thing ------------------- */

console.log('T-B-R1-27 texts without letters are never the same thing; closed judgments');
{
  const r = rec('faro', 'a', '2026-11-10T07:00:00Z');
  const empty = Object.assign(one(r, {}), { luoghi: [VIA('?')], dettagli: [OGG('—')] });
  const empty2 = Object.assign(one(rec('abit', 'b', '2026-11-11T07:00:00Z'), {}), { luoghi: [VIA('...')], dettagli: [OGG('-')] });
  check('T-B-R1-27 two texts of punctuation are never the same place or detail', [g.sharedPlaces(empty, empty2, ['via']), g.sharedDetails(empty, empty2)], [[], []]);
  const t = open([], empty);
  const l = g.candidates(empty2, t);
  check('T-B-R1-27 a proof whose place is punctuation is out of form', g.checkGiudizio({ giudizi: l.candidati.map((c) => ({ content_id: c.content_id,
    verdetto: 'stesso', prove: { scheda_id: c.mostrate[0].scheda_id, luogo: '?', dettagli: [] } })) }, l).motivo, 'prove');
  const a = one(rec('quest', 'c', '2026-11-10T07:00:00Z'), { luoghi: [VIA('Via X')] });
  const ta = open([], a);
  const s2 = one(rec('abit', 'd', '2026-11-11T07:00:00Z'), { luoghi: [VIA('Via X')] });
  const l2 = g.candidates(s2, ta);
  check('T-B-R1-27 a field outside the form of a judgment is out of form', [g.checkGiudizio({ giudizi: [], nota: 'x' }, l2).motivo,
    g.checkGiudizio({ giudizi: [{ content_id: l2.candidati[0].content_id, verdetto: 'diverso', nota: 'x' }] }, l2).motivo], ['forma', 'forma']);
}

console.log('T-B-R1-01 the identity of a fact is the copy of news-identity.js');
for (const name of ['sha256', 'newsIdentity']) {
  check(`T-B-R1-01 ${name} is the text of news-identity.js`, chunk(OWN, name) !== null && chunk(OWN, name) === chunk(ID_SRC, name), true);
}
check('T-B-R1-01 the content_id of a fact is the one of news-identity.js', g.factId(one(rec('faro', 'x', '2026-11-11T07:00:00Z'), {})),
  identity.newsIdentity({ opening_url: 'https://www.ilfaroonline.it/2026/11/x/' }).content_id);

console.log('T-B-R1-32 the key of a list');
{
  const a = one(rec('quest', 'a', '2026-11-10T07:00:00Z'), { luoghi: [VIA('Via X')] });
  const t = open([], a);
  const s2 = one(rec('abit', 'b', '2026-11-11T07:00:00Z'), { luoghi: [VIA('Via X')] });
  const k = g.listKey(g.candidates(s2, t));
  check('T-B-R1-32 the same list has the same key', g.listKey(g.candidates(s2, t)), k);
  const t2 = join(t, one(rec('faro', 'c', '2026-11-10T09:00:00Z'), { luoghi: [VIA('Via X')] }), t[0].content_id);
  check('T-B-R1-32 a candidate whose shown schede changed has another key', g.listKey(g.candidates(s2, t2)) !== k, true);
}

/* ----- T-B-R1-24 more of section 8, point 1: the candidates ----------------------- */

console.log('T-B-R1-24 more of section 8, point 1: the candidates');
{
  let t = [];
  const far = one(rec('faro', 'lontano', '2026-11-01T07:00:00Z'), {});
  const near = one(rec('abit', 'vicino', '2026-11-10T07:00:00Z'), {});
  t = open(open(t, far), near);
  const s = one(rec('faro', 'oggi', '2026-11-08T07:00:00Z'), {});
  check('T-B-R1-24 at equal things, the nearest by date first', g.candidates(s, t).candidati.map((c) => c.content_id), [g.factId(near), g.factId(far)]);
  let many = [];
  for (let d = 1; d <= 12; d += 1) many = open(many, one(rec('abit', `giorno-${d}`, `2026-11-${String(d).padStart(2, '0')}T07:00:00Z`), {}));
  const mid = one(rec('faro', 'meta', '2026-11-08T07:00:00Z'), {});
  const lm = g.candidates(mid, many);
  check('T-B-R1-24 over the cap, the facts of the nearest days stay in the list', [lm.esclusi,
    many.filter((f) => !lm.candidati.some((c) => c.content_id === f.content_id)).map((f) => f.schede[0].giorno)], [2, ['2026-11-01', '2026-11-02']]);
}

/* ----- T-B-R1-26 a judgment in the adapter --------------------------------------- */

console.log('T-B-R1-26 the row of a judgment, from the n8n adapter');
{
  const a = one(rec('quest', 'a', '2026-11-10T07:00:00Z'), { luoghi: [VIA('Via X')] });
  const t = open([], a);
  const l = g.candidates(one(rec('abit', 'b', '2026-11-11T07:00:00Z'), { luoghi: [VIA('Via X')] }), t);
  const row = (risposta) => adapter({ stage: 'answer', answer: { ok: true, inviata: true, risposta, uso: null }, scheda_id: 'x#1', lista: l, lista_key: g.listKey(l),
    execution_id: 1, now: 'x' }).out.json;
  const good = row({ giudizi: [{ content_id: l.candidati[0].content_id, verdetto: 'diverso' }] });
  check('T-B-R1-26 the judgment is saved with the list it answers', [good.stato, good.record_id, good.lista === g.listKey(l)], ['risposta', 'x#1', true]);
  check('T-B-R1-26 a judgment without every candidate is missed', [row({ giudizi: [] }).stato, row({ giudizi: [] }).motivo], ['mancata', 'candidati']);
}

/* ===== step 5, a run, publication ===== */

const factNode = require(path.join(__dirname, '..', 'code-nodes', 'news-fact.js'));

console.log('T-B-R1-31 the facts written by hand in these tests are those the code writes');
{
  const s = one(rec('quest', 'a', '2026-11-10T07:00:00Z'), {});
  check('T-B-R1-31 an open fact', open([], s), g.applyDecision([], s, { azione: 'apri', stato: 'aperto', motivi: [] }, NOW, 'esercizio'));
  check('T-B-R1-31 a fact in doubt', open([], s, 'in_dubbio'), g.applyDecision([], s, { azione: 'apri', stato: 'in_dubbio',
    motivi: [{ content_id: null, motivo: 'nomi' }] }, NOW, 'esercizio'));
  const t = open([], s);
  const s2 = one(rec('abit', 'b', '2026-11-11T07:00:00Z'), {});
  check('T-B-R1-31 a scheda that joins', join(t, s2, t[0].content_id), g.applyDecision(t, s2, { azione: 'unisci', content_id: t[0].content_id,
    ruolo: 'stesso_fatto', motivi: [] }, NOW, 'esercizio'));
}

/* ----- T-B-R1-12 certain: the invented example of section 5 ---------------------- */

console.log('T-B-R1-12 certain, the example of section 5');
{
  const release = rec('quest', 'due-interventi', '2026-11-10T09:00:00Z');
  const [fire, car] = schede(release, [
    { tipo: 'incendio', data_fatto: '2026-11-09', luoghi: [VIA('via dei Mandorli Finti')], dettagli: [PERS(2), ETA(70)] },
    { tipo: 'furto', data_fatto: '2026-11-09', dettagli: [OGG('auto')] },
  ]);
  let t = open([], fire);
  t = open(t, car);
  const press = one(rec('abit', 'incendio-garage', '2026-11-11T07:00:00Z'),
    { tipo: 'incendio', luoghi: [VIA('Via dei Mandorli Finti')], dettagli: [PERS(2), ETA(70)] });
  const l = g.candidates(press, t);
  const id = g.factId(fire);
  const d = g.decide(press, l, judge(l, { [id]: { verdetto: 'stesso', luogo: 'via dei Mandorli Finti', dettagli: [PERS(2), ETA(70)] } }), t, 'esercizio');
  check('T-B-R1-12 the press scheda joins the fact of scheda 1', d, { azione: 'unisci', content_id: id, ruolo: 'stesso_fatto', motivi: [] });
  check('T-B-R1-12 the fact keeps the id of the release, with -f1', id, `${identity.newsIdentity({ opening_url: release.url, fact_index: 1 }).content_id}`);
  check('T-B-R1-12 …which ends in -f1', id.endsWith('-f1'), true);
  t = g.applyDecision(t, press, d, '2026-11-11T08:00:00Z', 'esercizio');
  const f = t.find((x) => x.content_id === id);
  check('T-B-R1-12 the fact has two sources, roles apre and stesso_fatto', f.schede.map((x) => x.ruolo), ['apre', 'stesso_fatto']);
  check('T-B-R1-12 aperto_il does not change when a scheda joins', f.aperto_il, NOW);
  const res = factNode.factSources(g.factRecords(f));
  check('T-B-R1-12 news-fact.js reads the records of the fact as they are', [res.categoria, res.capofila.source_id], ['ufficiale', 'questure.poliziadistato.it']);
  const solo = one(rec('faro', 'solo', '2026-11-11T07:00:00Z'), {});
  check('T-B-R1-12 a record of one fact has no -f', g.factId(solo).endsWith('-f1'), false);
}

/* ----- T-B-R1-13 proofs that do not hold, the two rules ------------------------- */

console.log('T-B-R1-13 proofs that do not hold, and the comparison rule');
{
  const a = one(rec('faro', 'a', '2026-11-10T07:00:00Z'), { luoghi: [VIA('Via X'), Q('Quartiere Y')], dettagli: [ETA(30), PERS(1)] });
  const t = open([], a);
  const id = g.factId(a);
  const s = one(rec('abit', 'b', '2026-11-11T07:00:00Z'), { luoghi: [VIA('Via X'), Q('Quartiere Y')], dettagli: [ETA(30), PERS(1)] });
  const l = g.candidates(s, t);
  const dec = (v, rule) => g.decide(s, l, judge(l, { [id]: Object.assign({ verdetto: 'stesso' }, v) }), t, rule || 'esercizio');
  const each = (v) => [dec(v), dec(v, 'confronto')].map((d) => d.stato || d.azione);
  check('T-B-R1-13 place and two details: certain with either rule', each({ luogo: 'Via X', dettagli: [ETA(30), PERS(1)] }), ['unisci', 'unisci']);
  check('T-B-R1-13 a cited detail that is not there: doubt, prove', dec({ luogo: 'Via X', dettagli: [ETA(30), PERS(1), ETA(31)] }).motivi,
    [{ content_id: id, motivo: 'prove' }]);
  check('T-B-R1-13 a cited place that is not there: doubt', dec({ luogo: 'Via Z', dettagli: [ETA(30), PERS(1)] }).stato, 'in_dubbio');
  check('T-B-R1-13 a cited scheda the model did not see: doubt', dec({ scheda_id: 'https://x.it/y#1', luogo: 'Via X', dettagli: [ETA(30), PERS(1)] }).stato,
    'in_dubbio');
  check('T-B-R1-13 the comparison rule wants two details, and the same one twice counts once', [[ETA(30)], [ETA(30), ETA(30)]].map((dettagli) => dec({ luogo: 'Via X', dettagli }, 'confronto').stato), ['in_dubbio', 'in_dubbio']);
  check('T-B-R1-13 no place at all is never certain, with either rule', each({ luogo: null, dettagli: [ETA(30), PERS(1)] }), ['in_dubbio', 'in_dubbio']);
  check('T-B-R1-13 forse is a doubt', g.decide(s, l, judge(l, { [id]: { verdetto: 'forse' } }), t, 'esercizio').motivi, [{ content_id: id, motivo: 'forse' }]);
  check('T-B-R1-13 diverso opens a fact of its own', g.decide(s, l, judge(l, {}), t, 'esercizio'), { azione: 'apri', stato: 'aperto', motivi: [] });
  check('T-B-R1-13 an unknown rule is refused', thrown(() => g.decide(s, l, judge(l, {}), t, 'larga')), 'regola_unknown');
}

/* ----- T-B-R4-01, 02 the rules of DEC-055 ------------------------------------------- */

console.log('T-B-R4-01 DEC-055, question 1: the same quarter, type and dates are enough');
{
  /** What the rule in use does with an article of the 11th that the model finds the same as one of the 10th. */
  const meets = (luogo, livello, x = {}, rule = 'esercizio') => {
    const a = one(rec('faro', 'a', '2026-11-10T07:00:00Z'), Object.assign({ luoghi: [{ testo: luogo, livello }] }, x.prima));
    const t = open([], a);
    const s = one(rec('abit', 'b', x.uscito || '2026-11-11T07:00:00Z'), Object.assign({ luoghi: [{ testo: x.luogo || luogo, livello }] }, x.scheda));
    const l = g.candidates(s, t);
    const d = l.candidati.length ? g.decide(s, l, judge(l, { [g.factId(a)]: { verdetto: 'stesso', luogo, dettagli: x.dettagli || [] } }), t, rule) : { stato: 'fuori' };
    return d.stato || d.azione;
  };
  check('T-B-R4-01 a quarter, with no detail: one fact; a doubt with the rule of before', [meets('Borgata Finta', 'quartiere'), meets('Borgata Finta', 'quartiere', {}, 'confronto')], ['unisci', 'in_dubbio']);
  check('T-B-R4-01 a street or a place are more than a quarter', [meets('Via X', 'via'), meets('Parco Finto', 'luogo')], ['unisci', 'unisci']);
  check('T-B-R4-01 a place of another level is no quarter', meets('Borgata Finta', 'altro'), 'in_dubbio');
  check('T-B-R4-01 another quarter, another type, a cited detail that is not there: never', [meets('Borgata Finta', 'quartiere', { luogo: 'Borgata Seconda' }), meets('Borgata Finta', 'quartiere', { scheda: { tipo: 'incendio' } }),
    meets('Borgata Finta', 'quartiere', { dettagli: [ETA(30)] })], ['in_dubbio', 'fuori', 'in_dubbio']);
  check('T-B-R4-01 …nor when the days are out of place', meets('Borgata Finta', 'quartiere', { uscito: '2026-11-25T07:00:00Z' }), 'fuori');
  check('T-B-R4-01 the city is no quarter, whatever the level says', ['Roma', 'Roma Capitale', 'Comune di Roma', 'la Capitale'].flatMap((x) => [meets(x, 'quartiere'), meets(x, 'luogo')]), Array(8).fill('in_dubbio'));
  const WIDE = ['periferia est', 'Quadrante nord-est della Capitale', 'litorale romano', 'Municipio X', 'X Municipio', 'zona nord', 'Roma nord', 'Roma sud', 'Roma est', 'Roma Ovest', 'Roma centro', 'centro', 'centro città', 'centro di Roma',
    'area nord di Roma', 'zona sud-est della Capitale', 'tutta Roma', 'Provincia di Roma', 'Castelli Romani', 'hinterland romano', 'Lazio', 'Città metropolitana di Roma',
    'pieno centro', 'in pieno centro', 'nel centro di Roma', 'nel pieno centro della Capitale', 'Roma e provincia', 'Agro romano'];
  check('T-B-R4-01 …nor is a wide area of it, also when the level says a place', WIDE.filter((x) => meets(x, 'quartiere') !== 'in_dubbio' || meets(x, 'luogo') !== 'in_dubbio'), []);
  check('T-B-R4-01 …but a quarter whose name begins alike is one, the historic centre too (PROVISIONAL)', ['Zona Finta', 'Romanina Finta', 'Centro Finto', 'Centroborgo', 'Pieno Finto', 'Agro Finto', 'Roma Finta', 'centro storico'].filter((x) => meets(x, 'quartiere') !== 'unisci'), []);
  check('T-B-R4-01 …and so is a street, whatever its name', ['Via Provincia Finta', 'Quadrante Finto', 'Centro'].filter((x) => meets(x, 'via') !== 'unisci'), []);
  check('T-B-R4-01 the ages of the two are all different: a doubt, one the same is enough', [[[30], [31]], [[30, 40], [40, 50]], [[30], []], [[], [31]]].map(([a, b]) => meets('Borgata Finta', 'quartiere', { prima: { dettagli: a.map(ETA) }, scheda: { dettagli: b.map(ETA) } })), ['in_dubbio', 'unisci', 'unisci', 'unisci']);
  const two = { prima: { dettagli: [ETA(30), PERS(1), OGG('bicicletta')] }, scheda: { dettagli: [ETA(31), PERS(1), OGG('bicicletta')] }, dettagli: [PERS(1), OGG('bicicletta')] };
  check('T-B-R4-01 …the comparison keeps the rule of before', [meets('Via X', 'via', two), meets('Via X', 'via', two, 'confronto')], ['in_dubbio', 'unisci']);
}

console.log('T-B-R4-05 DEC-055, question 1: a chain of articles, each near the one before, does not carry a fact away from its days');
{
  /** The third scheda, on day `giorno`, that the model finds the same as the second of the fact. */
  const third = (giorno, x = {}) => {
    const at = (d) => `2026-11-${d}T07:00:00Z`;
    const a = one(rec('faro', 'a', at('10')), { luoghi: [Q('Borgata Finta')] });
    const b = one(rec('abit', 'b', at('12')), { luoghi: [Q('Borgata Finta')] });
    const id = g.factId(a);
    const t = join(open([], a), b, id);
    const s = one(rec('faro', 'c', at(giorno)), { luoghi: [Q('Borgata Finta')], ...x.scheda });
    const l = g.candidates(s, t);
    const d = g.decide(s, l, judge(l, { [id]: { verdetto: 'stesso', scheda_id: b.scheda_id, luogo: 'Borgata Finta' } }), t, 'esercizio');
    return [d.stato || d.azione, d.motivi.map((m) => m.motivo)];
  };
  check('T-B-R4-05 near the second and far from the one that opened the fact: a doubt', [third('17'), third('19')], [['unisci', []], ['in_dubbio', ['prove']]]);
  check('T-B-R4-05 …but for an update, which comes later by its nature', third('25', { scheda: { aggiornamento: 'convalida', data_fatto: '2026-11-19' } })[0], 'unisci');
}

console.log('T-B-R4-08 DEC-055, question 1: the ages of a fact are those of all its schede, not of the one that opened it');
{
  const at = (d) => `2026-11-${d}T07:00:00Z`;
  const [a, b] = [one(rec('faro', 'a', at('10')), { luoghi: [Q('Borgata Finta')], dettagli: [ETA(30)] }), one(rec('abit', 'b', at('11')), { luoghi: [Q('Borgata Finta')], dettagli: [ETA(50)] })];
  const id = g.factId(a);
  const third = (eta) => {
    const s = one(rec('faro', 'c', at('12')), { luoghi: [Q('Borgata Finta')], dettagli: [ETA(eta)] });
    const t = join(open([], a), b, id);
    const l = g.candidates(s, t);
    const d = g.decide(s, l, judge(l, { [id]: { verdetto: 'stesso', luogo: 'Borgata Finta' } }), t, 'esercizio');
    return d.stato || d.azione;
  };
  check('T-B-R4-08 the age of the first, the age of the second alone, the age of none', [third(30), third(50), third(70)], ['unisci', 'unisci', 'in_dubbio']);
}

console.log('T-B-R4-02 DEC-055, question 2: over ten, in doubt only for a fact left out that looks like the scheda');
{
  const near = (x) => { let t = []; for (let i = 0; i < 10; i += 1) t = open(t, one(rec('abit', `vicino-${i}`, '2026-11-11T07:00:00Z'), { luoghi: [VIA('Via Comune'), VIA(`Via ${i}`)], dettagli: [ETA(20 + i)] })); return open(t, x); };
  /** The list of a scheda with the ten facts above and one more, which stays out for its place in the order. */
  const cut = (mine, other, who = 'faro', at = '2026-11-11T09:00:00Z') => {
    const out = one(rec(other.official ? 'quest' : 'abit', 'escluso', other.at || '2026-11-09T07:00:00Z', other.read), other.scheda || {});
    const s = one(rec(who, 'arriva', at), Object.assign({ luoghi: [VIA('Via Comune')] }, mine, { luoghi: [VIA('Via Comune')].concat(mine.luoghi || []) }));
    const t = near(out);
    const l = g.candidates(s, t);
    if (l.candidati.some((c) => c.content_id === g.factId(out))) throw new Error('not left out');
    return [l.esclusi, l.tagliata, g.decide(s, l, judge(l, {}), t, 'esercizio').stato];
  };
  const DOUBT = [1, true, 'in_dubbio'];
  const OPEN = [1, false, 'aperto'];
  check('T-B-R4-02 the same quarter, or a place of any level', [cut({ luoghi: [Q('Borgata Finta')] }, { scheda: { luoghi: [Q('Borgata Finta')] } }),
    cut({ luoghi: [{ testo: 'Municipio X', livello: 'altro' }] }, { scheda: { luoghi: [{ testo: 'municipio x', livello: 'altro' }] } })], [DOUBT, DOUBT]);
  check('T-B-R4-02 the same detail', cut({ dettagli: [ETA(70)] }, { scheda: { dettagli: [ETA(70)] } }), DOUBT);
  // The same place, or the same detail, may be in any scheda of the fact, not in the one that opened it alone.
  const later = (mine, second) => {
    const out = one(rec('abit', 'escluso', '2026-11-09T07:00:00Z'), {});
    const t = join(near(out), one(rec('faro', 'escluso-2', '2026-11-09T09:00:00Z'), second), g.factId(out));
    const s = one(rec('faro', 'arriva', '2026-11-11T09:00:00Z'), { ...mine, luoghi: [VIA('Via Comune')].concat(mine.luoghi || []) });
    const l = g.candidates(s, t);
    return [l.esclusi, l.tagliata];
  };
  check('T-B-R4-02 …also when only the second scheda of the fact has it', [later({ luoghi: [Q('Borgata Finta')] }, { luoghi: [Q('Borgata Finta')] }), later({ dettagli: [ETA(70)] }, { dettagli: [ETA(70)] }), later({ dettagli: [ETA(70)] }, { dettagli: [ETA(71)] })],
    [[1, true], [1, true], [1, false]]);
  check('T-B-R4-02 nothing the same: a fact of its own', [cut({}, {}), cut({ luoghi: [Q('Borgata Finta')], dettagli: [ETA(70)] }, { scheda: { luoghi: [Q('Borgata Seconda')], dettagli: [ETA(71)] } })], [OPEN, OPEN]);
  check('T-B-R4-02 …and Rome is nothing the same', ['Roma', 'Roma Capitale', 'la Capitale'].map((x) => cut({ luoghi: [{ testo: x, livello: 'altro' }] }, { scheda: { luoghi: [{ testo: x, livello: 'altro' }] } })), Array(3).fill(OPEN));
  check('T-B-R4-02 a release without the day of its fact, or an official fact without one, are as the others', [cut({}, {}, 'quest'), cut({}, { official: true, at: null, read: '2026-11-10T08:00:00Z' })], [OPEN, OPEN]);
  check('T-B-R4-02 an update that finds nothing is in doubt all the same, for its own motive', cut({ aggiornamento: 'processo' }, {}), [1, false, 'in_dubbio']);
}

console.log('T-B-R4-06 the name of an office of police, Carabinieri, Vigili del fuoco… is not the place of the fact');
{
  const office = (testo, luogo, livello = 'quartiere', letto = {}) => g.officePlaces([{ luoghi: [{ testo: luogo, livello }] }], { titolo: 'Un titolo inventato', testo, ...letto }).length === 1;
  const wrong = (expected, list) => list.filter(([testo, luogo, livello]) => office(testo, luogo, livello) !== expected).map((x) => x[0]);
  check('T-B-R4-06 said only as the name of an office', wrong(true, [
    ['Gli agenti del commissariato Prati hanno arrestato un uomo.', 'Prati'], ['Commissariato di P.S. Lido Finto: due denunce', 'Lido Finto'],
    ['I Carabinieri della Stazione di Roma Borgata Finta hanno fermato due persone', 'Roma Borgata Finta'], ['I Carabinieri della Stazione di Roma Borgata Finta hanno fermato due persone', 'Borgata Finta'],
    ['I Carabinieri della Stazione Borgata Finta hanno fermato due persone', 'Roma Borgata Finta'], ['i militari delle Stazioni di Prati, Ostia e Borgata Finta', 'Prati'], ['i militari delle Stazioni di Prati, Ostia e Borgata Finta', 'Borgata Finta'],
    ['i Carabinieri del Nucleo Radiomobile e della Compagnia Roma Eur', 'Eur'], ['la Guardia di Finanza della Compagnia di Ostia', 'Ostia'], ['le Fiamme Gialle di Ostia', 'Ostia'], ['gli agenti del III Distretto Borgata Finta', 'Borgata Finta'],
    ['la Polizia Locale del IX Gruppo Eur ha chiuso un locale', 'EUR'], ['i vigili del fuoco del distaccamento di Ostia', 'Ostia'], ['i Carabinieri di Ostia', 'Ostia'], ['portato nella caserma di via dei Mandorli Finti', 'via dei Mandorli Finti', 'via'],
    ['gli agenti del posto di polizia dell’ospedale Finto', 'ospedale Finto', 'luogo'], ['Indaga il commissariato Prati', 'commissariato Prati', 'luogo'], ['gli uomini della Compagnia di Borgata Finta', 'Borgata Finta'],
    ['Gli agenti del commissariato “Prati” hanno arrestato un uomo', 'Prati'], ['gli agenti del commissariato "Borgata Finta"', 'Borgata Finta'], ['gli agenti del commissariato di «Prati»', 'Prati'],
    ['i militari delle Stazioni di “Prati”, “Ostia” e “Borgata Finta”', 'Ostia'], ['i militari delle Stazioni di “Prati” e “Borgata Finta”', 'Borgata Finta'],
    ['i Carabinieri della Compagnia Roma – Borgata Finta', 'Borgata Finta'], ['i Carabinieri della Stazione di Roma — Borgata Finta', 'Roma Borgata Finta']]), []);
  check('T-B-R4-06 anywhere else in the text, it is a place', wrong(false, [
    ['i Carabinieri della Stazione di Ostia hanno fermato in via dei Mandorli Finti a Ostia due uomini', 'Ostia'], ['Ostia, due arresti dei Carabinieri della Stazione di Ostia', 'Ostia'],
    ['Un uomo è stato portato all’ospedale di Ostia', 'Ostia'], ['lite con gli agenti dell’ospedale Finto', 'ospedale Finto', 'luogo'], ['Rapina alla stazione di Trastevere', 'Trastevere'], ['Rapina alla stazione Termini', 'stazione Termini', 'luogo'],
    ['controlli dei Carabinieri nella stazione di Trastevere', 'Trastevere'], ['fermato dai carabinieri all’Aventino', 'Aventino'], ['fermato dai Carabinieri. Ostia, notte di paura', 'Ostia'], ['la polizia è a Ostia', 'Ostia'],
    ['l’ex caserma di via dei Mandorli Finti', 'via dei Mandorli Finti', 'via'], ['le strisce gialle di via dei Mandorli Finti', 'via dei Mandorli Finti', 'via'], ['il distretto del Gazometro si accende', 'Gazometro'],
    ['la compagnia teatrale di Ostia', 'Ostia'], ['i Carabinieri della Stazione di Prati, Ostia in lutto', 'Ostia'],
    ['gli agenti del commissariato Prati, Ostia in lutto', 'Ostia'], ['due arresti della Polizia, Ostia ringrazia', 'Ostia'], ['controlli della Polizia, stazione Trastevere chiusa', 'Trastevere'], ['i Carabinieri della Compagnia Nord', 'Roma nord'],
    ['due arresti dei Carabinieri – Ostia ringrazia', 'Ostia'], ['gli agenti del commissariato Prati – Ostia in lutto', 'Ostia'], ['«Un grazie ai Carabinieri» Ostia ringrazia', 'Ostia']]), []);
  check('T-B-R4-06 …and so is a railway station, where the Polizia Ferroviaria works', wrong(false, [
    ['gli agenti della Polizia Ferroviaria della stazione Tiburtina', 'Tiburtina'], ['gli agenti della polizia ferroviaria della stazione Tiburtina', 'stazione Tiburtina', 'luogo'], ['gli agenti della Polfer della stazione Tiburtina', 'Tiburtina'],
    ['i poliziotti del posto Polfer di Tiburtina', 'Tiburtina']]), []);
  check('T-B-R4-06 …and the office itself, when the fact was in front of it, near it or against it', wrong(false, [
    ['Lite davanti alla Stazione dei Carabinieri di Ostia', 'Ostia'], ['Lite davanti al commissariato Prati', 'Prati'], ['Lite davanti al commissariato “Prati”', 'commissariato Prati', 'luogo'], ['Molotov contro la caserma di via dei Mandorli Finti', 'via dei Mandorli Finti', 'via'],
    ['Sassi contro il Comando della Compagnia Carabinieri di Ostia', 'Ostia'], ['un incendio di fronte alla Questura di Ostia', 'Ostia'], ['Rissa nei pressi del distaccamento dei vigili del fuoco di Ostia', 'Ostia'],
    ['Lite davanti alla tenenza della Guardia di Finanza di Ostia', 'Ostia'], ['davanti al posto di polizia dell’ospedale Finto', 'ospedale Finto', 'luogo'], ['Rissa davanti al Distretto X Borgata Finta', 'Borgata Finta'],
    ['Lite davanti a una caserma delle Fiamme Gialle di Ostia', 'Ostia'], ['Sassi contro il Comando Provinciale dei Carabinieri di Ostia', 'Ostia']]), []);
  check('T-B-R4-06 …with its number, or another word that says which office it is', wrong(false, [
    ['Rissa davanti al III Distretto di Polizia di Prati', 'Prati'], ['Rissa davanti al III Distretto Prati', 'Prati'], ['Rissa davanti al Distretto X di Polizia di Prati', 'Prati'], ['Rissa di fronte al 3° Distretto di Polizia di Prati', 'Prati'],
    ['Rissa di fronte al 3º Distretto Prati', 'Prati'], ['Sassi contro il IX Gruppo della Polizia Locale di Ostia', 'Ostia'], ['Rissa nei pressi del terzo distretto di polizia di Prati', 'Prati'], ['Lite davanti alla locale stazione dei Carabinieri di Ostia', 'Ostia'],
    ['Sassi contro la nuova caserma di via dei Mandorli Finti', 'via dei Mandorli Finti', 'via'], ['Lite davanti al vicino commissariato Prati', 'Prati']]), []);
  check('T-B-R4-06 …and the number alone does not say that the fact was there', wrong(true, [
    ['gli agenti del III Distretto di Polizia di Prati', 'Prati'], ['calci contro gli agenti del III Distretto di Polizia di Prati', 'Prati'], ['portato al III Distretto di Polizia di Prati', 'Prati'], ['gli agenti del 3º Distretto Prati', 'Prati'],
    ['Lite davanti a un distretto, 10 Carabinieri di Ostia feriti', 'Ostia'], ['Lite davanti a un locale, commissariato di Ostia sul posto', 'Ostia'], ['i Carabinieri della locale stazione di Ostia', 'Ostia']]), []);
  check('T-B-R4-06 …but not its people, nor an office where someone is taken', wrong(true, [
    ['si è scagliato contro i Carabinieri della Stazione di Ostia', 'Ostia'], ['la lite è finita davanti agli agenti del commissariato Prati', 'Prati'], ['la lite è finita davanti ai Carabinieri della Stazione di Ostia', 'Ostia'], ['calci contro gli uomini della Compagnia di Ostia', 'Ostia'],
    ['portato presso la Stazione dei Carabinieri di Ostia', 'Ostia'], ['Un uomo è stato portato all’interno del commissariato Prati', 'Prati'], ['fermato davanti a casa e portato in caserma dai militari della Stazione di Ostia', 'Ostia'],
    ['Dopo l’incontro la Questura di Ostia ha chiuso un locale', 'Ostia']]), []);
  check('T-B-R4-06 …in the title or in a section too; a place of level altro stays; one that is not in the text is not of an office', [office('I Carabinieri della Stazione di Ostia', 'Ostia', 'quartiere', { titolo: 'Furto a Ostia' }),
    office('I Carabinieri della Stazione di Ostia', 'Ostia', 'quartiere', { sezioni: ['Ostia'] }), office('I Carabinieri della Stazione di Ostia', 'Ostia', 'altro'), office('I Carabinieri della Stazione di Ostia', 'Prati')], [false, false, false, false]);

  const of = (luoghi, sintesi = 'Un fatto inventato.') => one({ ...rec('quest', 'uff', '2026-11-11T07:00:00Z'), luoghi_di_ufficio: ['roma borgata finta'] }, { luoghi, sintesi });
  const aside = of([Q('Roma Borgata Finta'), VIA('Via X')]);
  check('T-B-R4-06 it is kept aside, and the other places stay', [aside.luoghi, aside.luoghi_di_ufficio], [[VIA('Via X')], ['Roma Borgata Finta']]);
  check('T-B-R4-06 …a scheda without one does not say it', 'luoghi_di_ufficio' in of([VIA('Via X')]), false);
  check('T-B-R4-06 …and the same words at level altro stay where they stop the fact', of([{ testo: 'Roma Borgata Finta', livello: 'altro' }]).luoghi.length, 1);
  check('T-B-R4-06 …and a synthesis that names it is to be read again', [of([Q('Roma Borgata Finta')], 'Un furto a Borgata Finta.').sintesi_da_rivedere, aside.sintesi_da_rivedere], [['luogo_di_ufficio'], []]);
  const [mine, theirs] = ['faro', 'abit'].map((src, i) => one({ ...rec(src, `u${i}`, '2026-11-11T07:00:00Z'), luoghi_di_ufficio: ['borgata finta'] }, { luoghi: [Q('Borgata Finta')] }));
  const t = open([], mine);
  const l = g.candidates(theirs, t);
  check('T-B-R4-06 two facts of the same office are never joined by its name', g.decide(theirs, l, judge(l, { [g.factId(mine)]: { verdetto: 'stesso', luogo: 'Borgata Finta' } }), t, 'esercizio').motivi.map((x) => x.motivo), ['prove']);
}

/* ----- T-B-R1-14 days from retrieved_at ------------------------------------------- */

console.log('T-B-R1-14 dates only from retrieved_at are never certain');
{
  const a = one(rec('faro', 'a', '2026-11-11T07:00:00Z'), { luoghi: [VIA('Via X')], dettagli: [ETA(30), PERS(1)] });
  const t = open([], a);
  const id = g.factId(a);
  const s = one(rec('quest', 'b', null, '2026-11-12T08:00:00Z'), { luoghi: [VIA('Via X')], dettagli: [ETA(30), PERS(1)] });
  const l = g.candidates(s, t);
  check('T-B-R1-14 a scheda whose days come from retrieved_at goes in doubt',
    g.decide(s, l, judge(l, { [id]: { verdetto: 'stesso', luogo: 'Via X', dettagli: [ETA(30), PERS(1)] } }), t, 'esercizio').motivi,
    [{ content_id: id, motivo: 'prove' }]);
  const s2 = one(rec('quest', 'c', null, '2026-11-12T08:00:00Z'), { data_fatto: '2026-11-10', luoghi: [VIA('Via X')], dettagli: [ETA(30), PERS(1)] });
  const l2 = g.candidates(s2, t);
  check('T-B-R1-14 …unless it gives the day of its fact and the window holds on it',
    g.decide(s2, l2, judge(l2, { [id]: { verdetto: 'stesso', luogo: 'Via X', dettagli: [ETA(30), PERS(1)] } }), t, 'esercizio').azione, 'unisci');
}

/* ----- T-B-R1-15 names (owner choice 6) ----------------------------------------- */

console.log('T-B-R1-15 the names of the sixth choice');
{
  const proof = { verdetto: 'stesso', luogo: 'Via X', dettagli: [ETA(30), PERS(1)] };
  const S = { luoghi: [VIA('Via X')], dettagli: [ETA(30), PERS(1)] };
  const run = (factNames, mineNames, extraNames, upd) => {
    const a = one(rec('faro', 'a', '2026-11-10T07:00:00Z'), Object.assign({}, S, { fa_nomi: factNames }));
    let t = open([], a);
    const id = g.factId(a);
    if (extraNames !== undefined) t = join(t, one(rec('faro', 'a2', '2026-11-10T09:00:00Z'), Object.assign({}, S, { fa_nomi: extraNames })), id);
    const s = one(rec('abit', 'b', '2026-11-11T07:00:00Z'), Object.assign({}, S, { fa_nomi: mineNames }, upd ? { aggiornamento: 'convalida', data_fatto: '2026-11-10' } : {}));
    const l = g.candidates(s, t);
    return g.decide(s, l, judge(l, { [id]: Object.assign({ scheda_id: a.scheda_id }, proof) }), t, 'esercizio');
  };
  check('T-B-R1-15 names in both: doubt, nomi', run(true, true).motivi.map((m) => m.motivo), ['nomi']);
  check('T-B-R1-15 names in one only: certain', [run(true, false).azione, run(false, true).azione], ['unisci', 'unisci']);
  check('T-B-R1-15 names in a scheda of the fact the model does not cite: doubt', run(false, true, true).motivi.map((m) => m.motivo), ['nomi']);
  check('T-B-R1-15 an update with names, to a fact with names: doubt', run(true, true, undefined, true).motivi.map((m) => m.motivo), ['nomi']);
}

/* ----- T-B-R1-16 bridges ----------------------------------------------------------- */

console.log('T-B-R1-16 a bridge never merges two facts alone');
{
  const S = { luoghi: [VIA('Via X')], dettagli: [ETA(30), PERS(1)] };
  const proof = { verdetto: 'stesso', luogo: 'Via X', dettagli: [ETA(30), PERS(1)] };
  const a = one(rec('faro', 'a', '2026-11-10T07:00:00Z'), Object.assign({ fa_nomi: true }, S));
  const b = one(rec('abit', 'b', '2026-11-10T08:00:00Z'), Object.assign({ fa_nomi: true }, S));
  let t = open([], a);
  t = open(t, b, 'in_dubbio'); // in doubt for the names
  const [ia, ib] = [g.factId(a), g.factId(b)];
  const release = one(rec('quest', 'c', '2026-11-11T07:00:00Z'), Object.assign({ data_fatto: '2026-11-10' }, S));
  const l = g.candidates(release, t);
  const both = g.decide(release, l, judge(l, { [ia]: proof, [ib]: proof }), t, 'esercizio');
  check('T-B-R1-16 certain with two facts, one in doubt for the names: doubt, certa twice', both.motivi.map((m) => m.motivo), ['certa', 'certa']);
  const mixed = g.decide(release, l, judge(l, { [ia]: proof, [ib]: { verdetto: 'forse' } }), t, 'esercizio');
  check('T-B-R1-16 certain with one, forse with another: doubt', [mixed.stato, mixed.motivi.map((m) => m.motivo).sort()], ['in_dubbio', ['certa', 'forse']]);
  const t2 = g.applyDecision(t, release, mixed, NOW, 'esercizio');
  const f = t2[t2.length - 1];
  check('T-B-R1-16 the scheda in doubt opens its fact with the candidates and the signals of the events',
    [f.stato, f.dubbio.candidati.length, f.quality], ['in_dubbio', 2, { review_flags: ['duplicate_doubt'], requires_review: true }]);
  check('T-B-R1-16 the candidates go on: the dubious scheda touches no other fact', t2.slice(0, 2).map((x) => x.schede.length), [1, 1]);
}

/* ----- T-B-R1-17 updates --------------------------------------------------------- */

console.log('T-B-R1-17 updates');
{
  const S = { luoghi: [VIA('Via X')], dettagli: [ETA(30), PERS(1)] };
  const proof = { verdetto: 'stesso', luogo: 'Via X', dettagli: [ETA(30), PERS(1)] };
  const a = one(rec('faro', 'a', '2026-03-10T07:00:00Z'), Object.assign({ tipo: 'rapina', data_fatto: '2026-03-09' }, S));
  const t = open([], a);
  const id = g.factId(a);
  const upd = one(rec('abit', 'sentenza', '2026-11-11T07:00:00Z'), Object.assign({ tipo: 'rapina', aggiornamento: 'sentenza' }, S));
  const l = g.candidates(upd, t);
  check('T-B-R1-17 an update attaches to its fact months after, as aggiornamento', g.decide(upd, l, judge(l, { [id]: proof }), t, 'esercizio'),
    { azione: 'unisci', content_id: id, ruolo: 'aggiornamento', motivi: [] });
  const other = one(rec('abit', 'sentenza-altra', '2026-11-11T07:00:00Z'), Object.assign({ tipo: 'droga', aggiornamento: 'sentenza' }, S));
  const lo = g.candidates(other, t);
  check('T-B-R1-17 an update of another family is a candidate, never certain', [lo.candidati.length,
    g.decide(other, lo, judge(lo, { [id]: proof }), t, 'esercizio').stato], [1, 'in_dubbio']);
  const fire = one(rec('abit', 'sentenza-fuoco', '2026-11-11T07:00:00Z'), { tipo: 'incendio', aggiornamento: 'sentenza' });
  const lf = g.candidates(fire, t);
  check('T-B-R1-17 an update that does not find its fact opens it in doubt', g.decide(fire, lf, judge(lf, {}), t, 'esercizio'),
    { azione: 'apri', stato: 'in_dubbio', motivi: [{ content_id: null, motivo: 'aggiornamento_senza_fatto' }] });
  check('T-B-R1-17 …also with no candidate at all', g.decide(fire, g.candidates(fire, []), null, [], 'esercizio').motivi[0].motivo, 'aggiornamento_senza_fatto');
  const dated = one(rec('abit', 'convalida', '2026-11-11T07:00:00Z'), Object.assign({ tipo: 'rapina', aggiornamento: 'convalida', data_fatto: '2026-11-01' }, S));
  const ld = g.candidates(dated, t);
  check('T-B-R1-17 an update that gives the day of its fact counts the window', g.decide(dated, ld, judge(ld, { [id]: proof }), t, 'esercizio').stato, 'in_dubbio');
  // The cited scheda comes after the update: not in place.
  const later = one(rec('faro', 'dopo', '2026-11-20T07:00:00Z'), Object.assign({ tipo: 'rapina' }, S));
  const tl = open([], later);
  const early = one(rec('abit', 'prima', '2026-11-11T07:00:00Z'), Object.assign({ tipo: 'rapina', aggiornamento: 'indagini' }, S));
  const le = g.candidates(early, tl);
  check('T-B-R1-17 an update before its cited scheda is not in place', g.decide(early, le, judge(le, { [g.factId(later)]: proof }), tl, 'esercizio').stato,
    'in_dubbio');
  // The cited scheda is an update without the day of its fact.
  const tu = open([], one(rec('faro', 'agg-vecchio', '2026-10-01T07:00:00Z'), Object.assign({ tipo: 'rapina', aggiornamento: 'convalida' }, S)));
  check('T-B-R1-17 a cited update without the day of its fact is never in place', g.datesInPlace(upd, tu[0].schede[0]), false);
}

/* ----- T-B-R1-18 releases without the day of the fact ---------------------------- */

console.log('T-B-R1-18 releases without the day of the fact');
{
  const S = { luoghi: [VIA('Via X')], dettagli: [ETA(30), PERS(1)] };
  const proof = { verdetto: 'stesso', luogo: 'Via X', dettagli: [ETA(30), PERS(1)] };
  const a = one(rec('faro', 'a', '2026-10-01T07:00:00Z'), Object.assign({ data_fatto: '2026-09-30' }, S));
  const t = open([], a);
  const late = one(rec('quest', 'tardi', '2026-11-11T07:00:00Z'), S);
  const l = g.candidates(late, t);
  check('T-B-R1-18 a release without the day of its fact, more than 7 days after: found, but in doubt',
    [l.candidati.length, g.decide(late, l, judge(l, { [g.factId(a)]: proof }), t, 'esercizio').stato], [1, 'in_dubbio']);
  const near = one(rec('quest', 'vicino', '2026-10-03T07:00:00Z'), S);
  const ln = g.candidates(near, t);
  check('T-B-R1-18 …within 7 days of the day of the fact it is certain', g.decide(near, ln, judge(ln, { [g.factId(a)]: proof }), t, 'esercizio').azione, 'unisci');
}

/* ----- T-B-R1-19 a run: order, ids, resumption ---------------------------------- */

console.log('T-B-R1-19 a run: the reading order, stable ids, resumption');
{
  const F1 = '20261111T080000Z';
  const F2 = '20261111T090000Z';
  const S = { luoghi: [VIA('Via X')], dettagli: [ETA(30), PERS(1)] };
  const recs = [
    rec('abit', 'secondo', '2026-11-11T08:30:00Z', '2026-11-11T09:00:05Z', F2, 0),
    rec('quest', 'primo', '2026-11-11T07:30:00Z', '2026-11-11T08:00:05Z', F1, 0),
    rec('faro', 'terzo', '2026-11-11T08:40:00Z', '2026-11-11T09:00:05Z', F2, 1),
  ];
  const [r2, r1, r3] = recs;
  const answers = {
    [r1.record_id]: { risposta: { schede: [Object.assign({}, BASE, S, { data_fatto: '2026-11-10' }), Object.assign({}, BASE, { tipo: 'incendio' })] } },
    [r2.record_id]: { risposta: { schede: [Object.assign({}, BASE, S)] } },
    [r3.record_id]: { risposta: { schede: [Object.assign({}, BASE, { ambito: 'non_cronaca', tipo: null, tema: 'servizi_avvisi' })] } },
  };
  const first = g.placeAll({ records: recs, schede: { [r2.record_id]: answers[r2.record_id] }, giudizi: {}, facts: [], now: NOW, regola: 'esercizio' });
  check('T-B-R1-19 nothing takes its place before the first record without schede', [first.posti.length, first.facts.length], [0, 0]);
  check('T-B-R1-19 …the requests follow the reading order', first.richieste_schede, [r1.record_id, r3.record_id]);
  check('T-B-R1-19 …and the bookmark is the oldest file with pending work', first.segnalibro, F1);

  const second = g.placeAll({ records: recs, schede: answers, giudizi: {}, facts: [], now: NOW, regola: 'esercizio' });
  check('T-B-R1-19 the two facts of the first record open, then a judgment is asked for the second',
    [second.posti.map((p) => p.content_id), second.richiesta_giudizio.scheda_id],
    [[`${identity.newsIdentity({ opening_url: r1.url, fact_index: 1 }).content_id}`, `${identity.newsIdentity({ opening_url: r1.url, fact_index: 2 }).content_id}`],
      `${r2.record_id}#1`]);
  check('T-B-R1-19 …the bookmark moves to the file that waits', second.segnalibro, F2);

  const req = second.richiesta_giudizio;
  const fid = req.lista.candidati[0].content_id;
  const giudizi = { [req.scheda_id]: { lista: req.lista_key, risposta: { giudizi: [{ content_id: fid, verdetto: 'stesso',
    prove: { scheda_id: req.lista.candidati[0].mostrate[0].scheda_id, luogo: 'Via X', dettagli: [ETA(30), PERS(1)] } }] } } };
  const done = g.placeAll({ records: recs, schede: answers, giudizi, facts: second.facts, now: '2026-11-15T11:00:00Z', regola: 'esercizio' });
  check('T-B-R1-19 with the judgment saved the scheda joins its fact', done.posti.map((p) => [p.azione, p.content_id]), [['unisci', fid]]);
  check('T-B-R1-19 a scheda that is not cronaca takes no place and is not pending', [done.segnalibro, done.richieste_schede], [null, []]);

  const clean = g.placeAll({ records: recs, schede: answers, giudizi, facts: [], now: NOW, regola: 'esercizio' });
  check('T-B-R1-19 a run with every answer saved gives the same facts as the interrupted one',
    clean.facts, done.facts);
  const again = g.placeAll({ records: recs, schede: answers, giudizi, facts: done.facts, now: NOW, regola: 'esercizio' });
  check('T-B-R1-19 run again on the same records: no request, the same facts', [again.posti.length, again.richiesta_giudizio, JSON.stringify(again.facts) ===
    JSON.stringify(done.facts)], [0, null, true]);

  // A stopped record holds no one; restarted by hand it takes its place out of order.
  const stopped = g.placeAll({ records: recs, schede: Object.assign({}, answers, { [r1.record_id]: { fermo: true, motivo: 'schede_mancate' } }), giudizi: {},
    facts: [], now: NOW, regola: 'esercizio' });
  check('T-B-R1-19 a stopped record does not hold the others', [stopped.fermi.map((x) => x.motivo), stopped.posti.map((p) => p.scheda_id)],
    [['schede_mancate'], [`${r2.record_id}#1`]]);
  const restarted = Object.assign({}, r1, { ripartito: true });
  const back = g.placeAll({ records: [r2, restarted, r3], schede: answers, giudizi: {}, facts: stopped.facts, now: NOW, regola: 'esercizio' });
  const r2Fact = identity.newsIdentity({ opening_url: r2.url }).content_id;
  check('T-B-R1-19 restarted, it is asked about the fact a later record opened',
    [back.richiesta_giudizio.scheda_id, back.richiesta_giudizio.lista.candidati.map((c) => c.content_id)], [`${r1.record_id}#1`, [r2Fact]]);
  const rq = back.richiesta_giudizio;
  const joined = g.placeAll({ records: [r2, restarted, r3], schede: answers, giudizi: { [rq.scheda_id]: { lista: rq.lista_key, risposta: { giudizi: [
    { content_id: r2Fact, verdetto: 'stesso', prove: { scheda_id: `${r2.record_id}#1`, luogo: 'Via X', dettagli: [ETA(30), PERS(1)] } }] } } },
    facts: stopped.facts, now: NOW, regola: 'esercizio' });
  const kept = joined.facts.find((f) => f.content_id === r2Fact);
  check('T-B-R1-19 …joins it, and the fact keeps the id it was given by the later record',
    [kept.schede.map((t) => [t.scheda_id, t.ruolo]), joined.facts.some((f) => f.content_id === g.factId(back.richiesta_giudizio.scheda))],
    [[[`${r2.record_id}#1`, 'apre'], [`${r1.record_id}#1`, 'stesso_fatto']], false]);

  // A saved judgment counts only for the same list: a candidate whose shown schede changed asks again.
  const changed = second.facts.map((f) => (f.content_id === fid ? Object.assign({}, f, { schede: [...f.schede,
    Object.assign({}, f.schede[0], { scheda_id: 'https://altro.it/x#1', record_id: 'https://altro.it/x', ruolo: 'stesso_fatto' })] }) : f));
  const asked = g.placeAll({ records: recs, schede: answers, giudizi, facts: changed, now: NOW, regola: 'esercizio' });
  check('T-B-R1-19 a list whose shown schede changed is not the same list', [asked.posti.length, asked.richiesta_giudizio.scheda_id], [0, `${r2.record_id}#1`]);
  check('T-B-R1-19 a saved answer out of form is a fault, never placed', thrown(() => g.placeAll({ records: [r1], schede: { [r1.record_id]: { risposta: { schede: [] } } },
    giudizi: {}, facts: [], now: NOW, regola: 'esercizio' })), `saved_schede_invalid: ${r1.record_id} nessuna_scheda`);
  check('T-B-R1-19 an identity already given is never given again', thrown(() => g.applyDecision(done.facts, done.facts[0].schede[0],
    { azione: 'apri', stato: 'aperto', motivi: [] }, NOW, 'esercizio')), `content_id_taken: ${done.facts[0].content_id}`);
}

/* ----- T-B-R1-20 answers that do not come ---------------------------------------- */

console.log('T-B-R1-20 answers that do not come');
check('T-B-R1-20 the first two misses retry, the third stops', [g.missedAnswer(0).esito, g.missedAnswer(1).esito, g.missedAnswer(2)],
  ['riprova', 'riprova', { tentativi: 3, esito: 'ferma' }]);
check('T-B-R1-20 five misses in a row stop steps 2 and 4', [g.stepsHalted(4), g.stepsHalted(5)], [false, true]);
{
  const a = one(rec('faro', 'a', '2026-11-10T07:00:00Z'), { luoghi: [VIA('Via X')] });
  const t = open([], a);
  const s = one(rec('abit', 'b', '2026-11-11T07:00:00Z'), { luoghi: [VIA('Via X')] });
  const l = g.candidates(s, t);
  check('T-B-R1-20 a judgment missed three times sends the scheda in doubt', g.decide(s, l, { mancato: true }, t, 'esercizio').motivi,
    [{ content_id: g.factId(a), motivo: 'risposta' }]);
  const run = g.placeAll({ records: [rec('abit', 'b', '2026-11-11T07:00:00Z')], schede: { [s.record_id]: { risposta: { schede: [Object.assign({}, BASE, { luoghi: [VIA('Via X')] })] } } },
    giudizi: { [s.scheda_id]: { lista: g.listKey(l), mancato: true } }, facts: t, now: NOW, regola: 'esercizio' });
  check('T-B-R1-20 …also in a run', run.posti.map((p) => [p.stato, p.motivi[0].motivo]), [['in_dubbio', 'risposta']]);
}

/* ----- T-B-R1-21 on top of news-fact.js -------------------------------------------- */

console.log('T-B-R1-21 publication and the day\'s doubts (owner choice 3(b))');
{
  const a = one(rec('quest', 'a', '2026-11-10T07:00:00Z'), {});
  const t = open([], a);
  const pub = factNode.factSources(g.factRecords(t[0]));
  check('T-B-R1-21 an open official fact may be published', g.groupingAllows(t[0], pub), { pubblicabile: true, motivo: null });
  check('T-B-R1-21 a fact in doubt never', g.groupingAllows(Object.assign({}, t[0], { stato: 'in_dubbio' }), pub).motivo, 'in_dubbio');
  check('T-B-R1-21 a merged fact never', g.groupingAllows(Object.assign({}, t[0], { stato: 'unito' }), pub).motivo, 'unito');
  check('T-B-R1-21 a fact of the comparison rule never', g.groupingAllows(Object.assign({}, t[0], { regola: 'confronto' }), pub).motivo, 'regola_confronto');
  const press = open([], one(rec('faro', 'b', '2026-11-10T07:00:00Z'), {}));
  check('T-B-R1-21 a press fact of one source: what news-fact.js says', g.groupingAllows(press[0], factNode.factSources(g.factRecords(press[0]))).motivo, 'fonti');
  // T-B-SG (DEC-046, point 1): the threshold is news-fact.js's; the grouping only passes it on.
  const two = join(press, one(rec('abit', 'b2', '2026-11-10T08:00:00Z'), {}), press[0].content_id)[0];
  const say = (records) => g.groupingAllows(two, factNode.factSources(records));
  check('T-B-SG-09 two open outlets joined in one fact: below the threshold', say(g.factRecords(two)).motivo, 'fonti');
  check('T-B-SG-09 …with a closed outlet of a third publisher it may be published', say([...g.factRecords(two),
    { source_id: 'romatoday.it', source_channel: 'news_index', url: 'https://romatoday.it/fatto-inventato.html', published_at_utc: null }]), { pubblicabile: true, motivo: null });
  const d1 = g.applyDecision([], one(rec('abit', 'c', '2026-11-10T07:00:00Z'), {}), { azione: 'apri', stato: 'in_dubbio',
    motivi: [{ content_id: null, motivo: 'lista_tagliata' }] }, '2026-11-15T22:30:00Z', 'esercizio');
  const d2 = g.applyDecision(d1, one(rec('abit', 'd', '2026-11-10T07:00:00Z'), {}), { azione: 'apri', stato: 'in_dubbio',
    motivi: [{ content_id: null, motivo: 'forse' }] }, '2026-11-15T23:30:00Z', 'confronto');
  const list = g.doubtsOfDay(d2.concat(t), '2026-11-15');
  check('T-B-R1-21 the day\'s doubts: the day of Rome, the rule in use, no texts', [list.length, Object.keys(list[0])],
    [1, ['content_id', 'aperto_il', 'motivi', 'candidati', 'record']]);
  check('T-B-R1-21 …a doubt of 23:30 UTC is of the next day in Rome', g.doubtsOfDay(d1, '2026-11-15').length + g.doubtsOfDay(d1, '2026-11-16').length, 1);
  const c = g.counts(d2);
  check('T-B-R1-21 the counts for the report', [c.fatti, c.schede, c.stati, c.motivi, c.ruoli], [2, 2, { in_dubbio: 2 }, { lista_tagliata: 1, forse: 1 }, { apre: 2 }]);
}

/* ----- T-B-R1-29 more of section 8, point 1: the place -------------------------- */

console.log('T-B-R1-29 more of section 8, point 1: the place');
{
  let full = [];
  for (let i = 0; i < 11; i += 1) full = open(full, one(rec('abit', `pieno-${String(i).padStart(2, '0')}`, '2026-11-10T07:00:00Z'), { luoghi: [Q('Quartiere Y')] }));
  const release = one(rec('quest', 'comunicato', '2026-11-11T07:00:00Z'), { luoghi: [Q('Quartiere Y')] });
  const lr = g.candidates(release, full);
  check('T-B-R1-29 a release without the day of its fact, with a cut list, all diverso: doubt, lista_tagliata',
    g.decide(release, lr, judge(lr, {}), full, 'esercizio').motivi, [{ content_id: null, motivo: 'lista_tagliata' }]);
  const id0 = lr.candidati[0].content_id;
  check('T-B-R1-29 …a forse among the ten is a doubt about it, not about the cut',
    g.decide(release, lr, judge(lr, { [id0]: { verdetto: 'forse' } }), full, 'esercizio').motivi, [{ content_id: id0, motivo: 'forse' }]);
  const cited = one(rec('quest', 'citata', null, '2026-11-10T08:00:00Z'), { luoghi: [VIA('Via X')], dettagli: [ETA(30), PERS(1)] });
  const tc = open([], cited);
  const incoming = one(rec('faro', 'arriva', '2026-11-11T07:00:00Z'), { luoghi: [VIA('Via X')], dettagli: [ETA(30), PERS(1)] });
  const lc = g.candidates(incoming, tc);
  check('T-B-R1-29 a scheda citing one dated only by retrieved_at is never certain',
    g.decide(incoming, lc, judge(lc, { [g.factId(cited)]: { verdetto: 'stesso', luogo: 'Via X', dettagli: [ETA(30), PERS(1)] } }), tc, 'esercizio').stato, 'in_dubbio');
}

/* ----- T-B-R1-30 the two rules and the order of writing --------------------------- */

console.log('T-B-R1-30 the two rules of the trial, the order of writing');
{
  // The two rules of the trial ask one scheda about different lists: both judgments are kept.
  const F = '20261111T080000Z';
  const S = { luoghi: [VIA('Via X'), Q('Quartiere Y')], dettagli: [ETA(30), PERS(1)] };
  const r1 = rec('faro', 'uno', '2026-11-11T07:00:00Z', null, F, 0);
  const r2 = rec('abit', 'due', '2026-11-11T07:10:00Z', null, F, 1);
  const r3 = rec('abit', 'tre', '2026-11-11T07:20:00Z', null, F, 2);
  const answers = {
    [r1.record_id]: { risposta: { schede: [Object.assign({}, BASE, S)] } },
    [r2.record_id]: { risposta: { schede: [Object.assign({}, BASE, { luoghi: [Q('Quartiere Y')] })] } },
    [r3.record_id]: { risposta: { schede: [Object.assign({}, BASE, S)] } },
  };
  const recs = [r1, r2, r3];
  // The model cites what the two schede share: the street when there is one, else the quarter.
  const answer = (req) => ({ lista: req.lista_key, risposta: { giudizi: req.lista.candidati.map((c) => {
    const t = c.mostrate[0];
    const street = g.sharedPlaces(req.scheda, t, ['via']).length > 0;
    return { content_id: c.content_id, verdetto: 'stesso', prove: { scheda_id: t.scheda_id, luogo: street ? 'Via X' : 'Quartiere Y',
      dettagli: street ? [ETA(30), PERS(1)] : [] } };
  }) } });
  const replay = (rule, saved) => {
    let facts = [];
    const giudizi = Object.assign({}, saved);
    let calls = 0;
    for (let i = 0; i < 10; i += 1) {
      const res = g.placeAll({ records: recs, schede: answers, giudizi, facts, now: NOW, regola: rule });
      facts = res.facts;
      if (!res.richiesta_giudizio) return { facts, calls, giudizi };
      calls += 1;
      const id = res.richiesta_giudizio.scheda_id;
      giudizi[id] = [].concat(giudizi[id] || [], [answer(res.richiesta_giudizio)]);
    }
    throw new Error('replay did not end');
  };
  // A replay is a later run: its facts are the same, written at the instants of that run.
  const sansTime = (facts) => facts.map((f) => Object.assign({}, f, { aperto_il: null }));
  const first = replay('confronto', {});
  const both = replay('esercizio', first.giudizi);
  const again = replay('confronto', both.giudizi);
  const againUsed = replay('esercizio', both.giudizi);
  check('T-B-R1-30 the two rules give different facts on the same records: the quarter merges only with the rule in use',
    [first.facts.map((f) => f.stato), both.facts.map((f) => f.schede.length)], [['aperto', 'in_dubbio', 'in_dubbio'], [3]]);
  check('T-B-R1-30 the second rule reused the judgments whose list is the same', both.calls, 1);
  check('T-B-R1-30 a replay of either rule after both makes no call and gives the same facts',
    [again.calls, againUsed.calls, JSON.stringify(sansTime(again.facts)) === JSON.stringify(sansTime(first.facts)),
      JSON.stringify(sansTime(againUsed.facts)) === JSON.stringify(sansTime(both.facts))],
    [0, 0, true, true]);
  check('T-B-R1-30 the facts of the comparison rule say so, and are never published',
    [first.facts.every((f) => f.regola === 'confronto'), g.groupingAllows(first.facts[0], { pubblicabile: true }).motivo], [true, 'regola_confronto']);
  const oneRun = g.placeAll({ records: recs, schede: answers, giudizi: again.giudizi, facts: [], now: NOW, regola: 'confronto' });
  const written = [...first.facts, ...both.facts];
  check('T-B-R1-30 every state, role and motive written is in its list', [
    written.every((f) => g.STATI.includes(f.stato)),
    written.every((f) => f.schede.every((t) => g.RUOLI.includes(t.ruolo))),
    written.every((f) => !f.dubbio || f.dubbio.motivi.every((m) => g.MOTIVI.includes(m.motivo)))], [true, true, true]);
  check('T-B-R1-30 facts opened in one run are older in reading order', oneRun.facts.map((f) => f.aperto_il),
    ['2026-11-15T10:00:00.000Z', '2026-11-15T10:00:00.001Z', '2026-11-15T10:00:00.002Z']);
}


/* ----- T-B-R1-28 the doubts of the day in the adapter ---------------------------- */

console.log('T-B-R1-28 the stage doubts of the n8n adapter (the run is in tests/test_news_run.js)');
{
  const r = rec('quest', 'a', '2026-11-10T07:00:00Z');
  const t = g.placeAll({ records: [r], schede: { [r.record_id]: { risposta: { schede: [BASE] } } }, giudizi: {}, facts: [], now: NOW, regola: 'esercizio' }).facts;
  check('T-B-R1-28 doubts', adapter({ stage: 'doubts', facts: t, day: '2026-11-15' }).item.json.dubbi, []);
}

/* ----- T-B-R2-10 the theme (DEC-050, point 1) --------------------------------------- */

console.log('T-B-R2-10 the theme of the news that is not cronaca');
{
  const r = rec('faro', 'a', '2026-11-10T07:00:00Z');
  const ok = (x) => g.checkSchede({ schede: [Object.assign({}, BASE, x)] }, r);
  const notice = { ambito: 'non_cronaca', tipo: null };
  check('T-B-R2-10 every theme passes, and so does «none of them»', g.TEMI.map((tema) => ok(Object.assign({ tema }, notice)).ok), g.TEMI.map(() => true));
  check('T-B-R2-10 seven themes and the way out of a list that is open', [g.TEMI.length, g.TEMI.includes('nessuno')], [8, true]);
  check('T-B-R2-10 a theme missing or out of the list is out of form, never `nessuno`', [ok(notice).motivo, ok(Object.assign({ tema: 'meteo' }, notice)).motivo],
    ['scheda_1:tema', 'scheda_1:tema']);
  check('T-B-R2-10 cronaca has no theme', [ok({ tema: 'servizi_avvisi' }).motivo, ok({ tema: null }).ok], ['scheda_1:tema', true]);
  check('T-B-R2-10 the checked scheda keeps it', ok(Object.assign({ tema: 'sport_quartiere' }, notice)).schede[0].tema, 'sport_quartiere');
}

/* ----- T-B-R2-12 what a scheda says against publishing its fact ----------------------- */

console.log('T-B-R2-12 the signals that hold a fact (DEC-034 point 5, R-C07, DEC-055)');
{
  const r = rec('quest', 'a', '2026-11-10T07:00:00Z');
  const ok = (x) => g.checkSchede({ schede: [Object.assign({}, BASE, x)] }, r);
  const ALTRO = (t) => ({ testo: t, livello: 'altro' });
  const say = (...list) => { const f = open([], one(r, list[0]));
    return g.groupingAllows(Object.assign({}, f[0], { schede: list.map((x) => one(r, x)) }), { pubblicabile: true }); };
  const motive = (...list) => say(...list).motivo;
  check('T-B-R2-12 a fact of the Comune, with nothing to hold it, may be published', say({}), { pubblicabile: true, motivo: null });
  check('T-B-R2-12 a sensitive case never, and one scheda of the fact is enough', [motive({ persone: true }), motive({}, { persone: true })], ['persone', 'persone']);
  check('T-B-R2-12 the age of a minor is one, whatever the model says; eighteen is not', [motive({ dettagli: [ETA(17)] }), motive({ dettagli: [ETA(18)] })], ['persone', null]);
  check('T-B-R2-12 …nor a detail that is no age, nor one after the eighth; a minor counts in any news', [motive({ dettagli: [PERS(2)] }),
    motive({ dettagli: [1, 2, 3, 4, 5, 6, 7, 8].map(PERS).concat(ETA(15)) }), one(r, { ambito: 'non_cronaca', tipo: null, tema: 'nessuno', dettagli: [ETA(15)] }).persone], [null, 'persone', true]);
  const line = (sintesi) => motive({ sintesi });
  check('T-B-R2-12 the words of a minor are enough', ['Minorenne accoltellato a scuola.', 'Un sedicenne ferito.', 'Un 15enne ferito.', 'Investita una bambina.', 'Trovato un neonato.', 'Ferito un ragazzo di 16 anni.', 'Morto a 9 anni.', 'Soccorso un bimbo.',
    'Due minori fermati.', 'Un adolescente ferito.'].map(line), Array(10).fill('persone'));
  check('T-B-R2-12 …not those that look like one', ['Un diciottenne ferito.', 'Soccorso al Bambino Gesù.', 'Un uomo condannato a 5 anni.', 'Condannato in appello a 8 anni.', 'Un Daspo di 5 anni.', 'Un uomo di 61 anni ferito.', 'Sequestri per tre decenni.'].map((t) => one(r, { sintesi: t }).persone), Array(7).fill(false));
  check('T-B-R2-12 a death never by itself, whatever the model says (CRONACA_PROCESSO 4.4)', [motive({ tipo: 'morte' }), motive({ tipo: 'incidente' })], ['persone', null]);
  check('T-B-R2-12 a fact out of the Comune never, even in part (DEC-055, question 5)', [motive({ nel_comune: false }), motive({}, { nel_comune: false })], ['fuori_comune', 'fuori_comune']);
  check('T-B-R2-12 …nor one whose places say so while the model says no', motive({ luoghi: [Q('Finta Marina'), ALTRO('Comune Inventato')] }), 'fuori_comune');
  check('T-B-R2-12 …Rome and its parts are in it', ['Roma', 'Roma Capitale', 'Comune di Roma', 'X Municipio', 'Municipio Roma X', 'Municipi V e VI', 'Municipio 7', 'periferia est', 'litorale romano', 'Ostia',
    'Roma Centro', 'Roma sud-est', 'Roma intera', 'centro storico', 'la Capitale', 'Municipio X di Roma', 'X Municipio di Roma Capitale', 'Municipio VI delle Torri', 'Municipio XIII Aurelio',
    'Municipio I Centro', 'Roma Capitale, Municipio VII', 'Tangenziale Est', 'Grande Raccordo Anulare', 'Eur', 'Lido di Ostia'].map((t) => motive({ luoghi: [ALTRO(t)] })), Array(25).fill(null));
  check('T-B-R2-12 …a place that only looks like Rome is not, nor its province', ['Romanina Finta', 'Roma-Città Inventata', 'provincia di Roma', 'Città metropolitana di Roma', 'Municipio di Comune Inventato',
    'litorale di Comune Inventato', 'periferia di Comune Inventato'].map((t) => motive({ luoghi: [ALTRO(t)] })), Array(7).fill('fuori_comune'));
  check('T-B-R2-12 …a quartiere is not asked: its zone is the geography\'s', motive({ luoghi: [Q('Finta Marina')] }), null);
  check('T-B-R2-12 a fact that no scheda places in the Comune waits; one is enough', [motive({ nel_comune: null }), motive({ nel_comune: null }, {}), motive({}, { nel_comune: null }),
    motive({ nel_comune: null }, { nel_comune: false })], ['comune_non_detto', null, null, 'fuori_comune']);
  check('T-B-R4-04 one person stopped for a minor fact never (DEC-055, question 4); a scheda that does not say is another motive', [motive({ fatto_minore: true }), motive({}, { fatto_minore: true }), motive({}, { fatto_minore: undefined }),
    motive({ fatto_minore: undefined }, { fatto_minore: true })], ['fatto_minore', 'fatto_minore', 'fatto_minore_non_detto', 'fatto_minore']);
  const FLAG = { sintesi: 'Un ventenne arrestato.' };
  check('T-B-R2-12 a fact whose every synthesis a person must read waits; one clean is enough', [motive(FLAG), motive(FLAG, FLAG), motive(FLAG, {}), motive({}, FLAG)],
    ['sintesi_da_rivedere', 'sintesi_da_rivedere', null, null]);
  check('T-B-R2-12 …it is the last motive, and the report counts them', [motive(Object.assign({ fatto_minore: true }, FLAG)), g.counts([open([], one(r, FLAG))[0], open([], one(r, {}))[0]]).senza_sintesi_pulita],
    ['fatto_minore', 1]);
  check('T-B-R2-12 the schede speak before the sources', (() => { const f = open([], one(r, { persone: true })); return g.groupingAllows(f[0], { pubblicabile: false }).motivo; })(), 'persone');
  const before = Object.assign({}, BASE);
  delete before.nel_comune;
  delete before.fatto_minore;
  const saved = g.checkSchede({ schede: [before] }, r);
  check('T-B-R2-12 a scheda saved before the two signals reads, and publishes nothing', [saved.ok, saved.schede[0].nel_comune, saved.schede[0].fatto_minore,
    motive(Object.assign({}, { nel_comune: undefined }))], [true, null, null, 'comune_non_detto']);
  check('T-B-R2-12 only a yes or a no: persone always, the other two or nothing', [ok({ persone: null }).motivo, ok({ persone: undefined }).motivo, ok({ nel_comune: 'sì' }).motivo,
    ok({ fatto_minore: 1 }).motivo], ['scheda_1:persone', 'scheda_1:persone', 'scheda_1:nel_comune', 'scheda_1:fatto_minore']);
}

/* ----- T-B-R2-13 the synthesis a person must read, and the bounds of the prompt ------------ */

console.log('T-B-R2-13 what the prompt forbids in a synthesis, seen by the code; the bounds of the prompt');
{
  const r = rec('faro', 'a', '2026-11-10T07:00:00Z');
  const get = (x) => g.checkSchede({ schede: [Object.assign({}, BASE, x)] }, r).schede[0];
  const why = (sintesi, x) => get(Object.assign({ sintesi }, x)).sintesi_da_rivedere;
  check('T-B-R2-13 the age of a person', ['Un ventenne arrestato.', 'Un 73enne soccorso.', 'Un uomo di 50 anni investito.', 'Un uomo è morto a 49 anni.', 'Arrestato un minorenne.'].map((t) => why(t)),
    Array(5).fill(['eta']));
  check('T-B-R2-13 …after a comma, or before a place', ['Uomo, 45 anni, ferito.', 'Una donna di 42 anni di Finta Marina ferita.'].map((t) => why(t)), [['eta'], ['eta']]);
  check('T-B-R2-13 …not the years of a sentence or of a place', ['Un uomo condannato a 5 anni e 4 mesi.', 'Pena di 8 anni di carcere per un uomo.', 'Il teatro riapre dopo 3 anni.', 'Trentennale in piazza.', 'Rischia fino a 3 anni.', 'Preso a 10 anni dal furto.', 'Un uomo in attesa di 2 anni di lavori.'].map((t) => why(t)),
    Array(7).fill([]));
  check('T-B-R2-13 a word for a guilty person (R-C04)', [why('Pusher arrestato.'), why('Arrestati due borseggiatori.'), why('Un uomo arrestato per spaccio.'), why('Due omicidi, un uomo arrestato.')],
    [['colpevole'], ['colpevole'], [], []]);
  check('T-B-R2-13 a nationality, never a country; the initials of a name', [why('Un romeno arrestato.'), why('Arrestati due cittadini albanesi.'), why('Aiuti in Ucraina.'), why('A. F. arrestato per rapina.')],
    [['nazionalita'], ['nazionalita'], [], ['iniziali']]);
  check('T-B-R2-13 a contact, whose mark is all that is left', ['telefono', 'email', 'link', 'profilo', 'conto', 'codice'].flatMap((x) => why(`Festa in piazza, info [${x}].`)), Array(6).fill('contatto'));
  check('T-B-R2-13 a home: a street with its number, or whose house it is', [why('Incendio in via dei Mandorli Finti 12.'), why('Aggredito nella sua abitazione di via Comete.'),
    why('Incendio in via dei Mandorli Finti.'), why('Controlli in piazza delle Comete dal 18 al 20.'), why('Arrestato un uomo residente a Finta Marina.'),
    why('Arrestato un uomo che abita in via Comete.'), why('Controllate in via Comete 12 persone.')], [['casa'], ['casa'], [], [], ['casa'], ['casa'], []]);
  check('T-B-R2-13 what may be a name, only when the text gives names, and never a place of the scheda', [why('Arrestato Aldo Finti in centro.', { fa_nomi: true }),
    why('Arrestato Aldo Finti in centro.'), why('Un arresto a Torre Finta.', { fa_nomi: true, luoghi: [Q('Torre Finta')] }), why('Un ferito al San Finto.', { fa_nomi: true }),
    why('Mostra di Aldo Finti.', { ambito: 'non_cronaca', tipo: null, tema: 'cultura_associazioni', fa_nomi: true })], [['forse_nome'], [], [], [], []]);
  check('T-B-R2-13 the answer stands: a synthesis to read again is no answer out of form', g.checkSchede({ schede: [Object.assign({}, BASE, { sintesi: 'Preso un ladro ventenne.' })] }, r).ok, true);
  check('T-B-R2-13 a street loses its number', ['via dei Mandorli Finti 12, interno 4', 'viale Comete, 7', 'piazza Finta n. 3/b', 'via dei Mandorli Finti 120 B', 'via Comete n° 12', 'via Comete 12 bis', 'via Comete 12-14'].map((t) => get({ luoghi: [VIA(t)] }).luoghi[0].testo),
    ['via dei Mandorli Finti', 'viale Comete', 'piazza Finta', 'via dei Mandorli Finti', 'via Comete', 'via Comete', 'via Comete']);
  const names = ['via 4 Novembre', 'piazza XXV Aprile', 'via Finta km 12', 'via Finta km. 14', 'strada statale 7', 'A1'];
  check('T-B-R2-13 …not the number of its name', names.map((t) => get({ luoghi: [VIA(t)] }).luoghi[0].testo), names);
  check('T-B-R2-13 eight details, and none for what is not cronaca', [get({ dettagli: Array.from({ length: 12 }, (_, i) => PERS(i + 1)) }).dettagli.length,
    get({ ambito: 'non_cronaca', tipo: null, tema: 'nessuno', dettagli: [PERS(2)] }).dettagli], [8, []]);
  check('T-B-R2-13 a day of years ago is a misreading, unless the scheda is an update', [get({ data_fatto: '0900-01-01' }).data_fatto, get({ data_fatto: '2023-01-01' }).data_fatto,
    get({ data_fatto: '2012-03-01', aggiornamento: 'sentenza' }).data_fatto, get({ data_fatto: '2025-03-01' }).data_fatto], [null, null, '2012-03-01', '2025-03-01']);
  const listed = rec('quest', 'b', null, '2026-11-10T07:00:00Z');
  check('T-B-R2-13 …and so is the day the page was read, when the record has no other', [listed.giorno_da_retrieved, one(listed, { data_fatto: '2026-11-10' }).data_fatto, one(listed, { data_fatto: '2026-11-09' }).data_fatto,
    get({ data_fatto: '2026-11-10' }).data_fatto], [true, null, '2026-11-09', '2026-11-10']);
  const alone = (record) => Object.assign({}, record, { published_at_utc: '2026-11-10', giorno: '2026-11-10', giorno_da_retrieved: false });
  const daysOf = (record) => ['2026-11-10', '2026-11-09'].map((d) => one(record, { data_fatto: d }).data_fatto);
  check('T-B-R2-40 …and the day of a release that gives no hour (DEC-041), not the one of a release with its hour, nor of an article',
    [daysOf(alone(listed)), daysOf(rec('cara', 'b', '2026-11-10T07:00:00Z')), daysOf(alone(r))], [[null, '2026-11-09'], ['2026-11-10', '2026-11-09'], ['2026-11-10', '2026-11-09']]);
  const dayOf = (record, x) => g.withRecord(one(record, Object.assign({ luoghi: [VIA('via Comete')], dettagli: [ETA(41), PERS(2)] }, x)), record, 1);
  const release = (d, x) => dayOf(alone(listed), Object.assign({ data_fatto: d }, x));
  const press = (d, pub) => dayOf(rec('faro', 'c', `${pub || d}T07:00:00Z`), { data_fatto: d });
  const joins = (s, t) => ['esercizio', 'confronto'].map((rule) => g.proofHolds(s, t, { scheda_id: t.scheda_id, luogo: 'via Comete', dettagli: s.dettagli }, rule));
  const NO = [false, false];
  const YES = [true, true];
  check('T-B-R2-48 the day of a release that gives no hour is kept aside: it can hold a union back, on both sides', [release('2026-11-10').data_letta, joins(release('2026-11-10'), press('2026-11-04')), joins(press('2026-11-04'), release('2026-11-10'))], ['2026-11-10', NO, NO]);
  check('T-B-R2-48 …near the other day it holds nothing back, and a release that says no day keeps its week', [joins(release('2026-11-10'), press('2026-11-08')), joins(release(null), press('2026-11-04'))], [YES, YES]);
  check('T-B-R2-48 …it makes none: what is not in place without it stays so', [joins(release('2026-11-10'), press('2026-11-12', '2026-11-20')), joins(release('2026-11-10'), press(null, '2026-11-18'))], [YES, NO]);
  check('T-B-R2-48 …nor does an update join a fact of another day', [joins(release('2026-11-10', { aggiornamento: 'indagini' }), press('2026-11-04')), joins(release(null, { aggiornamento: 'indagini' }), press('2026-11-04')),
    joins(release('2026-11-10', { aggiornamento: 'indagini' }), press('2026-11-12'))], [NO, YES, NO]);
  check('T-B-R2-48 a day of years ago is kept aside too', [joins(dayOf(r, { data_fatto: '2020-11-10' }), press('2026-11-10')), 'data_letta' in get({ data_fatto: '2026-11-10' }), 'data_letta' in get({ data_fatto: null })], [NO, false, false]);
  const many = (n) => g.checkSchede({ schede: Array(n).fill(BASE) }, r);
  check('T-B-R2-13 an answer with too many schede is out of form', [many(30).ok, many(31).motivo], [true, 'troppe_schede']);

}

/* ----- T-B-R2-39 the counts of the report -------------------------------------------- */

console.log('T-B-R2-39 the counts of the report (section 8, point 2)');
{
  const X = { luoghi: [VIA('Via X')], dettagli: [ETA(30)] };
  const seen = (trovato) => ({ candidati: 1, esclusi: 0, tagliata: false, solo_luogo: 0, solo_tabella: 0, ...trovato });
  const put = (r, x, ruolo, lista) => Object.assign(one(r, x), { ruolo, lista: seen(lista) });
  const day = (src, slug, d) => rec(src, slug, `2026-11-${d}T07:00:00Z`);
  const doubt = (scheda, ...motivi) => ({ stato: 'in_dubbio', dubbio: { motivi: motivi.map((motivo) => ({ content_id: null, motivo })), candidati: [] }, schede: [scheda] });
  const bridge = (slug, ids, motivi) => ({ content_id: slug, stato: 'in_dubbio', dubbio: { motivi: ids.map((content_id, i) => ({ content_id, motivo: motivi[i] })), candidati: ids }, schede: [put(day('faro', slug, 10), X, 'apre')] });
  const bridges = [bridge('in dubbio per i nomi', ['fatto'], ['nomi']), bridge('p', ['fatto', 'in dubbio per i nomi'], ['certa', 'certa']), bridge('q', ['fatto', 'altro'], ['certa', 'nomi']), bridge('forse', ['fatto'], ['forse']),
    bridge('r', ['altro', 'forse'], ['certa', 'forse'])];
  check('T-B-R2-39 a bridge with names is one between two facts of which one is in doubt for the names, whatever its own motives', g.counts(bridges).dubbi, { ufficiali: 0, aggiornamenti: 0, ponti: 3, ponti_con_nomi: 1 });
  const c = g.counts([
    doubt(put(day('quest', 'a', 10), X, 'apre', { esclusi: 3, tagliata: true, solo_luogo: 2, solo_tabella: 1 }), 'certa', 'nomi'),
    doubt(put(day('faro', 'b', 10), Object.assign({ aggiornamento: 'indagini' }, X), 'apre', { solo_tabella: 4 }), 'certa'),
    { stato: 'aperto', dubbio: null, schede: [put(day('faro', 'c', 10), X, 'apre', { solo_luogo: 5 }), put(day('abit', 'd', 11), X, 'stesso_fatto', { esclusi: 2 }),
      put(day('abit', 'e', 15), Object.assign({ aggiornamento: 'indagini' }, X, { luoghi: [{ testo: 'Parco X', livello: 'luogo' }] }), 'aggiornamento')] },
  ]);
  check('T-B-R2-39 the doubts of a release, of an update, the bridges and those with names', c.dubbi, { ufficiali: 1, aggiornamenti: 1, ponti: 2, ponti_con_nomi: 0 });
  const release = (stato) => ({ stato, dubbio: null, schede: [put(day('faro', 'f', 10), X, 'apre'), put(day('quest', 'g', 10), X, 'stesso_fatto')] });
  check('T-B-R4-03 DEC-055, question 3: the official facts, those of the doubts included, are counted once each', [c.ufficiali, g.counts([release('aperto'), release('aperto'), bridges[0]]).ufficiali], [1, 2]);
  check('T-B-R2-39 the merges on a street, and not those on another place', c.unioni_su_via, 1);
  check('T-B-R2-39 the lists cut, and how many were certain anyway; what only a place or only the table found, and what stayed in doubt', c.liste,
    { tagliate: 2, tagliate_certe: 1, solo_luogo: 7, solo_luogo_in_dubbio: 2, solo_tabella: 5, solo_tabella_in_dubbio: 5 });
  check('T-B-R2-39 the farthest update, in days', c.aggiornamento_piu_lontano, 5);
  const old = rec('faro', 'z', '2026-08-10T07:00:00Z', '2026-08-10T08:00:05Z', '20260810T080000Z');
  const next = rec('abit', 'y', '2026-11-10T07:00:00Z');
  const late = rec('quest', 'w', '2026-12-20T07:00:00Z', '2026-12-20T08:00:05Z', '20261220T080000Z');
  const schedeOf = { [old.record_id]: X, [next.record_id]: X, [late.record_id]: { dettagli: [ETA(30)] } };
  const run = { records: [old, next, late], schede: Object.fromEntries(Object.entries(schedeOf).map(([k, x]) => [k, { risposta: { schede: [Object.assign({}, BASE, x)] } }])), facts: [], now: NOW, regola: 'esercizio', corsa: 7 };
  const giudizi = {};
  let out = g.placeAll(Object.assign({ giudizi }, run));
  while (out.richiesta_giudizio) { giudizi[out.richiesta_giudizio.scheda_id] = { lista: out.richiesta_giudizio.lista_key, mancato: true }; out = g.placeAll(Object.assign({ giudizi }, run)); }
  const lists = Object.fromEntries(out.facts.flatMap((f) => f.schede).map((t) => [t.record_id.replace(/\/$/, '').split('/').pop(), [t.corsa, t.lista.solo_luogo, t.lista.solo_tabella]]));
  check('T-B-R2-39 a scheda placed says its run and how its candidates were found', lists, { z: ['7', 0, 0], y: ['7', 1, 0], w: ['7', 0, 2] });
}

/* ----- T-B-R2-11 the judgments asked ahead ------------------------------------------- */

console.log('T-B-R2-11 the judgments of a run, asked ahead of the places');
{
  const recs = ['a', 'b', 'c'].map((x, i) => rec(i === 1 ? 'abit' : 'faro', x, `2026-11-1${i}T07:00:00Z`, '2026-11-13T08:00:05Z', '20261113T080000Z', i));
  const S = { luoghi: [VIA('Via X')], dettagli: [ETA(30), PERS(1)] };
  const saved = Object.fromEntries(recs.map((r) => [r.record_id, { risposta: { schede: [Object.assign({}, BASE, S)] } }]));
  const ask = (opts) => g.missingJudgments(Object.assign({ records: recs, schede: saved, giudizi: {}, facts: { esercizio: [], confronto: [] }, now: NOW, chieste: [], max: 9 }, opts));
  const all = ask();
  check('T-B-R2-11 one request per scheda with candidates, the same for the two rules', all.map((x) => [x.scheda_id, x.lista.candidati.length]),
    [[`${recs[1].record_id}#1`, 1], [`${recs[2].record_id}#1`, 2]]);
  check('T-B-R2-11 no place is taken: the first is the one a run waits for', all[0].lista_key,
    g.placeAll({ records: recs, schede: saved, giudizi: {}, facts: [], now: NOW, regola: 'esercizio' }).richiesta_giudizio.lista_key);
  check('T-B-R2-11 a bound on the requests', ask({ max: 1 }).length, 1);
  check('T-B-R2-11 a call already sent in this run is not sent again', ask({ chieste: [{ scheda_id: all[0].scheda_id, lista: all[0].lista_key }] }).map((x) => x.scheda_id),
    [`${recs[2].record_id}#1`]);
  const same = { giudizi: [{ content_id: all[0].lista.candidati[0].content_id, verdetto: 'stesso',
    prove: { scheda_id: `${recs[0].record_id}#1`, luogo: 'Via X', dettagli: [ETA(30), PERS(1)] } }] };
  const next = ask({ giudizi: { [all[0].scheda_id]: { lista: all[0].lista_key, risposta: same } } });
  check('T-B-R2-11 when an answer joins two schede the list after it is another one, asked again', [next.length, next[0].lista.candidati.length, next[0].lista_key === all[1].lista_key],
    [1, 1, false]);
}

console.log(failures ? `\n${failures} FAILED of ${checks}` : `\nALL PASS (${checks} checks)`);
process.exit(failures ? 1 : 0);

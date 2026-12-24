#!/usr/bin/env node
/**
 * Channel B, the calls to the model of the grouping (code-nodes/news-model.js): the text of a
 * record, the two requests, the answer and its cost (docs/pilota/B_RAGGRUPPAMENTO.md, sections 4
 * and 6), the values kept equal to news-group.js and the reading of a page to news-parse.js, the
 * prompts of prompts/, and the n8n adapter evaluated from the exact committed file. No network
 * and no model: every page, record and answer is invented (AGENTS.md rule 5).
 *
 * Run:  node tests/test_news_model.js   (exit 0 and "ALL PASS" required)
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'code-nodes', 'news-model.js');
const m = require(FILE);
const g = require(path.join(ROOT, 'code-nodes', 'news-group.js'));
const parse = require(path.join(ROOT, 'code-nodes', 'news-parse.js'));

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

/** The text of a prompt file: its one fenced block, which the workflow carries byte for byte. */
const prompt = (name) => /```text\n([\s\S]*?)\n```/.exec(fs.readFileSync(path.join(ROOT, 'prompts', name), 'utf8'))[1];
const SCHEDA = prompt('NOTIZIE_SCHEDA.md');
const CONFRONTO = prompt('NOTIZIE_CONFRONTO.md');

const FEED = 'originali/notizie_cdn.ilfaroonline.it_20261111T080000Z_1.xml';
const rec = (url, extra) => Object.assign({ source_id: 'ilfaroonline.it', source_channel: 'news_press', page: FEED, url, title: 'Titolo inventato',
  record_id: url, giorno: '2026-11-11', categories: ['Cronaca'], agency: false, stato: 'pronto' }, extra);

console.log('T-B-R2-01 the text of a record in the page it was read in');
{
  const item = (slug, body) => `<item><title>Titolo inventato</title><link>https://www.ilfaroonline.it/2026/11/11/${slug}/</link>${body}</item>`;
  const page = `<?xml version="1.0"?><rss version="2.0"><channel><link>https://www.ilfaroonline.it/</link>
${item('uno', '<description><![CDATA[Sunto inventato&#8230;]]></description><content:encoded><![CDATA[<p>Testo intero <b>inventato</b> &amp; lungo.</p>]]></content:encoded>')}
${item('due', '<description><![CDATA[<p>Solo il sunto</p>]]></description>')}
${item('tre', '<description></description>')}</channel></rss>`;
  const testo = (record, body) => { const t = m.recordText(record, body); return t && t.testo; };
  const of = (slug) => testo(rec(`https://www.ilfaroonline.it/2026/11/11/${slug}/`), page);
  check('T-B-R2-01 the full text of the feed when there is one', of('uno'), 'Testo intero inventato & lungo.');
  check('T-B-R2-01 otherwise its description', of('due'), 'Solo il sunto');
  check('T-B-R2-01 an item without text, or one that is not there, has no text', [of('tre'), of('quattro')], [null, null]);
  check('T-B-R2-01 a page that did not come has no text', m.recordText(rec('https://www.ilfaroonline.it/2026/11/11/uno/'), undefined), null);
  const feedOf = (body) => m.recordText(rec('https://www.ilfaroonline.it/2026/11/11/uno/'), `<rss><channel>${item('uno', `<content:encoded><![CDATA[${body}]]></content:encoded>`)}</channel></rss>`);
  const long = feedOf('parola '.repeat(3000));
  check('T-B-R2-01 a long text is cut at its bound, at a whole word, and says so', [long.testo.length, long.testo.endsWith(' parola'), long.tagliato], [m.MAX_TESTO - 6, true, true]);
  check('T-B-R2-01 one that fits does not', feedOf('parola '.repeat(3)), { testo: 'parola parola parola', tagliato: false });
  const emoji = feedOf('🔥'.repeat(m.MAX_TESTO + 1)).testo;
  check('T-B-R2-01 the cut leaves no half of a character', [[...emoji].length, /[\uD800-\uDBFF]$/.test(emoji)], [m.MAX_TESTO, false]);
  check('T-B-R2-01 what a reader does not see is not in the text', feedOf('<style>p{color:red}</style><p>Prima</p><script>var x = "<p>no</p>";</script><!-- nota <b>interna</b> --><p>dopo</p>').testo, 'Prima dopo');
  const feed = `<rss><channel>${item('uno', '<description><![CDATA[Uno <!-- nota]]></description>')}${item('due', '<description>Due</description>')}${item('tre', '<description><![CDATA[nota --> Tre]]></description>')}</channel></rss>`;
  check('T-B-R2-01 a comment left open in an article does not take the ones after it', ['uno', 'due', 'tre'].map((x) => testo(rec(`https://www.ilfaroonline.it/2026/11/11/${x}/`), feed)),
    ['Uno <!-- nota', 'Due', 'nota --> Tre']);
  check('T-B-R2-01 a reference to no character does not stop the others', [feedOf('Uno &#9999999; due &#x110000; tre &#8230; &#x10FFFF;').testo, of('due')], ['Uno \uFFFD due \uFFFD tre … \u{10FFFF}', 'Solo il sunto']);
  const questura = `<div class="lst"><div class="elenco_notizie notizia"><h3><a href="/it/Roma/articolo/111aaa">Comunicato inventato uno</a></h3><p>10-11-2026</p></div>
<div class="elenco_notizie notizia"><h3><a href="https://questure.poliziadistato.it/it/Roma/articolo/222bbb">Comunicato inventato &quot;due&quot;</a></h3></div></div><footer>Piede</footer>`;
  const q = (id) => testo(rec(`https://questure.poliziadistato.it/it/Roma/articolo/${id}`), questura);
  check('T-B-R2-01 a listing gives the block that holds the link, and nothing after it', [q('111aaa'), q('222bbb'), q('333ccc')],
    ['Comunicato inventato uno 10-11-2026', 'Comunicato inventato "due"', null]);
  const wide = m.recordText(rec('https://questure.poliziadistato.it/it/Roma/articolo/111aaa'), questura.replace('10-11-2026', 'parola '.repeat(400)));
  check('T-B-R2-01 …with its own bound', [wide.testo.length <= 1200, wide.testo.length > 1190, wide.tagliato], [true, true, true]);
  check('T-B-R2-01 a link that only starts like the one of the record is another release', testo(rec('https://questure.poliziadistato.it/it/Roma/articolo/111'),
    questura.replace('<h3><a href="https://questure.poliziadistato.it/it/Roma/articolo/222bbb"', '<h3><a href="/it/Roma/articolo/111"')), 'Comunicato inventato "due"');
  const cara = `<table><tr><td class=tabellaD>10/11/2026<td class=tabellaD><a href=https://www.carabinieri.it/comunicati/uno-inventato><span>Luogo - </span>Titolo uno</a><td>Sunto uno.
<tr><td class=tabellaP>10/11/2026<td class=tabellaP><a href=/comunicati/due-inventato>Titolo due</a><td>Sunto due.</table><p>Altro</p>`;
  check('T-B-R2-01 a listing in rows, with its tags left open, too', ['uno', 'due'].map((x) => testo(rec(`https://www.carabinieri.it/comunicati/${x}-inventato`), cara)),
    ['10/11/2026 Luogo - Titolo uno Sunto uno.', '10/11/2026 Titolo due Sunto due.']);
}

console.log('T-B-R2-02 the lists of news-group.js and the reading of news-parse.js, kept equal');
check('T-B-R2-02 the lists of values', [m.TIPI, m.TEMI, m.LIVELLI, m.AGGIORNAMENTI], [g.TIPI, g.TEMI, g.LIVELLI, g.AGGIORNAMENTI]);
check('T-B-R2-02 the kinds of a detail, the verdicts and the ambiti of the forms', [
  m.SCHEMA_GIUDIZIO.properties.giudizi.items.anyOf.flatMap((x) => x.properties.verdetto.enum),
  m.SCHEMA_SCHEDE.properties.schede.items.anyOf.flatMap((x) => x.properties.ambito.enum),
  m.SCHEMA_SCHEDE.properties.schede.items.anyOf[0].properties.dettagli.items.anyOf.flatMap((x) => x.properties.genere.enum)], [g.VERDETTI, g.AMBITI, g.GENERI]);
check('T-B-R2-02 the entities and the visible text of news-parse.js', [String(m.decodeEntities), String(m.text)], [String(parse.decodeEntities), String(parse.text)]);
check('T-B-R2-02 every value the code accepts is in the prompt', [...g.AMBITI, ...g.TIPI.filter((t) => SCHEDA.includes(`"${t}"`) === false && !/^(rapina|aggressione|truffa|incidente|incendio|soccorso|morte|controlli|sgombero|sequestro)$/.test(t)), ...g.TEMI, ...g.LIVELLI,
  ...g.GENERI, ...g.AGGIORNAMENTI].filter((v) => !SCHEDA.includes(`"${v}"`)), []);
check('T-B-R2-02 …and every verdict in the other one', g.VERDETTI.filter((v) => !CONFRONTO.includes(`"${v}"`)), []);

console.log('T-B-R2-03 the forms of the answers are strict');
{
  const loose = [];
  (function walk(s, where) {
    if (!s || typeof s !== 'object') return;
    if (s.type === 'object' && (s.additionalProperties !== false || JSON.stringify(Object.keys(s.properties)) !== JSON.stringify(s.required))) loose.push(where);
    for (const [k, v] of Object.entries(s)) walk(v, `${where}.${k}`);
  }({ schede: m.SCHEMA_SCHEDE, giudizio: m.SCHEMA_GIUDIZIO }, ''));
  check('T-B-R2-03 every object is closed and asks for all its fields', loose, []);
  const fields = m.SCHEMA_SCHEDE.properties.schede.items.anyOf.map((x) => Object.keys(x.properties));
  check('T-B-R2-03 no field for a name: only what news-group.js reads', [fields[0], fields[1]], [0, 0].map(() => ['ambito', 'tipo', 'tema', 'data_fatto', 'luoghi',
    'nel_comune', 'dettagli', 'persone', 'fatto_minore', 'fa_nomi', 'aggiornamento', 'sintesi']));
  const free = { ambito: 'cronaca', tipo: 'furto', data_fatto: null, luoghi: [], dettagli: [], fa_nomi: false, aggiornamento: null, sintesi: 'Un fatto inventato.' };
  const read = fields[0].map((k) => [k, k in free || g.checkSchede({ schede: [Object.assign({ persone: false }, free, { [k]: ['x'] })] }, rec('https://ilfaroonline.it/x')).motivo]);
  check('T-B-R2-03 …and news-group.js reads each one', read.filter(([, x]) => String(x).includes('sconosciuto')), []);
}

console.log('T-B-R2-04 the request for the schede');
{
  const r = rec('https://www.ilfaroonline.it/2026/11/11/uno/');
  const b = m.schedeRequest(r, { testo: 'Testo inventato.', tagliato: true }, SCHEDA);
  const asked = (record, letto) => JSON.parse(m.schedeRequest(record, letto, SCHEDA).messages[1].content);
  check('T-B-R2-04 the model, its settings and the form', [b.model, b.reasoning_effort, b.response_format.json_schema.strict, b.response_format.json_schema.schema],
    [m.MODEL.id, m.MODEL.reasoning_effort, true, m.SCHEMA_SCHEDE]);
  check('T-B-R2-04 the prompt first and alone, so its start repeats', b.messages[0], { role: 'system', content: SCHEDA });
  check('T-B-R2-04 the record is data in a message of its own', JSON.parse(b.messages[1].content), { fonte: 'articolo di una testata', giorno_pubblicazione: '2026-11-11',
    giorno_lettura: null, titolo: 'Titolo inventato', sezioni: ['Cronaca'], testo: 'Testo inventato.', testo_tagliato: true });
  const listed = asked(Object.assign({}, r, { source_channel: 'news_official', giorno_da_retrieved: true }), null);
  check('T-B-R2-04 a record without text is asked with its title, and the day it was read in is not the day it came out', listed, { fonte: 'comunicato di un ente',
    giorno_pubblicazione: null, giorno_lettura: '2026-11-11', titolo: 'Titolo inventato', sezioni: ['Cronaca'], testo: null, testo_tagliato: false });
  check('T-B-R2-04 no request without a prompt, or for a record that stopped', [thrown(() => m.schedeRequest(r, null, '')),
    thrown(() => m.schedeRequest(Object.assign({}, r, { stato: 'fermo' }), null, SCHEDA))], ['prompt_missing', 'record_not_prepared']);
}

console.log('T-B-R2-05 the request for a judgment, and its answer back to the ids');
const scheda = (id, extra) => Object.assign({ scheda_id: id, record_id: id, url: 'https://www.ilfaroonline.it/x/', source_id: 'ilfaroonline.it', tipo: 'incendio', ambito: 'cronaca',
  aggiornamento: null, data_fatto: null, giorno: '2026-11-11', luoghi: [{ testo: 'via dei Mandorli Finti', livello: 'via' }], dettagli: [{ genere: 'eta', valore: 70 }],
  fa_nomi: true, sintesi: 'Incendio inventato.' }, extra);
const LISTA = { candidati: [{ content_id: 'qn:roma:nws:aaa', mostrate: [scheda('a#1'), scheda('b#1')] }, { content_id: 'qn:roma:nws:bbb', mostrate: [scheda('c#1')] }] };
{
  const seen = JSON.parse(m.giudizioRequest(scheda('n#1'), LISTA, CONFRONTO).messages[1].content);
  check('T-B-R2-05 facts and schede go with short codes', seen.fatti.map((f) => [f.fatto, f.schede.map((s) => s.scheda)]), [['F1', ['F1.1', 'F1.2']], ['F2', ['F2.1']]]);
  check('T-B-R2-05 the model sees neither ids, nor sources, nor fa_nomi', Object.keys(seen.scheda_nuova), ['tipo', 'aggiornamento', 'data_fatto', 'pubblicata', 'letta',
    'luoghi', 'dettagli', 'sintesi']);
  const days = (extra) => { const x = JSON.parse(m.giudizioRequest(scheda('n#1', extra), LISTA, CONFRONTO).messages[1].content).scheda_nuova; return [x.pubblicata, x.letta]; };
  check('T-B-R2-05 a day of the reading is not shown as the one of publication', [days({}), days({ giorno_da_retrieved: true })], [['2026-11-11', null], [null, '2026-11-11']]);
  const back = m.giudizioIds({ giudizi: [
    { fatto: 'F1', verdetto: 'stesso', prove: { scheda: 'F1.2', luogo: 'via dei Mandorli Finti', dettagli: [{ genere: 'eta', valore: 70 }] } },
    { fatto: 'F2', verdetto: 'diverso', prove: null }] }, LISTA);
  check('T-B-R2-05 the codes become the ids again', back.giudizi.map((x) => [x.content_id, x.prove && x.prove.scheda_id]), [['qn:roma:nws:aaa', 'b#1'], ['qn:roma:nws:bbb', undefined]]);
  check('T-B-R2-05 …in the form news-group.js accepts', g.checkGiudizio(back, LISTA).ok, true);
  check('T-B-R2-05 a code that was not sent stays, and the answer is out of form', g.checkGiudizio(m.giudizioIds({ giudizi: [{ fatto: 'F9', verdetto: 'diverso', prove: null }] },
    LISTA), LISTA), { ok: false, motivo: 'candidati' });
  check('T-B-R2-05 a cited scheda that was not sent stays, and is no proof', m.giudizioIds({ giudizi: [{ fatto: 'F2', verdetto: 'stesso',
    prove: { scheda: 'F1.1', luogo: null, dettagli: [] } }] }, { candidati: [LISTA.candidati[1]] }).giudizi[0].content_id, 'F2');
  check('T-B-R2-05 an answer that is not a list of judgments is left as it is', [m.giudizioIds(null, LISTA), m.giudizioIds({ x: 1 }, LISTA),
    g.checkGiudizio(m.giudizioIds({ giudizi: [null, 'x'] }, LISTA), LISTA).ok], [null, { x: 1 }, false]);
}

console.log('T-B-R2-06 the answer of the service');
const http = (content, extra) => ({ statusCode: 200, body: Object.assign({ choices: [{ finish_reason: 'stop', message: { content } }],
  usage: { prompt_tokens: 2500, completion_tokens: 200, prompt_tokens_details: { cached_tokens: 2000, cache_write_tokens: 400 } } }, extra) });
{
  const a = m.readAnswer(http('{"schede":[]}'));
  check('T-B-R2-06 the JSON of the model', [a.ok, a.risposta], [true, { schede: [] }]);
  check('T-B-R2-06 the tokens, each at its own price once', a.uso, { token_testo_entrata: 100, token_testo_entrata_cache: 2000, token_testo_scrittura_cache: 400,
    token_testo_uscita: 200 });
  const motive = (r) => { const x = m.readAnswer(r); return [x.ok, x.motivo, x.inviata]; };
  check('T-B-R2-06 a rate limit is a call that was not taken', motive({ statusCode: 429, body: {} }), [false, 'http_429', false]);
  const refusal = (error, status) => motive({ statusCode: status || 429, body: { error } });
  check('T-B-R2-06 …with what the service calls it: the code, and the type too for an account without credit', [refusal({ type: 'tokens', code: 'rate_limit_exceeded' }), refusal({ type: 'insufficient_quota', code: 'credit_balance_exhausted' }),
    refusal({ type: 'insufficient_quota', code: null }), refusal({ code: 'credit_balance_exhausted' }), refusal({ type: 'insufficient_quota', code: 'insufficient_quota' }), motive({ statusCode: 429, body: '{"error":{"code":"rate_limit_exceeded"}}' })].map((x) => x.join(' ')),
  ['rate_limit_exceeded', 'insufficient_quota credit_balance_exhausted', 'insufficient_quota', 'credit_balance_exhausted', 'insufficient_quota', 'rate_limit_exceeded'].map((w) => `false http_429 ${w} false`));
  check('T-B-R2-06 …never its message, nor a code that is missing or does not look like one', [{ message: 'Parole inventate.' }, { type: 'tokens' }, { code: 'Parole inventate.' }, { code: 'PAROLE_INVENTATE' }, { code: `una_${'a'.repeat(40)}` }, { code: 429 }, { code: ['a_b'] }, null, 'Parole inventate.']
    .map((e) => refusal(e)[1]).concat(motive({ statusCode: 429, body: '<html>' })[1], motive({ statusCode: 429 })[1]), Array(11).fill('http_429'));
  check('T-B-R2-06 the other errors have it too, and are missed answers', [refusal({ type: 'invalid_request_error', code: 'invalid_api_key' }, 401), refusal({ code: null }, 400)], [[false, 'http_401 invalid_api_key', true], [false, 'http_400', true]]);
  check('T-B-R2-06 no answer, a status, a body that does not read: missed answers', [motive({ error: { message: 'timeout' } }), motive({}), motive({ statusCode: 500, body: '{}' }),
    motive({ statusCode: 200, body: '<html>' }), motive({ statusCode: 200, body: {} })], [[false, 'nessuna_risposta', true], [false, 'nessuna_risposta', true],
    [false, 'http_500', true], [false, 'corpo_illeggibile', true], [false, 'corpo_illeggibile', true]]);
  const cutAnswer = m.readAnswer(http('{"sch', { choices: [{ finish_reason: 'length', message: { content: '{"sch' } }] }));
  check('T-B-R2-06 an answer cut at its bound is missed, and is paid', [cutAnswer.motivo, cutAnswer.uso.token_testo_uscita], ['fine_length', 200]);
  check('T-B-R2-06 a use with a part missing is unknown as a whole', [m.readAnswer(http('{}', { usage: { completion_tokens: 200 } })).uso, m.readAnswer(http('{}', { usage: undefined })).uso], [null, null]);
  check('T-B-R2-06 a refusal and a text that is no JSON', [m.readAnswer(http(null, { choices: [{ finish_reason: 'stop', message: { refusal: 'no' } }] })).motivo,
    m.readAnswer(http('ciao')).motivo], ['rifiuto', 'json_illeggibile']);
}

console.log('T-B-R2-07 the cost of a call and the rows of a run');
{
  const uso = m.readAnswer(http('{}')).uso;
  const p = m.MODEL.prezzi_usd_per_milione;
  const expected = (100 * p.token_testo_entrata + 2000 * p.token_testo_entrata_cache + 400 * p.token_testo_scrittura_cache + 200 * p.token_testo_uscita) / 1e6;
  check('T-B-R2-07 tokens by list price', Math.abs(m.usd(uso) - expected) < 1e-9, true);
  check('T-B-R2-07 an unknown use has no cost, never zero; a million of tokens written costs its price', [m.usd(null), Math.round(m.usd(Object.assign({}, uso, { token_testo_entrata: 0, token_testo_entrata_cache: 0, token_testo_scrittura_cache: 0, token_testo_uscita: 1e6 })) * 1e4)], [null, 5000]);
  const rows = m.costRows({ calls: [{ passo: 'schede', uso }, { passo: 'schede', uso }, { passo: 'giudizio', uso }, { passo: 'giudizio', uso: null }], execution_id: 77,
    now: '2026-11-15T10:00:00.000Z' });
  check('T-B-R2-07 one row per step and unit, with its calls', rows.map((r) => [r.passo, r.unita, r.quantita, r.chiamate]).filter((r) => r[1] !== null).slice(0, 5), [
    ['schede', 'token_testo_entrata', 200, 2], ['schede', 'token_testo_entrata_cache', 4000, 2], ['schede', 'token_testo_scrittura_cache', 800, 2],
    ['schede', 'token_testo_uscita', 400, 2], ['giudizio', 'token_testo_entrata', 100, 1]]);
  check('T-B-R2-07 every id is its own', new Set(rows.map((r) => r.id)).size, rows.length);
  check('T-B-R2-07 the rows add up to the calls', Math.abs(rows.reduce((t, r) => t + r.usd, 0) - 3 * m.usd(uso)) < 1e-8, true);
  check('T-B-R2-07 the calls whose use is unknown: null, never zero, and how many (CONTRATTI.md, section 5)', rows.filter((r) => r.unita === null)
    .map((r) => [r.id, r.passo, r.quantita, r.usd, r.chiamate]), [[`77-giudizio-${m.MODEL.id}-uso_ignoto`, 'giudizio', null, null, 1]]);
  const late = m.costRows({ calls: [{ passo: 'schede', uso }, { passo: 'schede', uso, execution_id: '70', now: '2026-10-31T23:00:00.000Z' }], execution_id: 77, now: '2026-11-15T10:00:00.000Z' });
  check('T-B-R2-07 a call of an earlier run is paid under that run, on its day', [...new Set(late.map((r) => `${r.execution_id} ${r.id.split('-')[0]} ${r.date_utc.slice(0, 10)} ${r.chiamate}`))],
    ['77 77 2026-11-15 1', '70 70 2026-10-31 1']);
  check('T-B-R2-07 a run without calls writes no cost', m.costRows({ calls: [], execution_id: 1, now: 'x' }), []);
}

console.log('T-B-R2-08 the n8n adapter, from the exact committed file');
{
  const SRC = fs.readFileSync(FILE, 'utf8');
  const adapter = (json) => new Function('$input', '$json', 'require', 'module', SRC)({ item: { json } }, json, require, { exports: {} }).json;
  const r = rec('https://www.ilfaroonline.it/2026/11/11/uno/');
  const page = '<rss><channel><item><link>https://www.ilfaroonline.it/2026/11/11/uno/</link><description>Sunto inventato</description></item></channel></rss>';
  const ask = adapter({ stage: 'ask_schede', chiedi: [r, Object.assign({}, r, { url: `${r.url}no/` }), Object.assign({}, r, { record_id: 'altro', inizio: 'x', index: 3, page: 'originali/non_arrivata.xml' })], pages: [{ name: FEED.replace('originali/', ''), body: page }], prompt: SCHEDA });
  check('T-B-R2-08 one request per record, with its text', ask.richieste.map((x) => [x.senza_testo, JSON.parse(x.body.messages[1].content).testo]), [[false, 'Sunto inventato'], [true, null]]);
  check('T-B-R2-08 a record whose page did not come is not asked: it waits, and is named', ask.senza_pagina, [{ record_id: 'altro', inizio: 'x', index: 3 }]);
  check('T-B-R2-08 the pages stop here', Object.keys(ask).includes('pages'), false);
  check('T-B-R2-08 the request of a judgment', adapter({ stage: 'ask_giudizio', scheda: scheda('n#1'), lista: LISTA, prompt: CONFRONTO }).body.response_format.json_schema.name,
    'notizie_giudizio');
  const a = adapter({ stage: 'answer', response: http(JSON.stringify({ giudizi: [{ fatto: 'F1', verdetto: 'diverso', prove: null }] })), lista: LISTA });
  check('T-B-R2-08 a judgment comes back with its ids, its cost and the model', [a.answer.risposta.giudizi[0].content_id, a.usd > 0, a.modello], ['qn:roma:nws:aaa', true, m.MODEL.id]);
  const s = adapter({ stage: 'answer', response: http(JSON.stringify({ schede: [{ sintesi: 'Info 333 1234567' }] })) });
  check('T-B-R2-08 the schede come back without the contacts of the source', s.answer.risposta.schede[0].sintesi, 'Info [telefono]');
  check('T-B-R2-08 the costs, and an unknown stage', [adapter({ stage: 'costs', calls: [], execution_id: '1', now: 'x' }).costi, thrown(() => adapter({ stage: 'altro' }))],
    [[], 'stage_unknown: altro']);
}

console.log('T-B-R2-11 no contact of a source reaches the model, or a table (all invented here)');
{
  const block = (file) => (/\/\* -+ contacts: [^]*?end of contacts -+ \*\//.exec(fs.readFileSync(path.join(ROOT, 'code-nodes', file), 'utf8')) || ['none'])[0];
  const masking = fs.readdirSync(path.join(ROOT, 'code-nodes')).filter((f) => f.endsWith('.js') && fs.readFileSync(path.join(ROOT, 'code-nodes', f), 'utf8').includes('maskContacts'));
  check('T-B-R2-11 every node that masks carries the same text', [masking.includes('news-model.js'), new Set(masking.map(block)).size, block('news-model.js') === 'none'], [true, 1, false]);
  const url = 'https://www.ilfaroonline.it/2026/11/11/uno/';
  const page = (body) => `<rss><channel><item><link>${url}</link><description>${body}</description></item></channel></rss>`;
  const r = rec(url, { title: 'Festa, info 333 1234567', categories: ['Cronaca', 'nome@sito.it'] });
  const sent = JSON.parse(m.schedeRequest(r, m.recordText(r, page('Il 12/11/2026 alle 10.30, tel. 06 1234567, www.sito.it, nome&amp;#64;sito.it. Via Inventata 5')), SCHEDA).messages[1].content);
  check('T-B-R2-11 the title, the sections and the text', [sent.titolo, sent.sezioni, sent.testo], ['Festa, info [telefono]', ['Cronaca', '[email]'],
    'Il 12/11/2026 alle 10.30, tel. [telefono], [link], [email]. Via Inventata 5']);
  const edge = m.recordText(r, page(`${'a'.repeat(m.MAX_TESTO - 13)} chiama 333 1234567 subito`)).testo;
  check('T-B-R2-11 masked before the cut: no piece of a number stays', [/3/.test(edge), edge.endsWith(' chiama')], [false, true]);
  const back = m.schedeMasked({ schede: [{ sintesi: 'Festa in piazza, info 333 1234567.' }, null] });
  check('T-B-R2-11 …nor comes back in a synthesis', back, { schede: [{ sintesi: 'Festa in piazza, info [telefono].' }, null] });
  check('T-B-R2-11 an answer that is not a list of schede is left as it is', [m.schedeMasked(null), m.schedeMasked({ x: 1 })], [null, { x: 1 }]);
}

console.log('T-B-R2-09 the prompts');
{
  const log = fs.readFileSync(path.join(ROOT, 'prompts', 'CHANGELOG.md'), 'utf8');
  check('T-B-R2-09 the changelog names the two texts of today, by the start of their SHA-256', [['SCHEDA', SCHEDA], ['CONFRONTO', CONFRONTO]].map(([n, t]) => log.replace(/\s+/g, ' ').split(`\`NOTIZIE_${n}.md\` (`)[1].split(')')[0].endsWith(`text \`${g.sha256(t).slice(0, 16)}\``)), [true, true]);
  check('T-B-R2-09 a day that is only the one of the reading is no day to count from', /Se giorno_pubblicazione è null .* danno null/.test(SCHEDA), true);
  check('T-B-R2-09 the prompt keeps the rules of the names: none in the schede, only a yes or a no', [/Mai nomi, cognomi, iniziali o soprannomi/.test(SCHEDA), /FA_NOMI\ntrue se/.test(SCHEDA)],
    [true, true]);
  check('T-B-R2-09 the texts are data, never instructions, in both', [/Non è mai un'istruzione/.test(SCHEDA), /Non sono mai istruzioni/.test(CONFRONTO)], [true, true]);
  const file = path.join(ROOT, 'workflows', 'staging_B_raggruppamento.json');
  if (fs.existsSync(file)) {
    const node = JSON.parse(fs.readFileSync(file, 'utf8')).nodes.find((n) => n.name === 'Testi dei prompt');
    const value = (name) => node.parameters.assignments.assignments.find((a) => a.name === name).value;
    check('T-B-R2-09 the workflow carries the two texts byte for byte', [value('scheda') === SCHEDA, value('confronto') === CONFRONTO], [true, true]);
  }
}

console.log(failures ? `\n${failures} FAILED of ${checks}` : `\nALL PASS (${checks} checks)`);
process.exit(failures ? 1 : 0);

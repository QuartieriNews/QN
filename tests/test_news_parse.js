#!/usr/bin/env node
/**
 * Executable acceptance for code-nodes/news-parse.js: the pages saved by a collection run of
 * channel B become source records (docs/pilota/CONTRATTI.md, section 7, «B · Notizie»): RSS
 * 2.0 with RFC 822 dates, the Questura listing, agency dispatches marked, only what was not
 * seen before, a page that does not parse counted, and the n8n adapter evaluated from the
 * exact committed file with stubbed $input/$json/$getWorkflowStaticData. Every feed, listing,
 * title and URL is invented (DEC-109, DEC-031 point 4).
 *
 * Run:  node tests/test_news_parse.js   (exit 0 and "ALL PASS" required)
 */

'use strict';

const path = require('path');
const fs = require('fs');
const FILE = path.join(__dirname, '..', 'code-nodes', 'news-parse.js');
const m = require(FILE);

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

const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>Testata inventata</title>
<item><title>Primo titolo &amp; inventato</title><link>https://www.esempio-inventato.it/primo/</link>
<pubDate>Tue, 10 Nov 2026 20:19:10 +0000</pubDate><category><![CDATA[Cronaca]]></category><description><![CDATA[<p>Testo</p>]]></description></item>
<item><title><![CDATA[Secondo titolo]]></title><link>https://www.esempio-inventato.it/secondo/</link>
<pubDate>Tue, 10 Nov 2026 21:00:00 +0100</pubDate><category>AdnKronos</category></item>
<item><title>Senza link</title></item>
</channel></rss>`;
const LISTING = `<div class="lst lst-notizie"><div class="elenco_notizie notizia"><span class="label label-primary">I fatti del giorno</span>
<h3><a href="/it/Roma/articolo/111aaa">Comunicato inventato uno</a></h3><div class="content"><p><em>x</em></p></div></div>
<div class="elenco_notizie notizia"><span class="label">I fatti del giorno</span><h3><a href="https://questure.poliziadistato.it/it/Roma/articolo/222bbb">Comunicato inventato &quot;due&quot;</a></h3></div></div>`;

console.log('RSS 2.0');
const items = m.parseRss(RSS);
check('the items with a link, in order', items.map((i) => i.url), ['https://www.esempio-inventato.it/primo/', 'https://www.esempio-inventato.it/secondo/']);
check('entities and CDATA are read', items.map((i) => i.title), ['Primo titolo & inventato', 'Secondo titolo']);
check('the RFC 822 date as a UTC instant', items[0].published_at_utc, '2026-11-10T20:19:10.000Z');
check('an offset is applied (Spec v2.5 T17: one instant, one value)', items[1].published_at_utc, '2026-11-10T20:00:00.000Z');
check('categories are kept', items[0].categories, ['Cronaca']);
check('an agency dispatch is marked', items.map((i) => i.agency), [false, true]);
check('a date that does not read is null, not guessed', m.rfc822('31 Feb 2026 10:00:00 +0000'), null);
check('nor is hour 25', m.rfc822('Tue, 10 Nov 2026 25:00:00 +0000'), null);
check('GMT is UTC', m.rfc822('Tue, 10 Nov 2026 08:00:00 GMT'), '2026-11-10T08:00:00.000Z');
check('a page that is not RSS is refused', thrown(() => m.parseRss('<html></html>')), 'not an RSS feed');
check('the named zones of RFC 822 are read', [m.rfc822('Tue, 10 Nov 2026 08:00:00 EST'), m.rfc822('Tue, 10 Nov 2026 08:00:00 PDT')],
  ['2026-11-10T13:00:00.000Z', '2026-11-10T15:00:00.000Z']);
check('an offset that cannot exist is refused, not converted', [m.rfc822('Tue, 10 Nov 2026 08:00:00 +9999'), m.rfc822('Tue, 10 Nov 2026 08:00:00 XYZ')], [null, null]);
check('markup written as entities is dropped from the text', m.text('&lt;em&gt;Titolo inventato&lt;/em&gt;'), 'Titolo inventato');
check('a guid that is not a permalink is never the link',
  m.parseRss('<rss><channel><item><title>x</title><guid isPermaLink="false">https://esempio-inventato.it/id/9</guid></item></channel></rss>').length, 0);
check('a permalink guid is', m.parseRss('<rss><channel><item><title>x</title><guid>https://esempio-inventato.it/a</guid></item></channel></rss>')[0].url,
  'https://esempio-inventato.it/a');
check('the seen key keeps the case of path and query', [m.seenKey('https://WWW.Esempio-Inventato.it/Roma/Fatto/'), m.seenKey('https://esempio-inventato.it/Roma/fatto')],
  ['https://esempio-inventato.it/Roma/Fatto', 'https://esempio-inventato.it/Roma/fatto']);

console.log('the Questura listing');
const rel = m.parseQuesturaListing(LISTING, 'https://questure.poliziadistato.it');
check('one record per release, the link made absolute', rel.map((r) => r.url),
  ['https://questure.poliziadistato.it/it/Roma/articolo/111aaa', 'https://questure.poliziadistato.it/it/Roma/articolo/222bbb']);
check('titles read as text', rel.map((r) => r.title), ['Comunicato inventato uno', 'Comunicato inventato "due"']);
check('a release whose day is not there has none: it is not guessed', [rel.map((r) => r.published_at_utc), rel.undated], [[null, null], 2]);
const entry = (n, after) => `<div class="elenco_notizie notizia"><h3><a href="/it/Roma/articolo/${n}">Comunicato inventato ${n}</a></h3>${after}</div>`;
const listed = (...after) => m.parseQuesturaListing(after.map((a, i) => entry(i + 1, a)).join('\n'), 'https://questure.poliziadistato.it').map((r) => r.published_at_utc);
check('T-B-QG-01 the day of each release, whatever tag it is in, without an hour', listed('<div class="content"><p><em>02-07-2026</em> </p></div>', '<p> 30-06-2026 </p>', '<span class="data">29-02-2028</span>'),
  ['2026-07-02', '2026-06-30', '2028-02-29']);
check('T-B-QG-01 a release without its day does not take the one of the next', listed('<p>Sunto</p>', '<p><em>30-06-2026</em></p>'), [null, '2026-06-30']);
check('T-B-QG-01 a day inside a sentence, one that does not exist, one before the title: none', [...listed('<p>Fermato il 02-07-2026 in centro</p>', '<p><em>31-02-2026</em></p>', '<p><em>00-13-2026</em></p>'),
  m.parseQuesturaListing('<div class="elenco_notizie"><em>01-07-2026</em><h3><a href="/it/Roma/articolo/9">Inventato</a></h3></div>', 'https://questure.poliziadistato.it')[0].published_at_utc], [null, null, null, null]);
check('T-B-QG-01 the last release without its day does not take one from the rest of the page', listed('<p><em>30-06-2026</em></p>', '<p>Sunto</p></div><!-- content --><footer><em>15-01-2020</em></footer>'), ['2026-06-30', null]);
const page = { name: 'notizie_questure.poliziadistato.it_20260702T080700Z_1.html', body: entry(1, '<p><em>02-07-2026</em></p>') + entry(2, '<p>Sunto</p>') };
const day = m.newRecords({ files: [page], seen: [], retrieved_at: '2026-07-02T08:07:05.000Z' });
check('T-B-QG-02 the record keeps the day alone, and the register counts the releases without one', [day.records.map((r) => r.published_at_utc), day.outcome[0]],
  [['2026-07-02', null], { source_id: 'questure.poliziadistato.it', outcome: 'read', items: 2, new: 2, undated: 1 }]);

console.log('the Carabinieri listing (rows of the province of Rome)');
// The issuer as the listing writes it: «Comando Provinciale di» in a span of its own, the
// place after it; the part before a | is that span.
const issuer = (command) => (command.includes('|') ? `<span id=x_lblFontePrefisso>${command.split('|')[0]}&nbsp;</span>${command.split('|')[1]} <br>` : `${command} <br>`);
// The listing gives the cells of odd rows one class and those of even rows another.
const row = (when, place, title, command, cls = 'tabellaD') => `<tr><td class=${cls}>${when}<td class=${cls}><a id=x_lnk href=https://www.carabinieri.it/in-vostro-aiuto/informazioni/comunicati-stampa/${title.toLowerCase().replace(/\s+/g, '-')}><span id=x_lblLuogo>${place} - </span>${title}</a><td class=${cls}>${issuer(command)}<td class=${cls}><span id=x_lblSummary>riassunto inventato</span>`;
const CARA = `<table class="tabella footable"><thead><tr><th>Data<th>Luogo<th>Fonte<th>Sintesi<tbody>` +
  row('10/11/2026 17:27', 'Comune Inventato (RM)', 'Titolo inventato uno', 'Comando Provinciale di|Roma') +
  row('10/11/2026 16:00', 'Altro Comune (MI)', 'Titolo inventato due', 'Comando Provinciale di|Milano', 'tabellaP') +
  row('25/10/2026 02:30', 'Roma', 'Titolo inventato tre', 'Comando Provinciale di|Roma') +
  row('29/03/2026 12:00', 'Paese Inventato (RM)', 'Titolo inventato quattro', 'Compagnia di Frascati', 'tabellaP') +
  row('10/11/2026 15:00', 'Altro Comune (TO)', 'Titolo inventato cinque', 'Reparto Nazionale Inventato di Roma') + `</tbody></table>`;
const cara = m.parseCarabinieriListing(CARA, 'https://www.carabinieri.it');
check('only the rows of the province of Rome', cara.map((r) => r.title), ['Titolo inventato uno', 'Titolo inventato tre', 'Titolo inventato quattro']);
check('T-B-CC-01 the even rows, whose cells carry another class, are read like the odd ones', [cara.scanned, cara.unread], [5, 0]);
check('T-B-CC-01 a row of the province of Rome in an even place goes on', cara[2].place, 'Paese Inventato (RM)');
check('T-B-CC-01 a cell class never seen before is read too',
  m.parseCarabinieriListing(`<table><tbody>${row('10/11/2026 10:00', 'Comune Inventato (RM)', 'Inventato', 'Comando di Milano', 'altraClasse')}</table>`, 'https://www.carabinieri.it').length, 1);
const HALF = `<table><tbody>${row('10/11/2026 10:00', 'Comune Inventato (RM)', 'Inventato', 'Comando di Milano')}<tr><td class=tabellaP>10/11/2026 09:00<td class=tabellaP>senza link<td class=tabellaP>Comando inventato</table>`;
check('T-B-CC-02 a row that does not read is counted, and the others go on',
  [m.parseCarabinieriListing(HALF, 'https://www.carabinieri.it').length, m.parseCarabinieriListing(HALF, 'https://www.carabinieri.it').unread], [1, 1]);
check('T-B-CC-02 the register of the run says how many rows did not read',
  m.newRecords({ files: [{ name: 'notizie_carabinieri.it_20261110T220700Z_1.html', body: HALF }], seen: [] }).outcome[0],
  { source_id: 'carabinieri.it', outcome: 'read', items: 1, new: 1, unread_rows: 1 });
check('T-B-CC-03 the rows of a table after the listing are not its rows',
  m.parseCarabinieriListing(`<table><tbody>${row('10/11/2026 10:00', 'Altrove (MI)', 'Inventato', 'Comando di Milano')}</table><table><tr><td>altro</table>`, 'https://www.carabinieri.it').unread, 0);
check('T-B-CC-03 nor are those after a closing tag in capitals',
  m.parseCarabinieriListing(`<table><tbody>${row('10/11/2026 10:00', 'Altrove (MI)', 'Inventato', 'Comando di Milano')}</TABLE><table><tr><td>altro</table>`, 'https://www.carabinieri.it').unread, 0);
const NESTED = `<table><tbody>${row('10/11/2026 10:00', 'Comune Inventato (RM)', 'Inventato uno', 'Comando di Milano')}<table><tr><td>annidata</table>` +
  `${row('10/11/2026 09:00', 'Comune Inventato (RM)', 'Inventato due', 'Comando di Milano', 'tabellaP')}</table>`;
check('T-B-CC-03 a table inside the listing leaves it unreadable: the rows after it are never lost uncounted',
  [thrown(() => m.parseCarabinieriListing(NESTED, 'https://www.carabinieri.it')),
    m.newRecords({ files: [{ name: 'notizie_carabinieri.it_20261110T220700Z_1.html', body: NESTED }], seen: [] }).outcome[0]],
  ['a table inside the listing', { source_id: 'carabinieri.it', outcome: 'unreadable', reason: 'a table inside the listing' }]);
check('the place and its province are kept apart from the title', [cara[0].place, cara[0].province], ['Comune Inventato (RM)', 'RM']);
check('the Rome time as UTC in winter (T17)', cara[0].published_at_utc, '2026-11-10T16:27:00.000Z');
check('in summer (T17)', cara[2].published_at_utc, '2026-03-29T10:00:00.000Z');
check('the repeated hour of the October change is read as the first of the two (T17)', cara[1].published_at_utc, '2026-10-25T00:30:00.000Z');
check('a time that does not exist in Rome (the March change) is null', m.romeLocalToUtc(2026, 3, 29, 2, 30), null);
check('a listing without a row of Rome is read, with nothing new',
  m.newRecords({ files: [{ name: 'notizie_carabinieri.it_20261110T220700Z_1.html', body: `<table><tbody>${row('10/11/2026 10:00', 'Altrove (MI)', 'Inventato', 'Comando di Milano')}</tbody></table>` }], seen: [] }).outcome[0],
  { source_id: 'carabinieri.it', outcome: 'read', items: 0, new: 0 });
check('a national command based in Rome, for a place outside the province, stays out (SOURCE_REGISTRY C2)',
  cara.some((r) => r.title === 'Titolo inventato cinque'), false);
check('the issuer is read whole, the span of its first words included', cara[0].command.replace(/\s+/g, ' '), 'Comando Provinciale di Roma');
check('rows whose link no longer parses make the listing unreadable, not empty',
  m.newRecords({ files: [{ name: 'notizie_carabinieri.it_20261110T220700Z_1.html',
    body: `<table><tbody>${row('10/11/2026 10:00', 'Comune Inventato (RM)', 'Inventato', 'Comando Provinciale di|Roma').replace(/<a [^>]*>/, '<a>')}</tbody></table>` }], seen: [] }).outcome[0],
  { source_id: 'carabinieri.it', outcome: 'unreadable', reason: 'no release rows in the listing' });
check('rows whose link does not resolve make the listing unreadable, never read and empty',
  m.newRecords({ files: [{ name: 'notizie_carabinieri.it_20261110T220700Z_1.html',
    body: `<table><tbody>${row('10/11/2026 10:00', 'Comune Inventato (RM)', 'Inventato', 'Comando Provinciale di|Roma').replace(/href=\S+?>/, 'href=relativo/senza-barra>')}</tbody></table>` }], seen: [] }).outcome[0],
  { source_id: 'carabinieri.it', outcome: 'unreadable', reason: 'no release rows in the listing' });
check('a table without rows is unreadable', /no release rows/.test(thrown(() => m.parseCarabinieriListing('<table><tbody></tbody></table>', 'https://www.carabinieri.it')) || ''), true);
check('a page without the table is refused', /no table/.test(thrown(() => m.parseCarabinieriListing('<html></html>', 'https://www.carabinieri.it')) || ''), true);

console.log('records: only what was not seen before');
const files = [
  { name: 'notizie_cdn.ilfaroonline.it_20261110T220700Z_1.xml', body: RSS },
  { name: 'notizie_questure.poliziadistato.it_20261110T220700Z_1.html', body: LISTING },
  { name: 'notizie_carabinieri.it_20261110T220700Z_1.html', body: '<html></html>' },
];
const first = m.newRecords({ files, seen: [], retrieved_at: '2026-11-10T22:07:00Z' });
check('the first run gives every record', first.records.length, 4);
check('each record names its source and its saved page', [first.records[0].source_id, first.records[0].page],
  ['cdn.ilfaroonline.it', 'originali/notizie_cdn.ilfaroonline.it_20261110T220700Z_1.xml']);
check('a page that does not parse is counted', first.outcome.find((o) => o.source_id === 'carabinieri.it').outcome, 'unreadable');
const second = m.newRecords({ files, seen: first.seen, retrieved_at: '2026-11-10T23:07:00Z' });
check('the next run with the same pages gives nothing new', second.records.length, 0);
check('and says it read them', second.outcome.filter((o) => o.outcome === 'read').map((o) => o.new), [0, 0]);
check('a trailing slash or a fragment is the same URL',
  m.newRecords({ files: [{ name: 'notizie_cdn.ilfaroonline.it_20261110T230700Z_1.xml', body: RSS.replace('/primo/', '/primo#x') }], seen: first.seen }).records.length, 0);
const broken = m.newRecords({ files: [{ name: 'notizie_abitarearoma.it_20261110T220700Z_1.xml', body: '<html>non è un feed</html>' }], seen: [] });
check('a page that does not parse is counted, never read as nothing new', broken.outcome[0].outcome, 'unreadable');
const empty = m.newRecords({ files: [{ name: 'notizie_abitarearoma.it_20261110T220700Z_1.xml', body: '<rss></rss>' }], seen: [] });
check('a feed without items is unreadable too', empty.outcome[0].reason, 'no items');
check('a file that is not a collection page is a workflow error', /not a collection page/.test(thrown(() => m.newRecords({ files: [{ name: 'altro.json', body: '' }] })) || ''), true);
const many = Array.from({ length: m.SEEN_MAX + 10 }, (_, i) => `https://esempio-inventato.it/${i}`);
check('the index keeps the newest URLs', m.newRecords({ files: [], seen: many }).seen.length, m.SEEN_MAX);
check('the node does not use the URL global, which n8n does not have', /new URL\(/.test(fs.readFileSync(FILE, 'utf8')), false);

console.log('n8n adapter — exact committed file, stubbed $input/$json/$getWorkflowStaticData');
const src = fs.readFileSync(FILE, 'utf8');
const store = {};
function runNode(json, on = store, body = src) {
  const item = { json };
  return new Function('$input', '$json', 'require', '$getWorkflowStaticData', 'URL', 'URLSearchParams', body)(
    { item }, json, require, () => on, undefined, undefined).json;
}
const hour = (n) => ({ files, now: `2026-11-10T${n}:07:00Z`, log_file_name: `notizie_20261110T${n}0700Z.json` });
{
  const out = runNode(hour(22));
  check('the adapter adds the records and the file to write', [out.records.length, out.records_file_name], [4, 'notizie_righe_20261110T220700Z.json']);
  check('T-B-RS-01 reading the records does not mark them as seen', store.news_seen, undefined);
  const lost = runNode(hour(23));
  check('T-B-RS-01 when the file was not written the next run gives the same records', lost.records.map((r) => r.url), out.records.map((r) => r.url));
  runNode({ stage: 'commit', new_keys: lost.new_keys });
  check('the index is kept in the static data once the file is written', store.news_seen, first.seen);
  const again = runNode(hour('00'));
  check('nothing new, no file', [again.records.length, again.records_file_name], [0, null]);
}
check('T-B-RS-02 the commit adds to the index the run read, each key once', m.commitSeen({ seen: ['a', 'b'], new_keys: ['b', 'c'] }), ['a', 'b', 'c']);
check('T-B-RS-02 it starts an index that is not there', m.commitSeen({ new_keys: ['a'] }), ['a']);
check('T-B-RS-02 it keeps the newest URLs', [m.commitSeen({ seen: many, new_keys: ['x'] }).length, m.commitSeen({ seen: many, new_keys: ['x'] }).pop()], [m.SEEN_MAX, 'x']);
check('T-B-RS-02 a commit without its keys is a workflow error', /new_keys/.test(thrown(() => m.commitSeen({ seen: [] })) || ''), true);

console.log('the flow: the index is written after the file, and a stop is told');
{
  const load = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'workflows', f), 'utf8'));
  const flow = load('staging_B_notizie_raccolta.json');
  const node = (name) => flow.nodes.find((n) => n.name === name);
  const next = (name) => (((flow.connections[name] || {}).main || [])[0] || []).map((t) => t.node);
  const before = (name) => flow.nodes.map((n) => n.name).filter((n) => next(n).includes(name));
  check('T-B-RS-03 «Visti» comes only after «Salva righe»', [before('Visti'), before('Prepara visti'), next('Salva righe')], [['Prepara visti'], ['Salva righe'], ['Prepara visti']]);
  check('T-B-RS-03 a file that is not written stops the run before «Visti»', ['Salva originale', 'Salva registro', 'File righe', 'Salva righe']
    .filter((n) => node(n).onError || node(n).continueOnFail || node(n).disabled), []);
  const heights = ['File', 'Testo registro', 'Righe nuove?', 'Avviso?'].map((n) => node(n).position[1]);
  check('T-B-RS-03 the originals and the register are written before the records: the branches run from the top', heights, heights.slice().sort((a, b) => a - b));
  check('T-B-RS-03 both nodes are the committed file', ['Righe', 'Visti'].map((n) => node(n).parameters.jsCode === src), [true, true]);
  const righe = runNode(hour(22), {}, node('Righe').parameters.jsCode);
  const given = Object.fromEntries(node('Prepara visti').parameters.assignments.assignments.map((a) => [a.name, !/^=/.test(a.value) ? a.value
    : new Function('$', `return (${a.value.slice(3, -2)});`)((name) => ({ first: () => ({ json: name === 'Righe' ? righe : null }) }))]));
  const kept = {};
  runNode(given, kept, node('Visti').parameters.jsCode);
  check('T-B-RS-03 «Prepara visti» gives «Visti» the keys of «Righe»', kept.news_seen, first.seen);
  check('T-B-RS-04 a run that stops reaches staging_B_avviso', flow.settings.errorWorkflow, load('staging_B_avviso.json').id);
}

console.log('');
if (failures === 0) {
  console.log(`ALL PASS (${checks} checks)`);
  process.exit(0);
} else {
  console.log(`${failures} of ${checks} checks FAILED`);
  process.exit(1);
}

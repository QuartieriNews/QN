#!/usr/bin/env node
/**
 * Channel B, a run of the grouping on its Data tables (code-nodes/news-group.js, «the rows of
 * the Data tables»): what staging_B_raggruppamento reads, asks, saves and writes, run after run
 * (docs/pilota/B_RAGGRUPPAMENTO.md, sections 6 and 8). A stand-in walks the stages in the order
 * of the workflow, through the n8n adapters evaluated from the exact committed files, with the
 * tables and Drive in memory and a model that answers from the title. No network and no model:
 * every record and answer is invented (AGENTS.md rule 5).
 *
 * Run:  node tests/test_news_run.js   (exit 0 and "ALL PASS" required)
 */

'use strict';

const fs = require('fs');
const path = require('path');

const CODE = path.join(__dirname, '..', 'code-nodes');
const g = require(path.join(CODE, 'news-group.js'));
const { PUBLISHABLE } = require(path.join(CODE, 'news-fact.js'));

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

/** A Code node: the exact file on one item, whose JSON goes through text as between two nodes. */
const node = (file) => {
  const src = fs.readFileSync(path.join(CODE, file), 'utf8');
  return (input) => {
    const json = JSON.parse(JSON.stringify(input));
    return JSON.parse(JSON.stringify(new Function('$input', '$json', 'require', 'module', src)({ item: { json } }, json, require, { exports: {} }).json));
  };
};
const group = node('news-group.js');
const model = node('news-model.js');
const fact = node('news-fact.js');

/* ----- invented records: the title says what the stand-in model answers ------ */

const HOST = { faro: ['cdn.ilfaroonline.it', 'https://www.ilfaroonline.it/2026/11/'], abit: ['abitarearoma.it', 'https://www.abitarearoma.it/'],
  quest: ['questure.poliziadistato.it', 'https://questure.poliziadistato.it/it/Roma/articolo/'] };
const record = (src, slug, inizio, title) => ({ source_id: HOST[src][0], page: `originali/notizie_${HOST[src][0]}_${inizio}_1.xml`,
  retrieved_at: '2026-11-11T08:00:05.000Z', url: `${HOST[src][1]}${slug}/`, title, published_at_utc: '2026-11-11T07:00:00Z', categories: [], agency: false });
const F = ['20261111T080000Z', '20261111T090000Z', '20261111T100000Z'];
/** Three hours: the same fire in two outlets, a rescue between them, a notice, a robbery told twice. */
const DRIVE = {
  [F[0]]: [record('faro', 'uno', F[0], 'incendio|via dei Mandorli Finti|70|2'), record('abit', 'due', F[0], 'soccorso|via Comete|30|1')],
  [F[1]]: [record('abit', 'tre', F[1], 'incendio|via dei Mandorli Finti|70|2'), record('faro', 'quattro', F[1], 'avviso')],
  [F[2]]: [record('quest', 'cinque', F[2], 'rapina|piazza dei Tigli|41|3'), record('faro', 'sei', F[2], 'rapina|piazza dei Tigli|41|3')],
};

function answerTo(body) {
  const asked = JSON.parse(body.messages[1].content);
  const answer = {};
  if (asked.fatti) {
    const mine = asked.scheda_nuova;
    answer.giudizi = asked.fatti.map((f) => {
      const same = f.schede.find((s) => s.tipo === mine.tipo && s.luoghi[0].testo === mine.luoghi[0].testo);
      return same ? { fatto: f.fatto, verdetto: 'stesso', prove: { scheda: same.scheda, luogo: mine.luoghi[0].testo, dettagli: mine.dettagli } }
        : { fatto: f.fatto, verdetto: 'diverso', prove: null };
    });
  } else {
    const [tipo, where, eta, persone] = asked.titolo.split('|');
    const [via, livello] = [String(where).replace(/^q /, ''), /^q /.test(where) ? 'quartiere' : 'via'];
    const cronaca = tipo !== 'avviso';
    answer.schede = [{ ambito: cronaca ? 'cronaca' : 'non_cronaca', tipo: cronaca ? tipo : null, tema: cronaca ? null : 'servizi_avvisi', data_fatto: null,
      luoghi: cronaca ? [{ testo: via, livello }] : [], dettagli: cronaca ? [{ genere: 'eta', valore: Number(eta) }, { genere: 'persone', valore: Number(persone) }] : [],
      nel_comune: true, persone: false, fatto_minore: false, fa_nomi: tipo === 'furto', aggiornamento: null, sintesi: 'Un fatto inventato.' }];
  }
  return { statusCode: 200, body: { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(answer) } }],
    usage: { prompt_tokens: 1000, completion_tokens: 100, prompt_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 } } } };
}

/** The pages the records were read in: a feed for the press, a listing for the Questura. The
 *  notice is not in its page any more: its title alone is what the model reads. */
const pagesOf = (drive) => {
  const pages = new Map();
  for (const r of Object.values(drive).filter(Array.isArray).flat()) {
    const seen = r.title === 'avviso' ? '' : r.page.endsWith('.html') ? `<div class="elenco_notizie"><h3><a href="${r.url}">${r.title}</a></h3></div>`
      : `<item><link>${r.url}</link><description>${r.title.split('|').join(' ')}</description></item>`;
    pages.set(r.page, (pages.get(r.page) || '<rss>') + seen);
  }
  return [...pages].map(([name, body]) => ({ name: name.replace('originali/', ''), body }));
};

const world = () => ({ schede: [], esercizio: [{ chiave: 'corsa', tipo: 'corsa', presa_di: '', presa_scade: '', fatto: '{}' }], confronto: [], calls: 0, costi: [] });
const upsert = (table, row) => {
  const at = table.findIndex((r) => r.chiave === row.chiave);
  if (at < 0) table.push(row); else table[at] = Object.assign({}, table[at], row);
};
let clock = Date.parse('2026-11-15T10:00:00.000Z');
let execution = 100;

/** One run of the workflow. `fail(body, n)` gives the answer of the n-th call instead of the
 *  stand-in model; `cut` stops the run at a step (`presa`, `schede`, `giudizi`, `fatti`) or after
 *  that many facts are written; `pages` are the pages Drive gives; the rest are the parameters. */
function run(w, opts) {
  const o = Object.assign({ da: F[0], a: F[2], max: 9, tetto_usd: 1, riaccendi: false, drive: DRIVE, fail: () => null, cut: Infinity, giri: 8, versione: 'v1' }, opts);
  const cutHere = (at) => (o.cut === at ? { presa: true, tagliata: true, calls: w.calls - calls0 } : null);
  const calls0 = w.calls;
  const pages = o.pages || pagesOf(o.drive);
  clock += 10 * 60 * 1000;
  execution += 1;
  const now = new Date(o.now || clock).toISOString();
  const execution_id = String(execution);
  const corsa = () => w.esercizio.find((r) => r.chiave === 'corsa');
  const { presa } = group({ stage: 'lease', corsa: corsa(), execution_id, now, riaccendi: o.riaccendi, da: o.da, a: o.a });
  if (!presa.libera) return { presa: false };
  Object.assign(corsa(), presa.riga);
  if (cutHere('presa')) return cutHere('presa');
  const { stato } = presa;
  const call = (body) => { w.calls += 1; return o.fail(body, w.calls) || answerTo(body); };
  const save = (item) => { const read = model(item); const row = group(read); upsert(w.schede, row); return row; };

  const elenco = o.elenco || { files: Object.keys(o.drive).map((i) => ({ id: `id-${i}`, name: `notizie_righe_${i}.json` })) };
  const plan = group({ stage: 'plan', elenco, rows: w.schede, stato, da: o.da, a: o.a, max: o.max });
  let records = { records: [], fermi: [], chiedi: [], ricerche: [] };
  if (plan.files.length) {
    records = group({ stage: 'prepare', files: plan.files.map((f) => ({ name: f.name, body: typeof o.drive[f.inizio] === 'string' ? o.drive[f.inizio]
      : JSON.stringify({ records: o.drive[f.inizio] }) })), rows: w.schede, stato, tetto_usd: o.tetto_usd, cartella: 'CARTELLA', max_record: o.max_record });
  }
  let senza_pagina = [];
  if (records.chiedi.length) {
    const ask = model({ stage: 'ask_schede', chiedi: records.chiedi, pages, prompt: o.prompt || 'prompt inventato' });
    senza_pagina = ask.senza_pagina;
    for (const x of ask.richieste) save({ stage: 'answer', response: call(x.body), record: x.record, senza_testo: x.senza_testo, testo_tagliato: x.testo_tagliato,
      letto: JSON.parse(x.body.messages[1].content), prompt: o.prompt || 'prompt inventato', salvata: x.record.salvata, execution_id, now });
  }
  if (cutHere('schede')) return cutHere('schede');
  const mine = { records: records.records, senza_pagina, restano: plan.restano, stato, execution_id, now, tetto_usd: o.tetto_usd };
  for (let giro = 0; giro < o.giri; giro += 1) {
    const { richieste } = group(Object.assign({ stage: 'missing', rows: w.schede, tabelle: { esercizio: w.esercizio, confronto: w.confronto }, max: 40 }, mine));
    if (!richieste.length) break;
    for (const x of richieste) {
      const { body } = model(Object.assign({ stage: 'ask_giudizio', prompt: 'prompt inventato' }, x));
      save({ stage: 'answer', response: call(body), scheda_id: x.scheda_id, lista: x.lista, lista_key: x.lista_key, ordine: x.ordine, prompt: 'confronto inventato', salvata: x.salvata, execution_id, now });
    }
  }
  if (cutHere('giudizi')) return cutHere('giudizi');
  const end = group(Object.assign({ stage: 'place', rows: w.schede, tabelle: { esercizio: w.esercizio, confronto: w.confronto }, files: plan.files, persi: plan.persi,
    fermi: records.fermi, rimandati: records.rimandati, versione: o.versione }, mine));
  let written = 0;
  for (const x of end.scrivi) {
    if (written >= o.cut) return { presa: true, tagliata: true, calls: w.calls - calls0 };
    const { pubblicazione } = fact(x);
    upsert(w[x.regola], group({ stage: 'fact', fact: x.fact, pubblicazione, versione: o.versione, execution_id, now }));
    written += 1;
  }
  if (cutHere('fatti')) return cutHere('fatti');
  for (const row of end.righe) upsert(w.schede, row);
  w.costi.push(...model({ stage: 'costs', calls: end.calls, execution_id, now }).costi);
  Object.assign(corsa(), end.corsa);
  return Object.assign({}, end, { presa: true, plan, records, calls: w.calls - calls0 });
}

/** The facts of a rule, without the instant of their first write. */
const facts = (w, regola) => w[regola].filter((r) => r.tipo === 'fatto').map((r) => JSON.parse(r.fatto)).map((f) => [f.content_id.slice(-6), f.stato, f.schede.map((s) => [s.url, s.ruolo])]).sort();
const opened = (w) => w.esercizio.filter((r) => r.tipo === 'fatto').map((r) => [r.chiave, r.aperto_il]).sort();

const clean = world();
const first = run(clean);
const both = (w) => [facts(w, 'esercizio'), facts(w, 'confronto')];
const CLEAN = both(clean);
const ERROR = { statusCode: 500, body: '{}' };
/** The two refusals of the service, as it writes them: too many requests, and no credit. */
const RATE = { statusCode: 429, body: { error: { message: 'Parole del servizio, conto org-Inventato1.', type: 'tokens', param: null, code: 'rate_limit_exceeded' } } };
const CREDIT = { statusCode: 429, body: { error: { message: 'Parole del servizio, conto org-Inventato1.', type: 'insufficient_quota', param: null, code: 'credit_balance_exhausted' } } };

console.log('T-B-R2-20 a clean run');
check('T-B-R2-20 six records asked once, and the judgments of the two that have a likeness', [first.calls, first.rapporto.record, first.rapporto.file_letti], [6 + first.rapporto.chiamate.giudizi, 6, 3]);
check('T-B-R2-20 three facts, two of them with two sources', facts(clean, 'esercizio').map((f) => f[2].length).sort(), [1, 2, 2]);
check('T-B-R2-20 the notice is saved and takes no place', [clean.schede.filter((r) => r.tipo === 'schede').length, first.rapporto.regole.esercizio.schede], [6, 5]);
const says = (categoria) => (PUBLISHABLE.includes(categoria) ? 'si' : 'no');
check('T-B-R2-20 the row of a fact says its category and whether news-fact.js publishes it', clean.esercizio.filter((r) => r.tipo === 'fatto')
  .map((r) => [r.categoria, r.pubblicabile, r.schede]).sort(), ['stampa_due_fonti', 'stampa_una_fonte', 'ufficiale'].map((c) => [c, says(c), c === 'stampa_una_fonte' ? 1 : 2]));
check('T-B-R2-20 a fact of the comparison rule is never published', [...new Set(clean.confronto.map((r) => `${r.pubblicabile} ${r.motivo}`))], ['no regola_confronto']);
check('T-B-R2-20 the scheda asked with its title alone says so', first.rapporto.motivi, { senza_testo: 1 });
check('T-B-R2-20 the lease is free and nothing is left open', [clean.esercizio[0].presa_di, JSON.parse(clean.esercizio[0].fatto)], ['', { aperte: [], segnalibro: null, mancate_di_fila: 0, tagliate: false }]);
check('T-B-R2-20 the cost rows add up to what the answers cost', Math.abs(clean.costi.reduce((t, c) => t + c.usd, 0) - clean.schede.reduce((t, r) => t + (r.usd || 0), 0)) < 1e-8, true);

console.log('T-B-R2-21 the same run again (section 8, points 3 and 4)');
{
  const w = JSON.parse(JSON.stringify(clean));
  const before = JSON.stringify([w.esercizio.slice(1), w.confronto]);
  const again = run(w);
  check('T-B-R2-21 no call, no file, nothing written', [again.calls, again.plan.files.length, again.scrivi.length], [0, 0, 0]);
  check('T-B-R2-21 the tables of facts are the same to the byte', JSON.stringify([w.esercizio.slice(1), w.confronto]) === before, true);
  w.esercizio = w.esercizio.slice(0, 1);
  w.confronto = [];
  const refilled = run(w);
  check('T-B-R2-21 the tables of facts emptied: no call, the same facts', [refilled.calls, both(w)], [0, CLEAN]);
}

console.log('T-B-R2-22 a run cut while it writes the facts');
for (const cut of [0, 1, 2, 4]) {
  const w = world();
  run(w, { cut });
  const saved = new Map(opened(w));
  check(`T-B-R2-22 cut after ${cut}: the lease keeps the others out until it expires`, run(w, { now: clock + 60 * 1000 }).presa, false);
  const next = run(w);
  check(`T-B-R2-22 cut after ${cut}: the next run gives the facts of a clean one, and pays at most one judgment, whose list has changed`, [next.calls < 2, both(w)], [true, CLEAN]);
  check(`T-B-R2-22 cut after ${cut}: a fact already written keeps the instant it was opened`, opened(w).filter(([id, at]) => saved.has(id) && saved.get(id) !== at), []);
}

console.log('T-B-R2-23 one file at a time');
{
  const w = world();
  const runs = [run(w, { max: 1 }), run(w, { max: 1 }), run(w, { max: 1 })];
  check('T-B-R2-23 the oldest file first, and those that stay', runs.map((r) => [r.plan.files.map((f) => f.inizio), r.plan.restano]), [[[F[0]], [F[1], F[2]]], [[F[1]], [F[2]]], [[F[2]], []]]);
  check('T-B-R2-23 the same facts as in one run', both(w), CLEAN);
}

console.log('T-B-R2-24 answers that do not come (section 6)');
const isSchede = (body) => !JSON.parse(body.messages[1].content).fatti;
const titled = (body, t) => isSchede(body) && JSON.parse(body.messages[1].content).titolo.startsWith(t);
{
  const w = world();
  const miss = run(w, { fail: (body) => (titled(body, 'soccorso') ? ERROR : null) });
  const row = () => w.schede.find((r) => r.record_id === 'https://abitarearoma.it/due');
  check('T-B-R2-24 the record waits, with its motive, and holds the ones after it', [row().stato, row().tentativi, row().motivo, miss.rapporto.segnalibro, facts(w, 'esercizio').length], ['mancata', 1, 'http_500', F[0], 1]);
  const next = run(w);
  check('T-B-R2-24 the next run reads its file again and asks for it alone, and the facts are those of a clean run', [next.plan.files.map((f) => f.inizio), next.records.chiedi.length, both(w)], [[F[0]], 1, CLEAN]);
}
{
  const w = world();
  const bad = { fail: (body) => (titled(body, 'soccorso') ? { statusCode: 200, body: { choices: [{ finish_reason: 'stop', message: { content: '{"schede":[]}' } }],
    usage: { prompt_tokens: 1000, completion_tokens: 10 } } } : null) };
  run(w, bad);
  run(w, bad);
  const last = run(w, bad);
  const row = w.schede.find((r) => r.record_id === 'https://abitarearoma.it/due');
  check('T-B-R2-24 an answer out of form three times stops the record, and the others take their place', [row.stato, row.tentativi, row.motivo, facts(w, 'esercizio').length,
    last.rapporto.segnalibro], ['fermo', 3, 'nessuna_scheda', 2, null]);
  check('T-B-R2-24 every try is paid', row.usd > 0 && Math.abs(row.usd - 3 * (1000 * 0.1 + 10 * 0.5) / 1e6) < 1e-9, true);
  check('T-B-R2-24 a stopped record is not asked again', run(w).calls, 0);
}
{
  const w = world();
  for (let i = 0; i < 4; i += 1) run(w, { fail: (body) => (titled(body, 'soccorso') ? { statusCode: 429, body: '{}' } : null) });
  const row = w.schede.find((r) => r.record_id === 'https://abitarearoma.it/due');
  check('T-B-R2-24 a rate limit is no try: the record keeps waiting', [row.stato, row.tentativi], ['mancata', 0]);
  check('T-B-R2-24 …and five of them in a row are not five missed answers', run(world(), { fail: () => ({ statusCode: 429, body: '{}' }) }).fermata, false);
}
{
  const w = world();
  const bad = { fail: (body) => (!isSchede(body) && JSON.parse(body.messages[1].content).scheda_nuova.tipo === 'incendio' ? ERROR : null) };
  const sent = [];
  for (let i = 0; i < 3; i += 1) {
    run(w, { fail: (body) => { const out = bad.fail(body); if (out) sent.push(`${i} ${body.messages[1].content}`); return out; } });
  }
  check('T-B-R2-24 a judgment missed is not sent again in the same run', [sent.length > 0, new Set(sent).size], [true, sent.length]);
  const doubts = w.esercizio.filter((r) => r.stato === 'in_dubbio').map((r) => JSON.parse(r.fatto).dubbio.motivi[0].motivo);
  check('T-B-R2-24 a judgment missed in three runs sends the scheda in doubt', doubts, ['risposta']);
}

console.log('T-B-R2-25 five answers missed in a row, and the bound of the spend');
{
  const w = world();
  const down = run(w, { fail: () => ERROR });
  check('T-B-R2-25 the steps stop, with the alert', [down.fermata, JSON.parse(w.esercizio[0].fatto).mancate_di_fila], [true, 5]);
  const next = run(w);
  check('T-B-R2-25 the next run asks nothing, and still says it', [next.calls, next.fermata], [0, true]);
  const back = run(w, { riaccendi: true });
  check('T-B-R2-25 started again by the coordinator, it takes the work up', [back.fermata, both(w)], [false, CLEAN]);
}
{
  const w = world();
  const poor = run(w, { tetto_usd: 0 });
  check('T-B-R2-25 at the bound of the spend no call goes, and no file counts as read', [poor.calls, poor.rapporto.file_letti, facts(w, 'esercizio')], [0, 0, []]);
  check('T-B-R2-25 with a bound again, the same facts', [run(w).calls > 0, both(w)], [true, CLEAN]);
}

console.log('T-B-R2-26 the files and the records');
{
  const plan = (opts) => g.pendingFiles(Object.assign({ elenco: { files: [F[2], F[0], F[1], F[0]].map((i, k) => ({ id: String(k), name: `notizie_righe_${i}.json` })).concat({ id: 'x', name: 'altro.json' }) },
    rows: [], da: F[0], a: F[2], max: 9 }, opts)).files.map((f) => f.inizio);
  check('T-B-R2-26 in reading order, each once, only files of records', plan(), F);
  check('T-B-R2-26 only the days asked', [plan({ da: F[1] }), plan({ a: F[1] })], [[F[1], F[2]], [F[0], F[1]]]);
  check('T-B-R2-26 a list cut by Drive stops the run', thrown(() => plan({ elenco: { files: [], nextPageToken: 'x' } })), 'elenco_incompleto');
  const w = world();
  const drive = { [F[0]]: [DRIVE[F[0]][0]], [F[1]]: [record('faro', 'uno', F[1], 'furto|via Comete|30|1'), Object.assign(record('faro', 'sette', F[1], 'x'), { published_at_utc: 'ieri' })] };
  run(w, { drive, max: 1 });
  const second = run(w, { drive, max: 1 });
  check('T-B-R2-26 a record already read in another file stops, and so does one that does not read; nothing is asked', [second.records.fermi.map((x) => x.motivo), second.calls,
    second.rapporto.record_fermi], [['record_ripetuto', 'data_illeggibile'], 0, 2]);
  const { ricerche } = g.toAsk({ records: Array.from({ length: 30 }, (_, i) => ({ stato: 'pronto', record_id: `r${i}`, inizio: F[0], index: i, page: `originali/p${i}.xml` })), rows: [],
    cartella: 'C', permesso: { ok: true } });
  check('T-B-R2-26 the pages are looked for by name, twenty-five at a time', [ricerche.length, ricerche[1].q], [2,
    "'C' in parents and trashed = false and (name = 'p25.xml' or name = 'p26.xml' or name = 'p27.xml' or name = 'p28.xml' or name = 'p29.xml')"]);
}

console.log('T-B-R2-27 the lease');
{
  const take = (corsa, now) => g.takeLease({ corsa: Object.assign({ chiave: 'corsa' }, corsa), execution_id: 7, now: now || '2026-11-15T10:00:00.000Z' });
  check('T-B-R2-27 free when nobody has it, or its time is over', [take({ presa_di: '' }).libera, take({ presa_di: '6', presa_scade: '2026-11-15T10:00:00.000Z' }).libera], [true, true]);
  check('T-B-R2-27 taken while it runs', take({ presa_di: '6', presa_scade: '2026-11-15T10:00:01.000Z' }).libera, false);
  check('T-B-R2-27 …or its time does not read; a lease run out is taken by its own time', [take({ presa_di: '6', presa_scade: 'ieri' }).libera, take({ presa_di: '6', presa_scade: '2026-11-15T10:00:00.000Z' }).prima], [true, '2026-11-15T10:00:00.000Z']);
  check('T-B-R2-27 a row made by hand may hold no time: the lease is taken on what the row holds', [null, ''].map((x) => [take({ presa_di: '', presa_scade: x }).libera, take({ presa_di: '', presa_scade: x }).prima]), [[true, null], [true, '']]);
  check('T-B-R2-27 it lasts ten minutes', take({}).riga.presa_scade, '2026-11-15T10:10:00.000Z');
  check('T-B-R2-27 a table without its row stops the run', thrown(() => g.takeLease({ corsa: {}, execution_id: 7, now: '2026-11-15T10:00:00.000Z' })), 'corsa_missing');
}

const rowsOf = (w, regola) => w[regola].filter((r) => r.tipo === 'fatto');
/** Where each scheda is, by the slug of its record: one fact only, or the test sees it. */
const where = (w) => rowsOf(w, 'esercizio').flatMap((r) => JSON.parse(r.fatto).schede.map((t) => [t.record_id.split('/').pop(), r.chiave.slice(-6), r.stato, r.pubblicabile])).sort();
const G = ['20261115T110000Z', '20261116T110000Z', '20261117T110000Z'];
/** The same fire or theft told by an article on the 15th, the Questura on the 16th, another outlet on the 17th. */
const told = (what) => Object.fromEntries(G.map((i, k) => { const r = record(['abit', 'quest', 'faro'][k], ['primo', 'ente', 'terzo'][k], i, `${what}|via dei Mandorli Finti|70|2`);
  return [i, [Object.assign(r, { published_at_utc: `2026-11-1${5 + k}T07:00:00Z`, retrieved_at: `2026-11-1${5 + k}T11:00:05.000Z` })]]; }));

console.log('T-B-R2-28 what a run cut before its end has written stays (section 6)');
{
  const drive = told('incendio');
  const w = world();
  run(w, { drive, da: G[1], a: G[1] });
  run(w, { drive, da: G[0], a: G[1] });
  const before = where(w);
  check('T-B-R2-28 the newer file read first: the release opened the fact, the older article joined it', before.map((x) => x[0]), ['ente', 'primo']);
  run(w, { drive, da: G[0], a: G[1], cut: 'presa' });
  const next = run(w, { drive, da: G[0], a: G[1] });
  check('T-B-R2-28 a cut after it: one row, the same id, no call, nothing to write', [where(w), next.calls, next.scrivi.length], [before, 0, 0]);
  run(w, { drive, da: G[0], a: G[2], cut: 'fatti' });
  const after = run(w, { drive, da: G[0], a: G[2] });
  check('T-B-R2-28 a third article joined in a cut run keeps its place: nothing to pay or to write', [after.calls, after.scrivi.length], [0, 0]);
  check('T-B-R2-28 a third article finds one fact, and joins it', where(w).map((x) => x.slice(1)), Array(3).fill(before[0].slice(1)));
}
for (const [cut, again] of [['fatti'], [1], ['fatti', 'presa']]) {
  const drive = told('incendio');
  const w = world();
  run(w, { drive, da: G[1], a: G[1], cut });
  if (again) run(w, { drive, da: G[1], a: G[1], cut: again });
  const seen = where(w)[0];
  const next = run(w, { drive, da: G[0], a: G[1] });
  check(`T-B-R2-28 cut at ${[cut, again].filter(Boolean).join(' and ')}, then a wider window: the older article joins the fact already seen, under its id`, [where(w), next.rapporto.corse_tagliate.length],
    [[seen, ['primo', ...seen.slice(1)]], again ? 2 : 1]);
  check(`T-B-R2-28 cut at ${cut}: the run after writes nothing`, run(w, { drive, da: G[0], a: G[1] }).scrivi.length, 0);
}
{
  const drive = told('furto'); // the stand-in model says that a theft names its persons
  const w = world();
  run(w, { drive, da: G[1], a: G[1], cut: 'fatti' });
  run(w, { drive, da: G[0], a: G[1] });
  check('T-B-R2-28 the release a cut run published stays, and the older article is the one in doubt for the names', where(w).map((x) => [x[0], x[2], x[3]]), [['ente', 'aperto', 'si'], ['primo', 'in_dubbio', 'no']]);
}
{
  const drive = told('incendio');
  const w = world();
  for (let i = 0; i < 3; i += 1) run(w, { drive, fail: (body) => (isSchede(body) && JSON.parse(body.messages[1].content).fonte.startsWith('articolo') && JSON.parse(body.messages[1].content).giorno_pubblicazione === '2026-11-15'
    ? ERROR : null), da: G[0], a: G[1] });
  const row = w.schede.find((r) => String(r.record_id).endsWith('/primo'));
  check('T-B-R2-28 a record that stopped holds no one, and is in the report of every run', [row.stato, where(w).map((x) => x[0]), run(w, { drive, da: G[0], a: G[1] }).rapporto.fermi],
    ['fermo', ['ente'], [{ record_id: row.record_id, inizio: G[0], index: 0, motivo: 'http_500' }]]);
  const id = where(w)[0][1];
  Object.assign(row, { stato: 'mancata', tentativi: 0, record: JSON.stringify(Object.assign(JSON.parse(row.record), { ripartito: true })) });
  const judged = run(JSON.parse(JSON.stringify(w)), { drive, da: G[0], a: G[2], fail: (body) => (!isSchede(body) && JSON.parse(body.messages[1].content).scheda_nuova.pubblicata === '2026-11-15' ? ERROR : null) });
  check('T-B-R2-28 started again by hand, it is not the one that holds the others while its judgment is missing', judged.rapporto.regole.esercizio.trattiene.split('/').pop(), 'terzo');
  run(w, { drive, da: G[0], a: G[2], fail: (body) => (JSON.parse(body.messages[1].content).giorno_pubblicazione === '2026-11-15' ? ERROR : null) });
  check('T-B-R2-28 started again by hand and missed once more, it still holds no one', [JSON.parse(row.record).ripartito, where(w).map((x) => x[0])], [true, ['ente', 'terzo']]);
  run(w, { drive, da: G[0], a: G[2] });
  run(w, { drive, da: G[0], a: G[2], cut: 'presa' });
  run(w, { drive, da: G[0], a: G[2] });
  check('T-B-R2-28 …it takes its place out of order, and a cut after it changes no id', where(w).map((x) => x.slice(0, 2)), [['ente', id], ['primo', id], ['terzo', id]]);
}

{
  const w = world();
  const bad = (body) => (titled(body, 'soccorso') ? ERROR : null);
  for (let i = 0; i < 3; i += 1) run(w, { a: F[0], fail: bad });
  const [uno, due] = ['/uno', '/due'].map((x) => w.schede.find((r) => String(r.record_id).endsWith(x)));
  Object.assign(uno, { stato: 'mancata', tentativi: 0 });
  const next = run(w, { a: F[0] });
  check('T-B-R2-28 a file read again for one record does not ask again for the one that stopped', [next.plan.files.length, next.rapporto.chiamate.schede, due.stato, due.tentativi], [1, 1, 'fermo', 3]);
}

/** Two articles of one quartiere, the same fact for the rule in use alone (DEC-055, question 1); then two more. */
const QUARTER = Object.fromEntries(G.concat('20261117T120000Z').map((i, k) => [i, [Object.assign(record(k % 2 ? 'faro' : 'abit', `q${k}`, i, `incendio|q Borgata Finta|70|${k === 3 ? 3 : 2}`),
  { published_at_utc: `2026-11-1${5 + k}T07:00:00Z`, retrieved_at: `2026-11-1${5 + k}T11:00:05.000Z` })]]));
const DAYS = { drive: QUARTER, da: G[0], a: '20261117T120000Z' };

console.log('T-B-R2-38 a scheda with another list in each rule');
{
  const w = world();
  const out = run(w, DAYS);
  const lists = w.schede.filter((r) => r.tipo === 'giudizio' && r.record_id.endsWith('/q2#1')).length;
  check('T-B-R2-38 both judgments are asked, kept and read', [lists, Object.values(out.rapporto.regole).map((r) => r.in_attesa), facts(w, 'confronto').length, facts(w, 'esercizio').map((f) => f[2].length)], [2, [0, 0], 4, [1, 3]]);
  const late = world();
  const fail = (body) => { const x = JSON.parse(body.messages[1].content); if (!x.fatti) return null; const n = x.scheda_nuova.dettagli.find((d) => d.genere === 'persone').valore;
    return n === 3 || x.fatti.length === 2 ? ERROR : null; };
  const held = run(late, Object.assign({ fail }, DAYS));
  const two = world();
  const third = (body) => { const x = JSON.parse(body.messages[1].content); return x.fatti && x.scheda_nuova.pubblicata === '2026-11-17' ? x.fatti.length : 0; };
  run(two, Object.assign({}, DAYS, { a: G[2], fail: (body) => (third(body) === 1 ? ERROR : third(body) && Object.assign(answerTo(body), { body: { choices: [], usage: { prompt_tokens: 1000, completion_tokens: 10 } } })) }));
  run(two, Object.assign({}, DAYS, { a: G[2] }));
  check('T-B-R2-38 each of the two missed: asked again, each with its own call before it', two.schede.filter((r) => r.tipo === 'giudizio' && r.record_id.endsWith('/q2#1')).map((r) => JSON.parse(r.uso).map((c) => Boolean(c.uso))).sort(), [[false, true], [true, true]]);
  check('T-B-R2-38 the bookmark is the oldest file of the two rules, and is written', [held.rapporto.segnalibro, JSON.parse(late.esercizio[0].fatto).segnalibro], [G[2], G[2]]);
}

console.log('T-B-R2-29 what a cut run paid and missed is not lost');
const paid = (w) => [...new Map(w.costi.map((c) => [c.id, c.usd])).values()].reduce((t, x) => t + x, 0);
const spent = (w) => w.schede.reduce((t, r) => t + (r.usd || 0), 0);
const near = (a, b) => Math.abs(a - b) < 1e-8;
for (const cut of ['schede', 'giudizi', 'fatti']) {
  const w = world();
  run(w, { cut });
  const run1 = String(execution);
  run(w);
  check(`T-B-R2-29 cut at ${cut}: the next run writes its spend, under the run that paid`, [near(paid(w), spent(w)), w.costi.some((c) => c.execution_id === run1)], [true, true]);
  const n = w.costi.length;
  run(w);
  check(`T-B-R2-29 cut at ${cut}: …once`, w.costi.length, n);
}
{
  const w = world();
  const bad = (body) => (titled(body, 'soccorso') ? { statusCode: 200, body: { choices: [{ finish_reason: 'stop', message: { content: '{"schede":[]}' } }], usage: { prompt_tokens: 1000, completion_tokens: 10 } } } : null);
  run(w, { fail: bad, cut: 'schede' });
  run(w, { max: 1 });
  run(w);
  check('T-B-R2-29 an answer paid in a cut run and asked again: both calls are in the row and in the costs', [JSON.parse(w.schede.find((r) => String(r.record_id).endsWith('/due')).uso).length, near(paid(w), spent(w))], [2, true]);
  const down = world();
  run(down, { cut: 'schede', fail: () => ERROR });
  const next = run(down, { fail: () => ERROR });
  check('T-B-R2-29 the answers missed in a cut run stop the steps: no try is burnt, and the alert says why', [next.calls, next.fermata, next.avviso,
    down.schede.filter((r) => r.stato === 'fermo').length], [0, true, 'mancate_di_fila', 0]);
  const hot = world();
  run(hot, { cut: 'schede', fail: () => ERROR });
  check('T-B-R2-29 …also right after the cut', [run(hot, { riaccendi: true }).fermata, both(hot)], [false, CLEAN]);
  check('T-B-R2-29 started again by the coordinator, the work goes on', [run(down, { riaccendi: true }).fermata, both(down)], [false, CLEAN]);
}
{
  const w = world();
  run(w, { max: 1, a: F[0] });
  run(w, { max: 1 });
  check('T-B-R2-29 each run pays its own calls, once', [near(paid(w), spent(w)), w.costi.length === new Set(w.costi.map((c) => c.id)).size], [true, true]);
}

console.log('T-B-R2-31 a missed answer whose file is out of the days asked, or lost');
for (const [how, file] of [['is gone', {}], ['does not read', { [F[0]]: '{"records": [' }]]) {
  const w = world();
  const held = run(w, { fail: (body) => (titled(body, 'soccorso') ? ERROR : null) }).rapporto.regole.esercizio.trattiene;
  const drive = Object.assign({}, DRIVE, { [F[0]]: undefined }, file);
  if (!file[F[0]]) delete drive[F[0]];
  const out = run(w, { drive });
  const after = run(w, { drive });
  check(`T-B-R2-31 its file ${how}: the report said who held the others; that record alone stops, and they take their place`, [held, w.schede.filter((r) => r.stato === 'fermo').map((r) => r.record_id), out.rapporto.fermi.map((x) => x.motivo).filter((x) => x !== 'file_illeggibile'),
    out.rapporto.regole.esercizio.trattiene === held, facts(w, 'esercizio').length, after.plan.files], ['https://abitarearoma.it/due', [held], ['record_non_trovato'], false, 2, []]);
}
{
  const w = world();
  run(w, { a: F[0], fail: (body) => (titled(body, 'soccorso') ? ERROR : null) });
  const next = run(w, { da: F[1] });
  const two = world();
  const waiting = run(two, { fail: (body) => (titled(body, 'soccorso') || (isSchede(body) && titled(body, 'rapina')) ? ERROR : null) });
  run(two, { max: 1, fail: () => ERROR });
  check('T-B-R2-31 of the records that wait the report names the first; one whose file this run did not look at still waits', [waiting.rapporto.regole.esercizio.trattiene.split('/').pop(), two.schede.filter((r) => r.stato === 'fermo').length], ['due', 0]);
  check('T-B-R2-31 its file is read again all the same, and nobody waits for ever', [next.plan.files.map((f) => f.inizio), both(w)], [F, CLEAN]);
}

console.log('T-B-R2-32 what the report says (sections 6 and 8, DEC-050 point 1)');
{
  const r = first.rapporto;
  check('T-B-R2-32 the schede by ambito and theme, the answers of each prompt', [r.ambiti, r.temi, Object.values(r.prompt.schede), Object.keys(r.prompt.schede)[0].length],
    [{ cronaca: 5, non_cronaca: 1 }, { servizi_avvisi: 1 }, [6], 16]);
  check('T-B-R2-32 calls sent, none with an unknown use, rows read', [r.chiamate.schede, r.chiamate.senza_uso, r.avviso, r.righe_lette], [6, 0, null, clean.schede.length - 1]);
  check('T-B-R2-32 merges on a street, lists cut, doubts', [r.regole.esercizio.unioni_su_via, r.regole.esercizio.liste.tagliate, r.regole.esercizio.dubbi.ufficiali], [2, 0, 0]);
  check('T-B-R2-32 the categories of the rows are those before the run', [r.regole.esercizio.categorie_prima_della_corsa, run(JSON.parse(JSON.stringify(clean))).rapporto.regole.esercizio.categorie_prima_della_corsa],
    [{}, { 'stampa_due_fonti no': 1, 'stampa_una_fonte no': 1, 'ufficiale si': 1 }]);
  const w = world();
  const drive = { [F[0]]: DRIVE[F[0]], [F[1]]: [Object.assign({}, DRIVE[F[0]][1], { page: DRIVE[F[1]][0].page })] };
  check('T-B-R2-32 a record told again in another file is stopped with the first one', run(w, { drive, max: 1 }) && run(w, { drive, max: 1 }).rapporto.fermi.map((x) => [x.motivo, x.primo]),
    [['record_ripetuto', { inizio: F[0], index: 1 }]]);
  check('T-B-R2-32 …and stays in the report', run(w, { drive }).rapporto.record_fermi, 1);
}

console.log('T-B-R2-33 a call whose use is unknown (CONTRATTI.md, section 5)');
{
  const w = world();
  const out = run(w, { fail: (body) => (titled(body, 'rapina') ? { error: { message: 'timeout' } } : null) });
  const row = () => w.schede.find((r) => String(r.record_id).endsWith('/cinque'));
  check('T-B-R2-33 null, never zero, and counted as sent', [row().usd, JSON.parse(row().uso)[0].uso, out.rapporto.chiamate.schede, out.rapporto.chiamate.senza_uso], [null, null, 6, 2]);
  check('T-B-R2-33 the answers of a prompt are the ones that came', Object.values(out.rapporto.prompt.schede), [4]);
  check('T-B-R2-33 …with a cost row that says how many', w.costi.filter((c) => c.unita === null).map((c) => [c.usd, c.quantita, c.chiamate]), [[null, null, 2]]);
  run(w);
  check('T-B-R2-33 once asked again, the row has the cost it knows', [row().usd > 0, JSON.parse(row().uso).length, near(paid(w), spent(w))], [true, 2, true]);
}

console.log('T-B-R2-34 a page or a file that does not come');
{
  const w = world();
  const pages = pagesOf(DRIVE).filter((p) => p.name !== DRIVE[F[0]][1].page.replace('originali/', ''));
  const one = run(w, { pages });
  check('T-B-R2-34 a record whose page did not come is not asked, waits, and holds the ones after it', [w.schede.some((r) => String(r.record_id).endsWith('/due')), one.rapporto.record_senza_pagina,
    one.rapporto.segnalibro, facts(w, 'esercizio').length, one.rapporto.file_letti, one.rapporto.chiamate.giudizi], [false, 1, F[0], 1, 2, 0]);
  run(w, { pages });
  const late = JSON.parse(JSON.stringify(w));
  check('T-B-R2-34 the page comes: the facts of a clean run', [run(late).rapporto.record_senza_pagina, both(late)], [0, CLEAN]);
  const last = run(w, { pages });
  check('T-B-R2-34 after three runs it stops, with its motive, and the others go on', [last.rapporto.fermi.map((x) => [x.record_id.split('/').pop(), x.motivo]), last.rapporto.segnalibro, facts(w, 'esercizio').length, last.rapporto.record_senza_pagina],
    [[['due', 'pagina_non_arrivata']], null, 2, 0]);
  check('T-B-R2-34 …and its file is not read any more', run(w, { pages }).plan.files, []);
  const lettura = w.schede.find((r) => r.chiave === 'lettura');
  const read = JSON.parse(lettura.risposta);
  lettura.risposta = JSON.stringify(Object.assign(read, { letti: read.letti.filter((i) => i !== F[0]), in_attesa: [F[0]] }));
  const back = run(w, { da: F[2] });
  check('T-B-R2-34 …until its start moves by hand to `in_attesa`: it is read, on any day, and nothing is stopped', [back.plan.files.map((f) => f.inizio), back.rapporto.fermi, both(w)], [[F[0]], [], CLEAN]);
  const many = Object.assign({}, DRIVE, { [F[0]]: ['a', 'b', 'c', 'd'].map((x) => record('abit', x, F[0], 'droga|via Comete|30|1')).concat(DRIVE[F[0]]) });
  many[F[0]].slice(0, 4).forEach((r, i) => { r.page = `originali/notizie_abitarearoma.it_${F[0]}_${i + 2}.xml`; });
  const some = pagesOf(many).filter((p) => !/_[2345]\.xml$/.test(p.name));
  const slow = world();
  const turns = Array.from({ length: 9 }, () => run(slow, { drive: many, pages: some, max_record: 2 }).rapporto);
  check('T-B-R2-34 more records without their page than `max_record`: after three runs they leave their place to the ones after them', [turns.map((x) => x.record_senza_pagina).join(' '), turns[8].segnalibro, turns[8].fermi.map((x) => x.motivo), both(slow)],
    ['2 2 0 2 2 0 0 0 0', null, Array(4).fill('pagina_non_arrivata'), CLEAN]);
  const files = slow.schede.find((r) => r.chiave === 'lettura');
  files.risposta = JSON.stringify(Object.assign(JSON.parse(files.risposta), { letti: [F[1], F[2]] }));
  check('T-B-R2-34 …and are asked again when a hand takes their file out of the ones read', run(slow, { drive: many }).rapporto.chiamate.schede, 4);
  const broken = world();
  const out = run(broken, { drive: Object.assign({}, DRIVE, { [F[1]]: '{"records": [' }) });
  check('T-B-R2-34 a file that does not read stops alone', [out.rapporto.fermi.map((x) => [x.inizio, x.motivo]), facts(broken, 'esercizio').length], [[[F[1], 'file_illeggibile']], 3]);
}

console.log('T-B-R2-35 the bounds of a run');
{
  const w = world();
  const few = run(w, { max_record: 2 });
  check('T-B-R2-35 at most so many records, the oldest first; the others wait, and the report says how many', [few.rapporto.chiamate.schede, few.rapporto.record_rimandati, few.rapporto.file_letti], [2, 4, 1]);
  run(w, { max_record: 2 });
  run(w, { max_record: 2 });
  check('T-B-R2-35 …with the facts of a clean run at the end', both(w), CLEAN);
  const poor = world();
  const out = run(poor, { tetto_usd: 0.0005 });
  check('T-B-R2-35 the bound reached with the schede: no judgment goes, and the alert says why', [out.rapporto.chiamate, out.avviso, out.fermata], [{ schede: 6, giudizi: 0, senza_uso: 0, senza_uso_in_tutto: 0 }, 'tetto_di_spesa', false]);
  check('T-B-R2-35 no bound at all stops the run', thrown(() => run(world(), { tetto_usd: undefined })), 'tetto_missing');
  const row = (usd, uso) => ({ usd, uso: JSON.stringify([{ execution_id: '1', uso }]) });
  const ask = (rows, tetto_usd) => g.mayAsk({ rows, stato: {}, tetto_usd, execution_id: '2' }).motivo;
  const mute = world();
  const silent = run(mute, { tetto_usd: 0.005, fail: (body) => { const a = answerTo(body); delete a.body.usage; return a; } });
  check('T-B-R2-35 no answer says its use: the bound still stops the calls', [silent.rapporto.chiamate, silent.avviso, run(mute, { tetto_usd: 0.005 }).calls],
    [{ schede: 6, giudizi: 0, senza_uso: 6, senza_uso_in_tutto: 6 }, 'tetto_di_spesa', 0]);
  check('T-B-R2-35 …each counts more than twice an average call', [ask([row(null, null)], 0.0006), ask([row(null, null)], 0.0011)], ['tetto_di_spesa', null]);
  check('T-B-R2-35 a call that does not say its use counts as the others do on average', [ask([row(0.01, {}), row(null, null)], 0.02), ask([row(0.01, {}), row(null, null)], 0.021), ask([row(null, null)], 0.01)], ['tetto_di_spesa', null, null]);
  const cuts = world();
  for (let i = 0; i < 3; i += 1) run(cuts, { cut: 'presa' });
  const halted = run(JSON.parse(JSON.stringify(cuts)), { riaccendi: true });
  const alarm = run(cuts);
  const still = run(cuts);
  check('T-B-R2-35 three runs cut one after the other: the next ones ask nothing and say so, though they close, until riaccendi', [halted.calls > 0, alarm.calls, alarm.avviso, still.calls, still.avviso,
    run(cuts, { riaccendi: true }).calls > 0, run(cuts).avviso, both(cuts)], [true, 0, 'corse_tagliate', 0, 'corse_tagliate', true, null, CLEAN]);
  check('T-B-R2-35 a call refused for the rate was not sent', run(world(), { fail: (body) => (titled(body, 'soccorso') ? { statusCode: 429, body: '{}' } : null) }).rapporto.chiamate.schede, 5);
  const judges = world();
  run(judges, { fail: (body) => (isSchede(body) ? null : ERROR) });
  check('T-B-R2-35 judgments missed count in the row of five', JSON.parse(judges.esercizio[0].fatto).mancate_di_fila, 3);
  const off = world();
  run(off, { fail: () => ERROR });
  run(off, { riaccendi: true, cut: 'presa' });
  check('T-B-R2-35 started again in a run that was cut: the next one still asks', run(off).calls > 0, true);
  check('T-B-R2-35 every call refused for the rate: an alert, and no try', [run(world(), { fail: () => ({ statusCode: 429, body: '{}' }) }).avviso, run(world(), { fail: (b, n) => (n < 6 ? { statusCode: 429, body: '{}' } : null) }).avviso],
    ['http_429', null]);
  const mixed = world();
  const good = run(mixed, { giri: 0, fail: (b, n) => (n === 3 ? null : ERROR) });
  check('T-B-R2-35 a good answer among five missed starts the count again', [good.fermata, JSON.parse(mixed.esercizio[0].fatto).mancate_di_fila], [false, 3]);
  const more = run(mixed, { giri: 0, fail: () => ERROR });
  check('T-B-R2-35 …and the count goes on from run to run', [more.fermata, JSON.parse(mixed.esercizio[0].fatto).mancate_di_fila], [true, 5]);
}

console.log('T-B-R2-36 a place that is not in the text proves nothing');
{
  const drive = told('incendio');
  const invent = (body) => { if (!isSchede(body)) return null; const a = answerTo(body); const x = JSON.parse(a.body.choices[0].message.content);
    x.schede[0].luoghi = [{ testo: 'via Mai Nominata', livello: 'via' }]; a.body.choices[0].message.content = JSON.stringify(x); return a; };
  const w = world();
  const out = run(w, { drive, da: G[0], a: G[1], fail: invent });
  check('T-B-R2-36 the same invented street in two answers joins nothing, and is counted', [new Set(where(w).map((x) => x[1])).size, out.rapporto.luoghi_non_letti, out.rapporto.regole.esercizio.motivi], [2, 2, { prove: 1 }]);
  const titles = world();
  const bare = pagesOf(drive).map((p) => Object.assign(p, { body: p.body.replace(/<description>[^<]*/, '<description>Altro testo') }));
  check('T-B-R2-36 a street of the title alone is read', run(titles, { drive, da: G[0], a: G[2], pages: bare }).rapporto.luoghi_non_letti, 0);
  const half = told('incendio');
  half[G[1]][0].title = half[G[1]][0].title.replace('via dei Mandorli Finti', 'via Mai Nominata');
  const named = world();
  const one = run(named, { drive: half, da: G[0], a: G[1], fail: (body) => (isSchede(body) && titled(body, 'incendio|via dei') ? invent(body) : null) });
  check('T-B-R2-36 …also when only the scheda cited invented it', [new Set(where(named).map((x) => x[1])).size, one.rapporto.luoghi_non_letti], [2, 1]);
  check('T-B-R2-36 a street that is there does', (() => { const v = world(); run(v, { drive, da: G[0], a: G[1] }); return new Set(where(v).map((x) => x[1])).size; })(), 1);
}

console.log('T-B-R4-06 the place that the text says only as the name of an office joins nothing and is counted');
{
  // Two outlets, two facts, one Station: what the text says of the place is who made the arrests.
  const drive = told('furto');
  for (const f of Object.values(drive)) f[0].title = f[0].title.replace('via dei Mandorli Finti', 'q Borgata Finta').replace('furto', 'rapina');
  const says = (words) => pagesOf(drive).map((p) => Object.assign(p, { body: p.body.replace(/<description>[^<]*/, `<description>${words}`) }));
  // The title holds the place only for the stand-in model: the request goes on without it.
  const bare = (body) => { const a = answerTo(body); if (isSchede(body)) { const c = JSON.parse(body.messages[1].content); c.titolo = 'Due arresti'; body.messages[1].content = JSON.stringify(c); } return a; };
  const go = (words) => { const w = world(); const out = run(w, { drive, da: G[0], a: G[0], pages: says(words), fail: bare }); return [out.rapporto.luoghi_di_ufficio, JSON.parse(rowsOf(w, 'esercizio')[0].fatto).schede.map((s) => [s.luoghi.length, s.luoghi_di_ufficio])]; };
  check('T-B-R4-06 kept aside in the row of the fact, and counted', go('Due arresti dei Carabinieri della Stazione Borgata Finta'), [1, [[0, ['Borgata Finta']]]]);
  check('T-B-R4-06 …said elsewhere too, it stands', go('Due arresti dei Carabinieri della Stazione Borgata Finta per una rapina a Borgata Finta'), [0, [[1, null]]]);
}

console.log('T-B-R4-07 a rule that changes: the rows are written again, the unions only from empty tables');
{
  const drive = told('incendio');
  for (const f of Object.values(drive)) f[0].title = 'incendio|q Borgata Finta|70|2';
  const w = world();
  run(w, { drive, da: G[0], a: G[1] });
  check('T-B-R4-07 the quarter joins with the rule in use, and is not enough for the comparison', [rowsOf(w, 'esercizio').length, rowsOf(w, 'confronto').length], [1, 2]);
  // The table as a narrower rule would have left it.
  w.esercizio = [w.esercizio[0]].concat(w.confronto.map((r) => Object.assign({}, r, { regola: 'esercizio', fatto: r.fatto.replace('"confronto"', '"esercizio"') })));
  const again = run(w, { drive, da: G[0], a: G[1], versione: 'v2' });
  check('T-B-R4-07 another version writes the rows and leaves the facts as they are', [again.calls, again.scrivi.length > 0, rowsOf(w, 'esercizio').length], [0, true, 2]);
  Object.assign(w, { esercizio: [w.esercizio[0]], confronto: [] });
  check('T-B-R4-07 the two tables emptied, all but the lease: joined, and nothing is asked', [run(w, { drive, da: G[0], a: G[1], versione: 'v2' }).calls, rowsOf(w, 'esercizio').length, rowsOf(w, 'confronto').length], [0, 1, 2]);
}

console.log('T-B-R2-45 a record without a row is not lost when the next run asks for later days (section 6)');
const LATER = '20261111T110000Z';
{
  const pages = pagesOf(DRIVE).filter((p) => p.name !== DRIVE[F[0]][1].page.replace('originali/', ''));
  const drive = Object.assign({ [LATER]: [record('abit', 'otto', LATER, 'incendio|via Comete|30|1')] }, DRIVE);
  const all = world();
  run(all, { drive, a: LATER });
  const w = world();
  run(w, { drive, pages, a: F[0] });
  const held = run(w, { drive, pages, da: F[1], a: LATER });
  check('T-B-R2-45 the page did not come: its file is read again, and it still holds the ones after it', [held.plan.files.map((f) => f.inizio), held.rapporto.segnalibro, facts(w, 'esercizio').length], [[...F, LATER], F[0], 1]);
  run(w, { drive, da: LATER, a: LATER });
  check('T-B-R2-45 …and with its page, the facts of a clean run', both(w), both(all));
  const few = world();
  run(few, { a: F[0], max_record: 1 });
  check('T-B-R2-45 a record put off by `max_record`: read in the next run, before the others', [run(few, { da: F[1] }).plan.files.map((f) => f.inizio), both(few)], [F, CLEAN]);
  const left = world();
  run(left, { a: F[1], max: 1 });
  check('T-B-R2-45 a file past the bound of the files, too', [run(left, { da: F[2] }).plan.files.map((f) => f.inizio), both(left)], [[F[1], F[2]], CLEAN]);
}
{
  const w = world();
  const pages = pagesOf(DRIVE).filter((p) => !p.name.includes(F[0]) && !p.name.includes(F[1]));
  run(w, { pages });
  const one = run(w, { max: 1 });
  check('T-B-R2-45 a file not read in this run holds the rows of later files', [one.plan.files.map((f) => f.inizio), one.rapporto.regole.esercizio.trattiene, facts(w, 'esercizio').length, one.rapporto.regole.esercizio.in_attesa, w.schede.some((r) => r.tipo === 'giudizio' && r.record_id.endsWith('/sei#1'))], [[F[0]], `file ${F[1]}`, 2, 0, false]);
  run(w, { max: 1, da: F[2] });
  check('T-B-R2-45 …and nothing is lost', both(w), CLEAN);
}
for (const cut of ['presa', 'schede']) {
  const w = world();
  run(w, { a: F[0], max_record: 1, cut });
  const next = run(w, { da: F[1] });
  check(`T-B-R2-45 a run cut at ${cut}: the days it asked for are read by the next one`, [next.plan.files.map((f) => f.inizio), both(w)], [F, CLEAN]);
  check('T-B-R2-45 …once', run(w, { da: F[2] }).plan.files, []);
}
{
  const w = world();
  run(w, { a: F[0], cut: 'presa' });
  run(w, { da: F[1], a: F[1], cut: 'presa' });
  check('T-B-R2-45 …and those of the runs cut before it', [run(w, { da: F[2] }).plan.files.map((f) => f.inizio), both(w)], [F, CLEAN]);
  for (const slug of ['due', 'tre']) {
    const row = w.schede.find((r) => String(r.record_id).endsWith(`/${slug}`));
    Object.assign(row, { stato: 'mancata', record: JSON.stringify(Object.assign(JSON.parse(row.record), { ripartito: true })) });
  }
  const one = run(w, { max: 1 });
  check('T-B-R2-45 a file read to its end, with a record started again by hand, holds no one while it waits', [one.plan.restano, one.rapporto.regole.esercizio.trattiene], [[F[1]], null]);
}
{
  const w = world();
  run(w, { a: F[0], max_record: 1 });
  const drive = { [F[1]]: DRIVE[F[1]], [F[2]]: DRIVE[F[2]] };
  const gone = run(w, { drive, da: F[1] });
  check('T-B-R2-45 its file is gone: the report says it, and nobody waits for ever', [gone.rapporto.fermi.map((x) => [x.inizio, x.motivo]), gone.rapporto.segnalibro, run(w, { drive, da: F[1] }).rapporto.fermi.length, facts(w, 'esercizio').length], [[[F[0], 'file_non_trovato']], null, 1, 2]);
  run(w, { da: F[0] });
  check('T-B-R2-45 …and if it comes back in the days asked it is read', [w.schede.some((r) => String(r.record_id).endsWith('/due')), run(w).rapporto.fermi], [true, []]);
}

console.log('T-B-R2-46 `riaccendi` is written with the lease (section 6)');
{
  const state = (w) => JSON.parse(w.esercizio[0].fatto);
  const missed = world();
  run(missed, { cut: 'schede', fail: () => ERROR });
  const first46 = String(execution);
  run(missed, { cut: 'presa', riaccendi: true });
  check('T-B-R2-46 the runs left open stay to be paid, and no more count', [state(missed).aperte.length, state(missed).perdonate], [2, [first46]]);
  const next = run(missed);
  check('T-B-R2-46 started again in a run cut after its lease: the answers missed before it do not stop the next one', [next.calls > 0, next.avviso, both(missed)], [true, null, CLEAN]);
  check('T-B-R2-46 …which pays the calls of the runs cut', [near(paid(missed), spent(missed)), missed.costi.some((c) => c.execution_id === first46)], [true, true]);
  const cuts = world();
  for (let i = 0; i < 3; i += 1) run(cuts, { cut: 'presa' });
  const closed = JSON.parse(JSON.stringify(cuts));
  run(closed);
  for (const [how, w] of [['open', cuts], ['closed with their alert', closed]]) {
    run(w, { cut: 'presa', riaccendi: true });
    const after = run(w);
    check(`T-B-R2-46 …nor do three runs cut before it, ${how}`, [after.calls > 0, after.avviso, both(w)], [true, null, CLEAN]);
  }
  const again = world();
  for (let i = 0; i < 6; i += 1) run(again, { cut: 'presa', riaccendi: i === 3 });
  check('T-B-R2-46 three cut from `riaccendi` on stop them again', [run(again).avviso, state(again)], ['corse_tagliate', { aperte: [], segnalibro: F[0], mancate_di_fila: 0, tagliate: true }]);
  const off = world();
  run(off, { cut: 'schede', fail: () => ERROR });
  run(off, { cut: 'schede', riaccendi: true, fail: () => ERROR });
  check('T-B-R2-46 the answers missed after it count', run(off).avviso, 'mancate_di_fila');
}

console.log('T-B-R2-47 the answers missed in a row, in the order of the calls (section 6)');
{
  const drive = Object.assign({ [LATER]: [record('abit', 'otto', LATER, 'incendio|via Comete|30|1'), ...['a', 'b', 'c', 'd'].map((x) => record('faro', x, LATER, 'droga|via Comete|30|1'))] }, DRIVE);
  const judged = (body, tipo, eta) => { const x = JSON.parse(body.messages[1].content); return Boolean(x.fatti) && x.scheda_nuova.tipo === tipo && x.scheda_nuova.dettagli.some((d) => d.valore === eta); };
  const w = world();
  run(w, { drive, a: F[1], fail: (body) => (judged(body, 'incendio', 70) ? ERROR : null) });
  const said = [];
  const mixed = run(w, { drive, da: LATER, a: LATER, giri: 1, fail: (body) => { const no = titled(body, 'droga') || judged(body, 'incendio', 30); said.push(no ? 'no' : 'si'); return no ? ERROR : null; } });
  check('T-B-R2-47 a judgment asked again is after the schede of its run, though its row is older', [said.join(' '), mixed.fermata, JSON.parse(w.esercizio[0].fatto).mancate_di_fila], ['si no no no no si no', false, 1]);
  const later = world();
  run(later, { da: F[2], giri: 0, fail: (body, n) => (n === 1 ? ERROR : null) });
  const order = [];
  run(later, { giri: 0, fail: (body) => { order.push(titled(body, 'avviso') ? 'si' : 'no'); return order[order.length - 1] === 'si' ? null : ERROR; } });
  check('T-B-R2-47 older files read after a newer one', [order.join(' '), JSON.parse(later.esercizio[0].fatto).mancate_di_fila], ['no no no si no', 1]);
  const fifth = world();
  run(fifth, { cut: 'schede', a: F[1], fail: () => ERROR });
  const from = fifth.calls + 1;
  check('T-B-R2-47 the fifth stops the steps, though the calls after it are answered', run(fifth, { a: F[1], fail: (body, n) => (n === from ? ERROR : null) }).fermata, true);
  const saved = (stato) => g.missedInARow({ rows: [{ tipo: 'schede', stato, uso: '[{"execution_id":"7"}]' }], stato: { mancate_di_fila: 3 }, execution_id: 7 });
  check('T-B-R2-47 a call saved without its outcome has the one of its row', [saved('risposta'), saved('mancata')], [0, 4]);
  const each = world();
  const down = { a: F[1], fail: () => ERROR };
  run(each, Object.assign({ cut: 'schede' }, down));
  check('T-B-R2-47 four calls missed in a cut run and missed again are eight in a row, in four rows', [run(each, down).fermata, each.schede.filter((r) => r.tipo === 'schede').length], [true, 4]);
}

console.log('T-B-R2-37 the rows');
{
  const w = JSON.parse(JSON.stringify(clean));
  check('T-B-R2-37 the row of a record keeps its prompt, and not its title', [w.schede.filter((r) => r.tipo === 'schede').every((r) => r.prompt === g.sha256('prompt inventato').slice(0, 16) && !('title' in JSON.parse(r.record)) && !('ordine' in JSON.parse(r.record))),
    w.schede.find((r) => r.tipo === 'giudizio').prompt], [true, g.sha256('confronto inventato').slice(0, 16)]);
  check('T-B-R2-37 another version of the rules of the sources: every fact is written again', [run(w, { versione: 'v2' }).scrivi.length, run(w, { versione: 'v2' }).scrivi.length], [6, 0]);
  const old = rowsOf(w, 'esercizio')[0];
  w.esercizio.push(Object.assign({}, old, { scritto_il: '2026-01-01T00:00:00.000Z', fatto: old.fatto.replace('"aperto"', '"in_dubbio"') }));
  const out = run(w, { versione: 'v2' });
  check('T-B-R2-37 a row written twice counts once, the last one, and the report says it', [out.scrivi.length, out.rapporto.regole.esercizio.righe_doppie, out.rapporto.regole.esercizio.stati], [0, 1, { aperto: 3 }]);
  const first = w.schede.find((r) => r.tipo === 'schede');
  first.uso = '{"token_testo_entrata":1000}';
  check('T-B-R2-37 a row of the first trial, with its use and no list of calls, reads and pays nothing again', run(w, { versione: 'v2' }).calls, 0);
  const judged = clean.schede.filter((r) => r.tipo === 'giudizio');
  check('T-B-R2-37 a judgment has its list in its key', judged.every((r) => r.chiave === `giudizio:${r.record_id}|${g.sha256(r.lista).slice(0, 16)}`), true);
}

/* ----- T-B-R2-41 the committed export, walked without n8n -------------------------- */

/** 260 facts that have nothing in common, ten a day: 520 rows in the two tables. */
const MANY = Object.fromEntries(Array.from({ length: 26 }, (_, d) => { const day = new Date(Date.UTC(2026, 7, 1 + 3 * d)).toISOString().slice(0, 10); const i = `${day.replace(/-/g, '')}T080000Z`;
  return [i, Array.from({ length: 10 }, (_x, k) => Object.assign(record('faro', `m${d}-${k}`, i, `${['incendio', 'rapina', 'soccorso', 'droga', 'truffa'][k % 5]}|via Numero ${10 * d + k}|${20 + k}|${1 + k}`),
    { published_at_utc: `${day}T07:00:00Z`, retrieved_at: `${day}T08:00:05.000Z` }))]; }));
const ALL = { drive: MANY, da: '20260801T000000Z', a: '20261031T000000Z', max: 99, giri: 40, max_record: 999 };

console.log('T-B-R2-43 the rows of facts a run writes at most (section 6)');
{
  const w = world();
  const runs = Array.from({ length: 3 }, () => run(w, ALL)).map((r) => [r.rapporto.fatti_scritti, r.rapporto.fatti_da_scrivere, r.avviso]);
  check('T-B-R2-43 the first writes 500, the next one the rest, then nothing', [runs, both(w).map((t) => t.length)], [[[500, 20, null], [20, 0, null], [0, 0, null]], [260, 260]]);
  const same = JSON.stringify(both(w));
  const calls = w.calls;
  const again = Array.from({ length: 3 }, () => run(w, Object.assign({ versione: 'v2' }, ALL)).rapporto.fatti_scritti);
  check('T-B-R2-43 the facts decided again by another version: the same, in two runs, and no call', [again, JSON.stringify(both(w)) === same, w.calls - calls], [[500, 20, 0], true, 0]);
}

const FLOW = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'workflows', 'staging_B_raggruppamento.json'), 'utf8'));
const COLUMNS = {
  schede: ['chiave', 'tipo', 'record_id', 'inizio', 'stato', 'tentativi', 'motivo', 'record', 'lista', 'risposta', 'uso', 'usd', 'modello', 'prompt', 'execution_id', 'scritto_il'],
  fatti: ['chiave', 'tipo', 'stato', 'regola', 'aperto_il', 'giorno', 'categoria', 'pubblicabile', 'motivo', 'schede', 'fatto', 'versione', 'presa_di', 'presa_scade', 'execution_id', 'scritto_il'],
};

/** One run of the export on a world of `run`: every node does what n8n does with it, Drive gives
 *  its list two files at a time, and the model is the stand-in. An expression that names a node
 *  that did not run fails, as in n8n. The options are those of `run`: they change «Parametri»;
 *  `fault` is a node that fails before it does anything. */
const CUTS = { presa: 'Prendi', schede: 'Salva le schede', fatti: 'Salva i fatti' };
function walk(w, opts) {
  const o = Object.assign({ da: F[0], a: F[2], max: 9, tetto_usd: 1, riaccendi: false, drive: DRIVE, fail: () => null }, opts);
  const set = { da: `"${o.da}"`, a: `"${o.a}"`, max_file: o.max, tetto_usd: o.tetto_usd, riaccendi: o.riaccendi };
  if (o.max_record) set.max_record = o.max_record;
  if (o.giri !== undefined) set.max_giri = o.giri;
  if (o.max_giudizi) set.max_giudizi = o.max_giudizi;
  const pages = o.pages || pagesOf(o.drive);
  const byName = new Map(FLOW.nodes.map((n) => [n.name, n]));
  const names = new Map(FLOW.nodes.filter((n) => n.type.endsWith('.dataTable')).map((n) => [n.name, n.parameters.dataTableId.value]));
  const tables = { [names.get('Righe')]: ['schede', w.schede], [names.get('Fatti')]: ['fatti', w.esercizio], [names.get('Fatti del confronto')]: ['fatti', w.confronto] };
  const ran = new Map();
  const turns = {};
  const drive = [];
  clock += 10 * 60 * 1000;
  execution += 1;
  const time = (ms) => ({ toUTC: () => time(ms), toISO: () => new Date(ms).toISOString(), toMillis: () => ms });
  const evaluate = (text, item, name) => {
    if (typeof text !== 'string' || text[0] !== '=') return text;
    const $ = (from) => {
      const items = () => { if (!ran.has(from)) throw new Error(`not_executed: ${from} in ${name}`); return ran.get(from); };
      return { isExecuted: ran.has(from), all: items, first: () => items()[0], last: () => items()[items().length - 1], get item() { return items()[item.from[from]]; } };
    };
    const js = (code) => new Function('$json', '$binary', '$', '$execution', '$now', '$runIndex', 'DateTime', `return (${code});`)(
      item.json, item.binary, $, { id: String(execution) }, time(clock), turns[name] || 0, { fromISO: (s) => time(Date.parse(s)) });
    const whole = /^=\{\{((?:(?!\}\})[\s\S])*)\}\}$/.exec(text);
    return whole ? js(whole[1]) : text.slice(1).replace(/\{\{([\s\S]*?)\}\}/g, (m, code) => String(js(code)));
  };
  const answer = (p, item, name) => {
    const url = evaluate(p.url, item, name);
    if (/api\.openai\.com/.test(url)) { w.calls += 1; const body = JSON.parse(evaluate(p.jsonBody, item, name)); return [Object.assign({}, o.fail(body, w.calls) || answerTo(body))]; }
    const id = /files\/([^/?]+)\?alt=media$/.exec(url);
    if (id) {
      const page = pages.find((x) => `pagina-${x.name}` === id[1]);
      const file = Object.keys(o.drive).find((i) => `id-${i}` === id[1]);
      if (file) return [{ body: typeof o.drive[file] === 'string' ? o.drive[file] : JSON.stringify({ records: o.drive[file] }) }];
      if (page && page.body !== null) return [{ body: page.body }];
      if (byName.get(name).onError !== 'continueRegularOutput') throw new Error(`404: ${id[1]}`);
      return [{ error: { message: '404' } }];
    }
    const q = Object.fromEntries(p.queryParameters.parameters.map((x) => [x.name, evaluate(x.value, item, name)]));
    const found = /name contains 'notizie_righe_'/.test(q.q) ? Object.keys(o.drive).map((i) => ({ id: `id-${i}`, name: `notizie_righe_${i}.json` }))
      : pages.filter((x) => q.q.includes(`name = '${x.name}'`)).map((x) => ({ id: `pagina-${x.name}`, name: x.name }));
    const listed = [];
    for (let at = 0; at === 0 || at < found.length; at += 2) listed.push(Object.assign({ files: found.slice(at, at + 2) }, at + 2 < found.length && /nextPageToken/.test(q.fields) ? { nextPageToken: String(at + 2) } : {}));
    return listed.slice(0, p.options.pagination ? p.options.pagination.pagination.maxRequests : 1);
  };
  const act = {
    scheduleTrigger: () => [[{ json: {}, from: {} }]],
    set: (p, items, name) => [items.map((i) => ({ from: i.from, json: p.mode === 'raw' ? JSON.parse(JSON.stringify(evaluate(p.jsonOutput, i, name)))
      : Object.fromEntries(p.assignments.assignments.map((a) => [a.name, a.value])) }))],
    code: (p, items) => [items.map((i) => ({ from: i.from, json: JSON.parse(JSON.stringify(new Function('$input', '$json', 'require', 'module', p.jsCode)({ item: i }, i.json, require, { exports: {} }).json)) }))],
    if: (p, items, name) => { const yes = items.filter((i) => evaluate(p.conditions.conditions[0].leftValue, i, name)); return [yes, items.filter((i) => !yes.includes(i))]; },
    splitOut: (p, items) => [items.flatMap((i) => i.json[p.fieldToSplitOut].map((json) => ({ json, from: i.from })))],
    httpRequest: (p, items, name) => [items.flatMap((i) => answer(p, i, name).map((json) => ({ json, from: i.from })))],
    dataTable: (p, items, name) => [items.flatMap((i) => {
      const [kind, rows] = tables[evaluate(p.dataTableId.value, i, name)];
      const wanted = p.filters ? p.filters.conditions.map((c) => [c.keyName, evaluate(c.keyValue, i, name)]) : [];
      const mine = rows.filter((r) => wanted.every(([k, v]) => r[k] === v));
      if (p.operation === 'get') return mine.map((json) => ({ json: Object.assign({}, json), from: i.from }));
      const unknown = Object.keys(i.json).filter((k) => !COLUMNS[kind].includes(k));
      if (unknown.length) throw new Error(`no_column: ${unknown} in ${name}`);
      if (!mine.length && p.operation === 'upsert') rows.push(Object.assign({}, i.json));
      for (const r of mine) Object.assign(r, i.json);
      return (mine.length ? mine : p.operation === 'upsert' ? [i.json] : []).map((json) => ({ json: Object.assign({}, json), from: i.from }));
    })],
    convertToFile: (p, items, name) => [items.map((i) => ({ json: {}, binary: { data: { fileName: evaluate(p.options.fileName, i, name), text: i.json[p.sourceProperty] } }, from: i.from }))],
    googleDrive: (p, items, name) => [items.map((i) => { drive.push([evaluate(p.name, i, name), JSON.parse(i.binary.data.text)]); return { json: {}, from: i.from }; })],
    stopAndError: (p, items, name) => { throw Object.assign(new Error(evaluate(p.errorMessage, items[0], name)), { stopped: true }); },
  };
  const calls0 = w.calls;
  let error = null;
  let last = null;
  const queue = [['Avvio', []]];
  while (queue.length && !error && last !== CUTS[o.cut]) {
    const [name, given] = queue.shift();
    const n = byName.get(name);
    const p = name !== 'Parametri' ? n.parameters : Object.assign({}, n.parameters, { jsonOutput: Object.entries(set).reduce((t, [k, v]) => t.replace(new RegExp(`\\b${k}: [^,]+`), `${k}: ${v}`), n.parameters.jsonOutput) });
    try {
      if (o.fault === name) throw Object.assign(new Error(name), { stopped: true });
      const outs = act[n.type.split('.').pop()](p, n.executeOnce ? given.slice(0, 1) : given, name);
      if (n.alwaysOutputData && outs.every((x) => !x.length)) outs[0] = [{ json: {}, from: {} }];
      turns[name] = (turns[name] || 0) + 1;
      last = name;
      outs.forEach((items, at) => {
        if (!items.length) return;
        const numbered = items.map((i, k) => Object.assign({}, i, { from: Object.assign({}, i.from, { [name]: k }) }));
        ran.set(name, numbered);
        for (const to of ((FLOW.connections[name] || { main: [] }).main[at] || [])) queue.push([to.node, numbered]);
      });
    } catch (e) { if (!e.stopped) throw new Error(`${name}: ${e.message}`); error = e.message; }
  }
  return { ran, drive, last, error, calls: w.calls - calls0, report: (drive.find(([k]) => k.startsWith('raggruppamento_')) || [])[1] };
}

console.log('T-B-R2-41 the export of staging_B_raggruppamento, node by node');
{
  const w = world();
  const first = walk(w);
  check('T-B-R2-41 it leaves the facts of the same run without n8n, with a list of files in more than one page', [both(w), first.calls], [CLEAN, clean.calls]);
  check('T-B-R2-41 …the answers with their prompt, the facts with the version of the rules that decided them', [w.schede.filter((r) => r.tipo !== 'lettura').every((r) => /^[0-9a-f]{16}$/.test(r.prompt)), [...new Set([...rowsOf(w, 'esercizio'), ...rowsOf(w, 'confronto')].map((r) => r.versione))]],
    [true, [g.sha256(fs.readFileSync(path.join(CODE, 'news-fact.js'), 'utf8') + fs.readFileSync(path.join(CODE, 'news-group.js'), 'utf8')).slice(0, 16)]]);
  check('T-B-R2-41 …a report and the costs on Drive, and the lease free', [first.drive.length > 1, first.report.file_letti, first.error, w.esercizio[0].presa_di, JSON.parse(w.esercizio[0].fatto).aperte], [true, 3, null, '', []]);
  const again = walk(w);
  check('T-B-R2-41 a run with nothing to do pays nothing, writes no fact and closes', [again.calls, again.report.fatti_scritti, again.last, w.esercizio[0].presa_di], [0, 0, 'Avviso?', '']);
  w.esercizio[0].presa_di = 'altra';
  w.esercizio[0].presa_scade = '2099-01-01T00:00:00.000Z';
  check('T-B-R2-41 a run that finds the lease taken reads and writes nothing', [walk(w).last, w.esercizio[0].presa_di], ['Libera?', 'altra']);
}
{
  const w = world();
  const lost = walk(w, { pages: [] });
  check('T-B-R2-41 no page on Drive: nothing is asked, and the run still closes', [lost.calls, lost.report.record_senza_pagina, w.esercizio[0].presa_di, lost.error], [0, 6, '', null]);
  const half = world();
  const broken = pagesOf(DRIVE).map((p, i) => (i ? p : Object.assign({}, p, { body: null })));
  const out = walk(half, { pages: broken });
  check('T-B-R2-41 a page that does not download holds its records, not the run', [out.report.record_senza_pagina > 0, out.calls > 0, out.error], [true, true, null]);
  walk(half);
  check('T-B-R2-41 …and the next run asks them, with the facts of a clean run', both(half), CLEAN);
}
{
  const w = world();
  const bad = walk(w, { fail: () => ERROR });
  check('T-B-R2-41 five answers missed in a row: the run closes, then ends with an error that says so', [/cinque risposte/.test(bad.error), w.esercizio[0].presa_di], [true, '']);
  check('T-B-R2-41 …the next one asks nothing', walk(w).calls, 0);
  check('T-B-R2-41 …until riaccendi', [walk(w, { riaccendi: true }).calls > 0, both(w)], [true, CLEAN]);
  const cuts = world();
  for (let i = 0; i < 3; i += 1) walk(cuts, { cut: 'presa' });
  const alarm = walk(cuts);
  check('T-B-R2-41 three runs cut one after the other are an error too, of a run that closed and asked nothing', [/tre corse di fila/.test(alarm.error), alarm.calls, cuts.esercizio[0].presa_di], [true, 0, '']);
  const full = world();
  const sent = Array.from({ length: 6 }, () => walk(full, { fault: 'Salva le schede' }).calls);
  check('T-B-R2-41 answers paid and never saved, run after run: three runs ask, then none until riaccendi', [sent, full.schede.filter((r) => r.tipo === 'schede').length, walk(full).calls, walk(full, { riaccendi: true }).error, both(full)],
    [[6, 6, 6, 0, 0, 0], 0, 0, null, CLEAN]);
  check('T-B-R2-41 the bound of the spend is an error too, and says which', /la spesa/.test(walk(world(), { tetto_usd: 0 }).error), true);
  const many = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`2026${String(1001 + i)}T080000Z`, []]));
  check('T-B-R2-41 a list of files that never ends stops the run: it is never read in part', thrown(() => walk(world(), { drive: many })), 'File da leggere: elenco_incompleto');
}

console.log('T-B-R2-44 a call the service refuses: too many requests, or no credit');
{
  /** A run of the export with some calls refused, one judgment at a time, then one with none: the
   *  schede and the judgments the first asks, what it says, and whether the second leaves the facts
   *  of a clean run. */
  const pair = (fail) => {
    const w = world();
    const asked = [0, 0];
    const out = walk(w, { max_giudizi: 1, fail: (body) => { asked[isSchede(body) ? 0 : 1] += 1; return fail(asked.join()); } });
    const kept = JSON.stringify([w, out.drive, out.error]);
    const row = JSON.parse(w.esercizio[0].fatto);
    return { asked, error: out.error, avviso: out.report.avviso, motives: Object.entries(out.report.motivi).filter(([k]) => k.startsWith('http_')),
      closed: [w.esercizio[0].presa_di, row.aperte.length, row.mancate_di_fila, w.schede.every((r) => !r.tentativi || r.stato === 'risposta')], told: /Parole del servizio|org-/.test(kept), next: [walk(w).error, both(w)] };
  };
  const closed = ['', 0, 0, true];
  const last = (what) => (asked) => (asked === '6,0' ? what : null);
  const rate = pair(last(RATE));
  check('T-B-R2-44 too many requests for one call: the judgments go on, and nobody is told', [rate.asked[0], rate.asked[1] > 0, rate.error, rate.avviso, rate.closed, rate.motives, rate.next],
    [6, true, null, null, closed, [['http_429 rate_limit_exceeded', 1]], [null, CLEAN]]);
  const credit = pair(last(CREDIT));
  check('T-B-R2-44 no credit for that same call: the run closes, asks no judgment and says so', [credit.asked, credit.avviso, credit.closed, credit.motives], [[6, 0], 'credito_finito', closed, [['http_429 insufficient_quota credit_balance_exhausted', 1]]]);
  check('T-B-R2-44 …the notice says who does what, whole in the 300 characters of staging_B_avviso', [/credito OpenAI è finito.*owner.*Billing.*riprende da sola/.test(credit.error), credit.error.length <= 300], [true, true]);
  check('T-B-R2-44 …and the next run goes on by itself, with the facts of a clean run', credit.next, [null, CLEAN]);
  const every = pair(() => CREDIT);
  check('T-B-R2-44 no credit for any call: the same notice', [every.asked, every.closed, every.motives, every.error, every.next], [[6, 0], closed, [['http_429 insufficient_quota credit_balance_exhausted', 6]], credit.error, [null, CLEAN]]);
  const named = (error) => pair(last({ statusCode: 429, body: { error } }));
  check('T-B-R2-44 …with only one of its two names too', [named({ type: 'insufficient_quota', code: null }), named({ code: 'credit_balance_exhausted' })].map((x) => [x.asked, x.error === credit.error]), [[[6, 0], true], [[6, 0], true]]);
  const judged = pair((asked) => (asked === '6,1' ? CREDIT : null));
  check('T-B-R2-44 no credit at the first group of judgments: no other group is asked', [judged.asked, judged.avviso, judged.closed, judged.next], [[6, 1], 'credito_finito', closed, [null, CLEAN]]);
  const all = pair(() => RATE);
  check('T-B-R2-44 too many requests for every call: another notice, and the next run tries again', [/tutte le chiamate.*senza dire che il credito è finito.*riprova da sola/.test(all.error), all.error.length <= 300, all.avviso, all.closed, all.next], [true, true, 'http_429', closed, [null, CLEAN]]);
  const both429 = pair((asked) => (asked === '6,0' ? CREDIT : RATE));
  check('T-B-R2-44 the two together: the one that needs a person', [both429.avviso, both429.next], ['credito_finito', [null, CLEAN]]);
  check('T-B-R2-44 what the service writes, the account included, is in no table, no file and no notice', [credit, every, judged, rate, all, both429].map((x) => x.told), Array(6).fill(false));
}

console.log('T-B-R2-42 the export and the stages leave the same rows, reports and costs');
{
  const VERSIONE = /versione: '(\w+)'/.exec(FLOW.nodes.find((n) => n.name === 'Parametri').parameters.jsonOutput)[1];
  /** Where two values differ, path by path: the order of the keys does not count. */
  const apart = (x, y, at) => (x && y && typeof x === 'object' && typeof y === 'object'
    ? [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap((k) => (k === 'prompt' ? [] : apart(x[k], y[k], `${at}.${k}`))) : x === y ? [] : [`${at}: ${x} / ${y}`]);
  /** The same runs twice, from the same instant; `null` is a run that ends before its report. */
  const twins = (label, runs) => {
    const from = [clock, execution];
    const a = world();
    const stages = runs.map((o) => run(a, Object.assign({ versione: VERSIONE }, o)).rapporto || null);
    [clock, execution] = from;
    const b = world();
    const nodes = runs.map((o) => walk(b, o));
    b.costi = nodes.flatMap((x) => x.drive.filter(([k]) => k.startsWith('costo_')).map(([, v]) => v));
    check(`T-B-R2-42 ${label}`, apart({ reports: stages, world: a }, { reports: nodes.map((x) => x.report || null), world: b }, ''), []);
    return a;
  };
  const lame = (t) => (body) => (titled(body, t) ? ERROR : null);
  twins('an answer missed, asked again, and a record that stops at the third', [{ fail: lame('soccorso') }, { fail: lame('soccorso') }, { fail: lame('soccorso') }, {}]);
  twins('no credit for one call, too many requests for another, and the run after them', [{ fail: (body) => (titled(body, 'soccorso') ? CREDIT : titled(body, 'incendio') ? RATE : null) }, {}]);
  twins('a judgment missed', [{ fail: (body) => (isSchede(body) ? null : ERROR) }, {}]);
  twins('answers missed over two runs, up to five', [{ giri: 0, fail: (b, n) => (n > 3 ? ERROR : null) }, { fail: () => ERROR }, {}, { riaccendi: true }]);
  twins('a run cut after the schede, and the one after it', [{ cut: 'schede' }, {}]);
  twins('the bound of the spend reached between two runs, and a run of few records', [{ max_record: 2 }, { tetto_usd: 0.0001 }, {}]);
  twins('the bound reached by the schede of a run, and files left for later', [{ tetto_usd: 0.0005 }, { max: 1 }, { max: 1 }]);
  const elsewhere = (body) => isSchede(body) && JSON.parse(JSON.stringify(answerTo(body)).replace(/via dei Mandorli Finti/g, 'via Mai Nominata'));
  twins('a street that the text does not name', [{ fail: elsewhere, max: 2 }]);
  twins('a file that does not read', [{ drive: Object.assign({}, DRIVE, { [F[1]]: '{"records": [' }) }]);
  const without = pagesOf(DRIVE).slice(1);
  twins('a page that never comes: its records hold the others, then stop', [{ pages: without }, { pages: without }, { pages: without }, {}]);
  const long = pagesOf(DRIVE).map((p) => Object.assign(p, { body: p.body.replace(/<description>[^<]*/g, `<description>${'Parole inventate. '.repeat(800)}`) }));
  const w = twins('texts cut, with none of the places of the title', [{ pages: long }]);
  check('T-B-R2-42 …and those rows say so', w.schede.some((r) => r.motivo === 'testo_tagliato'), true);
  const drive = told('incendio');
  const late = twins('a run cut after the facts, then a wider window', [{ drive, da: G[1], a: G[1], cut: 'fatti' }, { drive, da: G[0], a: G[1] }]);
  check('T-B-R2-42 …one fact, with the two articles', [rowsOf(late, 'esercizio').length, where(late).length], [1, 2]);
  twins('three runs cut one after the other, two that ask nothing, and riaccendi', [{ cut: 'presa' }, { cut: 'presa' }, { cut: 'presa' }, {}, {}, { riaccendi: true }]);
  twins('files not read to their end, then later days, one file at a time', [{ pages: pagesOf(DRIVE).filter((p) => p.name.includes(F[2])) }, { da: F[2], max: 1 }, { da: F[2], max: 1 }]);
  twins('a record put off, a run cut, then the days after theirs', [{ a: F[0], max_record: 1 }, { da: F[1], a: F[1], cut: 'presa' }, { da: F[2] }]);
  twins('riaccendi in a run cut after its lease, and the one after it', [{ cut: 'schede', fail: () => ERROR }, { cut: 'presa', riaccendi: true }, {}]);
  const gone = Object.assign({}, DRIVE);
  delete gone[F[0]];
  const lost = twins('a record that waits and whose file is gone, then nothing to do', [{ fail: lame('soccorso') }, { drive: gone }, { drive: gone }]);
  const row = lost.schede.find((r) => r.stato === 'fermo');
  check('T-B-R2-42 …it stops, and its row keeps what it held', [row.motivo, row.tentativi, JSON.parse(row.record).record_id === row.record_id, JSON.parse(row.uso).length], ['record_non_trovato', 1, true, 1]);
}

console.log(failures ? `\n${failures} FAILED of ${checks}` : `\nALL PASS (${checks} checks)`);
process.exit(failures ? 1 : 0);

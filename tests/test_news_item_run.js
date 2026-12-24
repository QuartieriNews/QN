#!/usr/bin/env node
/**
 * Channel B, a run of staging_B_voce (code-nodes/news-item-run.js, workflows/README.md «La voce delle
 * notizie»). A small stand-in of n8n walks the exported workflow itself, node by node and expression by
 * expression, with Drive, the Data tables, the clock and the two models in memory; it can kill the run at
 * any step. No network and no model: every fact, page, street and answer is invented (AGENTS.md rule 5).
 *
 * Run:  node tests/test_news_item_run.js   (exit 0 and "ALL PASS" required)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('util');

const ROOT = path.join(__dirname, '..');
const code = (name) => require(path.join(ROOT, 'code-nodes', `${name}.js`));
const g = code('news-group');
const { factSources } = code('news-fact');
const { MODELS, CONTROLLI } = code('news-item');
const run = code('news-item-run');
const WF = JSON.parse(fs.readFileSync(path.join(ROOT, 'workflows', 'staging_B_voce.json'), 'utf8'));

let failures = 0;
let checks = 0;
function check(label, actual, expected) {
  checks += 1;
  if (isDeepStrictEqual(actual, expected)) { console.log(`  ok   ${label}`); return; }
  failures += 1;
  console.log(`  FAIL ${label}\n       expected ${JSON.stringify(expected)}\n       got      ${JSON.stringify(actual)}`);
}
const copy = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const thrown = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };

/* ----- the stand-in of n8n: only the nodes and the options of this workflow ----- */

const KILL = Symbol('kill');
const nodes = new Map(WF.nodes.map((n) => [n.name, n]));
const compiled = new Map();
const compile = (args, src) => { const k = args + src; if (!compiled.has(k)) compiled.set(k, new Function(...args.split(','), src)); return compiled.get(k); };

/** A run of the workflow in the world `w`. `set` changes the parameters of «Parametri»; `kill` is the
 *  number of the operation after which n8n dies, a write or a call of the model included. */
function execute(w, set = {}, kill = Infinity) {
  w.execution += 1;
  const id = String(w.execution);
  const runs = new Map();
  let ops = 0;
  const op = (ms) => {
    ops += 1; w.clock += ms;
    if (ops >= kill) throw KILL;
    if (w.meanwhile && ops === w.meanwhile.op) { const { start: other } = w.meanwhile; w.meanwhile = null; other(); }
  };
  const evaluate = (value, item, input) => {
    if (typeof value !== 'string' || value[0] !== '=') return value;
    const $ = (name) => {
      const r = runs.get(name);
      const last = () => { if (!r) throw new Error(`the node «${name}» has not run`); return r[r.length - 1]; };
      return { isExecuted: Boolean(r), all: () => last(), first: () => last()[0], last: () => last()[last().length - 1], get item() { return item.from.get(name); } };
    };
    const time = (ms) => ({ toMillis: () => ms, toUTC: () => time(ms), toISO: () => new Date(ms).toISOString() });
    const js = (src) => compile('$,$json,$binary,$now,DateTime,$execution', `return (${src});`)($, item.json, item.binary, time(w.clock), { fromISO: (s) => time(Date.parse(s)) }, { id });
    const [, before, src, after] = /^=([^]*?)\{\{([^]*?)\}\}([^]*)$/.exec(value) || []; // the first pair that closes, as n8n
    if (src === undefined) return value.slice(1);
    return before || after ? before + js(src) + after : js(src);
  };
  const each = {
    set: (p, item) => (p.mode === 'raw' ? copy(evaluate(p.jsonOutput, item)) : Object.fromEntries(p.assignments.assignments.map((a) => [a.name, evaluate(a.value, item)]))),
    code: (p, item) => { const json = copy(item.json); return compile('$input,$json,$execution,require,module', p.jsCode)({ item: { json } }, json, { id }, require, { exports: {} }).json; },
    splitOut: (p, item) => item.json[p.fieldToSplitOut],
    dataTable: (p, item) => { op(300); const rows = w.tables[p.dataTableId.value].filter((r) => p.filters.conditions.every((c) => r[c.keyName] === evaluate(c.keyValue, item))); return rows.length ? rows : [{}]; },
    convertToFile: (p, item) => ({ $binary: { data: { fileName: evaluate(p.options.fileName, item), text: item.json[p.sourceProperty] } } }),
    googleDrive: (p, item) => { const saved = w.save(evaluate(p.folderId.value, item), evaluate(p.name, item), item.binary.data.text); op(700); return { id: saved.id }; },
    httpRequest: (p, item) => {
      const url = evaluate(p.url, item);
      const sent = p.method === 'POST' ? JSON.parse(evaluate(p.jsonBody, item)) : null;
      if (/api\.openai\.com/.test(url)) { const answer = w.model(sent, id); op(w.slow || 9000); return answer; }
      if (sent) { const made = w.save(sent.parents[0], sent.name, null); op(500); return { id: made.id }; }
      op(300);
      const file = /files\/([^?]+)\?alt=media$/.exec(url);
      if (file) return { body: w.drive.find((f) => f.id === file[1]).body };
      const query = evaluate(p.queryParameters.parameters.find((x) => x.name === 'q').value, item);
      const names = [...query.matchAll(/name = '([^']+)'/g)].map((m) => m[1]);
      return { files: w.drive.filter((f) => query.startsWith(`'${f.folder}' in parents`) && Date.parse(f.createdTime) + (w.lag || 0) <= w.clock && (!names.length || names.includes(f.name))).map(({ id: i, name, createdTime }) => ({ id: i, name, createdTime })) };
    },
  };
  const loop = { items: null, at: 0 };
  const queue = [['Avvio a mano', [{ json: {}, from: new Map() }]]];
  let error = null;
  try {
    while (queue.length) {
      const [name, input] = queue.shift();
      const n = nodes.get(name);
      const type = n.type.replace('n8n-nodes-base.', '');
      const p = n.parameters;
      let out = [[]];
      if (type === 'manualTrigger') out = [input];
      else if (type === 'stopAndError') throw new Error(evaluate(p.errorMessage, input[0]));
      else if (type === 'if') { out = [[], []]; for (const item of input) out[evaluate(p.conditions.conditions[0].leftValue, item) === true ? 0 : 1].push(item); }
      else if (type === 'splitInBatches') {
        if (!loop.items) loop.items = input;
        out = loop.at < loop.items.length ? [[], [loop.items[loop.at]]] : [loop.items, []];
        loop.at += 1;
      } else {
        for (const item of n.executeOnce ? input.slice(0, 1) : input) {
          for (const json of [].concat(each[type](p, item))) {
            const made = json.$binary ? { json: {}, binary: json.$binary } : { json };
            made.from = new Map(item.from).set(name, made);
            out[0].push(made);
          }
        }
      }
      runs.set(name, (runs.get(name) || []).concat([out.find((o) => o.length) || []]));
      ((WF.connections[name] || {}).main || []).forEach((to, k) => { if (out[k] && out[k].length) for (const x of to) queue.push([x.node, out[k]]); });
    }
  } catch (e) { error = e === KILL ? 'killed' : e.message; }
  const rapporto = w.drive.find((f) => f.name === `rapporto__${id}.json`);
  return { id, error, ops, rapporto: rapporto ? JSON.parse(rapporto.body) : null };
}
// The parameters are read from the export, and changed as a person does before a run.
const parametri = nodes.get('Parametri').parameters;
const EXPORTED = parametri.jsonOutput;
const start = (w, set, kill) => {
  const now = Object.assign({ max_voci: 5, tetto_usd: 1, only: [] }, set);
  parametri.jsonOutput = Object.entries(now).reduce((s, [k, v]) => s.replace(new RegExp(`(?<=[ {]${k}: )(?:\\d+|null|\\[\\])(?=, )`), JSON.stringify(v)), EXPORTED);
  try { return execute(w, now, kill); } finally { parametri.jsonOutput = EXPORTED; }
};

/* ----- the invented world: releases of one office, each with a fact ----- */

const LETTURE = '1CPtWeMWYd3LthCyocObAAIegVyW5iiJ0';
const ORIGINALI = '161R2jguiqHLg9JMvsUpMwj6YP4Vdk97H';
const COSTI = '1nA9_-WOaPrjP8gU37pKIcuB3FGzSbyeG';
const PROVE = '18fpYsHWhxZA_P3G2K1vv-EMB_ioH-DQ7';
const VIE = ['via dei Mandorli Finti', 'via delle Ginestre Finte', 'via dei Tulipani Finti', 'via delle Comete Finte', 'via dei Gelsi Finti', 'via degli Aceri Finti'];
const CONTATTI = ['06 5550 1234', 'ufficio.stampa@esempio-finto.it'];
const parte = (via) => `Le pattuglie sono arrivate in ${via} per le fiamme in un garage e hanno accompagnato fuori due persone, poi hanno chiuso la strada fino al mattino. Informazioni allo ${CONTATTI[0]} o a ${CONTATTI[1]}.`;
const NOW = Date.parse('2026-03-21T12:00:00Z');

/** `facts` releases, an hour apart, the last the most recent; the seventh would be a fact not to publish. */
function world(facts = 3, over = {}) {
  const inizio = '20260321T090000Z';
  const page = `originali/notizie_questure.poliziadistato.it_${inizio}_1.html`;
  const w = { clock: NOW, execution: 500, drive: [], tables: { '6aDBfHCRHeAgBuPF': [{ chiave: 'corsa', tipo: 'corsa' }], TLRFFokyp1XauFug: [] }, calls: [], ...over };
  w.save = (folder, name, body) => {
    const make = () => { const f = { id: `f${w.drive.length}`, folder, name, body, createdTime: new Date(w.clock).toISOString() }; w.drive.push(f); return f; };
    if (w.twice) make(); // a write that Drive took and n8n tried again
    return make();
  };
  const raws = VIE.slice(0, facts).map((via, i) => ({ source_id: 'questure.poliziadistato.it', page, retrieved_at: '2026-03-21T09:00:05.000Z', url: `https://questure.poliziadistato.it/it/Roma/articolo/finto-${i}`,
    title: `Fiamme in un box di ${via}`, published_at_utc: `2026-03-21T0${2 + i}:00:00Z`, categories: [], agency: false }));
  g.prepareFile({ name: `notizie_righe_${inizio}.json`, records: raws }).forEach((record, i) => {
    const risposta = { schede: [{ ambito: 'cronaca', tipo: 'incendio', tema: null, data_fatto: '2026-03-20', luoghi: [{ testo: VIE[i], livello: 'via' }], dettagli: [], case_status: null, nel_comune: true, persone: false,
      fatto_minore: false, fa_nomi: false, aggiornamento: null, sintesi: 'Un incendio in un garage.' }] };
    const row = g.answerRow({ record, answer: { ok: true, risposta, inviata: true }, execution_id: '1', now: '2026-03-21T10:00:00Z', prompt: 'x', letto: null });
    w.tables.TLRFFokyp1XauFug.push(row);
    const [scheda] = g.checkSchede(risposta, record).schede.map((s) => g.withRecord(s, record, 1));
    const fact = { content_id: g.factId(scheda), aperto_il: '2026-03-21T10:00:00Z', stato: 'aperto', regola: 'esercizio', schede: [Object.assign({ ruolo: 'apre' }, scheda)], dubbio: null };
    w.tables['6aDBfHCRHeAgBuPF'].push(g.factRow({ fact, pubblicazione: factSources(g.factRecords(fact)), execution_id: '1', now: '2026-03-21T10:00:00Z' }));
  });
  w.ids = w.tables['6aDBfHCRHeAgBuPF'].slice(1).map((r) => r.chiave);
  w.drive.push({ id: 'righe', folder: LETTURE, name: `notizie_righe_${inizio}.json`, body: JSON.stringify({ records: raws }), createdTime: '2026-03-21T09:00:05Z' },
    { id: 'pagina', folder: ORIGINALI, name: page.slice(10), body: `<html>${raws.map((r, i) => `<div class="elenco_notizie"><h3><a href="${r.url}">${r.title}</a></h3><p>${parte(VIE[i])}</p></div>`).join('')}</html>`, createdTime: '2026-03-21T09:00:05Z' });
  w.fixed = w.drive.length;
  /** The two models. What a call costs is counted here, whether its answer arrives or not. */
  w.model = (body, execution) => {
    const asked = JSON.parse(body.messages[1].content);
    const passo = body.model === MODELS.scrittura.id ? 'scrittura' : 'verifica';
    const via = VIE.find((v) => body.messages[1].content.includes(v));
    const call = { passo, via, execution, body, before: w.drive.map((f) => f.name), contata: contata(w) };
    w.calls.push(call);
    const special = w.answer && w.answer(passo, via, w.calls.length, body);
    const usage = w.usage || { prompt_tokens: 3000, completion_tokens: 400 };
    call.usd = special && special.statusCode >= 400 && special.statusCode < 500 ? 0 : (usage.prompt_tokens * MODELS[passo].token_testo_entrata + usage.completion_tokens * MODELS[passo].token_testo_uscita);
    if (special) return special;
    const value = passo === 'scrittura' ? { codice: asked.codice, titolo: `Garage in fiamme in ${via}`, testo: `Il 20 marzo il fuoco è partito in un garage di ${via}. Due persone sono uscite in tempo con l'aiuto della polizia.`, fonti: ['S1'], dubbi: [] }
      : { codice: asked.codice, esiti: Object.fromEntries(CONTROLLI.map((k) => [k, 'si'])) };
    return { statusCode: 200, body: { model: body.model, usage, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(value) } }] } };
  };
  return w;
}
const voci = (w) => (w.drive.find((f) => f.folder === PROVE && f.name === 'voci') || {}).id;
const mine = (w) => w.drive.filter((f) => f.folder === voci(w));
/** What the files say was spent, and what was. */
const contata = (w) => run.stateOf(mine(w)).speso;
const vera = (w) => w.calls.reduce((t, c) => t + c.usd, 0);
const later = (w) => { w.clock += run.PRESA_MS + 1000; };
const elements = (w) => mine(w).filter((f) => f.name.startsWith('roma__nws__')).map((f) => [f.name, JSON.parse(f.body)]);
const stati = (r) => r.rapporto.voci.map((v) => v.stato);

console.log('T-B-V-20 a clean run');
const clean = world(4);
const first = start(clean, { max_voci: 3 });
{
  const w = clean;
  check('T-B-V-20 the three most recent facts of four, one at a time: written, then verified', [first.error, w.calls.map((c) => [c.passo, c.via])],
    [null, [VIE[3], VIE[2], VIE[1]].flatMap((v) => [['scrittura', v], ['verifica', v]])]);
  check('T-B-V-20 three items, each with its verdict, and the report says so', [elements(w).map(([, x]) => [x.pilot.esito, x.pilot.verifica.passed, x.news.title]), first.rapporto.esiti, first.rapporto.voci.map((v) => v.file)],
    [[3, 2, 1].map((i) => ['pronta', true, `Garage in fiamme in ${VIE[i]}`]), { pronta: 3 }, elements(w).map(([name]) => name)]);
  check('T-B-V-20 every call has its own mark on Drive before it goes', w.calls.every((c, i) => c.before.filter((n) => n.startsWith('chiamata__') && n.includes(`__${c.passo}__${c.execution}__`)).length === Math.floor(i / 2) + 1), true);
  check('T-B-V-20 what is written is in prove/voci and in costi, and nowhere else', [...new Set(w.drive.slice(w.fixed).map((f) => f.folder))].sort(), [PROVE, COSTI, voci(w)].sort());
  check('T-B-V-20 …with the folder made once, and four rows of cost a fact', [w.drive.filter((f) => f.folder === PROVE).length, w.drive.filter((f) => f.folder === COSTI).length], [1, 12]);
  check('T-B-V-20 the spend is the one of the calls, in the report and in the rows', [first.rapporto.spesa, Math.round(w.drive.filter((f) => f.folder === COSTI).reduce((t, f) => t + JSON.parse(f.body).usd * 1e6, 0))],
    [{ prima_usd: 0, corsa_usd: vera(w) / 1e6, in_tutto_usd: vera(w) / 1e6 }, vera(w)]);
  check('T-B-V-20 no contact of a source reaches a model', [w.calls.some((c) => CONTATTI.some((x) => JSON.stringify(c.body).includes(x))), w.calls.every((c) => /\[telefono\][^]*\[email\]/.test(c.body.messages[1].content))], [false, true]);
  check('T-B-V-20 no file but the originals has words of a source', w.drive.slice(w.fixed).filter((f) => /pattuglie|box di/.test(String(f.body))).map((f) => f.name), []);
  const next = start(w, { max_voci: 3 });
  check('T-B-V-20 the next run takes the one that is left, in the same folder', [next.rapporto.voci.map((v) => v.content_id), w.drive.filter((f) => f.folder === PROVE).length], [[w.ids[0]], 1]);
  const calls = w.calls.length;
  const none = start(w, {});
  check('T-B-V-20 …and the one after has nothing to do, and says it', [w.calls.length - calls, none.error, none.rapporto.gia_fatti, none.rapporto.voci], [0, null, 4, []]);
}

console.log('T-B-V-21 a run killed at every step');
{
  const steps = first.ops + 2;
  const bad = [];
  let refused = 0;
  let cut = 0;
  for (const twice of [false, true]) {
    for (let k = 1; k <= steps; k += 1) {
      const w = world(3, { twice });
      const say = (what) => bad.push(`${twice ? 'twice ' : ''}${k}: ${what}`);
      const dead = start(w, { max_voci: 3 }, k);
      if (dead.error !== 'killed') continue;
      cut += 1;
      if (contata(w) < vera(w)) say('spent more than its files say');
      const before = w.calls.length;
      const open = mine(w).some((f) => f.name.startsWith('corsa__')) && !dead.rapporto;
      const soon = start(w, {});
      if (open) {
        refused += 1;
        if (w.calls.length !== before || !/non ha ancora il suo rapporto/.test(soon.error) || soon.rapporto.avviso !== 'altra_corsa') say('a run started while the other may be alive');
      }
      later(w);
      const after = start(w, {});
      if (after.error) say(after.error);
      if (open && !after.rapporto.corse_tagliate.includes(dead.id)) say('the killed run is not said');
      const written = Object.fromEntries(VIE.slice(0, 3).map((v) => [v, w.calls.filter((c) => c.via === v && c.passo === 'scrittura').length]));
      if (Object.values(written).some((n) => n < 1 || n > 2)) say(`writings ${Object.values(written)}`);
      const again = Object.values(written).filter((n) => n > 1).length;
      if (after.rapporto.tentativi_tagliati.length < again) say('paid twice and not said');
      if (contata(w) < vera(w) || w.calls.some((c, i) => c.contata < w.calls.slice(0, i + 1).reduce((t, x) => t + x.usd, 0))) say('a call went before its mark');
      const last = start(w, {});
      if (last.rapporto.voci.length || last.rapporto.gia_fatti !== 3) say('a fact is left');
    }
  }
  check(`T-B-V-21 ${cut} runs killed, ${refused} of them open: no spend is hidden, no fact is written more than twice, and the next run ends the work`, bad, []);
  check('T-B-V-21 …from the first step to the last', cut >= 2 * first.ops, true);
  const two = [];
  let waited = 0;
  for (let k = 1; k <= first.ops; k += 1) {
    const w = world(3);
    let other = null;
    w.meanwhile = { op: k, start: () => { other = start(w, {}); } };
    start(w, {});
    if (w.calls.length !== 6 || w.drive.filter((f) => f.folder === PROVE).length > 1) two.push(k);
    if (other.error) waited += 1;
  }
  check(`T-B-V-21 a second run started at any step of the first (${waited} times the first was open): each fact is written once`, [two, waited > first.ops / 2], [[], true]);
}

console.log('T-B-V-22 two attempts for a fact, and no more');
{
  const w = world(1);
  /** The operation at which the n-th call of a run is on its way. */
  const at = (n) => { for (let k = 1; ; k += 1) { const probe = world(1); start(probe, {}, k); if (probe.calls.length === n) return k; } };
  const [writing, verifying] = [at(1), at(2)];
  start(w, {}, writing);
  later(w);
  start(w, {}, verifying);
  later(w);
  const third = start(w, {});
  check('T-B-V-22 killed on the writing and then on the verification: the third run asks nothing and says which fact stopped', [w.calls.map((c) => c.passo), third.rapporto.fermi, third.rapporto.voci], [['scrittura', 'scrittura', 'verifica'], w.ids, []]);
  check('T-B-V-22 …with the calls of the two attempts counted at the most', [third.rapporto.tentativi_tagliati.map((t) => t.tentativo), third.rapporto.spesa.prima_usd * 1e6 > vera(w)], [[1, 2], true]);
}
{
  const w = world(1, { answer: (passo) => (passo === 'verifica' ? { error: { message: 'timeout' } } : null) });
  const one = start(w, {});
  const two = start(w, {});
  const three = start(w, {});
  check('T-B-V-22 a verification that never comes is an attempt; the item is there, never ready', [stati(one), stati(two), three.rapporto.fermi, elements(w).map(([n, x]) => [n.replace(/[0-9a-f]{16}/, 'k'), x.pilot.esito])],
    [['riprova'], ['riprova'], w.ids, [['roma__nws__k.json', 'da_rivedere'], ['roma__nws__k__2.json', 'da_rivedere']]]);
}

console.log('T-B-V-23 the bound of the spend');
/** Models that use every token they may: a byte a token, and the longest answer. */
const greedy = (w) => {
  const { model } = w;
  w.model = (body, id) => { w.usage = { prompt_tokens: Buffer.byteLength(JSON.stringify(body)), completion_tokens: body.max_completion_tokens }; return model(body, id); };
  return w;
};
{
  const w = world(1);
  check('T-B-V-23 without a bound the run stops before it reads or writes anything', [start(w, { tetto_usd: null }).error, w.drive.length], ['tetto_usd_mancante', w.fixed]);
  check('T-B-V-23 …and so with one, or a number of facts, or a list, that does not read', [{ tetto_usd: 0 }, { max_voci: 0 }, { only: ['x'] }].map((x) => start(world(1), x).error), ['tetto_usd_mancante', 'max_voci_non_valido', 'only_non_valido']);
  const over = [];
  let some = 0;
  for (let tetto = 5000; tetto <= 700000; tetto += 5000) {
    const x = greedy(world(3));
    const r = start(x, { tetto_usd: tetto / 1e6 });
    if (vera(x) > tetto) over.push(tetto);
    if (x.calls.filter((c) => c.passo === 'scrittura').length !== x.calls.filter((c) => c.passo === 'verifica').length) over.push(`${tetto}: words without a verification`);
    if ((x.calls.length < 6) !== /la spesa è arrivata al tetto/.test(r.error)) over.push(`${tetto}: ${r.error}`);
    if (x.calls.length > 0 && x.calls.length < 6) some += 1;
  }
  check('T-B-V-23 whatever the bound, models at their most never pass it, no fact is left half way, and the run says it stopped', [over, some > 0], [[], true]);
  const x = world(3, { answer: () => ({ statusCode: 200, body: '{' }) });
  const unknown = start(x, {});
  check('T-B-V-23 a call that does not say what it used counts at the most', [stati(unknown), unknown.rapporto.voci.every((v) => v.chiamate.length === 1 && v.chiamate[0].usd === v.chiamate[0].usd_max && !v.chiamate[0].uso_noto), contata(x) > vera(x)],
    [['riprova', 'riprova', 'riprova'], true, true]);
  check('T-B-V-23 …and its rows of cost are null, never zero', x.drive.filter((f) => f.folder === COSTI).every((f) => JSON.parse(f.body).usd === null), true);
  const spent = start(clean, { tetto_usd: vera(clean) / 1e6 });
  check('T-B-V-23 what other runs spent counts', spent.rapporto.spesa.prima_usd, vera(clean) / 1e6);
  const y = greedy(world(6));
  const runs = [0, 1, 2].map(() => { const before = y.calls.length; const r = start(y, { tetto_usd: 0.25 }); return [y.calls.length - before > 0, r.rapporto.voci.filter((v) => !v.motivi.includes('tetto_di_spesa')).length > 0, r.rapporto.da_fare > 0]; });
  check('T-B-V-23 …and stops the calls: with facts left and the bound almost spent, the next runs ask nothing', [runs, vera(y) <= 0.25e6, vera(y) > 0.125e6], [[[true, true, true], [false, false, true], [false, false, true]], true, true]);
  const late = greedy(world(5, { lag: 3000 }));
  let other = null;
  late.meanwhile = { op: 3, start: () => { other = start(late, { tetto_usd: 0.25 }); } };
  check('T-B-V-23 a list of Drive that does not have this run yet may lack the others and their spend: nothing is asked', [start(late, { tetto_usd: 0.25 }).error, other.error, late.calls.length], ['elenco_in_ritardo', 'elenco_in_ritardo', 0]);
  const full = greedy(world(6));
  start(full, { tetto_usd: 0.25 });
  const [soFar, asked] = [vera(full), full.calls.length];
  full.lag = 1e9;
  check('T-B-V-23 …nor when it comes back empty after a run that spent', [start(full, { tetto_usd: 0.25 }).error, full.calls.length - asked, vera(full) - soFar], ['elenco_in_ritardo', 0, 0]);
}

console.log('T-B-V-24 a service that takes no call');
{
  const w = world(3, { answer: () => ({ statusCode: 401, body: { error: {} } }) });
  const r = start(w, {});
  check('T-B-V-24 the first refusal stops the calls of the run, costs nothing and is an error', [w.calls.length, stati(r), r.rapporto.spesa.in_tutto_usd, /ha rifiutato una chiamata/.test(r.error)], [1, ['rifiutata', 'non_chiesta', 'non_chiesta'], 0, true]);
  start(w, {}); start(w, {});
  w.answer = null;
  check('T-B-V-24 …and is no attempt: with the service back every fact is written', stati(start(w, {})), ['pronta', 'pronta', 'pronta']);
  const every = (statusCode) => { const x = world(2, { answer: () => ({ statusCode, body: {} }) }); return stati(start(x, {})).join(); };
  check('T-B-V-24 …for a key, a credit, a permission, a model or a pace', [401, 402, 403, 404, 429].map(every), Array(5).fill('rifiutata,non_chiesta'));
  const QUOTA = { statusCode: 429, body: { error: { message: 'Parola segreta', type: 'insufficient_quota', code: 'insufficient_quota' } } };
  const poor = world(3, { answer: () => QUOTA });
  const broke = start(poor, {});
  check('T-B-V-24 no credit left has its own word: what to do, that nothing is lost, and nothing the supplier wrote', [stati(broke).join(), poor.calls.length, broke.rapporto.servizio, /il credito del conto OpenAI è finito, .*ricarica e poi si rilancia; nessun fatto ha perso un tentativo/.test(broke.error),
    broke.error.includes(broke.rapporto.messaggio), mine(poor).some((f) => /segreta|insufficient/.test(f.body))], ['rifiutata,non_chiesta,non_chiesta', 1, 'credito_finito', true, true, false]);
  const twin = start(world(3, { answer: () => ({ statusCode: 429, body: { error: { message: 'x', type: null, code: 'credit_balance_exhausted' } } }) }), {});
  check('T-B-V-24 …the same when the service gives only the other name of it', [stati(twin), twin.rapporto.servizio, twin.error], [stati(broke), 'credito_finito', broke.error]);
  // The same refusals at the verification: the words are paid for, so the attempt counts, and no other fact is asked.
  const late = (answer) => { const x = world(3, { answer: (passo) => (passo === 'verifica' ? answer : null) }); const o = start(x, {});
    return [stati(o).join(), x.calls.map((c) => c.passo).join(), o.rapporto.spesa.corsa_usd * 1e6 === vera(x) && vera(x) > 0, o.rapporto.servizio, /fatti che hanno perso un tentativo: 1 /.test(o.error)]; };
  check('T-B-V-24 …at the verification it stops the run after one paid writing, and the attempt counts', [{ statusCode: 429, body: {} }, { statusCode: 404, body: {} }, { statusCode: 401, body: {} }, QUOTA].map(late),
    ['http_429', 'http_404', 'http_401', 'credito_finito'].map((x) => ['riprova,non_chiesta,non_chiesta', 'scrittura,verifica', true, x, true]));
}
{
  // The most recent fact, the first of every run, is the one whose request the service does not take.
  const w = world(4, { answer: (passo, via) => (via === VIE[3] ? { statusCode: 400, body: { error: {} } } : null) });
  const one = start(w, {});
  check('T-B-V-24 a refusal of one request is an attempt of its fact, costs nothing and does not stop the others', [stati(one), one.error, one.rapporto.voci[0].errore, one.rapporto.voci[0].usd], [['riprova', 'pronta', 'pronta', 'pronta'], null, 'http_400', 0]);
  check('T-B-V-24 …and after two the fact is stopped, and said', [stati(start(w, {})), start(w, {}).rapporto.fermi], [['riprova'], [w.ids[3]]]);
  const half = world(3, { answer: (passo, via) => (passo === 'verifica' && via === VIE[2] ? { statusCode: 400, body: { error: {} } } : null) });
  check('T-B-V-24 …also when it is the verification', stati(start(half, {})), ['riprova', 'pronta', 'pronta']);
}
{
  const down = (answer) => { const x = world(4, { answer }); const r = start(x, {}); return [stati(r).join(), x.calls.length, r.rapporto.servizio, /ha rifiutato una chiamata o non risponde/.test(r.error)]; };
  const two = 'riprova,riprova,non_chiesta,non_chiesta';
  check('T-B-V-24 a service that fails for two facts in a row stops the run: an error, no answer, or a request it never takes', [() => ({ statusCode: 500, body: '' }), () => ({ error: { message: 'timeout' } }), () => ({ statusCode: 400, body: {} })].map(down),
    [[two, 2, 'http_500', true], [two, 2, 'nessuna_risposta', true], [two, 2, 'http_400', true]]);
  const turns = (...answers) => { let i = 0; return () => { i += 1; return answers[i - 1]; }; };
  const [no400, no500, noJson] = [{ statusCode: 400, body: {} }, { statusCode: 500, body: '' }, { statusCode: 200, body: '{' }];
  check('T-B-V-24 …of whatever kind, but not for an answer that does not read', [down(turns(no400, no500)), down(turns(noJson, no500))], [[two, 2, 'http_500', true], ['riprova,riprova,pronta,pronta', 6, null, false]]);
  const told = (r) => [stati(r).join(), /; ([^;]*un tentativo[^;(]*?) \(/.exec(r.error)[1], r.error.includes(r.rapporto.messaggio)];
  const no401 = { statusCode: 401, body: {} };
  const lame = world(3); lame.answer = () => no401;
  const newest = lame.ids[2]; const rows = lame.tables.TLRFFokyp1XauFug; // the records of the first fact are gone
  lame.tables.TLRFFokyp1XauFug = rows.filter((r) => !JSON.stringify(lame.tables['6aDBfHCRHeAgBuPF'].find((f) => f.chiave === newest)).includes(r.chiave.replace(/^schede:/, '')));
  check('T-B-V-24 …the error counts every attempt lost in the run: an answer that did not read, a record that did not come; not a fact that was written', [start(world(3, { answer: turns(noJson, no401) }), {}), start(lame, {}), start(world(3, { answer: turns(null, null, no401) }), {})].map(told),
    [['riprova,rifiutata,non_chiesta', 'fatti che hanno perso un tentativo: 1', true], ['riprova,rifiutata,non_chiesta', 'fatti che hanno perso un tentativo: 1', true], ['pronta,rifiutata,non_chiesta', 'nessun fatto ha perso un tentativo', true]]);
  const alone = (answer) => { const r = start(world(3, { answer }), { max_voci: 1 }); return [stati(r).join(), r.rapporto.avviso, r.rapporto.servizio, r.error === null ? null : /\((\w+)\): .*(forma|minuto|suo stato)/.exec(r.error).slice(1).join()]; };
  check('T-B-V-24 …and in a run of one fact, which has no second one, no call that held is an error too, of the writing or of the verification', [() => no400, () => no500, () => ({ error: { message: 'timeout' } }), (passo) => (passo === 'verifica' ? no500 : null), () => noJson].map(alone),
    [['riprova', 'servizio_rifiuta', 'http_400', 'http_400,forma'], ['riprova', 'servizio_rifiuta', 'http_500', 'http_500,suo stato'], ['riprova', 'servizio_rifiuta', 'nessuna_risposta', 'nessuna_risposta,suo stato'], ['riprova', 'servizio_rifiuta', 'http_500', 'http_500,suo stato'], ['riprova', null, null, null]]);
  check('T-B-V-24 …not when another fact passed between them', down((passo, via) => (via === VIE[2] || via === VIE[0] ? { statusCode: 500, body: '' } : null)), ['pronta,riprova,pronta,riprova', 6, null, false]);
}

console.log('T-B-V-25 what is asked, and what is missing');
{
  const w = world(3);
  const r = start(w, { only: [w.ids[0], 'qn:roma:nws:0000000000000000'] });
  check('T-B-V-25 only the facts asked by id, and the report says what was not found', [w.calls.map((c) => c.via), r.rapporto.only_saltati], [[VIE[0], VIE[0]], [{ content_id: 'qn:roma:nws:0000000000000000', motivo: 'non_in_tabella' }]]);
  check('T-B-V-25 a fact already done is not done again when asked by id', start(w, { only: [w.ids[0]] }).rapporto.only_saltati, [{ content_id: w.ids[0], motivo: 'già_fatto' }]);
  const no = world(1);
  no.tables['6aDBfHCRHeAgBuPF'][1].pubblicabile = 'no';
  check('T-B-V-25 a fact the grouping does not let out is never taken', [start(no, {}).rapporto.non_pubblicabili, start(no, { only: no.ids }).rapporto.only_saltati[0].motivo, no.calls.length], [1, 'non_pubblicabile', 0]);
  const lost = (name) => { const x = world(1); x.drive = x.drive.filter((f) => f.id !== name); x.fixed = 1; const a = start(x, {}); return [a.rapporto.voci[0].stato, a.rapporto.voci[0].errore, x.calls.length]; };
  check('T-B-V-25 a page or a file of records that does not come is an attempt without a call', [lost('pagina'), lost('righe')], [['riprova', 'pagina_mancante', 0], ['riprova', 'record_mancante', 0]]);
  const old = world(1); old.clock = Date.parse('2026-03-25T12:00:00Z');
  const stop = start(old, {});
  check('T-B-V-25 a fact out of time closes without a call and without an item', [stop.rapporto.voci[0].stato, stop.rapporto.voci[0].motivi, old.calls.length, elements(old).length, start(old, {}).rapporto.gia_fatti], ['scartata', ['fuori_tempo'], 0, 0, 1]);
  const slow = world(6, { slow: 150000 });
  const s = start(slow, { max_voci: 6 });
  check('T-B-V-25 no fact starts after ten minutes, and what is left is said and not an error', [stati(s), s.error, slow.clock - NOW < 15 * 60 * 1000], [['pronta', 'pronta', 'non_chiesta', 'non_chiesta', 'non_chiesta', 'non_chiesta'], null, true]);
  check('T-B-V-25 …and comes first in the next run', stati(start(slow, { max_voci: 1 })), ['pronta']);
}

console.log('T-B-V-26 the names of the files');
{
  const K = '0123456789abcdef';
  const files = (...names) => names.map((name) => ({ name, createdTime: '2026-03-21T12:00:00Z' }));
  const s = (...names) => { const { speso, tentativi } = run.stateOf(files(...names)); return [speso, tentativi.length]; };
  check('T-B-V-26 a call counts at the most until its attempt ends, and then at what it cost', [s(`chiamata__${K}__1__scrittura__7__900.json`, `chiamata__${K}__1__verifica__7__800.json`), s(`chiamata__${K}__1__scrittura__7__900.json`, `esito__${K}__1__7__250__pronta.json`)], [[1700, 1], [250, 1]]);
  check('T-B-V-26 a file written twice counts once, and a second fact of a record is another fact', [s(...Array(2).fill(`chiamata__${K}__1__scrittura__7__900.json`)), s(`chiamata__${K}__1__scrittura__7__900.json`, `chiamata__${K}-f2__1__scrittura__7__900.json`)], [[900, 1], [1800, 2]]);
  check('T-B-V-26 a name of ours that does not read stops the run; any other file is left alone', [thrown(() => s(`esito__${K}__1__7__250__boh.json`)), thrown(() => s('chiamata__x.json')), s('appunti.txt', 'Copia di corsa__7.json')], ['file_illeggibile', 'file_illeggibile', [0, 0]]);
}

console.log('T-B-V-27 the steps, one by one');
{
  const P = { max_voci: 5, tetto_usd: 1, only: [], now: '2026-03-21T12:00:00Z', execution_id: '7', prezzi: MODELS };
  const body = { model: MODELS.verifica.id, max_completion_tokens: MODELS.verifica.max, messages: [] };
  const most = Buffer.byteLength(JSON.stringify(body)) * MODELS.verifica.token_testo_entrata + MODELS.verifica.max * MODELS.verifica.token_testo_uscita;
  const prima = { passo: 'scrittura', chiedi: true, motivo: null, udollari: 40000 };
  const seconda = (tetto, usd, over) => run.mark({ parametri: { ...P, tetto_usd: tetto / 1e6 }, passo: 'verifica', content_id: 'qn:roma:nws:0123456789abcdef', chiave: '0123456789abcdef', tentativo: 1, body, prima, stato: { speso: 100, voci: [], fermata: null },
    costi: usd === undefined ? [] : [{ passo: 'scrittura', usd: usd && usd / 2 }, { passo: 'scrittura', usd: usd && usd / 2 }], ...over }).marca.motivo;
  check('T-B-V-27 before the verification the writing counts for what it did cost, or the most when it does not say', [seconda(100 + 0.006 * 1e6 + most, 0.006), seconda(100 + 0.006 * 1e6 + most - 1, 0.006), seconda(100 + 40000 + most, null), seconda(100 + 40000 + most - 1, null)],
    [null, 'tetto_di_spesa', null, 'tetto_di_spesa']);
  check('T-B-V-27 a request for a model whose prices the run does not have stops it', thrown(() => seconda(1e6, 0.006, { body: { ...body, model: 'un-altro' } })), 'prezzi_di_un_altro_modello');
  const half = run.close({ parametri: P, cartelle: { voci: 'V', costi: 'C' }, content_id: 'qn:roma:nws:0123456789abcdef', chiave: '0123456789abcdef', tentativo: 1, marche: [prima, { passo: 'verifica', chiedi: false, motivo: 'tetto_di_spesa', udollari: 1 }],
    risultato: { esito: null, motivi: ['second_verification_missing'], errore: null, item: {}, file_name: 'x.json', costi: [{ id: 'a', passo: 'scrittura', usd: 0.006 }] }, stato: { speso: 100, voci: [], fermata: null } });
  check('T-B-V-27 words left without their verification are an attempt, and the last file of an attempt is its end', [half.stato.voci[0].stato, half.stato.voci[0].errore, half.documenti.map((d) => [d.cartella, d.name])],
    ['riprova', 'tetto_di_spesa', [['V', 'x.json'], ['C', 'costo_openai_a.json'], ['V', 'esito__0123456789abcdef__1__7__6000__riprova.json']]]);
  check('T-B-V-27 a list of files cut by Drive stops the run', thrown(() => run.pick({ parametri: P, files: [], nextPageToken: 'x', rows: [] })), 'elenco_incompleto');
  check('T-B-V-27 …and so does one with other runs and not this one', ['7', '8'].map((n) => thrown(() => run.pick({ parametri: P, files: [{ name: 'corsa__6.json', createdTime: P.now }, { name: 'rapporto__6.json' }, { name: `corsa__${n}.json`, createdTime: P.now }], rows: [] }))), [null, 'elenco_in_ritardo']);
  const w = world(2);
  const righe = w.drive.find((f) => f.id === 'righe');
  const moved = JSON.parse(righe.body); moved.records.reverse(); righe.body = JSON.stringify(moved);
  check('T-B-V-27 a title of another record is never taken for the one of the fact', [start(w, {}).rapporto.voci.map((v) => v.errore), w.calls.length], [['record_mancante', 'record_mancante'], 0]);
  const twoRows = world(1);
  const table = twoRows.tables['6aDBfHCRHeAgBuPF'];
  table.unshift({ ...table[1], pubblicabile: 'no', scritto_il: '2026-03-21T11:00:00Z' });
  check('T-B-V-27 of two rows of a fact the last written counts', start(twoRows, {}).rapporto.non_pubblicabili, 1);
}

console.log('');
if (failures === 0) console.log(`ALL PASS (${checks} checks)`);
else { console.log(`${failures} FAILED of ${checks}`); process.exit(1); }

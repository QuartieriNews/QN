/**
 * news-item-run.js — workstream B: the steps of a run of staging_B_voce around news-item.js: which facts
 * are taken, what is spent, the mark a run leaves before every call, what it writes after. The rules are
 * DEC-042 and docs/pilota/CONTRATTI.md, sections 5 and 7 B; how a run is started and read is in
 * workflows/README.md, «La voce delle notizie». It asks no model and names none: the prices come in
 * with `parametri`, taken from news-item.js when the workflow is built.
 *
 * THE STATE IS IN THE NAMES of the files of `B Notizie/prove/voci/`, and only grows: Drive adds no row to
 * a file, and a run that is killed leaves what it had already written. `corsa__` opens a run and
 * `rapporto__` ends it; `chiamata__`, written before a call, has the most it can cost; `esito__`, the last
 * file of an attempt, has what it cost. An attempt without `esito__` counts at the most, for ever.
 *
 * ONE SOURCE, TWO CONTEXTS (code-nodes/README.md): under plain Node `$input` is undefined, so the tail
 * exports and stops; inside the n8n Code node ("Run Once for Each Item", JavaScript) the same file runs
 * its per-item adapter. Acceptance: tests/test_news_item_run.js (T-B-V-20…T-B-V-27).
 */
'use strict';

/** Attempts of one fact; how long a run without its report may still be alive, longer than the timeout of
 *  the workflow; when a run stops starting facts, so that the last one ends inside it. PROVISIONAL. */
const TENTATIVI = 2;
const PRESA_MS = 20 * 60 * 1000;
const INIZIO_MS = 10 * 60 * 1000;
/** Where an attempt ends. The first three close the fact; `rifiutata`, a call the service did not take, is
 *  no attempt. */
const CHIUSI = ['pronta', 'da_rivedere', 'scartata'];
const STATI = [...CHIUSI, 'riprova', 'rifiutata'];
/** A refusal that every call of the run would have: credit, key, permission, model, pace. Another one is of its own
 *  request, and an attempt. An error of the service for two facts in a row stops the run too. PROVISIONAL. */
const PER_TUTTI = /^(?:credito_finito|http_(?:401|402|403|404|429))$/;
const SERVIZIO = /^(?:credito_finito|http_\d+|nessuna_risposta)$/;
/** What a person does after an error of the service: the first line that fits. */
const CHE_FARE = [[/^credito_finito$/, 'il credito del conto OpenAI è finito, chi gestisce il conto lo ricarica e poi si rilancia'],
  [/^http_429$/, 'troppe richieste in poco tempo, si aspetta qualche minuto e si rilancia'],
  [/^http_40[1-4]$/, 'chiave, conto, permesso o modello, si corregge nel conto OpenAI e solo dopo si rilancia'],
  [/^http_4(?!08)/, 'non accetta la richiesta, se succede a più fatti ne è sbagliata la forma e non si rilancia'],
  [/^/, 'il guasto è suo, si guarda il suo stato prima di rilanciare perché una chiamata senza risposta si conta al massimo']];
/** The reasons of news-item.js that may be only a file that did not come. */
const TECNICI = ['record_mancante', 'pagina_mancante'];

const KEY = '([0-9a-f]{16}(?:-f\\d+)?)';
const NAMES = [['corsa', /^corsa__(\d+)\.json$/], ['rapporto', /^rapporto__(\d+)\.json$/],
  ['chiamata', new RegExp(`^chiamata__${KEY}__(\\d+)__(scrittura|verifica)__(\\d+)__(\\d+)\\.json$`)],
  ['esito', new RegExp(`^esito__${KEY}__(\\d+)__(\\d+)__(\\d+)__(${STATI.join('|')})\\.json$`)]];
const ID = new RegExp(`^qn:roma:nws:${KEY}$`);
const keyOf = (content_id) => { const m = ID.exec(content_id); if (!m) throw new Error('fact_invalid'); return m[1]; };
const usd = (micro) => micro / 1e6;
const text = (v) => JSON.stringify(v, null, 1);

/** The parameters of a run, or an error before anything is read or written: no run without a bound. */
function checked(p) {
  const positive = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
  if (!p || !positive(p.tetto_usd)) throw new Error('tetto_usd_mancante');
  if (!Number.isInteger(p.max_voci) || p.max_voci < 1) throw new Error('max_voci_non_valido');
  if (!Array.isArray(p.only) || !p.only.every((x) => typeof x === 'string' && ID.test(x))) throw new Error('only_non_valido');
  if (!/^\d+$/.test(p.execution_id) || !Number.isFinite(Date.parse(p.now))) throw new Error('corsa_non_valida');
  for (const passo of ['scrittura', 'verifica']) {
    const m = (p.prezzi || {})[passo];
    if (!m || !m.id || ![m.token_testo_entrata, m.token_testo_uscita, m.max].every(positive)) throw new Error('prezzi_mancanti');
  }
  return p;
}

/** The file that opens the run. */
function start({ parametri }) {
  const p = checked(parametri);
  return { name: `corsa__${p.execution_id}.json`, text: text({ execution_id: p.execution_id, aperta_il: p.now, max_voci: p.max_voci, tetto_usd: p.tetto_usd, only: p.only }) };
}

/** What the files say: the runs, the attempts, the spend in millionths of a dollar. The same name twice is
 *  one file (a write tried again); a name of ours that does not read stops the run: it may hide a call. */
function stateOf(files) {
  const corse = new Map();
  const rapporti = new Set();
  const tentativi = new Map();
  const seen = new Set();
  for (const f of files) {
    const [kind, ...m] = NAMES.map(([k, re]) => { const x = re.exec(f.name); return x && [k, ...x.slice(1)]; }).find(Boolean) || [];
    if (!kind && /^(?:corsa|rapporto|chiamata|esito)__/.test(f.name)) throw new Error('file_illeggibile');
    if (!kind || seen.has(f.name)) continue;
    seen.add(f.name);
    if (kind === 'corsa') corse.set(m[0], f.createdTime);
    else if (kind === 'rapporto') rapporti.add(m[0]);
    else {
      const [chiave, n, execution_id] = kind === 'chiamata' ? [m[0], m[1], m[3]] : m;
      const id = [chiave, n, execution_id].join(' ');
      if (!tentativi.has(id)) tentativi.set(id, { chiave, n: Number(n), execution_id, chiamate: 0, esito: null, speso: 0 });
      const t = tentativi.get(id);
      if (kind === 'chiamata') t.chiamate += Number(m[4]);
      else Object.assign(t, { esito: m[4], speso: Number(m[3]) });
    }
  }
  const all = [...tentativi.values()].map((t) => (t.esito ? t : Object.assign(t, { speso: t.chiamate })));
  return { corse: [...corse].filter(([id]) => !rapporti.has(id)).map(([id, at]) => ({ id, at })), tentativi: all, speso: all.reduce((s, t) => s + t.speso, 0) };
}

/** What is known of a fact: closed, stopped after its attempts, and the number of the next one. */
function historyOf(tentativi, chiave) {
  const mine = tentativi.filter((t) => t.chiave === chiave);
  const chiuso = mine.some((t) => CHIUSI.includes(t.esito));
  return { chiuso, fermo: !chiuso && mine.filter((t) => t.esito !== 'rifiutata').length >= TENTATIVI, prossimo: Math.max(0, ...mine.map((t) => t.n)) + 1 };
}

/** The hour of the last source of a fact: the one it came out, or the one it was read. */
const lastHour = (fact) => Math.max(...fact.schede.map((t) => Date.parse(String(t.published_at_utc).includes('T') ? t.published_at_utc : t.retrieved_at)).filter(Number.isFinite), 0);

/** The facts of this run, the most recent first. Another run without its report that may still be alive
 *  leaves none: two that start together both stop, because each has opened before it reads the list. A list without this
 *  run is late, and may lack the others. */
function pick({ parametri, files, nextPageToken, rows }) {
  const p = checked(parametri);
  if (nextPageToken) throw new Error('elenco_incompleto');
  const s = stateOf(files);
  if (!s.corse.some((c) => c.id === p.execution_id)) throw new Error('elenco_in_ritardo'); // it would not have the spend either
  const alive = s.corse.filter((c) => c.id !== p.execution_id && !(Date.parse(c.at) <= Date.parse(p.now) - PRESA_MS));
  const last = new Map(rows.filter((r) => r && r.tipo === 'fatto').sort((a, b) => (a.scritto_il < b.scritto_il ? -1 : 1)).map((r) => [r.chiave, r]));
  const why = (r) => { const h = historyOf(s.tentativi, keyOf(r.chiave)); return r.pubblicabile !== 'si' ? 'non_pubblicabile' : h.chiuso ? 'già_fatto' : h.fermo ? 'fermo' : null; };
  const judged = [...last.values()].map((r) => ({ r, motivo: why(r) }));
  const wanted = judged.filter((x) => !p.only.length || p.only.includes(x.r.chiave));
  const free = wanted.filter((x) => !x.motivo).map(({ r }) => ({ r, fact: JSON.parse(r.fatto) }))
    .sort((a, b) => lastHour(b.fact) - lastHour(a.fact) || (a.r.chiave < b.r.chiave ? -1 : 1));
  const voci = alive.length ? [] : free.slice(0, p.max_voci).map(({ r, fact }) => ({ content_id: r.chiave, chiave: keyOf(r.chiave), tentativo: historyOf(s.tentativi, keyOf(r.chiave)).prossimo,
    fact, raggruppamento: { pubblicabile: true, motivo: r.motivo || null }, records: fact.schede }));
  const count = (motivo) => judged.filter((x) => x.motivo === motivo).length;
  return { voci, chiavi: [...new Set(voci.flatMap((v) => v.fact.schede.map((t) => t.record_id)))].map((id) => ({ chiave: `schede:${id}` })),
    stato: { speso: s.speso, voci: [], fermata: null },
    conti: { altra_corsa: alive.map((c) => c.id), fatti: judged.length, non_pubblicabili: count('non_pubblicabile'), gia_fatti: count('già_fatto'), da_fare: free.length, scelti: voci.length, speso_prima_usd: usd(s.speso),
      fermi: judged.filter((x) => x.motivo === 'fermo').map((x) => x.r.chiave), corse_tagliate: s.corse.filter((c) => c.id !== p.execution_id && !alive.includes(c)).map((c) => c.id),
      tentativi_tagliati: s.tentativi.filter((t) => !t.esito && !alive.some((c) => c.id === t.execution_id)).map((t) => ({ chiave: t.chiave, tentativo: t.n, execution_id: t.execution_id, contata_usd: usd(t.speso) })),
      only_saltati: p.only.filter((id) => !voci.some((v) => v.content_id === id)).map((content_id) => ({ content_id, motivo: last.has(content_id) ? why(last.get(content_id)) || (alive.length ? 'altra_corsa' : 'oltre_max_voci') : 'non_in_tabella' })) } };
}

const recordsOf = (schede) => new Map(schede.filter((r) => r && r.tipo === 'schede' && r.record).map((r) => [r.record_id, JSON.parse(r.record)]));
const fileOf = (r) => `notizie_righe_${r.inizio}.json`;
const pageOf = (r) => String(r.page).replace(/^originali\//, '');

/** The searches for the files the chosen facts were read in, twenty-five names at a time: the title of a
 *  record is only in the file of its collection (`letture/`), its text only in the page (`originali/`). */
function sources({ schede, cartelle }) {
  const records = [...recordsOf(schede).values()];
  return { ricerche: [[cartelle.letture, fileOf], [cartelle.originali, pageOf]].flatMap(([folder, name]) => {
    const names = [...new Set(records.map(name))].filter((n) => /^[\w.-]+$/.test(n));
    return names.map((_, i) => i).filter((i) => i % 25 === 0)
      .map((i) => ({ q: `'${folder}' in parents and trashed = false and (${names.slice(i, i + 25).map((n) => `name = '${n}'`).join(' or ')})` }));
  }) };
}

/** Each fact with its records and their pages, as news-item.js reads them. What did not come is left out,
 *  and news-item.js says what is missing. */
function build({ voci, schede, files }) {
  const body = new Map(files.filter((f) => typeof f.body === 'string').map((f) => [f.name, f.body]));
  const records = recordsOf(schede);
  const rowOf = (r) => { try { return JSON.parse(body.get(fileOf(r))).records[r.index]; } catch (e) { return null; } };
  return { voci: voci.map((v) => {
    const found = [...new Set(v.fact.schede.map((t) => t.record_id))].map((id) => records.get(id)).filter(Boolean)
      .map((r) => ({ r, row: rowOf(r) })).filter(({ r, row }) => row && row.url === r.url && typeof row.title === 'string').map(({ r, row }) => Object.assign({}, r, { title: row.title }));
    return Object.assign({}, v, { fonti: found, pages: [...new Set(found.map(pageOf))].filter((n) => body.has(n)).map((name) => ({ name, body: body.get(name) })) });
  }) };
}

/** The most a call can cost, in millionths of a dollar: a token is a byte at least, and the prices are
 *  dollars per million tokens. */
const bytes = (v) => Buffer.byteLength(typeof v === 'string' ? v : JSON.stringify(v), 'utf8');
const most = (n, price) => Math.ceil(n * price.token_testo_entrata + price.max * price.token_testo_uscita);
/** What a call did cost: nothing when it has no rows (not taken), the most when its use is unknown. */
function costOf(marca, costi) {
  if (!marca || !marca.chiedi) return 0;
  const rows = (costi || []).filter((c) => c.passo === marca.passo);
  return rows.some((c) => typeof c.usd !== 'number') ? marca.udollari : Math.ceil(rows.reduce((t, c) => t + c.usd * 1e6, 0) - 1e-6);
}

/** Before a call: whether it may go, and the file that says so before it does. A writing goes only with
 *  the room for its verification too: words nobody can verify are money lost. That request is not there yet:
 *  it counts as this one, prompt and sources, with the prompt of the verification on top. */
function mark({ parametri, passo, content_id, chiave, tentativo, body, prompt_verifica, prima, costi, stato, trascorsi_ms }) {
  const p = checked(parametri);
  const voce = { content_id, chiave, tentativo };
  if (!body) return Object.assign(voce, { marca: { passo, chiedi: false, motivo: null, udollari: 0 } });
  const price = p.prezzi[passo];
  if (body.model !== price.id || body.max_completion_tokens !== price.max) throw new Error('prezzi_di_un_altro_modello');
  const udollari = most(bytes(body), price);
  const poi = passo === 'scrittura' ? most(bytes(body) + bytes(prompt_verifica), p.prezzi.verifica) : 0;
  const motivo = stato.fermata ? 'servizio_rifiuta' : passo === 'scrittura' && !(trascorsi_ms < INIZIO_MS) ? 'tempo_finito'
    : stato.speso + costOf(prima, costi) + udollari + poi > Math.round(p.tetto_usd * 1e6) ? 'tetto_di_spesa' : null;
  if (motivo) return Object.assign(voce, { marca: { passo, chiedi: false, motivo, udollari } });
  return Object.assign(voce, { marca: { passo, chiedi: true, motivo: null, udollari }, name: `chiamata__${chiave}__${tentativo}__${passo}__${p.execution_id}__${udollari}.json`,
    text: text({ content_id, tentativo, passo, modello: price.id, usd_max: usd(udollari), execution_id: p.execution_id }) });
}

/** After the last call of a fact: its files, the item first and `esito__` last, and the state for the next
 *  one. `risultato` is what the last step of news-item.js gave. A fact that was not asked leaves no file. */
function close({ parametri, cartelle, content_id, chiave, tentativo, marche, risultato: r, stato }) {
  const p = checked(parametri);
  const asked = marche.filter((m) => m && m.chiedi);
  const held = (marche.find((m) => m && m.motivo) || {}).motivo || null;
  const next = (speso, fermata, voce) => ({ speso, fermata, voci: stato.voci.concat(Object.assign({ content_id }, voce)) });
  if (held && !asked.length) return { documenti: [], stato: next(stato.speso, stato.fermata, { stato: 'non_chiesta', motivi: [held] }) };
  const costi = r.costi || [];
  const refused = asked.filter((m) => !costi.some((c) => c.passo === m.passo));
  const speso = asked.reduce((t, m) => t + costOf(m, costi), 0);
  const missed = r.errore || held || (r.esito !== 'scartata' && (r.motivi || []).find((m) => TECNICI.includes(m))) || null;
  const per_tutti = PER_TUTTI.test(r.errore);
  const ferma = per_tutti || (SERVIZIO.test(missed) && SERVIZIO.test((stato.voci[stato.voci.length - 1] || {}).errore));
  const fine = per_tutti && refused.length === asked.length ? 'rifiutata' : missed ? 'riprova' : r.esito;
  if (!STATI.includes(fine)) throw new Error('esito_sconosciuto');
  const file = r.item ? r.file_name.replace(/\.json$/, tentativo > 1 ? `__${tentativo}.json` : '.json') : null;
  const voce = { tentativo, stato: fine, motivi: r.motivi || [], errore: missed, file, usd: usd(speso),
    chiamate: asked.map((m) => ({ passo: m.passo, usd: usd(costOf(m, costi)), usd_max: usd(m.udollari), uso_noto: !costi.some((c) => c.passo === m.passo && typeof c.usd !== 'number') })) };
  return { documenti: [...(file ? [{ cartella: cartelle.voci, name: file, text: text(r.item) }] : []), ...costi.map((c) => ({ cartella: cartelle.costi, name: `costo_openai_${c.id}.json`, text: text(c) })),
    { cartella: cartelle.voci, name: `esito__${chiave}__${tentativo}__${p.execution_id}__${speso}__${fine}.json`, text: text(Object.assign({ content_id, execution_id: p.execution_id }, voce)) }],
  stato: next(stato.speso + speso, ferma ? missed : stato.fermata, voce) };
}

/** The report, which closes the run: ids, reasons and numbers, never the words of a source. The service is an
 *  error also when every fact that was asked ended with one: a run of one fact has no second one to stop it. */
function report({ parametri, conti, stato }) {
  const p = checked(parametri);
  const asked = stato.voci.filter((v) => (v.chiamate || []).length);
  const servizio = stato.fermata || (asked.length && asked.every((v) => SERVIZIO.test(v.errore)) ? asked[asked.length - 1].errore : null);
  const persi = stato.voci.filter((v) => v.stato === 'riprova').length; // for whatever reason: an answer that does not read, a file that did not come
  const avviso = conti.altra_corsa.length ? 'altra_corsa' : servizio ? 'servizio_rifiuta' : stato.voci.some((v) => (v.motivi || []).includes('tetto_di_spesa') || v.errore === 'tetto_di_spesa') ? 'tetto_di_spesa' : null;
  const messaggio = { altra_corsa: 'una corsa aperta da meno di venti minuti non ha ancora il suo rapporto', tetto_di_spesa: 'la spesa è arrivata al tetto',
    servizio_rifiuta: `il servizio del modello ha rifiutato una chiamata o non risponde (${servizio}): ${CHE_FARE.find(([re]) => re.test(servizio))[1]}; ${persi ? `fatti che hanno perso un tentativo: ${persi}` : 'nessun fatto ha perso un tentativo'}` }[avviso] || null;
  const by = {};
  for (const v of stato.voci) by[v.stato] = (by[v.stato] || 0) + 1;
  return { avviso, messaggio, name: `rapporto__${p.execution_id}.json`, text: text(Object.assign({ execution_id: p.execution_id, aperta_il: p.now, avviso, messaggio, max_voci: p.max_voci, tetto_usd: p.tetto_usd, only: p.only,
    spesa: { prima_usd: conti.speso_prima_usd, corsa_usd: usd(Math.round(stato.speso - conti.speso_prima_usd * 1e6)), in_tutto_usd: usd(stato.speso) }, esiti: by, servizio, voci: stato.voci }, conti)) };
}

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = { TENTATIVI, PRESA_MS, INIZIO_MS, STATI, stateOf, start, pick, sources, build, mark, close, report };
  return;
}

/* n8n Code node, "Run Once for Each Item" — the per-item adapter. `stage` says which step runs; the item
 * that comes out has only what the step gives. */
const STEPS = { start, pick, sources, build, mark, close, report };
if (!Object.prototype.hasOwnProperty.call(STEPS, $json.stage)) throw new Error('stage_unknown');
return { json: STEPS[$json.stage]($json) };

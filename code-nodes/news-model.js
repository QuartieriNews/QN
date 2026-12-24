/**
 * news-model.js — workstream B: the calls to the model of the grouping, steps 2 and 4 of
 * docs/pilota/B_RAGGRUPPAMENTO.md (section 4). It takes the text of a record from the page the
 * record was read in, builds the request for its schede and the one for a judgment, reads the
 * answer and counts what a call costs. The prompts are prompts/NOTIZIE_SCHEDA.md and
 * prompts/NOTIZIE_CONFRONTO.md; what an answer must hold is checked by news-group.js, not here.
 * The cost rows follow docs/pilota/CONTRATTI.md, section 7 («B · Notizie», row «Costi»).
 *
 * `MODEL` is the only place that names the model, its settings and its prices.
 *
 * The lists of values are those of news-group.js and the reading of a page is that of
 * news-parse.js: an n8n Code node cannot require another file, so tests/test_news_model.js keeps
 * the copies equal.
 *
 * ONE SOURCE, TWO CONTEXTS (code-nodes/README.md): under plain Node `$input` is undefined, so
 * the tail exports and stops; inside the n8n Code node ("Run Once for Each Item", JavaScript)
 * the same file runs its per-item adapter.
 */
'use strict';

/** The model of both steps and its list prices in dollars per million tokens, as OpenAI's pages
 *  gave them on 24 December 2026 (developers.openai.com/api/docs/pricing and /deprecations): it
 *  is the replacement they name for gpt-4.1-mini, and `/v1/models` gives it no shutdown date.
 *  The start of a prompt that repeats is read from the cache; writing it there has a price of its
 *  own, found only in lists of other sites and not on those pages. */
const MODEL = Object.freeze({
  id: 'gpt-6-luna',
  reasoning_effort: 'low',
  prezzi_usd_per_milione: Object.freeze({ token_testo_entrata: 0.10, token_testo_entrata_cache: 0.01, token_testo_scrittura_cache: 0.125,
    token_testo_uscita: 0.50 }),
});
/** Bounds of one call: characters of a record sent (a longer text is cut, and says so), tokens of
 *  an answer (reasoning included). */
const MAX_TESTO = 9000;
const MAX_TESTO_ELENCO = 1200;
const MAX_USCITA = Object.freeze({ schede: 6000, giudizio: 4000 });

/* ----- the values of news-group.js, kept equal by the tests ------------- */

const TIPI = ['arresto', 'rapina', 'furto', 'aggressione', 'droga', 'truffa', 'incidente', 'incendio', 'soccorso',
  'morte', 'controlli', 'sgombero', 'sequestro', 'altro'];
const TEMI = ['mobilita_trasporti', 'lavori_decoro_ambiente', 'servizi_avvisi', 'politica_amministrazione',
  'cultura_associazioni', 'commercio_lavoro', 'sport_quartiere', 'nessuno'];
const LIVELLI = ['via', 'luogo', 'quartiere', 'altro'];
const AGGIORNAMENTI = ['convalida', 'scarcerazione', 'processo', 'sentenza', 'indagini', 'altro'];

/* ----- contacts: the same text in every Code node that masks ----------------- */

/** A text for a model without its emails, web addresses, profiles, phones, bank accounts and personal tax
 *  codes. Dates, hours, prices, street numbers, postcodes and act numbers stay: PLAIN is read first, and no
 *  phone runs into one. Known limits, not masked: a VAT number, and a profile written without its «@». */
const maskContacts = (() => {
  const TLD = String.raw`(?:it|com|org|net|eu|IT|COM|ORG|NET|EU)(?![\p{L}\p{N}])`;
  const AT = String.raw`\s?[(\[{]\s?(?:at|At|AT|chiocciola)\s?[)\]}]\s?`;
  const DOT = String.raw`\s?(?:\.|[(\[{]\s?(?:dot|punto)\s?[)\]}])\s?`;
  const REST = String.raw`(?:[^\s<>"«»]*[^\s<>"«».,;:!?)\]])?`;
  const EMAIL = String.raw`[\p{L}\p{N}._%+'-]{1,64}(?:(?:\s?@\s?|${AT})(?:[\p{L}\p{N}-]{1,63}${DOT}){1,5}?${TLD}|(?:@|${AT})[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63})+)`;
  const LINK = String.raw`(?:[Hh][Tt]{2}[Pp][Ss]?:\/\/|[Ww]{3}\.)[^\s<>"«»]${REST}|(?<![\p{L}\p{N}-])(?:[\p{L}\p{N}-]{1,63}\.){1,5}(?:${TLD}(?:[\/?#]${REST})?|(?:me|gl|gle|ly|be|ee|tv|info|app|link|live|co|io|page)\/${REST})`;
  const DAY = String.raw`(?:0?[1-9]|[12]\d|3[01])`, MONTH = '(?:0?[1-9]|1[0-2])', YEAR = String.raw`(?:19[5-9]|20[0-4])\d`;
  const SEP = String.raw`[\s.\/()_*|·•\u2010-\u2014-]`, D = String.raw`(?:${SEP}{0,4}\d)`, NEXT = String.raw`0\d${D}{5}|3\d\d${D}{6}`, GAP = String.raw`[\s,–-]{1,3}`;
  const TIME = String.raw`(?:[01]?\d|2[0-4])[.:][0-5]\d(?!\d|[.:]\d)`, DM = String.raw`${DAY}[.\/]${MONTH}(?!\d)`;
  const KNOWN = [String.raw`${DAY}[.\/-]${MONTH}[.\/-](?:(?:19|20)\d\d(?!\d|\.\d)|\d\d(?!\d|[.\/]\d|-\d(?!\d?[.\/])))|${DAY} ${MONTH} (?:19|20)\d\d(?!\d)`,
    String.raw`(?:${DAY}[\s,.\/-]{1,3}(?:e\s)?){0,9}${DAY}\s(?:gen(?:naio)?|feb(?:braio)?|mar(?:zo)?|apr(?:ile)?|mag(?:gio)?|giu(?:gno)?|lug(?:lio)?|ago(?:sto)?|set(?:tembre)?|ott(?:obre)?|nov(?:embre)?|dic(?:embre)?)\b`,
    String.raw`${DM}(?:${GAP}(?:(?!06[.:]\d\d[\s\/-]{1,3}(?!${TIME}|${DM}|${YEAR}(?!\d)|00)\d(?:[\s.\/-]?\d){3,6}(?!\d))${TIME}|${DM})){1,9}`, String.raw`0(?:0[01]\d\d|[1-4]100)(?!\d)`].join('|');
  const ON = String.raw`[\s\/-]{1,3}(?!${KNOWN}|${TIME}|${YEAR}(?!\d))\d`; // what follows «06.32» when it is no hour
  const N = String.raw`(?:n|nr|numero|cf)[\s.:°]{1,3}`;
  const ACT = String.raw`(?:(?:propost|deliber|determin|mozion|ordinanz|interrogazion|protocoll|repertori)\p{L}{1,8}(?:\sd\p{L}{1,4}\s\p{L}{2,20}){0,2},?\s|prot\.?\s?)`;
  const PLAIN = [KNOWN, String.raw`(?!0(?:6[.:]\d\d|\d[.:]\d\d(?=${ON}[\s.\/-]?\d[\s.\/-]?\d[\s.\/-]?\d[\s.\/-]?\d))${ON}(?:[\s.\/-]?\d){3,6}(?!\d))${TIME}`,
    String.raw`\d{1,3}(?:\.\d{3}){0,4}(?:,\d\d?)?\s?(?:€|(?:di )?euro\b)|(?:€|\beuro)\s?\d{1,3}(?:\.\d{3}){0,4}(?!\d)`,
    String.raw`\d{1,7}\/${YEAR}(?!\d|${SEP}{1,4}(?!${KNOWN}|${TIME}|${NEXT})\d[\s.]?\d)|${YEAR}\/\d{3,9}(?!\d)`,
    String.raw`(?<=${ACT}${N}|\bCIG[\s:]{1,3})(?:\d{5,12}|\d{1,7}\/${YEAR})(?!\d)|(?<=${ACT}(?:${N})?(?:\p{L}{2,4}\s)?)(?:\d{5,6}\s${YEAR}(?!\d)|\d{3,4}\s${YEAR}(?!\d|${SEP}{1,4}(?!${KNOWN}|${TIME}|${NEXT})\d\d))`].join('|');
  const MORE = String.raw`(?:(?!\s*\n|${SEP}{1,4}(?:${PLAIN}|${NEXT}))${D})`;
  const PHONE = [String.raw`(?:\+|00)\s?\d{1,3}(?!${SEP}{0,4}(?:${PLAIN}))${D}{7}${MORE}{0,4}`, String.raw`\(?0\d{1,3}${D}{5}${MORE}{0,3}`,
    String.raw`(?:39)?3\d\d${D}{6}${MORE}?|3\d(?:[ .\/-]\d\d){4}`, String.raw`8(?:0[03]|4\d|9\d)${D}{6}`,
    String.raw`(?<=\b(?:tel|telefono|cell|cellulare|whats\s?app|infoline|fax|phone|mobile)[\s.:]{0,4}(?:(?:al|n|numero)[\s.:]{1,3})?)\d${D}{4,11}`].join('|');
  const all = [[EMAIL, 'gu', '[email]'], [LINK, 'gu', '[link]'], [String.raw`(?<![\p{L}\p{N}])@[\p{L}\p{N}_](?:[\p{L}\p{N}_.]*[\p{L}\p{N}_])`, 'gu', '[profilo]'],
    [String.raw`(?<![\p{L}\p{N}])(?:IT\s?\d\d\s?[A-Z](?:\s?\d){10}(?:\s?[\dA-Z]){12}|\d{16})(?![\p{L}\p{N}])`, 'giu', '[conto]'],
    [String.raw`(?<![\p{L}\p{N}])[A-Z]{3}\s?[A-Z]{3}\s?\d\d\s?[A-Z]\s?\d\d\s?[A-Z]\s?\d{3}\s?[A-Z](?![\p{L}\p{N}])`, 'giu', '[codice]'],
    [String.raw`(?<!\d)(?:(${PLAIN})|(?:${PHONE})(?!\d))`, 'giu', '[telefono]']].map(([what, flags, by]) => [new RegExp(what, flags), by]);
  return (value) => all.reduce((t, [what, by]) => t.replace(what, (m, plain) => (typeof plain === 'string' ? m : by)),
    (typeof value === 'string' ? value : '').replace(/[\u{1D7CE}-\u{1D7FF}\uFF10-\uFF19\uFF20]/gu, (d) => d.normalize('NFKC')).replace(/(?<=\d)[\uFE0E\uFE0F\u20E3]+|[\u00AD\u200B\u200C\u200E\u200F\u2060]/g, ''));
})();

/* ----- end of contacts ------------------------------------------------------- */

/* ----- the text of a record ------------------------------------------------- */

function decodeEntities(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}

/** Visible text of a fragment: entities decoded first, so markup written as entities
 *  (`&lt;em&gt;`) is dropped like the rest, then tags dropped and whitespace collapsed. */
function text(fragment) {
  const raw = String(fragment).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  return decodeEntities(raw.replace(/<[^>]*>/g, ' ')).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

/** What a reader does not see goes, a reference written twice (`&amp;#64;`) is read as one, for the
 *  mask of the contacts, and one that is no character becomes the replacement mark: it would stop
 *  the whole run, and `decodeEntities` is a copy. */
const readable = (body) => body.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ')
  .replace(/&(?:amp;)+(?=#x?[0-9a-f]+;)/gi, '&').replace(/&#(?:x([0-9a-f]+)|(\d+));/gi, (ref, hex, dec) => ((hex ? parseInt(hex, 16) : Number(dec)) > 0x10FFFF ? '\uFFFD' : ref));

/** A text for the model: its contacts masked first, so that the cut leaves no piece of one, then
 *  whole words up to the bound. Known limit: names and home addresses of the source stay. */
function bounded(value, max) {
  const chars = [...maskContacts(value)];
  if (chars.length <= max) return { testo: chars.join(''), tagliato: false };
  const cut = chars.slice(0, max).join('');
  return { testo: cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : cut.length), tagliato: true };
}

/** The text of one record in the page it was read in, `{ testo, tagliato }`: the item of a feed
 *  (its full text, or its description), or the block of a listing that holds its link. Null when
 *  the page does not show it: the title alone is then what the model reads. */
function recordText(record, page) {
  if (typeof page !== 'string') return null;
  if (/<rss[\s>]/i.test(page)) {
    for (const m of page.matchAll(/<item[\s>]([\s\S]*?)<\/item>/gi)) {
      const item = readable(m[1]); // one at a time: a comment left open in an article ends with it
      const tag = (name) => (new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i').exec(item) || [])[1];
      if (![tag('link'), tag('guid')].some((l) => l !== undefined && text(l) === record.url)) continue;
      const found = [tag('content:encoded'), tag('description')].map((t) => (t === undefined ? '' : text(t))).find((t) => t !== '');
      return found ? bounded(found, MAX_TESTO) : null;
    }
    return null;
  }
  const path = record.url.replace(/^https?:\/\/[^/]+/i, '');
  if (path.length < 2) return null;
  for (const block of readable(page).split(/(?=<div class="elenco_notizie|<tr[\s>])/).slice(1)) {
    if (![...block.matchAll(/href=["']?([^"' >]+)/gi)].some((h) => decodeEntities(h[1]).endsWith(path))) continue;
    const found = text(block.split(/<\/t(?:r|able)>|<ul|<nav|<footer/i)[0]);
    return found ? bounded(found, MAX_TESTO_ELENCO) : null;
  }
  return null;
}

/* ----- the requests ----------------------------------------------------------- */

const object = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const list = (items) => ({ type: 'array', items });
const oneOf = (values) => ({ type: 'string', enum: values });
const orNull = (schema) => ({ anyOf: [schema, { type: 'null' }] });
const NULL = { type: 'null' };
const DETTAGLIO = { anyOf: [object({ genere: oneOf(['eta', 'persone']), valore: { type: 'integer' } }),
  object({ genere: oneOf(['oggetto', 'mezzo']), valore: { type: 'string' } })] };

/** The form of an answer, step 2: two shapes, so `tipo` and `tema` never stand together. */
const SCHEMA_SCHEDE = (() => {
  const scheda = (ambito, tipo, tema, aggiornamento, dettagli) => object({ ambito: oneOf([ambito]), tipo, tema, data_fatto: orNull({ type: 'string' }),
    luoghi: list(object({ testo: { type: 'string' }, livello: oneOf(LIVELLI) })), nel_comune: orNull({ type: 'boolean' }), dettagli,
    persone: { type: 'boolean' }, fatto_minore: { type: 'boolean' }, fa_nomi: { type: 'boolean' }, aggiornamento, sintesi: { type: 'string' } });
  return object({ schede: list({ anyOf: [
    scheda('cronaca', oneOf(TIPI), NULL, orNull(oneOf(AGGIORNAMENTI)), list(DETTAGLIO)),
    scheda('non_cronaca', NULL, oneOf(TEMI), NULL, list(DETTAGLIO)),
  ] }) });
})();

/** The form of an answer, step 4: the proof goes with `stesso` and with nothing else. */
const SCHEMA_GIUDIZIO = object({ giudizi: list({ anyOf: [
  object({ fatto: { type: 'string' }, verdetto: oneOf(['stesso']),
    prove: object({ scheda: { type: 'string' }, luogo: orNull({ type: 'string' }), dettagli: list(DETTAGLIO) }) }),
  object({ fatto: { type: 'string' }, verdetto: oneOf(['forse', 'diverso']), prove: NULL }),
] }) });

function requestBody(passo, schema, prompt, content) {
  if (typeof prompt !== 'string' || prompt.trim() === '') throw new Error('prompt_missing');
  return {
    model: MODEL.id,
    reasoning_effort: MODEL.reasoning_effort,
    max_completion_tokens: MAX_USCITA[passo],
    messages: [{ role: 'system', content: prompt }, { role: 'user', content: JSON.stringify(content) }],
    response_format: { type: 'json_schema', json_schema: { name: `notizie_${passo}`, strict: true, schema } },
  };
}

/** Step 2: the request for the schede of one prepared record, with what `recordText` gave. A day
 *  that comes from `retrieved_at` is not the day of publication (section 5, «Certa»). */
function schedeRequest(record, letto, prompt) {
  if (!record || record.stato !== 'pronto') throw new Error('record_not_prepared');
  return requestBody('schede', SCHEMA_SCHEDE, prompt, {
    fonte: record.source_channel === 'news_official' ? 'comunicato di un ente' : 'articolo di una testata',
    giorno_pubblicazione: record.giorno_da_retrieved ? null : record.giorno,
    giorno_lettura: record.giorno_da_retrieved ? record.giorno : null,
    titolo: maskContacts(record.title),
    sezioni: Array.isArray(record.categories) ? record.categories.slice(0, 12).map(maskContacts) : [],
    testo: letto ? letto.testo : null,
    testo_tagliato: Boolean(letto && letto.tagliato),
  });
}

/** What the model sees of a scheda in a judgment. */
function shown(s) {
  return { tipo: s.tipo, aggiornamento: s.aggiornamento, data_fatto: s.data_fatto, pubblicata: s.giorno_da_retrieved ? null : s.giorno,
    letta: s.giorno_da_retrieved ? s.giorno : null, luoghi: s.luoghi, dettagli: s.dettagli, sintesi: s.sintesi };
}

/** Step 4: the request for one scheda and its list of candidates (`candidates` of news-group.js).
 *  The facts and their schede go with short codes, `F2` and `F2.1`: `giudizioIds` turns the
 *  codes of the answer back into the ids. */
function giudizioRequest(scheda, lista, prompt) {
  return requestBody('giudizio', SCHEMA_GIUDIZIO, prompt, {
    scheda_nuova: shown(scheda),
    fatti: lista.candidati.map((c, i) => ({ fatto: `F${i + 1}`, schede: c.mostrate.map((t, k) => Object.assign({ scheda: `F${i + 1}.${k + 1}` }, shown(t))) })),
  });
}

/** The answer of step 4 with the ids of its list. What is not in the list, or is no judgment,
 *  stays as it is, and news-group.js finds the answer out of form. */
function giudizioIds(risposta, lista) {
  if (!risposta || !Array.isArray(risposta.giudizi)) return risposta;
  const facts = new Map(lista.candidati.map((c, i) => [`F${i + 1}`, c.content_id]));
  const schede = new Map(lista.candidati.flatMap((c, i) => c.mostrate.map((t, k) => [`F${i + 1}.${k + 1}`, t.scheda_id])));
  return { giudizi: risposta.giudizi.map((g) => {
    if (!g || typeof g !== 'object') return g;
    const out = { content_id: facts.get(g.fatto) || g.fatto, verdetto: g.verdetto };
    if (g.prove) out.prove = { scheda_id: schede.get(g.prove.scheda) || g.prove.scheda, luogo: g.prove.luogo, dettagli: g.prove.dettagli };
    return out;
  }) };
}

/** The answer of step 2 without the contacts it copied from the source: their marks stay in the
 *  line, and news-group.js sends it to be read again. */
function schedeMasked(risposta) {
  if (!risposta || !Array.isArray(risposta.schede)) return risposta;
  return Object.assign({}, risposta, { schede: risposta.schede.map((s) => (s && typeof s.sintesi === 'string'
    ? Object.assign({}, s, { sintesi: maskContacts(s.sintesi) }) : s)) });
}

/* ----- the answer ---------------------------------------------------------------- */

/** What the service calls its error, after the status: its `code`, never its message, and nothing
 *  when it is missing or does not look like one. An account without credit says so in `type` too,
 *  or only there: both names stay, and news-group.js looks for either. */
function errorName(body) {
  const { type, code } = (body && body.error) || {};
  const names = type === 'insufficient_quota' ? [...new Set([type, code])] : [code];
  return names.filter((w) => typeof w === 'string' && w.length <= 40 && /^[a-z]+(?:_[a-z]+)+$/.test(w)).map((w) => ` ${w}`).join('');
}

/** One HTTP answer of the chat completions API. `ok` with the JSON of the model, or a motive. A
 *  call that the service did not take (a rate limit, `inviata: false`) is not one of the runs of
 *  B_RAGGRUPPAMENTO.md, section 6. `uso` counts the tokens even when the answer is not usable. */
function readAnswer({ statusCode, body, error }) {
  const fail = (motivo, extra) => Object.assign({ ok: false, motivo, inviata: true, uso: null }, extra || {});
  const status = Number(statusCode);
  if (error || !Number.isFinite(status) || status === 0) return fail('nessuna_risposta');
  let b = body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { return status === 429 ? fail('http_429', { inviata: false }) : fail('corpo_illeggibile'); } }
  if (status !== 200) return fail(`http_${status}${errorName(b)}`, { inviata: status !== 429 });
  const u = b && b.usage;
  const { cached_tokens: cached = 0, cache_write_tokens: stored = 0 } = (u && u.prompt_tokens_details) || {};
  // An unknown part makes the whole use unknown (CONTRATTI.md, section 5: null, never zero).
  const uso = u && [u.prompt_tokens, u.completion_tokens, cached, stored].every(Number.isFinite) ? { token_testo_entrata: u.prompt_tokens - cached - stored,
    token_testo_entrata_cache: cached, token_testo_scrittura_cache: stored, token_testo_uscita: u.completion_tokens } : null;
  const choice = b && Array.isArray(b.choices) ? b.choices[0] : null;
  if (!choice || !choice.message) return fail('corpo_illeggibile', { uso });
  if (choice.message.refusal) return fail('rifiuto', { uso });
  if (choice.finish_reason !== 'stop') return fail(`fine_${choice.finish_reason}`, { uso });
  try { return { ok: true, risposta: JSON.parse(choice.message.content), inviata: true, uso }; } catch (e) { return fail('json_illeggibile', { uso }); }
}

const round = (usd) => Math.round(usd * 1e9) / 1e9;

/** What a call costs at the list prices, in dollars; an unknown use is null, never zero. */
function usd(uso) {
  if (!uso) return null;
  return round(Object.entries(MODEL.prezzi_usd_per_milione).reduce((t, [unit, price]) => t + (uso[unit] * price) / 1e6, 0));
}

/** The cost rows of the calls to pay: one per run, step and unit, with the calls it sums. A call
 *  says its own run when it is one that an earlier run, cut before its end, did not write. The
 *  calls whose use is unknown have a row of their own, with null in the place of the numbers. */
function costRows({ calls, execution_id, now }) {
  const rows = [];
  const groups = new Map();
  for (const c of calls) {
    const run = String(c.execution_id || execution_id);
    const key = `${run}-${c.passo}-${MODEL.id}`;
    if (!groups.has(key)) groups.set(key, { run, passo: c.passo, date_utc: c.now || now, all: [] });
    groups.get(key).all.push(c);
  }
  for (const [key, { run, passo, date_utc, all }] of groups) {
    const row = (unita, chiamate, numbers) => rows.push(Object.assign({ id: `${key}-${unita || 'uso_ignoto'}`, date_utc, workstream: 'B', servizio: 'openai',
      modello: MODEL.id, unita }, numbers, { passo, chiamate, execution_id: run }));
    const known = all.filter((c) => c.uso);
    for (const [unita, prezzo] of Object.entries(MODEL.prezzi_usd_per_milione)) {
      const quantita = known.reduce((t, c) => t + c.uso[unita], 0);
      if (quantita) row(unita, known.length, { quantita, prezzo_usd: round(prezzo / 1e6), usd: round((quantita * prezzo) / 1e6) });
    }
    if (known.length < all.length) row(null, all.length - known.length, { quantita: null, prezzo_usd: null, usd: null });
  }
  return rows;
}

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = { MODEL, MAX_TESTO, MAX_TESTO_ELENCO, TIPI, TEMI, LIVELLI, AGGIORNAMENTI, decodeEntities, text, recordText, SCHEMA_SCHEDE,
    SCHEMA_GIUDIZIO, maskContacts, schedeRequest, giudizioRequest, giudizioIds, schedeMasked, readAnswer, usd, costRows };
  return;
}

/* n8n Code node, "Run Once for Each Item" — the per-item adapter. `stage` says which part runs;
 * an item that does not read fails, it is never given a guessed result. */
const stage = $json.stage;
if (stage === 'ask_schede') {
  const pages = new Map($json.pages.map((p) => [`originali/${p.name}`, p.body]));
  // A page that did not come is no page without the text: its records are not asked, and wait.
  $json.senza_pagina = $json.chiedi.filter((record) => typeof pages.get(record.page) !== 'string').map(({ record_id, inizio, index }) => ({ record_id, inizio, index }));
  $json.richieste = $json.chiedi.filter((record) => typeof pages.get(record.page) === 'string').map((record) => {
    const letto = recordText(record, pages.get(record.page));
    return { record, senza_testo: letto === null, testo_tagliato: Boolean(letto && letto.tagliato), body: schedeRequest(record, letto, $json.prompt) };
  });
  delete $json.pages;
  delete $json.chiedi;
} else if (stage === 'ask_giudizio') {
  $json.body = giudizioRequest($json.scheda, $json.lista, $json.prompt);
  delete $json.prompt;
} else if (stage === 'answer') {
  const a = readAnswer($json.response);
  if (a.ok) a.risposta = $json.lista ? giudizioIds(a.risposta, $json.lista) : schedeMasked(a.risposta);
  Object.assign($json, { answer: a, usd: usd(a.uso), modello: MODEL.id });
  delete $json.response;
} else if (stage === 'costs') {
  $json.costi = costRows($json);
} else {
  throw new Error(`stage_unknown: ${stage}`);
}
return $input.item;

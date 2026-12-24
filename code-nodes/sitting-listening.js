/**
 * sitting-listening.js — workstream A: what a person listens to before the facts of the first
 * recordings may go out (DEC-052, 3B), and what the answers say. From the boundary of each sitting
 * (session-boundary.js) it makes a table a person fills in: the recording, the minutes, what to
 * decide, one of two answers and what was heard. It turns the table into the marks with which
 * session-boundary.js cuts the sitting again, says which recordings have nothing left to hear, and
 * counts the answers for the owner. Of the text of a sitting it reads only the minutes of its lines. The
 * builder's readings are in docs/pilota/WORKSTREAM_A.md, section 5 («L'ascolto»). No flow calls it yet,
 * and nothing here makes a fact publishable: sitting-facts.js still says false.
 * Acceptance: tests/test_sitting_listening.js (T-A4-19, T-A4-20).
 *
 * ONE SOURCE, TWO CONTEXTS (code-nodes/README.md): under plain Node `$input` is undefined, so the
 * tail exports and stops; inside the n8n Code node ("Run Once for Each Item") the same file runs
 * its adapter.
 */
'use strict';

/** The first group, and the ones of it listened to from beginning to end, by their place in it: fixed
 *  before anybody reads them, so that no result chooses them. */
const FIRST_GROUP = 20;
const WHOLE = Object.freeze([1, 6, 11, 16]);
/** As in session-boundary.js, which checks a mark: the two answers, what can be heard and what it says. */
const ANSWERS = Object.freeze(['IN CORSO', 'FERMA']);
const HEARD = Object.freeze({ 'appello e inizio': 'IN CORSO', pausa: 'FERMA', ripresa: 'IN CORSO', 'titolo di un atto': null, altro: null });
/** The rules a sitting is cut with today, as text-run.js writes them (`regole_confine`): the test fails when
 *  this is not the session-boundary.js of the repository. */
const BOUNDARY_RULES = 'session-boundary.js b82f76ceade9';
/** Seconds to hear before and after a minute. */
const BEFORE_S = 30;
const AFTER_S = 90;

const minute = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** The seconds of a minute, `mm:ss` or, past the hour, also `h:mm:ss`; null when it is neither. */
const secondsOf = (x) => { const t = /^(?:(\d+):([0-5]\d)|(\d+)):([0-5]\d)$/.exec(String(x).trim()); return t ? (t[3] === undefined ? Number(t[1]) * 60 + Number(t[2]) : Number(t[3])) * 60 + Number(t[4]) : null; };
const isText = (x) => typeof x === 'string' && x.trim() !== '';
/** Whether a row is the answer to a question: a copy of one, with another minute, is a row added by hand. */
const asked = (r) => isText(r.id) && (!isText(r.minuto) || r.minuto.trim() === r.id.split('|')[2]);
/** Seconds an open stretch can have without a line of text: before its first one, and after, where a longer
 *  silence would have stopped it (session-boundary.js, SILENCE_S and LINE_S). */
const GAPS_S = Object.freeze([30, 135]);
/** The minutes the boundary holds open and the text of the file does not have: an earlier cut threw them
 *  away. A shorter hole is not seen, and a long silence that a person said was open looks like one. */
function missing({ testo, confine }) {
  const lines = [...String(testo).matchAll(/^\[(\d+:[0-5]\d)\]/gm)].map((x) => secondsOf(x[1])).sort((a, b) => a - b);
  return confine.aperta.flatMap(({ da_s, a_s }) => {
    const at = [da_s, ...lines.filter((s) => s >= Math.floor(da_s) && s < a_s), a_s];
    return at.slice(1).map((s, i) => [at[i], s]).filter(([a, b], i) => b - a > GAPS_S[i ? 1 : 0]).map((x) => x.map(minute).join('-'));
  });
}

/** What the boundary asks to listen to (`da_ascoltare`), by how its reason begins: a name for the id
 *  and the question. Every question ends with the state from there on, so two answers are enough. */
const KINDS = [
  [/^apertura desunta/, 'apertura', 'Nessuno dichiara aperta la seduta. Da questo minuto la seduta è in corso?'],
  [/^ripresa desunta: .*passaggio a un punto/, 'passaggio', 'Qualcuno passa a un punto dell\'ordine del giorno. Lo dice chi presiede, e la seduta è in corso?'],
  [/^ripresa desunta/, 'ripresa', 'Nessuno dichiara ripresa la seduta. Da questo minuto la seduta è in corso?'],
  [/^ripresa possibile/, 'ripresa-possibile', 'Forse la seduta comincia o riprende qui. Da questo minuto è in corso?'],
  [/^riapertura dopo una chiusura/, 'riapertura', 'La seduta era stata chiusa. Da questo minuto è di nuovo in corso?'],
  [/^chiusura contraddetta/, 'chiusura', 'La seduta viene chiusa, ma poi si sente ancora parlare. Dopo questo minuto è in corso?'],
  [/^pausa chiesta/, 'pausa', 'Sembra che qualcuno chieda una pausa. Subito dopo la seduta è in corso?'],
  [/^\d+ minuti aperti/, 'tratto', 'Per molti minuti non si sente un atto della seduta. In tutto il tratto la seduta è in corso? Se si ferma, aggiungi una riga per ogni minuto in cui si ferma o riprende.'],
  [/^la registrazione finisce/, 'fine', 'La registrazione finisce senza una chiusura. Alla fine la seduta è in corso? Se no, aggiungi una riga con il minuto in cui si ferma.'],
];
const kindOf = (motivo) => (KINDS.find(([begins]) => begins.test(motivo)) || [])[1];
const ALL_OF_IT = 'Ascolta tutta la registrazione. Aggiungi una riga per ogni minuto in cui la seduta comincia, si ferma o riprende. Alla fine la seduta è in corso?';

/** The page of a recording; at its second on YouTube. The player of RomaTV is not known to take one, so
 *  the minute to go to is always written next to the link. */
function linkAt(sitting, s) {
  const video = /^youtube:([\w-]{11})$/.exec(sitting.recording_ref);
  return video ? `https://www.youtube.com/watch?v=${video[1]}&t=${Math.floor(s)}s` : sitting.url;
}

/** The questions still open on one recording, in the order of the minutes, each with the seconds to hear.
 *  `at` is what an answer is about: a sitting cut again elsewhere asks another question, and an old answer
 *  is not its answer. */
const BEFORE_IT = 'Qui la seduta comincia o riprende, ma prima risultava già aperta. Se si era fermata, aggiungi una riga con il minuto in cui si ferma; se no, correggi che cosa si sente';
function questionsOf(sitting, whole) {
  const { da_ascoltare: open, ascolto, aperta } = sitting.confine;
  const end = Number(sitting.durata_secondi);
  const out = open.map((x) => {
    const kind = kindOf(x.motivo);
    // left out, it would look like an answer
    if (!kind) throw new Error(`sitting-listening.js: un motivo che non si sa chiedere: ${x.motivo}`);
    const ask = KINDS.find((k) => k[1] === kind)[2];
    return kind === 'tratto' ? { kind, ask, at: `${x.minuto}-${x.fino}`, da: x.s, a: secondsOf(x.fino) }
      : { kind, ask, at: x.fino ? `${x.minuto}-${x.fino}` : x.minuto, da: Math.max(0, x.s - BEFORE_S), a: Math.min(end, x.s + AFTER_S) };
  });
  // a start or a resumption inside an open stretch: it had stopped before, and nobody said where
  for (const x of ascolto || []) {
    const s = secondsOf(x.minuto);
    if (x.quanto === 'minuto' && ['appello e inizio', 'ripresa'].includes(x.sentito) && aperta.some((o) => s > o.da_s + BEFORE_S && s < o.a_s)) out.push({ kind: 'sosta-prima', ask: BEFORE_IT, at: x.minuto, da: Math.max(0, s - BEFORE_S), a: Math.min(end, s + AFTER_S) });
  }
  if (whole && !(ascolto || []).some((x) => x.quanto === 'intero')) out.unshift({ kind: 'intero', ask: ALL_OF_IT, at: '00:00', da: 0, a: end });
  return out.sort((x, y) => x.da - y.da);
}

/** The recordings in the order their text was first kept (`creato_il`, the birth of the file: a new
 *  cut does not change it), each with its place. One without a boundary has nothing to be asked. */
function ordered(sittings) {
  const good = sittings.filter((x) => x && isText(x.recording_ref) && isText(x.creato_il) && Number(x.durata_secondi) > 0 && x.confine && Array.isArray(x.confine.da_ascoltare));
  if (good.length < sittings.length) throw new Error(`sitting-listening.js: ${sittings.length - good.length} sedute senza riferimento, data del file, durata o confine`);
  if (new Set(good.map((x) => x.recording_ref)).size < good.length) throw new Error('sitting-listening.js: la stessa registrazione due volte');
  const by = (x) => `${new Date(x.creato_il).toISOString()} ${x.recording_ref}`;
  return [...good].sort((a, b) => (by(a) < by(b) ? -1 : 1)).map((sitting, i) => ({ sitting, place: i + 1, whole: WHOLE.includes(i + 1) }));
}

/** One of `list`, however it is written; anything else is no answer. */
const oneOf = (list, x) => list.find((w) => isText(x) && x.trim().replace(/\s+/g, ' ').toUpperCase() === w.toUpperCase()) || null;
/** The rows a person added: no id, the number of the recording and the minute where the sitting stops or
 *  starts. Nothing else asks for them, so one that cannot be read, or two that differ, stop the node: left
 *  out, the recording would look free. The error says the place of the row in the table, not what it holds. */
function addedBy(places, filled) {
  const added = [];
  for (const [i, r] of (filled || []).entries()) {
    if (asked(r) || Object.values(r).every((x) => x === null || x === undefined || String(x).trim() === '')) continue;
    const found = places.find((x) => x.place <= FIRST_GROUP && x.place === Number(r.numero));
    const s = secondsOf(r.minuto);
    const risposta = oneOf(ANSWERS, r.risposta);
    const sentito = oneOf(Object.keys(HEARD), r.che_cosa_si_sente);
    const good = found && s !== null && s <= Number(found.sitting.durata_secondi) && risposta && [null, risposta].includes(HEARD[sentito]);
    if (!good || added.some((x) => x.place === found.place && x.mark.minuto === minute(s) && x.mark.risposta !== risposta)) throw new Error(`sitting-listening.js: la riga ${i + 1} della tabella, aggiunta a mano, non si legge o ne contraddice un'altra`);
    added.push({ row: r, place: found.place, sitting: found.sitting, mark: { minuto: minute(s), risposta, sentito, quanto: 'minuto' } });
  }
  return added;
}

/** What the table says of one recording: each row with an answer and its mark, null when the answer is not
 *  whole or not one of ours, the questions first, then the rows added by hand (`added`). */
function saidOf({ sitting, place }, filled, added) {
  const out = [];
  for (const r of (filled || []).filter(asked)) {
    const [ref, kind, at] = r.id.split('|');
    const risposta = oneOf(ANSWERS, r.risposta);
    const sentito = oneOf(Object.keys(HEARD), r.che_cosa_si_sente);
    if (ref !== sitting.recording_ref || ![r.risposta, r.che_cosa_si_sente].some((x) => String(x === null || x === undefined ? '' : x).trim()) || !/^\d+:[0-5]\d(?:-\d+:[0-5]\d)?$/.test(at)) continue;
    const [minuto, fino] = at.split('-');
    out.push({ row: r, at, mark: !risposta || ![null, risposta].includes(HEARD[sentito]) ? null : Object.assign({ minuto, risposta, sentito, quanto: kind === 'intero' ? 'intero' : fino ? 'tratto' : 'minuto' }, fino ? { fino } : {}) });
  }
  return out.concat(added.filter((x) => x.place === place).map(({ row, mark }) => ({ row, at: mark.minuto, mark })));
}
const TWO = 'Per questo minuto ci sono due risposte diverse: lascia solo quella giusta.';
const WRONG = 'Questa risposta è incompleta o non torna: correggila.';
/** Those of them to put right: without a mark, or two that say different things of one minute. Only a person
 *  knows what is right, so none becomes a mark, all stay in the table, and the recording waits. */
const wrongOf = (said) => said.filter(({ mark: m }) => !m || said.some(({ mark: x }) => x && x.minuto === m.minuto && x.quanto === m.quanto && x.risposta !== m.risposta));

/** Whether the boundary of a sitting was already made with a mark. */
const inFile = (sitting, mark) => (sitting.confine.ascolto || []).some((x) => ['minuto', 'risposta', 'sentito', 'quanto', 'fino'].every((k) => x[k] === mark[k]));

/** The table: one row for each open question of the first group, with the columns a person fills in empty,
 *  or as `filled` has them, then the answers to questions already closed and the rows they added, until the
 *  boundary has them. The answers to put right stay, each with the request to do it. What the program did is not in it: it would suggest the answer. */
function table(sittings, filled) {
  const old = new Map((filled || []).filter(asked).map((r) => [r.id, r]));
  const places = ordered(sittings);
  const added = addedBy(places, filled);
  const said = places.map((x) => ({ sitting: x.sitting, rows: saidOf(x, filled, added) }));
  const fix = new Map(said.flatMap(({ rows }) => wrongOf(rows).map(({ row, mark }) => [row, mark ? TWO : WRONG])));
  const stay = said.flatMap(({ sitting, rows }) => rows.filter(({ row, mark }) => fix.has(row) || !inFile(sitting, mark)).map(({ row }) => row));
  const shown = new Set();
  /** The row with the request to put it right, or without the one of before. */
  const told = (row) => {
    const ask = String(row.che_cosa_decidere || '');
    const before = [TWO, WRONG].find((x) => ask.startsWith(x)) || '';
    return fix.has(row) || before ? Object.assign({}, row, { che_cosa_decidere: `${fix.get(row) || ''} ${ask.slice(before.length).trim()}`.trim() }) : row;
  };
  return places.filter((x) => x.place <= FIRST_GROUP).flatMap(({ sitting, place, whole }) => questionsOf(sitting, whole).map((q) => {
    const id = [sitting.recording_ref, q.kind, q.at].join('|');
    const was = old.get(id) || {};
    shown.add(was);
    return { numero: place, organo: sitting.organo, municipio: sitting.municipality_code, giorno: String(sitting.ora_riferimento_utc).slice(0, 10), collegamento: linkAt(sitting, q.da),
      minuto: q.at, ascolta_da: minute(q.da), ascolta_a: minute(q.a), che_cosa_decidere: fix.has(was) ? `${fix.get(was)} ${q.ask}` : q.ask, risposta: was.risposta || '', che_cosa_si_sente: was.che_cosa_si_sente || '', nota: was.nota || '', id };
  })).concat(stay.filter((row) => !shown.has(row) && !added.some((x) => x.row === row)).map(told), added.filter((x) => stay.includes(x.row)).map(({ row }) => told(row)));
}

/** What a person heard on each recording that has new answers, as session-boundary.js takes it (`ascolto`):
 *  the marks its file has already, or the new cut would lose them, and the new ones in place of those they
 *  change. `by` says who gave the new ones, as a role, and when. To a question, what is not a whole answer
 *  is no mark, nor is any of two that differ: `da_correggere` says their minutes, also when nothing else is
 *  new. The note is for people and goes nowhere. */
function marksOf(sittings, filled, by) {
  const places = ordered(sittings);
  const added = addedBy(places, filled);
  return places.filter((x) => x.place <= FIRST_GROUP).map(({ sitting, place }) => {
    const said = saidOf({ sitting, place }, filled, added);
    const wrong = wrongOf(said);
    const now = said.filter((x) => !wrong.includes(x) && !inFile(sitting, x.mark)).map((x) => Object.assign({}, x.mark, by));
    // a stop heard now inside a stretch said to go on before: the stretch is asked again
    const stopped = (o) => o.quanto === 'tratto' && o.risposta === 'IN CORSO' && now.some((m) => m.risposta === 'FERMA' && secondsOf(m.minuto) >= secondsOf(o.minuto) && secondsOf(m.minuto) < secondsOf(o.fino));
    const kept = (sitting.confine.ascolto || []).filter((o) => !stopped(o) && !now.some((m) => m.minuto === o.minuto && m.quanto === o.quanto && (m.risposta !== o.risposta || secondsOf(m.fino) >= secondsOf(o.fino)))).map(({ motivo, come_il_programma, ...o }) => o);
    const da_correggere = [...new Set(wrong.map(({ at }) => at))];
    return Object.assign({ recording_ref: sitting.recording_ref, ascolto: now.length || wrong.length ? kept.concat(now) : [] }, wrong.length ? { da_correggere } : {});
  }).filter((x) => x.ascolto.length || x.da_correggere);
}

const secondsIn = (list) => list.reduce((t, a) => t + a.a_s - a.da_s, 0);
const inBoth = (one, two) => one.reduce((t, a) => t + two.reduce((u, b) => u + Math.max(0, Math.min(a.a_s, b.a_s) - Math.max(a.da_s, b.da_s)), 0), 0);
/** For each recording whether listening lets its facts out, and why not; for the owner, the measure: the
 *  answers like the program's and not, and in the recordings heard whole the seconds it had wrong.
 *  `libera` says only this: a fact needs its check, and everything else, as before. Only a sitting already
 *  cut with the answers (`ascolto` has the new ones), with the rules of today and from its whole text, is
 *  free, so an answer against the program holds its facts until they are read again. Past the first group nothing is free: the owner has not seen the measure, and what is good
 *  enough is not written anywhere (DEC-052). */
function results(sittings, ascolto) {
  const minuti = {};
  const interi = { registrazioni: 0, aperti_s: 0, in_piu_s: 0, mancanti_s: 0 };
  const registrazioni = ordered(sittings).map(({ sitting, place, whole }) => {
    const { ascolto: heard, programma, aperta } = sitting.confine;
    const told = (ascolto || []).find((x) => x.recording_ref === sitting.recording_ref);
    const gone = missing(sitting);
    for (const x of gone.length ? [] : heard || []) { // the program alone was tried on what is left
      if (x.quanto === 'intero') {
        const both = inBoth(aperta, programma);
        interi.registrazioni += 1;
        interi.aperti_s += Math.round(secondsIn(aperta));
        interi.in_piu_s += Math.round(secondsIn(programma) - both);
        interi.mancanti_s += Math.round(secondsIn(aperta) - both);
        continue;
      }
      const kind = x.motivo ? kindOf(x.motivo) : 'mai chiesto';
      const m = minuti[kind] || (minuti[kind] = { come_il_programma: 0, diverse: 0 });
      m[x.come_il_programma ? 'come_il_programma' : 'diverse'] += 1;
    }
    const left = place <= FIRST_GROUP ? questionsOf(sitting, whole) : [];
    const motivo = place > FIRST_GROUP ? `oltre le prime ${FIRST_GROUP} registrazioni: l'owner deve ancora vedere la misura`
      : sitting.regole_confine !== BOUNDARY_RULES ? 'tagliata con altre regole: va ritagliata'
      : told && told.da_correggere ? `risposte da correggere nella tabella: ${told.da_correggere.join(', ')}`
      : told ? 'ha risposte nuove: va ritagliata'
      : gone.length ? `nel testo del file mancano ${gone.join(', ')}: va ritagliata dal testo intero`
      : left.length ? `da ascoltare: ${left.map((q) => (q.kind === 'intero' ? 'tutta' : q.at)).join(', ')}` : null;
    return { recording_ref: sitting.recording_ref, numero: place, per_intero: whole, libera: !motivo, motivo };
  });
  return { registrazioni, misura: { minuti, interi } };
}

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = { FIRST_GROUP, WHOLE, BOUNDARY_RULES, ANSWERS, HEARD, KINDS, questionsOf, table, marksOf, results };
  return;
}

/* n8n Code node, "Run Once for Each Item" — the adapter. It reads `sittings`, the files `seduta__` with
 * the birth of each in `creato_il`; `righe`, the table as a person left it (none the first time); `by`,
 * the role and the time of who filled it in. It writes `righe`, the table of today with the answers still
 * good, `ascolto`, the marks of each recording with new answers and the minutes to put right, and
 * `esito`, and drops the sittings: their text goes no further. */
const j = $json;
const ascolto = marksOf(j.sittings, j.righe, j.by);
Object.assign(j, { esito: results(j.sittings, ascolto), ascolto, righe: table(j.sittings, j.righe), sittings: null });
return $input.item;

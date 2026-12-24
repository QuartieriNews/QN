/**
 * Acceptance for code-nodes/sitting-listening.js: what a person listens to before the facts of the
 * first recordings may go out, and what the answers say. T-A4-19 and T-A4-20 of WORKSTREAM_A.md,
 * section 6. Every recording here is invented. Run: node tests/test_sitting_listening.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'code-nodes', 'sitting-listening.js');
const src = fs.readFileSync(file, 'utf8');
const m = require(file);
const b = require('../code-nodes/session-boundary.js');

let checks = 0;
let failures = 0;
function check(name, got, want) {
  checks += 1;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `\n       expected ${JSON.stringify(want)}\n       got      ${JSON.stringify(got)}`}`);
}
const error = (f) => { try { f(); return null; } catch (e) { return e.message; } };

const words = (parts) => parts.flatMap(([at, p]) => p.split(' ').map((w, i) => [at + i, at + i + 1, w]));
const talk = (from, to) => Array.from({ length: Math.floor((to - from) / 20) }, (_, i) => [from + i * 20, 'parole parole']);
const day = (n) => `2026-12-${String(n).padStart(2, '0')}T08:00:00Z`;
/** A sitting as its file keeps it, with the boundary of its words, or with one written here. */
const sitting = (n, parts, seconds, ascolto, text) => { const confine = Array.isArray(parts) ? b.boundary(words(text || parts), null, seconds, ascolto) : parts;
  return { recording_ref: `prova:${n}`, url: `https://prova.example/${n}`, creato_il: day(n), organo: 'Consiglio', municipality_code: 'V', ora_riferimento_utc: '2026-12-01T09:30:00Z', durata_secondi: seconds, regole_confine: m.BOUNDARY_RULES,
    testo: `${Array.isArray(parts) ? b.openText(words(text || parts), confine.aperta) : ''}MARCA del testo`, confine }; };
const asks = (...x) => ({ aperta: [], da_ascoltare: x });
const BY = { chi: 'owner', quando: '2026-12-24T08:15:00Z' };
const answer = (row, risposta, sentito) => Object.assign({}, row, { risposta, che_cosa_si_sente: sentito });

const OPENING = [10, 'dichiaro aperta la seduta'];
const TITLE = [100, 'mozione che chiede di sospendere la tariffa inventata'];
const PARTS = [OPENING, ...talk(20, 100), TITLE, ...talk(120, 400), [400, 'pongo in votazione il documento'], ...talk(420, 600), [600, 'la seduta è chiusa']];
const LONG = [OPENING, ...talk(20, 1400), [1400, 'pongo in votazione il documento'], [1410, 'parole']];

console.log('T-A4-19 — the table a person fills in');
{
  const two = [sitting(2, PARTS, 620), sitting(1, asks(), 300)];
  const rows = m.table(two);
  check('T-A4-19 the whole recordings first, then a row for each minute, with where to go and what to decide', rows.map((r) => [r.numero, r.minuto, r.ascolta_da, r.ascolta_a, r.collegamento]),
    [[1, '00:00', '00:00', '05:00', 'https://prova.example/1'], [2, '01:42', '01:12', '03:12', 'https://prova.example/2'], [2, '06:40', '06:10', '08:10', 'https://prova.example/2']]);
  check('T-A4-19 each row says the body, the Municipio and the day, asks something, and waits for an answer', rows.every((r) => r.organo === 'Consiglio' && r.municipio === 'V' && r.giorno === '2026-12-01' && /\?/.test(r.che_cosa_decidere) && [r.risposta, r.che_cosa_si_sente, r.nota].join('') === ''), true);
  check('T-A4-19 nothing of the text, nor of what the program did', /MARCA|programma|aperta|sospes[ao] |desunt/.test(JSON.stringify(rows)), false);
  const video = Object.assign(sitting(2, PARTS, 620), { recording_ref: 'youtube:abcdefghij_' });
  check('T-A4-19 on YouTube the link goes to the second', m.table([sitting(1, asks(), 300), video])[1].collegamento, 'https://www.youtube.com/watch?v=abcdefghij_&t=72s');
  const long = m.table([sitting(1, asks(), 300), sitting(2, LONG, 1420)]).slice(1);
  check('T-A4-19 a stretch is heard whole, and the end from a little before', long.map((r) => [r.minuto, r.ascolta_da, r.ascolta_a]), [['00:10-23:20', '00:10', '23:20'], ['23:40-23:40', '23:10', '23:40']]);
  const many = Array.from({ length: 22 }, (_, i) => sitting(i + 1, asks({ s: 60, minuto: '01:00', motivo: 'apertura desunta' }), 300)).reverse();
  const list = m.table(many);
  check('T-A4-19 the first twenty by the birth of the file, four of them heard whole', [new Set(list.map((r) => r.numero)).size, Math.max(...list.map((r) => r.numero)), list.filter((r) => r.minuto === '00:00').map((r) => r.numero)], [20, 20, [1, 6, 11, 16]]);
  check('T-A4-19 in the order of the minutes, and never before the beginning', m.table([sitting(1, asks({ s: 200, minuto: '03:20', motivo: 'apertura desunta' }, { s: 12, minuto: '00:12', motivo: 'ripresa desunta' }), 300)]).map((r) => [r.minuto, r.ascolta_da, r.ascolta_a]), [['00:00', '00:00', '05:00'], ['00:12', '00:00', '01:42'], ['03:20', '02:50', '04:50']]);
  // every reason session-boundary.js can write has its own question
  const said = [...fs.readFileSync(path.join(__dirname, '..', 'code-nodes', 'session-boundary.js'), 'utf8').matchAll(/ hear\(/g)].length;
  const MOTIVES = ['apertura desunta', 'ripresa desunta', 'ripresa desunta: il primo atto è il passaggio a un punto dell\'ordine del giorno, e non si sa chi parla', 'ripresa desunta: l\'atto che la prova è il passaggio a un punto dell\'ordine del giorno, e non si sa chi parla',
    'ripresa possibile: «voto», senza un secondo atto che la provi', 'ripresa possibile: detta e non dichiarata, dopo una chiusura', 'riapertura dopo una chiusura', 'chiusura contraddetta da atti della seduta sentiti dopo', 'pausa chiesta o proposta: da qui il testo resta fuori, fino a un atto della seduta',
    '23 minuti aperti senza un atto della seduta', 'la registrazione finisce a seduta aperta'];
  check('T-A4-19 every reason of the boundary has its question; a new line that asks to listen is looked at here', [MOTIVES.map((x) => m.KINDS.findIndex(([begins]) => begins.test(x))), said], [[0, 2, 1, 1, 3, 3, 4, 5, 6, 7, 8], 9]);
  check('T-A4-19 a reason with no question stops it, as a sitting without its date or its boundary, or one twice', [() => m.table([sitting(1, asks({ s: 1, minuto: '00:01', motivo: 'altro ancora' }), 300)]), () => m.table([Object.assign(sitting(1, asks(), 300), { creato_il: null })]), () => m.table([sitting(1, null, 300)]), () => m.table([sitting(1, asks(), null)]), () => m.table([sitting(1, asks(), 300), sitting(1, asks(), 300)])].map(error),
    ['sitting-listening.js: un motivo che non si sa chiedere: altro ancora', ...Array(3).fill('sitting-listening.js: 1 sedute senza riferimento, data del file, durata o confine'), 'sitting-listening.js: la stessa registrazione due volte']);
}

console.log('T-A4-20 — the answers');
{
  const first = sitting(1, asks(), 300);
  const before = [first, sitting(2, PARTS, 620)];
  const rows = m.table(before);
  const at = (list, minuto) => list.find((r) => r.numero === 2 && r.minuto === minuto);
  const marks = (...filled) => m.marksOf(before, filled, BY);
  const heard = marks(answer(at(rows, '01:42'), ' in  corso', 'Titolo di un atto'));
  check('T-A4-20 an answer becomes a mark for that minute, with the role and the time', heard, [{ recording_ref: 'prova:2', ascolto: [{ minuto: '01:42', risposta: 'IN CORSO', sentito: 'titolo di un atto', quanto: 'minuto', chi: 'owner', quando: '2026-12-24T08:15:00Z' }] }]);
  const after = sitting(2, PARTS, 620, heard[0].ascolto);
  check('T-A4-20 the sitting cut again with it: what followed is in, and the row it makes needless is gone', [after.confine.aperta, m.table([first, after]).filter((r) => r.numero === 2)], [[{ da_s: 10, a_s: 604 }], []]);
  const free = (list) => m.results(list).registrazioni.map((x) => [x.libera, x.motivo]);
  check('T-A4-20 a recording is free only when it is cut again with every answer; the one to hear whole is not', [free(before), free([first, after])], [[[false, 'da ascoltare: tutta'], [false, 'da ascoltare: 01:42, 06:40']], [[false, 'da ascoltare: tutta'], [true, null]]]);
  check('T-A4-20 no answer, half of one, one that goes against what was heard, two that differ: still asked', [marks(at(rows, '01:42')), marks(answer(at(rows, '01:42'), 'FERMA', '')), marks(answer(at(rows, '01:42'), 'forse', 'altro')), marks(answer(at(rows, '01:42'), 'IN CORSO', 'pausa')), marks(answer(at(rows, '01:42'), 'IN CORSO', 'altro'), answer(at(rows, '01:42'), 'FERMA', 'altro'))].map((x) => x.length ? x[0].ascolto : x), [[], [], [], [], []]);
  check('T-A4-20 the note stays in the table and goes nowhere else', [m.table(before, [Object.assign(answer(at(rows, '01:42'), 'FERMA', 'pausa'), { nota: 'una nota' })])[1], marks(Object.assign(answer(at(rows, '01:42'), 'FERMA', 'pausa'), { nota: 'una nota' }))].map((x) => [/una nota/.test(JSON.stringify(x)), /FERMA/.test(JSON.stringify(x)), /"pausa"/.test(JSON.stringify(x))]), [[true, true, true], [false, true, true]]);
  // a stretch where the sitting stops: the rows a person adds have a number and a minute, and no id
  const long = [first, sitting(2, LONG, 1420)];
  const asked = m.table(long);
  const added = (minuto, risposta, sentito) => ({ numero: 2, minuto, risposta, che_cosa_si_sente: sentito });
  const cut = (...filled) => sitting(2, LONG, 1420, m.marksOf(long, filled, BY)[0].ascolto);
  const END = answer(at(asked, '23:40-23:40'), 'IN CORSO', 'altro');
  check('T-A4-20 a stretch that goes on is settled; one that stops waits for its minutes', [cut(answer(at(asked, '00:10-23:20'), 'IN CORSO', 'altro'), END), cut(answer(at(asked, '00:10-23:20'), 'FERMA', 'altro'), END)].map((x) => free([first, x])[1]), [[true, null], [false, 'da ascoltare: 00:10-23:20']]);
  const stops = cut(answer(at(asked, '00:10-23:20'), 'FERMA', 'pausa'), END, added('16:00', 'FERMA', 'pausa'), added(' 17:00 ', 'IN CORSO', 'ripresa'));
  check('T-A4-20 with its minutes added by hand it is settled', [stops.confine.aperta, free([first, stops])[1]], [[{ da_s: 10, a_s: 960 }, { da_s: 1020, a_s: 1420 }], [true, null]]);
  // a row added by hand that cannot be read would leave the break in, and the recording free
  const answers = [answer(at(asked, '00:10-23:20'), 'FERMA', 'pausa'), END];
  const row = (r, list = long) => error(() => m.marksOf(list, [...answers, r], BY));
  const unread = (n) => `sitting-listening.js: la riga ${n} della tabella, aggiunta a mano, non si legge o ne contraddice un'altra`;
  const bad = [added('16:00 / 17:00', 'FERMA', 'pausa'), added('16:00-17:00', 'FERMA', 'pausa'), added('16.00', 'FERMA', 'pausa'), added('18', 'FERMA', 'pausa'), added('1:75:00', 'FERMA', 'pausa'), added('16:00', 'FERMA', 'una pausa'), added('16:00', 'FERMA', ''), added('16:00', '', 'altro'), added('16:00', 'FERMA', 'ripresa'), added('23:41', 'FERMA', 'pausa'),
    ...[3, 0, '', 'MARCA', undefined].map((numero) => Object.assign(added('16:00', 'FERMA', 'pausa'), { numero })), { nota: 'MARCA' }];
  check('T-A4-20 a row added by hand that cannot be read stops it, and the error says its place and not what it holds: two minutes, no minute, another word, half an answer, past the end, the number of no recording', bad.map((r) => row(r)), bad.map(() => unread(3)));
  check('T-A4-20 the table stops too; an empty row is no row; the last second is in the recording', [error(() => m.table(long, [bad[0]])), row({ numero: '', minuto: ' ', risposta: null, nota: undefined }), row(added('23:40', 'FERMA', 'pausa'))], [unread(1), null, null]);
  check('T-A4-20 two of them that differ on one minute stop it, the same one twice is one mark for the boundary; on another recording it is another minute', [[added('16:00', 'FERMA', 'pausa'), added('16:00', 'IN CORSO', 'altro')], [added('16:00', 'FERMA', 'pausa'), added('16:00', 'FERMA', 'altro')], [added('01:00', 'FERMA', 'pausa'), Object.assign(added('01:00', 'IN CORSO', 'altro'), { numero: 1 })]].map((x) => error(() => m.marksOf(long, x, BY))), [unread(2), null, null]);
  const hours = sitting(2, [OPENING, [4000, 'parole']], 4001);
  check('T-A4-20 a minute past the hour is read in both ways, and the number as a text too', ['1:02:00', '62:00', '01:02:00'].map((x) => m.marksOf([first, hours], [Object.assign(added(x, 'FERMA', 'pausa'), { numero: ' 2 ' })], BY)[0].ascolto[0].minuto), ['62:00', '62:00', '62:00']);
  check('T-A4-20 sixty-one minutes after an hour are no minute', error(() => m.marksOf([first, hours], [added('0:61:00', 'FERMA', 'pausa')], BY)), unread(1));
  // a second round: what the first one said is in the file, and stays
  const rowsOnce = [answer(at(rows, '01:42'), 'IN CORSO', 'titolo di un atto'), added('08:00', 'FERMA', 'pausa')];
  const once = sitting(2, PARTS, 620, m.marksOf(before, rowsOnce, BY)[0].ascolto);
  const LATER = { chi: 'redazione', quando: '2026-12-25T08:15:00Z' };
  const twice = (...filled) => m.marksOf([first, once], filled, LATER).flatMap((x) => x.ascolto.map((a) => [a.minuto, a.risposta, a.chi]));
  check('T-A4-20 a second round keeps the marks of the first, as session-boundary.js takes them', [twice(added('09:00', 'IN CORSO', 'ripresa')), error(() => sitting(2, PARTS, 620, m.marksOf([first, once], [added('09:00', 'IN CORSO', 'ripresa')], LATER)[0].ascolto)), Object.keys(m.marksOf([first, once], [added('09:00', 'IN CORSO', 'ripresa')], LATER)[0].ascolto[0])],
    [[['01:42', 'IN CORSO', 'owner'], ['08:00', 'FERMA', 'owner'], ['09:00', 'IN CORSO', 'redazione']], null, ['minuto', 'risposta', 'sentito', 'quanto', 'chi', 'quando']]);
  check('T-A4-20 a new answer for the same minute takes the place of the old one; the same one again is nothing new', [twice(added('08:00', 'IN CORSO', 'altro')), twice(added('01:42', 'FERMA', 'titolo di un atto')), twice(added('08:00', 'FERMA', 'altro')), twice(...rowsOnce)], [[['01:42', 'IN CORSO', 'owner'], ['08:00', 'IN CORSO', 'redazione']], [['08:00', 'FERMA', 'owner'], ['01:42', 'FERMA', 'redazione']], [['01:42', 'IN CORSO', 'owner'], ['08:00', 'FERMA', 'redazione']], []]);
  const old = (x) => sitting(2, Object.assign(asks({ s: 10, minuto: '00:10', fino: '23:20', motivo: '23 minuti aperti' }), { ascolto: [Object.assign({ minuto: '00:10', risposta: 'IN CORSO', sentito: 'altro' }, x, BY)] }), 1420);
  const upTo = (was, now, risposta) => m.marksOf([first, old(was)], [Object.assign({}, answer(m.table([first, old({ quanto: 'minuto' })])[1], risposta, 'altro'), { minuto: `00:10-${now}`, id: `prova:2|tratto|00:10-${now}` })], LATER)[0].ascolto.map((a) => [a.risposta, a.quanto, a.fino]);
  check('T-A4-20 up to an earlier minute it takes nothing from the one there is, unless it says another thing', [['IN CORSO', '15:00'], ['FERMA', '15:00']].map(([x, now]) => upTo({ quanto: 'tratto', fino: '20:00' }, now, x)), [[['IN CORSO', 'tratto', '20:00'], ['IN CORSO', 'tratto', '15:00']], [['FERMA', 'tratto', '15:00']]]);
  check('T-A4-20 the same stretch up to a later minute is a new answer; a minute and the stretch that begins there are two', [{ quanto: 'tratto', fino: '20:00' }, { quanto: 'minuto' }].map((x) => m.marksOf([first, old(x)], [answer(m.table([first, old(x)])[1], 'IN CORSO', 'altro')], LATER)[0].ascolto.map((a) => [a.quanto, a.fino])), [[['tratto', '23:20']], [['minuto', null], ['tratto', '23:20']]]);
  check('T-A4-20 a row added by hand stays in the table until the boundary has it', [before, [first, once]].map((x) => m.table(x, rowsOnce).filter((r) => !r.id)), [[rowsOnce[1]], []]);
  check('T-A4-20 with answers the boundary does not have yet it is not free', [[], [added('09:00', 'IN CORSO', 'ripresa')]].map((x) => m.results([first, once], m.marksOf([first, once], x, LATER)).registrazioni[1].motivo).concat(m.results([first, once], [{ recording_ref: 'prova:1' }]).registrazioni[1].motivo), [null, 'ha risposte nuove: va ritagliata', null]);
  const goes = cut(answer(at(asked, '00:10-23:20'), 'IN CORSO', 'altro'), END);
  const halts = cut(answer(at(asked, '00:10-23:20'), 'FERMA', 'altro'), END);
  const change = (minuto, risposta = 'FERMA', from = goes) => m.marksOf([first, from], [added(minuto, risposta, 'altro')], LATER)[0].ascolto.map((a) => a.fino || a.minuto);
  check('T-A4-20 a stop heard later inside a stretch said to go on takes the place of that answer, at its end it does not', [change('16:00'), change('00:10'), change('23:20'), change('00:09'), change('16:00', 'IN CORSO'), change('16:00', 'FERMA', halts)], [['23:40', '16:00'], ['23:40', '00:10'], ['23:20', '23:40', '23:20'], ['23:20', '23:40', '00:09'], ['23:20', '23:40', '16:00'], ['23:20', '23:40', '16:00']]);
  // the boundary made again from the text of the file, which an earlier cut had shortened
  const LONGER = [...talk(20, 90), [92, 'passiamo al punto uno'], ...talk(100, 320), [325, 'la seduta riprende'], ...talk(330, 580), [590, 'la seduta è chiusa']];
  const told = (...x) => x.map(([minuto, risposta, sentito]) => Object.assign({ minuto, risposta, sentito }, BY));
  const START = ['01:32', 'IN CORSO', 'appello e inizio'];
  const HALT = ['04:00', 'FERMA', 'pausa'];
  const AGAIN = ['05:25', 'IN CORSO', 'ripresa'];
  const late_ = (marks, from) => sitting(2, LONGER, 620, told(...marks), from ? LONGER.filter(([s]) => s >= from) : null);
  const lost = [late_([START, HALT, AGAIN]), late_([START, ['05:25', 'IN CORSO', 'altro']], 325), late_([START, HALT, AGAIN], 100)];
  check('T-A4-20 minutes held open that the text does not have: not free, and out of the measure', [free([first, lost[0]])[1], free([first, lost[1]])[1], free([first, lost[2]])[1][0], [lost[0], lost[1]].map((x) => Object.keys(m.results([first, x]).misura.minuti).length > 0)], [[true, null], [false, 'nel testo del file mancano 01:32-05:25: va ritagliata dal testo intero'], true, [true, false]]);
  const heardWhole = sitting(1, LONGER, 620, [Object.assign({ minuto: '00:00', risposta: 'FERMA', sentito: 'altro', quanto: 'intero' }, BY), ...told(START, ['09:50', 'FERMA', 'altro'])], LONGER.filter(([s]) => s < 100 || s >= 325));
  check('T-A4-20 so in the middle of a recording heard whole, where a silence stops nothing', free([heardWhole])[0], [false, 'nel testo del file mancano 01:32-05:25: va ritagliata dal testo intero']);
  check('T-A4-20 a resumption, or the start, inside an open stretch: somebody says where it had stopped', [[START, AGAIN], [START, HALT, AGAIN], [START, ['05:25', 'IN CORSO', 'altro']]].map((x) => free([first, late_(x)])[1]), [[false, 'da ascoltare: 05:25'], [true, null], [true, null]]);
  check('T-A4-20 a copy of a question with another minute is a row added by hand', m.marksOf(before, [answer(at(rows, '01:42'), 'FERMA', 'pausa'), Object.assign(answer(at(rows, '01:42'), 'FERMA', 'pausa'), { minuto: '08:00' })], BY)[0].ascolto.map((x) => x.minuto), ['01:42', '08:00']);
  const kept = (testo, da_s, a_s) => free([first, Object.assign(sitting(2, { aperta: [{ da_s, a_s }], da_ascoltare: [] }, 620), { testo })])[1][1];
  const LINES = '[00:10] parole\n[00:45] parole\n[02:55] parole\n';
  check('T-A4-20 a hole at the beginning, in the middle and at the end; the line of the first second counts', [kept(LINES, 10.5, 190), kept(LINES, 10, 312), kept(LINES, 1, 190), kept('[00:32] parole\n', 1, 100), kept('[00:10] parole\n[02:26] parole\n', 10, 190), kept('MARCA', 10, 100)].map((x) => x && x.replace(/^.*mancano (.*): va.*$/, '$1')), [null, '02:55-05:12', null, '00:01-00:32', '00:10-02:26', '00:10-01:40']);
  const LATE_START = ['05:25', 'IN CORSO', 'appello e inizio'];
  const GOES = ['05:25', 'IN CORSO', 'altro'];
  const stretch = late_([START, GOES]).confine;
  check('T-A4-20 so the start too, not within half a minute, nor what was said of a stretch', [free([first, late_([START, LATE_START])])[1][1], ...[late_([START, ['01:50', 'IN CORSO', 'ripresa'], GOES]), late_([START, AGAIN])].map((x) => m.table([first, x]).slice(1).map((r) => [r.minuto, r.ascolta_da, r.ascolta_a])),
    m.questionsOf({ durata_secondi: 620, confine: Object.assign({}, stretch, { ascolto: [Object.assign({ fino: '08:00' }, told(AGAIN)[0], { quanto: 'tratto' })] }) }, false).length, stretch.aperta], ['da ascoltare: 05:25', [], [['05:25', '04:55', '06:55']], 0, [{ da_s: 92, a_s: 594 }]]);
  check('T-A4-20 the answers to that question settle it: it had not stopped, or the minute where it did', [[Object.assign(answer(m.table([first, late_([START, AGAIN])])[1], 'IN CORSO', 'altro'))], [added('04:00', 'FERMA', 'pausa')]].map((x) => free([first, late_(m.marksOf([first, late_([START, AGAIN])], x, BY)[0].ascolto.map((y) => [y.minuto, y.risposta, y.sentito]))])[1]), [[true, null], [true, null]]);
  const row42 = answer(at(rows, '01:42'), 'IN CORSO', 'altro');
  check('T-A4-20 a question without its minute, or with blanks around it, is still that question; a copy does not change its answer', [m.marksOf(before, [Object.assign({}, row42, { minuto: null })], BY), m.marksOf(long, [Object.assign(answer(at(asked, '00:10-23:20'), 'IN CORSO', 'altro'), { minuto: ' 00:10-23:20 ' })], BY)].map((x) => x[0].ascolto.map((y) => y.minuto)).concat([m.table(before, [row42, Object.assign({}, row42, { minuto: '08:00', risposta: 'FERMA', che_cosa_si_sente: 'pausa' })]).map((r) => [r.minuto, r.risposta])]), [['01:42'], ['00:10'], [['00:00', ''], ['01:42', 'IN CORSO'], ['06:40', ''], ['08:00', 'FERMA']]]);
  // two answers to one question that differ, when the boundary has one of them already
  const yes42 = answer(at(rows, '01:42'), 'IN CORSO', 'altro');
  const no42 = Object.assign(added('01:42', 'FERMA', 'pausa'), { nota: 'una nota' });
  const applied = [first, sitting(2, PARTS, 620, marks(yes42)[0].ascolto)];
  const TWO = 'Per questo minuto ci sono due risposte diverse: lascia solo quella giusta.';
  const later = (list, filled) => { const x = m.marksOf(list, filled, LATER); return [x.map((y) => [y.ascolto.map((a) => [a.minuto, a.risposta, a.chi]), y.da_correggere]), m.results(list, x).registrazioni[1].motivo]; };
  check('T-A4-20 two answers that differ, one of them in the file: no new mark, the file keeps its own, and the recording is not free', [free(applied)[1], later(applied, [yes42]), later(applied, [yes42, no42])], [[true, null], [[], null], [[[[['01:42', 'IN CORSO', 'owner']], ['01:42']]], 'risposte da correggere nella tabella: 01:42']]);
  const shown = (list, filled) => m.table(list, filled).filter((r) => r.numero === 2).map((r) => [r.minuto, r.risposta, r.nota || '', r.che_cosa_decidere.startsWith(TWO)]);
  check('T-A4-20 both rows stay in the table, each with the request to choose, also when the question is still open or the row is there twice', [shown(applied, [yes42, no42]), shown(before, [yes42, no42]), shown(applied, [yes42, Object.assign({}, yes42, { risposta: 'FERMA' })]), shown(before, [yes42, Object.assign({}, yes42, { risposta: 'FERMA' })])],
    [[['01:42', 'IN CORSO', '', true], ['01:42', 'FERMA', 'una nota', true]], [['01:42', 'IN CORSO', '', true], ['06:40', '', '', false], ['01:42', 'FERMA', 'una nota', true]], [['01:42', 'IN CORSO', '', true], ['01:42', 'FERMA', '', true]], [['01:42', 'FERMA', '', true], ['06:40', '', '', false], ['01:42', 'IN CORSO', '', true]]]);
  const byHand = [first, sitting(2, PARTS, 620, marks(no42)[0].ascolto)];
  check('T-A4-20 so when the one in the file is the row added by hand', [shown(byHand, [no42]).length, shown(byHand, [yes42, no42]).filter((r) => r[0] === '01:42'), later(byHand, [yes42, no42])[1]], [1, [['01:42', 'IN CORSO', '', true], ['01:42', 'FERMA', 'una nota', true]], 'risposte da correggere nella tabella: 01:42']);
  const again = m.table(applied, [yes42, no42]).filter((r) => r.risposta);
  check('T-A4-20 the table read again says the same, and with one row left that answer is the good one', [later(applied, again)[1], later(applied, [again[0]]), later(applied, [again[1]]), m.table(applied, [again[1]]).filter((r) => r.numero === 2).map((r) => r.che_cosa_decidere)], ['risposte da correggere nella tabella: 01:42', [[], null], [[[[['01:42', 'FERMA', 'redazione']], undefined]], 'ha risposte nuove: va ritagliata'], ['']]);
  check('T-A4-20 with another new answer the two still wait, and the new one is a mark', later(applied, [yes42, no42, added('08:00', 'FERMA', 'pausa')]), [[[[['01:42', 'IN CORSO', 'owner'], ['08:00', 'FERMA', 'redazione']], ['01:42']]], 'risposte da correggere nella tabella: 01:42']);
  const stretchRow = answer(at(asked, '00:10-23:20'), 'IN CORSO', 'altro');
  const wholeAsk = m.table([first])[0];
  check('T-A4-20 so on a stretch and on a whole recording', [m.marksOf(long, [stretchRow, Object.assign({}, stretchRow, { risposta: 'FERMA' })], BY), m.marksOf([first], [answer(wholeAsk, 'FERMA', 'altro'), answer(wholeAsk, 'IN CORSO', 'altro')], BY)], [[{ recording_ref: 'prova:2', ascolto: [], da_correggere: ['00:10-23:20'] }], [{ recording_ref: 'prova:1', ascolto: [], da_correggere: ['00:00'] }]]);
  // an answer that is none of ours, or half of one, to a question the boundary has closed already
  const WRONG = 'Questa risposta è incompleta o non torna: correggila.';
  const changed = [['FERMA', 'ripresa'], ['forse', 'altro'], ['FERMA', ''], ['', 'pausa'], ['FERMA', 'MARCA'], [7, null]].map(([risposta, che_cosa_si_sente]) => Object.assign({}, yes42, { risposta, che_cosa_si_sente }));
  check('T-A4-20 a wrong answer holds the recording too, the file keeps its marks, and the row stays as it was written with the request to put it right', changed.map((r) => [later(applied, [r]), m.table(applied, [r]).filter((x) => x.numero === 2).map((x) => [x.risposta, x.che_cosa_si_sente, x.che_cosa_decidere])]),
    changed.map((r) => [[[[[['01:42', 'IN CORSO', 'owner']], ['01:42']]], 'risposte da correggere nella tabella: 01:42'], [[r.risposta, r.che_cosa_si_sente, `${WRONG} ${r.che_cosa_decidere}`]]]));
  const blank = Object.assign({}, yes42, { risposta: ' ', che_cosa_si_sente: null, nota: 'una nota' });
  check('T-A4-20 an empty row of a closed question is nothing; put right, the answer is new; a question still open says it with its own words', [later(applied, [blank]), m.table(applied, [blank]).length, later(applied, [Object.assign({}, changed[0], { che_cosa_si_sente: 'pausa' })])[1], m.table(before, [changed[0]])[1].che_cosa_decidere === `${WRONG} ${at(m.table(before), '01:42').che_cosa_decidere}`, free(applied)[1][0]], [[[], null], 1, 'ha risposte nuove: va ritagliata', true, true]);
  // an answer put right to a question already closed, or beside one that is not: it stays until the boundary has it
  const right = Object.assign({}, changed[0], { che_cosa_si_sente: 'pausa' });
  const thrice = (filled) => { let rows = filled; let says = null; for (let i = 0; i < 3; i += 1) { says = later(applied, rows)[1]; rows = m.table(applied, rows).filter((x) => x.numero === 2); } return [says, rows.map((x) => [x.risposta, x.che_cosa_si_sente, x.che_cosa_decidere.replace(yes42.che_cosa_decidere, '…')])]; };
  const putRight = m.table(applied, [changed[0]]).filter((x) => x.id === yes42.id).map((x) => Object.assign({}, x, { che_cosa_si_sente: 'pausa' }));
  check('T-A4-20 however often the table comes back, the answer waits for the cut, and the request to put it right goes when it is right', [[right], putRight, [right, changed[2]]].map(thrice),
    [['ha risposte nuove: va ritagliata', [['FERMA', 'pausa', '…']]], ['ha risposte nuove: va ritagliata', [['FERMA', 'pausa', '…']]], ['risposte da correggere nella tabella: 01:42', [['FERMA', 'pausa', '…'], ['FERMA', '', `${WRONG} …`]]]]);
  check('T-A4-20 a sitting cut with other rules is not free', free([first, Object.assign({}, once, { regole_confine: 'session-boundary.js 000000000000' })])[1], [false, 'tagliata con altre regole: va ritagliata']);
  const sha = require('crypto').createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', 'code-nodes', 'session-boundary.js'))).digest('hex').slice(0, 12);
  check('T-A4-20 the rules of today are those of the session-boundary.js of the repository', m.BOUNDARY_RULES, `session-boundary.js ${sha}`);
  // heard from beginning to end
  const all = sitting(1, PARTS, 620, [['00:00', 'FERMA', 'altro', 'intero'], ['00:10', 'IN CORSO', 'ripresa'], ['09:50', 'FERMA', 'pausa']].map(([minuto, risposta, sentito, quanto]) => Object.assign({ minuto, risposta, sentito }, quanto ? { quanto } : {}, BY)));
  check('T-A4-20 a recording heard whole is free, and says how many seconds the program had wrong', [free([all]), m.results([all]).misura.interi], [[[true, null]], { registrazioni: 1, aperti_s: 580, in_piu_s: 14, mancanti_s: 298 }]);
  const wholeRow = m.table([sitting(1, PARTS, 620)])[0];
  check('T-A4-20 the answer on the whole recording and one on its first minute are two marks', m.marksOf([sitting(1, PARTS, 620)], [answer(wholeRow, 'FERMA', 'altro'), { numero: 1, minuto: '00:00', risposta: 'IN CORSO', che_cosa_si_sente: 'ripresa' }], BY)[0].ascolto.map((x) => [x.minuto, x.quanto, x.risposta]), [['00:00', 'intero', 'FERMA'], ['00:00', 'minuto', 'IN CORSO']]);
  check('T-A4-20 the measure: how many answers are like the program, by what was asked', m.results([first, after]).misura.minuti, { pausa: { come_il_programma: 0, diverse: 1 } });
  check('T-A4-20 a minute the program never asked is counted apart', m.results([first, stops]).misura.minuti['mai chiesto'], { come_il_programma: 1, diverse: 1 });
  const late = Array.from({ length: 21 }, (_, i) => sitting(i + 1, asks(), 300));
  check('T-A4-20 past the twentieth nothing is free, and nothing is asked', [free(late).filter(([ok]) => ok).length, free(late)[20], error(() => m.marksOf(late, [{ numero: 21, minuto: '01:00', risposta: 'FERMA', che_cosa_si_sente: 'pausa' }], BY))], [16, [false, 'oltre le prime 20 registrazioni: l\'owner deve ancora vedere la misura'], unread(1)]);
  check('T-A4-20 the words of an answer are those session-boundary.js knows', [m.ANSWERS, m.HEARD], [b.ANSWERS, b.HEARD]);
}

console.log('the n8n adapter');
{
  const json = { sittings: [sitting(1, asks(), 300), sitting(2, PARTS, 620)], righe: null, by: BY };
  const out = new Function('$input', '$json', 'require', 'process', 'module', src)({ item: { json } }, json, undefined, undefined, undefined).json;
  check('T-A4-19 the adapter writes the table, the marks and the outcome, and the text goes no further', [out.righe.length, out.ascolto, out.esito.registrazioni.length, out.sittings, /MARCA/.test(JSON.stringify(out))], [3, [], 2, null, false]);
  const told = { sittings: [sitting(1, asks(), 300), sitting(2, PARTS, 620)], righe: [{ numero: 2, minuto: '08:00', risposta: 'FERMA', che_cosa_si_sente: 'pausa' }], by: BY };
  new Function('$input', '$json', 'require', 'process', 'module', src)({ item: { json: told } }, told, undefined, undefined, undefined);
  check('T-A4-20 with a row added by hand the adapter keeps it, makes its mark, and the recording waits for the cut', [told.righe.length, told.ascolto[0].ascolto.length, told.esito.registrazioni[1].motivo], [4, 1, 'ha risposte nuove: va ritagliata']);
  const flows = path.join(__dirname, '..', 'workflows');
  check('T-A4-20 no flow uses it yet', fs.readdirSync(flows).filter((f) => f.endsWith('.json') && fs.readFileSync(path.join(flows, f), 'utf8').includes('sitting-listening.js — workstream A')), []);
}

console.log('');
if (failures === 0) {
  console.log(`ALL PASS (${checks} checks)`);
  process.exit(0);
} else {
  console.log(`${failures} of ${checks} checks FAILED`);
  process.exit(1);
}

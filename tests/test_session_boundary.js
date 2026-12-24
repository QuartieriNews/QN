#!/usr/bin/env node
/**
 * Executable acceptance for code-nodes/session-boundary.js: the boundary of the open sitting
 * (tools/sources-study/report2/SPECIFICA_NOMI_E_TERRITORIO.md, section 2; DEC-036, point 5;
 * docs/pilota/WORKSTREAM_A.md, section 5, «Il confine»): one case for each reading. Cases
 * T-A3-09…T-A3-12 and T-A3-15 of WORKSTREAM_A.md, section 6. The n8n adapter is evaluated from
 * the exact committed file. Every word and minute is invented (DEC-109).
 *
 * Run:  node tests/test_session_boundary.js   (exit 0 and "ALL PASS" required)
 */

'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const FILE = path.join(__dirname, '..', 'code-nodes', 'session-boundary.js');
const m = require(FILE);
const src = fs.readFileSync(FILE, 'utf8');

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

// A phrase at its second: words of a second each, so that a boundary falls on a whole second.
const words = (parts) => parts.flatMap(([at, phrase]) => phrase.split(' ').map((w, i) => [at + i, at + i + 1, w]));
const run = (parts, start, dur) => m.boundary(words(parts), start, dur);
const open = (b) => b.aperta.map((x) => [x.da_s, x.a_s]);
const acts = (b) => b.atti.map((a) => `${a.minuto} ${a.atto}${a.dubbio ? ' ?' : ''}`);
const OPENING = [10, 'Dichiaro aperta la seduta.'];

console.log('T-A3-09 — the declared acts');
{
  const parts = [[0, 'prova FUORI'], [10, 'Buongiorno, dichiaro aperta la seduta.'], [20, 'parole DENTRO'], [60, 'Sospendo la seduta per dieci minuti.'], [70, 'ancora FUORI'],
    [600, "Riprendiamo i lavori dell'aula"], [610, 'di nuovo DENTRO'], [650, 'La seduta è chiusa'], [660, 'saluti FUORI']];
  const b = run(parts, null, 700);
  check('T-A3-09 opening, suspension, resumption and closure, at their minutes', acts(b), ['00:11 apertura', '01:00 sospensione', '10:00 ripresa', '10:50 chiusura']);
  check('T-A3-09 the sitting runs from the opening to the announcement of the suspension, and from the resumption to the closure', open(b), [[11, 60], [600, 654]]);
  check('T-A3-09 of the rest: that it exists, the minute and the length', b.fuori,
    [{ da_s: 0, a_s: 11, durata_s: 11, tipo: 'prima dell\'apertura' }, { da_s: 60, a_s: 600, durata_s: 540, tipo: 'sospensione' }, { da_s: 654, a_s: 700, durata_s: 46, tipo: 'dopo la chiusura' }]);
  const text = m.openText(words(parts), b.aperta);
  check('T-A3-09 only the open sitting is left', [text.includes('FUORI'), text.split('DENTRO').length - 1], [false, 2]);
  check('T-A3-09 the text carries its minutes, a mark at least every ten seconds', text.split('\n').map((l) => l.slice(0, 7)), ['[00:11]', '[00:21]', '[10:00]', '[10:10]', '[10:50]', '']);
  check('T-A3-09 the sitting ends closed', b.stato_finale, 'chiusa');
}
for (const [phrase, act] of [['dichiaro formalmente aperta la seduta', 'apertura'], ['dichiaro la seduta valida e aperta', 'apertura'], ['la seduta è aperta', 'apertura'], ['diamo inizio ai lavori', 'apertura'],
  ['apriamo i lavori del consiglio', 'apertura'], ['riprende la seduta', 'apertura']]) {
  check(`T-A3-09 «${phrase}» opens`, run([[5, phrase]], null, 60).atti.map((a) => a.atto), [act]);
}
for (const [phrase, act] of [['la seduta è sospesa', 'sospensione'], ['tolgo la seduta', 'chiusura'], ['dichiaro sospesi i lavori per cinque minuti', 'sospensione'],
  ['dichiaro chiusa la seduta', 'chiusura'], ['dichiaro conclusi i lavori', 'chiusura'], ['è tolta la seduta', 'chiusura'], ['la seduta è sciolta', 'chiusura'],
  ['Se non ci sono altri interventi dichiaro chiusa la seduta', 'chiusura']]) {
  check(`T-A3-09 «${phrase}» leaves`, run([OPENING, [30, phrase]], null, 60).atti.slice(1).map((a) => [a.atto, a.dubbio]), [[act, false]]);
}

// The words a scene keeps: how many of DENTRO, how many of FUORI.
const kept = (parts, start, dur) => { const t = m.openText(words(parts), run(parts, start, dur).aperta); return [t.split('DENTRO').length - 1, t.split('FUORI').length - 1]; };
const listen = (b) => b.da_ascoltare.map((x) => `${x.minuto} ${x.motivo.split(':')[0]}`);
/** Somebody speaks from `a` to `b`, so that no silence falls there. */
const talk = (a, b) => Array.from({ length: Math.floor((b - a) / 20) }, (x, i) => [a + i * 20, 'parole parole']);
const FLOOR = 'do la parola alla consigliera';
const VOTE = 'pongo in votazione il documento';

check('the readings are the ones WORKSTREAM_A writes, section 5', [m.SILENCE_S, m.SILENCE_ASKED_S, m.ASKED_FOR_S, m.AGAIN_S, m.PROOF_S, m.LATE_S], [120, 30, 300, 60, [10, 900], 180]);

console.log('T-A3-10 — a sitting nobody declares open again');
{
  const parts = [OPENING, [30, 'la seduta è sospesa'], [40, 'FUORI'], [300, FLOOR], ...talk(310, 700), [700, VOTE], ...talk(710, 800)];
  const b = run(parts, null, 800);
  check('T-A3-10 it resumes at the first of two formal acts: which, when, what proves it, and that it is inferred', [open(b), b.atti[2]],
    [[[10, 30], [300, 800]], { atto: 'ripresa', s: 300, minuto: '05:00', forma: 'parola data', desunto: true, dubbio: true,
      motivo: 'ripresa desunta: nessuno la dichiara, il primo atto della seduta è «parola data» e lo prova «voto» al minuto 11:40' }]);
  check('T-A3-10 somebody listens to it', listen(b), ['05:00 ripresa desunta', '13:20 la registrazione finisce a seduta aperta']);
  const one = run(parts.filter((p) => p[1] !== VOTE), null, 800);
  check('T-A3-10 with one act alone it stays out, and somebody listens', [open(one), listen(one)], [[[10, 30]], ['05:00 ripresa possibile']]);
  const at = (first, second) => open(run([OPENING, [30, 'sospendo la seduta'], first, ...talk(first[0] + 8, second[0]), second, ...talk(second[0] + 8, 1500)], null, 1500)).length;
  check('T-A3-10 the act that proves it is neither at once nor too long after', [at([300, FLOOR], [306, VOTE]), at([300, FLOOR], [300 + m.PROOF_S[1] + 5, VOTE]), at([300, FLOOR], [300 + m.PROOF_S[1] - 5, VOTE])], [1, 1, 2]);
  check('T-A3-10 a minute after the suspension only a declared act resumes', [at([30 + m.AGAIN_S - 5, FLOOR], [100, VOTE]), at([30 + m.AGAIN_S + 5, FLOOR], [120, VOTE])], [1, 2]);
  const acts1 = ['cedo la parola al consigliere', 'ha facoltà di parlare', 'passiamo alla votazione', 'favorevoli dieci contrari due', 'il verbale è approvato', 'la proposta è approvata', 'diamo il benvenuto al nostro ospite'];
  check('T-A3-10 the acts of an open sitting that resume it', acts1.map((p) => at([100, p], [200, VOTE])), acts1.map(() => 2));
  const not = ["segretario proceda con l'appello", 'prego consigliera Inventata', 'nomino scrutatori', 'passiamo al secondo punto', 'diamo il benvenuto a tutti', 'do la parola al segretario', 'osserviamo un minuto di silenzio'];
  check('T-A3-10 the roll, a courtesy, the scrutineers and the agenda do not', not.map((p) => [at([100, p], [200, p]), at([100, p], [200, VOTE])]), not.map(() => [1, 1]));
  const after = (phrase, start) => [open(run([[100, FLOOR], [120, phrase]], start, 200)).length, listen(run([[100, FLOOR], [120, phrase]], start, 200))[0]];
  check('T-A3-10 what cannot resume cannot prove a resumption either: the agenda and the scrutineers prove an opening alone', ['passiamo al secondo punto', 'nomino scrutatori', 'prego consigliera Inventata', VOTE, 'dichiaro chiusa la seduta'].map((p) => [after(p, 'sospesa'), after(p)[0]]),
    [[[0, '01:40 ripresa possibile'], 1], [[0, '01:40 ripresa possibile'], 1], [[0, '01:40 ripresa possibile'], 0], [[1, '01:40 ripresa desunta'], 1], [[1, '01:40 ripresa desunta'], 1]]);
  check('T-A3-10 a guest welcomed proves nothing: only the first of two', open(run([OPENING, [30, 'sospendo la seduta'], [100, FLOOR], [120, 'diamo il benvenuto al nostro ospite']], null, 300)).length, 1);
  const floor = [[100, 'La parola alla consigliera Inventata.'], [106, 'Grazie presidente, buongiorno.'], [200, 'Favorevoli.'], [203, 'Contrari.']];
  check('T-A3-10 the floor given and taken, and a vote, said in two breaths', acts(run([OPENING, [30, 'sospendo la seduta'], ...floor], null, 300)), ['00:10 apertura', '00:30 sospensione', '01:40 ripresa ?']);
}
{
  const parts = [[5, 'FUORI'], [20, 'prego consigliera Inventata'], [30, 'DENTRO'], [60, FLOOR], [70, 'DENTRO']];
  check('T-A3-10 a recording where nobody declares the opening: the same two acts, a courtesy may be the first', [kept(parts, null, 90), acts(run(parts, null, 90))], [[2, 0], ['00:20 apertura ?']]);
  const late = run([...parts, [100, 'Dichiaro aperta la seduta.']], null, 120);
  check('T-A3-10 an opening declared later: what was inferred before it was not the sitting', [open(late), acts(late)], [[[100, 120]], ['00:20 apertura ?', '01:40 ripresa desunta tolta ?', '01:40 apertura']]);
  const roll = run([[2, "do la parola al dottor Inventato per l'appello"], [10, 'do la parola al segretario'], [20, "prego segretario proceda con l'appello"], [60, 'dichiaro aperta la seduta']], null, 90);
  check('T-A3-10 the roll before the opening opens nothing, nor the floor to the clerk who calls it', [open(roll), acts(roll)], [[[60, 90]], ['01:00 apertura']]);
  const second = [[5, 'la seduta è sospesa'], [3600, "prego segretario proceda con l'appello"], [3620, 'FUORI'], [3700, 'Dichiaro aperta la seduta.'], [3710, 'DENTRO']];
  const b = run(second, null, 3720);
  check('T-A3-10 suspended before it opens: it was never open, and what comes before is before the opening', [kept(second, null, 3720), acts(b), b.fuori[0].tipo], [[1, 0], ['00:05 sospensione', '61:40 apertura'], 'prima dell\'apertura']);
}

console.log('T-A3-10 — the exits');
for (const phrase of ['i lavori sospesi del cantiere', 'la piattaforma sospesa e la direttiva sospesa', 'questo è fuori verbale', 'non sospendo la seduta', 'dichiaro chiusa la votazione', 'concludo dicendo che serve un marciapiede']) {
  check(`T-A3-10 «${phrase}» does not suspend or close`, kept([OPENING, [30, phrase], [45, 'DENTRO']], null, 60), [1, 0]);
}
{
  const out = (phrase) => run([OPENING, [30, phrase], [45, 'FUORI']], null, 60);
  const asks = ['chiedo scusa ai colleghi, devo sospendere la seduta', 'come richiesto dobbiamo sospendere i lavori', 'su richiesta della maggioranza devo sospendere', 'vi propongo dieci minuti di pausa', 'chiedo di sospendere', 'grazie a tutti, dichiaro chiusa', 'mi hanno chiesto di sospendere', 'la minoranza ha proposto di interrompere', 'Sospendiamo, il microfono non va.', 'ne parlo con gli uffici, sospendiamo'];
  check('T-A3-10 a pause asked, proposed or due is an exit; so is a closure cut short', asks.map((p) => out(p).stato_finale), asks.map(() => 'sospesa'));
  check('T-A3-10 somebody listens to a pause asked for, not to one that is due', [asks[3], asks[6], asks[1], 'chiedo scusa, facciamo una pausa'].map((p) => listen(out(p)).map((x) => x.slice(6))), [['pausa chiesta o proposta'], ['pausa chiesta o proposta'], [], []]);
  check('T-A3-10 to ask that something else stops is not', ['chiediamo la sospensione della gara', 'chiedo di sospendere il bando inventato', 'chiedono la sospensione dei lavori di via Inventata', 'chiediamo di interrompere il servizio inventato', 'vi chiedo di concludere'].map((p) => out(p).stato_finale), Array(5).fill('aperta'));
  const again = (exit, at, phrase) => open(run([OPENING, [30, exit], [at, phrase]], null, 200)).length;
  const others = ['Dichiaro aperta la riunione dei capigruppo.', 'dichiaro ripresa la riunione di maggioranza', 'Dichiaro aperta la commissione elettorale.', 'Dichiaro aperta la riunione della giunta.', 'Dichiaro aperta l’assemblea dei genitori.'];
  check('T-A3-10 another meeting opened reopens nothing, after a pause or a closure; while the sitting is open it is an exit', others.map((p) => [again('sospendo la seduta', 120, p), again('La seduta è chiusa.', 120, p), out(p).stato_finale]), others.map(() => [1, 1, 'sospesa']));
  check('T-A3-10 a resumption only said waits for the minute; a declared one does not', [again('sospendo la seduta', 29 + m.AGAIN_S, 'riprendiamo i lavori'), again('sospendo la seduta', 30 + m.AGAIN_S, 'riprendiamo i lavori'), again('sospendo la seduta', 40, 'dichiaro ripresa la seduta')], [1, 2, 2]);
}
{
  const soft = run([OPENING, [30, 'chiudiamo il consiglio'], [40, 'FUORI'], [200, FLOOR], [250, VOTE], [300, 'pausa']], null, 390);
  check('T-A3-10 a doubtful exit is overcome in the same way, and says it is doubtful', [open(soft), acts(soft)],
    [[[10, 30], [200, 300]], ['00:10 apertura', '00:30 sospensione ?', '03:20 ripresa ?', '05:00 sospensione ?']]);
  const missed = [OPENING, [20, 'pongo in votazione il testo'], [60, 'FUORI'], [90, 'riprendiamo i lavori'], [95, 'DENTRO']];
  check('T-A3-10 a resumption heard while it is open leaves out the stretch since the last formal act', [kept(missed, null, 120), open(run(missed, null, 120)), acts(run(missed, null, 120))],
    [[1, 0], [[10, 23], [90, 120]], ['00:10 apertura', '00:23 sospensione ?', '01:30 ripresa']]);
  check('T-A3-10 so does a second opening', kept([OPENING, [60, 'FUORI'], [90, 'Dichiaro aperta la seduta.'], [95, 'DENTRO']], null, 120), [1, 0]);
  check('T-A3-10 a suspension somebody speaks of may have begun before: out since the last formal act', kept([OPENING, [20, VOTE], [40, 'FUORI'], [60, 'durante la sospensione abbiamo parlato'], [70, 'FUORI']], null, 80), [0, 0]);
  const secret = [OPENING, [30, 'passiamo in seduta segreta'], [40, 'FUORI'], [200, FLOOR], [300, VOTE], [400, 'dichiaro riaperta la seduta pubblica'], [410, 'DENTRO']];
  check('T-A3-10 after a secret sitting is announced only a declared act resumes', [kept(secret, null, 420), open(run(secret.slice(0, 5), null, 400))], [[1, 0], [[10, 31]]]);
  const back = (exit, phrase) => { const b = run([OPENING, [30, exit], [120, phrase], [130, 'FUORI']], null, 150); return [open(b).length, listen(b)[0]]; };
  const [out, said] = [[1, '02:00 ripresa possibile'], ['Riprendiamo i lavori.', 'Apriamo i lavori.', 'Riprende la seduta.', 'Dichiaro ripresa la seduta.']];
  check('T-A3-10 after a secret sitting or a closure a resumption only said, however late, resumes nothing, and somebody listens', ['passiamo in seduta segreta', 'spegnete la diretta', 'La seduta è chiusa.'].map((x) => said.map((p) => back(x, p))),
    [[out, out, out, [2, '02:30 la registrazione finisce a seduta aperta']], [out, out, out, [2, '02:30 la registrazione finisce a seduta aperta']], [out, out, out, [2, '02:00 riapertura dopo una chiusura']]]);
  const ballots = ['Il consiglio vota a scrutinio segreto.', 'Il consiglio procede con voto segreto.', 'La commissione passa alla votazione a scrutinio segreto.', 'Il consiglio procede a scrutinio segreto.', 'Il consiglio elegge con scheda segreta il presidente.', 'Il consiglio passa all’elezione segreta.', 'La commissione passa alla votazione segreta.', 'Il consiglio vota con l’urna segreta.', 'Il consiglio decide se il voto è segreto.', 'La seduta non è segreta.', 'La seduta non è più segreta.', 'La commissione non pubblica i verbali.'];
  check('T-A3-10 a secret ballot, or a sitting that is not secret, is no secret sitting', ballots.map((p) => kept([OPENING, [30, p], [45, 'DENTRO']], null, 60)[0]), ballots.map(() => 1));
  const closed = ['La seduta è segreta.', 'La seduta è a porte chiuse.', 'Dichiaro sospesa la seduta segreta.', 'Il consiglio prosegue in seduta segreta.', 'La commissione vota la forma segreta.', 'La seduta dopo il voto è segreta.', 'La seduta di oggi da questo momento è segreta.', 'La seduta non è più pubblica, è segreta.', 'La seduta non è pubblica.', 'Da adesso il consiglio non è più pubblico.'];
  check('T-A3-10 a ballot named before does not hide a secret sitting, and two acts do not resume it', closed.map((p) => { const b = run([OPENING, [30, p], [45, 'FUORI'], [200, FLOOR], [300, VOTE]], null, 330); return [open(b).length, b.stato_finale]; }), closed.map(() => [1, 'segreta']));
  check('T-A3-10 a courtesy proves nothing: the stretch cut goes back to the last formal act', kept([OPENING, [20, 'FUORI'], [30, 'prego consigliera Inventata'], [90, 'riprendiamo i lavori']], null, 120), [0, 0]);
}
{
  const after = run([OPENING, [30, 'dichiaro chiusa la seduta'], [100, FLOOR], [300, VOTE]], null, 360);
  check('T-A3-10 after a closure two acts do not reopen; they make the closure doubtful, and somebody listens', [open(after), acts(after), listen(after)],
    [[[10, 34]], ['00:10 apertura', '00:30 chiusura ?', '01:40 atto dopo la chiusura ?', '05:00 atto dopo la chiusura ?'], ['00:30 chiusura contraddetta da atti della seduta sentiti dopo']]);
  check('T-A3-10 two acts soon after do too, one does not', [[[40, FLOOR], [60, VOTE]], [[40, FLOOR]]].map((x) => run([OPENING, [30, 'dichiaro chiusa la seduta'], ...x], null, 80).atti[1].dubbio), [true, false]);
  const again = ['la seduta è deserta', 'la seduta è sospesa'].map((x) => run([OPENING, [30, x], [1800, 'dichiaro aperta la seduta'], [1890, 'dichiaro chiusa la seduta']], null, 1900));
  check('T-A3-10 a second opening after a closure opens again, and somebody listens; not after a pause', [open(again[0]), listen(again[0]), listen(again[1])], [[[10, 34], [1800, 1894]], ['30:00 riapertura dopo una chiusura'], []]);
  const shut = run([OPENING, [30, 'sospendo la seduta'], [300, 'dichiaro chiusa la seduta']], null, 400);
  check('T-A3-10 a closure of a suspended sitting closes it, and is never the first of two acts', [shut.stato_finale, listen(shut)], ['chiusa', []]);
  check('T-A3-10 a closure told by somebody is a doubtful suspension, that two acts overcome', acts(run([OPENING, [30, "l'altra volta il presidente disse dichiaro chiusa la seduta"], [200, FLOOR], [300, VOTE]], null, 400)), ['00:10 apertura', '00:35 sospensione ?', '03:20 ripresa ?']);
  check('T-A3-10 an act is not said across the end of a sentence', [run([OPENING, [30, 'Guardate la seduta.'], [33, 'È ripresa la scuola.']], null, 60).atti.length], [1]);
}
{
  const bye = [[30, 'grazie e arrivederci'], [40, 'FUORI']];
  check('T-A3-10 a farewell nobody follows with a formal act ends what is sure', [open(run([OPENING, ...bye], null, 60)), run([OPENING, ...bye], null, 60).stato_finale], [[[10, 32]], 'sospesa']);
  check('T-A3-10 the farewell of a speaker, with the sitting going on after it, does not', open(run([OPENING, ...bye, [50, FLOOR]], null, 60)), [[10, 60]]);
}
{
  const silent = run([OPENING, [20, 'parole'], [21 + m.SILENCE_S, 'FUORI'], [200, FLOOR], [250, VOTE]], null, 260);
  check('T-A3-10 a long silence is a suspension nobody declared', [open(silent), acts(silent)[1]], [[[10, 21], [200, 260]], '00:21 sospensione ?']);
  const short = [[600, 'parole'], [601 + m.SILENCE_ASKED_S, 'altre parole']];
  const asked = (at) => open(run([OPENING, ...talk(20, 600), [at, 'chiedo una sospensione'], [at + 70, FLOOR], [at + 90, VOTE], ...short].sort((x, y) => x[0] - y[0]), null, 640));
  check('T-A3-10 a shorter one is, only soon after a suspension somebody asked for', [open(run([OPENING, ...talk(20, 600), ...short], null, 640)), asked(405), asked(605 - m.ASKED_FOR_S - 10)], [[[10, 640]], [[10, 405], [475, 601]], [[10, 295], [365, 640]]]);
  check('T-A3-10 the silence at the end counts, and so does the one a bound part begins with',
    [run([OPENING, [20, 'parole']], null, 3600).stato_finale, open(run([OPENING, [20, 'parole']], null, 3600)), open(run([[600, 'FUORI'], [700, 'altro FUORI']], 'aperta', 710))], ['sospesa', [[10, 21]], []]);
  const long = [OPENING, ...talk(20, 1220), [1230, VOTE]];
  check('T-A3-10 a long open stretch with no formal act stays, and somebody listens', [open(run(long, null, 1240)), listen(run(long, null, 1240))], [[[10, 1240]], ['00:10 20 minuti aperti senza un atto della seduta', '20:40 la registrazione finisce a seduta aperta']]);
  const over = [[10, 11, 'Dichiaro'], [11, 12, 'aperta'], [12, 13, 'la'], [13, 14, 'seduta.'], [20, 24, 'DENTRO'], [24, 30, 'DENTRO.'], [22, 23, 'La'], [23, 24, 'seduta'], [24, 25, 'è'], [25, 26, 'sospesa.'], [31, 32, 'FUORI']];
  const o = m.boundary(over, null, 40);
  check('T-A3-10 a short stretch under a long one is not a silence', open(m.boundary([...over.slice(0, 4), [15, 200, 'DENTRO'], [50, 60, 'sotto'], [205, 206, 'DENTRO']], null, 210)), [[10, 210]]);
  const under = Array.from({ length: 34 }, (x, i) => [16 + i * 5, 17 + i * 5, 'sotto']);
  check('T-A3-10 the silence goes by the time, not by the order of the text: one stretch fills the gap of another', [open(m.boundary([...over.slice(0, 4), [194, 195, 'DENTRO'], ...under], null, 200)), open(m.boundary([...over.slice(0, 4), [194, 195, 'DENTRO'], ...under.slice(0, 5)], null, 200))], [[[10, 200]], [[10, 37]]]);
  const filled = [...over.slice(0, 4), [30, 31, 'uno'], [194, 195, 'due'], [40, 41, 'tre'], [49, 50, 'quattro'], [50, 51, 'cinque']];
  check('T-A3-10 a stretch that goes back in time has its own marks: every word is under its minute', m.openText(filled, [{ da_s: 10, a_s: 200 }]), '[00:10] Dichiaro aperta la seduta.\n[00:30] uno\n[03:14] due\n[00:40] tre quattro\n[00:50] cinque\n');
  check('T-A3-10 stretches that overlap: the acts and the text bear times that go back a little', [acts(o), m.openText(over, o.aperta).includes('FUORI')], [['00:10 apertura', '00:22 sospensione'], false]);
}

console.log('T-A3-11 — the parts of a sitting');
{
  const second = [[0, 'continua il discorso'], [30, FLOOR], [50, VOTE], [70, 'dichiaro chiusa la seduta']];
  check('T-A3-11 a bound part begins as the one before ended', [open(run(second, 'aperta', 80)), open(run(second, 'sospesa', 80)), open(run(second, 'chiusa', 80))], [[[0, 74]], [[30, 74]], [[30, 74]]]);
  check('T-A3-11 a recording that stands alone begins outside, until the first formal act', [open(run(second, undefined, 80)), run(second, undefined, 80).atti[0].atto], [[[30, 74]], 'apertura']);
  const secret = run([OPENING, [30, 'passiamo in seduta segreta']], null, 60).stato_finale;
  const next = (phrase) => run([[5, phrase], [30, FLOOR], [50, VOTE], [70, 'FUORI']], secret, 80);
  check('T-A3-11 a part that ends in a secret sitting says so, and in the next one only a declared act resumes', [secret, ...['parole', 'Riprendiamo i lavori.', 'Dichiaro ripresa la seduta.'].map((p) => [open(next(p)), next(p).stato_iniziale, next(p).stato_finale])],
    ['segreta', [[], 'segreta', 'segreta'], [[], 'segreta', 'segreta'], [[[5, 80]], 'segreta', 'aperta']]);
  const early = (...p) => run(p, null, 60).stato_finale;
  check('T-A3-11 a secret sitting announced before any opening is remembered too, unless a declared act follows', [early([5, 'spegnete la diretta']), early([5, 'passiamo in seduta segreta'], [30, 'Dichiaro aperta la seduta.']), early([5, 'passiamo in seduta segreta'], [30, 'La seduta è chiusa.']), early([5, 'parole'])], ['segreta', 'aperta', 'chiusa', 'mai_aperta']);
  check('T-A3-11 a secret sitting closed, or suspended after a declared resumption, is not secret any more', [run([[5, 'dichiaro chiusa la seduta']], 'segreta', 80).stato_finale, run([[5, 'Dichiaro ripresa la seduta.'], [30, 'sospendo la seduta']], 'segreta', 80).stato_finale], ['chiusa', 'sospesa']);
  check('T-A3-11 what a part that begins suspended leaves out is a suspension, resumed or not', [run([[100, 'riprendiamo i lavori']], 'sospesa', 110).fuori[0].tipo, run([[1, 'parole']], 'sospesa', 60).fuori[0].tipo], ['sospensione', 'sospensione']);
  check('T-A3-11 a part cut while the sitting is open ends open', run([OPENING], null, 60).stato_finale, 'aperta');
  check('T-A3-11 a state that does not exist fails', (() => { try { run(second, 'boh', 80); return null; } catch (e) { return e.message; } })(), 'state_unknown: boh');
}

console.log('the n8n adapter');
function runNode(json) {
  return new Function('$input', '$json', 'require', 'URL', 'URLSearchParams', 'process', 'module', src)(
    { item: { json } }, json, require, undefined, undefined, undefined, undefined);
}
{
  const text = (parts) => ({ transcript_source: 'platform_speech', words: words(parts) });
  const j = runNode({ text: text([[0, 'FUORI'], OPENING, [20, 'parola DENTRO'], [40, 'la seduta è sospesa'], [50, 'FUORI']]), start_state: 'mai_aperta', duration_s: 60 }).json;
  check('T-A3-12 the text of the sitting, its hash and its words; the whole text goes no further',
    [j.testo.includes('DENTRO'), j.transcript_sha256 === crypto.createHash('sha256').update(j.testo).digest('hex'), j.parole_seduta, j.parole_testo, j.text, JSON.stringify(j).includes('FUORI')], [true, true, 6, 12, null, false]);
  const none = runNode({ text: text([[0, 'appello nominale'], [30, 'manca il numero legale']]), duration_s: 63 }).json;
  check('T-A3-12 with no formal act there is no text', [none.testo, none.transcript_sha256, none.confine.stato_finale, none.confine.aperta], ['', null, 'mai_aperta', []]);
  check('T-A3-15 the boundary has no word of the recording', /DENTRO|FUORI/.test(JSON.stringify(j.confine)), false);
}

console.log('what the node may use inside n8n');
const code = src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
check('no URL, no process; crypto alone', [/\bURL\b/.test(code), /\bprocess\b/.test(code), code.match(/require\('[^']+'\)/g)], [false, false, ["require('crypto')"]]);

console.log('');
if (failures === 0) {
  console.log(`ALL PASS (${checks} checks)`);
  process.exit(0);
} else {
  console.log(`${failures} of ${checks} checks FAILED`);
  process.exit(1);
}

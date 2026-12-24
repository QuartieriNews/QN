#!/usr/bin/env node
/**
 * Executable acceptance for code-nodes/session-boundary.js: the boundary of the open sitting
 * (tools/sources-study/report2/SPECIFICA_NOMI_E_TERRITORIO.md, section 2; DEC-036, point 5;
 * docs/pilota/WORKSTREAM_A.md, section 5, «Il confine»): one case for each reading. Cases
 * T-A3-09…T-A3-12, T-A3-15 and T-A3-23 of WORKSTREAM_A.md, section 6. The n8n adapter is evaluated from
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
  const acts1 = ['cedo la parola al consigliere', 'ha facoltà di parlare', 'passiamo alla votazione', 'favorevoli dieci contrari due', 'il verbale è approvato', 'la proposta è approvata', 'diamo il benvenuto al nostro ospite', 'passiamo al secondo punto'];
  check('T-A3-10 the acts of an open sitting that resume it, the passage to a point of the agenda among them (DEC-052, 2A)', acts1.map((p) => at([100, p], [200, VOTE])), acts1.map(() => 2));
  const not = ["segretario proceda con l'appello", 'prego consigliera Inventata', 'nomino scrutatori', 'diamo il benvenuto a tutti', 'do la parola al segretario', 'osserviamo un minuto di silenzio'];
  check('T-A3-10 the roll, a courtesy and the scrutineers do not', not.map((p) => [at([100, p], [200, p]), at([100, p], [200, VOTE])]), not.map(() => [1, 1]));
  const after = (phrase, start) => [open(run([[100, FLOOR], [120, phrase]], start, 200)).length, listen(run([[100, FLOOR], [120, phrase]], start, 200))[0]];
  check('T-A3-10 what cannot resume cannot prove a resumption either: the scrutineers prove an opening alone; the agenda proves both', ['passiamo al secondo punto', 'nomino scrutatori', 'prego consigliera Inventata', VOTE, 'dichiaro chiusa la seduta'].map((p) => [after(p, 'sospesa'), after(p)[0]]),
    [[[1, '01:40 ripresa desunta'], 1], [[0, '01:40 ripresa possibile'], 1], [[0, '01:40 ripresa possibile'], 0], [[1, '01:40 ripresa desunta'], 1], [[1, '01:40 ripresa desunta'], 1]]);
  check('T-A3-10 a guest welcomed proves nothing: only the first of two', open(run([OPENING, [30, 'sospendo la seduta'], [100, FLOOR], [120, 'diamo il benvenuto al nostro ospite']], null, 300)).length, 1);
  // DEC-052, 2A: who says «passiamo al punto» is not known, so its minute is listened to, first act or second
  const POINT = 'passiamo al secondo punto';
  const resumed = (first, second, start = 'sospesa') => { const b = run([[100, first], ...talk(110, 200), [200, second], ...talk(210, 300)], start, 300); return [open(b), b.da_ascoltare.map((x) => [x.minuto, x.motivo]).slice(0, -1), b.atti[0].forma]; };
  const passage = (say) => `ripresa desunta: ${say} è il passaggio a un punto dell'ordine del giorno, e non si sa chi parla`;
  check('T-A3-10 the passage to a point resumes, from its minute, and somebody listens to it', resumed(POINT, VOTE), [[[100, 300]], [['01:40', passage('il primo atto')]], 'ordine del giorno']);
  check('T-A3-10 it proves a resumption, and somebody listens to both minutes', resumed(FLOOR, POINT), [[[100, 300]], [['01:40', 'ripresa desunta'], ['03:20', passage('l\'atto che la prova')]], 'parola data']);
  check('T-A3-10 two passages: both minutes', resumed(POINT, 'procediamo con la proposta successiva')[1].map((x) => x[0]), ['01:40', '03:20']);
  check('T-A3-10 without one the list is as before; an opening too', [resumed(FLOOR, VOTE)[1], resumed(POINT, VOTE, null)[1], resumed(FLOOR, POINT, null)[1]], [[['01:40', 'ripresa desunta']], [['01:40', 'apertura desunta']], [['01:40', 'apertura desunta']]]);
  check('T-A3-10 a proposal handed over is no passage to it', ['passiamo la proposta agli uffici', 'passiamo questa mozione alla segreteria', 'passiamo alla mozione successiva', 'proseguiamo con le interrogazioni'].map((p) => at([100, p], [200, VOTE])), [1, 1, 2, 2]);
  check('T-A3-10 a word before it changes neither', ['passiamo ora la proposta agli uffici', 'passiamo poi subito questa mozione alla segreteria', 'passiamo quella proposta agli uffici', 'passiamo direttamente quell’interrogazione all’assessore', 'passiamo ora alla proposta successiva', 'procediamo quindi con quella mozione', 'passiamo subito al punto tre'].map((p) => at([100, p], [200, VOTE])), [1, 1, 1, 1, 2, 2, 2]);
  check('T-A3-10 nor do the others of the list', ['adesso', 'allora', 'dunque', 'anche', 'pure', 'invece'].map((w) => ['la proposta agli uffici', 'alla proposta successiva'].map((p) => at([100, `passiamo ${w} ${p}`], [200, VOTE]))), Array(6).fill([1, 2]));
  check('T-A3-10 one passage alone resumes nothing, and somebody listens', [open(run([[100, POINT]], 'sospesa', 150)), listen(run([[100, POINT]], 'sospesa', 150))], [[], ['01:40 ripresa possibile']]);
  check('T-A3-10 nor does one said for later, asked or told, nor any after a closure, a secret sitting or within the minute', [['Al rientro passiamo al punto tre.', 'sospesa'], ['Quando passiamo al punto tre?', 'sospesa'], ['Il presidente disse passiamo al punto tre.', 'sospesa'], [POINT, 'segreta']].map(([p, s]) => open(run([[100, p], [200, VOTE]], s, 250)).length)
    .concat(['La seduta è chiusa.', 'passiamo in seduta segreta'].map((x) => open(run([OPENING, [30, x], [200, POINT], [250, VOTE]], null, 300)).length), at([30 + m.AGAIN_S - 5, POINT], [100, VOTE])), [0, 0, 0, 0, 1, 1, 1]);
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

console.log('T-A3-23 — what a person heard, and the boundary made again from there');
{
  const VOTE = 'pongo in votazione il documento';
  // a title read aloud, that asks to suspend something else: the program takes it for a break
  const parts = [OPENING, ...talk(20, 100), [100, 'mozione che chiede di sospendere la tariffa inventata'], ...talk(120, 400), [400, VOTE], ...talk(420, 600), [600, 'la seduta è chiusa'], [610, 'FUORI']];
  const mark = (minuto, risposta, sentito, more) => Object.assign({ minuto, risposta, sentito, chi: 'owner', quando: '2026-12-24T08:15:00Z' }, more);
  const cut = (marks, x = parts, dur = 620, start = null) => m.boundary(words(x), start, dur, marks);
  const left = (b) => b.da_ascoltare.map((x) => `${x.minuto} ${x.motivo.split(':')[0]}`);
  const TITLE = mark('01:42', 'IN CORSO', 'titolo di un atto');
  const before = cut();
  check('T-A3-23 without anybody listening the sitting stops at the title, and the minute is asked', [open(before), left(before), 'ascolto' in before], [[[10, 102], [400, 604]], ['01:42 pausa chiesta o proposta', '06:40 ripresa desunta'], false]);
  const b = cut([TITLE]);
  check('T-A3-23 «the title of an act, and the sitting goes on»: what follows is in, and that minute is asked no more', [open(b), left(b), b.atti.map((a) => a.atto)], [[[10, 604]], [], ['apertura', 'chiusura']]);
  check('T-A3-23 the file says what was heard, who heard it by role, when, and what the program had done', [b.ascolto, b.programma], [[{ minuto: '01:42', risposta: 'IN CORSO', sentito: 'titolo di un atto', quanto: 'minuto', chi: 'owner', quando: '2026-12-24T08:15:00Z', motivo: before.da_ascoltare[0].motivo, come_il_programma: false }], before.aperta]);
  check('T-A3-23 the same minute, heard as a break: out as before, now without a doubt', [cut([mark('01:42', 'FERMA', 'pausa')])].map((x) => [open(x), left(x), x.atti[1].dubbio, x.ascolto[0].come_il_programma]), [[[[10, 102], [400, 604]], ['06:40 ripresa desunta'], false, true]]);
  // that minute and no other
  const two = [OPENING, [100, 'mozione che chiede di sospendere la tariffa inventata'], ...talk(120, 200), [200, VOTE], [230, 'chiedo una sospensione'], ...talk(240, 300)];
  const one = cut([TITLE], two, 300);
  check('T-A3-23 it holds for that minute alone: the next doubt is still asked', [open(one), left(one)], [[[10, 230]], ['03:50 pausa chiesta o proposta']]);
  check('T-A3-23 nor does a request that was a title make a short silence after it a break', [[], [mark('01:42', 'IN CORSO', 'titolo di un atto')]].map((x) => open(cut(x, [OPENING, ...talk(20, 100), [100, 'mozione che chiede di sospendere la tariffa inventata'], [100 + 8 + m.SILENCE_ASKED_S + 5, 'parole'], [150, VOTE], [170, 'parole']], 175))), [[[10, 102]], [[10, 175]]]);
  // a resumption nobody declares: heard, it is one; heard that it is not, it is none
  const back = [OPENING, [30, 'la seduta è sospesa'], [100, 'la parola alla consigliera Inventata'], ...talk(110, 200), [200, VOTE], ...talk(210, 300)];
  const yes = cut([mark('01:40', 'IN CORSO', 'ripresa')], back, 300);
  check('T-A3-23 an inferred resumption that is heard is one, at the same second', [open(cut([], back, 300)), open(yes), left(yes), yes.atti[2]], [[[10, 30], [100, 300]], [[10, 30], [100, 300]], ['05:00 la registrazione finisce a seduta aperta'],
    { atto: 'ripresa', s: 100, minuto: '01:40', forma: 'ascolto: ripresa', desunto: false, dubbio: false, motivo: null, ascolto: true }]);
  const no = cut([mark('01:40', 'FERMA', 'altro')], back, 300);
  check('T-A3-23 heard that it is not, the sitting stays out, and the act after it waits for its own proof', [open(no), left(no)], [[[10, 30]], ['03:20 ripresa possibile']]);
  check('T-A3-23 one possible act, heard, opens alone; a person also opens again after a closure', [cut([mark('01:40', 'IN CORSO', 'ripresa')], [[100, 'la parola alla consigliera Inventata'], ...talk(110, 150)], 150), cut([mark('01:40', 'IN CORSO', 'ripresa')], [OPENING, [30, 'la seduta è chiusa'], ...talk(100, 150)], 150)].map((x) => [open(x), x.atti.pop().atto]), [[[[100, 150]], 'apertura'], [[[10, 34], [100, 150]], 'ripresa']]);
  check('T-A3-23 a break the program never heard', open(cut([mark('02:00', 'FERMA', 'pausa'), mark('02:40', 'IN CORSO', 'ripresa')], [OPENING, ...talk(20, 300)], 300)), [[10, 120], [160, 300]]);
  check('T-A3-23 heard as stopped between two acts, the first does not resume it with the second', [[], [mark('03:20', 'FERMA', 'altro')]].map((x) => { const c = cut(x, [OPENING, [30, 'la seduta è sospesa'], [180, 'la parola alla consigliera Inventata'], ...talk(190, 220), [220, VOTE], [240, 'parole']], 250); return [open(c).length, left(c)]; }),
    [[2, ['03:00 ripresa desunta', '04:10 la registrazione finisce a seduta aperta']], [1, ['03:00 ripresa possibile', '03:40 ripresa possibile']]]);
  // a closure that acts after it make doubtful: heard, it is a closure, and only a declared act reopens
  const shut = [OPENING, [30, 'la seduta è chiusa'], ...talk(40, 400), [400, VOTE], [450, 'la parola alla consigliera Inventata'], [470, VOTE], [500, 'parole']];
  check('T-A3-23 a closure that later acts make doubtful, heard as one, stays a closure', [[], [mark('00:30', 'FERMA', 'altro')]].map((x) => { const c = cut(x, shut, 510); return [open(c), left(c), c.stato_finale, c.atti[1].atto, c.atti[1].dubbio]; }),
    [[[[10, 34]], ['00:30 chiusura contraddetta da atti della seduta sentiti dopo'], 'chiusa', 'chiusura', true], [[[10, 34]], [], 'chiusa', 'chiusura', false]]);
  check('T-A3-23 it is counted as the program had it; heard as no closure, the sitting goes on', [cut([mark('00:30', 'FERMA', 'altro')], shut, 510).ascolto[0].come_il_programma, open(cut([mark('00:30', 'IN CORSO', 'altro')], shut, 510)), cut([mark('00:30', 'IN CORSO', 'altro')], shut, 510).ascolto[0].come_il_programma], [true, [[10, 510]], false]);
  check('T-A3-23 a closure heard while the sitting is suspended closes it, and acts after it do not reopen it', [[], [mark('01:40', 'FERMA', 'altro')]].map((x) => { const c = cut(x, [OPENING, [30, 'la seduta è sospesa'], [100, 'la seduta è chiusa'], [200, VOTE], [260, 'la parola alla consigliera Inventata'], [280, 'parole']], 290); return [open(c), c.stato_finale]; }), [[[[10, 30]], 'chiusa'], [[[10, 30]], 'chiusa']]);
  const hidden = [OPENING, [30, 'passiamo in seduta segreta'], ...talk(40, 200), [200, VOTE], [260, 'la parola alla consigliera Inventata'], [280, 'parole']];
  check('T-A3-23 a secret sitting heard as a stop is still secret: acts do not reopen it', [[], [mark('00:31', 'FERMA', 'altro')]].map((x) => { const c = cut(x, hidden, 290); return [open(c), c.stato_finale]; }).concat([[[], cut([mark('00:41', 'FERMA', 'altro')], [OPENING, [30, 'la seduta è sospesa'], [40, 'passiamo in seduta segreta'], ...talk(50, 200), [200, VOTE], [260, 'la parola alla consigliera Inventata']], 280).stato_finale]]), [[[[10, 31]], 'segreta'], [[[10, 31]], 'segreta'], [[], 'segreta']]);
  check('T-A3-23 and it stays secret when a person hears it stopped at another minute', cut([mark('02:00', 'FERMA', 'altro')], hidden, 290).stato_finale, 'segreta');
  // nobody declares it, then a silence; a person hears it resume; a declared resumption later takes away only what was a guess
  const later = [[10, VOTE], [30, 'la parola alla consigliera Inventata'], [40, 'parole'], [300, 'parole'], ...talk(320, 400), [400, VOTE], ...talk(420, 500), [500, 'dichiaro aperta la seduta'], [520, 'parole']];
  check('T-A3-23 what a person heard is not taken away by an opening declared later', [cut([], later, 525), cut([mark('05:00', 'IN CORSO', 'ripresa')], later, 525)].map((c) => open(c).some(([a]) => a === 300)), [false, true]);
  check('T-A3-23 the second is the one of the word, and what is compared is that', cut([mark('01:40', 'IN CORSO', 'ripresa')], [OPENING, [30, 'la seduta è sospesa'], [100.6, 'la parola alla consigliera Inventata'], ...talk(110, 200), [200, VOTE], [210, 'parole']], 220).ascolto[0].come_il_programma, true);
  // the answers on a stretch: long without an act, and the end
  const long = [OPENING, ...talk(20, 1400), [1400, VOTE], [1410, 'parole']];
  const asked = cut([], long, 1420).da_ascoltare;
  check('T-A3-23 a stretch is asked with its end', asked.map((x) => [x.minuto, x.fino, x.motivo.replace(/^\d+/, 'N')]), [['00:10', '23:20', 'N minuti aperti senza un atto della seduta'], ['23:40', '23:40', 'la registrazione finisce a seduta aperta']]);
  const all = (risposta, fino) => mark('00:10', risposta, risposta === 'FERMA' ? 'pausa' : 'altro', { quanto: 'tratto', fino });
  const END = mark('23:40', 'IN CORSO', 'altro', { quanto: 'tratto', fino: '23:40' });
  check('T-A3-23 heard whole and going on, it is asked no more; heard up to a minute before, it is', [[all('IN CORSO', '23:20'), END], [all('IN CORSO', '20:00'), END]].map((x) => left(cut(x, long, 1420))), [[], ['00:10 23 minuti aperti senza un atto della seduta']]);
  check('T-A3-23 a stretch that goes on is as the program had it, one that stops is not', [all('IN CORSO', '23:20'), all('FERMA', '23:20')].map((x) => cut([x, END], long, 1420).ascolto.map((a) => a.come_il_programma)), [[true, true], [false, true]]);
  check('T-A3-23 heard that it stops, it waits for the minute; with the minute it is settled', [[all('FERMA', '23:20'), END], [all('FERMA', '23:20'), END, mark('05:00', 'FERMA', 'pausa'), mark('06:00', 'IN CORSO', 'ripresa')]].map((x) => { const c = cut(x, long, 1420); return [open(c), left(c)]; }),
    [[[[10, 1420]], ['00:10 23 minuti aperti senza un atto della seduta']], [[[10, 300], [360, 1420]], ['06:00 17 minuti aperti senza un atto della seduta']]]);
  check('T-A3-23 a minute heard inside a stretch cuts it in two, and each part is asked if it is long', [['12:00', 'IN CORSO'], ['20:00', 'IN CORSO']].map(([x, y]) => left(cut([mark(x, y, 'altro'), END], long, 1420))), [[], ['00:10 20 minuti aperti senza un atto della seduta']]);
  const ends = [OPENING, ...talk(20, 1200), [1200, 'la seduta è sospesa']];
  check('T-A3-23 heard that it stops, and the program knows only where it ends: it still waits for the minute', left(cut([mark('00:10', 'FERMA', 'pausa', { quanto: 'tratto', fino: '20:00' })], ends, 1210)), ['00:10 20 minuti aperti senza un atto della seduta']);
  check('T-A3-23 the minute that stops it late in the stretch settles it', left(cut([all('FERMA', '23:20'), END, mark('18:00', 'FERMA', 'pausa'), mark('19:00', 'IN CORSO', 'ripresa')], long, 1420)), []);
  const again = [OPENING, [30, 'la seduta è chiusa'], [100, 'dichiaro aperta la seduta'], ...talk(110, 1300), [1300, VOTE], [1310, 'la seduta è chiusa']];
  check('T-A3-23 a minute and the stretch that begins there have each its own answer and its own reason', [left(cut([], again, 1320)), cut([mark('01:40', 'IN CORSO', 'ripresa'), mark('01:40', 'IN CORSO', 'altro', { quanto: 'tratto', fino: '21:40' })], again, 1320)].map((x) => (x.ascolto ? [left(x), x.ascolto.map((a) => [a.quanto, a.motivo, a.come_il_programma])] : x)),
    [['01:40 riapertura dopo una chiusura', '01:40 20 minuti aperti senza un atto della seduta'], [[], [['minuto', 'riapertura dopo una chiusura', true], ['tratto', '20 minuti aperti senza un atto della seduta', true]]]]);
  check('T-A3-23 that a stretch was heard says nothing of a break inside it that nobody marked', left(cut([mark('20:00', 'FERMA', 'pausa')], long, 1420)).slice(0, 1), ['00:10 20 minuti aperti senza un atto della seduta']);
  // a recording heard from beginning to end: the person alone says where it is open
  const whole = cut([mark('00:00', 'FERMA', 'altro', { quanto: 'intero' }), mark('00:12', 'IN CORSO', 'ripresa'), mark('01:30', 'FERMA', 'pausa'), mark('02:00', 'IN CORSO', 'ripresa'), mark('10:05', 'FERMA', 'pausa')], parts);
  check('T-A3-23 heard whole, the acts of the program count no more: the stretches are those of the person', [open(whole), left(whole), whole.atti.every((a) => a.ascolto), open({ aperta: whole.programma })], [[[12, 90], [120, 605]], [], true, [[10, 102], [400, 604]]]);
  const quiet = [OPENING, [20, 'parole'], [900, 'parole'], [1700, 'parole']];
  check('T-A3-23 heard whole, a silence ends nothing and a long stretch is not asked', [cut([], quiet, 1705), cut([mark('00:00', 'IN CORSO', 'altro', { quanto: 'intero' }), mark('00:10', 'IN CORSO', 'ripresa')], quiet, 1705)].map((c) => [open(c), left(c)]), [[[[10, 21]], []], [[[10, 1705]], []]]);
  check('T-A3-23 heard whole, but the marks do not end as the answer says: it stops', [['IN CORSO', []], ['FERMA', [mark('00:12', 'IN CORSO', 'ripresa')]], ['IN CORSO', [mark('00:12', 'IN CORSO', 'ripresa')]]].map(([risposta, more]) => { try { return cut([mark('00:00', risposta, 'altro', { quanto: 'intero' }), ...more]).stato_finale; } catch (e) { return e.message; } }),
    ['ascolto_incompleto: tutta la registrazione', 'ascolto_incompleto: tutta la registrazione', 'aperta']);
  // a silence is of all its minutes: what a person heard in one of them holds for it
  const gap = [[0, 'dichiaro aperta la seduta'], [200, 'parole parole'], ...talk(220, 300)];
  const hush = (...x) => { const c = cut(x, gap, 300); return [open(c), c.atti.map((a) => a.atto)]; };
  check('T-A3-23 a silence stops the sitting; heard going on where it begins, or inside it, it does not, and what is said after it is in', [hush(), ...['00:04', '00:05', '03:19'].map((x) => hush(mark(x, 'IN CORSO', 'altro'))), hush(mark('00:04', 'IN CORSO', 'ripresa')), hush(mark('00:03', 'IN CORSO', 'altro'))],
    [[[[0, 4]], ['apertura', 'sospensione']], ...Array(4).fill([[[0, 300]], ['apertura']]), [[[0, 4]], ['apertura', 'sospensione']]]);
  check('T-A3-23 heard resuming inside it, or going on only after it, it had stopped', [mark('02:00', 'IN CORSO', 'ripresa'), mark('02:00', 'IN CORSO', 'appello e inizio'), mark('03:20', 'IN CORSO', 'altro')].map((x) => hush(x)[0]), [[[0, 4], [120, 300]], [[0, 4], [120, 300]], [[0, 4], [200, 300]]]);
  check('T-A3-23 heard as stopped where it begins or inside it, what follows stays out; both answers in it hold each for its minute', [hush(mark('00:04', 'FERMA', 'pausa')), hush(mark('02:00', 'FERMA', 'altro')), hush(mark('01:00', 'IN CORSO', 'altro'), mark('02:00', 'FERMA', 'pausa')), hush(mark('01:00', 'FERMA', 'pausa'), mark('02:00', 'IN CORSO', 'altro'))].map((x) => x[0]), [[[0, 4]], [[0, 4]], [[0, 120]], [[0, 60], [120, 300]]]);
  check('T-A3-23 so a stretch that goes on, when it has some of the silence in it; one that begins after it is open from there', [['00:04', '04:00'], ['02:00', '04:00'], ['00:00', '00:05'], ['00:00', '00:04'], ['03:20', '04:00']].map(([x, fino]) => hush(mark(x, 'IN CORSO', 'altro', { quanto: 'tratto', fino }))[0]).concat([hush(mark('00:04', 'FERMA', 'altro', { quanto: 'tratto', fino: '04:00' }))[0]]), [[[0, 300]], [[0, 300]], [[0, 300]], [[0, 4]], [[0, 4], [200, 300]], [[0, 4]]]);
  check('T-A3-23 the measure knows the program had stopped there, and one silence heard says nothing of the next', [cut([mark('00:04', 'IN CORSO', 'altro')], gap, 300).ascolto[0].come_il_programma, cut([mark('00:04', 'FERMA', 'pausa')], gap, 300).ascolto[0].come_il_programma, open(cut([mark('00:04', 'IN CORSO', 'altro')], [...gap, [500, 'parole']], 505))], [false, true, [[0, 282]]]);
  const inside = (risposta) => { const c = cut([mark('00:04', risposta, 'altro')], [[0.3, 'dichiaro aperta la seduta'], [200, 'parole parole']], 202); return [open(c), c.ascolto[0].come_il_programma]; };
  check('T-A3-23 a mark where the silence begins is at its second, not at the whole one before', [inside('IN CORSO'), inside('FERMA')], [[[[0.3, 202]], false], [[[0.3, 4.3]], true]]);
  const askedFor = [OPENING, ...talk(20, 100), [100, 'chiedo una sospensione'], [120, 'parole'], [170, 'dichiaro ripresa la seduta'], [215, 'parole'], [230, 'parole']];
  check('T-A3-23 a shorter silence after a request is one too', [[], [mark('02:54', 'IN CORSO', 'altro')]].map((x) => open(cut(x, askedFor, 235))), [[[10, 100], [170, 174]], [[10, 100], [170, 235]]]);
  // a mark that cannot be used stops it, and says only its place
  const why = (...x) => { try { cut(x); return null; } catch (e) { return e.message; } };
  check('T-A3-23 a mark out of form stops it: no minute, another answer, another word, a name in place of a role, no day, a break that goes on', [mark('1', 'FERMA', 'pausa'), mark('01:42', 'sì', 'altro'), mark('01:42', 'FERMA', 'MARCA'), mark('01:42', 'FERMA', 'pausa', { chi: 'MARCA' }), mark('01:42', 'FERMA', 'pausa', { quando: 'ieri' }), mark('01:42', 'IN CORSO', 'pausa'), mark('01:42', 'FERMA', 'ripresa'), mark('01:42', 'FERMA', 'pausa', { quanto: 'MARCA' }), mark('01:42', 'FERMA', 'pausa', { quanto: 'tratto' }), mark('01:42', 'FERMA', 'appello e inizio'), null].map((x) => why(x)), Array(11).fill('ascolto_non_valido: numero 1'));
  check('T-A3-23 so does one past the end of the recording', [why(TITLE, mark('10:21', 'FERMA', 'pausa')), why(mark('10:20', 'FERMA', 'pausa'))], ['ascolto_non_valido: numero 2', null]);
  check('T-A3-23 two answers for one minute stop it; the same one twice is one', [why(TITLE, mark('01:42', 'FERMA', 'pausa')), open(cut([TITLE, TITLE])), cut([TITLE, TITLE]).ascolto.length], ['ascolto_doppio: 01:42', [[10, 604]], 1]);
  check('T-A3-23 when it was heard is a moment in UTC: a name with a number after it is none', ['Nome Cognome 3', 'ieri', '2026-12-24', '2026-12-24T08:15:00', '2026-12-24T08:15:00+01:00', '2026-13-24T08:15:00Z', undefined, '2026-12-24T08:15:00.000Z', '2026-12-24T08:15Z'].map((quando) => why(mark('01:42', 'FERMA', 'pausa', { quando }))), [...Array(7).fill('ascolto_non_valido: numero 1'), null, null]);
  check('T-A3-23 «5:00» is «05:00»: the same mark, and two answers for it are two', [cut([mark('1:42', 'IN CORSO', 'titolo di un atto')]).ascolto[0].minuto, open(cut([mark('1:42', 'IN CORSO', 'titolo di un atto')])), why(mark('1:42', 'IN CORSO', 'altro'), mark('01:42', 'FERMA', 'altro')), cut([mark('0:10', 'IN CORSO', 'altro', { quanto: 'tratto', fino: '6:40' })]).ascolto[0].fino], ['01:42', [[10, 604]], 'ascolto_doppio: 01:42', '06:40']);
  const goes = mark('02:00', 'IN CORSO', 'altro', { quanto: 'tratto', fino: '05:00' });
  check('T-A3-23 a stop inside a stretch that goes on stops it; at its end, before it, or in one that stops, it does not', [[goes, '03:00'], [goes, '02:00'], [goes, '05:00'], [goes, '01:59'], [Object.assign({}, goes, { risposta: 'FERMA' }), '03:00']].map(([x, at_]) => why(x, mark(at_, 'FERMA', 'pausa'))).concat(why(Object.assign({}, goes, { minuto: '00:00' }), mark('00:00', 'FERMA', 'altro', { quanto: 'intero' }))), ['ascolto_contraddetto: 03:00', 'ascolto_contraddetto: 02:00', null, null, null, null]);
  check('T-A3-23 the roll and the start of the sitting: an opening, also when the part before ended in a break; a resumption stays one', [['appello e inizio', null], ['appello e inizio', 'sospesa'], ['ripresa', 'sospesa']].map(([sentito, start]) => { const c = cut([mark('01:40', 'IN CORSO', sentito)], [[90, 'FUORI'], [100, 'appello nominale'], ...talk(110, 200)], 200, start); return [open(c), c.atti[0].atto, c.atti[0].ascolto, c.stato_iniziale]; }), [[[[100, 200]], 'apertura', true, 'mai_aperta'], [[[100, 200]], 'apertura', true, 'sospesa'], [[[100, 200]], 'ripresa', true, 'sospesa']]);
  // no act of the program takes away what a person heard
  const guess = (then, ...marks) => { const c = cut(marks, [[10, 'passiamo al secondo punto'], [30, VOTE], ...talk(40, 100), then, ...talk(110, 200)], 200); return open(c); };
  const RESUMED = [100, 'dichiaro ripresa la seduta'];
  check('T-A3-23 an inferred opening that a declared act withdraws: the stretch a person heard go on stays, one they heard resume stays from there', [guess(RESUMED), guess(RESUMED, mark('01:00', 'IN CORSO', 'altro')), guess(RESUMED, mark('01:00', 'IN CORSO', 'ripresa')), guess(RESUMED, mark('00:40', 'IN CORSO', 'altro', { quanto: 'tratto', fino: '01:20' }))],
    [[[100, 200]], [[10, 61], [100, 200]], [[60, 61], [100, 200]], [[10, 80], [100, 200]]]);
  check('T-A3-23 heard stopped, it is withdrawn all the same, but for a break, or a suspension the program heard too', [guess(RESUMED, mark('01:00', 'FERMA', 'altro')), guess(RESUMED, mark('01:00', 'FERMA', 'pausa')), guess([70, 'la seduta è sospesa'], mark('01:10', 'FERMA', 'altro'))], [[[100, 200]], [[10, 60], [100, 200]], [[10, 70]]]);
  check('T-A3-23 the program heard the opening and so did a person: what was inferred before is withdrawn as without them', [guess(RESUMED, mark('01:40', 'IN CORSO', 'ripresa')), guess(RESUMED, mark('01:40', 'IN CORSO', 'altro'))], [[[100, 200]], [[10, 200]]]);
  const twice = [[10, 'passiamo al secondo punto'], [30, VOTE], [34, 'parole'], [200, 'passiamo al terzo punto'], [220, VOTE], ...talk(230, 280), [300, 'dichiaro ripresa la seduta'], [310, 'parole']];
  check('T-A3-23 of two inferred stretches only the one a person heard stays', [[], [mark('04:10', 'IN CORSO', 'altro')], [mark('00:34', 'IN CORSO', 'altro')]].map((x) => open(cut(x, twice, 320))), [[[300, 320]], [[200, 251], [300, 320]], [[10, 35], [300, 320]]]);
  const waits = [[10, 'passiamo al secondo punto'], ...talk(20, 60), [60, 'la seduta è chiusa'], [70, 'FUORI']];
  check('T-A3-23 the act that waits is proved by the closure, also when a person hears it, and by the sitting heard going on; heard resuming, it had stopped', [[], [mark('01:00', 'FERMA', 'altro')], [mark('00:40', 'IN CORSO', 'altro')], [mark('00:40', 'IN CORSO', 'ripresa')]].map((x) => open(cut(x, waits, 80))), [[[10, 64]], [[10, 64]], [[10, 64]], [[40, 64]]]);
  check('T-A3-23 in a stretch that goes on nothing stops it; its end is not a stop', [['00:20', '02:00'], ['00:20', '01:40']].map(([x, fino]) => open(cut([mark(x, 'IN CORSO', 'altro', { quanto: 'tratto', fino })], [OPENING, ...talk(20, 100), [100, 'la seduta è sospesa'], ...talk(110, 200)], 200))), [[[10, 200]], [[10, 100]]]);
  check('T-A3-23 two stretches heard from one minute count both', open(cut([mark('00:10', 'IN CORSO', 'altro', { quanto: 'tratto', fino: '00:30' }), mark('00:10', 'IN CORSO', 'altro', { quanto: 'tratto', fino: '02:00' })], [OPENING, [100, 'la seduta è sospesa'], [150, 'parole']], 160)), [[10, 160]]);
  check('T-A3-23 a mark holds for all the words of the act heard there, never for the silence it is in', [cut([mark('00:50', 'IN CORSO', 'altro')], [OPENING, [50, 'la seduta è chiusa'], ...talk(60, 100), RESUMED, [110, 'parole']], 120), cut([mark('00:14', 'IN CORSO', 'altro')], [OPENING, [200, 'dichiaro ripresa la seduta'], [210, 'parole']], 220)].map(open), [[[10, 54], [100, 120]], [[10, 15], [200, 220]]]);
  check('T-A3-23 a closure the program and a person heard makes sure what was inferred before it', guess([70, 'la seduta è chiusa'], mark('01:10', 'FERMA', 'altro')), [[10, 74]]);
  const reopened = (stop) => [[], [mark('01:00', 'FERMA', 'altro')]].map((x) => open(cut(x, [[10, 'passiamo al secondo punto'], [30, VOTE], ...talk(40, 60), [stop.startsWith('dopo') ? 58 : 60, stop], [100, 'dichiaro aperta la seduta'], [110, 'parole']], 120)));
  check('T-A3-23 so when it is opened again later, also after a suspension declared; not after one only spoken of', ['la seduta è chiusa', 'la seduta è sospesa', 'dopo la sospensione della seduta'].map(reopened), [[[[10, 64], [100, 120]], [[10, 64], [100, 120]]], [[[10, 60], [100, 120]], [[10, 60], [100, 120]]], [[[100, 120]], [[100, 120]]]]);
  check('T-A3-23 heard at a word of an act, all of the act stays; a stretch is asked up to where a person began to hear it', [open(cut([mark('00:31', 'IN CORSO', 'altro')], [OPENING, [30, VOTE], ...talk(40, 100), RESUMED, [110, 'parole']], 120)), left(cut([mark('16:40', 'IN CORSO', 'altro', { quanto: 'tratto', fino: '21:40' })], [OPENING, ...talk(20, 1300), [1300, 'la seduta è chiusa']], 1310))], [[[10, 33], [100, 120]], ['00:10 17 minuti aperti senza un atto della seduta']]);
  check('T-A3-23 that it goes on at the end opens nothing that had stopped', open(cut([mark('02:00', 'IN CORSO', 'altro', { quanto: 'tratto', fino: '02:00' })], [OPENING, [60, 'la seduta è sospesa'], ...talk(70, 119)], 120.4)), [[10, 60]]);
  check('T-A3-23 an act in a stretch that goes on proves it all the same', left(cut([mark('00:20', 'IN CORSO', 'altro', { quanto: 'tratto', fino: '10:00' })], [OPENING, ...talk(20, 500), [500, VOTE], ...talk(520, 1300), [1300, 'la seduta è chiusa']], 1310)), []);
  check('T-A3-23 heard going on, it stays up to there also when a suspension is only spoken of later', open(cut([mark('00:30', 'IN CORSO', 'altro')], [OPENING, ...talk(20, 60), [60, 'dopo la sospensione della seduta'], [70, 'parole']], 80)), [[10, 31]]);
  check('T-A3-23 heard open again while the words that close it are said, no second is there twice', open(cut([mark('00:50', 'FERMA', 'altro'), mark('00:52', 'IN CORSO', 'ripresa')], [OPENING, [50, 'la seduta è chiusa'], ...talk(60, 100)], 100)), [[10, 54], [54, 100]]);
  const inferred = [[10, 'passiamo al secondo punto'], [30, VOTE], ...talk(40, 60)];
  const LATER = [[90, 'la seduta è sospesa'], [130, 'dichiaro aperta la seduta'], [140, 'parole']];
  check('T-A3-23 heard stopped before a suspension declared, what was inferred stays up to there; without anybody, a doubtful stop before it proves nothing', [open(cut([mark('01:00', 'FERMA', 'altro')], [...inferred, ...LATER], 150)), open(cut([], [...inferred, [60, 'dopo la sospensione della seduta'], ...LATER], 150))], [[[10, 60], [130, 150]], [[130, 150]]]);
  check('T-A3-23 the second of a stretch is the one of its word', cut([mark('00:10', 'IN CORSO', 'altro', { quanto: 'tratto', fino: '01:00' })], [[10.6, 'dichiaro aperta la seduta'], ...talk(20, 100)], 110).ascolto[0].come_il_programma, true);
  check('T-A3-23 so its end; and that it does not go on at the end is as the program had it when it had stopped', [[60.6, '01:00', '01:40'], [60, '02:00', '02:00'], [130, '02:00', '02:00']].map(([stop, x, fino]) => cut([mark(x, 'FERMA', 'altro', { quanto: 'tratto', fino })], [OPENING, [stop, 'la seduta è sospesa'], [stop + 5, 'parole']], 140).ascolto[0].come_il_programma), [true, true, false]);
  check('T-A3-23 a resumption only hinted at withdraws nothing that was inferred', open(cut([], [...inferred, [90, 'rieccoci'], [100, 'parole']], 110)), [[10, 33], [90, 110]]);
  // a mark is at a whole second, and the first word after a silence is not
  const tenths = [[0, 'dichiaro aperta la seduta'], [60, VOTE], ...talk(64, 90), [250.6, 'dichiaro ripresa la seduta'], [260, 'parole']];
  check('T-A3-23 heard going on from the first word after a silence, the silence stays, and what is said before it too', [250, 250.6].map((x) => open(cut([mark('04:10', 'IN CORSO', 'altro', { quanto: 'tratto', fino: '04:20' })], tenths.map(([at, y]) => [at === 250.6 ? x : at, y]), 300))), [[[0, 66], [250, 300]], [[0, 66], [250.6, 300]]]);
  // the measure looks at every part of a stretch
  const same = (x, risposta, minuto, fino) => cut([mark('03:20', 'IN CORSO', 'ripresa'), mark(minuto, risposta, 'altro', { quanto: 'tratto', fino })], x, 1420).ascolto[1].come_il_programma;
  const far = [OPENING, ...talk(20, 100), [100, 'la seduta è sospesa'], ...talk(110, 1400), [1400, VOTE]];
  check('T-A3-23 a stretch is as the program had it when the program had the same in all of it', [['IN CORSO', '03:20', '23:20'], ['IN CORSO', '00:20', '01:30'], ['IN CORSO', '00:20', '02:00'], ['FERMA', '00:20', '02:00'], ['FERMA', '01:40', '23:20'], ['FERMA', '00:20', '01:30']].map((x) => same(far, ...x)), [false, true, false, false, true, false]);
  check('T-A3-15 a note goes nowhere', /MARCA/.test(JSON.stringify(cut([Object.assign({ nota: 'MARCA' }, TITLE)]))), false);
}

console.log('T-A3-23 — short sittings with one mark or two, one in so many of all there are, against plain rules');
{
  const ACTS = { apre: 'dichiaro aperta la seduta', riprende: 'dichiaro ripresa la seduta', sospesa: 'la seduta è sospesa', chiusa: 'la seduta è chiusa', punto: 'passiamo al secondo punto', voto: 'pongo in votazione il documento', chiede: 'chiedo una pausa', silenzio: null, niente: 'parole parole' };
  const STARTS = ['apre', 'riprende'];
  const secs = (mark) => { const [a, b] = mark.split(':').map(Number); return a * 60 + b; };
  /** The words of a few acts, forty seconds each, and where each begins; a silence, from the last word on. */
  const sitting = (names) => {
    const [parts, at] = [[[0, 'parole']], []];
    let t = 10;
    for (const name of names) {
      const quiet = name === 'silenzio';
      at.push({ name, from: quiet ? parts.reduce((x, [s, p]) => Math.max(x, s + p.split(' ').length), 0) : t, to: t += quiet ? 140 : 40 });
      if (!quiet) parts.push([t - 40, ACTS[name]], [t - 20, 'parole']);
    }
    return { parts: words(parts), at, end: t };
  };
  const mark = (s, risposta, sentito, fino) => Object.assign({ minuto: m.minute(s), risposta, sentito, quanto: fino ? 'tratto' : 'minuto' }, fino ? { fino: m.minute(fino) } : {}, { chi: 'owner', quando: '2026-12-24T08:15:00Z' });
  const marksFor = ({ at, end }) => {
    const all = [...new Set(at.flatMap(({ name, from }) => [from, from + (name === 'silenzio' ? 70 : 20)]))].sort((a, b) => a - b);
    return all.flatMap((s, i) => [mark(s, 'IN CORSO', 'altro'), mark(s, 'IN CORSO', 'ripresa'), mark(s, 'FERMA', 'altro'), mark(s, 'FERMA', 'pausa')].concat([...all.slice(i + 1), end].filter((z) => z > s).flatMap((z) => [mark(s, 'IN CORSO', 'altro', z), mark(s, 'FERMA', 'altro', z)])));
  };
  /** For each second, whether it is in the open sitting. */
  const seconds = (list, end) => Array.from({ length: end }, (_, s) => list.some((x) => s >= x.da_s && s < x.a_s));
  const broken = {};
  const tried = { uno: 0, due: 0 };
  const rules = (names, { parts, at, end }, base, marks) => {
    const c = m.boundary(parts, null, end, marks);
    const [now, was] = [seconds(c.aperta, end), seconds(base.aperta, end)];
    const fail = (rule) => { broken[rule] = broken[rule] || `${names.join(' ')} | ${marks.map((x) => [x.minuto, x.fino, x.risposta, x.sentito].join(' ')).join(' | ')}`; };
    const all = (x, a, b, value) => x.slice(a, b).every((y) => y === value);
    const goes = marks.filter((x) => x.risposta === 'IN CORSO');
    const endOf = (x) => (x.fino ? secs(x.fino) : secs(x.minuto) + 1);
    if (!goes.every((x) => all(now, secs(x.minuto), endOf(x), true))) fail('heard going on, it is in');
    for (const x of marks.filter((y) => y.risposta === 'FERMA' && !y.fino)) {
      const s = secs(x.minuto);
      if (at.some((y) => y.name === 'chiusa' && y.from === s)) continue; // the words that close it are of the sitting
      const again = Math.min(end, ...at.filter((y) => y.from > s && [...STARTS, 'punto', 'voto'].includes(y.name)).map((y) => y.from), ...goes.map((y) => secs(y.minuto)).filter((y) => y > s));
      if (!all(now, s, again, false)) fail('heard stopped, it is out until something resumes it');
    }
    if (JSON.stringify(c.programma) !== JSON.stringify(base.aperta)) fail('`programma` is the boundary without marks');
    for (const x of c.ascolto) {
      const closes = !x.fino && at.some((y) => y.name === 'chiusa' && y.from === secs(x.minuto)); // compared after its words
      if (!closes && x.come_il_programma !== all(was, secs(x.minuto), endOf(x), x.risposta === 'IN CORSO')) fail('as the program had it: the same in every second');
    }
    if (c.da_ascoltare.some((x) => !x.fino && marks.some((y) => !y.fino && y.minuto === x.minuto))) fail('a minute heard is not asked');
    if (goes.length === marks.length && marks.every((x) => x.sentito === 'altro') && was.some((x, s) => x && !now[s])) fail('that it goes on takes nothing out');
    // before the first mark, or the silence it is in, only the open stretch it is in may change; after the last one, nothing from a declared start on
    const first = Math.min(...marks.map((x) => { const quiet = at.find((y) => y.name === 'silenzio' && x.risposta === 'IN CORSO' && secs(x.minuto) < y.to && endOf(x) > y.from); return quiet ? Math.min(quiet.from, secs(x.minuto)) : secs(x.minuto); }));
    const act = Math.max(0, ...at.filter((x) => x.from < first && !['niente', 'chiede'].includes(x.name)).map((x) => x.from));
    if (now.some((x, s) => s < act && x !== was[s] && !all(now, s, first, true) && !all(was, s, first, true))) fail('far before a mark nothing changes');
    const start = at.find((x) => STARTS.includes(x.name) && x.from >= Math.max(...marks.map(endOf)));
    if (start && JSON.stringify(now.slice(start.from)) !== JSON.stringify(was.slice(start.from))) fail('from the next declared start on nothing changes');
  };
  const names = Object.keys(ACTS);
  const some = (list, k, from = 0) => list.filter((_, i) => (i + from) % k === 0);
  for (const [i, [a, b]] of names.flatMap((x) => names.map((y) => [x, y])).entries()) {
    const two = sitting([a, b]);
    const base = m.boundary(two.parts, null, two.end);
    if (JSON.stringify(m.boundary(two.parts, null, two.end, [])) !== JSON.stringify(base)) broken['no marks'] = `${a} ${b}`;
    for (const x of some(marksFor(two), 5, i)) { rules([a, b], two, base, [x]); tried.uno += 1; }
  }
  for (const three of [['punto', 'voto', 'riprende'], ...some(names.flatMap((a) => names.flatMap((b) => names.map((c) => [a, b, c]))), 97)]) {
    const it = sitting(three);
    const base = m.boundary(it.parts, null, it.end);
    const list = marksFor(it);
    for (const x of some(list, 3)) { rules(three, it, base, [x]); tried.uno += 1; }
    const pairs = list.flatMap((x, i) => list.slice(i + 1).map((y) => [x, y]))
      .filter(([x, y]) => x.risposta === y.risposta || !((x.minuto === y.minuto && x.quanto === y.quanto) || [[x, y], [y, x]].some(([o, n]) => o.fino && o.risposta === 'IN CORSO' && !n.fino && secs(n.minuto) >= secs(o.minuto) && secs(n.minuto) < secs(o.fino))));
    for (const x of some(pairs, 61)) { rules(three, it, base, x); tried.due += 1; }
  }
  check(`T-A3-23 ${tried.uno} boundaries with one mark and ${tried.due} with two: what is heard counts at its place, and nowhere else`, broken, {});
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
  const told = runNode({ text: text([[0, 'FUORI'], OPENING, [20, 'mozione che chiede di sospendere la tariffa inventata'], [40, 'parola DENTRO']]), start_state: 'mai_aperta', duration_s: 60, ascolto: [{ minuto: '00:22', risposta: 'IN CORSO', sentito: 'titolo di un atto', chi: 'owner', quando: '2026-12-24T08:15:00Z' }] }).json;
  check('T-A3-23 the adapter reads what was heard from `ascolto`', [told.testo.includes('DENTRO'), told.confine.ascolto.length], [true, 1]);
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

#!/usr/bin/env node
/**
 * Executable acceptance for code-nodes/session-boundary.js on invented speech: the corpus of
 * tests/corpus_session_boundary.js and the phrases a generator combines from a verb, a filler, an
 * object and a tense. The measure (docs/pilota/WORKSTREAM_A.md, section 5, «La misura»): how many
 * words from outside the sitting enter — none may — and how many from inside are lost. Case T-A3-10
 * of WORKSTREAM_A.md, section 6.
 *
 * Run:  node tests/test_session_boundary_corpus.js   (exit 0 and "ALL PASS" required)
 */

'use strict';

const path = require('path');
const m = require(path.join(__dirname, '..', 'code-nodes', 'session-boundary.js'));
const { sfugge, ...corpus } = require('./corpus_session_boundary.js');

let failures = 0;
let checks = 0;
function check(label, ok, detail) {
  checks += 1;
  if (ok) { console.log(`  ok   ${label}`); return; }
  failures += 1;
  console.log(`  FAIL ${label}${detail ? `\n       ${detail}` : ''}`);
}

const IN = 'DENTRO '.repeat(10).trim();
const OUT = 'FUORI '.repeat(10).trim();
const words = (parts) => parts.flatMap(([at, phrase]) => phrase.split(' ').map((w, i) => [at + i, at + i + 1, w]));
const count = (t, w) => t.split(w).length - 1;
const OPENED = [[10, 'Dichiaro aperta la seduta.'], [20, `${IN}.`]];
/** The words around a phrase, in each group of the corpus: where the sitting is on each side. */
const SCENES = {
  esce: (p) => [[...OPENED, [100, p], [130, OUT], [160, OUT]]],
  resta: (p) => [[...OPENED, [100, p], [130, IN], [160, IN]]],
  non_rientra: (p) => [[...OPENED, [100, 'La seduta è sospesa.'], [105, p], [130, OUT], [160, OUT]], [...OPENED, [100, 'La seduta è sospesa.'], [110, OUT], [200, p], [226, OUT]],
    [...OPENED, [100, 'La seduta è tolta.'], [105, p], [130, OUT], [160, OUT]]],
  rientra: (p) => [[...OPENED, [100, 'La seduta è sospesa.'], [110, OUT], [200, p], [230, IN]]],
  non_apre: (p) => [[[5, p], [30, OUT], [100, OUT], [150, 'Dichiaro aperta la seduta.'], [160, IN]]],
  apre: (p) => [[[5, OUT], [30, p], [60, IN], [100, IN]]],
  toglie: (p) => [[...OPENED, [40, 'Pongo in votazione la proposta.'], [100, OUT], [200, p], [230, IN]]],
};
const total = { fuori: 0, entrate: 0, dentro: 0, perse: 0 };
/** One phrase in the scenes of its group: the words of each side kept and lost. */
function play(group, phrase) {
  const r = { entrate: 0, perse: 0 };
  for (const parts of SCENES[group](phrase)) {
    const ws = words(parts);
    const all = ws.map((w) => w[2]).join(' ');
    const text = m.openText(ws, m.boundary(ws, null, ws[ws.length - 1][1] + 5).aperta);
    total.fuori += count(all, 'FUORI');
    total.dentro += count(all, 'DENTRO');
    r.entrate += count(text, 'FUORI');
    r.perse += count(all, 'DENTRO') - count(text, 'DENTRO');
  }
  total.entrate += r.entrate;
  total.perse += r.perse;
  return r;
}

/** The measure so far, and the tally starts again. `lost`: the words from inside that may be lost. */
function report(what, lost) {
  console.log(`  ${what}: ${total.entrate} of ${total.fuori} words from outside enter, ${total.perse} of ${total.dentro} from inside are lost`);
  check(`T-A3-10 ${what}: no word from outside enters, and what is lost from inside is what WORKSTREAM_A declares`, total.entrate === 0 && total.perse === lost, `${total.entrate} in, ${total.perse} lost`);
  for (const k of Object.keys(total)) total[k] = 0;
}

/** Every phrase of a frame like `['verb', 'filler', 'object']`, a word of each list in turn. */
const combine = (...lists) => lists.reduce((all, list) => all.flatMap((a) => list.map((b) => (b ? `${a} ${b}`.trim() : a))), ['']);
const OBJECTS = ['la seduta', 'i lavori', 'il consiglio', 'la commissione', 'la riunione', "l'assemblea"];
const FILLERS = ['', 'quindi', 'allora', 'adesso', 'un attimo', 'momentaneamente', 'purtroppo'];
const WE = ['sospendo', 'sospendiamo', 'sospenderemo', 'interrompo', 'interrompiamo', 'fermiamo', 'chiudo', 'chiudiamo', 'chiuderemo', 'termino', 'terminiamo', 'concludo', 'concludiamo', 'finiamo', 'rinvio', 'rinviamo', 'tolgo', 'togliamo', 'sciogliamo',
  'aggiorniamo', 'rimandiamo', 'si sospende', 'si interrompe', 'si chiude', 'si conclude', 'dobbiamo sospendere', 'dobbiamo interrompere', 'possiamo chiudere', 'direi di concludere', 'devo rinviare', 'abbiamo sospeso', 'abbiamo chiuso'];
const THEN = ['', 'per dieci minuti', 'alle ore undici', 'in attesa dei capigruppo', 'per consentire una verifica', 'fino alle quindici', 'grazie a tutti', 'del Municipio'];
const IS = ['è', 'viene', 'sarà', 'resta', 'è stata', 'si considera'];
const STOPPED = ['sospesa', 'interrotta', 'chiusa', 'conclusa', 'terminata', 'finita', 'sciolta', 'tolta', 'rinviata', 'aggiornata'];
const SHE = ['la seduta', 'la commissione', 'la riunione', "l'assemblea"];
const AGAIN = ['riprendiamo', 'riapriamo', 'ricominciamo', 'riprendo', 'si riprende'];
const GENERATED = {
  esce: [...combine(WE, FILLERS, OBJECTS, THEN), ...combine(SHE, IS, FILLERS, STOPPED, THEN), ...combine(['dichiaro', 'dichiariamo'], FILLERS, STOPPED, SHE, THEN),
    ...combine(['sospendo', 'sospendiamo', 'interrompiamo', 'ci fermiamo', 'fermiamoci', 'chiudiamo', 'concludiamo', 'facciamo una pausa', 'pausa'], ['', 'qui', 'quindi', 'allora'], ['', 'per dieci minuti', 'cinque minuti', 'un attimo', 'e ci rivediamo dopo'])],
  non_rientra: [...combine(AGAIN, ['', 'quindi', 'allora'], OBJECTS, ['tra dieci minuti', 'fra poco', 'alle undici', 'alle ore quindici', 'domani', 'giovedì', 'dopo il sopralluogo', 'più tardi', 'quando torna il segretario', 'appena possiamo', 'nel pomeriggio']),
    ...combine(['tra dieci minuti', 'fra poco', 'alle undici', 'domani', 'dopo pranzo', 'poi', 'quando siamo in numero', 'se siamo in numero', 'forse', 'non', 'speriamo che'], AGAIN, OBJECTS)],
  non_apre: combine(['tra dieci minuti', 'fra poco', 'alle undici', 'poi', 'quando siamo in numero', 'non'], ['apriamo', 'iniziamo', 'cominciamo'], OBJECTS),
  toglie: combine(AGAIN, ['', 'quindi', 'ora'], OBJECTS),
  rientra: [...combine(AGAIN, ['', 'quindi', 'ora'], OBJECTS), ...combine(['dichiaro'], ['', 'quindi', 'nuovamente'], ['ripresa', 'riaperta', 'aperta'], SHE, ['', 'alle ore undici'])],
  apre: [...combine(['apro', 'apriamo', 'iniziamo', 'cominciamo'], ['', 'quindi', 'ora'], OBJECTS), ...combine(['dichiaro'], ['', 'quindi', 'formalmente'], ['aperta'], SHE, ['', 'alle ore nove e trenta', 'di lunedì 3 marzo'])],
  resta: [...combine(['i lavori'], ['del cantiere', 'della scuola', 'di via Finta', 'stradali', 'di manutenzione', 'in piazza Finta'], ['sono', 'saranno', 'sono stati'], ['sospesi', 'interrotti', 'conclusi', 'terminati', 'finiti', 'rinviati']),
    ...combine(['la delibera', 'la proposta', 'la mozione', 'la discussione', 'la votazione', 'la direttiva'], ['è', 'viene', 'resta', 'è stata'], ['sospesa', 'chiusa', 'conclusa', 'rinviata', 'interrotta']),
    ...combine(['', 'e'], ['concludo', 'chiudo', 'termino', 'finisco'], ['dicendo', 'ricordando', 'chiedendo'], ['che la strada va sistemata', 'un impegno preciso']),
    ...combine(['non'], ['sospendo', 'interrompo', 'chiudo', 'rinvio'], OBJECTS), ...combine(['ieri', 'la settimana scorsa', 'nel 2024'], ['il presidente ha', 'la presidente ha'], ['sospeso', 'chiuso', 'interrotto', 'rinviato'], OBJECTS)],
};

console.log('T-A3-10 — the corpus');
let most = 0;
for (const [group, phrases] of Object.entries(corpus)) {
  const wrong = phrases.map((p) => [p, play(group, p)]).filter(([, r]) => r.entrate);
  most += phrases.length;
  check(`T-A3-10 ${group}: ${phrases.length} phrases, no word from outside enters`, !wrong.length, wrong.map(([p]) => p).join(' / '));
}
check(`T-A3-10 the corpus has at least 150 phrases, all different in their group (${most})`, most >= 150 && Object.values(corpus).every((g) => new Set(g).size === g.length));
report('the corpus', 120);
const missed = sfugge.filter((p) => m.actsOf(words([[0, p]])).every((a) => a.atto !== 'sospensione'));
check(`T-A3-10 the exits WORKSTREAM_A says are not heard: ${missed.length} of ${sfugge.length}; one that is heard goes to its group`, missed.length === sfugge.length, sfugge.filter((p) => !missed.includes(p)).join(' / '));

{
  const breath = (gap) => m.boundary(words([[10, 'Dichiaro aperta la seduta.'], [30, 'la seduta'], [32 + gap, 'è chiusa']]), null, 60).stato_finale;
  check('T-A3-10 an act is said in one breath: not across a long pause', breath(0) === 'chiusa' && breath(m.BREATH_S) === 'sospesa');
}

console.log('T-A3-10 — the generator');
for (const [group, phrases] of Object.entries(GENERATED)) {
  const wrong = phrases.map((p) => [p, play(group, p)]).filter(([, r]) => r.entrate);
  check(`T-A3-10 ${group}: ${phrases.length} phrases, no word from outside enters`, !wrong.length, wrong.slice(0, 5).map(([p]) => p).join(' / '));
}
report('the generated phrases', 0);

console.log('T-A3-10 — a transcription without punctuation, a word every 0.4 seconds');
/** The phrase between twelve words of each side, with no sentence end around it. */
function flat(group, phrase) {
  const inside = 'il quartiere aspetta risposte da anni e nulla cambia ancora DENTRO DENTRO';
  const outside = 'hai visto la partita di ieri che risate poi andiamo al bar FUORI FUORI FUORI';
  const plain = phrase.toLowerCase().replace(/[.,;:?!]/g, '');
  const parts = group === 'esce' ? ['dichiaro aperta la seduta', inside, plain, outside] : ['dichiaro aperta la seduta', inside, 'dichiaro sospesa la seduta', outside, plain, outside];
  const ws = parts.join(' ').split(' ').map((w, i) => [i * 0.4, i * 0.4 + 0.4, w]);
  return count(m.openText(ws, m.boundary(ws, null, ws[ws.length - 1][1] + 3).aperta), 'FUORI');
}
for (const [group, most] of [['esce', 18], ['non_rientra', 1]]) {
  const wrong = corpus[group].filter((p) => flat(group, p));
  check(`T-A3-10 ${group}: ${wrong.length} of ${corpus[group].length} phrases let words in, no more than WORKSTREAM_A declares (${most})`, wrong.length <= most, wrong.join(' / '));
}

console.log('');
if (failures === 0) {
  console.log(`ALL PASS (${checks} checks)`);
  process.exit(0);
} else {
  console.log(`${failures} of ${checks} checks FAILED`);
  process.exit(1);
}

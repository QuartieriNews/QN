#!/usr/bin/env node
/**
 * Executable acceptance for code-nodes/recording-text.js: the speech JSON and the WebVTT of a
 * platform in one form with its times (docs/pilota/CONTRATTI.md, section 7, «A · Amministrazione»,
 * row Testo). Case T-A3-07 of docs/pilota/WORKSTREAM_A.md, section 6. The n8n adapter is evaluated
 * from the exact committed file. Every word is invented (DEC-109).
 *
 * Run:  node tests/test_recording_text.js   (exit 0 and "ALL PASS" required)
 */

'use strict';

const path = require('path');
const fs = require('fs');
const FILE = path.join(__dirname, '..', 'code-nodes', 'recording-text.js');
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

const w = (Word, StartTime, EndTime) => ({ Word, StartTime, EndTime, Confidence: 0.9 });
const SPEECH = { Alternatives: [
  { Words: [w('Buongiorno', '00:00:01.500', '00:00:02'), w(' a ', '00:00:02', '00:00:02.100')] },
  { Words: [w('tutti', '01:02:03.250', '01:02:04')] },
] };
const VTT = ['\uFEFFWEBVTT', '', 'NOTE una nota', 'su due righe', '', '1', '00:01.000 --> 00:03.000 align:start', '<v Voce>Buongiorno a', 'tutti &amp; grazie</v>', '',
  '01:00:00.000 --> 01:00:01.000', 'dopo', '', '01:00:01.000 --> 01:00:02.000', 'dopo', '', ''].join('\r\n');

console.log('T-A3-07 — the speech JSON');
{
  const r = m.readSpeech(SPEECH);
  check('T-A3-07 the words of every stretch, in seconds, and where the text comes from', [r.ok, r.transcript_source, r.words],
    [true, 'platform_speech', [[1.5, 2, 'Buongiorno'], [2, 2.1, 'a'], [3723.25, 3724, 'tutti']]]);
  check('T-A3-07 the same from the JSON as a string, with its byte order mark', m.readSpeech('\uFEFF' + JSON.stringify(SPEECH)).words, r.words);
  const back = m.readSpeech({ Alternatives: [{ Words: [w('uno', '00:00:01', '00:00:02'), w('due', '00:00:03', '00:00:04')] }, { Words: [w('uno', '00:00:01', '00:00:02'), w('tre', '00:00:05', '00:00:06')] }] });
  check('T-A3-07 a second reading of the same stretch is left out, and counted', [back.words.map((x) => x[2]), back.left_out], [['uno', 'due', 'tre'], 1]);
  const many = (n, from) => Array.from({ length: n }, (x, i) => w(`parola${i}`, `00:00:${String(from + i).padStart(2, '0')}`, `00:00:${String(from + i + 1).padStart(2, '0')}`));
  const bad = m.readSpeech({ Alternatives: [{ Words: [w('uno', 'boh', null), w('due', '00:00:03', '00:00:01'), null, ...many(8, 10)] }] });
  check('T-A3-07 a word without a time is left out, and counted; an end before its start is its start', [bad.words[0], bad.words.length, bad.untimed], [[3, 3, 'due'], 9, 1]);
  check('T-A3-07 more than one word in ten without a usable time: the source is not read, and says so', m.readSpeech({ Alternatives: [{ Words: [w('uno', 'boh', null), w('due', 'boh', null), ...many(9, 10)] }] }),
    { ok: false, reason: 'speech: 2 of 11 words without a usable time' });
  const jump = m.readSpeech({ Alternatives: [{ Words: [...many(10, 10), w('salto', '02:00:00', '02:00:01'), ...many(10, 30)] }] });
  check('T-A3-07 one time that jumps ahead costs its word, not those after it', [jump.words.length, jump.left_out, jump.words.some((x) => x[2] === 'salto')], [20, 1, false]);
  const over = m.readSpeech({ Alternatives: [{ Words: many(10, 10) }, { Words: [w('voce', '00:00:30', '00:00:31'), w('sotto', '00:00:31', '00:00:32')] }, { Words: [w('la', '00:00:14.5', '00:00:15'), w('seduta', '00:00:15.5', '00:00:16')] }] });
  check('T-A3-07 stretches that overlap go by their start, each with its words together', over.words.slice(9).map((x) => x[2]), ['parola9', 'la', 'seduta', 'voce', 'sotto']);
  check('T-A3-07 two ways to write an accent are one', m.readSpeech({ Alternatives: [{ Words: [w('citta\u0300', '00:00:01', '00:00:02')] }] }).words[0][2], 'citt\u00e0');
  check('T-A3-07 what is not a transcript says why', [m.readSpeech('<html>').reason, m.readSpeech({}).reason, m.readSpeech(null).reason, m.readSpeech({ Alternatives: [{ Words: [] }] }).reason],
    ['speech: not JSON', 'speech: no Alternatives', 'speech: no Alternatives', 'speech: no words with a time']);
}

console.log('T-A3-07 — the WebVTT');
{
  const r = m.readVtt(VTT);
  check('T-A3-07 the same form: the words of a cue share out its time, without tags, notes or settings', [r.ok, r.transcript_source, r.words],
    [true, 'platform_vtt', [[1, 1.4, 'Buongiorno'], [1.4, 1.8, 'a'], [1.8, 2.2, 'tutti'], [2.2, 2.6, '&'], [2.6, 3, 'grazie'], [3600, 3601, 'dopo']]]);
  check('T-A3-07 a cue said twice is left out, and counted', r.left_out, 1);
  const cue = (from, to, text) => `${from} --> ${to}\n${text}\n`;
  const over = m.readVtt(['WEBVTT\n', cue('00:10.000', '00:20.000', 'uno due tre quattro cinque'), cue('00:16.000', '00:19.000', 'La seduta è sospesa.'), cue('00:22.000', '00:23.000', 'FUORI')].join('\n'));
  check('T-A3-07 a cue over another keeps every word, together', [over.words.map((x) => x[2]).join(' '), over.left_out], ['uno due tre quattro cinque La seduta è sospesa. FUORI', 0]);
  const wrong = [cue('00:10.000', '00:20.000', 'uno due tre quattro cinque sei sette otto nove dieci'), cue('00:30.000', '00:29.000', 'prima')];
  check('T-A3-07 a cue that ends before it starts is left out, and counted; past one word in ten the source is not read', [m.readVtt(['WEBVTT\n', ...wrong].join('\n')).untimed, m.readVtt(['WEBVTT\n', ...wrong, cue('guasto', '00:40.000', 'altro')].join('\n')).reason],
    [1, 'vtt: 2 of 12 words without a usable time']);
  check('T-A3-07 what is not a WebVTT says why', [m.readVtt('<html>').reason, m.readVtt('WEBVTT\n\n').reason, m.readVtt({}).reason],
    ['vtt: not WebVTT', 'vtt: no cue with a text', 'vtt: not WebVTT']);
  check('T-A3-07 times of either form', ['00:00:01.5', '01:02,250', '1:00:00', '00:61:00', 'x', null].map(m.seconds), [1.5, 62.25, 3600, null, null, null]);
}

console.log('the n8n adapter');
function runNode(json) {
  return new Function('$input', '$json', 'require', 'URL', 'URLSearchParams', 'process', 'module', src)(
    { item: { json } }, json, require, undefined, undefined, undefined, undefined);
}
{
  const ok = runNode({ kind: 'speech', verdict: { outcome: 'ok' }, answer: { statusCode: 200, body: SPEECH } }).json;
  check('T-A3-07 a source read gives the text, and the answer goes no further', [ok.text.words.length, ok.answer, ok.tried],
    [3, null, [{ kind: 'speech', ok: true, reason: null, outcome: 'ok', stopped_now: false, words: 3, untimed: 0, left_out: 0 }]]);
  const vtt = runNode({ kind: 'vtt', tried: [{ kind: 'speech', ok: false }], verdict: { outcome: 'ok' }, answer: { statusCode: 200, body: VTT } }).json;
  check('T-A3-07 the WebVTT after a JSON that did not read', [vtt.text.transcript_source, vtt.tried.length], ['platform_vtt', 2]);
  const no = runNode({ kind: 'speech', verdict: { outcome: 'other', reason: 'HTTP 404' }, answer: { statusCode: 404, body: 'x' } }).json;
  check('T-A3-07 an answer that is not data gives no text, with its verdict', [no.text, no.tried[0].reason, no.tried[0].outcome], [null, 'not read: other (HTTP 404)', 'other']);
  const fifth = runNode({ kind: 'speech', verdict: { outcome: 'server_error', reason: 'HTTP 503' }, stopped_now: true, answer: { statusCode: 503, body: '' } }).json;
  check('T-A2-07 the source whose answer stopped its host says so, whatever the verdict', [fifth.tried[0].outcome, fifth.tried[0].stopped_now, no.tried[0].stopped_now], ['server_error', true, false]);
  check('T-A3-15 what is kept of a source has no word of it', JSON.stringify(ok.tried).includes('Buongiorno'), false);
}

console.log('what the node may use inside n8n');
const code = src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
check('no URL, no process, no module', [/\bURL\b/.test(code), /\bprocess\b/.test(code), code.match(/require\('[^']+'\)/g)], [false, false, null]);

console.log('');
if (failures === 0) {
  console.log(`ALL PASS (${checks} checks)`);
  process.exit(0);
} else {
  console.log(`${failures} of ${checks} checks FAILED`);
  process.exit(1);
}

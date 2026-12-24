/**
 * recording-text.js — workstream A: the text a platform gives of a recording, in one form with its
 * times, whatever it comes from: the speech JSON, word by word, or the WebVTT when the JSON cannot
 * be read. The rules are in docs/pilota/CONTRATTI.md, section 7 («A · Amministrazione», rows Testo
 * and `source_hash`, `transcript_source`); this file does not restate them. The request belongs to
 * source-guard.js, the cut of the open sitting to session-boundary.js.
 * Acceptance: tests/test_recording_text.js (T-A3-07).
 *
 * ONE SOURCE, TWO CONTEXTS (code-nodes/README.md): under plain Node `$input` is undefined, so the
 * tail exports and stops; inside the n8n Code node ("Run Once for Each Item") the same file runs
 * its adapter.
 */
'use strict';

/** `HH:MM:SS.fff` (the JSON) or `[HH:]MM:SS.fff` (WebVTT), in seconds; null for anything else. */
function seconds(value) {
  const m = typeof value === 'string' ? /^(?:(\d+):)?(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)$/.exec(value.trim()) : null;
  if (!m) return null;
  const s = Number(m[3].replace(',', '.'));
  return Number(m[2]) > 59 || s >= 60 ? null : Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + s;
}
const round = (s) => Math.round(s * 100) / 100;
const tidy = (t) => String(t).normalize('NFC').replace(/\s+/g, ' ').trim();

/** The builder's readings (docs/pilota/WORKSTREAM_A.md, section 5, «Il confine»): the same word at
 *  the same time, in seconds, and the share of words without a usable time that makes a source unread. */
const SAME_S = 0.05;
const UNUSABLE = 0.1;

/** The words of the blocks — the stretches of the JSON, the cues of the WebVTT — by the start of the
 *  block, the words of a block together. Two things are left out, and counted: a word already read
 *  at the same time, and one word whose time jumps ahead of the words around it. */
function inOrder(blocks) {
  const kept = [];
  const seen = new Map();
  let repeated = 0;
  let jumps = 0;
  const clean = blocks.map((block) => block.filter((w, i) => {
    const jump = i + 1 < block.length && w[0] > block[i + 1][0] && (i === 0 ? block.length > 2 && block[1][0] <= block[2][0] : block[i + 1][0] >= block[i - 1][0]);
    if (jump) jumps += 1;
    return !jump;
  })).filter((block) => block.length);
  for (const w of clean.sort((x, y) => x[0][0] - y[0][0]).flat()) {
    const times = seen.get(w[2]) || [];
    if (times.some((t) => Math.abs(t - w[0]) <= SAME_S)) { repeated += 1; continue; }
    seen.set(w[2], times.concat([w[0]]));
    kept.push(w);
  }
  return { words: kept, repeated, jumps };
}

/** One source read, or the reason it is not: too many of its words have no usable time. */
function answer(kind, source, blocks, untimed, repeated) {
  const o = inOrder(blocks);
  const all = o.words.length + o.repeated + o.jumps + untimed;
  if (o.jumps + untimed > all * UNUSABLE) return { ok: false, reason: `${kind}: ${o.jumps + untimed} of ${all} words without a usable time` };
  return { ok: true, transcript_source: source, untimed, words: o.words, left_out: o.repeated + o.jumps + repeated };
}

/** The speech JSON: `Alternatives[].Words[]`, stretches of the recording (the reading of June,
 *  tools/sources-study/video/rtv_to_text.py). */
function readSpeech(body) {
  let d = body;
  if (typeof d === 'string') { try { d = JSON.parse(d.replace(/^\uFEFF/, '')); } catch (e) { return { ok: false, reason: 'speech: not JSON' }; } }
  if (!d || !Array.isArray(d.Alternatives)) return { ok: false, reason: 'speech: no Alternatives' };
  const blocks = [];
  let untimed = 0;
  for (const alt of d.Alternatives) {
    const words = [];
    blocks.push(words);
    for (const w of (alt && Array.isArray(alt.Words) ? alt.Words : [])) {
      const text = tidy(w && w.Word ? w.Word : '');
      const from = seconds(w && w.StartTime);
      if (!text) continue;
      if (from === null) { untimed += 1; continue; }
      const to = seconds(w.EndTime);
      words.push([round(from), round(to === null || to < from ? from : to), text]);
    }
  }
  if (!blocks.flat().length) return { ok: false, reason: 'speech: no words with a time' };
  return answer('speech', 'platform_speech', blocks, untimed, 0);
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', nbsp: ' ', quot: '"', apos: "'", lrm: '', rlm: '' };

/** The WebVTT: the words of a cue share out its time evenly. A cue that repeats the one before
 *  is left out and counted. */
function readVtt(body) {
  if (typeof body !== 'string' || !/^\uFEFF?WEBVTT(\s|$)/.test(body)) return { ok: false, reason: 'vtt: not WebVTT' };
  const blocks = [];
  let untimed = 0;
  let last = '';
  let repeated = 0;
  for (const block of body.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = block.split('\n');
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) continue;
    const m = /^\s*(\S+)\s+-->\s+(\S+)/.exec(lines[at]);
    const from = m ? seconds(m[1]) : null;
    const to = m ? seconds(m[2]) : null;
    const text = tidy(lines.slice(at + 1).join(' ').replace(/<[^>]*>/g, '').replace(/&([a-z]+);/g, (x, k) => (k in ENTITIES ? ENTITIES[k] : x)));
    if (!text) continue;
    if (from === null || to === null || to < from) { untimed += text.split(' ').length; continue; }
    if (text === last) { repeated += 1; continue; }
    last = text;
    const ws = text.split(' ');
    const step = (to - from) / ws.length;
    blocks.push(ws.map((w, i) => [round(from + i * step), round(from + (i + 1) * step), w]));
  }
  if (!blocks.length) return { ok: false, reason: 'vtt: no cue with a text' };
  return answer('vtt', 'platform_vtt', blocks, untimed, repeated);
}

const read = (kind, body) => {
  if (kind === 'speech') return readSpeech(body);
  if (kind === 'vtt') return readVtt(body);
  throw new Error(`source_kind_unknown: ${kind}`);
};

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = { seconds, readSpeech, readVtt, read };
  return;
}

/* n8n Code node, "Run Once for Each Item" — the adapter. It reads `kind`, and the `verdict`, `answer`
 * and `stopped_now` of source-guard.js; it writes `text` (null when there is none) and adds to `tried`
 * what became of this source, and whether its host stopped with this answer, without a word of it. The
 * answer does not go on. */
const v = $json.verdict;
const r = v && v.outcome === 'ok' ? read($json.kind, ($json.answer || {}).body)
  : { ok: false, reason: `not read: ${v && v.outcome ? v.outcome : 'no verdict'}${v && v.reason ? ` (${v.reason})` : ''}` };
$json.text = r.ok ? r : null;
$json.tried = ($json.tried || []).concat([{ kind: $json.kind, ok: r.ok, reason: r.ok ? null : r.reason, outcome: v ? v.outcome : null,
  stopped_now: $json.stopped_now === true, words: r.ok ? r.words.length : 0, untimed: r.untimed || 0, left_out: r.left_out || 0 }]);
$json.answer = null;
return $input.item;

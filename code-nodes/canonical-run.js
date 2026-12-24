/**
 * canonical-run.js — workstream C: what staging_C_canonico decides around canonical-event.js and
 * event-review.js (workflows/README.md): what a call may ask for, which events of an original one run
 * takes and the file each already has, and what of the result may go to `C Eventi/`.
 *
 * An event found by reading a page of the registry is never sent to `C Eventi/`: the file of the run
 * goes to a folder beside it, as a list for the owner (DEC-102; DEC-024, point 3).
 *
 * ONE SOURCE, TWO CONTEXTS (code-nodes/README.md): under plain Node `$input` is undefined, so the
 * tail exports and stops; inside the n8n Code node ("Run Once for All Items", JavaScript) the same
 * file runs its adapter. `stage` says which step it takes: 'request', 'choose' or 'result'.
 */
'use strict';

const MANUAL = 'manual_url_collection';
const STRATEGIES = [MANUAL, 'registry_page'];
/** An event takes about 45 seconds at the pace of the account, more when a provider refuses, and a run has
 *  300. The end of a slow run is in event-review.js, `LAST_QUESTION`. */
const MAX_EVENTS = 5;
const NOT_ASKED = 'not asked for';
const DRIVE_ID = /^[A-Za-z0-9_-]{10,}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

const object = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {});
const instant = (v) => typeof v === 'string' && UTC.test(v) && !Number.isNaN(Date.parse(v));

/** What a call asks. Nothing goes to `C Eventi/` without `write: true`, and an event that has a file
 *  stops unless `only_new` is `false`. */
function request(body) {
  const b = object(body);
  const { file_id, discovery_strategy: strategy, retrieved_at, collected_at = null, event_ids = null, limit = MAX_EVENTS } = b;
  if (typeof file_id !== 'string' || !DRIVE_ID.test(file_id)) throw new Error('file_id: the Drive id of an original required');
  if (!STRATEGIES.includes(strategy)) throw new Error(`discovery_strategy: one of ${STRATEGIES.join(', ')} required`);
  if (!instant(retrieved_at)) throw new Error('retrieved_at: a UTC instant required');
  if (collected_at !== null && !instant(collected_at)) throw new Error('collected_at: a UTC instant, or nothing');
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_EVENTS) throw new Error(`limit: from 1 to ${MAX_EVENTS}`);
  if (event_ids !== null && (!Array.isArray(event_ids) || event_ids.length === 0 || event_ids.length > limit || !event_ids.every((i) => typeof i === 'string' && /^\d+$/.test(i)))) {
    throw new Error('event_ids: a list of ids no longer than limit, or nothing');
  }
  const write = b.write === true;
  if (collected_at !== null && Date.parse(collected_at) > Math.min(Date.parse(retrieved_at), Date.now())) throw new Error('collected_at: before retrieved_at, and not in the future');
  if (write && strategy !== MANUAL) throw new Error('write: only an event the owner collected goes to C Eventi (DEC-102)');
  if (write && collected_at === null) throw new Error('write: collected_at, when the owner collected the addresses, required');
  return { file_id, run: { discovery_strategy: strategy, retrieved_at, collected_at, original: typeof b.original === 'string' ? b.original : null },
    event_ids, limit, write, only_new: b.only_new !== false };
}

/** The event an id asks for: the one that has it or, for a series, the one with a date of that id, by which
 *  its file may be named (`file_names` of canonical-event.js). */
function askedFor(items, id) {
  const one = items.find((i) => i.source_event_id === id) || items.find((i) => (i.file_names || []).some((name) => name.endsWith(`__${id}.json`)));
  if (!one) throw new Error(`event ${id} is not in the original`);
  return one;
}

/** Stage 'choose', after the claim. Every event of the original goes on: those this run takes whole, with
 *  the file each has; the others with their id and why they were left (`skipped`). An event to process is
 *  taken, and so is one cancelled at source that has a file to mark; one left because it has a file takes
 *  no place of the limit. `listing` is `C Eventi/` by name: one that cannot be read, or is empty, is not
 *  «no file». Two files of one event stop it (Phase 2.1). An event that this run could never write takes no
 *  place either: the ones after it would wait for ever. */
function choose(items, listing, { event_ids, limit, write, only_new }) {
  if (!Array.isArray(listing) || listing.length === 0 || !listing.every((f) => typeof object(f).name === 'string' && DRIVE_ID.test(String(f.id)))) {
    throw new Error('the listing of C Eventi could not be read');
  }
  const asked = event_ids === null ? items : event_ids.map((id) => askedFor(items, id));
  let taken = 0;
  return items.map((i) => {
    const left = (why) => ({ source_event_id: i.source_event_id, ...why });
    if (!asked.includes(i)) return left({ skipped: NOT_ASKED });
    if (i.failed) return left({ failed: i.failed });
    if (i.file_names.length === 0) return left({ failed: 'its id is not one of Facebook' });
    const previous_ids = listing.filter((f) => i.file_names.includes(f.name)).map((f) => f.id);
    if (i.claim.action !== 'process' && !(i.claim.action === 'cancelled_at_source' && previous_ids.length > 0)) return left({ skipped: i.claim.action });
    if (previous_ids.length > 1) return left({ failed: `previous: ${previous_ids.length} files of one event` });
    if (previous_ids.length === 1 && only_new) return left({ skipped: `${i.claim.action === 'process' ? '' : 'cancelled at source, but '}it has a file, and this run makes only new ones` });
    if (write && previous_ids.length === 0 && i.own_address !== true) {
      return left({ skipped: /facebook\.com\/events\/(?:[^?#]*\/)?\d/i.test(object(i.extra).input_url) ? 'address not of this event' : 'read from a page: only what the owner collected is written' });
    }
    if (taken >= limit) return left({ skipped: 'beyond the limit of the run' });
    taken += 1;
    return Object.assign({}, i, { previous_ids });
  });
}

/** The file of the run: every event it made, what became of every row of the original, the calls and
 *  their cost; and the files that may go to `C Eventi/`. n8n keeps no data of a run that succeeds, so
 *  this file is its only record. `read` are the counts of canonical-event.js, `costs` the entries of
 *  event-review.js, each with `saved`. */
function result(items, asked, executionId, { read = {}, costs = [], now = null } = {}) {
  const events = items.filter((i) => i.source_event_id || i.doc);
  const done = events.filter((i) => i.doc);
  const files = done.filter((i) => asked.write && i.doc.pilot.da_approvare === false && i.doc.source.discovery_strategy === MANUAL).map(({ name, content }) => ({ name, content }));
  const left = events.filter((i) => !i.doc);
  const counts = { made: done.length, to_write: files.length, failed: left.filter((i) => i.failed).length, skipped: {} };
  for (const { skipped } of left.filter((i) => !i.failed)) counts.skipped[skipped] = (counts.skipped[skipped] || 0) + 1;
  const report = { execution_id: executionId, finished_at: now, asked, counts,
    read: Object.assign({}, read, { same_id_twice: Number.isInteger(read.sources) ? read.sources - events.length : null }),
    to_write: files.map((f) => f.name),
    not_made: left.filter((i) => i.skipped !== NOT_ASKED).map(({ source_event_id, failed, skipped }) => ({ source_event_id, failed, skipped })),
    calls: events.flatMap((i) => (i.calls || object(i.review).calls || []).map((c) => Object.assign({ source_event_id: i.source_event_id }, c))),
    costs: costs.map(({ entry }) => entry), costs_not_saved: costs.filter((c) => !c.saved).map((c) => c.name) };
  return { name: `canonico_${executionId}.json`, text: JSON.stringify({ report, events: done.map((i) => i.doc) }, null, 1), files,
    for_the_owner: asked.run.discovery_strategy !== MANUAL };
}

/* ----- context switch: module under plain Node, adapter inside n8n ------- */

if (typeof $input === 'undefined') {
  module.exports = { MAX_EVENTS, request, choose, result };
  return;
}

/* n8n Code node, "Run Once for All Items" — the adapter; the nodes it names are of the same workflow. A
 * run with no event, or with no call, did not go through all of them. */
const of = (name) => { try { return $(name).all().map((it) => it.json); } catch (e) { return []; } };
const items = $input.all().map((it) => it.json);
const { stage } = items.find((i) => i.stage) || {};
if (stage === 'request') return [{ json: Object.assign(request(items[0].body), { started_at: new Date().toISOString() }) }];
if (stage === 'choose') return choose(items, of('Elenco C Eventi'), of('Richiesta')[0]).map((json) => ({ json }));
if (stage === 'result') {
  const saved = of('Carica costo');
  const costs = of('Costi').map((c, n) => Object.assign({}, c, { saved: Boolean(object(saved[n]).id) }));
  return [{ json: result(items, of('Richiesta')[0], $execution.id, { read: object(object(of('Eventi')[0]).report), costs, now: new Date().toISOString() }) }];
}
throw new Error(`stage: request, choose or result required, not ${JSON.stringify(stage)}`);

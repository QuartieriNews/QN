# Prompt changelog

One entry per prompt change, newest first. Every entry states: date, prompt file, what
changed, why, and which revision integer it bumps (`generation_revision` or
`geo_logic_revision`). The revision values in production must match the top of this file.

Current state — 28 August 2026:

| Prompt family | File | Revision | Set by |
|---|---|---|---|
| Geography (both passes) | `PROMPT_GEO_BLOCK.md` | `geo_logic_revision` = 5 | Spec v2.5 (resolution method replaced) |
| Editorial classification | `EDITORIAL_FILTER.md` | — (gated by `editorial_pass_enabled`) | Release 1.4.3–1.4.5 |
| Event title | `EVENT_TITLE.md` | — | DEC-042, DEC-102 |
| Marks in the requests on an event | `EVENT_MARKS.md` | — | DEC-042, DEC-102 |
| Second verification of an event | `EVENT_SECOND_VERIFICATION.md` | — | DEC-015, DEC-042 |
| Article generation | stored in n8n / Drive config | `generation_revision` = 4 | Spec v2.4, unchanged in v2.5 |

Open item blocking the editorial prompt going live: the commercial-guided-tours decision
(`tests/golden_set_editorial.json → known_gap`, Drive decision log D-001).

---

## 24 December 2026 — Channel C: the title and the second verification of an event

Files: `EVENT_TITLE.md`, `EVENT_SECOND_VERIFICATION.md` and `EVENT_MARKS.md`, all new.
`EDITORIAL_FILTER.md` and `PROMPT_GEO_BLOCK.md` are unchanged.

What changed: the first model writes our title of an event; a model of another maker reads the source
again, says for the title, the dates, the state, the place and the page of the record whether the
announcement contradicts them, and gives its own class. It is not told the class the event has. It is
shown the page but never asked to choose it: in a first version it was, and repeated a wrong one.
`code-nodes/event-review.js` carries the texts and reads the answers. The contacts, and the name of a
private organiser when the node can tell one, are taken out of every request; the note of
`EVENT_MARKS.md`, at the end of every system text, lists the marks left in their place.

Why: DEC-015 and DEC-042 want a second, independent verification before an event is kept.

Editorial calibration, the same day, on `tests/golden_set_editorial.json` with `gpt-6-luna`: **not
passed** (18 of 30, no `local_interest` lost, without the description of the event; 17 and 4 lost with
it; three other settings gave 17). So the filter decides nothing: `FILTER_DECIDES` is `false` in the
node, its class is a proposal and every event goes to the queue of a person.

Second verification, the same day, on the first 15 cases of `tests/golden_set_second_verification.json`,
**before** the question on the page and the masking of the contacts and names: none of the 10 planted errors
passed, and each was caught by its own check; of the 5 true records 4 were confirmed and 1 stopped on the
title. A first form asked the model for the zone and stopped 3 of the 5: it knows the zone of a street
only when the text says it. In the present form, and on the two cases on the page, it has not been tried
on the model yet. A wrong page with a text that says nothing of it is an error it cannot see: the zone
stays with `geo-resolve.js`.

Revision bumped: **none.** `generation_revision` belongs to the article of the production flow and
`geo_logic_revision` to the geography, neither of which changes.

---

## 31 August 2026 — Strategic Council role prompts added

Files: `STRATEGIC_COUNCIL_CLAUDE.md` (Operator / Product Architect),
`STRATEGIC_COUNCIL_CHATGPT.md` (Systems Strategist).

What changed: both role prompts are new, and the strategist prompt gained a line
stating that it is the general reasoning model rather than the project's coding
model, so the reader of the prompt sees the boundary DEC-008 draws.

Why: the Strategic Council MVP (DEC-008, Issue #5). The strategist prompt is
read from this repository at call time and sent as the request instructions, so
it is a prompt of record and belongs in this log.

Revision bumped: **none, and none applies.** The revision integers this log
tracks — `generation_revision` and `geo_logic_revision` — belong to the article
generation and geography passes of the events pipeline. Council role prompts sit
outside that pipeline: they affect no published item, no gazetteer resolution
and nothing in n8n. Introducing a third revision integer for them would be a
contract change, and therefore an owner decision, not a side effect of this
change. Until such a decision exists, Council prompt changes are versioned by
their entry here and by the commit that made them.

---

## 31 August 2026 — Council role prompts state a cross-review output

Files: `prompts/STRATEGIC_COUNCIL_CHATGPT.md`, `prompts/STRATEGIC_COUNCIL_CLAUDE.md`

What changed: both cross-review sections now say what to return, under a
`### CROSS_REVIEW` heading, in the same shape as their first-pass sections.

Why: the cross-review had instructions but no stated output, so a refusal there
returned ordinary prose and nothing could tell it from a critique. The final
stage requires only that the exchange be nonempty, so a council could conclude
without the adversarial step that makes its convergence mean anything. The tool
now requires the heading on a `CROSS_REVIEW` response, which it can only do if
the prompt of record asks for one.

Revision bumped: none, and none applies — for the reason given in the entry
above; Council prompts sit outside the pipeline revision integers.

---

_No pipeline prompt changes yet after the v2.5 consolidation._

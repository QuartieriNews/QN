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
| Second verification of an event | `EVENT_SECOND_VERIFICATION.md` | — | DEC-015, DEC-042 |
| Article generation | stored in n8n / Drive config | `generation_revision` = 4 | Spec v2.4, unchanged in v2.5 |

Open item blocking the editorial prompt going live: the commercial-guided-tours decision
(`tests/golden_set_editorial.json → known_gap`, Drive decision log D-001).

---

## 24 December 2026 — Channel C: the title and the second verification of an event

Files: `EVENT_TITLE.md` and `EVENT_SECOND_VERIFICATION.md`, both new. `EDITORIAL_FILTER.md` is
unchanged.

What changed: the first model writes our title of an event; a model of another maker reads the source
again, answers four yes/no questions, names the zone and gives its own class. It is told neither the
zone nor the class the event has: in a first version it was shown the zone, and repeated a wrong one.
`code-nodes/event-review.js` carries the texts and reads the answers.

Why: DEC-015 and DEC-042 want a second, independent verification before an event is kept.

Editorial calibration, the same day, on `tests/golden_set_editorial.json` with `gpt-6-luna`: **not
passed** (18 of 30, no `local_interest` lost, without the description of the event; 17 and 4 lost with
it; three other settings gave 17). So the filter decides nothing: `FILTER_DECIDES` is `false` in the
node, its class is a proposal and every event goes to the queue of a person.

Second verification, the same day, on `tests/golden_set_second_verification.json`: none of the 10 planted
errors passes, and each is caught by its own check; of the 5 true records 4 are confirmed and 1 stops on
the title. A first form asked the model for the zone and stopped 3 of the 5: it knows the zone of a street
only when the text says it. It now gets the address and the Municipio and says whether the announcement
agrees with the place; the zone stays with `geo-resolve.js`. The two cases on the place were rewritten for
the new question: a wrong zone with a text that says nothing of it is no longer an error it can see.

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

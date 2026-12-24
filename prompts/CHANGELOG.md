# Prompt changelog

One entry per prompt change, newest first. Every entry states: date, prompt file, what
changed, why, and which revision integer it bumps (`generation_revision` or
`geo_logic_revision`). The revision values in production must match the top of this file.

Current state — 24 December 2026:

| Prompt family | File | Revision | Set by |
|---|---|---|---|
| Geography (both passes) | `PROMPT_GEO_BLOCK.md` | `geo_logic_revision` = 6 | DEC-054 (the municipality of a zone that straddles municipalities) |
| Editorial classification | `EDITORIAL_FILTER.md` | — (gated by `editorial_pass_enabled`) | Release 1.4.3–1.4.5 |
| Event title | `EVENT_TITLE.md` | — | DEC-042, DEC-102 |
| Marks in the requests on an event | `EVENT_MARKS.md` | — | DEC-042, DEC-102 |
| Second verification of an event | `EVENT_SECOND_VERIFICATION.md` | — | DEC-015, DEC-042 |
| Article generation | stored in n8n / Drive config | `generation_revision` = 4 | Spec v2.4, unchanged in v2.5 |
| Channel B, schede of a record (trial) | `NOTIZIE_SCHEDA.md` | — (first characters of the text's SHA-256, below) | B-R2 |
| Channel B, judgment of a scheda (trial) | `NOTIZIE_CONFRONTO.md` | — (as above) | B-R2 |
| Channel B, the words of a fact (draft) | `NOTIZIE_VOCE.md` | — (first characters of the text's SHA-256, below) | B3 |
| Channel B, second verification (draft) | `NOTIZIE_VERIFICA.md` | — (as above) | B3 |

Open item blocking the editorial prompt going live: the commercial-guided-tours decision
(`tests/golden_set_editorial.json → known_gap`, Drive decision log D-001).

---

## 24 December 2026 — Channel B: the prompts that write and verify a news item

Files: `NOTIZIE_VOCE.md` (our title and text from the sources of a fact, text `dbcd674dfb91f876`),
`NOTIZIE_VERIFICA.md` (the second AI of DEC-015, text `24c629a6a6ce8100`). The two codes are the first 16
characters of the SHA-256 of the fenced block: `code-nodes/news-item.js` writes the one it used in
`pilot.scrittura.prompt` and `pilot.verifica.prompt` of every item.

What changed: both are new. The second model gets the original sources and every field of our item that
has a value (type, development and places too), never the summary of a scheda nor the doubts of the first
one, and answers one question at a time, without free text.

PROVISIONAL, the builder's, waiting for the owner: the lengths; no name of a person at all, stricter than
DEC-016 and DEC-108; no age, origin, home or quotation; a detail of one outlet attributed only when the
sources are more than one.

Why: the step that was missing between a fact and its item (DEC-015, DEC-042, DEC-108).

Revision: none. Only `staging_B_voce` uses them, off and with no run yet when this was written, and what
they give is a draft; which integer a published news item bumps is for the pull request that publishes one.

---

## 24 December 2026 — The municipality of a zone that straddles municipalities

File: `PROMPT_GEO_BLOCK.md`, «What to store» — outside the text sent to the model, which does
not change.

What changed: at zone level `municipality_code` follows `gazetteer.json` →
`resolution.store`: null, with the warning `municipality_undetermined` and the possible ones
in `municipality_candidates`, when nothing says in which municipality the item lies.

Why: DEC-054. The zone's `primary_municipality` was a guess for the six zones that straddle
municipalities, and an item could appear under a municipality it is not in.

Revision bumped: `geo_logic_revision` 5 → 6 (`code-nodes/geo-resolve.js`). The method changed,
not the zone, the neighbourhood or the reject of any item.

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

## 24 December 2026 — Sitting check: what denies a fact, and two questions first

File: `code-nodes/sitting-facts.js` (`CHECK` and the form of its answer). `READ` and
`REWRITE` do not change.

What changed:

- For a voted act the minute of the outcome of that act is enough. A true detail heard at
  another minute does not change the outcome: the model gives the minute in `altri_minuti`,
  and the code makes a doubt of one more than five minutes away from the fact.
- When only the main minute is wrong the outcome is «dubbio»; the code imposes it. The right
  one has its own field, `minuto_giusto`.
- Before it judges, the model says twice, for the transcript and for our title and
  summary, whether the thing is begun, taken up again or finished, and whether it is
  done, going on or still to do. The code compares the two and makes a doubt of a difference.

Why: on one sitting read twice (4043, 4050) the check had stopped two true facts, one for its
minute, and had not seen that works «begun» were works taken up again.

Revision bumped: **none, and none applies**, as below. `schema_version` stays
`pilot-sitting-facts-0.4`: the first reading does not change, so a saved one can be
checked again without asking the reader.

---

## 24 December 2026 — Sitting reader: private people, «all'unanimità», a second writing

File: `code-nodes/sitting-facts.js` (`READ`, `CHECK` and the new `REWRITE`). These
prompts live in the node that sends them, and this is their first entry.

What changed:

- `READ` and `CHECK`: nothing on who a person without a public office is, not even
  without the name (trade, kinship, story, illness, death). Who speaks for a committee,
  an association or a firm keeps that role, as DEC-105 wants: provisional. When a place
  is named after somebody, only the place, the day and what changes.
- `READ` and `CHECK`: «all'unanimità» only if the transcript says it.
- `REWRITE`, new: title and summary of a fact dropped only for copied words, once more
  in our words, with the same content. It gets those words and the places, not the
  transcript. The title of an act is to be said in other words, because the check for
  copied words pardons only the names of places.

Why: on the five recordings read on 24 December one fact told of a person who could be
recognised without a name, the second model called a vote unanimous that the
transcript does not call so, and one voted act was lost for copied words. In the two
runs since (4049, 4050) the first two did not come back, and `REWRITE` ran once.

Revision bumped: **none, and none applies.** `generation_revision` and
`geo_logic_revision` belong to the events pipeline. The node's `schema_version` goes to
`pilot-sitting-facts-0.4`, so a first reading made with the earlier words is not resumed.

---

## 24 December 2026 — Channel B grouping prompts added

Files: `NOTIZIE_SCHEDA.md` (the schede of a record, text `f20c13f0c75e1525`), `NOTIZIE_CONFRONTO.md` (the
judgment of a scheda against the facts already open, text `033c31adc664ee67`). The two codes are the
first 16 characters of the SHA-256 of the fenced block, which `staging_B_raggruppamento` carries byte
for byte; the row of every saved answer keeps the one of its prompt.

What changed: both are new. The first asks for the fields of `docs/pilota/B_RAGGRUPPAMENTO.md`,
section 3, but `case_status`, whose values the PR of the filter fixes (CONTRATTI.md, section 7 B,
«Raggruppamento»), plus the theme of DEC-050, point 1, `nel_comune` (R-C07) and `fatto_minore`, one
person stopped for a minor fact, which publishes nothing by itself. A day the record was only read
in is never sent as its day of publication.

PROVISIONAL, the builder's, asked to the owner: a round of checks that stops several persons is one
scheda, never one per person (R-C01, against the example of `docs/sources/CRONACA_PROCESSO_2026-10.md`,
section 2, phase 2: «un comunicato con sette arresti dà sette schede»); an older fact told as background
has none; a statement on past facts is `non_cronaca`; no age, nationality or home in the synthesis;
every fact of type `morte` waits for a person, even with a known cause; a rounded count of an operation
is no contradiction between two schede. The owner has decided the other two: what `fatto_minore` is
(DEC-055, question 4, and DEC-060) and a fact partly out of the Comune (DEC-055, question 5). The text
has not changed for it.

`persone` covers minors, sexual and domestic violence, suicides, the health of a person who can be
recognised, and a death whose cause is still open; the code adds the words of a minor in the synthesis
and every fact of type `morte`. It does not cover the other cases of DEC-034, point 5:
adult victims, witnesses, relatives, other sensitive data. For those only `fa_nomi` says that the text
gives a name.

What the synthesis must not have (names, ages, nationalities, words for a guilty person, homes, contacts) the prompt
forbids and the code points out (`sintesi_da_rivedere`): it does not refuse the answer, and it
sees about half of the cases, of every kind (on 40 new sentences of a reviewer, 9 bad ones out of 20 were not
seen), so no reader may take a synthesis for clean.

When a prompt changes, the answers already saved stay as they are and are not asked again: the report
counts those of another prompt, and asking them again means emptying their rows of `staging_B_schede` by
hand, which can change which record opens a fact.

Not tried yet: the numbers of the trial of 24 December are those of the text before this one, without
`nel_comune`, `fatto_minore` and the last rules of `persone`.

Why: the trial of the grouping (B-R2; DEC-039, DEC-040, DEC-043, DEC-050).

Revision: none. Neither writes an item: the schede and the judgments stay in the Data tables of
the trial, so no revision integer applies.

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

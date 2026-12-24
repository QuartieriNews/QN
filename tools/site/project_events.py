#!/usr/bin/env python3
"""Projection of canonical event files into the input of build_site.py.

Reads a folder of canonical event files (spec v2.5, canonical contract, schema_version
2.0) and writes the plain events JSON that build_site.py reads: {reference_date, events}.
The projection is derived when the pages are built and never stored in place of the
canonical fields (docs/pilota/CONTRATTI.md, section 2).

Dates in the projection are dates in Rome: every UTC instant is converted to
Europe/Rome before its day is taken (spec v2.5 T17).

    python tools/site/project_events.py --canonical <local copy of C Eventi/> \
        [--reference-date YYYY-MM-DD] --out <events.json>

The canonical files are not in the repository: they carry third-party titles (DEC-109).
"""
import argparse
import datetime as dt
import glob
import json
import os
import sys
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from projections import DRAFT, VERIFIED

ROME = ZoneInfo("Europe/Rome")
SCHEMA_VERSION = "2.0"
SMALL_HOURS = 6
GAZETTEER = os.path.join(os.path.dirname(__file__), "..", "..", "gazetteer", "gazetteer.json")
# DEC-053: the codes an event may be on the pages with while a person looks at it. Any other waits,
# also one the gazetteer does not let block.
SHOWN_IN_REVIEW = frozenset({"no_image", "duplicate_suspected"})


def parse_instant(instant):
    t = dt.datetime.fromisoformat(instant.replace("Z", "+00:00"))
    if t.tzinfo is None:
        raise ValueError(f"instant without an offset: {instant!r}")
    return t


def rome_date(instant):
    """The calendar day in Rome of a UTC instant ("2026-10-24T22:30:00Z" -> "2026-10-25")."""
    if not instant:
        return None
    return parse_instant(instant).astimezone(ROME).date().isoformat()


def rome_time(instant):
    """The time in Rome of a UTC instant ("2026-10-24T22:30:00Z" -> "00:30")."""
    return parse_instant(instant).astimezone(ROME).strftime("%H:%M") if instant else None


def last_rome_day(start, end):
    """The last day of an event in Rome. One that ends at midnight belongs to the day before,
    and one that ends in the small hours of the night it began to the day it began."""
    if not end:
        return None
    last = parse_instant(end).astimezone(ROME)
    if last.time() == dt.time(0):
        last -= dt.timedelta(days=1)
    elif start and last.hour < SMALL_HOURS and parse_instant(end) - parse_instant(start) < dt.timedelta(days=1):
        return rome_date(start)
    return max(last.date().isoformat(), rome_date(start) or "")


def next_occurrence_end(series, occurrences):
    """The end of the occurrence that next_occurrence points at, if it has one. An
    expired series (next_occurrence null) has none and drops out in publishable()."""
    if not series.get("next_occurrence"):
        return None
    nxt = parse_instant(series["next_occurrence"])
    for occ in occurrences or []:
        if occ.get("start_at_utc") and parse_instant(occ["start_at_utc"]) == nxt:
            return occ.get("end_at_utc")
    return None


def blocking_codes(gazetteer_path=GAZETTEER, blocks=True):
    """Reject codes that stop publication, or with `blocks` false the ones that only flag
    (gazetteer.json -> reject_reasons)."""
    g = json.load(open(gazetteer_path, encoding="utf-8"))
    return {r["code"] for r in g["reject_reasons"] if r["blocks_publication"] is blocks}


def waits_for_owner(doc):
    """Found by reading a page of the registry, or marked to be approved: DEC-102; DEC-024,
    point 3. The same rule as toApprove() in code-nodes/merge-duplicate-events.js."""
    mark = (doc.get("pilot") or {}).get("da_approvare")
    return not (mark is None or mark is False) or \
        (doc.get("source") or {}).get("discovery_strategy") == "registry_page"


def publishable(doc, blocking):
    """Active and not stopped by a blocking reject. requires_review routes an item to the
    queue (spec v2.5, operating model): it stays in the projection, see free_of_doubt()."""
    if (doc.get("lifecycle") or {}).get("status") != "active" or waits_for_owner(doc):
        return False
    series = doc.get("series")
    if series and not series.get("next_occurrence"):
        # All occurrences past: drops out like a finished single event (Phase 3.4).
        return False
    if (doc.get("pilot") or {}).get("duplicate_of"):
        # A secondary copy of an event another source leads is never published alone
        # (DEC-025, rule 3); the element it duplicates carries the event.
        return False
    reason = (doc.get("quality") or {}).get("reject_reason")
    return reason is None or reason not in blocking


def channel(doc):
    """Where a file was read: the host of its page, or the kind of its source."""
    source = doc.get("source") or {}
    try:
        host = urlsplit(source.get("url") or "").hostname or ""
    except ValueError:  # "https://[example.org/"
        host = ""
    return host.removeprefix("www.").removeprefix("m.") or source.get("type")


def verified(doc, by_id):
    """The second check passed (DEC-042) on the element, on the copy that leads it and on
    every copy that gave it a field (`lead` and `filled_from` of merge-duplicate-events.js,
    DEC-025). One that is not in the folder did not pass."""
    pilot = doc.get("pilot") or {}
    cited = set((pilot.get("filled_from") or {}).values())
    if pilot.get("lead") or pilot.get("lead_url") or pilot.get("duplicates"):
        cited.add(pilot.get("lead"))
    others = [by_id.get(c) or {} for c in cited]
    return all(((d.get("pilot") or {}).get("verifica") or {}).get("stato") == VERIFIED for d in (doc, *others))


def free_of_doubt(doc, flagging):
    """Nobody has to look at it first (DEC-015, DEC-042): it is not in the queue, or the only
    reasons for the review are a code of SHOWN_IN_REVIEW (`flagging`: the gazetteer does not let
    it block) and a doubt between two copies, which hides neither, in the queue or not (DEC-053;
    DEC-025, rule 4). A review without a reason waits."""
    quality, pilot = doc.get("quality") or {}, doc.get("pilot") or {}
    reason, asked, flags = quality.get("reject_reason"), quality.get("requires_review"), quality.get("review_flags")
    # `geo_recompute`: the fusion changed the place, the zone is still the old one.
    if pilot.get("geo_recompute") or not (reason is None or reason in SHOWN_IN_REVIEW & flagging):
        return False
    if asked is False:
        return not pilot.get("review_pending")
    if asked is not True or not isinstance(flags, list):
        return False
    merge = pilot.get("merge_review")  # there only when the fusion asked for the review: the flags of before are no reason
    reasons = set(flags) - set((merge or {}).get("flags") or []) - {"merge_deferred"}  # a wait, not a reason
    return reasons <= {"duplicate_doubt"} and (reason is not None or bool(reasons and merge))


def project(doc, by_id=None, flagging=frozenset()):
    """One canonical file -> one item of build_site.py's events list. `by_id` are all the
    files: the copies merged into this one (DEC-025) are the channels that report the event."""
    by_id = by_id or {}
    copies = [by_id[c] for c in (doc.get("pilot") or {}).get("duplicates") or [] if c in by_id]
    event = doc.get("event") or {}
    series = doc.get("series")
    geo = doc.get("geography") or {}
    source = doc.get("source") or {}
    # An end the source did not give is an assumption (Phase 3.3): not shown.
    exact = event.get("date_precision") == "exact"
    first = series.get("next_occurrence") if series else event.get("start_at_utc")
    # A source that gives only the day says so (docs/pilota/CONTRATTI.md, section 7 C).
    day_only = "start_time_unknown" in ((doc.get("quality") or {}).get("review_flags") or [])
    if series:
        # A series is one item at its next occurrence, with that occurrence's end
        # (spec v2.5 Phase 3.4, T37; docs/WORKFLOW_FIXES.md 2.5).
        end = last_rome_day(first, next_occurrence_end(series, doc.get("occurrences"))) if exact else None
    else:
        end = last_rome_day(first, event.get("end_at_utc")) if exact else None
    cost = event.get("cost_type")
    return {
        "id": doc["content_id"],
        "stato": VERIFIED if verified(doc, by_id) else DRAFT,
        "pubblicabile": free_of_doubt(doc, flagging),
        "title": (doc.get("article") or {}).get("title"),
        # A merged element publishes the link of the source that leads it (DEC-025 rule 1).
        "url": (doc.get("pilot") or {}).get("lead_url") or source.get("url"),
        "source": source.get("type"),
        "start": rome_date(first),
        "start_time": None if day_only else rome_time(first),
        "end": end,
        "venue": event.get("venue"),
        "organizer": event.get("organizer_name"),
        "publication_zone_id": geo.get("publication_zone_id"),
        "municipality_code": geo.get("municipality_code"),
        "geo_level": geo.get("geo_level"),
        "editorial_class": (doc.get("editorial") or {}).get("editorial_class"),
        "content_type": doc.get("content_type"),
        "is_free": True if cost == "free" else False if cost == "paid" else None,
        "reported_by": sorted({channel(d) for d in (doc, *copies)} - {None}),
    }


def build(docs, reference_date, blocking, flagging=frozenset()):
    """The projection, plus counts of what was left out and why."""
    events, skipped = [], {"schema_version": 0, "not_publishable": 0}
    by_id = {doc.get("content_id"): doc for doc in docs}
    for doc in docs:
        if doc.get("schema_version") != SCHEMA_VERSION:
            skipped["schema_version"] += 1
        elif not publishable(doc, blocking):
            skipped["not_publishable"] += 1
        else:
            events.append(project(doc, by_id, flagging))
    events.sort(key=lambda e: (e["start"] or "9999", e["id"]))
    return {"reference_date": reference_date, "events": events}, skipped


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--canonical", required=True, help="folder of canonical event files")
    ap.add_argument("--reference-date", default=dt.datetime.now(ROME).date().isoformat())
    ap.add_argument("--gazetteer", default=GAZETTEER)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    dt.date.fromisoformat(a.reference_date)
    if not os.path.isdir(a.canonical):
        # A missing folder must not look like an empty one (an empty site, no error).
        sys.exit(f"{a.canonical}: not a folder")
    docs, seen = [], {}
    out_path = os.path.realpath(a.out)
    for path in sorted(glob.glob(os.path.join(a.canonical, "*.json"))):
        if os.path.realpath(path) == out_path:
            # Our own output from an earlier run is not an input; a canonical file is,
            # and --out must never overwrite it.
            try:
                earlier = json.load(open(path, encoding="utf-8"))
            except (OSError, ValueError):
                earlier = None
            if not (isinstance(earlier, dict) and "events" in earlier and "content_id" not in earlier):
                sys.exit(f"{path}: --out would overwrite an input that is not an earlier projection")
            continue
        try:
            doc = json.load(open(path, encoding="utf-8"))
            if not isinstance(doc, dict) or not isinstance(doc.get("content_id"), str):
                raise ValueError("not a canonical file: no content_id")
            if doc.get("schema_version") == SCHEMA_VERSION:
                project(doc)  # fail here, with the file name, rather than mid-build
        except (OSError, ValueError, AttributeError, TypeError) as e:
            sys.exit(f"{path}: {e}")
        cid = doc["content_id"]
        if cid in seen:
            # One identity, one element (CONTRATTI.md, section 2): a duplicate is an error.
            sys.exit(f"{path}: content_id {cid} already in {seen[cid]}")
        seen[cid] = path
        docs.append(doc)
    out, skipped = build(docs, a.reference_date, blocking_codes(a.gazetteer), blocking_codes(a.gazetteer, False))
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"{len(out['events'])} events, skipped {skipped}", file=sys.stderr)


if __name__ == "__main__":
    main()

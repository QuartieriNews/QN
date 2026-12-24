#!/usr/bin/env python3
"""Executable acceptance for tools/site/project_events.py.

Rules under test: spec v2.5 T17 (UTC to Europe/Rome across the DST boundary), T37
(a series is one item at its next occurrence), Phase 3.3 (an assumed end is not
shown), DEC-042 (what was not checked, or is in doubt, says so) and
gazetteer.json -> reject_reasons (only blocking codes stop an item). Every example is
invented (DEC-109).
"""
import copy
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools", "site"))
import build_site as b  # noqa: E402
import project_events as p  # noqa: E402

BLOCKING, FLAGGING = p.blocking_codes(), p.blocking_codes(blocks=False)

BASE = {
    "schema_version": "2.0",
    "content_id": "qn:roma:evt:facebook:111",
    "content_type": "event",
    "stream": "events",
    "article": {"title": "Evento inventato"},
    "event": {"start_at_utc": "2026-10-15T16:00:00Z", "end_at_utc": "2026-10-15T18:00:00Z",
              "date_precision": "exact", "venue": "Luogo inventato", "cost_type": "free"},
    "series": None,
    "source": {"type": "facebook_event", "url": "https://example.org/e/111"},
    "geography": {"publication_zone_id": "za", "municipality_code": "V", "geo_level": "zone"},
    "editorial": {"editorial_class": "local_interest"},
    "quality": {"requires_review": False, "reject_reason": None},
    "lifecycle": {"status": "active"},
}


def doc(**changes):
    d = copy.deepcopy(BASE)
    for path, value in changes.items():
        node = d
        keys = path.split("__")
        for k in keys[:-1]:
            node = node[k]
        node[keys[-1]] = value
    return d


def test_T17_autumn_dst_boundary():
    # 25 October 2026: CEST (+2) until 01:00 UTC, CET (+1) after.
    assert p.rome_date("2026-10-24T22:30:00Z") == "2026-10-25"
    assert p.rome_date("2026-10-25T00:30:00Z") == "2026-10-25"
    assert p.rome_date("2026-10-25T22:30:00Z") == "2026-10-25"
    assert p.rome_date("2026-10-25T23:30:00Z") == "2026-10-26"


def test_T17_spring_dst_boundary():
    # 29 March 2026: CET (+1) until 01:00 UTC, CEST (+2) after.
    assert p.rome_date("2026-03-28T22:30:00Z") == "2026-03-28"
    assert p.rome_date("2026-03-28T23:30:00Z") == "2026-03-29"
    assert p.rome_date("2026-03-29T21:30:00Z") == "2026-03-29"
    assert p.rome_date("2026-03-29T22:30:00Z") == "2026-03-30"


def test_T17_an_instant_without_offset_is_refused():
    try:
        p.rome_date("2026-10-15T16:00:00")
    except ValueError:
        return
    raise AssertionError("a naive instant was accepted")


def test_T17_projected_time_is_the_rome_time_and_a_day_only_source_has_none():
    assert p.project(doc(event__start_at_utc="2026-10-24T22:30:00Z"))["start_time"] == "00:30"
    assert p.project(doc(event__start_at_utc="2026-12-26T17:00:00Z"))["start_time"] == "18:00"
    assert p.project(doc(quality__review_flags=["start_time_unknown"]))["start_time"] is None
    series = doc(series={"is_series": True, "next_occurrence": "2026-10-31T23:15:00Z"})
    assert p.project(series)["start_time"] == "00:15"


def test_an_event_that_ends_at_night_stays_on_its_day():
    def end(start, stop):
        return p.project(doc(event__start_at_utc=start, event__end_at_utc=stop))["end"]
    assert end("2026-12-31T21:00:00Z", "2026-12-31T23:00:00Z") == "2026-12-31"  # midnight in Rome
    assert end("2026-12-31T21:00:00Z", "2027-01-01T01:30:00Z") == "2026-12-31"  # 02:30
    assert end("2026-12-31T21:00:00Z", "2027-01-01T09:00:00Z") == "2027-01-01"  # the morning after is another day
    assert end("2026-12-29T17:00:00Z", "2026-12-31T23:00:00Z") == "2026-12-31"  # three days, to midnight
    assert end("2026-12-29T17:00:00Z", "2027-01-01T01:30:00Z") == "2027-01-01"  # over a day: the source's own day
    assert end("2026-10-24T20:00:00Z", "2026-10-25T01:30:00Z") == "2026-10-24"  # 02:30 after the clocks go back
    assert end("2026-10-25T17:00:00Z", "2026-10-25T23:00:00Z") == "2026-10-25"  # midnight in winter time
    assert end("2026-03-28T20:00:00Z", "2026-03-29T01:30:00Z") == "2026-03-28"  # 03:30 after they go forward
    assert end("2026-12-28T23:00:00Z", "2026-12-28T23:00:00Z") == "2026-12-29"  # begins and ends at one midnight
    night = doc(series={"is_series": True, "next_occurrence": "2026-10-30T20:00:00Z"},
                occurrences=[{"start_at_utc": "2026-10-30T20:00:00Z", "end_at_utc": "2026-10-31T01:30:00Z"}])
    assert p.project(night)["end"] == "2026-10-30"  # a series, to 02:30


def test_the_channels_of_the_merged_copies_are_counted():
    kept = doc(content_id="qn:roma:evt:web:aaaa", source={"type": "web_page", "url": "https://www.esempio.it/e"},
               pilot={"duplicates": ["qn:roma:evt:facebook:1", "qn:roma:evt:facebook:2", "missing"]})
    copies = [doc(content_id=f"qn:roma:evt:facebook:{i}", source={"type": "facebook_event", "url": f"https://www.facebook.com/events/{i}"},
                  pilot={"duplicate_of": "qn:roma:evt:web:aaaa"}) for i in (1, 2)]
    out, _ = p.build([kept, *copies], "2026-10-13", BLOCKING)
    assert [e["reported_by"] for e in out["events"]] == [["esempio.it", "facebook.com"]], out
    assert p.project(doc(source={"type": "web_page", "url": "https://[x"}))["reported_by"] == ["web_page"]


def test_dec_042_an_event_nobody_checked_is_a_draft():
    assert p.project(doc())["stato"] == "bozza non verificata"
    assert p.project(doc(pilot={"verifica": {"stato": "altro"}}))["stato"] == "bozza non verificata"
    assert p.project(doc(pilot={"verifica": {"stato": "verificato"}}))["stato"] == "verificato"


def merged(*docs):
    """The same documents after the real merge, code-nodes/merge-duplicate-events.js."""
    import json, subprocess
    node = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "code-nodes", "merge-duplicate-events.js")
    run = "const {mergeDuplicateEvents: m} = require(process.argv[1]); console.log(JSON.stringify(m(JSON.parse(process.argv[2]))))"
    r = subprocess.run(["node", "-e", run, node, json.dumps(docs)], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def found(i, kind, day, stato="verificato", **event):
    """The event of BASE as the source `kind` tells it, written on that day of October."""
    return doc(content_id=i, source={"type": kind, "url": f"https://{i}.example.org/"}, event={**BASE["event"], **event}, quality__review_flags=[],
               pilot={"source_title": "Evento inventato", "first_written_at": f"2026-10-{day:02d}T08:00:00Z", "verifica": {"stato": stato}})


def test_dec_042_a_merged_event_is_checked_only_if_the_lead_and_every_copy_that_gave_a_field_are():
    who, no = {"organizer_name": "Associazione inventata"}, "bozza non verificata"
    web, fb = "web_page", "facebook_event"
    for name, docs, by, stato in (
            ("two, the other gave a field", [found("a", web, 1), found("b", fb, 2, **who)], "b", "verificato"),
            ("two, the other gave a field unchecked", [found("a", web, 1), found("b", fb, 2, no, **who)], "b", no),
            ("two, the other gave nothing", [found("a", web, 1, **who), found("b", fb, 2, no)], None, "verificato"),
            ("two, the lead unchecked", [found("a", fb, 1), found("b", web, 2, no, **who)], "b", no),
            ("two, the one that stays unchecked", [found("a", fb, 1, no), found("b", web, 2, **who)], "b", no),
            ("three, the third gave a field", [found("a", web, 1), found("b", "culture_roma", 2, no), found("c", fb, 3, **who)], "c", "verificato"),
            ("three, the third unchecked", [found("a", web, 1), found("b", "culture_roma", 2), found("c", fb, 3, no, **who)], "c", no),
            ("three, neither the first nor the lead", [found("a", fb, 1), found("b", web, 2), found("c", "culture_roma", 3, no, **who)], "c", no)):
        docs = merged(*docs)
        pilot = docs[0]["pilot"]
        assert len(pilot["duplicates"]) == len(docs) - 1 and pilot["filled_from"].get("event.organizer_name") == by, (name, pilot)
        out, _ = p.build(docs, "2026-10-13", BLOCKING, FLAGGING)
        assert [(e["id"], e["stato"]) for e in out["events"]] == [("a", stato)], (name, out)
        if by:
            out, _ = p.build([d for d in docs if d["content_id"] != by], "2026-10-13", BLOCKING, FLAGGING)
            assert [e["stato"] for e in out["events"]] == [no], (name, "the copy is not in the folder", out)
    for pilot in ({"duplicates": ["b"]}, {"lead_url": "https://example.org/b"}):  # nobody says who leads
        assert p.project(doc(pilot={"verifica": {"stato": "verificato"}, **pilot}))["stato"] == no, pilot


def test_dec_053_only_a_missing_image_or_a_suspected_copy_leaves_an_event_out_of_the_queue():
    assert p.SHOWN_IN_REVIEW == {"no_image", "duplicate_suspected"} and p.SHOWN_IN_REVIEW <= FLAGGING and not FLAGGING & BLOCKING
    code = "no_image"
    cases = [(False, None, [], True), (True, None, [], False), (None, None, [], False), (1, code, [], False), (True, "unknown_code", [], False),
             (False, "unknown_code", [], False), (True, code, ["geo_conflict"], False), (True, code, None, False)] + [(True, c, [], True) for c in p.SHOWN_IN_REVIEW]
    for asked, reason, flags, free in cases:
        d = doc(quality={"requires_review": asked, "reject_reason": reason, "review_flags": flags})
        out, _ = p.build([d, doc(content_id="b", **{**{f"quality__{k}": v for k, v in d["quality"].items()}, "pilot": {"review_pending": True}})],
                         "2026-10-13", BLOCKING, FLAGGING)
        assert {e["id"]: e["pubblicabile"] for e in out["events"]} == {d["content_id"]: free, "b": free and asked}, (asked, reason, flags)
    assert not p.project(doc(quality={"requires_review": False, "reject_reason": None, "review_flags": []}, pilot={"geo_recompute": True}))["pubblicabile"]
    assert not p.project(doc(quality={"requires_review": True, "reject_reason": code, "review_flags": []}), None, FLAGGING - {code})["pubblicabile"], "a code the gazetteer no longer has"


def test_dec_053_a_reason_nobody_foresaw_waits_also_when_the_gazetteer_does_not_let_it_block():
    import json, tempfile
    with tempfile.TemporaryDirectory() as tmp:
        fake, out, folder = (os.path.join(tmp, name) for name in ("gazetteer.json", "out.json", "canonical"))
        gazetteer = json.load(open(p.GAZETTEER, encoding="utf-8"))
        gazetteer["reject_reasons"].append({"code": "invented_code", "blocks_publication": False})
        json.dump(gazetteer, open(fake, "w", encoding="utf-8"))
        os.mkdir(folder)
        for i, (reason, flags) in enumerate([("no_image", []), ("invented_code", []), ("no_image", ["invented_code"]), (None, ["invented_code"])]):
            d = doc(content_id=str(i), quality={"requires_review": True, "reject_reason": reason, "review_flags": flags})
            json.dump(d, open(os.path.join(folder, f"{i}.json"), "w", encoding="utf-8"))
        r = _run(folder, out, "--gazetteer", fake)
        assert r.returncode == 0, r.stderr
        assert [e["pubblicabile"] for e in json.load(open(out, encoding="utf-8"))["events"]] == [True, False, False, False]
        gazetteer["reject_reasons"] = [dict(x, blocks_publication=True) for x in gazetteer["reject_reasons"]]
        json.dump(gazetteer, open(fake, "w", encoding="utf-8"))
        assert _run(folder, out, "--gazetteer", fake).returncode == 0
        assert [(e["id"], e["pubblicabile"]) for e in json.load(open(out, encoding="utf-8"))["events"]] == [("3", False)], "the gazetteer may stop one of the two"


def test_dec_025_rule_4_two_events_in_doubt_both_appear_in_the_queue_or_not():
    early, late = found("a", "web_page", 1), found("b", "facebook_event", 2, start_at_utc="2026-10-15T20:00:00Z", end_at_utc="2026-10-15T22:00:00Z")
    early["quality"]["review_flags"] = ["identity_from_listing"]  # it was there before, and nobody has to look at it
    shown = lambda docs: [p.project(d, None, FLAGGING)["pubblicabile"] for d in docs]
    first = merged(early, late)
    assert all("duplicate_doubt" in d["quality"]["review_flags"] and d["quality"]["requires_review"] for d in first), first
    assert shown(first) == [True, True]
    first[0]["pilot"]["review_pending"] = True  # its row waits in the queue (docs/pilota/CONTRATTI.md, section 7 C)
    again = merged(*first)
    assert shown(again) == [True, True], again
    corrected = copy.deepcopy(again)  # the source corrects the hour: now they are the same event, and the group waits for the queue
    corrected[1]["event"].update(start_at_utc=corrected[0]["event"]["start_at_utc"], end_at_utc=corrected[0]["event"]["end_at_utc"])
    corrected = merged(*corrected)
    assert "merge_deferred" in corrected[0]["quality"]["review_flags"] and shown(corrected) == [True, True], corrected
    again[0]["quality"]["review_flags"].append("geo_conflict")
    assert shown(again) == [False, True], again
    late["pilot"]["review_pending"] = True  # a row of another kind
    assert not p.project(late, None, FLAGGING)["pubblicabile"]
    late["quality"].update(requires_review=True, review_flags=["duplicate_doubt"])  # asked for before the doubt, nobody knows why
    assert not p.project(late, None, FLAGGING)["pubblicabile"]
    again[1]["quality"]["review_flags"] = []  # the doubt has gone, and nobody withdrew the review
    assert shown(again) == [False, False], again


def test_dec_102_the_organiser_is_projected_for_the_credit():
    assert p.project(doc(event__organizer_name="Associazione inventata"))["organizer"] == "Associazione inventata"
    assert p.project(doc())["organizer"] is None


def test_T17_projected_start_is_the_rome_day_not_the_utc_day():
    e = p.project(doc(event__start_at_utc="2026-10-24T22:30:00Z", event__end_at_utc="2026-10-24T23:30:00Z"))
    assert (e["start"], e["end"]) == ("2026-10-25", "2026-10-25"), e


def test_dec_054_an_event_without_a_municipality_is_projected_without_one():
    # T-GEO-20: the zone is there and the event is published; the candidates stay in the canonical file
    d = doc(geography={"publication_zone_id": "za", "municipality_code": None, "municipality_candidates": ["V", "VII"], "geo_level": "zone"})
    built, _ = p.build([d], "2026-10-01", set())
    assert [(e["publication_zone_id"], e["municipality_code"], "municipality_candidates" in e) for e in built["events"]] == [("za", None, False)]


def test_phase_3_3_assumed_end_is_not_shown():
    e = p.project(doc(event__date_precision="start_only"))
    assert (e["start"], e["end"]) == ("2026-10-15", None), e


def test_T37_series_is_one_item_at_its_next_occurrence():
    d = doc(content_id="qn:roma:evt:facebook:222-series",
            series={"is_series": True, "next_occurrence": "2026-10-31T23:15:00Z"})
    e = p.project(d)
    assert (e["id"], e["start"], e["end"]) == ("qn:roma:evt:facebook:222-series", "2026-11-01", None), e


def test_T37_series_takes_the_end_of_its_next_occurrence():
    d = doc(content_id="qn:roma:evt:facebook:333-series",
            series={"is_series": True, "next_occurrence": "2026-10-30T20:00:00Z"},
            occurrences=[{"start_at_utc": "2026-10-23T19:00:00.000Z", "end_at_utc": "2026-10-23T21:00:00Z", "status": "scheduled"},
                         {"start_at_utc": "2026-10-30T20:00:00.000Z", "end_at_utc": "2026-11-01T12:00:00Z", "status": "scheduled"}])
    e = p.project(d)
    assert (e["start"], e["end"]) == ("2026-10-30", "2026-11-01"), e
    e = p.project(dict(d, event=dict(d["event"], date_precision="start_only")))
    assert (e["start"], e["end"]) == ("2026-10-30", None), e


def test_T37_series_with_no_future_occurrence_drops_out():
    d = doc(series={"is_series": True, "next_occurrence": None})
    out, skipped = p.build([d], "2026-10-13", BLOCKING)
    assert out["events"] == [] and skipped["not_publishable"] == 1, (out, skipped)


def test_only_blocking_rejects_stop_an_item():
    assert "outside_rome" in BLOCKING and "no_image" not in BLOCKING
    docs = [doc(content_id="a", quality__reject_reason="outside_rome"),
            doc(content_id="b", quality__reject_reason="no_image"),
            doc(content_id="c", quality__requires_review=True)]
    out, skipped = p.build(docs, "2026-10-13", BLOCKING)
    assert [e["id"] for e in out["events"]] == ["b", "c"], out
    assert skipped == {"schema_version": 0, "not_publishable": 1}, skipped


def test_dec_025_a_secondary_copy_is_not_published_alone():
    main = doc(content_id="qn:roma:evt:web:aaaa", source={"type": "web_page", "url": "https://esempio.it/e"},
               pilot={"duplicates": ["qn:roma:evt:facebook:1"]})
    copy = doc(content_id="qn:roma:evt:facebook:1", pilot={"duplicate_of": "qn:roma:evt:web:aaaa"})
    out, skipped = p.build([main, copy], "2026-10-13", BLOCKING)
    assert [e["id"] for e in out["events"]] == ["qn:roma:evt:web:aaaa"], out
    assert skipped["not_publishable"] == 1, skipped


def test_dec_024_an_event_that_waits_for_the_owner_is_not_published():
    marked = [doc(content_id=f"m{i}", pilot={"da_approvare": v}) for i, v in enumerate((True, "sì", 1, 0, "", {}))]
    page = doc(content_id="page")
    page["source"]["discovery_strategy"] = "registry_page"
    approved = [doc(content_id=f"ok{i}", pilot={"da_approvare": v}) for i, v in enumerate((False, None))]
    out, skipped = p.build(marked + [page] + approved, "2026-10-13", BLOCKING)
    assert [e["id"] for e in out["events"]] == ["ok0", "ok1"], out
    assert skipped["not_publishable"] == len(marked) + 1, skipped


def test_dec_025_a_merged_element_publishes_the_lead_link():
    kept = doc(content_id="qn:roma:evt:facebook:2", pilot={"lead": "qn:roma:evt:web:bbbb", "lead_url": "https://esempio.it/evento"})
    assert p.project(kept)["url"] == "https://esempio.it/evento"
    assert p.project(doc())["url"] == "https://example.org/e/111"


def test_inactive_and_other_schema_versions_are_left_out():
    docs = [doc(content_id="a", lifecycle__status="removed"), doc(content_id="b", schema_version="1.4")]
    out, skipped = p.build(docs, "2026-10-13", BLOCKING)
    assert out["events"] == [] and skipped == {"schema_version": 1, "not_publishable": 1}, (out, skipped)


def test_cost_type_maps_to_is_free():
    assert p.project(doc(event__cost_type="free"))["is_free"] is True
    assert p.project(doc(event__cost_type="paid"))["is_free"] is False
    assert p.project(doc(event__cost_type="donation"))["is_free"] is None
    assert p.project(doc(event__cost_type="unknown"))["is_free"] is None


def test_a_missing_canonical_folder_is_an_error():
    import subprocess
    tool = os.path.join(os.path.dirname(__file__), "..", "tools", "site", "project_events.py")
    r = subprocess.run([sys.executable, tool, "--canonical", "/nonexistent/C Eventi", "--out", os.devnull],
                       capture_output=True, text=True)
    assert r.returncode != 0 and "not a folder" in r.stderr, (r.returncode, r.stderr)


def test_T37_an_expired_series_does_not_stop_the_folder():
    import json, subprocess, tempfile
    tool = os.path.join(os.path.dirname(__file__), "..", "tools", "site", "project_events.py")
    with tempfile.TemporaryDirectory() as folder:
        expired = doc(content_id="qn:roma:evt:facebook:444-series",
                      series={"is_series": True, "next_occurrence": None}, occurrences=[])
        json.dump(expired, open(os.path.join(folder, "a.json"), "w"))
        json.dump(doc(), open(os.path.join(folder, "b.json"), "w"))
        out = os.path.join(folder, "out.json")
        r = subprocess.run([sys.executable, tool, "--canonical", folder, "--reference-date", "2026-10-13", "--out", out],
                           capture_output=True, text=True)
        assert r.returncode == 0, r.stderr
        assert [e["id"] for e in json.load(open(out))["events"]] == ["qn:roma:evt:facebook:111"], open(out).read()


def _run(folder, out, *more):
    import subprocess
    tool = os.path.join(os.path.dirname(__file__), "..", "tools", "site", "project_events.py")
    return subprocess.run([sys.executable, tool, "--canonical", folder, "--reference-date", "2026-10-13", "--out", out, *more],
                          capture_output=True, text=True)


def test_an_output_inside_the_folder_is_not_read_back_on_retry():
    import json, tempfile
    with tempfile.TemporaryDirectory() as folder:
        json.dump(doc(), open(os.path.join(folder, "a.json"), "w"))
        out = os.path.join(folder, "events.json")
        first, second = _run(folder, out), _run(folder, out)
        assert first.returncode == 0 and second.returncode == 0, (first.stderr, second.stderr)
        assert len(json.load(open(out))["events"]) == 1


def test_out_never_overwrites_a_canonical_input():
    import json, tempfile
    with tempfile.TemporaryDirectory() as folder:
        target = os.path.join(folder, "a.json")
        json.dump(doc(), open(target, "w"))
        before = open(target).read()
        r = _run(folder, target)
        assert r.returncode != 0 and "would overwrite" in r.stderr, (r.returncode, r.stderr)
        assert open(target).read() == before


def test_a_duplicate_content_id_is_an_error():
    import json, tempfile
    with tempfile.TemporaryDirectory() as folder:
        json.dump(doc(), open(os.path.join(folder, "a.json"), "w"))
        json.dump(doc(), open(os.path.join(folder, "b.json"), "w"))
        r = _run(folder, os.path.join(folder, "..", "out_dup.json"))
        assert r.returncode != 0 and "already in" in r.stderr, (r.returncode, r.stderr)


def test_projection_feeds_the_prototype():
    zones = {"za": {"publication_zone_id": "za", "name_display": "Za", "primary_municipality": "V"}}
    out, _ = p.build([doc()], "2026-10-13", BLOCKING)
    assert out["reference_date"] == "2026-10-13"
    sections, _ = b.events_block("za", zones, out["events"], "2026-10-13", "2026-10-27")
    assert [e["id"] for r in sections[0]["rows"] for e in r["events"]] == ["qn:roma:evt:facebook:111"], sections


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
        print("ok", t.__name__)
    print(f"{len(tests)} passed")

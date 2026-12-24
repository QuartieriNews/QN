#!/usr/bin/env python3
"""
geo_parity.py — what the Python geography answers on the cases of tests/geo_parity.json, so
that tests/test_geo_parity.js can hold code-nodes/geo-resolve.js to it without running Python.

    python tests/geo_parity.py            # rewrites tests/geo_parity.json
    python tests/geo_parity.py --check    # exits 1 when the saved answers are stale; in `npm test`

The Python sides: tests/zone_distribution.py (guard_verdict, match_zone, norm, build_index) and, of
tools/geo-assign/qngeo.py, only norm and the table of localities (Atlas._build_localities):
streets, points and localita() need the cartography package. The cases are the hand-marked golden
set, by index, every name of the six pilot pages (DEC-048), and invented records.

A case with `why` is one where the two do not agree, and `why` says which one is right; `js` is
what the JavaScript answers. The Python is not corrected here. Left out, because the JavaScript
is more tolerant by choice: spaces around `countryCode` and `placeType`, coordinates written as
text (guard_verdict stops on them), and an event with both `title` and `name`.
"""
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.dont_write_bytecode = True
sys.path[:0] = [str(ROOT / "tests"), str(ROOT / "tools" / "geo-assign")]

import qngeo  # noqa: E402
from zone_distribution import build_index, guard_verdict, match_zone, norm  # noqa: E402

OUT = ROOT / "tests" / "geo_parity.json"
G = json.loads((ROOT / "gazetteer" / "gazetteer.json").read_text(encoding="utf-8"))
GOLDEN = json.loads((ROOT / "tests" / "golden_set_geographic.json").read_text(encoding="utf-8"))
INDEX = build_index(G)
STOP = {norm(s) for s in G["free_text_stoplist"]}
NEVER = {norm(s) for s in G["never_substring"]}
PILOT = ["prati", "centocelle", "ostia", "garbatella", "monteverde", "montesacro"]
ROME = {"latitude": 41.89, "longitude": 12.47, "countryCode": "IT"}


def ev(title="", description="", address=None, **loc):
    return {"name": title, "description": description, "address": address, "location": {**ROME, **loc}}


INVENTED = {
    "exact in address": ev(name="Sala Inventata", address="Garbatella"),
    "exact in streetAddress": ev(name="Sala Inventata", streetAddress="Val Melaina"),
    "the first field wins": ev(name="Tufello", address="Garbatella"),
    "Prati Fiscali exact": ev(name="Prati Fiscali"),
    "Ostia Antica exact": ev(name="ostia antica"),
    "Monte Sacro apart": ev(name="MONTE  SACRO"),
    "Montesacro hyphen": ev(name="Monte-Sacro"),
    "Montesacro Alto is not a key": ev(name="Montesacro Alto"),
    "Colle del Sole": ev(name="Colle del Sole"),
    "Colle del Sole with its zone": ev(name="Colle del Sole (Pisana)"),
    "Corcolle": ev(name="Corcolle"),
    "a comma after the name": ev(name="Garbatella, Roma"),
    "Eur Montagnola": ev(name="Via Inventata 30 - Eur Montagnola, 00147 Rome, Italy"),
    "stoplist in the title": ev("Nei prati di Marconi, 10 EUR", name="Sala Inventata"),
    "stoplist in the address": ev(name="Sala Inventata", address="Via Inventata, Prati"),
    "exact in location.address": {"name": "", "location": {
        **ROME, "name": "Sala Inventata", "address": "Garbatella"}},
    "zone in the description": ev(description="Festa a Garbatella", name="Sala Inventata"),
    "stoplist in the description": ev(description="Nei prati di Marconi", name="Sala Inventata"),
    "a name of three words": ev(name="Sala Inventata, Parco delle Valli"),
    "zone in the title": ev("Festa a Garbatella", name="Sala Inventata"),
    "two zones in the text": ev("Da Garbatella a Tufello", name="Sala Inventata"),
    "Italia in the address": ev(name="Via Inventata 5, 00100 Roma RM, Italia"),
    "Italia alone": ev(name="Italia"),
    "typographic apostrophe": ev(name="Conca d’Oro"),
    "decomposed accents": ev(name="Cinecitta\u0300"),
    "nothing": ev(name=""),
    "no location": {"name": "Festa", "description": "", "location": None},
    "city tail": ev(name="Sala Inventata", city="Rome, NY, United States"),
    "city tail in Rome": ev(name="Sala Inventata", city="Quartiere Inventato, Roma"),
    "city tail that is a key": ev(name="Sala Inventata", city="Sala, EUR"),
    "city with two commas": ev(name="Sala Inventata", city="Sala, NY, Roma"),
    "city without a comma": ev(name="Sala Inventata", city="Milano"),
    "foreign segment": ev(name="Sala Inventata, Firenze"),
    "foreign word in a name": ev(name="Bar Paris Inventato"),
    "no country": ev(name="Sala Inventata", countryCode=None),
    "empty country": ev(name="Sala Inventata", countryCode=""),
    "place type city": ev(name="Roma", placeType="CITY"),
    "outside": ev(name="Garbatella", latitude=45.4, longitude=9.1),
    "on the edge of the box": ev(name="Garbatella", latitude=42.1, longitude=12.15),
    "centroid": ev(name="Garbatella", latitude=41.9, longitude=12.5),
    "near the centroid": ev(name="Garbatella", latitude=41.90001, longitude=12.5),
    "past the tolerance of the centroid": ev(name="Garbatella", latitude=41.900003, longitude=12.5),
    "within the tolerance of the centroid": ev(name="Garbatella", latitude=41.9000005, longitude=12.5),
    "on the east edge of the box": ev(name="Garbatella", longitude=G["guards"]["rome_bbox"]["max_lng"]),
    "city type on a centroid": ev(name="Roma", placeType="CITY", latitude=41.9, longitude=12.5),
    "no coordinates": ev(name="Garbatella", latitude=None, longitude=None, countryCode=None),
    "zero coordinates": ev(name="Garbatella", latitude=0, longitude=0),
}

# match_zone() counts every key it finds, also one that is only part of a longer name it found.
# tools/sources-study/report2/SPECIFICA_NOMI_E_TERRITORIO.md (DEC-105), «Corrispondenza
# Municipio/quartiere», and localities() of tools/geo-assign/stage1.py count the longer one only.
LONGER = "a name inside a longer one that is also a place does not count (SPECIFICA_NOMI_E_TERRITORIO.md)"
# match_zone() reads the name of a Municipio as a neighbourhood. No contract speaks of it: the
# JavaScript takes the idea of localities() of tools/geo-assign/stage1.py («nome del municipio»), not
# its exact rule: after a comma the name is a place, an Arabic number counts, and «Municipio Roma»
# without a number does not. It touches the clue and the choice to ask the model, never a zone.
OFFICE = "the name after a Municipio's number is the administration's, an idea of tools/geo-assign/stage1.py"
# match_zone() takes any field that is a whole key. never_substring_note says so of every field, but its
# example is `location.name`: in a field of the address the same word is the country.
COUNTRY = "«Italia» alone in a field of the address is the country: a choice, never_substring_note has only location.name"
DIVERGE = {
    "Prati Fiscali in a street": (ev(name="Via dei Prati Fiscali 1000"), ["field_contains", ["montesacro"]], LONGER),
    "Nuovo Salario in the title": (ev("Festa a Nuovo Salario", name="Sala Inventata"),
                                   ["text_contains", ["montesacro"]], LONGER),
    "Ponte Milvio in the title": (ev("Mercatino a Ponte Milvio", name="Sala Inventata"),
                                  ["text_contains", ["roma-nord"]], LONGER),
    "the name of a Municipio": (ev("Festa del Municipio XIII Aurelio", name="Sala Inventata"), None, OFFICE),
    "Italia alone in address": (ev(name="Sala Inventata", address="Italia"), None, COUNTRY),
    "Italia alone in streetAddress": (ev(name="Sala Inventata", streetAddress="ITALIA"), None, COUNTRY),
}

NORMS = ["S. Angelo", "Tor de' Schiavi", "Conca d'Oro", "Conca d’Oro", "  EUR  ", "Cinecittà", "CINECITTÀ", "",
         "Tuscolano–Quadraro", "Tor\u00a0Pignattara", "Straße", "ﬁera", "№ 5", "Ｏｓｔｉａ", "a_b", "🎉Prati🎉", "İstanbul"]


DROPPED = "gazetteer.json, resolution.lookup.keys: casefold, punctuation to space; qngeo.norm drops the character"


def norm_row(s):
    a, b = norm(s), qngeo.norm(s)
    return [s, a, b] if a == b else [s, a, b, DROPPED]


def python_answer(e):
    """The answers of zone_distribution.py; tier B as in test_guards.py, after a registry miss."""
    zid, how, tier = match_zone(e, INDEX, STOP, NEVER)
    a = guard_verdict(e, G["guards"], INDEX, tier="A")
    return {"guard_a": a, "guard_b": guard_verdict(e, G["guards"], INDEX, tier="B"),
            "match": [tier, how, zid] if tier else None}


def golden_event(i):
    return {"name": i["title"], "description": "", "location": {
        "name": i["venue"], "latitude": i["lat"], "longitude": i["lng"],
        "countryCode": i["country_code"], "placeType": i["place_type"]}}


def qngeo_names():
    """The locality table of qngeo.py on this repository's gazetteer, without the package."""
    at = qngeo.Atlas.__new__(qngeo.Atlas)
    at.gaz = G
    at.pages = {p["publication_zone_id"]: p for p in G["publication_zones"]}
    at.active = {k for k, p in at.pages.items() if p["is_page"]}
    at._build_localities()
    return {k: sorted(v) for k, v in at.loc.items()}


def digest(table):
    lines = "\n".join(f"{k}={','.join(sorted(v))}" for k, v in sorted(table.items()))
    return hashlib.sha256(lines.encode("utf-8")).hexdigest()


def build():
    pilot = [z["name_display"] for z in G["publication_zones"] if z["publication_zone_id"] in PILOT]
    for n in G["neighbourhoods"]:
        if n["publication_zone_id"] in PILOT:
            pilot += [n["name_display"]] + [a for a in n["aliases"].split("|") if a.strip()]
    events = [{"id": k, "event": e, **python_answer(e)} for k, e in INVENTED.items()]
    events += [{"id": k, "event": e, **python_answer(e), "js": js, "why": why} for k, (e, js, why) in DIVERGE.items()]
    return {
        "generated_by": "tests/geo_parity.py — do not hand-edit",
        "index_zone_distribution": digest(INDEX),
        "index_qngeo": digest(qngeo_names()),
        "norm": [norm_row(s) for s in NORMS],
        "pilot": [[name, *python_answer(ev(name=name))["match"]] for name in dict.fromkeys(pilot)],
        "golden": [[i["index"], *python_answer(golden_event(i)).values()] for i in GOLDEN["items"]],
        "events": events,
    }


def dump(data):
    """One case per line, so that a diff shows the case that moved."""
    out = []
    for k, v in data.items():
        if isinstance(v, list):
            rows = ",\n".join("  " + json.dumps(x, ensure_ascii=False) for x in v)
            out.append(f' "{k}": [\n{rows}\n ]')
        else:
            out.append(f' "{k}": {json.dumps(v, ensure_ascii=False)}')
    return "{\n" + ",\n".join(out) + "\n}\n"


if __name__ == "__main__":
    fresh = dump(build())
    if "--check" in sys.argv[1:]:
        same = OUT.is_file() and OUT.read_text(encoding="utf-8") == fresh
        print("ALL PASS" if same else "STALE: run python tests/geo_parity.py")
        sys.exit(0 if same else 1)
    OUT.write_text(fresh, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}")

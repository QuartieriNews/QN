#!/usr/bin/env python3
"""Executable acceptance for tools/site/build_site.py. Every example is invented (DEC-109).

Rules under test: DEC-014 (floor of the Events block and its declared fallback), DEC-018
(address of a page), DEC-031 (private pilot, only its pages), DEC-006 (an empty block says
so), DEC-019 (the note on the method), DEC-042 (only checked and publishable items), DEC-048
(which municipalities are read), DEC-050 (whose news), DEC-102 and DEC-108 (credits and
sources), and what tools/site/README.md promises about dates, labels, look and accessibility.
"""
import json
import os
import re
import subprocess
import sys
import tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, os.path.join(ROOT, "tools", "site"))
import build_site as b  # noqa: E402
import projections as p  # noqa: E402

ZONES = {
    "za": {"publication_zone_id": "za", "name_display": "Za", "primary_municipality": "V"},
    "zb": {"publication_zone_id": "zb", "name_display": "Zb", "primary_municipality": "V"},
    "zc": {"publication_zone_id": "zc", "name_display": "Zc", "primary_municipality": "VI"},
}
REF, END = "2026-12-24", "2027-01-07"


def ev(i, zone, mun, level="zone", start="2026-12-28", end=None, venue=None, rep=("a",), cls="local_interest", **more):
    return {"id": i, "title": i, "url": "", "source": "x", "start": start, "end": end, "venue": venue,
            "publication_zone_id": zone, "municipality_code": mun, "geo_level": level,
            "editorial_class": cls, "content_type": "event", "is_free": None, "reported_by": list(rep),
            "stato": "verificato", "pubblicabile": True, **more}


def told(i, zone, mun, level="zone", date="2026-12-20", stato="verificato", **more):
    """One item of the news, sessions or acts files."""
    return {"id": i, "stato": stato, "pubblicabile": True, "title": i, "date": date, "publication_zone_id": zone, "municipality_code": mun,
            "geo_level": level, "sources": [{"name": "Testata inventata", "url": "https://example.org/n"}], **more}


def many(prefix, n, zone, mun, level="zone", **more):
    return [ev(f"{prefix}{i:02d}", zone, mun, level, **more) for i in range(n)]


def section(events, level="zone", zone="za"):
    sections, _ = b.events_block(zone, ZONES, events, REF, END)
    return next((s for s in sections if s["level"] == level), None)


def ids(s):
    return sorted([e["id"] for e in s["featured"]] + [e["id"] for r in s["rows"] for e in r["events"]]) if s else []


def levels(events, zone="za"):
    return [s["level"] for s in b.events_block(zone, ZONES, events, REF, END)[0]]


def page(events, zone="za", news=(), administration=()):
    data = {"events": events, "news": list(news), "administration": list(administration), "days": {}}
    return b.document("t", b.page_main(zone, ZONES, data, REF, END, [("Zb", "../zb/index.html")],
                                       "../index.html", "../index.html#metodo"), "")


def text(html):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html.split("<body>")[1]))


def build(events, pages, out, *options, day_of=REF, **texts):
    """Run the command; `texts` are the items of --news, --sessions and --acts, of the day `day_of` (one, or one for each)."""
    args = [sys.executable, os.path.join(ROOT, "tools", "site", "build_site.py"), "--pages", pages, *options]
    for name, key, items in [("events", "events", events)] + [(k, "items", v) for k, v in texts.items()]:
        path = os.path.join(out, f"{name}.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"reference_date": REF if name == "events" else day_of[name] if isinstance(day_of, dict) else day_of, key: items}, f)
        args += [f"--{name}", path]
    r = subprocess.run(args + ([] if "--single" in options else ["--out", out]), capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    return r.stdout


def refused(call, *args):
    try:
        call(*args)
    except (ValueError, AssertionError) as e:  # build() raises the second, with what the command said
        return str(e)
    raise AssertionError(f"accepted: {args}")


def read(*path):
    with open(os.path.join(*path), encoding="utf-8") as f:
        return f.read()


# --- which events, and in what order ------------------------------------------------------

def test_dec_014_zone_first_then_municipality_then_city():
    evs = [ev("z1", "za", "V"), ev("m1", "zb", "V"), ev("c1", None, None, "city"), ev("o1", "zc", "VI")]
    assert levels(evs) == ["zone", "municipality", "city"], levels(evs)
    assert [ids(section(evs, l)) for l in b.LEVELS] == [["z1"], ["m1"], ["c1"]]  # another municipality never leaks in


def test_dec_014_a_zone_at_the_floor_stops_at_the_zone():
    wider = [ev("m1", "zb", "V")]
    assert levels(many("z", b.EVENTS_FLOOR, "za", "V") + wider) == ["zone"]
    assert levels(many("z", b.EVENTS_FLOOR - 1, "za", "V") + wider) == ["zone", "municipality"]


def test_dec_014_a_wider_pool_completes_the_floor_and_no_more():
    evs = many("z", 7, "za", "V") + many("m", 9, "zb", "V") + many("c", 9, None, None, "city")
    s = section(evs, "municipality")
    assert levels(evs) == ["zone", "municipality"] and (s["shown"], s["total"]) == (3, 9), s
    assert "3 di 9" in text(page(evs)) and "Nel resto del Municipio V" in text(page(evs))
    assert ids(section(many("z", 14, "za", "V"))) == [f"z{i:02d}" for i in range(14)]  # a floor, not a ceiling


def test_neighbourhood_events_join_the_municipality_fallback():
    # PROMPT_GEO_BLOCK.md: the events block writes geo_level neighbourhood or zone; a
    # neighbourhood-level event elsewhere in the municipality is not lost (cycle 4)
    assert ids(section([ev("n1", "zb", "V", level="neighbourhood")], "municipality")) == ["n1"]


def test_window_14_days_and_multi_day_overlap():
    evs = [ev("in", "za", "V", start=END), ev("out", "za", "V", start="2027-01-08"),
           ev("span", "za", "V", start="2026-11-01", end="2026-12-25"), ev("past", "za", "V", start="2026-12-01", end="2026-12-23")]
    assert ids(section(evs)) == ["in", "span"]


def test_events_already_begun_come_after_the_dated_ones():
    evs = [ev("show", "za", "V", start="2026-11-01", end="2027-02-01"), ev("late", "za", "V", start="2027-01-02"),
           ev("soon", "za", "V", start="2026-12-26")]
    assert [r["events"][0]["id"] for r in section(evs)["rows"]] == ["soon", "late", "show"]


def test_venue_collapses_above_three():
    evs = [ev(f"v{i}", "za", "V", venue="Teatro", start=f"2026-12-{25 + i}") for i in range(4)] + \
          [ev(f"w{i}", "za", "V", venue="Bar", start=f"2026-12-{25 + i}") for i in range(3)]
    rows = section(evs)["rows"]
    assert [(r["venue"], len(r["events"])) for r in rows] == [("Teatro", 4), (None, 1), (None, 1), (None, 1)], rows


def test_dec_054_the_dates_of_a_venue_stay_together_when_only_some_have_a_municipality():
    # T-GEO-20
    evs = [ev(f"v{i}", "za", ("V", None)[i % 2], venue="Teatro", start=f"2026-12-{25 + i}") for i in range(4)]
    assert [(r["venue"], len(r["events"])) for r in section(evs)["rows"]] == [("Teatro", 4)]


def test_two_venues_with_one_name_in_two_zones_stay_two():
    evs = [ev(f"{z}{i}", z, "V", venue="Parrocchia", start=f"2026-12-{25 + i}") for z in ("zb", None) for i in range(4)]
    assert [len(r["events"]) for r in section(evs, "municipality")["rows"]] == [4, 4]
    html = page(evs)
    assert html.count('<span class="tag">Zb</span>') == 1 and html.count('<span class="tag">Municipio V</span>') == 1


def test_featured_item_does_not_uncollapse_its_venue():
    # 4 dates at one venue, one of them featured: the venue still collapses (cycle 1, item 4)
    evs = [ev(f"v{i}", "za", "V", venue="Teatro", start=f"2026-12-{25 + i}", rep=("a", "b") if i == 0 else ("a",)) for i in range(4)]
    s = section(evs)
    assert [e["id"] for e in s["featured"]] == ["v0"], s
    assert [(r["venue"], [e["id"] for e in r["events"]]) for r in s["rows"]] == [("Teatro", ["v1", "v2", "v3"])], s


def test_featured_is_multi_channel_and_only_of_the_zone():
    evs = [ev("one", "za", "V"), ev("two", "za", "V", rep=("a", "b")), ev("away", "zb", "V", rep=("a", "b", "c"))]
    assert [e["id"] for e in section(evs)["featured"]] == ["two"]
    assert section(evs, "municipality")["featured"] == [] and ids(section(evs, "municipality")) == ["away"]
    assert "In evidenza" not in text(page([evs[0], evs[2]]))


def test_non_local_classes_excluded_and_undated_listed():
    # the classes are the real ones of prompts/EDITORIAL_FILTER.md as they occur in the data
    evs = [ev(c, "za", "V", cls=c) for c in ("promotion", "commercial_routine", "uncertain")] + [ev("nd", "za", "V", start=None)]
    sections, undated = b.events_block("za", ZONES, evs, REF, END)
    assert sections == [] and [e["id"] for e in undated] == ["nd"]


# --- what a reader sees -------------------------------------------------------------------

def test_every_item_carries_its_zone_label():
    # README: every item carries its own zone, the current zone's items too (cycle 1, item 3)
    for item, label in ((ev("z1", "za", "V"), "Za"), (ev("m1", "zb", "V"), "Zb"), (ev("m2", None, "V", "municipality"), "Municipio V"),
                        (ev("c1", None, None, "city"), "Roma")):
        assert re.search(rf'<span class="tag( here)?">{label}</span>', b.event_li(item, ZONES, "za", REF)), label


def test_dec_054_a_zone_in_two_municipalities_has_its_page_and_no_other():
    # T-GEO-20: no municipality is known, so the item is under none, and no page says «Municipio None»
    evs = [ev("a cavallo", "zb", None, "zone"), ev("quartiere", "zb", None, "neighbourhood"), ev("noto", "zb", "V")]
    assert ids(section(evs, "zone", "zb")) == ["a cavallo", "noto", "quartiere"]
    assert ids(section(evs, "municipality", "za")) == ["noto"] and levels(evs[:2], "za") == []
    for shown, zone in ((evs, "zb"), (evs, "za"), (evs, "zc")):
        assert not re.search(r"\b(None|null)\b", text(page(shown, zone))), zone
    assert '<span class="tag">Zb</span>' in b.event_li(evs[0], ZONES, "za", REF)


def test_no_date_in_the_past_and_every_date_has_its_year():
    evs = [ev(f"v{i}", "za", "V", venue="Teatro", start=f"2026-12-{18 + i * 4}", end=f"2026-12-{27 + i}" if i < 3 else None) for i in range(4)] + \
          [ev("show", "za", "V", start="2026-10-01", end="2027-02-01"), ev("trip", "za", "V", start="2026-12-30", end="2027-01-02", start_time="18:00")]
    html = page(evs)
    days = re.findall(r'datetime="([^"]*)"', html)  # the opened lines of the venue too
    assert days == ["2026-12-30", "2026-12-26", "2026-12-30", "2026-12-27", "2026-12-28", "2026-12-30", "2027-02-01"], days
    seen = text(html)
    assert "ottobre" not in seen and "18 dicembre" not in seen and "22 dicembre" not in seen, seen
    assert "4 appuntamenti, fino al 30 dicembre 2026" in seen and "ore 18:00 · fino al 2 gennaio 2027" in seen, seen
    assert not re.search(rf"\d ({'|'.join(b.MONTHS)})(?! \d{{4}})", seen), seen
    assert not re.search(rf"\d ({'|'.join(m[:3] for m in b.MONTHS)}) (?!\d{{4}})", seen), seen


def test_dec_006_an_empty_block_says_so_and_no_internal_word_shows():
    seen = text(page([])) + text(page([ev("z1", "za", "V")]))
    assert "Non abbiamo appuntamenti controllati per Za" in seen and "Non abbiamo ancora notizie controllate su Za" in seen
    for word in ("PR #", "rototipo", "buttare", "wiki", "DEC-", "In preparazione", "raggio", "studio", "dimostrativo"):
        assert word not in seen, word


def test_a_source_is_data_never_markup_nor_script():
    evil = dict(venue='"><script>', organizer="<b>x", start_time="<i>1")
    for n in (1, 5):  # one item, and a venue that collapses
        html = page([ev(f"<img src=x onerror=alert({i})>", "za", "V", url="javascript:alert(1)", **evil) for i in range(n)])
        assert ("Vedi tutti" in html) == (n == 5) and html.count("&lt;img") == n and html.count("&lt;b&gt;x") == n
        assert not re.search(r"<(img|script|i|b>x)\b|javascript:", html), html
    texts = dict.fromkeys(("title", "text", "body", "kind", "number"), "<img src=x>")
    linked = [{"name": "<img src=x>", "url": "https://example.org/"}]
    html = page([], news=[{**told("n", "za", "V", sources=linked), **texts}])
    assert "<img" not in html and html.count("&lt;img") == 6, html.count("&lt;img")
    assert b.safe_url("https://example.org/e?a=1&b=2") and not b.safe_url("//example.org") and not b.safe_url("data:text/html,x")
    assert b.safe_url("http://[x") == b.host_name("https://[example.org/evento") == ""


def test_a_broken_address_or_date_does_not_stop_the_build_nor_reach_the_page():
    bad = [ev("rotto", "ostia", "X", url="http://[x"), ev("data", "ostia", "X", start='2026-12-28"><u>'), ev("fine", "ostia", "X", end="20261229")]
    with tempfile.TemporaryDirectory() as out:
        assert "left out: 2 events" in build(bad, "ostia", out)
        html = read(out, "ostia", "index.html")
        assert "rotto" in html and "<u>" not in html and "fine</" not in html


def test_an_error_leaves_the_earlier_build_whole():
    with tempfile.TemporaryDirectory() as out:
        build([], "ostia,prati", out)
        broken = ev("x", "ostia", "X")
        del broken["editorial_class"]
        assert "editorial_class" in refused(build, [broken], "ostia", out)
        assert os.path.isfile(os.path.join(out, "prati", "index.html")) and read(out, "ostia", "index.html")


def test_a_collapsed_venue_credits_every_item_dec_102():
    evs = [ev(f"v{i}", "za", "V", venue="Teatro", start=f"2026-12-{25 + i}", organizer=f"Gruppo {i}", url=f"https://s{i}.example.org/") for i in range(4)]
    html = page(evs)
    for i in range(4):
        assert f"Organizza Gruppo {i} · Fonte: s{i}.example.org" in text(html) and f'href="https://s{i}.example.org/"' in html, i


def test_a_long_word_wraps_and_a_style_knows_the_longest_of_a_name():
    assert re.search(r"\nbody\{[^}]*overflow-wrap:anywhere", read(ROOT, "tools", "site", "site.css"))
    assert [b.longest(n) for n in ("Za", "Montesacro", "Pigneto-Torpignattara", "Centro Storico")] == [10, 10, 13, 10]
    assert ' style="--n:10"><span class="big">Za</span></h1>' in page([])


def test_italian_articles_and_singulars():
    assert b.day("2027-01-08") == "8 gennaio 2027" and b.weekday("2027-01-11") == "lunedì 11 gennaio 2027"
    assert [b.day("2027-01-08", "al"), b.day("2027-01-11", "dal"), b.day("2027-01-01", "al"), b.day("2027-01-18", "dal")] == \
        ["all’8 gennaio 2027", "dall’11 gennaio 2027", "al 1° gennaio 2027", "dal 18 gennaio 2027"]
    assert "fino all’" in b.tile("2026-12-01", "2027-01-11", REF) and "fino al<" in b.tile("2026-12-01", "2027-01-10", REF)
    eleven = text(page([ev(f"z{i:02d}", "za", "V") for i in range(b.EVENTS_FLOOR + 1)]))
    assert "Vedi un altro" in eleven and "Vedi gli altri 2" in text(page([ev(f"z{i:02d}", "za", "V") for i in range(b.EVENTS_FLOOR + 2)]))
    left = [ev(f"v{i}", "za", "V", venue="Teatro", rep=("a", "b") if i else ("a",)) for i in range(4)]
    assert "1 appuntamenti" not in text(page(left)) and "Vedi tutti" not in page(left)


def test_dec_019_the_method_says_what_is_true_today():
    seen = text(b.home_main(["acilia"], {"acilia": dict(ZONES["za"])}, str, REF, {"acilia": "x"}, {}).join(["<body>", ""]))
    for part in ("fonti pubbliche e ufficiali", "devono essere due", "un campione delle voci uscite li guarda una persona", "correggiamo la voce",
                 "lo stiamo ancora montando: oggi il secondo controllo non passa su tutte le voci, e nessuno scioglie ancora i dubbi",
                 "dei Municipi, per ora, sono solo quelli dei Municipi I, V e X. A parte"):
        assert part in seen, part


def test_dec_102_every_page_says_where_to_write():
    six = "prati,centocelle,ostia,garbatella,monteverde,montesacro"
    link = '<a href="mailto:info@quartierinews.it">info@quartierinews.it</a>'
    with tempfile.TemporaryDirectory() as out:
        build([], six, out)
        for path in ["index.html"] + [os.path.join(z, "index.html") for z in six.split(",")]:
            assert read(out, path).split("<footer>")[1].count(link) == 1, path
        note = read(out, "index.html").split('id="metodo"')[1].split("</section>")[0]
        assert note.count(link) == 1 and "chiedere di togliere una voce" in note, note
        for said in (note.split("Per segnalare")[1].split("</p>")[0], b.REPORT):  # DEC-020: no time promised
            assert not re.search(r"entro|subito|\bor[ae]\b|giorn|settiman|\d ?h\b", said), said


def test_the_organiser_and_the_source_are_credited_dec_102():
    seen = text(page([ev("z1", "za", "V", organizer="Associazione inventata", url="https://www.facebook.com/events/1")]))
    assert "Organizza Associazione inventata · Fonte: Facebook" in seen, seen


# --- news and administration ----------------------------------------------------------------

def sections_of(items, floor=0, zone="za", **more):
    return [(level, [i["id"] for i in found]) for level, found in p.text_sections(items, zone, "V", REF, floor, **more)]


def test_dec_042_only_what_is_checked_and_publishable_shows():
    for stato, free in (("bozza non verificata", True), (None, True), ("Verificato", True), (True, True), ("verificato", False),
                        ("verificato", None), ("verificato", "true"), ("verificato", 1)):
        assert not p.is_publishable({"stato": stato, "pubblicabile": free}), (stato, free)
    assert not p.is_publishable({"stato": "verificato"}) and p.is_publishable({"stato": "verificato", "pubblicabile": True})
    held = told("Notizia ferma", "ostia", "X")
    del held["pubblicabile"]  # a news fact of one outlet is checked, and stays in (DEC-046, DEC-108)
    texts = {"news": [told("Notizia bozza", "ostia", "X", stato=None), held, told("Notizia libera", "ostia", "X")],
             "sessions": [told("Seduta bozza", "ostia", "X", stato="bozza non verificata"), told("Seduta ferma", "ostia", "X", pubblicabile=False)],
             "acts": [told("Atto bozza", "ostia", "X", stato="altro"), told("Atto fermo", "ostia", "X", pubblicabile=None)]}
    events = [ev("Evento bozza", "ostia", "X", stato=None), ev("Evento fermo", "ostia", "X", pubblicabile=False), ev("Evento libero", "ostia", "X")]
    with tempfile.TemporaryDirectory() as out:
        said = build(events, "ostia", out, **texts)
        assert "events: 1 of 3 may show, 2 drafts; near these pages: 1" in said and "administration: 0 of 4 may show, 4 drafts; near these pages: 0" in said, said
        home, seen = text(read(out, "index.html")), text(read(out, "ostia", "index.html"))
        assert "1 appuntamento · 1 notizia Metodo" in home and "Evento libero" in seen and "Notizia libera" in seen, home
        assert not re.search("bozza|ferm[ao]|class=.notice", seen + read(out, "ostia", "index.html").split("</style>")[1]), seen
        build(events, "ostia", out, "--bozze", **texts)
        html = read(out, "ostia", "index.html")
        assert [html.count(f'<span class="tag draft">Bozza non {why}</span>') for why in ("verificata", "pubblicabile")] == [4, 4], html
        assert "3 appuntamenti (2 in bozza) · 3 notizie (2 in bozza) · 4 dal Municipio (in bozza)" in text(read(out, "index.html"))
        assert all('class="notice"' in read(out, *path) for path in (("index.html",), ("ostia", "index.html")))


def test_a_collapsed_venue_with_a_draft_carries_the_label():
    evs = [ev(f"v{i}", "za", "V", venue="Teatro", start=f"2026-12-{25 + i}", stato="verificato" if i else None) for i in range(4)]
    assert page(evs).count("Bozza non verificata") == 2  # on the venue and on the date that is a draft


def test_text_blocks_have_no_window_and_the_city_only_completes_administration():
    items = [told("old", "za", "V", date="2026-06-01"), told("new", "za", "V"), told("mun", None, "V", "municipality"),
             told("near", "zb", "V"), told("far", "zc", "VI")] + [told(f"c{i}", None, None, "city") for i in range(4)]
    assert sections_of(items) == [("zone", ["new", "old"]), ("municipality", ["mun", "near"])]
    assert sections_of(items, 5)[-1] == ("city", ["c0"]) and len(sections_of(items[4:], 5)[-1][1]) == p.CITY_MAX
    assert "far" not in str(sections_of(items, 5))


def test_dec_050_the_news_are_of_the_zone_and_of_its_whole_municipality():
    news = [told("Del quartiere", "za", "V"), told("Del vicino", "zb", "V"), told("Di tutti", None, "V", "municipality"), told("Di Roma", None, None, "city")]
    for items, shown in ((news, ["Del quartiere", "Di tutti"]), (news[1:], ["Di tutti"]), (news[1:2] + news[3:], [])):
        seen = text(page([], news=items))
        assert [i["title"] for i in news if i["title"] in seen] == shown, seen
        assert ("Intanto, per tutto il Municipio:" in seen) == (shown == ["Di tutti"]) and ("Non abbiamo ancora notizie" in seen) == (len(shown) < 2)


def test_a_convocation_shows_the_session_to_come_first_and_today_is_to_come():
    act = told("Convocato", None, "V", "municipality", date="2026-12-10", kind="Convocazione", number="12",
               session_dates=["2026-12-15", "2026-12-29", "2026-12-30"])
    assert sections_of([told("fact", None, "V", "municipality"), act]) == [("municipality", ["Convocato", "fact"])]
    html = page([], administration=[act])
    assert 'datetime="2026-12-29"' in html and "Convocazione n. 12 · sedute del 29 dicembre 2026 e del 30 dicembre 2026" in text(html)
    assert p.next_session({"session_dates": ["2026-12-23", REF]}, REF) == REF and not p.next_session({"session_dates": ["2026-12-23"]}, REF)


def test_the_items_beyond_the_fifth_are_there_and_sessions_never_cover_the_facts():
    coming = [told(f"seduta {i}", "za", "V", session_dates=[f"2027-01-{i + 1:02d}"]) for i in range(b.TEXT_VISIBLE + 1)]
    facts = [told(f"fatto {i}", "za", "V", date=f"2026-12-{20 - i}") for i in range(b.TEXT_VISIBLE + 1)]
    for items, left in ((coming + facts[:1], "un’altra voce"), (coming + facts, "altre 2 voci")):
        html = page([], administration=items)
        before, after = html.split(f"<summary>Vedi {left}</summary>")
        assert "fatto 0" in before and "seduta 5" not in before and "seduta 5" in after and "vecchi" not in html
        assert all(html.count(f"<h4>{i['title']}</h4>") == 1 for i in items), left


def test_dec_108_every_source_is_named_linked_if_it_can_be_and_the_minute_is_of_the_first():
    three = [{"name": "Testata A", "url": "https://example.org/a"}, {"name": "Testata B", "url": "https://example.org/b"}, {"name": "Testata C"}]
    html = page([], administration=[told("s", "za", "V", body="Commissione di prova", minute=42, date="2026-12-08", sources=three)])
    assert 'href="https://example.org/a"' in html and 'href="https://example.org/b"' in html
    assert "Fonti: Testata A, minuto 42 , Testata B , Testata C " in text(html), text(html)
    assert "Commissione di prova · seduta dell’8 dicembre 2026" in text(html) and "Fonte: Testata inventata " in text(page([], news=[told("n", "za", "V")]))


def test_dec_054_a_text_without_a_municipality_is_on_its_page_and_on_no_other():
    # T-GEO-20
    items = [told("a cavallo", "zb", None)]
    assert sections_of(items, zone="zb") == [("zone", ["a cavallo"])] and sections_of(items, zone="za") == [] == sections_of(items, whole=True)
    for zone in ZONES:
        assert not re.search(r"\b(None|null)\b", text(page([], zone, items, items))), zone


def test_a_malformed_item_is_left_out_and_counted_and_the_rest_is_built():
    source = {"name": "x", "url": "https://example.org/"}
    bad = [dict(title=""), dict(title=5), dict(date="ieri"), dict(sources=[]), dict(sources=["x"]), dict(sources=[{**source, "url": "javascript:alert(1)"}]),
           dict(sources=[source, {"url": "https://example.org/"}]), dict(sources=[{**source, "name": 5}]), dict(sources=[{**source, "name": " "}]), dict(kind=5), dict(body=["x"]),
           dict(session_dates="2026-12-29"), dict(also_zone_ids="ostia"), dict(also_zone_ids=[["ostia"]]), dict(publication_zone_id=["ostia"]), dict(minute="42"),
           dict(minute=True), dict(minute=-3), dict(number=True)]
    items = [{**told("Rotta", "ostia", "X"), **change} for change in bad] + ["x", told("Sana", "ostia", "X", session_dates=["da definire", None, "12/01/2027"], minute=0)]
    with tempfile.TemporaryDirectory() as out:
        assert f"0 news, 0 sessions, {len(bad) + 1} acts" in build([], "ostia", out, acts=items)
        html = read(out, "ostia", "index.html")
        assert "Rotta" not in html and "Sana" in html and "definire" not in html
        assert "reference_date" in refused(lambda: build([], "ostia", out, news=[], day_of="ieri"))


def test_each_file_of_another_day_says_its_own_on_the_page_and_on_the_first_one():
    with tempfile.TemporaryDirectory() as out:
        for days, block, home in (({"news": "2026-12-08", "sessions": REF, "acts": REF}, "", "Notizie aggiornate all’8 dicembre 2026"),
                                  ({"news": REF, "sessions": "2026-12-09", "acts": "2026-12-11"}, *2 * ["Sedute aggiornate al 9 dicembre 2026. Atti aggiornati all’11 dicembre 2026"]),
                                  ({"news": REF, "sessions": "2026-12-25", "acts": REF}, *2 * ["Sedute aggiornate al 25 dicembre 2026"]),
                                  ({"news": REF, "sessions": REF, "acts": REF}, "", "")):
            said = build([], "ostia", out, day_of=days, news=[], sessions=[], acts=[])
            page_, first = text(read(out, "ostia", "index.html")), text(read(out, "index.html"))
            assert f"Sedute e atti del Municipio X{block and '. '}{block} Non abbiamo" in page_, (days, page_)
            assert f"Aggiornate a giovedì 24 dicembre 2026{home and '. '}{home} Ostia Municipio X" in first, (days, first)
            assert ("con chi le ha date. Notizie aggiornate all’8 dicembre 2026" in page_) == (days["news"] != REF), page_
            assert [name for name in days if f"WARNING, {name}:" in said] == [name for name in days if days[name] != REF], said


def test_a_fact_in_two_zones_shows_on_both_pages_with_both_labels():
    both = told("ciclabile", "za", "V", also_zone_ids=["zc"])
    assert sections_of([both]) == sections_of([both], zone="zc") == [("zone", ["ciclabile"])]
    html = page([], "zc", news=[both])
    assert '<span class="tag">Za</span><span class="tag here">Zc</span>' in html


def test_dec_048_a_municipality_nobody_reads_says_so_with_items_or_without():
    assert "niente di controllato da raccontare sul Municipio V." in text(page([])) and "non è fra quelli" not in text(page([]))
    for items in ([], [told("Dalla commissione", "zc", "VI", body="Commissione inventata")], [told("Di Roma", None, None, "city")]):
        seen = text(page([], "zc", administration=items))
        assert "Il Municipio VI non è fra quelli che leggiamo" in seen and "Sedute e atti del Municipio VI" not in seen
        assert "dei Municipi li leggiamo solo per i Municipi I, V e X." in seen and "non vuol dire che non si sia deciso niente" in seen
        assert ("viene da altre sedi, come l’Assemblea e le commissioni capitoline" in seen) == bool(items) == any(i["title"] in seen for i in items)
        for word in ("presto", "prossim", "arriv", "in attesa"):
            assert word not in seen, word
        late = b.administration_html("zc", ZONES, items, REF, "", {"acts": "2026-11-24"})
        assert ("Atti aggiornati al 24 novembre 2026" in late) == bool(items), late


def test_a_page_with_acts_and_no_session_does_not_say_sessions():
    act, session = told("Atto", "za", "V", kind="Mozione"), told("Seduta", "za", "V", body="Consiglio inventato")
    assert "Atti del Municipio V. Dalle sedute non abbiamo ancora niente di controllato" in text(page([], administration=[act]))
    for items in ([session], [act, session], []):
        assert "Sedute e atti del Municipio V" in text(page([], administration=items)), items


def test_headings_go_down_one_step_at_a_time():
    for html in (page([ev("z1", "za", "V", rep=("a", "b")), ev("m1", "zb", "V")], news=[told("n", "za", "V")]),
                 b.home_main(["acilia"], {"acilia": dict(ZONES["za"])}, str, REF, {"acilia": "x"}, {})):
        steps = [int(h) for h in re.findall(r"<h([1-6])", html)]
        assert steps[0] == 1 and steps.count(1) == 1 and all(y - x <= 1 for x, y in zip(steps, steps[1:])), steps


def luminance(colour):
    parts = [int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    r, g, bl = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in parts]
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl


def contrast(one, two):
    hi, lo = sorted((luminance(one), luminance(two)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def test_contrast_in_both_themes_wcag_aa():
    css = read(ROOT, "tools", "site", "site.css")
    themes = [dict(re.findall(r"--(\w+):(#\w{6})", block)) for block in re.findall(r":root[^{]*\{(color-scheme[^}]*)\}", css)]
    assert len(themes) == 3 and themes[1] == themes[2], "light, dark by system, dark by choice"
    for t in themes:
        for front in ("ink", "mute", "link", "alert"):
            for back in ("ground", "soft"):
                assert contrast(t[front], t[back]) >= 4.5, (front, back, t)
        assert contrast(t.get("white", themes[0]["white"]), t["mun"]) >= 4.5, t


# --- the look -----------------------------------------------------------------------------

DRAWN = '<svg viewBox="0 0 9 9" aria-hidden="true"><circle cx="4" cy="4" r="3" fill="#123456"/></svg>'
LOOK = {"titles": {"page": ["<in prova>"], "events": ["Titolo", "inventato"]}, "intro": "Una frase inventata.", "colours": {"X": "#123456"},
        "drawings": {"name": DRAWN, "pages": {"ostia": DRAWN}}, "style": "prova.css",
        "fonts": [{"family": "Prova", "style": "normal", "weight": "100 900", "file": "prova.woff2"}]}


def folder(out, change=None, css=".big{color:#123456}", font=b"wOF2inventato"):
    """An invented look, or the same with some keys changed; `change` as text is the whole brand.json."""
    path = tempfile.mkdtemp(dir=out)
    for name, raw in (("prova.css", css.encode("utf-8")), ("prova.woff2", font),
                      ("brand.json", (change if isinstance(change, str) else json.dumps({**LOOK, **(change or {})})).encode("utf-8"))):
        with open(os.path.join(path, name), "wb") as f:
            f.write(raw)
    return path


def test_the_look_is_neutral_unless_a_folder_gives_one():
    kept = [n for _, _, names in os.walk(os.path.join(ROOT, "tools", "site")) for n in names]
    assert not [n for n in kept if n == "brand.json" or n.endswith((".woff2", ".svg"))], kept  # the repository is public
    with tempfile.TemporaryDirectory() as out:
        build([], "ostia,prati", out)
        for path in ("index.html", "ostia/index.html"):
            assert not re.search(r'<svg|@font-face|url\(|style="--mun', read(out, path)), path
        assert "<title>Ostia | Quartieri News</title>" in read(out, "ostia/index.html")
        build([], "ostia,prati", out, "--marchio", folder(out))
        home, ostia, prati = (read(out, p) for p in ("index.html", "ostia/index.html", "prati/index.html"))
        assert "Una frase inventata. Per ora le pagine sono due." in home and [h.count("<svg") for h in (home, ostia, prati)] == [1, 2, 1]
        assert "Ostia &lt;in prova&gt; | Quartieri News" in ostia and "<in prova>" not in ostia
        assert '<h2><span class="big">Titolo</span> <span class="small">inventato</span></h2>' in ostia and "Notizie" in text(ostia)
        assert "--mun:#123456" in ostia and "--mun:#123456" not in prati
        for html in (home, ostia, prati):
            assert ".big{color:#123456}" in html and re.findall(r"url\((.{22})", html) == ["data:font/woff2;base64"]


def test_a_look_that_is_wrong_says_what_and_no_page_changes():
    zones, svg = {"ostia": {"primary_municipality": "X"}}, '<svg aria-label="Prova">{}</svg>'
    with tempfile.TemporaryDirectory() as out:
        wrong = [("brand.json", folder(out, "{")), ("the keys are", folder(out, "[]")), ("the keys are", folder(out, {"color": {}})),
                 ("colours is not a dict", folder(out, {"colours": []})), ("not #RRGGBB", folder(out, {"colours": {"X": "#12345}"}})),
                 ("not a municipality", folder(out, {"colours": {"XXI": "#123456"}})), ("title news", folder(out, {"titles": {"news": "Notizie"}})),
                 ("title news", folder(out, {"titles": {"news": []}})), ("title page", folder(out, {"titles": {"page": ["a", "b"]}})),
                 ("title altro", folder(out, {"titles": {"altro": ["a"]}})), ("assente.css is missing", folder(out, {"style": "assente.css"})),
                 ("not a file name", folder(out, {"style": "../prova.css"})), ("must not load", folder(out, css="a{b:url(//x)}")), ("must not load", folder(out, css=r"a{b:\75rl(//x)}")),
                 ("must not load", folder(out, css="</style>")), ("not a woff2", folder(out, font=b"<html>")), ("font 'x'", folder(out, {"fonts": ["x"]})),
                 ("needs aria", folder(out, {"drawings": {"home": "<svg/>"}})), ("drawing altro", folder(out, {"drawings": {"altro": DRAWN}})),
                 ("drawing name", folder(out, {"drawings": {"name": {"ostia": DRAWN}}})),
                 ("nowhere: not a page", folder(out, {"drawings": {"pages": {"nowhere": DRAWN}}})), ("not a folder", os.path.join(out, "assente"))]
        wrong += [("drawing home", folder(out, {"drawings": {"home": svg.format(inner)}})) for inner in
                  ("<g>", "<script/>", "<image/>", '<g onclick="x"/>', '<g href="//x"/>', '<g fill="url(//x)"/>', '<g mask="URL(//x)"/>', r'<g filter="\75rl(//x)"/>', "<!--><img src=x>-->")]
        os.makedirs(os.path.join(out, "repo", ".git"))
        for part, path in wrong + [("out of a repository", folder(os.path.join(out, "repo")))]:
            assert part in refused(b.look.load, path, zones), part
        b.look.load(folder(out, {"drawings": {"home": svg.format("<title>Prova</title>")}}), zones)
        build([], "prati,ostia", out, "--marchio", folder(out, {"intro": "\ud83d"}))  # half an emoji does not stop the pages
        said = refused(build, [], "ostia", out, "--marchio", wrong[0][1])
        assert "--marchio" in said and "brand.json" in said and "Traceback" not in said, said
        assert os.path.isfile(os.path.join(out, "prati", "index.html"))


# --- files --------------------------------------------------------------------------------

def test_pilot_pages_only_dec_031():
    assert b.select_pages(ZONES, []) == ["za", "zb", "zc"]
    assert b.select_pages(ZONES, ["zc", "za", "zc"]) == ["zc", "za"]
    assert "nowhere" in refused(b.select_pages, ZONES, ["za", "nowhere"])


def test_dec_018_addresses_noindex_and_nothing_loaded():
    six = "prati,centocelle,ostia,garbatella,monteverde,montesacro"
    with tempfile.TemporaryDirectory() as out:
        build([ev("z1", "ostia", "X", url="https://example.org/1")], six, out)
        for path in ["index.html"] + [os.path.join(z, "index.html") for z in six.split(",")]:
            html = read(out, path)
            assert '<meta name="robots" content="noindex,' in html, path
            assert not re.search(r"<(link|script|img|iframe)\b|@import", html), path
            assert all(u.startswith("data:") for u in re.findall(r"url\(([^)]+)\)", html)), path
            for href in set(re.findall(r'href="([^"#]+)"', html)) - {"mailto:" + b.CONTACT}:
                here = os.path.join(out, os.path.dirname(path), href)
                assert href.startswith("https://example.org/") or os.path.isfile(here), (path, href)


def test_one_file_with_every_page_inside():
    with tempfile.TemporaryDirectory() as out:
        target = os.path.join(out, "one.html")
        build([ev("z1", "ostia", "X")], "ostia,prati", out, "--single", target, "--avviso", "Esempi inventati.", "--marchio", folder(out))
        html = read(target)
        found = re.findall(r'\bid="([^"]+)"', html)
        assert len(found) == len(set(found)) and {"home", "ostia", "prati", "ostia-eventi", "metodo"} <= set(found), found
        assert all(re.fullmatch(r"[a-z0-9-]+", i) for i in found), found
        for href in set(re.findall(r'href="([^"]+)"', html)) - {"mailto:" + b.CONTACT}:
            assert href[1:] in found if href.startswith("#") else href.startswith("https://"), href
        assert html.count('class="skip"') == 3 and 'class="skip" href="#ostia-contenuto"' in html
        assert html.startswith("<!DOCTYPE html>") and html.count("<h1") == 3 and html.count("Esempi inventati.") == 1
        assert '</title><meta name="claude:search" content="Le pagine di quartiere' in html and "noindex" in html
        assert 'Aggiornate a giovedì 24 dicembre 2026.">' in html
        assert 'data-view="Ostia &lt;in prova&gt;"' in html and not re.search(r"<(link|img|iframe)\b|<script[^>]*src|@import", html)


def test_the_script_of_the_one_file_shows_the_page_of_the_address():
    script = re.fullmatch(r"<script>(.*)</script>", b.ONE_VIEW, re.S).group(1)
    stage = """const view = (id) => ({id, getAttribute: () => id, closest() { return this }, querySelector: () => ({focus() { said.push("focus") }})});
        const views = ["home", "ostia", "prati"].map(view), said = [], hear = [];
        const block = {closest: () => views[1], scrollIntoView() { said.push("block") }};
        const document = {querySelectorAll: () => views, getElementById: (id) => id === "ostia-notizie" ? block : views.find((v) => v.id === id) || null};
        const location = {hash: ""}, scrollTo = () => said.push("top"), addEventListener = (_, f) => hear.push(f);
        const shown = () => said.push(views.filter((v) => !v.hidden).map((v) => v.id) + "=" + document.title);
        SCRIPT; shown();
        for (const hash of ["#prati", "#ostia-notizie", "#nowhere"]) { location.hash = hash; hear[0](); shown(); }
        console.log(said.join(" "));"""
    r = subprocess.run(["node", "-e", stage.replace("SCRIPT", script)], capture_output=True, text=True)
    assert r.stdout.strip() == "top home=home top focus prati=prati block ostia=ostia top focus home=home", r.stdout + r.stderr


def test_the_first_page_counts_what_each_page_has():
    with tempfile.TemporaryDirectory() as out:
        said = build([ev("z1", "ostia", "X", rep=("a", "b")), ev("z2", "acilia", "X")], "ostia,garbatella", out,
                     news=[told("n", "ostia", "X"), told("m", "ostia", "X"), told("o", "acilia", "X"), told("p", None, "X", "municipality")],
                     sessions=[told("s", None, "X", "municipality"), told("c", None, None, "city")])
        assert "news: 4 of 4 may show, 0 drafts; near these pages: 3" in said and "administration: 2 of 2 may show, 0 drafts; near these pages: 1" in said, said
        seen = text(read(out, "index.html"))
        assert "1 appuntamento · 2 notizie · 1 dal Municipio" in seen and "Municipio VIII Niente di controllato, per ora" in seen, seen


def test_a_subset_build_removes_stale_pages_dec_031():
    with tempfile.TemporaryDirectory() as out:
        for stale in ("eur/index.html", "q/eur.html", "note/index.html"):
            b.write(os.path.join(out, stale), "stale")
        build([], "ostia,centocelle,prati", out)
        assert sorted(d for d in os.listdir(out) if os.path.isdir(os.path.join(out, d))) == ["centocelle", "note", "ostia", "prati"]


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
        print("ok", t.__name__)
    print(f"{len(tests)} passed")

#!/usr/bin/env python3
"""Static build of the neighbourhood pages of the private pilot (DEC-031, DEC-048).

- a page is a set of blocks, and a block can be empty without the page being empty
  (PROJECT_VISION.md, section 2);
- the Events block shows the zone first, then the rest of the municipality, then the
  city, until it reaches the floor of DEC-014; every item carries its own zone label and
  every fallback is declared (DEC-006);
- a venue with more than three dates in the window is one line that opens;
- "in evidenza" marks an event of the zone reported by more than one channel;
- news, sessions and acts are told in our words, with their sources linked (DEC-108);
- only what was checked and may be published shows (projections.py); --bozze also shows the
  rest, each item with its label;
- every page is one HTML file with its own style: it loads nothing.

The page of a zone is <zone>/index.html, the address shape of DEC-018; --single writes the
same pages into one file instead. The publishing platform is not decided here: input and
output are plain JSON and static HTML.

    python tools/site/build_site.py --events <events.json> --pages prati,ostia --out site/

The input files are described in README.md. They are not in the repository: they carry
third-party titles (DEC-109; DEC-022).
"""
import argparse
import datetime as dt
import html
import json
import os
import re
from collections import Counter
from urllib.parse import urlsplit

import look
from projections import (LEVELS, is_day, is_publishable, is_verified, level_of, next_session, read, safe_url, sessions_of,
                         text_sections, visible)

HERE = os.path.dirname(os.path.abspath(__file__))
WINDOW_DAYS = 14
EVENTS_FLOOR = 10  # DEC-014: ten future events per page, a floor and not a ceiling
ADMINISTRATION_FLOOR = 5  # DEC-014
ADMINISTRATION_READ = ("I", "V", "X")  # DEC-048, point 3: the only municipalities read
TEXT_VISIBLE = 5
VENUE_COLLAPSE = 3
FEATURED_MAX = 3
MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto",
          "settembre", "ottobre", "novembre", "dicembre"]
WEEKDAYS = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"]
COUNT = ["zero", "una", "due", "tre", "quattro", "cinque", "sei", "sette", "otto", "nove", "dieci"]
def esc(s):
    return html.escape(str(s or ""))


def listing(words):
    """"a, b e c", in Italian."""
    return " e ".join(filter(None, [", ".join(words[:-1]), words[-1]]))


CONTACT = "info@quartierinews.it"  # the published contact address of DEC-102, given by the owner on 24 December 2026
WRITE = f'<a href="mailto:{CONTACT}">{CONTACT}</a>'
# The note DEC-019 asks for (with DEC-015 and DEC-020): what is true today.
METHOD = (
    "Leggiamo soprattutto fonti pubbliche e ufficiali: pagine di eventi, siti, sedute e atti. I titoli e i riassunti li "
    "scriviamo noi, con l’aiuto dell’intelligenza artificiale. Se la fonte ha un indirizzo, il collegamento è nella voce.",
    "Le intelligenze artificiali devono essere due, con due lavori diversi. La prima raccoglie, trova il quartiere e scrive. "
    "La seconda torna alla fonte e ricontrolla fatti, date e luoghi. I dubbi e un campione delle voci uscite li guarda una persona.",
    "Questo è il metodo, e lo stiamo ancora montando: oggi il secondo controllo non passa su tutte le voci, e nessuno scioglie "
    "ancora i dubbi. Una voce non controllata o dubbia è una bozza: di norma qui non si vede, e quando si vede porta scritto «Bozza».",
    f"Le sedute e gli atti dei Municipi, per ora, sono solo quelli dei Municipi {listing(ADMINISTRATION_READ)}. A parte vengono "
    "l’Assemblea e le commissioni capitoline.",
    "Quando scopriamo un errore correggiamo la voce, senza una nota a parte. Se può fare danno, la togliamo mentre controlliamo.",
    f"Per segnalare un errore, o per chiedere di togliere una voce che ti riguarda, scrivi a {WRITE}: dicci il quartiere, il "
    "titolo della voce e che cosa non va.",
    "Quando un quartiere ha poco in programma, la pagina si completa con il resto del Municipio e poi con Roma. È sempre "
    "scritto, e ogni voce porta il nome del suo posto.")
REPORT = f'<p class="in">Hai visto un errore, o vuoi chiedere di togliere qualcosa che ti riguarda? Scrivi a {WRITE}.</p>'
LOOK = look.load()  # the neutral look; --marchio changes it


# --- dates: always with the year, never one already past as a beginning -----------------

def day(d, before=""):
    """"8 gennaio 2027", or after a preposition ("al", "dal"): "all’8 gennaio 2027"."""
    x = dt.date.fromisoformat(d)
    text = f"{x.day}{'°' if x.day == 1 else ''} {MONTHS[x.month - 1]} {x.year}"
    return (before + ("l’" if x.day in (8, 11) else " ") if before else "") + text


def weekday(d):
    return f"{WEEKDAYS[dt.date.fromisoformat(d).weekday()]} {day(d)}"


def tile(first, last, ref):
    """The day in large: the first one, or the last one when the event has already begun."""
    ongoing = first < ref
    x = dt.date.fromisoformat(last if ongoing else first)
    top = ("fino all’" if x.day in (8, 11) else "fino al") if ongoing else WEEKDAYS[x.weekday()][:3]
    return (f'<time class="cal" datetime="{x.isoformat()}"><span>{top}</span> <b>{x.day}</b> '
            f"<span>{MONTHS[x.month - 1][:3]} {x.year}</span></time>")


def span(first, last, ref):
    if first < ref:
        return f"fino {day(last, 'al')}"
    return day(first) if first == last else f"{day(first, 'dal')} {day(last, 'al')}"


def count(n, one, many):
    return f"1 {one}" if n == 1 else f"{n} {many}"


# --- events -----------------------------------------------------------------------------

def readable(e):
    """A source's dates are data too: one that is not a day keeps the event out, by count."""
    return (not e["start"] or is_day(e["start"])) and (not e["end"] or is_day(e["end"]))


def last_day(e):
    return max(e["end"] or e["start"], e["start"])


def in_window(e, ref, end):
    return bool(e["start"]) and e["start"] <= end and last_day(e) >= ref


def order(e, ref):
    """Dated events first, day by day; the ones already begun after them, the first to close first."""
    ongoing = e["start"] < ref
    return (ongoing, last_day(e) if ongoing else e["start"], e.get("start_time") or "", e["title"] or "")


def rows_of(events, ref, featured=()):
    """The lines of one level. The collapse threshold counts every date of the venue in the
    window, featured ones included, so taking an item into "in evidenza" cannot un-collapse
    its venue (review cycle 1, item 4); the featured item itself is listed once, above."""
    def place(e):  # two parishes with one name in two neighbourhoods are two venues
        return e.get("venue"), e.get("publication_zone_id") or e.get("municipality_code")

    dates = Counter(place(e) for e in events)
    rows, by_venue = [], {}
    for e in sorted(events, key=lambda e: order(e, ref)):
        if e["id"] in featured:
            continue
        venue = e.get("venue")
        if not venue or dates[place(e)] <= VENUE_COLLAPSE:
            rows.append({"venue": None, "events": [e]})
        elif place(e) in by_venue:
            by_venue[place(e)]["events"].append(e)
        else:
            by_venue[place(e)] = {"venue": venue, "events": [e]}
            rows.append(by_venue[place(e)])
    return rows


def events_block(zone, zones, events, ref, end):
    """(sections, undated): one section per level used, each with its featured events, its
    rows and the number of events in the window; plus the zone's events without a date."""
    municipality = zones[zone]["primary_municipality"]
    ok = [e for e in events if e["editorial_class"] == "local_interest"]
    found = {level: [] for level in LEVELS}
    for e in ok:
        level = level_of(e, zone, municipality)
        if level and in_window(e, ref, end):
            found[level].append(e)
    sections, missing = [], EVENTS_FLOOR
    for level in LEVELS:
        if missing <= 0:
            break
        if not found[level]:
            continue
        featured = []
        if level == "zone":
            featured = sorted((e for e in found[level] if len(e.get("reported_by") or []) > 1),
                              key=lambda e: order(e, ref))[:FEATURED_MAX]
        rows = rows_of(found[level], ref, {e["id"] for e in featured})
        if level != "zone":
            # A wider pool completes the section up to the floor (DEC-014), no further.
            taken, count = [], 0
            for row in rows:
                if count >= missing:
                    break
                taken.append(row)
                count += len(row["events"])
            rows = taken
        shown = len(featured) + sum(len(r["events"]) for r in rows)
        missing -= shown
        sections.append({"level": level, "featured": featured, "rows": rows, "shown": shown,
                         "total": len(found[level])})
    undated = [e for e in ok if not e["start"] and e["publication_zone_id"] == zone][:5]
    return sections, undated


# --- pieces of HTML ---------------------------------------------------------------------

def link(url, text):
    url = safe_url(url)
    return f'<a href="{esc(url)}" target="_blank" rel="noopener noreferrer">{esc(text)}</a>' if url else esc(text)


def host_name(url):
    host = (urlsplit(safe_url(url)).hostname or "").lower()
    host = host[4:] if host.startswith("www.") else host
    return {"facebook.com": "Facebook", "m.facebook.com": "Facebook"}.get(host, host)


def zone_tag(item, zones, zone):
    """Every item carries its own zone label, the current zone's items included (README;
    review cycle 1, item 3)."""
    known = zones.get(item.get("publication_zone_id"))
    code = item.get("municipality_code")
    text = known["name_display"] if known else f"Municipio {code}" if code else "Roma"
    here = " here" if item.get("publication_zone_id") == zone else ""
    also = [z for z in item.get("also_zone_ids") or [] if z in zones and z != item.get("publication_zone_id")]
    also.sort(key=lambda z: z != zone)
    return (f'<span class="tag{here}">{esc(text)}</span>'
            + "".join(f'<span class="tag{" here" if z == zone else ""}">{esc(zones[z]["name_display"])}</span>' for z in also))


def draft_tag(*items):
    """The label of what normal use leaves out, and why (projections.py)."""
    held = [i for i in items if not is_publishable(i)]
    why = "non pubblicabile" if all(is_verified(i) for i in held) else "non verificata"
    return f'<span class="tag draft">Bozza {why}</span>' if held else ""


def credit(e):
    """Who organises it and who says it (DEC-102)."""
    host = host_name(e.get("url"))
    return " · ".join(filter(None, [e.get("organizer") and f"Organizza {e['organizer']}", host and f"Fonte: {host}"]))


def event_li(e, zones, zone, ref, featured=False):
    facts = []
    if e.get("start_time") and e["start"] and e["start"] >= ref:
        facts.append(f"ore {e['start_time']}")
    if e["start"] and e["start"] >= ref and last_day(e) != e["start"]:
        facts.append(f"fino {day(last_day(e), 'al')}")
    if not e["start"]:
        facts.append("data da controllare alla fonte")
    if e.get("venue"):
        facts.append(e["venue"])
    hot = f'<span class="tag hot">Ne parlano in {len(e["reported_by"])}</span>' if featured else ""
    return ("<li>" + (tile(e["start"], last_day(e), ref) if e["start"] else '<span class="cal">data<b>?</b></span>')
            + f'<div><h4>{link(e.get("url"), e["title"])}</h4>'
            + (f'<p class="meta">{esc(" · ".join(facts))}</p>' if facts else "")
            + (f'<p class="src">{esc(credit(e))}</p>' if credit(e) else "")
            + f'<div class="tags">{draft_tag(e)}{zone_tag(e, zones, zone)}{hot}</div></div></li>')


def venue_li(row, zones, zone, ref):
    es = row["events"]
    upcoming = [e["start"] for e in es if e["start"] >= ref]
    first = min(upcoming) if len(upcoming) == len(es) else min(e["start"] for e in es)
    last = max(last_day(e) for e in es)
    inner = "".join(
        f'<li><time datetime="{last_day(e) if e["start"] < ref else e["start"]}">{span(e["start"], last_day(e), ref)}</time>'
        + (f", ore {esc(e['start_time'])}" if e.get("start_time") and e["start"] >= ref else "")
        + f': {link(e.get("url"), e["title"])} {draft_tag(e)}' + (f'<p class="src">{esc(credit(e))}</p>' if credit(e) else "") + "</li>" for e in es)
    return (f'<li>{tile(first, last, ref)}<div><h4>{esc(row["venue"])}</h4>'
            f'<p class="meta">{len(es)} appuntamenti, {span(first, last, ref)}</p>'
            f'<div class="tags">{draft_tag(*es)}{zone_tag(es[0], zones, zone)}</div>'
            f'<details><summary>Vedi tutti</summary><ul class="inner">{inner}</ul></details></div></li>')


def heading(level, z, there="Nel resto del Municipio"):
    return {"zone": z["name_display"], "municipality": f"{there} {z['primary_municipality']}",
            "city": "In tutta Roma"}[level]


def block(anchor, key, sub, body):
    return (f'<section class="block" id="{anchor}"><h2>{title(key)}</h2>'
            f'<p class="sub">{esc(sub)}</p>{body}</section>')


def empty(text):
    return f'<p class="empty">{esc(text)}</p>'


def events_html(zone, zones, events, ref, end, prefix=""):
    z = zones[zone]
    sections, undated = events_block(zone, zones, events, ref, end)
    parts = []
    if not sections or sections[0]["level"] != "zone":
        parts.append(empty(f"Non abbiamo appuntamenti controllati per {z['name_display']} "
                           f"da qui {day(end, 'al')}." + (" Intanto, qui intorno:" if sections else "")))
    for s in sections:
        if s["featured"]:
            parts.append('<h3 class="hot">In evidenza</h3><ul class="items">'
                         + "".join(event_li(e, zones, zone, ref, True) for e in s["featured"]) + "</ul>")
        if s["rows"]:
            parts.append(f'<h3>{esc(heading(s["level"], z))}</h3>')
        if s["level"] != "zone":
            of = f", {s['shown']} di {s['total']}" if s["total"] > s["shown"] else ""
            parts.append(f'<p class="declared">Per completare la pagina: appuntamenti fuori dal quartiere{of}.</p>')
        lis = [venue_li(r, zones, zone, ref) if len(r["events"]) > 1 else event_li(r["events"][0], zones, zone, ref)
               for r in s["rows"]]
        if lis:
            parts.append(f'<ul class="items">{"".join(lis[:EVENTS_FLOOR])}</ul>')
        if lis[EVENTS_FLOOR:]:
            more = len(lis) - EVENTS_FLOOR
            parts.append(f'<details><summary>{"Vedi un altro" if more == 1 else f"Vedi gli altri {more}"}</summary>'
                         f'<ul class="items">{"".join(lis[EVENTS_FLOOR:])}</ul></details>')
    if undated:
        parts.append('<h3>Senza una data precisa</h3><ul class="items">'
                     + "".join(event_li(e, zones, zone, ref) for e in undated) + "</ul>")
    return block(prefix + "eventi", "events", f"Appuntamenti {day(ref, 'dal')} {day(end, 'al')}", "".join(parts))


def title(key, first=""):
    """A title of the look, as markup: one piece or two. `first` is a name to put before it."""
    pieces = [first, *LOOK["titles"][key]] if first else LOOK["titles"][key]
    return " ".join(f'<span class="{css}">{esc(piece)}</span>' for css, piece in zip(("big", "small"), pieces) if piece)


def drawing(kind, zone=None):
    """A drawing of the look, if it has one: look.py has checked it."""
    found = LOOK["drawings"].get(kind, {} if zone else "")
    return found.get(zone, "") if zone else found


def tint(z):
    colour = LOOK["colours"].get(z["primary_municipality"])
    return f"--mun:{colour};" if colour else ""


def text_li(item, zones, zone, ref):
    """A fact in our words: what kind of paper or meeting, when, and who says it."""
    coming = next_session(item, ref)
    sessions = [d for d in sessions_of(item) if not coming or d >= ref]
    facts = [f"{item['kind']} n. {item['number']}" if item.get("number") else item["kind"]] if item.get("kind") else []
    if item.get("body"):
        facts.append(item["body"])
    if sessions:
        facts.append(("sedute " if len(sessions) > 1 else "seduta ") + listing([day(d, "del") for d in sessions]))
    else:
        facts.append(f"seduta {day(item['date'], 'del')}" if item.get("body") and not item.get("kind") else day(item["date"]))
    # The minute is of the recording, which is the first source (README.md, "I dati").
    names = [s["name"] for s in item["sources"]]
    if item.get("minute") is not None:
        names[0] += f", minuto {item['minute']}"
    credit = ", ".join(link(s.get("url"), name) for s, name in zip(item["sources"], names))
    text = " · ".join(facts)
    return ((f"<li>{tile(coming, coming, ref)}" if coming else '<li class="text">')
            + f'<div><h4>{esc(item["title"])}</h4><p class="meta">{esc(text[:1].upper() + text[1:])}</p>'
            + (f'<p class="told">{esc(item["text"])}</p>' if item.get("text") else "")
            + f'<p class="src">{"Fonti" if len(names) > 1 else "Fonte"}: {credit}</p>'
            f'<div class="tags">{draft_tag(item)}{zone_tag(item, zones, zone)}</div></div></li>')


def text_html(sections, zones, zone, ref, there):
    parts = []
    for level, items in sections:
        # Sessions to come are counted apart, so that they never cover the facts.
        coming = [i for i in items if next_session(i, ref)]
        told = items[len(coming):]
        seen, more = ("".join(text_li(i, zones, zone, ref) for i in part) for part in
                      (coming[:TEXT_VISIBLE] + told[:TEXT_VISIBLE], coming[TEXT_VISIBLE:] + told[TEXT_VISIBLE:]))
        parts.append(f'<h3>{esc(heading(level, zones[zone], there))}</h3><ul class="items">{seen}</ul>')
        left = max(0, len(coming) - TEXT_VISIBLE) + max(0, len(told) - TEXT_VISIBLE)
        if left:
            parts.append(f'<details><summary>Vedi {"un’altra voce" if left == 1 else f"altre {left} voci"}</summary>'
                         f'<ul class="items">{more}</ul></details>')
    return "".join(parts)


def as_of(sub, ref, days, *files):
    """A file older or newer than the events says its own day: the top of the page has theirs."""
    names = {"sessions": "Sedute aggiornate", "acts": "Atti aggiornati", "news": "Notizie aggiornate"}
    return ". ".join([sub] + [f"{names[f]} {day(days[f], 'al')}" for f in files or names if days.get(f) not in (None, ref)])


def administration_html(zone, zones, items, ref, prefix, days):
    code = zones[zone]["primary_municipality"]
    sections = text_sections(items, zone, code, ref, ADMINISTRATION_FLOOR)
    sub, before = f"Sedute e atti del Municipio {code}", ""
    if code not in ADMINISTRATION_READ:
        sub = f"Il Municipio {code} non è fra quelli che leggiamo"
        before = (f"Le sedute e gli atti dei Municipi li leggiamo solo per i Municipi {listing(ADMINISTRATION_READ)}. Per il Municipio "
                  f"{code}, se qui non c’è niente, non vuol dire che non si sia deciso niente."
                  + (" Quello che c’è viene da altre sedi, come l’Assemblea e le commissioni capitoline." if sections else ""))
    elif not any(level != "city" for level, _ in sections):
        before = (f"Non abbiamo ancora niente di controllato da raccontare sul Municipio {code}."
                  + (" Intanto, per tutta la città:" if sections else ""))
    elif all(i.get("kind") for level, found in sections for i in found if level != "city"):  # an act has a kind, a session has not
        sub = f"Atti del Municipio {code}. Dalle sedute non abbiamo ancora niente di controllato"
    files = ("sessions", "acts") if sections or code in ADMINISTRATION_READ else ()  # nothing here: no day to say
    return block(prefix + "municipio", "administration", as_of(sub, ref, days, *files) if files else sub,
                 (empty(before) if before else "") + text_html(sections, zones, zone, ref, "Nel Municipio"))


def news_html(zone, zones, items, ref, prefix, days):
    """The zone and what is about its whole municipality, never all of Rome (DEC-050, point 3)."""
    z = zones[zone]
    sections = text_sections(items, zone, z["primary_municipality"], ref, whole=True)
    before = ""
    if not sections or sections[0][0] != "zone":
        before = empty(f"Non abbiamo ancora notizie controllate su {z['name_display']}. Non vuol dire che non sia successo niente."
                       + (" Intanto, per tutto il Municipio:" if sections else ""))
    return block(prefix + "notizie", "news", as_of("Le notizie del quartiere, con chi le ha date", ref, days, "news"),
                 before + text_html(sections, zones, zone, ref, "Tutto il Municipio"))


def longest(name):
    """The longest word of a name, for a style that sizes names on it (--n)."""
    return max(10, *(len(w) for w in re.split(r"[\s-]", name)))


def skip(prefix=""):
    return f'<a class="skip" href="#{prefix}contenuto">Vai al contenuto</a>'


def page_main(zone, zones, data, ref, end, others, home, how, prefix=""):
    """The body of one page. `others` is [(name, address)]; `home` and `how` are the addresses
    of the first page and of its note on how QN works (DEC-019)."""
    z = zones[zone]
    name, municipality = z["name_display"], z["primary_municipality"]
    jump = "".join(f'<a href="#{prefix}{anchor}">{esc(" ".join(LOOK["titles"][key]))}</a>'
                   for anchor, key in (("eventi", "events"), ("municipio", "administration"), ("notizie", "news")))
    nav = "".join(f'<li><a href="{esc(url)}">{esc(n)}</a></li>' for n, url in others)
    return (
        f'<div class="page" style="{tint(z)}">{skip(prefix)}<header class="band"><div class="in">'
        f'<a class="site big" href="{esc(home)}">{drawing("name")}Quartieri News</a>'
        f'<div class="hero"><div><h1 tabindex="-1" style="--n:{longest(name)}">{title("page", name)}</h1>'
        f'<p>Municipio {municipality}. Aggiornata a {weekday(ref)}.</p></div>'
        + drawing("pages", zone)
        + f'<nav class="jump" aria-label="In questa pagina">{jump}</nav></div></div></header>'
        f'<main class="in" id="{prefix}contenuto">'
        + events_html(zone, zones, data["events"], ref, end, prefix)
        + administration_html(zone, zones, data["administration"], ref, prefix, data["days"])
        + news_html(zone, zones, data["news"], ref, prefix, data["days"])
        + f'</main><footer><nav class="in" aria-label="Altre pagine"><ul><li><a href="{esc(home)}">Tutti i quartieri</a></li>{nav}<li><a href="{esc(how)}">{esc(" ".join(LOOK["titles"]["method"]))}</a></li></ul></nav>{REPORT}</footer></div>')


def home_main(pages, zones, address, ref, notes, days):
    """The first page: which neighbourhoods there are. `address` maps a zone to its page."""
    many = COUNT[len(pages)] if len(pages) < len(COUNT) else len(pages)
    cards = "".join(
        f'<li><a class="band" style="{tint(zones[p])}--n:{longest(zones[p]["name_display"])}" href="{esc(address(p))}"><span>'
        f'<span class="big">{esc(zones[p]["name_display"])}</span>Municipio {zones[p]["primary_municipality"]}<br>{esc(notes[p])}</span>'
        + drawing("cards", p) + "</a></li>" for p in pages)
    return (
        '<div class="page home">' + skip() + '<header class="top"><div class="in">'
        f'<p class="site big">{drawing("name")}Quartieri News</p><div class="hero"><div><h1 tabindex="-1">{title("home")}</h1>'
        f'<p>{esc(LOOK["intro"])} Per ora le pagine sono {many}.</p></div>' + drawing("home")
        + f'</div></div></header><main class="in" id="contenuto"><section class="block"><h2>{title("pages")}</h2>'
        f'<p class="sub">{as_of(f"Aggiornate a {weekday(ref)}", ref, days)}</p><ul class="pages">{cards}</ul></section>'
        f'<section class="block" id="metodo"><h2>{title("method")}</h2><div class="how">'
        + "".join(f"<p>{line}</p>" for line in METHOD) + '</div></section></main><footer>' + REPORT + "</footer></div>")


# --- documents and files ------------------------------------------------------------------

def document(title, body, css, notice="", about=""):
    """One page, whole. The pilot is private (DEC-031): no search engine indexes it."""
    about = f'<meta name="claude:search" content="{esc(about)}">' if about else ""
    notice = f'<p class="notice"><span class="in">{esc(notice)}</span></p>' if notice else ""
    return ('<!DOCTYPE html>\n<html lang="it"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width,initial-scale=1">'
            '<meta name="robots" content="noindex,nofollow,noarchive"><meta name="referrer" content="no-referrer">'
            f"<title>{esc(title)}</title>{about}<style>{css}</style></head><body>{notice}{body}</body></html>\n")


def page_title(z):
    return " ".join([z["name_display"], *LOOK["titles"]["page"]])


# One view at a time, by the hash. Without script the file is one long page and still works.
ONE_VIEW = """<script>(function(){var v=[].slice.call(document.querySelectorAll("[data-view]")),first=true;
function show(){var t=document.getElementById(location.hash.slice(1)),w=(t&&t.closest("[data-view]"))||v[0];
v.forEach(function(x){x.hidden=x!==w});document.title=w.getAttribute("data-view");
if(t&&t!==w){t.scrollIntoView()}else{scrollTo(0,0);if(!first){w.querySelector("h1").focus({preventScroll:true})}}first=false}
addEventListener("hashchange",show);show()})()</script>"""


def single(home, bodies, zones):
    """The first page and the others in one body, each a view named by its zone id."""
    views = [("home", "Quartieri News", home)] + [(p, page_title(zones[p]), b) for p, b in bodies]
    return "".join(f'<div id="{i}" data-view="{esc(title)}">{b}</div>' for i, title, b in views) + ONE_VIEW


def select_pages(zones, wanted):
    """The pages to build: every page zone, or only the listed ones (the pilot pages,
    DEC-031). Labels of events from other zones still come from the full zones map."""
    if not wanted:
        return list(zones)
    unknown = [z for z in wanted if z not in zones]
    if unknown:
        raise ValueError(f"not page zones: {', '.join(unknown)}")
    return list(dict.fromkeys(wanted))


def clear_pages(out_dir, zones):
    """Remove the pages of an earlier build, so a subset build leaves only its own pages
    behind (DEC-031): <zone>/index.html, and the q/<zone>.html of builds before DEC-018."""
    for zone in zones:
        for folder, name in ((zone, "index.html"), ("q", f"{zone}.html")):
            path = os.path.join(out_dir, folder, name)
            if os.path.isfile(path):
                os.remove(path)
                if not os.listdir(os.path.dirname(path)):
                    os.rmdir(os.path.dirname(path))


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", errors="replace") as f:
        f.write(text)


def card_note(zone, zones, data, ref, end):
    """What the page of a zone has, in one line; the drafts are counted as such."""
    found, _ = events_block(zone, zones, data["events"], ref, end)
    code = zones[zone]["primary_municipality"]
    groups = (("appuntamento", "appuntamenti", [e for s in found if s["level"] == "zone" for r in [{"events": s["featured"]}, *s["rows"]] for e in r["events"]]),
              ("notizia", "notizie", [i for i in data["news"] if level_of(i, zone, None) == "zone"]),
              ("dal Municipio", "dal Municipio", [i for i in data["administration"] if level_of(i, zone, code) in LEVELS[:2]]))
    held = [sum(not is_publishable(i) for i in items) for _, _, items in groups]
    return " · ".join(count(len(items), one, many) + (" (in bozza)" if n == len(items) else f" ({n} in bozza)" if n else "")
                      for (one, many, items), n in zip(groups, held) if items) or "Niente di controllato, per ora"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--events", required=True, help="the output of project_events.py")
    ap.add_argument("--news", help="news facts")
    ap.add_argument("--sessions", help="facts from the sessions of the municipality")
    ap.add_argument("--acts", help="acts of the archive")
    ap.add_argument("--gazetteer", default=os.path.join(HERE, "..", "..", "gazetteer", "gazetteer.json"))
    ap.add_argument("--pages", default="", help="comma-separated zone ids to build (default: every page)")
    ap.add_argument("--marchio", help="folder of a look, outside the repository (README.md, L'aspetto)")
    where = ap.add_mutually_exclusive_group()
    where.add_argument("--out", default="site", help="folder to write, one page per file")
    where.add_argument("--single", help="write every page into this one HTML file instead")
    ap.add_argument("--bozze", action="store_true", help="also show the drafts, each with its label")
    ap.add_argument("--avviso", default="", help="a line on top of every page, e.g. that the examples are invented")
    a = ap.parse_args()
    source = json.load(open(a.events, encoding="utf-8"))
    ref = source["reference_date"]
    dated = [e for e in source["events"] if readable(e)]
    end = (dt.date.fromisoformat(ref) + dt.timedelta(days=WINDOW_DAYS)).isoformat()
    g = json.load(open(a.gazetteer, encoding="utf-8"))
    # The pages are the gazetteer's publication zones with is_page = true (spec v2.5
    # Part I: 89 pages), not "everything but other" (review cycle 1, item 2).
    zones = {z["publication_zone_id"]: z for z in g["publication_zones"] if z.get("is_page") is True}
    try:
        pages = select_pages(zones, [p.strip() for p in a.pages.split(",") if p.strip()])
        news, sessions, acts = read(a.news), read(a.sessions), read(a.acts)
    except ValueError as e:
        raise SystemExit(str(e))
    try:
        LOOK.update(look.load(a.marchio, zones))
    except (ValueError, OSError) as e:
        raise SystemExit(f"--marchio {a.marchio}: {e}")
    everything = {"events": dated, "news": news[0], "administration": sessions[0] + acts[0]}
    data = {name: visible(items, a.bozze) for name, items in everything.items()}
    data["days"] = {"sessions": sessions[2], "acts": acts[2], "news": news[2]}
    # index.html is spelled out so that the pages also open from a folder on disk.
    address = (lambda p: f"#{p}") if a.single else (lambda p: f"../{p}/index.html")
    first, how = ("#home", "#metodo") if a.single else ("../index.html", "../index.html#metodo")
    notice = " ".join(filter(None, [a.avviso, a.bozze and "Le voci con l’etichetta «Bozza» non sono ancora da pubblicare."]))
    notes, bodies, dist = {p: card_note(p, zones, data, ref, end) for p in pages}, [], Counter()
    for p in pages:
        dist[" → ".join(s["level"] for s in events_block(p, zones, data["events"], ref, end)[0]) or "none"] += 1
        near = [o for o in pages if o != p and (len(pages) <= 12 or zones[o]["primary_municipality"] == zones[p]["primary_municipality"])]
        others = [(zones[o]["name_display"], address(o)) for o in near]
        bodies.append((p, page_main(p, zones, data, ref, end, others, first, how, f"{p}-" if a.single else "")))
    css = LOOK["css"]
    home = home_main(pages, zones, address if a.single else lambda p: f"{p}/index.html", ref, notes, data["days"])
    if a.single:
        names = ", ".join(zones[p]["name_display"] for p in pages)
        about = f"Le pagine di quartiere di Quartieri News: {names}. {as_of(f'Aggiornate a {weekday(ref)}', ref, data['days'])}."[:600]
        write(os.path.abspath(a.single), document("Quartieri News", single(home, bodies, zones), css, notice, about))
    else:
        files = {os.path.join(p, "index.html"): document(f"{page_title(zones[p])} | Quartieri News", body, css, notice) for p, body in bodies}
        files["index.html"] = document("Quartieri News", home, css, notice)
        clear_pages(a.out, zones)  # only now: an error above leaves the earlier build whole
        for path, text in files.items():
            write(os.path.join(a.out, path), text)
    print(f"{len(pages)} pages in {a.single or a.out}; events come from: {dict(dist)}")
    for name, items in everything.items():
        near = sum(any(level_of(i, p, zones[p]["primary_municipality"], whole=name == "news") in LEVELS[:2] for p in pages) for i in data[name])
        print(f"  {name}: {len(data[name])} of {len(items)} may show, {sum(not is_publishable(i) for i in items)} drafts; near these pages: {near}")
    print(f"  left out: {len(source['events']) - len(dated)} events for a date that is not a day; {news[1]} news, "
          f"{sessions[1]} sessions, {acts[1]} acts that miss a field or have a malformed one")
    for name, day_of in data["days"].items():
        if day_of not in (None, ref):
            print(f"  WARNING, {name}: the reference date is {day_of}, the events have {ref}")


if __name__ == "__main__":
    main()

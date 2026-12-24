"""What the pages may show, from the projection files that build_site.py reads.

The shape of the files is in README.md, "I dati". In normal use an item shows only when it
was checked (DEC-042) and the rules of its channel let it out: they are two facts, and a
missing one is a no. The rest is a draft.
"""
import datetime as dt
import json
from urllib.parse import urlsplit

VERIFIED = "verificato"
DRAFT = "bozza non verificata"
LEVELS = ("zone", "municipality", "city")
CITY_MAX = 2  # city items in the Municipio block: a proposal, the form is open in DEC-006
TYPES = {"text": str, "kind": str, "body": str, "number": (str, int), "minute": int, "session_dates": list,
         "also_zone_ids": list, "publication_zone_id": str, "municipality_code": str, "geo_level": str}


def is_verified(item):
    return item.get("stato") == VERIFIED


def is_publishable(item):
    return is_verified(item) and item.get("pubblicabile") is True


def safe_url(url):
    """Only web links: an item's url comes from a source, and a source is data."""
    try:
        parts = urlsplit(url or "")
        return url if parts.scheme in ("http", "https") and parts.hostname else ""
    except (TypeError, ValueError, AttributeError):
        return ""


def is_day(value):
    try:
        return dt.date.fromisoformat(value).isoformat() == value
    except (TypeError, ValueError):
        return False


def complete(item):
    """Our title, a day, sources that all have a name and one at least to link (DEC-102,
    DEC-108), and every other field of its own type: or the item is left out, and counted."""
    if not isinstance(item, dict) or not all(isinstance(item.get(k), (kind, type(None))) for k, kind in TYPES.items()):
        return False
    if any(isinstance(item.get(k), bool) for k in TYPES) or (item.get("minute") or 0) < 0:
        return False  # for Python true is a number
    title, sources = item.get("title"), item.get("sources")
    return (isinstance(title, str) and bool(title.strip()) and is_day(item.get("date"))
            and all(isinstance(z, str) for z in item.get("also_zone_ids") or [])
            and isinstance(sources, list) and all(isinstance(s, dict) and isinstance(s.get("name"), str) and s["name"].strip() for s in sources)
            and any(safe_url(s.get("url")) for s in sources))


def read(path):
    """(items, how many left out, reference date) of a projection file; no file is an empty block."""
    if not path:
        return [], 0, None
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict) or not isinstance(data.get("items"), list) or not is_day(data.get("reference_date")):
        raise ValueError(f"{path}: it needs a list of items and a reference_date")
    items = [i for i in data["items"] if complete(i)]
    return items, len(data["items"]) - len(items), data["reference_date"]


def visible(items, drafts=False):
    return [i for i in items if drafts or is_publishable(i)]


def level_of(item, zone, municipality, whole=False):
    """Where an item stands for a page: its zone, its municipality, the city. With `whole`
    only what is about the whole municipality, never another neighbourhood of it."""
    if item.get("publication_zone_id") == zone or zone in (item.get("also_zone_ids") or []):
        return "zone"
    level = item.get("geo_level")
    if level == "city":
        return "city"
    if municipality and item.get("municipality_code") == municipality \
            and level in (("municipality",) if whole else ("neighbourhood", "zone", "municipality")):
        return "municipality"
    return None


def sessions_of(item):
    return sorted(d for d in item.get("session_dates") or [] if is_day(d))


def next_session(item, ref):
    """The first day still to come, today included, among those a convocation gives."""
    return next((d for d in sessions_of(item) if d >= ref), None)


def text_sections(items, zone, municipality, ref, floor=0, whole=False):
    """[(level, items)] for news and administration: no window, because these blocks
    accumulate (DEC-014). Sessions still to come first, then the latest day. The city enters
    only under `floor`, and it is not coverage of the neighbourhood (DEC-106)."""
    found = {level: [] for level in LEVELS}
    for item in sorted(items, key=lambda i: i["date"], reverse=True):
        level = level_of(item, zone, municipality, whole)
        if level:
            found[level].append(item)
    own = len(found["zone"]) + len(found["municipality"])
    found["city"] = found["city"][:max(0, min(CITY_MAX, floor - own))]
    for level in LEVELS:
        found[level].sort(key=lambda i: next_session(i, ref) or "9999")
    return [(level, found[level]) for level in LEVELS if found[level]]

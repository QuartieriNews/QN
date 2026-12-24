"""How the pages look: the neutral style of this folder, or a folder given with --marchio.

README.md, "L'aspetto", has the shape of that folder, which stays out of the repository. All
of it is checked before a page is written: a ValueError says what is wrong.
"""
import base64
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

CSS = Path(__file__).with_name("site.css")
PLAIN = {
    # A title is one or two pieces, which a style can set in two ways.
    "titles": {"home": ["Le pagine di quartiere"], "page": [], "events": ["Eventi"], "administration": ["Municipio"],
               "news": ["Notizie"], "pages": ["Quartieri"], "method": ["Metodo"]},
    "intro": "Eventi, Municipio e notizie: ogni quartiere di Roma ha la sua pagina.",
    "colours": {}, "drawings": {}, "style": "", "fonts": []}
SHAPES = {"svg", "g", "path", "circle", "ellipse", "rect", "line", "polygon", "polyline", "title"}


def need(ok, message):
    if not ok:
        raise ValueError(message)


def drawing(name, text):
    """An SVG that only draws: no script, no event, no address."""
    need("<!" not in str(text) and "<?" not in str(text), f"drawing {name}: only elements")  # HTML reads comments its own way
    try:
        parts = list(ET.fromstring(text).iter())
    except (ET.ParseError, TypeError) as e:
        raise ValueError(f"drawing {name}: {e}") from None
    need(parts[0].tag == "svg" and {p.tag for p in parts} <= SHAPES, f"drawing {name}: only {', '.join(sorted(SHAPES))}")
    need("aria-label" in parts[0].attrib or parts[0].get("aria-hidden") == "true", f"drawing {name}: it needs aria-label or aria-hidden")
    for key, value in (a for p in parts for a in p.attrib.items()):
        need(not re.search(r"^on|href|style", key, re.I) and not re.search(r"url\(|\\", value, re.I), f"drawing {name}: attribute {key}")


def inside(folder, name):
    need(isinstance(name, str) and name == Path(name).name, f"not a file name: {name!r}")
    need((folder / name).is_file(), f"{name} is missing")
    return (folder / name).read_bytes()


def face(folder, font):
    names = [font.get(k) for k in ("family", "style", "weight")] if isinstance(font, dict) else [None]
    need(all(re.fullmatch(r"[\w -]+", str(n or "")) for n in names), f"font {font!r}: family, style, weight, file")
    raw = inside(folder, font.get("file"))
    need(raw[:4] == b"wOF2", f"{font['file']} is not a woff2 font")
    return (f'@font-face{{font-family:"{names[0]}";font-style:{names[1]};font-weight:{names[2]};font-display:swap;'
            f"src:url(data:font/woff2;base64,{base64.b64encode(raw).decode()}) format('woff2')}}\n")


def load(folder=None, zones=None):
    """The look to build with. Its "css" is the whole style sheet, fonts included."""
    css = CSS.read_text(encoding="utf-8")
    if folder is None:
        return {**PLAIN, "css": css}
    real = Path(folder).resolve()
    need(real.is_dir(), "not a folder")
    need(not any((p / ".git").exists() for p in (real, *real.parents)), "it must stay out of a repository")
    try:
        given = json.loads(inside(real, "brand.json"))
    except ValueError as e:
        raise ValueError(f"brand.json: {e}") from None
    need(isinstance(given, dict) and set(given) <= set(PLAIN), f"brand.json: the keys are {', '.join(PLAIN)}")
    for key, value in given.items():
        need(isinstance(value, type(PLAIN[key])), f"brand.json: {key} is not a {type(PLAIN[key]).__name__}")
    look = {**PLAIN, **given, "titles": {**PLAIN["titles"], **given.get("titles", {})}}
    for key, title in look["titles"].items():
        sizes = {"page": (0, 1)}.get(key, (1, 2))  # a page puts the name of its neighbourhood first
        need(key in PLAIN["titles"] and isinstance(title, list) and len(title) in sizes
             and all(isinstance(t, str) and t.strip() for t in title), f"title {key}: unknown, or not a list of {sizes} pieces of text")
    codes = {z["primary_municipality"] for z in (zones or {}).values()}
    for code, colour in look["colours"].items():
        need(not zones or code in codes, f"colour {code}: not a municipality")
        need(isinstance(colour, str) and re.fullmatch(r"#[0-9A-Fa-f]{6}", colour), f"colour {code}: {colour!r} is not #RRGGBB")
    for key, value in look["drawings"].items():
        need(isinstance(value, {"name": str, "home": str, "pages": dict, "cards": dict}.get(key, ())), f"drawing {key}: unknown or of the wrong type")
        for name, text in value.items() if isinstance(value, dict) else [(key, value)]:
            need(name == key or not zones or name in zones, f"drawing {key}, {name}: not a page zone")
            drawing(name, text)
    style = inside(real, look["style"]).decode("utf-8") if look["style"] else ""
    need(not re.search(r"<|\\|@import|image-set|url\(", style, re.I), "the style must not load anything nor carry markup")
    return {**look, "css": "".join(face(real, f) for f in look["fonts"]) + css + style}

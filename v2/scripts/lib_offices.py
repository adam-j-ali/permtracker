"""A USCIS office written any way people write it ("San Bernardino FO", "LA County", "SFV", "NBC", "Fairfax"), as the
site's office code (src/lib/uscisOffices.json, the one list of offices and centers), or None when it can't be told.

Community sheets name offices in free text: one sheet held 161 spellings. A name that can't be pinned to one office
gives None, never a guess: "Portland" alone (Maine or Oregon) and "Charleston" alone (South Carolina or West
Virginia) need their state.
"""
from __future__ import annotations

import functools
import json
import os
import re

import lib_posts as posts

OFFICES_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "lib", "uscisOffices.json")

STATES = {
    "al": "alabama", "ak": "alaska", "az": "arizona", "ar": "arkansas", "ca": "california", "co": "colorado",
    "ct": "connecticut", "de": "delaware", "dc": "district of columbia", "fl": "florida", "ga": "georgia",
    "hi": "hawaii", "id": "idaho", "il": "illinois", "in": "indiana", "ia": "iowa", "ks": "kansas", "ky": "kentucky",
    "la": "louisiana", "me": "maine", "md": "maryland", "ma": "massachusetts", "mi": "michigan", "mn": "minnesota",
    "mo": "missouri", "mt": "montana", "ne": "nebraska", "nv": "nevada", "nh": "new hampshire", "nj": "new jersey",
    "nm": "new mexico", "ny": "new york", "nc": "north carolina", "oh": "ohio", "ok": "oklahoma", "or": "oregon",
    "pa": "pennsylvania", "ri": "rhode island", "sc": "south carolina", "tn": "tennessee", "tx": "texas", "ut": "utah",
    "vt": "vermont", "va": "virginia", "wa": "washington", "wv": "west virginia", "wi": "wisconsin",
}

# What people write for an office that isn't its own name. Only spellings that can mean one office.
ALIASES = {
    "sfv": "SFV", "san fernando": "SFV", "la": "LOS", "lafo": "LOS", "la fo": "LOS", "lac": "LAC", "la county": "LAC",
    "lacfo": "LAC", "sb": "SBD", "sbd": "SBD", "sj": "SNJ", "sjc": "SNJ", "sf": "SFR", "sd": "SND", "nyc": "NYC",
    "new york city": "NYC", "manhattan": "NYC", "li": "LNY", "nj central": "NJC", "njc": "NJC",
    "central new jersey": "NJC", "mt laurel": "MTL", "st paul": "SPM", "saint paul": "SPM", "st louis": "STL",
    "saint louis": "STL", "st albans": "STA", "dc": "WAS", "washington dc": "WAS", "fairfax": "WAS", "dmv": "WAS",
    "slc": "SLC", "philly": "PHI", "okc": "OKC", "kc": "KAN", "abq": "ABQ", "atl": "ATL", "sat": "SNA",
    "nbc": "NBC", "national benefit center": "NBC", "national benefits": "NBC", "tsc": "SSC", "texas service center": "SSC",
    "nsc": "NSC", "nebraska service center": "NSC", "csc": "WSC", "california service center": "WSC", "vsc": "ESC",
    "vermont service center": "ESC", "psc": "YSC", "potomac": "YSC", "potomac service center": "YSC",
    "oakland park": "OKL", "ft myers": "OFM", "fort meyers": "OFM", "west palm": "WPB", "wpb": "WPB", "honolulu": "HHW",
    "guam": "AGA", "puerto rico": "SAJ", "las vegas": "LVG", "vegas": "LVG", "minneapolis": "SPM",
    "minneapolis st paul": "SPM", "minneapolis saint paul": "SPM", "twin cities": "SPM", "ny": "NYC", "ny fo": "NYC",
    "nj central fo": "NJC",
    # Misspellings and short forms seen in the community sheets.
    "tuscon": "TUC", "louiseville": "LOU", "harlingten": "HLG", "honululu": "HHW", "san bernandino": "SBD",
    "san bernadino": "SBD", "raleigh durham": "RAL", "mtl": "MTL", "msp": "SPM", "charlotte amalie vi": "CHA",
    "nc charlotte": "CLT",
}
# "NBC --> Columbus on 4/28", "NBC ==> LA (3/18) ==> Tampa (4/20)", "Moved to Newark, NJ": the office it's at now is
# the last one named.
JOURNEY = re.compile(r"-+>|=+>|→|>+|\bthen\b|\bnow\b", re.I)
# Words that say "office" or "where", never which office.
NOISE = re.compile(r"\b(uscis|field|office|fo|local|non|nonlocal|non-local|district|the|in|at|transferred|transfer|"
                   r"transfered|to|moved|on|per|emma|initially|confirmed|with)\b")


def _norm(text: str) -> str:
    t = (text or "").lower().replace("&", " and ")
    t = re.sub(r"\(.*?\)", " ", t)
    t = re.sub(r"[^a-z ]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


@functools.lru_cache(maxsize=1)
def _offices() -> tuple[dict[str, list[tuple[str, str]]], set[str]]:
    with open(OFFICES_FILE) as fh:
        rows = json.load(fh)
    by_name: dict[str, list[tuple[str, str]]] = {}
    for o in rows:
        by_name.setdefault(_norm(o["name"]), []).append((o["code"], _norm(o["state"])))
    return by_name, {o["code"] for o in rows}


def office_code(text: str | None) -> str | None:
    """The office code for how a person wrote an office, or None. A journey ("NBC -> San Jose") gives where it ended."""
    legs = [leg for leg in JOURNEY.split(text or "") if leg.strip()]
    if len(legs) > 1:
        for leg in reversed(legs):
            code = _one_office(leg)
            if code:
                return code
        return None
    return _one_office(text)


def _one_office(text: str | None) -> str | None:
    raw = _norm(re.sub(r"\b\d{1,2}/\d{1,2}(/\d{2,4})?\b", " ", text or ""))
    if not raw:
        return None
    by_name, codes = _offices()
    if raw.upper() in codes and len(raw) == 3:
        return raw.upper()
    for candidate in (raw, NOISE.sub(" ", raw)):
        n = re.sub(r"\s+", " ", candidate).strip()
        if not n:
            continue
        if n in ALIASES:
            return ALIASES[n]
        if n in by_name and len(by_name[n]) == 1:
            return by_name[n][0][0]
        # "tuscon az", "mt laurel nj": a short form, then the state its office is in.
        for short, code in ALIASES.items():
            rest = n[len(short):].strip() if n.startswith(short + " ") else ""
            if rest and any(c == code and st == STATES.get(rest, rest) and st for places in by_name.values() for c, st in places):
                return code
        # "portland oregon", "charleston sc", "san jose california": a name, then its state.
        for name, places in by_name.items():
            if n.startswith(name + " "):
                rest = n[len(name):].strip()
                state = STATES.get(rest, rest)
                hits = [code for code, st in places if st == state]
                if len(hits) == 1:
                    return hits[0]
                if len(places) == 1 and rest in STATES.values() | STATES.keys():
                    return places[0][0]
    return None


# Where a post names the field office its case is at: the words before "FO" or "field office", after "transferred
# to" (or moved, sent), and after "interview at" (or in). Names start with a capital ("Santa Ana", "SFV", "LA"), so a
# time ("interview at 10 AM") or a plain word ("my field office") names nothing.
_NAME = r"((?:[A-Z][\w.'’-]*\s+){0,3}[A-Z][\w.'’-]*)"
# A name that two states share is settled by the state written after it ("Portland, Oregon").
_NAME_AND_STATE = _NAME[:-1] + r"(?:,\s*[A-Z][a-z]+)?)"
_POST_PLACES = (
    re.compile(_NAME + r"\s*(?:FO|F\.O\.|[Ff]ield [Oo]ffice)\b"),
    re.compile(r"\b(?:[Tt]ransferr?ed|[Mm]oved|[Ss]ent)\b[^.\n]{0,40}?\bto\s+(?:the\s+)?" + _NAME),
    re.compile(r"\b[Ii]nterview(?:ed)?\s+(?:day\s+)?(?:at|in)\s+(?:the\s+)?" + _NAME),
    re.compile(r"\b(?:FO|F\.O\.|[Ff]ield [Oo]ffice)[ \t]*[:=][ \t]*" + _NAME),
    re.compile(r"\b(?:FO|F\.O\.|[Ff]ield [Oo]ffice)\s+is\s+(?:the\s+)?" + _NAME_AND_STATE),
    re.compile(r"\b(?:FO|[Ff]ield [Oo]ffice)\s+[Tt]ransfer\s+to\s+" + _NAME),
    # A move's office in brackets: "Transferred to non-local office (LNY)".
    re.compile(r"\b[Tt]ransferr?ed\s+to\b[^.\n()]{0,40}\(([A-Z][\w .'’-]{1,30})\)"),
)


@functools.lru_cache(maxsize=1)
def _centres() -> frozenset[str]:
    """Service centres and the NBC, which file work but hold no interviews: never a case's field office."""
    with open(OFFICES_FILE) as fh:
        return frozenset(o["code"] for o in json.load(fh) if not o["state"])


def office_in_post(text: str | None) -> str | None:
    """The one field office a post says its case is at, or None when it names none, names a centre only, or names
    two (a friend's and the poster's can't be told apart)."""
    found: set[str] = set()
    for pattern in _POST_PLACES:
        for m in pattern.finditer(text or ""):
            words = m.group(1).split()
            # The longest run of words that names an office: "Stuck At Santa Ana" names Santa Ana.
            # and, after a marker, the longest run it starts with: "FO: Providence. TIME LINE" names Providence.
            runs = [words[i:] for i in range(len(words))]
            if pattern is not _POST_PLACES[0]:
                runs += [words[:i] for i in range(len(words) - 1, 0, -1)]
            for run in runs:
                code = office_code(" ".join(run).rstrip(".,"))
                if code:
                    if code not in _centres():
                        found.add(code)
                    break
    return found.pop() if len(found) == 1 else None


# The I-140's two service centers, as a person writes them (also the words a hand-typed row may use).
CENTERS = {"tsc": "TSC", "texas": "TSC", "texas service center": "TSC",
           "nsc": "NSC", "nebraska": "NSC", "nebraska service center": "NSC"}
_CENTER_SAID = re.compile(r"\b(tsc|nsc|texas(?=\s+service\s+cent)|nebraska(?=\s+service\s+cent))\b"
                          r"|\bservice\s+cent(?:er|re)\s*[:=-]\s*(texas|nebraska)\b", re.I)


# A center a case was moved to ("my 485 transferred to TSC") is another form's or a later one, never the I-140's own.
_MOVED_TO = re.compile(r"(?:transfer(?:r?ed)?|moved|sent)\b[^.\n]{0,60}?\bto\s+(?:the\s+)?(?:tsc|nsc|texas|nebraska)\b", re.I)


def center_in_post(text: str | None) -> str | None:
    """The one I-140 service center a post names, or None when it names none or both."""
    found = {CENTERS[(m[1] or m[2]).lower()] for m in _CENTER_SAID.finditer(_MOVED_TO.sub(" ", text or ""))}
    return found.pop() if len(found) == 1 else None


# The countries with their own Visa Bulletin line, and the rest of the world, only where a post ties the word to a
# category or labels it: "EB2 India", "eb1a China", "Country of chargeability: ROW". "I am from China" alone says
# where someone lives, and a bulletin discussion names countries that aren't the writer's.
_COUNTRY = r"(india|china|mexico|philippines|rest of (?:the )?world|row)"
_EB = r"eb[- ]?[123][a-c]?(?:[- ]niw|\s+niw)?"
_CHARGEABILITY = tuple(re.compile(p, re.I) for p in (
    rf"\b{_EB}(?:[ \t]+(?:skilled|professional|other workers?|nurse))?[ \t,/(|-]{{0,3}}{_COUNTRY}\b",
    rf"\b{_COUNTRY}\b[ \t,/(|-]{{0,3}}{_EB}\b",
    rf"\b(?:chargeability|country of birth|coc)\b\s*[:=-]\s*{_COUNTRY}\b",
))
_BULLETIN_TALK = re.compile(r"bulletin|cut[- ]?off|\bfad\b|\bdof\b|final action|retrogress|spillover|current for|"
                            r"predict|\bfriend\b", re.I)


def chargeability_in_post(text: str | None) -> str | None:
    """The one country a post says its case is charged to (as the merge holds it), or None."""
    if not text or _BULLETIN_TALK.search(text):
        return None
    names = {"india": "India", "china": "China", "mexico": "Mexico", "philippines": "Philippines"}
    found = {names.get(m[1].lower(), "Rest of world") for p in _CHARGEABILITY for m in p.finditer(text)}
    return found.pop() if len(found) == 1 else None


_CONSULATE_LINE = re.compile(r"(?im)^\W*(?:us\s+)?(?:embassy|consulate)\s*[:=]\s*(.+)$")


def consulate_in_post(text: str | None) -> str | None:
    """The consulate a timeline names on its "Embassy:" line, as the site's slug, or None."""
    found = set()
    for m in _CONSULATE_LINE.finditer(text or ""):
        words = re.sub(r":[a-z_0-9]+:", " ", m[1]).split(",")[0].split()
        # The longest opening run that is a post: "Montreal Quebec" is Montreal.
        for end in range(len(words), 0, -1):
            slug = posts.post_key(" ".join(words[:end]))
            if slug:
                found.add(slug)
                break
        else:
            slug = posts.post_key(m[1])
            if slug:
                found.add(slug)
    return found.pop() if len(found) == 1 else None
